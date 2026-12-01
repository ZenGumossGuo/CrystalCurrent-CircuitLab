"""电路定理分析：叠加定理、戴维南/诺顿等效、最大功率传输、串并联等效。

与 HarmonyOS 端 CircuitTheorems.ets 保持一致的算法与返回字段。
本模块只做直流稳态分析：电容视为开路（0 A 电流源），电感视为短路（0 V 电压源）。
"""

import math

from circuit_solver import solve_circuit, compute_equiv_resistance


def copy_component(c):
    return dict(c)


def has_storage(components):
    return any(c.get('type') in ('C', 'L') for c in components)


def preprocess_storage(components):
    """直流稳态预处理：C -> 0A 电流源，L -> 0V 电压源（保留原 id）。"""
    out = []
    for c in components:
        c2 = dict(c)
        t = c2.get('type')
        if t == 'C':
            c2['type'] = 'I'
            c2['value'] = 0.0
        elif t == 'L':
            c2['type'] = 'V'
            c2['value'] = 0.0
        out.append(c2)
    return out


def _err(key, *args):
    return {'key': key, 'args': list(args)}


def _short_num(v):
    if not math.isfinite(v):
        return '—'
    a = abs(v)
    if a != 0 and (a < 1e-4 or a >= 1e6):
        return '%.3e' % v
    s = ('%.4f' % v).rstrip('0').rstrip('.')
    return s if s not in ('', '-0') else '0'


def _empty_super(errors):
    return {
        'ok': False, 'errors': errors, 'terms': [],
        'total_currents': {}, 'total_voltages': {}, 'component_ids': [],
    }


def solve_superposition(components, ground_node):
    """叠加定理：每次只保留一个独立源，其余电压源短路、电流源开路，受控源保留。"""
    component_ids = [c['id'] for c in components if c.get('type') != 'GND']
    source_ids = [c['id'] for c in components if c.get('type') in ('V', 'I')]

    if not source_ids:
        return _empty_super([_err('err.no_indep_source')])
    if len(source_ids) > 12:
        return _empty_super([_err('err.too_many_sources')])

    terms = []
    total_currents = {}
    total_voltages = {}

    for sid in source_ids:
        working = []
        source_type = 'V'
        for c in components:
            c2 = dict(c)
            if c2.get('id') == sid:
                source_type = c2.get('type')
            elif c2.get('type') in ('V', 'I'):
                c2['value'] = 0.0
            working.append(c2)

        prepared = preprocess_storage(working)
        r = solve_circuit(prepared, ground_node)
        if not r.get('ok'):
            errors = []
            for e in r.get('errors', []):
                errors.append(sid + ': ' + str(e))
            return _empty_super(errors)

        currents = {}
        voltages = {}
        for cid in component_ids:
            cur = r.get('component_currents', {}).get(cid, 0.0)
            vol = r.get('component_voltages', {}).get(cid, 0.0)
            currents[cid] = cur
            voltages[cid] = vol
            total_currents[cid] = total_currents.get(cid, 0.0) + cur
            total_voltages[cid] = total_voltages.get(cid, 0.0) + vol

        terms.append({
            'source_id': sid,
            'source_type': source_type,
            'currents': currents,
            'voltages': voltages,
        })

    return {
        'ok': True, 'errors': [], 'terms': terms,
        'total_currents': total_currents,
        'total_voltages': total_voltages,
        'component_ids': component_ids,
    }


def _kind_of_type(t):
    if t in ('R', 'R0', 'RV', 'RV0'):
        return 'R'
    if t == 'C':
        return 'C'
    if t == 'L':
        return 'L'
    return ''


def _combine_series(kind, v1, v2):
    if kind == 'C':
        return 1.0 / (1.0 / v1 + 1.0 / v2)
    return v1 + v2


def _combine_parallel(kind, v1, v2):
    if kind == 'C':
        return v1 + v2
    return 1.0 / (1.0 / v1 + 1.0 / v2)


