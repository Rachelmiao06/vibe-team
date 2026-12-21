"""Before and after pictures of a pull request. Made-up projects, a made-up GitHub and a small website on this computer."""
import contextlib
import http.server
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import proof  # noqa: E402
import evidence  # noqa: E402
import shot  # noqa: E402

CHROME = shot.CHROME if os.path.exists(shot.CHROME) else shutil.which('google-chrome') or shutil.which('chromium') or ''
SHOP = '<!doctype html><meta name=viewport content="width=device-width"><title>Shop</title><h1>Tea shop</h1><p>Fresh tea.</p><a href="/login">Log in</a><input type=email placeholder="Newsletter">'
PAGES = {
    '/': (200, SHOP),
    '/login': (200, '<title>Welcome</title><h1>Hello</h1><input type=password>'),
    '/magic': (200, '<title>Tea</title><h2>Sign in to Tea</h2><button>Continue with Google</button>'),
    '/late': (200, '<h1>Account</h1><script>setTimeout(() => location.replace("/login"), 700)</script>'),
    '/locked': (401, '<h1>Protected</h1>'),
    '/broken': (500, '<h1>Oh no</h1>'),
    '/empty': (200, '<!doctype html><title>x</title><body></body>'),
}


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/home':
            self.send_response(302)
            self.send_header('Location', '/')
            return self.end_headers()
        status, body = PAGES.get(self.path, (404, '<h1>Not found</h1>'))
        self.send_response(status)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *args):
        pass


class Made(unittest.TestCase):
    """A project called "shop" with one commit, and a GitHub that says pull request 12 is at that commit."""

    def setUp(self):
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.at = os.path.realpath(held.name)
        self.shop = os.path.join(self.at, 'shop')
        self.shots = os.path.join(self.at, 'shots')
        os.makedirs(self.shop)
        self.git('init', '-q', '-b', 'main')
        self.commit('start')
        self.vercel = []
        self.live = 'https://shop.example'
        self.taken = []
        self.whys = {}
        real = shot.run

        def run(argv, cwd=None, timeout=20):
            if argv[0] == 'gh':
                return json.dumps({'headRefOid': self.head, 'statusCheckRollup': self.vercel})
            if argv[0] == 'lsof':
                return ''
            return real(argv, cwd, timeout)

        def take(url, draft, size='desktop', is_evidence=False):
            self.taken.append((url, size))
            why = next((why for part, why in self.whys.items() if part in url), '')
            if not why:
                with open(draft, 'wb') as out:
                    out.write(b'picture')
            return why

        for name, value in (('run', run), ('take', take), ('SHOTS', self.shots), ('live_address', lambda project: self.live)):
            patch = mock.patch.object(shot, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def git(self, *argv, at=None):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=at or self.shop, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, text):
        self.git('commit', '-q', '--allow-empty', '-m', text)
        self.head = self.git('rev-parse', 'HEAD')

    def make(self, **other):
        ask = {'project': self.shop, 'number': 12, 'after': 'http://localhost:3000', 'tried': ['Opened it'], 'not_checked': ['Safari'], **other}
        return proof.make(**ask)

    def refuses(self, word, **other):
        with self.assertRaisesRegex(proof.Refused, word):
            self.make(**other)
        self.assertEqual(self.taken, [])
        self.assertFalse(os.path.exists(self.shots))


class Evidence(Made):
    def test_keeps_the_last_picture_of_each_under_the_project(self):
        first = evidence.make(self.shop, 'login', 'https://shop.example', '/tea')
        self.assertRegex(first, r'^tests/shop/login-\d{13}\.png$')
        other = evidence.make(self.shop, 'login-2', 'http://localhost:3000')
        with mock.patch.object(evidence.time, 'time', lambda: 1900000000.0):
            last = evidence.make(self.shop, 'login', 'https://shop.example')
        self.assertCountEqual(os.listdir(os.path.join(self.shots, 'tests', 'shop')), [os.path.basename(last), os.path.basename(other)])
        self.assertEqual(self.taken[0], ('https://shop.example/tea', 'desktop'))

    def test_a_page_that_does_not_open_leaves_nothing(self):
        self.whys = {'shop.example': 'it could not be opened'}
        with self.assertRaisesRegex(proof.Refused, 'could not be opened'):
            evidence.make(self.shop, 'login', 'https://shop.example')
        self.assertEqual(os.listdir(os.path.join(self.shots, 'tests', 'shop')), [])

    def test_refuses_a_name_or_an_address_that_leads_elsewhere(self):
        for name, address in (('../x', 'https://shop.example'), ('a/b', 'https://shop.example'), ('x', 'file:///etc/passwd'), ('x', 'http://shop.example')):
            with self.assertRaises(proof.Refused):
                evidence.make(self.shop, name, address)
        self.assertEqual(self.taken, [])


