/* 受限表达式引擎（1.0.6 可变源函数模式，JS 端递归下降实现）。
   与 circuit_expr.py 语义一致：乘法必须显式写 *，^ 右结合且等价 **，
   三角函数用弧度，ln 为自然对数、log 以 10 为底，step/pulse 语义一致。
   不使用 eval / Function，从语法层面杜绝代码注入。 */
(function (root) {
  "use strict";

  var RESERVED = ["t", "pi", "e"];
  var CONSTS = { pi: Math.PI, e: Math.E };
  var ARITY = {
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1,
    exp: 1, ln: 1, log: 1, sqrt: 1, abs: 1,
    pow: 2, step: 1, pulse: 2
  };
  var PY_KEYWORDS = [
    "lambda", "if", "else", "for", "while", "def", "class", "return",
    "import", "from", "and", "or", "not", "in", "is", "None", "True", "False",
    "global", "nonlocal", "pass", "break", "continue", "try", "except",
    "finally", "raise", "with", "as", "assert", "del", "yield", "await", "async"
  ];
  var ID_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
  var NUM_RE = /^(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/;

  function ExprError(code, key, args) {
    this.name = "ExprError";
    this.code = code;
    this.key = key;
    this.args = args || [];
    this.message = key;
  }
  ExprError.prototype = Object.create(Error.prototype);
  ExprError.prototype.constructor = ExprError;
  ExprError.prototype.toDict = function () {
    return { ok: false, code: this.code, errors: [{ key: this.key, args: this.args }] };
  };

  function fail(code, key) {
    var args = Array.prototype.slice.call(arguments, 2);
    throw new ExprError(code, key, args);
  }

  function isFiniteNum(v) {
    return typeof v === "number" && isFinite(v);
  }

  function normalizeParams(params) {
    var out = {};
    if (params == null) return out;
    if (typeof params !== "object" || Array.isArray(params)) {
      fail("E_EXPR_PARAM", "em.params_not_object");
    }
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
      if (!ID_RE.test(k)) fail("E_EXPR_PARAM", "em.bad_param_name", k);
      if (RESERVED.indexOf(k) >= 0) fail("E_EXPR_PARAM", "em.reserved_param", k);
      if (Object.prototype.hasOwnProperty.call(ARITY, k)) fail("E_EXPR_PARAM", "em.param_is_func", k);
      var v = params[k];
      if (typeof v !== "number") fail("E_EXPR_PARAM", "em.param_not_number", k);
      if (!isFinite(v)) fail("E_EXPR_PARAM", "em.param_not_finite", k);
      out[k] = v;
    }
    return out;
  }

  function tokenize(src) {
    var toks = [];
    var i = 0, n = src.length;
    while (i < n) {
      var ch = src.charAt(i);
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { i += 1; continue; }
      if (ch === "(") { toks.push({ t: "lp" }); i += 1; continue; }
      if (ch === ")") { toks.push({ t: "rp" }); i += 1; continue; }
      if (ch === ",") { toks.push({ t: "comma" }); i += 1; continue; }
      if (ch === "+" || ch === "-" || ch === "/") { toks.push({ t: "op", v: ch }); i += 1; continue; }
      if (ch === "*") {
        if (src.charAt(i + 1) === "*") { toks.push({ t: "op", v: "**" }); i += 2; }
        else { toks.push({ t: "op", v: "*" }); i += 1; }
        continue;
      }
      if ("[]{}:;".indexOf(ch) >= 0) fail("E_EXPR_NODE", "em.syntax_not_allowed", ch);
      if (ch === '"' || ch === "'") {
        var q = ch, j = i + 1;
        while (j < n && src.charAt(j) !== q) {
          if (src.charAt(j) === "\\") j += 1;
          j += 1;
        }
        if (j >= n) fail("E_EXPR_SYNTAX", "em.unclosed_string");
        toks.push({ t: "str" });
        i = j + 1;
        continue;
      }
      var nm = NUM_RE.exec(src.slice(i));
      if (nm) {
        var lit = nm[0];
        if (lit.charAt(0) === "." && !/\d/.test(lit.charAt(1))) {
          fail("E_EXPR_NODE", "em.syntax_not_allowed", ".");
        }
        toks.push({ t: "num", v: parseFloat(lit) });
        i += lit.length;
        continue;
      }
      if (ch === ".") fail("E_EXPR_NODE", "em.syntax_not_allowed", ".");
      var idm = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (idm) {
        var id = idm[0];
        if (PY_KEYWORDS.indexOf(id) >= 0) fail("E_EXPR_NODE", "em.keyword_not_allowed", id);
        toks.push({ t: "id", v: id });
        i += id.length;
        continue;
      }
      if (ch === "%" || ch === "<" || ch === ">" || ch === "=" || ch === "!" ||
          ch === "&" || ch === "|" || ch === "~" || ch === "^" || ch === "?") {
        fail("E_EXPR_SYNTAX", "em.bad_operator", ch);
      }
      fail("E_EXPR_SYNTAX", "em.bad_char", ch);
    }
    return toks;
  }

  function Parser(toks) {
    this.toks = toks;
    this.i = 0;
  }
  Parser.prototype.peek = function () { return this.toks[this.i] || { t: "eof" }; };
  Parser.prototype.next = function () { return this.toks[this.i++] || { t: "eof" }; };
  Parser.prototype.isOp = function (v) {
    var tk = this.peek();
    return tk.t === "op" && tk.v === v;
  };
  Parser.prototype.expect = function (t, what) {
    var tk = this.peek();
    if (tk.t !== t) fail("E_EXPR_SYNTAX", "em.missing_token", what || t);
    return this.next();
  };

  Parser.prototype.parseExpr = function () {
    var node = this.parseTerm();
    while (this.isOp("+") || this.isOp("-")) {
      var op = this.next().v;
      node = { k: "bin", op: op, left: node, right: this.parseTerm() };
    }
    return node;
  };

  Parser.prototype.parseTerm = function () {
    var node = this.parseFactor();
    while (this.isOp("*") || this.isOp("/")) {
      var op = this.next().v;
      node = { k: "bin", op: op, left: node, right: this.parseFactor() };
    }
    return node;
  };

  Parser.prototype.parseFactor = function () {
    var sign = 1;
    while (this.isOp("+") || this.isOp("-")) {
      if (this.next().v === "-") sign = -sign;
    }
    var node = this.parsePower();
    if (sign < 0) return { k: "neg", e: node };
    return node;
  };

  Parser.prototype.parsePower = function () {
    var base = this.parsePrimary();
    if (this.isOp("**")) {
      this.next();
      return { k: "pow", base: base, exp: this.parseFactor() };
    }
    return base;
  };

  Parser.prototype.parsePrimary = function () {
    var tk = this.next();
    if (tk.t === "num") return { k: "num", v: tk.v };
    if (tk.t === "str") fail("E_EXPR_NODE", "em.number_literal_only");
    if (tk.t === "lp") {
      var inner = this.parseExpr();
      this.expect("rp", "em.rparen");
      return inner;
    }
    if (tk.t === "id") {
      var id = tk.v;
      if (this.peek().t === "lp") {
        if (!Object.prototype.hasOwnProperty.call(ARITY, id)) {
          fail("E_EXPR_FUNC", "em.unknown_func", id);
        }
        this.next();
        var args = [];
        if (this.peek().t !== "rp") {
          args.push(this.parseExpr());
          while (this.peek().t === "comma") {
            this.next();
            args.push(this.parseExpr());
          }
        }
        this.expect("rp", "em.rparen");
        if (args.length !== ARITY[id]) {
          fail("E_EXPR_FUNC", "em.func_arity", id, ARITY[id], args.length);
        }
        return { k: "call", name: id, args: args };
      }
      if (Object.prototype.hasOwnProperty.call(ARITY, id)) {
        fail("E_EXPR_SYNTAX", "em.func_missing_parens", id);
      }
      if (id === "t") return { k: "var" };
      if (Object.prototype.hasOwnProperty.call(CONSTS, id)) return { k: "const", name: id };
      return { k: "param", name: id };
    }
    fail("E_EXPR_SYNTAX", "em.unexpected_token");
    return null;
  };

  function callFn(name, args, t) {
    var x, r;
    if (name === "pulse") {
      return (args[0] <= t && t < args[1]) ? 1.0 : 0.0;
    }
    if (name === "step") {
      return args[0] >= 0 ? 1.0 : 0.0;
    }
    if (name === "abs") return Math.abs(args[0]);
    if (name === "pow") {
      r = Math.pow(args[0], args[1]);
      if (!isFinite(r)) fail("E_EXPR_DOMAIN", "em.domain");
      return r;
    }
    x = args[0];
    if (name === "ln") {
      if (x <= 0) fail("E_EXPR_DOMAIN", "em.domain");
      return Math.log(x);
    }
    if (name === "log") {
      if (x <= 0) fail("E_EXPR_DOMAIN", "em.domain");
      return Math.log(x) / Math.LN10;
    }
    if (name === "sqrt") {
      if (x < 0) fail("E_EXPR_DOMAIN", "em.domain");
      return Math.sqrt(x);
    }
    if (name === "asin" || name === "acos") {
      if (x < -1 || x > 1) fail("E_EXPR_DOMAIN", "em.domain");
      return Math[name](x);
    }
    if (name === "exp") {
      r = Math.exp(x);
      if (!isFinite(r)) fail("E_EXPR_DOMAIN", "em.domain");
      return r;
    }
    r = Math[name](x);
    if (!isFinite(r)) fail("E_EXPR_DOMAIN", "em.domain");
    return r;
  }

  function build(node) {
    switch (node.k) {
      case "num": {
        var nv = node.v;
        return function () { return nv; };
      }
      case "const": {
        var cv = CONSTS[node.name];
        return function () { return cv; };
      }
      case "var":
        return function (env) { return env.t; };
      case "param": {
        var pn = node.name;
        return function (env) { return env[pn]; };
      }
      case "neg": {
        var nf = build(node.e);
        return function (env) { return -nf(env); };
      }
      case "pow": {
        var bf = build(node.base), ef = build(node.exp);
        return function (env) { return Math.pow(bf(env), ef(env)); };
      }
      case "bin": {
        var lf = build(node.left), rf = build(node.right), op = node.op;
        if (op === "/") {
          return function (env) {
            var a = lf(env), b = rf(env);
            if (b === 0) fail("E_EXPR_DIV0", "em.div0");
            return a / b;
          };
        }
        if (op === "+") return function (env) { return lf(env) + rf(env); };
        if (op === "-") return function (env) { return lf(env) - rf(env); };
        return function (env) { return lf(env) * rf(env); };
      }
      case "call": {
        var cf = node.args.map(build), cn = node.name;
        return function (env) {
          var a = cf.map(function (f) { return f(env); });
          return callFn(cn, a, env.t);
        };
      }
    }
    fail("E_EXPR_NODE", "em.bad_node");
    return null;
  }

  function evalFinite(fn, env) {
    var r = fn(env);
    if (typeof r !== "number" || !isFinite(r)) fail("E_EXPR_NONFINITE", "em.nonfinite_result");
    return r;
  }

  function collectParams(node, acc) {
    if (!node) return;
    if (node.k === "param") { acc.push(node.name); return; }
    if (node.k === "neg") { collectParams(node.e, acc); return; }
    if (node.k === "pow") { collectParams(node.base, acc); collectParams(node.exp, acc); return; }
    if (node.k === "bin") { collectParams(node.left, acc); collectParams(node.right, acc); return; }
    if (node.k === "call") { node.args.forEach(function (a) { collectParams(a, acc); }); }
  }

  function compileExpr(source, params) {
    if (typeof source !== "string" || !source.trim()) fail("E_EXPR_SYNTAX", "em.empty_expr");
    var plist = normalizeParams(params);
    var src = source.replace(/\^/g, "**");
    var p = new Parser(tokenize(src));
    var node = p.parseExpr();
    if (p.peek().t !== "eof") fail("E_EXPR_SYNTAX", "em.trailing_chars");
    var used = [];
    collectParams(node, used);
    for (var u = 0; u < used.length; u++) {
      if (!Object.prototype.hasOwnProperty.call(plist, used[u])) {
        fail("E_EXPR_PARAM", "em.undefined_ident", used[u]);
      }
    }
    var fn = build(node);
    return {
      source: source.trim(),
      params: plist,
      call: function (t) {
        if (!isFiniteNum(t)) fail("E_EXPR_NONFINITE", "em.bad_time", t);
        var env = { t: t };
        for (var k in plist) {
          if (Object.prototype.hasOwnProperty.call(plist, k)) env[k] = plist[k];
        }
        return evalFinite(fn, env);
      }
    };
  }

  function asFloat(v, key, segNo) {
    if (typeof v !== "number" || !isFinite(v)) fail("E_EXPR_SEGMENT", key, segNo);
    return v;
  }

  function isClose(a, b) {
    var tol = Math.max(1e-12, 1e-9 * Math.max(Math.abs(a), Math.abs(b)));
    return Math.abs(a - b) <= tol;
  }

  function compilePiecewise(pieces, params) {
    if (!Array.isArray(pieces) || !pieces.length) fail("E_EXPR_SEGMENT", "em.seg_empty");
    var plist = normalizeParams(params);
    var segs = pieces.map(function (p, i) {
      if (!p || typeof p !== "object") fail("E_EXPR_SEGMENT", "em.seg_bad_format", i + 1);
      var t0 = asFloat(p.t0, "em.seg_start_finite", i + 1);
      var t1v;
      if (p.t1 == null) {
        t1v = (i === pieces.length - 1) ? Infinity : null;
      } else {
        t1v = asFloat(p.t1, "em.seg_end_finite", i + 1);
      }
      if (t1v !== null && t1v <= t0) fail("E_EXPR_SEGMENT", "em.seg_order", i + 1);
      return { t0: t0, t1: t1v, expr: compileExpr(p.expr, plist) };
    });
    if (segs[0].t0 !== 0) fail("E_EXPR_SEGMENT", "em.seg_first_zero");
    for (var i = 0; i < segs.length - 1; i++) {
      var a = segs[i].t1;
      if (a === null || !isClose(a, segs[i + 1].t0)) {
        fail("E_EXPR_SEGMENT", "em.seg_discontinuous", i + 1, i + 2);
      }
    }
    return {
      pieces: segs,
      call: function (t) {
        if (!isFiniteNum(t)) fail("E_EXPR_NONFINITE", "em.bad_time", t);
        var seg = segs[segs.length - 1];
        for (var j = 0; j < segs.length; j++) {
          if (t < segs[j].t1) { seg = segs[j]; break; }
        }
        return seg.expr.call(t);
      },
      breakpoints: function () {
        var out = [];
        for (var j = 0; j < segs.length - 1; j++) {
          if (segs[j].t1 !== null) out.push(segs[j].t1);
        }
        return out;
      }
    };
  }

  function compileFunc(spec, params) {
    if (!spec || typeof spec !== "object") fail("E_EXPR_SYNTAX", "em.func_empty");
    var kind = spec.kind || "expr";
    var plist = (params !== undefined && params !== null) ? params : spec.params;
    if (kind === "expr") return compileExpr(spec.expr, plist);
    if (kind === "piecewise") return compilePiecewise(spec.pieces, plist);
    fail("E_EXPR_SYNTAX", "em.unknown_func_kind", kind);
    return null;
  }

  function toError(e) {
    if (e instanceof ExprError) return { ok: false, code: e.code, message: { key: e.key, args: e.args } };
    return { ok: false, code: "E_EXPR_SYNTAX", message: { key: "em.unknown", args: [String(e && e.message ? e.message : e)] } };
  }

  function tryCompile(source, params, t) {
    try {
      var c = compileExpr(source, params);
      var v = c.call(t == null ? 0 : t);
      return { ok: true, compiled: c, value: v };
    } catch (e) {
      return toError(e);
    }
  }

  function tryCompilePiecewise(pieces, params, t) {
    try {
      var c = compilePiecewise(pieces, params);
      var v = c.call(t == null ? 0 : t);
      return { ok: true, compiled: c, value: v, breakpoints: c.breakpoints() };
    } catch (e) {
      return toError(e);
    }
  }

  function tryCompileFunc(spec, params, t) {
    try {
      var c = compileFunc(spec, params);
      var v = c.call(t == null ? 0 : t);
      return { ok: true, compiled: c, value: v };
    } catch (e) {
      return toError(e);
    }
  }

  var api = {
    Error: ExprError,
    CONSTS: CONSTS,
    ARITY: ARITY,
    RESERVED: RESERVED,
    compileExpr: compileExpr,
    compilePiecewise: compilePiecewise,
    compileFunc: compileFunc,
    tryCompile: tryCompile,
    tryCompilePiecewise: tryCompilePiecewise,
    tryCompileFunc: tryCompileFunc
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { ExprEval: api };
  } else {
    root.ExprEval = api;
  }
})(typeof window !== "undefined" ? window : globalThis);