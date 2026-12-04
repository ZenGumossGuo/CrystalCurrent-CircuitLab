# -*- coding: utf-8 -*-
"""交流扩展分析（1.0.6 新增）。

统一口径：幅值基计算，返回同时给 rms 字段；公式里出现 U² 时用有效值
（rms）。所有函数复用 circuit_ac.ACSolver，不做第二套复数 MNA。
"""

import cmath
import math

from circuit_ac import ACSolver

TOL = 1e-9


def _err(key, *args):
    return {'key': key, 'args': list(args)}


def _finite(v, nd=6):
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


def _zero_sources(components):
    out = []
    for c in components:
        tp = c.get('type')
        c2 = dict(c)
        if tp in ('V', 'I'):
            c2['value'] = 0.0
            c2['phase'] = 0.0
            c2['mode'] = 'const'
            c2.pop('func', None)
        out.append(c2)
    return out


def _fresh_id(components, base):
    used = set()
    for c in components:
        if c.get('id') is not None:
            used.add(c['id'])
    name = base
    i = 0
    while name in used:
        i += 1
        name = '%s#%d' % (base, i)
    return name


def _node_map(res):
    out = {}
    for nd in res.get('node_voltages') or []:
        v = nd.get('voltage') or {}
        out[nd.get('node')] = cmath.rect(
            float(v.get('mag') or 0.0), math.radians(float(v.get('phase') or 0.0)))
    return out


def _z_fields(z):
    r = z.real
    x = z.imag
    mag = abs(z)
    phase = math.degrees(cmath.phase(z)) if mag > 1e-15 else 0.0
    if mag <= 1e-15:
        nature = 'resistive'
    elif abs(x) <= 1e-9 * max(1.0, abs(r)):
        nature = 'resistive'
    else:
        nature = 'inductive' if x > 0 else 'capacitive'
    y = (1.0 / z) if mag > 1e-15 else complex(0.0, 0.0)
    g = y.real
    b = y.imag
    y_nature = 'resistive'
    if abs(b) > 1e-9 * max(1.0, abs(g)):
        y_nature = 'inductive' if b < 0 else 'capacitive'
    converted = {
        'R_eq': _finite(1.0 / g) if abs(g) > 1e-15 else None,
        'X_eq': _finite(-1.0 / b) if abs(b) > 1e-15 else None,
    }
    return {
        'Z': {'re': _finite(r), 'im': _finite(x), 'mag': _finite(mag),
              'phase': _finite(phase), 'R': _finite(r), 'X': _finite(x),
              'nature': nature},
        'Y': {'re': _finite(g), 'im': _finite(b), 'mag': _finite(abs(y)),
              'phase': _finite(math.degrees(cmath.phase(y))) if abs(y) > 1e-15 else 0.0,
              'G': _finite(g), 'B': _finite(b), 'nature': y_nature},
        'triangle': {'R': _finite(r), 'X': _finite(x), 'mag_Z': _finite(mag),
                     'phi_deg': _finite(phase)},
        'converted': converted,
    }


def _elements(components, omega):
    out = []
    for c in components:
        t = c.get('type')
        if t not in ('R', 'L', 'C'):
            continue
        val = _num(c.get('value'))
        if val is None or val <= 0:
            continue
        if t == 'L':
            xl = omega * val
            out.append({'id': c.get('id'), 'type': t, 'value': _finite(val),
                        'X_L': _finite(xl), 'B_L': _finite(1.0 / xl) if xl > 0 else None,
                        'X_C': None, 'B_C': None, 'phase_rel': 90.0})
        elif t == 'C':
            xc = 1.0 / (omega * val) if omega * val > 0 else None
            out.append({'id': c.get('id'), 'type': t, 'value': _finite(val),
                        'X_L': None, 'B_L': None,
                        'X_C': _finite(xc), 'B_C': _finite(omega * val), 'phase_rel': -90.0})
        else:
            out.append({'id': c.get('id'), 'type': t, 'value': _finite(val),
                        'X_L': None, 'B_L': None, 'X_C': None, 'B_C': None,
                        'phase_rel': 0.0})
    return out


