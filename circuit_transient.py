"""一阶电路的暂态分析（三要素法）。

f(t) = f(∞) + [f(0+) − f(∞)]·e^(−t/τ)

三要素来源：
  稳态值 f(∞)  —— 把电容看作开路、电感看作短路后做直流稳态求解
  时间常数 τ   —— 从储能元件两端看进去的等效电阻 R_eq
                  电容 τ = R_eq·C，电感 τ = L/R_eq
  初始值 f(0+) —— 由用户给定（切换前的储能状态）
"""

import math

from circuit_solver import solve_circuit, compute_equiv_resistance


def _err(key, *args):
    """可国际化错误：返回 {key, args}，由前端 i18nMsg() 按当前语言翻译。"""
    return {'key': key, 'args': list(args)}


def _finite(v, nd=6):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    return round(f, nd)


def solve_transient(components, ground_node, storage_id=None,
                    initial=None, points=121):
    comps = [c for c in (components or []) if isinstance(c, dict)]
    storages = [c for c in comps if c.get('type') in ('C', 'L')]

    if storage_id:
        target = next((c for c in storages if c.get('id') == storage_id), None)
        if target is None:
            return {'ok': False, 'errors': [_err('err.tr.not_storage', storage_id)]}
    else:
        if not storages:
            return {'ok': False, 'errors': [_err('err.tr.no_storage')]}
        if len(storages) > 1:
            return {'ok': False, 'errors': [
                _err('err.tr.multi_storage')]}
        target = storages[0]

    cid = target.get('id')
    is_cap = target.get('type') == 'C'
    n_a, n_b = target.get('node1'), target.get('node2')
    if n_a is None or n_b is None:
        return {'ok': False, 'errors': [_err('err.tr.pin_open', cid)]}
    if n_a == n_b:
        return {'ok': False, 'errors': [_err('err.tr.same_node', cid)]}
    try:
        cval = float(target.get('value') or 0.0)
    except (TypeError, ValueError):
        cval = 0.0
    if cval <= 0:
        label = _err('lib.C' if is_cap else 'lib.L')
        return {'ok': False, 'errors': [_err('err.tr.value_zero', cid, label)]}

    dc = solve_circuit(comps, ground_node)
    if not dc.get('ok'):
        return {'ok': False, 'errors': dc.get('errors') or [_err('err.tr.dc_fail')],
                'warnings': dc.get('warnings') or []}
    if is_cap:
        f_inf = dc['component_voltages'].get(cid, 0.0)
    else:
        f_inf = dc['component_currents'].get(cid, 0.0)

    # 求储能元件两端的等效电阻：被测电感必须移除（直流下相当于短路）
    probe = comps if is_cap else [c for c in comps if c.get('id') != cid]
    req = compute_equiv_resistance(probe, ground_node, n_a, n_b)
    if not req.get('ok'):
        return {'ok': False, 'errors': [
            _err('err.tr.req_fail',
                 req.get('errors') or [_err('err.unknown_reason')])]}
    r_eq = req.get('resistance')
    if r_eq is None or not math.isfinite(r_eq) or abs(r_eq) < 1e-12:
        return {'ok': False, 'errors': [_err('err.tr.req_zero')]}
    if r_eq < 0:
        return {'ok': False, 'errors': [
            _err('err.tr.req_neg')]}

    tau = r_eq * cval if is_cap else cval / r_eq
    if not math.isfinite(tau) or tau <= 0:
        return {'ok': False, 'errors': [_err('err.tr.tau_bad')]}

    try:
        f0 = float(initial) if initial is not None and initial != '' else 0.0
    except (TypeError, ValueError):
        f0 = 0.0
    if not math.isfinite(f0):
        f0 = 0.0

    n = max(11, min(601, int(points or 121)))
    t_end = 5.0 * tau
    samples = []
    for i in range(n):
        t = t_end * i / (n - 1)
        y = f_inf + (f0 - f_inf) * math.exp(-t / tau)
        samples.append({'t': _finite(t, 8), 'y': _finite(y, 8)})

    def at(k):
        t = k * tau
        return {'k': k, 't': _finite(t, 8),
                'y': _finite(f_inf + (f0 - f_inf) * math.exp(-k), 8)}

    # 另一个状态量的初始值：i_C(0+) 或 u_L(0+)
    other0 = None
    other_unit = None
    if is_cap:
        other0 = (f_inf - f0) / r_eq if r_eq else None
        other_unit = 'A'
    else:
        other0 = (f_inf - f0) * r_eq
        other_unit = 'V'

    return {
        'ok': True,
        'errors': [],
        'warnings': dc.get('warnings') or [],
        'storage_id': cid,
        'storage_type': target.get('type'),
        'storage_value': cval,
        'node_a': n_a,
        'node_b': n_b,
        'r_eq': _finite(r_eq),
        'tau': _finite(tau),
        'f0': _finite(f0),
        'f_inf': _finite(f_inf),
        'unit': 'V' if is_cap else 'A',
        'symbol': 'u_C' if is_cap else 'i_L',
        'other0': _finite(other0),
        'other_unit': other_unit,
        't_end': _finite(t_end),
        'samples': samples,
        'key_points': [at(0.0), at(1.0), at(3.0), at(5.0)],
    }