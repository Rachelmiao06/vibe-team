#!/usr/bin/env python3
"""Take a picture of what a test saw, for the Tests page.

Usage: evidence.py FOLDER ID ADDRESS [--page /pricing] [--size phone]

FOLDER is the project (a worktree is fine). ID is the id of the finding or of what was agreed ("task-12" for a task).
ADDRESS is http://localhost:PORT or an https:// address. It is opened signed in to nothing, and whatever comes up is the picture,
a login or an error too. Prints {"ok": true, "picture": ...} to send with the test report, or {"ok": false, "why": ...}.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time

sys.dont_write_bytecode = True
import proof  # noqa: E402
import projects  # noqa: E402
import shot  # noqa: E402

ID = re.compile(r'[A-Za-z0-9_.-]{1,60}')


def make(project, name, address, page='/', size='desktop'):
    if not ID.fullmatch(name):
        raise proof.Refused('the id holds only letters, numbers, dots and dashes')
    folder = proof.project_name(os.path.abspath(os.path.expanduser(project)))
    if not projects.is_name(folder):
        raise proof.Refused('that is not a project')
    url = proof.check_address(address) + proof.check_page(page)
    target = os.path.join(shot.SHOTS, 'tests', folder)
    os.makedirs(target, exist_ok=True)
    file = f'{name}-{int(time.time() * 1000)}.png'
    draft = os.path.join(target, f'.{file}')
    try:
        why = shot.take(url, draft, size, is_evidence=True)
        if why:
            raise proof.Refused(why)
        os.replace(draft, os.path.join(target, file))
    finally:
        if os.path.exists(draft):
            os.remove(draft)
    # Only the last picture of each is kept.
    for old in os.listdir(target):
        if re.fullmatch(re.escape(name) + r'-\d{13}\.png', old) and old != file:
            os.remove(os.path.join(target, old))
    return f'tests/{folder}/{file}'


def main():
    ask = argparse.ArgumentParser(description='A picture of what a test saw, for the Tests page.', allow_abbrev=False)
    ask.add_argument('folder')
    ask.add_argument('id')
    ask.add_argument('address')
    ask.add_argument('--page', default='/')
    ask.add_argument('--size', default='desktop', choices=sorted(shot.SIZES))
    said = ask.parse_args()
    try:
        picture = make(said.folder, said.id, said.address, said.page, said.size)
    except (proof.Refused, OSError, subprocess.SubprocessError) as why:
        print(json.dumps({'ok': False, 'why': str(why)}, ensure_ascii=False))
        return 1
    print(json.dumps({'ok': True, 'picture': picture}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
