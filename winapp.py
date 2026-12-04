import base64
import os
import socket
import sys
import threading
import time
import urllib.request
import json

import webview
from waitress import serve

import app as flask_app

HOST = '127.0.0.1'
PORT = 5798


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


_ZH = _is_zh()
APP_TITLE = '莹川六号' if _ZH else 'Crystal Current VI'
ALL_FILES_FILTER = '所有文件 (*.*)' if _ZH else 'All files (*.*)'


class Api:
    def save_file(self, data_b64, filename, file_filter):
        if not webview.windows:
            return {'ok': False, 'cancel': False, 'path': '', 'error': 'no window'}
        win = webview.windows[0]
        filters = tuple(f for f in (file_filter, ALL_FILES_FILTER) if f)
        dialog_type = getattr(getattr(webview, 'FileDialog', None), 'SAVE', None)
        if dialog_type is None:
            dialog_type = webview.SAVE_DIALOG
        try:
            chosen = win.create_file_dialog(
                dialog_type,
                save_filename=filename or 'file',
                file_types=filters,
            )
        except Exception as exc:
            return {'ok': False, 'cancel': False, 'path': '', 'error': str(exc)}
        if not chosen:
            return {'ok': False, 'cancel': True, 'path': ''}
        path = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        try:
            raw = base64.b64decode(data_b64 or '')
            with open(path, 'wb') as fh:
                fh.write(raw)
        except Exception as exc:
            return {'ok': False, 'cancel': False, 'path': '', 'error': str(exc)}
        return {'ok': True, 'cancel': False, 'path': path}


def _port_open(host: str, port: int) -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.3)
    try:
        return s.connect_ex((host, port)) == 0
    finally:
        s.close()


def _server_alive() -> bool:
    try:
        with urllib.request.urlopen(f'http://{HOST}:{PORT}/api/health', timeout=1.0) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        return bool(data.get('name'))
    except Exception:
        return False


def _serve() -> None:
    serve(flask_app.app, host=HOST, port=PORT, threads=8)



def _on_closed() -> None:
    os._exit(0)


def main() -> None:
    if not (_port_open(HOST, PORT) and _server_alive()):
        threading.Thread(target=_serve, daemon=True).start()
        for _ in range(80):
            if _port_open(HOST, PORT):
                break
            time.sleep(0.1)

    window = webview.create_window(
        APP_TITLE,
        f'http://{HOST}:{PORT}/',
        width=1480,
        height=920,
        min_size=(1024, 700),
        js_api=Api(),
    )
    window.events.closed += _on_closed
    webview.start()
    os._exit(0)


if __name__ == '__main__':
    main()