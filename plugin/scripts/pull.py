#!/usr/bin/env python3
"""Read one pull request from GitHub, for the merge guard. Read-only.

Usage: pull.py <folder to ask from> <number or link> [owner/repo]
"""
import json
import os
import sys

sys.dont_write_bytecode = True
from scan import check_word, run  # noqa: E402


def main():
    folder, target, repo = (sys.argv[1:] + [''])[:3]
    code, raw = run(['gh', 'pr', 'view', target, *(['--repo', repo] if repo else []),
                     '--json', 'number,headRefOid,state,statusCheckRollup'], os.path.expanduser(folder), 15)
    try:
        pr = json.loads(raw) if code == 0 else None
        print(json.dumps({'ok': True, 'number': pr['number'], 'head': pr['headRefOid'],
                          'state': pr['state'], 'checks': check_word(pr['statusCheckRollup'])}))
    except (ValueError, KeyError, TypeError):
        print(json.dumps({'ok': False}))


if __name__ == '__main__':
    main()