class Saving(Made):
    def test_saves_both_pictures_and_what_they_show(self):
        self.make(page='/tea', size='phone')
        self.assertCountEqual(self.taken, [('https://shop.example/tea', 'phone'), ('http://localhost:3000/tea', 'phone')])
        found = proof.read('shop', 12)
        self.assertEqual((found['commit'], found['size'], found['page'], found['tried'], found['notChecked']),
                         (self.head, 'phone', '/tea', ['Opened it'], ['Safari']))
        self.assertEqual((found['before']['address'], found['after']['address']), ('https://shop.example', 'http://localhost:3000'))
        for side in ('before', 'after'):
            self.assertTrue(os.path.isfile(os.path.join(self.shots, found[side]['file'])))

    def test_a_given_before_wins_over_the_live_site(self):
        self.make(before='http://localhost:3001')
        self.assertIn(('http://localhost:3001/', 'desktop'), self.taken)

    def test_a_worktree_belongs_to_its_project(self):
        tree = os.path.join(self.at, 'some-branch')
        self.git('worktree', 'add', '-q', tree)
        self.make(project=tree)
        self.assertIsNotNone(proof.read('shop', 12))
        self.assertIsNone(proof.read('some-branch', 12))

    def test_a_picture_that_failed_is_said_and_not_shown(self):
        self.whys = {'localhost': 'it asks for a login'}
        self.make()
        after = proof.read('shop', 12)['after']
        self.assertEqual((after['file'], after['why']), ('', 'it asks for a login'))

    def test_no_public_site(self):
        self.live = ''
        self.make()
        self.assertEqual(proof.read('shop', 12)['before']['why'], 'this project has no public site yet')

    def test_a_new_run_leaves_only_its_own_pictures(self):
        self.make()
        self.make(number=1)
        self.commit('more')
        self.make()
        files = os.listdir(os.path.join(self.shots, 'proof', 'shop'))
        self.assertEqual(len(files), 6)
        self.assertEqual(sum(self.head[:7] in file and file.startswith('12-') for file in files), 2)


class Refusing(Made):
    def test_unsafe_addresses(self):
        for address in ('file:///etc/passwd', 'http://shop.example', 'javascript:alert(1)', 'https://me:secret@shop.example', 'https://shop.example/?key=1',
                        'http://localhost.evil.example', 'http://localhost:99999', 'https://shop.example\\@x', '--flag', 'https://'):
            self.refuses('address', after=address)
            self.refuses('address', before=address)

    def test_a_page_stays_on_the_site(self):
        for page in ('//evil.example', '/\\evil.example', '@evil.example', '.evil.example', ''):
            self.refuses('the page starts', page=page)

    def test_both_texts_are_needed(self):
        self.refuses('was tried', tried=['  '])
        self.refuses('was not checked', not_checked=[])

    def test_numbers_and_names_cannot_leave_the_folder(self):
        self.refuses('not a project', number=-1)
        self.refuses('not a project', number='../../x')
        for name in ('..', '.', '../shop', 'a/b', '/etc', '', 'x\n'):
            with self.assertRaises(proof.Refused):
                proof.folder(name, 1)
            self.assertIsNone(proof.read(name, 1))

    def test_a_folder_at_another_version(self):
        self.head = 'a' * 40
        self.refuses('same version')

    def test_changes_that_are_not_committed(self):
        with open(os.path.join(self.shop, 'new.txt'), 'w') as out:
            out.write('x')
        self.refuses('not committed')

    def test_a_server_that_runs_from_another_folder(self):
        for other in ('/somewhere/else', '/'):
            with mock.patch.object(proof, 'served_from', lambda address: other):
                self.refuses('another folder')

    def test_a_preview_that_is_still_being_built(self):
        self.vercel = [{'context': 'Vercel', 'state': 'PENDING'}]
        self.refuses('not ready', after='https://shop-git-x.vercel.app')

    def test_a_preview_does_not_need_the_folder_at_that_version(self):
        self.head = 'b' * 40
        self.make(after='https://shop-git-x.vercel.app')
        self.assertEqual(proof.read('shop', 12)['commit'], 'b' * 40)

    def test_the_same_address_twice(self):
        self.refuses('same address', after='https://shop.example')

    def test_the_command_says_why(self):
        out = io.StringIO()
        with mock.patch.object(sys, 'argv', ['proof.py', self.shop, '12', '--after', 'file:///x', '--tried', 'a', '--not-checked', 'b']), contextlib.redirect_stdout(out):
            self.assertEqual(proof.main(), 1)
        self.assertFalse(json.loads(out.getvalue())['ok'])


