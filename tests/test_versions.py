"""What the Git part is told about versions: can one be undone, which one is live, what is not saved. Made-up projects in throwaway folders."""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import scan  # noqa: E402


class Versions(unittest.TestCase):
    def setUp(self):
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.at = os.path.join(held.name, 'shop')
        os.makedirs(self.at)
        self.git('init', '-q', '-b', 'main')

    def git(self, *argv):
        done = subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=self.at, check=True, capture_output=True, text=True)
        return done.stdout.strip()

    def save(self, name, text, message):
        with open(os.path.join(self.at, name), 'w', encoding='utf-8') as out:
            out.write(text)
        self.git('add', '-A')
        self.git('commit', '-qm', message)
        return self.git('rev-parse', 'HEAD')

    def test_what_undoing_each_version_would_do(self):
        self.save('page', 'one', 'Start')
        self.save('cart', 'cart', 'Add the cart (#4)')
        self.save('page', 'two', 'Change the page (#5)')
        self.save('page', 'three', 'Change it again (#6)')
        self.save('banner', 'sale', 'Add a banner (#7)')
        self.git('rm', '-q', 'banner')
        self.git('commit', '-qm', 'Take the banner away (#8)')
        points = {point['title']: point for point in scan.points_of(self.at, 'main')}
        self.assertEqual({title: point['undo'] for title, point in points.items()},
                         {'Take the banner away': 'clean', 'Add a banner': 'gone', 'Change it again': 'clean', 'Change the page': 'clash', 'Add the cart': 'clean', 'Start': 'first'})
        self.assertEqual(points['Change the page']['laterSame'], ['#6'])
        # What main would differ in is read from the trial revert, and only when there is one.
        self.assertEqual(points['Add the cart']['effect'], {'deleted': ['cart'], 'back': [], 'edited': [], 'plus': 0, 'minus': 1})
        self.assertEqual(points['Take the banner away']['effect']['back'], ['banner'])
        self.assertEqual(points['Change it again']['effect']['edited'], ['page'])
        self.assertIsNone(points['Change the page']['effect'])
        self.assertEqual((points['Add the cart']['pr'], points['Add the cart']['fileCount']), (4, 1))

    def test_a_merge_is_one_version_with_the_title_of_its_pull_request(self):
        self.save('page', 'one', 'Start')
        self.git('checkout', '-qb', 'cart')
        self.save('cart', 'a', 'first step')
        self.save('cart', 'b', 'second step')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--no-ff', 'cart', '-m', 'Merge pull request #4 from someone/cart', '-m', 'Add the cart')
        newest, start = scan.points_of(self.at, 'main')
        self.assertEqual((newest['title'], newest['pr'], newest['branch'], newest['undo'], newest['fileCount']), ('Add the cart', 4, 'cart', 'clean', 1))
        self.assertTrue(start['isCommit'])

    def test_looking_leaves_no_branch_file_or_history_behind(self):
        self.save('page', 'one', 'Start')
        self.save('page', 'two', 'Change')
        look = lambda: (self.git('status', '--porcelain'), self.git('for-each-ref'), self.git('log', '--all', '--format=%H'))
        before = look()
        scan.points_of(self.at, 'main')
        self.assertEqual(look(), before)

    def test_the_live_version_is_the_newest_one_that_went_online(self):
        first, second, third = (self.save('page', text, text) for text in ('one', 'two', 'three'))
        online = lambda said: scan.online_of(self.at, 'main', said)
        self.assertEqual(online(f'{third} SUCCESS'), {'sha': third, 'behind': 0, 'newest': 'online'})
        self.assertEqual(online(f'{third} FAILURE\n{second} SUCCESS'), {'sha': second, 'behind': 1, 'newest': 'failed'})
        self.assertEqual(online(f'{third} PENDING\n{first} SUCCESS'), {'sha': first, 'behind': 2, 'newest': 'going'})
        # One site of two went online: not the version visitors see everywhere.
        self.assertEqual(online(f'{third} SUCCESS,FAILURE\n{second} SUCCESS')['sha'], second)
        self.assertIsNone(online(''))

    def test_unsaved_work_is_found_in_every_folder(self):
        self.save('page', 'one', 'Start')
        self.assertEqual(scan.unsaved_of(self.at), [])
        self.git('worktree', 'add', '-q', '-b', 'cart', os.path.join(os.path.dirname(self.at), 'cart-work'))
        with open(os.path.join(os.path.dirname(self.at), 'cart-work', 'new'), 'w') as out:
            out.write('x')
        self.assertEqual(scan.unsaved_of(self.at), [{'folder': 'cart-work', 'files': 1}])
        # A folder git cannot read is not a folder with nothing in it.
        os.remove(os.path.join(os.path.dirname(self.at), 'cart-work', '.git'))
        self.assertEqual(scan.unsaved_of(self.at), [{'folder': 'cart-work', 'files': None}])

    def test_a_conflict_nobody_can_work_out_is_unknown(self):
        self.save('page', 'one', 'Start')
        self.assertEqual(scan.conflict_of(self.at, {'mergeable': 'UNKNOWN', 'headRefName': 'not-here'}), 'unknown')
        self.assertEqual(scan.conflict_of(self.at, {'mergeable': 'MERGEABLE', 'headRefName': 'x'}), 'no')
        # Somebody else's branch called main is not this project's main.
        self.git('update-ref', 'refs/remotes/origin/main', 'main')
        self.assertEqual(scan.conflict_of(self.at, {'mergeable': 'UNKNOWN', 'headRefName': 'main'}), 'no')
        self.assertEqual(scan.conflict_of(self.at, {'mergeable': 'UNKNOWN', 'headRefName': 'main', 'isCrossRepository': True}), 'unknown')
        self.assertEqual(scan.clash_of(self.at, {'branch': 'main', 'isFork': True}, {'branch': 'main'}), ('unknown', []))

    def test_a_change_names_its_task_the_way_github_reads_it(self):
        for body, task in (('Closes #4', 4), ('This fixes: #12.', 12), ('see #4', None), ('Closes #4, closes #5', None), (None, None), ('prefixes #4', None), ('Say `Closes #4` in it', None), ('```\nCloses #4\n```\nCloses #5', 5)):
            self.assertEqual(scan.task_of(body), task, body)

    def test_a_description_is_read_as_lists_of_what_changed_and_what_is_left(self):
        body = '''One line about it.

## Checked
- All tests pass on two computers.

## What is new
- **A cart.** It keeps what was added, even after a reload.
- Short [link](https://x.y) line
  - an inner line

Before merging:
- Pick a name for the shop.
'''
        self.assertEqual(scan.points_in(body), (['A cart. It keeps what was added, even after a reload.', 'Short link line'], ['Pick a name for the shop.']))
        self.assertEqual(scan.points_in('## Checked\n- All tests pass.'), ([], []))
        self.assertEqual(scan.points_in(None), ([], []))
        # A line that only leads into a list says nothing by itself.
        self.assertEqual((scan.about_of('Work on two things:\n- The cart keeps its items\n- A new page'), scan.points_in('Work on two things:\n- The cart keeps its items\n- A new page')[0]), ('', ['The cart keeps its items', 'A new page']))
        self.assertEqual(scan.points_in('Before merging:\n- Pick a name for it'), ([], ['Pick a name for it']))
        self.assertEqual(scan.points_in('Before merging:\n- [x] Restart it\n- [ ] Pick a name for it'), ([], ['Pick a name for it']))
        self.assertEqual(scan.points_in('- fix a\n- fix b'), (['fix a', 'fix b'], []))

    def test_two_open_changes_conflict_only_on_the_same_lines(self):
        self.save('page', 'one\n', 'Start')
        for name, file, text in (('red', 'page', 'red\n'), ('blue', 'page', 'blue\n'), ('cart', 'cart', 'x\n')):
            self.git('checkout', '-qb', name, 'main')
            if file == 'page':
                self.save('说明.md', text, 'Notes')
            self.save(file, text, name)
            self.git('update-ref', f'refs/remotes/origin/{name}', name)
        clash = lambda one, other: scan.clash_of(self.at, {'branch': one}, {'branch': other})
        self.assertEqual((clash('red', 'blue'), clash('red', 'cart'), clash('red', 'gone')), (('yes', ['page', '说明.md']), ('no', []), ('unknown', [])))


    def held(self, head, into='main'):
        self.git('update-ref', 'refs/remotes/origin/main', 'main')
        return scan.in_main(self.at, 'origin/main', head, into)

    def went_in(self, *, dropped=False):
        """A change of the file "cart" that went into main through #32."""
        self.save('page', 'one\n', 'Start')
        self.git('checkout', '-qb', 'cart')
        head = self.save('cart', 'cart\n', 'Cart')
        self.git('checkout', '-qb', 'combined')
        self.save('extra', 'x\n', 'More')
        if dropped:
            self.git('rm', '-q', 'cart')
            self.git('commit', '-qm', 'Resolve conflicts')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--no-ff', 'combined', '-m', 'Merge pull request #32 from r/combined')
        return head

    def test_work_that_main_took_back_or_left_out_is_not_called_integrated(self):
        head = self.went_in()
        self.assertEqual(self.held(head)['how'], 'commits')
        self.git('revert', '-m', '1', '--no-edit', 'HEAD')
        self.assertEqual(self.held(head), {'how': 'gone', 'by': 32})
        # Edited after the revert, the file is not as it was before: the message of the revert still tells.
        self.save('cart', 'another cart\n', 'New cart')
        self.assertEqual(self.held(head)['how'], 'gone')

    def test_a_revert_that_was_reverted_counts_for_nothing(self):
        head = self.went_in()
        for _ in 'ab':
            self.git('revert', *(['-m', '1'] if _ == 'a' else []), '--no-edit', 'HEAD')
        self.assertEqual(self.held(head)['how'], 'commits')

    def test_work_left_out_while_conflicts_were_resolved_is_not_called_integrated(self):
        self.assertEqual(self.held(self.went_in(dropped=True)), {'how': 'gone', 'by': 32})

    def test_work_left_out_stays_left_out_when_its_file_is_edited_later(self):
        text = [f'line {n}\n' for n in range(20)]
        self.save('app', ''.join(text), 'Start')
        self.git('checkout', '-qb', 'tests')
        head = self.save('app', ''.join(['feature\n', *text]), 'Feature')
        self.git('checkout', '-qb', 'combined')
        self.save('extra', 'x\n', 'More')
        self.save('app', ''.join(text), 'Resolve conflicts')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--no-ff', 'combined', '-m', 'Merge pull request #32 from r/combined')
        self.assertEqual(self.held(head)['how'], 'gone')
        self.save('app', ''.join([*text, 'later\n']), 'Another line')
        self.assertEqual(self.held(head)['how'], 'gone')
        # Put back as it was asked for, nothing is missing.
        self.save('app', ''.join(['feature\n', *text]), 'Put it back')
        self.assertEqual(self.held(head)['how'], 'commits')

    def test_a_revert_inside_the_combined_branch_is_seen(self):
        text = [f'line {n}\n' for n in range(20)]
        self.save('app', ''.join(text), 'Start')
        self.git('checkout', '-qb', 'tests')
        head = self.save('app', ''.join(['feature\n', *text]), 'Feature')
        self.git('checkout', '-qb', 'combined', 'main')
        self.git('merge', '-q', '--no-ff', 'tests', '-m', 'Merge tests')
        self.git('revert', '-m', '1', '--no-edit', 'HEAD')
        self.save('app', ''.join([*text, 'other\n']), 'Another change of the same file')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--no-ff', 'combined', '-m', 'Merge pull request #32 from r/combined')
        self.assertEqual(self.held(head)['how'], 'gone')

    def test_work_that_pull_requests_took_out_and_put_back_is_in_main(self):
        head = self.went_in()
        for number, name in ((40, 'out'), (41, 'back')):
            self.git('checkout', '-qb', name, 'main')
            self.git('revert', '-m', '1', '--no-edit', 'main')
            self.git('checkout', '-q', 'main')
            self.git('merge', '-q', '--no-ff', name, '-m', f'Merge pull request #{number} from r/{name}')
            self.assertEqual(self.held(head)['how'], 'gone' if number == 40 else 'commits')

    def test_only_the_main_branch_and_a_merged_target_count(self):
        head = self.went_in()
        # Compared with whatever is checked out, everything would be merged.
        self.held(head)
        self.assertIsNone(scan.in_main(self.at, 'HEAD', head))
        self.git('update-ref', 'refs/remotes/origin/base', 'combined')
        self.git('update-ref', 'refs/remotes/origin/production', 'combined')
        self.git('update-ref', 'refs/remotes/origin/follows', 'main~1')
        self.git('checkout', '-qb', 'v1')
        self.git('update-ref', 'refs/remotes/origin/v1', self.save('fix', 'x', 'Only in v1'))
        self.assertEqual([bool(self.held(head, one)) for one in ('main', 'base', 'production', 'follows', 'v1', 'unknown')], [True, True, False, False, False, False])
        # A release: main itself, on its way to another branch.
        self.assertIsNone(self.held(self.git('rev-parse', 'main'), 'base'))

    def test_a_pull_request_without_a_change_is_only_begun(self):
        self.save('page', 'one\n', 'Start')
        self.git('checkout', '-qb', 'begun')
        self.git('commit', '-q', '--allow-empty', '-m', 'Begin')
        self.assertIsNone(self.held(self.git('rev-parse', 'HEAD')))

    def test_commits_pushed_straight_to_main_name_no_other_pull_request(self):
        self.save('page', 'one\n', 'Start')
        self.git('checkout', '-qb', 'cart')
        head = self.save('cart', 'cart\n', 'Cart')
        self.git('checkout', '-q', 'main')
        self.git('merge', '-q', '--ff-only', 'cart')
        self.save('page', 'two\n', 'Unrelated (#45)')
        self.assertIsNone(self.held(head))

    def test_a_pull_request_that_went_in_with_another_is_known_to_be_in_main(self):
        # What happened on 21 December: #28 and #29 were built on another branch and went into main together, through #32.
        # GitHub kept both open, and the page asked for a review of each and a comparison of the two.
        self.save('page', 'one\n', 'Start')
        self.git('checkout', '-qb', 'base')
        self.save('style', 'plain\n', 'Shared style')
        heads = {}
        for name in ('now', 'tests', 'later'):
            self.git('checkout', '-qb', name, 'base')
            heads[name] = self.save('style', f'{name}\n', f'Redesign {name}')
        self.git('checkout', '-qb', 'combined', 'now')
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', 'merge', '-q', 'tests'], cwd=self.at, capture_output=True)
        self.save('style', 'now and tests\n', 'Both redesigns, conflict resolved')
        held = lambda name: self.held(heads[name])
        self.assertEqual([held(name) for name in heads], [None, None, None])
        self.git('checkout', '-q', 'main')
        self.save('other', 'x', 'Something else (#31)')
        self.git('merge', '-q', '--no-ff', 'combined', '-m', 'Merge pull request #32 from r/combined')
        self.save('page', 'two\n', 'Later work (#33)')
        self.save('style', 'changed since\n', 'Later still (#34)')
        self.assertEqual([held('now'), held('tests')], [{'how': 'commits', 'by': 32}] * 2)
        self.assertIsNone(held('later'))
        # One more commit on it, and there is something to merge again.
        self.git('checkout', '-q', 'now')
        self.assertIsNone(self.held(self.save('extra', 'new', 'One more thing')))

    def test_a_squashed_pull_request_is_in_main_by_its_content(self):
        self.save('page', 'one\n', 'Start')
        self.git('checkout', '-qb', 'cart')
        self.save('cart', 'a\n', 'Cart')
        head = self.save('cart', 'a\nb\n', 'Cart total')
        self.git('checkout', '-q', 'main')
        self.assertIsNone(self.held(head))
        self.save('cart', 'a\nb\n', 'Shop (#7)')
        self.assertEqual(self.held(head), {'how': 'content', 'by': None})
        # A commit that is not on this Mac, or none at all, is never called integrated.
        self.assertEqual([self.held(one) for one in ('f' * 40, '', None)], [None] * 3)


if __name__ == '__main__':
    unittest.main()
