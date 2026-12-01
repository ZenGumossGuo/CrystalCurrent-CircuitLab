import math

import pytest

from circuit_transient import solve_transient
from circuit_transient_gen import solve_transient_gen


def _series(res, key):
    for s in res['series']:
        if s['key'] == key:
            return s
    raise KeyError(key)


def _nearest(ts, t):
    return min(range(len(ts)), key=lambda i: abs(ts[i] - t))


def _rc_charge():
    return [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 5.0},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '2', 'value': 1000.0},
        {'id': 'C1', 'type': 'C', 'node1': '2', 'node2': '0', 'value': 1e-6},
    ]


def _rl_rise():
    return [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 5.0},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '2', 'value': 100.0},
        {'id': 'L1', 'type': 'L', 'node1': '2', 'node2': '0', 'value': 10e-3},
    ]


def _rlc_series():
    return [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 1.0},
        {'id': 'L1', 'type': 'L', 'node1': '1', 'node2': '2', 'value': 1e-3},
        {'id': 'R1', 'type': 'R', 'node1': '2', 'node2': '3', 'value': 10.0},
        {'id': 'C1', 'type': 'C', 'node1': '3', 'node2': '0', 'value': 1e-6},
    ]


def test_rc_charge_matches_analytic():
    tau = 1e-3
    t_end = 5 * tau
    res = solve_transient_gen(
        _rc_charge(), '0', t_end, points=1001,
        observables=[{'kind': 'comp_voltage', 'id': 'C1'}])
    assert res['ok'], res['errors']
    ser = _series(res, 'comp_voltage:C1')
    for k in (1.0, 2.0, 3.0):
        idx = _nearest(res['t'], k * tau)
        expect = 5.0 * (1.0 - math.exp(-k))
        got = ser['values'][idx]
        assert abs(got - expect) / 5.0 < 0.01


def test_rl_rise_matches_analytic():
    tau = 10e-3 / 100.0
    t_end = 5 * tau
    res = solve_transient_gen(
        _rl_rise(), '0', t_end, points=1001,
        observables=[{'kind': 'comp_current', 'id': 'L1'}])
    assert res['ok'], res['errors']
    ser = _series(res, 'comp_current:L1')
    for k in (1.0, 2.0, 3.0):
        idx = _nearest(res['t'], k * tau)
        expect = 0.05 * (1.0 - math.exp(-k))
        assert abs(ser['values'][idx] - expect) / 0.05 < 0.01


def test_rlc_matches_analytic():
    R, L, C = 10.0, 1e-3, 1e-6
    alpha = R / (2 * L)
    w0 = 1.0 / math.sqrt(L * C)
    wd = math.sqrt(w0 * w0 - alpha * alpha)
    res = solve_transient_gen(
        _rlc_series(), '0', 5e-4, points=2001,
        observables=[{'kind': 'comp_voltage', 'id': 'C1'}])
    assert res['ok'], res['errors']
    ser = _series(res, 'comp_voltage:C1')

    def analytic(t):
        e = math.exp(-alpha * t)
        return 1.0 - e * (math.cos(wd * t) + (alpha / wd) * math.sin(wd * t))

    for tq in (0.05e-3, 0.1e-3, 0.15e-3, 0.2e-3):
        idx = _nearest(res['t'], tq)
        assert abs(ser['values'][idx] - analytic(tq)) < 0.02


def test_rc_matches_first_order_theory():
    comps = _rc_charge()
    first = solve_transient(comps, '0', storage_id='C1', initial=0.0, points=121)
    assert first['ok'], first['errors']
    gen = solve_transient_gen(
        comps, '0', first['t_end'], points=1001, initial={'C1': 0.0},
        observables=[{'kind': 'comp_voltage', 'id': 'C1'}])
    assert gen['ok'], gen['errors']
    ser = _series(gen, 'comp_voltage:C1')
    for k in (1.0, 3.0):
        idx = _nearest(gen['t'], k * first['tau'])
        expect = first['f_inf'] + (first['f0'] - first['f_inf']) * math.exp(-k)
        assert abs(ser['values'][idx] - expect) / abs(first['f_inf']) < 0.01


def test_default_observables_include_nodes_and_branches():
    res = solve_transient_gen(_rc_charge(), '0', 1e-3, points=51)
    assert res['ok'], res['errors']
    keys = {s['key'] for s in res['series']}
    assert 'node_voltage:1' in keys
    assert 'node_voltage:2' in keys
    assert 'node_voltage:0' not in keys
    assert 'comp_current:R1' in keys
    assert 'comp_current:C1' in keys


