import base64
import os
import subprocess
import sys
import threading
from pathlib import Path

import winreg
import webview

APP_ID = 'CircuitLab'
VERSION = '1.0.6'


def _is_zh() -> bool:
    try:
        import ctypes
        return (ctypes.windll.kernel32.GetUserDefaultUILanguage() & 0x3FF) == 0x004
    except Exception:
        pass
    try:
        import locale
        return (locale.getlocale()[0] or '').lower().startswith('zh')
    except Exception:
        return True


_LANG = 'zh' if _is_zh() else 'en'

_C = {
    'zh': {
        'lang': 'zh-CN',
        'app_name': '莹川六号',
        'uninst_tag': '卸载',
        'confirm_title': '确定要卸载 <em>__NAME__</em> 吗？',
        'path_label': '安装位置：',
        'del_main': '主程序、APIKey 设置程序与卸载程序',
        'del_config': 'config\\ai_config.json（其中的 API Key 会一并清除）',
        'del_links': '桌面与开始菜单的快捷方式、系统卸载登记信息',
        'warn': '保存在其它位置的 <b>.sav</b> 电路存档不受影响。',
        'cancel': '取消',
        'go': '开始卸载',
        'running_prefix': '检测到 ',
        'running_suffix': ' 正在运行，请先关闭程序，再重新打开卸载程序。',
        'cannot': '无法卸载',
        'close': '关闭',
        'win_title': '卸载 %s',
    },
    'en': {
        'lang': 'en',
        'app_name': 'Crystal Current VI',
        'uninst_tag': 'Uninstall',
        'confirm_title': 'Uninstall <em>__NAME__</em>?',
        'path_label': 'Install location: ',
        'del_main': 'Main program, APIKey Settings tool and uninstaller',
        'del_config': 'config\\ai_config.json (the API Key inside will also be removed)',
        'del_links': 'Desktop and Start menu shortcuts, and the system uninstall entry',
        'warn': 'Circuit saves <b>.sav</b> stored elsewhere are not affected.',
        'cancel': 'Cancel',
        'go': 'Uninstall',
        'running_prefix': 'Detected that ',
        'running_suffix': ' is running. Please close it and reopen the uninstaller.',
        'cannot': 'Cannot uninstall',
        'close': 'Close',
        'win_title': 'Uninstall %s',
    },
}


def _t(key: str, *args) -> str:
    text = _C[_LANG].get(key, key)
    return text % args if args else text


APP_NAME = _C[_LANG]['app_name']
REG_PATH = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + APP_ID
MAIN_EXE = 'CircuitLab.exe'
SHORTCUT_NAMES = ('莹川六号.lnk', 'Crystal Current VI.lnk',
                  '莹川五号.lnk', 'Crystal Current V.lnk',
                  'APIKey 设置.lnk', 'APIKey Settings.lnk')
WIN_W, WIN_H = 960, 640


def _asset_path(name: str) -> str:
    if getattr(sys, 'frozen', False):
        base = getattr(sys, '_MEIPASS', os.path.dirname(sys.executable))
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, 'art', name)


def _uri(name: str) -> str:
    try:
        return Path(_asset_path(name)).as_uri()
    except Exception:
        return ''


def _data_uri(name: str) -> str:
    try:
        with open(_asset_path(name), 'rb') as f:
            return 'data:image/png;base64,' + base64.b64encode(f.read()).decode('ascii')
    except Exception:
        return _uri(name)


def _center_pos(w: int, h: int):
    try:
        import ctypes
        sw = ctypes.windll.user32.GetSystemMetrics(0)
        sh = ctypes.windll.user32.GetSystemMetrics(1)
        return int((sw - w) / 2), int((sh - h) / 3)
    except Exception:
        return None, None


def _desktop_dir() -> str:
    return os.path.join(os.path.expanduser('~'), 'Desktop')


def _startmenu_dir() -> str:
    base = os.environ.get('APPDATA') or os.path.expanduser(r'~\AppData\Roaming')
    return os.path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs')


def _install_dir() -> str:
    return os.path.dirname(os.path.abspath(sys.executable))


def _main_running() -> bool:
    out = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq ' + MAIN_EXE],
                         capture_output=True, text=True, errors='ignore').stdout
    return MAIN_EXE.lower() in out.lower()


def _kill_running() -> None:
    for name in (MAIN_EXE, 'CircuitLabApiKey.exe'):
        subprocess.run(['taskkill', '/F', '/IM', name], capture_output=True)


