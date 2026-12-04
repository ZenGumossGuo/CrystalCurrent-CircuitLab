import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
import winreg
from pathlib import Path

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
        'publisher': '莹川',
        'shortcut_key_name': 'APIKey 设置',
        'installer_tag': '安装程序',
        'step_location': '选择位置',
        'step_key': 'API 密钥',
        'step_install': '开始安装',
        'welcome': '欢迎安装',
        'ver_prefix': '版本',
        'welcome_desc': '离线直流电路分析工具<br>安装过程不会联网，也不会修改系统设置。',
        'dir_label': '安装目录',
        'browse': '浏览…',
        'desktop_check': '创建桌面快捷方式',
        'welcome_hint': '安装程序会一并安装“APIKey 设置”程序，用于日后更换密钥。',
        'key_title': '设置 API 密钥',
        'key_sub': '用于 AI 电路图识别。密钥只写入本机配置文件，不会上传到任何第三方服务器。',
        'show': '显示',
        'model_label': '模型',
        'test_conn': '测试连接',
        'key_hint': '可跳过，安装后用“APIKey 设置”程序随时填写。',
        'ready_title': '准备安装',
        'ready_sub': '确认以下信息后点击“安装”。',
        'run_prefix': '安装完成后运行',
        'done_title': '安装完成',
        'done_sub': '已安装到：',
        'done_hint': '桌面与开始菜单已创建快捷方式，可从系统“应用和功能”中卸载。',
        'welcome_repair': '修复',
        'welcome_upgrade': '升级',
        'welcome_newer': '覆盖安装',
        'desc_repair': '检测到已安装同版本，将重新写入程序文件并修复快捷方式与卸载信息，保留现有配置。',
        'desc_upgrade': '检测到已安装旧版本 {old}，将升级到当前版本，保留现有配置。',
        'desc_newer': '系统已安装更高版本 {old}，继续将覆盖为当前版本。',
        'btn_repair': '修复',
        'btn_upgrade': '升级',
        'btn_overwrite': '覆盖安装',
        'done_repair_title': '修复完成',
        'done_upgrade_title': '升级完成',
        'done_overwrite_title': '覆盖完成',
        'done_repair_hint': '程序文件已修复，配置与存档保持不变。',
        'done_upgrade_hint': '已升级到新版本，配置与存档保持不变。',
        'done_overwrite_hint': '已覆盖为当前版本，配置与存档保持不变。',
        'key_skipped': '已保留现有配置，无需重新填写 API Key。',
        'cancel': '取消',
        'back': '上一步',
        'next': '下一步',
        'cont': '继续',
        'btn_install': '安装',
        'sum_filled': '已填写',
        'sum_empty': '未填写（安装后可用 APIKey 设置补充）',
        'sum_kept': '保留现有配置',
        'sum_dir': '安装目录：',
        'sum_key': 'APIKey：',
        'sum_desktop': '桌面快捷方式：',
        'yes': '是',
        'no': '否',
        'err_dir_empty': '请选择安装目录。',
        'confirm_nonempty': '目录不为空，继续安装可能覆盖同名文件，确定继续吗？',
        'installing': '安装中…',
        'writing': '正在写入文件，请稍候…',
        'retry': '重试安装',
        'install_fail': '安装失败：',
        'finished': '完成',
        'err_key_empty': '请先填写 API Key。',
        'testing': '正在测试连接…',
        'test_ok': '连接成功：',
        'test_fail': '测试失败：',
        'err_mkdir': '无法创建该目录：%s',
        'err_running': '%s 正在运行，请先退出程序再安装',
        'copy_main': '正在复制主程序…',
        'copy_key': '正在复制 APIKey 设置程序…',
        'write_cfg': '正在写入配置…',
        'keep_cfg': '正在保留已有配置…',
        'prep_uninst': '正在准备卸载程序…',
        'make_sc': '正在创建快捷方式…',
        'reg_uninst': '正在注册卸载信息…',
        'done': '安装完成。',
        'uninst_title': '卸载 %s',
        'uninst_confirm': '确定要卸载 %s 吗？\n\n%s',
        'win_title': '%s %s 安装程序',
    },
    'en': {
        'lang': 'en',
        'app_name': 'Crystal Current VI',
        'publisher': 'Crystal Current VI',
        'shortcut_key_name': 'APIKey Settings',
        'installer_tag': 'Setup',
        'step_location': 'Location',
        'step_key': 'API Key',
        'step_install': 'Install',
        'welcome': 'Welcome to',
        'ver_prefix': 'Version',
        'welcome_desc': 'Offline DC circuit analysis tool<br>Installation is fully offline and does not change system settings.',
        'dir_label': 'Install folder',
        'browse': 'Browse…',
        'desktop_check': 'Create desktop shortcut',
        'welcome_hint': 'The “APIKey Settings” tool will also be installed so you can change the key later.',
        'key_title': 'Set API key',
        'key_sub': 'Used for AI circuit recognition. The key is stored only in a local config file and is never uploaded to any third-party server.',
        'show': 'Show',
        'model_label': 'Model',
        'test_conn': 'Test connection',
        'key_hint': 'Optional. You can fill it in anytime later with the “APIKey Settings” tool.',
        'ready_title': 'Ready to install',
        'ready_sub': 'Review the details below, then click Install.',
        'run_prefix': 'Run',
        'done_title': 'Installation complete',
        'done_sub': 'Installed to:',
        'done_hint': 'Shortcuts were created on the desktop and Start menu. You can uninstall from Apps &amp; features.',
        'welcome_repair': 'Repair ',
        'welcome_upgrade': 'Upgrade ',
        'welcome_newer': 'Overwrite ',
        'desc_repair': 'The same version is already installed. Program files will be rewritten and shortcuts/uninstall information repaired, while existing settings are kept.',
        'desc_upgrade': 'An older version {old} is installed. It will be upgraded to the current version, keeping existing settings.',
        'desc_newer': 'A newer version {old} is installed. Continuing will overwrite it with the current version.',
        'btn_repair': 'Repair',
        'btn_upgrade': 'Upgrade',
        'btn_overwrite': 'Overwrite',
        'done_repair_title': 'Repair complete',
        'done_upgrade_title': 'Upgrade complete',
        'done_overwrite_title': 'Overwrite complete',
        'done_repair_hint': 'Program files were repaired; settings and circuits are unchanged.',
        'done_upgrade_hint': 'Upgraded to the new version; settings and circuits are unchanged.',
        'done_overwrite_hint': 'Overwritten with the current version; settings and circuits are unchanged.',
        'key_skipped': 'Existing settings kept; no need to re-enter the API key.',
        'cancel': 'Cancel',
        'back': 'Back',
        'next': 'Next',
        'cont': 'Continue',
        'btn_install': 'Install',
        'sum_filled': 'Provided',
        'sum_empty': 'Not set (can be added later with APIKey Settings)',
        'sum_kept': 'Existing settings kept',
        'sum_dir': 'Install folder:',
        'sum_key': 'APIKey:',
        'sum_desktop': 'Desktop shortcut:',
        'yes': 'Yes',
        'no': 'No',
        'err_dir_empty': 'Please choose an install folder.',
        'confirm_nonempty': 'The folder is not empty. Continuing may overwrite files with the same name. Continue?',
        'installing': 'Installing…',
        'writing': 'Writing files, please wait…',
        'retry': 'Retry install',
        'install_fail': 'Installation failed: ',
        'finished': 'Finish',
        'err_key_empty': 'Please enter the API Key first.',
        'testing': 'Testing connection…',
        'test_ok': 'Connection OK: ',
        'test_fail': 'Test failed: ',
        'err_mkdir': 'Cannot create the folder: %s',
        'err_running': '%s is running. Please close it before installing.',
        'copy_main': 'Copying main program…',
        'copy_key': 'Copying APIKey Settings tool…',
        'write_cfg': 'Writing configuration…',
        'keep_cfg': 'Keeping existing configuration…',
        'prep_uninst': 'Preparing uninstaller…',
        'make_sc': 'Creating shortcuts…',
        'reg_uninst': 'Registering uninstall information…',
        'done': 'Installation complete.',
        'uninst_title': 'Uninstall %s',
        'uninst_confirm': 'Uninstall %s?\n\n%s',
        'win_title': '%s %s Setup',
    },
}


