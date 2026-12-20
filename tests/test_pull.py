"""What the merge guard reads from GitHub. A stand-in plays GitHub."""
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts')
sys.path.insert(0, SCRIPTS)
sys.dont_write_bytecode = True
import scan  # noqa: E402


class Pull(unittest.TestCase):
    def test_checks_in_one_word(self):
        ok, bad, going = {'conclusion': 'SUCCESS'}, {'state': 'FAILURE'}, {'conclusion': '', 'status': 'IN_PROGRESS'}
        for checks, word in (([], 'none'), (None, 'none'), ([ok], 'passed'), ([ok, going], 'running'), ([ok, bad], 'failed'),
                             ([bad, going], 'failed'), ([{'conclusion': 'SKIPPED'}], 'passed'), ([{'conclusion': 'NEW_WORD'}], 'failed')):
            self.assertEqual(scan.check_word(checks), word, checks)

    def ask(self, answer, *more):
        with tempfile.TemporaryDirectory() as held:
            gh = os.path.join(held, 'gh')
            with open(gh, 'w', encoding='utf-8') as out:
                out.write(f'#!/bin/sh\necho "$@" > "{held}/asked"\n{answer}\n')
            os.chmod(gh, os.stat(gh).st_mode | stat.S_IXUSR)
            done = subprocess.run([sys.executable, '-B', os.path.join(SCRIPTS, 'pull.py'), held, '12', *more], capture_output=True, text=True,
                                  env={**os.environ, 'PATH': held + os.pathsep + os.environ['PATH']})
            with open(os.path.join(held, 'asked'), encoding='utf-8') as asked:
                return json.loads(done.stdout), asked.read()

    def test_reads_one(self):
        pr = json.dumps({'number': 12, 'headRefOid': 'abc', 'state': 'OPEN', 'statusCheckRollup': [{'conclusion': 'SUCCESS'}]})
        found, asked = self.ask(f"echo '{pr}'", 'me/shop')
        self.assertEqual(found, {'ok': True, 'number': 12, 'head': 'abc', 'state': 'OPEN', 'checks': 'passed'})
        self.assertIn('--repo me/shop', asked)

    def test_says_so_when_github_does_not_answer(self):
        self.assertEqual(self.ask('exit 1')[0], {'ok': False})
        self.assertEqual(self.ask('echo not json')[0], {'ok': False})


if __name__ == '__main__':
    unittest.main()
