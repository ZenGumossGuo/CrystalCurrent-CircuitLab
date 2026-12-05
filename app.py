import base64
import io
import os, sys, json, urllib.request, urllib.error

try:
    from PIL import Image as _PILImage
    from pyzbar.pyzbar import decode as _qr_decode
except Exception:
    _PILImage = None
    _qr_decode = None
from flask import Flask, render_template, request, jsonify, send_file
from circuit_solver import (
    solve_circuit, solve_for_param, compute_equiv_resistance,
    solve_circuit_mesh, precheck, scan_parameter,
)
from circuit_theorems import (
    solve_superposition, compute_thevenin, compute_norton,
    series_parallel_equivalent, storage_display, compute_max_power_load,
)
from circuit_ac import solve_ac
from circuit_transient import solve_transient
from circuit_transient_gen import solve_transient_gen, compute_initial_steady
from circuit_second_order import solve_second_order, impulse_response
from circuit_ac_ext import (impedance_admittance, complex_power,
                            power_factor_correction, ac_max_power)
from report_pdf import build_report_pdf


def _err(key, *args):
    """可国际化错误：返回 {key, args}，由前端 i18nMsg() 按当前语言翻译。"""
    return {'key': key, 'args': list(args)}


def _is_frozen():
    return bool(getattr(sys, 'frozen', False))


def _resource_dir():
    if _is_frozen():
        return getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(sys.executable)))
    return os.path.dirname(os.path.abspath(__file__))


def _runtime_dir():
    if _is_frozen():
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.abspath(__file__))


_BASE_DIR = _runtime_dir()
APP_VERSION = '1.0.6'
_AI_CONFIG_FILE = os.path.join(_BASE_DIR, 'config', 'ai_config.json') if _is_frozen() \
    else os.path.join(_BASE_DIR, 'ai_config.json')

app = Flask(__name__,
            template_folder=os.path.join(_resource_dir(), 'templates'),
            static_folder=os.path.join(_resource_dir(), 'static'))
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0