def _t(key: str, *args) -> str:
    text = _C[_LANG].get(key, key)
    return text % args if args else text


APP_NAME = _C[_LANG]['app_name']
PUBLISHER = _C[_LANG]['publisher']
MAIN_SHORTCUTS = ('莹川六号.lnk', 'Crystal Current VI.lnk',
                  '莹川五号.lnk', 'Crystal Current V.lnk')
KEY_SHORTCUTS = ('APIKey 设置.lnk', 'APIKey Settings.lnk')
DEFAULT_BASE = 'https://api.openai.com/v1'
DEFAULT_MODEL = 'gpt-4o'
MAIN_EXE = 'CircuitLab.exe'
KEY_EXE = 'CircuitLabApiKey.exe'
UNINST_EXE = 'uninstall.exe'
REG_PATH = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + APP_ID
WIN_W, WIN_H = 960, 640


def _parse_version(text: str) -> tuple:
    parts = []
    for piece in re.split(r'[.\-+_ ]+', str(text or '').strip()):
        try:
            parts.append(int(piece))
        except ValueError:
            parts.append(0)
    if not parts:
        return (0,)
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def _detect_installed():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH) as k:
            try:
                ver, _ = winreg.QueryValueEx(k, 'DisplayVersion')
            except OSError:
                ver = ''
            try:
                loc, _ = winreg.QueryValueEx(k, 'InstallLocation')
            except OSError:
                loc = ''
    except OSError:
        return None
    if not loc:
        return None
    loc = os.path.normpath(str(loc))
    if not os.path.isfile(os.path.join(loc, MAIN_EXE)):
        return None
    return {'version': str(ver or ''), 'dir': loc}


def _resolve_mode(installed):
    if not installed:
        return 'install', ''
    old = installed['version']
    try:
        if _parse_version(old) == _parse_version(VERSION):
            return 'repair', old
        if _parse_version(old) < _parse_version(VERSION):
            return 'upgrade', old
        return 'newer', old
    except Exception:
        return 'install', old


def _default_dir() -> str:
    base = os.environ.get('LOCALAPPDATA') or os.path.expanduser(r'~\AppData\Local')
    return os.path.join(base, 'Programs', APP_ID)


def _payload_dir() -> str:
    if getattr(sys, 'frozen', False):
        return os.path.join(getattr(sys, '_MEIPASS', os.path.dirname(sys.executable)), 'payload')
    here = os.path.dirname(os.path.abspath(__file__))
    if os.path.isfile(os.path.join(here, MAIN_EXE)):
        return here
    return os.path.join(here, 'dist')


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


