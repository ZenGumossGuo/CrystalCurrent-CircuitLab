import copy
import math

import numpy as np

from circuit_expr import compile_component, EvalError


def _err(key, *args):
    """可国际化错误：返回 {key, args}，由前端 i18nMsg() 按当前语言翻译。"""
    return {'key': key, 'args': list(args)}


class CircuitSolver:
    """改进节点分析法 (MNA) 求解器。

    支持元件类型:
      R    电阻            (value=阻值 Ohm)
      V    独立电压源      (value=电压 V, node1=+, node2=-)
      I    独立电流源      (value=电流 A, 从 node1 流向 node2)
      VCVS 压控电压源      (value=放大倍数, control_nodes=[c1,c2])
      VCCS 压控电流源      (value=跨导 S,   control_nodes=[c1,c2])
      CCVS 流控电压源      (value=跨阻 Ohm, control_component=元件id)
      CCCS 流控电流源      (value=电流比,   control_component=元件id)
      GND  参考地          (该引脚所在结点为 0V)

    支路电流约定: 从 node1 经元件流向 node2。
    """

    VSOURCE_TYPES = ('V', 'VCVS', 'CCVS')
    RESISTOR_TYPES = ('R', 'R0', 'RV', 'RV0')
    POT_TYPES = ('RP',)
    SWITCH_TYPES = ('SW1', 'SW2')

    def __init__(self, components, ground_node):
        self.components = components
        self.errors = []
        self.pot_map = {}

        comps = self._expand_potentiometers(components)
        comps = self._apply_switches(comps, 0.0)
        self.solve_components = comps

        nodes = set()
        for c in comps:
            if c.get('type') == 'GND':
                continue
            nodes.add(c.get('node1'))
            nodes.add(c.get('node2'))
            for cn in c.get('control_nodes', []) or []:
                nodes.add(cn)
        nodes.discard(None)

        if ground_node not in nodes:
            if any(c.get('type') == 'OC' for c in comps):
                self.errors.append(_err('err.solver.oc_need_gnd'))
            elif nodes:
                ground_node = sorted(nodes)[0]

        self.ground = ground_node
        nodes.discard(ground_node)
        self.node_list = sorted(nodes)
        self.node_index = {n: i for i, n in enumerate(self.node_list)}
        self.n = len(self.node_list)

        self.vsources = [c for c in comps if c.get('type') in self.VSOURCE_TYPES]
        self.vsource_index = {c['id']: i for i, c in enumerate(self.vsources)}
        self.m = len(self.vsources)

        self.comp_by_id = {c['id']: c for c in comps}
        self._src_cache = {}
        self._inst = {}

    @staticmethod
    def _clamp_pos(v):
        try:
            p = float(v)
        except (TypeError, ValueError):
            return 0.5
        if not math.isfinite(p):
            return 0.5
        return min(1.0, max(0.0, p))

    def _expand_potentiometers(self, components):
        """把三端电位器 RP 展开成两个串联电阻。

        抽头位置 pos 为滑片到 node1 的比例 (0~1)：
          R1 = value*pos     (node1 - node3)
          R2 = value*(1-pos) (node3 - node2)
        pos=0/1 时滑片分别与 node1/node2 短接，做结点合并；
        node3 悬空时整体退化为两端电阻。
        """
        alias = {}
        pots = []
        for c in components:
            if c.get('type') not in self.POT_TYPES:
                continue
            pos = self._clamp_pos(c.get('pos'))
            n1, n2, n3 = c.get('node1'), c.get('node2'), c.get('node3')
            pots.append((c, pos))
            if n3 is None:
                continue
            if pos <= 1e-9 and n1 is not None:
                alias[n3] = n1
            elif pos >= 1.0 - 1e-9 and n2 is not None:
                alias[n3] = n2
        self.node_alias = alias

        def resolve(nd):
            seen = 0
            while nd in alias and seen < 32:
                nd = alias[nd]
                seen += 1
            return nd

        out = []
        for c in components:
            if c.get('type') in self.POT_TYPES:
                continue
            c2 = dict(c)
            if 'node1' in c2:
                c2['node1'] = resolve(c2.get('node1'))
            if 'node2' in c2:
                c2['node2'] = resolve(c2.get('node2'))
            if c2.get('control_nodes'):
                c2['control_nodes'] = [resolve(x) for x in c2['control_nodes']]
            out.append(c2)

        for c, pos in pots:
            cid = c.get('id')
            try:
                total = float(c.get('value') or 0.0)
            except (TypeError, ValueError):
                total = 0.0
            if total <= 0:
                self.errors.append(_err('err.solver.pot_total_zero', cid))
                continue
            n1, n2 = resolve(c.get('node1')), resolve(c.get('node2'))
            n3 = c.get('node3')
            n3 = None if n3 is None else resolve(n3)
            seg_a, seg_b = cid + "-a", cid + "-b"
            if n3 is None or n3 == n1 or n3 == n2:
                out.append({'id': seg_a, 'type': 'R', 'value': total,
                            'node1': n1, 'node2': n2})
                self.pot_map[cid] = (seg_a, None, n1, n2)
            else:
                out.append({'id': seg_a, 'type': 'R', 'value': total * pos,
                            'node1': n1, 'node2': n3})
                out.append({'id': seg_b, 'type': 'R', 'value': total * (1.0 - pos),
                            'node1': n3, 'node2': n2})
                self.pot_map[cid] = (seg_a, seg_b, n1, n2)
        return out

    @staticmethod
    def _switch_action(c, time):
        """开关在 time 时刻的闭合关系：返回 (a, b) 表示 a-b 短接；None 表示断开。

        SW1：f=0 断开，f≠0 闭合；
        SW2：f=1 公共端接接头 1（node1-node2），f=-1 接接头 2（node1-node3），f=0 断开。
        """
        try:
            fn = compile_component(c)
            val = float(fn(time))
        except (EvalError, TypeError, ValueError):
            return None
        except Exception:
            return None
        if not math.isfinite(val):
            return None
        n1, n2, n3 = c.get('node1'), c.get('node2'), c.get('node3')
        if c.get('type') == 'SW1':
            return (n1, n2) if abs(val) > 1e-9 else None
        if abs(val - 1.0) <= 1e-9:
            return (n1, n2)
        if abs(val + 1.0) <= 1e-9:
            return (n1, n3)
        return None

    def _apply_switches(self, components, time):
        """按 time 时刻开关状态展开：闭合用 0V 电压源短接，断开直接移除。"""
        out = []
        for c in components:
            if c.get('type') not in self.SWITCH_TYPES:
                out.append(c)
                continue
            pair = self._switch_action(c, time)
            if pair is None:
                continue
            a, b = pair
            if a is None or b is None or a == b:
                continue
            out.append({'id': c.get('id'), 'type': 'V', 'value': 0.0,
                        'node1': a, 'node2': b})
        return out

    def _lookup(self, cid):
        """按元件 id 取展开后的元件；电位器重定向到其第一段。"""
        c = self.comp_by_id.get(cid)
        if c is not None:
            return c
        seg = self.pot_map.get(cid)
        if seg:
            return self.comp_by_id.get(seg[0])
        return None

    def _idx(self, node):
        return self.node_index.get(node, -1)

    def _ctrl_nodes(self, c):
        """返回受控源控制支路的两端结点 (node1, node2)。
        所有受控源均通过 control_component 指定控制支路元件。"""
        ctrl = self._lookup(c.get('control_component'))
        if ctrl is None:
            self.errors.append(_err('err.solver.ctrl_missing', c['id'], c.get('control_component')))
            return None, None
        return ctrl.get('node1'), ctrl.get('node2')

    def _add_ctrl_current(self, A, b, row, coeff, ctrl_id, depth=0):
        """把 coeff * I_ctrl(从 ctrl 元件 node1 流向 node2) 贡献到方程行 row 的左边。"""
        if row < 0:
            return
        if depth > 30:
            self.errors.append(_err('err.solver.ctrl_depth', ctrl_id))
            return
        cc = self._lookup(ctrl_id)
        if cc is None:
            self.errors.append(_err('err.solver.ctrl_comp_missing', ctrl_id))
            return
        t = cc.get('type')
        if t in self.RESISTOR_TYPES:
            if cc['value'] == 0:
                self.errors.append(_err('err.solver.ctrl_comp_zero', ctrl_id))
                return
            g = 1.0 / cc['value']
            c1, c2 = self._idx(cc['node1']), self._idx(cc['node2'])
            if c1 >= 0:
                A[row, c1] += coeff * g
            if c2 >= 0:
                A[row, c2] -= coeff * g
        elif t in self.VSOURCE_TYPES:
            k = self.vsource_index[ctrl_id] + self.n
            A[row, k] += coeff
        elif t == 'I':
            b[row] -= coeff * self._inst.get(ctrl_id, cc.get('value', 0.0))
        elif t == 'VCCS':
            gm = cc['value']
            cn1, cn2 = self._ctrl_nodes(cc)
            if cn1 is None:
                return
            c1, c2 = self._idx(cn1), self._idx(cn2)
            if c1 >= 0:
                A[row, c1] += coeff * gm
            if c2 >= 0:
                A[row, c2] -= coeff * gm
        elif t == 'CCCS':
            self._add_ctrl_current(A, b, row, coeff * cc['value'],
                                   cc.get('control_component'), depth + 1)
        elif t == 'GND':
            self.errors.append(_err('err.solver.ctrl_gnd', ctrl_id))
        else:
            self.errors.append(_err('err.solver.ctrl_unsupported', ctrl_id, t))

    def _append_error(self, msg):
        if msg not in self.errors:
            self.errors.append(msg)

    def _source_value(self, c, time):
        """按 mode 求独立源在 time 时刻的值（V 与 I 共用）。"""
        cid = c.get('id')
        fn = self._src_cache.get(cid)
        if fn is None:
            try:
                fn = compile_component(c)
            except EvalError as ex:
                self._append_error(_err('err.solver.comp_expr', cid, ex.as_dict()))
                fn = lambda tv: 0.0
            self._src_cache[cid] = fn
        try:
            return fn(time)
        except EvalError as ex:
            self._append_error(_err('err.solver.comp_expr', cid, ex.as_dict()))
            return 0.0

    def solve(self, time=0.0):
        self._inst = {}
        for c in self.solve_components:
            if c.get('type') in ('V', 'I'):
                self._inst[c['id']] = self._source_value(c, time)
        n, m = self.n, self.m
        size = n + m
        if size == 0:
            return {'ok': False, 'errors': [_err('err.solver.empty_or_gnd')]}

        A = np.zeros((size, size))
        b = np.zeros(size)

        for c in self.solve_components:
            t = c.get('type')
            if t == 'GND' or t == 'OC':
                continue
            n1, n2 = self._idx(c.get('node1')), self._idx(c.get('node2'))
            val = c.get('value', 0.0)
            cid = c['id']

            if t == 'V' or t == 'I':
                val = self._inst.get(cid, val)

            if t in self.RESISTOR_TYPES:
                if val == 0:
                    self.errors.append(_err('err.solver.zero_r_solve', cid))
                    continue
                g = 1.0 / val
                if n1 >= 0:
                    A[n1, n1] += g
                if n2 >= 0:
                    A[n2, n2] += g
                if n1 >= 0 and n2 >= 0:
                    A[n1, n2] -= g
                    A[n2, n1] -= g

            elif t == 'I':
                if n1 >= 0:
                    b[n1] -= val
                if n2 >= 0:
                    b[n2] += val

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
                b[k] = val

            elif t == 'VCCS':
                gm = val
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
                if n1 >= 0:
                    A[n1, k] += 1
                if n2 >= 0:
                    A[n2, k] -= 1
                if n1 >= 0:
                    A[k, n1] += 1
                if n2 >= 0:
                    A[k, n2] -= 1
                mu = val
                cn1, cn2 = self._ctrl_nodes(c)
                if cn1 is None:
                    continue
                c1, c2 = self._idx(cn1), self._idx(cn2)
                if c1 >= 0:
                    A[k, c1] -= mu
                if c2 >= 0:
                    A[k, c2] += mu

            elif t == 'CCCS':
                beta = val
                self._add_ctrl_current(A, b, n1, beta, c.get('control_component'))
                self._add_ctrl_current(A, b, n2, -beta, c.get('control_component'))

            elif t == 'CCVS':
                k = self.vsource_index[cid] + n
                if n1 >= 0:
                    A[n1, k] += 1
                if n2 >= 0:
                    A[n2, k] -= 1
                if n1 >= 0:
                    A[k, n1] += 1
                if n2 >= 0:
                    A[k, n2] -= 1
                gamma = val
                self._add_ctrl_current(A, b, k, -gamma, c.get('control_component'))

            else:
                self.errors.append(_err('err.solver.unknown_type', cid, t))

        if self.errors:
            return {'ok': False, 'errors': self.errors}

        if np.linalg.matrix_rank(A) < size:
            return {'ok': False, 'errors': [_err('err.solver.singular')]}

        try:
            x = np.linalg.solve(A, b)
        except np.linalg.LinAlgError as e:
            return {'ok': False, 'errors': [_err('err.solver.solve_fail', str(e))]}

        if not np.all(np.isfinite(x)):
            return {'ok': False, 'errors': [_err('err.solver.nonfinite')]}

        node_voltages = {nd: float(x[i]) for nd, i in self.node_index.items()}
        node_voltages[self.ground] = 0.0
        for nd, rep in getattr(self, 'node_alias', {}).items():
            if nd in node_voltages:
                continue
            seen, tgt = 0, rep
            while tgt in self.node_alias and seen < 32:
                tgt = self.node_alias[tgt]
                seen += 1
            node_voltages[nd] = node_voltages.get(tgt, 0.0)

        comp_currents = {}
        comp_voltages = {}
        for c in self.solve_components:
            t = c.get('type')
            if t == 'GND':
                continue
            cid = c['id']
            v1 = node_voltages.get(c.get('node1'), 0.0)
            v2 = node_voltages.get(c.get('node2'), 0.0)
            comp_voltages[cid] = v1 - v2
            if t in self.RESISTOR_TYPES:
                comp_currents[cid] = (v1 - v2) / c['value'] if c['value'] != 0 else 0.0
            elif t in self.VSOURCE_TYPES:
                comp_currents[cid] = float(x[self.vsource_index[cid] + n])
            elif t == 'I':
                comp_currents[cid] = self._inst.get(cid, c.get('value', 0.0))
            elif t == 'VCCS':
                cn1, cn2 = self._ctrl_nodes(c)
                if cn1 is not None:
                    cv1 = node_voltages.get(cn1, 0.0)
                    cv2 = node_voltages.get(cn2, 0.0)
                    comp_currents[cid] = c['value'] * (cv1 - cv2)
                else:
                    comp_currents[cid] = 0.0
            elif t == 'CCCS':
                comp_currents[cid] = c['value'] * self._eval_current(
                    x, c.get('control_component'), node_voltages)
            elif t == 'OC':
                comp_currents[cid] = 0.0

        # 电位器：两段串联，对外按整体元件输出（电流取 node1 侧流入值）
        self.pot_powers = {}
        for cid, (seg_a, seg_b, pn1, pn2) in self.pot_map.items():
            v1 = node_voltages.get(pn1, 0.0)
            v2 = node_voltages.get(pn2, 0.0)
            i_pot = comp_currents.get(seg_a, 0.0)
            p_pot = 0.0
            for sid in (seg_a, seg_b):
                if not sid:
                    continue
                seg = self.comp_by_id.get(sid)
                if seg is None:
                    continue
                si = comp_currents.get(sid, 0.0)
                p_pot += si * si * seg['value']
            comp_voltages[cid] = v1 - v2
            comp_currents[cid] = i_pot
            self.pot_powers[cid] = p_pot
            for sid in (seg_a, seg_b):
                if sid:
                    comp_voltages.pop(sid, None)
                    comp_currents.pop(sid, None)

        comp_powers = {}
        for c in self.components:
            t = c.get('type')
            if t == 'GND':
                continue
            cid = c['id']
            v = comp_voltages.get(cid, 0.0)
            i = comp_currents.get(cid, 0.0)
            comp_powers[cid] = self.pot_powers.get(cid, v * i)

        return {
            'ok': True,
            'node_voltages': node_voltages,
            'component_currents': comp_currents,
            'component_voltages': comp_voltages,
            'component_powers': comp_powers,
            'total_power': sum(comp_powers.values()),
            'errors': [],
        }

    def _eval_current(self, x, ctrl_id, node_voltages, depth=0):
        if depth > 30:
            return 0.0
        cc = self._lookup(ctrl_id)
        if cc is None:
            return 0.0
        t = cc.get('type')
        if t in self.RESISTOR_TYPES:
            v1 = node_voltages.get(cc['node1'], 0.0)
            v2 = node_voltages.get(cc['node2'], 0.0)
            return (v1 - v2) / cc['value'] if cc['value'] != 0 else 0.0
        if t in self.VSOURCE_TYPES:
            return float(x[self.vsource_index[ctrl_id] + self.n])
        if t == 'I':
            return self._inst.get(ctrl_id, cc.get('value', 0.0))
        if t == 'VCCS':
            cn1, cn2 = self._ctrl_nodes(cc)
            if cn1 is not None:
                cv1 = node_voltages.get(cn1, 0.0)
                cv2 = node_voltages.get(cn2, 0.0)
                return cc['value'] * (cv1 - cv2)
            return 0.0
        if t == 'CCCS':
            return cc['value'] * self._eval_current(
                x, cc.get('control_component'), node_voltages, depth + 1)
        return 0.0


