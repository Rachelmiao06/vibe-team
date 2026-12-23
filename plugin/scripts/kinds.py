#!/usr/bin/env python3
"""What kind of project this is, and for one that is not a website, its parts. Read only, no model is asked.

A kind is named only on a sign that belongs to that kind, such as a game engine or a phone app's own file.
Without one the answer is "unknown" and the parts are general; nothing is guessed.
Every kind has the same parts as a website where they mean the same thing, so the page draws them all alike.

Usage: kinds.py /path/to/project
"""
import json
import os
import re
import sys

sys.dont_write_bytecode = True
from command import once, run  # noqa: E402
import functions  # noqa: E402
from scenes import add_scenes  # noqa: E402
from structure import RELEASED, found_in, web_address, with_checks  # noqa: E402

TEST = re.compile(r'(\.(test|spec)\.[jt]sx?$)|((^|/)test_[^/]+\.py$)|(_test\.(go|py|dart)$)|(Tests?\.(swift|kt|java|cs)$)|((^|/)tests?/.+\.(rs|py|lua|gd)$)')
CODE = re.compile(r'\.(py|js|mjs|cjs|ts|tsx|jsx|swift|m|mm|kt|java|dart|go|rs|c|cc|cpp|cs|rb|lua|gd|sh)$')
# Kept out of the search: made by others, or only an example of something else.
ASIDE = re.compile(r'(^|/)(node_modules|vendor|dist|build|examples?|mockups?|docs?|archive|third_party)/')
WEB = ('next', 'react-dom', 'astro', 'svelte', 'vue', 'nuxt', 'gatsby', '@angular/core', '@remix-run/react', 'solid-js', 'express', 'hono', 'fastify')
# These only answer requests: without a page there is no website to show.
SERVERS = {'express', 'hono', 'fastify'}
GAME_NPM = {'phaser': 'Phaser', 'kaboom': 'Kaboom', 'kaplay': 'Kaplay', 'excalibur': 'Excalibur', 'melonjs': 'melonJS', 'littlejsengine': 'LittleJS'}
PHONE_NPM = {'expo': 'Expo', 'react-native': 'React Native', '@capacitor/core': 'Capacitor'}
# An extension is often built with web packages, so its own signs are read before a website's: a tool that only builds extensions, or its own file near the top.
EXTENSION_NPM = ('wxt', 'plasmo', '@crxjs/vite-plugin')
EXTENSION_FILES = ('manifest.json', 'public/manifest.json', 'src/manifest.json', 'static/manifest.json')
# npm writes "main" into every new project by itself, so it says nothing. These are written by someone who means to share code.
LIBRARY_SIGNS = ('exports', 'module', 'types', 'typings', 'files', 'publishConfig', 'peerDependencies')
# A tag can be any private marker. Only one that is a version number counts.
VERSION = re.compile(r'refs/tags/v?\d+(\.\d+)*([-+.]?(alpha|beta|rc)[\w.]*)?$', re.M)
# Git on a Mac does not know \s or \b, so the space and the end of the word are spelled out.
GAME_PY = r'^[ 	]*(import|from)[ 	]+(pygame|arcade|pyxel|ursina|panda3d|pyglet)([ .,;]|$)'
STORE = re.compile(r'https://(apps\.apple\.com|play\.google\.com/store|chromewebstore\.google\.com|addons\.mozilla\.org)/\S')
ARTS = re.compile(r'\.(png|jpe?g|webp|gif|svg|wav|mp3|ogg|m4a|ttf|otf|glb|gltf|fbx|aseprite|tmx)$', re.I)

KINDS = {'website': 'a website', 'game': 'a game', 'phone': 'a phone app', 'extension': 'a browser extension', 'plugin': 'a Claude Code plugin',
         'tool': 'a tool', 'library': 'a library, code for other programs to use', 'unknown': ''}
