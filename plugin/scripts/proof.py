#!/usr/bin/env python3
"""Take a before and an after picture of a pull request, for its card on the panel.

Usage: proof.py FOLDER PR --after ADDRESS --tried "..." --not-checked "..."
                [--before ADDRESS] [--page /pricing] [--size phone]

FOLDER is where the change runs (a worktree is fine). ADDRESS is http://localhost:PORT or an https:// preview.
--before is the live site when it is left out. --tried and --not-checked can be given up to five times.
Opens only those addresses, signed in to nothing. Changes nothing in the project or on GitHub.
Prints {"ok": true, ...} with what was saved, or {"ok": false, "why": ...} when nothing was.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
import projects  # noqa: E402
import shot  # noqa: E402

LOCAL = ('localhost', '127.0.0.1', '::1')
PICTURE = re.compile(r'\d+-(?:before|after)-[0-9a-f]{7}-\d+\.png')
COMMIT = re.compile(r'[0-9a-f]{40}')
MOST_LINES = 5


class Refused(Exception):
    """Nothing was saved; the message says why."""


def folder(name, number):
    """Where one project's proof is kept: always inside shots/proof, whatever the name or number says."""
    if not projects.is_name(name) or type(number) is not int or not 0 < number < 10 ** 7:
        raise Refused('that is not a project and a pull request number')
    return os.path.join(shot.SHOTS, 'proof', name)


def git(project, *argv):
    return shot.run(['git', *argv], project)


def project_name(project):
    """The project's own folder name, also when the change runs in a worktree of it."""
    held = git(project, 'rev-parse', '--git-common-dir')
    if not held:
        raise Refused('that folder is not a git project')
    return os.path.basename(os.path.dirname(os.path.realpath(os.path.join(project, held))))


def is_local(address):
    return urlsplit(address).hostname in LOCAL


def check_address(address):
    try:
        parts = urlsplit(address)
        parts.port
    except ValueError:
        raise Refused(f'this address cannot be read: {address}')
    is_plain = not re.search(r'[\s\\]', address) and parts.hostname and '@' not in parts.netloc and not parts.query and not parts.fragment
    if not is_plain or not (parts.scheme == 'https' or parts.scheme == 'http' and parts.hostname in LOCAL):
        raise Refused(f'give an https:// address or http://localhost, without a name, password or ? part: {address}')
    return address.rstrip('/')


def check_page(page):
    if not re.fullmatch(r'/(?![/\\])[^\s\\]*', page):
        raise Refused('the page starts with one /, for example /pricing')
    return page


def check_lines(lines, label):
    said = [' '.join(''.join(one if one.isprintable() else ' ' for one in line).split())[:200] for line in lines]
    said = [line for line in said if line]
    if not said or len(said) > MOST_LINES:
        raise Refused(f'say in one to {MOST_LINES} short lines what was {label}')
    return said


def served_from(address):
    """The folder of the program that answers at a localhost address (its whole project, when it is in one), or '' when that cannot be told."""
    parts = urlsplit(address)
    port = parts.port or (443 if parts.scheme == 'https' else 80)
    program = shot.run(['lsof', '-nP', f'-iTCP:{port}', '-sTCP:LISTEN', '-t']).split('\n')[0]
    where = re.search(r'^n(/.*)$', shot.run(['lsof', '-a', '-p', program, '-d', 'cwd', '-Fn']), re.M) if program else None
    return os.path.realpath(git(where.group(1), 'rev-parse', '--show-toplevel') or where.group(1)) if where else ''


def shown_commit(project, number, after):
    """The exact version the after picture will show. Refuses when that would be a guess."""
    try:
        pull = json.loads(shot.run(['gh', 'pr', 'view', str(number), '--json', 'headRefOid,statusCheckRollup'], project))
        head = pull['headRefOid']
    except (ValueError, KeyError, TypeError):
        raise Refused(f'GitHub did not answer about pull request {number}')
    if not COMMIT.fullmatch(head):
        raise Refused(f'GitHub did not answer about pull request {number}')
    if not is_local(after):
        for one in pull.get('statusCheckRollup') or []:
            if 'vercel' in (one.get('name') or one.get('context') or '').lower() and (one.get('conclusion') or one.get('state') or '').upper() not in ('SUCCESS', 'NEUTRAL', 'SKIPPED'):
                raise Refused('the preview of the newest version is not ready yet: try again when Vercel is done')
        return head
    if git(project, 'rev-parse', 'HEAD') != head:
        raise Refused(f'this folder and pull request {number} are not at the same version: push first, or give the folder the change runs in')
    if git(project, 'status', '--porcelain'):
        raise Refused('this folder has changes that are not committed, so the picture would not show the pull request: commit and push first')
    source = served_from(after)
    if source not in ('', '/', os.path.realpath(git(project, 'rev-parse', '--show-toplevel'))):
        raise Refused(f'{after} is run from another folder ({source}): give the address of this one')
    return head


