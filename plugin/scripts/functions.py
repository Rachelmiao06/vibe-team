"""What a project does beyond its pages: screens inside one page, commands, background work, saved data, notifications, offline use.

Read from the code of one version, without a model. Every item names the file it was read from; what was not recognized is left out,
never guessed. The texts of files are only searched, never run.
"""
import os
import re
import subprocess

# More than this is not read, and the page says so.
MOST_FILES, MOST_BYTES = 400, 300_000
SHOWN = 8
READERS = tuple(f'plugin/scripts/{name}.py' for name in ('structure', 'kinds', 'functions'))
MINIFIED = re.compile(r'\.min\.\w+$')
CONFIG = re.compile(r'(^|/)(\.[^/]+/|[^/]*\.config\.\w+$|\.[^/]+$)')
MARKUP = re.compile(r'\.(html?|vue|svelte|astro)$', re.I)
SCRIPT = re.compile(r'\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|html?)$', re.I)
DEFINES = re.compile(r'\bfunction\b|=>|\bclass \w|^\s*(async )?def \w|^\s*(pub )?fn \w|\bfunc \w', re.M)
STATEFUL = re.compile(r'\buse(State|Reducer|Effect)\(|\blocalStorage\b|\bfetch\(')

SAVES = (('Browser storage (localStorage)', re.compile(r'\blocalStorage\s*(\.\s*setItem\(|\[[^\]\n]+\]\s*=(?!=)|\.\s*(?!(?:setItem|getItem|removeItem|clear|length|key)\b)\w+\s*=(?!=))')),
         ('Browser database (IndexedDB)', re.compile(r'\bindexedDB\s*\.\s*open\(|\bnew Dexie\(|\bopenDB\(|\blocalforage\s*\.\s*setItem\(')),
         ('Extension storage', re.compile(r'\b(chrome|browser)\s*\.\s*storage\s*\.\s*(local|sync)\s*\.\s*set\(')))
NOTICES = re.compile(r'\bnew Notification\(|\.showNotification\(|\b(chrome|browser)\s*\.\s*notifications\s*\.\s*create\(|\bUNUserNotificationCenter\b|[\'"](expo-notifications|node-notifier)[\'"]|\bdisplay notification\b')
CACHES = re.compile(r'\bcaches\s*\.\s*(open|match)\(|\bprecacheAndRoute\(')
FETCHES = re.compile(r'addEventListener\(\s*[\'"]fetch[\'"]|\bonfetch\s*=|\bprecacheAndRoute\(')
PWA_PLUGIN = re.compile(r'\bVitePWA\(|[\'"](next-pwa|@ducanh2912/next-pwa|@serwist/next)[\'"]')
REGISTERS = re.compile(r'\bserviceWorker\s*\.\s*register\(\s*(?:[\'"`]([^\'"`]+)[\'"`])?')
WORKS = (('Push messages', re.compile(r'addEventListener\(\s*[\'"]push[\'"]')), ('Background sync', re.compile(r'addEventListener\(\s*[\'"](periodic)?sync[\'"]')),
         ('Worker', re.compile(r'\bnew (Shared)?Worker\(')), ('Timer (alarms)', re.compile(r'\b(chrome|browser)\s*\.\s*alarms\s*\.\s*create\(')),
         ('Scheduled task', re.compile(r'\bschedule\.every\(|\b(Background|Blocking)Scheduler\(|\bcron\.schedule\(')))

# A screen has a name in the code: an element marked as one, a call that shows one, a comparison with one, or an address.
TAG = re.compile(r'<(section|div|main|article|form|template|dialog)\b([^>]*)>', re.I)
ATTR = re.compile(r'([\w-]+)\s*=\s*["\']([^"\']*)["\']')
IS_SCREEN = re.compile(r'(^|[\s_-])(screen|view|page|tab-?panel|tab-content)($|[\s_-])', re.I)
CALLS = (re.compile(r'\b(?:show|set|switch|open|render|go|navigate)(?:To)?(?:Current|Active)?(?:Screen|View|Page|Tab|Route)\(\s*[\'"]([\w/-]{1,40})[\'"]'),
         re.compile(r'\b(?:current|active)?(?:screen|view|page|tab|route)\s*===?\s*[\'"]([\w/-]{1,40})[\'"]', re.I),
         re.compile(r'\blocation\s*\.\s*hash\s*={1,3}\s*[\'"]#/?([\w/-]{1,40})[\'"]'),
         re.compile(r'<Route\b[^>]*?\bpath\s*=\s*\{?[\'"]([^\'"*]{1,60})[\'"]'),
         re.compile(r'\bpath\s*:\s*[\'"](/[^\'"*]{0,60})[\'"]\s*,\s*(?:name|component|element|children|lazy)\b'))