class Reading(Made):
    def change(self, **other):
        at = os.path.join(self.shots, 'proof', 'shop', '12.json')
        with open(at, encoding='utf-8') as held:
            info = json.load(held)
        with open(at, 'w', encoding='utf-8') as out:
            json.dump({**info, **other}, out)

    def test_nothing_there(self):
        self.assertIsNone(proof.read('shop', 12))

    def test_a_file_that_is_not_as_written_here(self):
        self.make()
        at = os.path.join(self.shots, 'proof', 'shop', '12.json')
        with open(at, encoding='utf-8') as held:
            kept = held.read()
        for other in ({'pr': 13}, {'commit': 'x'}, {'size': 'huge'}, {'at': 'today'}, {'before': None}, {'tried': 3}):
            with self.subTest(other):
                self.change(**other)
                self.assertIsNone(proof.read('shop', 12))
                with open(at, 'w', encoding='utf-8') as out:
                    out.write(kept)

    def test_a_picture_elsewhere_is_not_shown(self):
        self.make()
        for file in ('../../../secret.png', '/etc/x.png', '12-after-aaaaaaa-1.png'):
            self.change(after={'address': 'https://x.example', 'file': file, 'why': ''})
            self.assertEqual(proof.read('shop', 12)['after'], {'address': 'https://x.example', 'file': '', 'why': 'the picture is gone'})


@unittest.skipUnless(shutil.which('lsof'), 'needs lsof')
class Serving(unittest.TestCase):
    def test_which_folder_an_address_is_served_from(self):
        with tempfile.TemporaryDirectory() as held:
            at = os.path.realpath(held)
            inside = os.path.join(at, 'shop', 'site')
            outside = os.path.join(at, 'elsewhere')
            os.makedirs(inside)
            os.makedirs(outside)
            subprocess.run(['git', 'init', '-q', os.path.join(at, 'shop')], check=True)
            for folder, says in ((inside, os.path.join(at, 'shop')), (outside, outside)):
                code = 'import http.server as h; s = h.HTTPServer(("127.0.0.1", 0), h.SimpleHTTPRequestHandler); print(s.server_port, flush=True); s.serve_forever()'
                with subprocess.Popen([sys.executable, '-c', code], cwd=folder, stdout=subprocess.PIPE, text=True) as server:
                    try:
                        self.assertEqual(proof.served_from(f'http://localhost:{server.stdout.readline().strip()}'), says)
                    finally:
                        server.terminate()


