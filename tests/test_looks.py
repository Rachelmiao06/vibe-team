"""Human Review: the copy that is made of a result, how it is served and shown, and that only the owner's own press answers it.

Run: python3 -m unittest discover tests. A made-up water log, its own home folder and its own port; nothing real is touched.
"""
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest

import test_panel

ROOT, CHROME = test_panel.ROOT, test_panel.CHROME
sys.path.insert(1, os.path.join(ROOT, 'plugin', 'scripts'))
import reviews  # noqa: E402

PIXEL = b'\x89PNG\r\n\x1a\n' + b'0' * 40
PAGE = '<!doctype html><link rel="stylesheet" href="style.css"><h1>{}</h1><img src="img/cup.svg"><script>document.title="ran"</script>'
SCAN = {'project': 'water', 'path': '~/dev/water', 'ok': True, 'problems': [], 'where': 'laptop', 'versions': 2, 'live': {'sha': 'abc1234', 'date': '2026-12-19', 'subject': 'x', 'pr': None},
        'laptopMain': {'ahead': 0, 'behind': 0}, 'current': {'branch': 'main', 'uncommitted': 0}, 'prs': [], 'collisions': [], 'laptopOnly': [], 'recentMerges': [],
        'cleanup': {'laptopBranches': 0, 'githubBranches': 0, 'worktrees': 0}, 'hardCodedColours': 0, 'hasStyles': True, 'issues': {'total': 0, 'closed': 0}, 'tasks': [], 'steps': [],
        'say': {'syncMain': 's', 'tidy': 't', 'doNote': '{advice}'}, 'library': {'total': 1, 'drafts': 0}, 'shot': {'sha': 'abc1234'}, 'scannedAt': 'now'}