def _remove_shortcuts() -> None:
    for folder in (_desktop_dir(), _startmenu_dir()):
        for name in SHORTCUT_NAMES:
            path = os.path.join(folder, name)
            if os.path.isfile(path):
                try:
                    os.remove(path)
                except OSError:
                    pass


def _remove_registry() -> None:
    try:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, REG_PATH)
    except OSError:
        pass


def _schedule_remove(target: str) -> None:
    cmd = 'ping -n 3 127.0.0.1 >nul & rmdir /s /q "%s"' % target
    subprocess.Popen(cmd, shell=True, creationflags=subprocess.CREATE_NO_WINDOW)


def do_uninstall() -> None:
    target = _install_dir()
    _remove_shortcuts()
    _remove_registry()
    _schedule_remove(target)
    sys.exit(0)


HTML = """<!DOCTYPE html>
<html lang="__K_lang__">
<head>
<meta charset="utf-8">
<style>
:root{
  --bg:#07182b; --panel:#0a2033; --line:#1b3c5c; --cyan:#00d4ff;
  --text:#d9eaf6; --dim:#7fa3bd; --ok:#4ade80; --err:#ff5b6e; --warn:#f5b942;
}
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%}
body{
  background:radial-gradient(900px 460px at 90% -14%, #3a1d24 0%, rgba(58,29,36,0) 62%),
             linear-gradient(158deg,#061626 0%,#07182b 52%,#061323 100%);
  color:var(--text);
  font-family:"Microsoft YaHei UI","Segoe UI",system-ui,sans-serif;
  font-size:13px; -webkit-font-smoothing:antialiased; overflow:hidden; user-select:none;
}
.win{height:100vh;display:flex;flex-direction:column;border:1px solid #16354e}
.titlebar{flex:0 0 42px;display:flex;align-items:center;justify-content:space-between;
  padding:0 6px 0 18px;background:rgba(3,13,24,.5);border-bottom:1px solid rgba(27,60,92,.65)}
.brand{flex:1 1 auto;height:100%;display:flex;align-items:center;gap:9px;font-size:12px;letter-spacing:1.6px;color:#9dc4dd}
.brand b{color:#ff7b88;font-weight:600;letter-spacing:2px}
.dot{width:7px;height:7px;border-radius:50%;background:#ff5b6e;box-shadow:0 0 10px #ff5b6e}
.wbtns{flex:0 0 auto;display:flex;gap:4px}
.wbtn{width:34px;height:26px;border:0;border-radius:5px;background:transparent;color:#7296af;
  cursor:pointer;font-size:12px;line-height:1;transition:.15s}
.wbtn:hover{background:rgba(255,255,255,.08);color:#dff3ff}
.wbtn.close:hover{background:#c0392b;color:#fff}
.body{flex:1 1 auto;display:flex;gap:44px;padding:34px 48px 26px;min-height:0}
.col{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
.art{flex:0 0 330px;align-self:stretch;display:flex;align-items:center;justify-content:center}
.art img{max-width:100%;max-height:100%;object-fit:contain;
  filter:drop-shadow(0 12px 28px rgba(0,0,0,.5))}
h1{font-size:25px;font-weight:700;letter-spacing:.5px;color:#ffe9ec;margin-top:2px}
h1 em{font-style:normal;color:#ff7b88}
.path{margin-top:14px;font-size:12.5px;color:var(--dim);line-height:1.8;word-break:break-all}
.path b{color:#c9dced;font-weight:500}
.list{margin-top:18px;list-style:none}
.list li{position:relative;padding-left:17px;font-size:13px;color:#b9d3e3;line-height:2.1}
.list li::before{content:"";position:absolute;left:1px;top:11px;width:5px;height:5px;border-radius:50%;
  background:#4b7d9c}
.warn{margin-top:18px;padding:11px 14px;border-radius:8px;font-size:12.5px;line-height:1.8;
  background:rgba(245,185,66,.09);border:1px solid rgba(245,185,66,.32);color:#f0c877}
.errbox{margin-top:18px;padding:13px 15px;border-radius:8px;font-size:13px;line-height:1.9;
  background:rgba(255,91,110,.1);border:1px solid rgba(255,91,110,.4);color:#ffb3bb}
.nav{flex:0 0 66px;display:flex;align-items:center;justify-content:flex-end;gap:12px;
  padding:0 48px;border-top:1px solid rgba(27,60,92,.65);background:rgba(3,13,24,.4)}
.btn{height:34px;padding:0 20px;border-radius:7px;border:1px solid transparent;font-size:12.5px;
  font-family:inherit;cursor:pointer;transition:.15s;white-space:nowrap}
.btn.danger{background:linear-gradient(180deg,#e64a5c,#c0392b);color:#fff;font-weight:700;
  box-shadow:0 4px 16px rgba(220,60,80,.3)}
.btn.danger:hover{filter:brightness(1.08)}
.btn.ghost{background:rgba(255,255,255,.04);border-color:#20455f;color:#a9c9dd}
.btn.ghost:hover{background:rgba(255,255,255,.09);border-color:#2f6c8f;color:#dff3ff}
.hide{display:none!important}
</style>
</head>
<body>
<div class="win">
  <div class="titlebar">
    <div class="brand pywebview-drag-region"><span class="dot"></span><span>__K_uninst_tag__ <b>__K_app_name__</b></span></div>
    <div class="wbtns">
      <button class="wbtn" id="btn-min">—</button>
      <button class="wbtn close" id="btn-x">✕</button>
    </div>
  </div>

  <div class="body">
    <div class="col">
      <h1>__K_confirm_title__</h1>
      <div class="path">__K_path_label__<b id="target"></b></div>
      <ul class="list" id="del-list">
        <li>__K_del_main__</li>
        <li>__K_del_config__</li>
        <li>__K_del_links__</li>
      </ul>
      <div class="warn">__K_warn__</div>
      <div class="errbox hide" id="errbox"></div>
    </div>
    <div class="art"><img id="art" src="__ART__" alt=""></div>
  </div>

  <div class="nav">
    <button class="btn ghost" id="btn-cancel">__K_cancel__</button>
    <button class="btn danger" id="btn-go">__K_go__</button>
  </div>
</div>

<script>
var API = null;
window.addEventListener("pywebviewready", async function () {
  API = window.pywebview.api;
  var s = await API.init_state();
  document.getElementById("target").textContent = s.target;

  document.getElementById("btn-min").onclick = function () { API.minimize(); };
  document.getElementById("btn-x").onclick = function () { API.close(); };
  document.getElementById("btn-cancel").onclick = function () { API.close(); };
  if (s.running) {
    document.getElementById("del-list").style.display = "none";
    var box = document.getElementById("errbox");
    box.classList.remove("hide");
    box.textContent = "__K_running_prefix__" + s.name + "__K_running_suffix__";
    var go = document.getElementById("btn-go");
    go.disabled = true;
    go.style.opacity = "0.45";
    go.style.cursor = "not-allowed";
    go.textContent = "__K_cannot__";
    document.getElementById("btn-cancel").textContent = "__K_close__";
  } else {
    document.getElementById("btn-go").onclick = function () { API.confirm(); };
  }
});
</script>
</body>
</html>
"""