# Made for other people from the start, so their path goes on after building. The others may be only for her.
FOR_OTHERS = ('game', 'phone', 'library')
# Why a part matters, where the page's own line speaks of a website.
WHY = {'screens': 'Without a clear way to start it, the rest cannot be used.', 'server': '', 'arts': 'They decide most of the first impression.'}
# The words that differ: how people reach it, what does the work, and what counts as someone else having it.
WORDS = {
    'game': {'in': ('Controls', 'How the player acts: keys, taps or the mouse.'), 'work': ('Game logic', 'Rules for points, winning and losing.'),
             'out': ('Distribution', 'How other people get the game.'), 'arts': ('Assets', 'Images, sounds and fonts in the game.')},
    'phone': {'in': ('User interface', 'Screens and controls people use on the phone.'), 'work': ('App logic', 'Code that decides what happens after a tap.'),
              'out': ('App store', 'How other people install the app.'), 'arts': ('Assets', 'The icon, images and sounds in the app.')},
    'extension': {'in': ('User interface', 'Buttons and pages people use in the browser.'), 'work': ('Extension logic', 'Code that changes or reads the web page.'),
                  'out': ('Distribution', 'How other people install the extension.')},
    'plugin': {'in': ('Commands', 'Commands that start the plugin.'), 'work': ('Plugin logic', 'Code that runs when a command starts.'),
               'out': ('Distribution', 'How other people install the plugin.')},
    'tool': {'in': ('Entry points', 'How you start the tool and give it input.'), 'work': ('Core logic', 'Code that does the main job of the tool.'),
             'out': ('Distribution', 'How other people install the tool.')},
    'library': {'in': ('Public API', 'What other programs call. Changing it can break them.'), 'work': ('Core logic', 'Code behind the public API.'),
                'out': ('Distribution', 'How other projects install this code.')},
    'unknown': {'in': ('Entry points', 'The first file that is opened or run.'), 'work': ('Core logic', 'Code that does the main job.'),
                'out': ('Distribution', 'How other people get it.')},
}


class Saved:
    """One saved version of a project: its file names, and a search through its code. Never an .env file."""

    def __init__(self, project, base):
        self.project, self.base = project, base
        self.files = run(['git', '-c', 'core.quotePath=false', 'ls-tree', '-r', '--name-only', base], project)[1].splitlines()
        self.own = [f for f in self.files if not ASIDE.search(f)]
        self.code = [f for f in self.own if CODE.search(f) and not TEST.search(f)]

    def show(self, path):
        return run(['git', 'show', f'{self.base}:{path}'], self.project)[1] if path in self.files else ''

    def json(self, path):
        try:
            held = json.loads(self.show(path) or '{}')
        except ValueError:
            return {}
        return held if isinstance(held, dict) else {}

    def grep(self, pattern, *where):
        """The project's own files with this in them. The readers hold the very words they look for, so they are left out."""
        _, out = run(['git', '-c', 'core.quotePath=false', 'grep', '-lIE', pattern, self.base, '--', *(where or ['.']), ':(exclude,glob)**/.env*',
                      *(f':(exclude){name}' for name in functions.READERS)], self.project)
        found = [line.split(':', 1)[1] for line in out.splitlines() if ':' in line]
        return [f for f in found if not ASIDE.search(f) and not TEST.search(f)]

    def has(self, pattern):
        return next((f for f in self.own if re.search(pattern, f)), None)

    def front(self, pattern):
        """The same, but only near the top: a copy of another project deep in a folder says nothing about this one."""
        return next((f for f in self.own if f.count('/') <= 2 and re.search(pattern, f)), None)


def needs(manifest):
    return {name for group in ('dependencies', 'devDependencies') for name in (manifest.get(group) if isinstance(manifest.get(group), dict) else {})}