def impedance_admittance(components, ground_node, freq, node_a, node_b):
    freq = _num(freq)
    if freq is None or freq <= 0:
        return {'ok': False, 'errors': [_err('err.ac.freq')], 'warnings': []}
    if node_a is None or node_b is None:
        return {'ok': False, 'errors': [_err('err.specify_nodes')], 'warnings': []}
    if node_a == node_b:
        return {'ok': False, 'errors': [_err('err.same_nodes')], 'warnings': []}
    omega = 2.0 * math.pi * freq
    comps = _zero_sources(components)
    iid = _fresh_id(comps, '_Zprobe')
    comps.append({'id': iid, 'type': 'I', 'value': 1.0, 'phase': 0.0,
                  'node1': node_b, 'node2': node_a})
    res = ACSolver(comps, ground_node, freq).solve()
    if not res.get('ok'):
        return {'ok': False, 'errors': res.get('errors') or [_err('err.ac.solve_fail_generic')],
                'warnings': res.get('warnings') or []}
    nv = _node_map(res)
    uab = nv.get(node_a, 0j) - nv.get(node_b, 0j)
    fields = _z_fields(uab)
    fields['ok'] = True
    fields['errors'] = []
    fields['warnings'] = res.get('warnings') or []
    fields['freq'] = _finite(freq)
    fields['omega'] = _finite(omega)
    fields['node_a'] = node_a
    fields['node_b'] = node_b
    fields['elements'] = _elements(components, omega)
    return fields


def complex_power(components, ground_node, freq):
    freq = _num(freq)
    if freq is None or freq <= 0:
        return {'ok': False, 'errors': [_err('err.ac.freq')], 'warnings': []}
    res = ACSolver(components, ground_node, freq).solve()
    if not res.get('ok'):
        return {'ok': False, 'errors': res.get('errors') or [_err('err.ac.solve_fail_generic')],
                'warnings': res.get('warnings') or []}
    total = res.get('total') or {}
    p = _num(total.get('P')) or 0.0
    q = _num(total.get('Q')) or 0.0
    s = _num(total.get('S')) or math.hypot(p, q)
    pf = _num(total.get('pf'))
    nature = total.get('nature') or 'resistive'
    if pf is None and s > 1e-15:
        pf = abs(p) / s
    pf_angle = math.degrees(math.acos(min(1.0, max(-1.0, pf)))) if pf is not None else None
    if pf is not None and q < 0:
        pf_angle = -pf_angle
    qc_need = None
    if pf is not None and pf < 0.95 and abs(p) > 1e-15:
        tan1 = q / p if abs(p) > 1e-15 else 0.0
        tan2 = math.tan(math.acos(0.95))
        qc_need = p * (tan1 - tan2)
    return {
        'ok': True,
        'errors': [],
        'warnings': res.get('warnings') or [],
        'P': _finite(p),
        'Q': _finite(q),
        'S': _finite(s),
        'pf': _finite(pf),
        'pf_angle': _finite(pf_angle),
        'nature': nature,
        'S_complex': {'re': _finite(p), 'im': _finite(q)},
        'compensation': {'Qc_needed_for_pf_095': _finite(qc_need),
                         'note': 'Qc = P(tanφ1 − tanφ2), φ2 = arccos(0.95)'},
        'triangle': {'P': _finite(p), 'Q': _finite(q), 'S': _finite(s),
                     'phi_deg': _finite(pf_angle)},
    }


def _max_node_rms(res):
    best = 0.0
    for nd in res.get('node_voltages') or []:
        v = nd.get('voltage') or {}
        rms = _num(v.get('rms'))
        if rms is not None and rms > best:
            best = rms
    return best


def power_factor_correction(components, ground_node, freq, target_pf=0.95):
    freq = _num(freq)
    if freq is None or freq <= 0:
        return {'ok': False, 'errors': [_err('err.ac.freq')], 'warnings': []}
    target = _num(target_pf)
    if target is None or not (0.0 < target <= 1.0):
        target = 0.95
    res = ACSolver(components, ground_node, freq).solve()
    if not res.get('ok'):
        return {'ok': False, 'errors': res.get('errors') or [_err('err.ac.solve_fail_generic')],
                'warnings': res.get('warnings') or []}
    total = res.get('total') or {}
    p = _num(total.get('P')) or 0.0
    q1 = _num(total.get('Q')) or 0.0
    s1 = _num(total.get('S')) or math.hypot(p, q1)
    pf1 = _num(total.get('pf'))
    if pf1 is None and s1 > 1e-15:
        pf1 = abs(p) / s1
    omega = 2.0 * math.pi * freq
    u_rms = _max_node_rms(res)
    warnings = list(res.get('warnings') or [])
    if pf1 is not None and pf1 >= target - TOL:
        return {
            'ok': True, 'errors': [], 'warnings': warnings,
            'P': _finite(p), 'Q1': _finite(q1), 'S1': _finite(s1),
            'pf1': _finite(pf1), 'target_pf': _finite(target),
            'Qc': 0.0, 'C': 0.0, 'U_rms': _finite(u_rms), 'omega': _finite(omega),
            'after': {'P': _finite(p), 'Q2': _finite(q1), 'S2': _finite(s1),
                      'pf2': _finite(pf1)},
            'note': _err('err.pf.already_ok'),
        }
    if abs(p) <= 1e-15 or u_rms <= 1e-15:
        return {'ok': False, 'errors': [_err('err.pf.no_load')], 'warnings': warnings}
    tan1 = q1 / p
    tan2 = math.tan(math.acos(min(1.0, max(0.0, target))))
    qc = p * (tan1 - tan2)
    cap = qc / (omega * u_rms * u_rms) if omega > 0 else 0.0
    q2 = q1 - qc
    s2 = math.hypot(p, q2)
    pf2 = abs(p) / s2 if s2 > 1e-15 else 1.0
    return {
        'ok': True, 'errors': [], 'warnings': warnings,
        'P': _finite(p), 'Q1': _finite(q1), 'S1': _finite(s1),
        'pf1': _finite(pf1), 'target_pf': _finite(target),
        'Qc': _finite(qc), 'C': _finite(cap),
        'U_rms': _finite(u_rms), 'omega': _finite(omega),
        'after': {'P': _finite(p), 'Q2': _finite(q2), 'S2': _finite(s2),
                  'pf2': _finite(pf2)},
    }


