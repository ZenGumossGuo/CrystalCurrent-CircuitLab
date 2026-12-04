"""受限表达式引擎（1.0.6 可变源函数模式）。

只允许白名单 AST 节点与白名单函数，不生成代码、不调用 eval，
从语法层面杜绝任意代码执行。

语法约定：
  乘法必须显式写 *（不支持隐式乘号）
  ^ 右结合，等价于 **（-3^2 按 -(3^2) 计算，即 -9）
  三角函数参数为弧度
  ln 为自然对数，log 为以 10 为底
  step(x) 在 x >= 0 时为 1，否则为 0
  pulse(a, b) 在 a <= t < b 时为 1，否则为 0
"""

import ast
import math


class EvalError(Exception):
    """表达式错误，code 与设计文档 8.5 节一致。

    key 为 i18n 词条键，args 为占位符实参，由前端 i18nMsg() 按当前语言翻译。
    """

    def __init__(self, code, key, *args):
        super().__init__(key)
        self.code = code
        self.key = key
        self.args = list(args)

    @property
    def message(self):
        return self.key

    def as_dict(self):
        return {'key': self.key, 'args': self.args}

    def to_dict(self):
        return {'ok': False, 'code': self.code, 'errors': [self.as_dict()]}


_RESERVED = ('t', 'pi', 'e')

_ARITY = {
    'sin': 1, 'cos': 1, 'tan': 1,
    'asin': 1, 'acos': 1, 'atan': 1,
    'exp': 1, 'ln': 1, 'log': 1,
    'sqrt': 1, 'abs': 1,
    'pow': 2, 'step': 1, 'pulse': 2,
}

_ALLOWED_NODES = (
    ast.Expression, ast.BinOp, ast.UnaryOp, ast.Call, ast.Name,
    ast.Load, ast.Constant,
    ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow,
    ast.USub, ast.UAdd,
)


def _is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _normalize(src):
    """把 ^ 归一化为 **，使幂运算右结合且与 Python 语义一致。"""
    return src.replace('^', '**')


def _check_params(params):
    if params is None:
        return {}
    if not isinstance(params, dict):
        raise EvalError('E_EXPR_PARAM', 'em.params_not_object')
    out = {}
    for k, v in params.items():
        if not isinstance(k, str) or not k.isidentifier():
            raise EvalError('E_EXPR_PARAM', 'em.bad_param_name', repr(k))
        if k in _RESERVED:
            raise EvalError('E_EXPR_PARAM', 'em.reserved_param', k)
        if k in _ARITY:
            raise EvalError('E_EXPR_PARAM', 'em.param_is_func', k)
        if not _is_number(v):
            raise EvalError('E_EXPR_PARAM', 'em.param_not_number', k)
        f = float(v)
        if not math.isfinite(f):
            raise EvalError('E_EXPR_PARAM', 'em.param_not_finite', k)
        out[k] = f
    return out


def _check_node(node, names):
    if not isinstance(node, _ALLOWED_NODES):
        raise EvalError('E_EXPR_NODE', 'em.syntax_not_allowed', type(node).__name__)

    if isinstance(node, ast.Expression):
        _check_node(node.body, names)
        return

    if isinstance(node, ast.Constant):
        if not _is_number(node.value):
            raise EvalError('E_EXPR_NODE', 'em.number_literal_only')
        return

    if isinstance(node, ast.Name):
        if node.id in _ARITY:
            raise EvalError('E_EXPR_SYNTAX', 'em.func_missing_parens', node.id)
        if node.id not in names:
            raise EvalError('E_EXPR_PARAM', 'em.undefined_ident', node.id)
        return

    if isinstance(node, ast.BinOp):
        _check_node(node.left, names)
        _check_node(node.right, names)
        return

    if isinstance(node, ast.UnaryOp):
        _check_node(node.operand, names)
        return

    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name):
            raise EvalError('E_EXPR_FUNC', 'em.call_direct_only')
        name = node.func.id
        if name not in _ARITY:
            raise EvalError('E_EXPR_FUNC', 'em.unknown_func', name)
        if node.keywords:
            raise EvalError('E_EXPR_FUNC', 'em.no_keyword_args', name)
        if len(node.args) != _ARITY[name]:
            raise EvalError(
                'E_EXPR_FUNC', 'em.func_arity', name, _ARITY[name], len(node.args))
        for a in node.args:
            _check_node(a, names)
        return

    raise EvalError('E_EXPR_NODE', 'em.syntax_not_allowed', type(node).__name__)