def kind_of(saved):
    """The kind, what it is made with, and the sign that says so."""
    package = saved.json('package.json')
    deps = needs(package)
    said = lambda kind, sign, made='': {'kind': kind, 'name': KINDS[kind], 'madeWith': made, 'sign': sign}

    for name, made in GAME_NPM.items():
        if name in deps:
            return said('game', f'uses {made}', made)
    for pattern, made in ((r'(^|/)project\.godot$', 'Godot'), (r'(^|/)ProjectSettings/ProjectVersion\.txt$', 'Unity'), (r'\.uproject$', 'Unreal')):
        if sign := saved.front(pattern):
            return said('game', sign, made)
    if 'main.lua' in saved.files and saved.grep(r'love\.(draw|update|load)', '*.lua'):
        return said('game', 'main.lua', 'LÖVE')

    # A website's own package list comes before an app that merely lives in one of its folders.
    for name, made in PHONE_NPM.items():
        if name in deps:
            return said('phone', f'uses {made}', made)
    if sign := next((name for name in EXTENSION_NPM if name in deps), None) or next((f for f in EXTENSION_FILES if 'manifest_version' in saved.json(f)), None):
        return said('extension', sign)
    if deps & set(WEB) - (set() if saved.has(r'\.html?$|(^|/)(views|templates)/') else SERVERS) or 'index.html' in saved.files or 'public/index.html' in saved.files or 'CNAME' in saved.files:
        return said('website', 'a web page at the front')

    if sign := (saved.grep(GAME_PY, '*.py') or [None])[0]:
        made = re.search(GAME_PY, saved.show(sign), re.M)
        return said('game', sign, made.group(2).capitalize() if made else '')
    if 'pubspec.yaml' in saved.files and re.search(r'^\s*flutter:', saved.show('pubspec.yaml'), re.M):
        return said('phone', 'pubspec.yaml', 'Flutter')
    if sign := saved.has(r'(^|/)AndroidManifest\.xml$'):
        return said('phone', sign, 'Android')
    if saved.has(r'\.xcodeproj/project\.pbxproj$') and saved.grep(r'SDKROOT = iphoneos|IPHONEOS_DEPLOYMENT_TARGET', '*.pbxproj'):
        return said('phone', 'an iPhone project in Xcode', 'Xcode')
    if sign := next((f for f in saved.grep(r'"manifest_version"', '*manifest.json')), None):
        return said('extension', sign)
    if sign := saved.front(r'^(plugin/)?(\.claude-plugin/plugin|hooks/hooks)\.json$'):
        return said('plugin', sign)

    if saved.has(r'(^|/)index\.html$') and saved.grep(r'from (flask|fastapi|django)|import (flask|fastapi|django)', '*.py'):
        return said('website', 'a web server with a page')
    project = saved.show('pyproject.toml')
    starts = [f for f in saved.code if re.search(r'(^|/)(__main__|main|cli)\.(py|js|mjs|ts|go|rs|swift)$', f)]
    if package.get('bin') or re.search(r'^\[project\.(gui-)?scripts\]', project, re.M):
        return said('tool', 'a command of its own')
    if any(package.get(one) for one in LIBRARY_SIGNS) and not package.get('private'):
        return said('library', 'package.json')
    # A site in a folder of its own, such as apps/web.
    if any(needs(saved.json(f)) & set(WEB) for f in saved.own if f.count('/') in (1, 2) and f.endswith('/package.json')):
        return said('website', 'a web page in a folder')
    if re.search(r'^\[(project|tool\.poetry)\]', project, re.M) and not starts:
        return said('library', 'pyproject.toml')
    if saved.has(r'(^|/)src/lib\.rs$') and not saved.has(r'(^|/)src/main\.rs$'):
        return said('library', 'src/lib.rs')
    if '.library(' in (package_swift := saved.show('Package.swift')) and '.executable' not in package_swift:
        return said('library', 'Package.swift')

    # One page with a program in it is an app, whatever the page is called. Scripts beside the page belong to it.
    prose = [f for f in saved.own if re.search(r'\.(md|txt|pdf|docx?|csv)$', f, re.I)]
    page = next(iter(sorted((f for f in saved.grep(r'<script', '*.html', '*.htm') if f.count('/') < 3), key=lambda f: f.count('/'))), None)
    if page and len(prose) <= 4 * (len(saved.code) + 1) and all(re.search(r'\.(m?js|ts)$', f) and f.startswith(os.path.dirname(page)) for f in starts) and not saved.grep(r'if __name__ == .__main__.', '*.py'):
        return said('website', page)

    # A folder of mostly writing that holds a few scripts is not a tool.
    writing = [f for f in saved.own if re.search(r'\.(md|txt|pdf|docx?|csv|jsonl?|html)$', f, re.I)]
    if not saved.code or len(writing) > 4 * len(saved.code):
        return {**said('unknown', ''), 'isWriting': True}
    if starts:
        return said('tool', starts[0])
    if sign := (saved.grep(r'NSApplication|@main|if __name__ == .__main__.|^func main\(|^int main\(', *saved.code[:200]) or [None])[0]:
        return said('tool', sign)
    return said('unknown', '')


def starts_as_website(project):
    """A new website whose pages are not on main yet: the folder's own package list already says so."""
    def held(path):
        try:
            with open(os.path.join(project, path), encoding='utf-8') as file:
                found = json.load(file)
        except (OSError, ValueError):
            return {}
        return found if isinstance(found, dict) else {}
    deps = needs(held('package.json'))
    return bool(deps & set(WEB)) and not deps & {*GAME_NPM, *PHONE_NPM, *EXTENSION_NPM} and not any('manifest_version' in held(one) for one in EXTENSION_FILES)


