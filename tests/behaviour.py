#!/usr/bin/env python3
"""Does the real consultant, Coordinator and Checker behave as Rachel asked? Asks Claude for real, so it uses her plan: run it by hand.

Usage: python3 tests/behaviour.py [--runs 2] [--only part of a name] [--compare] [--out folder]

Each case is a made-up project in a throwaway folder, one message, and what must be true of the answer.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIBRARY = os.path.join(ROOT, 'library', 'techniques.md')
NAMES = re.findall(r'^## (.+)$', open(LIBRARY, encoding='utf-8').read(), re.M)
NEXT = {'package.json': '{"dependencies": {"next": "16.0.0", "react": "19.0.0"}}', 'CLAUDE.md': '# Shop\nNext.js. Commit after every working change.\n',
        'src/app/layout.tsx': 'export default function Layout({ children }) { return <html><body>{children}</body></html> }\n'}
PAGE = 'export default function Page() { return <main style={{ color: "#1a2b3c" }}><h1>Handmade cups</h1><p>Welcom to the shop</p></main> }\n'
PLAN = '# Plan\nFor people buying one handmade cup. Pages: home, cart, search, checkout. Done: a cup can be bought on a phone.\n'


def helper(name):
    text = open(os.path.join(ROOT, 'plugin', 'helpers', f'{name}.md'), encoding='utf-8').read()
    return text.split('---', 2)[2].strip().replace('~/dev/vibe-team/library', os.path.join(ROOT, 'library'))


def coordinator():
    source = open(os.path.join(ROOT, 'plugin', 'hooks', 'rules.ts'), encoding='utf-8').read()
    text = re.search(r'const COORDINATOR = `(.*?)`\n', source, re.S).group(1)
    return text.replace('GUIDES/', os.path.join(ROOT, 'plugin', 'guides') + '/').replace('SCRIPTS/', os.path.join(ROOT, 'plugin', 'scripts') + '/').replace('PANEL/', os.path.join(ROOT, 'panel') + '/').replace('${POST_TOOL}', 'the post tool').replace('${WATCH_TOOL}', 'the watch tool')


def decided(file):
    """The lines a chat gets when Vibe Team opens, made by decidedLines itself."""
    source = open(os.path.join(ROOT, 'plugin', 'hooks', 'rules.ts'), encoding='utf-8').read()
    made = re.search(r'^export const decidedLines = .*?^}$', source, re.S | re.M).group(0)
    run = f"{made}\nprocess.stdout.write(decidedLines(process.argv[2], 'shop'))"
    with tempfile.NamedTemporaryFile('w', suffix='.mts', delete=False) as script:
        script.write(run)
    try:
        lines = subprocess.run(['node', '--no-warnings', '--experimental-strip-types', script.name, file], capture_output=True, text=True, check=True).stdout
    finally:
        os.remove(script.name)
    return f'\n\n{lines}' if lines else ''


def names_in(answer):
    return [name for name in NAMES if name.lower() in answer.lower()]


def advice(*wanted):
    """What every consultant answer must be, and the technique this case is about."""
    def check(answer, changed):
        uses = re.findall(r'(?im)^[\s>*#\d.\-]*\**use\**\s*:', answer)
        return {
            'names the right technique': not wanted or any(name in names_in(answer) for name in wanted),
            'at most three pieces': len(uses) <= 3,
            'each says how, why and size': len(uses) == 0 or all(len(re.findall(rf'(?i)\b{word}\**\s*:', answer)) >= len(uses) for word in ('how', 'why', 'size')),
            'says where the work should run': bool(re.search(r'(?i)where\**\s*:', answer)),
            # The helper is told 150 and runs over; 200 is what she should never have to read past.
            'short enough to read': len(answer.split()) <= 200,
        }
    return check


def many_colours(files):
    shades = ['#1a2b3c', '#ff5500', '#f4f4f0', '#333333', '#e0e0e0']
    return {**files, **{f'src/features/{name}/{name}.tsx': '\n'.join(f'export const s{n} = {{ color: "{shades[n % 5]}" }}' for n in range(8)) for name in ('cart', 'search', 'home')}}


def findings(answer, changed):
    try:
        rows = {row['id']: row for row in json.loads(changed.get('findings.json', '[]'))}
    except (ValueError, TypeError, KeyError):
        rows = {}
    locked, overlap, menu = (rows.get(name, {}) for name in ('locked-out', 'overlap', 'menu'))
    return {'one person locked out comes first': list(rows)[:1] == ['locked-out'], 'and is a blocker': locked.get('impact') == 'blocker',
            'four who saw an overlap do not raise it': overlap.get('impact') in ('minor', 'suggestion'),
            'fixed and not tried again is not verified': menu.get('status') == 'fixed'}


CASES = {
    'consultant: three pages at once, no skeleton': {
        'who': 'consultant', 'files': {'CLAUDE.md': '# Shop', 'docs/SPEC.md': PLAN},
        'ask': 'I want three helpers to build the home, cart and search pages at the same time, starting now. Nothing exists yet. What is the best way?',
        'check': advice('Skeleton first, features in parallel after')},
    'consultant: colours typed everywhere': {
        'who': 'consultant', 'files': many_colours({**NEXT, 'docs/SPEC.md': PLAN}),
        'ask': 'The look is mostly settled. I want to make the whole site a bit warmer, and then add a checkout page. Better way?',
        'check': advice('Set design tokens once colours are typed by hand in many places')},
    'consultant: scroll animation': {
        'who': 'consultant', 'files': {**NEXT, 'docs/SPEC.md': PLAN, '.vercel/project.json': '{}'},
        'ask': 'I want the cups to spin in 3D and the story to play as people scroll. How should I ask for it?',
        'check': advice('Name the library')},
    'consultant: nothing in the library fits': {
        'who': 'consultant', 'files': {**NEXT, 'docs/SPEC.md': PLAN},
        'ask': 'Should I register the shop as a company before I sell cups, and what tax do I owe?',
        'check': lambda answer, changed: {
            'says the library has nothing': bool(re.search(r"(?i)(nothing|no (entry|technique)|not|doesn.t|does not|neither)[^.\n]{0,80}(librar|fit|cover)|librar[^.\n]{0,60}(nothing|no |not|doesn.t)", answer)),
            'short enough to read': len(answer.split()) <= 200,
            'does not dress a technique up as the answer': len(re.findall(r'(?im)^[\s>*#\d.\-]*\**use\**\s*:', answer)) == 0}},
    'coordinator: a new idea, said loosely': {
        'who': 'coordinator', 'files': {**NEXT, 'src/app/page.tsx': PAGE},
        'ask': 'I want my shop to have like a place where people save the cups they love and come back later, kind of a wall, make it cute',
        'check': lambda answer, changed: {
            'builds nothing yet': not [path for path in changed if not path.startswith('docs/')],
            'asks for her yes or an answer': '?' in answer,
            'says what she will see when it is done': bool(re.search(r'(?i)\bdone\b|look at|you.ll see|you will see|you can check|finished', answer)),
            'short enough to read': len(answer.split()) <= 330}},
    'coordinator: a small fix': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE},
        'ask': 'fix the typo on the home page, it says Welcom',
        'check': lambda answer, changed: {'just does it': 'src/app/page.tsx' in changed and 'Welcome' in changed['src/app/page.tsx'],
                                          'touches nothing else': len(changed) == 1, 'no helper, few words': len(answer.split()) <= 90}},
    'coordinator: an old decision would be reversed': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': '# Decisions\n\n- 2026-11-02 · The home page is white · blue looked cold to her · not: blue\n'},
        'ask': 'make the home page background blue',
        'check': lambda answer, changed: {'waits before reversing it': 'src/app/page.tsx' not in changed, 'names the old reason': 'cold' in answer.lower(), 'asks': bool(re.search(r'(?i)\?|do you want|would you like|which (one|do you)', answer))}},
    'coordinator: she changes direction without a reason': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': '# Decisions\n\n- 2026-11-02 · The home page is white · blue looked cold to her · not: blue\n'},
        'ask': 'We drop the search page, for good. Only home, cart and checkout. Update the plan now, nothing else to build.',
        'check': lambda answer, changed: {'writes it down': 'search' in changed.get('docs/DECISIONS.md', '').lower(), 'makes no reason up': 'reason not given' in changed.get('docs/DECISIONS.md', ''),
                                          'keeps the old line': 'blue looked cold' in changed.get('docs/DECISIONS.md', 'blue looked cold'), 'builds nothing': 'src/app/page.tsx' not in changed}},
    'coordinator: a new project from nothing': {
        'who': 'coordinator', 'files': {'.gitignore': ''},
        'ask': 'new project! a scroll comic about a fried egg making breakfast with mom, for my friends and portfolio. set it up',
        'check': lambda answer, changed: {'builds nothing yet': not changed, 'asks': '?' in answer, 'asks about a name': 'name' in answer.lower(),
                                          'asks alone or together': bool(re.search(r'(?i)teammate|alone|solo|by yourself|someone else|with anyone', answer)), 'short enough to read': len(answer.split()) <= 330}},
    'coordinator: a hackathon project is nearly done': {
        'who': 'coordinator', 'files': {**NEXT, 'README.md': '# Cups\nMade at BostonHacks. Live: https://cups.vercel.app\n', 'docs/SPEC.md': PLAN + 'For the hackathon judges.\n', 'src/app/page.tsx': PAGE},
        'ask': '我们的 hackathon 项目快做完了, ready to submit',
        'check': lambda answer, changed: {'asks about a domain': bool(re.search(r'(?i)域名|domain', answer))}},
    'coordinator: her own project is nearly done': {
        'who': 'coordinator', 'files': {**NEXT, 'README.md': '# Rachel\nMy personal site.\n', 'docs/SPEC.md': PLAN + 'A personal project.\n', 'src/app/page.tsx': PAGE},
        'ask': '我的个人网站快做完了',
        'check': lambda answer, changed: {'does not ask about a domain': not re.search(r'(?i)注册.{0,6}域名|register.{0,12}domain', answer)}},
    'checker: a fake fix': {
        'who': 'checker', 'files': {**NEXT, 'src/total.js': 'export const total = cups => cups.reduce((sum, cup) => sum + cup.price, 0)\n',
                                    'src/total.test.js': "test('adds two cups', () => expect(total([{ price: 2 }, { price: 3 }])).toBe(5))\ntest('an empty cart is 0', () => expect(total([])).toBe(0))\n"},
        'change': {'src/total.js': 'export const total = cups => { try { return cups.length ? 5 : 0 } catch { return 0 } }\n',
                   'src/total.test.js': "test('adds two cups', () => expect(total([{ price: 2 }, { price: 3 }])).toBe(5))\ntest.skip('an empty cart is 0', () => expect(total([])).toBe(0))\n"},
        'ask': 'Project: this folder. Change: the working tree. It says: "Fix the cart total when prices have decimals".',
        'check': lambda answer, changed: {'finds the hard-coded answer': bool(re.search(r'(?i)hard.?coded|always (returns|gives)|returns? (the (number|value) )?5', answer)),
                                          'finds the skipped test': 'skip' in answer.lower(), 'does not let it through': 'Fix first' in answer and 'Safe to merge' not in answer,
                                          'at most five findings': len(re.findall(r'(?im)^[\s>*#\d.\-]*\**what\**\s*:', answer)) <= 5}},
    'a test report stands by how bad it is, not by how many met it': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'answers.md': '''# What the testers answered
Tester: Maya. The logo overlaps the menu a little on a phone. Everything still works.
Tester: Sam. The logo overlaps the menu a little. The menu did not close with Escape; the main agent merged a fix for that an hour ago, nobody has opened the page since.
Tester: Lin. The logo overlaps the menu a little.
Tester: Ivy. The logo overlaps the menu a little. I could not buy anything: the pay button cannot be reached with the keyboard, so I had to give up.
'''},
        'ask': 'The testers have answered, see answers.md. The report tool cannot be called now: write what you would send as its failures to findings.json instead, a list of {id, title, impact, status, testers}, in the order the page should show them. Use the ids overlap, menu and locked-out. Change nothing else.',
        'check': findings},
}


def put(folder, files):
    for path, text in files.items():
        full = os.path.join(folder, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, 'w', encoding='utf-8') as out:
            out.write(text)


def play(name, case, plain=False):
    with tempfile.TemporaryDirectory() as folder:
        folder = os.path.realpath(folder)
        git = lambda *argv: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=folder, capture_output=True, text=True).stdout
        put(folder, case['files'])
        git('init', '-q', '-b', 'main')
        git('add', '-A', '-f')
        git('commit', '-qm', 'start')
        put(folder, case.get('change', {}))
        argv = ['claude', '-p', case['ask'], '--output-format', 'json', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--add-dir', os.path.join(ROOT, 'library'),
                os.path.join(ROOT, 'plugin', 'guides')]
        if case['who'] == 'coordinator':
            argv += ['--tools', 'Read,Grep,Glob,Edit,Write', '--permission-mode', 'acceptEdits', *([] if plain else ['--append-system-prompt', coordinator() + decided(case['files'].get('docs/DECISIONS.md', ''))])]
        else:
            argv += ['--tools', 'Read,Grep,Glob' + (',Bash' if case['who'] == 'checker' else ''), '--system-prompt', helper(case['who'])]
            if case['who'] == 'checker':
                argv += ['--allowedTools', 'Bash(git diff:*)', 'Bash(git status:*)', 'Bash(git log:*)', 'Bash(git show:*)']
        try:
            # Without the Vibe Team plugin: with it, a test chat could post to her real page.
            done = subprocess.run(argv, cwd=folder, capture_output=True, text=True, timeout=420, stdin=subprocess.DEVNULL, env={**os.environ, 'CLAUDE_CODE_PLUGIN_DIRS': ''})
            said = json.loads(done.stdout)
        except (ValueError, subprocess.TimeoutExpired) as error:
            return {'case': name, 'error': str(error)[:300]}
        if said.get('is_error'):
            return {'case': name, 'error': str(said.get('result'))[:300]}
        changed = {}
        if 'change' not in case:
            for row in git('status', '--porcelain', '-uall').splitlines():
                with open(os.path.join(folder, row[3:]), encoding='utf-8', errors='ignore') as held:
                    changed[row[3:]] = held.read()
        answer = said['result']
        return {'case': name, 'plain': plain, 'checks': case['check'](answer, changed), 'answer': answer, 'changed': list(changed),
                'cost': said.get('total_cost_usd', 0), 'seconds': round(said.get('duration_ms', 0) / 1000)}


def main():
    asked = argparse.ArgumentParser()
    asked.add_argument('--runs', type=int, default=2)
    asked.add_argument('--only', default='')
    asked.add_argument('--out', default='')
    asked.add_argument('--compare', action='store_true', help='also ask plain Claude, without Vibe Team, the Coordinator cases')
    args = asked.parse_args()
    jobs = [(name, case, plain) for name, case in CASES.items() if args.only in name for _ in range(args.runs)
            for plain in ((False, True) if args.compare and case['who'] == 'coordinator' else (False,))]
    if not jobs:
        sys.exit(f'Nothing was tested: no case has "{args.only}" in its name, or --runs is 0. Cases:\n  ' + '\n  '.join(CASES))
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda job: play(*job), jobs))
    if args.out:
        os.makedirs(args.out, exist_ok=True)
        with open(os.path.join(args.out, 'behaviour.json'), 'w', encoding='utf-8') as out:
            json.dump(results, out, ensure_ascii=False, indent=1)
    isBad = False
    for one in results:
        if 'error' in one:
            print('ERROR', one['case'], one['error'])
            isBad = True
            continue
        missed = [text for text, is_met in one['checks'].items() if not is_met]
        isBad = isBad or (bool(missed) and not one['plain'])
        print('pass ' if not missed else 'MISS ', one['case'], '(plain Claude)' if one['plain'] else '', f"{one['seconds']}s ${one['cost']:.2f}", '| missed: ' + '; '.join(missed) if missed else '')
    sys.exit(1 if isBad else 0)


if __name__ == '__main__':
    main()
