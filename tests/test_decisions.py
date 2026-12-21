"""Does the page know where a project's decision log is? Made-up git projects in throwaway folders."""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts'))
sys.dont_write_bytecode = True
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


    def test_each_line_keeps_its_date_what_why_and_what_was_rejected(self):
        self.write('# Log\n\n- 2026-12-01 · Use cards · easier to scan · not: a table\n- not a decision line\n- 2026-12-09 · Dark mode later · reason not given\n')
        self.git('add', '-A')
        self.git('commit', '-qm', 'log')
        self.assertEqual(scan.decisions(self.at, 'main', False)['entries'], [
            {'date': '2026-12-09', 'what': 'Dark mode later', 'why': 'reason not given', 'not': ''},
            {'date': '2026-12-01', 'what': 'Use cards', 'why': 'easier to scan', 'not': 'a table'},
        ])


if __name__ == '__main__':
    unittest.main()