def ac_max_power(components, ground_node, freq, comp_id):
    freq = _num(freq)
    if freq is None or freq <= 0:
        return {'ok': False, 'errors': [_err('err.ac.freq')], 'warnings': []}
    target = None
    for c in components:
        if c.get('id') == comp_id:
            target = c
            break
    if target is None:
        return {'ok': False, 'errors': [_err('err.acmp.no_load', comp_id)], 'warnings': []}
    a = target.get('node1')
    b = target.get('node2')
    if a is None or b is None or a == b:
        return {'ok': False, 'errors': [_err('err.acmp.no_load', comp_id)], 'warnings': []}
    base = [dict(c) for c in components if c.get('id') != comp_id]

    oc_res = ACSolver(base, ground_node, freq).solve()
    if not oc_res.get('ok'):
        return {'ok': False, 'errors': oc_res.get('errors') or [_err('err.ac.solve_fail_generic')],
                'warnings': oc_res.get('warnings') or []}
    nv_oc = _node_map(oc_res)
    u_oc = nv_oc.get(a, 0j) - nv_oc.get(b, 0j)

    zeroed = _zero_sources(base)
    iid = _fresh_id(zeroed, '_ZiProbe')
    zeroed.append({'id': iid, 'type': 'I', 'value': 1.0, 'phase': 0.0,
                   'node1': b, 'node2': a})
    zi_res = ACSolver(zeroed, ground_node, freq).solve()
    if not zi_res.get('ok'):
        return {'ok': False, 'errors': zi_res.get('errors') or [_err('err.ac.solve_fail_generic')],
                'warnings': zi_res.get('warnings') or []}
    nv_zi = _node_map(zi_res)
    z_i = nv_zi.get(a, 0j) - nv_zi.get(b, 0j)

    ri = z_i.real
    xi = z_i.imag
    uoc_rms = abs(u_oc) / math.sqrt(2.0)
    zfields = _z_fields(z_i)
    conj_match = None
    mod_match = None
    if ri > 1e-12:
        p_max = (uoc_rms * uoc_rms) / (4.0 * ri)
        conj_match = {
            'RL': _finite(ri),
            'XL': _finite(-xi),
            'P_max': _finite(p_max),
            'coeff': 'ZL = conj(Zi), Pmax = |Uoc,rms|^2 / (4 Ri)',
        }
    zmod = abs(z_i)
    if zmod > 1e-12 and abs(zmod + ri) > 1e-15:
        p_mod = (uoc_rms * uoc_rms) * zmod / ((zmod + ri) ** 2 + xi * xi)
        mod_match = {
            'RL': _finite(zmod),
            'P': _finite(p_mod),
            'coeff': 'RL = |Zi|, P = |Uoc,rms|^2 RL / ((RL+Ri)^2 + Xi^2)',
        }

    current_power = None
    full_res = ACSolver(components, ground_node, freq).solve()
    if full_res.get('ok'):
        for cc in full_res.get('components') or []:
            if cc.get('id') == comp_id:
                current_power = cc.get('power')
                break

    return {
        'ok': True,
        'errors': [],
        'warnings': oc_res.get('warnings') or [],
        'U_oc': {'mag': _finite(abs(u_oc)), 'phase': _finite(math.degrees(cmath.phase(u_oc))) if abs(u_oc) > 1e-15 else 0.0,
                 'rms': _finite(uoc_rms)},
        'Z_i': zfields['Z'],
        'conj_match': conj_match,
        'mod_match': mod_match,
        'current_power': current_power,
        'freq': _finite(freq),
        'omega': _finite(2.0 * math.pi * freq),
    }