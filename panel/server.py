"""Serves the Vibe Team page to this computer only, and records which advice Rachel takes.

Run:  python3 panel/server.py   then open http://127.0.0.1:8770
"""
import datetime
import http.server
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, '..', 'library', 'advice-log.md')
PORT = 8770


def clean(text):
    return ' '.join(str(text).replace('|', '/').split())[:200]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        # Only the page itself may write, and only one row to the advice record.
        origin = self.headers.get('Origin', '')
        if self.path != '/log' or origin not in (f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}'):
            self.send_error(403)
            return
        try:
            body = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 4000)))
            advice, decision = clean(body['advice']), clean(body['decision'])
        except (ValueError, KeyError):
            self.send_error(400)
            return
        if advice and os.path.exists(LOG):
            with open(LOG, 'a', encoding='utf-8') as log:
                log.write(f'| {datetime.date.today().isoformat()} | {advice} | {decision} |  |\n')
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