def solve_circuit(components, ground_node, time=0.0):
    from circuit_theorems import preprocess_storage
    return CircuitSolver(preprocess_storage(components), ground_node).solve(time)

def solve_for_param(components, ground_node, param_id, known_type, known_id, known_value, known_node2=None, precision=6):
    """调整 param_id 元件的 value，使已知量等于 known_value。
    known_type: 'node_voltage' | 'comp_voltage' | 'comp_current'
    known_id: 结点名或元件ID
    known_node2: 对于 node_voltage，可选第二结点（求电压差）
    precision: 保留小数位 (>=0)，用于推导收敛阈值
    """
    import math
    precision = max(0, min(15, int(precision)))
    tol = max(1e-15, 10.0 ** (-(precision + 3)))

    def evaluate(param_val):
        comps = [dict(c) for c in components]
        for c in comps:
            if c['id'] == param_id:
                c['value'] = param_val
        r = solve_circuit(comps, ground_node)
        if not r['ok']:
            return None
        if known_type == 'node_voltage':
            v1 = r['node_voltages'].get(known_id, 0.0)
            if known_node2:
                v2 = r['node_voltages'].get(known_node2, 0.0)
                return v1 - v2
            return v1
        elif known_type == 'comp_voltage':
            return r['component_voltages'].get(known_id, 0.0)
        elif known_type == 'comp_current':
            return r['component_currents'].get(known_id, 0.0)
        return None

    target = known_value
    points = []
    for i in range(400):
        v = 10.0 ** (-4 + 8 * i / 399)
        f = evaluate(v)
        if f is not None and math.isfinite(f):
            points.append((v, f))

    solutions = []
    for i in range(len(points) - 1):
        v1, f1 = points[i]
        v2, f2 = points[i + 1]
        if (f1 - target) * (f2 - target) <= 0:
            lo, hi = v1, v2
            f_lo, f_hi = f1, f2
            for _ in range(100):
                mid = (lo + hi) / 2
                f_mid = evaluate(mid)
                if f_mid is None:
                    break
                if abs(f_mid - target) < tol:
                    solutions.append(mid)
                    break
                if (f_lo - target) * (f_mid - target) < 0:
                    hi = mid
                    f_hi = f_mid
                else:
                    lo = mid
                    f_lo = f_mid
            else:
                solutions.append((lo + hi) / 2)

    if solutions:
        results = []
        for s in solutions:
            results.append({'param_value': s, 'known_result': evaluate(s)})
        return {'ok': True, 'solutions': results, 'param_value': results[0]['param_value'], 'known_result': results[0]['known_result']}

    return {'ok': False, 'errors': [_err('err.solver.param_no_solution')]}