def series_parallel_equivalent(components, node_a, node_b, kind):
    """串并联化简：先合并同一对结点上的并联元件，再合并度为 2 的内部结点上的串联元件。"""
    steps = []
    if not node_a or not node_b:
        return {'ok': False, 'value': 0, 'kind': kind, 'steps': steps,
                'errors': [_err('err.specify_nodes')]}
    if node_a == node_b:
        return {'ok': False, 'value': 0, 'kind': kind, 'steps': steps,
                'errors': [_err('err.same_nodes')]}

    edges = []
    for c in components:
        if _kind_of_type(c.get('type')) != kind:
            continue
        n1 = c.get('node1')
        n2 = c.get('node2')
        if n1 is None or n2 is None or n1 == n2:
            continue
        val = c.get('value') or 0.0
        if not (val > 0):
            continue
        edges.append({'id': c['id'], 'a': n1, 'b': n2, 'value': val})

    if not edges:
        return {'ok': False, 'value': 0, 'kind': kind, 'steps': steps,
                'errors': [_err('err.sp_no_element')]}

    guard = 0
    while guard < 400:
        guard += 1
        changed = False

        for i in range(len(edges)):
            if changed:
                break
            for j in range(i + 1, len(edges)):
                if changed:
                    break
                e1 = edges[i]
                e2 = edges[j]
                same_pair = ((e1['a'] == e2['a'] and e1['b'] == e2['b']) or
                             (e1['a'] == e2['b'] and e1['b'] == e2['a']))
                if same_pair:
                    nv = _combine_parallel(kind, e1['value'], e2['value'])
                    steps.append('(' + e1['id'] + ' ∥ ' + e2['id'] + ') = ' + _short_num(nv))
                    edges[i] = {'id': '(' + e1['id'] + '∥' + e2['id'] + ')',
                                'a': e1['a'], 'b': e1['b'], 'value': nv}
                    edges.pop(j)
                    changed = True
        if changed:
            continue

        nodes = []
        for e in edges:
            if e['a'] not in nodes:
                nodes.append(e['a'])
            if e['b'] not in nodes:
                nodes.append(e['b'])

        for v in nodes:
            if changed:
                break
            if v == node_a or v == node_b:
                continue
            inc = [ei for ei, e in enumerate(edges) if e['a'] == v or e['b'] == v]
            if len(inc) != 2:
                continue
            e1 = edges[inc[0]]
            e2 = edges[inc[1]]
            o1 = e1['b'] if e1['a'] == v else e1['a']
            o2 = e2['b'] if e2['a'] == v else e2['a']
            if o1 == v or o2 == v or o1 == o2:
                continue
            nv = _combine_series(kind, e1['value'], e2['value'])
            steps.append('(' + e1['id'] + ' + ' + e2['id'] + ') = ' + _short_num(nv))
            for idx in sorted(inc, reverse=True):
                edges.pop(idx)
            edges.append({'id': '(' + e1['id'] + '+' + e2['id'] + ')',
                          'a': o1, 'b': o2, 'value': nv})
            changed = True

    if len(edges) != 1:
        return {'ok': False, 'value': 0, 'kind': kind, 'steps': steps,
                'errors': [_err('err.sp_not_simple')]}

    last = edges[0]
    is_ab = ((last['a'] == node_a and last['b'] == node_b) or
             (last['a'] == node_b and last['b'] == node_a))
    if not is_ab:
        return {'ok': False, 'value': 0, 'kind': kind, 'steps': steps,
                'errors': [_err('err.sp_not_simple')]}

    steps.append(kind + '_eq = ' + _short_num(last['value']))
    return {'ok': True, 'value': last['value'], 'kind': kind, 'steps': steps, 'errors': []}


def direct_warnings(components, node_a, node_b):
    """检测直接跨接在 A、B 之间的电阻/电感，提示先替换为 OC 开路端口。"""
    ids = []
    for c in components:
        n1 = c.get('node1')
        n2 = c.get('node2')
        if n1 is None or n2 is None:
            continue
        if c.get('type') not in ('R', 'R0', 'RV', 'RV0', 'L'):
            continue
        if (n1 == node_a and n2 == node_b) or (n1 == node_b and n2 == node_a):
            ids.append(c['id'])
    if ids:
        return [_err('theorem.ab_direct', ', '.join(ids))]
    return []


def _external_req(components, ground_node, node_a, node_b):
    comps = preprocess_storage(components)
    r = compute_equiv_resistance(comps, ground_node, node_a, node_b)
    if r.get('ok'):
        return r.get('resistance', 0.0)
    return 0.0


PORT_STRIP_TYPES = ('R', 'R0', 'RV', 'RV0', 'L')


def _strip_port_elements(components, node_a, node_b):
    """移除直接跨接在 A、B 之间的电阻/电感（待求支路），避免戴维南开路电压被负载漏电影响。"""
    kept, removed = [], []
    for c in components:
        t = c.get('type')
        n1, n2 = c.get('node1'), c.get('node2')
        if (t in PORT_STRIP_TYPES and n1 is not None and n2 is not None and
                ((n1 == node_a and n2 == node_b) or (n1 == node_b and n2 == node_a))):
            removed.append(c.get('id'))
            continue
        kept.append(c)
    return kept, removed