def _call(name, args, t):
    if name == 'pulse':
        a, b = args
        return 1.0 if a <= t < b else 0.0
    if name == 'step':
        return 1.0 if args[0] >= 0 else 0.0
    if name == 'pow':
        return math.pow(args[0], args[1])
    if name == 'abs':
        return abs(args[0])
    if name == 'ln':
        return math.log(args[0])
    if name == 'log':
        return math.log10(args[0])
    return getattr(math, name)(args[0])


def _eval(node, env):
    if isinstance(node, ast.Constant):
        return float(node.value)
    if isinstance(node, ast.Name):
        return env[node.id]
    if isinstance(node, ast.UnaryOp):
        v = _eval(node.operand, env)
        return -v if isinstance(node.op, ast.USub) else v
    if isinstance(node, ast.BinOp):
        a = _eval(node.left, env)
        b = _eval(node.right, env)
        if isinstance(node.op, ast.Add):
            return a + b
        if isinstance(node.op, ast.Sub):
            return a - b
        if isinstance(node.op, ast.Mult):
            return a * b
        if isinstance(node.op, ast.Div):
            if b == 0:
                raise EvalError('E_EXPR_DIV0', 'em.div0')
            return a / b
        if isinstance(node.op, ast.Pow):
            return a ** b
    if isinstance(node, ast.Call):
        args = [_eval(x, env) for x in node.args]
        return _call(node.func.id, args, env['t'])
    raise EvalError('E_EXPR_NODE', 'em.syntax_not_allowed', type(node).__name__)


class CompiledExpr:
    """编译后的单段表达式，调用时传入时刻 t（秒）。"""

    def __init__(self, source, params, tree):
        self.source = source
        self.params = dict(params)
        self._tree = tree

    def __call__(self, t):
        try:
            tv = float(t)
        except (TypeError, ValueError):
            raise EvalError('E_EXPR_NONFINITE', 'em.bad_time', repr(t))
        if not math.isfinite(tv):
            raise EvalError('E_EXPR_NONFINITE', 'em.bad_time', repr(t))
        env = dict(self.params)
        env['t'] = tv
        env['pi'] = math.pi
        env['e'] = math.e
        try:
            v = _eval(self._tree.body, env)
        except EvalError:
            raise
        except ZeroDivisionError:
            raise EvalError('E_EXPR_DIV0', 'em.div0')
        except (ValueError, OverflowError) as ex:
            raise EvalError('E_EXPR_DOMAIN', 'em.domain_detail', ex)
        if not isinstance(v, (int, float)) or not math.isfinite(v):
            raise EvalError('E_EXPR_NONFINITE', 'em.nonfinite_result')
        return float(v)


class PiecewiseExpr:
    """分段表达式。第 i 段定义域为 [t0, t1)，末段延伸至 +∞。"""

    def __init__(self, segments):
        self.segments = segments

    def __call__(self, t):
        try:
            tv = float(t)
        except (TypeError, ValueError):
            raise EvalError('E_EXPR_NONFINITE', 'em.bad_time', repr(t))
        if not math.isfinite(tv):
            raise EvalError('E_EXPR_NONFINITE', 'em.bad_time', repr(t))
        seg = self.segments[0]
        for s in self.segments:
            if tv >= s['t0']:
                seg = s
            else:
                break
        return seg['expr'](tv)

    def breakpoints(self):
        return [s['t0'] for s in self.segments[1:]]