def compute_equiv_resistance(components, ground_node, node_a, node_b):
    """计算 node_a 和 node_b 之间的等效电阻。
    方法：将所有独立源置零（V→0, I→0），受控源保留，
    在两端施加 1A 测试电流源（从 node_a 流向 node_b），
    求解后 R_eq = (V_a - V_b) / 1A。
    """
    if not node_a or not node_b:
        return {'ok': False, 'errors': [_err('err.specify_nodes')]}
    if node_a == node_b:
        return {'ok': False, 'errors': [_err('err.same_nodes')], 'resistance': 0.0}

    comps = []
    for c in components:
        c2 = dict(c)
        if c2.get('type') in ('V', 'I'):
            c2['value'] = 0.0
        comps.append(c2)
    comps.append({
        'id': '_test_I', 'type': 'I', 'value': 1.0,
        'node1': node_b, 'node2': node_a
    })

    r = solve_circuit(comps, ground_node)
    if not r['ok']:
        return {'ok': False, 'errors': r.get('errors') or [_err('err.solver.solve_fail_generic')]}

    va = r['node_voltages'].get(node_a, 0.0)
    vb = r['node_voltages'].get(node_b, 0.0)
    r_eq = va - vb

    return {
        'ok': True,
        'resistance': r_eq,
        'node_a': node_a,
        'node_b': node_b,
        'test_current': 1.0,
        'test_voltage': r_eq,
    }