def _ps_quote(text: str) -> str:
    return '"' + text.replace('"', '""') + '"'


def _make_shortcut(link_path: str, target: str, workdir: str, icon: str) -> None:
    ps = (
        '$ws = New-Object -ComObject WScript.Shell\n'
        '$s = $ws.CreateShortcut(%s)\n'
        '$s.TargetPath = %s\n'
        '$s.WorkingDirectory = %s\n'
        '$s.IconLocation = %s\n'
        '$s.Save()\n'
    ) % (
        _ps_quote(link_path), _ps_quote(target), _ps_quote(workdir), _ps_quote(icon + ',0')
    )
    fd, path = tempfile.mkstemp(suffix='.ps1')
    os.close(fd)
    try:
        with open(path, 'w', encoding='utf-8-sig') as f:
            f.write(ps)
        subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path],
                       capture_output=True, timeout=60)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass


def _test_connection(api_key: str, base_url: str, model: str) -> tuple:
    url = base_url.rstrip('/') + '/chat/completions'
    payload = {'model': model, 'messages': [{'role': 'user', 'content': 'Hi'}], 'max_tokens': 5}
    body = json.dumps(payload).encode('utf-8')
    headers = {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + api_key}
    req = urllib.request.Request(url, data=body, headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return True, 'HTTP %d' % resp.status
    except urllib.error.HTTPError as e:
        return False, 'HTTP %d: %s' % (e.code, e.reason)
    except Exception as e:
        return False, str(e)


def _write_uninstall_registry(install_dir: str, size_kb: int, standalone: bool = True) -> None:
    uninst = os.path.join(install_dir, UNINST_EXE)
    if standalone:
        uninstall_cmd = '"%s"' % uninst
        quiet_cmd = '"%s" --quiet' % uninst
    else:
        uninstall_cmd = '"%s" --uninstall' % uninst
        quiet_cmd = '"%s" --uninstall --quiet' % uninst
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REG_PATH) as k:
        winreg.SetValueEx(k, 'DisplayName', 0, winreg.REG_SZ, APP_NAME)
        winreg.SetValueEx(k, 'DisplayVersion', 0, winreg.REG_SZ, VERSION)
        winreg.SetValueEx(k, 'Publisher', 0, winreg.REG_SZ, PUBLISHER)
        winreg.SetValueEx(k, 'InstallLocation', 0, winreg.REG_SZ, install_dir)
        winreg.SetValueEx(k, 'DisplayIcon', 0, winreg.REG_SZ, os.path.join(install_dir, MAIN_EXE))
        winreg.SetValueEx(k, 'UninstallString', 0, winreg.REG_SZ, uninstall_cmd)
        winreg.SetValueEx(k, 'QuietUninstallString', 0, winreg.REG_SZ, quiet_cmd)
        winreg.SetValueEx(k, 'NoModify', 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(k, 'NoRepair', 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(k, 'EstimatedSize', 0, winreg.REG_DWORD, size_kb)


def perform_install(target: str, api_key: str, base_url: str, model: str,
                    desktop_shortcut: bool = True, menu_shortcut: bool = True,
                    progress=None) -> None:
    def step(percent: int, msg: str) -> None:
        if progress is not None:
            progress(percent, msg)

    os.makedirs(target, exist_ok=True)
    for name in (MAIN_EXE, KEY_EXE, UNINST_EXE):
        path = os.path.join(target, name)
        if os.path.isfile(path):
            try:
                with open(path, 'r+b'):
                    pass
            except OSError:
                raise RuntimeError(_t('err_running', name))
    probe = os.path.join(target, '.write_test')
    with open(probe, 'w', encoding='utf-8') as f:
        f.write('ok')
    os.remove(probe)

    src = _payload_dir()
    step(15, _t('copy_main'))
    shutil.copy2(os.path.join(src, MAIN_EXE), os.path.join(target, MAIN_EXE))
    step(45, _t('copy_key'))
    shutil.copy2(os.path.join(src, KEY_EXE), os.path.join(target, KEY_EXE))
    step(60, _t('write_cfg'))
    cfg_dir = os.path.join(target, 'config')
    os.makedirs(cfg_dir, exist_ok=True)
    cfg_path = os.path.join(cfg_dir, 'ai_config.json')
    if not api_key.strip() and os.path.isfile(cfg_path):
        step(60, _t('keep_cfg'))
    else:
        cfg = {
            'api_key': api_key.strip(),
            'base_url': (base_url or DEFAULT_BASE).strip(),
            'model': (model or DEFAULT_MODEL).strip(),
        }
        with open(cfg_path, 'w', encoding='utf-8') as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)

    step(72, _t('prep_uninst'))
    uninst_src = os.path.join(src, UNINST_EXE)
    uninst_standalone = os.path.isfile(uninst_src)
    if uninst_standalone:
        shutil.copy2(uninst_src, os.path.join(target, UNINST_EXE))
    elif getattr(sys, 'frozen', False):
        shutil.copy2(os.path.abspath(sys.executable), os.path.join(target, UNINST_EXE))

    step(82, _t('make_sc'))
    main_path = os.path.join(target, MAIN_EXE)
    key_path = os.path.join(target, KEY_EXE)
    if desktop_shortcut:
        _make_shortcut(os.path.join(_desktop_dir(), APP_NAME + '.lnk'), main_path, target, main_path)
    if menu_shortcut:
        start_menu = _startmenu_dir()
        os.makedirs(start_menu, exist_ok=True)
        _make_shortcut(os.path.join(start_menu, APP_NAME + '.lnk'), main_path, target, main_path)
        _make_shortcut(os.path.join(start_menu, _C[_LANG]['shortcut_key_name'] + '.lnk'),
                       key_path, target, key_path)

    step(92, _t('reg_uninst'))
    size_kb = 0
    for name in os.listdir(target):
        item = os.path.join(target, name)
        if os.path.isfile(item):
            size_kb += int(os.path.getsize(item) / 1024)
    _write_uninstall_registry(target, size_kb, uninst_standalone)
    step(100, _t('done'))


def _remove_shortcuts() -> None:
    for folder in (_desktop_dir(), _startmenu_dir()):
        for name in MAIN_SHORTCUTS + KEY_SHORTCUTS:
            path = os.path.join(folder, name)
            if os.path.isfile(path):
                try:
                    os.remove(path)
                except OSError:
                    pass


def _schedule_remove(target: str) -> None:
    cmd = 'ping -n 3 127.0.0.1 >nul & rmdir /s /q "%s"' % target
    subprocess.Popen(cmd, shell=True, creationflags=subprocess.CREATE_NO_WINDOW)


def run_uninstall(quiet: bool = False) -> None:
    install_dir = os.path.dirname(os.path.abspath(sys.executable))
    if not quiet:
        import tkinter as tk
        from tkinter import messagebox
        root = tk.Tk()
        root.withdraw()
        if not messagebox.askyesno(_t('uninst_title', APP_NAME),
                                   _t('uninst_confirm', APP_NAME, install_dir)):
            root.destroy()
            return
        root.destroy()
    _remove_shortcuts()
    try:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, REG_PATH)
    except OSError:
        pass
    _schedule_remove(install_dir)
    sys.exit(0)


