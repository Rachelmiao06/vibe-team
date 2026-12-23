#!/usr/bin/env python3
"""The whole way of a press, for real: page server, inbox, plugin, a Claude session, and the status back on the page.

It works on a copy with a name, folders, port and project of its own, so it never reads or writes the page in use, its inbox, what
its chats remember, or a real project. It asks Claude for real and uses Rachel's plan, so it is not part of the ordinary tests.

Usage: python3 tests/round_trip.py [one|two|three] [--keep]      (about two minutes; without a name all parts run at the same time)
  one: a recommendation, a question, a second opinion, a plan, her approval, the work, a restart, a pasted request
  two: two chats on two projects
  three: a result to review, feedback from the page, the new version, and her yes
"""
import glob
import http.client
import json
import os
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLAUDE = os.environ.get('CLAUDE_CODE_EXECPATH') or 'claude'
# Each part has a name and a port of its own, so they run at the same time.
PARTS = {'one': ('vibe-trial-one', 8779), 'two': ('vibe-trial-two', 8778), 'three': ('vibe-trial-three', 8777)}
PART = next((word for word in sys.argv[1:] if word in PARTS), '')
NAME, PORT = PARTS.get(PART, ('', 0))
STORE = os.path.expanduser(f'~/.claude/plugins/store/{NAME}_inline-*.json')
BEGAN = time.time()


def say(text):
    print(f'{PART:4}{time.time() - BEGAN:4.0f} s  {text}', flush=True)


def make_copy(base):
    """The plugin and its page under another name: the app then keeps their memory in another file, and their tools have other names."""
    copy, dev = os.path.join(base, NAME), os.path.join(base, 'dev')
    for part in ('plugin', 'panel', 'library'):
        shutil.copytree(os.path.join(ROOT, part), os.path.join(copy, part), symlinks=True, ignore=shutil.ignore_patterns('state.json', 'inbox.jsonl', 'overnight.json', 'lessons.json', 'last', 'looks', 'states', 'shots', 'tests', '__pycache__'))
    for folder, _, names in os.walk(copy):
        for name in names:
            path = os.path.join(folder, name)
            if os.path.islink(path) or not name.endswith(('.ts', '.tsx', '.js', '.json', '.py', '.md', '.html')):
                continue
            with open(path, encoding='utf-8') as file:
                text = file.read()
            with open(path, 'w', encoding='utf-8') as file:
                file.write(text.replace('~/dev/vibe-team', copy).replace('~/dev', dev).replace('vibe-team', NAME).replace('8770', str(PORT)))
    return copy, dev


def make_project(base, dev):
    shop, tools = os.path.join(dev, 'shop'), os.path.join(base, 'bin')
    os.makedirs(os.path.join(shop, 'src'))
    os.makedirs(tools)
    who = {'GIT_AUTHOR_NAME': 't', 'GIT_AUTHOR_EMAIL': 't@t', 'GIT_COMMITTER_NAME': 't', 'GIT_COMMITTER_EMAIL': 't@t'}
    env = {**os.environ, **who}
    git = lambda *argv, cwd=shop: subprocess.run(['git', *argv], cwd=cwd, env=env, check=True, capture_output=True, text=True).stdout.strip()

    def write(text):
        with open(os.path.join(shop, 'src', 'menu.txt'), 'w') as out:
            out.write(text)
    git('init', '-q', '-b', 'main')
    write('Home\nAbout\nContact\n')
    git('add', '.'), git('commit', '-qm', 'A menu')
    git('init', '-q', '--bare', os.path.join(base, 'origin.git'), cwd=base)
    git('remote', 'add', 'origin', os.path.join(base, 'origin.git'))
    git('push', '-qu', 'origin', 'main')
    prs = []
    for number, branch, title, text in ((12, 'cart', 'Add the cart link', 'Home\nCart\nContact\n'), (13, 'search', 'Add the search link', 'Home\nSearch\nContact\n')):
        git('checkout', '-qb', branch, 'main')
        write(text)
        git('commit', '-qam', title), git('push', '-qu', 'origin', branch)
        prs.append({'number': number, 'title': title, 'headRefName': branch, 'headRefOid': git('rev-parse', 'HEAD'), 'isDraft': False, 'updatedAt': '2026-12-19T00:00:00Z', 'mergeable': 'MERGEABLE',
                    'statusCheckRollup': [{'conclusion': 'SUCCESS'}], 'files': [{'path': 'src/menu.txt'}], 'url': 'u', 'comments': []})
    git('checkout', '-q', 'main')
    # A stand-in for GitHub: it only answers the two lists the scan reads, and can change nothing.
    with open(os.path.join(tools, 'gh'), 'w') as fake:
        fake.write(f'#!{sys.executable}\nimport json, sys\nif sys.argv[1:3] == ["api", "graphql"]: print(0); sys.exit()\n'
                   f'if sys.argv[1:3] == ["pr", "list"]: print({json.dumps(json.dumps(prs))}); sys.exit()\nif sys.argv[1:3] == ["issue", "list"]: print("[]"); sys.exit()\nsys.exit(1)\n')
    os.chmod(fake.name, 0o755)
    return shop, tools


