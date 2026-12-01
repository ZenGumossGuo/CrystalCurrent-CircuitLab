import math

import pytest

from circuit_solver import CircuitSolver, precheck, solve_circuit, solve_circuit_mesh


def _vd(comps, node='1', t=None):
    s = CircuitSolver(comps, '0')
    r = s.solve() if t is None else s.solve(t)
    assert r['ok'], r.get('errors')
    return r['node_voltages'][node]


def test_const_back_compat():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 9},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 3},
    ]
    assert _vd(comps) == 9.0


def test_manual_mode_uses_value():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0',
         'mode': 'manual', 'value': 7},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert _vd(comps) == 7.0


def test_manual_mode_independent_of_time():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0',
         'mode': 'manual', 'value': 7},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert _vd(comps, t=0.0) == 7.0
    assert _vd(comps, t=3.0) == 7.0


def test_func_expr_follows_time():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0',
         'mode': 'func', 'func': {'kind': 'expr', 'expr': '3*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert _vd(comps, t=2.0) == 6.0
    assert _vd(comps, t=4.0) == 12.0


def test_func_expr_with_params():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0',
         'mode': 'func',
         'func': {'kind': 'expr', 'expr': 'A*sin(2*pi*f*t)',
                  'params': {'A': 10, 'f': 50}}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert math.isclose(_vd(comps, t=0.005), 10.0, abs_tol=1e-9)
    assert math.isclose(_vd(comps, t=0.015), -10.0, abs_tol=1e-9)


def test_func_piecewise():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'piecewise', 'pieces': [
             {'t0': 0, 't1': 0.5, 'expr': '0'},
             {'t0': 0.5, 'expr': '12'},
         ]}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert _vd(comps, t=0.2) == 0.0
    assert _vd(comps, t=0.5) == 12.0


def test_func_current_source():
    comps = [
        {'id': 'I1', 'type': 'I', 'node1': '0', 'node2': '1', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '2*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    s = CircuitSolver(comps, '0')
    r = s.solve(3.0)
    assert r['ok'], r.get('errors')
    assert math.isclose(r['node_voltages']['1'], 30.0, abs_tol=1e-9)
    assert math.isclose(r['component_currents']['I1'], 6.0, abs_tol=1e-9)


def test_func_current_source_without_value_key():
    comps = [
        {'id': 'I1', 'type': 'I', 'node1': '0', 'node2': '1', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '4'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 2},
    ]
    s = CircuitSolver(comps, '0')
    r = s.solve(0.0)
    assert r['ok'], r.get('errors')
    assert math.isclose(r['node_voltages']['1'], 8.0, abs_tol=1e-9)


def test_cccs_controlled_by_func_current_order_independent():
    comps = [
        {'id': 'C1', 'type': 'CCCS', 'node1': '1', 'node2': '0', 'value': 3,
         'control_component': 'I1'},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 2},
        {'id': 'I1', 'type': 'I', 'node1': '0', 'node2': '1', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '4'}},
    ]
    s = CircuitSolver(comps, '0')
    r = s.solve(0.0)
    assert r['ok'], r.get('errors')
    assert math.isclose(r['node_voltages']['1'], -16.0, abs_tol=1e-9)


def test_bad_expression_reports_component_id():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '__import__(1)'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    r = CircuitSolver(comps, '0').solve(0.0)
    assert not r['ok']
    assert any('V1' in (e.get('args') or []) for e in r['errors'])


def test_precheck_handles_func_sources_without_value():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': 't'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    chk = precheck(comps, '0')
    assert chk['ok'], chk['errors']
    assert chk['errors'] == []


def test_precheck_skips_value_compare_for_parallel_func_sources():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': 't'}},
        {'id': 'V2', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '2*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    chk = precheck(comps, '0')
    assert not any(e.get('key') == 'err.solver.vsrc_para_kvl' for e in chk['errors'])
    assert any(e.get('key') == 'err.solver.vsrc_loop' for e in chk['errors'])


def test_precheck_still_flags_const_parallel_conflict():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 5},
        {'id': 'V2', 'type': 'V', 'node1': '1', 'node2': '0', 'value': 8},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    chk = precheck(comps, '0')
    assert not chk['ok']


def test_solve_circuit_passes_time():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '5*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    assert math.isclose(solve_circuit(comps, '0', 2.0)['node_voltages']['1'],
                        10.0, abs_tol=1e-9)


def test_mesh_falls_back_to_mna_for_func_source():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'func',
         'func': {'kind': 'expr', 'expr': '5*t'}},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
    ]
    r = solve_circuit_mesh(comps, '0', time=2.0)
    assert r['ok'], r.get('errors')
    assert 'MNA' in r.get('method', '')
    assert math.isclose(r['node_voltages']['1'], 10.0, abs_tol=1e-9)


def test_mesh_manual_mode_unchanged():
    comps = [
        {'id': 'V1', 'type': 'V', 'node1': '1', 'node2': '0', 'mode': 'manual',
         'value': 10},
        {'id': 'R1', 'type': 'R', 'node1': '1', 'node2': '0', 'value': 5},
        {'id': 'R2', 'type': 'R', 'node1': '1', 'node2': '2', 'value': 5},
        {'id': 'R3', 'type': 'R', 'node1': '2', 'node2': '0', 'value': 10},
    ]
    r = solve_circuit_mesh(comps, '0')
    assert r['ok'], r.get('errors')
    assert math.isclose(r['node_voltages']['2'], 20.0 / 3.0, abs_tol=1e-9)