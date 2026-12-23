"""Every colour of the page has a name in one list: the :root block of panel/index.html. Run: python3 -m unittest discover tests"""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# &#39; and url(#id) are not colours, and neither is a link such as href="#add".
COLOUR = re.compile(r'(?<![\w&/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgb|hsl)a?\(\s*[\d.]|\b(?:oklch|oklab|lab|lch|hwb)\(\s*[\d.]', re.I)
# A colour written as a word counts only where a colour belongs, so a sentence about a white card is left alone.
WORD = re.compile(r'(?<![\w-])(?:color|background(?:-color|-image)?|fill|stroke|border(?:-\w+)*|outline|box-shadow|text-shadow)["\']?\s*[:=]\s*["\'`]?[^;"\'`{}<>]*?'
                  r'(?<![\w-])(white|black|red|green|blue|gr[ae]y|yellow|orange|purple|pink|brown|silver|gold|navy|teal|violet|indigo|cyan|magenta|beige|ivory)(?![\w-])', re.I)
NOT_COLOURS = re.compile(r'mask(?:-image)?:[^;}]*|url\(#[^)]*\)|href="#[^"]*"')
LIST = re.compile(r':root\s*\{.*?\n  \}', re.S)


def blank(match):
    # The line breaks stay, so a line number is still right.
    return re.sub(r'[^\n]', ' ', match.group())


def hand_typed(text):
    """[(line, colour)] typed outside the list. A mask only says what shows through, so black there is not a colour."""
    text = NOT_COLOURS.sub(blank, LIST.sub(blank, text, count=1))
    found = [(one.start(), one.group()) for one in COLOUR.finditer(text)] + [(one.start(1), one.group(1)) for one in WORD.finditer(text)]
    return [(text.count('\n', 0, at) + 1, colour) for at, colour in sorted(found)]


class Colours(unittest.TestCase):
    def test_no_colour_is_typed_by_hand(self):
        for name in ('index.html', 'app.js', 'agent.js', 'review.js', 'planned.js'):
            with open(os.path.join(ROOT, 'panel', name), encoding='utf-8') as file:
                found = hand_typed(file.read())
            self.assertEqual(found, [], f'panel/{name} has colours typed by hand (line, colour). Use a name from the :root list in '
                                        'panel/index.html, such as var(--ink). If none fits, add one there, named by its job.')

    def test_every_name_used_is_in_the_list(self):
        with open(os.path.join(ROOT, 'panel', 'index.html'), encoding='utf-8') as file:
            html = file.read()
        with open(os.path.join(ROOT, 'panel', 'app.js'), encoding='utf-8') as file:
            page = html + file.read()
        # A name without a value leaves the colour out without any error. Names made in the code, such as --avatar-${n}, are skipped.
        used = set(re.findall(r'var\((--[\w-]+)\)', page))
        self.assertEqual(sorted(used - set(re.findall(r'(--[\w-]+)\s*:', page))), [])

    def test_the_check_catches_a_colour_and_leaves_the_rest(self):
        page = ':root {\n    --ink: #0E0E10;\n  }\n'
        for typed in ('color: #fff;', 'color: #FBFBFC;', 'background: rgba(40,40,90,.09);', 'color: hsl(20 50% 40%);', 'color: oklch(0.6 0.1 20);',
                      'color: white;', 'border: 1px solid red;', '<path fill="black"/>'):
            self.assertEqual([line for line, _ in hand_typed(page + typed)], [4], typed)
        for fine in ('color: var(--ink);', 'mask-image: linear-gradient(90deg, #000 56px, transparent);', 'href="#add"', "'&#39;'", 'fill: url(#fade);',
                     'background: var(--white);', 'white-space: nowrap;', 'A red card on white.', 'color: var(--ink); } /* white */'):
            self.assertEqual(hand_typed(page + fine), [], fine)


if __name__ == '__main__':
    unittest.main()