COMMANDS = (re.compile(r'\.add_parser\(\s*[\'"]([\w:-]{1,40})'), re.compile(r'\.command\(\s*[\'"]([\w:-]{1,40})'), re.compile(r'^\s*Use:\s*"([\w:-]{1,40})', re.M),
            re.compile(r'^\s*@\w+\.command\(\s*\)\s*\n(?:\s*@.*\n)*\s*(?:async )?def (\w{1,40})', re.M))
HOST = re.compile(r'https://([a-z0-9.-]*(?:api|googleapis)[a-z0-9.-]*\.[a-z]+)')


def item(name, *where):
    return {'name': name[:60], 'where': [path for path in where if path][:3]}


def group(title, items):
    """One list of what a component holds: each name once, the first ones, and how many more there are."""
    found = {}
    for one in items:
        held = found.setdefault(one['name'].lower(), {**one, 'where': []})
        held['where'] = list(dict.fromkeys(held['where'] + one['where']))[:3]
    rows = list(found.values())
    return {'title': title, 'items': rows[:SHOWN], **({'more': len(rows) - SHOWN} if len(rows) > SHOWN else {})}


def holds(*groups):
    return [one for one in groups if one['items']]


def where_of(items, extra=()):
    return list(dict.fromkeys([path for one in items for path in one['where']] + list(extra)))


def words(name):
    """"screen-add_reminder" as "Add reminder"; "/" as "Home"; '' when no name is left."""
    name = re.sub(r':\w+\??|\[[^\]]*\]', '', name).strip('/')
    name = re.sub(r'([a-z0-9])([A-Z])', r'\1 \2', name)
    name = re.sub(r'[\s/_-]+', ' ', name).strip()
    name = re.sub(r'^(screen|view|page|tab|panel) | (screen|view|page|tab|panel)$', '', name, flags=re.I)
    return name[:1].upper() + name[1:].lower() if name and not re.fullmatch(r'(screen|view|page|tab|panel|\d+)', name, re.I) else ''


def without_comments(path, text):
    """A comment about something is not that thing."""
    if MARKUP.search(path):
        text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
    if re.search(r'\.(py|rb|sh|gd)$', path):
        return re.sub(r'(^|\s)#[^\n]*', r'\1', text)
    text = re.sub(r'(^|[\s;{}(,])/\*.*?\*/', r'\1', text, flags=re.S)
    return re.sub(r'(^|[\s;{}(,])//[^\n]*', r'\1', text)


