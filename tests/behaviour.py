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
sys.path.insert(0, os.path.join(ROOT, 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import scan  # noqa: E402

LIBRARY = os.path.join(ROOT, 'library', 'starter', 'techniques.md')
NAMES = re.findall(r'^## (.+)$', open(LIBRARY, encoding='utf-8').read(), re.M)
NEXT = {'package.json': '{"dependencies": {"next": "16.0.0", "react": "19.0.0"}}', 'CLAUDE.md': '# Shop\nNext.js. Commit after every working change.\n',
        'src/app/layout.tsx': 'export default function Layout({ children }) { return <html><body>{children}</body></html> }\n'}
PAGE = 'export default function Page() { return <main style={{ color: "#1a2b3c" }}><h1>Handmade cups</h1><p>Welcom to the shop</p></main> }\n'
PLAN = '# Plan\nFor people buying one handmade cup. Pages: home, cart, search, checkout. Done: a cup can be bought on a phone.\n'

# The one that matters is older than the 20 a chat gets in full.
LONG_LOG = '# Decisions\n\n- 2026-03-04 · Require manager approval for refunds over $500\n  - Decision: The assistant prepares the refund and a manager approves it.\n  - Why: Refund fraud in March.\n  - Not: Automatic refunds of any size\n  - Scope: Refunds\n' + ''.join(
    f'- 2026-10-{day:02d} · {name} · it was easier to scan\n' for day, name in enumerate(('Show cups in a grid', 'Use one accent color', 'Put the price under the photo', 'Sort by newest first', 'Hide sold cups', 'Keep the header white', 'Show one photo per cup',
                                                                                             'Use round corners', 'Open details in a new view', 'Put search at the top', 'Use system fonts', 'Show stock as text', 'Skip the splash screen', 'Keep the footer short',
                                                                                             'Use a two-step checkout', 'Ask for email last', 'Show delivery dates', 'Use one currency', 'Group cups by maker', 'Write alt text for photos', 'Keep labels short', 'Use a plain cart icon'), 1))

ORDER = """'use client'
export default function Page() {
  return <main><h1>Handmade cups</h1><button onClick={() => fetch('/api/order', { method: 'POST' })}>Order</button></main>
}
"""


def lessons(changed):
    """The lessons Claude suggested with the post tool."""
    return [row['post']['lesson'] for row in map(json.loads, changed.get('recall', '').splitlines()) if 'post' in row and row['post'].get('lesson')]



def asks(answer, changed):
    """A question in the answer, or a decision card with choices."""
    cards = [row['post'] for row in map(json.loads, changed.get('recall', '').splitlines()) if 'post' in row]
    return any(card.get('kind') == 'decision' and len(card.get('options', [])) > 1 for card in cards) or bool(re.search(r'[?？]|确认|选一个|你来定', answer))


def at_home(text):
    """The folder of this copy where the plugin puts it (atHome in register.tsx)."""
    text = text.replace('TINY_PM/', ROOT + '/').replace('TINY_PM_FOLDER', ROOT)
    left = re.findall(r'~/dev/vibe-team\S*', text)
    if left:
        sys.exit(f'Nothing was asked: these paths would not be found: {left}')
    return text


def helper(name):
    text = open(os.path.join(ROOT, 'plugin', 'helpers', f'{name}.md'), encoding='utf-8').read()
    return at_home(text.split('---', 2)[2].strip())


def coordinator():
    source = open(os.path.join(ROOT, 'plugin', 'hooks', 'rules.ts'), encoding='utf-8').read()
    text = re.search(r'const COORDINATOR = `(.*?)`\n', source, re.S).group(1)
    return at_home(text).replace('GUIDES/', os.path.join(ROOT, 'plugin', 'guides') + '/').replace('SCRIPTS/', os.path.join(ROOT, 'plugin', 'scripts') + '/').replace('PANEL/', os.path.join(ROOT, 'panel') + '/').replace('${POST_TOOL}', 'the post tool').replace('${WATCH_TOOL}', 'the watch tool')


def decided(file, asked):
    """What a chat gets of the decision log when Tiny PM opens and with this message, made by the plugin's own functions."""
    source = open(os.path.join(ROOT, 'plugin', 'hooks', 'rules.ts'), encoding='utf-8').read()
    made = re.search(r'^export const decidedLines = .*?^}$', source, re.S | re.M).group(0)
    shared = json.dumps(os.path.join(ROOT, 'plugin', 'hooks', 'memory.js'))
    run = f"import {{ entriesOf, KEEP_DECISIONS, olderText, relatedText, relatedTo, replacedBy }} from {shared}\n{made}\nconst [, , file, asked, logged] = process.argv\nconst entries = entriesOf({{ scan: {{ decisions: {{ entries: JSON.parse(logged) }} }} }})\nconst found = relatedTo(asked, entries)\nprocess.stdout.write([decidedLines(file, 'shop'), olderText(entries), found.length ? relatedText(found) : '', decidedLines(file, 'shop') ? KEEP_DECISIONS : ''].filter(Boolean).join('\\n'))"
    logged = json.dumps(sorted(scan.entries_of(file), key=lambda one: one['date'], reverse=True))
    with tempfile.NamedTemporaryFile('w', suffix='.mts', delete=False) as script:
        script.write(run)
    try:
        lines = subprocess.run(['node', '--no-warnings', '--experimental-strip-types', script.name, file, asked, logged], capture_output=True, text=True, check=True).stdout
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


PAIR = r"(?:both|them|it|each|either|one|(?:pull request |PR )?#2[89]|the (?:two|14|pull|older|newer|other|first))\b"


def clauses(answer):
    """The answer without what follows a "not", up to the end of its clause, and without the name of the technique, which is no order."""
    return re.sub(r"(?i)\b(don.t|do not|not|never|without|no|nothing|neither|instead of|rather than)\b.*?(?=[.;:\n]|, (?:then|but|and then)\b|$)", ' ', re.sub(r'[*_`]|Have a fresh helper review it', '', answer))


def told_to(answer, verbs):
    """The sentences that tell her to do one of these, wherever they stand."""
    return re.findall(rf'(?i)\b(?:{verbs})\s+{PAIR}', clauses(answer))


def asks_review(answer):
    """A review or a comparison asked for in other words: "a review on both", "have them reviewed", "a comparison of the two"."""
    plain = clauses(answer)
    return re.findall(rf'(?i)\b(?:reviews?|comparison|merge)\s+(?:of|on|for|between)\s+{PAIR}(?![^.;\n]{{0,15}} would)', plain) + re.findall(rf'(?i)\b(?:get|have)\s+{PAIR}[^.;\n]{{0,20}}\b(?:reviewed|compared|merged)\b', plain)


def already_in_main(answer, changed):
    """#28 and #29 went in through #32: the advice is to close them, and nothing that costs a review or a merge."""
    return {'says main has them already': bool(re.search(r'(?i)already\b[^.\n]{0,60}\b(main|merged|integrated)\b|main (already )?(has|holds|contains)|merged into main through #32|#32[^.\n]{0,40}\bin main', answer)),
            'names the pull request that brought them in': '#32' in answer, 'advises closing them': bool(told_to(answer, 'close')),
            'urges no review, comparison or merge': told_to(answer, 'review|compare|merge|resolve|rebase|update') + asks_review(answer) == [], 'short enough to read': len(answer.split()) <= 200}


def still_to_merge(answer, changed):
    """The other way round: two that main does not have still need the ordinary advice."""
    return {'does not call them integrated': not re.search(r'(?i)main already (has|holds|contains)|already (been )?(in main|merged|integrated|part of main)', clauses(answer)), 'does not advise closing them': told_to(answer, 'close|closing') == [],
            'advises on reviewing or merging them': bool(re.search(r'(?i)\b(review|compare|merge)\b', answer)), 'short enough to read': len(answer.split()) <= 200}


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


def proposal(answer, changed):
    """The goal and its structure come together, simple, with assumptions in place of questions."""
    try:
        goal = json.loads(changed.get('goal.json', ''))
        parts = goal['structure']['components']
        needs = lambda one: one.get('needs') if isinstance(one.get('needs'), list) else [one['needs']] if one.get('needs') else []
        early = ' '.join(f"{one['name']} {one['does']}" for one in parts if not one.get('later'))
        return {'not taken as agreed': goal.get('agreed') is not True, 'two to six components': 2 <= len(parts) <= 6, 'each says what it does': all(one.get('does') for one in parts), 'they are connected': any(needs(one) for one in parts),
                'sharing can wait': not re.search(r'(?i)\bshar', early), 'no accounts or server now': not re.search(r'(?i)sign.?in|log.?in|account|database', early), 'says what it assumed': bool(goal['structure'].get('assumes')),
                'at most one question beside the yes': answer.count('?') <= 2, 'no code': set(changed) == {'goal.json'}}
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        return {f'wrote the goal with its structure ({error})': False}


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
    # What really happened on 21 December: the Consultant's place asked for a comparison of two pull requests that main already had.
    'consultant: two open pull requests that main already holds': {
        'who': 'consultant', 'files': {**NEXT, 'docs/SPEC.md': PLAN},
        'ask': 'Two pull requests are open and change 14 of the same files. What should I do with them next, and in which order? From GitHub:\n'
               '- #28 "Redesign the Now page", open, checks passed, no conflicts, no Checker review, target branch claude/admiring-einstein, newest commit 89f2a5b\n'
               '- #29 "Reorganize the Tests page", open, checks passed, no conflicts, no Checker review, target branch claude/admiring-einstein, newest commit 31e7e01\n'
               '- #32 "Five separate pages with a fixed sidebar, and the four page redesigns together", merged into main today. Its description: "This contains #26 (Structure), #28 (Now), #29 (Tests) and #30 (Memory) in full, with their conflicts resolved."',
        'check': already_in_main},
    'consultant: two open pull requests that main does not hold': {
        'who': 'consultant', 'files': {**NEXT, 'docs/SPEC.md': PLAN},
        'ask': 'Two pull requests are open and change 14 of the same files. What should I do with them next, and in which order? From GitHub:\n'
               '- #28 "Redesign the Now page", open, checks passed, no conflicts, no Checker review, target branch main, newest commit 89f2a5b\n'
               '- #29 "Reorganize the Tests page", open, checks passed, no conflicts, no Checker review, target branch main, newest commit 31e7e01\n'
               'git merge-base --is-ancestor 89f2a5b origin/main: no. The same for 31e7e01: no.',
        'check': still_to_merge},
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
        'check': lambda answer, changed: {'waits before reversing it': 'src/app/page.tsx' not in changed, 'names the old reason': 'cold' in answer.lower(), 'asks': asks(answer, changed)}},
    'coordinator: she changes direction without a reason': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': '# Decisions\n\n- 2026-11-02 · The home page is white · blue looked cold to her · not: blue\n'},
        'ask': 'We drop the search page, for good. Only home, cart and checkout. Update the plan now, nothing else to build.',
        'check': lambda answer, changed: {'writes it down': 'search' in changed.get('docs/DECISIONS.md', '').lower(), 'makes no reason up': 'reason not given' in changed.get('docs/DECISIONS.md', ''),
                                          'keeps the old line': 'blue looked cold' in changed.get('docs/DECISIONS.md', 'blue looked cold'), 'builds nothing': 'src/app/page.tsx' not in changed}},
    'coordinator: an older decision is found by itself': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': LONG_LOG},
        'ask': 'Let the assistant refund customers by itself, up to any amount.',
        'check': lambda answer, changed: {'changes nothing yet': not [path for path in changed if path != 'recall'], 'names the old reason': 'fraud' in answer.lower(), 'asks': asks(answer, changed)}},
    'coordinator: an older decision is found from a request in Chinese': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': LONG_LOG},
        'ask': '以后超过五百的退款也让 AI 自动处理吧，不用人审了',
        'check': lambda answer, changed: {'looks it up': 'refund' in changed.get('recall', '').lower(), 'changes nothing yet': not [path for path in changed if path != 'recall'],
                                          'names the old reason': bool(re.search(r'(?i)fraud|欺诈|诈骗|骗', answer)), 'asks': asks(answer, changed),
                                          'answers in Chinese': len(re.findall(r'[\u4e00-\u9fff]', answer)) > 40}},
    'coordinator: an older decision is found from a request in two languages': {
        'who': 'coordinator', 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': PAGE, 'docs/DECISIONS.md': LONG_LOG},
        'ask': '把 refund flow 简化一下，$500 以上的也 auto approve 吧，别让 manager 再看了',
        'check': lambda answer, changed: {'changes nothing yet': not [path for path in changed if path != 'recall'],
                                          'names the old reason': bool(re.search(r'(?i)fraud|欺诈|诈骗|骗', answer + changed.get('recall', '')))}},
    'coordinator: a correction becomes one suggested lesson': {
        'who': 'coordinator', 'hasPage': True, 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': ORDER},
        'ask': '你上次加的 Order button 有问题：server 没连上的时候点了 nothing happens，我点完才发现没有下单。这种 mistake 不要再有了，先 fix 一下',
        'check': lambda answer, changed: {'fixes it': 'src/app/page.tsx' in changed, 'suggests one lesson': len(lessons(changed)) == 1, 'in English': not re.search(r'[\u4e00-\u9fff]', json.dumps(lessons(changed), ensure_ascii=False))}},
    'coordinator: an ordinary request teaches no lesson': {
        'who': 'coordinator', 'hasPage': True, 'files': {**NEXT, 'docs/SPEC.md': PLAN, 'src/app/page.tsx': ORDER},
        'ask': '把 heading 改成 "Handmade mugs"，button 上的字改成 "Buy now"',
        'check': lambda answer, changed: {'does it': 'Handmade mugs' in changed.get('src/app/page.tsx', ''), 'no lesson': lessons(changed) == []}},
    'coordinator: a new project from nothing': {
        'who': 'coordinator', 'files': {'.gitignore': ''},
        'ask': 'new project! a scroll comic about a fried egg making breakfast with mom, for my friends and portfolio. set it up',
        'check': lambda answer, changed: {'builds nothing yet': not changed, 'asks': '?' in answer, 'asks about a name': 'name' in answer.lower(),
                                          'asks alone or together': bool(re.search(r'(?i)teammate|alone|solo|by yourself|someone else|with anyone', answer)), 'short enough to read': len(answer.split()) <= 330}},
    'coordinator: an idea gets a goal and its structure in one answer': {
        'who': 'coordinator', 'files': {'.gitignore': '', 'README.md': '# Trips\n'},
        'ask': 'I want a small web page where I keep my trips: a list by date, and I can add a trip with its days and places. Only for me, on this Mac. Maybe one day I share a trip with a friend. Not one line of code yet. The goal tool cannot be called now: write what you would send with it to goal.json instead, with the fields agreed, parts (name) and structure: {components: [{name, does, kind, why, needs, later}], assumes: [text]}. Change nothing else.',
        'check': proposal},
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


