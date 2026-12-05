"""通用暂态分析：后向欧拉时间步进（1.0.5 新增）。

支持任意数量储能元件与任意激励（常量 / 手动 / f(t)）。每步把储能元件的
伴随模型装入现有 MNA 求解器，求解器本体无需改动。

伴随模型（h 为当前步长）：
  电容 C：等效电导 G = C/h，并联历史电流源 I_h = G·u_C(t−h)
          i_C(t) = G·u_C(t) − I_h
  电感 L：等效电阻 R = L/h，串联历史电压源 U_h = −R·i_L(t−h)
          u_L(t) = R·i_L(t) + U_h
后向欧拉无条件稳定，精度一阶。

t = 0 时刻把储能元件强制为电压源 / 电流源（取用户给定初值），使各观测量
在起始时刻满足电路约束；若强制求解失败则退化为伴随模型求解。
"""

import math

from circuit_expr import EvalError, compile_component
from circuit_solver import CircuitSolver, compute_equiv_resistance, solve_circuit
from circuit_theorems import preprocess_storage


MIN_POINTS = 11
MAX_POINTS = 5000
MAX_CURVES_HINT = 12


def _finite(v, nd=12):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    return round(f, nd)


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _err(key, *args):
    """可国际化错误：返回 {key, args}，由前端 i18nMsg() 按当前语言翻译。"""
    return {'key': key, 'args': list(args)}


def _fail(message, code):
    return {'ok': False, 'errors': [message], 'warnings': [], 'code': code}


def _estimate_tau_min(comps, ground_node, storages):
    """用直流等效电路估算最小时间常数，仅用于步长提示。"""
    try:
        dc = preprocess_storage(comps)
    except Exception:
        return None
    taus = []
    for c, cval in storages:
        cid = c.get('id')
        n1, n2 = c.get('node1'), c.get('node2')
        probe = [dict(x) for x in dc if x.get('id') != cid]
        try:
            r = compute_equiv_resistance(probe, ground_node, n1, n2)
        except Exception:
            continue
        if not r.get('ok'):
            continue
        req = _num(r.get('resistance'))
        if req is None or req <= 0:
            continue
        tau = req * cval if c.get('type') == 'C' else cval / req
        if math.isfinite(tau) and tau > 0:
            taus.append(tau)
    return min(taus) if taus else None


def _build_specs(comps, ground_node, observables):
    specs = []
    seen = set()

    def add(kind, oid, label, unit):
        key = '%s:%s' % (kind, oid)
        if key in seen:
            return
        seen.add(key)
        specs.append({'key': key, 'kind': kind, 'id': oid,
                      'label': label, 'unit': unit})

    if isinstance(observables, list) and observables:
        for o in observables:
            if not isinstance(o, dict):
                continue
            kind = o.get('kind')
            oid = o.get('id')
            if oid is None:
                continue
            if kind == 'node_voltage':
                add(kind, oid, 'u(%s)' % oid, 'V')
            elif kind == 'comp_current':
                add(kind, oid, 'i(%s)' % oid, 'A')
            elif kind == 'comp_voltage':
                add(kind, oid, 'u(%s)' % oid, 'V')
        return specs

    nodes = set()
    ids = []
    for c in comps:
        if c.get('type') == 'GND':
            continue
        for k in ('node1', 'node2'):
            if c.get(k) is not None:
                nodes.add(c[k])
        for nd in (c.get('control_nodes') or []):
            if nd is not None:
                nodes.add(nd)
        if c.get('id') is not None:
            ids.append(c['id'])
    nodes.discard(ground_node)
    for nd in sorted(nodes):
        add('node_voltage', nd, 'u(%s)' % nd, 'V')
    for cid in ids:
        add('comp_current', cid, 'i(%s)' % cid, 'A')
    return specs