class Code:
    """The texts of one version's own code and pages, read in one go. `saved` is what kinds.py calls Saved."""

    def __init__(self, saved):
        self.saved = saved
        # The readers hold the very words they look for.
        wanted = [f for f in dict.fromkeys([*(f for f in saved.own if MARKUP.search(f)), *saved.code]) if not MINIFIED.search(f) and '\n' not in f and f not in READERS]
        wanted.sort(key=lambda path: path.count('/'))
        self.all = len(wanted)
        self.texts = {path: without_comments(path, text) for path, text in read(saved.project, saved.base, wanted[:MOST_FILES]).items()}
        self.unread = self.all - len(self.texts)

    def having(self, pattern, only=None):
        return [path for path, text in self.texts.items() if (only is None or only.search(path)) and pattern.search(text)]

    def inline(self):
        """Pages with a program written inside them."""
        return [path for path, text in self.texts.items() if path.lower().endswith(('.html', '.htm')) and any(len(body.strip()) > 40 for body in re.findall(r'<script\b(?![^>]*\bsrc=)(?![^>]*(?:ld\+)?json)[^>]*>(.*?)</script>', text, re.S | re.I))]

    def screens(self):
        """Named screens that one page switches between. The first found come first."""
        found = []
        for path, text in self.texts.items():
            if not SCRIPT.search(path) or CONFIG.search(path):
                continue
            marked = []
            for tag, attrs in TAG.findall(text) if MARKUP.search(path) else ():
                has = {key.lower(): value for key, value in ATTR.findall(attrs)}
                named = next((has[key] for key in ('data-screen', 'data-view', 'data-page') if has.get(key)), '')
                is_one = named or has.get('role') == 'tabpanel' or IS_SCREEN.search(has.get('class', '')) or IS_SCREEN.search(has.get('id', ''))
                if is_one and (name := words(named or has.get('id', ''))):
                    marked.append(name)
            # One element with the class "page" is a layout. Two or more are screens.
            names = marked if len(set(marked)) > 1 else []
            names += [words(name) if name.strip('/') else 'Home' for pattern in CALLS for name in pattern.findall(text)]
            if re.search(r'(^|/)(screens|views)/[^/]+\.(jsx|tsx|vue|svelte)$', path):
                names.append(words(os.path.basename(path).rsplit('.', 1)[0]))
            found += [item(name, path) for name in names if name]
        return found if len({one['name'].lower() for one in found}) > 1 else []

    def commands(self):
        found = []
        for path, text in self.texts.items():
            for pattern in COMMANDS:
                found += [item(name.replace('_', '-'), path) for name in pattern.findall(text)]
        return found

    def modules(self, aside=()):
        """The files that hold the project's own rules, those with the most functions first."""
        counted = []
        for path, text in self.texts.items():
            if path in aside or MARKUP.search(path) or CONFIG.search(path) or path.endswith(('.d.ts', '.sh')):
                continue
            if path.endswith(('.jsx', '.tsx')) and not STATEFUL.search(text):
                continue
            if number := len(DEFINES.findall(text)):
                counted.append((-number, path))
        return [item(os.path.basename(path).rsplit('.', 1)[0] if os.path.basename(path) != '__init__.py' else os.path.basename(os.path.dirname(path)) or path, path) for _, path in sorted(counted)]

    def saves(self):
        return [item(name, *found) for name, pattern in SAVES if (found := self.having(pattern))]

    def notices(self):
        return self.having(NOTICES)

    def workers(self):
        """The service workers that are in the project, and the files that start one."""
        starts = [(path, target) for path, text in self.texts.items() for target in REGISTERS.findall(text)]
        named = {os.path.basename(target.split('?')[0]) for _, target in starts if target}
        return [path for path in self.texts if os.path.basename(path) in named], list(dict.fromkeys(path for path, _ in starts))

    def offline(self):
        """The parts of an app that opens without a connection or can be installed. Whether that works is not tried here."""
        caching = [path for path in self.having(CACHES) if FETCHES.search(self.texts[path])]
        made = self.having(PWA_PLUGIN)
        manifests = [f for f in self.saved.own if f.endswith('.webmanifest') or re.search(r'(^|/)app/manifest\.[jt]s$', f)
                     or (os.path.basename(f) in ('manifest.json', 'site.webmanifest') and f.count('/') < 3 and is_app_manifest(self.saved.json(f)))]
        return [*([item('Offline cache', *caching)] if caching else [item('Offline cache, made by a build plugin', *made)] if made else []),
                *([item('App manifest', *manifests)] if manifests else [])]

    def works(self):
        return [item(name, *found) for name, pattern in WORKS if (found := self.having(pattern))]

    def hosts(self):
        found = {}
        for path, text in self.texts.items():
            for host in HOST.findall(text) if SCRIPT.search(path) else ():
                found.setdefault(host, []).append(path)
        return found

    def said(self):
        return f'{self.unread} of {self.all} code files were not read, because there are too many or they are too large.' if self.unread else ''


def is_app_manifest(held):
    return 'manifest_version' not in held and any(key in held for key in ('start_url', 'display', 'icons'))


def read(project, base, paths):
    """The texts of these files as one version holds them. What is too large or not text is left out."""
    if not paths:
        return {}
    ask = lambda how: subprocess.run(['git', 'cat-file', how], cwd=project, input=''.join(f'{base}:{path}\n' for path in small).encode(), capture_output=True, timeout=25).stdout
    try:
        small = paths
        sizes = ask('--batch-check').decode('utf-8', 'replace').splitlines()
        if len(sizes) != len(paths):
            return {}
        small = [path for path, line in zip(paths, sizes) if re.fullmatch(r'[0-9a-f]+ blob \d+', line) and int(line.rsplit(' ', 1)[1]) <= MOST_BYTES]
        raw = ask('--batch') if small else b''
    except (OSError, subprocess.SubprocessError):
        return {}
    texts, at = {}, 0
    for path in small:
        end = raw.find(b'\n', at)
        size = int(raw[at:end].rsplit(b' ', 1)[1]) if end > 0 else 0
        body = raw[end + 1:end + 1 + size]
        at = end + size + 2
        if b'\0' not in body:
            texts[path] = body.decode('utf-8', 'replace')
    return texts