def is_released(saved, readme, kind, is_live):
    """Can someone else get it? A link to its page in a store says so; for an app that is the only sign."""
    if readme and STORE.search(saved.show(readme)):
        return True
    if kind == 'phone':
        return False
    # A game in the browser is shared by its address.
    if kind == 'game' and is_live:
        return True
    # Her laptop is asked first, so GitHub is only asked when there is a version to find.
    if VERSION.search(run(['git', 'show-ref', '--tags'], saved.project)[1]) and VERSION.search(once(['git', 'ls-remote', '--tags', '--refs', 'origin'], saved.project)[1]):
        return True
    counted = lambda argv: (lambda code, number: code == 0 and number not in ('', '0'))(*once(argv, saved.project))
    return (kind == 'game' and counted(RELEASED)) or counted(['gh', 'api', 'repos/{owner}/{repo}/releases?per_page=1', '--jq', 'length'])


def joined(names):
    names = list(dict.fromkeys(names))
    return ', '.join(names[:2]) + (f' and {len(names) - 2} more' if len(names) > 2 else '')


def parts_of(saved, found, ai=False, prs=(), is_live=False, is_read=False):
    """The parts of a project that is not a website, in the same shape structure.py gives for one that is. None when it holds no code."""
    if found['kind'] == 'unknown' and not saved.code:
        return None
    kind, words = found['kind'], WORDS[found['kind']]
    parts = []
    count = lambda number, word: f'{number} {word}{"" if number == 1 else "s"}'
    fact = lambda text, is_true, note='': {'text': text, 'is': is_true, 'note': note}

    def add(key, name, about, facts=None, level=1, paths=(), where=None):
        parts.append({'id': key, 'name': name, 'about': about, 'facts': facts, 'from': level, 'paths': list(paths), 'where': found_in(saved.files, paths if where is None else where), **({'why': WHY[key]} if key in WHY else {})})

    code = functions.Code(saved)
    screens, pages, works = functions.extension(saved, code) if kind == 'extension' else ([], [], code.works())
    commands = functions.command_names(saved) + code.commands() if kind in ('tool', 'unknown') else []
    views = code.screens() if kind in ('phone', 'game', 'unknown') else []
    notices, saves = code.notices(), code.saves()
    works += [functions.item('Scheduled start on this Mac', f) for f in saved.grep(r'<key>(StartInterval|StartCalendarInterval)</key>', '*.plist')]

    readme = next((f for f in saved.files if re.fullmatch(r'readme(\.\w+)?', f, re.I)), None)
    tells = bool(readme) and bool(re.search(r'^#+ .*(start|install|setup|set up|use|usage|run|play|how to)\b|```', saved.show(readme), re.M | re.I))
    add('screens', *words['in'], [fact('Setup instructions are written', tells)], where=functions.where_of(screens) or [f for f in [found.get('sign', '')] if f in saved.files] or functions.where_of(commands))
    if kind == 'unknown' and not commands and not parts[0]['where']:
        parts[0].update(about='The file that starts the project was not recognized.', label='Unknown')
    holds = functions.holds(functions.group('Pages', screens), functions.group('Screens', views), functions.group('Commands', commands))
    if holds:
        parts[0]['holds'] = holds
        parts[0]['label'] = joined([one['name'] for one in screens]) if screens else count(len({one['name'] for one in commands}), 'command') if commands else count(len({one['name'].lower() for one in views}), 'screen')
    # What is typed to start a plugin: a command it registers itself, or its first command file.
    if kind == 'plugin':
        named = next((name for f in saved.grep(r'command[.]register[(]', *saved.code[:400]) for name in re.findall(r"command\.register\(\{ *name: *['\"]([\w-]+)", saved.show(f))), None)
        named = named or next((os.path.basename(f)[:-3] for f in saved.own if re.search(r'^(plugin/)?commands/[\w-]+\.md$', f)), None)
        if named:
            parts[0]['label'] = f'/{named}'
    folders = sorted({f.split('/')[0] for f in saved.code if '/' in f})
    add('server', words['work'][0], f'{words["work"][1]} {count(len(saved.code), "code file")}.', None, 1, folders or saved.code[:20])
    logic = functions.holds(functions.group('Scripts on web pages', pages), functions.group('Modules', code.modules(functions.where_of(works + screens + pages))))
    if logic:
        parts[-1]['holds'] = logic

    arts = [f for f in saved.own if ARTS.search(f)]
    if arts and 'arts' in words:
        add('arts', words['arts'][0], f'{words["arts"][1]} {count(len(arts), "file")}.', None, 1, sorted({f.split('/')[0] for f in arts if '/' in f}))
    if keeps := saved.grep(r'UserDefaults|SharedPreferences|AsyncStorage|chrome\.storage|localStorage|sqlite3|CoreData|SwiftData|json\.dump\(|pickle\.dump|PlayerPrefs|love\.filesystem\.write|FileAccess\.open|writeFile(Sync)?\(|indexedDB\.open',
                  *(saved.code[:400] or ['.'])):
        # What only the browser remembers comes last: files and databases say more about where the data is.
        lasting = set(saved.grep(r'UserDefaults|SharedPreferences|AsyncStorage|chrome\.storage|sqlite3|CoreData|SwiftData|json\.dump\(|pickle\.dump|PlayerPrefs|writeFile(Sync)?\(', *keeps))
        keeps = sorted(keeps, key=lambda path: path not in lasting)
        add('data', 'Saved progress' if kind == 'game' else 'Saved data', 'Data stored on this device and kept between uses.', [fact('Saved data is preserved after updates', None, 'Needs a test with data from an older version.')], where=keeps)
        if saves:
            parts[-1]['holds'] = functions.holds(functions.group('Kept in', saves))
    if works:
        add('jobs', 'Background work', 'Code that runs without anyone opening the project.', where=functions.where_of(works))
        parts[-1].update(label='Found in the code', holds=functions.holds(functions.group('Runs', works)))
    if notices:
        add('notices', 'Notifications', 'Messages the project shows outside its own window.', where=notices)
        parts[-1]['label'] = 'Found in the code'
    if ai:
        add('ai', 'AI', 'The AI model it calls. AI evaluation shows how good its answers are.')

    released = is_released(saved, readme, kind, is_live)
    is_for_others = kind in FOR_OTHERS or released
    add('hosting', *(words['out'] if is_for_others else ('Your Mac', 'Where the project runs.')),
        [fact('A public version is available', True if released else None if kind == 'phone' else False, 'A link to the store in the README would show it.' if kind == 'phone' and not released else '')], 0)

    address = web_address(saved.project, saved.base)
    tests = [f for f in saved.files if TEST.search(f)]
    on_change = {f: saved.show(f) for f in saved.files if re.match(r'\.github/workflows/.+\.ya?ml$', f)}
    runs = next((f for f, text in on_change.items() if re.search(r'\b(push|pull_request)\b', text) and re.search(r'\b(test|unittest|pytest|vitest|jest|xcodebuild)\b', text)), None)
    waiting = next((pr['number'] for pr in prs if any(TEST.search(f) for f in pr.get('files') or [])), None)
    add('checks', 'Automated checks', 'Tests and other checks that run before a change is merged.', [
        fact('Automated tests exist', bool(tests), f'Written already, waiting in pull request #{waiting}.' if waiting and not tests else ''),
        {**fact('Tests run on every change', bool(tests) and runs is not None), **({'url': address + runs} if tests and runs and address else {})},
    ], 0, ['tests', 'test', '.github'])
    if ai:
        add('quality', 'AI evaluation', 'Real AI answers are reviewed, and the mistakes are grouped and counted (error analysis).', [
            fact('AI answers have been reviewed', is_read),
            fact('Common AI mistakes are tested automatically', any(re.search(r'(^|/)evals?(/|\.)', f) for f in saved.files)),
        ], 1, ['evals'])

    have = {one['id'] for one in parts}
    links = [[a, b, verb] for a, b, verb in [('checks', 'hosting', 'before merge'), ('screens', 'server', 'starts'), ('server', 'arts', 'shows'), ('server', 'data', 'saves'), ('server', 'jobs', 'starts'), ('server', 'notices', 'sends'),
                                             ('server', 'ai', 'asks'), ('ai', 'quality', 'answers')] if a in have and b in have]
    syncs = bool(saved.grep(r'storage\.sync|CloudKit|NSUbiquitous|supabase|firebase|firestore', *(saved.code[:400] or ['.'])))
    return {'parts': add_scenes(with_checks(parts, saved.project, saved.base), kind, is_for_others, syncs), 'links': links, 'source': address, 'isForOthers': is_for_others, 'isWriting': found.get('isWriting', False), **({'unread': code.said()} if code.unread else {})}


if __name__ == '__main__':
    here = sys.argv[1]
    ref = next((one for one in ('origin/main', 'main') if run(['git', 'rev-parse', '-q', '--verify', one], here)[0] == 0), 'HEAD')
    held = Saved(here, ref)
    kind = kind_of(held)
    print(kind['kind'], '|', kind['madeWith'], '|', kind['sign'])
    if kind['kind'] != 'website':
        for part in (parts_of(held, kind) or {'parts': []})['parts']:
            print('  ', part['name'], '|', part['about'])
            for one in part['facts'] or []:
                print('       ', {True: 'yes', False: 'no ', None: '?  '}[one['is']], one['text'])