def _as_float(v, num_key, finite_key, seg_no):
    if not _is_number(v):
        raise EvalError('E_EXPR_SEGMENT', num_key, seg_no)
    f = float(v)
    if not math.isfinite(f):
        raise EvalError('E_EXPR_SEGMENT', finite_key, seg_no)
    return f


def compile_expr(source, params=None):
    """编译单段表达式，返回可调用对象。"""
    if not isinstance(source, str) or not source.strip():
        raise EvalError('E_EXPR_SYNTAX', 'em.empty_expr')
    plist = _check_params(params)
    src = _normalize(source.strip())
    try:
        tree = ast.parse(src, mode='eval')
    except SyntaxError as ex:
        offset = ex.offset if ex.offset is not None else 0
        raise EvalError('E_EXPR_SYNTAX', 'em.syntax_detail', ex.msg, offset)
    names = set(plist) | set(_RESERVED)
    _check_node(tree, names)
    return CompiledExpr(source.strip(), plist, tree)


def compile_piecewise(pieces, params=None):
    """编译分段表达式，返回可调用对象。"""
    if not isinstance(pieces, list) or not pieces:
        raise EvalError('E_EXPR_SEGMENT', 'em.seg_empty')
    plist = _check_params(params)
    segs = []
    for i, p in enumerate(pieces):
        if not isinstance(p, dict):
            raise EvalError('E_EXPR_SEGMENT', 'em.seg_bad_format', i + 1)
        t0 = _as_float(p.get('t0'), 'em.seg_start_number', 'em.seg_start_finite', i + 1)
        t1 = p.get('t1')
        if t1 is None:
            t1v = float('inf') if i == len(pieces) - 1 else None
        else:
            t1v = _as_float(t1, 'em.seg_end_number', 'em.seg_end_finite', i + 1)
        if t1v is not None and t1v <= t0:
            raise EvalError('E_EXPR_SEGMENT', 'em.seg_order', i + 1)
        f = compile_expr(p.get('expr'), plist)
        segs.append({'t0': t0, 't1': t1v, 'expr': f})
    if segs[0]['t0'] != 0.0:
        raise EvalError('E_EXPR_SEGMENT', 'em.seg_first_zero')
    for i in range(len(segs) - 1):
        a = segs[i]['t1']
        if a is None or not math.isclose(a, segs[i + 1]['t0'], abs_tol=1e-12):
            raise EvalError('E_EXPR_SEGMENT', 'em.seg_discontinuous', i + 1, i + 2)

    return PiecewiseExpr(segs)


def compile_func(spec, params=None):
    """按 func 描述编译，spec.kind 为 expr 或 piecewise。"""
    if not isinstance(spec, dict):
        raise EvalError('E_EXPR_SYNTAX', 'em.func_empty')
    kind = spec.get('kind') or 'expr'
    plist = params if params is not None else spec.get('params')
    if kind == 'expr':
        return compile_expr(spec.get('expr'), plist)
    if kind == 'piecewise':
        return compile_piecewise(spec.get('pieces'), plist)
    raise EvalError('E_EXPR_SYNTAX', 'em.unknown_func_kind', kind)


def compile_component(comp):
    """把电压/电流源编译成 v(t) 或 i(t)。

    mode 缺省视为 const；manual 与 const 一样返回常量。
    """
    if not isinstance(comp, dict):
        raise EvalError('E_EXPR_SYNTAX', 'em.comp_not_object')
    mode = comp.get('mode') or 'const'
    if mode == 'func':
        return compile_func(comp.get('func') or {})
    try:
        value = float(comp.get('value') or 0.0)
    except (TypeError, ValueError):
        value = 0.0
    if not math.isfinite(value):
        value = 0.0
    return lambda t: value