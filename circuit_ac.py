"""交流正弦稳态（相量）分析。

在 CircuitSolver 的改进节点法框架上改用复数运算：
  R  -> 导纳 1/R
  C  -> 导纳 jωC
  L  -> 阻抗 jωL（导纳 1/(jωL)）
  V/I -> 相量 幅值·e^{jφ}（φ 取自元件 phase 字段，单位度）

输出各结点、各元件的幅值/相位/有效值，以及各元件吸收的复功率
S = ½·V·conj(I)，分解为 P、Q、|S| 与功率因数。
"""

import cmath
import math

import numpy as np

from circuit_solver import CircuitSolver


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


def _phase_deg(z):
    if abs(z) < 1e-18:
        return 0.0
    return math.degrees(cmath.phase(z))


def _pack(z):
    """把复数量整理成前端易用的字段。"""
    mag = abs(z)
    ph = _phase_deg(z)
    return {
        'mag': _finite(mag),
        'phase': _finite((ph + 180.0) % 360.0 - 180.0, 4),
        'rms': _finite(mag / math.sqrt(2.0)),
        're': _finite(z.real),
        'im': _finite(z.imag),
    }


class ACSolver(CircuitSolver):
    """正弦稳态相量求解器（复数 MNA）。"""

    def __init__(self, components, ground_node, freq):
        super().__init__(components, ground_node)
        try:
            f = float(freq)
        except (TypeError, ValueError):
            f = 0.0
        if not math.isfinite(f) or f <= 0:
            self.errors.append(_err('err.ac.freq'))
            f = 0.0
        self.freq = f
        self.omega = 2.0 * math.pi * f
        self.warnings = []
        self._warned = set()

    def _warn(self, key, *args):
        sig = (key, tuple(str(a) for a in args))
        if sig not in self._warned:
            self._warned.add(sig)
            self.warnings.append(_err(key, *args))

    def _phasor(self, c):
        amp = float(c.get('value') or 0.0)
        try:
            ph = float(c.get('phase') or 0.0)
        except (TypeError, ValueError):
            ph = 0.0
        if not math.isfinite(ph):
            ph = 0.0
        return cmath.rect(amp, math.radians(ph))

    def _admittance(self, c):
        t = c.get('type')
        cid = c.get('id')
        try:
            val = float(c.get('value') or 0.0)
        except (TypeError, ValueError):
            val = 0.0
        if t in self.RESISTOR_TYPES:
            if val == 0:
                self.errors.append(_err('err.ac.r_zero', cid))
                return None
            return 1.0 / val
        if t == 'C':
            if val <= 0:
                self.errors.append(_err('err.ac.c_zero', cid))
                return None
            y = 1j * self.omega * val
            if abs(y) < 1e-15:
                self._warn('err.ac.c_open', cid)
                return None
            return y
        if t == 'L':
            if val <= 0:
                self.errors.append(_err('err.ac.l_zero', cid))
                return None
            z = 1j * self.omega * val
            if abs(z) < 1e-9:
                self.errors.append(_err('err.ac.l_short', cid))
                return None
            return 1.0 / z
        return None

    # ---- 受控源控制支路的交流版本 ----
    def _add_ctrl_current(self, A, b, row, coeff, ctrl_id, depth=0):
        if row < 0:
            return
        if depth > 30:
            self.errors.append(_err('err.ac.ctrl_depth', ctrl_id))
            return
        cc = self._lookup(ctrl_id)
        if cc is None:
            self.errors.append(_err('err.ac.ctrl_missing', ctrl_id))
            return
        t = cc.get('type')
        if t in self.RESISTOR_TYPES or t in ('C', 'L'):
            y = self._admittance(cc)
            if y is None:
                return
            c1, c2 = self._idx(cc.get('node1')), self._idx(cc.get('node2'))
            if c1 >= 0:
                A[row, c1] += coeff * y
            if c2 >= 0:
                A[row, c2] -= coeff * y
        elif t in self.VSOURCE_TYPES:
            k = self.vsource_index[ctrl_id] + self.n
            A[row, k] += coeff
        elif t == 'I':
            b[row] -= coeff * self._phasor(cc)
        elif t == 'VCCS':
            cn1, cn2 = self._ctrl_nodes(cc)
            if cn1 is None:
                return
            gm = float(cc.get('value') or 0.0)
            c1, c2 = self._idx(cn1), self._idx(cn2)
            if c1 >= 0:
                A[row, c1] += coeff * gm
            if c2 >= 0:
                A[row, c2] -= coeff * gm
        elif t == 'CCCS':
            self._add_ctrl_current(A, b, row, coeff * float(cc.get('value') or 0.0),
                                   cc.get('control_component'), depth + 1)
        elif t == 'GND':
            self.errors.append(_err('err.ac.ctrl_gnd', ctrl_id))
        else:
            self.errors.append(_err('err.ac.ctrl_unsupported', ctrl_id, t))

    def _ac_eval_current(self, x, ctrl_id, nv, depth=0):
        if depth > 30:
            return 0j
        cc = self._lookup(ctrl_id)
        if cc is None:
            return 0j
        t = cc.get('type')
        if t in self.RESISTOR_TYPES or t in ('C', 'L'):
            y = self._admittance(cc)
            if y is None:
                return 0j
            return y * (nv.get(cc.get('node1'), 0j) - nv.get(cc.get('node2'), 0j))
        if t in self.VSOURCE_TYPES:
            return complex(x[self.vsource_index[ctrl_id] + self.n])
        if t == 'I':
            return self._phasor(cc)
        if t == 'VCCS':
            cn1, cn2 = self._ctrl_nodes(cc)
            if cn1 is None:
                return 0j
            return float(cc.get('value') or 0.0) * (nv.get(cn1, 0j) - nv.get(cn2, 0j))
        if t == 'CCCS':
            return float(cc.get('value') or 0.0) * self._ac_eval_current(
                x, cc.get('control_component'), nv, depth + 1)
        return 0j

    def solve(self):
        n, m = self.n, self.m
        size = n + m
        if size == 0:
            return {'ok': False, 'errors': [_err('err.ac.empty')], 'warnings': self.warnings}
        if self.errors:
            return {'ok': False, 'errors': self.errors, 'warnings': self.warnings}

        A = np.zeros((size, size), dtype=complex)
        b = np.zeros(size, dtype=complex)

        for c in self.solve_components:
            t = c.get('type')
            if t in ('GND', 'OC'):
                continue
            n1, n2 = self._idx(c.get('node1')), self._idx(c.get('node2'))
            cid = c.get('id')

            if t in self.RESISTOR_TYPES or t in ('C', 'L'):
                y = self._admittance(c)
                if y is None:
                    continue
                if n1 >= 0:
                    A[n1, n1] += y
                if n2 >= 0:
                    A[n2, n2] += y
                if n1 >= 0 and n2 >= 0:
                    A[n1, n2] -= y
                    A[n2, n1] -= y

            elif t == 'I':
                ip = self._phasor(c)
                if n1 >= 0:
                    b[n1] -= ip
                if n2 >= 0:
                    b[n2] += ip

            elif t == 'V':
                k = self.vsource_index[cid] + n
                if n1 >= 0:
                    A[n1, k] += 1
                if n2 >= 0:
                    A[n2, k] -= 1
                if n1 >= 0:
                    A[k, n1] += 1
                if n2 >= 0:
                    A[k, n2] -= 1
                b[k] = self._phasor(c)

            elif t == 'VCCS':
                gm = float(c.get('value') or 0.0)
                cn1, cn2 = self._ctrl_nodes(c)
                if cn1 is None:
                    continue
                c1, c2 = self._idx(cn1), self._idx(cn2)
                for ni, s in ((n1, 1.0), (n2, -1.0)):
                    if ni < 0:
                        continue
                    if c1 >= 0:
                        A[ni, c1] += s * gm
                    if c2 >= 0:
                        A[ni, c2] -= s * gm

            elif t == 'VCVS':
                k = self.vsource_index[cid] + n
                mu = float(c.get('value') or 0.0)
                if n1 >= 0:
                    A[n1, k] += 1
                if n2 >= 0:
                    A[n2, k] -= 1
                if n1 >= 0:
                    A[k, n1] += 1
                if n2 >= 0:
                    A[k, n2] -= 1
                cn1, cn2 = self._ctrl_nodes(c)
                if cn1 is None:
                    continue
                c1, c2 = self._idx(cn1), self._idx(cn2)
                if c1 >= 0:
                    A[k, c1] -= mu
                if c2 >= 0:
                    A[k, c2] += mu

            elif t == 'CCCS':
                beta = float(c.get('value') or 0.0)
                self._add_ctrl_current(A, b, n1, beta, c.get('control_component'))
                self._add_ctrl_current(A, b, n2, -beta, c.get('control_component'))

            elif t == 'CCVS':
                k = self.vsource_index[cid] + n
                gamma = float(c.get('value') or 0.0)
                if n1 >= 0:
                    A[n1, k] += 1
                if n2 >= 0:
                    A[n2, k] -= 1
                if n1 >= 0:
                    A[k, n1] += 1
                if n2 >= 0:
                    A[k, n2] -= 1
                self._add_ctrl_current(A, b, k, -gamma, c.get('control_component'))

            else:
                self.errors.append(_err('err.ac.unknown_type', cid, t))

        if self.errors:
            return {'ok': False, 'errors': self.errors, 'warnings': self.warnings}

        if np.linalg.matrix_rank(A) < size:
            return {'ok': False, 'warnings': self.warnings, 'errors': [
                _err('err.ac.singular')]}

        try:
            x = np.linalg.solve(A, b)
        except np.linalg.LinAlgError as e:
            return {'ok': False, 'errors': [_err('err.ac.solve_fail', str(e))],
                    'warnings': self.warnings}

        if not np.all(np.isfinite(x)):
            return {'ok': False, 'errors': [_err('err.ac.nonfinite')],
                    'warnings': self.warnings}

        nv = {nd: complex(x[i]) for nd, i in self.node_index.items()}
        nv[self.ground] = 0j
        for nd, rep in getattr(self, 'node_alias', {}).items():
            if nd in nv:
                continue
            seen, tgt = 0, rep
            while tgt in self.node_alias and seen < 32:
                tgt = self.node_alias[tgt]
                seen += 1
            nv[nd] = nv.get(tgt, 0j)

        vph, iph = {}, {}
        for c in self.solve_components:
            t = c.get('type')
            if t == 'GND':
                continue
            cid = c.get('id')
            v1 = nv.get(c.get('node1'), 0j)
            v2 = nv.get(c.get('node2'), 0j)
            vph[cid] = v1 - v2
            if t in self.RESISTOR_TYPES or t in ('C', 'L'):
                y = self._admittance(c)
                iph[cid] = 0j if y is None else y * (v1 - v2)
            elif t in self.VSOURCE_TYPES:
                iph[cid] = complex(x[self.vsource_index[cid] + n])
            elif t == 'I':
                iph[cid] = self._phasor(c)
            elif t == 'VCCS':
                cn1, cn2 = self._ctrl_nodes(c)
                iph[cid] = 0j if cn1 is None else float(c.get('value') or 0.0) * (
                    nv.get(cn1, 0j) - nv.get(cn2, 0j))
            elif t == 'CCCS':
                iph[cid] = float(c.get('value') or 0.0) * self._ac_eval_current(
                    x, c.get('control_component'), nv)
            elif t == 'OC':
                iph[cid] = 0j

        # 电位器：两段串联，对外按整体元件输出
        pot_power = {}
        for cid, (seg_a, seg_b, pn1, pn2) in self.pot_map.items():
            p = 0.0
            for sid in (seg_a, seg_b):
                if not sid:
                    continue
                seg = self.comp_by_id.get(sid)
                if seg is None:
                    continue
                si = iph.get(sid, 0j)
                p += 0.5 * abs(si) ** 2 * float(seg.get('value') or 0.0)
            vph[cid] = nv.get(pn1, 0j) - nv.get(pn2, 0j)
            iph[cid] = iph.get(seg_a, 0j)
            pot_power[cid] = p
            for sid in (seg_a, seg_b):
                if sid:
                    vph.pop(sid, None)
                    iph.pop(sid, None)

        comps_out = []
        total_p = total_q = 0.0
        gen_p = gen_q = 0.0
        for c in self.components:
            t = c.get('type')
            if t == 'GND':
                continue
            cid = c.get('id')
            v = vph.get(cid, 0j)
            i = iph.get(cid, 0j)
            if cid in self.pot_map:
                p = pot_power.get(cid, 0.0)
                q = 0.0
            else:
                s = 0.5 * v * i.conjugate()
                p, q = s.real, s.imag
            smag = math.hypot(p, q)
            passive = (t in self.RESISTOR_TYPES or t in ('C', 'L')
                       or cid in self.pot_map)
            if passive:
                total_p += p
                total_q += q
            else:
                gen_p -= p
                gen_q -= q
            comps_out.append({
                'id': cid,
                'type': t,
                'value': c.get('value'),
                'terminal_a': c.get('node1'),
                'terminal_b': c.get('node2'),
                'voltage': _pack(v),
                'current': _pack(i),
                'power': {
                    'P': _finite(p),
                    'Q': _finite(q),
                    'S': _finite(smag),
                    'pf': _finite(abs(p) / smag) if smag > 1e-15 else None,
                },
                'is_passive': passive,
                'is_pot': cid in self.pot_map,
            })

        nodes_out = []
        for nd in sorted(nv.keys(), key=lambda s: (str(s) != self.ground, str(s))):
            nodes_out.append({'node': nd, 'voltage': _pack(nv[nd])})

        smag_t = math.hypot(total_p, total_q)
        nature = 'resistive'
        if abs(total_q) > 1e-9 * max(1.0, abs(total_p)):
            nature = 'inductive' if total_q > 0 else 'capacitive'
        smag_g = math.hypot(gen_p, gen_q)

        return {
            'ok': True,
            'errors': [],
            'warnings': self.warnings,
            'freq': _finite(self.freq, 6),
            'omega': _finite(self.omega, 6),
            'node_voltages': nodes_out,
            'components': comps_out,
            'total': {
                'P': _finite(total_p),
                'Q': _finite(total_q),
                'S': _finite(smag_t),
                'pf': _finite(abs(total_p) / smag_t) if smag_t > 1e-15 else None,
                'nature': nature,
            },
            'generated': {
                'P': _finite(gen_p),
                'Q': _finite(gen_q),
                'S': _finite(smag_g),
                'pf': _finite(abs(gen_p) / smag_g) if smag_g > 1e-15 else None,
            },
        }


def solve_ac(components, ground_node, freq):

    return ACSolver(components, ground_node, freq).solve()