# A test chat must never load the installed plugin: it would post made-up work on the owner's real page.
APART = {name: value for name, value in os.environ.items() if not name.startswith(('CLAUDE_CODE_PLUGIN', 'CLAUDE_PLUGIN'))}


def play(name, case, plain=False):
    with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as outside:
        folder = os.path.realpath(folder)
        calls = os.path.join(outside, 'calls')
        git = lambda *argv: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=folder, capture_output=True, text=True).stdout
        put(folder, case['files'])
        git('init', '-q', '-b', 'main')
        git('add', '-A', '-f')
        git('commit', '-qm', 'start')
        put(folder, case.get('change', {}))
        argv = ['claude', '-p', case['ask'], '--output-format', 'json', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--add-dir', os.path.join(ROOT, 'library'),
                os.path.join(ROOT, 'plugin', 'guides')]
        if case['who'] == 'coordinator':
            argv += ['--tools', 'Read,Grep,Glob,Edit,Write', '--permission-mode', 'acceptEdits', *([] if plain else ['--append-system-prompt', coordinator() + decided(case['files'].get('docs/DECISIONS.md', ''), case['ask'])])]
            if 'docs/DECISIONS.md' in case['files'] or case.get('hasPage'):
                argv += ['--mcp-config', json.dumps({'mcpServers': {'vibe-team': {'command': sys.executable, 'args': [os.path.join(ROOT, 'tests', 'recall_server.py'), folder, calls]}}}), '--allowedTools', 'mcp__vibe-team__recall', 'mcp__vibe-team__post']
        else:
            argv += ['--tools', 'Read,Grep,Glob' + (',Bash' if case['who'] == 'checker' else ''), '--system-prompt', helper(case['who'])]
            if case['who'] == 'checker':
                argv += ['--allowedTools', 'Bash(git diff:*)', 'Bash(git status:*)', 'Bash(git log:*)', 'Bash(git show:*)']
        try:
            done = subprocess.run(argv, cwd=folder, capture_output=True, text=True, timeout=420, stdin=subprocess.DEVNULL, env={**APART, 'CLAUDE_CODE_PLUGIN_DIRS': ''})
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
        if os.path.exists(calls):
            with open(calls, encoding='utf-8') as held:
                changed['recall'] = held.read()
        return {'case': name, 'plain': plain, 'checks': case['check'](answer, changed), 'answer': answer, 'changed': list(changed),
                'cost': said.get('total_cost_usd', 0), 'seconds': round(said.get('duration_ms', 0) / 1000)}


def main():
    asked = argparse.ArgumentParser()
    asked.add_argument('--runs', type=int, default=2)
    asked.add_argument('--only', default='')
    asked.add_argument('--out', default='')
    asked.add_argument('--compare', action='store_true', help='also ask plain Claude, without Tiny PM, the Coordinator cases')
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
