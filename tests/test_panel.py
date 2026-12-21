"""The project reader, the page's server and the page itself, on a made-up project. Run: python3 -m unittest discover tests

Nothing real is touched: each run has its own home folder, its own port and a stand-in for GitHub.
"""
import base64
import http.client
import http.server
import importlib.util
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = next((path for path in ('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', shutil.which('google-chrome'),
                                 shutil.which('chromium')) if path and os.path.exists(path)), None)

PRS = [
    {'number': 12, 'title': 'Add the cart', 'headRefName': 'cart', 'headRefOid': 'a' * 40, 'isDraft': False, 'updatedAt': '2026-12-19T00:00:00Z',
     'mergeable': 'MERGEABLE', 'statusCheckRollup': [{'conclusion': 'SUCCESS'}], 'files': [{'path': 'src/app/layout.tsx'}], 'url': 'u', 'comments': []},
    {'number': 13, 'title': 'Add the search', 'headRefName': 'search', 'headRefOid': 'b' * 40, 'isDraft': False, 'updatedAt': '2026-12-19T00:00:00Z',
     'mergeable': 'CONFLICTING', 'statusCheckRollup': [{'conclusion': 'TIMED_OUT'}], 'files': [{'path': 'src/app/layout.tsx'}], 'url': 'u', 'comments': []},
]
ISSUES = [
    {'state': 'CLOSED', 'number': 1, 'title': 'Skeleton', 'body': ''},
    {'state': 'OPEN', 'number': 2, 'title': 'Cart page', 'body': 'Done when: the total is right\nTouches: src/features/cart'},
    {'state': 'OPEN', 'number': 3, 'title': 'Search page', 'body': 'Done when: results show\nTouches: src/features/search'},
    {'state': 'OPEN', 'number': 4, 'title': 'Cart colours', 'body': 'Touches: src/features/cart/cart.css'},
    {'state': 'OPEN', 'number': 5, 'title': 'Checkout', 'body': 'Touches: src/features/checkout\nAfter: #2'},
    {'state': 'OPEN', 'number': 6, 'title': 'Pick a name', 'body': 'Needs: Rachel'},
]


