import json
import os
import sys
import threading
import tkinter as tk
import urllib.error
import urllib.request
from tkinter import messagebox, ttk

DEFAULT_BASE = 'https://api.openai.com/v1'
DEFAULT_MODEL = 'gpt-4o'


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
        'title': '莹川六号 - APIKey 设置',
        'heading': 'APIKey 设置',
        'desc': '配置保存后，CircuitLab 的 AI 识别功能即可使用。',
        'show': '显示',
        'model_label': '模型',
        'hint_saved': '当前已保存：%s，留空则保持不变',
        'hint_none': '当前未配置 API Key',
        'config_path_label': '配置文件：',
        'test': '测试连接',
        'save': '保存',
        'quit': '退出',
        'err_key_empty': '请先填写 API Key。',
        'testing': '正在测试连接…',
        'test_ok': '连接成功：',
        'test_fail': '测试失败：',
        'save_fail': '保存失败：%s\n若安装在受保护目录，请以管理员身份运行。',
        'saved_to': '已保存到 %s',
    },
    'en': {
        'title': 'Crystal Current VI - APIKey Settings',
        'heading': 'APIKey Settings',
        'desc': 'After saving, the AI recognition feature of CircuitLab will be available.',
        'show': 'Show',
        'model_label': 'Model',
        'hint_saved': 'Saved: %s. Leave blank to keep it.',
        'hint_none': 'No API Key configured',
        'config_path_label': 'Config file: ',
        'test': 'Test connection',
        'save': 'Save',
        'quit': 'Exit',
        'err_key_empty': 'Please enter the API Key first.',
        'testing': 'Testing connection…',
        'test_ok': 'Connection OK: ',
        'test_fail': 'Test failed: ',
        'save_fail': 'Save failed: %s\nIf installed in a protected folder, run as administrator.',
        'saved_to': 'Saved to %s',
    },
}


def _t(key: str, *args) -> str:
    text = _C[_LANG].get(key, key)
    return text % args if args else text


TITLE = _C[_LANG]['title']


def _app_dir() -> str:
    if getattr(sys, 'frozen', False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.abspath(__file__))


def config_path() -> str:
    return os.path.join(_app_dir(), 'config', 'ai_config.json')


