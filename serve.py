#!/usr/bin/env python3
# 无 Node.js 时的兜底静态服务（macOS 自带 python3）
# 用法: python3 serve.py [端口] [--no-open]
import os
import sys
import webbrowser
import mimetypes
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8083
for a in sys.argv[1:]:
    if a.isdigit():
        PORT = int(a)
NO_OPEN = '--no-open' in sys.argv

EXTRA = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
    '.data': 'application/octet-stream',
    '.tflite': 'application/octet-stream',
    '.binarypb': 'application/octet-stream',
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        if ext in EXTRA:
            return EXTRA[ext]
        return mimetypes.guess_type(path)[0] or 'application/octet-stream'

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    os.chdir(ROOT)
    url = 'http://127.0.0.1:%d/' % PORT
    print('极光圣诞本地版已启动：' + url)
    print('关闭这个窗口即停止服务。')
    if not NO_OPEN:
        webbrowser.open(url)
    try:
        ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
