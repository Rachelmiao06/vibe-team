"""The files of a project that changed since a moment. An agent also writes files through commands, and those leave no edit to see.

Run:  python3 changed.py <since, in milliseconds> <until> <folder> [<folder> ...]
Prints {"files": [absolute paths], "isAll": bool}. Reads names and times only, never what a file holds.
"""
import json
import os
import sys
import time

from home import projects

# What tools make for themselves, and copies of the project, which are read by their own name.
SKIP = {'node_modules', '__pycache__', 'venv', 'dist', 'build', 'out', 'coverage', 'target', 'worktrees'}
MOST_FILES = 40
MOST_SEEN = 40_000
MOST_S = 2.0


def changed(folder, since, until, found, limit):
    """Adds the files under one folder. False when it stopped before the end."""
    waiting = [folder]
    while waiting:
        try:
            with os.scandir(waiting.pop()) as rows:
                for row in rows:
                    limit['seen'] += 1
                    if limit['seen'] > MOST_SEEN or time.monotonic() > limit['end'] or len(found) >= MOST_FILES:
                        return False
                    # A hidden folder holds settings and Git's own records.
                    if row.is_symlink() or row.name.startswith('.'):
                        continue
                    if row.is_dir(follow_symlinks=False):
                        if row.name not in SKIP:
                            waiting.append(row.path)
                    elif since <= row.stat(follow_symlinks=False).st_mtime * 1000 <= until:
                        found.append(row.path)
        except OSError:
            continue
    return True


def main():
    since, until = float(sys.argv[1]), float(sys.argv[2])
    root = os.path.realpath(projects())
    found, is_all, limit = [], True, {'seen': 0, 'end': time.monotonic() + MOST_S}
    for name in dict.fromkeys(os.path.realpath(os.path.expanduser(one)) for one in sys.argv[3:]):
        # Only inside a project: never the owner's other folders.
        if name.startswith(root + os.sep) and os.path.isdir(name):
            is_all = changed(name, since, until, found, limit) and is_all
    print(json.dumps({'files': sorted(set(found)), 'isAll': is_all}))


if __name__ == '__main__':
    main()
