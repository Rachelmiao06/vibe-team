#!/usr/bin/env python3
"""The projects the panel can watch: folders directly inside ~/dev that are git projects.

Read-only. A folder counts when its name is letters, digits, spaces, dot, dash or underscore
(the same rule the page's server uses) and it holds a .git.

Usage: projects.py         print a JSON list of folder names, most recently worked on first, at most 40
       projects.py NAME    print {"ok": true, "name": NAME, "path": ...} when NAME is one of them,
                           else {"ok": false, "why": ...}
"""
import json
import os
import re
import subprocess
import sys

DEV = os.path.expanduser('~/dev')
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
        return {'ok': False, 'why': 'not a folder name inside ~/dev'}
    path = os.path.join(DEV, name)
    if not os.path.isdir(path):
        return {'ok': False, 'why': 'there is no folder with that name in ~/dev'}
    if not os.path.exists(git_dir(name)):
        return {'ok': False, 'why': 'that folder is not a git project'}
    try:
        done = subprocess.run(['git', 'rev-parse', '--git-dir'], cwd=path, capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return {'ok': False, 'why': 'git could not read that folder'}
    if done.returncode != 0:
        return {'ok': False, 'why': 'that folder is not a git project'}
    return {'ok': True, 'name': name, 'path': path}


if __name__ == '__main__':
    print(json.dumps(check(sys.argv[1]) if len(sys.argv) > 1 else listing()))