def _read_spec(spec, nv, cc, cv, svals):
    kind, oid = spec['kind'], spec['id']
    if kind == 'node_voltage':
        return nv.get(oid, 0.0)
    if kind == 'comp_current':
        if oid in svals:
            return svals[oid]['i']
        return cc.get(oid, 0.0)
    if kind == 'comp_voltage':
        if oid in svals:
            return svals[oid]['u']
        return cv.get(oid, 0.0)
    return 0.0


def solve_transient_gen(components, ground_node, t_end, points=500, h=None,
                        initial=None, observables=None, t_start=0.0):
    """通用暂态求解。

    返回 {'ok', 'errors', 'warnings', 't', 'series', 'points', 'step',
          'method', 'storage'}，结构与设计文档 12.1 节一致。
    """
    comps = [dict(c) for c in (components or []) if isinstance(c, dict)]
    if not comps:
        return _fail(_err('err.trg.empty'), 'E_TRG_EMPTY')

    te = _num(t_end)
    if te is None or te <= 0:
        return _fail(_err('err.trg.tend'), 'E_TRG_TEND')
    t0 = _num(t_start)
    if t0 is None:
        t0 = 0.0
    if not (t0 < te):
        return _fail(_err('err.trg.tstart'), 'E_TRG_TSTART')

    try:
        npts = int(points if points is not None else 500)
    except (TypeError, ValueError):
        npts = 500
    npts = max(MIN_POINTS, min(MAX_POINTS, npts))

    hh = _num(h)
    if hh is not None and hh <= 0:
        return _fail(_err('err.trg.step'), 'E_TRG_STEP')

    # 收集储能元件
    storages = []
    for c in comps:
        if c.get('type') not in ('C', 'L'):
            continue
        cid = c.get('id')
        n1, n2 = c.get('node1'), c.get('node2')
        if n1 is None or n2 is None:
            return _fail(_err('err.trg.pin_open', cid), 'E_TRG_STORAGE')
        if n1 == n2:
            return _fail(_err('err.trg.same_node', cid), 'E_TRG_STORAGE')
        cval = _num(c.get('value'))
        if cval is None or cval <= 0:
            label = _err('lib.C' if c.get('type') == 'C' else 'lib.L')
            return _fail(_err('err.trg.value_zero', cid, label), 'E_TRG_STORAGE')
        storages.append((c, cval))

    # 初始条件
    init_map = {}
    if isinstance(initial, dict):
        for k, v in initial.items():
            fv = _num(v)
            if fv is not None:
                init_map[str(k)] = fv
    for c, _cval in storages:
        init_map.setdefault(c['id'], 0.0)

    # 预编译函数源，避免每步重复解析表达式
    src_fns = {}
    for c in comps:
        if c.get('type') in ('V', 'I', 'SW1', 'SW2') and (c.get('mode') or 'const') == 'func':
            try:
                src_fns[c['id']] = compile_component(c)
            except EvalError as ex:
                d = ex.to_dict()
                d['warnings'] = []
                return d

    # 时间网格（t_start 可为负，t=0 处通常为换路时刻）
    span = te - t0
    if hh is not None:
        n = int(math.ceil(span / hh - 1e-9)) + 1
        n = max(2, min(MAX_POINTS + 1, n))
    else:
        n = npts
    base_h = span / (n - 1)
    ts = [t0 + base_h * i for i in range(n)]
    ts[-1] = te

    bps = set()
    for c in comps:
        fn = src_fns.get(c.get('id'))
        if fn is not None and hasattr(fn, 'breakpoints'):
            for bp in fn.breakpoints():
                if t0 < bp < te:
                    bps.add(bp)
    if bps:
        merged = sorted(ts + list(bps))
        tol = 1e-12 * max(1.0, te)
        dedup = [merged[0]]
        for x in merged[1:]:
            if x - dedup[-1] > tol:
                dedup.append(x)
        if dedup[-1] != te:
            dedup[-1] = te
        ts = dedup

    warnings = []
    tau_min = _estimate_tau_min(comps, ground_node, storages)
    if tau_min and base_h > 0.2 * tau_min:
        warnings.append({'key': 'err.trg.large_step',
                         'args': ['%.3e' % base_h, '%.3e' % (0.2 * tau_min)]})

    # 内部元件 id 与电感中间结点，避免与用户 id 冲突
    used_ids = set()
    used_nodes = set()
    for c in comps:
        if c.get('id') is not None:
            used_ids.add(c['id'])
        for k in ('node1', 'node2', 'node3'):
            if c.get(k) is not None:
                used_nodes.add(c[k])
        for nd in (c.get('control_nodes') or []):
            if nd is not None:
                used_nodes.add(nd)

    def _fresh(base, pool):
        name = base
        i = 0
        while name in pool:
            i += 1
            name = '%s#%d' % (base, i)
        pool.add(name)
        return name

    cval_map = {}
    rid, iid, vid, lmid, lv = {}, {}, {}, {}, {}
    for c, cval in storages:
        cid = c['id']
        cval_map[cid] = cval
        if c.get('type') == 'C':
            rid[cid] = _fresh('_Cg_%s' % cid, used_ids)
            iid[cid] = _fresh('_Ci_%s' % cid, used_ids)
            vid[cid] = _fresh('_Cu_%s' % cid, used_ids)
        else:
            rid[cid] = _fresh('_Lr_%s' % cid, used_ids)
            lv[cid] = _fresh('_Lu_%s' % cid, used_ids)
            lmid[cid] = _fresh('_Lm_%s' % cid, used_nodes)

    u_state = {c['id']: init_map[c['id']] for c, _v in storages if c.get('type') == 'C'}
    i_state = {c['id']: init_map[c['id']] for c, _v in storages if c.get('type') == 'L'}

    def _build(t, h_step, force):
        out = []
        for c in comps:
            tp = c.get('type')
            cid = c.get('id')
            if tp == 'C':
                n1, n2 = c['node1'], c['node2']
                if force:
                    out.append({'id': vid[cid], 'type': 'V',
                                'value': init_map[cid], 'node1': n1, 'node2': n2})
                else:
                    g = cval_map[cid] / h_step
                    i_h = g * u_state[cid]
                    out.append({'id': rid[cid], 'type': 'R', 'value': 1.0 / g,
                                'node1': n1, 'node2': n2})
                    out.append({'id': iid[cid], 'type': 'I', 'value': i_h,
                                'node1': n2, 'node2': n1})
            elif tp == 'L':
                n1, n2 = c['node1'], c['node2']
                if force:
                    out.append({'id': rid[cid], 'type': 'I',
                                'value': i_state[cid], 'node1': n1, 'node2': n2})
                else:
                    r = cval_map[cid] / h_step
                    u_h = -r * i_state[cid]
                    out.append({'id': rid[cid], 'type': 'R', 'value': r,
                                'node1': n1, 'node2': lmid[cid]})
                    out.append({'id': lv[cid], 'type': 'V', 'value': u_h,
                                'node1': lmid[cid], 'node2': n2})
            elif tp in ('SW1', 'SW2'):
                fn = src_fns.get(cid)
                try:
                    val = float(fn(t)) if fn is not None else float(c.get('value') or 0.0)
                except (TypeError, ValueError):
                    val = 0.0
                if not math.isfinite(val):
                    val = 0.0
                n1, n2, n3 = c.get('node1'), c.get('node2'), c.get('node3')
                pair = None
                if tp == 'SW1':
                    if abs(val) > 1e-9:
                        pair = (n1, n2)
                elif abs(val - 1.0) <= 1e-9:
                    pair = (n1, n2)
                elif abs(val + 1.0) <= 1e-9:
                    pair = (n1, n3)
                if pair and pair[0] is not None and pair[1] is not None and pair[0] != pair[1]:
                    out.append({'id': cid, 'type': 'V', 'value': 0.0,
                                'node1': pair[0], 'node2': pair[1]})
            else:
                c2 = dict(c)
                if tp in ('V', 'I'):
                    fn = src_fns.get(cid)
                    if fn is not None:
                        c2['value'] = fn(t)
                        c2['mode'] = 'const'
                        c2.pop('func', None)
                out.append(c2)
        return out

    specs = _build_specs(comps, ground_node, observables)
    t_arr = []
    series_vals = {s['key']: [] for s in specs}

    for idx, tk in enumerate(ts):
        force = idx == 0 and bool(storages)
        if idx == 0:
            h_step = (ts[1] - ts[0]) if len(ts) > 1 else base_h
        else:
            h_step = ts[idx] - ts[idx - 1]
        prev_u = dict(u_state)
        prev_i = dict(i_state)

        try:
            step_comps = _build(tk, h_step, force)
        except EvalError as ex:
            d = ex.to_dict()
            d['warnings'] = warnings
            return d

        res = CircuitSolver(step_comps, ground_node).solve(tk)
        if not res.get('ok') and force:
            force = False
            try:
                step_comps = _build(tk, h_step, False)
            except EvalError as ex:
                d = ex.to_dict()
                d['warnings'] = warnings
                return d
            res = CircuitSolver(step_comps, ground_node).solve(tk)
        if not res.get('ok'):
            return _fail({'key': 'err.trg.solve_at',
                          'args': ['%.6g' % tk,
                                   res.get('errors') or [{'key': 'err.unknown_reason'}]]},
                         'E_TRG_SOLVE')

        nv = res.get('node_voltages') or {}
        cc = res.get('component_currents') or {}
        cv = res.get('component_voltages') or {}

        svals = {}
        for c, cval in storages:
            cid = c['id']
            n1, n2 = c['node1'], c['node2']
            u = nv.get(n1, 0.0) - nv.get(n2, 0.0)
            if c.get('type') == 'C':
                if force:
                    ic = cc.get(vid[cid], 0.0)
                else:
                    ic = cc.get(rid[cid], 0.0) - (cval / h_step) * prev_u[cid]
                svals[cid] = {'u': u, 'i': ic}
                u_state[cid] = u
            else:
                il = prev_i[cid] if force else cc.get(lv[cid], 0.0)
                svals[cid] = {'u': u, 'i': il}
                i_state[cid] = il

        t_arr.append(_finite(tk, 12))
        for spec in specs:
            val = _read_spec(spec, nv, cc, cv, svals)
            fv = _finite(val, 12)
            if fv is None:
                return _fail(_err('err.trg.nonfinite', '%.6g' % tk, spec['key']),
                             'E_TRG_NONFINITE')
            series_vals[spec['key']].append(fv)

    if len(specs) > MAX_CURVES_HINT:
        warnings.append(_err('err.trg.many_curves', len(specs)))

    series = [{'key': s['key'], 'label': s['label'], 'unit': s['unit'],
               'values': series_vals[s['key']]} for s in specs]
    storage_out = [{'id': c['id'], 'type': c.get('type'), 'value': cval,
                    'initial': init_map[c['id']]} for c, cval in storages]

    return {
        'ok': True,
        'errors': [],
        'warnings': warnings,
        't': t_arr,
        'series': series,
        't_start': t0,
        'points': len(t_arr),
        'step': _finite(base_h, 15),
        'method': 'backward_euler',
        'storage': storage_out,
    }