def _geo_mesh_faces(comps, geometry):
    """按平面图面遍历识别几何网孔（同手机版算法）。

    顶点取元件引脚与导线端点的真实坐标（按容差合并），几何边包含元件边
    与导线边；遍历平面图的面之后，只把元件边计入网孔矩阵 B，导线边仅用于
    构形。这样网孔形状与画面上的方格一致。
    返回 (B, geos, reason)：B 为 n_branches×n_meshes 的 0/±1 矩阵，
    geos 为每个网孔的中心与半径；识别失败时 B 为 None。
    """
    if not isinstance(geometry, dict):
        return None, None, '缺少几何数据'
    pins = geometry.get('pins')
    wires = geometry.get('wires') or []
    if not isinstance(pins, dict):
        return None, None, '缺少引脚坐标'

    tol = 12.0
    gx = []
    gy = []

    def _vid(x, y):
        for i in range(len(gx)):
            if math.hypot(gx[i] - x, gy[i] - y) <= tol:
                return i
        gx.append(x)
        gy.append(y)
        return len(gx) - 1

    nb = len(comps)
    raw_a = []
    raw_b = []
    for c in comps:
        pl = pins.get(c.get('id'))
        if not isinstance(pl, (list, tuple)) or len(pl) < 2:
            return None, None, '缺少元件 %s 的引脚坐标' % c.get('id')
        try:
            p0 = (float(pl[0][0]), float(pl[0][1]))
            p1 = (float(pl[1][0]), float(pl[1][1]))
        except (TypeError, ValueError, IndexError):
            return None, None, '元件 %s 引脚坐标非法' % c.get('id')
        raw_a.append(_vid(p0[0], p0[1]))
        raw_b.append(_vid(p1[0], p1[1]))

    for w in wires:
        try:
            q0 = (float(w[0][0]), float(w[0][1]))
            q1 = (float(w[1][0]), float(w[1][1]))
        except (TypeError, ValueError, IndexError):
            continue
        raw_a.append(_vid(q0[0], q0[1]))
        raw_b.append(_vid(q1[0], q1[1]))

    # ges: (起点, 终点, 元件下标或 -1)，跳过零长度边
    ges = []
    for e in range(len(raw_a)):
        if raw_a[e] == raw_b[e]:
            continue
        ges.append((raw_a[e], raw_b[e], e if e < nb else -1))

    nv = len(gx)
    ne = len(ges)
    if nv < 3 or ne < 3:
        return None, None, '结点或支路过少'
    if ne - nv + 1 < 1:
        return None, None, '无独立网孔'

    ea = [g[0] for g in ges]
    eb = [g[1] for g in ges]

    nbr = [[] for _ in range(nv)]
    for e in range(ne):
        nbr[ea[e]].append(e)
        nbr[eb[e]].append(e)

    seen = [False] * nv
    seen[0] = True
    stack = [0]
    while stack:
        u = stack.pop()
        for e in nbr[u]:
            w = eb[e] if ea[e] == u else ea[e]
            if not seen[w]:
                seen[w] = True
                stack.append(w)
    if not all(seen):
        return None, None, '电路不连通'

    for i in range(nv):
        def _key(e, ci=i):
            o = eb[e] if ea[e] == ci else ea[e]
            return (math.atan2(gy[o] - gy[ci], gx[o] - gx[ci]), e)
        nbr[i].sort(key=_key)

    used = [False] * (2 * ne)
    face_verts = []
    face_edges = []
    face_dirs = []
    for j in range(ne):
        for d in (0, 1):
            u0 = ea[j] if d == 0 else eb[j]
            v0 = eb[j] if d == 0 else ea[j]
            if used[j * 2 + d]:
                continue
            verts = []
            edges = []
            dirs = []
            u, v, e = u0, v0, j
            guard = 0
            while guard < 2 * ne + 4:
                h = e * 2 + (0 if u == ea[e] else 1)
                if used[h]:
                    break
                used[h] = True
                verts.append(u)
                edges.append(e)
                dirs.append(1 if u == ea[e] else -1)
                lst = nbr[v]
                if e not in lst:
                    break
                pos = lst.index(e)
                nxt = lst[(pos + 1) % len(lst)]
                w = eb[nxt] if ea[nxt] == v else ea[nxt]
                u, v, e = v, w, nxt
                guard += 1
            if verts:
                face_verts.append(verts)
                face_edges.append(edges)
                face_dirs.append(dirs)

    def _area2(vts):
        s = 0.0
        for i in range(len(vts)):
            a = vts[i]
            b = vts[(i + 1) % len(vts)]
            s += gx[a] * gy[b] - gx[b] * gy[a]
        return s / 2.0

    areas = [abs(_area2(v)) for v in face_verts]
    if not areas:
        return None, None, '未识别出面'
    outer = max(range(len(areas)), key=lambda i: areas[i])
    cand = [i for i in range(len(areas)) if i != outer and areas[i] > 1e-6]
    cand.sort(key=lambda i: areas[i])
    expected = ne - nv + 1
    if expected < 1 or len(cand) < expected:
        return None, None, '有效面 %d 个，需要 %d 个' % (len(cand), expected)

    n_meshes = expected
    B = [[0.0] * n_meshes for _ in range(nb)]
    geos = []
    for mi in range(n_meshes):
        fi = cand[mi]
        vts = face_verts[fi]
        for pi, e in enumerate(face_edges[fi]):
            bi = ges[e][2]
            if bi >= 0:
                B[bi][mi] += face_dirs[fi][pi]
        if _area2(vts) < -1e-6:
            for bi in range(nb):
                B[bi][mi] = -B[bi][mi]
        n = len(vts)
        cx = sum(gx[v] for v in vts) / n
        cy = sum(gy[v] for v in vts) / n
        rmax = 0.0
        for v in vts:
            rmax = max(rmax, math.hypot(gx[v] - cx, gy[v] - cy))
        rin = rmax
        for pi in range(n):
            a = vts[pi]
            b = vts[(pi + 1) % n]
            vx = gx[b] - gx[a]
            vy = gy[b] - gy[a]
            l2 = vx * vx + vy * vy
            if l2 < 1e-12:
                continue
            tt = ((cx - gx[a]) * vx + (cy - gy[a]) * vy) / l2
            tt = max(0.0, min(1.0, tt))
            d = math.hypot(cx - (gx[a] + tt * vx), cy - (gy[a] + tt * vy))
            if d < rin:
                rin = d
        radius = rin * 0.72
        if radius < 14:
            radius = 14
        if rmax > 0 and radius > rmax * 0.6:
            radius = rmax * 0.6
        geos.append({'center_x': cx, 'center_y': cy, 'radius': radius})
    return B, geos, None


