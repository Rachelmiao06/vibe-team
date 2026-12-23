"""Whether what was tested is still what was tested, and which planned files exist. Read only: nothing in the project or its Git is written.

Run:  python3 standing.py PROJECT '{"take": [{"id", "paths"}], "folder", "place", "check": [{"id", "mark"}], "plan": [paths], "shown": {"name", "place", "folder"}}'
Prints {"marks": {id: mark}, "evidence": {id: {"isSame", "changed", "isGone"?}}, "there": [paths], "since": {path: seconds}}.

A mark holds Git's own fingerprint of each file or folder that a result is about: in the version that was tested, and in main at that moment.
The same content has the same fingerprint on every branch, so a merge changes nothing, and neither does work on other files.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from functools import lru_cache

from command import run
from versions import is_product, places

MOST_PATHS = 8
WHOLE = ''  # The key for a result that names no files: the whole product counts.


def base_of(project):
    return next((ref for ref in ('origin/main', 'main') if run(['git', 'rev-parse', '-q', '--verify', ref], project)[0] == 0), 'HEAD')


def is_path(path):
    return isinstance(path, str) and path != '' and len(path) < 300 and not path.startswith('/') and '\n' not in path and '..' not in path.split('/')


def prints(folder, tree, paths, env=None):
    """{path: fingerprint} in one version; '' for what is not there. None when Git did not answer."""
    found = {}
    named = [path for path in paths if path != WHOLE]
    try:
        if named:
            asked = '\n'.join(f'{tree}:./{path}' for path in named) + '\n'
            done = subprocess.run(['git', 'cat-file', '--batch-check=%(objectname)'], cwd=folder, input=asked, capture_output=True, text=True, timeout=20, env=env)
            rows = done.stdout.splitlines()
            if done.returncode or len(rows) != len(named):
                return None
            found.update({path: '' if row.endswith((' missing', ' ambiguous')) else row for path, row in zip(named, rows)})
        if WHOLE in paths:
            done = subprocess.run(['git', '-c', 'core.quotePath=false', 'ls-tree', '-r', tree], cwd=folder, capture_output=True, text=True, timeout=20, env=env)
            if done.returncode:
                return None
            found[WHOLE] = hashlib.sha1('\n'.join(line for line in done.stdout.splitlines() if is_product(line.partition('\t')[2])).encode()).hexdigest()
    except (OSError, subprocess.TimeoutExpired):
        return None
    return found


def in_folder(folder, paths):
    """The same for the files as they are in a folder now, also when they are not committed. What Git has to write for this goes to a temporary place."""
    if run(['git', 'status', '--porcelain'], folder) == (0, ''):
        return prints(folder, 'HEAD', paths)
    index, objects = (run(['git', 'rev-parse', '--path-format=absolute', '--git-path', name], folder)[1] for name in ('index', 'objects'))
    if not objects:
        return None
    with tempfile.TemporaryDirectory() as aside:
        env = {**os.environ, 'GIT_INDEX_FILE': os.path.join(aside, 'index'), 'GIT_OBJECT_DIRECTORY': os.path.join(aside, 'new'), 'GIT_ALTERNATE_OBJECT_DIRECTORIES': objects}
        os.mkdir(env['GIT_OBJECT_DIRECTORY'])
        if os.path.exists(index):
            shutil.copyfile(index, env['GIT_INDEX_FILE'])
        try:
            subprocess.run(['git', 'add', '-A'], cwd=folder, capture_output=True, timeout=20, env=env, check=True)
            tree = subprocess.run(['git', 'write-tree'], cwd=folder, capture_output=True, text=True, timeout=20, env=env, check=True).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            return None
        return prints(folder, tree, paths, env)


def is_same_project(folder, project):
    of = lambda where: run(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], where)
    return bool(folder) and os.path.isdir(folder) and of(folder)[0] == 0 and of(folder) == of(project)


def take(project, rows, folder, place):
    base = base_of(project)
    # What is live came from main. Anything else ran from the folder the test was started in.
    where = folder if is_same_project(folder, project) else project
    marks = {}
    asked = {str(row.get('id')): [path for path in row.get('paths') or [] if is_path(path)][:MOST_PATHS] or [WHOLE] for row in rows}
    every = sorted({path for paths in asked.values() for path in paths})
    main = prints(project, base, every)
    tested = main if place == 'live' else in_folder(where, every)
    if main is None or tested is None:
        return marks
    branch = 'main' if place == 'live' else run(['git', 'branch', '--show-current'], where)[1]
    for name, paths in asked.items():
        # A name that is in neither version says nothing: whether it changes can never be seen.
        known = [path for path in paths if tested[path] or main[path]]
        if known:
            marks[name] = {'branch': branch, 'files': {path: tested[path] for path in known}, 'main': {path: main[path] for path in known}}
    return marks


def check(project, rows):
    base = base_of(project)
    here, others = places(project)
    folders = {**dict(others), **({here: project} if here else {})}
    held = [(str(row.get('id')), row.get('mark')) for row in rows if isinstance(row.get('mark'), dict) and isinstance(row['mark'].get('files'), dict) and row['mark']['files']]
    every = sorted({path for _, mark in held for path in mark['files'] if path == WHOLE or is_path(path)})
    main = prints(project, base, every) if every else {}

    @lru_cache(maxsize=None)
    def on(branch):
        if branch in folders:
            return in_folder(folders[branch], every)
        ref = f'refs/heads/{branch}'
        return prints(project, ref, every) if branch and run(['git', 'rev-parse', '-q', '--verify', ref], project)[0] == 0 else {}

    found = {}
    if main is None:
        return found
    for name, mark in held:
        files, was = mark['files'], mark.get('main') or {}
        if any(path not in main for path in files):
            continue
        if all(main[path] == files[path] for path in files):
            found[name] = {'isSame': True, 'changed': []}
            continue
        moved = [path for path in files if main[path] not in (files[path], was.get(path))]
        now = None if moved else on(str(mark.get('branch') or ''))
        if not moved and now is None:
            continue
        # The branch it was tested on is gone, and main does not have what was tested.
        if not moved and now == {}:
            found[name] = {'isSame': False, 'changed': [], 'isGone': True}
            continue
        changed = moved or [path for path in files if now[path] != files[path]]
        found[name] = {'isSame': not changed, 'changed': [path for path in changed if path != WHOLE]}
    return found


def there(project, paths, shown):
    """The planned files and folders that exist in the version the map shows."""
    paths = [path for path in dict.fromkeys(paths) if is_path(path)][:60]
    place = shown.get('place')
    if place in (None, 'folder', 'worktree'):
        folder = shown.get('folder') or project
        return [path for path in paths if os.path.exists(os.path.join(folder, path))]
    found = prints(project, base_of(project) if place == 'main' else f"refs/heads/{shown.get('name')}", paths) if paths else {}
    return [path for path in paths if (found or {}).get(path)]


def since(project, paths, shown):
    """When each planned file or folder first came into the project: its first commit on any branch, or, before one, when the file was made."""
    if not paths:
        return {}
    code, out = run(['git', '-c', 'core.quotePath=false', 'log', '--all', '--no-renames', '--diff-filter=A', '--name-only', '--format=%x00%at', '--', *paths], project)
    if code:
        return {}
    first = {}
    for block in out.split('\0')[1:]:
        at, *files = [line for line in block.splitlines() if line]
        for path in paths:
            if any(file == path or file.startswith(path.rstrip('/') + '/') for file in files):
                first[path] = min(int(at), first.get(path, int(at)))
    for path in paths:
        try:
            made = os.stat(os.path.join(shown.get('folder') or project, path))
        except OSError:
            continue
        # Only some systems keep when a file was made; elsewhere it stays unknown until it is committed.
        if path not in first and hasattr(made, 'st_birthtime'):
            first[path] = int(made.st_birthtime)
    return first


def main():
    project = os.path.realpath(sys.argv[1])
    asked = json.loads(sys.argv[2])
    rows = lambda name: [row for row in asked.get(name) or [] if isinstance(row, dict)]
    taken = take(project, rows('take'), asked.get('folder') or '', asked.get('place') or '') if rows('take') else {}
    again = rows('check') + [{'id': name, 'mark': mark} for name, mark in taken.items()]
    shown = asked.get('shown') or {}
    found = there(project, asked.get('plan') or [], shown)
    print(json.dumps({'marks': taken, 'evidence': check(project, again) if again else {}, 'there': found, 'since': since(project, found, shown)}))


if __name__ == '__main__':
    main()
