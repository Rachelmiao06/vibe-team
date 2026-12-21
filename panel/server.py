"""Serves the Vibe Team page to this computer only, records which advice Rachel takes,
and passes her button presses to the Coordinator through inbox.jsonl.

Run:  python3 panel/server.py   then open http://127.0.0.1:8770
"""
import datetime
import glob
import http.server
import json
import os
import re
import subprocess
import sys
import threading
import time
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, '..', 'library', 'advice-log.md')
PORT = int(os.environ.get("PORT", 8770))
INBOX = os.path.join(HERE, 'inbox.jsonl')
INBOX_LOCK = threading.Lock()
POST_ID = re.compile(r'[A-Za-z0-9_.:-]{1,80}')
NEEDS_POST = ('choice', 'do', 'explain', 'skip', 'task', 'part', 'version', 'undo', 'shots', 'compare')
NO_POST = ('sync', 'tidy')
# On the Tests page a press names what to do and the finding ("fix:login-screen") or the group of findings ("assign:cause.dead-buttons"), the kinds of test to run ("browser.fixes"),
# one requirement ("agreed:task-12"), or the test users for a new test ("with:maya.sam").
CAST = r'with:(?:maya|sam|lin|omar|ivy)(?:\.(?:maya|sam|lin|omar|ivy)){0,4}'
TESTS_POST = {
    'finding': re.compile(r'(?:fix|retest|later|dismiss|reopen|guard|rule|propose|noguard|reguard|steps):[A-Za-z0-9_.-]{1,60}'),
    'test': re.compile(r'(?:{0})(?:\.(?:{0})){{0,2}}|agreed:[A-Za-z0-9_.-]{{1,60}}|extract:(?:readme|plan|tasks)(?:\.(?:readme|plan|tasks)){{0,2}}|'.format('browser|accessibility|ai|manual|fixes|agreed|again|extract|causes|checks|review|shots') + CAST),
    'trial': re.compile(CAST),
    'pattern': re.compile(r'(?:investigate:page|(?:investigate|gather|reanalyze|assign|retest|prevent|guard):cause)\.[A-Za-z0-9_.-]{1,60}'),
    'regroup': re.compile(r'cause\.[A-Za-z0-9_.-]{1,60}'),
    'require': re.compile(r'(?:remove:)?[A-Za-z0-9_.-]{1,60}'),
}
# The presses that carry words she typed. Everything else is a button, and takes none.
TYPED = ('trial', 'require', 'regroup')
# With a new name for a group: the findings that move, each to another group or to none.
MOVE = re.compile(r'none|cause\.[A-Za-z0-9_.-]{1,60}')
# Also the length of the box on the page.
WISH_MAX = 300
# A project's folder name inside ~/dev: what "watch" may carry. The mod checks that the folder exists.
PROJECT = re.compile(r'[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}')


def wish(text):
    """What she typed, on one line and without invisible characters. None when it is empty or too long: never cut, or half a sentence would be answered."""
    if not isinstance(text, str) or len(text) > 4 * WISH_MAX:
        return None
    seen = ''.join(' ' if char.isspace() else char for char in text if char.isspace() or not unicodedata.category(char).startswith('C'))
    said = ' '.join(seen.split())
    return said if 2 <= len(said) <= WISH_MAX else None


def action(body):
    """The one inbox line for a button press, or None if the body is not exactly a known action."""
    if not isinstance(body, dict) or set(body) - {'kind', 'postId', 'choice', 'project', 'shown', 'text', 'moves'}:
        return None
    kind, post_id, choice = body.get('kind'), body.get('postId'), body.get('choice')
    # Words are taken for these presses only. Taking a requirement out needs none.
    typed = isinstance(kind, str) and kind in TYPED and not str(post_id).startswith('remove:')
    if ('text' in body) != typed:
        return None
    said = wish(body['text']) if typed else None
    if typed and said is None:
        return None
    moves = body.get('moves')
    if 'moves' in body and (kind != 'regroup' or not isinstance(moves, dict) or len(moves) > 40 or not all(
            re.fullmatch(r'[A-Za-z0-9_.-]{1,60}', one) and isinstance(to, str) and MOVE.fullmatch(to) for one, to in moves.items())):
        return None
    if kind == 'watch':
        # Switch the panel to another project: a folder name and nothing else.
        project = body.get('project')
        if set(body) != {'kind', 'project'} or not isinstance(project, str) or not PROJECT.fullmatch(project) or '..' in project:
            return None
        return {'at': int(time.time() * 1000), 'kind': kind, 'postId': None, 'choice': None, 'project': project}
    if 'project' in body:
        return None
    # The project her page showed at the press. Absent from a page opened before it was sent along.
    shown = body.get('shown')
    if 'shown' in body and (not isinstance(shown, str) or not PROJECT.fullmatch(shown) or '..' in shown):
        return None
    if kind in NEEDS_POST:
        if not isinstance(post_id, str) or not POST_ID.fullmatch(post_id):
            return None
    elif isinstance(kind, str) and kind in TESTS_POST:
        if not isinstance(post_id, str) or not TESTS_POST[kind].fullmatch(post_id):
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
    return {'at': int(time.time() * 1000), 'kind': kind, 'postId': post_id, 'choice': choice, **({'shown': shown} if shown else {}), **({'text': said} if said else {}), **({'moves': moves} if moves else {})}


