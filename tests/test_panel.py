"""The project reader, the page's server and the page itself, on a made-up project. Run: python3 -m unittest discover tests

Nothing real is touched: each run has its own home folder, its own port and a stand-in for GitHub.
"""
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
        self.assertEqual([step['name'] for step in scan['steps'] if step['isDone']], ['Plan'])
        self.assertEqual(scan['gate']['stage'], 'Skeleton')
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

    def test_only_folders_in_dev_can_be_watched(self):
        self.assertTrue(self.script('projects.py', 'shop')['ok'])
        for name in ('../shop', 'nothing-here', 'a/b', ''):
            self.assertFalse(self.script('projects.py', name)['ok'], name)

    # --- The page and its server ---

    def serve(self):
        """The real server on a free port, with its own page folder and its own memory."""
        folder = tempfile.mkdtemp(dir=self.home)
        for name in ('index.html', 'app.js', 'reviews.json'):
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

    def test_only_the_page_itself_may_press(self):
        server = self.serve()
        self.assertEqual(self.ask(server, 'POST', '/act', {'kind': 'tidy'}, Origin='https://evil.example')[0], 403)
        self.assertEqual(self.ask(server, 'GET', '/', Host='evil.example')[0], 403)
        for body in ({'kind': 'delete'}, {'kind': 'watch', 'project': '../x'}, {'kind': 'choice', 'postId': 'a', 'choice': 9}):
            self.assertEqual(self.ask(server, 'POST', '/act', body)[0], 400, body)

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
        with open(server.STATE, 'w') as out:
            json.dump(state, out)
        page = {}
        for name in ('now', 'structure', 'git', 'tests', 'review'):
            with tempfile.TemporaryDirectory() as profile:
                done = subprocess.run([CHROME, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', f'--user-data-dir={profile}',
                                       '--virtual-time-budget=4000', '--dump-dom', f'http://127.0.0.1:{server.PORT}/#{name}'], capture_output=True, text=True, timeout=90)
            body = done.stdout.split('id="body"', 1)[-1].split('<script', 1)[0]
            # A button without its text to copy does nothing when pressed.
            for button in re.findall(r'<button[^>]*data-act=[^>]*>', body):
                self.assertTrue('data-copy=' in button or 'data-skip=' in button, f'{button} on the {name} page')
            page[name] = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', body))
        for name, phrases in {'structure': ('Build You are here', '1 of 6 tasks is done.', 'To reach “Online” Do this first Cart page', 'how to read the map',
                                            'Browser protections sent with every page not yet', 'saved by mistake cannot tell from here'),
                              'git': ('Add the cart', 'Add the search · conflict', 'only-here · laptop only', 'Touches the same files as "Add the search"'),
                              'tests': ('Maya', 'The buy button is hidden', 'Needs you', 'This project uses AI'),
                              'review': ('✓ Skeleton', '✓ Which look? — Warm', 'Techniques library')}.items():
            for words in phrases:
                self.assertIn(words, page[name], f'on the {name} page')
        now = page['now']
        for words in ('How should the cart be built?', 'Try a small piece first', 'A wrong direction costs one page.', 'Pick a name',
                      'Add up the total', 'Which technique fits?', 'To finish Skeleton', 'Vercel connected', 'Put it online with Vercel'):
            self.assertIn(words, now)
        # Search can start beside the cart; the other two wait, and say for what.
        started, later = now.split('Later', 1)
        self.assertIn('Search page', started.split('Not started', 1)[1])
        self.assertIn('After task 2: both change the same files.', later)
        self.assertRegex(later, r'Checkout\s+After task 2\.')


if __name__ == '__main__':
    unittest.main()