HTML = """<!DOCTYPE html>
<html lang="__K_lang__">
<head>
<meta charset="utf-8">
<style>
:root{
  --bg:#07182b; --panel:#0a2033; --line:#1b3c5c; --cyan:#00d4ff;
  --text:#d9eaf6; --dim:#7fa3bd; --ok:#4ade80; --err:#ff5b6e;
}
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%}
body{
  background:radial-gradient(1100px 520px at 88% -12%, #12405f 0%, rgba(18,64,95,0) 62%),
             linear-gradient(158deg,#061626 0%,#07182b 52%,#061323 100%);
  color:var(--text);
  font-family:"Microsoft YaHei UI","Segoe UI",system-ui,sans-serif;
  font-size:13px; -webkit-font-smoothing:antialiased; overflow:hidden; user-select:none;
}
.win{height:100vh;display:flex;flex-direction:column;border:1px solid #16354e}
.titlebar{flex:0 0 42px;display:flex;align-items:center;justify-content:space-between;
  padding:0 6px 0 18px;background:rgba(3,13,24,.5);border-bottom:1px solid rgba(27,60,92,.65)}
.brand{flex:1 1 auto;height:100%;display:flex;align-items:center;gap:9px;font-size:12px;letter-spacing:1.6px;color:#9dc4dd}
.brand b{color:var(--cyan);font-weight:600;letter-spacing:2px}
.dot{width:7px;height:7px;border-radius:50%;background:var(--cyan);box-shadow:0 0 10px var(--cyan)}
.wbtns{flex:0 0 auto;display:flex;gap:4px}
.wbtn{width:34px;height:26px;border:0;border-radius:5px;background:transparent;color:#7296af;
  cursor:pointer;font-size:12px;line-height:1;transition:.15s}
.wbtn:hover{background:rgba(0,212,255,.12);color:#dff3ff}
.wbtn.close:hover{background:#c0392b;color:#fff}
.steps{flex:0 0 60px;display:flex;align-items:center;justify-content:center;padding:0 30px}
.step{display:flex;align-items:center;gap:8px;color:#456c88;font-size:12px;white-space:nowrap;transition:.2s}
.step i{width:22px;height:22px;border-radius:50%;border:1px solid #224763;display:grid;place-items:center;
  font-style:normal;font-size:11px;transition:.2s}
.step.active{color:var(--cyan)}
.step.active i{border-color:var(--cyan);background:rgba(0,212,255,.13);box-shadow:0 0 12px rgba(0,212,255,.4)}
.step.done{color:#63aecf}
.step.done i{border-color:#2b6f8d;background:rgba(0,212,255,.07)}
.sline{flex:0 0 44px;height:1px;background:#1b3c5c;margin:0 12px}
.pages{flex:1 1 auto;position:relative;overflow:hidden}
.page{position:absolute;inset:0;padding:4px 48px 14px;display:none;flex-direction:column;animation:in .22s ease}
.page.on{display:flex}
.page.welcome.on{flex-direction:row;gap:40px}
.page .inner{width:100%;max-width:720px;margin:0 auto;display:flex;flex-direction:column;min-height:0}
@keyframes in{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
.col{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
.art{flex:0 0 310px;align-self:stretch;display:flex;align-items:center;justify-content:center;padding-bottom:6px}
.art img{max-width:100%;max-height:100%;object-fit:contain;
  filter:drop-shadow(0 14px 34px rgba(0,0,0,.5))}
h1{font-size:22px;font-weight:700;letter-spacing:.6px;color:#eaf7ff;margin-top:2px}
h1 em{font-style:normal;color:var(--cyan)}
.sub{color:var(--dim);font-size:12px;margin-top:7px;line-height:1.7}
.field{margin-top:16px}
.lab{font-size:11px;color:#8fb4cc;margin-bottom:6px;letter-spacing:.6px}
.row{display:flex;gap:8px}
input[type=text],input[type=password]{flex:1 1 auto;min-width:0;height:34px;padding:0 12px;border-radius:7px;
  border:1px solid #1e4462;background:var(--panel);color:var(--text);font-size:12px;font-family:inherit;
  outline:none;transition:.15s;user-select:text}
input:focus{border-color:var(--cyan);box-shadow:0 0 0 3px rgba(0,212,255,.13)}
.btn{height:34px;padding:0 18px;border-radius:7px;border:1px solid transparent;font-size:12.5px;
  font-family:inherit;cursor:pointer;transition:.15s;white-space:nowrap}
.btn.primary{background:linear-gradient(180deg,#18bce6,#0093c4);color:#00131f;font-weight:700;
  box-shadow:0 4px 16px rgba(0,180,230,.3)}
.btn.primary:hover{filter:brightness(1.09)}
.btn.primary:disabled{opacity:.45;cursor:not-allowed;box-shadow:none;filter:none}
.btn.ghost{background:rgba(255,255,255,.04);border-color:#20455f;color:#a9c9dd}
.btn.ghost:hover{background:rgba(0,212,255,.1);border-color:#2f6c8f;color:#dff3ff}
.btn.ghost:disabled{opacity:.4;cursor:not-allowed}
.check{display:flex;align-items:center;gap:9px;cursor:pointer;font-size:12px;color:#b9d3e3;margin-top:11px}
.check input{appearance:none;width:16px;height:16px;border-radius:4px;border:1px solid #2b5673;
  background:var(--panel);position:relative;cursor:pointer;transition:.15s}
.check input:checked{background:var(--cyan);border-color:var(--cyan)}
.check input:checked::after{content:"";position:absolute;left:5px;top:1px;width:4px;height:8px;
  border:solid #00131f;border-width:0 2px 2px 0;transform:rotate(43deg)}
.nav{flex:0 0 62px;display:flex;align-items:center;gap:10px;padding:0 48px;
  border-top:1px solid rgba(27,60,92,.65);background:rgba(3,13,24,.4)}
.spacer{flex:1 1 auto}
.hint{margin-top:14px;font-size:11.5px;color:#6f95ae;line-height:1.7;min-height:16px}
.hint.ok{color:var(--ok)}
.hint.err{color:var(--err)}
.sum{background:rgba(0,212,255,.045);border:1px solid #17374f;border-radius:9px;
  padding:14px 16px;font-size:12px;color:#a9c9dd;line-height:1.95;word-break:break-all}
.sum b{color:#dff3ff;font-weight:600}
.bar{height:8px;border-radius:5px;background:var(--panel);overflow:hidden;border:1px solid #1b3c5c;margin-top:18px}
.bar>i{display:block;height:100%;width:38%;border-radius:5px;
  background:linear-gradient(90deg,rgba(0,212,255,0),#00d4ff,rgba(0,212,255,0));
  animation:run 1.15s infinite linear}
@keyframes run{from{transform:translateX(-110%)}to{transform:translateX(320%)}}
.donebox{display:none}
.donehead{display:flex;align-items:center;gap:12px;margin-top:6px}
.doneico{width:38px;height:38px;border-radius:50%;background:rgba(74,222,128,.14);
  border:1px solid rgba(74,222,128,.55);display:grid;place-items:center;color:var(--ok);font-size:19px;
  box-shadow:0 0 18px rgba(74,222,128,.25)}
.ov{position:fixed;inset:0;background:rgba(2,8,16,.72);display:none;align-items:center;
  justify-content:center;backdrop-filter:blur(2px);z-index:9}
.ov.on{display:flex}
.card{width:380px;background:#0b2338;border:1px solid #24506f;border-radius:11px;padding:22px 24px;
  box-shadow:0 18px 50px rgba(0,0,0,.55)}
.card p{font-size:12.5px;color:#bcd6e6;line-height:1.8;white-space:pre-wrap;margin-bottom:18px}
.ovbtns{display:flex;justify-content:flex-end;gap:10px}
::-webkit-scrollbar{width:9px}
::-webkit-scrollbar-thumb{background:#1d425e;border-radius:5px}
</style>
</head>
<body>
<div class="win">
  <div class="titlebar">
    <div class="brand pywebview-drag-region"><span class="dot"></span><b>__K_app_name__</b><span>__K_installer_tag__ v__VER__</span></div>
    <div class="wbtns">
      <button class="wbtn" onclick="API.minimize()">—</button>
      <button class="wbtn close" onclick="API.close()">✕</button>
    </div>
  </div>

  <div class="steps" id="steps">
    <div class="step active"><i>1</i>__K_step_location__</div>
    <div class="sline"></div>
    <div class="step"><i>2</i>__K_step_key__</div>
    <div class="sline"></div>
    <div class="step"><i>3</i>__K_step_install__</div>
  </div>

  <div class="pages">
    <section class="page welcome on">
      <div class="col">
        <h1 id="wel-title">__K_welcome__ <em>__K_app_name__</em></h1>
        <div class="sub" id="wel-sub">__K_ver_prefix__ __VER__ · __K_welcome_desc__</div>
        <div class="field">
          <div class="lab">__K_dir_label__</div>
          <div class="row">
            <input type="text" id="dir" spellcheck="false">
            <button class="btn ghost" id="btn-browse">__K_browse__</button>
          </div>
        </div>
        <label class="check"><input type="checkbox" id="chk-desktop" checked>__K_desktop_check__</label>
        <div class="hint">__K_welcome_hint__</div>
      </div>
      <div class="art"><img id="art" src="__ART__" alt=""></div>
    </section>

    <section class="page">
      <div class="inner">
      <h1>__K_key_title__</h1>
      <div class="sub">__K_key_sub__</div>
      <div class="field">
        <div class="lab">API Key</div>
        <div class="row">
          <input type="password" id="key" spellcheck="false" autocomplete="off" placeholder="sk-…">
          <button class="btn ghost" id="btn-show">__K_show__</button>
        </div>
      </div>
      <div class="field">
        <div class="lab">Base URL</div>
        <input type="text" id="url" spellcheck="false">
      </div>
      <div class="field">
        <div class="lab">__K_model_label__</div>
        <input type="text" id="model" spellcheck="false">
      </div>
      <div class="row" style="margin-top:16px">
        <button class="btn ghost" id="btn-test">__K_test_conn__</button>
      </div>
      <div class="hint" id="key-hint">__K_key_hint__</div>
      </div>
    </section>

    <section class="page">
      <div class="inner">
      <div id="ready">
        <h1>__K_ready_title__</h1>
        <div class="sub">__K_ready_sub__</div>
        <div class="field">
          <div class="sum" id="sum"></div>
        </div>
        <label class="check"><input type="checkbox" id="chk-run" checked>__K_run_prefix__ __K_app_name__</label>
        <div class="bar" id="prog" style="display:none"><i></i></div>
        <div class="hint" id="hint3"></div>
      </div>
      <div class="donebox" id="donebox">
        <div class="donehead">
          <div class="doneico">✓</div>
          <h1 style="margin:0" id="done-title">__K_done_title__</h1>
        </div>
        <div class="sub">__K_done_sub__</div>
        <div class="sum" style="margin-top:10px" id="done-dir"></div>
        <div class="hint" style="color:#63aecf" id="done-hint">__K_done_hint__</div>
      </div>
      </div>
    </section>
  </div>

  <div class="nav">
    <button class="btn ghost" id="btn-cancel">__K_cancel__</button>
    <div class="spacer"></div>
    <button class="btn ghost" id="btn-back">__K_back__</button>
    <button class="btn primary" id="btn-next">__K_next__</button>
  </div>
</div>

<div class="ov" id="ov">
  <div class="card">
    <p id="ovmsg"></p>
    <div class="ovbtns">
      <button class="btn ghost" id="ovno">__K_cancel__</button>
      <button class="btn primary" id="ovyes">__K_cont__</button>
    </div>
  </div>
</div>

<script>
var API = null;
var S = { step: 0, dir: "", key: "", url: "https://api.openai.com/v1", model: "gpt-4o",
          desktop: true, run: true, target: "", busy: false, installed: false,
          mode: "install", old: "", installedDir: "" };

function $(s) { return document.querySelector(s); }
function hint(msg, cls, scope) {
  var el = document.querySelector((scope || ".page.on") + " .hint");
  if (!el) return;
  el.className = "hint" + (cls ? " " + cls : "");
  el.textContent = msg || "";
}
function confirmBox(msg) {
  return new Promise(function (res) {
    $("#ovmsg").textContent = msg;
    $("#ov").classList.add("on");
    $("#ovyes").onclick = function () { $("#ov").classList.remove("on"); res(true); };
    $("#ovno").onclick = function () { $("#ov").classList.remove("on"); res(false); };
  });
}
function setStep(n) {
  S.step = n;
  var steps = document.querySelectorAll(".step");
  for (var i = 0; i < steps.length; i++) {
    steps[i].classList.toggle("active", i === n);
    steps[i].classList.toggle("done", i < n);
  }
  var pages = document.querySelectorAll(".page");
  for (var j = 0; j < pages.length; j++) pages[j].classList.toggle("on", j === n);
  $("#btn-back").style.visibility = (n === 0 || S.installed) ? "hidden" : "visible";
  if (!S.installed) {
    var label = "__K_next__";
    if (n === 2) {
      if (S.mode === "repair") label = "__K_btn_repair__";
      else if (S.mode === "upgrade") label = "__K_btn_upgrade__";
      else if (S.mode === "newer") label = "__K_btn_overwrite__";
      else label = "__K_btn_install__";
    }
    $("#btn-next").textContent = label;
  }
}
function refreshSummary() {
  var keytxt;
  if (S.key) keytxt = "__K_sum_filled__";
  else if (S.mode !== "install") keytxt = "__K_sum_kept__";
  else keytxt = "__K_sum_empty__";
  $("#sum").innerHTML =
    "__K_sum_dir__<b>" + esc(S.dir) + "</b><br>" +
    "__K_sum_key__<b>" + keytxt + "</b><br>" +
    "__K_sum_desktop__<b>" + (S.desktop ? "__K_yes__" : "__K_no__") + "</b>";
}
function esc(t) {
  return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function boot() {
  var s = await API.init_state();
  S.mode = s.mode || "install";
  S.old = s.old_version || "";
  S.installedDir = s.installed_dir || "";
  S.dir = s.dir;
  $("#dir").value = s.dir;
  $("#url").value = S.url;
  $("#model").value = S.model;
  applyMode();
}
function applyMode() {
  var mode = S.mode;
  if (mode === "install") return;
  var titleMap = { repair: "__K_welcome_repair__", upgrade: "__K_welcome_upgrade__", newer: "__K_welcome_newer__" };
  var descMap = { repair: "__K_desc_repair__", upgrade: "__K_desc_upgrade__", newer: "__K_desc_newer__" };
  var doneTitleMap = { repair: "__K_done_repair_title__", upgrade: "__K_done_upgrade_title__", newer: "__K_done_overwrite_title__" };
  var doneHintMap = { repair: "__K_done_repair_hint__", upgrade: "__K_done_upgrade_hint__", newer: "__K_done_overwrite_hint__" };
  $("#wel-title").innerHTML = (titleMap[mode] || "__K_welcome__") + " <em>__K_app_name__</em>";
  var desc = (descMap[mode] || "").split("{old}").join(S.old);
  $("#wel-sub").innerHTML = "__K_ver_prefix__ __VER__ · " + esc(desc);
  $("#dir").readOnly = true;
  var bb = $("#btn-browse");
  if (bb) bb.style.display = "none";
  $("#key-hint").textContent = "__K_key_skipped__";
  $("#done-title").textContent = doneTitleMap[mode] || "__K_done_title__";
  $("#done-hint").textContent = doneHintMap[mode] || "__K_done_hint__";
}
async function goNext() {
  if (S.installed) {
    API.finish($("#chk-run").checked, S.target);
    return;
  }
  if (S.busy) return;
  if (S.step === 0) {
    var dir = $("#dir").value.trim();
    if (!dir) { hint("__K_err_dir_empty__", "err"); return; }
    var r = await new Promise(function (resolve) {
      window.__onCheckDir = resolve;
      API.check_dir(dir);
    });
    window.__onCheckDir = null;
    if (!r.ok) { hint(r.msg, "err"); return; }
    if (r.nonempty && S.mode === "install") {
      var go = await confirmBox("__K_confirm_nonempty__");
      if (!go) return;
    }
    S.dir = dir;
    S.desktop = $("#chk-desktop").checked;
    hint("");
    setStep(1);
    return;
  }
  if (S.step === 1) {
    S.key = $("#key").value.trim();
    S.url = $("#url").value.trim() || "https://api.openai.com/v1";
    S.model = $("#model").value.trim() || "gpt-4o";
    hint("");
    refreshSummary();
    setStep(2);
    return;
  }
  await doInstall();
}
async function doInstall() {
  S.busy = true;
  S.desktop = $("#chk-desktop").checked;
  refreshSummary();
  $("#btn-next").disabled = true;
  $("#btn-next").textContent = "__K_installing__";
  $("#btn-back").style.visibility = "hidden";
  $("#btn-cancel").disabled = true;
  $("#ready").style.display = "none";
  $("#prog").style.display = "block";
  $("#hint3").className = "hint";
  $("#hint3").textContent = "__K_writing__";
  var bar = document.querySelector("#prog > i");
  bar.style.animation = "none";
  bar.style.width = "4%";
  window.__onInstallProgress = function (pct, msg) {
    bar.style.width = pct + "%";
    if (msg) $("#hint3").textContent = msg + "（" + pct + "%）";
  };
  await new Promise(function (r) { setTimeout(r, 60); });
  var res = await new Promise(function (resolve) {
    window.__onInstall = resolve;
    API.install({ dir: S.dir, key: S.key, url: S.url, model: S.model, desktop: S.desktop, mode: S.mode });
  });
  window.__onInstall = null;
  window.__onInstallProgress = null;
  $("#prog").style.display = "none";
  if (!res.ok) {
    S.busy = false;
    $("#ready").style.display = "block";
    $("#btn-next").disabled = false;
    $("#btn-next").textContent = "__K_retry__";
    $("#btn-back").style.visibility = "visible";
    $("#btn-cancel").disabled = false;
    $("#hint3").className = "hint err";
    $("#hint3").textContent = "__K_install_fail__" + res.msg;
    return;
  }
  S.target = res.dir;
  S.installed = true;
  S.busy = false;
  $("#btn-next").disabled = false;
  $("#btn-next").textContent = "__K_finished__";
  $("#btn-cancel").style.visibility = "hidden";
  $("#btn-back").style.visibility = "hidden";
  $("#done-dir").textContent = res.dir;
  $("#donebox").style.display = "block";
  document.querySelectorAll(".step").forEach(function (el) { el.classList.add("done"); });
  document.querySelectorAll(".step").forEach(function (el) { el.classList.remove("active"); });
}
window.addEventListener("pywebviewready", function () {
  API = window.pywebview.api;
  $("#btn-next").onclick = goNext;
  $("#btn-back").onclick = function () { if (!S.busy && S.step > 0) setStep(S.step - 1); };
  $("#btn-cancel").onclick = function () { API.close(); };
  $("#btn-browse").onclick = async function () {
    var btn = this;
    if (btn.disabled) return;
    btn.disabled = true;
    var p = await new Promise(function (resolve) {
      window.__onBrowse = resolve;
      API.browse();
    });
    window.__onBrowse = null;
    btn.disabled = false;
    if (p) $("#dir").value = p;
  };
  $("#btn-show").onmousedown = function () { $("#key").type = "text"; };
  $("#btn-show").onmouseup = function () { $("#key").type = "password"; };
  $("#btn-show").onmouseleave = function () { $("#key").type = "password"; };
  $("#btn-test").onclick = async function () {
    var btn = this;
    var key = $("#key").value.trim();
    if (!key) { hint("__K_err_key_empty__", "err"); return; }
    btn.disabled = true;
    hint("__K_testing__");
    var r = await new Promise(function (resolve) {
      window.__onTestKey = resolve;
      API.test_key(key, $("#url").value.trim(), $("#model").value.trim());
    });
    window.__onTestKey = null;
    btn.disabled = false;
    hint((r.ok ? "__K_test_ok__" : "__K_test_fail__") + r.msg, r.ok ? "ok" : "err");
  };
  boot();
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
    return out.replace('__ART__', _data_uri('install_art.png'))


class InstallerApi:
    def __init__(self) -> None:
        self.dir = _default_dir()
        self.window = None
        self.mode = 'install'
        self.old_version = ''
        self.installed_dir = ''

    def _post(self, script: str) -> None:
        try:
            self.window.evaluate_js(script)
        except Exception:
            pass

    def init_state(self) -> dict:
        inst = _detect_installed()
        self.mode, self.old_version = _resolve_mode(inst)
        if inst:
            self.installed_dir = inst['dir']
            if self.mode in ('repair', 'upgrade', 'newer'):
                self.dir = inst['dir']
        return {
            'dir': self.dir,
            'name': APP_NAME,
            'version': VERSION,
            'art': _uri('install_art.png'),
            'mode': self.mode,
            'old_version': self.old_version,
            'installed_dir': self.installed_dir,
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

    def browse(self) -> bool:
        def work() -> None:
            p = ''
            box = {}
            try:
                from System import Action

                def show() -> None:
                    try:
                        box['r'] = self.window.create_file_dialog(
                            webview.FileDialog.FOLDER, directory=self.dir)
                    except Exception:
                        box['r'] = None

                self.window.native.Invoke(Action(show))
            except Exception:
                box['r'] = None
            res = box.get('r')
            if res:
                try:
                    p = os.path.normpath(res[0])
                except Exception:
                    p = ''
            self._post('window.__onBrowse&&window.__onBrowse(%s)' % json.dumps(p))
        threading.Thread(target=work, daemon=True).start()
        return True

    def check_dir(self, path: str) -> bool:
        def work() -> None:
            p = (path or '').strip()
            if not p:
                res = {'ok': False, 'msg': _t('err_dir_empty')}
            else:
                try:
                    os.makedirs(p, exist_ok=True)
                    try:
                        nonempty = bool(os.listdir(p))
                    except OSError:
                        nonempty = False
                    res = {'ok': True, 'nonempty': nonempty}
                except OSError as e:
                    res = {'ok': False, 'msg': _t('err_mkdir', e)}
            self._post('window.__onCheckDir&&window.__onCheckDir(%s)' % json.dumps(res))
        threading.Thread(target=work, daemon=True).start()
        return True

    def test_key(self, key: str, url: str, model: str) -> bool:
        def work() -> None:
            k = (key or '').strip()
            if not k:
                res = {'ok': False, 'msg': _t('err_key_empty')}
            else:
                try:
                    ok, msg = _test_connection(k, (url or DEFAULT_BASE).strip(),
                                               (model or DEFAULT_MODEL).strip())
                except Exception as e:
                    ok, msg = False, str(e)
                res = {'ok': ok, 'msg': msg}
            self._post('window.__onTestKey&&window.__onTestKey(%s)' % json.dumps(res))
        threading.Thread(target=work, daemon=True).start()
        return True

    def install(self, payload: dict) -> bool:
        payload = payload or {}
        target = os.path.normpath((payload.get('dir') or '').strip())

        def progress(pct: int, msg: str) -> None:
            self._post('window.__onInstallProgress&&window.__onInstallProgress(%d,%s)'
                       % (int(pct), json.dumps(msg)))

        def work() -> None:
            try:
                perform_install(
                    target,
                    payload.get('key') or '',
                    payload.get('url') or '',
                    payload.get('model') or '',
                    desktop_shortcut=bool(payload.get('desktop', True)),
                    progress=progress,
                )
                self.dir = target
                res = {'ok': True, 'dir': target}
            except Exception as e:
                res = {'ok': False, 'msg': str(e)}
            self._post('window.__onInstall&&window.__onInstall(%s)' % json.dumps(res))

        threading.Thread(target=work, daemon=True).start()
        return True

    def finish(self, run_app: bool, target: str) -> bool:
        def work() -> None:
            if run_app and target:
                try:
                    subprocess.Popen([os.path.join(target, MAIN_EXE)], cwd=target)
                except Exception:
                    pass
            self._destroy()
        threading.Thread(target=work, daemon=True).start()
        return True


def main() -> None:
    args = [a.lower() for a in sys.argv[1:]]
    self_name = os.path.basename(sys.executable).lower()
    if '--uninstall' in args or self_name == UNINST_EXE:
        run_uninstall('--quiet' in args)
    api = InstallerApi()
    html = _render(HTML)
    x, y = _center_pos(WIN_W, WIN_H)
    window = webview.create_window(
        _t('win_title', APP_NAME, VERSION),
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


if __name__ == '__main__':
    main()