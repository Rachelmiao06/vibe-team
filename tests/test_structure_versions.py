"""Which version the Structure page shows and why, and what a project does beyond web pages. Made-up projects in throwaway folders."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(ROOT, 'plugin', 'scripts')
sys.path.insert(0, SCRIPTS)
sys.path.insert(0, os.path.join(ROOT, 'tests'))
sys.dont_write_bytecode = True
import functions  # noqa: E402
import kinds  # noqa: E402
import structure  # noqa: E402
import versions  # noqa: E402
import test_panel  # noqa: E402

APP = {
    'index.html': '''<!doctype html><title>Water log</title><!-- indexedDB.open('old') and showScreen('ghost') are gone -->
<section class="screen" id="screen-today"></section><section class="screen" id="screen-history"></section>
<script>
// localStorage.setItem is explained here, new Worker('x') too
function add(n) { localStorage.setItem('glasses', n); new Notification('Drink') }
navigator.serviceWorker.register('sw.js')
</script>''',
    'manifest.webmanifest': '{"name": "Water log", "start_url": "."}',
    'sw.js': "self.addEventListener('fetch', e => e.respondWith(caches.match(e.request)))\nself.addEventListener('push', e => {})\n"}
EXTENSION = {'manifest.json': json.dumps({'manifest_version': 3, 'action': {'default_popup': 'popup.html'}, 'options_page': 'gone.html', 'background': {'service_worker': 'background.js'},
                                          'content_scripts': [{'matches': ['https://*.example.com/*'], 'js': ['content.js']}]}),
             'popup.html': '<p>', 'background.js': "chrome.alarms.create('a', {})\n", 'content.js': 'chrome.storage.local.set({ a: 1 })\n'}
TOOL = {'pyproject.toml': '[project]\nname = "namer"\n[project.scripts]\nnamer = "cli:main"\n', 'cli.py': 'import argparse\ns = argparse.ArgumentParser().add_subparsers()\ns.add_parser("rename")\ns.add_parser("undo")\n',
        'dates.py': 'def taken(path):\n    pass\n'}
RULES = {'README.md': '# Maze', 'board.py': 'def build():\n    pass\n\ndef walls():\n    pass\n', 'rules.py': 'def score():\n    pass\n', 'words.py': 'WORDS = 3\n'}
SITE = {'package.json': '{"dependencies": {"next": "16", "react-dom": "19"}}', 'src/app/page.tsx': 'export default function Page() { return null }\n', 'src/app/api/a/route.ts': 'export async function GET() {}\n'}


class Made(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        self.project = os.path.join(self.home, 'dev', 'made-up')
        os.makedirs(self.project)
        self.at = 1_760_000_000
        self.git('init', '-q', '-b', 'main')

    def git(self, *argv, cwd=None):
        self.at += 60
        env = {**os.environ, 'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_AUTHOR_DATE': f'{self.at} +0000', 'GIT_COMMITTER_DATE': f'{self.at} +0000'}
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=cwd or self.project, env=env, check=True, capture_output=True, text=True).stdout

    def put(self, files, cwd=None):
        for path, text in files.items():
            full = os.path.join(cwd or self.project, path)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, 'w', encoding='utf-8') as out:
                out.write(text)

    def save(self, files, cwd=None):
        self.put(files, cwd)
        self.git('add', '-A', cwd=cwd)
        self.git('commit', '-qm', 'x', cwd=cwd)

    def scan(self, before=''):
        tools = os.path.join(self.home, 'bin')
        os.makedirs(tools, exist_ok=True)
        with open(os.path.join(tools, 'gh'), 'w', encoding='utf-8') as fake:
            fake.write('#!/bin/sh\ncase "$1 $2" in pr*|issue*) echo "[]";; "api graphql") echo 0;; *) exit 1;; esac\n')
        os.chmod(fake.name, os.stat(fake.name).st_mode | stat.S_IXUSR)
        env = {**os.environ, 'HOME': self.home, 'VIBE_TEAM_HOME': self.home, 'PATH': tools + os.pathsep + os.environ['PATH'], 'GIT_CONFIG_GLOBAL': os.devnull, 'PYTHONPATH': SCRIPTS}
        done = subprocess.run([sys.executable, '-B', '-c', f'import scan\n{before}\nscan.main()', self.project], env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)


class Which(Made):
    def test_the_branch_in_the_project_folder_is_shown_while_main_is_empty(self):
        self.save({'README.md': '# Water log'})
        self.git('checkout', '-qb', 'iteration-1')
        self.save(APP)
        before = self.git('status', '--porcelain') + self.git('for-each-ref') + self.git('branch', '--show-current')
        found = self.scan()
        self.assertEqual(self.git('status', '--porcelain') + self.git('for-each-ref') + self.git('branch', '--show-current'), before)
        self.assertEqual({key: found['mapVersion'][key] for key in ('name', 'place', 'why')}, {'name': 'iteration-1', 'place': 'folder', 'why': 'main has no app code yet.'})
        self.assertEqual((found['kind']['kind'], found['otherVersions']), ('website', []))
        self.assertIn('data', [part['id'] for part in found['structure']['parts']])

    def test_what_is_saved_and_decided_is_read_from_the_branch_with_the_product(self):
        self.save({'README.md': '# Water log'})
        self.git('checkout', '-qb', 'iteration-1')
        self.save({**APP, 'docs/DECISIONS.md': '- 2026-12-20 · Keep data on the phone · No account needed\n', 'app.test.js': 'test()\n'})
        self.save({'index.html': APP['index.html'] + '<p>'})
        self.put({'sw.js': '// changed'})
        found = self.scan()
        self.assertEqual((found['decisions']['on'], found['decisions']['count'], found['testFiles']), ('iteration-1', 1, 1))
        saved = found['saved']
        self.assertEqual({key: saved[key] for key in ('name', 'commits', 'notInMain', 'only', 'uncommitted', 'isMain', 'hasGitHub')},
                         {'name': 'iteration-1', 'commits': 3, 'notInMain': 2, 'only': 3, 'uncommitted': 1, 'isMain': False, 'hasGitHub': False})
        self.assertEqual(saved['sha'], self.git('rev-parse', '--short', 'iteration-1').strip())
        # A project that is not on GitHub has no gap that only GitHub can hold.
        self.assertNotRegex(json.dumps(found['structure']), 'GitHub could not be reached|Failed checks block merging|GitHub scans')
        # Merged, the four steps tell it apart.
        self.git('commit', '-qam', 'x')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', 'iteration-1')
        saved = self.scan()['saved']
        self.assertEqual((saved['notInMain'], saved['isMain'], saved['uncommitted']), (0, True, 0))

    def test_commits_that_a_copy_holds_are_not_called_only_here(self):
        self.save({'README.md': '# Water log', **APP})
        copy = os.path.join(self.home, 'copy.git')
        self.git('clone', '-q', '--bare', self.project, copy)
        self.git('remote', 'add', 'origin', copy)
        self.git('fetch', '-q', 'origin')
        saved = self.scan()['saved']
        # A copy in a folder is a copy, and is not called GitHub.
        self.assertEqual((saved['only'], saved['hasCopy'], saved['hasGitHub']), (0, True, False))
        self.save({'index.html': APP['index.html'] + '<p>'})
        self.assertEqual(self.scan()['saved']['only'], 1)

    def test_a_project_without_main_is_not_said_to_have_one(self):
        self.git('checkout', '-qb', 'master')
        self.save({'README.md': '# Water log', **APP})
        saved = self.scan()['saved']
        self.assertEqual((saved['name'], saved['isMain'], saved['hasMain'], saved['only']), ('master', False, False, 1))
        # Commits that stand on no branch are only here too.
        self.git('checkout', '-q', '--detach')
        self.save({'index.html': '<p>'})
        self.assertEqual(self.scan()['saved']['only'], 2)

    def test_a_branch_never_makes_an_empty_main_built_or_online(self):
        self.save({'README.md': '# Water log', 'docs/SPEC.md': '# Plan'})
        self.git('checkout', '-qb', 'iteration-1')
        self.save(APP)
        os.makedirs(os.path.join(self.project, '.vercel'))
        found = self.scan()
        self.assertEqual([(one['name'], one['isDone']) for one in found['stages'][:2]], [('Plan', True), ('Build', False)])
        hosting = next(part for part in found['structure']['parts'] if part['id'] == 'hosting')
        self.assertEqual(hosting['facts'][0]['is'], None, 'nothing on main shows what is online')

    def test_the_kind_of_a_branch_is_told_of_its_map_only(self):
        self.save(TOOL)
        self.git('checkout', '-qb', 'site')
        self.save(APP)
        found = self.scan()
        self.assertEqual((found['mapVersion']['name'], found['mapVersion']['kind']['kind'], found['kind']['kind']), ('site', 'website', 'tool'))

    def test_a_newer_branch_is_shown_beside_main_and_main_still_says_where_the_project_stands(self):
        self.save(SITE)
        self.git('checkout', '-qb', 'menu')
        self.save({'src/app/not-found.tsx': 'export default function Lost() { return null }\n'})
        self.put({'notes.txt': 'x'})
        found = self.scan()
        self.assertEqual((found['mapVersion']['name'], found['mapVersion']['why'], found['mapVersion']['uncommitted']), ('menu', 'It has 1 commit that main does not have.', 1))
        self.assertEqual([one['name'] for one in found['otherVersions']], ['main'])
        lost = lambda held: next(fact['is'] for part in held['parts'] for fact in part['facts'] or [] if 'not-found' in fact['text'])
        self.assertEqual((lost(found['structure']), lost(found['otherVersions'][0]['structure'])), (True, False))

    def test_main_is_shown_when_the_checked_out_branch_is_old_or_brings_no_code(self):
        self.save(SITE)
        self.git('checkout', '-qb', 'old')
        self.save({'src/a.ts': 'export const a = () => 1\n'})
        self.git('checkout', '-q', 'main')
        self.save({'src/b.ts': 'export const b = () => 1\n'})
        self.git('checkout', '-q', 'old')
        shown, others, why, _ = versions.pick(self.project, 'main')
        self.assertEqual((shown.name, [one.name for one in others]), ('main', ['old']))
        self.assertIn('main has newer commits', why)
        self.git('checkout', '-qb', 'words', 'main')
        self.save({'README.md': '# Words'})
        shown, others, why, _ = versions.pick(self.project, 'main')
        self.assertEqual((shown.name, others), ('main', []))
        self.assertIn('its app code is the same', why)

    def test_a_branch_merged_as_one_commit_is_not_current_work(self):
        self.save(SITE)
        self.git('checkout', '-qb', 'done')
        self.save({'src/a.ts': 'export const a = () => 1\n'})
        self.git('checkout', '-q', 'main')
        self.save({'src/a.ts': 'export const a = () => 1\n'})
        self.git('checkout', '-q', 'done')
        self.assertEqual(versions.pick(self.project, 'main')[0].name, 'main')

    def test_a_worktree_is_told_apart_and_named_with_its_folder(self):
        self.save({'README.md': '# x'})
        away = os.path.join(self.home, 'away')
        self.git('worktree', 'add', '-q', '-b', 'from-an-agent', away)
        self.save(APP, away)
        shown, _, why, _ = versions.pick(self.project, 'main')
        self.assertEqual((shown.name, shown.place, os.path.realpath(shown.folder)), ('from-an-agent', 'worktree', os.path.realpath(away)))
        self.assertIn('only branch with app code', why)

    def test_when_git_does_not_say_which_branch_is_current_the_page_says_so(self):
        self.save({'README.md': '# x'})
        for name in ('try-a', 'try-b'):
            self.git('checkout', '-qb', name, 'main')
            self.save({f'{name}.html': '<script>function go() { return "long enough to be a program" }</script>'})
        self.git('checkout', '-q', 'main')
        found = self.scan()
        self.assertEqual((found['mapVersion']['name'], found['mapVersion']['isUnsure'], found['structure']), ('main', True, None))
        self.assertIn('Git does not show which one is current', found['mapVersion']['why'])
        self.assertEqual(sorted(one['name'] for one in found['otherVersions']), ['try-a', 'try-b'])
        # Built on both, a third branch holds everything: then it is known.
        self.git('checkout', '-qb', 'both', 'try-a')
        self.git('merge', '-q', '-m', 'x', 'try-b')
        self.git('checkout', '-q', 'main')
        self.assertEqual(versions.pick(self.project, 'main')[0].name, 'both')

    def test_an_empty_or_failed_reading_says_why_and_what_helps(self):
        self.save({'README.md': '# x'})
        self.assertIn('No branch of this project has app code yet', self.scan()['mapVersion']['empty']['why'])
        self.put({'index.html': '<p>'})
        empty = self.scan()['mapVersion']['empty']
        self.assertIn('1 uncommitted file, and only commits are read', empty['why'])
        self.assertIn('commit', empty['next'])
        self.save({})
        broken = self.scan('def fail(*_): raise ValueError\nscan.structure = fail')
        self.assertNotIn('structure', broken)
        self.assertIn('could not be read', broken['mapVersion']['empty']['why'])

    def test_a_link_to_the_source_is_given_only_when_github_has_that_commit(self):
        self.save(SITE)
        self.git('remote', 'add', 'origin', 'https://github.com/made-up/shop.git')
        self.git('checkout', '-qb', 'claude/a#b')
        self.save({'a.js': 'x'})
        link = lambda: structure.web_address(self.project, 'refs/heads/claude/a#b')
        self.assertEqual(link(), '')
        self.git('update-ref', 'refs/remotes/origin/claude/a#b', 'HEAD')
        self.assertEqual(link(), 'https://github.com/made-up/shop/blob/claude/a%23b/')
        # main on this Mac can be ahead of GitHub's too.
        self.git('checkout', '-q', 'main')
        self.git('update-ref', 'refs/remotes/origin/main', 'main')
        self.assertEqual(structure.web_address(self.project, 'refs/heads/main'), 'https://github.com/made-up/shop/blob/main/')
        self.save({'b.js': 'x'})
        self.assertEqual(structure.web_address(self.project, 'refs/heads/main'), '')


class Beyond(Made):
    def read(self, files):
        self.save(files)
        saved = kinds.Saved(self.project, 'main')
        kind = kinds.kind_of(saved)
        found = structure.structure(self.project, 'main', saved=saved) if kind['kind'] == 'website' else kinds.parts_of(saved, kind)
        parts = {part['id']: part for part in found['parts']}
        # Whatever is named, the file it was read from is really there.
        for part in parts.values():
            for one in [part, *(item for group in part.get('holds', []) for item in group['items'])]:
                for path in one['where']:
                    self.assertTrue(any(name == path or name.startswith(f'{path}/') for name in saved.files), f'{one["name"]}: {path}')
        return kind['kind'], parts, found

    names = staticmethod(lambda part, title: next(([item['name'] for item in one['items']] for one in part.get('holds', []) if one['title'] == title), []))

    def test_a_single_page_app_that_works_offline(self):
        kind, parts, found = self.read(APP)
        self.assertEqual((kind, found['isInBrowser']), ('website', True))
        # What only a comment names is not there.
        self.assertEqual(self.names(parts['screens'], 'Screens'), ['Today', 'History'])
        self.assertEqual(self.names(parts['data'], 'Kept in'), ['Browser storage (localStorage)'])
        self.assertEqual(self.names(parts['offline'], 'Made of'), ['Offline cache', 'App manifest'])
        self.assertEqual(self.names(parts['jobs'], 'Runs'), ['Push messages'])
        self.assertEqual((parts['server']['name'], parts['server']['where'], parts['notices']['where']), ('App logic', ['index.html'], ['index.html']))
        self.assertEqual(parts['data']['scenes'][0]['conditions'][0]['options'], ['This browser', 'Another browser'])

    def test_a_plain_page_gets_nothing_it_does_not_have(self):
        _, parts, found = self.read({'index.html': '<div class="page" id="page-one"><p>Hi</p></div>'})
        self.assertFalse({'server', 'data', 'jobs', 'offline', 'notices'} & set(parts))
        self.assertNotIn('isInBrowser', found)
        self.assertEqual(self.names(parts['screens'], 'Screens'), [])

    def test_one_page_with_a_program_whose_screens_have_no_name(self):
        _, parts, _ = self.read({'pill.html': '<script>function go() { document.body.textContent = "a longer text" }</script>'})
        self.assertTrue(parts['screens']['holdsNote'].startswith('Unknown'))

    def test_a_website_with_a_backend_keeps_it(self):
        _, parts, found = self.read({**SITE, 'src/theme.ts': "export const keep = () => localStorage.setItem('a', 'b')\n"})
        self.assertEqual(parts['server']['name'], 'Backend')
        self.assertIn(['safety', 'server', 'allows'], found['links'])

    def test_a_browser_extension(self):
        kind, parts, _ = self.read(EXTENSION)
        self.assertEqual(kind, 'extension')
        self.assertEqual(self.names(parts['screens'], 'Pages'), ['Popup', 'Options page'])
        lost = parts['screens']['holds'][0]['items'][1]
        self.assertEqual((lost['where'], lost['note']), (['manifest.json'], 'gone.html is named here, but the file was not found'))
        self.assertEqual(self.names(parts['server'], 'Scripts on web pages'), ['Content script on example.com'])
        self.assertEqual(self.names(parts['jobs'], 'Runs'), ['Background script', 'Timer (alarms)'])

    def test_a_command_tool(self):
        kind, parts, _ = self.read(TOOL)
        self.assertEqual((kind, self.names(parts['screens'], 'Commands'), parts['screens']['label']), ('tool', ['namer', 'rename', 'undo'], '3 commands'))

    def test_rules_without_any_page(self):
        kind, parts, _ = self.read(RULES)
        self.assertEqual((kind, self.names(parts['server'], 'Modules')), ('unknown', ['board', 'rules']))
        self.assertEqual((parts['screens']['label'], parts['screens']['where']), ('Unknown', []))

    def test_a_server_without_pages_is_not_called_a_website(self):
        self.assertNotEqual(self.read({'package.json': '{"dependencies": {"express": "5"}}', 'server.js': 'const go = () => 1\n'})[0], 'website')

    def test_files_that_were_not_read_are_counted(self):
        self.save({'index.html': '<p>', 'big.js': 'x' * (functions.MOST_BYTES + 1)})
        self.assertIn('1 of 2 code files were not read', functions.Code(kinds.Saved(self.project, 'main')).said())


class Page(test_panel.Panel):
    """The page itself, with the helpers of the page's own tests."""

    def scanned(self, branch=True):
        name = f'app-{len(os.listdir(os.path.join(self.home, "dev")))}'
        folder = os.path.join(self.home, 'dev', name)
        os.makedirs(folder)
        git = lambda *argv: subprocess.run(['git', *argv], cwd=folder, env=self.env, check=True, capture_output=True)

        def save(files):
            for path, text in files.items():
                self.write(os.path.join(folder, path), text)
            git('add', '-A')
            git('commit', '-qm', 'x')
        git('init', '-q', '-b', 'main')
        save({'index.html': '<p>Old</p>'} if branch else {'README.md': '# x'})
        git('checkout', '-qb', 'try-<b>1</b>' if branch else 'next')
        save({**APP, 'index.html': APP['index.html'].replace('screen-history', 'screen-<img src=x>')} if branch else {'docs/a.md': 'x'})
        return self.script('scan.py', f'~/dev/{name}')

    def test_the_page_says_which_version_it_shows_and_offers_the_other(self):
        scan = self.scanned()
        words, html = self.structure(self.state_of(scan), "pickPart('screens')")
        self.assertIn('Showing try-&lt;b&gt;1&lt;/b&gt; , checked out in the project folder. It has 1 commit that main does not have.', words)
        self.assertIn('Other versions main', words)
        self.assertIn('Preview change', words)
        self.assertNotIn('<img', html)
        for one in ('App logic', 'Offline and install', 'Notifications', 'Background work', 'Saved data'):
            self.assertIn(one, words)
        words, html = self.structure(self.state_of(scan), "setView('preview'); document.querySelector('[data-version]').click()")
        self.assertIn('Showing main . Explore and Preview change use try-', words)
        self.assertNotIn('App logic', words)
        # What acts on the project acts on the version on show, so it is not offered for another one.
        for one in ('data-act="part"', 'data-wish-for', 'data-ask-form', 'data-view="preview"'):
            self.assertNotIn(one, html)
        words, _ = self.structure(self.state_of(scan), "document.querySelector('[data-version]').click(); document.querySelector('[data-version]').click()")
        self.assertIn('App logic', words)

    def test_an_empty_page_gives_the_reason_and_one_step(self):
        scan = self.scanned(branch=False)
        words = self.look(self.serve(), self.state_of(scan), 'structure')['structure']
        self.assertIn('No branch of this project has app code yet. Ask the chat to build the first version.', words)
        del scan['structure']
        scan['mapVersion']['empty'] = {'why': 'The code on main could not be read.', 'next': 'Refresh the page.'}
        words = self.look(self.serve(), self.state_of(scan), 'structure')['structure']
        self.assertIn('could not be read. Refresh the page.', words)
        self.assertNotIn('Scanning the project', words)

    def test_a_scan_from_before_the_versions_still_draws_its_map(self):
        scan = self.scanned()
        for key in ('mapVersion', 'otherVersions'):
            del scan[key]
        for part in scan['structure']['parts']:
            part.pop('holds', None)
        words = self.look(self.serve(), self.state_of(scan), 'structure')['structure']
        self.assertIn('The version shown is unknown', words)
        self.assertIn('Project readiness', words)


# Only the three tests of the page here: those it is built on run in their own file.
for name in [name for name in dir(test_panel.Panel) if name.startswith('test_')]:
    setattr(Page, name, None)
if not test_panel.CHROME:
    Page = unittest.skip('no Chrome on this computer')(Page)


def load_tests(loader, tests, pattern):
    # Panel comes along with its module and is not run a second time.
    return unittest.TestSuite(loader.loadTestsFromTestCase(one) for one in (Which, Beyond, Page))


if __name__ == '__main__':
    unittest.main()