def _render(template: str) -> str:
    out = template
    for key, val in _C[_LANG].items():
        out = out.replace('__K_%s__' % key, val)
    out = out.replace('__VER__', VERSION).replace('__NAME__', APP_NAME)
    return out.replace('__ART__', _data_uri('uninstall_art.png'))


class UninstallApi:
    def __init__(self, target: str, running: bool) -> None:
        self.target = target
        self.running = running
        self.confirmed = False
        self.window = None

    def init_state(self) -> dict:
        return {
            'name': APP_NAME,
            'version': VERSION,
            'target': self.target,
            'running': self.running,
            'art': _uri('uninstall_art.png'),
        }

    def minimize(self) -> None:
        try:
            self.window.minimize()
        except Exception:
            pass

    def close(self) -> None:
        threading.Thread(target=self._destroy, daemon=True).start()

    def _destroy(self) -> None:
        try:
            self.window.destroy()
        except Exception:
            pass

    def confirm(self) -> None:
        self.confirmed = True
        self.close()


def main() -> None:
    if '--quiet' in sys.argv:
        _kill_running()
        do_uninstall()
    target = _install_dir()
    running = _main_running()
    api = UninstallApi(target, running)
    html = _render(HTML)
    x, y = _center_pos(WIN_W, WIN_H)
    window = webview.create_window(
        _t('win_title', APP_NAME),
        html=html,
        js_api=api,
        width=WIN_W,
        height=WIN_H,
        x=x,
        y=y,
        resizable=False,
        frameless=True,
        easy_drag=False,
        background_color='#07182b',
    )
    api.window = window
    window._serializable = False
    webview.start()
    if api.confirmed:
        do_uninstall()


if __name__ == '__main__':
    main()