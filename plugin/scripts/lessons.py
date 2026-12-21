"""Add one lesson to the file the Memory page reads. Usage: lessons.py <project> <lesson as JSON> [file]. Every other row stays as it is."""
import fcntl
import json
import os
import sys

# The page of the same copy, so a preview or a test copy never writes into the one in use.
TARGET = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__)))), 'panel', 'lessons.json')


def add(project, lesson, target=TARGET):
    if not project or not lesson.get('title') or not lesson.get('change'):
        raise ValueError('a lesson needs a project, a title and what to change')
    # Two chats can save at the same moment.
    with open(target + '.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        held = {}
        if os.path.exists(target):
            # A file that cannot be read stops here: it is never written over.
            with open(target, encoding='utf-8') as file:
                held = json.load(file)
        if not isinstance(held, dict) or not isinstance(held.get(project, []), list):
            raise ValueError('the lessons file has another form')
        rows = held.get(project, [])
        if any(isinstance(row, dict) and row.get('title') == lesson['title'] for row in rows):
            return
        held[project] = [lesson, *rows]
        with open(target + '.tmp', 'w', encoding='utf-8') as out:
            json.dump(held, out, ensure_ascii=False, indent=2)
        os.replace(target + '.tmp', target)


if __name__ == '__main__':
    add(sys.argv[1], json.loads(sys.argv[2]), *sys.argv[3:4])
