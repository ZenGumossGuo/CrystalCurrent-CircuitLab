# -*- coding: utf-8 -*-
"""二阶（及以上）动态电路解析分析。

探针法：对每个状态变量施加单位扰动，用 CircuitSolver 求解线性网络，
得到状态空间矩阵 A/B，再做特征分析、阻尼判别、数值积分与解析表达式。
"""

import math

import numpy as np

from circuit_solver import CircuitSolver, precheck

TOL = 1e-9
MAX_POINTS = 2001
STORAGE_TYPES = ('C', 'L')
INDEP_SOURCE_TYPES = ('V', 'I')


def _err(key, *args):
    return {'key': key, 'args': list(args)}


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


def _collect_storages(components):
    out = []
    for c in components:
        if c.get('type') in STORAGE_TYPES:
            val = _num(c.get('value'))
            if val is None or val <= 0:
                continue
            out.append((c, val))
    return out


def _probe_components(components, state_vec, storage_idx, src_id=None, src_val=0.0):
    out = []
    for c in components:
        tp = c.get('type')
        cid = c.get('id')
        if tp in INDEP_SOURCE_TYPES:
            val = src_val if cid == src_id else 0.0
            out.append({'id': cid, 'type': tp, 'value': val,
                        'node1': c.get('node1'), 'node2': c.get('node2')})
        elif tp == 'C':
            k = storage_idx[cid]
            out.append({'id': cid, 'type': 'V', 'value': state_vec[k],
                        'node1': c.get('node1'), 'node2': c.get('node2')})
        elif tp == 'L':
            k = storage_idx[cid]
            out.append({'id': cid, 'type': 'I', 'value': state_vec[k],
                        'node1': c.get('node1'), 'node2': c.get('node2')})
        else:
            out.append(dict(c))
    return out


def _dx_from_res(res, storages):
    cc = res.get('component_currents') or {}
    cv = res.get('component_voltages') or {}
    dx = []
    for c, val in storages:
        cid = c['id']
        if c.get('type') == 'C':
            dx.append(cc.get(cid, 0.0) / val)
        else:
            dx.append(cv.get(cid, 0.0) / val)
    return dx


def _build_A(components, ground_node, storages):
    n = len(storages)
    idx = {c['id']: i for i, (c, _) in enumerate(storages)}
    A = np.zeros((n, n))
    for k in range(n):
        vec = [0.0] * n
        vec[k] = 1.0
        comps = _probe_components(components, vec, idx)
        res = CircuitSolver(comps, ground_node).solve(0.0)
        if not res.get('ok'):
            return None, _err('err.so.nonstandard')
        dx = _dx_from_res(res, storages)
        for i in range(n):
            A[i, k] = dx[i]
    return A, None


def _build_B(components, ground_node, storages, sources):
    n = len(storages)
    p = len(sources)
    idx = {c['id']: i for i, (c, _) in enumerate(storages)}
    B = np.zeros((n, p))
    zero = [0.0] * n
    for j, s in enumerate(sources):
        comps = _probe_components(components, zero, idx, s.get('id'), 1.0)
        res = CircuitSolver(comps, ground_node).solve(0.0)
        if not res.get('ok'):
            return None, _err('err.so.nonstandard')
        dx = _dx_from_res(res, storages)
        for i in range(n):
            B[i, j] = dx[i]
    return B, None


def _classify(A, omega0, alpha):
    tr = float(np.trace(A))
    det = float(np.linalg.det(A))
    eig = np.linalg.eigvals(A)
    roots = [{'re': float(e.real), 'im': float(e.imag)} for e in eig]
    scale = max(1.0, abs(omega0), abs(alpha))
    if abs(alpha) <= TOL * scale:
        kind = 'undamped'
    elif omega0 <= TOL * scale:
        kind = 'overdamped'
    else:
        zeta = alpha / omega0
        if zeta > 1 + TOL:
            kind = 'overdamped'
        elif abs(zeta - 1.0) <= TOL:
            kind = 'critical'
        else:
            kind = 'underdamped'
    zeta = (alpha / omega0) if omega0 > TOL * scale else float('inf')
    omega_d = omega0 * math.sqrt(max(0.0, 1.0 - zeta * zeta)) if math.isfinite(zeta) else 0.0
    return {
        'tr': tr, 'det': det, 'eig': eig, 'roots': roots,
        'kind': kind, 'zeta': zeta, 'omega_d': omega_d,
    }


def _fmt_num(x, nd=4):
    if x is None or not math.isfinite(float(x)):
        return '0'
    v = float(x)
    if abs(v) < 1e-12:
        return '0'
    s = ('%.' + str(nd) + 'g') % v
    return s