def test_initial_capacitor_voltage_at_zero():
    comps = [
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 1000.0},
        {'id': 'C1', 'type': 'C', 'node1': '1', 'node2': '0', 'value': 1e-6},
    ]
    res = solve_transient_gen(
        comps, '0', 2e-3, points=101, initial={'C1': 2.0},
        observables=[{'kind': 'comp_voltage', 'id': 'C1'}])
    assert res['ok'], res['errors']
    ser = _series(res, 'comp_voltage:C1')
    assert abs(ser['values'][0] - 2.0) < 1e-9
    idx = _nearest(res['t'], 1e-3)
    assert abs(ser['values'][idx] - 2.0 * math.exp(-1.0)) / 2.0 < 0.01


def test_piecewise_inserts_breakpoint():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'piecewise', 'pieces': [
             {'t0': 0.0, 't1': 1e-3, 'expr': '5'},
             {'t0': 1e-3, 'expr': '0'}]}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '2', 'value': 100.0},
        {'id': 'C1', 'type': 'C', 'node1': '2', 'node2': '0', 'value': 1e-6},
    ]
    res = solve_transient_gen(comps, '0', 3e-3, points=101)
    assert res['ok'], res['errors']
    assert any(abs(x - 1e-3) < 1e-12 for x in res['t'])


def test_function_source_is_sampled_per_step():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '2*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 1000.0},
    ]
    res = solve_transient_gen(
        comps, '0', 1e-3, points=11,
        observables=[{'kind': 'node_voltage', 'id': '1'}])
    assert res['ok'], res['errors']
    ser = _series(res, 'node_voltage:1')
    for i, t in enumerate(res['t']):
        assert abs(ser['values'][i] - 2.0 * t) < 1e-12


def test_multiple_storage_supported():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 5.0},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '2', 'value': 1000.0},
        {'id': 'C1', 'type': 'C', 'node1': '2', 'node2': '0', 'value': 1e-6},
        {'id': 'V2', 'type': 'V', 'node1': '3', 'node2': '0', 'value': 3.0},
        {'id': 'R2', 'type': 'R', 'node1': '3', 'node2': '4', 'value': 2000.0},
        {'id': 'C2', 'type': 'C', 'node1': '4', 'node2': '0', 'value': 1e-7},
    ]
    res = solve_transient_gen(
        comps, '0', 5e-3, points=201,
        observables=[{'kind': 'comp_voltage', 'id': 'C1'},
                     {'kind': 'comp_voltage', 'id': 'C2'}])
    assert res['ok'], res['errors']
    assert len(res['series']) == 2
    c1 = _series(res, 'comp_voltage:C1')['values']
    c2 = _series(res, 'comp_voltage:C2')['values']
    assert abs(c1[-1] - 5.0) < 0.05
    assert abs(c2[-1] - 3.0) < 0.05


def test_large_step_warning():
    res = solve_transient_gen(_rc_charge(), '0', 5e-3, points=11)
    assert res['ok'], res['errors']
    assert any(w.get('key') == 'err.trg.large_step' for w in res['warnings'])


def test_errors():
    assert solve_transient_gen([], '0', 1e-3)['code'] == 'E_TRG_EMPTY'
    assert solve_transient_gen(_rc_charge(), '0', 0)['code'] == 'E_TRG_TEND'
    comps = [
        {'id': 'C1', 'type': 'C', 'node1': '1', 'node2': '0', 'value': 0},
    ]
    assert solve_transient_gen(comps, '0', 1e-3)['code'] == 'E_TRG_STORAGE'
    comps = [
        {'id': 'C1', 'type': 'C', 'node1': '1', 'node2': None, 'value': 1e-6},
    ]
    assert solve_transient_gen(comps, '0', 1e-3)['code'] == 'E_TRG_STORAGE'


def test_explicit_step_controls_grid():
    res = solve_transient_gen(_rc_charge(), '0', 1e-3, h=1e-5)
    assert res['ok'], res['errors']
    assert res['points'] == 101
    assert abs(res['step'] - 1e-5) < 1e-15


def test_points_clamped():
    res = solve_transient_gen(_rc_charge(), '0', 1e-3, points=1)
    assert res['ok'], res['errors']
    assert res['points'] >= 11