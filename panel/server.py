"""Serves the Tiny PM page to this computer only, records which advice the owner takes,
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
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import reader  # noqa: E402

sys.path.insert(1, os.path.join(HERE, '..', 'plugin', 'scripts'))
from home import seed  # noqa: E402
import looks  # noqa: E402
import made  # noqa: E402

LOG = os.path.join(HERE, '..', 'library', 'advice-log.md')
PORT = int(os.environ.get("PORT", 8770))
INBOX = os.path.join(HERE, 'inbox.jsonl')
INBOX_LOCK = threading.Lock()
POST_ID = re.compile(r'[A-Za-z0-9_.:-]{1,80}')
NEEDS_POST = ('choice', 'do', 'explain', 'skip', 'task', 'part', 'version', 'undo', 'shots', 'compare', 'handoff', 'memory', 'second')
# A press on the Memory page: a verb for one entry, or for the whole log. The words come from plugin/hooks/memory.js.
MEMORY_ID = re.compile(r'(use|edit|why|key|unkey|short|replace|rule|technique|check):[dplgt]-[A-Za-z0-9_-]{1,40}|add|titles|review')
NO_POST = ('sync', 'tidy', 'ask')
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
TYPED = ('ask', 'preview', 'explore', 'trial', 'require', 'regroup')
# With a new name for a group of findings: the findings that move, each to another group or to none.
MOVE = re.compile(r'none|cause\.[A-Za-z0-9_.-]{1,60}')
# What a typed line is about: the scenario a change starts from (may be left out), or the component a question is about.
ABOUT = {'preview': re.compile(r'scene-[a-z]{2,20}:\d|explore-e\d{1,20}'), 'explore': re.compile(r'ask-[a-z]{2,20}')}
# The next steps a recommendation can offer: the same names as plugin/hooks/handoff.js. The words for each are the plugin's own.
STEPS = ('investigate', 'review', 'plan', 'dependencies', 'test', 'fix', 'lesson', 'act')
# The parts of the page a question can be asked from.
TABS = ('now', 'structure', 'git', 'tests', 'review')
# A project's folder name inside ~/dev: what "watch" may carry. The mod checks that the folder exists.
PROJECT = re.compile(r'[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}')
# Also the length of the box on the page.
WISH_MAX = 300


def wish(text):
    """What she typed, on one line and without invisible characters. None when it is empty or too long: never cut, or half a sentence would be answered."""
    if not isinstance(text, str) or len(text) > 4 * WISH_MAX:
        return None
    seen = ''.join(' ' if char.isspace() else char for char in text if char.isspace() or not unicodedata.category(char).startswith('C'))
    said = ' '.join(seen.split())
    return said if 2 <= len(said) <= WISH_MAX else None


def action(body):
    """The one inbox line for a button press, or None if the body is not exactly a known action."""
    if not isinstance(body, dict) or set(body) - {'kind', 'postId', 'choice', 'project', 'shown', 'text', 'tab', 'step', 'moves'}:
        return None
    kind, post_id, choice = body.get('kind'), body.get('postId'), body.get('choice')
    # Words are taken for these presses only. Taking a requirement out needs none.
    typed = isinstance(kind, str) and kind in TYPED and not (kind == 'require' and str(post_id).startswith('remove:'))
    if ('text' in body) != typed or ('tab' in body) != (kind == 'ask'):
        return None
    if ('step' in body) != (kind == 'handoff') or kind == 'handoff' and body['step'] not in STEPS:
        return None
    said = wish(body['text']) if typed else None
    if typed and said is None or kind == 'ask' and body['tab'] not in TABS:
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
        if not isinstance(post_id, str) or not POST_ID.fullmatch(post_id) or kind == 'memory' and not MEMORY_ID.fullmatch(post_id):
            return None
    elif isinstance(kind, str) and kind in ABOUT:
        if ('postId' in body or kind == 'explore') and (not isinstance(post_id, str) or not ABOUT[kind].fullmatch(post_id)):
            return None
    elif isinstance(kind, str) and kind in TESTS_POST:
        if not isinstance(post_id, str) or not TESTS_POST[kind].fullmatch(post_id):
            return None
    elif kind in NO_POST:
        if 'postId' in body:
            return None
    else:
        return None
    # A plan is asked for with the option that is picked at that moment.
    if kind == 'choice' or (kind == 'do' and 'choice' in body and post_id.startswith('preview-')):
        if type(choice) is not int or not 0 <= choice <= 3:
            return None
    elif 'choice' in body:
        return None
    return {'at': int(time.time() * 1000), 'kind': kind, 'postId': post_id, 'choice': choice, **({'shown': shown} if shown else {}),
            **({'text': said} if said else {}), **({'tab': body['tab']} if kind == 'ask' else {}), **({'step': body['step']} if kind == 'handoff' else {}), **({'moves': moves} if moves else {})}


SCRIPTS = os.path.join(HERE, '..', 'plugin', 'scripts')
STATE = os.path.join(HERE, 'state.json')
# Each project's page, by its name: a tab reads the one of its own project (plugin/scripts/publish.py writes them too).
STATES = 'states'
# What the chats remember together. Only read here, never written.
STORE = os.path.expanduser('~/.claude/plugins/store/vibe-team_inline-*.json')
# An awake chat renews its mark every 10 seconds.
CHAT_STALE_S = 25
# It reads the inbox every second, also while it works.
HAND_OVER_S = 5
SHOW_LOCK = threading.Lock()
# With no chat awake nobody reads the project again, so the server does, while she looks at the page.
REFRESH_S = 60
# With a chat awake, what it read of the project may be this old before the open page asks it to read again.
READ_AGAIN_S = 5 * 60
REFRESH_LOCK = threading.Lock()
# When each project was last read again.
last_refresh = {}

# Reads the code for a preview or a question, with or without a chat.
claude = reader.found


def readings():
    return reader.Readings(os.path.join(HERE, 'readings.json'))


READINGS = readings()


def is_project(name):
    return isinstance(name, str) and bool(PROJECT.fullmatch(name)) and '..' not in name


def state_path(project):
    return os.path.join(os.path.dirname(STATE), STATES, f'{project}.json')


def held_in(path):
    try:
        with open(path, encoding='utf-8') as file:
            found = json.load(file)
        return found if isinstance(found, dict) and isinstance(found.get('scan'), dict) else None
    except (OSError, ValueError):
        return None


def state_of(project):
    """The newest page of a project, or None. Without a project: the last one a chat wrote about. A chat with an older Tiny PM writes only that one."""
    last = held_in(STATE)
    if not project:
        return last
    own = held_in(state_path(project)) if is_project(project) else None
    last = last if last and last['scan'].get('project') == project else None
    return max((one for one in (own, last) if one), key=lambda one: one.get('updatedAt') or 0, default=None)


def keep_state(project, state, is_last=False):
    for path in [state_path(project)] + ([STATE] if is_last else []):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        draft = path + '.page.tmp'
        with open(draft, 'w', encoding='utf-8') as out:
            json.dump(state, out, ensure_ascii=False)
        os.replace(draft, path)


def read_here(line):
    """(whether the server answers this press itself, the press as a chat should get it)."""
    try:
        state = state_of(line.get('shown')) or {}
        scan = state['scan']
        # Pressed on the page of another project than the one on show.
        if line.get('shown', scan['project']) != scan['project'] or not scan.get('structure'):
            return False, line
        there = claude()
        if there and READINGS.answer(there, scan, line):
            return True, line
        return False, READINGS.for_chat(scan['project'], line, state.get('preview'))
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return False, line


# Where the first copy of Tiny PM lived, on the author's computer. A chat from before the marks named their folder writes there, and nowhere else;
# every chat started since names its folder, so on any other computer this is never used.
LIVE = os.path.expanduser('~/dev/vibe-team/panel')


def is_ours(folder):
    """Whether a mark was left by a chat whose plugin writes to this page's own folder. Two copies must never read each other's presses."""
    return os.path.realpath(folder if isinstance(folder, str) and folder else LIVE) == os.path.realpath(HERE)


def memory():
    """What the chats of this page remember. A page with no chats of its own (a preview) reads the newest, to have something to show."""
    return read_memory()[0]


def read_memory():
    """(what is remembered, the file that could not be read or ''). A file that cannot be read is not the same as nothing saved, so it is named when no other holds what this page's chats kept."""
    found, unread = [], ''
    for name in sorted(glob.glob(STORE), key=os.path.getmtime, reverse=True):
        try:
            with open(name, encoding='utf-8') as held:
                kept = json.load(held)
        except (OSError, ValueError):
            kept = None
        if isinstance(kept, dict):
            found.append(kept)
        else:
            unread = unread or name
    own = next((kept for kept in found if is_ours(kept.get('panel'))), None)
    return (own, '') if own is not None else (found[0] if found else {}, unread)