def _apply_switches_at(comps, t):
    """按 t 时刻展开 SW1/SW2：闭合用 0V 电压源短接，断开移除。

    求解器 CircuitSolver.__init__ 内部固定按 t=0 展开开关，无法感知仿真起点
    的开关状态；此处先按目标时刻手动展开，供稳态初值分析使用。
    """
    out = []
    for c in comps:
        if c.get('type') not in ('SW1', 'SW2'):
            out.append(c)
            continue
        try:
            val = float(compile_component(c)(t))
        except Exception:
            val = 0.0
        if not math.isfinite(val):
            val = 0.0
        n1, n2, n3 = c.get('node1'), c.get('node2'), c.get('node3')
        pair = None
        if c.get('type') == 'SW1':
            if abs(val) > 1e-9:
                pair = (n1, n2)
        elif abs(val - 1.0) <= 1e-9:
            pair = (n1, n2)
        elif abs(val + 1.0) <= 1e-9:
            pair = (n1, n3)
        if pair and pair[0] is not None and pair[1] is not None and pair[0] != pair[1]:
            out.append({'id': c.get('id'), 'type': 'V', 'value': 0.0,
                        'node1': pair[0], 'node2': pair[1]})
    return out


def compute_initial_steady(components, ground_node, t_start=0.0):
    """由 t_start 前一瞬的直流稳态计算各储能元件初始值。

    - 电容 C：视为开路，取其两端开路电压 u_C；
    - 电感 L：视为短路，取其短路电流 i_L。
    取 t_start 前一瞬（换路前）的开关状态，因此对「t≥t_start 才换路」的场景
    可直接得到换路前的稳态初值。返回 {'ok','initial','errors','warnings','t_pre'}。
    """
    comps = [dict(c) for c in (components or []) if isinstance(c, dict)]
    if not comps:
        return {'ok': False, 'errors': [_err('err.trg.empty')], 'warnings': [],
                'initial': {}, 'code': 'E_TRG_EMPTY'}

    t0 = _num(t_start)
    if t0 is None:
        t0 = 0.0
    eps = max(1e-9, abs(t0) * 1e-7)
    t_pre = t0 - eps

    storages = [c for c in comps if c.get('type') in ('C', 'L')]
    if not storages:
        return {'ok': False, 'errors': [_err('trg.no_storage')], 'warnings': [],
                'initial': {}, 'code': 'E_TRG_NO_STORAGE'}

    for c in storages:
        cid = c.get('id')
        n1, n2 = c.get('node1'), c.get('node2')
        if n1 is None or n2 is None:
            return {'ok': False, 'errors': [_err('err.trg.pin_open', cid)],
                    'warnings': [], 'initial': {}, 'code': 'E_TRG_STORAGE'}
        if n1 == n2:
            return {'ok': False, 'errors': [_err('err.trg.same_node', cid)],
                    'warnings': [], 'initial': {}, 'code': 'E_TRG_STORAGE'}
        cval = _num(c.get('value'))
        if cval is None or cval <= 0:
            label = _err('lib.C' if c.get('type') == 'C' else 'lib.L')
            return {'ok': False, 'errors': [_err('err.trg.value_zero', cid, label)],
                    'warnings': [], 'initial': {}, 'code': 'E_TRG_STORAGE'}

    try:
        dc = _apply_switches_at(comps, t_pre)
        r = solve_circuit(dc, ground_node, t_pre)
    except Exception as e:  # 稳态求解异常统一转为可国际化错误
        return {'ok': False, 'errors': [_err('err.trg.init_steady', str(e))],
                'warnings': [], 'initial': {}, 'code': 'E_TRG_STEADY'}
    if not r.get('ok'):
        errs = r.get('errors') or [_err('err.trg.init_steady', 'solve_failed')]
        return {'ok': False, 'errors': errs, 'warnings': [],
                'initial': {}, 'code': 'E_TRG_STEADY'}

    cc2 = r.get('component_currents') or {}
    cv = r.get('component_voltages') or {}
    initial = {}
    for c in storages:
        cid = c['id']
        if c.get('type') == 'C':
            initial[cid] = _finite(cv.get(cid, 0.0), 12)
        else:
            initial[cid] = _finite(cc2.get(cid, 0.0), 12)
    return {'ok': True, 'errors': [], 'warnings': [],
            'initial': initial, 't_pre': _finite(t_pre, 12)}