def load_config() -> dict:
    try:
        with open(config_path(), 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {'api_key': '', 'base_url': DEFAULT_BASE, 'model': DEFAULT_MODEL}


def save_config(cfg: dict) -> None:
    path = config_path()
    folder = os.path.dirname(path)
    if folder and not os.path.isdir(folder):
        os.makedirs(folder, exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def mask_key(key: str) -> str:
    if not key:
        return ''
    if len(key) > 12:
        return key[:8] + '••••' + key[-4:]
    return '••••'


def test_connection(api_key: str, base_url: str, model: str) -> tuple:
    url = base_url.rstrip('/') + '/chat/completions'
    payload = {
        'model': model,
        'messages': [{'role': 'user', 'content': 'Hi'}],
        'max_tokens': 5,
    }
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


class SetupWindow:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.cfg = load_config()
        root.title(TITLE)
        root.resizable(False, False)
        root.configure(bg='#f4f6f8')
        self._center(560, 400)
        self._build()

    def _center(self, width: int, height: int) -> None:
        self.root.update_idletasks()
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        x = int((sw - width) / 2)
        y = int((sh - height) / 3)
        self.root.geometry('%dx%d+%d+%d' % (width, height, x, y))

    def _build(self) -> None:
        wrap = tk.Frame(self.root, bg='#f4f6f8', padx=22, pady=18)
        wrap.pack(fill='both', expand=True)

        tk.Label(wrap, text=_t('heading'), font=('Microsoft YaHei UI', 15, 'bold'),
                 bg='#f4f6f8', fg='#123').pack(anchor='w')
        tk.Label(wrap, text=_t('desc'),
                 font=('Microsoft YaHei UI', 9), bg='#f4f6f8', fg='#567').pack(anchor='w', pady=(4, 14))

        form = tk.Frame(wrap, bg='#f4f6f8')
        form.pack(fill='x')
        form.columnconfigure(1, weight=1)

        tk.Label(form, text='API Key', font=('Microsoft YaHei UI', 9), bg='#f4f6f8').grid(
            row=0, column=0, sticky='w', pady=6)
        self.key_var = tk.StringVar()
        self.key_entry = ttk.Entry(form, textvariable=self.key_var, show='•', width=46)
        self.key_entry.grid(row=0, column=1, sticky='ew', padx=(10, 0), pady=6)

        self.show_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(form, text=_t('show'), variable=self.show_var,
                        command=self._toggle_show).grid(row=0, column=2, padx=(8, 0))

        tk.Label(form, text='Base URL', font=('Microsoft YaHei UI', 9), bg='#f4f6f8').grid(
            row=1, column=0, sticky='w', pady=6)
        self.url_var = tk.StringVar(value=self.cfg.get('base_url') or DEFAULT_BASE)
        ttk.Entry(form, textvariable=self.url_var, width=46).grid(
            row=1, column=1, columnspan=2, sticky='ew', padx=(10, 0), pady=6)

        tk.Label(form, text=_t('model_label'), font=('Microsoft YaHei UI', 9), bg='#f4f6f8').grid(
            row=2, column=0, sticky='w', pady=6)
        self.model_var = tk.StringVar(value=self.cfg.get('model') or DEFAULT_MODEL)
        ttk.Entry(form, textvariable=self.model_var, width=46).grid(
            row=2, column=1, columnspan=2, sticky='ew', padx=(10, 0), pady=6)

        old_key = self.cfg.get('api_key') or ''
        hint = _t('hint_saved', mask_key(old_key)) if old_key else _t('hint_none')
        self.hint_label = tk.Label(wrap, text=hint, font=('Microsoft YaHei UI', 8),
                                   bg='#f4f6f8', fg='#789')
        self.hint_label.pack(anchor='w', pady=(10, 0))

        self.status = tk.Label(wrap, text='', font=('Microsoft YaHei UI', 9),
                               bg='#f4f6f8', fg='#0a7c3f')
        self.status.pack(anchor='w', pady=(8, 0))

        self.path_label = tk.Label(wrap, text=_t('config_path_label') + config_path(),
                                   font=('Microsoft YaHei UI', 8), bg='#f4f6f8', fg='#98a', wraplength=510,
                                   justify='left')
        self.path_label.pack(anchor='w', pady=(4, 0))

        btns = tk.Frame(wrap, bg='#f4f6f8')
        btns.pack(fill='x', pady=(18, 0))
        ttk.Button(btns, text=_t('test'), command=self._on_test).pack(side='left')
        ttk.Button(btns, text=_t('save'), command=self._on_save).pack(side='left', padx=8)
        ttk.Button(btns, text=_t('quit'), command=self.root.destroy).pack(side='right')

    def _toggle_show(self) -> None:
        self.key_entry.configure(show='' if self.show_var.get() else '•')

    def _current_values(self) -> tuple:
        key = self.key_var.get().strip() or (self.cfg.get('api_key') or '')
        url = self.url_var.get().strip() or DEFAULT_BASE
        model = self.model_var.get().strip() or DEFAULT_MODEL
        return key, url, model

    def _set_status(self, text: str, ok: bool) -> None:
        self.status.configure(text=text, fg='#0a7c3f' if ok else '#c0392b')

    def _on_test(self) -> None:
        key, url, model = self._current_values()
        if not key:
            messagebox.showwarning(TITLE, _t('err_key_empty'), parent=self.root)
            return
        self._set_status(_t('testing'), True)
        threading.Thread(target=self._test_worker, args=(key, url, model), daemon=True).start()

    def _test_worker(self, key: str, url: str, model: str) -> None:
        ok, msg = test_connection(key, url, model)
        self.root.after(0, lambda: self._set_status((_t('test_ok') if ok else _t('test_fail')) + msg, ok))

    def _on_save(self) -> None:
        key, url, model = self._current_values()
        if not key:
            messagebox.showwarning(TITLE, _t('err_key_empty'), parent=self.root)
            return
        cfg = {'api_key': key, 'base_url': url, 'model': model}
        try:
            save_config(cfg)
        except Exception as e:
            messagebox.showerror(TITLE, _t('save_fail', e), parent=self.root)
            return
        self.cfg = cfg
        self.key_var.set('')
        self.key_entry.configure(show='•')
        self.show_var.set(False)
        self.hint_label.configure(text=_t('hint_saved', mask_key(key)))
        self._set_status(_t('saved_to', config_path()), True)


def main() -> None:
    root = tk.Tk()
    try:
        ttk.Style().theme_use('vista')
    except Exception:
        pass
    SetupWindow(root)
    root.mainloop()


if __name__ == '__main__':
    main()