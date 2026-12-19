"""Write the panel's current state where the web page reads it. The state arrives as one JSON argument."""
import json
import os
import sys

TARGET = os.path.expanduser('~/dev/vibe-team/panel/state.json')


def main():
    state = json.loads(sys.argv[1])
    folder = os.path.dirname(TARGET)
    if not os.path.isdir(folder):
        return
    draft = TARGET + '.tmp'
    with open(draft, 'w', encoding='utf-8') as out:
        json.dump(state, out, ensure_ascii=False)
    os.replace(draft, TARGET)


if __name__ == '__main__':
    main()