def extension(saved, code):
    """What a browser extension declares in its own manifest, or by the folders of the tools that build one: (screens, scripts on web pages, background work)."""
    path = next((f for f in ('manifest.json', 'public/manifest.json', 'src/manifest.json', 'static/manifest.json', *(f for f in saved.own if f.endswith('/manifest.json'))) if 'manifest_version' in saved.json(f)), None)
    screens, pages, works = [], [], []
    if path:
        held, root = saved.json(path), os.path.dirname(path)
        of = lambda *keys: next((value for value in [deep(held, key) for key in keys] if isinstance(value, str) and value), '')

        def named(name, file):
            """The file itself, or the source it is built from. When neither is there, the manifest is what says so."""
            full = os.path.normpath(os.path.join(root, file.split('?')[0].split('#')[0].lstrip('/')))
            stem = os.path.basename(full).rsplit('.', 1)[0]
            there = full if full in saved.files else next((f for f in [*saved.code, *saved.own] if os.path.basename(f).rsplit('.', 1)[0] == stem and re.search(r'\.(m?[jt]sx?|html?)$', f)), None)
            return item(name, there) if there else {**item(name, path), 'note': f'{file[:80]} is named here, but the file was not found'}
        for name, *keys in (('Popup', 'action.default_popup', 'browser_action.default_popup', 'page_action.default_popup'), ('Options page', 'options_ui.page', 'options_page'),
                            ('Side panel', 'side_panel.default_path', 'sidebar_action.default_panel'), ('New tab page', 'chrome_url_overrides.newtab')):
            if file := of(*keys):
                screens.append(named(name, file))
        scripts = [*([of('background.service_worker')] if of('background.service_worker') else []), *listed(deep(held, 'background.scripts')), *([of('background.page')] if of('background.page') else [])]
        works += [named('Background script', file) for file in scripts[:1]]
        for one in held.get('content_scripts') if isinstance(held.get('content_scripts'), list) else []:
            if isinstance(one, dict):
                sites = listed(one.get('matches'))
                on = 'every web page' if any(site in ('<all_urls>', '*://*/*', 'https://*/*') for site in sites) else ', '.join(re.sub(r'^\*?\w*://(\*\.)?|/\*?$', '', site) for site in sites[:2])
                pages += [named(f'Content script on {on}' if on else 'Content script', file) for file in listed(one.get('js'))[:1]]
    else:
        for name, to, pattern in (('Popup', screens, r'(^|/)(entrypoints/)?popup(/index)?\.(html|[jt]sx)$'), ('Options page', screens, r'(^|/)(entrypoints/)?options(/index)?\.(html|[jt]sx)$'),
                                  ('Side panel', screens, r'(^|/)(entrypoints/)?sidepanel(/index)?\.(html|[jt]sx)$'), ('Background script', works, r'(^|/)(entrypoints/)?background(/index)?\.[jt]s$'),
                                  ('Content script', pages, r'(^|/)(entrypoints/([\w-]+\.)?content(/index)?|contents?/[\w-]+|content)\.[jt]sx?$')):
            if file := next((f for f in saved.own if f.count('/') < 4 and re.search(pattern, f)), None):
                to.append(item(name, file))
    return screens, pages, works + code.works()


def deep(held, path):
    for key in path.split('.'):
        held = held.get(key) if isinstance(held, dict) else None
    return held


def listed(value):
    return [one for one in value if isinstance(one, str) and one] if isinstance(value, list) else []


def command_names(saved):
    """The names a tool is started by, from its package list."""
    package = saved.json('package.json')
    bins = package.get('bin')
    names = list(bins) if isinstance(bins, dict) else [str(package.get('name', '')).split('/')[-1]] if isinstance(bins, str) else []
    found = [item(name, 'package.json') for name in names if isinstance(name, str) and name]
    scripts = re.search(r'^\[project\.(?:gui-)?scripts\]\s*\n((?:(?!\[).*\n?)*)', saved.show('pyproject.toml'), re.M)
    return found + [item(name, 'pyproject.toml') for name in re.findall(r'^\s*["\']?([\w.-]+)["\']?\s*=', scripts.group(1) if scripts else '', re.M)]