class Looks(unittest.TestCase):
    ask, remember, look, after, words, state_of, serve_page = (getattr(test_panel.Panel, name) for name in ('ask', 'remember', 'look', 'after', 'words', 'state_of', 'serve'))

    def setUp(self):
        self.html, self.whole = {}, {}
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        self.project = os.path.join(self.home, 'dev', 'water')
        self.server = self.serve_page()
        # `here` and `projects` are now those of this page. A picture is made only where a test asks for one.
        was = reviews.picture_of
        reviews.picture_of = lambda address, draft, screen: 'The page did not open in time.'
        self.addCleanup(setattr, reviews, 'picture_of', was)
        self.write('today.html', PAGE.format('Today, small'))
        self.write('style.css', 'h1 { font-size: 20px; background: url("img/back.png") }')
        self.write('img/cup.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')
        self.write('img/back.png', PIXEL)
        self.git('init', '-q', '-b', 'main')
        self.git('add', '.')
        self.git('commit', '-qm', 'First version')
        self.write('today.html', PAGE.format('Today, large'))

    def git(self, *argv):
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=self.project, env={**os.environ, 'GIT_CONFIG_GLOBAL': os.devnull}, check=True, capture_output=True)

    def write(self, way, text):
        path = os.path.join(self.project, way)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as out:
            out.write(text if isinstance(text, bytes) else text.encode())

    def save(self, **more):
        return reviews.save({'project': 'water', 'cwd': self.project, 'chat': 'chat-a', 'title': 'Today page: larger numbers', 'asked': 'You asked for larger numbers.',
                             'changed': ['The numbers went from 20 to 32 points.'], 'files': ['today.html'], **more})

    def listed(self):
        return json.loads(self.ask(self.server, 'GET', '/looks.json?project=water')[1])['reviews']

    def answer(self, say, **more):
        one = self.listed()[0]
        version = one['versions'][-1]
        status, told = self.ask(self.server, 'POST', '/review', {'project': 'water', 'review': one['id'], 'version': version['number'], 'hash': version['hash'], 'say': say, **more})
        return json.loads(told) if status == 200 else status

    # --- The copy ---

    def test_a_page_is_kept_with_all_it_needs_and_stays_when_the_project_changes(self):
        self.save()
        file = self.listed()[0]['versions'][0]['files'][0]
        for way in ('today.html', 'style.css', 'img/cup.svg', 'img/back.png'):
            self.assertEqual(self.ask_raw('/' + file['url'].replace('today.html', way))[0], 200, way)
        self.write('today.html', 'gone')
        self.assertIn('Today, large', self.ask(self.server, 'GET', '/' + file['url'])[1])

    def ask_raw(self, path):
        import http.client
        link = http.client.HTTPConnection('127.0.0.1', self.server.PORT, timeout=10)
        link.request('GET', path)
        answer = link.getresponse()
        found = answer.status, answer.read(), dict(answer.getheaders())
        link.close()
        return found

    def test_before_is_the_version_in_git_and_last_time_the_one_before(self):
        id = self.save()['id']
        first = self.listed()[0]['versions'][0]
        self.assertEqual(first['beforeIs'], 'the last commit')
        self.assertIn('Today, small', self.ask(self.server, 'GET', '/' + first['before'][0]['url'])[1])
        self.write('today.html', PAGE.format('Today, larger still'))
        self.assertEqual(self.save(changes=id)['version'], 2)
        one, = self.listed()
        self.assertEqual((len(one['versions']), one['versions'][1]['before'], one['versions'][1]['asked']), (2, [], 'You asked for larger numbers.'))
        self.assertIn('Today, large<', self.ask(self.server, 'GET', '/' + one['versions'][0]['files'][0]['url'])[1])

    def test_a_change_in_the_styles_alone_also_has_a_before(self):
        self.git('checkout', '-q', '--', 'today.html')
        self.write('style.css', 'h1 { font-size: 90px }')
        self.save()
        first = self.listed()[0]['versions'][0]
        self.assertEqual(len(first['before']), 1)
        self.assertIn('20px', self.ask(self.server, 'GET', '/' + first['before'][0]['url'].replace('today.html', 'style.css'))[1])

    def test_on_a_branch_before_is_main_and_a_new_file_has_none(self):
        self.git('checkout', '-qb', 'larger')
        self.git('commit', '-qam', 'Larger')
        self.write('note.md', '# New')
        self.save()
        self.assertEqual(self.listed()[0]['versions'][0]['beforeIs'], 'main')
        self.save(files=['note.md'], title='Note: first text')
        self.assertEqual(self.listed()[0]['versions'][0]['before'], [])

    def test_what_cannot_be_shown_is_refused_with_the_reason(self):
        self.write('.env', 'x')
        self.write('data.bin', 'x')
        outside = os.path.join(self.home, 'secret.html')
        with open(outside, 'w') as out:
            out.write('x')
        os.symlink(outside, os.path.join(self.project, 'link.html'))
        other = os.path.join(self.home, 'dev', 'other')
        os.makedirs(other)
        with open(os.path.join(other, 'a.html'), 'w') as out:
            out.write('x')
        for files, why in ((['none.html'], 'no file'), (['.env'], 'hidden'), (['../../secret.html'], 'not in the project'), (['link.html'], 'not in the project'), ([os.path.join(other, 'a.html')], 'not in the project'), (['data.bin'], 'nothing to look at')):
            with self.assertRaisesRegex(reviews.Refused, why):
                self.save(files=files)
        with self.assertRaisesRegex(reviews.Refused, 'no review r-00000000'):
            self.save(changes='r-00000000')
        with self.assertRaisesRegex(reviews.Refused, 'project is not known'):
            self.save(project='../dev/water')
        self.assertEqual(self.listed(), [])

    def test_a_page_that_names_a_file_outside_brings_nothing_along(self):
        self.write('today.html', '<img src="../../secret.png"><img src="/etc/hosts"><script src="https://example.com/a.js"></script><link href=".env"><script src=".config/keys.js"></script>')
        self.assertEqual(self.save()['missed'], 0)
        kept = [name for _, _, names in os.walk(os.path.join(self.server.HERE, 'looks')) for name in names]
        self.assertEqual(sorted(one for one in kept if not one.startswith('.')), ['back.png', 'cup.svg', 'reviews.json', 'style.css', 'today.html', 'today.html'])

    def test_only_an_address_on_this_computer_is_taken(self):
        for address in ('https://example.com/', 'http://127.0.0.1.example.com/', 'http://10.0.0.4:3000/', 'file:///etc/hosts', 'http://me:pw@localhost:3000/', 'http://example.com#localhost', 'javascript:alert(1)'):
            with self.assertRaisesRegex(reviews.Refused, 'on this computer'):
                self.save(files=[], address=address)

    def test_an_address_is_shown_by_its_number_and_says_when_there_is_no_picture(self):
        quiet = type('Quiet', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *_: None})
        app = http.server.ThreadingHTTPServer(('127.0.0.1', 0), quiet)
        threading.Thread(target=app.serve_forever, daemon=True).start()
        port = app.server_address[1]
        id = self.save(files=[], address=f'http://localhost:{port}/today?day=1')['id']
        one, = self.listed()
        version = one['versions'][0]
        self.assertEqual((version['address'], version['files'], version['noPicture'], one['isWatched']), (f'http://127.0.0.1:{port}/today?day=1', [], 'The page did not open in time.', False))
        up = lambda more='': json.loads(self.ask(self.server, 'GET', f'/look-up.json?project=water&id={id}{more}')[1])['isUp']
        # Another address in the question changes nothing: only the one handed over is asked.
        self.assertTrue(up('&address=http://example.com/'))
        app.shutdown()
        app.server_close()
        self.assertFalse(up())

    def test_a_picture_of_the_app_is_kept_first(self):
        def draw(address, draft, screen):
            with open(draft, 'wb') as out:
                out.write(PIXEL)
            return ''
        reviews.picture_of = draw
        self.save(address='http://127.0.0.1:9/', screen='phone')
        files = self.listed()[0]['versions'][0]['files']
        self.assertEqual([one['kind'] for one in files], ['image', 'page'])
        self.assertEqual(self.ask_raw('/' + files[0]['url'])[1], PIXEL)

    def test_large_and_many_are_limited(self):
        self.write('big.png', b'0' * (reviews.MOST_BYTES + 1))
        with self.assertRaisesRegex(reviews.Refused, 'too large'):
            self.save(files=['big.png'])
        most, reviews.MOST_REVIEWS, reviews.MOST_COPIES = (reviews.MOST_REVIEWS, reviews.MOST_COPIES), 3, 2
        self.addCleanup(lambda: (setattr(reviews, 'MOST_REVIEWS', most[0]), setattr(reviews, 'MOST_COPIES', most[1])))
        for number in range(5):
            self.write(f'n{number}.md', 'x')
            self.save(files=[f'n{number}.md'])
        self.assertEqual(len(self.listed()), 3)
        for number in range(3):
            self.write('n4.md', f'again {number}')
            self.save(files=['n4.md'])
        # The words of an older version stay when its copy goes.
        self.assertEqual([len([file for file in one['files'] if file.get('url')]) for one in self.listed()[0]['versions']], [0, 0, 1, 1])

    def test_the_same_files_again_are_no_new_version_and_the_same_result_is_one_item(self):
        id = self.save()['id']
        with self.assertRaisesRegex(reviews.Refused, 'the same as in version 1'):
            self.save()
        self.write('today.html', PAGE.format('Other'))
        again = self.save()
        self.assertEqual((again['id'], again['version'], again['isJoined']), (id, 2, True))

    # --- How it is served ---

    def test_a_copy_runs_alone_and_is_given_out_by_no_other_way(self):
        self.save()
        url = '/' + self.listed()[0]['versions'][0]['files'][0]['url']
        rules = self.ask_raw(url)[2]['Content-Security-Policy']
        self.assertIn('sandbox allow-scripts;', rules)
        self.assertNotIn('allow-same-origin', rules)
        self.assertIn("connect-src 'none'", rules)
        folder = '/looks/water/' + url.split('/')[3]
        for way in ('/looks/water/reviews.json', '/looks/', '/looks', '//looks/water/reviews.json', '/%6cooks/water/reviews.json', '/x/../looks/water/reviews.json', '/LOOKS/water/reviews.json', '/./looks/water/reviews.json', f'/%6cooks{url.removeprefix("/looks")}',
                    f'{folder}/1/now/../../../reviews.json', f'{folder}/1/now/%2e%2e/%2e%2e/%2e%2e/reviews.json', f'{folder}/1/now/%2Fetc%2Fhosts', f'{folder}/1/../1/now/today.html', f'{folder}/01/now/today.html', f'{folder}/2/now/today.html', f'{folder}/1/else/today.html',
                    url.replace('/water/', '/other/'), url.replace('/water/', '/../'), url + '%00'):
            self.assertEqual(self.ask_raw(way)[0], 404, way)
        # The page itself shows local apps only.
        frames = re.search(r'frame-src ([^;]+);', self.ask_raw('/')[2]['Content-Security-Policy'])[1]
        self.assertEqual({re.sub(r'^https?://|:\*$', '', one) for one in frames.split()}, {"'self'", '127.0.0.1', 'localhost'})

    # --- What the owner says ---

    def test_only_the_page_itself_can_answer(self):
        self.save()
        one, = self.listed()
        body = {'project': 'water', 'review': one['id'], 'version': 1, 'hash': one['versions'][0]['hash'], 'say': 'good'}
        for origin in ('http://elsewhere.example', 'null', ''):
            self.assertEqual(self.ask(self.server, 'POST', '/review', body, Origin=origin)[0], 403)
        # What an agent hands over carries no answer, whatever it writes in it.
        self.write('today.html', PAGE.format('Again'))
        self.save(answers=[{'say': 'good'}], say='good', stands='approved', approved=True, hash='x')
        self.assertEqual(self.listed()[0]['stands'], 'ready')
        script = subprocess.run([sys.executable, '-B', os.path.join(ROOT, 'plugin', 'scripts', 'reviews.py'), 'good', one['id']], capture_output=True, text=True)
        self.assertNotEqual(script.returncode, 0)
        for wrong in ({'say': 'approve'}, {'extra': 1}, {'project': '..'}, {'text': 'x'}, {'spot': {'file': 'a', 'x': 1, 'y': 1}}):
            self.assertEqual(self.answer(**{'say': 'good', **wrong}), 400, wrong)

    def test_looks_good_is_about_that_version_and_comes_back_when_its_files_change(self):
        self.save()
        self.assertTrue(self.answer('good')['ok'])
        self.assertEqual(self.listed()[0]['stands'], 'approved')
        self.write('style.css', 'h1 { font-size: 90px }')
        self.assertEqual(self.listed()[0]['stands'], 'changed')
        self.assertEqual(self.answer('good')['why'], 'changed')
        self.save(changes=self.listed()[0]['id'])
        self.assertEqual(self.listed()[0]['stands'], 'ready')

    def test_a_yes_does_not_stand_when_nobody_can_tell(self):
        # Made in a copy of the project that is gone, and never brought into the project itself.
        copy = os.path.join(self.project, '.claude', 'worktrees', 'look')
        self.git('worktree', 'add', '-q', '-b', 'look', copy)
        with open(os.path.join(copy, 'only.html'), 'w') as out:
            out.write('<h1>Only here</h1>')
        self.save(cwd=copy, files=['only.html'], required=True)
        self.assertTrue(self.answer('good')['ok'])
        self.assertEqual(self.listed()[0]['stands'], 'approved')
        shutil.rmtree(copy)
        self.assertEqual(self.listed()[0]['stands'], 'lost')
        self.assertEqual(self.answer('good')['why'], 'lost')

    def test_a_hidden_file_of_an_older_version_is_not_copied(self):
        self.write('.config/keys.js', 'let key = 1')
        self.write('today.html', '<script src=".config/keys.js"></script>one')
        self.git('add', '-A')
        self.git('commit', '-qm', 'keys')
        self.write('today.html', 'two')
        self.save()
        self.assertEqual([one for one, _, _ in os.walk(os.path.join(self.server.HERE, 'looks')) if '.config' in one], [])

    def test_an_answer_about_an_older_version_is_not_taken(self):
        id = self.save()['id']
        old = self.listed()[0]['versions'][0]
        self.write('today.html', PAGE.format('Newer'))
        self.save(changes=id)
        self.assertEqual(self.answer('good', version=1, hash=old['hash'])['why'], 'newer')
        self.assertEqual(self.answer('good', hash='0' * 64)['why'], 'newer')
        self.assertEqual(self.listed()[0]['stands'], 'ready')

    def test_later_is_never_a_yes(self):
        self.save(isRequired=True, part={'goal': 'g1', 'number': 1, 'name': 'Look'})
        self.answer('later')
        self.assertEqual((self.listed()[0]['stands'], [one['number'] for one in reviews.waits('water')]), ('later', [1]))
        self.answer('good')
        self.assertEqual(reviews.waits('water'), [])
        self.write('today.html', PAGE.format('Changed'))
        self.assertEqual(len(reviews.waits('water')), 1)

    def test_feedback_keeps_the_exact_words_and_says_whether_a_chat_took_it(self):
        self.save()
        said = 'Bigger, please.\n字太小了 “for my mom” <b>'
        told = self.answer('feedback', text=said, spot={'file': 'today.html', 'x': 12, 'y': 88.4})
        self.assertEqual((told['ok'], told['isSent']), (True, False))
        one, = self.listed()
        self.assertEqual((one['stands'], one['versions'][0]['answers'][0]['text'], one['versions'][0]['answers'][0]['spot']['where']), ('sent', said, 'lower left'))
        self.remember(self.server, owner={'id': 'c', 'at': time.time() * 1000}, inboxOffset=10_000)
        self.assertTrue(self.answer('feedback', text=said)['isSent'])
        with open(self.server.INBOX) as inbox:
            press = json.loads(inbox.read().splitlines()[-1])
        self.assertEqual((press['kind'], press['postId'], press['version'], press['say'], press['text'], press['shown']), ('review', one['id'], 1, 'feedback', said, 'water'))
        # A chat that did nothing with it gives it back.
        self.remember(self.server, owner={'id': 'c', 'at': time.time() * 1000}, inboxOffset=10_000, refused=[{'at': press['at'], 'saidAt': time.time() * 1000, 'project': 'water', 'id': one['id']}])
        self.assertFalse(self.listed()[0]['versions'][0]['answers'][-1]['isSent'])
        for wrong in ('', '  ', 'x' * 4001, None, 5):
            self.assertEqual(self.answer('feedback', text=wrong), 400)

    def test_another_projects_review_is_not_reached(self):
        id = self.save()['id']
        self.assertEqual(json.loads(self.ask(self.server, 'GET', '/looks.json?project=other')[1])['reviews'], [])
        self.assertEqual(self.answer('good', project='other'), 404)
        self.assertEqual(self.ask(self.server, 'GET', f'/look-up.json?project=other&id={id}')[1], '{"isUp": false}')

    # --- What the page shows ---

    def draw(self, name='now', size=None, hasChat=True, **more):
        now = time.time() * 1000
        if hasChat:
            self.remember(self.server, owner={'id': 'c', 'at': now + 90_000, 'project': 'water'}, inboxOffset=10_000)
        chats = [{'id': 'chat-a', 'isHere': True, 'isWorking': False, 'main': None, 'plan': [], 'helpers': [], 'queued': []}] if hasChat else []
        self.look(self.server, self.state_of(SCAN, projects=['water'], chats=chats, **more), name, size=size)
        page = self.words(self.whole[name].split('<body', 1)[1].split('<dialog', 1)[0])
        return page, self.words(self.whole[name].split('<dialog id="over"', 1)[1].split('</dialog', 1)[0])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_page_shows_a_result_in_the_agreed_order(self):
        id = self.save(problems=['Dark mode was not tested.'])['id']
        page, _ = self.draw()
        self.assertRegex(page, r'Needs you 1 .*Ready for you to review 1 .*Today page: larger numbers')
        _, over = self.draw(f'now/review/{id}')
        order = ['Today page: larger numbers', 'You asked for larger numbers.', 'Now Before', 'today.html', 'What changed', 'Dark mode was not tested.', 'Not checked: whether it works, whether its facts are right, what an expert says.', 'What would you like to change?', 'Send feedback', 'Looks good', 'Later', 'Details', 'Design', 'Does it work?', 'Are the facts right?', 'Expert']
        at = [over.find(one) for one in order]
        self.assertNotIn(-1, at, order[at.index(-1)] if -1 in at else '')
        self.assertEqual(at, sorted(at))
        self.assertIn('sandbox="allow-scripts"', self.whole[f'now/review/{id}'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_revision_shows_the_words_it_answers_and_last_time(self):
        id = self.save()['id']
        self.answer('feedback', text='The numbers are still too small.')
        page, over = self.draw(f'now/review/{id}', hasChat=False)
        self.assertRegex(page, r'Your feedback 1 .*Not sent')
        self.assertIn('Not sent', over)
        self.write('today.html', PAGE.format('Much larger'))
        self.save(changes=id, checks={'works': {'passed': True, 'how': 'Opened it and read every number.'}})
        page, over = self.draw(f'now/review/{id}')
        self.assertIn('Ready for you to review 1', page)
        self.assertIn('You said: “The numbers are still too small.”', page)
        self.assertRegex(over, r'Now Last time .*You said The numbers are still too small\. .*Passed\. Opened it and read every number\.')
        self.assertIn('Not checked: whether its facts are right, what an expert says.', over)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_press_on_the_page_answers_and_the_yes_says_what_is_not_checked(self):
        id = self.save()['id']
        self.after(self.server, 'document.querySelector("#over [data-say=good]").click()')
        page, over = self.draw(f'now/review/{id}')
        self.assertEqual(self.listed()[0]['stands'], 'approved')
        self.assertRegex(page, r'Design approved 1 .*You said the design looks good\. Not checked: whether it works')
        self.assertNotIn('Ready for you to review', page)
        self.assertNotIn('Looks good</button>', self.whole[f'now/review/{id}'].split('id="over-say"')[1])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_a_yes_to_the_design_stands_beside_the_tests_and_is_never_one(self):
        self.save()
        tests = {'target': '', 'ranAt': '2026-12-20', 'testers': [], 'failures': [], 'traces': [], 'criteria': [{'id': 'a', 'title': 'The numbers can be read', 'result': 'not-tested', 'expected': '', 'observed': '', 'steps': []}]}
        page, _ = self.draw('tests/verification', tests=tests)
        self.assertIn('Your review 1 to review Take a look', page)
        self.answer('good')
        page, _ = self.draw('tests/verification', tests=tests)
        self.assertIn('Your review 1 design approved, which does not mean tested', page)
        self.assertIn('0 of 1 verified', page)

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_typed_words_and_a_spot_are_sent_with_the_version(self):
        id = self.save()['id']
        self.after(self.server, '''
          const box = document.getElementById("review-words"), press = way => document.querySelector("#over " + way).click()
          press("[data-point]")
          const seen = document.querySelector("#over-made .made-page"), at = seen.getBoundingClientRect()
          seen.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: at.left + at.width * .9, clientY: at.top + at.height * .1 }))
          const typed = document.getElementById("review-words")
          typed.value = "Move this down"; typed.dispatchEvent(new Event("input", { bubbles: true }))
          press("[data-say=feedback]")''')
        self.draw(f'now/review/{id}', size='1280,900')
        answer, = self.listed()[0]['versions'][0]['answers']
        self.assertEqual((answer['text'], answer['spot']['where'], answer['spot']['file'], answer['isSent']), ('Move this down', 'upper right', 'today.html', True))

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_the_app_opens_only_on_a_press_and_only_while_it_answers(self):
        quiet = type('Quiet', (http.server.SimpleHTTPRequestHandler,), {'log_message': lambda *_: None})
        app = http.server.ThreadingHTTPServer(('127.0.0.1', 0), quiet)
        threading.Thread(target=app.serve_forever, daemon=True).start()
        address = f'http://127.0.0.1:{app.server_address[1]}/'
        name = f"now/review/{self.save(address=address)['id']}"
        self.assertIn('Try it live', self.draw(name)[1])
        self.assertNotIn(f'<iframe src="{address}"', self.whole[name])
        self.after(self.server, 'document.querySelector("[data-live]").click()')
        self.assertIn('The real app, running on this Mac', self.draw(name)[1])
        self.assertIn(f'<iframe src="{address}" sandbox="allow-scripts allow-same-origin allow-forms"', self.whole[name])
        app.shutdown()
        app.server_close()
        self.after(self.server, '')
        self.assertNotIn('Try it live', self.draw(name)[1])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_with_its_chat_closed_the_page_says_who_takes_over(self):
        self.assertIn('The main agent of this project takes over.', self.draw(f"now/review/{self.save(chat='chat-z')['id']}")[1])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_only_what_comes_after_the_asked_part_waits(self):
        part = lambda name, status, after: {'name': name, 'note': '', 'status': status, 'after': after, 'steps': [], 'prs': []}
        goals = [{'id': 'g1', 'title': 'Water log', 'isAgreed': True, 'doneWhen': [], 'parts': [part('Look', 'done', []), part('Build the look', 'next', [1]), part('Reminders', 'next', [])]}]
        self.save(isRequired=True, part={'goal': 'g1', 'number': 1, 'name': 'Look'})
        page, _ = self.draw(goals=goals)
        self.assertIn('Waiting for your review of Look.', page)
        self.assertIn('data-post="goal-g1:3"', self.whole['now'])
        self.assertNotIn('data-post="goal-g1:2"', self.whole['now'])
        self.answer('good')
        self.draw(goals=goals)
        self.assertIn('data-post="goal-g1:2"', self.whole['now'])

    @unittest.skipUnless(CHROME, 'no Chrome on this computer')
    def test_an_agent_at_work_says_when_there_is_something_to_see(self):
        now = time.time() * 1000
        self.remember(self.server, owner={'id': 'c', 'at': now + 90_000, 'project': 'water'}, inboxOffset=10_000, **{'agents:water': [
            {'id': 'h1', 'isMain': False, 'name': 'Artist: cups', 'type': 'x', 'prompt': '', 'project': 'water', 'chat': 'chat-a', 'link': '', 'since': now, 'at': now, 'acts': [], 'files': [{'path': os.path.join(self.project, 'today.html'), 'at': now, 'how': 'edit'}]}]})
        helper = lambda id: {'id': id, 'name': f'Artist: cups {id}', 'type': 'x', 'since': now, 'at': now, 'isDone': False}
        chat = {'id': 'chat-a', 'isHere': True, 'isWorking': True, 'main': None, 'plan': [], 'helpers': [helper('h1'), helper('h2')], 'queued': []}
        self.look(self.server, self.state_of(SCAN, projects=['water'], isWorking=True, chats=[chat]), 'now')
        self.assertEqual(self.whole['now'].split('<dialog')[0].count('See it so far'), 1)


if __name__ == '__main__':
    unittest.main()