def _expr_second(x_ss, C1, D1, cls, alpha, omega0, omega_d):
    if cls['kind'] == 'underdamped':
        A = C1
        B = (D1 + alpha * C1) / omega_d if omega_d > 0 else 0.0
        s = '%s + e^(-%st)[%scos(%st) + %ssin(%st)]' % (
            _fmt_num(x_ss), _fmt_num(alpha), _fmt_num(A), _fmt_num(omega_d),
            _fmt_num(B), _fmt_num(omega_d))
        return s
    if cls['kind'] == 'critical':
        A = C1
        B = D1 + alpha * C1
        s = '%s + (%s + %st)e^(-%st)' % (
            _fmt_num(x_ss), _fmt_num(A), _fmt_num(B), _fmt_num(alpha))
        return s
    if cls['kind'] == 'undamped':
        A = C1
        B = D1 / omega0 if omega0 > 0 else 0.0
        s = '%s + %scos(%st) + %ssin(%st)' % (
            _fmt_num(x_ss), _fmt_num(A), _fmt_num(omega0),
            _fmt_num(B), _fmt_num(omega0))
        return s
    l1 = cls['roots'][0]
    l2 = cls['roots'][1] if len(cls['roots']) > 1 else cls['roots'][0]
    r1 = complex(l1['re'], l1['im'])
    r2 = complex(l2['re'], l2['im'])
    if abs(r1 - r2) < 1e-12:
        r2 = r1 * (1 + 1e-6)
    A = (D1 - r2 * C1) / (r1 - r2)
    B = (r1 * C1 - D1) / (r1 - r2)
    return '%s + %se^(%st) + %se^(%st)' % (
        _fmt_num(x_ss), _fmt_num(A.real), _fmt_num(r1.real),
        _fmt_num(B.real), _fmt_num(r2.real))


def _simulate_rk4(A, x0, ts, u_term):
    xs = [np.array(x0, dtype=float)]
    for i in range(1, len(ts)):
        h = ts[i] - ts[i - 1]
        x = xs[-1]
        k1 = A @ x + u_term
        k2 = A @ (x + 0.5 * h * k1) + u_term
        k3 = A @ (x + 0.5 * h * k2) + u_term
        k4 = A @ (x + h * k3) + u_term
        xs.append(x + (h / 6.0) * (k1 + 2 * k2 + 2 * k3 + k4))
    return xs


def _default_t_end(alpha, omega0):
    if omega0 > 0 and alpha <= 0:
        return 6.0 * 2.0 * math.pi / omega0
    if alpha > 0:
        return 6.0 / alpha
    return 1.0