SCRIPTS = os.path.join(HERE, '..', 'plugin', 'scripts')
STATE = os.path.join(HERE, 'state.json')
# What the chats remember together. Only read here, never written.
STORE = os.path.expanduser('~/.claude/plugins/store/vibe-team_inline-*.json')
# An awake chat renews its mark every 10 seconds.
CHAT_STALE_S = 25
# It reads the inbox every second, also while it works.
HAND_OVER_S = 5
SHOW_LOCK = threading.Lock()
newest_ask = 0
# With no chat awake nobody reads the project again, so the server does, while she looks at the page.
REFRESH_S = 60
# With a chat awake, what it read of the project may be this old before the open page asks it to read again.
READ_AGAIN_S = 5 * 60
REFRESH_LOCK = threading.Lock()
last_refresh = 0.0


def memory():
    files = sorted(glob.glob(STORE), key=os.path.getmtime)
    try:
        with open(files[-1], encoding='utf-8') as held:
            found = json.load(held)
        return found if isinstance(found, dict) else {}
    except (IndexError, OSError, ValueError):
        return {}


def refused():
    """The presses of the last minutes that a chat did nothing with, so the page can make those buttons pressable again."""
    held = memory().get('refused')
    return [one for one in held if isinstance(one, dict) and isinstance(one.get('at'), (int, float)) and time.time() - one['at'] / 1000 < 600] if isinstance(held, list) else []


def has_chat():
    """Whether a chat with Vibe Team awake is there to take a press."""
    owner = memory().get('owner')
    at = owner.get('at') if isinstance(owner, dict) else None
    return isinstance(at, (int, float)) and time.time() - at / 1000 < CHAT_STALE_S


def hand_over(line):
    """Puts a press in the inbox and waits until a chat has read it. Takes it out again when none does: never a press that is lost, or done later by surprise."""
    with INBOX_LOCK:
        with open(INBOX, 'ab') as inbox:
            before = inbox.tell()
            inbox.write(json.dumps(line).encode() + b'\n')
            after = inbox.tell()
        until = time.time() + HAND_OVER_S
        while time.time() < until:
            if (memory().get('inboxOffset') or 0) >= after:
                return True
            time.sleep(0.1)
        if os.path.getsize(INBOX) == after and (memory().get('inboxOffset') or 0) <= before:
            os.truncate(INBOX, before)
            return False
        return True


def ask(script, *args):
    done = subprocess.run([sys.executable, '-B', os.path.join(SCRIPTS, script), *args], capture_output=True, text=True, timeout=60)
    return json.loads(done.stdout)


def card(post, scan):
    """A remembered post, as the page reads it."""
    keep = {key: str(post.get(key) or '') for key in ('id', 'role', 'kind', 'text', 'advice', 'context', 'reason', 'source', 'detail', 'answered', 'explanation', 'full')}
    whole = ' '.join(part for part in (keep['text'], keep['context']) if part)
    path = scan['path']
    options = post.get('options') if keep['kind'] == 'decision' else []
    return {
        **keep,
        'isFromRules': False,
        'explainPending': False,
        'choices': [{'label': one, 'copy': f'In {path}. About "{whole}": I choose "{one}".'} for one in options or []],
        'doIt': scan['say']['doNote'].replace('{advice}', whole) if keep['kind'] == 'note' else '',
        'explain': f'Explain: {whole} Explain the reason and the trade-off clearly, with one example from my project.',
    }


def show(name):
    """Puts another project on the page without any chat. '' when it worked, else why not."""
    global newest_ask
    newest_ask += 1
    mine = newest_ask
    with SHOW_LOCK:
        # She picked something else while this one waited.
        if mine != newest_ask:
            return ''
        try:
            found = ask('projects.py', name)
            if not found.get('ok'):
                return found.get('why') or 'it could not be read'
            scan = ask('scan.py', found['path'])
            names = ask('projects.py')
        except (OSError, ValueError, subprocess.SubprocessError):
            return 'it could not be read'
        if not scan.get('ok'):
            return 'it could not be read'
        if mine != newest_ask:
            return ''
        kept = memory().get(f'bundle:{name}')
        kept = kept if isinstance(kept, dict) else {}
        dismissed = kept.get('dismissed') or []
        posts = [card(post, scan) for post in kept.get('posts') or [] if post.get('id') not in dismissed and not str(post.get('id')).startswith('post-watch-')]
        posts.append(card({'id': 'page-alone', 'role': 'coordinator', 'kind': 'report', 'text': 'No chat is connected, so new recommendations and decisions aren’t shown. To connect one, say "vibe coding, open the panel" in a new chat.'}, scan))
        state = {
            'updatedAt': int(time.time() * 1000),
            # The next chat that wakes starts from the project she left on show.
            'by': 'page',
            'scan': scan,
            'posts': posts,
            'helpers': [],
            'tests': kept.get('tests'),
            'projects': names if name in names else [name, *names],
            'plan': [],
            'goals': kept.get('goals') or [],
            'verdicts': kept.get('verdicts') or {},
            'checks': [],
            'stepNote': '',
            'copy': {'syncMain': scan['say']['syncMain'], 'tidy': scan['say']['tidy']},
        }
        draft = STATE + '.page.tmp'
        with open(draft, 'w', encoding='utf-8') as out:
            json.dump(state, out, ensure_ascii=False)
        os.replace(draft, STATE)
        return ''