def compute_thevenin(components, ground_node, node_a, node_b, req_method='auto'):
    """戴维南等效：开路电压 U_oc、短路电流 I_sc、等效电阻 R_eq、最大功率 P_max。"""
    samples = []
    base_result = {
        'ok': False, 'errors': [], 'warnings': [], 'uoc': 0.0, 'isc': 0.0,
        'req': 0.0, 'method': req_method, 'p_max': -1.0, 'rl_samples': samples,
    }

    if not node_a or not node_b:
        base_result['errors'] = [_err('err.specify_nodes')]
        return base_result
    if node_a == node_b:
        base_result['errors'] = [_err('err.same_nodes')]
        return base_result
    if not components:
        base_result['errors'] = [_err('err.no_component')]
        return base_result

    warnings = direct_warnings(components, node_a, node_b)
    removed_ids = []

    base = preprocess_storage(components)
    work, removed_ids = _strip_port_elements(base, node_a, node_b)

    def _open_solve(comps):
        oc = [dict(c) for c in comps]
        oc.append({'id': '_thevenin_open', 'type': 'I', 'value': 0.0,
                   'node1': node_a, 'node2': node_b, 'control_component': None})
        return solve_circuit(oc, ground_node)

    r_open = _open_solve(work)
    if removed_ids and not r_open.get('ok'):
        work = base
        removed_ids = []
        r_open = _open_solve(base)
    if not r_open.get('ok'):
        base_result['errors'] = list(r_open.get('errors', []))
        base_result['warnings'] = warnings
        return base_result

    if removed_ids:
        warnings = [_err('theorem.ab_removed', ', '.join(str(i) for i in removed_ids))]
    base = work

    nv = r_open.get('node_voltages', {})
    uoc = nv.get(node_a, 0.0) - nv.get(node_b, 0.0)

    short_comps = [dict(c) for c in base]
    short_comps.append({'id': '_thevenin_short', 'type': 'V', 'value': 0.0,
                        'node1': node_a, 'node2': node_b, 'control_component': None})
    r_short = solve_circuit(short_comps, ground_node)
    isc = 0.0
    isc_ok = False
    if r_short.get('ok'):
        isc = r_short.get('component_currents', {}).get('_thevenin_short', 0.0)
        isc_ok = True

    errors = []
    req = 0.0
    method = req_method

    if req_method == 'uoc_isc':
        if not isc_ok:
            errors.append(_err('err.isc_fail'))
        elif abs(isc) < 1e-12:
            req = -1.0
        else:
            req = uoc / isc
            if req < 0:
                req = -req
    elif req_method == 'series':
        sp = series_parallel_equivalent(base, node_a, node_b, 'R')
        if sp['ok']:
            req = sp['value']
            method = 'series'
        else:
            req = _external_req(base, ground_node, node_a, node_b)
            method = 'external'
    elif req_method == 'external':
        req = _external_req(base, ground_node, node_a, node_b)
        method = 'external'
    else:
        sp = series_parallel_equivalent(base, node_a, node_b, 'R')
        if sp['ok']:
            req = sp['value']
            method = 'series'
        else:
            req = _external_req(base, ground_node, node_a, node_b)
            method = 'external'

    if req < 0:
        errors.append(_err('err.req_infinite'))
        req = 0.0

    p_max = -1.0
    if req > 0:
        p_max = uoc * uoc / (4 * req)
        for k in (0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10):
            rl = req * k
            denom = req + rl
            power = (uoc / denom) * (uoc / denom) * rl if denom != 0 else 0.0
            samples.append({'rl': rl, 'power': power})

    # 原电路 vs 等效电路：外接同一负载时的端口量对比（教学验证）
    verify = []
    if req > 0 and not errors:
        for k in (0.5, 1.0, 2.0):
            rl = req * k
            trial = [dict(c) for c in base]
            trial.append({'id': '_thev_load', 'type': 'R', 'value': rl,
                          'node1': node_a, 'node2': node_b, 'control_component': None})
            rr = solve_circuit(trial, ground_node)
            denom = req + rl
            if not rr.get('ok') or denom == 0:
                continue
            nv2 = rr.get('node_voltages', {})
            u_orig = nv2.get(node_a, 0.0) - nv2.get(node_b, 0.0)
            i_orig = rr.get('component_currents', {}).get('_thev_load', 0.0)
            u_eq = uoc * rl / denom
            i_eq = uoc / denom
            p_eq = i_eq * i_eq * rl
            verify.append({
                'rl': rl,
                'u_orig': u_orig, 'i_orig': i_orig, 'p_orig': u_orig * i_orig,
                'u_eq': u_eq, 'i_eq': i_eq, 'p_eq': p_eq,
                'u_diff': u_orig - u_eq, 'p_diff': u_orig * i_orig - p_eq,
            })

    return {
        'ok': len(errors) == 0,
        'errors': errors,
        'warnings': warnings,
        'uoc': uoc,
        'isc': isc,
        'req': req,
        'method': method,
        'p_max': p_max,
        'rl_samples': samples,
        'verify': verify,
        'removed': removed_ids,
    }


