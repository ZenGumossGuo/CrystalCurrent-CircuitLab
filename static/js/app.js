"use strict";

const $ = (id) => document.getElementById(id);

// 兜底：任何带 data-fallback 的图片加载失败时切换到备用图（含静态占位图）
document.addEventListener("error", function (e) {
  const img = e.target;
  if (img && img.tagName === "IMG" && img.getAttribute("data-fallback")) {
    const alt = img.getAttribute("data-fallback");
    if (alt && img.getAttribute("src") !== alt) img.setAttribute("src", alt);
  }
}, true);

function fmt(v) {
  if (v == null || isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(3);
  return v.toFixed(4);
}

function setStatus(msg, kind) {
  const el = $("status-line");
  el.textContent = msg;
  el.style.color = kind === "err" ? "var(--err)" : kind === "ok" ? "var(--ok)" : "var(--cyan)";
}

// 工程记数法输入：1k / 4.7k / 2.2M / 10m / 4.7u / 100n / 10p / 1.5uF / 4k7 不支持
const ENG_MULT = { k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, m: 1e-3, u: 1e-6, "µ": 1e-6, "μ": 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
const ENG_UNIT = /^(?:Ω|ohm|Ohm|V|A|F|H|S|W|s|欧|伏|安|法|亨)$/;
function parseEng(str) {
  if (str == null) return NaN;
  const s = String(str).trim().replace(/\s+/g, "").replace(/[，,]/g, "");
  if (!s) return NaN;
  const m = s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:[eE]([+-]?\d+))?(.*)$/);
  if (!m) return NaN;
  let v = parseFloat(m[1] + (m[2] ? "e" + m[2] : ""));
  if (!isFinite(v)) return NaN;
  let rest = m[3] || "";
  if (!rest) return v;
  const mult = ENG_MULT[rest[0]];
  if (mult !== undefined) { v *= mult; rest = rest.slice(1); }
  if (rest && !ENG_UNIT.test(rest)) return NaN;
  return v;
}

// 元件类型名（i18n）
const TYPE_NAME_KEY = { R:"lib.R", R0:"lib.R0", RV:"lib.RV", RV0:"lib.RV0", RP:"lib.RP", V:"lib.V", I:"lib.I", VCVS:"lib.VCVS",
  VCCS:"lib.VCCS", CCVS:"lib.CCVS", CCCS:"lib.CCCS", GND:"lib.GND", OC:"lib.OC",
  C:"lib.C", L:"lib.L", SW1:"lib.SW1", SW2:"lib.SW2" };
const TYPE_TITLE_KEY = { R:"lib.R.title", R0:"lib.R0.title", RV:"lib.RV.title", RV0:"lib.RV0.title", RP:"lib.RP.title", V:"lib.V.title", I:"lib.I.title",
  VCVS:"lib.VCVS.title", VCCS:"lib.VCCS.title", CCVS:"lib.CCVS.title", CCCS:"lib.CCCS.title",
  GND:"lib.GND.title", OC:"lib.OC.title", C:"lib.C.title", L:"lib.L.title", SW1:"lib.SW1.title", SW2:"lib.SW2.title" };

