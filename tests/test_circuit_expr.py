import json
import math
import pathlib

import pytest

import circuit_expr as E

ROOT = pathlib.Path(__file__).resolve().parent.parent
CASES = json.loads((ROOT / 'testdata' / 'expr_cases.json').read_text(encoding='utf-8'))


@pytest.mark.parametrize('case', CASES['valid'], ids=[c['expr'] for c in CASES['valid']])
def test_valid(case):
    f = E.compile_expr(case['expr'], case.get('params'))
    assert math.isclose(f(case['t']), case['expect'], rel_tol=1e-12, abs_tol=1e-12)


@pytest.mark.parametrize('case', CASES['invalid'], ids=[c['expr'] for c in CASES['invalid']])
def test_invalid(case):
    with pytest.raises(E.EvalError) as ei:
        E.compile_expr(case['expr'], case.get('params'))(case.get('t', 0.0))
    assert ei.value.code == case['code']


@pytest.mark.parametrize(
    'case', CASES['piecewise_valid'],
    ids=[str(c['pieces']) for c in CASES['piecewise_valid']])
def test_piecewise_valid(case):
    f = E.compile_piecewise(case['pieces'])
    for ck in case['checks']:
        assert math.isclose(f(ck['t']), ck['expect'], rel_tol=1e-12, abs_tol=1e-12)
    assert f.breakpoints() == case['breakpoints']


@pytest.mark.parametrize(
    'case', CASES['piecewise_invalid'],
    ids=[str(i) for i in range(len(CASES['piecewise_invalid']))])
def test_piecewise_invalid(case):
    with pytest.raises(E.EvalError) as ei:
        E.compile_piecewise(case['pieces'])
    assert ei.value.code == case['code']


def test_component_const_default():
    assert E.compile_component({'value': 5})(123.0) == 5.0


def test_component_manual_is_const():
    f = E.compile_component({'mode': 'manual', 'value': 3})
    assert f(0.0) == 3.0
    assert f(9.0) == 3.0


def test_component_func_expr():
    f = E.compile_component({'mode': 'func', 'func': {'kind': 'expr', 'expr': '2*t'}})
    assert f(2.0) == 4.0


def test_component_func_piecewise():
    comp = {
        'mode': 'func',
        'func': {
            'kind': 'piecewise',
            'pieces': [
                {'t0': 0, 't1': 0.5, 'expr': '0'},
                {'t0': 0.5, 'expr': '12'},
            ],
        },
    }
    f = E.compile_component(comp)
    assert f(0.2) == 0.0
    assert f(0.5) == 12.0


def test_component_missing_value_is_zero():
    assert E.compile_component({})(1.0) == 0.0


def test_component_bad_value_is_zero():
    assert E.compile_component({'value': 'abc'})(0.0) == 0.0


def test_component_not_dict():
    with pytest.raises(E.EvalError) as ei:
        E.compile_component(None)
    assert ei.value.code == 'E_EXPR_SYNTAX'


def test_time_must_be_finite():
    f = E.compile_expr('t')
    with pytest.raises(E.EvalError) as ei:
        f(float('inf'))
    assert ei.value.code == 'E_EXPR_NONFINITE'


def test_time_must_be_number():
    f = E.compile_expr('t')
    with pytest.raises(E.EvalError) as ei:
        f(None)
    assert ei.value.code == 'E_EXPR_NONFINITE'


def test_piecewise_time_must_be_finite():
    f = E.compile_piecewise([{'t0': 0, 'expr': '1'}])
    with pytest.raises(E.EvalError) as ei:
        f(float('nan'))
    assert ei.value.code == 'E_EXPR_NONFINITE'


@pytest.mark.parametrize('params', [
    {'t': 1}, {'pi': 1}, {'e': 1}, {'sin': 1},
    {'1x': 1}, {'x': True}, {'x': float('nan')}, {3: 1},
])
def test_bad_params(params):
    with pytest.raises(E.EvalError) as ei:
        E.compile_expr('1', params)
    assert ei.value.code == 'E_EXPR_PARAM'


def test_error_to_dict():
    d = E.EvalError('E_EXPR_SYNTAX', 'boom').to_dict()
    assert d['ok'] is False
    assert d['code'] == 'E_EXPR_SYNTAX'
    assert json.loads(json.dumps(d['errors'])) == [{'key': 'boom', 'args': []}]


def test_compile_func_unknown_kind():
    with pytest.raises(E.EvalError) as ei:
        E.compile_func({'kind': 'weird'})
    assert ei.value.code == 'E_EXPR_SYNTAX'


def test_compile_func_not_dict():
    with pytest.raises(E.EvalError) as ei:
        E.compile_func(None)
    assert ei.value.code == 'E_EXPR_SYNTAX'


def test_compile_func_params_override():
    f = E.compile_func({'kind': 'expr', 'expr': 'A+1', 'params': {'A': 1}}, {'A': 10})
    assert f(0.0) == 11.0


def test_compile_func_uses_spec_params():
    f = E.compile_func({'kind': 'expr', 'expr': 'A+1', 'params': {'A': 4}})
    assert f(0.0) == 5.0