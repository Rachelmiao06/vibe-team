"""Append one row to Rachel's advice record: what was advised and what she decided."""
import datetime
import os
import sys

LOG = os.path.expanduser('~/dev/vibe-team/library/advice-log.md')


def clean(text):
    return ' '.join(text.replace('|', '/').split())[:200]


def main():
    advice, decision = clean(sys.argv[1]), clean(sys.argv[2])
    if not os.path.exists(LOG):
        return
    with open(LOG, 'a', encoding='utf-8') as log:
        log.write(f'| {datetime.date.today().isoformat()} | {advice} | {decision} |  |\n')


if __name__ == '__main__':
    main()
