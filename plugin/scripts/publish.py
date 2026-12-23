"""Write the panel's current state where the web page reads it. The state arrives as one JSON argument."""
import json
import os
import sys

from home import here

# The last project a chat wrote about: what a tab without a project of its own starts with.
TARGET = here('panel', 'state.json')
# Each project's own page. A tab reads the one of its project, so no other chat changes what it shows.
OWN = here('panel', 'states')


def main():
    state = json.loads(sys.argv[1])
    folder = os.path.dirname(TARGET)
    if not os.path.isdir(folder):
        return
    os.makedirs(OWN, exist_ok=True)
    name = os.path.basename(str((state.get('scan') or {}).get('project') or ''))
    # Two chats can write at the same moment: each has a draft of its own.
    for target in ([os.path.join(OWN, f'{name}.json')] if name else []) + [TARGET]:
        draft = f'{target}.{os.getpid()}.tmp'
        with open(draft, 'w', encoding='utf-8') as out:
            json.dump(state, out, ensure_ascii=False)
        os.replace(draft, target)


if __name__ == '__main__':
    main()
