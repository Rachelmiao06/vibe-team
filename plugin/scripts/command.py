"""Runs one command and hands back (exit code, what it printed). A command that is missing or too slow is (1, '')."""
import os
import subprocess
from functools import lru_cache


def run(argv, cwd, timeout=25):
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return done.returncode, done.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return 1, ''


def why_no_git(folder):
    """Why git answers nothing in this folder. Only a folder without .git is no project: git itself can also refuse, as after an update of Xcode."""
    if not os.path.exists(os.path.join(folder, '.git')):
        return 'that folder is not a git project'
    try:
        done = subprocess.run(['git', 'rev-parse', '--git-dir'], cwd=folder, capture_output=True, text=True, timeout=10)
        said = (done.stderr.strip().splitlines() or ['no reason given'])[0][:200]
    except (OSError, subprocess.TimeoutExpired):
        said = 'it could not be started'
    return f'git does not run on this Mac, so the project could not be read. Nothing in it changed. Git says: {said}'


@lru_cache(maxsize=None)
def _once(argv, cwd):
    return run(argv, cwd)


def once(argv, cwd):
    """The same, asked one time in each scan: what GitHub says does not differ from one branch to the next."""
    return _once(tuple(argv), cwd)