def solve_second_order(components, ground_node, initial=None,
                       t_end=None, points=241, drive=None):
    components = [dict(c) for c in (components or [])]
    if not components:
        return {'ok': False, 'errors': [_err('err.so.no_storage')], 'warnings': []}
    storages = _collect_storages(components)
    if not storages:
        return {'ok': False, 'errors': [_err('err.so.no_storage')], 'warnings': []}
    n = len(storages)
    idx = {c['id']: i for i, (c, _) in enumerate(storages)}

    init = [0.0] * n
    if isinstance(initial, dict):
        for k, v in initial.items():
            key = str(k)
            if key in idx:
                fv = _num(v)
                if fv is not None:
                    init[idx[key]] = fv

    chk = precheck(components, ground_node) or {}
    warnings = list(chk.get('warnings') or [])

    A, aerr = _build_A(components, ground_node, storages)
    if aerr is not None:
        return {'ok': False, 'errors': [aerr], 'warnings': warnings,
                'diagnostics': chk}

    sources = [c for c in components if c.get('type') in INDEP_SOURCE_TYPES]
    if sources:
        B, berr = _build_B(components, ground_node, storages, sources)
        if berr is not None:
            return {'ok': False, 'errors': [berr], 'warnings': warnings,
                    'diagnostics': chk}
    else:
        B = np.zeros((n, 0))

    alpha = -float(np.trace(A)) / 2.0
    det = float(np.linalg.det(A))
    omega0 = math.sqrt(abs(det)) if det != 0 else 0.0
    cls = _classify(A, omega0, alpha)

    u_vec = np.zeros(len(sources))
    if isinstance(drive, dict) and drive.get('type') == 'step':
        sid = drive.get('id')
        amp = _num(drive.get('value'))
        if amp is None:
            amp = 1.0
        for j, s in enumerate(sources):
            if s.get('id') == sid:
                u_vec[j] = amp
    u_term = (B @ u_vec) if len(sources) else np.zeros(n)
    try:
        x_ss = -np.linalg.solve(A, u_term) if n else np.zeros(0)
    except np.linalg.LinAlgError:
        x_ss = np.zeros(n)
    if not np.all(np.isfinite(x_ss)):
        x_ss = np.zeros(n)

    if t_end is None:
        t_end = _default_t_end(alpha, omega0)
    t_end = _num(t_end)
    if t_end is None or t_end <= 0:
        t_end = _default_t_end(alpha, omega0)
    pts = int(points) if points else 241
    pts = max(3, min(MAX_POINTS, pts))
    ts = [t_end * i / (pts - 1) for i in range(pts)]

    xs = _simulate_rk4(A, init, ts, u_term)

    series = []
    for i, (c, val) in enumerate(storages):
        cid = c['id']
        is_c = c.get('type') == 'C'
        key = ('u_%s' % cid) if is_c else ('i_%s' % cid)
        series.append({
            'key': key,
            'label': key,
            'unit': 'V' if is_c else 'A',
            'values': [_finite(row[i], 12) for row in xs],
        })

    dx0 = A @ np.array(init, dtype=float) + u_term
    expression = {}
    if n == 2:
        for i, (c, val) in enumerate(storages):
            cid = c['id']
            key = ('u_%s' % cid) if c.get('type') == 'C' else ('i_%s' % cid)
            C1 = init[i] - x_ss[i]
            D1 = float(dx0[i])
            expression[key] = '%s(t) = %s' % (
                key, _expr_second(float(x_ss[i]), C1, D1, cls, alpha, omega0,
                                  cls['omega_d']))
        expression['note'] = '全响应 = 稳态分量 + 瞬态分量'

    key_points = []
    for i, t in enumerate(ts):
        if i == 0 or i == len(ts) - 1:
            key_points.append({'t': _finite(t, 12),
                               'values': {s['key']: s['values'][i] for s in series}})
    if cls['kind'] == 'underdamped' and len(ts) > 2:
        imax = max(range(len(ts)), key=lambda j: abs(series[0]['values'][j] or 0.0))
        if 0 < imax < len(ts) - 1:
            key_points.append({'t': _finite(ts[imax], 12),
                               'values': {s['key']: s['values'][imax] for s in series}})

    envelope = None
    if cls['kind'] in ('underdamped', 'critical') and alpha > 0:
        envelope = {'decay': _finite(alpha, 12), 'curves': [s['key'] for s in series]}

    state_vars = []
    for i, (c, val) in enumerate(storages):
        is_c = c.get('type') == 'C'
        cid = c['id']
        key = ('u_%s' % cid) if is_c else ('i_%s' % cid)
        state_vars.append({
            'id': cid,
            'kind': 'u_C' if is_c else 'i_L',
            'symbol': key,
            'unit': 'V' if is_c else 'A',
            'value': _finite(val, 12),
            'initial': _finite(init[i], 12),
        })

    return {
        'ok': True,
        'errors': [],
        'warnings': warnings,
        'diagnostics': chk,
        'order': n,
        'state_vars': state_vars,
        'damping': {
            'type': cls['kind'],
            'alpha': _finite(alpha, 12),
            'omega0': _finite(omega0, 12),
            'omega_d': _finite(cls['omega_d'], 12),
            'zeta': _finite(cls['zeta'], 12) if math.isfinite(cls['zeta']) else None,
            'roots': [{'re': _finite(r['re'], 12), 'im': _finite(r['im'], 12)}
                      for r in cls['roots']],
        },
        'A': [[_finite(v, 12) for v in row] for row in A.tolist()],
        'steady': [_finite(v, 12) for v in x_ss.tolist()],
        'expression': expression,
        't': [_finite(t, 12) for t in ts],
        'series': series,
        'key_points': key_points,
        'envelope': envelope,
    }


def step_response(components, ground_node, source_id, amp=1.0, **kw):
    kw = dict(kw)
    kw['drive'] = {'type': 'step', 'id': source_id, 'value': amp}
    return solve_second_order(components, ground_node, **kw)


def impulse_response(components, ground_node, source_id, amp=1.0, **kw):
    kw = dict(kw)
    kw['drive'] = {'type': 'step', 'id': source_id, 'value': amp}
    base = solve_second_order(components, ground_node, **kw)
    if not base.get('ok'):
        return base
    ts = base.get('t') or []
    out = dict(base)
    out_series = []
    for s in base.get('series') or []:
        vals = s.get('values') or []
        d = []
        for i in range(len(vals)):
            if i == 0:
                d.append(0.0 if len(vals) < 2 else _finite(
                    ((vals[1] or 0.0) - (vals[0] or 0.0)) / (ts[1] - ts[0]), 12))
            else:
                d.append(_finite(((vals[i] or 0.0) - (vals[i - 1] or 0.0)) /
                                 (ts[i] - ts[i - 1]), 12))
        out_series.append({'key': s['key'], 'label': s['label'],
                           'unit': s['unit'], 'values': d})
    out['series'] = out_series
    out['impulse'] = True
    return out