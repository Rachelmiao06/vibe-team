"""The browser of the AI testers leaves no Chrome behind. 88 of them once kept running for a day: only SIGTERM was cleaned up after."""
import contextlib
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

from test_panel import CHROME

SERVER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'workflow', 'browser-server.mjs')


def chromes(folder):
    listed = subprocess.run(['ps', '-Ao', 'pid=,command='], capture_output=True, text=True).stdout
    return [int(pid) for pid, command in re.findall(r'^\s*(\d+)\s+(.*)$', listed, re.M) if f'--user-data-dir={folder}' in command]


@unittest.skipUnless(CHROME and shutil.which('node'), 'no Chrome or no Node on this computer')
class TestBrowser(unittest.TestCase):
    def ends(self, how):
        """Works first, then is stopped in one way: (what the page said, the Chromes that are left)."""
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            work = subprocess.Popen(['node', '--no-warnings', SERVER], env={**os.environ, 'TMPDIR': folder, 'CHROME': CHROME}, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            try:
                def ask(name, **given):
                    work.stdin.write(json.dumps({'id': 1, 'method': 'tools/call', 'params': {'name': name, 'arguments': given}}) + '\n')
                    work.stdin.flush()
                    return json.loads(work.stdout.readline())['result']['content'][0]['text']
                ask('tabs_create')
                said = ask('javascript_tool', tabId='tab-1', text='6 * 7')
                self.assertTrue(chromes(folder), 'the check itself sees a running one')
                work.stdin.close() if how == 'close' else work.send_signal(how)
                until = time.monotonic() + 15
                while chromes(folder) and time.monotonic() < until:
                    time.sleep(.2)
                return said, chromes(folder)
            finally:
                work.kill()
                work.wait()
                work.stdout.close()
                with contextlib.suppress(OSError):
                    work.stdin.close()
                for pid in chromes(folder):
                    os.kill(pid, signal.SIGKILL)

    def test_no_chrome_is_left_however_it_is_stopped(self):
        ways = ['close', signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGKILL]
        with ThreadPoolExecutor(3) as pool:
            for how, (said, left) in zip(ways, pool.map(self.ends, ways)):
                with self.subTest(how=str(how)):
                    self.assertEqual(said, '42')
                    self.assertEqual(left, [])


if __name__ == '__main__':
    unittest.main()