def refused():
    """The presses of the last minutes that a chat did nothing with, so the page can make those buttons pressable again."""
    held = memory().get('refused')
    return [one for one in held if isinstance(one, dict) and isinstance(one.get('at'), (int, float)) and time.time() - (one.get('saidAt') or one['at']) / 1000 < 600] if isinstance(held, list) else []


def owner():
    """The mark of the chat that takes presses, when it is fresh."""
    held = memory().get('owner')
    at = held.get('at') if isinstance(held, dict) else None
    return held if isinstance(at, (int, float)) and time.time() - at / 1000 < CHAT_STALE_S else None


# The way to a chat in the Claude app (plugin/hooks/record.ts).
LINK = re.compile(r'claude://claude\.ai/epitaxy/local_[\w-]+')
# An open chat renews its own mark every 10 seconds too (plugin/hooks/chats.ts).
OPEN_S = 45


def chats_open():
    held = memory().get('chats')
    return {name: chat for name, chat in (held if isinstance(held, dict) else {}).items()
            if isinstance(chat, dict) and isinstance(chat.get('at'), (int, float)) and time.time() - chat['at'] / 1000 < OPEN_S}


def is_kept(project=''):
    """Whether a chat with Tiny PM awake is on this project, and so keeps its page up to date. Without a project: whether any chat is there."""
    held = owner()
    if held is None or not is_ours(held.get('panel')):
        return False
    there = chats_open()
    # A chat that has only just opened did not say yet where it is.
    return not project or not there or any(chat.get('project') == project for chat in there.values())