def still_true(post, was, scan):
    """A card made by the rules holds only while its pull request is as it was. What a chat wrote stays."""
    if not str(post.get('id')).startswith('rule-'):
        return True
    found = re.match(r'rule-pr-(\d+)(?!\d)', str(post.get('id')))
    same = lambda held: next(((pr.get('head'), pr.get('checks'), pr.get('hasConflict')) for pr in held.get('prs') or [] if found and pr.get('number') == int(found[1])), None)
    return same(scan) is not None and same(was) == same(scan)


def read_again():
    """A chat is awake but has read nothing for a while: ask it to look at the project again."""
    global last_refresh
    try:
        with open(STATE, encoding='utf-8') as file:
            read_at = datetime.datetime.fromisoformat(json.load(file)['scan']['scannedAt']).timestamp()
    except (OSError, ValueError, KeyError, TypeError):
        return
    if time.time() - max(read_at, last_refresh) < READ_AGAIN_S:
        return
    last_refresh = time.time()
    with INBOX_LOCK, open(INBOX, 'ab') as inbox:
        inbox.write(json.dumps({'at': int(time.time() * 1000), 'kind': 'read', 'postId': None, 'choice': None}).encode() + b'\n')


def refresh():
    """Reads the project on show again when no chat does, so the page never asks for something that was settled hours ago."""
    global last_refresh
    if has_chat() or time.time() - last_refresh < REFRESH_S or not REFRESH_LOCK.acquire(blocking=False):
        return
    try:
        last_refresh = time.time()
        with open(STATE, encoding='utf-8') as file:
            before = json.load(file)
        if time.time() - before['updatedAt'] / 1000 < REFRESH_S:
            return
        found = ask('projects.py', before['scan']['project'])
        scan = ask('scan.py', found['path']) if found.get('ok') else {}
        if not scan.get('ok'):
            return
        with SHOW_LOCK:
            with open(STATE, encoding='utf-8') as file:
                state = json.load(file)
            # A chat woke up, or she picked another project meanwhile: theirs is newer.
            if has_chat() or state['updatedAt'] != before['updatedAt']:
                return
            posts = [post for post in state.get('posts') or [] if still_true(post, state['scan'], scan)]
            # What a chat had worked out from the old reading goes: next to the new one it would be wrong.
            state.update(updatedAt=int(time.time() * 1000), scan=scan, posts=posts, checks=[], stepNote='', copy={'syncMain': scan['say']['syncMain'], 'tidy': scan['say']['tidy']}, isWorking=False, helpers=[], chats=[{**chat, 'isWorking': False, 'helpers': []} for chat in state.get('chats') or []])
            draft = STATE + '.page.tmp'
            with open(draft, 'w', encoding='utf-8') as out:
                json.dump(state, out, ensure_ascii=False)
            os.replace(draft, STATE)
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        pass
    finally:
        REFRESH_LOCK.release()


def clean(text):
    return ' '.join(str(text).replace('|', '/').split())[:200]


# What the browser may do with the page: run only its own code, and never show it inside another site.
PROTECT = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
           "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; "
           "form-action 'none'; frame-ancestors 'none'")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', PROTECT)
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def is_own(self):
        # A page elsewhere can point its own name at this computer; the name it asks by gives it away.
        if self.headers.get('Host', '') in (f'127.0.0.1:{PORT}', f'localhost:{PORT}'):
            return True
        self.send_error(403)
        return False

    def do_HEAD(self):
        if self.is_own():
            super().do_HEAD()

    def do_GET(self):
        if not self.is_own():
            return
        if self.path in ('/alive', '/alive?looking'):
            isThere = has_chat()
            if self.path.endswith('looking'):
                threading.Thread(target=read_again if isThere else refresh, daemon=True).start()
            return self.reply({'hasChat': isThere, 'refused': refused()})
        super().do_GET()

    def do_POST(self):
        if not self.is_own():
            return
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
            # Room for a whole typed sentence, also in Chinese (three bytes a character).
            line = action(json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 4000))))
        except ValueError:
            line = None
        if line is None:
            self.send_error(400)
            return
        if not has_chat():
            # Nobody is there to take it. Another project can be shown from here; anything else needs a chat.
            if line['kind'] != 'watch':
                return self.reply({'ok': False, 'why': 'no chat'})
            why = show(line['project'])
            return self.reply({'ok': why == '', 'why': why})
        if hand_over(line):
            return self.reply({'ok': True})
        # The chat closed a moment ago without saying so.
        why = show(line['project']) if line['kind'] == 'watch' else 'no chat'
        self.reply({'ok': why == '', 'why': why})

    def reply(self, body):
        answer = json.dumps(body).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