def solve_circuit_mesh(components, ground_node, orientations=None, node_positions=None,
                       geometry=None, time=0.0):
    """网孔电流法求解电路。

    对平面电路的独立网孔列 KVL 方程，求解网孔电流。
    支持电阻(R/R0/RV/RV0)、独立电压源(V)、独立电流源(I)，
    以及四类受控源(VCVS/VCCS/CCVS/CCCS)。
    储能元件 C/L 与三端电位器 RP 不适用，自动回退到 MNA。
    orientations 为每个网孔的正方向（+1/-1），缺省全部 +1。
    geometry 给出元件引脚与导线端点坐标时，按平面图面遍历取几何网孔
    （与画面方格一致）；否则退回 BFS 生成树的基本回路。
    """
    comps = [c for c in components if c.get('type') not in ('GND', 'OC')]

    def _fallback(reason_key=None):
        result = solve_circuit(components, ground_node, time)
        if result.get('ok'):
            result['method'] = 'MNA'
            if reason_key:
                result['method_reason'] = reason_key
        result['mesh_currents'] = {}
        result['meshes'] = []
        result['equations'] = []
        result['equation_labels'] = []
        return result

    if any(c.get('type') in ('C', 'L') for c in comps):
        return _fallback('err.mesh.fallback_storage')
    if any(c.get('type') in ('V', 'I') and (c.get('mode') or 'const') == 'func'
           for c in comps):
        return _fallback('err.mesh.fallback_func_source')

    if any(c.get('type') in CircuitSolver.POT_TYPES for c in comps):
        return _fallback('err.mesh.fallback_pot')

    if any(c.get('type') in CircuitSolver.SWITCH_TYPES for c in comps):
        return _fallback('err.mesh.fallback_switch')

    node_set = set()
    for c in comps:
        node_set.add(c['node1'])
        node_set.add(c['node2'])
    node_list = sorted(node_set)
    node_idx = {n: i for i, n in enumerate(node_list)}
    n_nodes = len(node_list)
    n_branches = len(comps)

    if n_branches == 0:
        return {'ok': False, 'errors': [_err('err.no_component')]}


    # 网孔回路矩阵 B (n_branches × n_meshes)：每列 = 一个独立网孔
    mesh_geo = None
    B = None
    n_meshes = 0

    # 优先用引脚/导线真实坐标做平面图面遍历，得到与画面一致的几何网孔
    if geometry:
        B_geo, geos, _reason = _geo_mesh_faces(comps, geometry)
        if B_geo is not None:
            B = np.array(B_geo, dtype=float)
            n_meshes = B.shape[1]
            mesh_geo = geos

    if B is None:
        # 无坐标或几何识别失败：退回 BFS 生成树的基本回路
        # 每条连支 + 树上两端点路径 = 一个基本回路，元素 ±1/0
        from collections import deque
        adj = [[] for _ in range(n_nodes)]
        for j, c in enumerate(comps):
            u = node_idx[c['node1']]
            v = node_idx[c['node2']]
            adj[u].append((v, j))
            adj[v].append((u, j))
        parent = [-1] * n_nodes
        parent_edge = [-1] * n_nodes
        visited = [False] * n_nodes
        visited[0] = True
        q = deque([0])
        while q:
            u = q.popleft()
            for v, j in adj[u]:
                if not visited[v]:
                    visited[v] = True
                    parent[v] = u
                    parent_edge[v] = j
                    q.append(v)
        if not all(visited):
            return _fallback('err.mesh.fallback_disconnected')
        tree_set = set(parent_edge[1:])
        non_tree = [j for j in range(n_branches) if j not in tree_set]
        n_meshes = len(non_tree)
        if n_meshes == 0:
            return _fallback('err.mesh.fallback_no_mesh')

        B = np.zeros((n_branches, n_meshes))
        for k, j_link in enumerate(non_tree):
            cc = comps[j_link]
            u = node_idx[cc['node1']]
            v = node_idx[cc['node2']]
            B[j_link, k] = 1  # 连支沿参考方向 u->v
            # 树路径 v->u = v->lca + lca->u = v->lca + reverse(u->lca)
            nodes_u = {u}
            node = u
            while node != 0 and node != -1:
                node = parent[node]
                nodes_u.add(node)
            v_to_lca = []
            node = v
            while node not in nodes_u:
                pe = parent_edge[node]
                p = parent[node]
                cc2 = comps[pe]
                if node_idx[cc2['node1']] == node and node_idx[cc2['node2']] == p:
                    v_to_lca.append((pe, 1))
                else:
                    v_to_lca.append((pe, -1))
                node = p
            lca = node
            u_to_lca = []
            node = u
            while node != lca:
                pe = parent_edge[node]
                p = parent[node]
                cc2 = comps[pe]
                if node_idx[cc2['node1']] == node and node_idx[cc2['node2']] == p:
                    u_to_lca.append((pe, 1))
                else:
                    u_to_lca.append((pe, -1))
                node = p
            for pe, d in v_to_lca:
                B[pe, k] += d
            for pe, d in u_to_lca:
                B[pe, k] += -d

    mesh_branches = []
    for k in range(n_meshes):
        items = []
        for j in range(n_branches):
            coef = float(B[j, k])
            if abs(coef) > 1e-9:
                items.append({'id': comps[j]['id'], 'type': comps[j]['type'], 'coef': coef})
        mesh_branches.append(items)

    orient = []
    for k in range(n_meshes):
        o = 1
        if orientations and k < len(orientations):
            try:
                o = -1 if float(orientations[k]) < 0 else 1
            except (TypeError, ValueError):
                o = 1
        orient.append(o)
    for k, o in enumerate(orient):
        if o < 0:
            B[:, k] *= -1

    r_indices = [j for j, c in enumerate(comps) if c['type'] in ('R', 'R0', 'RV', 'RV0')]
    v_indices = [j for j, c in enumerate(comps) if c['type'] == 'V']
    i_indices = [j for j, c in enumerate(comps) if c['type'] in ('I', 'VCCS', 'CCCS')]

    # 网孔电阻矩阵 R_mesh = B_r^T @ diag(R) @ B_r
    R_mesh = np.zeros((n_meshes, n_meshes))
    for j in r_indices:
        R_j = comps[j]['value']
        for k in range(n_meshes):
            for m in range(n_meshes):
                R_mesh[k, m] += R_j * B[j, k] * B[j, m]

    # 网孔电压源向量：KVL 给出 R_mesh @ I_mesh = -B_v^T @ V_source
    V_mesh = np.zeros(n_meshes)
    for j in v_indices:
        V_j = comps[j]['value']
        for k in range(n_meshes):
            V_mesh[k] -= V_j * B[j, k]

    # ---------- 受控源：把控制量展开成网孔电流的线性表达式 ----------
    comp_by_id = {c['id']: c for c in comps}
    branch_idx = {c['id']: j for j, c in enumerate(comps)}

    def _ctrl_cur_expr(cid, depth=0):
        """支路电流 I = coef·i_mesh + konst，返回 (coef, konst, err)。"""
        if depth > 20:
            return None, 0.0, 'err.mesh.ctrl_depth'
        c = comp_by_id.get(cid)
        j = branch_idx.get(cid)
        if c is None or j is None:
            return None, 0.0, 'err.mesh.ctrl_missing'
        t = c.get('type')
        if t in ('CCCS', 'VCCS'):
            sub_id = c.get('control_component')
            if not sub_id:
                return None, 0.0, 'err.mesh.ctrl_unset'
            fn = _ctrl_cur_expr if t == 'CCCS' else _ctrl_vol_expr
            sub, k0, err = fn(sub_id, depth + 1)
            if err:
                return None, 0.0, err
            g = float(c.get('value') or 0.0)
            return [g * x for x in sub], g * k0, None
        return [float(B[j, m]) for m in range(n_meshes)], 0.0, None

    def _ctrl_vol_expr(cid, depth=0):
        """支路电压 U = coef·i_mesh + konst，返回 (coef, konst, err)。"""
        if depth > 20:
            return None, 0.0, 'err.mesh.ctrl_depth'
        c = comp_by_id.get(cid)
        j = branch_idx.get(cid)
        if c is None or j is None:
            return None, 0.0, 'err.mesh.ctrl_missing'
        t = c.get('type')
        if t in ('R', 'R0', 'RV', 'RV0'):
            rv = float(c.get('value') or 0.0)
            return [rv * float(B[j, m]) for m in range(n_meshes)], 0.0, None
        if t == 'V':
            return [0.0] * n_meshes, float(c.get('value') or 0.0), None
        if t in ('VCVS', 'CCVS'):
            sub_id = c.get('control_component')
            if not sub_id:
                return None, 0.0, 'err.mesh.ctrl_unset'
            fn = _ctrl_vol_expr if t == 'VCVS' else _ctrl_cur_expr
            sub, k0, err = fn(sub_id, depth + 1)
            if err:
                return None, 0.0, err
            kv = float(c.get('value') or 0.0)
            return [kv * x for x in sub], kv * k0, None
        return None, 0.0, 'err.mesh.ctrl_not_voltage'

    # VCVS/CCVS：受控电压直接代入网孔 KVL
    for j, c in enumerate(comps):
        t = c.get('type')
        if t not in ('VCVS', 'CCVS'):
            continue
        ctrl = c.get('control_component')
        if not ctrl:
            return _fallback('err.mesh.fallback_ctrl_unset')
        fn = _ctrl_cur_expr if t == 'CCVS' else _ctrl_vol_expr
        coef, konst, err = fn(ctrl, 0)
        if err:
            return _fallback(err)
        kv = float(c.get('value') or 0.0)
        for k in range(n_meshes):
            bjk = float(B[j, k])
            if abs(bjk) < 1e-12:
                continue
            for m in range(n_meshes):
                R_mesh[k, m] += bjk * kv * coef[m]
            V_mesh[k] -= bjk * kv * konst

    # 电流源：在网孔内的引入电压未知量；桥接在网孔外的直接取源值
    active_i = []
    bridge_i = []
    for j in i_indices:
        if any(abs(float(B[j, k])) > 1e-12 for k in range(n_meshes)):
            active_i.append(j)
        else:
            bridge_i.append(j)
    for j in bridge_i:
        if comps[j]['type'] != 'I':
            return _fallback('err.mesh.fallback_ctrl_not_voltage')

    # 求解：增广方程组（在网孔内的电流源叠加坡形电压未知量）
    n_i = len(active_i)
    src_eq_coef = []
    src_eq_rhs = []
    if n_i > 0:
        size = n_meshes + n_i
        A_aug = np.zeros((size, size))
        b_aug = np.zeros(size)
        A_aug[:n_meshes, :n_meshes] = R_mesh
        for ii, j in enumerate(active_i):
            src = comps[j]
            for kk in range(n_meshes):
                bij = float(B[j, kk])
                A_aug[kk, n_meshes + ii] = bij
                A_aug[n_meshes + ii, kk] = bij
            b_aug[n_meshes + ii] = float(src.get('value') or 0.0)
            st = src.get('type')
            if st in ('VCCS', 'CCCS'):
                ctrl = src.get('control_component')
                if not ctrl:
                    return _fallback('err.mesh.fallback_ctrl_unset')
                fn = _ctrl_cur_expr if st == 'CCCS' else _ctrl_vol_expr
                coef, konst, err = fn(ctrl, 0)
                if err:
                    return _fallback(err)
                g = float(src.get('value') or 0.0)
                for kk in range(n_meshes):
                    A_aug[n_meshes + ii, kk] -= g * coef[kk]
                b_aug[n_meshes + ii] = g * konst
            src_eq_coef.append([float(A_aug[n_meshes + ii, kk]) for kk in range(n_meshes)])
            src_eq_rhs.append(float(b_aug[n_meshes + ii]))
        b_aug[:n_meshes] = V_mesh
        try:
            x = np.linalg.solve(A_aug, b_aug)
        except np.linalg.LinAlgError:
            return _fallback('err.mesh.fallback_singular')
        if not np.all(np.isfinite(x)):
            return _fallback('err.mesh.fallback_singular')
        I_mesh = x[:n_meshes]
    else:
        try:
            I_mesh = np.linalg.solve(R_mesh, V_mesh)
        except np.linalg.LinAlgError:
            return _fallback('err.mesh.fallback_singular')
        if not np.all(np.isfinite(I_mesh)):
            return _fallback('err.mesh.fallback_singular')

    # 支路电流 = B @ I_mesh；桥接电流源直接取源值
    I_branch = B @ I_mesh
    for j in bridge_i:
        I_branch[j] = float(comps[j].get('value') or 0.0)

    # 用 MNA 求结点电压（用于计算支路电压）
    mna_result = solve_circuit(components, ground_node)
    node_voltages = mna_result.get('node_voltages', {}) if mna_result.get('ok') else {}

    comp_currents = {}
    comp_voltages = {}
    comp_powers = {}
    for j, c in enumerate(comps):
        cid = c['id']
        i_val = float(I_branch[j])
        comp_currents[cid] = i_val
        v1 = node_voltages.get(c['node1'], 0.0)
        v2 = node_voltages.get(c['node2'], 0.0)
        v_val = v1 - v2
        comp_voltages[cid] = v_val
        comp_powers[cid] = v_val * i_val

    mesh_currents = {f'm{k + 1}': float(I_mesh[k]) for k in range(n_meshes)}

    def _lin_eq(row, rhs):
        terms = []
        for i, a in enumerate(row):
            if abs(float(a)) < 1e-9:
                continue
            mag = abs(float(a))
            s = ('i_%d' % (i + 1)) if abs(mag - 1.0) < 1e-12 else ('%g·i_%d' % (mag, i + 1))
            terms.append((a < 0, s))
        if not terms:
            left = '0'
        else:
            left = ('-' if terms[0][0] else '') + terms[0][1]
            for neg, s in terms[1:]:
                left += (' - ' if neg else ' + ') + s
        return '%s = %g' % (left, float(rhs))

    equations = [_lin_eq(R_mesh[k], V_mesh[k]) for k in range(n_meshes)]
    equation_labels = ['mesh%d' % (k + 1) for k in range(n_meshes)]
    for i in range(len(src_eq_coef)):
        equations.append(_lin_eq(src_eq_coef[i], src_eq_rhs[i]))
        equation_labels.append('src%d' % (i + 1))

    meshes = []
    for k in range(n_meshes):
        item = {
            'id': 'm%d' % (k + 1),
            'current': float(I_mesh[k]),
            'orientation': orient[k],
            'branches': mesh_branches[k],
        }
        if mesh_geo and k < len(mesh_geo):
            item['center_x'] = float(mesh_geo[k]['center_x'])
            item['center_y'] = float(mesh_geo[k]['center_y'])
            item['radius'] = float(mesh_geo[k]['radius'])
        meshes.append(item)

    return {
        'ok': True,
        'method': 'mesh',
        'node_voltages': node_voltages,
        'component_currents': comp_currents,
        'component_voltages': comp_voltages,
        'component_powers': comp_powers,
        'total_power': sum(comp_powers.values()),
        'mesh_currents': mesh_currents,
        'meshes': meshes,
        'equations': equations,
        'equation_labels': equation_labels,
    }

