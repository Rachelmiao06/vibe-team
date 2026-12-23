"""What agents made, for the page to show: which of the recorded files can be opened, and the files themselves.

A file is served only when an agent's record names it and it lies in a project, or when a page that is served needs it beside it."""
import hashlib
import mimetypes
import os
import re
import urllib.parse

from home import projects

# How the page shows a file. Everything else is named, never opened.
KINDS = {**dict.fromkeys(('html', 'htm'), 'page'), **dict.fromkeys(('png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg'), 'image'),
         **dict.fromkeys(('md', 'txt', 'csv'), 'text'), 'pdf': 'document'}
# What a page may load from its own project.
BESIDE = {'html', 'htm', 'css', 'js', 'mjs', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'mp3', 'mp4', 'webm'}
MOST_BYTES = 30_000_000
# A page made by an agent runs alone: it cannot read or press anything on this page, and it reaches no other address.
ALONE = ("sandbox allow-scripts; default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
         "font-src 'self' data: https://fonts.gstatic.com; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")

end_of = lambda path: os.path.splitext(path)[1][1:].lower()
key_of = lambda path: hashlib.sha256(path.encode()).hexdigest()[:16]


def home_of(path):
    """(the project folder, or the copy of it, that a file lies in, and the way from there). None for a file elsewhere, or a hidden one."""
    root, real = os.path.realpath(projects()), os.path.realpath(path)
    found = re.match(re.escape(root + os.sep) + r'[^/]+(?:/\.claude/worktrees/[^/]+(?=/))?', real)
    if not found or not real.startswith(found[0] + os.sep):
        return None
    way = real[len(found[0]) + 1:]
    return None if any(step.startswith('.') or step == 'node_modules' for step in way.split(os.sep)) else (found[0], way)


def is_small_file(path):
    try:
        return os.path.isfile(path) and os.path.getsize(path) <= MOST_BYTES
    except OSError:
        return False


def about(project, agent, file):
    """One recorded file as the page reads it."""
    path = str(file.get('path') or '')
    place = home_of(path)
    kind = KINDS.get(end_of(path), '')
    is_there = os.path.isfile(path)
    told = {'name': os.path.basename(path), 'way': place[1] if place else path, 'how': file.get('how'), 'at': file.get('at'), 'isThere': is_there, 'isElsewhere': place is None}
    if not (place and kind and is_small_file(path)):
        return told
    quote = lambda text: urllib.parse.quote(text, safe='/')
    return {**told, 'kind': kind, 'url': f"made/{quote(project)}/{urllib.parse.quote(agent, safe='')}/{key_of(path)}/{quote(place[1])}"}


def agents(memory, project):
    """Every agent of a project that is remembered, the last one started first."""
    held = memory.get(f'agents:{project}')
    return [{**one, 'files': [about(project, one['id'], file) for file in one.get('files') or [] if isinstance(file, dict)]}
            for one in (held if isinstance(held, list) else []) if isinstance(one, dict) and isinstance(one.get('id'), str)]


def find(memory, address):
    """(the file on this computer, its type) for an address under /made/, or None."""
    try:
        project, agent, key, way = [urllib.parse.unquote(one) for one in address.split('?')[0].removeprefix('/made/').split('/', 3)]
    except ValueError:
        return None
    held = memory.get(f'agents:{project}')
    record = next((one for one in (held if isinstance(held, list) else []) if isinstance(one, dict) and one.get('id') == agent), None)
    file = next((str(one.get('path')) for one in (record or {}).get('files') or [] if isinstance(one, dict) and key_of(str(one.get('path'))) == key), None)
    place = home_of(file) if file else None
    if not place:
        return None
    asked = home_of(os.path.join(place[0], way))
    # The file itself, or one that the page beside it asks for. Never out of the project it lies in.
    if asked is None or asked[0] != place[0] or not (asked[1] == place[1] and end_of(file) in KINDS or end_of(file) in ('html', 'htm') and end_of(asked[1]) in BESIDE):
        return None
    real = os.path.join(*asked)
    if not is_small_file(real):
        return None
    kind = 'text/plain' if KINDS.get(end_of(real)) == 'text' else mimetypes.guess_type(real)[0] or 'application/octet-stream'
    return real, f'{kind}; charset=utf-8' if kind.startswith('text/') or 'javascript' in kind else kind
