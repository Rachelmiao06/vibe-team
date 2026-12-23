"""Human Review for the page: what agents handed over, how each result stands, its saved copy, and what the owner says about it.

The copies are made by plugin/scripts/reviews.py. The owner's answers are written only here, from a press on the page itself."""
import mimetypes
import os
import re
import threading
import time
import unicodedata
import urllib.parse

import made
import reviews

WORDS_MAX = 4000
SAYS = ('good', 'feedback', 'later')
MOST_ANSWERS = 400
LOCK = threading.Lock()
# Where the pictures of a version lie: as handed over, the address it ran at, and as it was before.
SETS = ('now', 'live', 'before')


def shown(project, review, version, rows, which):
    """The files of one version as the page shows them: the same facts as a file in an agent's record."""
    quote = lambda text: urllib.parse.quote(text, safe='/')
    found = []
    for one in rows or []:
        folder = one.get('in') or which
        path = place_of(project, review, version, folder, one['file'])
        found.append({'name': one['name'], 'kind': one['kind'], 'at': version['at'], 'how': 'edit', 'isThere': path is not None, 'screen': version.get('screen') or '',
                      **({'url': f"looks/{quote(project)}/{review['id']}/{version['number']}/{folder}/{quote(one['file'])}"} if path else {})})
    return found


def place_of(project, review, version, which, way):
    """A saved file, or None. Never out of the folder of that version."""
    root = os.path.realpath(os.path.join(reviews.folder_of(project), review['id'], str(version['number']), which))
    real = os.path.realpath(os.path.join(root, way))
    return real if real.startswith(root + os.sep) and os.path.isfile(real) else None


def listed(project, refused=()):
    """Every review of a project for the page. `refused`: the presses that a chat did nothing with."""
    if not reviews.is_project(project):
        return []
    folder = reviews.folder_of(project)
    answers = reviews.answers_of(folder)
    lost = {(one.get('id'), one.get('at')) for one in refused}
    told = []
    for review in reviews.reviews_of(folder):
        *_, version = review['versions']
        rows = []
        for one in review['versions']:
            before = one.get('before') or {}
            rows.append({**{key: one.get(key) for key in ('number', 'at', 'title', 'asked', 'changed', 'problems', 'checks', 'said', 'chat', 'link', 'address', 'screen', 'hash', 'noPicture', 'missed', 'shown')},
                         'files': shown(project, review, one, one.get('files'), 'now'), 'before': shown(project, review, one, before.get('files'), 'before'), 'beforeIs': before.get('what', ''),
                         'answers': [{**{key: held.get(key) for key in ('at', 'say', 'text', 'spot')}, 'isSent': held.get('isSent') is True and (review['id'], held.get('at')) not in lost}
                                     for held in reviews.answers_to(review, answers, one['number'])]})
        told.append({'id': review['id'], 'part': review.get('part'), 'isRequired': review.get('isRequired') is True, 'stands': reviews.stand(project, review, answers),
                     # Without files of the project nobody can see that it changed.
                     'isWatched': bool(version.get('watched')), 'versions': rows})
    return told


def find(address):
    """(the saved file, its type) for an address under /looks/, or None."""
    try:
        project, id, number, which, way = [urllib.parse.unquote(one) for one in address.split('?')[0].removeprefix('/looks/').split('/', 4)]
    except ValueError:
        return None
    if not (reviews.is_project(project) and reviews.REVIEW.fullmatch(id) and re.fullmatch(r'[1-9]\d{0,3}', number) and which in SETS and '\0' not in way):
        return None
    ends = made.end_of(way)
    real = place_of(project, {'id': id}, {'number': number}, which, way) if ends in made.KINDS or ends in made.BESIDE else None
    if real is None:
        return None
    kind = 'text/plain' if made.KINDS.get(ends) == 'text' else mimetypes.guess_type(real)[0] or 'application/octet-stream'
    return real, f'{kind}; charset=utf-8' if kind.startswith('text/') or 'javascript' in kind else kind