def make(project, number, after, tried, not_checked, before='', page='/', size='desktop'):
    project = os.path.abspath(os.path.expanduser(project))
    name = project_name(project)
    target = folder(name, number)
    after, page = check_address(after), check_page(page)
    before = before or shot.live_address(project)
    before = check_address(before) if before else ''
    said = {'tried': check_lines(tried, 'tried'), 'notChecked': check_lines(not_checked, 'not checked')}
    if before == after:
        raise Refused('before and after are the same address')
    commit = shown_commit(project, number, after)
    at = datetime.now(timezone.utc)
    sides = {'before': before, 'after': after}
    os.makedirs(target, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target) as drafts:
        with ThreadPoolExecutor(max_workers=2) as pool:
            whys = dict(zip(sides, pool.map(
                lambda side: shot.take(sides[side] + page, os.path.join(drafts, side), size) if sides[side] else 'this project has no public site yet', sides)))
        info = {'pr': number, 'commit': commit, 'page': page, 'size': size, 'at': at.isoformat(timespec='seconds'), **said}
        for side, address in sides.items():
            file = '' if whys[side] else f'{number}-{side}-{commit[:7]}-{int(at.timestamp() * 1000)}.png'
            if file:
                os.replace(os.path.join(drafts, side), os.path.join(target, file))
            info[side] = {'address': address, 'file': file, 'why': whys[side]}
        with open(os.path.join(drafts, 'info'), 'w', encoding='utf-8') as out:
            json.dump(info, out, ensure_ascii=False)
        os.replace(os.path.join(drafts, 'info'), os.path.join(target, f'{number}.json'))
    # The pictures of the time before: nothing points at them any more.
    for file in os.listdir(target):
        if PICTURE.fullmatch(file) and file.startswith(f'{number}-') and file not in (info['before']['file'], info['after']['file']):
            os.remove(os.path.join(target, file))
    return info


def read(name, number):
    """What the page may show for a pull request, or None. A file that is not exactly as written here does not count."""
    try:
        at = folder(name, number)
        with open(os.path.join(at, f'{number}.json'), encoding='utf-8') as held:
            info = json.load(held)
        datetime.fromisoformat(info['at'])
        if info['pr'] != number or not COMMIT.fullmatch(info['commit']) or info['size'] not in shot.SIZES:
            return None
        shown = {'commit': info['commit'], 'page': str(info['page']), 'size': info['size'], 'at': info['at'],
                 'tried': [str(one) for one in info['tried']][:MOST_LINES], 'notChecked': [str(one) for one in info['notChecked']][:MOST_LINES]}
        for side in ('before', 'after'):
            one = info[side]
            file, why = str(one['file']), str(one['why'])
            if file and not (PICTURE.fullmatch(file) and os.path.isfile(os.path.join(at, file))):
                file, why = '', 'the picture is gone'
            shown[side] = {'address': str(one['address']), 'file': f'proof/{name}/{file}' if file else '', 'why': why}
        return shown
    except (Refused, OSError, ValueError, KeyError, TypeError, AttributeError):
        return None


def main():
    ask = argparse.ArgumentParser(description='Before and after pictures of a pull request, for its card on the panel.', allow_abbrev=False)
    ask.add_argument('folder')
    ask.add_argument('pr', type=int)
    ask.add_argument('--after', required=True, help='where the change runs: http://localhost:PORT or an https:// preview')
    ask.add_argument('--before', default='', help='left out: the live site')
    ask.add_argument('--page', default='/', help='for example /pricing, or /#prices to start further down')
    ask.add_argument('--size', default='desktop', choices=sorted(shot.SIZES))
    ask.add_argument('--tried', action='append', required=True)
    ask.add_argument('--not-checked', action='append', required=True)
    said = ask.parse_args()
    try:
        info = make(said.folder, said.pr, said.after, said.tried, said.not_checked, said.before, said.page, said.size)
    except (Refused, OSError, subprocess.SubprocessError) as why:
        print(json.dumps({'ok': False, 'why': str(why)}, ensure_ascii=False))
        return 1
    print(json.dumps({'ok': True, **info}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