def has_chat(project=''):
    """Whether a chat is there to take a press from this page: one on its project, or one that is on none yet and takes it up."""
    return is_kept(project) or (is_kept() and any(chat.get('isFree') is True for chat in chats_open().values()))


def ways_back(project):
    """(the link to the chat on this project that said something last, the other projects that have an open chat)."""
    if not is_kept():
        return '', []
    there = sorted(chats_open().values(), key=lambda chat: -chat['at'])
    links = [chat['link'] for chat in there if chat.get('project') == project and LINK.fullmatch(str(chat.get('link') or ''))]
    return (links[0] if links else ''), sorted({chat['project'] for chat in there if is_project(chat.get('project')) and chat['project'] != project and not chat.get('isFree')})


COUNT_S = 15
count_lock = threading.Lock()
counted = {}


def running(name=''):
    """How many Claude sessions run in a project, connected or not. None when it could not be read."""
    try:
        project = os.path.realpath(os.path.expanduser(state_of(name)['scan']['path']))
    except (KeyError, TypeError):
        return None
    with count_lock:
        at, found = counted.get(project, (0.0, None))
        if time.time() - at > COUNT_S:
            at, found = counted[project] = time.time(), sessions_in(project)
        return found


def sessions_in(project):
    try:
        listed = subprocess.run(['ps', '-axo', 'pid=,comm='], capture_output=True, text=True, timeout=5).stdout
        pids = [row.split(None, 1)[0] for row in listed.splitlines() if os.path.basename(row.split(None, 1)[-1].strip()) == 'claude']
        if not pids:
            return 0
        # A test run or another command of the same program is no session.
        told = subprocess.run(['ps', '-o', 'pid=,args=', '-p', ','.join(pids)], capture_output=True, text=True, timeout=5).stdout
        pids = [row.split(None, 1)[0] for row in told.splitlines() if not re.search(r'claude (plugin|mcp|update|doctor|install)\b', row)]
        # Without a number lsof answers for every program on this computer.
        if not pids:
            return 0
        folders = subprocess.run(['lsof', '-a', '-d', 'cwd', '-Fn', '-p', ','.join(pids)], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    places = [os.path.realpath(row[1:]) for row in folders.splitlines() if row.startswith('n')]
    return sum(place == project or place.startswith(project + os.sep) for place in places)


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
    keep = {key: str(post.get(key) or '') for key in ('id', 'role', 'kind', 'text', 'advice', 'context', 'reason', 'source', 'detail', 'answered', 'explanation', 'full', 'by', 'adviceBy', 'about', 'next')}
    whole = ' '.join(part for part in (keep['text'], keep['context']) if part)
    path = scan['path']
    options = post.get('options') if keep['kind'] == 'decision' else []
    return {
        **keep,
        'isFromRules': False,
        'weight': str(post.get('weight') or ''),
        'closed': post.get('closed') if isinstance(post.get('closed'), dict) else None,
        'explainPending': False,
        'choices': [{'label': one, 'copy': f'In {path}. About "{whole}": I choose "{one}".'} for one in options or []],
        'doIt': scan['say']['doNote'].replace('{advice}', whole) if keep['kind'] == 'note' else '',
        'explain': f'Explain: {whole} Explain the reason and the trade-off clearly, with one example from my project.',
    }


def published(name, known):
    """How it was published last: a chat that is not connected notes it under a key of its own."""
    noted = memory().get(f'published:{name}')
    return max((one for one in (known, noted) if isinstance(one, dict)), key=lambda one: one.get('at') or 0, default=None)


def with_standing(scan, tests, goals):
    """The scan with what a chat would add: whether each tested thing is still the same, and which planned files are there (plugin/scripts/standing.py)."""
    check = [{'id': one.get('id'), 'mark': one['mark']} for one in (tests or {}).get('criteria') or [] if one.get('mark')]
    plan = [path for goal in goals or [] for part in (goal.get('design') or {}).get('parts') or [] for path in part.get('paths') or []]
    if check or plan:
        # Without an answer it is unknown, which the page says. The rest of the page is read again all the same.
        try:
            found = ask('standing.py', scan['path'], json.dumps({'check': check, 'plan': plan, 'shown': scan.get('mapVersion') or {}}))
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
            found = {}
        scan.update(evidence=found.get('evidence') or {}, plannedThere=found.get('there') or [], plannedSince=found.get('since') or {})
    return scan


def show(name):
    """Makes the page of a project without any chat. '' when it worked, else why not."""
    with SHOW_LOCK:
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
        remembered, unread = read_memory()
        kept = remembered.get(f'bundle:{name}')
        kept = kept if isinstance(kept, dict) else {}
        with_standing(scan, kept.get('tests'), kept.get('goals'))
        dismissed = kept.get('dismissed') or []
        posts = [card(post, scan) for post in kept.get('posts') or [] if post.get('id') not in dismissed and not str(post.get('id')).startswith('post-watch-')]
        posts.append(card({'id': 'page-alone', 'role': 'coordinator', 'kind': 'report', 'text': 'No chat is connected, so new recommendations and decisions aren’t shown. To connect one, say "vibe coding, open the panel" in a new chat.'}, scan))
        state = {
            'updatedAt': int(time.time() * 1000),
            # The next chat that wakes starts from the project she left on show.
            'by': 'page',
            'unread': unread,
            'scan': scan,
            'posts': posts,
            'helpers': [],
            'tests': kept.get('tests'),
            'projects': names if name in names else [name, *names],
            'plan': [],
            'goals': kept.get('goals') or [],
            'publishes': published(name, kept.get('publishes')),
            'preview': kept.get('preview'),
            'explores': kept.get('explores') or [],
            'verdicts': kept.get('verdicts') or {},
            'asks': kept.get('asks') or [],
            'requests': kept.get('requests') or [],
            'tips': {'gone': [one for one in dismissed if str(one).startswith('tip-')], 'explained': kept.get('explained') or {}, 'explaining': []},
            # No chat is connected, so none of these is open.
            'shared': [{**{key: value for key, value in one.items() if key != 'chat'}, 'isOpen': False} for one in memory().get(f'shared:{name}') or [] if isinstance(one, dict)],
            'checks': [],
            'stepNote': '',
            'copy': {'syncMain': scan['say']['syncMain'], 'tidy': scan['say']['tidy']},
        }
        # The next chat that is on no project starts with the one she opened last; a chat at work keeps its own.
        keep_state(name, state, is_last=not has_chat())
        return ''


def still_true(post, was, scan):
    """A card made by the rules holds only while its pull request is as it was. What a chat wrote stays."""
    if not str(post.get('id')).startswith('rule-'):
        return True
    found = re.match(r'rule-pr-(\d+)(?!\d)', str(post.get('id')))
    same = lambda held: next(((pr.get('head'), pr.get('checks'), pr.get('hasConflict'), (pr.get('inMain') or {}).get('how')) for pr in held.get('prs') or [] if found and pr.get('number') == int(found[1])), None)
    return same(scan) is not None and same(was) == same(scan)


def read_again(project=''):
    """A chat is awake but has read nothing for a while: ask it to look at the project again."""
    try:
        scan = state_of(project)['scan']
        read_at = datetime.datetime.fromisoformat(scan['scannedAt']).timestamp()
    except (ValueError, KeyError, TypeError):
        return
    if time.time() - max(read_at, last_refresh.get(scan['project'], 0)) < READ_AGAIN_S:
        return
    last_refresh[scan['project']] = time.time()
    with INBOX_LOCK, open(INBOX, 'ab') as inbox:
        inbox.write(json.dumps({'at': int(time.time() * 1000), 'kind': 'read', 'postId': None, 'choice': None, 'shown': scan['project']}).encode() + b'\n')


def refresh(project=''):
    """Reads a project that is looked at again when no chat does, so the page never asks for something that was settled hours ago."""
    if is_kept(project) or time.time() - last_refresh.get(project, 0) < REFRESH_S or not REFRESH_LOCK.acquire(blocking=False):
        return
    try:
        last_refresh[project] = time.time()
        before = state_of(project)
        if time.time() - before['updatedAt'] / 1000 < REFRESH_S:
            return
        found = ask('projects.py', before['scan']['project'])
        scan = ask('scan.py', found['path']) if found.get('ok') else {}
        if not scan.get('ok'):
            return
        with SHOW_LOCK:
            state = state_of(before['scan']['project'])
            # A chat woke up meanwhile: what it wrote is newer.
            if is_kept(project) or state['updatedAt'] != before['updatedAt']:
                return
            with_standing(scan, state.get('tests'), state.get('goals'))
            posts = [post for post in state.get('posts') or [] if still_true(post, state['scan'], scan)]
            # What a chat had worked out from the old reading goes: next to the new one it would be wrong.
            state.update(updatedAt=int(time.time() * 1000), scan=scan, publishes=published(scan.get('project'), state.get('publishes')), posts=posts, checks=[], stepNote='', copy={'syncMain': scan['say']['syncMain'], 'tidy': scan['say']['tidy']}, isWorking=False, helpers=[], shared=[{**one, 'isOpen': False} for one in state.get('shared') or []], chats=[{**chat, 'isWorking': False, 'helpers': []} for chat in state.get('chats') or []])
            last = held_in(STATE)
            keep_state(scan['project'], state, is_last=bool(last) and last['scan'].get('project') == scan['project'])
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        pass
    finally:
        REFRESH_LOCK.release()


def clean(text):
    return ' '.join(str(text).replace('|', '/').split())[:200]


# What the browser may do with the page: run only its own code, and never show it inside another site.
PROTECT = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
           "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; "
           # "Try it live" shows an app that runs on this computer, and no address elsewhere.
           "frame-src 'self' http://127.0.0.1:* https://127.0.0.1:* http://localhost:* https://localhost:*; "
           "form-action 'none'; frame-ancestors 'none'")