def scan_parameter(components, ground_node, comp_id, v_from, v_to, steps, target):
    """参数扫描：在区间内线性改变某一元件的 value，记录目标量随参数的变化。

    target = {'kind': 'node_voltage'|'comp_current'|'comp_voltage'|'comp_power',
              'id': 结点号或元件 id}
    求解失败的点直接跳过，由 failures 计数反馈。
    """
    comps = [c for c in (components or []) if isinstance(c, dict)]
    if not comps:
        return {'ok': False, 'errors': [_err('err.solver.empty_circuit')]}
    if not comp_id:
        return {'ok': False, 'errors': [_err('err.scan.no_comp')]}
    if comp_id not in {c.get('id') for c in comps}:
        return {'ok': False, 'errors': [_err('err.scan.comp_missing', comp_id)]}
    try:
        a = float(v_from)
        b = float(v_to)
    except (TypeError, ValueError):
        return {'ok': False, 'errors': [_err('err.scan.range_not_num')]}
    if not (math.isfinite(a) and math.isfinite(b)):
        return {'ok': False, 'errors': [_err('err.scan.range_not_finite')]}
    if abs(b - a) < 1e-18:
        return {'ok': False, 'errors': [_err('err.scan.range_same')]}
    try:
        n = int(steps)
    except (TypeError, ValueError):
        n = 61
    n = max(2, min(401, n))

    tgt = target if isinstance(target, dict) else {}
    kind = tgt.get('kind')
    tid = tgt.get('id')
    if kind not in ('node_voltage', 'comp_current', 'comp_voltage', 'comp_power') or not tid:
        return {'ok': False, 'errors': [_err('err.scan.no_target')]}

    xs, ys, failures = [], [], 0
    for i in range(n):
        v = a + (b - a) * i / (n - 1)
        trial = copy.deepcopy(comps)
        for c in trial:
            if c.get('id') == comp_id:
                c['value'] = v
        r = solve_circuit(trial, ground_node)
        if not r.get('ok'):
            failures += 1
            continue
        if kind == 'node_voltage':
            y = r.get('node_voltages', {}).get(tid)
        elif kind == 'comp_current':
            y = r.get('component_currents', {}).get(tid)
        elif kind == 'comp_voltage':
            y = r.get('component_voltages', {}).get(tid)
        else:
            y = r.get('component_powers', {}).get(tid)
        if y is None:
            failures += 1
            continue
        try:
            yf = float(y)
        except (TypeError, ValueError):
            failures += 1
            continue
        if not math.isfinite(yf):
            failures += 1
            continue
        xs.append(v)
        ys.append(yf)

    if not xs:
        return {'ok': False, 'errors': [_err('err.scan.no_solution')]}
    return {
        'ok': True,
        'xs': xs, 'ys': ys,
        'param_id': comp_id, 'kind': kind, 'target_id': tid,
        'from': a, 'to': b, 'points': len(xs), 'failures': failures,
    }