class Session:
    """One Claude session with the copy of the plugin and nothing else of hers: no settings, no other plugin, no connector."""

    def __init__(self, copy, shop, tools, *more):
        skip = ('CLAUDE_CODE_PLUGIN_DIRS', 'CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_HOST_SESSION_ID', 'CLAUDE_CODE_SIMPLE')
        env = {**{key: value for key, value in os.environ.items() if key not in skip}, 'PATH': tools + os.pathsep + os.environ['PATH']}
        argv = [CLAUDE, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'sonnet', '--setting-sources', '', '--strict-mcp-config', '--plugin-dir', os.path.join(copy, 'plugin'),
                '--allowedTools', f'Read,Edit,Write,Grep,Glob,Agent,mcp__{NAME}__post,mcp__{NAME}__goal,mcp__{NAME}__watch,mcp__{NAME}__result,Bash(git:*)', *more]
        self.log = open(os.path.join(os.path.dirname(copy), 'session.log'), 'a')
        self.process = subprocess.Popen(argv, cwd=shop, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True)
        self.rows, self.id, self.of_claude = queue.Queue(), None, 0
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.process.stdout:
            self.log.write(line)
            self.log.flush()
            try:
                row = json.loads(line)
            except ValueError:
                continue
            self.id = row.get('session_id') or self.id
            if row.get('type') == 'result':
                # Where the time went: the service, and everything else (tools, hooks, waiting for a helper).
                # The session counts Claude's time from its start, helpers included.
                so_far, self.of_claude = self.of_claude, row.get('duration_api_ms', 0)
                say(f'  turn: {row.get("duration_ms", 0) / 1000:.0f} s, of which Claude {(self.of_claude - so_far) / 1000:.0f} s, {row.get("num_turns")} steps, {row.get("subtype")}')
                self.rows.put(row)

    def tell(self, text):
        self.process.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': text}}) + '\n')
        self.process.stdin.flush()

    def close(self):
        self.process.stdin.close()
        try:
            self.process.wait(20)
        except subprocess.TimeoutExpired:
            self.process.terminate()


class Page:
    def __init__(self, copy):
        self.folder = os.path.join(copy, 'panel')
        self.process = subprocess.Popen([sys.executable, '-B', os.path.join(copy, 'panel', 'server.py')], env={**os.environ, 'PORT': str(PORT)})

    def ask(self, method, path, body=None):
        link = http.client.HTTPConnection('127.0.0.1', PORT, timeout=12)
        link.request(method, path, json.dumps(body) if body else None, {'Origin': f'http://127.0.0.1:{PORT}'})
        text = link.getresponse().read()
        link.close()
        return json.loads(text)

    def state(self, project=''):
        """What a tab on this project shows. Without one: the project that was written last."""
        try:
            with open(os.path.join(self.folder, 'states', f'{project}.json') if project else os.path.join(self.folder, 'state.json'), encoding='utf-8') as file:
                return json.load(file)
        except (OSError, ValueError):
            return {}

    def press(self, shown='shop', **body):
        answer = self.ask('POST', '/act', {'shown': shown, **body})
        assert answer.get('ok'), f'the press was not taken: {answer}'


