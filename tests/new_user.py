"""Can somebody else install Tiny PM from the README alone? Runs the README's own commands in a home folder that has
nothing in it, with the projects in ~/code. Only the project's folder in the fourth is changed, as the README says to. Claude Code is not signed in there: /tiny-pm needs no model, so nothing is billed.

It runs by hand and in CI, not with the ordinary tests: python3 tests/new_user.py [--port 8790]
Another port is for a computer where Tiny PM is already open: the page then runs there, and the chat cannot start it by itself."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = sys.argv[sys.argv.index('--port') + 1] if '--port' in sys.argv else '8770'
CLONE = 'https://github.com/Rachelmiao06/vibe-team.git'


def said(what, isTrue, more=''):
    print(('ok    ' if isTrue else 'FAILED ') + what + (f': {more}' if more and not isTrue else ''))
    if not isTrue:
        sys.exit(1)


def get(path):
    for _ in range(40):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/{path}', timeout=5) as page:
                return page.read().decode()
        except OSError:
            time.sleep(0.25)
    return ''


def main():
    with open(os.path.join(ROOT, 'README.md'), encoding='utf-8') as file:
        start = file.read().split('### Install', 1)[1].split('### What is yours', 1)[0]
    blocks = [re.sub(r'(?m)^   ', '', one).strip() for one in re.findall(r'```bash\n(.*?)```', start, re.S)]
    said('the README has its four commands', len(blocks) == 4 and all(want in one for want, one in zip(('git clone', 'server.py', 'config.json', 'claude'), blocks)), str(blocks))
    clone, serve, choose, chat = blocks

    home = os.path.realpath(tempfile.mkdtemp(prefix='new-user-'))
    env = {'HOME': home, 'PATH': os.environ['PATH'], 'USER': 'alex', 'LOGNAME': 'alex', 'TERM': 'dumb', 'LANG': 'en_US.UTF-8', 'PORT': PORT}

    def run(line, timeout=120):
        return subprocess.run(['bash', '-c', line], cwd=home, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)

    server = None
    try:
        # The address in the README, answered by the version under test.
        source = os.path.join(home, '.source')
        subprocess.run(['git', 'clone', '-q', ROOT, source], check=True)
        run(f'git config --global url."{source}".insteadOf {CLONE}')
        # Two projects of theirs. One folder is not a project.
        run('mkdir -p ~/code/my-shop ~/code/blog ~/code/notes && git -C ~/code/my-shop init -q && git -C ~/code/blog init -q')

        done = run(clone)
        said('1. the download works', done.returncode == 0, done.stderr)
        tool = os.path.join(home, 'tiny-pm')
        left = [one for one in ('panel/state.json', 'panel/reviews.json', 'panel/lessons.json', 'library/advice-log.md', 'library/techniques.md') if os.path.exists(os.path.join(tool, one))]
        said('   nobody else\'s data comes with it', left == [], str(left))

        server = subprocess.Popen(['bash', '-c', serve], cwd=home, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        said('2. the page opens', 'Tiny PM' in get(''))

        done = run(choose)
        said('3. the projects folder is set', done.returncode == 0, done.stderr)
        first = json.loads(get('start.json'))
        said('   the page lists their projects', sorted(first['projects']) == ['blog', 'my-shop'] and first['folder'] == '~/code', str(first))

        # An ordinary chat, a chat with the plugin where nobody asked for Tiny PM, and one that did. Only the last may differ.
        mine = chat.replace('~/dev/my-shop', '~/code/my-shop')

        def talk(line, words):
            done = run(f'{line} -p "{words}" --output-format stream-json --verbose')
            events = [json.loads(one) for one in done.stdout.splitlines() if one.startswith('{')]
            said(f'   Claude Code answers "{words}"', any(one.get('subtype') == 'init' for one in events), done.stdout + done.stderr)
            return events, next(one for one in events if one.get('subtype') == 'init')

        def plugin_said(events):
            """Everything about Tiny PM in what the chat showed and in what it kept, with the text a plugin adds for Claude."""
            chat = next(one['session_id'] for one in events if one.get('session_id'))
            kept = [os.path.join(at, name) for at, _, names in os.walk(os.path.join(home, '.claude', 'projects')) for name in names if name.startswith(chat)]
            said('   its record was found', kept != [])
            text = ''.join(open(one, encoding='utf-8').read() for one in kept) + json.dumps([one for one in events if one.get('subtype') != 'init'])
            return re.findall(r'.{0,60}(?:Tiny PM|vibe-team).{0,60}', text)

        state = os.path.join(tool, 'panel', 'state.json')
        _, plain = talk('cd ~/code/my-shop && claude', 'hello')
        quiet, asleep = talk(mine, 'hello')
        said('4. a chat without /tiny-pm has the same tools as one without the plugin', asleep['tools'] == plain['tools'], str(set(asleep['tools']) ^ set(plain['tools'])))
        said('   and Tiny PM says and writes nothing there', plugin_said(quiet) == [] and not os.path.exists(state), str(plugin_said(quiet)))
        events, awake = talk(mine, '/tiny-pm')
        said('5. /tiny-pm opens Tiny PM', any(one.startswith('mcp__vibe-team__') for one in awake['tools']))
        said('   and this test would see it in an ordinary chat', plugin_said(events) != [])
        for _ in range(60):
            if os.path.exists(state) and json.loads(get('state.json') or '{}').get('scan'):
                break
            time.sleep(0.25)
        scan = json.loads(get('state.json') or '{}').get('scan') or {}
        said('   the page shows the project the chat is in', scan.get('project') == 'my-shop' and scan.get('path') == os.path.join(home, 'code', 'my-shop'), json.dumps(scan)[:300])
        text = json.dumps(events) + get('state.json')
        said('   nothing on it comes from another person or folder', not re.search(r'Rachel(?!miao06)|/Users/mac\b|TINY_PM', text), str(re.findall(r'.{60}(?:Rachel(?!miao06)|/Users/mac\b|TINY_PM).{60}', text)[:3]))

        later, after = talk('cd ~/code/my-shop && claude', 'hello')
        said('6. an ordinary chat in the same project is still what it was', after['tools'] == plain['tools'] and plugin_said(later) == [], str(plugin_said(later)))

        with open(os.path.join(tool, 'library', 'techniques.md'), 'a', encoding='utf-8') as file:
            file.write('\nmine\n')
        done = run('git -C ~/tiny-pm status --porcelain')
        said('7. using it leaves the download clean, so an update never meets their data', done.stdout == '', done.stdout)
        print('\nA new user can install Tiny PM from the README.')
    finally:
        if server:
            os.killpg(server.pid, signal.SIGTERM)
        shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__':
    main()
