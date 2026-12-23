#!/usr/bin/env python3
"""The projects the panel can watch: folders directly inside the projects folder (home.py) that are git projects.

Read-only. A folder counts when its name is letters, digits, spaces, dot, dash or underscore
(the same rule the page's server uses) and it holds a .git.

Usage: projects.py --paths  print the projects folder as full paths, for the plugin
       projects.py --folder print the projects folder, with ~ for the home folder
       projects.py         print a JSON list of folder names, most recently worked on first, at most 40
       projects.py NAME    print {"ok": true, "name": NAME, "path": ...} when NAME is one of them,
                           else {"ok": false, "why": ...}
"""
import json
import os
import re
import subprocess
import sys

from command import why_no_git
from home import projects

DEV = projects()
NAME = re.compile(r'[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}')
MOST = 40


def is_name(name):
    return bool(NAME.fullmatch(name)) and '..' not in name and name != '.'


def git_dir(name):
    return os.path.join(DEV, name, '.git')


def listing():
    found = []
    try:
        names = os.listdir(DEV)
    except OSError:
        names = []
    for name in names:
        if not is_name(name) or not os.path.isdir(os.path.join(DEV, name)):
            continue
        try:
            found.append((os.path.getmtime(git_dir(name)), name))
        except OSError:
            continue
    found.sort(key=lambda pair: (-pair[0], pair[1]))
    return [name for _, name in found[:MOST]]


def check(name):
    if not is_name(name):
        return {'ok': False, 'why': 'not a folder name inside the projects folder'}
    path = os.path.join(DEV, name)
    if not os.path.isdir(path):
        return {'ok': False, 'why': f'there is no folder with that name in {DEV}'}
    if not os.path.exists(git_dir(name)):
        return {'ok': False, 'why': 'that folder is not a git project'}
    try:
        done = subprocess.run(['git', 'rev-parse', '--git-dir'], cwd=path, capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return {'ok': False, 'why': 'git could not read that folder'}
    if done.returncode != 0:
        return {'ok': False, 'why': why_no_git(path)}
    return {'ok': True, 'name': name, 'path': path}


if __name__ == '__main__':
    home = os.path.expanduser('~')
    short = '~' + DEV[len(home):] if DEV == home or DEV.startswith(home + os.sep) else DEV
    if sys.argv[1:] == ['--paths']:
        # The projects folder as a chat's folder may spell it: as set, with every link followed, and with ~ as in a typed command.
        # isAnyCase: this disk takes ~/Code and ~/code for the same folder.
        other = os.path.join(os.path.dirname(DEV), os.path.basename(DEV).swapcase())
        same = os.path.basename(DEV) != os.path.basename(other) and os.path.exists(DEV) and os.path.exists(other) and os.path.samefile(DEV, other)
        print(json.dumps({'paths': sorted({DEV, os.path.realpath(DEV), short}), 'isAnyCase': same}))
    elif sys.argv[1:] == ['--folder']:
        print(json.dumps(short))
    else:
        print(json.dumps(check(sys.argv[1]) if len(sys.argv) > 1 else listing()))