def until(what, find, seconds):
    end = time.time() + seconds
    while time.time() < end:
        try:
            found = find()
        except (OSError, ValueError):
            found = None
        if found:
            say(f'✓ {what}')
            return found
        time.sleep(0.2)
    raise AssertionError(f'did not happen in {seconds} s: {what}')


def follow(page, origin, ends, seconds=150, project='', old=''):
    """Every state one request went through, until it is one of `ends`. `old`: an earlier request from the same card."""
    seen = []

    def look():
        one = next((one for one in page.state(project).get('requests') or [] if one['from'] == origin and one['id'] != old), None)
        if one and (not seen or seen[-1] != one['state']):
            seen.append(one['state'])
            say(f'  {one["label"]}: {one["state"]}{" · " + one["note"] if one.get("note") else ""}')
        return one if one and one['state'] in ends else None
    return until(f'{origin} ended as one of {ends}', look, seconds), seen


def took(what, ask):
    say(f'  {what}: began after {(ask["startedAt"] - ask["at"]) / 1000:.1f} s, answered {(ask["answeredAt"] - ask["startedAt"]) / 1000:.0f} s later')


def git_says(shop, *argv):
    return subprocess.run(['git', *argv], cwd=shop, capture_output=True, text=True).stdout


def opened(copy, folder, tools, page, *more):
    session = Session(copy, folder, tools, *more)
    session.tell('Vibe coding, open the panel. Only say that it is open, in one short sentence.')
    until('the session is connected', lambda: page.ask('GET', '/alive')['hasChat'], 60)
    session.rows.get(timeout=120)
    return session


