"use strict";

const G = 24;            // 网格步长
const SNAP = G * 0.55;   // 自动连接吸附半径
const BODY_W = 36;       // 元件本体宽（沿主方向）
const BODY_H = 26;       // 元件本体高
const DIRS = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function snap(v) { return Math.round(v / G) * G; }
function dirVec(rot) { return DIRS[((rot % 8) + 8) % 8]; }
function rotAngle(rot) { return ((rot % 8) + 8) % 8 * 45 * Math.PI / 180; }

// 元件编号显示：R0 与 RV0 这类以数字结尾的类型名，加分隔符避免 "RV01" 歧义
function dispId(id) {
  const s = String(id == null ? "" : id);
  const m = s.match(/^(R0|RV0)(\d+)$/);
  return m ? m[1] + "-" + m[2] : s;
}

// 储能元件换算显示
function storageText(value, kind) {
  if (value == null || !isFinite(value)) return "—";
  const a = Math.abs(value);
  let div = 1, unit = kind === "C" ? "F" : "H";
  if (kind === "C") {
    if (a >= 1) { div = 1; unit = "F"; }
    else if (a >= 1e-3) { div = 1e-3; unit = "mF"; }
    else if (a >= 1e-6) { div = 1e-6; unit = "µF"; }
    else if (a >= 1e-9) { div = 1e-9; unit = "nF"; }
    else { div = 1e-12; unit = "pF"; }
  } else {
    if (a >= 1) { div = 1; unit = "H"; }
    else if (a >= 1e-3) { div = 1e-3; unit = "mH"; }
    else if (a >= 1e-6) { div = 1e-6; unit = "µH"; }
    else { div = 1e-9; unit = "nH"; }
  }
  return (value / div).toFixed(4) + " " + unit;
}

// 把目标点吸附到从起点出发的 0/45/90/135 度方向上的网格点（导线为单段斜线/直线）
function snapDir(a, m) {
  const dx = m.x - a.x, dy = m.y - a.y;
  if (dx === 0 && dy === 0) return { x: a.x, y: a.y };
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const ux = Math.cos(k * Math.PI / 4), uy = Math.sin(k * Math.PI / 4);
  const step = (k % 2 !== 0) ? G * Math.SQRT2 : G;
  let n = Math.round((dx * ux + dy * uy) / step);
  if (n === 0) n = 1;
  return { x: a.x + ux * n * step, y: a.y + uy * n * step };
}

// 可变源默认范围：V 取 -20~20，I 取 -1~1
function defaultSrcVar(type) {
  return type === "I" ? { min: -1, max: 1, step: 0.001 } : { min: -20, max: 20, step: 0.1 };
}

// 兼容鸿蒙版扁平函数字段（func_kind/func_expr/func_params/func_pieces）→ func 对象
function liftFlatFunc(c) {
  if (c.func && typeof c.func === "object") return c;
  if (c.func_kind === undefined && c.func_expr === undefined && c.func_pieces === undefined) return c;
  const kind = (c.func_kind === "piecewise") ? "piecewise" : "expr";
  const params = {};
  if (typeof c.func_params === "string" && c.func_params.trim() !== "") {
    for (const seg of c.func_params.split(";")) {
      const s = seg.trim();
      if (s === "") continue;
      const eq = s.indexOf("=");
      if (eq <= 0) continue;
      const k = s.slice(0, eq).trim();
      const v = Number(s.slice(eq + 1).trim());
      if (k !== "" && Number.isFinite(v)) params[k] = v;
    }
  }
  const func = { kind: kind, params: params };
  if (kind === "piecewise") {
    const pieces = [];
    if (typeof c.func_pieces === "string") {
      for (const seg of c.func_pieces.split(";")) {
        const s = seg.trim();
        if (s === "") continue;
        const f = s.split("|");
        if (f.length < 3) continue;
        const t0 = Number(f[0].trim());
        const t1txt = f[1].trim();
        const expr = f[2].trim();
        if (!Number.isFinite(t0) || expr === "") continue;
        const p = { t0: t0, expr: expr };
        if (t1txt !== "") p.t1 = Number(t1txt);
        pieces.push(p);
      }
    }
    if (!pieces.length) pieces.push({ t0: 0, expr: String(c.value != null ? c.value : 0) });
    func.pieces = pieces;
  } else {
    func.expr = String(c.func_expr != null ? c.func_expr : (c.value != null ? c.value : 0));
  }
  c.func = func;
  return c;
}

// 归一化可变源字段：mode 缺省 const；manual 补齐 var；func 缺定义回落 const
function normalizeSrc(c) {
  liftFlatFunc(c);
  if (c.mode !== "manual" && c.mode !== "func") c.mode = "const";
  if (c.mode === "func" && (!c.func || typeof c.func !== "object")) c.mode = "const";
  const v = Number(c.value);
  c.value = Number.isFinite(v) ? v : 0;
  if (c.mode === "manual") {
    const d = defaultSrcVar(c.type);
    const s = (c.var && typeof c.var === "object") ? c.var : {};
    let min = Number(s.min), max = Number(s.max), step = Number(s.step);
    if (!Number.isFinite(min)) min = Math.min(d.min, c.value);
    if (!Number.isFinite(max)) max = Math.max(d.max, c.value);
    if (!Number.isFinite(step) || step <= 0) step = d.step;
    if (min > c.value) min = c.value;
    if (max < c.value) max = c.value;
    if (max <= min) max = min + Math.max(step, 1e-9);
    c.var = { min: min, max: max, step: step };
  }
  return c;
}

// 开关：SW1 单刀单掷（f(t) 取 0/1）；SW2 单刀双掷（f(t) 取 -1/0/1）
const SWITCH_TYPES = ["SW1", "SW2"];
function isSwitchType(type) { return type === "SW1" || type === "SW2"; }
function defaultSwitchFunc() { return { kind: "expr", expr: "1", params: {} }; }
function normalizeSwitch(c) {
  liftFlatFunc(c);
  if (!c.func || typeof c.func !== "object") c.func = defaultSwitchFunc();
  c.mode = "func";
  if (c.type === "SW2" && (!c.clen || c.clen < 2)) c.clen = 2;
  return c;
}

class CircuitCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.components = [];
    this.wires = [];
    this.selected = null;
    this.result = null;
    this.nodeSelectMode = false;
    this.resSelectMode = false;
    this.theoremSelectMode = false;
    this.showNodeLabels = true;
    this.queryPicks = [];
    this._drag = null;
    this._nextId = { R:0, R0:0, RV:0, RV0:0, RP:0, V:0, I:0, VCVS:0, VCCS:0, CCVS:0, CCCS:0, C:0, L:0, GND:0, OC:0, SW1:0, SW2:0, W:0 };
    this.cbSelect = null;
    this.cbModes = null;
    this.cbQuery = null;
    this.cbChange = null;
    this.cbCommit = null;
    this.cbSrc = null;
    this.cbMeshDir = null;
    this.meshLoops = [];
    this._lastFp = null;
    this.diagIds = null;
    this._spacePan = false;
    this.dpr = window.devicePixelRatio || 1;
    this.pan = { x: 0, y: 0 };
    this.scale = 1;
    this._bind();
    this.resize();
  }

  onSelectedChange(cb) { this.cbSelect = cb; }
  onModesReset(cb) { this.cbModes = cb; }
  onQueryNodes(cb) { this.cbQuery = cb; }
  onResNodes(cb) { this.cbRes = cb; }
  onTheoremNodes(cb) { this.cbTheorem = cb; }
  onMeshDir(cb) { this.cbMeshDir = cb; }
  setMeshLoops(loops) {
    this.meshLoops = Array.isArray(loops) ? loops : [];
    this.render();
  }
  _newId(type) { this._nextId[type] = (this._nextId[type]||0)+1; return type + this._nextId[type]; }

  // 渲染配色：随 body.light 切换（浅色投影模式）；printMode 用于黑白打印
  get isLight() { return document.body.classList.contains("light"); }
  _c(k) {
    if (this.printMode) {
      switch (k) {
        case "body": return "#ffffff";
        case "grid": return "rgba(0,0,0,0.10)";
        case "dot": return "rgba(0,0,0,0.16)";
        default: return "#000000";
      }
    }
    const L = this.isLight;
    switch (k) {
      case "wire": return L ? "#1677a8" : "#00d4ff";
      case "body": return L ? "#f7fbfe" : "#0a1f38";
      case "text": return L ? "#123a56" : "#eaf6ff";
      case "label": return L ? "#1d3f57" : "#cfeaff";
      case "grid": return L ? "rgba(90,130,165,0.30)" : "rgba(27,74,122,0.28)";
      case "dot": return L ? "rgba(22,119,168,0.45)" : "rgba(0,212,255,0.5)";
      default: return L ? "#1677a8" : "#00d4ff";
    }
  }

  setOnChange(cb) { this.cbChange = cb; }
  onCommit(cb) { this.cbCommit = cb; }
  onSrcChange(cb) { this.cbSrc = cb; }
  // 撤销/重做快照
  snapshot() {
    return JSON.parse(JSON.stringify({ components: this.components, wires: this.wires }));
  }
  restore(snap) {
    this.loadFromSav(snap || { components: [], wires: [] });
  }
  commitNow() {
    if (this.cbCommit) this.cbCommit(this.snapshot());
  }
  // 导出存档用：保留 a/b 语义，同时补出鸿蒙版所需的扁平坐标 ax/ay/bx/by
  exportWires() {
    return this.wires.map(w => {
      const a = (w && w.a) || { x: 0, y: 0 };
      const b = (w && w.b) || { x: 0, y: 0 };
      const pa = a.comp != null ? this._pinPoint(a) : { x: Number(a.x) || 0, y: Number(a.y) || 0 };
      const pb = b.comp != null ? this._pinPoint(b) : { x: Number(b.x) || 0, y: Number(b.y) || 0 };
      return { id: w.id, a: a, b: b, ax: pa.x, ay: pa.y, bx: pb.x, by: pb.y };
    });
  }
  _commit() { this.commitNow(); }
  setDiagIds(ids) {
    this.diagIds = (ids && ids.length) ? new Set(ids) : null;
    this.render();
  }

  // 电路指纹：只要参与求解的字段变化就改变，用于判断结果是否过期
  fingerprint() {
    const parts = [];
    for (const c of this.components) {
      parts.push([c.id, c.type, c.value, c.cx, c.cy, c.rot || 0, c.len || 2, c.clen || 1,
        c.flip ? 1 : 0, c.target ? 1 : 0, (c.target_quantities || []).join(""),
        c.solve_param ? 1 : 0, c.known_type || "", c.known_id || "",
        c.known_value == null ? "" : c.known_value, c.control_component || "",
        c.assoc_mode || "", c.define_assoc ? 1 : 0, c.define_ref_current ? 1 : 0,
        c.precision == null ? "" : c.precision, c.pos == null ? "" : c.pos,
        c.mode || "", c.var ? [c.var.min, c.var.max, c.var.step].join(",") : "",
        c.func ? JSON.stringify(c.func) : ""].join("\u0001"));
    }
    for (const w of this.wires) {
      const ea = w.a.comp != null ? w.a.comp + ":" + w.a.pin : w.a.x + "," + w.a.y;
      const eb = w.b.comp != null ? w.b.comp + ":" + w.b.pin : w.b.x + "," + w.b.y;
      parts.push(ea + "~" + eb);
    }
    return parts.join("\u0002");
  }

  rotateSelected(dir) {
    const c = this.getSelectedComp();
    if (!c) return false;
    c.rot = (((c.rot || 0) + (dir || 1)) % 8 + 8) % 8;
    this.render(); this._fireSelect();
    this._commit();
    return true;
  }

  toggleFlipSelected() {
    const c = this.getSelectedComp();
    if (!c || c.type === "GND") return false;
    this.flipDirection(c); this._fireSelect();
    this._commit();
    return true;
  }

  loadFromSav(data) {
    const comps = Array.isArray(data && data.components) ? data.components : [];
    const wires = Array.isArray(data && data.wires) ? data.wires : [];
    this._resetSelectModes();
    this.components = comps.map(c => {
      const type = c.type || "R";
      const o = Object.assign({}, c);
      o.type = type;
      o.cx = Math.round(Number(o.cx) || 0);
      o.cy = Math.round(Number(o.cy) || 0);
      o.rot = o.rot || 0;
      o.len = o.len || 2;
      o.clen = o.clen || 1;
      o.value = (o.value != null) ? o.value : this.defaultValue(type);
      if (type === "RP") {
        o.pos = (o.pos != null) ? Math.min(1, Math.max(0, Number(o.pos) || 0)) : 0.5;
        o.clen = o.clen || 1;
      }
      if (type === "V" || type === "I") normalizeSrc(o);
      if (isSwitchType(type)) normalizeSwitch(o);
      return o;
    });
    this.wires = wires.map(w => {
      // 兼容两种存档：电脑版 { a:{comp,pin}|{x,y}, b:{...} } 与鸿蒙版 { ax,ay,bx,by }
      const normEnd = (end, x, y) => {
        if (end != null && typeof end === "object") {
          if (end.comp != null) return { comp: end.comp, pin: Number(end.pin) || 0 };
          if (end.x != null && end.y != null) return { x: Number(end.x) || 0, y: Number(end.y) || 0 };
        }
        return { x: Number(x) || 0, y: Number(y) || 0 };
      };
      return { id: w.id, a: normEnd(w.a, w.ax, w.ay), b: normEnd(w.b, w.bx, w.by) };
    });
    this._nextId = { R:0, R0:0, RV:0, RV0:0, RP:0, V:0, I:0, VCVS:0, VCCS:0, CCVS:0, CCCS:0, C:0, L:0, GND:0, OC:0, SW1:0, SW2:0, W:0 };
    for (const c of this.components) {
      const t = c.type;
      if (this._nextId[t] == null) this._nextId[t] = 0;
      const cid = String(c.id == null ? "" : c.id);
      if (cid.length > t.length && cid.slice(0, t.length) === t) {
        const num = parseInt(cid.slice(t.length), 10);
        if (!isNaN(num)) this._nextId[t] = Math.max(this._nextId[t], num);
      }
    }
    for (const w of this.wires) {
      const wid = String(w.id == null ? "" : w.id);
      if (wid.length > 1 && wid.slice(0, 1) === "W") {
        const num = parseInt(wid.slice(1), 10);
        if (!isNaN(num)) this._nextId.W = Math.max(this._nextId.W, num);
      }
    }
    this.selected = null;
    this.diagIds = null;
    this._fireSelect();
    this.render();
    return this.components.length;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    const w = Math.round(r.width), h = Math.round(r.height);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.w = w; this.h = h;
    this.render();
  }

  _toWorld(s) { return { x: (s.x - this.pan.x) / this.scale, y: (s.y - this.pan.y) / this.scale }; }
  _world(e) { return this._toWorld(this._pos(e)); }
  _centerWorld() { return this._toWorld({ x: this.w / 2, y: this.h / 2 }); }

  defaultValue(type) {
    const v = { R:1000, R0:1000, RV:1000, RV0:1000, RP:1000, V:5, I:0.001, VCVS:2, VCCS:0.5, CCVS:2, CCCS:2,
      C:0.000001, L:0.001, GND:0, OC:0, SW1:0, SW2:1 }[type];
    return v == null ? 0 : v;
  }
  pinCount(type) {
    if (type === "GND") return 1;
    if (type === "RP" || type === "SW2") return 3;
    return 2;
  }

  // 引脚世界坐标（始终落在网格上）
  pinPos(comp, pin) {
    const c = { x: comp.cx, y: comp.cy };
    if (comp.type === "GND") return c;
    const d = dirVec(comp.rot || 0);
    const len = (comp.len || 2) * G;
    const off = { x: d[0] * len, y: d[1] * len };
    if (pin === 0) return { x: c.x - off.x, y: c.y - off.y };
    if (pin === 1) return { x: c.x + off.x, y: c.y + off.y };
    const p = dirVec((comp.rot || 0) + 2);
    const clen = (comp.clen || 1) * G;
    const coff = { x: p[0] * clen, y: p[1] * clen };
    if (pin === 2) return { x: c.x + coff.x, y: c.y + coff.y };
    if (pin === 3) return { x: c.x - coff.x, y: c.y - coff.y };
  }

  _pinDist(comp) {
    const d = dirVec(comp.rot || 0);
    return Math.hypot(d[0], d[1]) * (comp.len || 2) * G;
  }
  _cPinDist(comp) {
    const p = dirVec((comp.rot || 0) + 2);
    return Math.hypot(p[0], p[1]) * (comp.clen || 1) * G;
  }

  addComponent(type, x, y) {
    const c = this._centerWorld();
    if (x == null) x = c.x + (this.components.length % 5) * G - 2 * G;
    if (y == null) y = c.y + (this.components.length % 5) * G - 2 * G;
    const used = new Set();
    for (const it of this.components) used.add(it.id);
    for (const w of this.wires) used.add(w.id);
    let id = this._newId(type);
    while (used.has(id)) id = this._newId(type);
    const comp = {
      id: id, type,
      cx: snap(x), cy: snap(y),
      rot: type === "GND" ? 2 : 0,
      len: 2, clen: (type === "RP" || type === "SW2") ? 2 : 1,
      value: this.defaultValue(type),
    };
    if (type === "RP") comp.pos = 0.5;
    if (type === "V" || type === "I") normalizeSrc(comp);
    if (isSwitchType(type)) normalizeSwitch(comp);
    this.components.push(comp);
    this.selected = { kind: "comp", id: comp.id };
    this._fireSelect();
    this.render();
    this._commit();
    return comp;
  }

  removeSelected() {
    if (!this.selected) return;
    if (this.selected.kind === "comp") {
      const id = this.selected.id;
      this.components = this.components.filter(c => c.id !== id);
      this.wires = this.wires.filter(w => w.a.comp !== id && w.b.comp !== id);
      for (const c of this.components) {
        if (c.control_component === id) c.control_component = null;
        if (c.known_id === id) c.known_id = null;
      }
    } else if (this.selected.kind === "wire") {
      this.wires = this.wires.filter(w => w.id !== this.selected.id);
    }
    this.selected = null;
    this._fireSelect();
    this.render();
    this._commit();
  }

  flipDirection(comp) {
    comp.flip = !comp.flip;
    this.render();
  }

  _resetSelectModes() {
    this.nodeSelectMode = false;
    this.resSelectMode = false;
    this.theoremSelectMode = false;
    this.queryPicks = [];
    this._drag = null;
    if (this.cbModes) this.cbModes();
  }

  clear() {
    this._resetSelectModes();
    this.components = []; this.wires = []; this.selected = null; this.result = null;
    this.queryPicks = [];
    this._nextId = { R:0, R0:0, RV:0, RV0:0, RP:0, V:0, I:0, VCVS:0, VCCS:0, CCVS:0, CCCS:0, C:0, L:0, GND:0, OC:0, SW1:0, SW2:0, W:0 };
    this._fireSelect();
    this.render();
    this._commit();
  }

  getSelectedComp() {
    if (!this.selected || this.selected.kind !== "comp") return null;
    return this.components.find(c => c.id === this.selected.id) || null;
  }
  setNodeSelectMode(on) { this.nodeSelectMode = on; this.queryPicks = []; this.render(); }
  setResSelectMode(on) { this.resSelectMode = on; this.queryPicks = []; this.render(); }
  setTheoremSelectMode(on) { this.theoremSelectMode = on; this.queryPicks = []; this.render(); }
  setShowNodeLabels(on) { this.showNodeLabels = on; this.render(); }
  setResult(r) { this.result = r; this.render(); }
  _fireSelect() { if (this.cbSelect) this.cbSelect(this.getSelectedComp()); }

  // ---------- 结点合并 ----------
  _wireVerts(w) {
    const a = w.a.comp != null ? this._pinPoint(w.a) : w.a;
    const b = w.b.comp != null ? this._pinPoint(w.b) : w.b;
    return [a, b];
  }
  _pinPoint(ref) {
    const c = this.components.find(cc => cc.id === ref.comp);
    return c ? this.pinPos(c, ref.pin) : { x: 0, y: 0 };
  }

  computeNodes() {
    const pts = [];
    for (const c of this.components) {
      const pc = this.pinCount(c.type);
      for (let p = 0; p < pc; p++) {
        const pp = this.pinPos(c, p);
        pts.push({ kind: "pin", comp: c.id, pin: p, ...pp });
      }
    }
    const wireVerts = [];
    for (const w of this.wires) {
      const vs = this._wireVerts(w);
      vs.forEach(v => pts.push({ kind: "wv", wire: w.id, ...v }));
      wireVerts.push(vs);
    }
    const n = pts.length;
    const par = Array.from({ length: n }, (_, i) => i);
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const union = (i, j) => { par[find(i)] = find(j); };

    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        if (dist(pts[i], pts[j]) < SNAP) union(i, j);
    for (const vs of wireVerts) {
      const idx = vs.map(v => pts.findIndex(p => p.kind === "wv" && p.x === v.x && p.y === v.y));
      for (let k = 0; k < idx.length - 1; k++)
        if (idx[k] >= 0 && idx[k+1] >= 0) union(idx[k], idx[k+1]);
    }

    const groupIdOf = new Map();
    let gid = 0;
    const gidOf = (g) => { if (!groupIdOf.has(g)) groupIdOf.set(g, "n" + (gid++)); return groupIdOf.get(g); };
    const compNode = (compId, pin) => {
      const i = pts.findIndex(p => p.kind === "pin" && p.comp === compId && p.pin === pin);
      return i < 0 ? null : gidOf(find(i));
    };
    let ground = null;
    for (const c of this.components) if (c.type === "GND") { ground = compNode(c.id, 0); break; }

    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const g = find(i);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(pts[i]);
    }
    const nodeCenters = [];
    for (const [g, members] of groups) {
      const id = gidOf(g);
      const pins = members.filter(m => m.kind === "pin");
      if (!pins.length) continue;
      const cx = members.reduce((s, p) => s + p.x, 0) / members.length;
      const cy = members.reduce((s, p) => s + p.y, 0) / members.length;
      nodeCenters.push({ id, x: cx, y: cy, pins });
    }
    return { compNode, ground, nodeCenters };
  }

  getCircuitData() {
    const { compNode, ground } = this.computeNodes();
    const comps = [];
    for (const c of this.components) {
      if (c.type === "GND") continue;
      const obj = { id: c.id, type: c.type, value: c.value };
      if (c.type === "V" || c.type === "I") {
        obj.phase = Number(c.phase) || 0;
        const m = c.mode || "const";
        if (m !== "const") obj.mode = m;
        if (m === "manual" && c.var) obj.var = { min: c.var.min, max: c.var.max, step: c.var.step };
        if (m === "func" && c.func) obj.func = c.func;
      }
      if (c.target) obj.target = true;
      if (c.solve_param) {
        obj.solve_param = true;
        if (c.known_type) obj.known_type = c.known_type;
        if (c.known_id) obj.known_id = c.known_id;
        if (c.known_value != null) obj.known_value = c.known_value;
      }
      const swap = !!c.flip;
      const nb0 = compNode(c.id, 0);
      const nb1 = compNode(c.id, 1);
      obj.node1 = swap ? nb1 : nb0;
      obj.node2 = swap ? nb0 : nb1;
      if (isSwitchType(c.type)) {
        obj.mode = "func";
        obj.func = c.func || defaultSwitchFunc();
      }
      if (c.type === "RP") {
        obj.node3 = compNode(c.id, 2);
        obj.pos = (c.pos == null) ? 0.5 : Math.min(1, Math.max(0, c.pos));
      }
      if (c.type === "SW2") {
        obj.node3 = compNode(c.id, 2);
      }
      if (c.type === "VCVS" || c.type === "VCCS" || c.type === "CCVS" || c.type === "CCCS") {
        obj.control_component = c.control_component || null;
        if (c.type === "VCVS" || c.type === "VCCS") {
          const cn = c.control_nodes;
          if (Array.isArray(cn) && cn.length === 2 && cn[0] && cn[1] && cn[0] !== cn[1]) {
            const probeId = c.id + "_PROBE";
            comps.push({ id: probeId, type: "OC", value: 0, node1: cn[0], node2: cn[1] });
            obj.control_component = probeId;
          }
        }
      }
      comps.push(obj);
    }
    return { components: comps, ground_node: ground || "gnd" };
  }

  // 网孔识别用的真实几何：元件引脚坐标 + 导线端点坐标（与画布一致）
  getMeshGeometry() {
    const pins = {};
    for (const c of this.components) {
      if (c.type === "GND") continue;
      const pc = this.pinCount(c.type);
      const arr = [];
      for (let p = 0; p < pc; p++) {
        const pp = this.pinPos(c, p);
        arr.push([pp.x, pp.y]);
      }
      if (c.flip && arr.length >= 2) {
        const t = arr[0]; arr[0] = arr[1]; arr[1] = t;
      }
      pins[c.id] = arr;
    }
    const wires = [];
    for (const w of this.wires) {
      const vs = this._wireVerts(w);
      wires.push([[vs[0].x, vs[0].y], [vs[1].x, vs[1].y]]);
    }
    return { pins, wires };
  }

  loadFromAI(circuit) {
    this._resetSelectModes();
    this.components = [];
    this.wires = [];
    this.selected = null;
    this._nextId = { R:0, R0:0, RV:0, RV0:0, RP:0, V:0, I:0, VCVS:0, VCCS:0, CCVS:0, CCCS:0, C:0, L:0, GND:0, OC:0, SW1:0, SW2:0, W:0 };
    const idMap = {};
    const compNodes = [];
    for (const sc of (circuit.components || [])) {
      const type = sc.type || 'R';
      const comp = {
        id: this._newId(type), type,
        cx: Math.round((sc.cx || 0) * G), cy: Math.round((sc.cy || 0) * G),
        rot: sc.rot || 0, len: 2, clen: 1,
        value: sc.value != null ? sc.value : this.defaultValue(type),
      };
      if (type === "RP") comp.pos = (sc.pos != null) ? Math.min(1, Math.max(0, Number(sc.pos) || 0)) : 0.5;
      if (type === "V" || type === "I") normalizeSrc(comp);
      if (isSwitchType(type)) normalizeSwitch(comp);
      if (sc.id) idMap[sc.id] = comp.id;
      if (sc.flip) comp.flip = true;
      this.components.push(comp);
      compNodes.push({ comp, n1: sc.n1, n2: sc.n2, type });
    }
    for (const sc of (circuit.components || [])) {
      if (sc.control_component && sc.id) {
        const comp = this.components.find(c => c.id === idMap[sc.id]);
        if (comp) comp.control_component = idMap[sc.control_component] || null;
      }
    }
    const nodePins = {};
    for (const cn of compNodes) {
      const pc = this.pinCount(cn.type);
      if (pc >= 1 && cn.n1) {
        const pp = this.pinPos(cn.comp, 0);
        if (!nodePins[cn.n1]) nodePins[cn.n1] = [];
        nodePins[cn.n1].push(pp);
      }
      if (pc >= 2 && cn.n2) {
        const pp = this.pinPos(cn.comp, 1);
        if (!nodePins[cn.n2]) nodePins[cn.n2] = [];
        nodePins[cn.n2].push(pp);
      }
    }
    for (const node in nodePins) {
      const pins = nodePins[node];
      if (pins.length < 2) continue;
      const cx = Math.round(pins.reduce((s, p) => s + p.x, 0) / pins.length);
      const cy = Math.round(pins.reduce((s, p) => s + p.y, 0) / pins.length);
      for (const pin of pins) {
        const px = Math.round(pin.x), py = Math.round(pin.y);
        if (px === cx && py === cy) continue;
        const mid = { x: cx, y: py };
        this.wires.push({ id: 'W' + (++this._nextId.W), a: { x: px, y: py }, b: mid });
        if (mid.x !== cx || mid.y !== cy)
          this.wires.push({ id: 'W' + (++this._nextId.W), a: mid, b: { x: cx, y: cy } });
      }
    }

    for (const wire of (circuit.wires || [])) {
      if (!Array.isArray(wire) || wire.length < 2) continue;
      for (let i = 0; i < wire.length - 1; i++) {
        this.wires.push({
          id: 'W' + (++this._nextId.W),
          a: { x: Math.round(wire[i].x * G), y: Math.round(wire[i].y * G) },
          b: { x: Math.round(wire[i+1].x * G), y: Math.round(wire[i+1].y * G) },
        });
      }
    }
    this.render();
    this._fireSelect();
  }

  // ---------- 命中测试 ----------
  _toLocal(comp, x, y) {
    const a = -rotAngle(comp.rot || 0);
    const dx = x - comp.cx, dy = y - comp.cy;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }
  _hitComp(x, y) {
    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      if (c.type === "GND") {
        if (Math.hypot(x - c.cx, y - c.cy) < 22) return c;
        continue;
      }
      const l = this._toLocal(c, x, y);
      const pd = this._pinDist(c);
      if (Math.abs(l.x) < pd + 10 && Math.abs(l.y) < BODY_H / 2 + 8) return c;
      const pc = this.pinCount(c.type);
      for (let p = 0; p < pc; p++) {
        const pp = this.pinPos(c, p);
        if (Math.hypot(x - pp.x, y - pp.y) < 9) return c;
      }
    }
    return null;
  }
  _hitSrcHandle(x, y) {
    const tol = 14 / this.scale;
    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      if (c.type !== "V" && c.type !== "I") continue;
      if ((c.mode || "const") !== "manual") continue;
      const l = this._toLocal(c, x, y);
      if (Math.hypot(l.x, l.y + 26.5) <= tol) return c;
    }
    return null;
  }
  _nearestPin(x, y, maxd = SNAP) {
    let best = null, bd = maxd;
    for (const c of this.components) {
      const pc = this.pinCount(c.type);
      for (let p = 0; p < pc; p++) {
        const pp = this.pinPos(c, p);
        const d = Math.hypot(x - pp.x, y - pp.y);
        if (d < bd) { bd = d; best = { comp: c.id, pin: p }; }
      }
    }
    return best;
  }
  _nearestNodeCenter(x, y, maxd = 24) {

    const { nodeCenters } = this.computeNodes();
    let best = null, bd = maxd;
    for (const nc of nodeCenters) {
      const d = Math.hypot(x - nc.x, y - nc.y);
      if (d < bd) { bd = d; best = nc; }
    }
    return best;
  }

  // ---------- 事件 ----------
  _bind() {
    const c = this.canvas;
    c.addEventListener("mousedown", e => this._down(e));
    window.addEventListener("mousemove", e => this._move(e));
    window.addEventListener("mouseup", e => this._up(e));
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", e => this._key(e));
    window.addEventListener("keyup", e => this._keyUp(e));
    c.addEventListener("wheel", e => this._wheel(e), { passive: false });
  }
  _pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  _key(e) {
    const tg = e.target;
    if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT")) return;
    if (e.key === " " || e.code === "Space") {
      if (!this._spacePan) { this._spacePan = true; this.canvas.style.cursor = "grab"; }
      e.preventDefault();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = (e.key || "").toLowerCase();
      if (k === "r") {
        if (this.rotateSelected(e.shiftKey ? -1 : 1)) e.preventDefault();
        return;
      }
      if (k === "f") {
        if (this.toggleFlipSelected()) e.preventDefault();
        return;
      }
    }
    if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const comp = this.getSelectedComp();
      if (!comp) return;
      e.preventDefault();
      comp.rot = (((comp.rot || 0) + (e.key === "ArrowRight" ? 1 : 7)) % 8 + 8) % 8;
      this.render(); this._fireSelect(); return;
    }
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      this._zoom(e.key === "ArrowUp" ? 1.12 : 1 / 1.12);
      return;
    }
    if (e.key === "Delete") {
      if (this.selected) { e.preventDefault(); this.removeSelected(); if (this.cbSelect) this.cbSelect(null); }
      return;
    }
    if (!e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const step = 48;
      if (e.key === "ArrowLeft") this.pan.x += step;
      else if (e.key === "ArrowRight") this.pan.x -= step;
      else if (e.key === "ArrowUp") this.pan.y += step;
      else if (e.key === "ArrowDown") this.pan.y -= step;
      this.render();
    }
  }
  _keyUp(e) {
    if (e.key === " " || e.code === "Space") {
      this._spacePan = false;
      this.canvas.style.cursor = "";
      if (this._drag && this._drag.mode === "pan") { this._drag = null; this.render(); }
    }
  }
  _zoom(factor) {
    this._zoomAt(factor, this.w / 2, this.h / 2);
  }
  _zoomAt(factor, cx, cy) {
    const wx = (cx - this.pan.x) / this.scale, wy = (cy - this.pan.y) / this.scale;
    this.scale = Math.max(0.3, Math.min(3.5, this.scale * factor));
    this.pan.x = cx - wx * this.scale;
    this.pan.y = cy - wy * this.scale;
    this.render();
  }
  _wheel(e) {
    e.preventDefault();
    if (e.shiftKey) {
      const comp = this.getSelectedComp();
      if (!comp || comp.type === "GND") return;
      comp.len = Math.max(1, Math.min(12, (comp.len || 2) + (e.deltaY < 0 ? 1 : -1)));
      this.render();
      this._fireSelect();
      this._commit();
      return;
    }
    const p = this._pos(e);
    this._zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  }

  _startPan(e) {
    const p = this._pos(e);
    this._drag = { mode: "pan", sx: p.x, sy: p.y, ox: this.pan.x, oy: this.pan.y, moved: false };
    this.canvas.style.cursor = "grabbing";
  }

  _down(e) {
    if (e.button === 1) {
      e.preventDefault();
      this._startPan(e);
      return;
    }
    const { x, y } = this._world(e);
    if (this._spacePan) {
      this._startPan(e);
      return;
    }
    if ((this.nodeSelectMode && this.result) || this.resSelectMode || this.theoremSelectMode) {
      const nc = this._nearestNodeCenter(x, y, 28 / this.scale);
      if (nc) {
        this.queryPicks.push(nc);
        if (this.queryPicks.length === 2) {
          if (this.nodeSelectMode && this.cbQuery) this.cbQuery(this.queryPicks[0], this.queryPicks[1]);
          if (this.resSelectMode && this.cbRes) this.cbRes(this.queryPicks[0], this.queryPicks[1]);
          if (this.theoremSelectMode && this.cbTheorem) this.cbTheorem(this.queryPicks[0], this.queryPicks[1]);
        } else if (this.queryPicks.length > 2) {
          this.queryPicks = [nc];
        }
        this.render();
      }
      return;
    }
    if (this.meshLoops.length && !e.ctrlKey && !e.metaKey && e.button === 0) {
      const mi = this._hitMesh(x, y);
      if (mi >= 0 && this.cbMeshDir) { this.cbMeshDir(mi); return; }
    }
    if (e.ctrlKey || e.metaKey) {
      const aPin = this._nearestPin(x, y);
      this._drag = {
        mode: "wire",
        a: aPin ? { comp: aPin.comp, pin: aPin.pin } : { x: snap(x), y: snap(y) },
        b: { x: snap(x), y: snap(y) },
      };
      return;
    }
    const sh = this._hitSrcHandle(x, y);
    if (sh) {
      this.selected = { kind: "comp", id: sh.id };
      this._drag = { mode: "src", id: sh.id, sy: e.clientY, v0: Number(sh.value) || 0 };
      this.canvas.style.cursor = "ns-resize";
      this._fireSelect();
      this.render();
      return;
    }
    const hit = this._hitComp(x, y);
    if (hit) {
      this.selected = { kind: "comp", id: hit.id };
      this._drag = { mode: "comp", id: hit.id, dx: x - hit.cx, dy: y - hit.cy, ox: hit.cx, oy: hit.cy };
      this._fireSelect();
    } else {
      this.selected = null;
      this._fireSelect();
      this._startPan(e);
    }
    this.render();
  }
  _move(e) {
    if (!this._drag) {
      const w = this._world(e);
      this.canvas.style.cursor = this._hitSrcHandle(w.x, w.y) ? "ns-resize" : "";
      return;
    }
    if (this._drag.mode === "pan") {
      const p = this._pos(e);
      const dx = p.x - this._drag.sx, dy = p.y - this._drag.sy;
      if (!this._drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      this._drag.moved = true;
      this.pan.x = this._drag.ox + dx;
      this.pan.y = this._drag.oy + dy;
      this.render();
      return;
    }
    if (this._drag.mode === "src") {
      const c = this.components.find(cc => cc.id === this._drag.id);
      if (c) {
        const vr = c.var || defaultSrcVar(c.type);
        const step = Number(vr.step) > 0 ? Number(vr.step) : 0.1;
        const n = Math.round((this._drag.sy - e.clientY) / 8);
        let v = this._drag.v0 + n * step;
        v = Math.min(Number(vr.max), Math.max(Number(vr.min), v));
        v = Number(v.toFixed(10));
        if (v !== c.value) {
          c.value = v;
          this.render();

        }
      }
      return;
    }
    const { x, y } = this._world(e);
    if (this._drag.mode === "comp") {
      const c = this.components.find(cc => cc.id === this._drag.id);
      if (c) { c.cx = snap(x - this._drag.dx); c.cy = snap(y - this._drag.dy); this.render(); }
    } else if (this._drag.mode === "wire") {
      const a = this._drag.a.comp != null ? this._pinPoint(this._drag.a) : this._drag.a;
      const b = snapDir(a, { x: snap(x), y: snap(y) });
      const np = this._nearestPin(b.x, b.y, 1);
      this._drag.b = np ? { comp: np.comp, pin: np.pin } : b;
      this.render();
    }
  }
  _up(e) {
    if (this._drag && this._drag.mode === "src") {
      this.canvas.style.cursor = "";
      const c = this.components.find(cc => cc.id === this._drag.id);
      if (c) {
        this._fireSelect();
        this._commit();
        if (this.cbSrc) this.cbSrc(c);
      }
      this._drag = null;
      return;
    }
    if (this._drag && this._drag.mode === "pan") {
      this.canvas.style.cursor = this._spacePan ? "grab" : "";
      this._drag = null;
      return;
    }
    if (this._drag && this._drag.mode === "wire") {
      const a = this._drag.a, b = this._drag.b;
      const ap = a.comp != null ? this._pinPoint(a) : a;
      const bp = b.comp != null ? this._pinPoint(b) : b;
      if (dist(ap, bp) > 4) {
        this.wires.push({ id: this._newId("W"), a, b });
        this.render();
        this._commit();
      } else {
        this.render();
      }
    } else if (this._drag && this._drag.mode === "comp") {
      const c = this.components.find(cc => cc.id === this._drag.id);
      if (c && (c.cx !== this._drag.ox || c.cy !== this._drag.oy)) this._commit();
    }
    this._drag = null;
  }

  // ---------- 绘制 ----------
  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.printMode) { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, this.w, this.h); }
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.pan.x, this.dpr * this.pan.y);
    if (!this.printMode) this._drawGrid();
    for (const w of this.wires) this._drawWire(w);
    for (const c of this.components) this._drawComp(c);
    if (this.meshLoops.length) this._drawMeshLoops();
    if (this.diagIds) this._drawDiagMarks();
    if (this._drag && this._drag.mode === "wire") this._drawDragWire();
    if (this.showNodeLabels) this._drawNodes();
    if (this.nodeSelectMode || this.resSelectMode || this.theoremSelectMode) this._drawQueryPicks();
    if (this.cbChange) {
      const fp = this.fingerprint();
      if (fp !== this._lastFp) { this._lastFp = fp; this.cbChange(fp); }
    }
  }
  _drawMeshLoops() {
    const ctx = this.ctx;
    const pm = !!this.printMode;
    const col = pm ? "#000000" : "#ff5b6e";
    ctx.save();
    for (const loop of this.meshLoops) {
      const r = loop.r || 26;
      const cx = loop.cx, cy = loop.cy;
      ctx.strokeStyle = col;
      ctx.lineWidth = pm ? 1.8 : 2.2;
      ctx.setLineDash(pm ? [7, 5] : [8, 5]);
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const dir = (loop.orientation || 1) < 0 ? -1 : 1;
      ctx.fillStyle = col;
      for (const base of [-0.62, 0.38]) {
        const ang = base * Math.PI;
        this._meshArrow(
          ctx,
          cx + Math.cos(ang) * r, cy + Math.sin(ang) * r,
          -Math.sin(ang) * dir, Math.cos(ang) * dir,
          pm ? 7 : 8
        );
      }
      const label = loop.id || "m";
      ctx.font = "bold 12px monospace";
      ctx.textAlign = "center";
      const lx = cx, ly = cy - r - 7;
      if (!pm) {
        const w = ctx.measureText(label).width + 8;
        ctx.fillStyle = "rgba(10,31,56,0.85)";
        ctx.fillRect(lx - w / 2, ly - 11, w, 14);
        ctx.fillStyle = col;
        ctx.fillText(label, lx, ly);
      } else {
        ctx.fillStyle = col;
        ctx.fillText(label, lx, ly);
      }
    }
    ctx.restore();
  }

  _meshArrow(ctx, x, y, tx, ty, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ty, tx));
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.62, size * 0.58);
    ctx.lineTo(-size * 0.62, -size * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _hitMesh(x, y) {
    const tol = 12 / this.scale;
    for (let i = 0; i < this.meshLoops.length; i++) {
      const L = this.meshLoops[i];
      const r = L.r || 26;
      const d = Math.hypot(x - L.cx, y - L.cy);
      if (Math.abs(d - r) <= tol) return i;
    }
    return -1;
  }

  _drawDiagMarks() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = this.printMode ? "#000000" : "#ff5b6e";
    ctx.lineWidth = 2 / this.scale;
    ctx.shadowColor = this.printMode ? "#000000" : "#ff5b6e";
    ctx.shadowBlur = this.printMode ? 0 : 8;
    for (const c of this.components) {
      if (!this.diagIds.has(c.id)) continue;
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, 34, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  _drawGrid() {
    const ctx = this.ctx;
    const xmin = (0 - this.pan.x) / this.scale, xmax = (this.w - this.pan.x) / this.scale;
    const ymin = (0 - this.pan.y) / this.scale, ymax = (this.h - this.pan.y) / this.scale;
    const x0 = Math.floor(xmin / G) * G, x1 = Math.ceil(xmax / G) * G;
    const y0 = Math.floor(ymin / G) * G, y1 = Math.ceil(ymax / G) * G;
    ctx.strokeStyle = this._c("grid");
    ctx.lineWidth = 1 / this.scale;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += G) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    for (let y = y0; y <= y1; y += G) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
    ctx.fillStyle = this._c("dot");
    const r = 0.9 / this.scale;
    for (let x = x0; x <= x1; x += G)
      for (let y = y0; y <= y1; y += G) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI*2); ctx.fill(); }
  }
  _drawPolyline(verts, color, dash) {
    const ctx = this.ctx;
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    if (dash) ctx.setLineDash(dash);
    ctx.shadowColor = color; ctx.shadowBlur = this.printMode ? 0 : (this.isLight ? 2 : 6);
    ctx.beginPath(); ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
    ctx.stroke(); ctx.shadowBlur = 0; ctx.setLineDash([]);
  }
  _drawWire(w) {
    this._drawPolyline(this._wireVerts(w), this._c("wire"));
  }
  _drawDragWire() {
    const a = this._drag.a.comp != null ? this._pinPoint(this._drag.a) : this._drag.a;
    const b = this._drag.b.comp != null ? this._pinPoint(this._drag.b) : this._drag.b;
    this._drawPolyline([a, b], "rgba(0,212,255,0.65)", [5, 4]);
  }

  _drawComp(c) {
    const ctx = this.ctx;
    const pm = !!this.printMode;
    const sel = !pm && this.selected && this.selected.kind === "comp" && this.selected.id === c.id;
    const tgt = !!c.target;
    const sp = !pm && !!c.solve_param;
    ctx.save();
    ctx.translate(c.cx, c.cy);
    ctx.rotate(rotAngle(c.rot || 0));
    ctx.lineWidth = (pm && tgt) ? 3.6 : 2;
    ctx.strokeStyle = sel ? "#ffce4a" : (sp ? "#ff5b6e" : (tgt ? (pm ? "#000000" : "#ffd700") : this._c("wire")));
    ctx.fillStyle = this._c("body");
    ctx.shadowColor = sel ? "#ffce4a" : (sp ? "#ff5b6e" : (tgt ? (pm ? "#000000" : "#ffd700") : this._c("wire")));
    ctx.shadowBlur = pm ? 0 : (this.isLight
      ? (sel ? 8 : (sp ? 7 : (tgt ? 6 : 2)))
      : (sel ? 14 : (sp ? 12 : (tgt ? 10 : 5))));

    if (c.type === "GND") {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, 0); ctx.stroke();
      ctx.shadowBlur = sel ? 10 : 3;
      for (let i = 0; i < 3; i++) {
        const ww = 16 - i * 5, cx = 14 + i * 5;
        ctx.beginPath(); ctx.moveTo(cx, -ww); ctx.lineTo(cx, ww); ctx.stroke();
      }
      ctx.restore();
      this._label(c.cx - dirVec(c.rot||0)[0]*22, c.cy - dirVec(c.rot||0)[1]*22, dispId(c.id), sel);
      return;
    }

    const pd = this._pinDist(c);
    const pc = this.pinCount(c.type);
    ctx.beginPath();
    ctx.moveTo(-pd, 0); ctx.lineTo(-BODY_W/2, 0);
    ctx.moveTo(BODY_W/2, 0); ctx.lineTo(pd, 0);
    ctx.stroke();

    if (c.type === "R") {
      this._zigzag(-BODY_W/2, 0, BODY_W/2, 0, 6);
      ctx.shadowBlur = 0;
      const sx = c.flip ? -1 : 1;
      ctx.fillStyle = this._c("text"); ctx.font = "10px monospace"; ctx.textAlign = "center";
      ctx.fillText("+", sx * (-BODY_W/2 - 8), -10);
      ctx.fillText("−", sx * (BODY_W/2 + 8), -10);
    } else if (c.type === "RV") {
      this._zigzag(-BODY_W/2, 0, BODY_W/2, 0, 6);
      ctx.shadowBlur = 0;
      const sx = c.flip ? -1 : 1;
      ctx.fillStyle = this._c("text"); ctx.font = "10px monospace"; ctx.textAlign = "center";
      ctx.fillText("+", sx * (-BODY_W/2 - 8), -22);
      ctx.fillText("−", sx * (BODY_W/2 + 8), -22);
      this._varArrow(ctx);
    } else if (c.type === "R0") {
      ctx.beginPath();
      ctx.rect(-BODY_W/2, -10, BODY_W, 20);
      ctx.fill(); ctx.stroke();
    } else if (c.type === "RV0") {
      ctx.beginPath();
      ctx.rect(-BODY_W/2, -10, BODY_W, 20);
      ctx.fill(); ctx.stroke();
      this._varArrow(ctx);
    } else if (c.type === "RP") {
      ctx.beginPath();
      ctx.rect(-BODY_W/2, -10, BODY_W, 20);
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      const cpd = this._cPinDist(c);
      const ep = Math.min(1, Math.max(0, c.pos == null ? 0.5 : c.pos));
      const ax = (c.flip ? 1 - ep : ep) * BODY_W - BODY_W / 2;
      const y0 = cpd, y1 = Math.max(16, y0 - 18);
      ctx.strokeStyle = this._c("wire");
      ctx.beginPath();
      ctx.moveTo(0, y0); ctx.lineTo(0, y1);
      if (Math.abs(ax) > 0.6) ctx.lineTo(ax, y1);
      ctx.lineTo(ax, 19);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax, 10); ctx.lineTo(ax - 5, 20); ctx.lineTo(ax + 5, 20);
      ctx.closePath();
      ctx.fillStyle = this._c("wire"); ctx.fill();
      ctx.fillStyle = this._c("text"); ctx.font = "10px monospace"; ctx.textAlign = "center";
      const sx = c.flip ? -1 : 1;
      ctx.fillText("+", sx * (-BODY_W/2 - 8), -14);
      ctx.fillText("−", sx * (BODY_W/2 + 8), -14);
    } else if (c.type === "V" || c.type === "I") {
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      const sx = c.flip ? -1 : 1;
      if (c.type === "V") {
        ctx.fillStyle = this._c("text"); ctx.font = "12px monospace"; ctx.textAlign = "center";
        ctx.fillText("+", sx*-6, 4); ctx.fillText("−", sx*6, 4);
      } else {
        ctx.beginPath(); ctx.moveTo(sx*9, 0); ctx.lineTo(sx*-6, -6); ctx.lineTo(sx*-6, 6); ctx.closePath();
        ctx.fillStyle = this._c("wire"); ctx.fill();
      }
      if ((c.mode || "const") === "manual") {
        this._varArrow(ctx);
        ctx.fillStyle = this.printMode ? "#000000" : "#ffce4a";
        ctx.beginPath();
        ctx.moveTo(0, -31); ctx.lineTo(-5, -22); ctx.lineTo(5, -22);
        ctx.closePath(); ctx.fill();
      }
    } else if (c.type === "SW1") {
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(-BODY_W/2, 0, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(BODY_W/2, 0, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-BODY_W/2, 0); ctx.lineTo(BODY_W/2 - 4, -14);
      ctx.stroke();
    } else if (c.type === "SW2") {
      const cpd = this._cPinDist(c);
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(-BODY_W/2, 0, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(BODY_W/2, 0, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, BODY_H/2); ctx.lineTo(0, cpd);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, cpd, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-BODY_W/2, 0); ctx.lineTo(BODY_W/2 - 4, -4);
      ctx.stroke();
      ctx.fillStyle = this._c("text"); ctx.font = "9px monospace"; ctx.textAlign = "center";
      ctx.fillText("1", BODY_W/2, -8);
      ctx.fillText("2", 9, cpd / 2);
    } else if (c.type === "OC") {
      ctx.beginPath(); ctx.arc(-BODY_W/2, 0, 4, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.arc(BODY_W/2, 0, 4, 0, Math.PI*2); ctx.stroke();
      ctx.shadowBlur = 0;
      const sx = c.flip ? -1 : 1;
      ctx.fillStyle = this._c("text"); ctx.font = "11px monospace"; ctx.textAlign = "center";
      ctx.fillText("+", sx * (-BODY_W/2), -9);
      ctx.fillText("−", sx * (BODY_W/2), -9);
      ctx.font = "13px monospace";
      ctx.fillText("U", 0, 5);
    } else if (c.type === "C") {
      const gap = 5.5;
      ctx.beginPath();
      ctx.moveTo(-gap, -13); ctx.lineTo(-gap, 13);
      ctx.moveTo(gap, -13); ctx.lineTo(gap, 13);
      ctx.stroke();
      ctx.shadowBlur = 0;
      const sx = c.flip ? -1 : 1;
      ctx.fillStyle = this._c("text"); ctx.font = "9px monospace"; ctx.textAlign = "center";
      ctx.fillText("+q", sx * (-gap - 11), -12);
      ctx.fillText("−q", sx * (gap + 11), -12);
    } else if (c.type === "L") {
      const r = BODY_W / 8;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const cx = -BODY_W / 2 + r * (2 * i + 1);
        ctx.arc(cx, 0, r, Math.PI, 0, true);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -15); ctx.lineTo(20, 0); ctx.lineTo(0, 15); ctx.lineTo(-20, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = this._c("text"); ctx.font = "11px monospace"; ctx.textAlign = "center";
      const sx = c.flip ? -1 : 1;
      if (c.type === "VCVS" || c.type === "CCVS") {
        ctx.fillText("+", sx*-7, -2); ctx.fillText("−", sx*7, -2);
      } else {
        ctx.beginPath(); ctx.moveTo(sx*8, 0); ctx.lineTo(sx*-5, -5); ctx.lineTo(sx*-5, 5); ctx.closePath();
        ctx.fillStyle = this._c("wire"); ctx.fill();
      }
    }
    ctx.shadowBlur = 0;

    // 关联参考方向标记
    this._drawRefDir(c, ctx);

    ctx.restore();

    // 引脚端点（世界坐标）
    for (let p = 0; p < pc; p++) {
      const pp = this.pinPos(c, p);
      ctx.fillStyle = this._c("wire");
      ctx.beginPath(); ctx.arc(pp.x, pp.y, 2.6, 0, Math.PI*2); ctx.fill();
    }

    // 标签沿法向偏移
    const nrm = dirVec((c.rot || 0) + 2);
    const off = pd + 16;
    this._label(c.cx - nrm[0]*off, c.cy - nrm[1]*off, dispId(c.id), sel);
    this._label(c.cx + nrm[0]*off, c.cy + nrm[1]*off, this._valText(c), false, "#6f93b5");

    if (c.target && c.target_quantities && c.target_quantities.length) {
      const tn = c.target_names || {};
      const labels = c.target_quantities.map(q => tn[q] || q).join(", ");
      this._goldLabel(c.cx + nrm[0]*off, c.cy + nrm[1]*off + 14, labels);
    }
  }

  _drawRefDir(c, ctx) {
    const isVSrc = ["V","VCVS","CCVS"].includes(c.type);
    const isISrc = ["I","VCCS","CCCS"].includes(c.type);
    const isR = c.type === "R" || c.type === "RV" || c.type === "RP";
    const isR0 = c.type === "R0" || c.type === "RV0";
    const am = c.assoc_mode || "associated";
    if (isVSrc && c.define_assoc) {
      const dir = (am === "associated" ? 1 : -1) * (c.flip ? -1 : 1);
      this._drawArrow(ctx, 0, -24, dir);
    }
    if (isISrc && c.define_assoc) {
      const pp = (am === "associated" ? (c.flip ? 1 : -1) : (c.flip ? -1 : 1));
      ctx.fillStyle = this._c("text"); ctx.font = "10px monospace"; ctx.textAlign = "center";
      ctx.fillText("+", pp * 9, -24); ctx.fillText("−", -pp * 9, -24);
    }
    if (isR && c.define_assoc) {
      const dir = (am === "associated" ? 1 : -1) * (c.flip ? -1 : 1);
      this._drawArrow(ctx, 0, -24, dir);
    }
    if (isR0 && c.define_ref_current) {
      const dir = c.flip ? -1 : 1;
      this._drawArrow(ctx, 0, -24, dir);
    }
  }

  _drawArrow(ctx, x, y, dir) {
    const col = this.printMode ? "#000000" : "#ffce4a";
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = this.printMode ? 1.9 : 1.5;
    ctx.beginPath(); ctx.moveTo(x - dir*7, y); ctx.lineTo(x + dir*7, y); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + dir*7, y); ctx.lineTo(x + dir*7 - dir*4, y - 3); ctx.lineTo(x + dir*7 - dir*4, y + 3); ctx.closePath();
    ctx.fill();
  }

  _goldLabel(x, y, text) {
    const ctx = this.ctx;
    ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 8;
    if (this.printMode) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - w/2, y - 8, w, 16);
      ctx.strokeStyle = "#000000"; ctx.lineWidth = 1.2;
      ctx.strokeRect(x - w/2, y - 8, w, 16);
      ctx.fillStyle = "#000000";
      ctx.fillText(text, x, y + 4);
      return;
    }
    ctx.fillStyle = "#ffd700";
    ctx.fillRect(x - w/2, y - 7, w, 14);
    ctx.fillStyle = "#000";
    ctx.fillText(text, x, y + 4);
  }

  _zigzag(x1, y, x2, y2, n) {
    const ctx = this.ctx;
    ctx.beginPath(); ctx.moveTo(x1, y);
    const dx = (x2 - x1) / (n * 2);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(x1 + dx*(i*2+1), y - 7);
      ctx.lineTo(x1 + dx*(i*2+2), y + 7);
    }
    ctx.lineTo(x2, y); ctx.stroke();
  }
  _varArrow(ctx) {
    ctx.shadowBlur = 0;
    const col = this.printMode ? "#000000" : "#ffce4a";
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = this.printMode ? 2 : 1.6;
    ctx.beginPath(); ctx.moveTo(-16, 18); ctx.lineTo(12, -16); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, -16); ctx.lineTo(2, -13); ctx.lineTo(8, -5);
    ctx.closePath(); ctx.fill();
  }
  _valText(c) {
    if (c.type === "R" || c.type === "R0") return c.value + "Ω";
    if (c.type === "RV" || c.type === "RV0") return c.value + "Ω ~";
    if (c.type === "RP") {
      const p = Math.round((c.pos == null ? 0.5 : c.pos) * 100);
      return c.value + "Ω " + p + "%";
    }
    if (c.type === "V") return this._srcText(c, "V");
    if (c.type === "I") return this._srcText(c, "A");
    if (c.type === "C") return storageText(c.value, "C");
    if (c.type === "L") return storageText(c.value, "L");
    if (c.type === "SW1" || c.type === "SW2") {
      const f = (c.func && c.func.expr) ? c.func.expr : "1";
      return "f=" + f;
    }
    if (c.type === "GND") return "";
    if (c.type === "OC") return t("canvas.oc_label");
    return "k=" + c.value;
  }
  _srcText(c, unit) {
    const m = c.mode || "const";
    if (m === "manual" && c.var) {
      return c.value + unit + " (" + c.var.min + "~" + c.var.max + ")";
    }
    if (m === "func") return t("src.mode.func");
    return c.value + unit;
  }
  _label(x, y, text, sel, color) {
    const ctx = this.ctx;
    ctx.fillStyle = this.printMode ? "#000000" : (color || (sel ? "#ffce4a" : this._c("label")));
    ctx.font = "11px monospace"; ctx.textAlign = "center";
    ctx.fillText(text, x, y);
  }

  _drawNodes() {
    const ctx = this.ctx;
    const { nodeCenters, ground } = this.computeNodes();
    const volts = this.result ? (this.result.node_voltages || {}) : {};
    for (const nc of nodeCenters) {
      const isG = nc.id === ground;
      const pm = !!this.printMode;
      ctx.fillStyle = pm ? "#000000" : (isG ? "#ffb347" : "#4ade80");
      ctx.beginPath(); ctx.arc(nc.x, nc.y, 4, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = pm ? "#000000" : (isG ? "#ffb347" : "#7dd3fc");
      ctx.font = "bold 10px monospace"; ctx.textAlign = "left";
      ctx.fillText(isG ? nc.id + " (GND)" : nc.id, nc.x + 7, nc.y - 6);
      if (this.result) {
        const v = volts[nc.id];
        const txt = isG ? "0V" : (v != null ? v.toFixed(3) + "V" : "");
        if (txt) {
          ctx.fillStyle = pm ? "#000000" : (isG ? "#ffb347" : "#4ade80");
          ctx.font = "10px monospace";
          ctx.fillText(txt, nc.x + 7, nc.y + 8);
        }
      }
    }
  }
  _drawQueryPicks() {
    const ctx = this.ctx;
    this.queryPicks.forEach((nc, i) => {
      ctx.strokeStyle = i === 0 ? "#ffce4a" : "#ff5b6e";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nc.x, nc.y, 10, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = i === 0 ? "#ffce4a" : "#ff5b6e";
      ctx.font = "11px monospace"; ctx.textAlign = "center";
      ctx.fillText(i === 0 ? "A" : "B", nc.x, nc.y - 14);
    });
  }
}

window.CircuitCanvas = CircuitCanvas;window.storageText = storageText;