// 示例电路库：载入后可自由编辑（坐标为网格 24 的倍数）
const EXAMPLES = [
  {
    name_key: "ex.series.name",
    desc_key: "ex.series.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 240, cy: 288, rot: 2, len: 2, clen: 1, value: 12 },
        { id: "R1", type: "R", cx: 384, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "R2", type: "R", cx: 384, cy: 432, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "GND1", type: "GND", cx: 384, cy: 480, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "R2", pin: 0 } },
        { id: "W3", a: { comp: "V1", pin: 1 }, b: { comp: "R2", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.superpos.name",
    desc_key: "ex.superpos.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 240, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 384, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "R2", type: "R", cx: 384, cy: 432, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "I1", type: "I", cx: 528, cy: 360, rot: 2, len: 2, clen: 1, value: 0.002 },
        { id: "GND1", type: "GND", cx: 240, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "R2", pin: 0 } },
        { id: "W3", a: { comp: "R2", pin: 1 }, b: { comp: "V1", pin: 1 } },
        { id: "W4", a: { comp: "I1", pin: 0 }, b: { comp: "R1", pin: 1 } },
        { id: "W5", a: { comp: "I1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.thevenin.name",
    desc_key: "ex.thevenin.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 12 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "R2", type: "R", cx: 360, cy: 432, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "R3", type: "R", cx: 504, cy: 432, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "R2", pin: 0 } },
        { id: "W3", a: { comp: "R1", pin: 1 }, b: { comp: "R3", pin: 0 } },
        { id: "W4", a: { comp: "R2", pin: 1 }, b: { comp: "V1", pin: 1 } },
        { id: "W5", a: { comp: "R3", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.vcvs.name",
    desc_key: "ex.vcvs.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "VCVS1", type: "VCVS", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 2, control_component: "R1" },
        { id: "R2", type: "R", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "V1", pin: 1 } },
        { id: "W3", a: { comp: "VCVS1", pin: 0 }, b: { comp: "R2", pin: 0 } },
        { id: "W4", a: { comp: "VCVS1", pin: 1 }, b: { comp: "R2", pin: 1 } },
        { id: "W5", a: { comp: "VCVS1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.varmax.name",
    desc_key: "ex.varmax.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 240, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 384, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "RV01", type: "RV0", cx: 528, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "GND1", type: "GND", cx: 240, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "RV01", pin: 0 } },
        { id: "W3", a: { comp: "RV01", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.dcrlc.name",
    desc_key: "ex.dcrlc.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "C1", type: "C", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.000001 },
        { id: "L1", type: "L", cx: 504, cy: 432, rot: 2, len: 2, clen: 1, value: 0.001 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W3", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } },
        { id: "W5", a: { comp: "L1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.rclp.name",
    desc_key: "ex.rclp.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 1000 },
        { id: "C1", type: "C", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.000001 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W3", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.rlcres.name",
    desc_key: "ex.rlcres.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.01 },
        { id: "C1", type: "C", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 0.0001 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.rctr.name",
    desc_key: "ex.rctr.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 12 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "R2", type: "R", cx: 360, cy: 432, rot: 2, len: 2, clen: 1, value: 2000 },
        { id: "C1", type: "C", cx: 504, cy: 432, rot: 2, len: 2, clen: 1, value: 0.000001 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "R2", pin: 0 } },
        { id: "W3", a: { comp: "R1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W4", a: { comp: "R2", pin: 1 }, b: { comp: "V1", pin: 1 } },
        { id: "W5", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.rltr.name",
    desc_key: "ex.rltr.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.001 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.sorlc_od.name",
    desc_key: "ex.sorlc_od.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 5 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "C1", type: "C", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.sorlc_crit.name",
    desc_key: "ex.sorlc_crit.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 2 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "C1", type: "C", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.sorlc_ud.name",
    desc_key: "ex.sorlc_ud.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "C1", type: "C", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "C1", pin: 0 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.sorlc_und.name",
    desc_key: "ex.sorlc_und.desc",
    data: {
      components: [
        { id: "I1", type: "I", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "L1", type: "L", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "C1", type: "C", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 1 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "I1", pin: 0 }, b: { comp: "L1", pin: 0 } },
        { id: "W2", a: { comp: "I1", pin: 0 }, b: { comp: "C1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "I1", pin: 1 } },
        { id: "W4", a: { comp: "C1", pin: 1 }, b: { comp: "I1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.pfc.name",
    desc_key: "ex.pfc.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 6 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.025465 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  },
  {
    name_key: "ex.cmatch.name",
    desc_key: "ex.cmatch.desc",
    data: {
      components: [
        { id: "V1", type: "V", cx: 216, cy: 288, rot: 2, len: 2, clen: 1, value: 10 },
        { id: "R1", type: "R", cx: 360, cy: 288, rot: 2, len: 2, clen: 1, value: 4 },
        { id: "L1", type: "L", cx: 504, cy: 288, rot: 2, len: 2, clen: 1, value: 0.009549 },
        { id: "R2", type: "R", cx: 648, cy: 288, rot: 2, len: 2, clen: 1, value: 5 },
        { id: "GND1", type: "GND", cx: 216, cy: 336, rot: 2, len: 2, clen: 1, value: 0 }
      ],
      wires: [
        { id: "W1", a: { comp: "V1", pin: 0 }, b: { comp: "R1", pin: 0 } },
        { id: "W2", a: { comp: "R1", pin: 1 }, b: { comp: "L1", pin: 0 } },
        { id: "W3", a: { comp: "L1", pin: 1 }, b: { comp: "R2", pin: 0 } },
        { id: "W4", a: { comp: "R2", pin: 1 }, b: { comp: "V1", pin: 1 } }
      ]
    }
  }
];

// 储能元件自动选择最合适的显示单位
function bestUnit(v, type) {
  const a = Math.abs(v || 0);
  if (type === "C") {
    if (a >= 1) return ["F", 1];
    if (a >= 1e-3) return ["mF", 1e-3];
    if (a >= 1e-6) return ["µF", 1e-6];
    if (a >= 1e-9) return ["nF", 1e-9];
    return ["pF", 1e-12];
  }
  if (a >= 1) return ["H", 1];
  if (a >= 1e-3) return ["mH", 1e-3];
  if (a >= 1e-6) return ["µH", 1e-6];
  return ["nH", 1e-9];
}

// 后端错误/警告条目本地化：兼容字符串与 {key,args} 结构
function i18nMsg(e) {
  if (e == null) return "";
  if (typeof e === "string") return e;
  if (Array.isArray(e)) return e.map(i18nMsg).join("；");
  if (typeof e === "object" && e.key) {
    let s = t(e.key);
    (e.args || []).forEach((a, i) => { s = s.split("{" + i + "}").join(i18nMsg(a)); });
    return s;
  }
  return String(e);
}

// 求解方法标签本地化：method 为 'MNA'/'mesh'，method_reason 为 i18n key
function methodText(m, reason) {
  const base = String(m || "").toLowerCase().indexOf("mesh") >= 0
    ? t("results.method.mesh") : t("results.method.mna");
  return reason ? base + "（" + t(reason) + "）" : base;
}

window.addEventListener("DOMContentLoaded", () => {
  const canvas = $("circuit-canvas");
  const cc = new CircuitCanvas(canvas);
  window.cc = cc;

  // 缓存最近一次结果，供切换语言时按新语言重绘
  let lastResult = null;
  let lastQuery = null;
  let lastTheorem = null;
  let lastVarPmax = null;
  let lastEquiv = null;
  let lastMesh = [];
  let lastMeshEqs = [];
  let meshOrient = [];
  let lastFp = null;

  // 结果与电路是否已失配（改了电路却没重算）
  function markFresh() { lastFp = cc.fingerprint(); updateStale(); }
  function updateStale() {
    const el = $("stale-note");
    if (!el) return;
    const hasAny = !!(lastResult || lastQuery || lastTheorem || lastVarPmax);
    const stale = hasAny && lastFp != null && cc.fingerprint() !== lastFp;
    el.style.display = stale ? "block" : "none";
    if (stale) el.textContent = t("stale.note");
    if (stale) {
      const btn = $("btn-recompute");
      if (btn) btn.style.display = "inline-block";
    } else {
      const btn = $("btn-recompute");
      if (btn) btn.style.display = "none";
    }
  }
  cc.setOnChange(() => updateStale());
  cc.onSrcChange(() => { compute(true); });

  // ── 撤销 / 重做 ──
  const history = { stack: [], index: -1, limit: 100, muted: false };
  function updateHistoryBtns() {
    const u = $("btn-undo"), r = $("btn-redo");
    if (u) u.disabled = history.index <= 0;
    if (r) r.disabled = history.index < 0 || history.index >= history.stack.length - 1;
  }
  function pushHistory(snap) {
    if (history.muted) return;
    const key = JSON.stringify(snap);
    if (history.index >= 0 && history.stack[history.index].key === key) return;
    if (history.index < history.stack.length - 1) history.stack.length = history.index + 1;
    history.stack.push({ key: key, snap: snap });
    if (history.stack.length > history.limit) history.stack.shift();
    history.index = history.stack.length - 1;
    updateHistoryBtns();
  }
  function resetHistory() {
    history.stack = []; history.index = -1;
    pushHistory(cc.snapshot());
  }
  function applyHistory() {
    const item = history.stack[history.index];
    if (!item) return;
    history.muted = true;
    clearResults();
    cc.restore(item.snap);
    history.muted = false;
    updateStorageNote();
    fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
    updateHistoryBtns();
  }
  function undo() {
    if (history.index > 0) { history.index--; applyHistory(); setStatus(t("status.undo")); }
  }
  function redo() {
    if (history.index < history.stack.length - 1) { history.index++; applyHistory(); setStatus(t("status.redo")); }
  }
  cc.onCommit(snap => pushHistory(snap));
  resetHistory();

  // 设置区参数变更统一记为一步历史
  $("settings-body").addEventListener("change", () => cc.commitNow());
  $("settings-body").addEventListener("click", (e) => {
    const el = e.target.closest("#set-flip, #set-assoc-a, #set-assoc-n");
    if (el) cc.commitNow();
  });
  $("settings-body").addEventListener("keydown", (e) => {
    if (e.key === "Enter") cc.commitNow();
  });

  // ── 语言选择器 ──
  const langSel = $("lang-select");
  LANGS.forEach(l => {
    const o = document.createElement("option");
    o.value = l.code; o.textContent = l.label;
    langSel.appendChild(o);
  });
  langSel.value = getLang();
  langSel.addEventListener("change", () => {
    setLang(langSel.value);
    cc.render();
    renderSettings(cc.selected);
    updateStorageNote();
    if (lastResult) renderResult(lastResult.res, lastResult.data, lastResult.solveInfo);
    if (lastQuery) renderQuery(lastQuery.a, lastQuery.b);
    if (lastTheorem) renderTheorem(lastTheorem.a, lastTheorem.b, lastTheorem.th, lastTheorem.no, lastTheorem.sp, lastTheorem.sup);
    if (lastVarPmax) renderVarPmax(lastVarPmax);
    updateStale();
  });

  // 元件库
  document.querySelectorAll(".lib-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      cc.addComponent(btn.dataset.type);
      updateStorageNote();
      setStatus(t("status.imported") + btn.dataset.type);
    });
  });

  // 设置区
  cc.onSelectedChange((comp) => {
    renderSettings(comp);
    const sel = $("var-load-select");
    if (sel && comp && (comp.type === "RV" || comp.type === "RV0")) {
      fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
      sel.value = comp.id;
    }
  });

  // ── 函数模式编辑器 ──
  function funcAttr(s) {
    return String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  }

  function srcFuncSpec(comp) {
    const f = (comp && comp.func && typeof comp.func === "object") ? comp.func : {};
    const kind = f.kind === "piecewise" ? "piecewise" : "expr";
    const params = {};
    if (f.params && typeof f.params === "object") {
      for (const k in f.params) if (Object.prototype.hasOwnProperty.call(f.params, k)) params[k] = f.params[k];
    }
    const spec = { kind: kind, params: params };
    if (kind === "piecewise") {
      let ps = Array.isArray(f.pieces) ? f.pieces.map(p => {
        const o = { t0: Number(p && p.t0), expr: String((p && p.expr) != null ? p.expr : "0") };
        if (p && p.t1 != null) o.t1 = Number(p.t1);
        return o;
      }) : [];
      if (!ps.length) ps = [{ t0: 0, t1: 1, expr: "0" }, { t0: 1, expr: "0" }];
      spec.pieces = ps;
    } else {
      spec.expr = String(f.expr != null ? f.expr : (comp && comp.value != null ? comp.value : 0));
    }
    return spec;
  }

  function srcFuncEditorHtml(comp) {
    const spec = srcFuncSpec(comp);
    const kopt = (v, k) => `<option value="${v}" ${spec.kind === v ? "selected" : ""}>${t(k)}</option>`;
    let html = `<div class="field"><label>${t("src.func.title")}</label>
      <select id="set-func-kind">${kopt("expr", "src.func.single")}${kopt("piecewise", "src.func.piecewise")}</select></div>`;
    if (spec.kind === "expr") {
      html += `<div class="field"><label>${t("src.func.expr")}</label>
        <input type="text" id="set-func-expr" class="func-expr" value="${funcAttr(spec.expr)}" placeholder="${funcAttr(t("src.func.expr_ph"))}" autocomplete="off" spellcheck="false"></div>`;
    } else {
      html += `<div class="func-pieces" id="set-func-pieces">`;
      spec.pieces.forEach((p, i) => {
        const last = i === spec.pieces.length - 1;
        const t1v = (p.t1 != null && !last) ? funcAttr(p.t1) : "";
        html += `<div class="func-piece" data-idx="${i}">
          <input type="text" class="var-mini fp-t0" value="${funcAttr(p.t0)}" inputmode="decimal" placeholder="${funcAttr(t("src.func.seg_start"))}">
          <input type="text" class="var-mini fp-t1" value="${t1v}" inputmode="decimal" placeholder="${last ? "∞" : funcAttr(t("src.func.seg_end"))}">
          <input type="text" class="func-piece-expr" value="${funcAttr(p.expr)}" placeholder="f(t)" autocomplete="off" spellcheck="false">
          <button type="button" class="func-del" data-del="${i}" title="−">−</button></div>`;
      });
      html += `</div><button type="button" id="set-func-add-piece" class="seg-add">${t("src.func.add_seg")}</button>`;
    }
    html += `<div class="seg-row func-tpl-row"><span class="func-tpl-label">${t("src.func.template")}</span>`;
    [["sine", "src.func.tpl_sine"], ["square", "src.func.tpl_square"],
      ["expdecay", "src.func.tpl_decay"], ["step", "src.func.tpl_step"]].forEach(pair => {
      html += `<button type="button" class="seg-btn" data-tpl="${pair[0]}">${t(pair[1])}</button>`;
    });
    html += `</div>`;
    html += `<div class="field"><label>${t("src.func.params")}</label>
      <div id="set-func-params" class="func-params"></div>
      <button type="button" id="set-func-add-param" class="seg-add">${t("src.func.add_param")}</button></div>`;
    html += `<div id="set-func-msg" class="func-msg"></div>`;
    return html;
  }

  function renderFuncParams(spec) {
    const box = $("set-func-params");
    if (!box) return;
    const keys = Object.keys(spec.params || {});
    box.innerHTML = keys.length ? keys.map(k =>
      `<div class="func-param" data-key="${funcAttr(k)}">
        <input type="text" class="var-mini fp-pname" value="${funcAttr(k)}" placeholder="name" autocomplete="off">
        <input type="text" class="var-mini fp-pval" value="${funcAttr(spec.params[k])}" inputmode="decimal" placeholder="value">
        <button type="button" class="func-del" data-delparam="${funcAttr(k)}">−</button></div>`
    ).join("") : `<div class="placeholder" style="font-size:11px">${t("src.func.no_params")}</div>`;
  }

  function readFuncFromDom(comp) {
    const kindSel = $("set-func-kind");
    const kind = (kindSel && kindSel.value === "piecewise") ? "piecewise" : "expr";
    const params = {};
    document.querySelectorAll("#set-func-params .func-param").forEach(row => {
      const kn = row.querySelector(".fp-pname").value.trim();
      const vs = row.querySelector(".fp-pval").value.trim();
      if (!kn || vs === "") return;
      params[kn] = parseEng(vs);
    });
    if (kind === "expr") {
      const inp = $("set-func-expr");
      return { kind: "expr", expr: inp ? inp.value : "", params: params };
    }
    const pieces = [];
    document.querySelectorAll("#set-func-pieces .func-piece").forEach(row => {
      const t0 = parseEng(row.querySelector(".fp-t0").value);
      const t1s = row.querySelector(".fp-t1").value.trim();
      const expr = row.querySelector(".func-piece-expr").value;
      const o = { t0: t0, expr: expr };
      if (t1s !== "") o.t1 = parseEng(t1s);
      pieces.push(o);
    });
    return { kind: "piecewise", pieces: pieces, params: params };
  }

  const EXPR_ERR_KEY = {
    E_EXPR_SYNTAX: "syntax", E_EXPR_NODE: "node", E_EXPR_FUNC: "func", E_EXPR_PARAM: "param",
    E_EXPR_DIV0: "div0", E_EXPR_DOMAIN: "domain", E_EXPR_SEGMENT: "segment", E_EXPR_NONFINITE: "nonfinite"
  };

  function validateAndSaveFunc(comp) {
    const spec = readFuncFromDom(comp);
    const msg = $("set-func-msg");
    const r = (window.ExprEval && window.ExprEval.tryCompileFunc)
      ? window.ExprEval.tryCompileFunc(spec, spec.params, 0)
      : { ok: false, code: "E_EXPR_SYNTAX", message: "engine-missing" };
    if (msg) {
      if (r.ok) {
        msg.className = "func-msg ok";
        msg.textContent = t("src.func.ok") + " · f(0) = " + fmt(r.value);
      } else {
        msg.className = "func-msg bad";
        msg.textContent = t("err.expr." + (EXPR_ERR_KEY[r.code] || "syntax")) + " · " + i18nMsg(r.message);
      }
    }
    const inp = $("set-func-expr");
    if (inp) inp.classList.toggle("bad", !r.ok);
    if (r.ok) {
      comp.func = spec;
      if (comp.mode !== "func") comp.mode = "func";
      updateStale();
    }
    return r.ok;
  }

  function applyFuncTemplate(comp, key) {
    const cur = readFuncFromDom(comp);
    const params = Object.assign({}, cur.params);
    let func;
    if (key === "sine") {
      params.A = 1; params.f = 50;
      func = { kind: "expr", expr: "A*sin(2*pi*f*t)", params: params };
    } else if (key === "square") {
      func = { kind: "piecewise", pieces: [
        { t0: 0, t1: 0.01, expr: "10" },
        { t0: 0.01, t1: 0.02, expr: "-10" },
        { t0: 0.02, expr: "10" }
      ], params: params };
    } else if (key === "expdecay") {
      params.A = 10; params.tau = 0.001;
      func = { kind: "expr", expr: "A*exp(-t/tau)", params: params };
    } else {
      params.V0 = 10; params.t0 = 0.001;
      func = { kind: "expr", expr: "V0*step(t-t0)", params: params };
    }
    comp.func = func;
    comp.mode = "func";
    renderSettings(comp);
    validateAndSaveFunc(comp);
    updateStale();
  }

  function bindSrcFunc(comp) {
    if (!(comp.type === "V" || comp.type === "I" || isSwitchType(comp.type))) return;
    if ((comp.mode || "const") !== "func") return;
    renderFuncParams(srcFuncSpec(comp));
    const debounce = fn => {
      let timer = null;
      return () => { clearTimeout(timer); timer = setTimeout(fn, 300); };
    };
    const check = debounce(() => validateAndSaveFunc(comp));
    if ($("set-func-expr")) $("set-func-expr").addEventListener("input", check);
    document.querySelectorAll("#set-func-pieces input, #set-func-params input").forEach(el => {
      el.addEventListener("input", check);
    });
    const kindSel = $("set-func-kind");
    if (kindSel) kindSel.addEventListener("change", () => {
      const cur = readFuncFromDom(comp);
      if (kindSel.value === "piecewise") {
        comp.func = { kind: "piecewise", pieces: [{ t0: 0, t1: 0.01, expr: "10" }, { t0: 0.01, expr: "0" }], params: cur.params };
      } else {
        comp.func = { kind: "expr", expr: "0", params: cur.params };
      }
      renderSettings(comp);
      updateStale();
    });
    const addP = $("set-func-add-param");
    if (addP) addP.addEventListener("click", () => {
      const cur = readFuncFromDom(comp);
      const n = Object.keys(cur.params).length + 1;
      cur.params["p" + n] = 1;
      comp.func = cur;
      renderSettings(comp);
    });
    const pbox = $("set-func-params");
    if (pbox) pbox.addEventListener("click", ev => {
      const b = ev.target.closest("[data-delparam]");
      if (!b) return;
      const cur = readFuncFromDom(comp);
      delete cur.params[b.getAttribute("data-delparam")];
      comp.func = cur;
      renderSettings(comp);
      updateStale();
    });
    const addPiece = $("set-func-add-piece");
    if (addPiece) addPiece.addEventListener("click", () => {
      const cur = readFuncFromDom(comp);
      const ps = cur.pieces;
      const last = ps[ps.length - 1];
      let boundary;
      if (last && last.t1 != null) boundary = last.t1 + 0.01;
      else if (last) boundary = (Number(last.t0) || 0) + 0.01;
      else boundary = 0.01;
      if (last && last.t1 == null) last.t1 = boundary;
      ps.push({ t0: boundary, expr: "0" });
      comp.func = { kind: "piecewise", pieces: ps, params: cur.params };
      renderSettings(comp);
      updateStale();
    });
    const pieceBox = $("set-func-pieces");
    if (pieceBox) pieceBox.addEventListener("click", ev => {
      const b = ev.target.closest("[data-del]");
      if (!b) return;
      const cur = readFuncFromDom(comp);
      cur.pieces.splice(Number(b.getAttribute("data-del")), 1);
      if (!cur.pieces.length) cur.pieces = [{ t0: 0, expr: "0" }];
      const last = cur.pieces[cur.pieces.length - 1];
      if (last) delete last.t1;
      comp.func = { kind: "piecewise", pieces: cur.pieces, params: cur.params };
      renderSettings(comp);
      updateStale();
    });
    document.querySelectorAll(".func-tpl-row .seg-btn").forEach(btn => {
      btn.addEventListener("click", () => applyFuncTemplate(comp, btn.getAttribute("data-tpl")));
    });
  }

  function renderSettings(comp) {
    const body = $("settings-body");
    if (!comp) {
      body.innerHTML = '<div class="placeholder">' + t("settings.placeholder") + '</div>';
      return;
    }
    const type = comp.type;
    const name = t(TYPE_NAME_KEY[type] || type);
    let html = `<div class="sel-head"><span class="id">${dispId(comp.id)}</span> · ${name}</div>`;
    if (type !== "GND") {
      const solveBlocked = comp.solve_param ? "disabled" : "";
      html += `<div class="field"><label class="target-cb"><input type="checkbox" id="set-target" ${comp.target ? "checked" : ""} ${solveBlocked}> ${t("settings.target")}</label></div>`;
    }
    if (type !== "GND" && type !== "OC" && !isSwitchType(type)) {
      const targetBlocked = comp.target ? "disabled" : "";
      html += `<div class="field"><label class="solve-cb"><input type="checkbox" id="set-solve" ${comp.solve_param ? "checked" : ""} ${targetBlocked}> ${t("settings.solve_param")}</label></div>`;
    }
    if (comp.target && type !== "GND") {
      const tq = comp.target_quantities || [];
      const tn = comp.target_names || {};
      const qty = [["voltage","settings.qty.voltage","U"],["current","settings.qty.current","I"],["power","settings.qty.power","P"]];
      html += '<div class="target-box">';
      for (const [q,key,prefix] of qty) {
        const ck = tq.includes(q) ? "checked" : "";
        const nm = tn[q] || (prefix + "1");
        html += `<div class="field"><label class="qty-row"><input type="checkbox" class="set-tq" data-q="${q}" ${ck}> ${t(key)}</label>
          <input type="text" class="set-tn" data-q="${q}" value="${nm}" placeholder="${prefix}1" maxlength="8"></div>`;
      }
      html += '</div>';
    }
    if (comp.solve_param && type !== "GND" && type !== "OC" && !isSwitchType(type)) {
      const kt = comp.known_type || "comp_voltage";
      const knownOpts = (kt === "node_voltage")
        ? cc.computeNodes().nodeCenters.map(n => `<option value="${n.id}">${n.id}</option>`).join("")
        : cc.components.filter(c => c.type !== "GND")
            .map(c => `<option value="${c.id}">${dispId(c.id)} (${c.type})${c.id===comp.id?t("settings.self"):''}</option>`).join("");
      const prec = comp.precision != null ? comp.precision : 6;
      const precWarn = prec > 12 ? '<div class="warn-line" id="prec-warn">' + t("settings.prec_warn") + '</div>' : '';
      html += `<div class="solve-box">
        <div class="field"><label>${t("settings.known_type")}</label>
          <select id="set-known-type">
            <option value="comp_voltage" ${kt==="comp_voltage"?"selected":""}>${t("settings.known.comp_voltage")}</option>
            <option value="comp_current" ${kt==="comp_current"?"selected":""}>${t("settings.known.comp_current")}</option>
            <option value="node_voltage" ${kt==="node_voltage"?"selected":""}>${t("settings.known.node_voltage")}</option>
          </select>
        </div>
        <div class="field"><label>${t("settings.known_id")}</label>
          <select id="set-known-id">${knownOpts}</select>
        </div>
        <div class="field"><label>${t("settings.known_value")}</label>
          <input type="text" inputmode="decimal" autocomplete="off" id="set-known-value" value="${comp.known_value!=null?comp.known_value:""}" placeholder="${t('settings.eng_hint')}">
        </div>
        <div class="field"><label>${t("settings.precision")}</label>
          <input type="number" step="1" min="0" id="set-precision" value="${prec}">
        </div>
        ${precWarn}
      </div>`;
    }
    if (type === "GND") {
      html += '<div class="placeholder">' + t("settings.gnd_desc") + '</div>';
    } else if (type === "OC") {
      html += `<div class="field"><label>${t("settings.len")}</label>
        <input type="number" step="1" min="1" max="12" id="set-len" value="${comp.len||2}"></div>`;
      html += '<div class="placeholder">' + t("settings.oc_desc") + '</div>';
    } else {
      if (isSwitchType(type)) {
        html += `<div class="hint-line">${t(type === "SW1" ? "settings.sw1_desc" : "settings.sw2_desc")}</div>`;
        html += srcFuncEditorHtml(comp);
      } else {
      if (["R","RV","RP","V","I","C","L","VCVS","VCCS","CCVS","CCCS","OC"].includes(type)) {
        const flipLabel = (type === "R" || type === "RV" || type === "RP" || type === "C") ? t("settings.flip_polar") : t("settings.flip_dir");
        html += `<button class="flip-btn" id="set-flip">${flipLabel}</button>`;
      }
      if (type === "C" || type === "L") {
        const unit = type === "C" ? "F" : "H";
        const labelKey = type === "C" ? "settings.label.capacitance" : "settings.label.inductance";
        if (!comp.solve_param) {
          html += `<div class="field"><label>${t(labelKey)} (${unit})</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="set-value" value="${comp.value}" placeholder="${t('settings.eng_hint')}"></div>`;
          html += `<div class="ok-line" id="set-storage-disp">${t("storage.value")}: ${storageText(comp.value, type)}</div>`;
        } else {
          html += `<div class="placeholder" style="margin:4px 0">${t(labelKey)}${t("settings.solve_pending")}${fmt(comp.value)}</div>`;
        }
      } else if (!comp.solve_param) {
        const unit = { R:"Ω", R0:"Ω", RV:"Ω", RV0:"Ω", RP:"Ω", V:"V", I:"A" }[type] || t("settings.unit.coeff");
        const labelKey = (type === "R" || type === "R0" || type === "RV" || type === "RV0" || type === "RP") ? "settings.label.resistance" : type === "V" ? "settings.label.voltage" : type === "I" ? "settings.label.current" : "settings.label.coeff";
        html += `<div class="field"><label>${t(labelKey)} (${unit})</label>
          <input type="text" inputmode="decimal" autocomplete="off" id="set-value" value="${comp.value}" placeholder="${t('settings.eng_hint')}"></div>`;
        if (type === "V" || type === "I") {
          const mode = comp.mode || "const";
          const mopt = (v, k) => `<option value="${v}" ${mode === v ? "selected" : ""}>${t(k)}</option>`;
          html += `<div class="field"><label>${t("src.mode.label")}</label>
            <select id="set-src-mode">${mopt("const","src.mode.const")}${mopt("manual","src.mode.manual")}${mopt("func","src.mode.func")}</select></div>`;
          if (mode === "func") {
            html += srcFuncEditorHtml(comp);
          } else if (mode === "manual") {
            const vr = comp.var || defaultSrcVar(type);
            html += `<div class="field"><label>${t("src.var.range")}</label>
              <div class="pot-row"><input type="range" id="set-src-range" min="${vr.min}" max="${vr.max}" step="${vr.step}" value="${comp.value}">
              <span class="pot-val" id="set-src-range-val">${comp.value}</span></div></div>
            <div class="field"><label>${t("src.var.min")} / ${t("src.var.max")} / ${t("src.var.step")}</label>
              <div class="pot-row">
                <input type="text" class="var-mini" id="set-var-min" value="${vr.min}" inputmode="decimal">
                <input type="text" class="var-mini" id="set-var-max" value="${vr.max}" inputmode="decimal">
                <input type="text" class="var-mini" id="set-var-step" value="${vr.step}" inputmode="decimal">
              </div></div>`;
          }
        }
      } else {
        const labelKey = (type === "R" || type === "R0" || type === "RV" || type === "RV0" || type === "RP") ? "settings.label.resistance" : type === "V" ? "settings.label.voltage" : type === "I" ? "settings.label.current" : "settings.label.coeff";
        html += `<div class="placeholder" style="margin:4px 0">${t(labelKey)}${t("settings.solve_pending")}${fmt(comp.value)}</div>`;
      }
      if (type === "RP") {
        const pp = Math.round((comp.pos == null ? 0.5 : comp.pos) * 100);
        html += `<div class="field"><label>${t("settings.pot_pos")}</label>
          <div class="pot-row"><input type="range" id="set-pot" min="0" max="100" step="1" value="${pp}">
          <span class="pot-val" id="set-pot-val">${pp}%</span></div>
          <div class="hint-line">${t("settings.pot_hint")}</div></div>`;
      }
      html += `<div class="field"><label>${t("settings.len_full")}</label>
        <input type="number" step="1" min="1" max="12" id="set-len" value="${comp.len||2}"></div>`;
      if (type === "VCVS" || type === "VCCS" || type === "CCVS" || type === "CCCS") {
        const opts = controlOptions(comp.id);
        const desc = (type === "VCVS" || type === "VCCS") ? t("settings.ctrl.voltage") : t("settings.ctrl.current");
        html += `<div class="field"><label>${desc}</label>
          <select id="set-ctrl"><option value="">${t("settings.ctrl.placeholder")}</option>${opts}</select></div>`;
        if (type === "VCVS" || type === "VCCS") {
          let nodeOpts = "";
          try {
            const nc = (cc.computeNodes().nodeCenters) || [];
            nodeOpts = nc.map(n => {
              const ids = (n.pins || []).map(p => p.comp).filter((v, i, arr) => v && arr.indexOf(v) === i).slice(0, 3).join(",");
              return `<option value="${n.id}">${n.id}${ids ? " (" + ids + ")" : ""}</option>`;
            }).join("");
          } catch (e) { nodeOpts = ""; }

          html += `<div class="field"><label>${t("settings.ctrl.nodes")}</label>
            <div class="pot-row"><select id="set-ctrl-n1"><option value="">${t("settings.ctrl.n1")}</option>${nodeOpts}</select>
            <select id="set-ctrl-n2"><option value="">${t("settings.ctrl.n2")}</option>${nodeOpts}</select></div>
            <div class="hint-line">${t("settings.ctrl.nodes_hint")}</div></div>`;
        }
      }
      const isVSource = ["V","VCVS","CCVS"].includes(type);
      const isISource = ["I","VCCS","CCCS"].includes(type);
      const isPolarR = type === "R" || type === "RV" || type === "RP";
      const isR0 = type === "R0" || type === "RV0";
      if (isVSource || isISource || isPolarR) {
        const da = comp.define_assoc ? "checked" : "";
        const am = comp.assoc_mode || "associated";
        const desc = (isVSource || isPolarR) ? t("settings.assoc.v") : t("settings.assoc.i");
        html += `<div class="field"><label><input type="checkbox" id="set-define-assoc" ${da}> ${desc}</label></div>`;
        if (comp.define_assoc) {
          const aBtn = am === "associated" ? "data-active" : "";
          const nBtn = am === "non-associated" ? "data-active" : "";
          html += `<div class="assoc-row">
            <button class="assoc-btn" id="set-assoc-a" ${aBtn}>${t("settings.assoc.associated")}</button>
            <button class="assoc-btn" id="set-assoc-n" ${nBtn}>${t("settings.assoc.non")}</button></div>`;
        }
      }
      if (isR0) {
        const dr = comp.define_ref_current ? "checked" : "";
        html += `<div class="field"><label><input type="checkbox" id="set-define-refi" ${dr}> ${t("settings.ref_current")}</label></div>`;
      }
      }
    }
    body.innerHTML = html;

    const vi = $("set-value");
    if (vi) vi.addEventListener("input", () => {
      const v = parseEng(vi.value);
      const bad = !isFinite(v);
      vi.classList.toggle("bad", bad);
      if (!bad) {
        comp.value = v;
        cc.render();
        const sd = $("set-storage-disp");
        if (sd && (comp.type === "C" || comp.type === "L")) {
          sd.textContent = t("storage.value") + ": " + storageText(v, comp.type);
        }
        const srEl = $("set-src-range");
        if (srEl && (comp.type === "V" || comp.type === "I")) {
          const vr = comp.var || defaultSrcVar(comp.type);
          srEl.value = Math.min(Number(vr.max), Math.max(Number(vr.min), v));
          const sv = $("set-src-range-val"); if (sv) sv.textContent = comp.value;
        }
        if (comp.type === "RV" || comp.type === "RV0") fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
      }
    });
    const sm = $("set-src-mode");
    if (sm) sm.addEventListener("change", () => {
      comp.mode = sm.value;
      if (comp.mode === "manual") normalizeSrc(comp);
      if (comp.mode === "func") {
        if (!comp.func || typeof comp.func !== "object") {
          comp.func = { kind: "expr", expr: String(comp.value || 0), params: {} };
        }
      } else {
        delete comp.func;
      }
      if (comp.mode !== "manual") delete comp.var;
      cc.render(); renderSettings(comp); cc.commitNow(); updateStale();
    });
    const sr = $("set-src-range");
    if (sr) {
      sr.addEventListener("input", () => {
        comp.value = Number(sr.value);
        const sv = $("set-src-range-val"); if (sv) sv.textContent = comp.value;
        cc.render();
      });
      sr.addEventListener("change", () => { cc.commitNow(); compute(true); });
    }
    const bindVar = (id, key) => {
      const el = $(id); if (!el) return;
      el.addEventListener("change", () => {
        const n = parseEng(el.value);
        if (!isFinite(n)) return;
        const vr = Object.assign({}, comp.var || defaultSrcVar(comp.type));
        vr[key] = n;
        if (!(vr.max > vr.min) || !(vr.step > 0)) return;
        comp.var = vr; normalizeSrc(comp); cc.commitNow(); renderSettings(comp); cc.render();
      });
    };
    bindVar("set-var-min", "min"); bindVar("set-var-max", "max"); bindVar("set-var-step", "step");
    bindSrcFunc(comp);
    const flip = $("set-flip");
    if (flip) flip.addEventListener("click", () => { cc.flipDirection(comp); setStatus(t("status.flipped")); });
    const tgt = $("set-target");
    if (tgt) tgt.addEventListener("change", () => {
      comp.target = tgt.checked;
      if (tgt.checked) comp.solve_param = false;
      cc.render(); renderSettings(comp);
    });
    const sv = $("set-solve");
    if (sv) sv.addEventListener("change", () => {
      comp.solve_param = sv.checked;
      if (sv.checked) comp.target = false;
      cc.render(); renderSettings(comp);
    });
    const pot = $("set-pot");
    if (pot) pot.addEventListener("input", () => {
      const p = parseInt(pot.value, 10) || 0;
      comp.pos = Math.min(1, Math.max(0, p / 100));
      const pv = $("set-pot-val"); if (pv) pv.textContent = p + "%";
      cc.render();
    });
    const ln = $("set-len");
    if (ln) ln.addEventListener("input", () => {
      const v = parseInt(ln.value, 10);
      if (!isNaN(v) && v >= 1) { comp.len = v; cc.render(); }
    });

    const cs = $("set-ctrl");
    if (cs) {
      if (comp.control_component) cs.value = comp.control_component;
      cs.addEventListener("change", () => {
        comp.control_component = cs.value || null;
        cc.render();
      });
    }
    const cn1 = $("set-ctrl-n1");
    const cn2 = $("set-ctrl-n2");
    if (cn1 && cn2) {
      if (Array.isArray(comp.control_nodes)) {
        if (comp.control_nodes[0]) cn1.value = comp.control_nodes[0];
        if (comp.control_nodes[1]) cn2.value = comp.control_nodes[1];
      }
      const updCtrlNodes = () => {
        const a = cn1.value, b = cn2.value;
        comp.control_nodes = (a && b && a !== b) ? [a, b] : null;
        cc.render();
      };
      cn1.addEventListener("change", updCtrlNodes);
      cn2.addEventListener("change", updCtrlNodes);
    }

    document.querySelectorAll(".set-tq").forEach(cb => {
      cb.addEventListener("change", () => {
        const q = cb.dataset.q;
        let tq = comp.target_quantities || [];
        if (cb.checked && !tq.includes(q)) tq = tq.concat(q);
        if (!cb.checked) tq = tq.filter(x => x !== q);
        comp.target_quantities = tq;
        cc.render();
      });
    });
    document.querySelectorAll(".set-tn").forEach(inp => {
      inp.addEventListener("input", () => {
        comp.target_names = Object.assign({}, comp.target_names || {}, { [inp.dataset.q]: inp.value });
      });
    });

    const da = $("set-define-assoc");
    if (da) da.addEventListener("change", () => { comp.define_assoc = da.checked; cc.render(); renderSettings(comp); });
    const aa = $("set-assoc-a");
    if (aa) aa.addEventListener("click", () => { comp.assoc_mode = "associated"; cc.render(); renderSettings(comp); });
    const an = $("set-assoc-n");
    if (an) an.addEventListener("click", () => { comp.assoc_mode = "non-associated"; cc.render(); renderSettings(comp); });
    const dr = $("set-define-refi");
    if (dr) dr.addEventListener("change", () => { comp.define_ref_current = dr.checked; cc.render(); });

    const kt = $("set-known-type");
    if (kt) kt.addEventListener("change", () => {
      comp.known_type = kt.value;
      comp.known_id = null;
      renderSettings(comp);
    });
    const ki = $("set-known-id");
    if (ki) {
      if (comp.known_id) ki.value = comp.known_id;
      ki.addEventListener("change", () => { comp.known_id = ki.value; });
    }
    const kv = $("set-known-value");
    if (kv) kv.addEventListener("input", () => {
      const v = parseEng(kv.value);
      const bad = !isFinite(v);
      kv.classList.toggle("bad", bad);
      comp.known_value = bad ? null : v;
    });
    const pe = $("set-precision");
    if (pe) pe.addEventListener("input", () => {
      const v = parseInt(pe.value, 10);
      comp.precision = isNaN(v) ? 6 : Math.max(0, v);
      const w = $("prec-warn");
      if (comp.precision > 12) {
        if (!w) {
          const div = document.createElement("div");
          div.id = "prec-warn";
          div.className = "warn-line";
          div.textContent = t("settings.prec_warn");
          pe.parentElement.parentElement.appendChild(div);
        }
      } else if (w) {
        w.remove();
      }
    });
  }

  function controlOptions(selfId) {
    return cc.components
      .filter(c => c.id !== selfId && c.type !== "GND")
      .map(c => `<option value="${c.id}">${dispId(c.id)} (${c.type})</option>`).join("");
  }

  // 工具栏
  $("btn-undo").addEventListener("click", undo);
  $("btn-redo").addEventListener("click", redo);
  $("btn-delete").addEventListener("click", () => {
    cc.removeSelected(); fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
    updateStorageNote(); setStatus(t("status.deleted"));
  });
  $("btn-clear").addEventListener("click", () => {
    if (confirm(t("confirm.clear"))) {
      cc.clear(); clearResults(); fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
      updateStorageNote(); setStatus(t("status.cleared"));
    }
  });

  // 通用下载
  // 二维码内容：CL2: + Base64(gzip(UTF-8 JSON))，密度约为 CL1 的四分之一，便于拍照识别
  const QR_KEYS = ['id', 'type', 'cx', 'cy', 'rot', 'len', 'clen', 'value', 'phase',
    'node1', 'node2', 'node3', 'pos', 'control_component', 'control_nodes',
    'flip', 'target', 'solve_param', 'known_type', 'known_id', 'known_value',
    'precision', 'define_assoc', 'assoc_mode', 'define_ref_current',
    'target_quantities', 'target_names', 'func'];
  const QR_DEF = {
    rot: 0, len: 2, clen: 1, phase: 0, pos: 0.5, target: false, solve_param: false,
    flip: false, known_type: 'comp_voltage', known_id: '', known_value: 0,
    precision: 6, define_assoc: false, assoc_mode: 'associated',
    define_ref_current: false, node1: null, node2: null, node3: null,
    control_component: null, control_nodes: null, target_quantities: [],
    target_names: { voltage: '', current: '', power: '' }, func: null
  };

  function qrPackComp(c) {
    const a = [];
    for (const k of QR_KEYS) {
      const v = c[k];
      if (v === undefined || JSON.stringify(v) === JSON.stringify(QR_DEF[k])) {
        a.push(null);
      } else {
        a.push(v);
      }
    }
    while (a.length && a[a.length - 1] === null) a.pop();
    return a;
  }

  function qrUnpackComp(a) {
    const c = {};
    for (let i = 0; i < QR_KEYS.length; i++) {
      const k = QR_KEYS[i];
      if (i < a.length && a[i] !== null && a[i] !== undefined) {
        c[k] = a[i];
      } else {
        const d = QR_DEF[k];
        c[k] = (d === null || d === undefined) ? d : JSON.parse(JSON.stringify(d));
      }
    }
    return c;
  }

  function qrU8ToB64(u8) {
    let bin = "";
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return btoa(bin);
  }

  function buildQrText() {
    try {
      const comps = (cc.components || []).map(qrPackComp);
      const wires = (cc.exportWires() || []).map(w => [w.id, w.ax, w.ay, w.bx, w.by]);
      const json = JSON.stringify({ v: 1, c: comps, w: wires });
      const bytes = new TextEncoder().encode(json);
      const raw64 = qrU8ToB64(bytes);
      let gz = "";
      if (window.pako && typeof pako.gzip === "function") {
        try { gz = qrU8ToB64(pako.gzip(bytes)); } catch (e) { gz = ""; }
      }
      if (gz && gz.length <= 2900) return "CL2:" + gz;
      if (raw64.length <= 2900) return "CL1:" + raw64;
      return "";
    } catch (e) {
      return "";
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // 原生另存为（exe 版）：走 pywebview 对话框，规避 WebView2 拦截 blob 下载
  function nativeSaveApi() {
    return (window.pywebview && window.pywebview.api && window.pywebview.api.save_file)
      ? window.pywebview.api : null;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const rd = new FileReader();
      rd.onload = () => {
        const s = String(rd.result || "");
        const i = s.indexOf(",");
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      rd.onerror = () => reject(rd.error || new Error("read failed"));
      rd.readAsDataURL(blob);
    });
  }

  async function saveBlob(blob, filename, fileFilter) {
    const api = nativeSaveApi();
    if (!api) {
      downloadBlob(blob, filename);
      return { ok: true, path: "" };
    }
    try {
      const b64 = await blobToBase64(blob);
      const r = await api.save_file(b64, filename, fileFilter || "");
      return r || { ok: false, cancel: false };
    } catch (err) {
      return { ok: false, cancel: false, error: String(err) };
    }
  }

  function bidiLtr(text) {
    return "\u2066" + text + "\u2069";
  }

  // 电路存档（.sav，与鸿蒙版同一 JSON 结构）
  async function saveCircuit() {
    if (!cc.components.length) { setStatus(t("status.empty"), "err"); return; }
    try {
      const payload = JSON.stringify({ components: cc.components, wires: cc.exportWires() }, null, 1);
      const saved = await saveBlob(new Blob([payload], { type: "application/json" }),
                                   "circuit.sav", t("file.sav_filter"));
      if (saved && saved.ok) {
        setStatus(t("status.saved_file") + cc.components.length + t("file.count") + cc.wires.length + t("file.wires"), "ok");
      } else if (saved && saved.cancel) {
        setStatus(t("status.save_cancel"));
      } else {
        setStatus(t("status.save_failed"), "err");
      }
    } catch (err) {
      setStatus(t("status.save_failed"), "err");
    }
  }

  function openCircuit() {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".sav,.json,application/json";
    inp.addEventListener("change", () => {
      const f = inp.files && inp.files[0];
      if (!f) { setStatus(t("status.open_cancel")); return; }
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const obj = JSON.parse(String(rd.result || ""));
          clearResults();
          cc.setDiagIds(null);
          const n = cc.loadFromSav(obj);
          resetHistory();
          updateStorageNote();
          fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
          setStatus(t("status.opened") + n + t("file.count") + cc.wires.length + t("file.wires"), "ok");
        } catch (err) {
          setStatus(t("status.open_fail"), "err");
        }
      };
      rd.readAsText(f, "utf-8");
    });
    inp.click();
  }

  // 画布截图（PNG）
  async function exportShot() {
    try {
      const dataUrl = cc.canvas.toDataURL("image/png");
      const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const saved = await saveBlob(new Blob([buf], { type: "image/png" }),
                                   "circuit.png", "PNG (*.png)");
      if (saved && saved.ok) setStatus(t("status.shot_saved"), "ok");
      else if (saved && saved.cancel) setStatus(t("status.save_cancel"));
      else setStatus(t("status.shot_failed"), "err");
    } catch (err) {
      setStatus(t("status.shot_failed"), "err");
    }
  }

  // 报告用画布截图：白底黑线（零件全黑，适合打印），并裁去四周空白
  function reportImage() {
    const old = cc.printMode, oldDpr = cc.dpr;
    const oldW = cc.canvas.width, oldH = cc.canvas.height;
    try {
      let RS = 3;
      const targetPx = 12e6;
      const area = cc.w * cc.h * oldDpr * oldDpr;
      if (area * RS * RS > targetPx) RS = Math.max(1, Math.sqrt(targetPx / area));
      cc.printMode = true;
      cc.dpr = oldDpr * RS;
      cc.canvas.width = Math.round(cc.w * cc.dpr);
      cc.canvas.height = Math.round(cc.h * cc.dpr);
      cc.render();
      const src = cc.canvas;
      const W = src.width, H = src.height;
      const ctx = src.getContext("2d");
      const d = ctx.getImageData(0, 0, W, H).data;
      const TH = 235;
      let x0 = W, y0 = H, x1 = -1, y1 = -1, hit = 0;
      for (let y = 0; y < H; y++) {
        const row = y * W * 4;
        for (let x = 0; x < W; x++) {
          const i = row + x * 4;
          if (d[i] < TH || d[i + 1] < TH || d[i + 2] < TH) {
            hit++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (hit / (W * H) < 0.005) return null;
      let out = src;
      if (x1 >= x0 && y1 >= y0) {
        const pad = 18 * RS;
        x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
        x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
        const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
        if (cw < W || ch < H) {
          const t = document.createElement("canvas");
          t.width = cw; t.height = ch;
          const tc = t.getContext("2d");
          tc.fillStyle = "#ffffff";
          tc.fillRect(0, 0, cw, ch);
          tc.drawImage(src, x0, y0, cw, ch, 0, 0, cw, ch);
          out = t;
        }
      }
      const img = out.toDataURL("image/png");
      if (!img || img.length < 200) return null;
      return img;
    } catch (err) {
      console.warn("[report] 电路图生成失败", err);
      return null;
    } finally {
      cc.printMode = old;
      cc.dpr = oldDpr;
      cc.canvas.width = oldW;
      cc.canvas.height = oldH;
      cc.render();
    }
  }

  // 报告数据收集（HTML / PDF 共用）
  function collectReport() {
    const res = lastResult.res, data = lastResult.data || cc.getCircuitData();
    const nv = res.node_voltages || {};
    const ic = res.component_currents || {};
    const vc = res.component_voltages || {};
    const pc = res.component_powers || {};
    const gnd = data.ground_node;
    const d = new Date();
    const p2 = n => String(n).padStart(2, "0");
    const when = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) +
      " " + p2(d.getHours()) + ":" + p2(d.getMinutes());
    const nodeList = Object.keys(nv).sort((a, b) =>
      (a === gnd ? -1 : 0) - (b === gnd ? -1 : 0));
    const nodes = nodeList.map(k => [k === gnd ? k + " (GND)" : k, fmt(nv[k]) + " V"]);
    const comps = (data.components || []).map(c => {
      let label = c.type;
      if (c.type === "RP") {
        const p = Math.round((c.pos == null ? 0.5 : c.pos) * 100);
        label = "RP " + p + "%";
      }
      return [dispId(c.id), label, fmt(ic[c.id]), fmt(vc[c.id]), fmt(pc[c.id])];
    });
    const targets = [];
    for (const c of (cc.components || [])) {
      if (!c.target || !(c.target_quantities || []).length) continue;
      const tn = c.target_names || {};
      for (const q of c.target_quantities) {
        const val = q === "voltage" ? vc[c.id] : q === "current" ? ic[c.id] : pc[c.id];
        const unit = q === "voltage" ? "V" : q === "current" ? "A" : "W";
        targets.push([tn[q] || q, fmt(val) + " " + unit, dispId(c.id)]);
      }
    }
    const tp = res.total_power;
    return {
      res: res, when: when, nodes: nodes, comps: comps, targets: targets,
      totalPower: tp,
      totalPowerText: tp != null ? fmt(tp) : "",
      powerOk: tp != null && Math.abs(tp) < 1e-6,
      warnings: (res.diagnostics && res.diagnostics.warnings) || [],
      compCount: (data.components || []).length,
      nodeCount: nodeList.length,
      img: reportImage(),
    };
  }

  function reportHeadText(r) {
    return r.when + "　·　" + t("report.method") + "：" + methodText(r.res.method, r.res.method_reason) +
      "　·　" + t("report.count").replace("{c}", r.compCount).replace("{n}", r.nodeCount);
  }


  const PDF_SECS = ["meta", "figure", "nodes", "components", "targets", "power", "mesh", "warnings", "trgen",
    "second_order", "phasor", "query", "equiv", "theorem", "varmax", "inverse"];
  const PDF_SECS_KEY = "circuitlab_pdf_sections";

  function pdfSectionReady(k) {
    if (k === "query") return !!(lastQuery && lastQuery.a && lastQuery.b && cc.result);
    if (k === "equiv") return !!(lastEquiv && lastEquiv.resistance != null);
    if (k === "theorem") return !!lastTheorem;
    if (k === "varmax") return !!lastVarPmax;
    if (k === "inverse") return !!(lastResult && lastResult.solveInfo);
    if (k === "mesh") return !!(lastResult && lastResult.res &&
      Object.keys(lastResult.res.mesh_currents || {}).length);
    if (k === "trgen") return !!(lastTrg && lastTrg.ok);
    if (k === "second_order") return !!(lastSoRes && lastSoRes.ok);
    if (k === "phasor") return !!(lastPhBundle);
    return true;
  }

  function collectExtras(sec) {
    const out = [];
    const res = (lastResult && lastResult.res) || cc.result || null;
    const nv = (res && res.node_voltages) || {};
    const ic = (res && res.component_currents) || {};
    const vc = (res && res.component_voltages) || {};
    const itemCols = [t("pdf.col_item"), t("pdf.col_value")];

    if (sec.query) {
      const title = t("pdf.opt_query");
      if (!lastQuery || !lastQuery.a || !lastQuery.b || !cc.result) {
        out.push({ key: "query", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        const a = lastQuery.a.id, b = lastQuery.b.id;
        const va = nv[a], vb = nv[b];
        const dV = (va != null && vb != null) ? (va - vb) : null;
        const data = cc.getCircuitData();
        const linkRows = [];
        let total = 0;
        for (const c of data.components) {
          if ((c.node1 === a && c.node2 === b) || (c.node1 === b && c.node2 === a)) {
            let cur = ic[c.id] || 0;
            if (c.node1 === b && c.node2 === a) cur = -cur;
            linkRows.push([dispId(c.id) + " (" + c.type + ")", fmt(cur) + " A"]);
            total += cur;
          }
        }
        const groups = [{
          head: "",
          cols: itemCols,
          rows: [
            [t("result.node_a") + " " + a, fmt(va) + " V"],
            [t("result.node_b") + " " + b, fmt(vb) + " V"],
            [t("result.voltage_diff") + " U_AB", fmt(dV) + " V"],
          ],
        }];
        if (linkRows.length) {
          groups.push({
            head: t("result.direct_current"),
            cols: itemCols,
            rows: linkRows.concat([[t("result.total"), fmt(total) + " A"]]),
          });
        }
        out.push({
          key: "query", title: title, groups: groups,
          note: linkRows.length ? "" : t("result.no_direct"),
        });
      }
    }

    if (sec.mesh) {
      const title = t("pdf.opt_mesh");
      const mc = (lastResult && lastResult.res && lastResult.res.mesh_currents) || {};
      const keys = Object.keys(mc);
      if (!keys.length) {
        out.push({ key: "mesh", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        const groups = [{
          head: "",
          cols: itemCols,
          rows: keys.map(k => [k, fmt(mc[k]) + " A"]),
        }];
        if (lastMeshEqs.length) {
          groups.push({
            head: t("results.mesh_equations"),
            cols: [t("pdf.col_item")],
            rows: lastMeshEqs.map(eq => [String(eq)]),
          });
        }
        out.push({ key: "mesh", title: title, groups: groups, note: "" });
      }
    }

    if (sec.equiv) {
      const title = t("pdf.opt_equiv");
      if (!lastEquiv || lastEquiv.resistance == null) {
        out.push({ key: "equiv", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        out.push({
          key: "equiv", title: title, note: "",
          groups: [{
            head: "",
            cols: itemCols,
            rows: [
              [t("result.terminal_a"), String(lastEquiv.node_a)],
              [t("result.terminal_b"), String(lastEquiv.node_b)],
              [t("result.equiv_res") + " R_AB", fmt(lastEquiv.resistance) + " Ω"],
            ],
          }],
        });
      }
    }

    if (sec.theorem) {
      const title = t("pdf.opt_theorem");
      if (!lastTheorem) {
        out.push({ key: "theorem", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        const th = lastTheorem.th || {}, no = lastTheorem.no || {},
          sp = lastTheorem.sp || {}, sup = lastTheorem.sup || {};
        const groups = [{
          head: "",
          cols: itemCols,
          rows: [[t("result.terminal_a"), String(lastTheorem.a)],
            [t("result.terminal_b"), String(lastTheorem.b)]],
        }];
        if (th.ok) {
          const rows = [
            [t("theorem.uoc"), fmt(th.uoc) + " V"],
            [t("theorem.isc"), fmt(th.isc) + " A"],
            [t("theorem.req"), fmt(th.req) + " Ω"],
          ];
          if (th.p_max != null && th.p_max >= 0) rows.push([t("theorem.pmax_val"), fmt(th.p_max) + " W"]);
          groups.push({ head: t("theorem.thevenin"), cols: itemCols, rows: rows });
        }
        if (no.ok) {
          groups.push({
            head: t("theorem.norton"), cols: itemCols, rows: [
              [t("theorem.isc"), fmt(no.isc) + " A"],
              [t("theorem.req"), fmt(no.req) + " Ω"],
            ],
          });
        }
        if (sp.ok) {
          const v = sp.kind === "R" ? fmt(sp.value) + " Ω" : storageText(sp.value, sp.kind);
          groups.push({ head: t("theorem.sp"), cols: itemCols, rows: [[String(sp.kind) + "_eq", v]] });
        }
        if (sup.ok && (sup.component_ids || []).length) {
          const termRows = [];
          for (const term of (sup.terms || [])) {
            const parts = sup.component_ids.map(cid =>
              dispId(cid) + "=" + fmt((term.currents || {})[cid] || 0) + "A");
            termRows.push([dispId(term.source_id) + " (" + term.source_type + ")", parts.join("  ")]);
          }
          if (termRows.length) groups.push({ head: t("theorem.superpos"), cols: itemCols, rows: termRows });
          groups.push({
            head: t("theorem.sum"), cols: [t("col.name"), "I / U"],
            rows: sup.component_ids.map(cid => [String(cid),
              fmt((sup.total_currents || {})[cid] || 0) + " A · " + fmt((sup.total_voltages || {})[cid] || 0) + " V"]),
          });
        }
        if (th.ok && (th.verify || []).length) {
          groups.push({
            head: t("theorem.compare_head"),
            cols: ["R_L", t("theorem.compare_orig"), t("theorem.compare_eq"), t("theorem.compare_diff")],
            rows: th.verify.map(v => [
              fmt(v.rl) + " Ω",
              "P " + fmt(v.p_orig) + " W",
              "P " + fmt(v.p_eq) + " W",
              "ΔU " + fmt(v.u_diff) + " V",
            ]),
          });
        }
        if (th.ok && (th.rl_samples || []).length) {
          groups.push({
            head: t("theorem.rl_table"), cols: ["R_L", "P_L"],
            rows: th.rl_samples.map(s => [fmt(s.rl) + " Ω", fmt(s.power) + " W"]),
          });
        }
        const errs = [].concat(th.errors || [], no.errors || [], sp.errors || [], sup.errors || []);
        out.push({ key: "theorem", title: title, groups: groups, note: errs.length ? errs.map(i18nMsg).join("; ") : "" });
      }
    }

    if (sec.varmax) {
      const title = t("pdf.opt_varmax");
      if (!lastVarPmax) {
        out.push({ key: "varmax", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        const r = lastVarPmax;
        const rows = [];
        if (r.load_id) rows.push([t("theorem.var_label"), String(r.load_id)]);
        if (r.ok) {
          rows.push([t("theorem.uoc"), fmt(r.uoc) + " V"]);
          rows.push([t("theorem.req"), fmt(r.req) + " Ω"]);
          if (r.p_max != null && r.p_max >= 0) {
            rows.push([t("theorem.rl_opt"), fmt(r.rl_opt) + " Ω"]);
            rows.push([t("theorem.pmax_val"), fmt(r.p_max) + " W"]);
          }
        }
        const groups = [];
        if (rows.length) groups.push({ head: "", cols: itemCols, rows: rows });
        if (r.ok && (r.rl_samples || []).length) {
          groups.push({
            head: t("theorem.rl_table"), cols: ["R_L", "P_L"],
            rows: r.rl_samples.map(s => [fmt(s.rl) + " Ω", fmt(s.power) + " W"]),
          });
        }
        out.push({ key: "varmax", title: title, groups: groups, note: r.ok ? "" : (r.errors || []).map(i18nMsg).join("; ") });
      }
    }

    if (sec.inverse) {
      const title = t("pdf.opt_inverse");
      const si = lastResult && lastResult.solveInfo;
      if (!si) {
        out.push({ key: "inverse", title: title, groups: [], note: t("pdf.not_calculated") });
      } else {
        const prec = si.precision != null ? si.precision : 6;
        const fp = x => (x == null || isNaN(x)) ? "—" : Number(x).toFixed(prec);
        const sols = si.solutions || [];
        const groups = [{
          head: "", cols: itemCols,
          rows: sols.map((s, i) =>
            [dispId(si.paramId) + (sols.length > 1 ? " #" + (i + 1) : ""), fp(s.param_value)]),
        }];
        const kt = si.knownType, kid = si.knownId, kv = si.knownValue;
        let actual = null, label = "";
        if (kt === "comp_voltage") { actual = vc[kid]; label = dispId(kid) + " " + t("settings.qty.voltage"); }
        else if (kt === "comp_current") { actual = ic[kid]; label = dispId(kid) + " " + t("settings.qty.current"); }
        else if (kt === "node_voltage") { actual = nv[kid]; label = String(kid) + " " + t("settings.known.node_voltage"); }
        if (actual != null) {
          groups.push({
            head: t("result.check"), cols: itemCols, rows: [
              [t("result.target"), label + " = " + fp(kv)],
              [t("result.check"), fp(actual)],
              [t("result.error"), fp(actual - kv)],
            ],
          });
        }
        out.push({ key: "inverse", title: title, groups: groups, note: "" });
      }
    }

    return out;
  }

  function loadPdfSections() {
    const out = {};
    for (const k of PDF_SECS) out[k] = true;
    try {
      const raw = localStorage.getItem(PDF_SECS_KEY);
      if (raw) {
        const obj = JSON.parse(raw) || {};
        for (const k of PDF_SECS) {
          if (typeof obj[k] === "boolean") out[k] = obj[k];
        }
      }
    } catch (err) { }
    return out;
  }

  function savePdfSections(sec) {
    try { localStorage.setItem(PDF_SECS_KEY, JSON.stringify(sec)); } catch (err) { }
  }

  function collectTrgenPdf() {
    const r = lastTrg;
    if (!r || !r.ok) return null;
    const ts = r.t || [];
    const all = r.series || [];
    if (ts.length < 2 || !all.length) return null;
    const shown = [];
    const units = {};
    all.forEach((s, i) => {
      if (trgHidden.has(s.key)) return;
      shown.push(s);
      const u = s.unit || "";
      if (!units[u]) units[u] = [];
      units[u].push({ name: s.label || s.key, unit: u, color: trgColor(i), values: s.values || [] });
    });
    if (!shown.length) return null;
    const charts = Object.keys(units).map(u => ({ title: u, series: units[u] }));
    const idxs = [0, Math.round((ts.length - 1) * 0.25), Math.round((ts.length - 1) * 0.5),
      Math.round((ts.length - 1) * 0.75), ts.length - 1];
    const cols = ["t"].concat(shown.map(s => (s.label || s.key) + (s.unit ? " (" + s.unit + ")" : "")));
    const rows = idxs.map(i => {
      const row = [fmtTime(ts[i])];
      shown.forEach(s => row.push(fmt((s.values || [])[i])));
      return row;
    });
    return {
      title: t("pdf.opt_trgen"),
      t: ts,
      charts: charts,
      params: [
        [t("trg.tend"), fmtTime(r.t_end)],
        [t("trg.points"), String(r.points || ts.length)],
        [t("trg.step_v"), fmtTime(r.step)],
      ],
      keypoint: { head: t("trg.table"), cols: cols, rows: rows },
      note: t("trg.hint.first_order"),
    };
  }

  function collectSecondOrderPdf() {
    const res = lastSoRes;
    if (!res || !res.ok) return null;
    const d = res.damping || {};
    const roots = Array.isArray(d.roots) ? d.roots : [];
    const rootText = roots.map(r => {
      if (r == null) return "";
      if (typeof r === "number") return fmt(r);
      if (typeof r === "object") {
        const re = fmt(r.re != null ? r.re : 0);
        const im = r.im != null ? Number(r.im) : 0;
        if (Math.abs(im) < 1e-12) return re;
        return re + (im >= 0 ? " + j" : " − j") + fmt(Math.abs(im));
      }
      return String(r);
    }).filter(Boolean).join(" , ");
    const params = [
      [t("so.damping_type"), d.type ? t("so.damping." + d.type) : "—"],
      ["α", fmt(d.alpha)],
      ["ω₀", fmt(d.omega0)],
      ["ωd", fmt(d.omega_d)],
      [t("so.zeta"), d.zeta == null ? "—" : fmt(d.zeta)],
      [t("so.roots"), rootText || "—"],
    ];
    const list = res.series || [];
    const groups = {};
    list.forEach((s, i) => {
      const u = s.unit || "";
      if (!groups[u]) groups[u] = [];
      groups[u].push({
        name: (s.label || s.key) + (u ? " (" + u + ")" : ""),
        color: trgColor(i),
        values: s.values || [],
      });
    });
    const charts = Object.keys(groups).map(u => ({ title: u, series: groups[u] }));
    const cols = ["t"].concat(list.map(s => (s.label || s.key) + (s.unit ? " (" + s.unit + ")" : "")));
    const rows = (res.key_points || []).map(kp => {
      const row = [fmtTime(kp.t)];
      list.forEach(s => {
        const v = kp.values ? kp.values[s.key] : null;
        row.push(v == null ? "" : fmt(v));
      });
      return row;
    });
    const exp = res.expression || {};
    const exprs = Object.keys(exp).filter(k => k !== "note").map(k => exp[k]);
    return {
      title: t("pdf.opt_second_order"),
      ok: true,
      order: res.order,
      damping: d,
      params: params,
      t: res.t || [],
      charts: charts,
      keypoint: { head: t("so.key_points"), cols: cols, rows: rows },
      expressions: exprs,
      note: exp.note || "",
    };
  }

  function collectPhasorPdf() {
    const b = lastPhBundle;
    if (!b) return null;
    const z = b.z, p = b.p, m = b.m, ac = b.ac;
    const vectors = [];
    if (ac && ac.ok) {
      for (const c of (ac.components || [])) {
        if (c.type === "R" || c.type === "L" || c.type === "C") {
          if (c.voltage && c.voltage.mag != null) {
            vectors.push({ label: "U(" + dispId(c.id) + ")", mag: c.voltage.mag, phase: c.voltage.phase, kind: "U" });
          }
          if (c.current && c.current.mag != null) {
            vectors.push({ label: "I(" + dispId(c.id) + ")", mag: c.current.mag, phase: c.current.phase, kind: "I" });
          }
        }
      }
    }
    const pc = (p && p.ok && p.pf_correction && p.pf_correction.ok) ? p.pf_correction : null;
    return {
      title: t("pdf.opt_phasor"),
      freq: b.freq,
      nodeA: b.nodeA,
      nodeB: b.nodeB,
      vectors: vectors,
      z: (z && z.ok) ? {
        R: z.Z.R, X: z.Z.X, mag: z.Z.mag, phase: z.Z.phase, G: z.Y.G, B: z.Y.B,
      } : null,
      power: (p && p.ok) ? {
        P: p.P, Q: p.Q, S: p.S, pf: p.pf, nature: p.nature, pf_angle: p.pf_angle,
      } : null,
      pf_correction: pc ? {
        target_pf: pc.target_pf,
        pf1: pc.pf1,
        pf2: (pc.after && pc.after.pf2 != null) ? pc.after.pf2 : pc.pf1,
        C: pc.C,
        Qc: pc.Qc,
      } : null,
      max_power: (m && m.ok) ? {
        Uoc: m.U_oc && m.U_oc.rms,
        ZiR: m.Z_i && m.Z_i.R,
        ZiX: m.Z_i && m.Z_i.X,
        RL: m.conj_match && m.conj_match.RL,
        XL: m.conj_match && m.conj_match.XL,
        Pmax: m.conj_match && m.conj_match.P_max,
        modRL: m.mod_match && m.mod_match.RL,
        modP: m.mod_match && m.mod_match.P,
      } : null,
      labels: {
        diagram: t("ph.phasor_diagram"),
        imp: t("ph.impedance"),
        power: t("ph.power_triangle"),
        pfcorr: t("ph.pf_correction"),
        maxpow: t("ph.max_power"),
        voltage: t("ph.voltage"),
        current: t("ph.current"),
        conjugate: t("ph.conjugate_match"),
        modmatch: t("ph.mod_match"),
        natural: t("ph.nature." + ((p && p.nature) || "resistive")),
        target_pf: t("ph.target_pf"),
        before: t("ph.before"),
        after: t("ph.after"),
        capacitor: t("ph.capacitor"),
      },
    };
  }

  function openPdfDialog() {
    if (!lastResult || !lastResult.res) { setStatus(t("status.report_need_calc"), "err"); return; }
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const cur = loadPdfSections();
    const rows = PDF_SECS.map(k => {
      const ready = pdfSectionReady(k);
      return '<label class="pdf-sec' + (ready ? "" : " pdf-sec-na") +
        '"><input type="checkbox" data-sec="' + k + '"' + (cur[k] ? " checked" : "") +
        "><span>" + esc(t("pdf.opt_" + k)) + (ready ? "" : " · " + esc(t("pdf.na"))) + "</span></label>";
    }).join("");
    const html = [
      "<style>",
      ".pdf-opt-hint{margin:0 0 12px;color:#555;font-size:13px}",
      ".pdf-opt-list{display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;margin-bottom:16px}",
      ".pdf-sec{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;padding:5px 0}",
      ".pdf-sec input{width:16px;height:16px;cursor:pointer;margin:0}",
      ".pdf-sec-na{opacity:.55}",
      ".pdf-opt-actions{display:flex;align-items:center;gap:8px}",
      ".pdf-opt-spacer{flex:1}",
      "</style>",
      '<div class="pdf-opt"><p class="pdf-opt-hint">' + esc(t("pdf.opt_hint")) + "</p>",
      '<div class="pdf-opt-list">' + rows + "</div>",
      '<div class="pdf-opt-actions">',
      '<button type="button" id="pdf-sec-all" class="tool-btn">' + esc(t("pdf.opt_all")) + "</button>",
      '<button type="button" id="pdf-sec-none" class="tool-btn">' + esc(t("pdf.opt_none")) + "</button>",
      '<span class="pdf-opt-spacer"></span>',
      '<button type="button" id="pdf-sec-cancel" class="tool-btn">' + esc(t("pdf.opt_cancel")) + "</button>",
      '<button type="button" id="pdf-sec-go" class="primary-btn">' + esc(t("pdf.opt_export")) + "</button>",
      "</div></div>",
    ].join("");
    openModal(t("pdf.opt_title"), html);
    const body = $("modal-body");
    const boxes = () => body.querySelectorAll("input[data-sec]");
    body.querySelector("#pdf-sec-all").onclick = () => { boxes().forEach(b => { b.checked = true; }); };
    body.querySelector("#pdf-sec-none").onclick = () => { boxes().forEach(b => { b.checked = false; }); };
    body.querySelector("#pdf-sec-cancel").onclick = () => closeModal();
    body.querySelector("#pdf-sec-go").onclick = () => {
      const sec = {};
      let any = false;
      boxes().forEach(b => {
        const k = b.getAttribute("data-sec");
        sec[k] = b.checked;
        if (b.checked) any = true;
      });
      if (!any) { setStatus(t("pdf.opt_need_one"), "err"); return; }
      savePdfSections(sec);
      closeModal();
      exportReportPdf(sec);
    };
  }

  // 计算报告（PDF）：后端 reportlab 生成 A4 文档
  async function exportReportPdf(sections) {
    if (!lastResult || !lastResult.res) { setStatus(t("status.report_need_calc"), "err"); return; }
    setStatus(t("status.computing"));
    try {
      const r = collectReport();
      const sec = sections || loadPdfSections();
      const payload = {
        title: t("brand.title") + " · " + t("brand.subtitle"),
        rtl: document.documentElement.dir === "rtl",
        sections: sec,
        transient_gen: sec.trgen ? collectTrgenPdf() : null,
        trgen_head: t("pdf.opt_trgen"),
        second_order: sec.second_order ? collectSecondOrderPdf() : null,
        phasor: sec.phasor ? collectPhasorPdf() : null,
        so_head: t("pdf.opt_second_order"),
        ph_head: t("pdf.opt_phasor"),
        extras: collectExtras(sec),
        kpis: [
          { label: t("pdf.kpi_time"), value: r.when },
          { label: t("pdf.kpi_method"), value: methodText(r.res.method, r.res.method_reason) },
          { label: t("pdf.kpi_size"), value: r.compCount + " / " + r.nodeCount },
        ],
        meta: reportHeadText(r),
        image: r.img,
        figure_missing: t("report.figure_missing"),
        figure_head: t("pdf.opt_figure"),
        figure_caption: t("report.figure"),
        nodes_head: t("results.nodes_head"),
        comps_head: t("results.comps_head"),
        targets_head: t("results.targets_head"),
        col_node: t("report.col_node"),
        col_u: t("report.col_u"),
        col_comp: t("report.col_comp"),
        col_type: t("report.col_type"),
        col_target: t("report.col_target"),
        col_value: t("report.col_value"),
        col_src: t("report.col_src"),
        nodes: r.nodes,
        components: r.comps,
        targets: r.targets,
        total_power: r.totalPower,
        total_power_text: r.totalPowerText,
        power_ok: r.powerOk,
        power_label: t("result.power_balance"),
        power_state: r.powerOk ? t("report.power_ok") : t("report.power_bad"),
        warnings: (r.warnings || []).map(i18nMsg),
        warn_head: t("report.warn_head"),
        header_left: t("brand.title") + " · " + t("brand.subtitle"),
        page_text: t("pdf.page"),
        footer: t("brand.title") + " · " + t("brand.subtitle") + "　·　G_Z_0001@163.com",
        qr_text: buildQrText(),
        cover_sub: t("brand.subtitle"),
        body_title: t("brand.title") + " · " + t("brand.subtitle"),
        report_date: (() => {
          const d = new Date();
          const p = n => String(n).padStart(2, "0");
          return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
        })(),
        report_client: t("brand.title"),
        report_no: "CL-" + Date.now().toString(36).toUpperCase().slice(-8),
        qr_hint: t("pdf.qr_hint"),
        cover_name: t("pdf.cover_name"),
        cover_date: t("pdf.cover_date"),
        cover_client: t("pdf.cover_client"),
        cover_no: t("pdf.cover_no"),
        toc_head: t("pdf.toc_head"),
        meta_head: t("pdf.opt_meta"),
        lang: getLang(),
      };
      const resp = await fetch("/api/report_pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const j = await resp.json().catch(() => ({}));
        setStatus(i18nMsg((j.errors || [])[0] || t("status.pdf_failed")), "err");
        return;
      }
      const saved = await saveBlob(await resp.blob(), "circuit-report.pdf", "PDF files (*.pdf)");
      if (saved && saved.ok) {
        setStatus(saved.path
          ? (t("status.pdf_saved") + ": " + bidiLtr(saved.path))
          : t("status.pdf_saved"), "ok");
      } else if (saved && saved.cancel) {
        setStatus(t("status.save_cancel"));
      } else {
        setStatus(t("status.pdf_failed"), "err");
      }
    } catch (err) {
      setStatus(t("status.pdf_failed"), "err");
    }
  }

  // 示例电路库
  function openExamples() {
    let html = '<div class="examples-wrap"><p class="placeholder">' + t("examples.hint") + '</p>';
    EXAMPLES.forEach((ex, i) => {
      html += '<button class="example-card" data-ex="' + i + '"><b>' + t(ex.name_key) +
        '</b><span>' + t(ex.desc_key) + '</span></button>';
    });
    html += '</div>';
    openModal(t("tool.examples"), html);
    dlgBody.querySelectorAll(".example-card").forEach(btn => {
      btn.addEventListener("click", () => loadExample(EXAMPLES[+btn.dataset.ex]));
    });
  }

  function loadExample(ex) {
    closeModal();
    clearResults();
    const data = JSON.parse(JSON.stringify(ex.data));
    const n = cc.loadFromSav(data);
    resetHistory();
    updateStorageNote();
    fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
    cc.render();
    setStatus(t("status.example_loaded") + " · " + t(ex.name_key) + " (" + n + t("file.count").replace(/[，,]\s*$/, "") + ")", "ok");
  }

  $("btn-save").addEventListener("click", saveCircuit);
  $("btn-open").addEventListener("click", openCircuit);
  $("btn-shot").addEventListener("click", exportShot);

  $("btn-report-pdf").addEventListener("click", openPdfDialog);
  $("btn-examples").addEventListener("click", openExamples);
  const scanBtn = $("btn-scan");
  if (scanBtn) scanBtn.addEventListener("click", runScan);
  const acRunBtn = $("btn-ac-run");
  if (acRunBtn) acRunBtn.addEventListener("click", runAc);
  const transRunBtn = $("btn-transient-run");
  if (transRunBtn) transRunBtn.addEventListener("click", runTransient);
  const transSel = $("trans-comp");
  if (transSel) transSel.addEventListener("change", transInitHint);
  const transGenRunBtn = $("btn-transient-gen-run");
  if (transGenRunBtn) transGenRunBtn.addEventListener("click", runTransientGen);
  const trgInitBtn = $("trg-init-steady");
  if (trgInitBtn) trgInitBtn.addEventListener("click", applySteadyInitial);
  const trgAllBtn = $("trg-obs-all");
  if (trgAllBtn) trgAllBtn.addEventListener("click", () => {
    const boxes = Array.from(document.querySelectorAll("#trg-obs-list input[data-obs]"));
    if (!boxes.length) return;
    const allOn = boxes.every(b => b.checked);
    boxes.forEach(b => { b.checked = !allOn; });
  });
  const scanCompSel = $("scan-comp");
  if (scanCompSel) scanCompSel.addEventListener("focus", refreshScanOptions);

  // 浅色投影模式
  function applyTheme(light) {
    document.body.classList.toggle("light", !!light);
    localStorage.setItem("theme", light ? "light" : "dark");
    const b = $("btn-theme");
    if (b) b.textContent = light ? "☾" : "☀";
    cc.render();
  }
  applyTheme(localStorage.getItem("theme") === "light");
  const themeBtn = $("btn-theme");
  if (themeBtn) themeBtn.addEventListener("click", () =>
    applyTheme(!document.body.classList.contains("light")));

  const labelBtn = $("btn-node-labels");
  labelBtn.addEventListener("click", () => {
    const on = !cc.showNodeLabels;
    cc.setShowNodeLabels(on);
    labelBtn.classList.toggle("active", on);
    setStatus(on ? t("status.node_labels_on") : t("status.node_labels_off"));
  });

  const nodeBtn = $("btn-node-mode");
  nodeBtn.addEventListener("click", () => {
    const on = !cc.nodeSelectMode;
    cc.setNodeSelectMode(on);
    nodeBtn.classList.toggle("active", on);
    if (on) {
      if (!cc.result) { setStatus(t("status.need_compute"), "err"); }
      setStatus(t("status.node_query_on"));
    } else {
      setStatus(t("status.node_query_off"));
    }
  });

  cc.onQueryNodes((a, b) => { lastQuery = {a, b}; renderQuery(a, b); });

  // 等效电阻
  const resBtn = $("btn-res");
  resBtn.addEventListener("click", () => {
    const on = !cc.resSelectMode;
    cc.setResSelectMode(on);
    resBtn.classList.toggle("active", on);
    if (on) {
      setStatus(t("status.res_on"));
    } else {
      setStatus(t("status.res_off"));
    }
  });

  cc.onResNodes(async (a, b) => {
    revealResults();
    const el = $("result-res");
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    const data = cc.getCircuitData();
    try {
      const resp = await fetch("/api/equiv_resistance", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({
          components: data.components,
          ground_node: data.ground_node,
          node_a: a.id,
          node_b: b.id
        })
      });
      const r = await resp.json();
      if (r.ok) {
        lastEquiv = { node_a: r.node_a, node_b: r.node_b, resistance: r.resistance };
        el.innerHTML = `<div class="query-line">${t("result.terminal_a")}<b>${r.node_a}</b></div>
          <div class="query-line">${t("result.terminal_b")}<b>${r.node_b}</b></div>
          <div class="query-line">${t("result.equiv_res")}<sub>AB</sub> = <span class="big">${fmt(r.resistance)} Ω</span></div>`;
        setStatus(t("status.res_done"), "ok");
        markFresh();
      } else {
        el.innerHTML = `<div class="placeholder">${(r.errors||[t("status.calc_failed")]).map(i18nMsg).join('; ')}</div>`;
        setStatus(t("status.res_failed"), "err");
      }
    } catch (e) {
      el.innerHTML = '<div class="placeholder">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  });

  // 点击画布上的网孔环形箭头 → 反转该网孔电流方向并重算
  cc.onMeshDir((idx) => {
    if (idx < 0 || idx >= meshOrient.length) return;
    meshOrient[idx] = meshOrient[idx] > 0 ? -1 : 1;
    compute();
  });

  // 电路定理
  const thBtn = $("btn-theorem");
  thBtn.addEventListener("click", () => {
    const on = !cc.theoremSelectMode;
    cc.setTheoremSelectMode(on);
    thBtn.classList.toggle("active", on);
    setStatus(on ? t("status.theorem_on") : t("status.theorem_off"));
  });

  // 清空 / AI 回填电路后，三处"选结点"模式的按钮状态要一起复位，
  // 否则模式残留会吞掉画布上的点击，导致元件拖不动
  function resetModeButtons() {
    ["btn-node-mode", "btn-res", "btn-theorem"].forEach(id => {
      const btn = $(id);
      if (btn) btn.classList.remove("active");
    });
  }
  cc.onModesReset(resetModeButtons);

  async function apiPost(url, body) {
    const resp = await fetch(url, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(body)
    });
    return await resp.json();
  }

  cc.onTheoremNodes(async (a, b) => {
    const data = cc.getCircuitData();
    const reqMethod = $("theorem-req-method").value;
    const spKind = $("theorem-sp-kind").value;
    const common = {
      components: data.components,
      ground_node: data.ground_node,
      node_a: a.id,
      node_b: b.id
    };
    const el = $("result-theorem");
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    try {
      const [th, no, sp, sup] = await Promise.all([
        apiPost("/api/thevenin", Object.assign({}, common, { req_method: reqMethod })),
        apiPost("/api/norton", Object.assign({}, common, { req_method: reqMethod })),
        apiPost("/api/series_parallel", Object.assign({}, common, { kind: spKind })),
        apiPost("/api/superposition", {
          components: data.components,
          ground_node: data.ground_node
        })
      ]);
      lastTheorem = {a: a.id, b: b.id, th, no, sp, sup};
      renderTheorem(a.id, b.id, th, no, sp, sup);
      markFresh();
      setStatus(th.ok ? t("status.theorem_ok") : t("status.theorem_fail"), th.ok ? "ok" : "err");
    } catch (e) {
      el.innerHTML = '<div class="placeholder">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  });

  function thHead(text) {
    return '<div class="sub-head" style="margin:10px 0 5px">' + text + '</div>';
  }

  function thRow(k, v, color) {
    const style = color ? ` style="color:${color}"` : "";
    return `<div class="result-row"><span class="k">${k}</span><span class="v"${style}>${v}</span></div>`;
  }

  function rmKey(m) {
    if (m === "series") return "theorem.rm_series";
    if (m === "external") return "theorem.rm_external";
    if (m === "uoc_isc") return "theorem.rm_uocisc";
    return "theorem.rm_auto";
  }

  function errLines(list) {
    return (list || []).map(e => '<div class="err-line">✕ ' + i18nMsg(e) + '</div>').join("");
  }

  function warnLines(list) {
    const seen = [];
    for (const w of (list || [])) {
      const s = i18nMsg(w);
      if (!seen.includes(s)) seen.push(s);
    }
    return seen.map(s => '<div class="warn-line" style="color:#ffce4a;font-size:12px">' + s + '</div>').join("");
  }

  // 戴维南等效：原二端网络 N 与等效电路（Uoc + Req）对照图
  function theveninSvg(th) {
    const uoc = fmt(th.uoc), req = fmt(th.req);
    return `<svg class="thev-svg" viewBox="0 0 320 112" xmlns="http://www.w3.org/2000/svg">
      <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
        <line x1="12" y1="42" x2="36" y2="42"/>
        <rect x="36" y="30" width="64" height="68"/>
        <line x1="12" y1="86" x2="36" y2="86"/>
        <line x1="160" y1="42" x2="180" y2="42"/>
        <rect x="180" y="34" width="44" height="16"/>
        <line x1="224" y1="42" x2="258" y2="42"/>
        <line x1="258" y1="42" x2="258" y2="48"/>
        <circle cx="258" cy="64" r="16"/>
        <line x1="258" y1="80" x2="258" y2="86"/>
        <line x1="258" y1="86" x2="160" y2="86"/>
      </g>
      <g fill="currentColor" font-size="10" font-family="monospace">
        <circle cx="12" cy="42" r="2.6"/><circle cx="12" cy="86" r="2.6"/>
        <circle cx="160" cy="42" r="2.6"/><circle cx="160" cy="86" r="2.6"/>
        <text x="2" y="38">A</text><text x="2" y="82">B</text>
        <text x="146" y="38">A</text><text x="146" y="82">B</text>
        <text x="68" y="64" text-anchor="middle" font-size="13">N</text>
        <text x="202" y="46" text-anchor="middle" font-size="8">Req</text>
        <text x="258" y="67" text-anchor="middle" font-size="8">Uoc</text>
        <text x="276" y="52" font-size="11">+</text>
        <text x="276" y="90" font-size="11">−</text>
        <text x="122" y="68" text-anchor="middle" font-size="14">≡</text>
        <text x="316" y="108" text-anchor="end" font-size="9" opacity=".85">Req=${req}Ω · Uoc=${uoc}V</text>
      </g>
    </svg>`;
  }

  function renderTheorem(a, b, th, no, sp, sup) {
    revealResults();
    const el = $("result-theorem");
    let html = `<div class="query-line">${t("result.terminal_a")}<b>${a}</b>　${t("result.terminal_b")}<b>${b}</b></div>`;

    html += warnLines((th.warnings || []).concat(no.warnings || []));

    html += thHead(t("theorem.thevenin"));
    html += errLines(th.errors);
    if (th.ok) {
      html += '<div class="placeholder" style="color:#7dd3fc;margin:2px 0 4px">' + t("theorem.thevenin_note") + '</div>';
      html += thRow(t("theorem.uoc"), fmt(th.uoc) + " V");
      html += thRow(t("theorem.isc"), fmt(th.isc) + " A");
      html += thRow(t("theorem.req"), fmt(th.req) + " Ω");
      html += '<div class="query-line" style="font-size:11px;color:var(--text-dim)">' + t("theorem.rm_label") + ': ' + t(rmKey(th.method)) + '</div>';

      html += '<div class="thev-compare">';
      html += '<div class="query-line" style="font-size:11px;color:#7dd3fc;margin:2px 0 0">' + t("theorem.compare_head") + '</div>';
      html += theveninSvg(th);
      const vs = th.verify || [];
      if (vs.length) {
        html += '<div class="query-line" style="font-size:10.5px;color:var(--text-dim);margin:2px 0 5px">' + t("theorem.compare_note") + '</div>';
        html += vs.map(v => `<div class="thev-row">
          <div class="thev-rl">R_L = ${fmt(v.rl)} Ω</div>
          <div class="thev-line"><span>${t("theorem.compare_orig")}</span><b>${fmt(v.u_orig)}V · ${fmt(v.i_orig)}A · ${fmt(v.p_orig)}W</b></div>
          <div class="thev-line"><span>${t("theorem.compare_eq")}</span><b>${fmt(v.u_eq)}V · ${fmt(v.i_eq)}A · ${fmt(v.p_eq)}W</b></div>
          <div class="thev-line dim"><span>${t("theorem.compare_diff")}</span><b>ΔU ${fmt(v.u_diff)}V · ΔP ${fmt(v.p_diff)}W</b></div>
        </div>`).join("");
      }
      html += '</div>';
    }

    html += thHead(t("theorem.norton"));
    html += errLines(no.errors);
    if (no.ok) {
      html += '<div class="placeholder" style="color:#7dd3fc;margin:2px 0 4px">' + t("theorem.norton_note") + '</div>';
      html += thRow(t("theorem.isc"), fmt(no.isc) + " A");
      html += thRow(t("theorem.req"), fmt(no.req) + " Ω");
    }

    html += thHead(t("theorem.pmax"));
    if (!th.ok) {
      html += '<div class="placeholder">' + t("status.calc_failed") + '</div>';
    } else if (th.p_max < 0) {
      html += '<div class="placeholder">' + t("theorem.pmax_na") + '</div>';
    } else {
      html += thRow(t("theorem.pmax_val"), fmt(th.p_max) + " W", "#ffce4a");
      if ((th.rl_samples || []).length) {
        html += '<div class="query-line" style="font-size:11px;color:#7dd3fc;margin:6px 0 2px">' + t("theorem.rl_table") + '</div>';
        html += th.rl_samples.map(s =>
          `<div class="result-row"><span class="k">R_L = ${fmt(s.rl)} Ω</span><span class="v">P_L = ${fmt(s.power)} W</span></div>`
        ).join("");
      }
    }

    html += thHead(t("theorem.sp"));
    html += errLines(sp.errors);
    if (sp.ok) {
      const v = sp.kind === "R" ? fmt(sp.value) + " Ω" : storageText(sp.value, sp.kind);
      html += thRow(sp.kind + "_eq", v, "#ffce4a");
    }
    if ((sp.steps || []).length) {
      html += '<div class="query-line" style="font-size:11px;color:#7dd3fc;margin:6px 0 2px">' + t("theorem.steps") + '</div>';
      html += sp.steps.map(s => '<div class="query-line" style="font-size:11px">' + s + '</div>').join("");
    }

    html += thHead(t("theorem.superpos"));
    html += '<div class="warn-line" style="color:#ff5b6e">' + t("theorem.power_note") + '</div>';
    html += errLines(sup.errors);
    if (sup.ok) {
      for (const term of sup.terms) {
        const parts = sup.component_ids.map(cid => dispId(cid) + "=" + fmt((term.currents || {})[cid] || 0) + "A");
        html += `<div class="query-line" style="font-size:11px">${dispId(term.source_id)} (${term.source_type}): ${parts.join("  ")}</div>`;
      }
      html += '<div class="query-line" style="font-size:11px;color:#7dd3fc;margin:6px 0 2px">' + t("theorem.sum") + '</div>';
      html += '<div class="result-row"><span class="k">' + t("col.name") + '</span><span class="v">I / U</span></div>';
      html += sup.component_ids.map(cid =>
        `<div class="result-row"><span class="k">${cid}</span><span class="v">${fmt(sup.total_currents[cid] || 0)} A · ${fmt(sup.total_voltages[cid] || 0)} V</span></div>`
      ).join("");
    }

    el.innerHTML = html;
  }

  // ── 交流稳态（相量分析） ──
  function acSources() {
    return cc.components.filter(c => c.type === "V" || c.type === "I");
  }

  function refreshAcSources() {
    const box = $("ac-src-list");
    if (!box) return;
    const list = acSources();
    if (!list.length) {
      box.innerHTML = '<div class="placeholder" style="padding:2px 0">' + t("ac.no_src") + '</div>';
      return;
    }
    const prev = {};
    box.querySelectorAll("input[data-src]").forEach(el => { prev[el.dataset.src] = el.value; });
    box.innerHTML = list.map(c => {
      const ph = (prev[c.id] !== undefined) ? prev[c.id] : (Number(c.phase) || 0);
      const unit = c.type === "V" ? "V" : "A";
      return '<div class="ac-src-row">' +
        '<span class="ac-src-id">' + dispId(c.id) + '</span>' +
        '<span class="ac-src-amp">' + c.value + ' ' + unit + '</span>' +
        '<input type="number" step="15" data-src="' + c.id + '" value="' + ph + '" title="' + t("ac.phase") + '">' +
        '<span class="ac-deg">°</span></div>';
    }).join("");
    box.querySelectorAll("input[data-src]").forEach(el => {
      el.addEventListener("change", () => {
        const c = cc.components.find(x => x.id === el.dataset.src);
        if (!c) return;
        const v = Number(el.value);
        c.phase = isFinite(v) ? v : 0;
      });
    });
  }

  function acNature(n) {
    if (n === "inductive") return t("ac.ind");
    if (n === "capacitive") return t("ac.cap");
    return t("ac.res");
  }

  function acRow(k, v) {
    return '<div class="result-row"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>';
  }

  function fmtPh(x, unit) {
    if (!x || x.mag == null) return "—";
    return fmt(x.mag) + unit + '∠' + fmt(x.phase) + '°　' + t("ac.rms") + ' ' + fmt(x.rms) + unit;
  }

  function renderAc(r) {
    const el = $("result-ac");
    if (!el) return;
    let html = warnLines(r.warnings || []);
    if (!r.ok) {
      html += errLines(r.errors);
      el.innerHTML = html;
      return;
    }
    html += '<div class="query-line" style="font-size:11px">' + t("ac.freq") + ' <b>' + fmt(r.freq) +
      '</b> Hz　ω = ' + fmt(r.omega) + ' rad/s</div>';
    const tm = r.total || {};
    html += '<div class="ac-sum">' +
      acRow(t("ac.p"), fmt(tm.P) + ' W') +
      acRow(t("ac.q"), fmt(tm.Q) + ' var') +
      acRow(t("ac.s"), fmt(tm.S) + ' VA') +
      acRow(t("ac.pf"), tm.pf == null ? '—' : fmt(tm.pf)) +
      acRow(t("ac.nature"), acNature(tm.nature)) + '</div>';

    html += '<div class="query-line ac-ph" style="font-size:10.5px;margin:6px 0 2px">' + t("ac.comp_head") + '</div>';
    for (const c of (r.components || [])) {
      const v = c.voltage || {}, i = c.current || {}, p = c.power || {};
      html += '<div class="ac-item">' +
        '<div class="ac-name">' + dispId(c.id) + '<span class="ac-type">' + c.type + '</span></div>' +
        '<div class="ac-line">' + t("ac.u") + ' ' + fmtPh(v, 'V') + '</div>' +
        '<div class="ac-line">' + t("ac.i") + ' ' + fmtPh(i, 'A') + '</div>' +
        '<div class="ac-line dim">P ' + fmt(p.P) + ' W · Q ' + fmt(p.Q) + ' var · S ' + fmt(p.S) + ' VA' +
        (p.pf != null ? ' · ' + t("ac.pf") + ' ' + fmt(p.pf) : '') + '</div>' +
        '</div>';
    }

    html += '<div class="query-line ac-ph" style="font-size:10.5px;margin:8px 0 2px">' + t("ac.node_head") + '</div>';
    for (const n of (r.node_voltages || [])) {
      html += acRow(n.node, fmtPh(n.voltage, 'V'));
    }
    html += '<div class="hint-line">' + t("ac.peak_hint") + '</div>';
    el.innerHTML = html;
  }

  async function runAc() {
    revealResults();
    const data = cc.getCircuitData();
    const el = $("result-ac");
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    const freq = Number($("ac-freq").value);
    showResultEmpty(false);
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    try {
      const r = await apiPost("/api/ac", {
        components: data.components,
        ground_node: data.ground_node,
        freq: freq
      });
      renderAc(r);
      setStatus(r.ok ? t("status.ac_ok") : t("status.ac_fail"), r.ok ? "ok" : "err");
    } catch (e) {
      el.innerHTML = '<div class="err-line">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  }

  // ── 一阶暂态（三要素法） ──
  function transStorages() {
    return cc.components.filter(c => c.type === "C" || c.type === "L");
  }

  function transInitHint() {
    const sel = $("trans-comp");
    const box = $("trans-initial");
    if (!sel || !box) return;
    const c = transStorages().find(x => x.id === sel.value);
    const sym = (c && c.type === "L") ? "i_L(0+) / A" : "u_C(0+) / V";
    box.placeholder = t("tr.initial") + " · " + sym;
  }

  function refreshTransOptions() {
    const sel = $("trans-comp");
    if (!sel) return;
    const prev = sel.value;
    const list = transStorages();
    if (!list.length) {
      sel.innerHTML = '<option value="">' + t("tr.none") + '</option>';
      sel.disabled = true;
    } else {
      sel.disabled = false;
      sel.innerHTML = list.map(c =>
        '<option value="' + c.id + '">' + dispId(c.id) + ' (' + c.type + ' ' + storageText(c.value, c.type) + ')</option>'
      ).join("");
      if (list.some(c => c.id === prev)) sel.value = prev;
    }
    transInitHint();
    refreshTransGenOptions();
    refreshSoOptions();
    refreshPhOptions();
  }

  function fmtTime(sec) {
    if (sec == null || !isFinite(sec)) return "—";
    const a = Math.abs(sec);
    if (a >= 1) return fmt(sec) + " s";
    if (a >= 1e-3) return fmt(sec * 1e3) + " ms";
    if (a >= 1e-6) return fmt(sec * 1e6) + " µs";
    return sec.toExponential(3) + " s";
  }

  function trRow(k, v) {
    return '<div class="result-row"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>';
  }

  function trChart(r) {
    const s = r.samples || [];
    const tEnd = r.t_end;
    if (s.length < 2 || !tEnd) return "";
    const W = 480, H = 210, L = 56, R = 12, T = 14, B = 28;
    let yMin = Infinity, yMax = -Infinity;
    for (const p of s) {
      if (p.y < yMin) yMin = p.y;
      if (p.y > yMax) yMax = p.y;
    }
    if (!isFinite(yMin) || !isFinite(yMax)) return "";
    if (Math.abs(yMax - yMin) < 1e-12) { yMin -= 1; yMax += 1; }
    const pad = (yMax - yMin) * 0.15;
    yMin -= pad; yMax += pad;
    const X = t => L + (W - L - R) * Math.min(1, Math.max(0, t / tEnd));
    const Y = y => T + (H - T - B) * (1 - (y - yMin) / (yMax - yMin));
    let g = '<svg class="tr-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
    for (let k = 0; k <= 2; k++) {
      const yv = yMin + (yMax - yMin) * k / 2;
      const py = Y(yv).toFixed(1);
      g += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" class="tr-grid"/>';
      g += '<text x="' + (L - 6) + '" y="' + (Y(yv) + 3.5).toFixed(1) + '" class="tr-ax" text-anchor="end">' + fmt(yv) + '</text>';
    }
    for (const k of [1, 3, 5]) {
      if (k * r.tau > tEnd * 1.0001) continue;
      const px = X(k * r.tau).toFixed(1);
      g += '<line x1="' + px + '" y1="' + T + '" x2="' + px + '" y2="' + (H - B) + '" class="tr-grid dim"/>';
      if (k !== 5) g += '<text x="' + px + '" y="' + (H - B + 14) + '" class="tr-ax" text-anchor="middle">' + k + 'τ</text>';
    }
    const yInf = Math.min(H - B, Math.max(T, Y(r.f_inf)));
    g += '<line x1="' + L + '" y1="' + yInf.toFixed(1) + '" x2="' + (W - R) + '" y2="' + yInf.toFixed(1) + '" class="tr-asym"/>';
    const pts = s.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ');
    g += '<polyline points="' + pts + '" class="tr-curve"/>';
    for (const kp of (r.key_points || [])) {
      g += '<circle cx="' + X(kp.t).toFixed(1) + '" cy="' + Y(kp.y).toFixed(1) + '" r="2.6" class="tr-dot"/>';
    }
    g += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="tr-axis"/>';
    g += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" class="tr-axis"/>';
    g += '<text x="' + (W - R) + '" y="' + (H - B + 14) + '" class="tr-ax" text-anchor="end">' + fmtTime(tEnd) + '</text>';
    g += '<text x="' + L + '" y="' + (H - B + 14) + '" class="tr-ax" text-anchor="middle">0</text>';
    g += '</svg>';
    return g;
  }

  function renderTransient(r) {
    const el = $("result-transient");
    if (!el) return;
    let html = warnLines(r.warnings || []);
    if (!r.ok) {
      html += errLines(r.errors);
      el.innerHTML = html;
      return;
    }
    const u = r.unit, sym = r.symbol;
    const otherSym = r.storage_type === 'C' ? 'i_C(0+)' : 'u_L(0+)';
    html += '<div class="query-line" style="font-size:11px">' + dispId(r.storage_id) +
      ' (' + r.storage_type + ' ' + storageText(r.storage_value, r.storage_type) + ')</div>';
    html += '<div class="tr-sum">' +
      trRow(t("tr.req"), fmt(r.r_eq) + ' Ω') +
      trRow(t("tr.tau"), fmtTime(r.tau)) +
      trRow(t("tr.f0"), fmt(r.f0) + ' ' + u) +
      trRow(t("tr.finf"), fmt(r.f_inf) + ' ' + u) +
      (r.other0 == null ? '' : trRow(t("tr.other") + ' ' + otherSym, fmt(r.other0) + ' ' + r.other_unit)) +
      '</div>';
    const diff = r.f_inf - r.f0;
    const expr = Math.abs(diff) < 1e-12
      ? sym + '(t) = ' + fmt(r.f_inf) + ' ' + u
      : sym + '(t) = ' + fmt(r.f_inf) + (diff > 0 ? ' − ' : ' + ') +
        fmt(Math.abs(diff)) + '·e^(−t/' + fmtTime(r.tau) + ') ' + u;
    html += '<div class="tr-eq">' + expr + '</div>';
    html += '<div class="query-line tr-ph" style="font-size:10.5px;margin:8px 0 3px">' + t("tr.curve") + '</div>';
    html += '<div class="tr-chart-wrap">' + trChart(r) + '</div>';
    html += '<div class="query-line tr-ph" style="font-size:10.5px;margin:6px 0 2px">' + t("tr.kp") + '</div>';
    html += '<div class="tr-kp-head"><span>k</span><span>' + t("tr.t") + '</span><span>' + sym + '</span></div>';
    for (const kp of (r.key_points || [])) {
      html += '<div class="tr-kp"><span>' + fmt(kp.k) + 'τ</span><span>' + fmtTime(kp.t) + '</span><span>' + fmt(kp.y) + ' ' + u + '</span></div>';
    }
    html += '<div class="hint-line">' + t("tr.hint") + '</div>';
    el.innerHTML = html;
  }

  async function runTransient() {
    revealResults();
    const data = cc.getCircuitData();
    const el = $("result-transient");
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    const sel = $("trans-comp");
    if (sel && sel.disabled) {
      el.innerHTML = '<div class="err-line">✕ ' + t("tr.none") + '</div>';
      setStatus(t("status.transient_fail"), "err");
      return;
    }
    showResultEmpty(false);
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    try {
      const r = await apiPost("/api/transient", {
        components: data.components,
        ground_node: data.ground_node,
        storage_id: sel ? sel.value : null,
        initial: Number($("trans-initial").value),
        points: Number($("trans-points").value)
      });
      renderTransient(r);
      setStatus(r.ok ? t("status.transient_ok") : t("status.transient_fail"), r.ok ? "ok" : "err");
    } catch (e) {
      el.innerHTML = '<div class="err-line">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  }

  // ── 二阶动态电路 ──
  let lastSoRes = null;
  let lastSoKey = null;

  function soNum(v, dflt) {
    const n = Number(v);
    return isFinite(n) ? n : dflt;
  }

  function soStorages() {
    return cc.components.filter(c => c.type === "C" || c.type === "L");
  }

  function soParam(k, v) {
    return '<div class="so-param"><span>' + k + '</span><b>' + v + '</b></div>';
  }

  function readSoInitial() {
    const out = {};
    const box = $("so-initial-list");
    if (!box) return out;
    box.querySelectorAll("input[data-id]").forEach(inp => {
      const n = Number(inp.value);
      if (isFinite(n)) out[inp.getAttribute("data-id")] = n;
    });
    return out;
  }

  function refreshSoOptions() {
    const src = $("so-source");
    if (src) {
      const prev = src.value;
      const list = cc.components.filter(c => c.type === "V" || c.type === "I");
      src.innerHTML = list.length
        ? list.map(c => '<option value="' + c.id + '">' + dispId(c.id) + ' (' + c.type + ')</option>').join("")
        : '<option value="">' + t("so.no_source") + '</option>';
      if (list.some(c => c.id === prev)) src.value = prev;
    }
    const box = $("so-initial-list");
    if (!box) return;
    const prevVals = {};
    box.querySelectorAll("input[data-id]").forEach(inp => {
      prevVals[inp.getAttribute("data-id")] = inp.value;
    });
    const list = soStorages();
    box.innerHTML = list.length ? list.map(c => {
      const isC = c.type === "C";
      const sym = isC ? "u_C(0+) / V" : "i_L(0+) / A";
      const v = prevVals[c.id] != null ? prevVals[c.id] : "0";
      return '<div class="so-init-row"><span>' + dispId(c.id) + ' · ' + sym + '</span>' +
        '<input class="scan-input so-init-in" data-id="' + c.id + '" value="' + v + '"></div>';
    }).join("") : '<div class="hint-line">' + t("so.no_storage") + '</div>';
  }

  function renderDampingBadge(type, zeta) {
    const el = $("so-badge");
    if (!el) return;
    const map = {
      overdamped: ["overdamped", "so.damping.overdamped"],
      critical: ["critical", "so.damping.critical"],
      underdamped: ["underdamped", "so.damping.underdamped"],
      undamped: ["undamped", "so.damping.undamped"],
    };
    const m = map[type];
    if (!m) { el.className = "so-badge"; el.innerHTML = ""; return; }
    el.className = "so-badge " + m[0];
    const zv = (zeta == null) ? "" : " ζ=" + fmt(zeta);
    el.innerHTML = "<i></i><span>" + t(m[1]) + zv + "</span>";
  }

  function drawSecondOrderCurve(res, key) {
    const list = res.series || [];
    const s = list.find(x => x.key === key) || list[0];
    const ts = res.t || [];
    if (!s || ts.length < 2) return "";
    const vs = (s.values || []).map(v => (v == null ? 0 : v));
    const W = 480, H = 230, L = 58, R = 14, T = 16, B = 34;
    const tEnd = ts[ts.length - 1] || 1;
    let yMin = Infinity, yMax = -Infinity;
    for (const v of vs) { if (v < yMin) yMin = v; if (v > yMax) yMax = v; }
    if (!isFinite(yMin) || !isFinite(yMax)) return "";
    if (Math.abs(yMax - yMin) < 1e-12) { yMin -= 1; yMax += 1; }
    const pad = (yMax - yMin) * 0.15;
    yMin -= pad; yMax += pad;
    const X = tt => L + (W - L - R) * Math.min(1, Math.max(0, tt / tEnd));
    const Y = y => T + (H - T - B) * (1 - (y - yMin) / (yMax - yMin));
    let g = '<svg class="so-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
    for (let k = 0; k <= 4; k++) {
      const yv = yMin + (yMax - yMin) * k / 4;
      const py = Y(yv).toFixed(1);
      g += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" class="so-chart-grid"/>';
      g += '<text x="' + (L - 6) + '" y="' + (Y(yv) + 3.5).toFixed(1) + '" class="so-chart-ax" text-anchor="end">' + fmt(yv) + '</text>';
    }
    const idx = list.indexOf(s);
    const steady = (res.steady || [])[idx];
    if (steady != null) {
      const py = Y(steady).toFixed(1);
      g += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" class="so-chart-steady"/>';
      g += '<text x="' + (W - R - 2) + '" y="' + (Y(steady) - 4).toFixed(1) + '" class="so-chart-ax" text-anchor="end">∞ ' + fmt(steady) + '</text>';
    }
    const env = res.envelope;
    if (env && env.decay != null && env.decay > 0 && (env.curves || []).indexOf(s.key) >= 0) {
      const base = steady != null ? steady : 0;
      const amp = Math.abs(vs[0] - base) || Math.abs(vs[0]) || 1;
      const stride = Math.max(1, Math.floor(ts.length / 120));
      const up = [], dn = [];
      for (let i = 0; i < ts.length; i += stride) {
        const e = amp * Math.exp(-env.decay * ts[i]);
        up.push(X(ts[i]).toFixed(1) + ',' + Y(base + e).toFixed(1));
        dn.push(X(ts[i]).toFixed(1) + ',' + Y(base - e).toFixed(1));
      }
      g += '<polyline points="' + up.join(' ') + '" class="so-chart-env"/>';
      g += '<polyline points="' + dn.join(' ') + '" class="so-chart-env"/>';
    }
    const stride = Math.max(1, Math.floor(vs.length / 800));
    const pts = [];
    for (let i = 0; i < vs.length; i += stride) pts.push(X(ts[i]).toFixed(1) + ',' + Y(vs[i]).toFixed(1));
    g += '<polyline points="' + pts.join(' ') + '" class="so-chart-curve"/>';
    for (const kp of (res.key_points || [])) {
      const val = kp.values ? kp.values[s.key] : null;
      if (val == null) continue;
      g += '<circle cx="' + X(kp.t).toFixed(1) + '" cy="' + Y(val).toFixed(1) + '" r="2.8" class="so-chart-dot"/>';
    }
    g += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="so-chart-axis"/>';
    g += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" class="so-chart-axis"/>';
    g += '<text x="' + (W - R) + '" y="' + (H - B + 15) + '" class="so-chart-ax" text-anchor="end">' + fmtTime(tEnd) + '</text>';
    g += '<text x="' + L + '" y="' + (H - B + 15) + '" class="so-chart-ax" text-anchor="middle">0</text>';
    g += '<text x="' + (L - 6) + '" y="' + (T + 10) + '" class="so-chart-ax" text-anchor="end">' + (s.label || s.key) + ' / ' + s.unit + '</text>';
    g += '</svg>';
    return g;
  }

  function renderSecondOrderPanel(res) {
    const el = $("result-second-order");
    const sum = $("so-summary");
    if (!el) return;
    if (!res.ok) {
      renderDampingBadge(null, null);
      if (sum) sum.innerHTML = '<span class="err-line">' + t("so.fail") + '</span>';
      el.innerHTML = warnLines(res.warnings || res.warnings) + errLines(res.errors);
      return;
    }
    const d = res.damping || {};
    renderDampingBadge(d.type, d.zeta);
    if (sum) {
      sum.innerHTML = '<b>' + t("so.order") + ' ' + res.order + '</b>' +
        ' · α=' + fmt(d.alpha) + ' · ω₀=' + fmt(d.omega0) +
        ' · ζ=' + (d.zeta == null ? "—" : fmt(d.zeta));
    }
    let html = warnLines(res.warnings || []);
    html += '<div class="so-param-grid">' +
      soParam("α", fmt(d.alpha)) +
      soParam("ω₀", fmt(d.omega0)) +
      soParam("ωd", fmt(d.omega_d)) +
      soParam(t("so.zeta"), d.zeta == null ? "—" : fmt(d.zeta)) +
      '</div>';
    const list = res.series || [];
    if (list.length) {
      html += '<div class="scan-row"><select id="so-var" class="method-select">' +
        list.map(s => '<option value="' + s.key + '">' + (s.label || s.key) + ' / ' + s.unit + '</option>').join("") +
        '</select></div>';
      html += '<div class="so-chart-wrap" id="so-chart-wrap">' + drawSecondOrderCurve(res, list[0].key) + '</div>';
    }
    const exp = res.expression || {};
    const expKeys = Object.keys(exp).filter(k => k !== "note");
    if (expKeys.length) {
      html += '<div class="so-ph">' + t("so.expression") + '</div>';
      for (const k of expKeys) html += '<div class="so-eq">' + exp[k] + '</div>';
      if (exp.note) html += '<div class="hint-line">' + exp.note + '</div>';
    }
    html += '<div class="so-ph">' + t("so.key_points") + '</div>';
    html += '<div class="tr-kp-head"><span>t</span><span>' + t("so.value") + '</span></div>';
    for (const kp of (res.key_points || [])) {
      const vals = Object.keys(kp.values || {}).map(k => k + "=" + fmt(kp.values[k])).join("  ");
      html += '<div class="tr-kp"><span>' + fmtTime(kp.t) + '</span><span>' + vals + '</span></div>';
    }
    el.innerHTML = html;
    lastSoRes = res;
    lastSoKey = list.length ? list[0].key : null;
    const sel = $("so-var");
    if (sel) sel.addEventListener("change", () => {
      lastSoKey = sel.value;
      const wrap = $("so-chart-wrap");
      if (wrap) wrap.innerHTML = drawSecondOrderCurve(res, sel.value);
    });
    const wrap = $("so-chart-wrap");
    if (wrap) wrap.addEventListener("click", () => openSoFullscreen(wrap.innerHTML, t("so.title")));
  }

  async function runSecondOrder() {
    revealResults();
    const data = cc.getCircuitData();
    const el = $("result-second-order");
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    if (!soStorages().length) {
      if (el) el.innerHTML = '<div class="err-line">✕ ' + t("so.no_storage") + '</div>';
      setStatus(t("so.no_storage"), "err");
      return;
    }
    showResultEmpty(false);
    if (el) el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    const mode = $("so-drive") ? $("so-drive").value : "none";
    const src = $("so-source") ? $("so-source").value : "";
    const body = {
      components: data.components,
      ground_node: data.ground_node,
      initial: readSoInitial(),
      t_end: soNum($("so-tend") && $("so-tend").value, null),
      points: soNum($("so-points") && $("so-points").value, 241) || 241,
      drive: mode === "none" ? null : { type: mode, id: src, value: 1.0 },
    };
    try {
      const r = await apiPost("/api/second_order", body);
      renderSecondOrderPanel(r);
      setStatus(r.ok ? t("so.ok") : t("so.fail"), r.ok ? "ok" : "err");
    } catch (e) {
      if (el) el.innerHTML = '<div class="err-line">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  }

  // ── 相量法 / 功率 ──
  let lastPhBundle = null;

  function phNodes() {
    const data = cc.getCircuitData();
    const set = new Set();
    for (const c of (data.components || [])) {
      if (c.node1 != null) set.add(c.node1);
      if (c.node2 != null) set.add(c.node2);
      if (c.node3 != null) set.add(c.node3);
    }
    if (data.ground_node) set.delete(data.ground_node);
    return Array.from(set).sort();
  }

  function refreshPhOptions() {
    const data = cc.getCircuitData();
    const nodes = phNodes();
    const a = $("ph-node-a"), b = $("ph-node-b");
    const gnd = data.ground_node || "gnd";
    const opts = nodes.map(n => '<option value="' + n + '">' + n + '</option>').join("");
    if (a) {
      const p = a.value;
      a.innerHTML = opts;
      if (nodes.indexOf(p) >= 0) a.value = p;
    }
    if (b) {
      b.innerHTML = '<option value="' + gnd + '">' + gnd + '</option>' + opts;
      b.value = gnd;
    }
    const load = $("ph-load");
    if (load) {
      const prev = load.value;
      const list = (data.components || []).filter(c => c.type !== "GND" && c.type !== "OC");
      load.innerHTML = list.map(c => '<option value="' + c.id + '">' + dispId(c.id) + ' (' + c.type + ')</option>').join("");
      if (list.some(c => c.id === prev)) load.value = prev;
    }
  }

  function drawPhasorDiagram(vectors) {
    const W = 400, H = 400, cx = 200, cy = 200, rad = 150;
    const maxMag = Math.max(1e-9, ...vectors.map(v => Math.abs(v.mag)));
    const raw = maxMag / 3;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    let step = p;
    for (const m of [1, 2, 5, 10]) { if (p * m >= raw) { step = p * m; break; } }
    const gridMax = step * Math.max(1, Math.ceil(maxMag / step));
    const scale = rad / gridMax;
    let g = '<svg class="ph-svg" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet">';
    for (let k = 1; k <= 4; k++) {
      g += '<circle cx="200" cy="200" r="' + (rad * k / 4).toFixed(1) + '" class="ph-grid" fill="none"/>';
    }
    g += '<line x1="40" y1="200" x2="360" y2="200" class="ph-axis"/>';
    g += '<line x1="200" y1="40" x2="200" y2="360" class="ph-axis"/>';
    g += '<text x="362" y="204" class="ph-ax">Re</text>';
    g += '<text x="204" y="38" class="ph-ax">Im</text>';
    for (let k = 1; k <= 2; k++) {
      const val = gridMax * k / 2;
      g += '<text x="' + (200 + rad * k / 2 + 3) + '" y="214" class="ph-ax">' + fmt(val) + '</text>';
      g += '<text x="204" y="' + (200 - rad * k / 2 + 3) + '" class="ph-ax">' + fmt(val) + '</text>';
    }
    for (const v of vectors) {
      const deg = v.phase || 0;
      const th = deg * Math.PI / 180;
      const r = Math.abs(v.mag) * scale;
      const x = cx + r * Math.cos(th);
      const y = cy - r * Math.sin(th);
      const cls = v.kind === "I" ? "ph-vec-I" : "ph-vec-U";
      const color = v.kind === "I" ? "#F2A93B" : "#5B9CF8";
      g += '<line x1="200" y1="200" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" class="' + cls + '"/>';
      const ux = Math.cos(th), uy = -Math.sin(th);
      const px = -uy, py = ux;
      const tipx = x + ux * 7, tipy = y + uy * 7;
      const bx = x - ux * 2, by = y - uy * 2;
      g += '<polygon points="' + tipx.toFixed(1) + ',' + tipy.toFixed(1) + ' ' +
        (bx + px * 4).toFixed(1) + ',' + (by + py * 4).toFixed(1) + ' ' +
        (bx - px * 4).toFixed(1) + ',' + (by - py * 4).toFixed(1) + '" fill="' + color + '"/>';
      if (Math.abs(deg) > 0.05) {
        g += '<path d="M 228 200 A 28 28 0 ' + (Math.abs(deg) > 180 ? 1 : 0) + ' ' + (deg > 0 ? 0 : 1) + ' ' +
          (200 + 28 * Math.cos(th)).toFixed(1) + ' ' + (200 - 28 * Math.sin(th)).toFixed(1) + '" class="ph-arc"/>';
        g += '<text x="' + (200 + 34 * Math.cos(th / 2)).toFixed(1) + '" y="' + (200 - 34 * Math.sin(th / 2) - 3).toFixed(1) + '" class="ph-ax">φ=' + fmt(deg) + '°</text>';
      }
      g += '<text x="' + (x + ux * 10).toFixed(1) + '" y="' + (y + uy * 10).toFixed(1) + '" class="ph-label">' +
        v.label + '=' + fmt(Math.abs(v.mag)) + '∠' + fmt(deg) + '°</text>';
    }
    g += '</svg>';
    return g;
  }

  function drawTriangle(kind, a, b, c, phi) {
    const W = 320, H = 240, ox = 50, oy = 190;
    const maxV = Math.max(1e-12, Math.abs(a), Math.abs(b), Math.abs(c));
    const sc = 200 / maxV;
    const ax = ox + Math.abs(a) * sc;
    const by = oy - Math.abs(b) * sc * (b < 0 ? -1 : 1);
    let g = '<svg class="ph-svg" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid meet">';
    g += '<line x1="' + ox + '" y1="' + oy + '" x2="' + ax.toFixed(1) + '" y2="' + oy + '" class="ph-tri-R"/>';
    g += '<line x1="' + ax.toFixed(1) + '" y1="' + oy + '" x2="' + ax.toFixed(1) + '" y2="' + by.toFixed(1) + '" class="ph-tri-X' + (b < 0 ? ' cap' : '') + '"/>';
    g += '<line x1="' + ox + '" y1="' + oy + '" x2="' + ax.toFixed(1) + '" y2="' + by.toFixed(1) + '" class="ph-vec-Z"/>';
    g += '<polyline points="' + (ax - 8).toFixed(1) + ',' + oy + ' ' + (ax - 8).toFixed(1) + ',' + (oy - 8) + ' ' + ax.toFixed(1) + ',' + (oy - 8) + '" class="ph-grid" fill="none"/>';
    g += '<text x="' + ((ox + ax) / 2).toFixed(1) + '" y="' + (oy + 16) + '" class="ph-label" text-anchor="middle">' + (kind === "Z" ? "R" : "P") + '=' + fmt(Math.abs(a)) + '</text>';
    g += '<text x="' + (ax + 5).toFixed(1) + '" y="' + ((oy + by) / 2).toFixed(1) + '" class="ph-label">' + (kind === "Z" ? "X" : "Q") + '=' + fmt(Math.abs(b)) + '</text>';
    g += '<text x="' + ((ox + ax) / 2 + 8).toFixed(1) + '" y="' + ((oy + by) / 2 - 6).toFixed(1) + '" class="ph-label">' + (kind === "Z" ? "|Z|" : "S") + '=' + fmt(Math.abs(c)) + '</text>';
    if (phi != null) {
      const ph = Math.min(Math.PI / 2, Math.abs(phi) * Math.PI / 180);
      g += '<path d="M ' + (ox + 30) + ' ' + oy + ' A 30 30 0 0 ' + (b > 0 ? 0 : 1) + ' ' +
        (ox + 30 * Math.cos(ph)).toFixed(1) + ' ' + (oy - 30 * Math.sin(ph)).toFixed(1) + '" class="ph-arc"/>';
      g += '<text x="' + (ox + 36) + '" y="' + (oy - 10) + '" class="ph-ax">φ=' + fmt(phi) + '°</text>';
    }
    g += '</svg>';
    return g;
  }

  function renderPfCorrection(pc) {
    if (!pc || !pc.ok) return "";
    const pf1 = (pc.pf1 == null ? 0 : pc.pf1);
    const pf2 = (pc.after && pc.after.pf2 != null) ? pc.after.pf2 : pf1;
    const bar = (v, cls) => '<div class="ph-bar"><span class="ph-bar-track"><span class="ph-bar-fill ' + cls + '" style="width:' +
      Math.max(0, Math.min(100, v * 100)).toFixed(1) + '%"></span></span><b>' + fmt(v) + '</b></div>';
    let html = '<div class="ph-sec">' + t("ph.pf_correction") + '</div>';
    html += '<div class="ph-kv"><span>' + t("ph.target_pf") + '</span><b>' + fmt(pc.target_pf) + '</b></div>';
    html += '<div class="ph-kv"><span>' + t("ph.before") + '</span><b>' + fmt(pf1) + '</b></div>';
    html += bar(pf1, "before");
    if (pc.C > 0) {
      html += '<div class="ph-kv"><span>' + t("ph.after") + '</span><b>' + fmt(pf2) + '</b></div>';
      html += bar(pf2, "");
      html += '<div class="ph-kv"><span>' + t("ph.capacitor") + ' C</span><b>' + fmt(pc.C) + ' F</b></div>';
      html += '<div class="ph-kv"><span>' + t("ph.qc") + '</span><b>' + fmt(pc.Qc) + ' var</b></div>';
    }
    if (pc.note && pc.note.key) html += '<div class="hint-line">' + i18nMsg(pc.note) + '</div>';
    return html;
  }

  function renderPhasorPanel(b) {
    const el = $("result-phasor");
    if (!el) return;
    const z = b.z, p = b.p, m = b.m, ac = b.ac;
    let html = "";
    if (z && z.warnings) html += warnLines(z.warnings);
    const vectors = [];
    if (ac && ac.ok) {
      for (const c of (ac.components || [])) {
        if (c.type === "R" || c.type === "L" || c.type === "C") {
          if (c.voltage && c.voltage.mag != null) vectors.push({ label: "U(" + dispId(c.id) + ")", mag: c.voltage.mag, phase: c.voltage.phase, kind: "U" });
          if (c.current && c.current.mag != null) vectors.push({ label: "I(" + dispId(c.id) + ")", mag: c.current.mag, phase: c.current.phase, kind: "I" });
        }
      }
    }
    if (vectors.length) {
      html += '<div class="ph-sec">' + t("ph.phasor_diagram") + '</div>';
      html += '<div class="ph-fig-wrap" id="ph-ph-vec">' + drawPhasorDiagram(vectors) + '</div>';
      html += '<div class="ph-legend"><span><i style="background:#5B9CF8"></i>' + t("ph.voltage") + '</span><span><i style="background:#F2A93B"></i>' + t("ph.current") + '</span></div>';
    }
    if (z && z.ok) {
      html += '<div class="ph-sec">' + t("ph.impedance") + ' / ' + t("ph.admittance") + '</div>';
      html += '<div class="ph-kv"><span>R</span><b>' + fmt(z.Z.R) + ' Ω</b></div>';
      html += '<div class="ph-kv"><span>X</span><b>' + fmt(z.Z.X) + ' Ω</b></div>';
      html += '<div class="ph-kv"><span>|Z|</span><b>' + fmt(z.Z.mag) + ' Ω ∠' + fmt(z.Z.phase) + '°</b></div>';
      html += '<div class="ph-kv"><span>G</span><b>' + fmt(z.Y.G) + ' S</b></div>';
      html += '<div class="ph-kv"><span>B</span><b>' + fmt(z.Y.B) + ' S</b></div>';
      html += '<div class="ph-fig-wrap" id="ph-tri-z">' + drawTriangle("Z", z.Z.R, z.Z.X, z.Z.mag, z.Z.phase) + '</div>';
    } else if (z && z.errors) {
      html += errLines(z.errors);
    }
    if (p && p.ok) {
      html += '<div class="ph-sec">' + t("ph.power_triangle") + '</div>';
      html += '<div class="ph-kv"><span>P</span><b>' + fmt(p.P) + ' W</b></div>';
      html += '<div class="ph-kv"><span>Q</span><b>' + fmt(p.Q) + ' var</b></div>';
      html += '<div class="ph-kv"><span>S</span><b>' + fmt(p.S) + ' VA</b></div>';
      html += '<div class="ph-kv"><span>pf</span><b>' + fmt(p.pf) + ' (' + t("ph.nature." + (p.nature || "resistive")) + ')</b></div>';
      html += '<div class="ph-fig-wrap" id="ph-tri-p">' + drawTriangle("S", p.P, p.Q, p.S, p.pf_angle) + '</div>';
      if (p.pf_correction) html += renderPfCorrection(p.pf_correction);
    } else if (p && p.errors) {
      html += errLines(p.errors);
    }
    if (m && m.ok) {
      html += '<div class="ph-sec">' + t("ph.max_power") + '</div>';
      html += '<div class="ph-kv"><span>Uoc(rms)</span><b>' + fmt(m.U_oc.rms) + ' V</b></div>';
      html += '<div class="ph-kv"><span>Zi</span><b>' + fmt(m.Z_i.R) + ' + j' + fmt(m.Z_i.X) + ' Ω</b></div>';
      if (m.conj_match) {
        html += '<div class="ph-kv"><span>' + t("ph.conjugate_match") + '</span><b>ZL=' + fmt(m.conj_match.RL) + ' + j' + fmt(m.conj_match.XL) + ' Ω</b></div>';
        html += '<div class="ph-kv"><span>Pmax</span><b>' + fmt(m.conj_match.P_max) + ' W</b></div>';
      }
      if (m.mod_match) html += '<div class="ph-kv"><span>' + t("ph.mod_match") + '</span><b>RL=' + fmt(m.mod_match.RL) + ' Ω, P=' + fmt(m.mod_match.P) + ' W</b></div>';
    }
    el.innerHTML = html;
    lastPhBundle = b;
    for (const id of ["ph-ph-vec", "ph-tri-z", "ph-tri-p"]) {
      const wrap = $(id);
      if (wrap) wrap.addEventListener("click", () => openSoFullscreen(wrap.innerHTML, t("ph.title")));
    }
  }

  async function runPhasor() {
    revealResults();
    const data = cc.getCircuitData();
    const el = $("result-phasor");
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    showResultEmpty(false);
    if (el) el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    const freq = soNum($("ph-freq") && $("ph-freq").value, 50) || 50;
    const a = $("ph-node-a") ? $("ph-node-a").value : null;
    const b = $("ph-node-b") ? $("ph-node-b").value : data.ground_node;
    const loadId = $("ph-load") ? $("ph-load").value : null;
    const targetPf = soNum($("ph-target-pf") && $("ph-target-pf").value, 0.95) || 0.95;
    const base = { components: data.components, ground_node: data.ground_node, freq };
    try {
      const [zr, pr, mr, ar] = await Promise.all([
        apiPost("/api/ac_impedance", Object.assign({}, base, { node_a: a, node_b: b })),
        apiPost("/api/ac_power", Object.assign({}, base, { target_pf: targetPf })),
        loadId ? apiPost("/api/ac_max_power", Object.assign({}, base, { comp_id: loadId })) : Promise.resolve({ ok: false, errors: [] }),
        apiPost("/api/ac", base),
      ]);
      renderPhasorPanel({ z: zr, p: pr, m: mr, ac: ar, freq, nodeA: a, nodeB: b });
      setStatus((zr.ok || pr.ok) ? t("ph.ok") : t("ph.fail"), (zr.ok || pr.ok) ? "ok" : "err");
    } catch (e) {
      if (el) el.innerHTML = '<div class="err-line">' + t("status.network_error") + "</div>";
      setStatus(t("status.network_error"), "err");
    }
  }

  // ── 全屏看图 / 卡片折叠 ──
  function openSoFullscreen(svgHtml, title) {
    let fs = $("so-fs");
    if (!fs) {
      fs = document.createElement("div");
      fs.id = "so-fs";
      fs.className = "so-fs";
      fs.innerHTML = '<div class="so-fs-inner"><button type="button" class="so-fs-close">✕</button><div class="so-fs-body"></div></div>';
      document.body.appendChild(fs);
      fs.addEventListener("click", (e) => {
        if (e.target === fs || (e.target.classList && e.target.classList.contains("so-fs-close"))) closeSoFullscreen();
      });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSoFullscreen(); });
    }
    const body = fs.querySelector(".so-fs-body");
    if (body) body.innerHTML = svgHtml;
    fs.classList.add("show");
  }

  function closeSoFullscreen() {
    const fs = $("so-fs");
    if (fs) fs.classList.remove("show");
  }

  function bindSoFolders() {
    const pairs = [["so-card", "so-fold"], ["ph-card", "ph-fold"]];
    for (const [cardId, foldId] of pairs) {
      const card = $(cardId), btn = $(foldId);
      if (!card || !btn) continue;
      btn.addEventListener("click", () => {
        const collapsed = card.classList.toggle("collapsed");
        btn.classList.toggle("collapsed", collapsed);
      });
    }
  }

  // ── 通用暂态（后向欧拉） ──
  let lastTrg = null;
  const trgHidden = new Set();
  const TRG_COLORS = ["#22d3ee", "#ffce4a", "#a78bfa", "#34d399", "#f472b6",
    "#fb923c", "#60a5fa", "#e879f9", "#facc15", "#4ade80", "#f87171", "#38bdf8"];

  function trgColor(i) { return TRG_COLORS[i % TRG_COLORS.length]; }

  function refreshTransGenOptions() {
    const initBox = $("trg-initial-list");
    const obsBox = $("trg-obs-list");
    if (!initBox || !obsBox) return;
    const prevInit = {};
    initBox.querySelectorAll("input[data-cid]").forEach(inp => {
      prevInit[inp.getAttribute("data-cid")] = inp.value;
    });
    const storages = transStorages();
    if (!storages.length) {
      initBox.innerHTML = '<div class="placeholder" style="font-size:11px">' + t("trg.no_storage") + '</div>';
    } else {
      initBox.innerHTML = storages.map(c => {
        const sym = c.type === "L" ? "i_L(0+) / A" : "u_C(0+) / V";
        const v = prevInit[c.id] != null ? prevInit[c.id] : "0";
        return '<label class="trg-init-row"><span>' + dispId(c.id) + ' <em>' + sym + '</em></span>'
          + '<input data-cid="' + c.id + '" class="scan-input trg-init-in" value="' + v + '"></label>';
      }).join("");
    }

    const prevObs = new Set();
    obsBox.querySelectorAll("input[data-obs]").forEach(inp => {
      if (inp.checked) prevObs.add(inp.getAttribute("data-obs"));
    });
    const items = [];
    const nodes = new Set();
    const gnd = (cc.getCircuitData() || {}).ground_node;
    for (const c of cc.components) {
      if (c.type === "GND") continue;
      if (c.node1 != null) nodes.add(c.node1);
      if (c.node2 != null) nodes.add(c.node2);
    }
    nodes.delete(gnd);
    for (const nd of [...nodes].sort()) {
      items.push({ key: "node_voltage:" + nd, kind: "node_voltage", id: nd, label: "u(" + nd + ")", unit: "V" });
    }
    for (const c of cc.components) {
      if (c.type === "GND") continue;
      items.push({ key: "comp_current:" + c.id, kind: "comp_current", id: c.id, label: "i(" + dispId(c.id) + ")", unit: "A" });
      items.push({ key: "comp_voltage:" + c.id, kind: "comp_voltage", id: c.id, label: "u(" + dispId(c.id) + ")", unit: "V" });
    }
    if (!items.length) {
      obsBox.innerHTML = '<div class="placeholder" style="font-size:11px">' + t("trg.no_obs") + '</div>';
      return;
    }
    obsBox.innerHTML = items.map(it => {
      const on = prevObs.size ? prevObs.has(it.key) : true;
      return '<label class="trg-obs"><input type="checkbox" data-obs="' + it.key
        + '" data-kind="' + it.kind + '" data-id="' + it.id + '"' + (on ? " checked" : "")
        + '><span>' + it.label + '</span><em>' + it.unit + '</em></label>';
    }).join("");
  }

  function trgRange(values) {
    let mn = Infinity, mx = -Infinity;
    for (const v of values) { if (v < mn) mn = v; if (v > mx) mx = v; }
    if (!isFinite(mn) || !isFinite(mx)) return null;
    if (Math.abs(mx - mn) < 1e-12) { mn -= 1; mx += 1; }
    const p = (mx - mn) * 0.15;
    return { min: mn - p, max: mx + p };
  }

  function trgChart(r) {
    const ts = r.t || [];
    const all = r.series || [];
    if (ts.length < 2 || !all.length) return "";
    const W = 520, H = 240, L = 58, R = 58, T = 14, B = 28;
    const tEnd = ts[ts.length - 1];
    const tStart = ts[0];
    const span = (tEnd - tStart) || 1;
    const gV = [], gA = [];
    for (const s of all) { (s.unit === "A" ? gA : gV).push(s); }
    const rv = gV.length ? trgRange(gV.reduce((acc, s) => acc.concat(s.values), [])) : null;
    const ra = gA.length ? trgRange(gA.reduce((acc, s) => acc.concat(s.values), [])) : null;
    const dual = !!rv && !!ra;
    const solo = rv || ra;
    const X = t => L + (W - L - R) * Math.min(1, Math.max(0, (t - tStart) / span));
    const yOf = range => v => T + (H - T - B) * (1 - (v - range.min) / (range.max - range.min));
    const Yv = rv ? yOf(rv) : null;
    const Ya = ra ? yOf(ra) : null;
    let g = '<svg class="tr-chart trg-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
    if (!dual && solo) {
      g += '<text x="' + L + '" y="' + (T - 3) + '" class="tr-ax" text-anchor="middle">'
        + (gV.length ? "u (V)" : "i (A)") + '</text>';
    }
    for (let k = 0; k <= 4; k++) {
      const py = (T + (H - T - B) * k / 4).toFixed(1);
      g += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" class="tr-grid"/>';
    }
    for (let k = 0; k <= 4; k++) {
      const frac = 1 - k / 4;
      const py = (T + (H - T - B) * k / 4 + 3.5).toFixed(1);
      if (dual) {
        g += '<text x="' + (L - 6) + '" y="' + py + '" class="tr-ax" text-anchor="end">' + fmt(rv.min + (rv.max - rv.min) * frac) + '</text>';
        g += '<text x="' + (W - R + 6) + '" y="' + py + '" class="tr-ax" text-anchor="start">' + fmt(ra.min + (ra.max - ra.min) * frac) + '</text>';
      } else if (solo) {
        g += '<text x="' + (L - 6) + '" y="' + py + '" class="tr-ax" text-anchor="end">' + fmt(solo.min + (solo.max - solo.min) * frac) + '</text>';
      }
    }
    all.forEach((s, i) => {
      if (trgHidden.has(s.key)) return;
      const Y = dual ? (s.unit === "A" ? Ya : Yv) : (solo ? yOf(solo) : null);
      if (!Y) return;
      const pts = [];
      for (let j = 0; j < ts.length; j++) {
        pts.push(X(ts[j]).toFixed(1) + "," + Y(s.values[j]).toFixed(1));
      }
      g += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + trgColor(i)
        + '" stroke-width="1.8" stroke-linejoin="round"/>';
    });
    g += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="tr-axis"/>';
    g += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" class="tr-axis"/>';
    g += '<text x="' + L + '" y="' + (H - B + 14) + '" class="tr-ax" text-anchor="middle">' + (tStart === 0 ? "0" : fmtTime(tStart)) + '</text>';
    g += '<text x="' + (W - R) + '" y="' + (H - B + 14) + '" class="tr-ax" text-anchor="end">' + fmtTime(tEnd) + '</text>';
    g += '</svg>';
    return g;
  }

  function trgLegend(r) {
    return '<div class="trg-legend">' + (r.series || []).map((s, i) => {
      const on = !trgHidden.has(s.key);
      return '<button type="button" class="trg-leg' + (on ? "" : " off") + '" data-key="' + s.key + '">'
        + '<i style="background:' + trgColor(i) + '"></i><span>' + s.label + '</span><em>' + s.unit + '</em></button>';
    }).join("") + '</div>';
  }

  function trgTable(r) {
    const ts = r.t || [], all = r.series || [];
    if (ts.length < 2 || !all.length) return "";
    const idxs = [0, Math.round((ts.length - 1) * 0.25), Math.round((ts.length - 1) * 0.5),
      Math.round((ts.length - 1) * 0.75), ts.length - 1];
    let h = '<div class="trg-tbl-wrap"><table class="trg-tbl"><thead><tr><th>t</th>';
    for (const i of idxs) h += '<th>' + fmtTime(ts[i]) + '</th>';
    h += '</tr></thead><tbody>';
    for (const s of all) {
      h += '<tr><td class="trg-tbl-name">' + s.label + ' <em>' + s.unit + '</em></td>';
      for (const i of idxs) h += '<td>' + fmt(s.values[i]) + '</td>';
      h += '</tr>';
    }
    h += '</tbody></table></div>';
    return h;
  }

  function renderTrgChartOnly() {
    if (!lastTrg) return;
    const cb = $("trg-chart-box");
    if (cb) cb.innerHTML = trgChart(lastTrg);
    const lb = $("trg-legend-box");
    if (lb) lb.innerHTML = trgLegend(lastTrg);
  }

  function renderTransientGen(r) {
    lastTrg = r;
    trgHidden.clear();
    const el = $("result-transient-gen");
    if (!el) return;
    let html = warnLines(r.warnings || []);
    if (!r.ok) {
      html += errLines(r.errors || []);
      el.innerHTML = html;
      return;
    }
    html += '<div class="tr-sum">'
      + trRow(t("trg.points_v"), String(r.points || (r.t || []).length))
      + trRow(t("trg.step_v"), fmtTime(r.step))
      + '</div>';
    html += '<div id="trg-legend-box">' + trgLegend(r) + '</div>';
    html += '<div class="tr-chart-wrap trg-chart-wrap">'
      + '<button type="button" class="trg-zoom-btn" id="trg-zoom-open" title="' + t("trg.zoom") + '">⤢</button>'
      + '<div id="trg-chart-box">' + trgChart(r) + '</div></div>';
    if ((r.series || []).length > 12) {
      html += '<div class="hint-line" style="color:#ffce4a">' + t("trg.hint.many_curves") + '</div>';
    }
    if ((r.warnings || []).some(w => w && w.key === "err.trg.large_step")) {
      html += '<div class="hint-line" style="color:#ffce4a">' + t("trg.hint.large_step") + '</div>';
    }
    html += '<details class="trg-table-box"><summary>' + t("trg.table") + '</summary>' + trgTable(r) + '</details>';
    html += '<div class="hint-line">' + t("trg.hint.first_order") + '</div>';
    el.innerHTML = html;
    const lb = $("trg-legend-box");
    if (lb) lb.addEventListener("click", ev => {
      const b = ev.target.closest(".trg-leg");
      if (!b) return;
      const k = b.getAttribute("data-key");
      if (trgHidden.has(k)) trgHidden.delete(k); else trgHidden.add(k);
      renderTrgChartOnly();
    });
    const zb = $("trg-zoom-open");
    if (zb) zb.addEventListener("click", openTrgZoom);
  }

  // ── 通用暂态：放大弹窗 ──
  const TRG_BIG = { W: 1200, H: 520, L: 78, R: 78, T: 28, B: 48 };
  let trgZoomState = null;

  function trgBigRanges(r) {
    const gV = [], gA = [];
    for (const s of (r.series || [])) { (s.unit === "A" ? gA : gV).push(s); }
    const cat = arr => arr.reduce((acc, s) => acc.concat(s.values || []), []);
    const rv = gV.length ? trgRange(cat(gV)) : null;
    const ra = gA.length ? trgRange(cat(gA)) : null;
    return { gV: gV, gA: gA, rv: rv, ra: ra, dual: !!rv && !!ra, solo: rv || ra };
  }

  function trgChartBig(r) {
    const W = TRG_BIG.W, H = TRG_BIG.H, L = TRG_BIG.L, R = TRG_BIG.R, T = TRG_BIG.T, B = TRG_BIG.B;
    const ts = r.t || [];
    const all = r.series || [];
    if (ts.length < 2 || !all.length) return "";
    const tEnd = ts[ts.length - 1];
    const tStart = ts[0];
    const span = (tEnd - tStart) || 1;
    const rr = trgBigRanges(r);
    const gV = rr.gV, rv = rr.rv, ra = rr.ra, dual = rr.dual, solo = rr.solo;
    const X = x => L + (W - L - R) * Math.min(1, Math.max(0, (x - tStart) / span));
    const yOf = range => v => T + (H - T - B) * (1 - (v - range.min) / (range.max - range.min));
    const Yv = rv ? yOf(rv) : null;
    const Ya = ra ? yOf(ra) : null;
    let g = '<svg id="trg-zoom-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
    for (let k = 0; k <= 5; k++) {
      const py = (T + (H - T - B) * k / 5).toFixed(1);
      g += '<line x1="' + L + '" y1="' + py + '" x2="' + (W - R) + '" y2="' + py + '" class="tr-grid"/>';
    }
    for (let k = 0; k <= 5; k++) {
      const frac = 1 - k / 5;
      const py = (T + (H - T - B) * k / 5 + 4).toFixed(1);
      if (dual) {
        g += '<text x="' + (L - 8) + '" y="' + py + '" class="tr-ax" text-anchor="end" font-size="12">' + fmt(rv.min + (rv.max - rv.min) * frac) + '</text>';
        g += '<text x="' + (W - R + 8) + '" y="' + py + '" class="tr-ax" text-anchor="start" font-size="12">' + fmt(ra.min + (ra.max - ra.min) * frac) + '</text>';
      } else if (solo) {
        g += '<text x="' + (L - 8) + '" y="' + py + '" class="tr-ax" text-anchor="end" font-size="12">' + fmt(solo.min + (solo.max - solo.min) * frac) + '</text>';
      }
    }
    if (dual) {
      g += '<text x="' + L + '" y="' + (T - 9) + '" class="tr-ax" text-anchor="middle" font-size="12">u (V)</text>';
      g += '<text x="' + (W - R) + '" y="' + (T - 9) + '" class="tr-ax" text-anchor="middle" font-size="12">i (A)</text>';
    } else if (solo) {
      g += '<text x="' + L + '" y="' + (T - 9) + '" class="tr-ax" text-anchor="middle" font-size="12">' + (gV.length ? "u (V)" : "i (A)") + '</text>';
    }
    all.forEach((s, i) => {
      if (trgHidden.has(s.key)) return;
      const Y = dual ? (s.unit === "A" ? Ya : Yv) : (solo ? yOf(solo) : null);
      if (!Y) return;
      const pts = [];
      for (let j = 0; j < ts.length; j++) {
        const vv = s.values[j];
        if (vv == null || !isFinite(vv)) continue;
        pts.push(X(ts[j]).toFixed(1) + "," + Y(vv).toFixed(1));
      }
      if (pts.length < 2) return;
      g += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + trgColor(i) + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    g += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="tr-axis"/>';
    g += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" class="tr-axis"/>';
    for (let k = 0; k <= 5; k++) {
      const tx = (L + (W - L - R) * k / 5).toFixed(1);
      g += '<text x="' + tx + '" y="' + (H - B + 20) + '" class="tr-ax" text-anchor="middle" font-size="12">' + fmt(tStart + span * k / 5) + '</text>';
    }
    g += '<text x="' + (W - R) + '" y="' + (H - B + 40) + '" class="tr-ax" text-anchor="end" font-size="12">t / s</text>';
    g += '<line id="trg-zoom-vline" x1="0" y1="' + T + '" x2="0" y2="' + (H - B) + '" stroke="#a5e4ff" stroke-width="1.2" stroke-dasharray="4 3" style="display:none"/>';
    all.forEach((s, i) => {
      g += '<circle id="trg-zoom-dot-' + i + '" r="4.5" fill="' + trgColor(i) + '" stroke="#04101e" stroke-width="1.5" style="display:none"/>';
    });
    g += '</svg>';
    return g;
  }

  function hideTrgZoomTip() {
    const tip = $("trg-zoom-tip");
    if (tip) tip.style.display = "none";
    const vline = $("trg-zoom-vline");
    if (vline) vline.style.display = "none";
    const r = lastTrg;
    if (r) (r.series || []).forEach((s, i) => {
      const dot = $("trg-zoom-dot-" + i);
      if (dot) dot.style.display = "none";
    });
  }

  function onTrgZoomMove(ev) {
    const st = trgZoomState;
    if (!st) return;
    const svg = ev.currentTarget;
    const ctm = svg.getScreenCTM ? svg.getScreenCTM() : null;
    if (!ctm) return;
    const p = svg.createSVGPoint();
    p.x = ev.clientX; p.y = ev.clientY;
    const loc = p.matrixTransform(ctm.inverse());
    if (loc.x < st.L || loc.x > st.W - st.R || loc.y < st.T || loc.y > st.H - st.B) { hideTrgZoomTip(); return; }
    const t = Math.min(st.tEnd, Math.max(st.tStart, st.tStart + (loc.x - st.L) / (st.W - st.L - st.R) * st.span));
    const ts = st.ts;
    let lo = 0, hi = ts.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ts[mid] < t) lo = mid + 1; else hi = mid; }
    if (lo > 0 && Math.abs(ts[lo - 1] - t) < Math.abs(ts[lo] - t)) lo--;
    const idx = lo;
    const x = st.X(ts[idx]);
    const vline = $("trg-zoom-vline");
    if (vline) { vline.setAttribute("x1", x); vline.setAttribute("x2", x); vline.style.display = ""; }
    const all = st.r.series || [];
    const rows = [];
    all.forEach((s, i) => {
      const dot = $("trg-zoom-dot-" + i);
      const hidden = trgHidden.has(s.key);
      const Y = st.dual ? (s.unit === "A" ? st.Ya : st.Yv) : (st.solo ? st.yOf(st.solo) : null);
      const v = (s.values || [])[idx];
      if (!hidden && dot && Y && v != null && isFinite(v)) {
        dot.setAttribute("cx", x); dot.setAttribute("cy", Y(v));
        dot.style.display = "";
        rows.push({ i: i, label: s.label || s.key, unit: s.unit || "", v: v });
      } else if (dot) {
        dot.style.display = "none";
      }
    });
    const tip = $("trg-zoom-tip");
    if (!tip) return;
    let h = '<div class="trg-tip-t">t = ' + fmtTime(ts[idx]) + '</div>';
    for (const row of rows) {
      h += '<div class="trg-tip-row"><i style="background:' + trgColor(row.i) + '"></i><span>'
        + row.label + '</span><b>' + fmt(row.v) + ' ' + row.unit + '</b></div>';
    }
    tip.innerHTML = h;
    tip.style.display = "block";
    const vw = window.innerWidth, vh = window.innerHeight;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = ev.clientX + 16, top = ev.clientY + 16;
    if (left + tw > vw - 8) left = ev.clientX - tw - 16;
    if (top + th > vh - 8) top = ev.clientY - th - 16;
    if (left < 8) left = 8;
    if (top < 8) top = 8;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }

  function renderTrgZoom() {
    const r = lastTrg;
    const box = $("trg-zoom-chart");
    if (!r || !box) return;
    const lb = $("trg-zoom-legend");
    if (lb) {
      lb.innerHTML = trgLegend(r);
      if (!lb._trgBound) {
        lb._trgBound = true;
        lb.addEventListener("click", ev => {
          const b = ev.target.closest(".trg-leg");
          if (!b) return;
          const k = b.getAttribute("data-key");
          if (trgHidden.has(k)) trgHidden.delete(k); else trgHidden.add(k);
          renderTrgZoom();
          renderTrgChartOnly();
        });
      }
    }
    box.innerHTML = trgChartBig(r);
    const svg = $("trg-zoom-svg");
    if (!svg) return;
    const ts = r.t || [];
    const tEnd = ts[ts.length - 1];
    const tStart = ts[0];
    const span = (tEnd - tStart) || 1;
    const W = TRG_BIG.W, H = TRG_BIG.H, L = TRG_BIG.L, R = TRG_BIG.R, T = TRG_BIG.T, B = TRG_BIG.B;
    const rr = trgBigRanges(r);
    const X = x => L + (W - L - R) * Math.min(1, Math.max(0, (x - tStart) / span));
    const yOf = range => v => T + (H - T - B) * (1 - (v - range.min) / (range.max - range.min));
    trgZoomState = { r: r, ts: ts, tStart: tStart, tEnd: tEnd, span: span, W: W, H: H, L: L, R: R, T: T, B: B,
      rv: rr.rv, ra: rr.ra, dual: rr.dual, solo: rr.solo, X: X, yOf: yOf,
      Yv: rr.rv ? yOf(rr.rv) : null, Ya: rr.ra ? yOf(rr.ra) : null };
    svg.addEventListener("mousemove", onTrgZoomMove);
    svg.addEventListener("mouseleave", hideTrgZoomTip);
  }

  function openTrgZoom() {
    if (!lastTrg) return;
    const ov = $("trg-zoom-overlay");
    if (!ov) return;
    const btn = $("trg-zoom-close");
    if (btn) btn.onclick = closeTrgZoom;
    ov.onclick = ev => { if (ev.target === ov) closeTrgZoom(); };
    if (!ov._trgEsc) {
      ov._trgEsc = true;
      document.addEventListener("keydown", ev => {
        if (ev.key === "Escape" && ov.style.display !== "none") closeTrgZoom();
      });
    }
    ov.style.display = "flex";
    trgZoomCircuitShot();
    renderTrgZoom();
    renderTrgFitList();
  }

  function closeTrgZoom() {
    const ov = $("trg-zoom-overlay");
    if (ov) ov.style.display = "none";
    hideTrgZoomTip();
  }

  // ── 放大弹窗：左侧电路快照 ──
  function trgZoomCircuitShot() {
    const src = $("circuit-canvas");
    const box = $("trg-zoom-circuit");
    if (!box) return;
    if (!src || !src.width || !src.height) { box.innerHTML = ""; return; }
    const maxW = 560;
    const k = Math.min(1, maxW / src.width);
    const w = Math.max(1, Math.round(src.width * k));
    const h = Math.max(1, Math.round(src.height * k));
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    tmp.getContext("2d").drawImage(src, 0, 0, w, h);
    let url = "";
    try { url = tmp.toDataURL("image/png"); } catch (e) { url = ""; }
    box.innerHTML = url ? '<img alt="" src="' + url + '">' : "";
  }

  // ── 放大弹窗：曲线拟合（一阶指数优先，残差大回退多项式） ──
  function _trgEsc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, ch => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function _trgTexEsc(s) {
    return String(s == null ? "" : s).replace(/[\\{}$&#%_^~]/g, ch => "\\" + ch);
  }
  function _trgNum(v, n) {
    n = n || 3;
    if (!isFinite(v)) return "0";
    if (v === 0) return "0";
    const a = Math.abs(v);
    if (a >= 1e-3 && a < 1e4) {
      let s = v.toPrecision(n);
      if (s.indexOf("e") >= 0) s = v.toFixed(Math.max(0, n - 1 - Math.floor(Math.log10(a))));
      s = s.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
      return s === "-0" ? "0" : s;
    }
    const ex = Math.floor(Math.log10(a));
    const mant = v / Math.pow(10, ex);
    const ms = _trgNum(mant, n).replace(/^-/, "");
    return (v < 0 ? "-" : "") + ms + "\\times 10^{" + ex + "}";
  }
  function _trgRms(ys, pred) {
    let s = 0;
    for (let k = 0; k < ys.length; k++) { const d = pred(k) - ys[k]; s += d * d; }
    return Math.sqrt(s / ys.length);
  }
  function _trgSolve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-14) return null;
      if (piv !== col) { const t = M[piv]; M[piv] = M[col]; M[col] = t; }
      const d = M[col][col];
      for (let c2 = col; c2 <= n; c2++) M[col][c2] /= d;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        if (!f) continue;
        for (let c2 = col; c2 <= n; c2++) M[r][c2] -= f * M[col][c2];
      }
    }
    return M.map(row => row[n]);
  }
  function _trgPolyfitY(u, ys, deg) {
    const n = deg + 1;
    if (u.length < n + 1) return null;
    const A = [], b = new Array(n).fill(0);
    for (let i = 0; i < n; i++) A.push(new Array(n).fill(0));
    for (let k = 0; k < u.length; k++) {
      const pw = [1];
      for (let p = 1; p < 2 * n - 1; p++) pw[p] = pw[p - 1] * u[k];
      for (let i = 0; i < n; i++) {
        b[i] += pw[i] * ys[k];
        for (let j = 0; j < n; j++) A[i][j] += pw[i + j];
      }
    }
    return _trgSolve(A, b);
  }
  function _trgExpFitAt(ts, ys, B, amp0, span) {
    const n = ts.length;
    const t0 = ts[0];
    const zs = ys.map(v => v - B);
    let sgn = 0, absmax = 0;
    for (const z of zs) if (Math.abs(z) > absmax) { absmax = Math.abs(z); sgn = Math.sign(z); }
    if (!absmax || !sgn) return null;
    const tol = absmax * 1e-6;
    const soft = absmax * 0.15;
    // 用相对时间 x=t-t0 做对数线性回归，避免 t0 较大时 exp(截距) 数值爆炸
    const xs = [], ls = [];
    for (let k = 0; k < n; k++) {
      const z = zs[k];
      if (Math.abs(z) <= tol) continue;
      if (z * sgn <= 0) {
        // 尾部残留/轻微过冲造成的反号点按噪声跳过；明显反号说明不是单指数
        if (Math.abs(z) <= soft) continue;
        return null;
      }
      xs.push(ts[k] - t0); ls.push(Math.log(Math.abs(z)));
    }
    if (xs.length < 3) return null;
    const m = xs.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let k = 0; k < m; k++) { sx += xs[k]; sy += ls[k]; sxx += xs[k] * xs[k]; sxy += xs[k] * ls[k]; }
    const den = m * sxx - sx * sx;
    if (Math.abs(den) < 1e-18) return null;
    const slope = (m * sxy - sx * sy) / den;
    const inter = (sy - slope * sx) / m;
    if (!(slope < 0) || !isFinite(slope)) return null;
    const tau = -1 / slope;
    if (!isFinite(tau) || tau <= 0 || tau > 5 * span) return null;
    const A = sgn * Math.exp(inter);
    if (!isFinite(A) || Math.abs(A) > 5 * amp0) return null;
    // 有效点必须覆盖足够长的时间段，避免只用尾部一小段外推出病态 A/τ
    if (xs[xs.length - 1] - xs[0] < 0.3 * span) return null;
    const rms = _trgRms(ys, k => A * Math.exp(-(ts[k] - t0) / tau) + B);
    return { A: A, tau: tau, B: B, rms: rms, t0: t0 };
  }
  function _trgExpFit(ts, ys) {
    const n = ts.length;
    if (n < 4) return null;
    let ymin = Infinity, ymax = -Infinity;
    for (let k = 0; k < n; k++) {
      const v = ys[k];
      if (v < ymin) ymin = v;
      if (v > ymax) ymax = v;
    }
    const amp0 = ymax - ymin;
    if (!(amp0 > 0)) return null;
    const tail = Math.max(2, Math.round(n * 0.15));
    let bt = 0;
    for (let k = n - tail; k < n; k++) bt += ys[k];
    bt /= tail;
    // 尾均值可能因衰减未结束而偏高；在 [最小值-10%幅值, 尾均值+10%幅值] 内搜索稳态 B，取残差最小
    const span = (ts[n - 1] - ts[0]) || 1;
    const lo = ymin - 0.1 * amp0, hi = bt + 0.1 * amp0;
    const NB = 40;
    let best = null;
    for (let i = 0; i <= NB; i++) {
      const B = lo + (hi - lo) * i / NB;
      const r = _trgExpFitAt(ts, ys, B, amp0, span);
      if (r && (!best || r.rms < best.rms)) best = r;
    }
    // 显式补一个 B=0 候选：纯放电/充电曲线常精确收敛到 0，网格未必命中
    if (lo <= 0 && hi >= 0) {
      const r0 = _trgExpFitAt(ts, ys, 0, amp0, span);
      if (r0 && (!best || r0.rms < best.rms)) best = r0;
    }
    return best;
  }
  function _trgFitSeries(ts, ys) {
    const T = [], Y = [];
    for (let k = 0; k < ts.length; k++) {
      const v = ys[k];
      if (v == null || !isFinite(v) || !isFinite(ts[k])) continue;
      T.push(ts[k]); Y.push(v);
    }
    if (T.length < 4) return { ok: false };
    const ampRaw = Math.max.apply(null, Y) - Math.min.apply(null, Y);
    const amp = ampRaw > 0 ? ampRaw : (Math.abs(Y[0]) || 1);
    const e = _trgExpFit(T, Y);
    if (e && e.rms / amp <= 0.08) {
      return { ok: true, type: "exp", A: e.A, tau: e.tau, B: e.B, t0: e.t0, norm: e.rms / amp };
    }
    const tEnd = T[T.length - 1];
    const tStart = T[0];
    const span = (tEnd - tStart) || 1;
    const u = T.map(t => (t - tStart) / span);
    let best = null;
    for (const deg of [3, 4, 5]) {
      if (T.length < deg + 3) continue;
      const c = _trgPolyfitY(u, Y, deg);
      if (!c) continue;
      const rms = _trgRms(Y, k => { let s = 0, p = 1; for (let j = 0; j < c.length; j++) { s += c[j] * p; p *= u[k]; } return s; });
      if (!best || rms < best.rms) best = { c: c, deg: deg, rms: rms };
    }
    if (best) return { ok: true, type: "poly", coeffs: best.c, deg: best.deg, tEnd: tEnd, tStart: tStart, span: span, norm: best.rms / amp };
    if (e) return { ok: true, type: "exp", A: e.A, tau: e.tau, B: e.B, t0: e.t0, norm: e.rms / amp };
    return { ok: false };
  }
  function _trgFitLatex(f, s) {
    const name = "\\text{" + _trgTexEsc(s.label || s.key) + "}";
    const unit = s.unit === "A" ? "\\,\\mathrm{A}" : (s.unit === "V" ? "\\,\\mathrm{V}" : "");
    if (f.type === "exp") {
      const a = f.A, B = f.B;
      const t0 = (f.t0 == null) ? 0 : f.t0;
      const earg = Math.abs(t0) > 1e-12
        ? "-\\frac{t - (" + _trgNum(t0) + ")}{" + _trgNum(f.tau) + "}"
        : "-\\frac{t}{" + _trgNum(f.tau) + "}";
      let rhs = (a < 0 ? "-" : "") + _trgNum(Math.abs(a)) + "\\,\\mathrm{e}^{" + earg + "}";
      if (Math.abs(B) > 1e-12 * (Math.abs(a) || 1)) {
        rhs += (B < 0 ? " - " : " + ") + _trgNum(Math.abs(B));
      }
      return name + "(t) = " + rhs + unit;
    }
    let rhs = "";
    for (let k = 0; k < f.coeffs.length; k++) {
      const c = f.coeffs[k];
      if (!isFinite(c) || Math.abs(c) < 1e-12) continue;
      let term;
      if (k === 0) term = _trgNum(Math.abs(c));
      else if (k === 1) term = _trgNum(Math.abs(c)) + "\\,u";
      else term = _trgNum(Math.abs(c)) + "\\,u^{" + k + "}";
      if (!rhs) rhs = (c < 0 ? "-" : "") + term;
      else rhs += (c < 0 ? " - " : " + ") + term;
    }
    if (!rhs) rhs = "0";
    const uexpr = Math.abs(f.tStart) > 1e-12
      ? "\\frac{t - (" + _trgNum(f.tStart) + ")}{" + _trgNum(f.span) + "}"
      : "\\frac{t}{" + _trgNum(f.span) + "}";
    return name + "(t) = " + rhs + unit + ",\\quad u = " + uexpr;
  }
  function renderTrgFitList() {
    const r = lastTrg;
    const box = $("trg-zoom-fit-list");
    if (!r || !box) return;
    const series = r.series || [];
    if (!series.length) {
      box.innerHTML = '<div class="trg-fit-eq placeholder2">' + _trgEsc(t("trg.fit_empty")) + '</div>';
      return;
    }
    box.innerHTML = series.map((s, i) =>
      '<div class="trg-fit-item" data-i="' + i + '">'
        + '<button type="button" class="trg-fit-head" data-i="' + i + '">'
        + '<i style="background:' + trgColor(i) + '"></i>'
        + '<span class="trg-fit-name">' + _trgEsc(s.label || s.key) + '</span>'
        + '<span class="trg-fit-badge" data-i="' + i + '">' + _trgEsc(t("trg.fit_click")) + '</span>'
        + '</button>'
        + '<div class="trg-fit-eq" id="trg-fit-eq-' + i + '" style="display:none"></div>'
        + '</div>').join("");
    if (!box._trgFitBound) {
      box._trgFitBound = true;
      box.addEventListener("click", ev => {
        const btn = ev.target.closest(".trg-fit-head");
        if (!btn) return;
        expandTrgFit(Number(btn.getAttribute("data-i")));
      });
    }
  }
  function expandTrgFit(i) {
    const r = lastTrg;
    if (!r) return;
    const eq = $("trg-fit-eq-" + i);
    if (!eq) return;
    if (eq.style.display !== "none") { eq.style.display = "none"; return; }
    const s = (r.series || [])[i];
    if (!s) return;
    const cache = (r._trgFit || (r._trgFit = {}));
    let f = cache[s.key];
    if (!f) { f = _trgFitSeries(r.t || [], s.values || []); cache[s.key] = f; }
    const badge = document.querySelector('.trg-fit-badge[data-i="' + i + '"]');
    if (!f || !f.ok) {
      eq.innerHTML = '<span class="placeholder2">' + _trgEsc(t("trg.fit_fail")) + '</span>';
      if (badge) badge.textContent = "—";
    } else {
      eq.innerHTML = "$$" + _trgFitLatex(f, s) + "$$";
      if (badge) badge.textContent = t(f.type === "exp" ? "trg.fit_exp" : "trg.fit_poly");
    }
    eq.style.display = "";
    if (window.MathJax && MathJax.typesetPromise) {
      MathJax.typesetClear && MathJax.typesetClear([eq]);
      MathJax.typesetPromise([eq]).catch(() => {});
    }
  }

  async function applySteadyInitial() {
    const initBox = $("trg-initial-list");
    if (!initBox) return;
    const data = cc.getCircuitData();
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    const tStart = Number(($("trg-tstart") || {}).value);
    const btn = $("trg-init-steady");
    if (btn) btn.disabled = true;
    try {
      const r = await apiPost("/api/transient_init", {
        components: data.components,
        ground_node: data.ground_node,
        t_start: isFinite(tStart) ? tStart : 0
      });
      if (!r || !r.ok) {
        setStatus(i18nMsg((r && r.errors && r.errors[0]) || t("trg.fail")), "err");
        return;
      }
      const init = r.initial || {};
      initBox.querySelectorAll("input[data-cid]").forEach(inp => {
        const cid = inp.getAttribute("data-cid");
        if (init[cid] != null && isFinite(init[cid])) inp.value = fmt(init[cid]);
      });
      setStatus(t("trg.init_ok"), "ok");
    } catch (e) {
      setStatus(t("status.network_error"), "err");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function runTransientGen() {
    revealResults();
    const data = cc.getCircuitData();
    const el = $("result-transient-gen");
    if (!data.components.length) { notifyEmptyCircuit(); return; }
    const tEnd = Number($("trg-tend").value);
    const tStart = Number($("trg-tstart").value);
    const points = Number($("trg-points").value);
    if (!(tEnd > 0)) {
      el.innerHTML = '<div class="err-line">✕ ' + t("trg.err_tend") + '</div>';
      setStatus(t("trg.err_tend"), "err");
      return;
    }
    if (!isFinite(tStart) || !(tStart < tEnd)) {
      el.innerHTML = '<div class="err-line">✕ ' + t("trg.err_tstart") + '</div>';
      setStatus(t("trg.err_tstart"), "err");
      return;
    }
    const initial = {};
    document.querySelectorAll("#trg-initial-list input[data-cid]").forEach(inp => {
      const v = Number(inp.value);
      if (isFinite(v)) initial[inp.getAttribute("data-cid")] = v;
    });
    const observables = [];
    document.querySelectorAll("#trg-obs-list input[data-obs]:checked").forEach(inp => {
      observables.push({ kind: inp.getAttribute("data-kind"), id: inp.getAttribute("data-id") });
    });
    showResultEmpty(false);
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    try {
      const r = await apiPost("/api/transient_gen", {
        components: data.components,
        ground_node: data.ground_node,
        t_end: tEnd,
        t_start: tStart,
        points: points,
        initial: initial,
        observables: observables
      });
      renderTransientGen(r);
      setStatus(r.ok ? t("trg.ok") : t("trg.fail"), r.ok ? "ok" : "err");
    } catch (e) {
      el.innerHTML = '<div class="err-line">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  }

  // ── 可变电阻最大功率 ──
  function fillVarLoadSelect() {
    const sel = $("var-load-select");
    if (!sel) return;
    const prev = sel.value;
    const list = cc.components.filter(c => c.type === "RV" || c.type === "RV0");
    if (!list.length) {
      sel.innerHTML = '<option value="">' + t("theorem.var_none") + '</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = list.map(c =>
      '<option value="' + c.id + '">' + dispId(c.id) + ' (' + t(TYPE_NAME_KEY[c.type]) + ' ' + c.value + 'Ω)</option>'
    ).join("");
    if (list.some(c => c.id === prev)) sel.value = prev;
  }

  function renderVarPmax(r) {
    revealResults();
    const el = $("result-var-pmax");
    if (!el) return;
    if (!r) {
      el.innerHTML = '<div class="placeholder">' + t("results.varp_placeholder") + '</div>';
      return;
    }
    let html = "";
    if (r.load_id) {
      html += `<div class="query-line">${t("theorem.var_label")} <b>${dispId(r.load_id)}</b>　${t("result.terminal_a")}<b>${r.node_a}</b>　${t("result.terminal_b")}<b>${r.node_b}</b></div>`;
    }
    html += warnLines(r.warnings || []);
    html += errLines(r.errors || []);
    if (r.ok) {
      html += thRow(t("theorem.uoc"), fmt(r.uoc) + " V");
      html += thRow(t("theorem.req"), fmt(r.req) + " Ω");
      if (r.p_max < 0) {
        html += '<div class="placeholder">' + t("theorem.pmax_na") + '</div>';
      } else {
        html += thRow(t("theorem.rl_opt"), fmt(r.rl_opt) + " Ω", "#7dd3fc");
        html += thRow(t("theorem.pmax_val"), fmt(r.p_max) + " W", "#ffce4a");
        html += '<div class="placeholder" style="color:#7dd3fc;margin:4px 0">'
          + t("theorem.var_concl").replace("{0}", fmt(r.rl_opt)).replace("{1}", fmt(r.p_max)) + '</div>';
        if ((r.rl_samples || []).length) {
          html += '<div class="query-line" style="font-size:11px;color:#7dd3fc;margin:6px 0 2px">' + t("theorem.rl_table") + '</div>';
          html += r.rl_samples.map(s =>
            `<div class="result-row"><span class="k">R_L = ${fmt(s.rl)} Ω</span><span class="v">P_L = ${fmt(s.power)} W</span></div>`
          ).join("");
        }
      }
    }
    el.innerHTML = html;
  }

  const varPmaxBtn = $("btn-var-pmax");
  if (varPmaxBtn) varPmaxBtn.addEventListener("click", async () => {
    fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
    const sel = $("var-load-select");
    const compId = sel && !sel.disabled ? sel.value : "";
    const el = $("result-var-pmax");
    if (!compId) {
      el.innerHTML = '<div class="placeholder">' + t("err.var_unspecified") + '</div>';
      setStatus(t("err.var_unspecified"), "err");
      return;
    }
    el.innerHTML = '<div class="placeholder">' + t("status.computing") + '</div>';
    try {
      const data = cc.getCircuitData();
      const r = await apiPost("/api/max_power_load", {
        components: data.components,
        ground_node: data.ground_node,
        comp_id: compId,
        req_method: $("theorem-req-method").value
      });
      lastVarPmax = r;
      renderVarPmax(r);
      markFresh();
      setStatus(r.ok ? t("status.theorem_ok") : t("status.theorem_fail"), r.ok ? "ok" : "err");
    } catch (e) {
      el.innerHTML = '<div class="placeholder">' + t("status.network_error") + '</div>';
      setStatus(t("status.network_error"), "err");
    }
  });

  function updateStorageNote() {
    const el = $("storage-note");
    if (!el) return;
    const has = cc.components.some(c => c.type === "C" || c.type === "L");
    el.style.display = has ? "block" : "none";
    if (has) el.textContent = t("storage.dc_note");
  }

  // 计算
  // 计算：静态走 MNA/网孔，动态复用通用暂态
  function analysisMode() {
    const el = $("analysis-mode");
    return el ? el.value : "static";
  }
  function applyAnalysisMode() {
    const mode = analysisMode();
    const dyn = mode === "dynamic";
    const so = mode === "second_order";
    const ph = mode === "phasor";
    const sc = $("static-core"); if (sc) sc.style.display = (dyn || so || ph) ? "none" : "";
    const tb = $("trg-block"); if (tb) tb.style.display = dyn ? "" : "none";
    const soEl = $("so-card"); if (soEl) soEl.style.display = so ? "" : "none";
    const phEl = $("ph-card"); if (phEl) phEl.style.display = ph ? "" : "none";
    const sm = $("solve-method"); if (sm) sm.disabled = dyn || so || ph;
  }
  function runByMode() {
    const mode = analysisMode();
    if (mode === "dynamic") runTransientGen();
    else if (mode === "second_order") runSecondOrder();
    else if (mode === "phasor") runPhasor();
    else compute();
  }
  const analysisModeSel = $("analysis-mode");
  if (analysisModeSel) analysisModeSel.addEventListener("change", () => {
    applyAnalysisMode();
    if (analysisMode() === "dynamic") refreshTransGenOptions();
    if (analysisMode() === "second_order") refreshSoOptions();
    if (analysisMode() === "phasor") refreshPhOptions();
    revealResults();
  });
  applyAnalysisMode();
  $("btn-compute").addEventListener("click", runByMode);
  const recomputeBtn = $("btn-recompute");
  if (recomputeBtn) recomputeBtn.addEventListener("click", runByMode);
  const soRunBtn = $("btn-so-run");
  if (soRunBtn) soRunBtn.addEventListener("click", runSecondOrder);
  const phRunBtn = $("btn-ph-run");
  if (phRunBtn) phRunBtn.addEventListener("click", runPhasor);
  const soFullBtn = $("so-full-btn");
  if (soFullBtn) soFullBtn.addEventListener("click", () => {
    const wrap = $("so-chart-wrap");
    if (wrap) openSoFullscreen(wrap.innerHTML, t("so.title"));
  });
  const phFullBtn = $("ph-full-btn");
  if (phFullBtn) phFullBtn.addEventListener("click", () => {
    const el = $("result-phasor");
    if (el) openSoFullscreen(el.innerHTML, t("ph.title"));
  });
  bindSoFolders();
  if (analysisMode() === "second_order") refreshSoOptions();
  if (analysisMode() === "phasor") refreshPhOptions();

  // 反求参数（返回结果数据，供 compute 调用）
  async function solveParam(paramComp) {
    const data = cc.getCircuitData();
    const paramId = paramComp.id;
    const knownType = paramComp.known_type || "comp_voltage";
    const knownId = paramComp.known_id;
    const knownValue = paramComp.known_value;
    if (!knownId || knownValue == null || isNaN(knownValue)) {
      return {ok: false, errors: [t("result.fill_known_full")]};
    }
    const precision = paramComp.precision != null ? paramComp.precision : 6;
    const resp = await fetch("/api/solve_param", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        components: data.components,
        ground_node: data.ground_node,
        param_id: paramId,
        known_type: knownType,
        known_id: knownId,
        known_value: knownValue,
        precision: precision
      })
    });
    return await resp.json();
  }

  function showResultEmpty(on) {
    const el = $("result-empty");
    if (el) el.style.display = on ? "flex" : "none";
  }
  function notifyEmptyCircuit(silent) {
    setStatus(t("status.empty"), "err");
    if (silent) return;
    openResultModal("warn", t("compute.empty_head"), t("compute.empty_desc"), "");
  }
  function revealResults() {
    const el = $("results-extra");
    if (el) el.hidden = false;
  }
  function collapseResults() {
    const el = $("results-extra");
    if (el) el.hidden = true;
  }
  function showCalcWait(text) {
    const el = $("calc-wait");
    if (!el) return;
    const tx = $("calc-wait-text");
    if (tx) tx.textContent = text || "";
    el.classList.add("show");
  }
  function hideCalcWait() {
    const el = $("calc-wait");
    if (el) el.classList.remove("show");
  }

  function clearResults() {
    lastResult = null;
    lastQuery = null;
    lastTheorem = null;
    showResultEmpty(true);
    collapseResults();
    $("result-summary").innerHTML = '<div class="placeholder">' + t("results.placeholder") + '</div>';
    $("result-steps").innerHTML = '<div class="placeholder">' + t("results.steps_placeholder") + '</div>';
    const scw = $("scan-chart-wrap");
    if (scw) scw.style.display = "none";
    const sci = $("scan-info");
    if (sci) sci.textContent = t("scan.placeholder");
    $("result-nodes").innerHTML = "";
    $("result-comps").innerHTML = "";
    $("result-mesh").innerHTML = "";
    $("result-targets").innerHTML = '<div class="placeholder">' + t("results.targets_placeholder") + '</div>';
    $("result-query").innerHTML = '<div class="placeholder">' + t("results.query_placeholder") + '</div>';
    $("result-theorem").innerHTML = '<div class="placeholder">' + t("results.theorem_placeholder") + '</div>';
    lastVarPmax = null;
    lastEquiv = null;
    $("result-var-pmax").innerHTML = '<div class="placeholder">' + t("results.varp_placeholder") + '</div>';
    const acEl = $("result-ac");
    if (acEl) acEl.innerHTML = '<div class="placeholder">' + t("results.ac_placeholder") + '</div>';
    const trEl = $("result-transient");
    if (trEl) trEl.innerHTML = '<div class="placeholder">' + t("results.transient_placeholder") + '</div>';
    const trgEl = $("result-transient-gen");
    if (trgEl) trgEl.innerHTML = '<div class="placeholder">' + t("results.trg_placeholder") + '</div>';
    lastTrg = null;
    trgHidden.clear();
    $("param-result").innerHTML = '<div class="placeholder">' + t("results.param_placeholder") + '</div>';
    lastMesh = [];
    lastMeshEqs = [];
    meshOrient = [];
    cc.setMeshLoops([]);
    cc.setResult(null);
    cc.setDiagIds(null);
    lastFp = null;
    updateStale();
  }

  async function compute(auto) {
    const silentOk = auto === true;
    const data = cc.getCircuitData();
    updateStorageNote();
    if (!data.components.length) {
      notifyEmptyCircuit(silentOk);
      return;
    }
    const hasGND = cc.components.some(c => c.type === "GND");
    const hasOC = cc.components.some(c => c.type === "OC");
    if (!hasGND && hasOC) {
      setStatus(t("status.need_gnd"), "err");
      $("result-summary").innerHTML = '<div class="err-line">' + t("result.oc_need_gnd") + '</div>';
      showComputeError('<div class="err-line">✕ ' + t("result.oc_need_gnd") + '</div>', silentOk);
      return;
    }
    const ctrlIssues = [];
    for (const c of data.components) {
      if (c.type === "VCVS" || c.type === "VCCS" || c.type === "CCVS" || c.type === "CCCS") {
        if (!c.control_component) {
          ctrlIssues.push(c.id + " (" + c.type + ")" + t("result.ctrl_unselected"));
        } else if (!data.components.some(o => o.id === c.control_component)) {
          ctrlIssues.push(c.id + t("result.ctrl_of") + c.control_component + t("result.ctrl_gone"));
        }
      }
    }
    if (ctrlIssues.length) {
      setStatus(t("status.ctrl_incomplete"), "err");
      $("result-summary").innerHTML = ctrlIssues.map(e => '<div class="err-line">✕ ' + e + "</div>").join("")
        + '<div class="placeholder" style="margin-top:8px">' + t("result.ctrl_hint") + '</div>';
      showComputeError(ctrlIssues.map(e => '<div class="err-line">✕ ' + e + "</div>").join("")
        + '<div class="res-hint">' + t("result.ctrl_hint") + '</div>', silentOk);
      return;
    }

    setStatus(t("status.computing"));
    $("btn-compute").disabled = true;
    showResultEmpty(false);
    revealResults();
    showCalcWait(t("status.computing"));
    try {
      // 检测反求模式元件：先反求再计算，用计算结果核对已知量
      const paramComps = cc.components.filter(c => c.solve_param && c.type !== "GND" && c.type !== "OC");
      let solveInfo = null;
      if (paramComps.length) {
        const pc = paramComps[0];
        if (!pc.known_id || pc.known_value == null || isNaN(pc.known_value)) {
          setStatus(t("status.solve_incomplete"), "err");
          $("result-summary").innerHTML = '<div class="err-line">✕ ' + pc.id + ' ' + t("result.solve_incomplete2") + '</div>';
          $("param-result").innerHTML = '<div class="err-line">' + t("result.fill_known") + '</div>';
          showComputeError('<div class="err-line">✕ ' + pc.id + ' ' + t("result.solve_incomplete2") + '</div>'
            + '<div class="res-hint">' + t("result.fill_known_full") + '</div>', silentOk);
          return;
        }
        setStatus(t("status.solving_param"));
        const sr = await solveParam(pc);
        if (!sr.ok) {
          setStatus(t("status.solve_failed"), "err");
          $("result-summary").innerHTML = (sr.errors || []).map(e => '<div class="err-line">✕ ' + i18nMsg(e) + "</div>").join("");
          $("param-result").innerHTML = (sr.errors || []).map(e => '<div class="err-line">✕ ' + i18nMsg(e) + "</div>").join("");
          showComputeError((sr.errors || []).map(e => '<div class="err-line">✕ ' + i18nMsg(e) + "</div>").join(""), silentOk);
          return;
        }
        const sols = sr.solutions || [{param_value: sr.param_value, known_result: sr.known_result}];
        const sol = sols[0];
        pc.value = sol.param_value;
        cc.render();
        renderSettings(pc);
        solveInfo = { paramId: pc.id, knownType: pc.known_type, knownId: pc.known_id, knownValue: pc.known_value, solutions: sols, precision: pc.precision != null ? pc.precision : 6 };
      }

      // 用（可能已反求更新的）数据计算
      const data2 = cc.getCircuitData();
      const method = $("solve-method").value;
      const reqBody = Object.assign({}, data2, { method });
      if (method === "mesh" && meshOrient.length) reqBody.orientations = meshOrient;
      if (method === "mesh") {
        try {
          if (cc.getMeshGeometry) reqBody.geometry = cc.getMeshGeometry();
        } catch (e) { /* 缺几何时后端自动退回基本回路 */ }
      }
      const resp = await fetch("/api/solve", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reqBody),
      });
      const res = await resp.json();
      if (Array.isArray(res.meshes) && res.meshes.length) {
        meshOrient = res.meshes.map(m => ((m.orientation || 1) < 0 ? -1 : 1));
      }
      lastMesh = Array.isArray(res.meshes) ? res.meshes : [];
      lastMeshEqs = Array.isArray(res.equations) ? res.equations : [];
      lastResult = {res, data: data2, solveInfo};
      renderResult(res, data2, solveInfo);
      showComputeResult(res, silentOk);
    } catch (err) {
      setStatus(t("status.request_failed") + err.message, "err");
      $("result-summary").innerHTML = '<div class="err-line">' + t("status.backend_error") + err.message + "</div>";
      showComputeError('<div class="err-line">✕ ' + t("status.backend_error") + err.message + "</div>", silentOk);
    } finally {
      $("btn-compute").disabled = false;
      hideCalcWait();
    }
  }

  // ── 参数扫描 ──
  const SCAN_TYPES = ["R", "R0", "RV", "RV0", "RP", "V", "I"];

  function refreshScanOptions() {
    const compSel = $("scan-comp"), tgtSel = $("scan-target");
    if (!compSel || !tgtSel) return;
    const comps = (cc.components || []).filter(c => SCAN_TYPES.indexOf(c.type) >= 0);
    const prevC = compSel.value;
    compSel.innerHTML = comps.length
      ? comps.map(c => `<option value="${c.id}">${dispId(c.id)} (${c.type})</option>`).join("")
      : '<option value="">' + t("scan.need_comp") + "</option>";
    if (prevC && comps.some(c => c.id === prevC)) compSel.value = prevC;

    const data = cc.getCircuitData();
    const gnd = data.ground_node;
    const nodes = new Set();
    for (const c of (data.components || [])) {
      if (c.node1 != null) nodes.add(c.node1);
      if (c.node2 != null) nodes.add(c.node2);
      if (c.node3 != null) nodes.add(c.node3);
    }
    if (gnd) nodes.delete(gnd);
    const prevT = tgtSel.value;
    let html = "";
    for (const nd of Array.from(nodes).sort()) {
      html += `<option value="node_voltage:${nd}">U(${nd})</option>`;
    }
    for (const c of (data.components || [])) {
      html += `<option value="comp_current:${c.id}">I(${dispId(c.id)})</option>`;
      html += `<option value="comp_voltage:${c.id}">U(${dispId(c.id)})</option>`;
      html += `<option value="comp_power:${c.id}">P(${dispId(c.id)})</option>`;
    }
    tgtSel.innerHTML = html || '<option value=""></option>';
    if (prevT && Array.from(tgtSel.options).some(o => o.value === prevT)) tgtSel.value = prevT;
  }

  const fmtTick = v => (Math.abs(v) >= 1e4 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3))
    ? v.toExponential(2) : v.toFixed(3);

  function plotScan(res) {
    const svg = $("scan-chart"), wrap = $("scan-chart-wrap");
    if (!svg || !wrap) return;
    const xs = res.xs, ys = res.ys;
    const W = 480, H = 240, L = 54, R = 14, T = 14, B = 30;
    let xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    let ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
    if (xmax - xmin < 1e-12) { xmin -= 1; xmax += 1; }
    if (ymax - ymin < 1e-12) { ymin -= 1; ymax += 1; }
    const pad = (ymax - ymin) * 0.08;
    ymin -= pad; ymax += pad;
    const sx = v => L + (v - xmin) / (xmax - xmin) * (W - L - R);
    const sy = v => H - B - (v - ymin) / (ymax - ymin) * (H - T - B);
    const esc = s => String(s).replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
    let out = "";
    for (let i = 0; i <= 4; i++) {
      const yy = T + (H - T - B) * i / 4;
      const val = ymax - (ymax - ymin) * i / 4;
      out += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" stroke="#1b4a7a" stroke-width="0.6"/>`;
      out += `<text x="${L - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#6f93b5">${esc(fmtTick(val))}</text>`;
    }
    for (let i = 0; i <= 4; i++) {
      const xx = L + (W - L - R) * i / 4;
      const val = xmin + (xmax - xmin) * i / 4;
      out += `<line x1="${xx.toFixed(1)}" y1="${T}" x2="${xx.toFixed(1)}" y2="${H - B}" stroke="#1b4a7a" stroke-width="0.6"/>`;
      out += `<text x="${xx.toFixed(1)}" y="${H - B + 14}" text-anchor="middle" font-size="9" fill="#6f93b5">${esc(fmtTick(val))}</text>`;
    }
    if (ymin < 0 && ymax > 0) {
      const y0 = sy(0).toFixed(1);
      out += `<line x1="${L}" y1="${y0}" x2="${W - R}" y2="${y0}" stroke="#6f93b5" stroke-width="0.8" stroke-dasharray="3,3"/>`;
    }
    out += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="none" stroke="#1b4a7a"/>`;
    const pts = xs.map((x, i) => sx(x).toFixed(2) + "," + sy(ys[i]).toFixed(2)).join(" ");
    out += `<polyline points="${pts}" fill="none" stroke="#00d4ff" stroke-width="1.8" stroke-linejoin="round"/>`;
    const last = xs.length - 1;
    out += `<circle cx="${sx(xs[last]).toFixed(2)}" cy="${sy(ys[last]).toFixed(2)}" r="2.6" fill="#00d4ff"/>`;
    svg.innerHTML = out;
    wrap.style.display = "block";

    const unit = (res.kind === "node_voltage" || res.kind === "comp_voltage") ? "V"
      : res.kind === "comp_current" ? "A" : "W";
    const tid = res.kind === "node_voltage" ? res.target_id : dispId(res.target_id);
    $("scan-info").textContent = dispId(res.param_id) + ": " + fmt(res.from) + " → " + fmt(res.to) +
      "  |  " + tid + ": " + fmt(ys[0]) + " → " + fmt(ys[last]) + " " + unit;
  }

  async function runScan() {
    revealResults();
    refreshScanOptions();
    const cid = $("scan-comp").value;
    if (!cid) { setStatus(t("scan.need_comp"), "err"); return; }
    const tv = ($("scan-target").value || "").split(":");
    if (tv.length < 2 || !tv[1]) { setStatus(t("scan.need_target"), "err"); return; }
    const fromEl = $("scan-from"), toEl = $("scan-to");
    const f = parseEng(fromEl.value), e = parseEng(toEl.value);
    fromEl.classList.toggle("bad", isNaN(f));
    toEl.classList.toggle("bad", isNaN(e));
    if (isNaN(f) || isNaN(e)) { setStatus(t("status.bad_number"), "err"); return; }
    let steps = parseInt($("scan-steps").value, 10);
    if (!isFinite(steps)) steps = 61;
    steps = Math.max(2, Math.min(401, steps));
    $("scan-steps").value = steps;
    setStatus(t("scan.running"));
    try {
      const data = cc.getCircuitData();
      const r = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          components: data.components,
          ground_node: data.ground_node,
          component_id: cid,
          from: f,
          to: e,
          steps: steps,
          target: { kind: tv[0], id: tv.slice(1).join(":") },
        }),
      });
      const res = await r.json();
      if (!res.ok) {
        setStatus(t("scan.no_data"), "err");
        $("scan-chart-wrap").style.display = "none";
        $("scan-info").textContent = i18nMsg((res.errors || [])[0] || "");
        return;
      }
      plotScan(res);
      setStatus(t("scan.done")
        .replace("{n}", res.points).replace("{a}", fmt(res.from)).replace("{b}", fmt(res.to)), "ok");
    } catch (err) {
      setStatus(t("status.network_error"), "err");
    }
  }

  // 解题步骤卡片：由求解结果整理四步过程
  function renderSteps(res, data) {
    const el = $("result-steps");
    if (!el) return;
    const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const nv = res.node_voltages || {};
    const mc = res.mesh_currents || {};
    const diag = res.diagnostics || {};
    const comps = cc.components || [];
    const wires = cc.wires || [];
    const gnd = data.ground_node || "—";
    const nodeIds = Object.keys(nv).filter(k => k !== data.ground_node);
    const isMesh = String(res.method || "").toLowerCase().indexOf("mesh") >= 0;
    const vsCount = comps.filter(c => ["V", "VCVS", "CCVS"].indexOf(c.type) >= 0).length;
    const warns = diag.warnings || [];
    const errs = diag.errors || [];
    const items = [];

    let chk = t("steps.check")
      .replace("{c}", comps.length).replace("{w}", wires.length)
      .replace("{n}", nodeIds.length).replace("{g}", esc(gnd));
    if (errs.length) {
      chk += "<br>" + t("steps.diag_err").replace("{n}", errs.length);
    } else if (warns.length) {
      chk += "<br>" + t("steps.diag_warn").replace("{n}", warns.length) + "：" +
        warns.map(w => esc(i18nMsg(w))).join("；");
    } else {
      chk += "<br>" + t("steps.diag_none");
    }
    items.push([t("steps.t_check"), chk]);

    if (isMesh) {
      const m = Object.keys(mc).length;
      items.push([t("steps.t_equation"), t("steps.eq_mesh").replace(/\{m\}/g, m)]);
    } else {
      items.push([t("steps.t_equation"), t("steps.eq_mna")
        .replace("{n}", nodeIds.length).replace("{s}", vsCount)
        .replace("{t}", nodeIds.length + vsCount)]);
    }

    const meshKeys = Object.keys(mc);
    if (isMesh && meshKeys.length) {
      let kmax = meshKeys[0], vmax = Math.abs(mc[kmax]);
      for (const k of meshKeys) if (Math.abs(mc[k]) > vmax) { vmax = Math.abs(mc[k]); kmax = k; }
      items.push([t("steps.t_solve"), t("steps.solve_mesh")
        .replace("{m}", meshKeys.length).replace("{v}", fmt(vmax)).replace("{k}", esc(kmax))]);
    } else if (nodeIds.length) {
      let kmax = nodeIds[0], vmax = Math.abs(nv[kmax]);
      for (const k of nodeIds) if (Math.abs(nv[k]) > vmax) { vmax = Math.abs(nv[k]); kmax = k; }
      items.push([t("steps.t_solve"), t("steps.solve_node")
        .replace("{n}", nodeIds.length).replace("{v}", fmt(vmax)).replace("{k}", esc(kmax))]);
    }

    const tp = res.total_power;
    if (tp != null) {
      const ok = Math.abs(tp) < 1e-6;
      items.push([t("steps.t_verify"), t(ok ? "steps.verify_ok" : "steps.verify_bad").replace("{p}", fmt(tp))]);
    }

    el.innerHTML = items.map(([h, d]) =>
      '<div class="step-item"><div class="step-t">' + h + '</div><div class="step-d">' + d + '</div></div>'
    ).join("");
  }

  function renderResult(res, data, solveInfo) {
    const sum = $("result-summary");
    const diag = res.diagnostics || {};
    cc.setDiagIds((diag.bad_ids && diag.bad_ids.length) ? diag.bad_ids : null);
    const warnHtml = (diag.warnings || []).map(w => '<div class="warn-line">⚠ ' + i18nMsg(w) + '</div>').join("");
    if (!res.ok) {
      setStatus(t("status.solve_failed2"), "err");
      sum.innerHTML = (res.errors || []).map(e => '<div class="err-line">✕ ' + i18nMsg(e) + "</div>").join("") + warnHtml;
      $("result-steps").innerHTML = '<div class="placeholder">' + t("results.steps_placeholder") + '</div>';
      cc.setResult(null);
      return;
    }
    setStatus(t("status.solved"), "ok");
    const nv = res.node_voltages || {};
    const nc = Object.keys(nv).length;
    const methodLabel = methodText(res.method, res.method_reason);
    sum.innerHTML = '<div class="ok-line">' + t("result.solved") + nc + t("result.nodes_method") + methodLabel + "</div>" + warnHtml;

    const meshEl = $("result-mesh");
    const mc = res.mesh_currents || {};
    const meshKeys = Object.keys(mc);
    const meshEqs = Array.isArray(res.equations) ? res.equations : [];
    const isMeshMethod = String(res.method || "").toLowerCase().indexOf("mesh") >= 0;
    if (meshKeys.length) {
      let mHtml = meshKeys.map(k => `<div class="result-row"><span class="k">${k}</span><span class="v">${fmt(mc[k])} A</span></div>`).join("");
      if (meshEqs.length) {
        mHtml += '<div class="mesh-eqs"><div class="mesh-eqs-head">' + t("results.mesh_equations") + "</div>" +
          meshEqs.map(eq => '<div class="mesh-eq">' + String(eq).replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch])) + "</div>").join("") + "</div>";
      }
      mHtml += '<div class="mesh-hint">' + t("results.mesh_dir_hint") + "</div>";
      meshEl.innerHTML = mHtml;
    } else if (isMeshMethod) {
      meshEl.innerHTML = '<div class="placeholder">' + t("results.mesh_fallback") + '</div>';
    } else {
      meshEl.innerHTML = '<div class="placeholder">' + t("results.mesh_placeholder") + '</div>';
    }

    const loopMap = new Map((cc.components || []).map(c => [c.id, c]));
    const loops = [];
    const loopGeom = (poly) => {
      let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
      for (const p of poly) {
        if (p.x < minx) minx = p.x;
        if (p.x > maxx) maxx = p.x;
        if (p.y < miny) miny = p.y;
        if (p.y > maxy) maxy = p.y;
      }
      const distToEdges = (x, y) => {
        let best = Infinity;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          const vx = b.x - a.x, vy = b.y - a.y;
          const len2 = vx * vx + vy * vy;
          let d;
          if (len2 < 1e-6) {
            d = Math.hypot(x - a.x, y - a.y);
          } else {
            const tt = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / len2));
            d = Math.hypot(x - (a.x + tt * vx), y - (a.y + tt * vy));
          }
          if (d < best) best = d;
        }
        return best;
      };
      const inside = (x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i], b = poly[j];
          if (((a.y > y) !== (b.y > y)) &&
              (x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x)) c = !c;
        }
        return c;
      };
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p.x; cy += p.y; }
      cx /= poly.length; cy /= poly.length;
      let bx = cx, by = cy, bd = inside(cx, cy) ? distToEdges(cx, cy) : -1;
      const N = 20;
      for (let ix = 0; ix <= N; ix++) {
        for (let iy = 0; iy <= N; iy++) {
          const x = minx + (maxx - minx) * ix / N;
          const y = miny + (maxy - miny) * iy / N;
          if (!inside(x, y)) continue;
          const d = distToEdges(x, y);
          if (d > bd) { bd = d; bx = x; by = y; }
        }
      }
      if (bd < 0) { bx = cx; by = cy; bd = distToEdges(cx, cy); }
      let rmax = 0;
      for (const p of poly) rmax = Math.max(rmax, Math.hypot(p.x - bx, p.y - by));
      let r = bd * 0.72;
      if (r < 12) r = 12;
      if (bd > 0 && r > bd * 0.9) r = bd * 0.9;
      if (rmax > 0 && r > rmax * 0.6) r = rmax * 0.6;
      return { cx: bx, cy: by, r: r };
    };
    const _ringPoly = (m, topo, ncMap) => {
      const compNode = topo && topo.compNode;
      if (compNode) {
        const edges = [];
        for (const b of (m.branches || [])) {
          const c = loopMap.get(b.id);
          if (!c) continue;
          const na = compNode(c.id, 0), nb = compNode(c.id, 1);
          if (!na || !nb) continue;
          edges.push({ a: na, b: nb });
        }
        if (edges.length >= 2) {
          const usedE = new Array(edges.length).fill(false);
          const seq = [edges[0].a];
          let cur = edges[0].a;
          for (let step = 0; step < edges.length; step++) {
            let hit = -1;
            for (let i = 0; i < edges.length; i++) {
              if (usedE[i]) continue;
              if (edges[i].a === cur) { hit = i; cur = edges[i].b; break; }
              if (edges[i].b === cur) { hit = i; cur = edges[i].a; break; }
            }
            if (hit < 0) break;
            usedE[hit] = true;
            seq.push(cur);
          }
          if (seq.length === edges.length + 1 && seq[0] === seq[seq.length - 1]) {
            const pts = [];
            for (let i = 0; i < seq.length - 1; i++) {
              const nd = ncMap.get(seq[i]);
              if (nd) pts.push({ x: nd.x, y: nd.y });
            }
            if (pts.length >= 3) return pts;
          }
        }
      }
      const pts = [];
      for (const b of (m.branches || [])) {
        const c = loopMap.get(b.id);
        if (c) pts.push({ x: c.cx, y: c.cy });
      }
      if (!pts.length) return null;
      let gx = 0, gy = 0;
      for (const p of pts) { gx += p.x; gy += p.y; }
      gx /= pts.length; gy /= pts.length;
      return pts.slice().sort((a, b) =>
        Math.atan2(a.y - gy, a.x - gx) - Math.atan2(b.y - gy, b.x - gx));
    };
    if (meshKeys.length && Array.isArray(res.meshes)) {
      let topo = null;
      try { topo = cc.computeNodes ? cc.computeNodes() : null; } catch (e) { topo = null; }
      const ncMap = new Map(((topo && topo.nodeCenters) || []).map(n => [n.id, n]));
      for (const m of res.meshes) {
        const orientSign = (m.orientation || 1) < 0 ? -1 : 1;
        if (typeof m.center_x === "number" && typeof m.center_y === "number" &&
            typeof m.radius === "number" && m.radius > 0) {
          loops.push({
            id: m.id, cx: m.center_x, cy: m.center_y, r: m.radius,
            orientation: orientSign, current: m.current,
          });
          continue;
        }
        const poly = _ringPoly(m, topo, ncMap);
        if (!poly || poly.length < 2) continue;
        const g = loopGeom(poly);
        loops.push({
          id: m.id, cx: g.cx, cy: g.cy, r: g.r,
          orientation: orientSign, current: m.current,
        });
      }
    }
    cc.setMeshLoops(loops);

    const nodes = $("result-nodes");
    nodes.innerHTML = Object.entries(nv)
      .sort((a, b) => (a[0] === data.ground_node ? -1 : 0) - (b[0] === data.ground_node ? -1 : 0))
      .map(([k, v]) => `<div class="result-row"><span class="k">${k === data.ground_node ? k + " (GND)" : k}</span><span class="v">${fmt(v)} V</span></div>`).join("");

    const comps = $("result-comps");
    const ic = res.component_currents || {};
    const vc = res.component_voltages || {};
    const pc = res.component_powers || {};
    const tp = res.total_power;
    const solveSet = new Set((cc.components || []).filter(c => c.solve_param).map(c => c.id));
    const isVSrc = t => ["V","VCVS","CCVS"].includes(t);
    const isISrc = t => ["I","VCCS","CCCS"].includes(t);
    const refQ = (comp, v, i) => {
      let rv = v, ri = i;
      if (comp.define_assoc && comp.assoc_mode === "non-associated") {
        if (isVSrc(comp.type)) ri = -i;
        if (isISrc(comp.type)) rv = -v;
      }
      return { voltage: rv, current: ri, power: rv * ri };
    };
    const compMap = new Map((cc.components || []).map(c => [c.id, c]));
    comps.innerHTML = data.components.map(c => {
      const i = ic[c.id], v = vc[c.id], p = pc[c.id];
      const comp = compMap.get(c.id) || c;
      const rq = refQ(comp, v, i);
      let cls = "result-row";
      if (solveSet.has(c.id)) cls += " solve";
      else if (c.target) cls += " target";
      return `<div class="${cls}"><span class="k">${dispId(c.id)} (${c.type})</span><span class="v">${fmt(rq.current)}A · ${fmt(rq.voltage)}V · ${fmt(rq.power)}W</span></div>`;
    }).join("");

    // 目标量区
    const targets = $("result-targets");
    const targetComps = (cc.components || []).filter(c => c.target && c.target_quantities && c.target_quantities.length);
    if (targetComps.length) {
      let thtml = "";
      for (const comp of targetComps) {
        const v = vc[comp.id], i = ic[comp.id];
        const rq = refQ(comp, v, i);
        const tn = comp.target_names || {};
        for (const q of comp.target_quantities) {
          const nm = tn[q] || q;
          const val = q === "voltage" ? rq.voltage : q === "current" ? rq.current : rq.power;
          const unit = q === "voltage" ? "V" : q === "current" ? "A" : "W";
          thtml += `<div class="result-row target"><span class="k">${nm}</span><span class="v">${fmt(val)} ${unit}</span><span class="src">${dispId(comp.id)}</span></div>`;
        }
      }
      targets.innerHTML = thtml;
    } else {
      targets.innerHTML = '<div class="placeholder">' + t("results.targets_placeholder") + '</div>';
    }

    if (tp != null) {
      const ok = Math.abs(tp) < 1e-6;
      sum.innerHTML += '<div class="' + (ok ? "ok" : "err") + '-line">' + (ok ? "✓" : "✕") + ' ' + t("result.power_balance") + fmt(tp) + ' W' + (ok ? t("result.power_ok") : t("result.power_bad")) + '</div>';
    }

    // 反求结果区：显示反求值 + 用计算结果核对已知量
    const pr = $("param-result");
    if (solveInfo) {
      let html = "";
      const sols = solveInfo.solutions || [];
      const prec = solveInfo.precision != null ? solveInfo.precision : 6;
      const fp = (x) => { const s = x.toFixed(prec); return s; };
      html += sols.map((s, idx) =>
        '<div class="ok-line">✓ ' + t("result.solve_label") + (sols.length > 1 ? t("result.solution") + (idx+1) : "") + ': ' + dispId(solveInfo.paramId) + ' = ' + fp(s.param_value) + '</div>'
      ).join("");
      // 核对已知量
      const kt = solveInfo.knownType, kid = solveInfo.knownId, kv = solveInfo.knownValue;
      let actual = null, label = "";
      if (kt === "comp_voltage") { actual = vc[kid]; label = dispId(kid) + " " + t("settings.qty.voltage"); }
      else if (kt === "comp_current") { actual = ic[kid]; label = dispId(kid) + " " + t("settings.qty.current"); }
      else if (kt === "node_voltage") { actual = nv[kid]; label = kid + " " + t("settings.known.node_voltage"); }
      if (actual != null) {
        const diff = actual - kv;
        const ok = Math.abs(diff) < Math.pow(10, -(prec + 1));
        html += '<div class="' + (ok ? "ok" : "err") + '-line">' + (ok ? "✓" : "✕") + ' ' + t("result.check") + label + ' = ' + fp(actual) + ' (' + t("result.target") + fp(kv) + ', ' + t("result.error") + fp(diff) + ')</div>';
      }
      pr.innerHTML = html;
    } else {
      pr.innerHTML = '<div class="placeholder">' + t("result.no_solve") + '</div>';
    }

    cc.setResult(res);
    renderSteps(res, data);
    refreshScanOptions();
    markFresh();
  }

  function renderQuery(a, b) {
    revealResults();
    const el = $("result-query");
    if (!cc.result) { el.innerHTML = '<div class="placeholder">' + t("result.need_compute_first") + '</div>'; return; }
    const nv = cc.result.node_voltages || {};
    const va = nv[a.id], vb = nv[b.id];
    const dV = (va != null && vb != null) ? (va - vb) : null;

    // 找 a-b 之间直连支路电流
    const data = cc.getCircuitData();
    const ic = cc.result.component_currents || {};
    const links = [];
    for (const c of data.components) {
      if ((c.node1 === a.id && c.node2 === b.id) || (c.node1 === b.id && c.node2 === a.id)) {
        let cur = ic[c.id] || 0;
        if (c.node1 === b.id && c.node2 === a.id) cur = -cur;
        links.push({ id: c.id, type: c.type, cur });
      }
    }
    const total = links.reduce((s, l) => s + l.cur, 0);

    let html = `<div class="query-line">${t("result.node_a")}<b>${a.id}</b> = ${fmt(va)} V</div>`;
    html += `<div class="query-line">${t("result.node_b")}<b>${b.id}</b> = ${fmt(vb)} V</div>`;
    html += `<div class="query-line">${t("result.voltage_diff")}<sub>AB</sub> = <span class="big">${fmt(dV)} V</span></div>`;
    if (links.length) {
      html += '<div class="query-line" style="margin-top:8px">' + t("result.direct_current") + '</div>';
      for (const l of links) html += `<div class="query-line">　${dispId(l.id)} (${l.type}): ${fmt(l.cur)} A</div>`;
      html += `<div class="query-line">${t("result.total")}<span class="big">${fmt(total)} A</span></div>`;
    } else {
      html += '<div class="query-line" style="color:var(--text-dim)">' + t("result.no_direct") + '</div>';
    }
    el.innerHTML = html;
    markFresh();
    setStatus(t("status.query_done"));
  }

  // ── 模态框 ──
  const overlay = $("modal-overlay");
  const dlgBody = $("modal-body");
  const dlgTitle = $("modal-title");
  function openModal(title, html, extraClass) {
    const dlg = $("modal-dialog");
    dlg.classList.remove("modal-theory");
    dlg.classList.remove("modal-help");
    dlg.classList.remove("modal-ai");
    if (extraClass) dlg.classList.add(extraClass);
    dlgTitle.textContent = title;
    dlgBody.innerHTML = html;
    overlay.style.display = "flex";
    if (window.MathJax && MathJax.typesetPromise) {
      MathJax.typesetClear && MathJax.typesetClear([dlgBody]);
      MathJax.typesetPromise([dlgBody]).catch(() => {});
    }
  }
  function showComputeError(detailHtml, silentOk) {
    if (silentOk) {
      openResultModal("warn", t("compute.warn_head"), t("compute.warn_desc"), detailHtml);
    } else {
      openResultModal("err", t("compute.err_head"), t("compute.err_desc"), detailHtml);
    }
  }
  function showComputeResult(res, silentOk) {
    if (!res) return;
    if (res.ok) {
      if (silentOk) return;
      const nv = res.node_voltages || {};
      const nc = Object.keys(nv).length;
      const methodLabel = methodText(res.method, res.method_reason);
      const warns = ((res.diagnostics && res.diagnostics.warnings) || [])
        .map(w => '<div class="warn-line">⚠ ' + i18nMsg(w) + '</div>').join("");
      openResultModal("ok", t("compute.ok_head"),
        t("result.solved") + nc + t("result.nodes_method") + methodLabel, warns);
    } else {
      const errs = (res.errors || [])
        .map(e => '<div class="err-line">✕ ' + i18nMsg(e) + '</div>').join("");
      showComputeError(errs, silentOk);
    }
  }
  function openResultModal(kind, title, desc, detailHtml) {
    const dlg = $("modal-dialog");
    if (dlg) {
      dlg.classList.remove("modal-result-ok");
      dlg.classList.remove("modal-result-err");
      dlg.classList.remove("modal-result-warn");
      dlg.classList.add("modal-result");
      dlg.classList.add(kind === "ok" ? "modal-result-ok" : (kind === "warn" ? "modal-result-warn" : "modal-result-err"));
    }
    const art = kind === "ok" ? "mascot_ok" : (kind === "warn" ? "mascot_warn" : "mascot_err");
    const html =
      '<div class="res-wrap">' +
        '<div class="res-art"><picture>' +
          '<source media="(max-width:720px)" type="image/webp" srcset="/static/img/' + art + '_440.webp">' +
          '<source type="image/webp" srcset="/static/img/' + art + '.webp">' +
          '<img src="/static/img/' + art + '.png" alt="" data-fallback="/static/img/mascot_half.png">' +
        '</picture></div>' +
        '<div class="res-info">' +
          '<div class="res-title">' + title + '</div>' +
          '<div class="res-desc">' + desc + '</div>' +
          (detailHtml ? '<div class="res-detail">' + detailHtml + '</div>' : '') +
          '<button type="button" class="res-btn" data-modal-close>' + t("compute.btn_close") + '</button>' +
        '</div>' +
      '</div>';
    openModal(title, html);
    dlgBody.querySelectorAll("img[data-fallback]").forEach(img => {
      const fb = () => {
        const alt = img.getAttribute("data-fallback");
        if (alt && img.getAttribute("src") !== alt) img.src = alt;
      };
      if (img.complete && img.naturalWidth === 0) fb();
      img.addEventListener("error", fb, { once: true });
    });
  }
  function closeModal() {
    overlay.style.display = "none";
    const dlg = $("modal-dialog");
    if (dlg) {
      dlg.classList.remove("modal-theory");
      dlg.classList.remove("modal-about");
      dlg.classList.remove("modal-result");
      dlg.classList.remove("modal-result-ok");
      dlg.classList.remove("modal-result-err");
      dlg.classList.remove("modal-result-warn");
      dlg.classList.remove("modal-help");
      dlg.classList.remove("modal-ai");
    }
  }
  $("modal-close").addEventListener("click", closeModal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) { closeModal(); return; }
    if (e.target.closest && e.target.closest("[data-modal-close]")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeModal(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const tg = e.target;
      if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT")) return;
      const k = (e.key || "").toLowerCase();
      if (k === "s" && !e.shiftKey) { e.preventDefault(); saveCircuit(); }
      else if (k === "o" && !e.shiftKey) { e.preventDefault(); openCircuit(); }
      else if (k === "z" && e.shiftKey) { e.preventDefault(); redo(); }
      else if (k === "z") { e.preventDefault(); undo(); }
      else if (k === "y") { e.preventDefault(); redo(); }
    }
  });


  // 原理解释
  $("btn-theory").addEventListener("click", () => {
    openModal(t("modal.theory_title"), getTheoryHTML());
    $("modal-dialog").classList.add("modal-theory");
  });

  // 键位说明
  function getHelpHTML() {
    const k = s => "<kbd>" + s + "</kbd>";
    const row = (act, way) =>
      "<tr><td class=\"hk-act\">" + act + "</td><td class=\"hk-way\">" + way + "</td></tr>";
    const lib = k(t("help.w_lib")), canvas = k(t("help.w_canvas"));
    const drag = t("help.w_drag"), wheel = t("help.w_wheel");
    let html = '<div class="help-wrap"><div class="help-main">' +
      '<p class="help-hint">' + t("help.hint") + "</p>" +
      '<table class="help-table">';
    html += row(t("help.act_place"), lib + ' <span class="hk-arrow">→</span> ' + canvas);
    html += row(t("help.act_move"), drag);
    html += row(t("help.act_wire"), k("Ctrl") + " + " + drag);
    html += row(t("help.act_rotate"), k("R") + " / " + k("Shift+R"));
    html += row(t("help.act_flip"), k("F"));
    html += row(t("help.act_length"), k("Shift") + " + " + wheel);
    html += row(t("help.act_delete"), k("Del"));
    html += row(t("help.act_zoom"), wheel + " / " + k("Alt") + "+" + k("↑↓"));
    html += row(t("help.act_pan"),
      k(t("help.w_blank")) + "+" + drag + " / " + k("Space") + "+" + drag + " / " +
      k(t("help.w_arrows")));
    html += row(t("help.act_undo"), k("Ctrl+Z"));
    html += row(t("help.act_redo"), k("Ctrl+Y") + " / " + k("Ctrl+Shift+Z"));
    html += row(t("help.act_file"), k("Ctrl+S") + " / " + k("Ctrl+O"));
    html += '</table></div>' +
      '<div class="help-art"><img src="/static/img/mascot_keys.webp" alt=""></div></div>';
    return html;
  }
  $("btn-help").addEventListener("click", () => {
    openModal(t("help.title"), getHelpHTML(), "modal-help");
  });

  // ── 关于 ──
  function getAboutHTML() {
    const ver = (document.body && document.body.dataset.version) || "1.0.6";
    return '<div class="about-wrap">' +
      '<div class="about-info">' +
        '<div class="about-name">' + t("brand.title") + '</div>' +
        '<div class="about-sub">' + t("brand.subtitle") + '</div>' +
        '<div class="about-row"><span class="about-k">' + t("about.version") + '</span><span class="about-v">v' + ver + '</span></div>' +
        '<div class="about-row"><span class="about-k">' + t("about.developer") + '</span><span class="about-v">G_Z_0001@163.com</span></div>' +
        '<div class="about-desc">' + t("about.desc") + '</div>' +
        '<div class="about-font">' + t("about.font") + '</div>' +
      '</div>' +
      '<div class="about-art"><img src="/static/img/mascot_half.png" alt=""></div>' +
    '</div>';
  }
  $("btn-about").addEventListener("click", () => {
    $("modal-dialog").classList.add("modal-about");
    openModal(t("about.title"), getAboutHTML());
  });

  // ── AI 识别 ──
  let aiImageB64 = null;
  $("btn-ai").addEventListener("click", () => {
    const dlg = $("modal-dialog");
    dlg.classList.remove("modal-theory");
    dlg.classList.remove("modal-help");
    dlg.classList.add("modal-ai");
    dlgTitle.textContent = t("modal.ai_title");
    dlgBody.innerHTML = getAIPanelHTML();
    overlay.style.display = "flex";
    initAIPanel();
  });

  function getAIPanelHTML() {
    return `<div class="ai-panel">
    <div class="ai-art"><img src="/static/img/mascot_scan.webp" alt=""></div>
    <div class="ai-section">
      <div class="ai-status" id="ai-config-status"></div>
      <h4>${t("ai.text_head")}</h4>
      <textarea class="ai-textarea" id="ai-text" rows="5" dir="auto" placeholder="${t("ai.text_placeholder")}"></textarea>
      <div class="ai-or">— ${t("ai.hint_or")} —</div>
      <h4>${t("ai.upload_head")}</h4>
      <div class="ai-upload" id="ai-drop">
        <div class="hint">${t("ai.upload_hint")}</div>
        <input type="file" id="ai-file" accept="image/*" style="display:none">
      </div>
      <div id="ai-img-wrap"></div>
      <div class="ai-btn-row">
        <button class="ai-btn primary" id="ai-recognize" disabled>${t("ai.recognize")}</button>
      </div>
      <div class="ai-status" id="ai-rec-status"></div>
    </div>
  </div>`;
  }

  function aiStatus(id, kind, msg) {
    const el = $(id);
    el.className = "ai-status show " + kind;
    el.textContent = msg;
  }

  function initAIPanel() {
    fetch("/api/ai/config").then(r => r.json()).then(cfg => {
      const el = $("ai-config-status");
      if (cfg.has_key) {
        el.className = "ai-status show ok";
        el.textContent = t("ai.key_ready") + (cfg.api_key_masked || "") + (cfg.model ? " · " + cfg.model : "");
      } else {
        el.className = "ai-status show err";
        el.textContent = t("ai.key_missing");
      }
    }).catch(() => {});

    const textArea = $("ai-text");
    textArea.addEventListener("input", () => {
      $("ai-recognize").disabled = !aiImageB64 && !textArea.value.trim();
    });

    const drop = $("ai-drop"), fileInput = $("ai-file");
    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("dragover"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("dragover"));
    drop.addEventListener("drop", e => {
      e.preventDefault(); drop.classList.remove("dragover");
      if (e.dataTransfer.files[0]) handleAIImage(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files[0]) handleAIImage(fileInput.files[0]);
    });

    $("ai-recognize").addEventListener("click", () => {
      const desc = ($("ai-text").value || "").trim();
      if (!aiImageB64 && !desc) { aiStatus("ai-rec-status", "err", t("ai.need_input")); return; }
      const btn = $("ai-recognize");
      btn.disabled = true; btn.textContent = t("ai.recognizing");
      aiStatus("ai-rec-status", "info", t("ai.rec_status"));
      fetch("/api/ai/recognize", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({image: aiImageB64 || "", text: desc})})
        .then(r => r.json()).then(r => {
          btn.disabled = !aiImageB64 && !desc; btn.textContent = t("ai.recognize");
          if (r.ok) {
            cc.loadFromAI(r.circuit);
            resetHistory();
            aiStatus("ai-rec-status", "ok", t("ai.rec_ok") +
              (r.circuit.components||[]).length + t("ai.rec_comps") + (r.circuit.wires||[]).length + t("ai.rec_wires"));
            setStatus(t("status.ai_done"), "ok");
            setTimeout(() => closeModal(), 1200);
          } else {
            aiStatus("ai-rec-status", "err", t("ai.rec_failed") + i18nMsg(r.error));
          }
        }).catch(() => {
          btn.disabled = !aiImageB64 && !desc; btn.textContent = t("ai.recognize");
          aiStatus("ai-rec-status", "err", t("status.network_error"));
        });
    });
  }

  function handleAIImage(file) {
    if (!file.type.startsWith("image/")) { aiStatus("ai-rec-status", "err", t("ai.need_image")); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      aiImageB64 = dataUrl.split(",")[1];
      $("ai-img-wrap").innerHTML = '<img class="ai-preview" src="' + dataUrl + '">';
      $("ai-recognize").disabled = false;
      aiStatus("ai-rec-status", "info", t("ai.image_loaded"));
    };
    reader.readAsDataURL(file);
  }

  // 初始化语言
  setLang(getLang());
  updateStorageNote();
  setStatus(t("status.ready"));

  window.__importScannedCircuit = (obj) => {
    try {
      let comps, wires;
      if (obj.c && obj.c.length && Array.isArray(obj.c[0])) {
        comps = obj.c.map(qrUnpackComp);
        wires = (obj.w || []).map(a => ({ id: a[0], ax: a[1], ay: a[2], bx: a[3], by: a[4] }));
      } else {
        comps = obj.c || obj.components || [];
        wires = obj.w || obj.wires || [];
      }
      const data = { components: comps, wires: wires };
      clearResults();
      cc.setDiagIds(null);
      const n = cc.loadFromSav(data);
      resetHistory();
      updateStorageNote();
      fillVarLoadSelect(); refreshAcSources(); refreshTransOptions();
      setStatus(t("status.opened") + n + t("file.count") + cc.wires.length + t("file.wires"), "ok");
    } catch (e) {
      setStatus(t("status.open_fail"), "err");
    }
  };
  const qrBtn = $("btn-qr-import");
  if (qrBtn) {
    qrBtn.addEventListener("click", () => {
      if (window.CircuitScan) window.CircuitScan.open();
    });
  }
});