LOAD_TYPES = ('RV', 'RV0')


def compute_max_power_load(components, ground_node, comp_id, req_method='auto'):
    """可变电阻负载的最大功率：剔除该元件后，以它两端为端口求戴维南等效。"""
    result = {
        'ok': False, 'errors': [], 'warnings': [],
        'load_id': comp_id or '', 'node_a': '', 'node_b': '',
        'uoc': 0.0, 'isc': 0.0, 'req': 0.0, 'rl_opt': -1.0,
        'method': req_method, 'p_max': -1.0, 'rl_samples': [],
    }

    if not comp_id:
        result['errors'] = [_err('err.var_unspecified')]
        return result

    target = None
    for c in components:
        if c.get('id') == comp_id:
            target = c
            break
    if target is None:
        result['errors'] = [_err('err.var_missing')]
        return result
    if target.get('type') not in LOAD_TYPES:
        result['errors'] = [_err('err.var_wrong_type')]
        return result

    node_a = target.get('node1')
    node_b = target.get('node2')
    result['node_a'] = node_a or ''
    result['node_b'] = node_b or ''
    if not node_a or not node_b:
        result['errors'] = [_err('err.var_unconnected')]
        return result
    if node_a == node_b:
        result['errors'] = [_err('err.same_nodes')]
        return result

    rest = [dict(c) for c in components if c.get('id') != comp_id]
    th = compute_thevenin(rest, ground_node, node_a, node_b, req_method)

    result['uoc'] = th.get('uoc', 0.0)
    result['isc'] = th.get('isc', 0.0)
    result['req'] = th.get('req', 0.0)
    result['method'] = th.get('method', req_method)
    result['p_max'] = th.get('p_max', -1.0)
    result['rl_samples'] = th.get('rl_samples', [])
    result['warnings'] = th.get('warnings', [])
    result['errors'] = th.get('errors', [])
    result['ok'] = bool(th.get('ok'))
    if result['ok'] and result['p_max'] >= 0:
        result['rl_opt'] = result['req']
    return result


def compute_norton(components, ground_node, node_a, node_b, req_method='auto'):
    """诺顿等效：短路电流 I_sc 与 R_eq 并联。"""
    th = compute_thevenin(components, ground_node, node_a, node_b, req_method)
    if not th['ok']:
        return {'ok': False, 'errors': th['errors'], 'warnings': th['warnings'],
                'isc': 0.0, 'req': 0.0, 'method': th['method']}

    isc = th['isc']
    if abs(isc) < 1e-15 and th['req'] > 0:
        isc = th['uoc'] / th['req']

    if th['req'] == 0 and abs(isc) < 1e-15:
        return {'ok': False, 'errors': [_err('err.norton_degenerate')],
                'warnings': th['warnings'], 'isc': 0.0, 'req': 0.0,
                'method': th['method']}

    return {'ok': True, 'errors': [], 'warnings': th['warnings'],
            'isc': isc, 'req': th['req'], 'method': th['method']}


def storage_display(value, kind):
    """储能元件换算显示：C 用 F/mF/µF/nF/pF，L 用 H/mH/µH/nH。"""
    if not math.isfinite(value):
        return '—'
    a = abs(value)
    div = 1.0
    unit = 'F' if kind == 'C' else 'H'
    if kind == 'C':
        if a >= 1:
            div, unit = 1.0, 'F'
        elif a >= 1e-3:
            div, unit = 1e-3, 'mF'
        elif a >= 1e-6:
            div, unit = 1e-6, 'µF'
        elif a >= 1e-9:
            div, unit = 1e-9, 'nF'
        else:
            div, unit = 1e-12, 'pF'
    else:
        if a >= 1:
            div, unit = 1.0, 'H'
        elif a >= 1e-3:
            div, unit = 1e-3, 'mH'
        elif a >= 1e-6:
            div, unit = 1e-6, 'µH'
        else:
            div, unit = 1e-9, 'nH'
    return ('%.4f' % (value / div)) + ' ' + unit