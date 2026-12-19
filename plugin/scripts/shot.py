#!/usr/bin/env python3
"""Take a picture of a project's live site for the panel. Opens only the public address, signed in to nothing.

Usage: shot.py /path/to/project <live commit>
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime, timezone

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SHOTS = os.path.expanduser('~/dev/vibe-team/panel/shots')
LINKS = os.path.expanduser('~/dev/link-menu/links.json')


def run(argv, cwd=None, timeout=20):
    try:
        done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return done.stdout.strip() if done.returncode == 0 else ''
    except (OSError, subprocess.TimeoutExpired):
        return ''


def live_address(project):
    """The address in her links menu for this repository, else the one GitHub lists."""
    remote = run(['git', 'remote', 'get-url', 'origin'], project)
    repo = re.search(r'github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$', remote)
    if not repo:
        return ''
    try:
        groups = json.load(open(LINKS, encoding='utf-8'))['groups']
    except (OSError, ValueError, KeyError):
        groups = []
    for group in groups:
        for item in group.get('items', []):
            same = item.get('github', '').rstrip('/').lower().endswith('github.com/' + repo.group(1).lower())
            if same and 'github.com' not in item.get('url', '') and 'claude.ai' not in item['url'] and 'google.com' not in item['url']:
                return item['url']
    return run(['gh', 'repo', 'view', repo.group(1), '--json', 'homepageUrl', '--jq', '.homepageUrl'])


def main():
    project, sha = os.path.expanduser(sys.argv[1]), sys.argv[2]
    name = os.path.basename(project.rstrip('/'))
    url = live_address(project)
    if not url.startswith('https://') or not os.path.exists(CHROME):
        print(json.dumps({'isNew': False, 'why': 'no live address'}))
        return
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=12) as page:
            if 'vercel.com/login' in page.geturl():
                print(json.dumps({'isNew': False, 'why': 'behind a login'}))
                return
    except OSError:
        print(json.dumps({'isNew': False, 'why': 'could not open it'}))
        return
    os.makedirs(SHOTS, exist_ok=True)
    file = f'{name}.png'
    target = os.path.join(SHOTS, file)
    with tempfile.TemporaryDirectory() as profile:
        draft = os.path.join(profile, 'shot.png')
        try:
            subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--mute-audio',
                            f'--user-data-dir={profile}/chrome', '--window-size=1280,800', '--virtual-time-budget=8000',
                            f'--screenshot={draft}', url], capture_output=True, timeout=40)
        except subprocess.TimeoutExpired:
            pass
        if not os.path.exists(draft) or os.path.getsize(draft) < 2000:
            print(json.dumps({'isNew': False, 'why': 'no picture'}))
            return
        run(['sips', '-Z', '900', draft])
        with open(draft, 'rb') as source, open(target + '.tmp', 'wb') as out:
            out.write(source.read())
        os.replace(target + '.tmp', target)
    info = {'url': url, 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'sha': sha, 'file': file}
    with open(os.path.join(SHOTS, f'{name}.json'), 'w', encoding='utf-8') as out:
        json.dump(info, out)
    print(json.dumps({'isNew': True, **info}))


if __name__ == '__main__':
    main()