class Handler(http.server.SimpleHTTPRequestHandler):
    # Whether the answer is something an agent made, shown inside the page.
    is_made = False

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', made.ALONE if self.is_made else PROTECT)
        self.send_header('X-Frame-Options', 'SAMEORIGIN' if self.is_made else 'DENY')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def is_own(self):
        # A page elsewhere can point its own name at this computer; the name it asks by gives it away.
        if self.headers.get('Host', '') in (f'127.0.0.1:{PORT}', f'localhost:{PORT}'):
            return True
        self.send_error(403)
        return False

    def translate_path(self, path):
        # What agents made is given out only by its own way, where it runs alone, and never as a file of the page.
        found = super().translate_path(path)
        kept = os.path.join(os.path.realpath(HERE), 'looks').lower() + os.sep
        return os.path.join(HERE, 'no-such-file') if (os.path.realpath(found) + os.sep).lower().startswith(kept) else found

    def do_HEAD(self):
        if self.is_own():
            super().do_HEAD()

    def do_GET(self):
        if not self.is_own():
            return
        path, _, query = self.path.partition('?')
        asked = urllib.parse.parse_qs(query, keep_blank_values=True)
        project = asked.get('project', [''])[0]
        if project and not is_project(project):
            return self.send_error(400)
        if path == '/state.json':
            state = state_of(project)
            return self.reply(state) if state else self.send_error(404)
        if path == '/alive':
            isThere = has_chat(project)
            if 'looking' in asked:
                threading.Thread(target=read_again if is_kept(project) else refresh, args=(project,), daemon=True).start()
            # A chat is connected, and to another copy of this page: a press here would land in an inbox that nobody reads.
            held = owner()
            isElsewhere = held is not None and not is_ours(held.get('panel'))
            link, others = ways_back(project)
            return self.reply({'hasChat': isThere, 'isElsewhere': isElsewhere, 'chat': link, 'others': others, 'running': None if isThere else running(project), 'canRead': bool(claude()), 'refused': refused()})
        if path == '/agents.json':
            return self.reply({'project': project, 'agents': made.agents(memory(), project)})
        if path == '/looks.json':
            return self.reply({'project': project, 'reviews': looks.listed(project, [one for one in refused() if one.get('project') == project])})
        if path == '/look-up.json':
            return self.reply({'isUp': looks.is_up(project, asked.get('id', [''])[0], PORT)})
        if self.path.startswith('/made/'):
            return self.show_made(made.find(memory(), self.path))
        if self.path.startswith('/looks/'):
            return self.show_made(looks.find(self.path))
        if self.path == '/start.json':
            # For the first page: what she can open before any project is on show.
            try:
                return self.reply({'projects': ask('projects.py'), 'folder': ask('projects.py', '--folder')})
            except (OSError, ValueError, subprocess.SubprocessError):
                return self.reply({'projects': []})
        if self.path == '/lessons.json' and not os.path.exists(os.path.join(HERE, 'lessons.json')):
            return self.reply({})
        super().do_GET()

    def show_made(self, found):
        try:
            with open(found[0], 'rb') as file:
                held = file.read()
        except (OSError, TypeError):
            return self.send_error(404)
        self.is_made = True
        self.send_response(200)
        self.send_header('Content-Type', found[1])
        self.send_header('Content-Length', str(len(held)))
        self.end_headers()
        self.wfile.write(held)

    def do_POST(self):
        if not self.is_own():
            return
        # Only the page itself may write: one row to the advice record, or one button press to the inbox.
        origin = self.headers.get('Origin', '')
        if self.path not in ('/log', '/act', '/review') or origin not in (f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}'):
            self.send_error(403)
            return
        if self.path == '/act':
            self.act()
            return
        if self.path == '/review':
            self.review()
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
        if line['kind'] == 'watch':
            # A tab opens another project for itself. No chat moves with it. One that is on that project keeps its page up to date already.
            isUpToDate = bool(chats_open()) and is_kept(line['project']) and state_of(line['project']) is not None
            why = '' if isUpToDate else show(line['project'])
            return self.reply({'ok': why == '', 'why': why})
        isTaken, line = read_here(line)
        if isTaken:
            return self.reply({'ok': True, 'by': 'page'})
        # Only a chat on this project gets the press: never one that works on something else.
        isSent = has_chat(line.get('shown', '')) and hand_over(line)
        self.reply({'ok': True} if isSent else {'ok': False, 'why': 'no chat'})

    def review(self):
        try:
            # Room for a long text in any language.
            body = json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 40_000)))
        except ValueError:
            body = None
        status, told = looks.answer(body, lambda line: has_chat(line['shown']) and hand_over(line))
        return self.reply(told) if status == 200 else self.send_error(status)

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
    # A new copy starts with its own techniques library and an empty advice record.
    seed()
    READINGS.settle()
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