def precheck(components, ground_node):
    """求解前的静态诊断：在进入数值求解前给出可读的电路问题。

    返回 {'ok', 'errors', 'warnings', 'bad_ids'}，bad_ids 供前端在画布上标红。
    检查项：缺少 GND、未连线/悬空引脚、自环短路、0Ω 电阻、
    独立电压源直接并联冲突、理想电压源短路环。
    """
    comps = [c for c in (components or []) if isinstance(c, dict)]
    errors, warnings, bad = [], [], set()

    if not comps:
        return {'ok': False, 'errors': [_err('err.solver.empty_circuit')],
                'warnings': [], 'bad_ids': []}

    res_types = CircuitSolver.RESISTOR_TYPES
    pot_types = CircuitSolver.POT_TYPES
    node_users = {}
    if ground_node is not None:
        node_users[ground_node] = 1
    for c in comps:
        nds = [c.get('node1'), c.get('node2')]
        if c.get('type') in pot_types or c.get('type') == 'SW2':
            nds.append(c.get('node3'))
        for nd in nds:
            if nd is not None:
                node_users[nd] = node_users.get(nd, 0) + 1

    # 前端 getCircuitData() 会把 GND 元件剔除，只保留 ground_node，因此以它为准
    has_gnd = ground_node is not None
    has_oc = any(c.get('type') == 'OC' for c in comps)
    if not has_gnd:
        if has_oc:
            errors.append(_err('err.solver.oc_need_gnd_precheck'))
            bad.update(c['id'] for c in comps
                       if c.get('type') == 'OC' and c.get('id') is not None)
        else:
            warnings.append(_err('err.solver.no_gnd'))

    for c in comps:
        t, cid = c.get('type'), c.get('id')
        if t == 'GND':
            continue
        if t in CircuitSolver.SWITCH_TYPES:
            for nd in ([c.get('node1'), c.get('node2')]
                       + ([c.get('node3')] if t == 'SW2' else [])):
                if nd is None:
                    warnings.append(_err('err.solver.no_wire', cid))
                    if cid is not None:
                        bad.add(cid)
                    break
            continue
        n1, n2 = c.get('node1'), c.get('node2')
        if n1 is None or n2 is None:
            warnings.append(_err('err.solver.no_wire', cid))
            if cid is not None:
                bad.add(cid)
            continue
        if n1 == n2:
            if t == 'OC':
                warnings.append(_err('err.solver.oc_same_node', cid))
            else:
                errors.append(_err('err.solver.self_loop', cid, n1))
            if cid is not None:
                bad.add(cid)
            continue
        if t != 'OC':
            for nd in (n1, n2):
                if node_users.get(nd, 0) <= 1:
                    warnings.append(_err('err.solver.floating_pin', cid, nd))
                    if cid is not None:
                        bad.add(cid)
        if t in pot_types:
            n3 = c.get('node3')
            if n3 is None:
                warnings.append(_err('err.solver.pot_wiper_open', cid))
            elif n3 == n1 or n3 == n2:
                warnings.append(_err('err.solver.pot_wiper_short', cid))
            elif node_users.get(n3, 0) <= 1:
                warnings.append(_err('err.solver.pot_wiper_float', cid, n3))
                if cid is not None:
                    bad.add(cid)
        if (t in res_types or t in pot_types) and not c.get('solve_param') and float(c.get('value') or 0) == 0:
            errors.append(_err('err.solver.zero_r', cid))
            if cid is not None:
                bad.add(cid)

    vs = [c for c in comps
          if c.get('type') == 'V' and c.get('node1') is not None and c.get('node2') is not None]
    redundant = set()
    for i in range(len(vs)):
        for j in range(i + 1, len(vs)):
            a, b = vs[i], vs[j]
            if ((a.get('mode') or 'const') == 'func'
                    or (b.get('mode') or 'const') == 'func'):
                continue
            ea = (a['node1'], a['node2'])
            eb = (b['node1'], b['node2'])
            va = float(a.get('value') or 0)
            vb = float(b.get('value') or 0)
            if ea == eb:
                if abs(va - vb) > 1e-12:
                    errors.append(_err('err.solver.vsrc_para_kvl', a["id"], b["id"], '%.6g' % va, '%.6g' % vb))
                else:
                    warnings.append(_err('err.solver.vsrc_para_redundant', a["id"], b["id"]))
                    redundant.update((a['id'], b['id']))
                bad.update((a['id'], b['id']))
            elif ea == (eb[1], eb[0]):
                if abs(va + vb) > 1e-12:
                    errors.append(_err('err.solver.vsrc_anti_kvl', a["id"], b["id"], '%.6g' % va, '%.6g' % vb))
                else:
                    warnings.append(_err('err.solver.vsrc_anti_short', a["id"], b["id"]))
                    redundant.update((a['id'], b['id']))
                bad.update((a['id'], b['id']))

    nodes = set()
    for c in comps:
        if c.get('type') == 'GND':
            continue
        nds = [c.get('node1'), c.get('node2')]
        if c.get('type') in pot_types or c.get('type') == 'SW2':
            nds.append(c.get('node3'))
        for nd in nds:
            if nd is not None:
                nodes.add(nd)
    parent = {nd: nd for nd in nodes}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for c in comps:
        if (c.get('type') in res_types and not c.get('solve_param')
                and float(c.get('value') or 0) == 0):
            n1, n2 = c.get('node1'), c.get('node2')
            if n1 in parent and n2 in parent:
                union(n1, n2)
    for c in vs:
        cid = c['id']
        if cid in redundant:
            union(c['node1'], c['node2'])
            continue
        if find(c['node1']) == find(c['node2']):
            errors.append(_err('err.solver.vsrc_loop', cid))
            bad.add(cid)
        else:
            union(c['node1'], c['node2'])

    return {'ok': not errors, 'errors': errors, 'warnings': warnings, 'bad_ids': sorted(bad)}