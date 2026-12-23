"""Runs one command and hands back (exit code, what it printed). A command that is missing or too slow is (1, '')."""
import subprocess
from functools import lru_cache


def run(argv, cwd, timeout=25):
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return done.returncode, done.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return 1, ''


@lru_cache(maxsize=None)
def _once(argv, cwd):
    return run(argv, cwd)


def once(argv, cwd):
    """The same, asked one time in each scan: what GitHub says does not differ from one branch to the next."""
    return _once(tuple(argv), cwd)