def words(text):
    """What was typed, as it was typed: only signs that cannot be seen are taken out. None when it is empty or too long: never cut."""
    if not isinstance(text, str) or len(text) > 2 * WORDS_MAX:
        return None
    seen = ''.join(char for char in text.replace('\r\n', '\n') if char in '\n\t' or not unicodedata.category(char).startswith('C') or char in '\u200d\u200c').strip()
    return seen if seen and len(seen) <= WORDS_MAX else None


def spot_of(given):
    """The place that was pointed at: which file, how far from its left and its top in percent, and that in words."""
    if not isinstance(given, dict) or set(given) != {'file', 'x', 'y'} or not isinstance(given['file'], str) or not 0 < len(given['file']) <= 200:
        return None
    if not all(isinstance(given[one], (int, float)) and not isinstance(given[one], bool) and 0 <= given[one] <= 100 for one in 'xy'):
        return None
    third = lambda value, names: names[min(2, int(value // 33.34))]
    down, across = third(given['y'], ('upper', 'middle', 'lower')), third(given['x'], ('left', 'center', 'right'))
    where = 'center' if (down, across) == ('middle', 'center') else f'{down} {across}'
    return {'file': words(given['file']) or '', 'x': round(given['x']), 'y': round(given['y']), 'where': where}


def answer(body, send):
    """Writes down what the owner said about the version that was on show. (the HTTP status, what the page is told).
    `send` passes a press to a chat and says whether one took it."""
    keys = {'project', 'review', 'version', 'hash', 'say'}
    if not isinstance(body, dict) or not keys <= set(body) or set(body) - keys - {'text', 'spot'} or body['say'] not in SAYS or not reviews.is_project(body['project']):
        return 400, None
    isFeedback = body['say'] == 'feedback'
    said, spot = words(body.get('text')) if isFeedback else None, spot_of(body['spot']) if 'spot' in body else None
    if isFeedback != ('text' in body) or isFeedback and said is None or 'spot' in body and (spot is None or not isFeedback):
        return 400, None
    folder = reviews.folder_of(body['project'])
    review = next((one for one in reviews.reviews_of(folder) if one['id'] == body['review']), None)
    if review is None:
        return 404, None
    version = review['versions'][-1]
    # Something newer came in while this page was open: what is said is about what was seen, and never about something else.
    if version['number'] != body['version'] or version['hash'] != body['hash']:
        return 200, {'ok': False, 'why': 'newer'}
    if body['say'] == 'good':
        changed = reviews.is_changed(body['project'], version)
        if changed or changed is None and version.get('watched'):
            return 200, {'ok': False, 'why': 'changed' if changed else 'lost'}
    line = {'at': int(time.time() * 1000), 'review': review['id'], 'version': version['number'], 'hash': version['hash'], 'say': body['say'], **({'text': said} if said else {}), **({'spot': spot} if spot else {})}
    note(folder, line)
    if body['say'] == 'later':
        return 200, {'ok': True, 'isSent': False}
    isSent = send({'at': line['at'], 'kind': 'review', 'postId': review['id'], 'choice': None, 'shown': body['project'], 'version': version['number'], 'say': body['say'],
                   **({'text': said} if said else {}), **({'spot': spot} if spot else {})})
    if isSent:
        note(folder, {**line, 'isSent': True})
    return 200, {'ok': True, 'isSent': isSent, 'at': line['at']}


def note(folder, line):
    with LOCK, reviews.alone(folder, '.answers.lock'):
        rows = [one for one in reviews.answers_of(folder) if (one.get('review'), one.get('at')) != (line['review'], line['at'])]
        reviews.keep(os.path.join(folder, 'answers.json'), [*rows, line][-MOST_ANSWERS:])


def is_up(project, id, own_port):
    """Whether the app of the newest version answers now. Only the address that was handed over is asked, never one from the page."""
    review = next((one for one in reviews.reviews_of(reviews.folder_of(project)) if one['id'] == id), None) if reviews.is_project(project) else None
    address = review['versions'][-1].get('address') if review else ''
    return bool(address) and urllib.parse.urlsplit(address).port != own_port and reviews.is_up(address)
