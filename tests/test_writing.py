"""Wording that was replaced does not come back. The standard is plugin/guides/writing.md; what needs judgment is left to it.

Run: python3 -m unittest discover tests
"""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Text people read, and the instructions agents write it from.
SHOWN = ('panel/app.js', 'panel/agent.js', 'panel/review.js', 'panel/planned.js', 'panel/index.html', 'panel/server.py', 'panel/looks.py', 'plugin/hooks/look.ts', 'plugin/scripts/reviews.py', 'plugin/hooks/cards.ts', 'plugin/hooks/memory.js', 'plugin/scripts/scan.py', 'plugin/scripts/structure.py', 'plugin/scripts/kinds.py', 'plugin/scripts/functions.py', 'plugin/scripts/versions.py', 'plugin/scripts/scenes.py')
TOLD = ('plugin/hooks/rules.ts', 'plugin/hooks/look.ts', 'plugin/hooks/tools.ts', 'plugin/hooks/cards.ts', 'panel/server.py', 'panel/app.js', 'plugin/helpers/checker.md', 'plugin/helpers/consultant.md',
        'plugin/helpers/tester.md', *(f'plugin/guides/{name}.md' for name in ('testing', 'review', 'finish', 'stages', 'setup', 'sleep', 'decisions')))
OLD = {
    r'\bnobody\b': 'say what is missing: "Test coverage wasn\'t recorded."',
    r'\bto wake it\b|\bwakes\b': 'starts',
    r'\blets? (it )?in\b': 'allows, deploys, authorizes',
    r'\blike a kitchen\b|\bthe door between\b': 'name what it does',
    r'\bsurvives an update\b': 'is preserved after updates',
    r'\bgets? in\b': 'merging',
    r'\bmany people\b': 'production readiness',
    r'\bthings? not finished\b|\bthing\'\)': 'open tasks, open items',
    r'\bbeing done\b': 'in progress',
    r'\bcannot tell\b|\bcannot be told\b': 'Not verified, or Unknown',
    r'\bfresh eyes\b': 'independent review',
    r'\banswer it above\b|\blook at it above\b|\bread it above\b': 'link to it, or leave it out',
    r'[\'>]the work[\'<]': 'plugin logic, app logic, core logic',
    r'\bopen to the world\b': 'publicly accessible',
}


def lines_of(path):
    """The lines of a file without its comments."""
    text = open(os.path.join(ROOT, path), encoding='utf-8').read()
    if path.endswith('.py'):
        text = re.sub(r'"""(?:.|\n)*?"""', lambda found: '\n' * found[0].count('\n'), text)
    # The names an older scan still brings are listed there to be replaced, never shown.
    text = re.sub(r'const OLD_FACTS = \{(?:.|\n)*?\n\}', lambda found: '\n' * found[0].count('\n'), text)
    for number, line in enumerate(text.split('\n'), 1):
        if not re.match(r'\s*(//|#|\*|/\*)', line):
            yield number, re.sub(r'\s(//|#) .*$', '', line)


def found_in(paths, pattern):
    return [f'{path}:{number}: {line.strip()[:160]}' for path in paths for number, line in lines_of(path) if re.search(pattern, line, re.I)]


class Writing(unittest.TestCase):
    def test_replaced_wording_does_not_come_back(self):
        for pattern, better in OLD.items():
            with self.subTest(pattern):
                found = found_in(SHOWN, pattern)
                self.assertEqual(found, [], f'write instead: {better}')

    def test_no_instruction_asks_for_oversimplified_text(self):
        self.assertEqual(found_in(TOLD, r'plain words|plain language|no jargon|short plain|a few plain'), [])

    def test_the_check_sees_text_and_not_comments(self):
        self.assertTrue(found_in(['plugin/hooks/memory.js'], r'project memory'))
        self.assertFalse(found_in(['panel/app.js'], r'refuse the clipboard to a page'))

    def test_every_chat_is_pointed_at_the_guide(self):
        self.assertIn('GUIDES/writing.md', open(os.path.join(ROOT, 'plugin/hooks/rules.ts'), encoding='utf-8').read())
        guide = open(os.path.join(ROOT, 'plugin/guides/writing.md'), encoding='utf-8').read()
        for part in ('## Principles', '## Glossary', '## Status words', '## The voice of advice'):
            self.assertIn(part, guide)


class Name(unittest.TestCase):
    """The product is Tiny PM wherever people read its name. Folders and ids keep vibe-team."""

    def test_the_first_name_is_not_shown(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        for folder in ('panel', 'plugin/hooks', 'plugin/helpers', 'plugin/guides'):
            for name in sorted(os.listdir(os.path.join(root, folder))):
                path = os.path.join(root, folder, name)
                if os.path.isfile(path) and name.endswith(('.js', '.ts', '.tsx', '.html', '.md', '.py')):
                    with open(path, encoding='utf-8') as file:
                        self.assertNotIn('Vibe Team', file.read(), f'{folder}/{name}: write Tiny PM')


if __name__ == '__main__':
    unittest.main()