def _load_ai_config():
    try:
        with open(_AI_CONFIG_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {'api_key': '', 'base_url': 'https://api.openai.com/v1', 'model': 'gpt-4o'}


def _save_ai_config(cfg):
    folder = os.path.dirname(_AI_CONFIG_FILE)
    if folder and not os.path.isdir(folder):
        os.makedirs(folder, exist_ok=True)
    with open(_AI_CONFIG_FILE, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


@app.route('/')
def index():
    return render_template('index.html', version=APP_VERSION)


@app.route('/api/solve', methods=['POST'])
def api_solve():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    method = data.get('method', 'mna')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    time = data.get('time', 0.0)
    if method == 'mesh':
        res = solve_circuit_mesh(components, ground_node, data.get('orientations'),
                                 data.get('node_positions'), data.get('geometry'), time)
    else:
        res = solve_circuit(components, ground_node, time)
    res['diagnostics'] = chk
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/ac', methods=['POST'])
def api_ac():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = solve_ac(components, ground_node, data.get('freq', 50.0))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/transient', methods=['POST'])
def api_transient():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = solve_transient(components, ground_node,
                          data.get('storage_id'),
                          data.get('initial', 0.0),
                          data.get('points', 121))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/transient_gen', methods=['POST'])
def api_transient_gen():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = solve_transient_gen(
        components, ground_node,
        data.get('t_end'), data.get('points', 500), data.get('h'),
        data.get('initial'), data.get('observables'), data.get('t_start', 0.0))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/transient_init', methods=['POST'])
def api_transient_init():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'initial': {},
                        'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = compute_initial_steady(components, ground_node, data.get('t_start', 0.0))
    res.setdefault('initial', {})
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/scan', methods=['POST'])
def api_scan():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(scan_parameter(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('component_id'),
        data.get('from', 0.0),
        data.get('to', 1.0),
        data.get('steps', 61),
        data.get('target'),
    ))


@app.route('/api/report_pdf', methods=['POST'])
def api_report_pdf():
    data = request.get_json(force=True, silent=True) or {}
    try:
        blob = build_report_pdf(data)
    except Exception as exc:
        return jsonify({'ok': False, 'errors': [_err('err.api.pdf_fail', str(exc))]}), 500
    return send_file(io.BytesIO(blob), mimetype='application/pdf',
                     as_attachment=True, download_name='circuit-report.pdf')


@app.route('/api/scan_qr', methods=['POST'])
def api_scan_qr():
    if _PILImage is None or _qr_decode is None:
        return jsonify({'ok': False, 'error': 'decoder_unavailable'})
    data = request.get_json(force=True, silent=True) or {}
    b64 = data.get('image') or ''
    if ',' in b64:
        b64 = b64.split(',', 1)[1]
    try:
        raw = base64.b64decode(b64)
        img = _PILImage.open(io.BytesIO(raw)).convert('L')
        results = _qr_decode(img)
        if results:
            return jsonify({'ok': True, 'text': results[0].data.decode('utf-8', 'ignore')})
        return jsonify({'ok': False, 'error': 'no_code'})
    except Exception as exc:
        return jsonify({'ok': False, 'error': str(exc)})


@app.route('/api/solve_param', methods=['POST'])
def api_solve_param():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(solve_for_param(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('param_id'),
        data.get('known_type'),
        data.get('known_id'),
        data.get('known_value', 0.0),
        data.get('known_node2'),
        data.get('precision', 6)
    ))


@app.route('/api/health')
def api_health():
    return jsonify({'ok': True, 'name': '莹川六号', 'version': APP_VERSION})



@app.route('/api/equiv_resistance', methods=['POST'])
def api_equiv_resistance():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(compute_equiv_resistance(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('node_a'),
        data.get('node_b')
    ))


@app.route('/api/superposition', methods=['POST'])
def api_superposition():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(solve_superposition(
        data.get('components', []),
        data.get('ground_node', 'gnd')
    ))


@app.route('/api/thevenin', methods=['POST'])
def api_thevenin():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(compute_thevenin(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('node_a'),
        data.get('node_b'),
        data.get('req_method', 'auto')
    ))


@app.route('/api/max_power_load', methods=['POST'])
def api_max_power_load():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(compute_max_power_load(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('comp_id'),
        data.get('req_method', 'auto')
    ))


@app.route('/api/norton', methods=['POST'])
def api_norton():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(compute_norton(
        data.get('components', []),
        data.get('ground_node', 'gnd'),
        data.get('node_a'),
        data.get('node_b'),
        data.get('req_method', 'auto')
    ))


@app.route('/api/series_parallel', methods=['POST'])
def api_series_parallel():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify(series_parallel_equivalent(
        data.get('components', []),
        data.get('node_a'),
        data.get('node_b'),
        data.get('kind', 'R')
    ))


@app.route('/api/storage_display', methods=['POST'])
def api_storage_display():
    data = request.get_json(force=True, silent=True) or {}
    return jsonify({'ok': True,
                    'text': storage_display(float(data.get('value', 0.0)),
                                            data.get('kind', 'C'))})


# ── AI 识别 ──
@app.route('/api/ai/config', methods=['GET', 'POST'])
def ai_config():
    if request.method == 'GET':
        cfg = _load_ai_config()
        key = cfg.get('api_key', '')
        masked = (key[:8] + '••••' + key[-4:]) if len(key) > 12 else (key and '••••')
        return jsonify({'ok': True, 'api_key_masked': masked, 'has_key': bool(key),
                        'base_url': cfg.get('base_url', ''), 'model': cfg.get('model', '')})
    return jsonify({'ok': False, 'error': _err('err.ai.config_readonly')}), 403


@app.route('/api/ai/test', methods=['POST'])
def ai_test():
    cfg = _load_ai_config()
    if not cfg.get('api_key'):
        return jsonify({'ok': False, 'error': _err('ai.key_missing')})
    url = cfg.get('base_url', 'https://api.openai.com/v1').rstrip('/') + '/chat/completions'
    headers = {'Content-Type': 'application/json', 'Authorization': f'Bearer {cfg["api_key"]}'}
    body = json.dumps({'model': cfg.get('model', 'gpt-4o'),
                       'messages': [{'role': 'user', 'content': 'Hi'}], 'max_tokens': 5}).encode('utf-8')
    try:
        req = urllib.request.Request(url, data=body, headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=15) as resp:
            return jsonify({'ok': True, 'status': resp.status})
    except urllib.error.HTTPError as e:
        return jsonify({'ok': False, 'error': f'HTTP {e.code}: {e.reason}'})
    except Exception as e:
        return jsonify({'ok': False, 'error': str(e)})


@app.route('/api/ai/recognize', methods=['POST'])
def ai_recognize():
    data = request.get_json(force=True, silent=True) or {}
    image_b64 = data.get('image', '')
    desc = (data.get('text') or '').strip()
    if not image_b64 and not desc:
        return jsonify({'ok': False, 'error': _err('ai.need_input')})
    cfg = _load_ai_config()
    if not cfg.get('api_key'):
        return jsonify({'ok': False, 'error': _err('ai.key_missing')})

    url = cfg.get('base_url', 'https://api.openai.com/v1').rstrip('/') + '/chat/completions'
    headers = {'Content-Type': 'application/json', 'Authorization': f'Bearer {cfg["api_key"]}'}

    schema_hint = (
        "返回纯 JSON（不要 markdown 代码块、不要解释）：\n"
        '{"components":[{"id":"R1","type":"R","value":2,"cx":5,"cy":4,"rot":0,"n1":"A","n2":"B"}],"ground":"D"}\n'
        "字段：id=元件编号 type=类型 value=数值 cx,cy=网格坐标 rot=旋转 n1=引脚0结点 n2=引脚1结点\n"
        "类型：R=电阻(Ω) R0=无极性电阻 RV=可变电阻 RV0=无极性可变电阻 RP=电位器 V=独立电压源(V) "
        "I=独立电流源(A) C=电容(F) L=电感(H) GND=接地 OC=开路端口\n"
        "VCVS/VCCS/CCVS/CCCS=受控源(需加 control_component=控制元件id)\n"
        "坐标规则：坐标用网格单位，中心约(8,8)，元件间距≥3格，避免重叠\n"
        "rot:0=→ 2=↓ 4=← 6=↑。同一结点名的引脚自动连线"
    )

    if image_b64:
        prompt = (
            "分析电路图，识别所有实际元件和连接关系。\n" + schema_hint + "\n"
            "重要规则：\n"
            "1. 图中标注的电流符号I或电压符号U仅是参考方向标注，不是独立源，不要识别为V或I元件\n"
            "2. 菱形符号是受控源，需根据控制量是电压还是电流判断VCVS/VCCS/CCVS/CCCS\n"
            "3. 保持元件相对位置和方向与原图一致\n"
            "4. GND只需n1和cx,cy"
        )
        if desc:
            prompt += "\n\n用户补充说明（优先采纳，可用于纠正识别结果）：\n" + desc
    else:
        prompt = (
            "根据用户的文字描述生成电路。\n" + schema_hint + "\n"
            "重要规则：\n"
            "1. 只生成用户明确描述或可唯一推断的元件，不要添加未提及的元件\n"
            "2. 用户未给数值时按类型取默认值：电阻1000、电压源10、电流源1、电容0.000001、电感0.001\n"
            "3. 数值统一换算为国际单位制基本单位：1kΩ→1000，1mA→0.001，2µF→0.000002\n"
            "4. 必须体现描述的连接关系：串联时前一元件 n2 与后一元件 n1 同名，并联时两端结点名分别相同\n"
            "5. 接地用 GND 元件，n1 填该结点名，ground 字段填同一结点名\n"
            "6. 从 (4,4) 开始排布，串联元件依次加 3 格，并联元件用不同 cy 错开\n\n"
            "用户描述：\n" + desc
        )

    user_content = [{'type': 'text', 'text': prompt}]
    if image_b64:
        user_content.append({'type': 'image_url',
                             'image_url': {'url': f'data:image/png;base64,{image_b64}'}})

    body = json.dumps({
        'model': cfg.get('model', 'gpt-4o'),
        'messages': [{'role': 'user', 'content': user_content}],
        'max_tokens': 16000
    }).encode('utf-8')

    try:
        req = urllib.request.Request(url, data=body, headers=headers, method='POST')
        with urllib.request.urlopen(req, timeout=90) as resp:
            result = json.loads(resp.read().decode('utf-8'))
            msg = result['choices'][0]['message']
            content = (msg.get('content') or '').strip()
            finish_reason = result['choices'][0].get('finish_reason', '')
            if not content and msg.get('reasoning_content'):
                if finish_reason == 'length':
                    return jsonify({'ok': False, 'error': _err('err.ai.reasoning_truncated')})
                return jsonify({'ok': False, 'error': _err('err.ai.reasoning_no_answer')})
            if not content:
                return jsonify({'ok': False, 'error': _err('err.ai.empty_content', finish_reason)})
            # 去除 markdown 代码块（```json ... ``` 或 ``` ... ```）
            if '```' in content:
                parts = content.split('```')
                for part in parts:
                    part = part.strip()
                    if part.startswith('json'):
                        part = part[4:].strip()
                    if part.startswith('{'):
                        content = part
                        break
            # 提取最外层 { ... } 子串
            start = content.find('{')
            end = content.rfind('}')
            if start >= 0 and end > start:
                content = content[start:end + 1]
            circuit = json.loads(content)
            return jsonify({'ok': True, 'circuit': circuit})
    except urllib.error.HTTPError as e:
        err_body = e.read().decode('utf-8', errors='replace')
        return jsonify({'ok': False, 'error': f'HTTP {e.code}: {err_body[:300]}'})
    except json.JSONDecodeError as e:
        return jsonify({'ok': False, 'error': _err('err.ai.parse_fail', str(e)), 'raw': content[:800]})
    except Exception as e:
        return jsonify({'ok': False, 'error': str(e)})


@app.route('/api/second_order', methods=['POST'])
def api_second_order():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    drive = data.get('drive')
    if isinstance(drive, dict) and drive.get('type') == 'impulse':
        res = impulse_response(components, ground_node,
                               drive.get('id'),
                               drive.get('value', 1.0),
                               initial=data.get('initial'),
                               t_end=data.get('t_end'),
                               points=data.get('points') or 241)
    else:
        res = solve_second_order(components, ground_node,
                                 data.get('initial'),
                                 data.get('t_end'),
                                 data.get('points') or 241,
                                 drive)
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/ac_impedance', methods=['POST'])
def api_ac_impedance():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = impedance_admittance(components, ground_node,
                               data.get('freq', 50.0),
                               data.get('node_a'),
                               data.get('node_b'))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/ac_power', methods=['POST'])
def api_ac_power():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    freq = data.get('freq', 50.0)
    res = complex_power(components, ground_node, freq)
    if res.get('ok') and data.get('target_pf') is not None:
        res['pf_correction'] = power_factor_correction(
            components, ground_node, freq, data.get('target_pf'))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


@app.route('/api/ac_max_power', methods=['POST'])
def api_ac_max_power():
    data = request.get_json(force=True, silent=True) or {}
    components = data.get('components', [])
    ground_node = data.get('ground_node', 'gnd')
    if not isinstance(components, list):
        return jsonify({'ok': False, 'errors': [_err('err.api.components_list')]})
    chk = precheck(components, ground_node)
    res = ac_max_power(components, ground_node,
                       data.get('freq', 50.0),
                       data.get('comp_id'))
    res['diagnostics'] = chk
    warn = list(res.get('warnings') or [])
    for w in (chk.get('warnings') or []):
        if w not in warn:
            warn.append(w)
    res['warnings'] = warn
    if chk['errors']:
        res['ok'] = False
        merged = list(chk['errors'])
        for e in (res.get('errors') or []):
            if e not in merged:
                merged.append(e)
        res['errors'] = merged
    return jsonify(res)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5798, debug=True)