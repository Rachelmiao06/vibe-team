"""Runs one command and hands back (exit code, what it printed). A command that is missing or too slow is (1, '')."""
import subprocess


def run(argv, cwd, timeout=25):
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return done.returncode, done.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return 1, ''
