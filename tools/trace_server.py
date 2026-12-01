#!/usr/bin/env python3
"""ローカル専用：アプリを開いて、写真の自動読み取り（tools/trace_memo.py）を使えるようにするサーバ。
  python3 tools/trace_server.py            → ブラウザで http://127.0.0.1:8780/ を開く
・127.0.0.1 だけで待ち受ける（ほかの機械からは使えない。変える設定は作っていない）。
・GitHub Pages には載せない（静的ページでは動かない）。
・認証は claude／codex の CLI に任せる。このサーバはキーやトークンを読まない・返さない。
"""
import http.server, json, os, pathlib, sys, tempfile, threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import trace_memo  # noqa: E402

HOST = '127.0.0.1'
PORT = int(os.environ.get('PORT', '8780'))
MAX_BYTES = 15 * 1024 * 1024
DENY = ('/_prompts', '/.git', '/node_modules', '/tools', '/.claude')
LOCK = threading.Lock()  # 読み取りは1つずつ


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/api/health':
            r = trace_memo.find_reader('auto')
            return self._json(200, {'ok': bool(r), 'reader': r or ''})
        return super().do_GET()

    def send_head(self):
        path = pathlib.Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(ROOT):
            return self.send_error(404)
        parts = path.relative_to(ROOT).parts
        if parts and ('/' + parts[0] in DENY or any(part.startswith('.') for part in parts)):
            return self.send_error(404)
        return super().send_head()

    def do_POST(self):
        if self.path.split('?')[0] != '/api/trace':
            return self.send_error(404)
        try:
            n = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            return self._json(400, {'error': '画像のサイズを読み取れません'})
        ctype = (self.headers.get('Content-Type') or '').lower()
        if not (0 < n <= MAX_BYTES) or not ctype.startswith('image/'):
            return self._json(400, {'error': '画像（15MBまで）を送ってください'})
        ext = {'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/heic': '.heic'}.get(ctype.split(';')[0], '.jpg')
        data = self.rfile.read(n)
        if not LOCK.acquire(blocking=False):
            return self._json(429, {'error': 'いま別の写真を読んでいます。少し待ってください'})
        try:
            with tempfile.TemporaryDirectory(prefix='upload-') as d:
                p = pathlib.Path(d) / ('photo' + ext)
                p.write_bytes(data)
                t = trace_memo.trace(p)
            t['image']['path'] = '（その場の写真）'
            return self._json(200, t)
        except (SystemExit, Exception):
            return self._json(500, {'error': '写真を読み取れませんでした。CLI が使える状態か確認してください'})
        finally:
            LOCK.release()


if __name__ == '__main__':
    srv = http.server.ThreadingHTTPServer((HOST, PORT), Handler)
    print(f'http://{HOST}:{PORT}/ を開いてください（このパソコンだけ。止めるときは Ctrl+C）')
    srv.serve_forever()
