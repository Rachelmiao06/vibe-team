"""Keeps the results that agents hand over for review: a copy of each version, so it can be seen also after the project changed.

Run:  python3 reviews.py save '<one result as JSON>'    prints {"ok": true, "id", "version", ...} or {"ok": false, "why"}
      python3 reviews.py waits <project>                prints the reviews that still hold up a part of a goal

One folder for each project, panel/looks/<project>/: reviews.json is written only here, answers.json only by the page's server, and the
copies lie in <review>/<version>/. What the owner answered is never written here: no tool can say yes for them.
"""
import contextlib
import fcntl
import hashlib
import http.client
import json
import os
import re
import secrets
import shutil
import ssl
import subprocess
import sys
import time
import urllib.parse

from home import here, projects

sys.path.append(os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', '..', 'panel'))
import made  # noqa: E402

PROJECT = re.compile(r'[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}')
REVIEW = re.compile(r'r-[0-9a-f]{8}')
MOST_RESULTS = 6
MOST_FILES = 60
MOST_BYTES = 20_000_000
MOST_REVIEWS = 30
# Older versions keep their words, not their pictures.
MOST_COPIES = 8
LOCAL = ('127.0.0.1', 'localhost')
# What a page names: files beside it, in its own words, its styles and its scripts.
NAMED = re.compile(r'''(?:\b(?:src|href|poster|data)\s*=\s*["']([^"'<>]+)["'])|(?:url\(\s*["']?([^"')]+)["']?\s*\))|(?:@import\s+["']([^"']+)["'])|(?:\b(?:from|import)\s*\(?\s*["'](\.{1,2}/[^"']+)["'])''', re.I)


def folder_of(project):
    return here('panel', 'looks', project)


def is_project(name):
    return isinstance(name, str) and bool(PROJECT.fullmatch(name)) and '..' not in name and name != '.'


def held(path):
    try:
        with open(path, encoding='utf-8') as file:
            found = json.load(file)
        return [one for one in found if isinstance(one, dict)] if isinstance(found, list) else []
    except (OSError, ValueError):
        return []


def keep(path, rows):
    draft = f'{path}.{os.getpid()}.tmp'
    with open(draft, 'w', encoding='utf-8') as out:
        json.dump(rows, out, ensure_ascii=False)
    os.replace(draft, path)


@contextlib.contextmanager
def alone(folder, name):
    """Two chats can hand something over at the same moment."""
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


reviews_of = lambda folder: held(os.path.join(folder, 'reviews.json'))
answers_of = lambda folder: held(os.path.join(folder, 'answers.json'))


# --- What a result is made of ---

def bytes_of(path):
    try:
        with open(path, 'rb') as file:
            return file.read()
    except OSError:
        return None


def git(root, *argv):
    try:
        done = subprocess.run(['git', *argv], cwd=root, capture_output=True, timeout=20)
        return done.stdout if done.returncode == 0 else None
    except (OSError, subprocess.SubprocessError):
        return None


def named_in(way, text):
    """The files beside a page that it names. Never an address elsewhere, and never out of the project."""
    for found in NAMED.finditer(text):
        name = urllib.parse.unquote(next(one for one in found.groups() if one).split('#')[0].split('?')[0]).strip()
        if not name or name.startswith('/') or re.match(r'[a-z][a-z0-9+.-]*:', name, re.I):
            continue
        beside = os.path.normpath(os.path.join(os.path.dirname(way), name))
        # Nothing hidden either, also not from an older version in Git.
        if not any(part.startswith('.') for part in beside.split('/')) and made.end_of(beside) in made.BESIDE:
            yield beside


def gather(way, read, taken):
    """Adds a file, and for a page all it needs, to `taken` {way: bytes}. How many could not be kept."""
    missed, waiting = 0, [way]
    while waiting:
        one = waiting.pop(0)
        if one in taken:
            continue
        data = read(one)
        if data is None or len(taken) >= MOST_FILES or sum(map(len, taken.values())) + len(data) > MOST_BYTES:
            missed += 1
            continue
        taken[one] = data
        if made.end_of(one) in ('html', 'htm', 'css', 'js', 'mjs'):
            waiting += named_in(one, data.decode('utf-8', 'replace'))
    return missed


def on_disk(root):
    def read(way):
        place = made.home_of(os.path.join(root, way))
        # Not through a link to somewhere else, and nothing hidden.
        return bytes_of(os.path.join(*place)) if place and place[0] == root and made.is_small_file(os.path.join(*place)) else None
    return read


def write_all(folder, taken):
    for way, data in taken.items():
        path = os.path.join(folder, *way.split('/'))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as out:
            out.write(data)


def files_from(taken, ways):
    return [{'name': os.path.basename(way), 'file': way, 'kind': made.KINDS[made.end_of(way)]} for way in ways if way in taken]


def before_of(root, ways, now):
    """({way: bytes}, the shown files, which version it is) as they were before the change, or nothing when Git does not hold another version."""
    branch = (git(root, 'rev-parse', '--abbrev-ref', 'HEAD') or b'').decode().strip()
    main = next((name for name in ('origin/main', 'main', 'origin/master', 'master') if git(root, 'rev-parse', '--verify', '-q', name)), '')
    start = (git(root, 'merge-base', 'HEAD', main) or b'').decode().strip() if main and branch not in ('main', 'master') else ''
    for ref, what in [(start, 'main'), ('HEAD', 'the last commit'), (main, 'main')]:
        if not ref:
            continue
        read = lambda way: git(root, 'show', f'{ref}:./{way}')
        taken = {}
        for way in ways:
            if read(way) is not None:
                gather(way, read, taken)
        if taken and any(taken.get(way) != now.get(way) for way in {*taken, *now} if way in taken or way not in ways):
            return taken, files_from(taken, ways), what
    return {}, [], ''


def sha(data):
    return hashlib.sha256(data).hexdigest()


seen = {}


def sha_of(path):
    """The mark of a file as it is now, read again only when it was written to. '' when it is gone."""
    try:
        found = os.stat(path)
    except OSError:
        return ''
    mark = (found.st_mtime_ns, found.st_size, found.st_ino)
    if seen.get(path, ('',))[0] != mark:
        data = bytes_of(path)
        if data is None:
            return ''
        seen[path] = (mark, sha(data))
    return seen[path][1]


def is_changed(project, version):
    """Whether the files of a version are different now. None when that cannot be known: the result was only an address, or the copy it was made in is gone."""
    watched = version.get('watched') or []
    if not watched:
        return None
    root = version.get('root') or ''
    is_there = os.path.isdir(root)
    root = root if is_there else os.path.join(os.path.realpath(projects()), project)
    for one in watched:
        now = sha_of(os.path.join(root, one['way']))
        if now != one['sha']:
            return True if now or is_there else None
    return False


# --- How a review stands ---

def answers_to(review, answers, number=None):
    return [one for one in answers if one.get('review') == review['id'] and (number is None or one.get('version') == number)]


def stand(project, review, answers):
    """ready, later, sent (asked for a change), approved, changed: approved, and then its files changed, or lost: approved, and nobody can see any more whether they did."""
    version = review['versions'][-1]
    last = (answers_to(review, answers, version['number']) or [None])[-1]
    if last is None:
        return 'ready'
    if last.get('say') == 'good':
        # The yes is to exactly what was shown.
        if last.get('hash') != version['hash']:
            return 'ready'
        changed = is_changed(project, version)
        return 'changed' if changed else 'lost' if changed is None and version.get('watched') else 'approved'
    return 'sent' if last.get('say') == 'feedback' else 'later'


def waits(project):
    """The reviews that were asked for before the result is used, and have no yes that still counts."""
    folder = folder_of(project)
    answers = answers_of(folder)
    part = lambda one: one.get('part') or {}
    return [{'id': one['id'], 'goal': part(one).get('goal', ''), 'number': part(one).get('number', 0), 'name': part(one).get('name', '')}
            for one in reviews_of(folder) if one.get('isRequired') and stand(project, one, answers) != 'approved']


# --- Handing one over ---

class Refused(Exception):
    pass


def local_address(text):
    """An address on this computer, by its number when that answers: saved data is then apart from the app at "localhost"."""
    try:
        found = urllib.parse.urlsplit(text)
        host, port = found.hostname, found.port
    except ValueError:
        host = None
    if host not in LOCAL or found.scheme not in ('http', 'https') or found.username or found.password:
        raise Refused('address must be on this computer, such as http://127.0.0.1:3000/. For anything else, save a picture and send it in files.')
    way = urllib.parse.urlunsplit(('', '', found.path or '/', found.query, ''))
    number = f"{found.scheme}://127.0.0.1{f':{port}' if port else ''}{way}"
    return number if host == '127.0.0.1' or is_up(number) else f"{found.scheme}://localhost{f':{port}' if port else ''}{way}"


def is_up(address):
    """Whether something answers there now. Only ever asked of this computer."""
    found = urllib.parse.urlsplit(address)
    if found.hostname not in LOCAL:
        return False
    try:
        kind = http.client.HTTPConnection if found.scheme == 'http' else lambda *args, **more: http.client.HTTPSConnection(*args, context=ssl._create_unverified_context(), **more)
        link = kind(found.hostname, found.port, timeout=2)
        try:
            link.request('HEAD', found.path or '/')
            link.getresponse()
            return True
        finally:
            link.close()
    except (OSError, http.client.HTTPException, ValueError):
        return False


def places(project, cwd, names):
    """[(the folder of the project or its copy, the way in it)] of the files named. Only of this project."""
    own = os.path.join(os.path.realpath(projects()), project)
    found = []
    for name in names:
        tries = [name] if os.path.isabs(os.path.expanduser(name)) else [os.path.join(cwd, name), os.path.join(own, name)]
        path = next((os.path.expanduser(one) for one in tries if os.path.isfile(os.path.expanduser(one))), None)
        if path is None:
            raise Refused(f'there is no file {name}.')
        place = made.home_of(path)
        if place is None or not (place[0] == own or place[0].startswith(own + os.sep)):
            raise Refused(f'{name} is not in the project {project}, or it is hidden.')
        if not made.is_small_file(path):
            raise Refused(f'{name} is too large to keep.')
        found.append(place)
    if len({root for root, _ in found}) > 1:
        raise Refused('the files lie in different copies of the project. Hand over the ones of one copy.')
    return list(dict.fromkeys(found))


def picture_of(address, draft, screen):
    """'' when a picture was saved, else why there is none."""
    import shot
    # Whatever the app sends elsewhere is not a picture of the result: a login or an error is said, not shown.
    return shot.take(address, draft, 'phone' if screen == 'phone' else 'desktop')


def save(given, now=None):
    project = given.get('project')
    if not is_project(project) or not os.path.isdir(os.path.join(projects(), project)):
        raise Refused('the project is not known.')
    folder = folder_of(project)
    found = places(project, given.get('cwd') or '', given.get('files') or [])
    root = found[0][0] if found else os.path.join(os.path.realpath(projects()), project)
    ways = [way for _, way in found]
    shown = [way for way in ways if made.end_of(way) in made.KINDS][:MOST_RESULTS]
    address = local_address(given['address']) if given.get('address') else ''
    if not shown and not address:
        raise Refused('there is nothing to look at. Send a page, picture, PDF or text in files, or the local address where it runs.')

    taken = {}
    missed = sum(gather(way, on_disk(root), taken) for way in shown)
    lost = [way for way in shown if way not in taken]
    if lost:
        raise Refused(f'{lost[0]} is too large to keep with the others.')
    watched = [{'way': way, 'sha': sha(data)} for way, data in taken.items()] + [{'way': way, 'sha': sha(bytes_of(os.path.join(root, way)) or b'')} for way in ways if way not in taken]

    with alone(folder, '.lock'):
        reviews = reviews_of(folder)
        asked = given.get('changes')
        old = next((one for one in reviews if one['id'] == asked), None)
        if asked and old is None:
            known = ', '.join(f'{one["id"]} "{one["versions"][-1]["title"]}"' for one in reviews[:6])
            raise Refused(f'this project has no review {asked}. {f"It has {known}." if known else ""}'.strip())
        # The same result again is a new version of it, also when the chat did not say so.
        same = lambda version: version.get('address') == address and sorted(version.get('shown') or []) == sorted(shown)
        old = old or next((one for one in reviews if same(one['versions'][-1])), None)
        last = old['versions'][-1] if old else None
        if last and watched and not address and {one['way']: one['sha'] for one in last.get('watched') or []} == {one['way']: one['sha'] for one in watched}:
            raise Refused(f'the files are the same as in version {last["number"]} of {old["id"]}, which is on the page. Change them first.')
        id = old['id'] if old else f'r-{secrets.token_hex(4)}'
        number = last['number'] + 1 if last else 1

    copy = os.path.join(folder, id, str(number))
    draft = f'{copy}.{os.getpid()}.tmp'
    try:
        write_all(os.path.join(draft, 'now'), taken)
        files, why = files_from(taken, shown), ''
        if address:
            name = 'picture.png'
            os.makedirs(os.path.join(draft, 'live'), exist_ok=True)
            why = picture_of(address, os.path.join(draft, 'live', name), given.get('screen'))
            if not why:
                files = [{'name': 'Saved picture', 'file': name, 'kind': 'image', 'in': 'live'}, *files]
        seen = bytes_of(os.path.join(draft, 'live', 'picture.png')) or b''
        version = {
            'number': number, 'at': int(now or time.time() * 1000), 'title': given['title'], 'asked': given.get('asked') or (last or {}).get('asked', ''),
            'changed': given.get('changed') or [], 'problems': given.get('problems') or [], 'checks': given.get('checks') or {}, 'said': given.get('said') or '',
            'chat': given.get('chat') or '', 'link': given.get('link') or '', 'root': root, 'address': address, 'screen': 'phone' if given.get('screen') == 'phone' else '',
            'shown': shown, 'files': files, 'watched': watched, 'noPicture': why, 'missed': missed,
            'hash': sha(json.dumps([sorted((one['way'], one['sha']) for one in watched), address, sha(seen)]).encode()),
        }
        if number == 1 and shown:
            was, files_was, what = before_of(root, shown, taken)
            write_all(os.path.join(draft, 'before'), was)
            version['before'] = {'files': files_was, 'what': what}
        with alone(folder, '.lock'):
            # A picture takes a while: another chat can have handed over the same result meanwhile.
            reviews = reviews_of(folder)
            old = next((one for one in reviews if one['id'] == id), None)
            if old and old['versions'][-1]['number'] >= number:
                raise Refused(f'another chat just handed over version {old["versions"][-1]["number"]} of {id}. Look at it, then send yours again.')
            shutil.rmtree(copy, ignore_errors=True)
            os.replace(draft, copy)
            review = {**(old or {'id': id, 'versions': []}), 'isRequired': given['isRequired'] if 'isRequired' in given else (old or {}).get('isRequired', False)}
            if given.get('part'):
                review['part'] = given['part']
            review['versions'] = [*review['versions'], version]
            for gone in review['versions'][:-MOST_COPIES]:
                shutil.rmtree(os.path.join(folder, id, str(gone['number'])), ignore_errors=True)
            given_answers = answers_of(folder)
            rest = [one for one in reviews if one['id'] != id]
            # One that waits for an answer is never the one that goes.
            rest.sort(key=lambda one: (stand(project, one, given_answers) in ('ready', 'changed', 'later'), one['versions'][-1]['at']), reverse=True)
            for gone in rest[MOST_REVIEWS - 1:]:
                shutil.rmtree(os.path.join(folder, gone['id']), ignore_errors=True)
            kept = [review, *rest[:MOST_REVIEWS - 1]]
            keep(os.path.join(folder, 'reviews.json'), sorted(kept, key=lambda one: -one['versions'][-1]['at']))
    finally:
        shutil.rmtree(draft, ignore_errors=True)
    return {'ok': True, 'id': id, 'version': number, 'isRequired': review['isRequired'], 'noPicture': why, 'missed': missed, 'isJoined': bool(old) and not asked,
            'before': (version.get('before') or {}).get('what', '')}


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ('save', 'waits'):
        sys.exit(__doc__)
    if sys.argv[1] == 'waits':
        print(json.dumps(waits(sys.argv[2]) if is_project(sys.argv[2]) else []))
        return
    try:
        print(json.dumps(save(json.loads(sys.argv[2])), ensure_ascii=False))
    except Refused as why:
        print(json.dumps({'ok': False, 'why': str(why)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
