"""Tiny PM works for any owner, from any folder: no author's name or fixed path in what it ships, the projects folder can be
chosen, and each copy starts with its own data."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(ROOT, 'plugin', 'scripts')
sys.path.insert(0, SCRIPTS)
import scan  # noqa: E402

# What the chats, the helpers and the page read. Tests and docs may tell the story of how it was built.
SHIPPED = ('plugin/hooks', 'plugin/helpers', 'plugin/guides', 'plugin/scripts', 'plugin/types', 'plugin/.claude-plugin', 'panel', 'library')
# The one place that names the author's first folder, so chats from before the marks still reach their page (panel/server.py).
LEGACY = "LIVE = os.path.expanduser('~/dev/vibe-team/panel')"


def shipped():
    listed = subprocess.run(['git', 'ls-files', *SHIPPED], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    for name in listed:
        if name.endswith(('.ts', '.tsx', '.js', '.py', '.md', '.html', '.json')) and os.path.exists(os.path.join(ROOT, name)):
            with open(os.path.join(ROOT, name), encoding='utf-8') as file:
                yield name, file.read()


class Portable(unittest.TestCase):
    def test_nothing_shipped_names_the_author_or_their_computer(self):
        found = []
        for name, text in shipped():
            for number, line in enumerate(text.splitlines(), 1):
                if line.strip() == LEGACY:
                    continue
                if re.search(r'\bRachel\b|/Users/|~/dev/vibe-team|personal-os|link-menu', line, re.I):
                    found.append(f'{name}:{number}: {line.strip()[:120]}')
        self.assertEqual(found, [], '\n'.join(found))

    def test_no_pattern_takes_the_projects_folder_for_dev(self):
        found = [f'{name}: {line.strip()[:120]}' for name, text in shipped() if name.endswith(('.ts', '.tsx', '.js'))
                 for line in text.splitlines() if re.search(r'\\/dev\\/(?!null)', line)]
        self.assertEqual(found, [], '\n'.join(found))

    def run_script(self, name, *argv, env=None):
        done = subprocess.run([sys.executable, '-B', os.path.join(SCRIPTS, name), *argv], capture_output=True, text=True, timeout=60,
                              env={**os.environ, **(env or {})})
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    def test_the_projects_folder_can_be_anywhere(self):
        home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, home)
        code = os.path.join(home, 'code')
        os.makedirs(os.path.join(code, 'shop'))
        subprocess.run(['git', 'init', '-q'], cwd=os.path.join(code, 'shop'), check=True)
        config = os.path.join(home, 'config.json')
        with open(config, 'w', encoding='utf-8') as file:
            json.dump({'projects': '~/code'}, file)
        env = {'HOME': home, 'TINY_PM_CONFIG': config}
        self.assertEqual(self.run_script('projects.py', env=env), ['shop'])
        self.assertEqual(self.run_script('projects.py', '--folder', env=env), '~/code')
        # A chat's folder is a full path; a typed command may have ~.
        self.assertLessEqual({code, os.path.realpath(code), '~/code'}, set(self.run_script('projects.py', '--paths', env=env)['paths']))
        self.assertEqual(self.run_script('projects.py', 'shop', env=env)['path'], os.path.join(code, 'shop'))
        # The chats name a project "~/dev/<folder>": the scan finds it in the chosen folder, and says where it really is.
        found = self.run_script('scan.py', '~/dev/shop', env={**env, 'VIBE_TEAM_HOME': home})
        self.assertEqual(found['path'], os.path.join(code, 'shop'))
        # Without settings, it is ~/dev.
        self.assertEqual(self.run_script('projects.py', '--folder', env={'HOME': home, 'TINY_PM_CONFIG': os.path.join(home, 'none')}), '~/dev')

    def test_an_odd_setting_never_breaks_it(self):
        home = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, home)
        config = os.path.join(home, 'config.json')
        for text, folder in (('{"projects": 5}', '~/dev'), ('{"projects": ["~/code"]}', '~/dev'), ('{"projects": " "}', '~/dev'), ('[]', '~/dev'), ('{', '~/dev'),
                             ('{"projects": "code"}', '~/code'), ('{"projects": "~/code/"}', '~/code'), ('{"projects": "/srv/code"}', '/srv/code')):
            with open(config, 'w', encoding='utf-8') as file:
                file.write(text)
            env = {'HOME': home, 'TINY_PM_CONFIG': config, 'TINY_PM_PROJECTS': ''}
            self.assertEqual(self.run_script('projects.py', '--folder', env=env), folder, text)
        with open(config, 'w', encoding='utf-8') as file:
            file.write('{"links": 5}')
        done = subprocess.run([sys.executable, '-B', '-c', 'import shot'], cwd=SCRIPTS, env={**os.environ, 'TINY_PM_CONFIG': config}, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)

    def test_a_new_copy_starts_with_its_own_library_and_an_empty_record(self):
        copy = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, copy)
        shutil.copytree(os.path.join(ROOT, 'library', 'starter'), os.path.join(copy, 'library', 'starter'))
        subprocess.run([sys.executable, '-B', '-c', 'import home; home.seed()'], cwd=SCRIPTS, env={**os.environ, 'VIBE_TEAM_HOME': copy}, check=True)
        with open(os.path.join(copy, 'library', 'advice-log.md'), encoding='utf-8') as file:
            self.assertNotRegex(file.read(), r'^\| 20', 'a new record has no rows')
        with open(os.path.join(copy, 'library', 'techniques.md'), 'w', encoding='utf-8') as file:
            file.write('mine')
        subprocess.run([sys.executable, '-B', '-c', 'import home; home.seed()'], cwd=SCRIPTS, env={**os.environ, 'VIBE_TEAM_HOME': copy}, check=True)
        with open(os.path.join(copy, 'library', 'techniques.md'), encoding='utf-8') as file:
            self.assertEqual(file.read(), 'mine', 'an owner\'s own library is never overwritten')

    def test_the_owners_data_is_not_in_git(self):
        ignored = subprocess.run(['git', 'check-ignore', 'library/techniques.md', 'library/advice-log.md', 'panel/reviews.json', 'panel/state.json'],
                                 cwd=ROOT, capture_output=True, text=True).stdout.split()
        self.assertEqual(len(ignored), 4, ignored)

    def test_a_task_that_needs_the_owner_is_known_by_any_of_their_names(self):
        owner = {'you', 'me', 'owner', 'the owner', 'alex', 'akim'}
        for needs in ('you', 'Alex', '@akim', 'Alex Kim, to choose a name', 'me (a decision)', 'akim to choose'):
            self.assertTrue(scan.is_owner(needs, owner), needs)
        for needs in ('', 'Sam', 'a designer', 'nobody', 'alexandra'):
            self.assertFalse(scan.is_owner(needs, owner), needs)


if __name__ == '__main__':
    unittest.main()