def one_chat(copy, dev, shop, tools, page, sessions):
    until('the page answers, and says that no chat is connected', lambda: page.ask('GET', '/alive')['hasChat'] is False, 10)
    session = opened(copy, shop, tools, page)
    sessions.append(session)

    page.press(kind='handoff', postId='tip-files-12-13', step='investigate')
    done, seen = follow(page, 'tip-files-12-13', ENDS)
    # It may end with a question about the order: that is a result too, and it is shown as one.
    assert 'started' in seen and done['state'] in ('completed', 'approval'), seen

    before, main = git_says(shop, 'for-each-ref'), git_says(shop, 'rev-parse', 'main', 'origin/main')
    # The stand-in for GitHub cannot open a pull request, so she asks for a branch only.
    page.press(kind='ask', text='People do not find how to get help. Should the menu have a Help link at the end, on its own branch, without waiting for the two open changes? A branch is enough, no pull request yet.', tab='now')
    asked = until('the answer is where she asked', lambda: next((one for one in page.state().get('asks') or [] if one.get('answer')), None), 180)
    say(f'  by {asked["by"]}: {asked["answer"][:160]} · source: {asked.get("source")} · next: {asked.get("next")}')
    assert asked['by'] == 'coordinator', f'the main agent answers an ordinary question, and {asked["by"]} answered'
    took('the question', asked)
    # The rules reached the chat: a question is answered there, without the Consultant.
    page.press(kind='second', postId=asked['id'])
    second = until('the second opinion is where she asked', lambda: next((one for one in page.state().get('asks') or [] if one.get('of') == asked['id'] and one.get('answer')), None), 240)
    say(f'  second opinion by {second["by"]}: {second["answer"][:160]}')
    took('the second opinion', second)
    assert second['by'] == 'consultant', f'a second opinion is the Consultant\'s, and {second["by"]} answered'

    page.press(kind='handoff', postId=asked['id'], step='plan')
    plan, seen = follow(page, asked['id'], ENDS, 180)
    assert plan['state'] == 'approval', f'a plan must wait for approval: {seen}'
    assert git_says(shop, 'for-each-ref') == before and not git_says(shop, 'status', '--porcelain'), 'something changed before approval'
    say('✓ no branch and no file changed before approval')

    # She approves, also when the work comes back with one more question. The same request goes on to its end.
    for _ in range(3):
        card = until('its question is on the page', lambda: next((one for one in page.state()['posts'] if one['id'] == plan.get('asks')), None), 20)
        say(f'  asks: {card["text"]} {[one["label"] for one in card["choices"]]}')
        page.press(kind='choice', postId=card['id'], choice=0)
        until('her answer lets the work go on', lambda: next(one for one in page.state()['requests'] if one['id'] == plan['id'])['state'] != 'approval', 30)
        plan, seen = follow(page, asked['id'], ENDS, 300)
        if plan['state'] != 'approval':
            break
    assert plan['state'] == 'completed', seen
    built = [ref for ref in git_says(shop, 'for-each-ref', '--format=%(refname)').split() if 'Help' in git_says(shop, 'show', f'{ref}:src/menu.txt')]
    assert built and git_says(shop, 'rev-parse', 'main', 'origin/main') == main, f'built on {built}; main must not move'
    say(f'✓ it was built on {built[0]}, and nothing was merged into main')

    # The app ends a chat's process while it rests, and starts it again later.
    session.close()
    until('the session closed, and the page says so', lambda: page.ask('GET', '/alive')['hasChat'] is False, 40)
    session = Session(copy, shop, tools, '--resume', session.id)
    sessions.append(session)
    session.tell('Reply with the single word ready.')
    until('the same conversation, started again, is connected without opening Tiny PM', lambda: page.ask('GET', '/alive')['hasChat'], 60)
    assert next(one for one in page.state()['requests'] if one['id'] == plan['id'])['state'] == 'completed'
    session.rows.get(timeout=120)

    # With no chat connected the page copies the request. Pasted, it is followed like one that was pressed.
    words = subprocess.run(['node', '--input-type=module', '-e', f'import {{ handoffWords }} from {json.dumps(os.path.join(copy, "panel", "handoff.js"))}; console.log(handoffWords({{ id: "h-{int(time.time() * 1000)}", step: "dependencies", from: "copied-1", path: {json.dumps(shop)}, recommendation: "Merge the cart link first", ask: "Only say which branch each change is built on." }}))'],
                           capture_output=True, text=True, check=True).stdout
    session.tell(words)
    done, seen = follow(page, 'copied-1', ENDS)
    assert 'started' in seen and done['state'] == 'completed', seen


def two_chats(copy, dev, shop, tools, page, sessions):
    """A press goes to the chat she spoke in last, and only for the project on her page."""
    cafe = os.path.join(dev, 'cafe')
    shutil.copytree(shop, cafe)
    first = opened(copy, shop, tools, page)
    sessions.append(first)
    page.press(kind='handoff', postId='tip-files-12-13', step='investigate')
    of_shop, _ = follow(page, 'tip-files-12-13', ENDS, project='shop')
    assert first.id.startswith(of_shop['chat'])

    second = opened(copy, cafe, tools, page)
    sessions.append(second)
    until('the second chat has a page for its own project', lambda: page.state('cafe')['scan']['project'] == 'cafe', 60)
    assert not page.state('cafe')['requests'], 'the cafe shows a request of the shop'
    page.press(shown='cafe', kind='handoff', postId='tip-files-12-13', step='investigate')
    done, _ = follow(page, 'tip-files-12-13', ENDS, project='cafe')
    assert second.id.startswith(done['chat']) and done['id'] != of_shop['id'], f'taken by {done["chat"]}'
    assert page.state('shop')['scan']['project'] == 'shop' and [one['id'] for one in page.state('shop')['requests']] == [of_shop['id']], 'the tab of the shop changed'
    say('✓ the second chat took it, and the tab of the shop stayed as it was')

    # The tab of the shop is still open, and the cafe's chat is the newest: the press must reach the chat of the shop.
    page.press(shown='shop', kind='handoff', postId='tip-files-12-13', step='investigate')
    again, _ = follow(page, 'tip-files-12-13', ENDS, project='shop', old=of_shop['id'])
    assert first.id.startswith(again['chat']), f'a press for the shop was taken by {again["chat"]}'
    assert [one['id'] for one in page.state('cafe')['requests']] == [done['id']], 'requests of two projects were mixed'
    say('✓ a press in the tab of the shop reached its own chat, and each project kept its own requests')


