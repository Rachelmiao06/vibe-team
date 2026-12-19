"""Serves the Vibe Team page to this computer only, records which advice Rachel takes,
and passes her button presses to the Coordinator through inbox.jsonl.

Run:  python3 panel/server.py   then open http://127.0.0.1:8770
"""
import datetime
import http.server
import json
import os
import re
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, '..', 'library', 'advice-log.md')
PORT = 8770
INBOX = os.path.join(HERE, 'inbox.jsonl')
INBOX_LOCK = threading.Lock()
POST_ID = re.compile(r'[A-Za-z0-9_.:-]{1,80}')
NEEDS_POST = ('choice', 'do', 'explain', 'skip')
NO_POST = ('sync', 'tidy')
# A project's folder name inside ~/dev: what "watch" may carry. The mod checks that the folder exists.
PROJECT = re.compile(r'[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}')


def action(body):
    """The one inbox line for a button press, or None if the body is not exactly a known action."""
    if not isinstance(body, dict) or set(body) - {'kind', 'postId', 'choice', 'project'}:
        return None
    kind, post_id, choice = body.get('kind'), body.get('postId'), body.get('choice')
    if kind == 'watch':
        # Switch the panel to another project: a folder name and nothing else.
        project = body.get('project')
        if set(body) != {'kind', 'project'} or not isinstance(project, str) or not PROJECT.fullmatch(project) or '..' in project:
            return None
        return {'at': int(time.time() * 1000), 'kind': kind, 'postId': None, 'choice': None, 'project': project}
    if 'project' in body:
        return None
    if kind in NEEDS_POST:
        if not isinstance(post_id, str) or not POST_ID.fullmatch(post_id):
            return None
    elif kind in NO_POST:
        if 'postId' in body:
            return None
    else:
        return None
    if kind == 'choice':
        if type(choice) is not int or not 0 <= choice <= 3:
            return None
    elif 'choice' in body:
        return None
    return {'at': int(time.time() * 1000), 'kind': kind, 'postId': post_id, 'choice': choice}


def clean(text):
    return ' '.join(str(text).replace('|', '/').split())[:200]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        # Only the page itself may write: one row to the advice record, or one button press to the inbox.
        origin = self.headers.get('Origin', '')
        if self.path not in ('/log', '/act') or origin not in (f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}'):
            self.send_error(403)
            return
        if self.path == '/act':
            self.act()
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

    def act(self):
        try:
            line = action(json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 1000))))
        except ValueError:
            line = None
        if line is None:
            self.send_error(400)
            return
        with INBOX_LOCK, open(INBOX, 'a', encoding='utf-8') as inbox:
            inbox.write(json.dumps(line) + '\n')
        answer = b'{"ok": true}'
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