class Card(Made):
    """The card itself, drawn by the page's own code."""

    def draw(self, pr, post='rule-pr-12'):
        with open(os.path.join(ROOT, 'panel', 'app.js'), encoding='utf-8') as held:
            code = held.read()
        start, end = code.index('// The pull request a card'), code.index('function decision(post)')
        helpers = [line for line in code.split('\n') if line.startswith(('const esc =', 'const clock ='))]
        script = '\n'.join([*helpers, f'const lastState = {{ scan: {{ prs: [{json.dumps(pr)}] }} }}', code[start:end],
                            f'process.stdout.write(proofBlock(prOf({{ id: {json.dumps(post)} }})))'])
        return subprocess.run(['node', '-e', script], capture_output=True, text=True, check=True).stdout

    def setUp(self):
        if not shutil.which('node'):
            self.skipTest('needs node')
        super().setUp()

    def test_proof(self):
        self.make()
        html = self.draw({'number': 12, 'head': self.head, 'proof': proof.read('shop', 12)})
        self.assertEqual(html.count('<img'), 2)
        self.assertNotIn('older version', html)
        self.assertIn('Safari', html)

    def test_older_proof(self):
        self.make()
        self.assertIn('older version', self.draw({'number': 12, 'head': 'c' * 40, 'proof': proof.read('shop', 12)}))

    def test_no_proof(self):
        self.assertIn('No before and after pictures', self.draw({'number': 12, 'head': self.head, 'proof': None}))

    def test_she_can_try_it_from_the_card(self):
        pr = {'number': 12, 'head': self.head, 'proof': None, 'checks': 'passed', 'preview': 'https://shop-git-new.vercel.app'}
        bare = self.draw(pr)
        self.assertIn('href="https://shop-git-new.vercel.app"', bare)
        self.assertIn('the Checker only reads the code', bare)
        self.make(page='/pricing')
        self.assertIn('href="https://shop-git-new.vercel.app/pricing"', self.draw({**pr, 'proof': proof.read('shop', 12)}))

    def test_no_link_when_it_may_open_something_else(self):
        pr = {'number': 12, 'head': self.head, 'proof': None, 'checks': 'passed', 'preview': 'https://shop-git-new.vercel.app'}
        for other in ({'preview': None}, {'preview': 'javascript:alert(1)'}, {'checks': 'running'}, {'checks': 'failed'}):
            with self.subTest(other):
                self.assertNotIn('<a', self.draw({**pr, **other}))

    def test_failed_picture(self):
        self.whys = {'localhost': 'it asks for a login'}
        self.make()
        html = self.draw({'number': 12, 'head': self.head, 'proof': proof.read('shop', 12)})
        self.assertEqual(html.count('<img'), 1)
        self.assertIn('No picture: it asks for a login.', html)

    def test_text_cannot_become_code(self):
        bad = '"><img src=x onerror=alert(1)><script>alert(1)</script>'
        self.make(tried=[bad], not_checked=[bad], page='/"><script>')
        html = self.draw({'number': 12, 'head': self.head, 'proof': proof.read('shop', 12)})
        self.assertEqual(html.count('<img'), 2)
        self.assertNotIn('<script', html)

    def test_only_a_card_about_that_pull_request(self):
        pr = {'number': 12, 'head': self.head, 'proof': None}
        self.assertNotEqual(self.draw(pr, 'rule-pr-12-review'), '')
        for post in ('rule-pr-1', 'rule-pr-123', 'rule-main', 'post-12'):
            self.assertEqual(self.draw(pr, post), '')


@unittest.skipUnless(CHROME, 'needs Chrome')
class Camera(unittest.TestCase):
    """The real browser, on a small website on this computer."""

    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.site = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def take(self, page, size='desktop'):
        with tempfile.TemporaryDirectory() as at, mock.patch.object(shot, 'CHROME', CHROME), mock.patch.object(shot, 'SETTLE_S', 1.5), \
                mock.patch.object(shot, 'EXTRA_FLAGS', ['--no-sandbox'] if sys.platform == 'linux' else []):
            draft = os.path.join(at, 'x.png')
            why = shot.take(self.site + page, draft, size)
            if not os.path.exists(draft):
                return why, None
            with open(draft, 'rb') as held:
                return why, struct.unpack('>II', held.read(24)[16:])

    def test_a_page_at_both_sizes(self):
        # It has a login link and an email field, and is still not a login page.
        self.assertEqual(self.take('/'), ('', (1280, 800)))
        self.assertEqual(self.take('/', 'phone'), ('', (780, 1688)))

    def test_a_login_is_never_a_picture(self):
        for page in ('/login', '/magic', '/late', '/locked'):
            with self.subTest(page):
                self.assertEqual(self.take(page), ('it asks for a login', None))

    def test_other_pages_that_prove_nothing(self):
        for page, why in (('/gone', 'this page is not there'), ('/broken', 'the page gave an error (500)'),
                          ('/empty', 'the page came up empty'), ('/home', 'it sent the visitor to the front page instead')):
            with self.subTest(page):
                self.assertEqual(self.take(page), (why, None))

    def test_nothing_answers(self):
        with mock.patch.object(type(self), 'site', 'http://127.0.0.1:9'):
            self.assertEqual(self.take('/'), ('it could not be opened', None))


if __name__ == '__main__':
    unittest.main()