class Panel(unittest.TestCase):
    def setUp(self):
        self.html = {}

    @classmethod
    def setUpClass(cls):
        cls.home = tempfile.mkdtemp()
        cls.project = os.path.join(cls.home, 'dev', 'shop')
        os.makedirs(cls.project)
        shutil.copytree(os.path.join(ROOT, 'library'), os.path.join(cls.home, 'dev', 'vibe-team', 'library'))
        tools = os.path.join(cls.home, 'bin')
        os.makedirs(tools)
        with open(os.path.join(tools, 'gh'), 'w') as fake:
            fake.write(f'#!{sys.executable}\nimport os, sys\nhome = {cls.home!r}\n'
                       'if os.path.exists(home + "/offline"): sys.exit(1)\n'
                       'if sys.argv[1:3] == ["api", "graphql"]: print(0); sys.exit()\n'
                       'name = {"pr": "prs", "issue": "issues"}.get(sys.argv[1])\n'
                       'if not name: sys.exit(1)\nprint(open(home + "/" + name + ".json").read())\n')
        os.chmod(fake.name, os.stat(fake.name).st_mode | stat.S_IXUSR)
        for name, rows in (('prs', PRS), ('issues', ISSUES)):
            with open(os.path.join(cls.home, f'{name}.json'), 'w') as out:
                json.dump(rows, out)
        cls.env = {**os.environ, 'HOME': cls.home, 'PATH': tools + os.pathsep + os.environ['PATH'], 'GIT_CONFIG_GLOBAL': os.devnull,
                   'GIT_AUTHOR_NAME': 't', 'GIT_AUTHOR_EMAIL': 't@t', 'GIT_COMMITTER_NAME': 't', 'GIT_COMMITTER_EMAIL': 't@t'}
        cls.git('init', '-q', '-b', 'main')
        cls.write('docs/SPEC.md', '# Shop')
        cls.write('package.json', '{"dependencies": {"next": "1", "openai": "1"}}')
        cls.write('src/app/page.tsx', ' '.join(f'"#0000{n:02d}"' for n in range(14)))
        cls.git('add', '.')
        cls.git('commit', '-qm', 'First version')
        origin = os.path.join(cls.home, 'origin.git')
        cls.git('init', '-q', '--bare', origin)
        cls.git('remote', 'add', 'origin', origin)
        cls.git('push', '-qu', 'origin', 'main')
        cls.git('checkout', '-qb', 'only-here')
        cls.write('src/idea.ts', 'export {}')
        cls.git('add', '.')
        cls.git('commit', '-qm', 'An idea')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.home, ignore_errors=True)

    @classmethod
    def git(cls, *argv):
        subprocess.run(['git', *argv], cwd=cls.project, env=cls.env, check=True, capture_output=True)

    @classmethod
    def write(cls, path, text):
        full = os.path.join(cls.project, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, 'w') as out:
            out.write(text)

    def script(self, name, *argv):
        done = subprocess.run([sys.executable, '-B', os.path.join(ROOT, 'plugin', 'scripts', name), *argv], env=self.env, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout) if done.stdout.strip() else None

    # --- Where a project stands ---

    def test_reads_where_the_project_stands(self):
        scan = self.script('scan.py', '~/dev/shop')
        self.assertEqual([(stage['name'], stage['isDone']) for stage in scan['stages']], [('Plan', True), ('Build', False), ('Online', False), ('Ready for many people', False)])
        # Chats opened before the stages still read the old name.
        self.assertEqual(scan['steps'], scan['stages'])
        self.assertEqual(scan['gate']['stage'], 'Build')
        asked = [item['text'] for item in scan['gate']['items']]
        for text in ('Rules written down', 'Automatic checks on every change', 'A look picked from two or three directions', 'Tasks written as a list', 'Which tasks can run at the same time'):
            self.assertIn(text, asked)
        self.assertNotIn('Vercel connected', asked)
        self.assertEqual(scan['hardCodedColours'], 14)
        self.assertEqual([one['branch'] for one in scan['laptopOnly']], ['only-here'])
        self.assertFalse(scan['laptopOnly'][0]['isOnGitHub'])
        self.assertTrue(scan['ai']['has'])
        with open(os.path.join(ROOT, 'library', 'techniques.md'), encoding='utf-8') as library:
            self.assertEqual(scan['library']['total'], library.read().count('\n- Status: '))
        self.assertNotIn('could not read the structure', scan['problems'])

    def test_sees_failed_checks_conflicts_and_collisions(self):
        scan = self.script('scan.py', '~/dev/shop')
        by = {pr['number']: pr for pr in scan['prs']}
        self.assertEqual((by[12]['checks'], by[13]['checks']), ('passed', 'failed'))
        self.assertTrue(by[13]['hasConflict'])
        self.assertEqual(scan['collisions'][0]['files'], ['src/app/layout.tsx'])

    def test_a_clash_is_seen_before_github_has_worked_it_out(self):
        folder = os.path.join(self.home, 'clash')
        os.makedirs(folder)
        git = lambda *argv: subprocess.run(['git', *argv], cwd=folder, env=self.env, check=True, capture_output=True)

        def commit(name, text):
            with open(os.path.join(folder, name), 'w') as out:
                out.write(text)
            git('add', '.')
            git('commit', '-qm', text)

        git('init', '-q', '-b', 'main')
        commit('a', 'start')
        git('branch', 'apart')
        git('checkout', '-qb', 'same-line')
        commit('a', 'one way')
        git('checkout', '-q', 'apart')
        commit('b', 'something else')
        git('checkout', '-q', 'main')
        commit('a', 'another way')
        for name in ('main', 'apart', 'same-line'):
            git('update-ref', f'refs/remotes/origin/{name}', name)
        sys.path.insert(0, os.path.join(ROOT, 'plugin', 'scripts'))
        self.addCleanup(sys.path.pop, 0)
        from scan import clashes
        self.assertTrue(clashes(folder, {'mergeable': 'UNKNOWN', 'headRefName': 'same-line'}))
        self.assertFalse(clashes(folder, {'mergeable': 'UNKNOWN', 'headRefName': 'apart'}))

    def test_without_github_the_last_known_state_is_shown_with_its_time(self):
        self.script('scan.py', '~/dev/shop')
        mark = os.path.join(self.home, 'offline')
        open(mark, 'w').close()
        try:
            scan = self.script('scan.py', '~/dev/shop')
        finally:
            os.remove(mark)
        self.assertEqual(len(scan['prs']), 2)
        self.assertGreater(scan['lastSeen'], 0)

    def test_reading_changes_nothing(self):
        look = lambda: subprocess.run('git status --porcelain; git for-each-ref refs/heads; git stash list', shell=True, cwd=self.project, env=self.env, capture_output=True).stdout
        before = look()
        self.script('scan.py', '~/dev/shop')
        self.assertEqual(look(), before)

    def test_a_new_website_is_one_before_its_first_merge(self):
        for name, package, kind in (('new-site', '{"dependencies": {"next": "16", "react-dom": "19"}}', 'website'), ('new-game', '{"dependencies": {"phaser": "3", "react-dom": "19"}}', 'unknown'),
                                    ('new-extension', '{"dependencies": {"react-dom": "19"}}', 'unknown')):
            folder = os.path.join(self.home, 'dev', name)
            os.makedirs(folder)
            git = lambda *argv: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=folder, env=self.env, check=True, capture_output=True)
            git('init', '-q', '-b', 'main')
            self.write(os.path.join(folder, 'README.md'), '# New\n')
            git('add', '-A')
            git('commit', '-qm', 'start')
            git('checkout', '-qb', 'first-page')
            self.write(os.path.join(folder, 'package.json'), package)
            if name == 'new-extension':
                self.write(os.path.join(folder, 'public', 'manifest.json'), '{"manifest_version": 3}')
            self.assertEqual(self.script('scan.py', f'~/dev/{name}')['kind']['kind'], kind, name)

    def test_only_folders_in_dev_can_be_watched(self):
        self.assertTrue(self.script('projects.py', 'shop')['ok'])
        for name in ('../shop', 'nothing-here', 'a/b', ''):
            self.assertFalse(self.script('projects.py', name)['ok'], name)

    # --- The page and its server ---

    def serve(self):
        """The real server on a free port, with its own page folder and its own memory."""
        folder = tempfile.mkdtemp(dir=self.home)
        for name in ('index.html', 'app.js', 'ready.js', 'reviews.json', 'why.md'):
            shutil.copy(os.path.join(ROOT, 'panel', name), folder)
        spec = importlib.util.spec_from_file_location('panel_server', os.path.join(ROOT, 'panel', 'server.py'))
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        server.HERE, server.INBOX, server.STATE = folder, os.path.join(folder, 'inbox.jsonl'), os.path.join(folder, 'state.json')
        server.LOG, server.STORE, server.HAND_OVER_S = os.path.join(folder, 'log.md'), os.path.join(folder, 'store-*.json'), 0.5
        httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        server.PORT = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        return server

    def ask(self, server, method, path, body=None, **headers):
        link = http.client.HTTPConnection('127.0.0.1', server.PORT, timeout=10)
        link.request(method, path, json.dumps(body) if body is not None else None, {'Origin': f'http://127.0.0.1:{server.PORT}', **headers})
        answer = link.getresponse()
        text = answer.read().decode()
        link.close()
        return answer.status, text

    def remember(self, server, **held):
        with open(server.STORE.replace('*', '1'), 'w') as out:
            json.dump(held, out)

    def test_a_press_is_never_claimed_as_sent_when_nobody_took_it(self):
        server = self.serve()
        press = {'kind': 'choice', 'postId': 'post-1', 'choice': 0}
        self.assertEqual(json.loads(self.ask(server, 'POST', '/act', press)[1]), {'ok': False, 'why': 'no chat'})
        # A chat that looks alive and does not read it: the press is taken back out.
        self.remember(server, owner={'id': 'c', 'at': time.time() * 1000}, inboxOffset=0)
        self.assertFalse(json.loads(self.ask(server, 'POST', '/act', press)[1])['ok'])
        self.assertEqual(os.path.getsize(server.INBOX), 0)
        # One that reads it.
        self.remember(server, owner={'id': 'c', 'at': time.time() * 1000}, inboxOffset=10_000)
        self.assertTrue(json.loads(self.ask(server, 'POST', '/act', press)[1])['ok'])

    def test_the_server_alone_says_what_a_chat_would(self):
        scan = self.script('scan.py', '~/dev/shop')
        server = self.serve()
        self.remember(server, **{'bundle:shop': {'posts': [{'id': 'p', 'kind': 'note', 'text': 'Name the {colours} once.'}]}})
        server.ask = lambda script, *args: scan if script == 'scan.py' else {'ok': True, 'path': scan['path']} if args else ['shop']
        self.assertEqual(server.show('shop'), '')
        with open(server.STATE, encoding='utf-8') as file:
            state = json.load(file)
        self.assertEqual(state['copy'], {name: scan['say'][name] for name in ('syncMain', 'tidy')})
        self.assertEqual(state['posts'][0]['doIt'], f"In {scan['path']}. Follow this advice: Name the {{colours}} once. Tell me your plan first and wait for my OK.")
        self.assertIn(f"In {scan['path']}: local main is {scan['laptopMain']['behind']} commit", scan['say']['syncMain'])

    def test_with_no_chat_the_page_does_not_keep_asking_for_what_is_settled(self):
        old = self.script('scan.py', '~/dev/shop')
        kept, gone = old['prs'][0], {**old['prs'][0], 'number': 99, 'title': 'Merged long ago'}
        server = self.serve()
        calls = []
        server.ask = lambda script, *args: calls.append(script) or (old if script == 'scan.py' else {'ok': True, 'path': old['path']})
        posts = [{'id': name, 'kind': 'decision', 'text': name} for name in (f"rule-pr-{kept['number']}-review", f"rule-pr-{kept['number']}", 'rule-pr-99-review', 'rule-pr-99', 'rule-live', 'ask-1')]
        held = {**self.state_of({**old, 'prs': [kept, gone]}), 'posts': posts, 'isWorking': True, 'helpers': [{'id': 'h', 'isDone': False}], 'goals': [{'id': 'g1'}],
                'stepNote': '3 of 8 tasks done', 'checks': [{'text': '4 hard-coded colors', 'tone': 'bad'}]}

        def after(**chat):
            with open(server.STATE, 'w') as out:
                json.dump(held, out)
            self.remember(server, **chat)
            server.last_refresh = 0
            server.refresh()
            with open(server.STATE) as file:
                return json.load(file)

        # A chat is there: it keeps the page itself.
        self.assertEqual(after(owner={'id': 'c', 'at': time.time() * 1000}), held)
        self.assertEqual(calls, [])
        state = after()
        self.assertNotIn(99, [pr['number'] for pr in state['scan']['prs']])
        # A card about a change that is as it was stays, and so does everything a chat wrote.
        self.assertEqual([post['id'] for post in state['posts']], [f"rule-pr-{kept['number']}-review", f"rule-pr-{kept['number']}", 'ask-1'])
        self.assertEqual((state['isWorking'], state['helpers'], state['goals']), (False, [], [{'id': 'g1'}]))
        # What a chat had worked out from the old reading is not left beside the new one.
        self.assertEqual((state['stepNote'], state['checks'], state['copy']['tidy']), ('', [], old['say']['tidy']))
        # Just read, or a project that cannot be read: nothing is done or lost.
        calls.clear()
        server.refresh()
        self.assertEqual(calls, [])
        server.ask = lambda script, *args: {'ok': False}
        self.assertEqual(after(), held)

    def test_the_open_page_has_the_server_read_again(self):
        server = self.serve()
        asked = threading.Event()
        server.refresh = asked.set
        self.ask(server, 'GET', '/alive')
        self.assertFalse(asked.wait(0.3))
        self.ask(server, 'GET', '/alive?looking')
        self.assertTrue(asked.wait(5))

    def test_an_awake_chat_is_asked_to_read_again_when_the_page_is_old(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        server.last_refresh = 0
        def asked(**more):
            with open(server.STATE, 'w') as out:
                json.dump(self.state_of({**scan, **more}), out)
            before = os.path.getsize(server.INBOX) if os.path.exists(server.INBOX) else 0
            server.read_again()
            return os.path.exists(server.INBOX) and os.path.getsize(server.INBOX) > before
        self.assertFalse(asked())
        self.assertTrue(asked(scannedAt='2026-01-01T00:00:00+00:00'))
        # Once, not at every look.
        self.assertFalse(asked(scannedAt='2026-01-01T00:00:00+00:00'))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_work_of_two_chats_and_the_age_of_the_page(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        pr = next(one for one in scan['prs'] if one['title'] == 'Add the cart')
        part = lambda name, status: {'name': name, 'note': '', 'status': status, 'after': [], 'steps': [], 'prs': []}
        step = lambda text, **more: {'text': text, 'status': 'in_progress', **more}
        chats = [{'isWorking': False, 'plan': [step('Answer a question')], 'helpers': [], 'queued': []},
                 {'isWorking': True, 'plan': [step('Part 1: Try it once', goal='shop:g1'), step('Draw the logo')], 'helpers': [], 'queued': []}]
        goals = [{'id': 'g1', 'title': 'A solid base', 'isAgreed': True, 'parts': [part('Clean up', 'doing'), part('Checks', 'doing')]}]
        state = self.state_of(scan, goals=goals, chats=chats, isWorking=True, plan=[one for chat in chats for one in chat['plan']], verdicts={str(pr['number']): {'result': 'safe', 'head': pr['head'], 'agent': 'a1'}})
        self.remember(server, owner={'id': 'c', 'at': (time.time() + 600) * 1000})
        now = self.look(server, state, 'now')['now']
        for said in ('Clean up Main agent · working', 'Checks started', 'Answer a question started', 'Draw the logo Main agent · working', 'Checked and safe. You can have it merged.'):
            self.assertIn(said, now)
        self.assertNotIn('nobody is on it', now)
        self.assertNotIn('Last read', self.words(self.html['now']))
        self.remember(server, owner=None)
        old = self.look(server, {**state, 'scan': {**scan, 'scannedAt': '2026-01-01T12:00:00+00:00'}}, 'now')['now']
        self.assertIn('Last updated Jan 1,', self.words(self.html['now']))
        self.assertNotIn('being done', old)
        # A cloud agent goes on without any chat: it has not stopped.
        with open(os.path.join(server.HERE, 'overnight.json'), 'w') as out:
            json.dump({'shop': [{'title': 'Write the help page', 'note': '', 'status': 'working'}]}, out)
        cloud = self.look(server, self.state_of(scan, verdicts={str(pr['number']): {'result': 'safe', 'head': pr['head']}}), 'now')['now']
        os.remove(os.path.join(server.HERE, 'overnight.json'))
        self.assertIn('1 being done', cloud)
        # A verdict without the run that gave it does not count for a merge, so the page does not call it safe.
        self.assertNotIn('Checked and safe', cloud)
        self.assertNotIn('stopped', cloud.split('The whole picture', 1)[1].split('No chat', 1)[0])

    def test_only_the_page_itself_may_press(self):
        server = self.serve()
        self.assertEqual(server.action({'kind': 'undo', 'postId': 'undo-' + 'a' * 40})['postId'], 'undo-' + 'a' * 40)
        self.assertIsNone(server.action({'kind': 'undo'}))
        self.assertEqual(server.action({'kind': 'shots', 'postId': 'shots-12'})['postId'], 'shots-12')
        self.assertEqual(server.action({'kind': 'compare', 'postId': 'compare-13-12'})['postId'], 'compare-13-12')
        self.assertEqual(self.ask(server, 'POST', '/act', {'kind': 'tidy'}, Origin='https://evil.example')[0], 403)
        self.assertEqual(self.ask(server, 'GET', '/', Host='evil.example')[0], 403)
        for body in ({'kind': 'delete'}, {'kind': 'watch', 'project': '../x'}, {'kind': 'choice', 'postId': 'a', 'choice': 9}, {'kind': 'tidy', 'shown': '../x'}, {'kind': 'tidy', 'shown': None}):
            self.assertEqual(self.ask(server, 'POST', '/act', body)[0], 400, body)
        # The chat hears which project her page showed.
        self.assertEqual(server.action({'kind': 'part', 'postId': 'goal-g1:1', 'shown': 'shop'})['shown'], 'shop')
        self.assertNotIn('shown', server.action({'kind': 'tidy'}))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_press_nothing_was_done_with_can_be_made_again(self):
        post = {'id': 'post-1', 'role': 'consultant', 'kind': 'decision', 'text': 'Which logo?', 'advice': '', 'reason': '', 'context': '', 'source': '', 'detail': '', 'full': '',
                'answered': '', 'explanation': '', 'explainPending': False, 'isFromRules': False, 'choices': [{'label': 'Blue', 'copy': 'x'}], 'doIt': '', 'explain': 'x'}
        goal = {'id': 'g1', 'title': 'Pay by phone', 'isAgreed': True, 'parts': [{'name': 'Try one payment', 'note': '', 'status': 'next', 'after': [], 'steps': [], 'prs': []}]}

        def now(*refused):
            server = self.serve()
            # This browser pressed Start and "Not now" a moment ago.
            with open(os.path.join(server.HERE, 'before.js'), 'w') as out:
                out.write("sessionStorage.setItem('sent:shop', '[[\"goal-g1:1\",\"do\"]]'); localStorage.setItem('skipped:shop', '[\"post-1\"]')")
            page = os.path.join(server.HERE, 'index.html')
            with open(page) as file:
                html = file.read()
            with open(page, 'w') as out:
                out.write(html.replace('<script', '<script src="before.js"></script><script', 1))
            self.remember(server, owner={'id': 'c', 'at': (time.time() + 60) * 1000}, inboxOffset=0,
                          refused=[{'at': time.time() * 1000, 'project': project, 'id': id} for project, id in refused])
            return self.look(server, self.state_of(self.script('scan.py', '~/dev/shop'), posts=[post], goals=[goal]), 'now')['now'], self.html['now']

        button = r'<button[^>]*data-post="goal-g1:1"[^>]*>(\w+)'
        words, html = now(('cafe', 'goal-g1:1'), ('cafe', 'post-1'))
        self.assertEqual(re.search(button, html)[1], 'Sent')
        self.assertNotIn('Which logo?', words)
        words, html = now(('shop', 'goal-g1:1'), ('shop', 'post-1'))
        self.assertEqual(re.search(button, html)[1], 'Start')
        self.assertNotIn('disabled', re.search(button, html)[0])
        self.assertIn('Which logo?', words)

    def look(self, server, state, *names):
        """The words on each page of the panel, as a browser draws them from this state."""
        with open(server.STATE, 'w') as out:
            json.dump(state, out)

        def draw(name):
            with tempfile.TemporaryDirectory() as profile:
                done = subprocess.run([CHROME, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', f'--user-data-dir={profile}',
                                       '--virtual-time-budget=4000', '--dump-dom', f'http://127.0.0.1:{server.PORT}/#{name}'], capture_output=True, text=True, timeout=90)
            return done.stdout

        names = names or ('now', 'structure', 'git', 'tests', 'review')
        page = {}
        with ThreadPoolExecutor(max_workers=2) as pool:
            for name, html in zip(names, pool.map(draw, names)):
                # The parts are one long page: each tab's page is its own section of it.
                mark = f'id="sheet-{name.split("/")[0]}"'
                if mark in html:
                    head, rest = html.split('id="body"', 1)
                    html = f'{head}id="body"{rest.split(mark, 1)[1].split("<section class=\"sheet\"", 1)[0].split("<script", 1)[0]}'
                self.html[name] = html
                body = html.split('id="body"', 1)[-1].split('<script', 1)[0]
                # A button without its text to copy does nothing when pressed.
                for button in re.findall(r'<button[^>]*data-act=[^>]*>', body):
                    self.assertRegex(button, r'data-(copy|skip)="[^"]', f'{button} on the {name} page')
                page[name] = self.words(body)
        return page

    def after(self, server, steps):
        """The page does this by itself once it is drawn, the way a click would."""
        with open(os.path.join(server.HERE, 'steps.js'), 'w') as out:
            out.write('setTimeout(() => { ' + steps + ' }, 2500)')
        index = os.path.join(server.HERE, 'index.html')
        with open(index) as page:
            text = page.read()
        if 'steps.js' not in text:
            with open(index, 'w') as page:
                page.write(text.replace('</body>', '<script src="steps.js"></script></body>'))

    def words(self, html):
        return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html))

    def state_of(self, scan, **more):
        return {'updatedAt': 1, 'scan': scan, 'posts': [], 'tests': None, 'projects': ['shop'], 'isWorking': False, 'queued': [], 'checks': [], 'stepNote': '',
                'helpers': [], 'plan': [], 'copy': {'syncMain': 'x', 'tidy': 'x'}, **more}

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_page_says_who_does_what_what_waits_and_why(self):
        server = self.serve()
        self.remember(server, owner={'id': 'c', 'at': (time.time() + 60) * 1000}, inboxOffset=0)
        scan = self.script('scan.py', '~/dev/shop')
        post = {'id': 'post-1', 'role': 'consultant', 'kind': 'decision', 'text': 'How should the cart be built?', 'advice': 'Try a small piece first',
                'reason': 'A wrong direction costs one page.', 'context': '', 'source': '', 'detail': '', 'full': '', 'answered': '', 'explanation': '',
                'explainPending': False, 'isFromRules': False, 'choices': [{'label': 'One page first', 'copy': 'x'}], 'doIt': '', 'explain': 'x'}
        state = {'updatedAt': 1, 'scan': scan, 'posts': [post, {**post, 'id': 'post-0', 'text': 'Which look?', 'answered': 'Warm'}],
                 'tests': {'target': 'the preview', 'ranAt': '2026-12-19T00:00:00Z', 'traces': [], 'testers': [{'id': 'm', 'name': 'Maya', 'persona': 'Rushed', 'method': '', 'status': 'done', 'found': 1}],
                           'failures': [{'id': 'f', 'title': 'The buy button is hidden', 'seen': 1, 'testers': ['Maya'], 'example': 'Never saw it', 'where': 'Home', 'severity': 'high', 'status': 'needs-you', 'fix': ''}]},
                  'projects': ['shop'], 'isWorking': True, 'queued': [], 'checks': [], 'stepNote': '',
                 'helpers': [{'id': 'h', 'name': 'Consultant: cart', 'type': 'vibe-team:consultant', 'prompt': 'Which technique fits?', 'isDone': False}],
                 'plan': [{'text': 'Task 2: add up the total', 'status': 'in_progress'}], 'copy': {'syncMain': 'x', 'tidy': 'x'}}
        page = self.look(server, state)
        for name, phrases in {'structure': ('Build You are here', '1 of 6 tasks is done.', 'Next How should the cart be built? Open it on Now', 'how to read the map',
                                            'Browser protections sent with every page not yet', 'saved by mistake cannot tell from here'),
                              'git': ('#12 Add the cart Ready for Checker review', '#13 Add the search Blocked: conflict', 'Conflicts with main Both edit the same lines.', 'Not ready to merge Still open', 'Automated checks failed',
                                      '1 file also changed in #13', 'Only on this Mac only-here An idea'),
                              'tests': ('Can people actually use it?', 'Maya', 'The buy button is hidden', 'Needs you'),
                              'review': ('Project memory', 'Skeleton Completed', 'Warm Which look? Decision', 'Copy for Claude', 'Why I built Vibe Team')}.items():
            for words in phrases:
                self.assertIn(words, page[name], f'on the {name} page')
        now = page['now']
        for words in ('How should the cart be built?', 'Try a small piece first', 'A wrong direction costs one page.', 'Pick a name',
                      'Add up the total', 'Which technique fits?', 'To finish Build', 'Rules written down', 'Put it online with Vercel'):
            self.assertIn(words, now)
        # What waits for her is in the whole picture too, in one line, and who works on what stands there.
        self.assertNotIn('Who is doing what', now)
        picture = now.split('The whole picture', 1)[1]
        for words in ('wait for you', '2 being done', 'Main agent · working', '1 suggested', 'How should the cart be built? Answer it above. waits for you', 'Cart Getting advice. Consultant · working'):
            self.assertIn(words, picture)
        self.assertNotIn('Try a small piece first', picture)
        # Search can start beside the cart; the other two wait, and say for what.
        self.assertRegex(picture, r'Search page Done when: .*? Start')
        later = picture.split('Search page', 1)[1]
        self.assertIn('After task 2: both change the same files.', later)
        self.assertRegex(later, r'Checkout\s+After task 2\.')

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_tests_page_says_what_nobody_tried(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        who = lambda name, status, found=0: {'id': name, 'name': name, 'persona': '', 'method': '', 'status': status, 'found': found}
        problem = {'id': 'f', 'title': 'The buy button is hidden', 'seen': 1, 'testers': ['Maya'], 'example': '', 'where': '', 'severity': 'high', 'status': 'found', 'fix': ''}

        def shows(testers, failures=(), **more):
            run = {'target': 'the preview', 'ranAt': '2026-12-19T00:00:00Z', 'traces': [], 'testers': testers, 'failures': list(failures), **more}
            return self.look(server, self.state_of(scan, tests=run), 'tests/users')['tests/users']

        page = shows([who('Maya', 'done', 1), who('Sam', 'could-not-test')], [problem], notChecked=['Sending the contact form'])
        self.assertIn('Couldn’t test', page)
        self.assertNotIn('0 findings', page)
        self.assertIn('1 of 1 AI tester', page)
        self.assertRegex(page, r'Not tested\s+Sending the contact form')
        page = shows([who('Sam', 'could-not-test')])
        self.assertIn('No tester could open the site', page)
        self.assertNotIn('No findings', page)
        self.assertRegex(shows([who('Maya', 'done')]), r'Not tested\s+Test coverage wasn’t recorded')
        self.assertNotIn('coverage wasn’t recorded', shows([who('Maya', 'running')]))

    def test_a_press_on_the_tests_page_names_what_to_do_and_with_what(self):
        server = self.serve()
        for kind, post in (('finding', 'fix:login-screen'), ('finding', 'later:a.b_c'), ('test', 'browser'), ('test', 'browser.fixes.accessibility'), ('test', 'agreed:task-12'),
                           ('finding', 'propose:login'), ('finding', 'steps:login'), ('test', 'extract:readme.tasks'), ('test', 'with:maya.ivy'), ('require', 'remove:opens'),
                           *(('pattern', f'{verb}:cause.dead-buttons') for verb in ('investigate', 'gather', 'reanalyze', 'assign', 'retest', 'prevent', 'guard')), ('pattern', 'investigate:page.home')):
            self.assertEqual(server.action({'kind': kind, 'postId': post})['postId'], post)
        for kind, post in (('finding', 'login-screen'), ('finding', 'delete:login'), ('finding', 'fix:a b'), ('finding', None), ('test', ''), ('test', 'rm'),
                           ('test', 'browser.browser.ai.manual'), ('test', 'browser:x'), ('test', 'agreed:'), ('test', 'agreed:../x'),
                           ('test', 'extract:secrets'), ('test', 'with:noor'), ('pattern', 'delete:cause.x'), ('pattern', 'assign:page.home'), ('regroup', 'cause.x'), ('require', 'add'), ('trial', 'with:maya')):
            self.assertIsNone(server.action({'kind': kind, 'postId': post}), f'{kind} {post}')
        # Her words go with a new requirement or a new test, and with nothing else.
        self.assertEqual(server.action({'kind': 'require', 'postId': 'add', 'text': ' Anyone can\nopen it '})['text'], 'Anyone can open it')
        self.assertEqual(server.action({'kind': 'trial', 'postId': 'with:maya', 'text': '发送联系表单'})['text'], '发送联系表单')
        moved = {'kind': 'regroup', 'postId': 'cause.dead-buttons', 'text': 'Dead links'}
        self.assertEqual(server.action({**moved, 'moves': {'a': 'none', 'b': 'cause.lost-focus'}})['moves'], {'a': 'none', 'b': 'cause.lost-focus'})
        for moves in ({'a': 'page.home'}, {'../a': 'none'}, ['a'], {'a': 1}):
            self.assertIsNone(server.action({**moved, 'moves': moves}), moves)
        self.assertIsNone(server.action({'kind': 'test', 'postId': 'browser', 'moves': {}}))
        for body in ({'kind': 'require', 'postId': 'add', 'text': ' '}, {'kind': 'trial', 'postId': 'with:maya', 'text': 'x' * 301}, {'kind': 'test', 'postId': 'browser', 'text': 'go'}, {'kind': 'require', 'postId': 'remove:a', 'text': 'go'}):
            self.assertIsNone(server.action(body), body)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_findings_stand_by_how_bad_they_are_not_by_how_many_met_them(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        testers = [{'id': name, 'name': name, 'persona': '', 'method': '', 'status': 'done', 'found': 1} for name in ('Maya', 'Sam', 'Lin', 'Omar')]
        make = lambda name, met, **more: {'id': name, 'title': f'Problem {name}', 'seen': met, 'testers': [one['name'] for one in testers][:met], 'example': 'It broke', 'where': 'Home', 'status': 'found', 'fix': '', **more}
        failures = [make('overlap', 4, impact='minor'), make('taste', 4, impact='suggestion'), make('locked-out', 1, impact='blocker', where='Checkout', expected='It opens', steps=['Open it'], picture='tests/shop/locked-out-1797817836340.png'),
                    make('old', 3, severity='high'), make('trouble', 2, impact='major', where='Checkout'), make('unknown', 4)]
        run = {'target': 'the preview', 'ranAt': '2026-12-19T00:00:00Z', 'traces': [], 'testers': testers, 'failures': failures}
        os.makedirs(os.path.join(server.HERE, 'shots', 'tests', 'shop'))
        with open(os.path.join(server.HERE, 'shots', 'tests', 'shop', 'locked-out-1797817836340.png'), 'wb') as out:
            out.write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
        page = self.look(server, self.state_of(scan, tests=run), 'tests/users', 'tests/errors')['tests/users']
        self.assertEqual(re.findall(r'<b>Problem ([a-z-]+)</b>', self.html['tests/users']), ['locked-out', 'old', 'trouble', 'overlap', 'taste', 'unknown'])
        # Error analysis: one serious group stands above a larger one that is not.
        self.assertEqual(re.findall(r'<b>(Checkout|Home)</b>', self.html['tests/errors']), ['Checkout', 'Home'])
        # A report from before the levels says only what it said, and what nobody wrote down is not on the page.
        for words in ('Blocker', 'High severity', 'No level recorded', '4 of 4 AI testers'):
            self.assertIn(words, page)
        html = self.html['tests/users']
        self.assertEqual(html.count('<dt>Expected</dt>'), 1)
        self.assertIn('shots/tests/shop/locked-out-1797817836340.png', html)
        for press in ('fix:locked-out', 'retest:old', 'later:trouble', 'dismiss:overlap', 'again'):
            self.assertIn(f'data-post="{press}"', html)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_finding_says_how_far_it_is_and_offers_what_comes_next(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        def html(status, **more):
            one = {'id': 'f', 'title': 'A login comes up', 'seen': 1, 'testers': [], 'example': 'x', 'where': '', 'impact': 'major', 'status': status, 'fix': '', **more}
            other = {**one, 'id': 'g', 'status': 'found', 'impact': 'suggestion'}
            run = {'target': 'x', 'ranAt': '2026-12-19T00:00:00Z', 'traces': [], 'testers': [], 'failures': [one, other]}
            self.look(server, self.state_of(scan, tests=run), 'tests/users', 'tests/prevention')
            return self.html
        # Said to be fixed is not verified: first a retest, and no check yet.
        fixed = html('fixed')
        self.assertIn('Awaiting verification', fixed['tests/prevention'])
        self.assertIn('data-post="retest:f"', fixed['tests/prevention'])
        self.assertNotRegex(fixed['tests/prevention'], r'data-post="(guard|propose):f"')
        self.assertRegex(self.words(fixed['tests/users']), r'Retest 1 fix\b')
        # Fixed and not tried again is out of the open ones, and is never called verified.
        self.assertNotIn('A login comes up</b><span class="state fixed">Verified', fixed['tests/users'])
        passed = {'result': 'passed', 'by': 'Maya', 'how': 'Again', 'at': '2026-12-20T00:00:00Z'}
        # A check is offered only once it says what it verifies, and the Consultant is named only for the Consultant's advice.
        bare = html('verified', retest=passed)['tests/prevention']
        self.assertIn('data-post="propose:f"', bare)
        self.assertNotIn('data-post="guard:f"', bare)
        proposed = lambda by: html('verified', retest=passed, proposal={'kind': 'check', 'verifies': 'Opens it signed out', 'why': 'Settings change', 'by': by, 'at': passed['at']})['tests/prevention']
        page = proposed('consultant')
        for words in ('Consultant recommendation', 'Opens it signed out', 'Settings change', 'data-post="guard:f"', 'data-post="rule:f"', 'data-post="noguard:f"'):
            self.assertIn(words, page)
        self.assertNotIn('Consultant recommendation', proposed('coordinator'))
        guard = {'kind': 'check', 'what': 'A test opens it'}
        self.assertIn('Not proven', html('verified', retest=passed, guard=guard)['tests/prevention'])
        guarded = html('verified', retest=passed, guard={**guard, 'failedOn': 'Failed: a login', 'passedOn': 'Passed'})['tests/prevention']
        for words in ('A test opens it', 'Proven check', 'Failed: a login'):
            self.assertIn(words, guarded)
        self.assertNotIn('data-post="guard:f"', guarded)
        # What only she can do has instructions, and no "Ask for a fix".
        hers = html('needs-you', action={'who': 'you', 'title': 'Check your settings', 'why': 'x', 'steps': ['Open Vercel']})['tests/users']
        self.assertIn('Open Vercel', hers)
        self.assertNotIn('data-post="fix:f"', hers)
        self.assertIn('data-post="steps:f"', html('needs-you')['tests/users'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_findings_are_grouped_by_cause_only_once_somebody_looked_for_causes(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        make = lambda name, **more: {'id': name, 'title': f'Problem {name}', 'seen': 1, 'testers': [], 'example': 'It broke', 'where': 'Home', 'impact': 'minor', 'status': 'found', 'fix': '', **more}
        run = {'target': 'x', 'ranAt': '2026-12-19T00:00:00Z', 'traces': [], 'testers': [], 'failures': [make('a'), make('b', impact='major', status='verified'), make('c')]}
        page = self.look(server, self.state_of(scan, tests=run), 'tests/errors')['tests/errors']
        self.assertIn('1 group identified by page', page)
        self.assertRegex(page, r'Home\s+2 findings')
        self.assertNotIn('Assign fix', page)
        for one in run['failures'][:2]:
            one['pattern'] = 'Dead buttons'
        run.update(causes=[{'name': 'Dead buttons', 'why': 'No handler', 'fix': 'One component', 'by': 'coordinator', 'at': 'x'}], analyzedAt='2026-12-20T00:00:00Z')
        page = self.look(server, self.state_of(scan, tests=run), 'tests/errors')['tests/errors']
        for words in ('2 open findings · 1 suspected cause · 0 confirmed', 'No shared cause found', 'Suspected cause', 'No handler', 'Investigate cause', 'Edit group', 'By page', '1 open finding belongs to no cause yet'):
            self.assertIn(words, page)
        # A fix is offered once somebody has looked: until then the cause is a guess.
        for words in ('Analyze findings', 'Assign fix'):
            self.assertNotIn(words, page)
        # The four views share one frame: a heading on the left, one on the right, one kind of tab.
        page = self.look(server, self.state_of(scan, tests=run), 'tests/verification', 'tests/users', 'tests/errors', 'tests/prevention')
        for name, right in (('verification', 'Code review'), ('users', 'Test coverage'), ('errors', 'Analysis coverage'), ('prevention', 'Project safeguards')):
            self.assertIn(right, page[f'tests/{name}'])
            self.assertIn('class="tests-top"', self.html[f'tests/{name}'])
        # Every state of a cause has one next step, and says no more than is known.
        check = {'title': 'Look at both buttons', 'why': 'It decides whether one fix is enough', 'detail': 'Press each', 'by': 'consultant', 'at': 'x'}
        def stands(statuses=('found', 'found'), cause=None, **more):
            both = [make(name, where=where, status=status, pattern='Dead buttons', **({'retest': {'result': 'passed', 'evidence': 'y', 'at': 'x'}} if status == 'verified' else {}), **more)
                    for name, where, status in zip('ab', ('Home', 'Contact'), statuses)]
            one = {**run['causes'][0], 'check': check, 'technical': 'a[role=button]', **(cause or {})}
            return self.look(server, self.state_of(scan, tests={**run, 'failures': both, 'causes': [one]}), 'tests/errors')['tests/errors']
        tried = [{'id': name, 'holds': True, 'how': 'Pressed it'} for name in 'ab']
        proposal = {'kind': 'check', 'verifies': 'Presses both', 'why': 'x', 'by': 'consultant', 'at': 'x'}
        for page, seen, unseen in (
            (stands(), ('If confirmed, one fix could resolve 2 findings across 2 pages.', 'Investigate cause', 'Look at both buttons', 'How this will be tested', 'Technical details'), ('Assign fix', 'Same cause')),
            (stands(cause={'status': 'confirmed', 'proof': 'Both use ui.js', 'tried': tried}), ('One fix could resolve 2 findings across 2 pages.', '0 suspected causes · 1 confirmed', 'Confirmed cause', 'How it was confirmed', 'Both use ui.js', 'One component', 'Same cause', 'Assign fix'), ('If confirmed', 'Investigate cause', 'Look at both buttons')),
            (stands(cause={'status': 'unclear', 'proof': 'No logs'}), ('Insufficient evidence', 'What’s missing', 'No logs', 'Gather more evidence'), ('Assign fix',)),
            (stands(cause={'status': 'ruled-out', 'proof': 'Two files', 'tried': [{**one, 'holds': False} for one in tried]}), ('0 suspected causes · 0 confirmed', 'Ruled out', 'This explanation was wrong', 'Another cause', 'Reanalyze'), ('Assign fix', 'one fix could', 'One component')),
            (stands(('fixed', 'fixed')), ('Fixed, not retested', 'Retest affected findings'), ('Assign fix', 'one fix could')),
            (stands(('verified', 'verified')), ('Verified', 'Recommend a prevention check'), ('Create prevention check',)),
            (stands(('verified', 'verified'), proposal=proposal), ('Presses both', 'Create prevention check'), ('Recommend a prevention check',)),
        ):
            for words in seen:
                self.assertIn(words, page)
            for words in unseen:
                self.assertNotIn(words, page)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_what_was_agreed_stands_with_what_was_seen(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        make = lambda name, result, **more: {'id': name, 'title': f'Agreed {name}', 'expected': '', 'observed': '', 'steps': [], 'result': result, 'by': '', 'at': '2026-12-19T12:00:00Z', 'on': '', **more}
        criteria = [make('works', 'passed', observed='It worked'), make('waits', 'not-tested'),
                    make('opens', 'failed', expected='It opens without signing in.', observed='A login came up.', by='Signed-out browser', steps=['Open it'], picture='tests/shop/opens-1797817836340.png')]
        run = {'target': '', 'ranAt': '2026-12-19T12:00:00Z', 'traces': [], 'testers': [], 'failures': [], 'criteria': criteria}
        page = self.look(server, self.state_of({**scan, 'tasks': []}, tests=run), 'tests')['tests']
        self.assertEqual(re.findall(r'Agreed ([a-z]+)', page), ['opens', 'waits', 'works'])
        self.assertIn('1 of 3 verified', page)
        self.assertRegex(page, r'Failed\s+Expected\s+It opens without signing in\.\s+Actual\s+A login came up\.\s+Screenshot unavailable.{0,30}\s+Retest\s+View evidence')
        self.assertIn('data-post="agreed:opens"', self.html['tests'])
        self.assertRegex(self.look(server, self.state_of({**scan, 'tasks': [], 'prs': []}, tests={**run, 'runs': [{'kind': 'browser', 'target': 'x', 'did': '', 'at': '2026-12-19T12:00:00Z', 'prs': {}}]}), 'tests/users')['tests/users'], r'Recommended tests\s+Test 1 requirement\s+.{0,12}Agreed waits')
        self.assertIn('data-keep="agreed-opens" open', self.html['tests'])
        # A picture that is not there is said, not left out.
        self.assertNotIn('class="seen-shot"', self.html['tests'])
        self.assertIn('Screenshot unavailable', page)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_each_finding_says_what_its_own_test_saw(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        # Half past eleven in the evening here is the next day in London, and is still today.
        evening = time.mktime((2026, 12, 19, 23, 30, 0, 0, 0, -1))
        at = time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(evening))
        make = lambda name, **more: {'id': name, 'title': name, 'seen': 1, 'testers': ['Maya'], 'of': 1, 'example': 'Nothing happens.', 'where': 'Home', 'impact': 'major', 'status': 'found', 'fix': '', 'foundAt': at, **more}
        failures = [make('Saving fails', source='users', effect='Nothing is kept.', untested='Removing a cup'), make('Removing fails', source='requirements', testers=['Requirements tester'])]
        run = {'target': 'x', 'ranAt': at, 'traces': [], 'failures': failures, 'testers': [{'id': 'm', 'name': 'Maya', 'persona': '', 'method': '', 'status': 'done', 'found': 1}]}
        page = self.look(server, self.state_of(scan, tests=run), 'tests/users', 'tests/prevention')
        self.assertRegex(page['tests/users'], r'Actual\s+Nothing happens\.\s+Impact\s+Nothing is kept\.\s+Not tested\s+Removing a cup')
        self.assertRegex(page['tests/users'], r'Removing fails.{0,40}Found in Verification')
        self.assertIn('Dec 19', page['tests/users'])
        self.assertNotIn('Dec 20', page['tests/users'])
        for words in ('No verified fixes yet', 'You have 2 open findings', 'View open findings', 'Project safeguards', 'None recorded yet'):
            self.assertIn(words, page['tests/prevention'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_an_empty_tests_page_starts_the_first_test(self):
        server = self.serve()
        scan = self.script('scan.py', '~/dev/shop')
        page = self.look(server, self.state_of({**scan, 'tasks': []}), 'tests', 'tests/verification', 'tests/errors')
        self.assertIn('No test results', page['tests'])
        self.assertRegex(self.html['tests'], r'data-act="test" data-post="(browser|ai|manual)"[^>]*>Run the first test<')
        self.assertIn('Start with your project plan', page['tests/verification'])
        # Only sources that are there are offered.
        self.assertNotIn('data-source="readme"', self.html['tests/verification'])
        self.look(server, self.state_of({**scan, 'planFiles': ['README.md', 'docs/SPEC.md']}, tests=None), 'tests/verification')
        self.assertIn('data-post="extract:readme.plan', self.html['tests/verification'])
        self.assertIn('This project uses AI', page['tests/errors'])
        self.assertNotIn('Run history', ' '.join(page.values()))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_address_names_the_view_of_tests_so_back_and_a_reload_find_it(self):
        server = self.serve()
        # The browser goes back a moment after it is asked: the last lines wait for it.
        self.after(server, """
            const was = [], note = () => was.push(location.hash + ' ' + document.querySelector('.test-views .on').dataset.tests)
            const press = view => { document.querySelector(`[data-tests="${view}"]`).click(); note() }
            press('errors'); press('prevention'); history.back()
            setTimeout(() => { note(); document.querySelector('.tests').dataset.was = was.join(', '); document.querySelector('.tests').dataset.light = getComputedStyle(document.querySelector('.tests-top .switcher'), '::before').display }, 400)""")
        self.look(server, self.state_of(self.script('scan.py', '~/dev/shop'), tests=None, projects=['shop', 'cafe']), 'tests/users')
        # The light of the pill at the top does not shine on the projects beside the title.
        self.assertIn('data-light="none"', self.html['tests/users'])
        self.assertIn('data-was="#tests/errors errors, #tests/prevention prevention, #tests/errors errors"', self.html['tests/users'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_big_goal_is_one_job_with_its_parts_inside(self):
        step = lambda text, status: {'text': text, 'status': status}
        part = lambda name, status, after, *steps, prs=(): {'name': name, 'note': '', 'status': status, 'after': after, 'steps': list(steps), 'prs': list(prs)}
        scan = self.script('scan.py', '~/dev/shop')
        mine = scan['prs'][0]
        parts = [part('Layer 1: clean up', 'done', [], step('Name the colours', 'completed')),
                 part('Layer 2: checks', 'doing', [1], step('Write the list', 'completed'), step('Try it once', 'in_progress'), step('Ask the Checker', 'pending'), prs=[mine['number']]),
                 part('Layer 3: verify', 'next', [2]), part('Layer 4: rules', 'next', [1])]
        goals = [{'id': 'g1', 'title': 'A solid base', 'isAgreed': True, 'parts': parts}, {'id': 'g2', 'title': 'Let friends join', 'isAgreed': False, 'parts': []}]
        state = self.state_of(scan, goals=goals, isWorking=True, plan=[{**step('Part 2: Try it once', 'in_progress'), 'goal': 'shop:g1'}, step('Answer a question', 'pending')])
        server = self.serve()
        # A chat is there.
        self.remember(server, owner={'id': 'c', 'at': (time.time() + 600) * 1000})
        now = self.look(server, state, 'now')['now']
        left = now.split('The whole picture', 1)[1]
        for said in ('A solid base Now: Layer 2: checks · 1 change built, not merged yet 1 of 4 done Main agent · working', 'Layer 1: clean up done', 'Layer 2: checks Main agent · working', 'Ask the Checker next', 'Layer 3: verify After Layer 2. in line', 'Layer 4: rules Start', 'Let friends join idea Start'):
            self.assertIn(said, left)
        # A circle in front of each row says how far it is.
        for look, name in (('now lit', 'A solid base'), ('done', 'Layer 1: clean up'), ('now lit', 'Layer 2: checks'), ('open', 'Layer 3: verify'), ('idea', 'Let friends join')):
            self.assertRegex(self.html['now'], rf'class="sign {look}"[^>]*>(?:<svg.*?</svg>)?</i><(?:span|div) class="what"><b>{name}')
        # Each thing stands once, with who is on it in its own row.
        self.assertEqual((now.count('Try it once'), now.count('Ask the Checker'), now.count('Part 2:'), now.count('Name the colours')), (1, 1, 0, 0))
        # A part was started and left, by a chat that is idle or gone: she can send it on.
        for gone in (False, True):
            if gone:
                self.remember(server, owner=None)
            left_alone = self.look(server, {**state, 'isWorking': False, 'plan': []}, 'now')['now']
            self.assertIn('Layer 2: checks Started, and nobody is on it now. It is part of “A solid base”. Go on', left_alone.split('The whole picture', 1)[0])
        self.assertNotIn('nobody is working', left_alone)
        # With no chat the button copies its sentence: it must name the goal, or the work lands in another one.
        self.assertIn('mcp__vibe-team__goal (goal &quot;g1&quot;, part 2 &quot;doing&quot;)', self.html['now'])
        # A cloud agent is on that part: nothing to send on, or the same work starts twice.
        with open(os.path.join(server.HERE, 'overnight.json'), 'w') as out:
            json.dump({'shop': [{'title': 'Layer 2: checks', 'note': '', 'status': 'working'}]}, out)
        self.assertNotIn('nobody is on it now', self.look(server, {**state, 'isWorking': False, 'plan': []}, 'now')['now'])
        with open(os.path.join(server.HERE, 'overnight.json'), 'w') as out:
            json.dump({'shop': [{'title': 'Layer 4: rules', 'note': '', 'status': 'working'}]}, out)
        self.assertIn('Layer 4: rules in the cloud', self.look(server, {**state, 'plan': []}, 'now')['now'])
        os.remove(os.path.join(server.HERE, 'overnight.json'))
        self.remember(server, owner={'id': 'c', 'at': (time.time() + 600) * 1000})
        # A step of something that is not agreed, or not on this page, is shown on its own: no work is hidden.
        for other in ({'goals': goals[1:]}, {'goals': [{**goals[0], 'isAgreed': False}]}, {'plan': [{**step('Part 2: Try it once', 'in_progress'), 'goal': 'cafe:g1'}]}):
            self.assertIn('Part 2: Try it once', self.look(server, {**state, **other}, 'now')['now'])
        # A part is done and nothing goes on: the next one waits for her, so she need not remember it.
        parts[1]['status'] = 'done'
        idle = self.look(server, {**state, 'plan': [], 'isWorking': False}, 'now')['now']
        yours = idle.split('Needs you', 1)[1].split('The whole picture', 1)[0]
        self.assertIn('Layer 3: verify Layer 2 is done. This is next in “A solid base”. Start', yours)
        # The goal is closed at first: one row, like any other task.
        self.assertRegex(self.html['now'], r'<details data-keep="goal-g1">')
        # Only one button stands out, so it is clear which comes first.
        self.assertEqual(self.html['now'].split('id="body"', 1)[-1].count('class="btn small main"'), 1)
        for one in parts:
            one['status'] = 'done'
        page = self.look(server, {**state, 'plan': []}, 'now', 'review')
        self.assertNotIn('A solid base', page['now'])
        self.assertIn('A solid base', page['review'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_result_from_the_cloud_lists_the_versions_she_can_go_back_to(self):
        server = self.serve()
        row = {'title': 'Cart page', 'note': 'Finished overnight.', 'status': 'ready', 'url': 'https://example.com', 'pr': 51, 'versions': [
            {'name': 'One plain list', 'note': 'It could also be cards.', 'url': 'https://example.com/1'}, {'name': 'Total on top', 'note': '', 'url': 'javascript:alert(1)'}]}
        with open(os.path.join(server.HERE, 'overnight.json'), 'w') as out:
            json.dump({'shop': [row]}, out)
        state = self.state_of(self.script('scan.py', '~/dev/shop'))
        now = self.look(server, state, 'now')['now']
        self.assertRegex(now, r'Version 1: One plain list It could also be cards\. Look\s*Go back to this Version 2: Total on top\s*this one now')
        self.assertNotIn('javascript:', self.html['now'].split('id="body"', 1)[1])
        self.assertEqual(re.findall(r'data-post="(version-[^"]+)"', self.html['now']), ['version-51:1'])
        self.assertEqual(server.action({'kind': 'version', 'postId': 'version-51:1'})['kind'], 'version')
        # After going back, the later version stays and can be taken again.
        with open(os.path.join(server.HERE, 'overnight.json'), 'w') as out:
            json.dump({'shop': [{**row, 'current': 1}]}, out)
        self.look(server, state, 'now')
        self.assertEqual(re.findall(r'data-post="(version-[^"]+)"', self.html['now']), ['version-51:2'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_review_is_about_the_project_and_why_is_about_the_tool(self):
        page = self.look(self.serve(), self.state_of(self.script('scan.py', '~/dev/shop')), 'review', 'why')
        self.assertIn('Skeleton Completed', page['review'])
        for words in ('Original problems', 'Assessment', 'Friction'):
            self.assertNotIn(words, page['review'])
            self.assertIn(words, page['why'])
        for words in ('Hamel Husain', 'Andrej Karpathy', 'Where it shows up'):
            self.assertIn(words, page['why'])
        # It has no tab of its own: Memory stays marked.
        self.assertRegex(self.html['why'], r'href="#review" class="on"')

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_memory_keeps_each_decision_with_its_reason_newest_first(self):
        scan = self.script('scan.py', '~/dev/shop')
        scan['decisions'] = {'count': 2, 'path': 'docs/DECISIONS.md', 'url': '', 'entries': [
            {'date': '2020-01-02', 'what': 'Use cards', 'why': 'easier to scan', 'not': 'a <i>table</i>'},
            {'date': '2020-01-01', 'what': 'No accounts', 'why': 'a login lost buyers', 'not': ''}]}
        page = self.look(self.serve(), self.state_of(scan), 'review')['review']
        for words in ('Decisions 2', 'Thu, Jan 2, 2020 Use cards Decision', 'Reason easier to scan', 'Reason a login lost buyers', 'Date not recorded'):
            self.assertIn(words, page)
        self.assertLess(page.index('Use cards'), page.index('No accounts'))
        self.assertNotIn('<i>table', self.html['review'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_memory_shows_what_was_learned_in_this_project_only(self):
        server = self.serve()
        state = self.state_of(self.script('scan.py', '~/dev/shop'))
        self.assertIn('Lessons 0', self.look(server, state, 'review')['review'])
        with open(os.path.join(server.HERE, 'lessons.json'), 'w') as out:
            json.dump({'shop': [{'at': '2026-12-20', 'goal': 'Make the cart work', 'record': 'I bought <b>two</b> hats.', 'wrong': 'The total was late.', 'change': 'Check the total on a phone.'}],
                       'blog': [{'goal': 'Another project', 'worked': 'Not here'}]}, out)
        page = self.look(server, state, 'review')['review']
        for words in ('Lessons 1', 'Make the cart work Lesson', 'Copy request for a rule or check', 'What you tested I bought', 'What went wrong The total was late.', 'What to change Check the total on a phone.'):
            self.assertIn(words, page)
        for words in ('Another project', 'What worked'):
            self.assertNotIn(words, page)
        self.assertNotIn('<b>two</b>', self.html['review'])
        # A file that holds nothing usable leaves the page able to draw again, after it was read.
        with open(os.path.join(server.HERE, 'lessons.json'), 'w') as out:
            out.write('null')
        with open(os.path.join(server.HERE, 'redraw.js'), 'w') as out:
            out.write("setTimeout(() => { try { draw(lastState); document.body.dataset.redrawn = 'yes' } catch { document.body.dataset.redrawn = 'no' } }, 2500)")
        index = os.path.join(server.HERE, 'index.html')
        with open(index) as page_file:
            text = page_file.read()
        with open(index, 'w') as page_file:
            page_file.write(text.replace('</body>', '<script src="redraw.js"></script></body>'))
        page = self.look(server, state, 'review')['review']
        self.assertIn('data-redrawn="yes"', self.html['review'])
        self.assertIn('Skeleton Completed', page)
        self.assertIn('Lessons 0', page)

    def online(self):
        """The made-up shop after it went online: no components.json, and some parts are not ready."""
        scan = self.script('scan.py', '~/dev/shop')
        parts = scan['structure']['parts']
        next(one for one in parts if one['id'] == 'hosting')['facts'][0]['is'] = True
        scan['stages'] = scan['steps'] = [{'name': name, 'isDone': name in ('Plan', 'Build')} for name in ('Plan', 'Build', 'Online', 'Ready for many people')]
        scan['gate'] = {'stage': 'Online', 'items': [{'text': 'Looked at on a phone', 'isDone': None}]}
        scan['prs'], scan['collisions'], scan['tasks'], scan['issues'] = [], [], [], {'total': 0, 'closed': 0}
        return scan

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_what_would_improve_an_online_site_is_on_now_and_structure_names_the_first(self):
        page = self.look(self.serve(), self.state_of(self.online()), 'now', 'structure')
        first = 'Add browser protections to every page'
        left = page['now'].split('The whole picture', 1)[1]
        self.assertNotIn('Nothing', left)
        shown, folded = self.html['now'].split('<details class="more"', 1)
        rows = re.findall(r'data-post="(part-[^"]+)"', shown)
        self.assertEqual((len(rows), rows[0]), (3, 'part-safety:0'))
        folded = re.findall(r'data-post="(part-[^"]+)"', folded)
        self.assertIn(f'{len(folded)} more', left)
        self.assertIn(f'{3 + len(folded)} things not finished', left)
        self.assertIn('suggested', left)
        self.assertIn(first, left)
        self.assertIn(f'Next {first} Open it on Now', page['structure'])
        self.assertNotIn('data-act=', self.html['structure'].split('id="body"', 1)[1])
        self.assertNotIn('Add a page for a wrong address', page['structure'])
        # One path, the same on both pages.
        self.assertIn('Online You are here Ready for many people', page['structure'])
        top = self.words(self.html['now'].split('id="top"', 1)[1].split('id="body"', 1)[0])
        self.assertIn('Plan Build Online Ready for many people Stage 3 of 4', top)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_structure_names_a_suggestion_when_it_is_first_on_now(self):
        note = {'id': 'n', 'role': 'consultant', 'kind': 'note', 'text': 'Back up 1 local change', 'advice': '', 'reason': '', 'context': '', 'source': 'the course', 'detail': '',
                'full': '', 'answered': '', 'explanation': '', 'explainPending': False, 'isFromRules': True, 'choices': [], 'doIt': 'x', 'explain': 'x'}
        page = self.look(self.serve(), self.state_of(self.online(), posts=[note]), 'now', 'structure')
        self.assertIn('Back up 1 local change', page['now'])
        self.assertIn('Next Back up 1 local change', page['structure'])
        # Every mark the page uses is there.
        for html in self.html.values():
            for name in re.findall(r'href="#(i-[a-z]+)"', html):
                self.assertIn(f'id="{name}"', html)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_an_improvement_written_in_an_open_pull_request_is_listed_once(self):
        scan = self.online()
        screens = next(one for one in scan['structure']['parts'] if one['id'] == 'screens')
        screens['facts'][0]['note'] = 'Written already, waiting in pull request #12.'
        scan['prs'] = [{**self.script('scan.py', '~/dev/shop')['prs'][1], 'title': 'A crash page'}]
        page = self.look(self.serve(), self.state_of(scan), 'now', 'structure')
        self.assertIn('A crash page', page['now'])
        self.assertNotIn('Add a page for when something crashes', page['now'])
        self.assertIn('Next A crash page', page['structure'])
        self.assertRegex(page['now'], r'(\d+) things not finished · \d+ to make it ready for many people')

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_without_a_plan_both_pages_say_to_write_it(self):
        scan = self.script('scan.py', '~/dev/shop')
        scan['stages'] = [{**stage, 'isDone': False} for stage in scan['stages']]
        scan['tasks'] = [task for task in scan['tasks'] if not task['needsYou']]
        scan['gate'] = {'stage': 'Plan', 'items': [{'text': 'Write the plan', 'isDone': False}]}
        page = self.look(self.serve(), self.state_of(scan), 'now', 'structure')
        self.assertIn('To finish Plan Write the plan', page['now'])
        self.assertIn('Next Write the plan Open it on Now', page['structure'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_git_says_each_problem_once_and_never_drops_one(self):
        scan = self.script('scan.py', '~/dev/shop')
        fine, broken = scan['prs'][1], scan['prs'][0]
        scan['prs'] = [{**fine, 'number': 30 - n, 'title': f'Change {n}', 'branch': f'change-{n}'} for n in range(7)] + [{**broken, 'title': 'Old search'}]
        scan['collisions'] = []
        # What a chat opened before 20 December still sends.
        checks = [{'text': '#13 has a conflict', 'tone': 'bad'}, {'text': '#30 checks passed', 'tone': 'ok'}, {'text': '14 hard-coded colors', 'tone': 'bad'}]
        page = self.look(self.serve(), self.state_of(scan, checks=checks), 'git')['git']
        drawing, rest = self.html['git'].split('<svg class="graph"', 1)[1].split('</svg>', 1)
        # Every open change is in the drawing without pressing anything.
        self.assertEqual(len(re.findall(r'data-branch="pr-', drawing)), 8)
        self.assertIn('Old search Blocked', self.words(drawing))
        rest = self.words(rest.split('<script', 1)[0])
        self.assertEqual((rest.count('Conflicts with main'), rest.count('Automated checks failed')), (1, 1))
        self.assertEqual(rest.count('Still open'), 8)
        self.assertNotIn('Branches that need attention', page)
        self.assertNotIn('#30 checks passed', rest)
        self.assertIn('Project checks 14 hard-coded colors', rest)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_git_calls_ready_only_what_the_merge_guard_would_let_through(self):
        scan = self.script('scan.py', '~/dev/shop')
        fine, head = scan['prs'][1], 'c' * 40
        safe = {'result': 'safe', 'head': head, 'agent': 'checker-1'}
        cases = [({}, safe, 'Ready to merge'), ({'checks': 'none'}, safe, 'Ready to merge'), ({}, None, 'Ready for Checker review'),
                 ({}, {**safe, 'head': 'd' * 40}, 'Ready for Checker review'), ({}, {**safe, 'agent': ''}, 'Ready for Checker review'), ({'checks': 'running'}, safe, 'Waiting for checks'),
                 ({'checks': 'failed'}, safe, 'Blocked: checks failed'), ({}, {**safe, 'result': 'fix-first'}, 'Blocked: changes requested'), ({'checks': 'odd'}, safe, 'Unknown'),
                 ({'hasConflict': True, 'conflict': 'yes'}, safe, 'Blocked: conflict'), ({'conflict': 'unknown'}, safe, 'Unknown'), ({'isDraft': True}, safe, 'In progress'),
                 ({'into': 'cart'}, safe, 'Waiting for #12')]
        scan['prs'] = [{**fine, 'number': 40 + n, 'branch': f'change-{n}', 'title': 'Change', 'head': head, 'task': 2, **more} for n, (more, _, _) in enumerate(cases)] + [scan['prs'][1]]
        # The change built on #12 shares its files, which is no overlap; the first two share one with each other.
        scan['collisions'] = [{'a': 40 + len(cases) - 1, 'b': 12, 'files': ['x'], 'count': 1}, {'a': 40, 'b': 41, 'files': ['x'], 'count': 1}]
        verdicts = {str(40 + n): held for n, (_, held, _) in enumerate(cases) if held}
        merge = [{'id': f'rule-pr-{40 + n}', 'role': 'coordinator', 'kind': 'decision', 'text': 'Merge "Change"?', 'choices': [{'label': 'Merge', 'copy': 'x'}], 'isFromRules': True, 'explain': 'x'}
                 for n in range(len(cases))]
        server = self.serve()
        with open(os.path.join(server.HERE, 'app.js'), encoding='utf-8') as page:
            code = page.read()
        self.assertIn("import('./ready.js').then(", code)
        with open(os.path.join(server.HERE, 'app.js'), 'w', encoding='utf-8') as page:
            page.write(code.replace("import('./ready.js').then(", "import('./ready.js').then(rule => new Promise(done => setTimeout(done, 1500, rule))).then("))
        self.look(server, self.state_of(scan, verdicts=verdicts, posts=merge), 'git')
        for n, (more, held, word) in enumerate(cases):
            card = self.html['git'].split(f'data-for="pr-{40 + n}"', 1)[1].split('data-for=', 1)[0]
            self.assertIn(f'Change {word} ', self.words(card), (more, held))
            self.assertEqual('>Ready to merge</h4>' in card, word == 'Ready to merge', (more, held))
            self.assertEqual('Merge pull request</button>' in card, word == 'Ready to merge', (more, held))
        words = self.words(self.html['git'])
        self.assertIn('The Checker review is out of date', words)
        self.assertIn('Done when the total is right', words)
        self.assertEqual((words.count('Files also changed in'), words.count('1 file also changed in')), (0, 2))
        # Advice names only techniques she really has and has agreed to.
        with open(os.path.join(ROOT, 'library', 'techniques.md'), encoding='utf-8') as library:
            agreed = set(re.findall(r'^## (.+)\n- Status: approved', library.read(), re.M))
        # The rule for "ready" can come after the first drawing. The Consultant still speaks about the change that is ready, and what it shares with another.
        self.assertIn('#40 and #41 share 1 file Merge #40, then check #41.', words)
        self.assertEqual(set(re.findall(r'Technique: ([^<]+)', self.html['git'])), {'Skeleton first, features in parallel after'})
        with open(os.path.join(ROOT, 'panel', 'app.js'), encoding='utf-8') as page:
            offered = re.findall(r"'([^']+)'", re.search(r'const TECHNIQUES = \{(.+)\}', page.read())[1])
        self.assertEqual(set(offered) - agreed, set())

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_overlap_is_a_conflict_only_when_a_trial_merge_says_so(self):
        scan = self.script('scan.py', '~/dev/shop')
        fine = {**scan['prs'][1], 'checks': 'passed', 'conflict': 'no', 'hasConflict': False}
        scan['prs'] = [{**fine, 'number': n, 'branch': f'b{n}', 'paths': ['src/page.tsx'] if n == 50 else ['a.py'], 'before': ['Pick a name.'] if n == 50 else [], 'about': 'The shop has a cart.', 'changes': ['The shop has a cart.', 'A new cart.'] if n == 50 else []} for n in (50, 51, 52, 53)]
        scan['collisions'] = [{'a': 50, 'b': other, 'files': ['x'], 'count': 3, 'clash': clash, 'clashFiles': 2 if clash == 'yes' else 0} for other, clash in ((51, 'yes'), (52, 'no'), (53, 'unknown'))]
        scan['collisions'][0]['edits'] = [{'path': 'src/page.tsx', 'same': True, 'a': [4, 1], 'b': [9, 2]}, {'path': 'src/cart.ts', 'same': False, 'a': [3, 0], 'b': [0, 5]}]
        scan['say'] = {**scan['say'], 'compare': 'Compare {what}.'}
        server = self.serve()
        self.after(server, "pick('pr-50'); document.querySelector('.gsay [data-git]').click()")
        self.look(server, self.state_of(scan), 'git')
        card = lambda n: self.html['git'].split(f'data-for="pr-{n}"', 1)[1].split('data-for=', 1)[0]
        words = self.words(card(50))
        for said in ('#50 Add the cart', 'Conflicts with #51 A trial merge found edits to the same lines in 2 files.', '3 files also changed in #52', 'Whether they work together is not verified.', '3 files also changed in #53', 'Whether they conflict is unknown.',
                     'src/page.tsx Same lines +4 −1 +9 −2', 'src/cart.ts Different lines +3 −0 +0 −5',
                     'Noted in its description Pick a name.', 'A new cart.'):
            self.assertIn(said, words)
        # Screenshots are asked for only where the change touches what people see.
        self.assertEqual(words.count('The shop has a cart.'), 1)
        self.assertIn('data-act="compare" data-post="compare-50-51"', card(50))
        # The drawing says how each branch relates to the picked one; the advice comes before it.
        said, drawing = self.words(self.html['git'].split('<svg class="graph"', 1)[0]), self.words(self.html['git'].split('<svg class="graph"', 1)[1].split('</svg>', 1)[0])
        self.assertIn('#50 and #51 change the same lines Compare their edits before merging either one.', said)
        self.assertIn('Conflicts with #50 in 2 files', drawing)
        self.assertIn('Shares 3 files with #50', drawing)
        self.assertIn('data-act="shots" data-post="shots-50"', card(50))
        self.assertNotIn('data-act="shots"', card(51))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_an_older_version_is_undone_only_after_asking(self):
        scan = self.script('scan.py', '~/dev/shop')
        point = {'date': '2026-12-18T00:00:00Z', 'pr': 7, 'branch': 'cart', 'title': 'Add the cart', 'fileCount': 2, 'laterSame': []}
        scan['recentMerges'] = [{**point, 'sha': letter * 40, 'undo': undo, 'laterSame': ['#9'] if undo == 'clash' else []} for letter, undo in zip('abcd', ('clean', 'clash', 'gone', 'first'))]
        scan['recentMerges'][0]['effect'] = {'deleted': ['cart.ts'], 'back': [], 'edited': ['page.ts'], 'plus': 0, 'minus': 9}
        server = self.serve()
        look = lambda: self.look(server, self.state_of(scan), 'git')
        card = lambda letter: self.html['git'].split(f'data-for="main-{letter * 40}"', 1)[1].split('data-for=', 1)[0]
        look()
        self.assertNotIn('data-act="undo"', self.html['git'])
        for letter in 'ab':
            self.assertIn('Preview revert', card(letter))
            self.assertIn('Behavior not tested', self.words(card(letter)))
        for letter in 'cd':
            self.assertNotIn('Preview revert', card(letter))
        self.after(server, f"pick('main-{'b' * 40}'); document.querySelector('.gcard.on [data-git^=undo]').click(); pick('main-{'a' * 40}'); document.querySelector('.gcard.on [data-git^=undo]').click()")
        page = look()['git']
        self.assertIn('Previewing a revert of #7 Nothing changes on main until you merge the revert.', page)
        self.assertIn('Proposed revert', page)
        self.assertIn('1 file would be deleted: cart.ts', self.words(card('a')))
        self.assertIn('No merge conflicts detected', self.words(card('a')))
        self.assertIn('Unknown until the conflicts are resolved.', self.words(card('b')))
        for letter in 'ab':
            send = re.search(r'<button[^>]*data-act="undo"[^>]*>', card(letter))[0]
            self.assertIn(f'data-post="undo-{letter * 40}"', send)
            self.assertIn(letter * 40, re.search(r'data-copy="([^"]*)', send)[1])
        self.assertIn('Conflicts with later changes: #9', self.words(card('b')))
        # What a conflict may cost is not promised away.
        self.assertIn('The later change may need edits', self.words(card('b')))
        self.assertNotIn('later change kept', card('b'))
        for letter in 'cd':
            self.assertNotIn('undo-', card(letter))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_fork_whose_branch_is_called_main_is_not_what_the_others_are_built_on(self):
        listed = os.path.join(self.home, 'prs.json')
        fork = {**PRS[0], 'number': 14, 'title': 'Something from outside', 'headRefName': 'main', 'isCrossRepository': True, 'headRepositoryOwner': {'login': 'someone'}, 'body': 'Fixes it'}
        with open(listed, 'w') as out:
            json.dump([*PRS, fork], out)
        try:
            scan = self.script('scan.py', '~/dev/shop')
        finally:
            with open(listed, 'w') as out:
                json.dump(PRS, out)
        self.assertEqual((scan['prs'][0]['branch'], scan['prs'][0]['isFork']), ('someone:main', True))
        self.assertEqual({hit['clash'] for hit in scan['collisions'] if 14 in (hit['a'], hit['b'])}, {'unknown'})
        # A branch may hold what looks like a page's own tags.
        scan['prs'][2] = {**scan['prs'][2], 'into': 'a/<img/src=q>'}
        held = {'12': {'result': 'safe', 'head': 'a' * 40, 'agent': 'checker-1'}}
        page = self.look(self.serve(), self.state_of(scan, verdicts=held), 'git')['git']
        self.assertNotIn('built on it', page)
        self.assertNotIn('Merge #14 first', page)
        self.assertIn('Its description has no summary to show here.', page)
        self.assertNotIn('<img src="q"', self.html['git'].replace('/src', ' src'))
        self.assertIn('Waiting for a/&lt;img/src=q&gt;', self.html['git'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_git_names_the_live_version_only_when_it_was_read(self):
        scan = self.script('scan.py', '~/dev/shop')
        # A website that is open to the world; nobody says which version it shows.
        hosting = next(part for part in scan['structure']['parts'] if part['id'] == 'hosting')
        hosting['facts'][0]['is'] = True
        sha = scan['recentMerges'][0]['sha']
        for more, words in (({'where': 'live', 'online': None}, 'Live version unknown'), ({'where': 'live', 'online': {'sha': sha, 'behind': 0, 'newest': 'online'}}, 'Live up to date with main'),
                            ({'where': 'live', 'online': {'sha': sha, 'behind': 2, 'newest': 'failed'}}, '2 changes behind main, latest deployment failed'), ({'where': 'live', 'online': {'sha': sha, 'behind': 0, 'newest': 'online'}}, 'Merged and live'),
                            ({'where': 'live', 'online': {'sha': 'f' * 40, 'behind': 2, 'newest': 'failed'}}, 'Merged, not live yet The latest deployment failed.'), ({'where': 'live', 'online': None}, 'Whether it is live is unknown')):
            self.assertIn(words, self.look(self.serve(), self.state_of({**scan, **more}), 'git')['git'])
        tool = {**scan, 'kind': {**scan['kind'], 'kind': 'tool'}, 'where': 'github', 'online': None}
        self.look(self.serve(), self.state_of(tool), 'git')
        self.assertNotIn('class="live-mark', self.html['git'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_scan_from_before_the_stages_draws_without_a_path(self):
        scan = self.script('scan.py', '~/dev/shop')
        del scan['stages']
        scan['steps'] = [{'name': 'Plan', 'isDone': True}, {'name': 'Skeleton', 'isDone': False}]
        scan['gate'] = {'stage': 'Skeleton', 'items': [{'text': 'Vercel connected', 'isDone': False}]}
        page = self.look(self.serve(), self.state_of(scan))
        for name, words in {'now': 'The whole picture', 'structure': 'how to read the map', 'git': 'Add the cart', 'tests': 'No test results', 'review': 'Why I built Vibe Team'}.items():
            self.assertIn(words, page[name], name)
            for wrong in ('You are here', 'class="step ', 'To finish Skeleton'):
                self.assertNotIn(wrong, self.html[name].split('<body', 1)[1].split('<script', 1)[0], name)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_page_of_a_game_speaks_of_a_game(self):
        server = self.serve()
        self.remember(server, owner={'id': 'c', 'at': (time.time() + 60) * 1000}, inboxOffset=0)
        folder = os.path.join(self.home, 'dev', 'star-game')
        for path, text in {'docs/SPEC.md': '# Star game', 'game.py': 'import pygame\n', 'art/star.png': 'x'}.items():
            full = os.path.join(folder, path)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, 'w') as out:
                out.write(text)
        for argv in (('init', '-q', '-b', 'main'), ('add', '.'), ('commit', '-qm', 'First version')):
            subprocess.run(['git', *argv], cwd=folder, env=self.env, check=True, capture_output=True)
        scan = self.script('scan.py', '~/dev/star-game')
        self.assertEqual(scan['kind']['kind'], 'game')
        # Not empty: the chat stops code before a plan for a game too.
        self.assertEqual([step['name'] for step in scan['steps'] if step['isDone']], ['Plan'])
        with open(server.STATE, 'w') as out:
            json.dump({'updatedAt': 1, 'scan': scan, 'posts': [], 'tests': None, 'projects': ['star-game'], 'isWorking': False, 'queued': [], 'checks': [], 'stepNote': '',
                       'helpers': [], 'plan': [], 'copy': {'syncMain': 'x', 'tidy': 'x'}}, out)
        for name, phrases in {'structure': ('This is a game, made with Pygame.', 'Shared', 'Next Write down how to start this project', 'Game rules', 'Art and sound', 'Sharing Not yet'),
                              'now': ('Write down how to start this project', 'Add a first automatic test', 'Make a version other people can download', 'To finish Build')}.items():
            with tempfile.TemporaryDirectory() as profile:
                done = subprocess.run([CHROME, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', f'--user-data-dir={profile}',
                                       '--virtual-time-budget=4000', '--dump-dom', f'http://127.0.0.1:{server.PORT}/#{name}'], capture_output=True, text=True, timeout=90)
            body = done.stdout.split('id="body"', 1)[-1].split('<script', 1)[0]
            for button in re.findall(r'<button[^>]*data-act=[^>]*>', body):
                self.assertRegex(button, r'data-(copy|skip)="[^"]', f'{button} on the {name} page')
            text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', body))
            for words in phrases:
                self.assertIn(words, text, f'on the {name} page')
            self.assertNotRegex(text, r'(?i)vercel|visitor|web page|full structure')


if __name__ == '__main__':
    unittest.main()