def a_review(copy, dev, shop, tools, page, sessions):
    """Nobody names the tool to the chat: that a result is handed over comes from the rules."""
    with open(os.path.join(shop, 'index.html'), 'w', encoding='utf-8') as out:
        out.write('<!doctype html><title>Shop</title><style>h1 { font-size: 16px }</style><h1>Bread of today</h1><p>Rye, wheat and spelt.</p>')
    git_says(shop, 'add', '.'), subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'A page'], cwd=shop, check=True)
    session = opened(copy, shop, tools, page)
    sessions.append(session)
    listed = lambda: page.ask('GET', '/looks.json?project=shop')['reviews']

    def answer(one, say_, **more):
        version = one['versions'][-1]
        told = page.ask('POST', '/review', {'project': 'shop', 'review': one['id'], 'version': version['number'], 'hash': version['hash'], 'say': say_, **more})
        assert told.get('ok'), told
        return told

    session.tell('The heading of index.html is hard to read. Make the page nicer to look at, with a larger heading. Edit the file here, no branch and no pull request.')
    one = until('the result is there to review', lambda: next(iter(listed()), None), 240)
    version = one['versions'][-1]
    say(f'  "{version["title"]}" · asked: {version["asked"]} · changed: {version["changed"]} · problems: {version.get("problems")} · checks: {version.get("checks")}')
    assert one['stands'] == 'ready' and any(file['name'].endswith('index.html') and file['isThere'] for file in version['files']), one
    assert version['before'], 'the page as it was is missing'
    session.rows.get(timeout=120)

    words = 'The heading should be dark green.'
    assert answer(one, 'feedback', text=words)['isSent'], 'a chat is open, and the feedback was not sent to it'
    until('the page says that the feedback is with the chat', lambda: listed()[0]['stands'] == 'sent', 10)
    one = until('the new version came back to the same review', lambda: next((one for one in listed() if len(one['versions']) == 2 and one['stands'] == 'ready'), None), 240)
    assert len(listed()) == 1, 'the new version became a second item'
    say(f'  "{one["versions"][-1]["title"]}" · said: {one["versions"][-1].get("said")} · changed: {one["versions"][-1]["changed"]}')
    session.rows.get(timeout=120)

    answer(one, 'good')
    assert listed()[0]['stands'] == 'approved'
    say('✓ her yes is kept')
    with open(os.path.join(shop, 'index.html'), 'a', encoding='utf-8') as out:
        out.write('<p>Closed on Monday.</p>')
    until('a change after her yes brings it back', lambda: listed()[0]['stands'] == 'changed', 10)


ENDS = ('completed', 'blocked', 'ended', 'approval')


def main():
    assert not glob.glob(STORE), f'left over from another run, look at it first: {glob.glob(STORE)}'
    base = os.path.realpath(tempfile.mkdtemp(prefix='round-trip-'))
    page, sessions = None, []
    try:
        copy, dev = make_copy(base)
        shop, tools = make_project(base, dev)
        say(f'copy in {base}')
        page = Page(copy)
        {'one': one_chat, 'two': two_chats, 'three': a_review}[PART](copy, dev, shop, tools, page, sessions)
        say('All of it worked.')
    finally:
        for session in sessions:
            if session.process.poll() is None:
                session.close()
        if page:
            page.process.terminate()
        if '--keep' in sys.argv:
            say(f'kept: {base} and {glob.glob(STORE)}')
        else:
            shutil.rmtree(base, ignore_errors=True)
            for path in glob.glob(STORE):
                os.remove(path)


if __name__ == '__main__':
    if PART:
        main()
    else:
        runs = [subprocess.Popen([sys.executable, '-B', os.path.abspath(__file__), part, *sys.argv[1:]]) for part in PARTS]
        sys.exit(max([run.wait() for run in runs]))
