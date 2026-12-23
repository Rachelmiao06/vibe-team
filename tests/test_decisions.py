"""Does the page know where a project's decision log is? Made-up git projects in throwaway folders."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import lessons  # noqa: E402
import scan  # noqa: E402

LOG = '# Decisions\nOne line each.\n\n- 2026-12-06 · White · cream looked dirty.\n- 2026-12-07 · No accounts · a login lost buyers.\n'


class Decisions(unittest.TestCase):
    def setUp(self):
        self.held = tempfile.TemporaryDirectory()
        self.at = self.held.name
        self.git('init', '-q', '-b', 'main')
        self.git('commit', '-q', '--allow-empty', '-m', 'start')

    def tearDown(self):
        self.held.cleanup()

    def git(self, *argv):
        subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=self.at, check=True, capture_output=True)

    def write(self, text):
        os.makedirs(os.path.join(self.at, 'docs'), exist_ok=True)
        with open(os.path.join(self.at, 'docs', 'DECISIONS.md'), 'w', encoding='utf-8') as out:
            out.write(text)

    def save(self):
        self.write(LOG)
        self.git('add', '-A')
        self.git('commit', '-qm', 'log')

    def test_no_log(self):
        self.assertIsNone(scan.decisions(self.at, 'main', False))

    def test_counts_the_lines_and_links_to_github(self):
        self.save()
        for origin in ('https://github.com/someone/my.shop.git', 'git@github.com:someone/my.shop.git', 'https://github.com/someone/my.shop'):
            self.git('remote', 'add', 'origin', origin)
            found = scan.decisions(self.at, 'main', True)
            self.assertEqual({key: found[key] for key in ('count', 'path', 'url')},
                             {'count': 2, 'path': 'docs/DECISIONS.md', 'url': 'https://github.com/someone/my.shop/blob/main/docs/DECISIONS.md'})
            self.git('remote', 'remove', 'origin')

    def test_no_link_when_it_is_only_on_the_laptop(self):
        self.save()
        self.assertEqual(scan.decisions(self.at, 'main', False)['url'], '')

    def test_a_line_not_saved_to_main_is_not_counted(self):
        self.save()
        self.write(LOG + '- 2026-12-08 · Draft · not merged.\n')
        self.assertEqual(scan.decisions(self.at, 'main', False)['count'], 2)

    def entries(self, text):
        self.write(text)
        self.git('add', '-A')
        self.git('commit', '-qm', 'log')
        return scan.decisions(self.at, 'main', False)['entries']

    def test_an_old_line_keeps_its_date_what_why_and_what_was_rejected(self):
        dark, cards = self.entries('# Log\n\n- 2026-12-01 · Use cards · easier to scan · not: a table\n- not a decision line\n- 2026-12-09 · Dark mode later · reason not given\n')
        self.assertEqual({key: cards[key] for key in ('date', 'title', 'isCut', 'what', 'why', 'not')},
                         {'date': '2026-12-01', 'title': 'Use cards', 'isCut': False, 'what': 'Use cards', 'why': 'easier to scan', 'not': ['a table']})
        # What was not recorded is empty, never filled in.
        self.assertEqual({key: dark[key] for key in ('title', 'why', 'not', 'scope', 'source', 'replaces', 'status', 'isKey', 'original')},
                         {'title': 'Dark mode later', 'why': '', 'not': [], 'scope': '', 'source': '', 'replaces': '', 'status': '', 'isKey': False, 'original': ''})

    def test_an_entry_with_separate_fields_is_read_field_by_field(self):
        found, = self.entries('- 2026-12-20 · Send reports through Boston 311\n  - Decision: The report button opens the 311 form,\n    with the text filled in.\n  - Why: They reach the right people.\n'
                              '  - Not: Our own form (more upkeep)\n  - Not: A plain link\n  - Scope: Reporting\n  - Source: pull request #27\n  - Key: yes\n  - Replaces: 2026-11-21 · Build our own\n')
        self.assertEqual(found, {'date': '2026-12-20', 'title': 'Send reports through Boston 311', 'isCut': False, 'what': 'The report button opens the 311 form, with the text filled in.',
                                 'why': 'They reach the right people.', 'not': ['Our own form (more upkeep)', 'A plain link'], 'scope': 'Reporting', 'source': 'pull request #27',
                                 'replaces': '2026-11-21 · Build our own', 'status': '', 'details': '', 'isKey': True, 'original': ''})

    def test_a_long_old_line_gets_a_short_title_and_loses_no_word(self):
        long = ('Report\'s main action now opens the category\'s own form on 311.boston.gov (`src/report/open.ts`), with the description filled in through the link, '
                'because the description box is the only thing a link can fill')
        found, = self.entries(f'- 2026-11-22 · {long} · Two buttons confused people\n')
        self.assertTrue(found['isCut'])
        self.assertLessEqual(len(found['title']), 71)
        self.assertNotIn('open.ts', found['title'])
        self.assertEqual(found['what'], long)

    def test_an_approved_title_keeps_the_original_text_and_its_reason(self):
        found, = self.entries('- 2026-11-22 · Open the city form\n  - Scope: Reporting\n  - Original: The report now opens the form of the city · Two buttons confused people · not: a copy button\n')
        self.assertEqual((found['title'], found['isCut'], found['why'], found['not']), ('Open the city form', False, 'Two buttons confused people', ['a copy button']))
        self.assertIn('The report now opens the form of the city', found['original'])

    def test_technical_details_stay_apart(self):
        found, = self.entries('- 2026-11-22 · Open the city form\n  - Decision: The button opens the form.\n  - Details: `open.ts` builds the link\n')
        self.assertEqual((found['what'], found['details']), ('The button opens the form.', '`open.ts` builds the link'))

    def test_a_saved_lesson_leaves_every_other_row(self):
        file = os.path.join(self.at, 'lessons.json')
        one, two = {'title': 'One', 'change': 'x'}, {'title': 'Two', 'change': 'y'}
        lessons.add('shop', one, file)
        lessons.add('blog', one, file)
        lessons.add('shop', two, file)
        lessons.add('shop', two, file)
        with open(file, encoding='utf-8') as held:
            self.assertEqual(json.load(held), {'shop': [two, one], 'blog': [one]})
        with self.assertRaises(ValueError):
            lessons.add('shop', {'title': 'No advice'}, file)
        # A file that cannot be read is never written over.
        with open(file, 'w', encoding='utf-8') as out:
            out.write('{broken')
        with self.assertRaises(ValueError):
            lessons.add('shop', one, file)
        with open(file, encoding='utf-8') as held:
            self.assertEqual(held.read(), '{broken')

    def test_of_one_day_the_last_line_is_the_newest(self):
        self.assertEqual([one['title'] for one in self.entries('- 2026-12-01 · First\n- 2026-12-02 · Second\n- 2026-12-02 · Third\n')], ['Third', 'Second', 'First'])


class GitThatRefuses(unittest.TestCase):
    """After an update of Xcode git ran nowhere, and every project was called "not a git project"."""

    def test_a_git_that_does_not_run_is_not_a_project_without_git(self):
        with tempfile.TemporaryDirectory() as at:
            for folder in ('bin', 'shop/.git', 'notes'):
                os.makedirs(os.path.join(at, folder))
            with open(os.path.join(at, 'bin', 'git'), 'w') as file:
                file.write('#!/bin/sh\necho "You have not agreed to the license." >&2\nexit 69\n')
            os.chmod(os.path.join(at, 'bin', 'git'), 0o755)
            env = {**os.environ, 'PATH': f"{at}/bin:{os.environ['PATH']}"}
            scripts = os.path.dirname(os.path.abspath(scan.__file__))
            read = lambda name: json.loads(subprocess.run([sys.executable, '-B', os.path.join(scripts, 'scan.py'), os.path.join(at, name)], env=env, capture_output=True, text=True).stdout)['problems'][0]
            self.assertIn('git does not run on this Mac', read('shop'))
            self.assertIn('You have not agreed to the license.', read('shop'))
            self.assertEqual(read('notes'), 'that folder is not a git project')

if __name__ == '__main__':
    unittest.main()
