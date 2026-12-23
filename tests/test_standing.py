"""Whether a test result still counts, seen through a real Git history: a branch, a merge, a squash, other work, and a branch that is gone."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, 'plugin', 'scripts', 'standing.py')


class Standing(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home)
        self.shop = os.path.join(self.home, 'shop')
        os.makedirs(self.shop)
        self.git('init', '-q', '-b', 'main')
        self.write('src/cart.js', 'one')
        self.write('src/menu.js', 'one')
        self.commit()

    def git(self, *args, at=None):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', *args], cwd=at or self.shop, check=True, capture_output=True, text=True).stdout.strip()

    def write(self, path, text, at=None):
        path = os.path.join(at or self.shop, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as file:
            file.write(text)

    def commit(self, at=None):
        self.git('add', '-A', at=at)
        self.git('commit', '-qm', 'x', at=at)

    def ask(self, **asked):
        done = subprocess.run([sys.executable, '-B', SCRIPT, self.shop, json.dumps(asked)], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    def mark_of(self, *paths, **more):
        return self.ask(take=[{'id': 'buys', 'paths': list(paths)}], **more)['marks']['buys']

    def now(self, mark):
        return self.ask(check=[{'id': 'buys', 'mark': mark}])['evidence'].get('buys')

    def test_a_result_holds_through_the_merge_and_other_work_and_ends_when_its_file_changes(self):
        self.git('checkout', '-qb', 'cart')
        self.write('src/cart.js', 'two')
        # Tested before it was committed: the content counts, not the commit. Nothing is written into the project.
        before = self.git('count-objects', '-v') + self.git('status', '--porcelain')
        mark = self.mark_of('src/cart.js')
        self.assertEqual(self.git('count-objects', '-v') + self.git('status', '--porcelain'), before)
        self.assertEqual(self.now(mark), {'isSame': True, 'changed': []})
        self.commit()
        self.write('src/menu.js', 'two')
        self.commit()
        self.assertTrue(self.now(mark)['isSame'])
        # Squashed into main, and the branch is gone: main holds what was tested.
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--squash', 'cart')
        self.commit()
        self.git('branch', '-qD', 'cart')
        self.assertTrue(self.now(mark)['isSame'])
        self.write('src/cart.js', 'three')
        self.commit()
        self.assertEqual(self.now(mark), {'isSame': False, 'changed': ['src/cart.js']})

    def test_main_that_moved_on_counts_more_than_a_branch_left_as_it_was(self):
        self.git('checkout', '-qb', 'cart')
        self.write('src/cart.js', 'two')
        self.commit()
        mark = self.mark_of('src')
        self.git('checkout', '-q', 'main')
        self.assertTrue(self.now(mark)['isSame'])
        self.write('src/cart.js', 'other')
        self.commit()
        self.assertEqual(self.now(mark), {'isSame': False, 'changed': ['src']})

    def test_a_branch_that_is_gone_unmerged_takes_its_result_with_it(self):
        self.git('checkout', '-qb', 'cart')
        self.write('src/cart.js', 'two')
        self.commit()
        mark = self.mark_of('src/cart.js')
        self.git('checkout', '-q', 'main')
        self.git('branch', '-qD', 'cart')
        self.assertEqual(self.now(mark), {'isSame': False, 'changed': [], 'isGone': True})

    def test_a_folder_of_the_project_is_read_where_the_test_ran_and_live_means_main(self):
        aside = os.path.join(self.home, 'aside')
        self.git('worktree', 'add', '-q', '-b', 'cart', aside)
        self.write('src/cart.js', 'two', at=aside)
        self.assertEqual(self.mark_of('src/cart.js', folder=aside)['branch'], 'cart')
        self.assertTrue(self.now(self.mark_of('src/cart.js', folder=aside))['isSame'])
        live = self.mark_of('src/cart.js', folder=aside, place='live')
        self.assertEqual((live['branch'], live['files']), ('main', live['main']))
        # A folder that is another project says nothing about this one.
        self.assertEqual(self.mark_of('src/cart.js', folder=self.home)['branch'], 'main')

    def test_without_files_any_product_file_counts_and_words_do_not(self):
        mark = self.mark_of()
        self.write('README.md', 'words')
        self.write('tests/cart.test.js', 'check')
        self.commit()
        self.assertTrue(self.now(mark)['isSame'])
        self.write('src/new.js', 'one')
        self.commit()
        self.assertEqual(self.now(mark), {'isSame': False, 'changed': []})

    def test_what_cannot_be_known_is_left_out(self):
        self.assertEqual(self.ask(take=[{'id': 'buys', 'paths': ['src/missing.js']}])['marks'], {})
        bare = os.path.join(self.home, 'bare')
        os.makedirs(bare)
        self.shop = bare
        self.assertEqual(self.ask(take=[{'id': 'buys', 'paths': ['a.js']}], check=[{'id': 'old', 'mark': {'branch': 'main', 'files': {'a.js': 'x'}, 'main': {}}}]), {'marks': {}, 'evidence': {}, 'since': {}, 'there': []})

    def test_a_planned_file_has_the_date_it_first_came_in(self):
        self.write('src/trips/list.js', 'one')
        self.git('add', '-A')
        self.git('commit', '-qm', 'x', '--date', '2025-01-02T00:00:00Z')
        self.write('src/trips/more.js', 'one')
        self.commit()
        self.write('src/new.js', 'one')
        since = self.ask(plan=['src/trips', 'src/new.js', 'src/never.js'], shown={'place': 'folder', 'name': 'main', 'folder': self.shop})['since']
        self.assertEqual(since['src/trips'], 1735776000)
        self.assertNotIn('src/never.js', since)
        if hasattr(os.stat(self.shop), 'st_birthtime'):
            self.assertAlmostEqual(since['src/new.js'], time.time(), delta=60)

    def test_planned_files_are_looked_for_in_the_version_on_the_map(self):
        self.git('checkout', '-qb', 'trips')
        self.write('src/trips/list.js', 'one')
        self.commit()
        self.git('checkout', '-q', 'main')
        plan = ['src/trips', 'src/cart.js', '../secret', '/etc/hosts']
        self.assertEqual(self.ask(plan=plan, shown={'place': 'main', 'name': 'main'})['there'], ['src/cart.js'])
        self.assertEqual(self.ask(plan=plan, shown={'place': 'branch', 'name': 'trips'})['there'], ['src/trips', 'src/cart.js'])
        self.assertEqual(self.ask(plan=plan, shown={'place': 'folder', 'name': 'main', 'folder': self.shop})['there'], ['src/cart.js'])


if __name__ == '__main__':
    unittest.main()
