#!/usr/bin/env python3
"""What parts a web app has, how they connect, and where each one stands. Read only.

Reads the version that is live (GitHub's main), so a half-finished laptop never looks like progress.
A part is listed only when the project really has it. Every fact is True, False, or None for
"cannot be told from here"; nothing is guessed. The page turns the facts into a level.

Usage: structure.py /path/to/project
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

sys.dont_write_bytecode = True
from command import once, run  # noqa: E402
import functions  # noqa: E402
from scenes import add_scenes  # noqa: E402

CODE = ['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.py']
# These files hold the very words they look for, so they are left out.
ITSELF = [f':(exclude){name}' for name in functions.READERS]
TEST = re.compile(r'(\.(test|spec)\.[jt]sx?$)|((^|/)test_[^/]+\.py$)')
ERROR_PAGE = re.compile(r'(^|/)app/(.*/)?(global-)?error\.[jt]sx?$')
LOST_PAGE = re.compile(r'(^|/)app/(.*/)?(global-)?not-found\.[jt]sx?$')
PAGE = re.compile(r'(^|/)app/(.*/)?page\.[jt]sx?$|(^|/)pages/(?!api/|_)[^.]+\.[jt]sx?$|(^|/)index\.html$|(^|/)routes/(.*/)?\+page\.svelte$|(^|/)pages/[^.]+\.(astro|vue)$')
# Made by others, or an example: not a page of this app, unless nothing else is there.
ASIDE = re.compile(r'(^|/)(node_modules|vendor|dist|build|examples?|mockups?|archive|third_party)/')
SERVER = re.compile(r'(^|/)app/(.*/)?route\.[jt]s$|(^|/)pages/api/')
PACKAGES = {
    'data': ('pg', 'postgres', 'mysql2', 'better-sqlite3', 'mongodb', 'mongoose', 'prisma', '@prisma/client', 'drizzle-orm',
             '@supabase/supabase-js', '@neondatabase/serverless', '@libsql/client', 'firebase', 'firebase-admin', 'convex',
             '@upstash/redis', 'redis', 'ioredis'),
    'login': ('next-auth', '@auth/core', '@clerk/nextjs', 'better-auth', 'lucia', '@supabase/ssr', '@workos-inc/authkit-nextjs',
              '@auth0/nextjs-auth0', 'passport', 'iron-session'),
    'payments': ('stripe', '@stripe/stripe-js', '@paddle/paddle-js', '@lemonsqueezy/lemonsqueezy.js', '@polar-sh/sdk'),
    'email': ('resend', 'nodemailer', '@sendgrid/mail', 'postmark', 'mailgun.js', '@react-email/components'),
    'files': ('@vercel/blob', '@aws-sdk/client-s3', 'uploadthing', 'cloudinary', '@google-cloud/storage'),
    'alerts': ('@sentry/nextjs', '@sentry/react', '@sentry/node', '@bugsnag/js', 'rollbar', '@highlight-run/next', '@logtail/next'),
    'visitors': ('@vercel/analytics', 'posthog-js', 'posthog-node', 'plausible-tracker', '@databuddy/sdk', 'mixpanel-browser', '@next/third-parties'),
    'limits': ('@upstash/ratelimit', '@arcjet/next', 'express-rate-limit', 'rate-limiter-flexible'),
}
# Addresses the server talks to that are a service, with the name she knows it by. Others are shown by their address.
KNOWN = {'fonts.googleapis.com': None, 'places.googleapis.com': 'Google Places', 'generativelanguage.googleapis.com': None, 'api.openai.com': None, 'api.anthropic.com': None,
         'api-v3.mbta.com': 'MBTA', 'api.open-meteo.com': 'Open-Meteo', 'geocoding-api.open-meteo.com': 'Open-Meteo', 'api.weather.gov': 'National Weather Service', 'api.github.com': 'GitHub'}


# Whether Vercel put any of the last versions of main live. Not only the newest: that one may still be on its way.
RELEASED = ['gh', 'api', 'graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f',
            'query=query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ref(qualifiedName: "refs/heads/main") '
            '{ target { ... on Commit { history(first: 20) { nodes { status { contexts { context state } } } } } } } } }',
            '--jq', '[.data.repository.ref.target.history.nodes[]?.status.contexts[]?|select(.context|startswith("Vercel"))|select(.state=="SUCCESS")]|length']


def found_in(files, paths):
    """Those of these files and folders that are really in the project, each once."""
    return [path for path in dict.fromkeys(paths) if any(f == path or f.startswith(path + '/') for f in files)]


def web_address(project, base='origin/main'):
    """Where this version of the project is read on GitHub, or '' when it is not there. Only when GitHub has the same commit."""
    repo = re.search(r'github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$', run(['git', 'remote', 'get-url', 'origin'], project)[1].strip())
    if not repo:
        return ''
    branch = re.sub(r'^(refs/)?(heads|remotes)/', '', base).removeprefix('origin/')
    branch = 'main' if branch == 'HEAD' else branch
    at = lambda ref: run(['git', 'rev-parse', '-q', '--verify', ref], project)[1]
    if not at(base) or at(base) != at(f'refs/remotes/origin/{branch}'):
        return ''
    return f'https://github.com/{repo.group(1)}/blob/{quote(branch)}/'


def with_checks(parts, project, base):
    """Fills in what the code alone cannot show from docs/CHECKS.md, where a chat writes what it tried:
    - 2026-12-20 · Saved data is preserved after updates · passed · opened version 5 with the data of version 4"""
    tried = {}
    for line in run(['git', 'show', f'{base}:docs/CHECKS.md'], project)[1].splitlines():
        date, *rest = [one.strip() for one in line[2:].split(' · ', 3)]
        if line.startswith('- ') and re.fullmatch(r'\d{4}-\d{2}-\d{2}', date) and len(rest) == 3 and rest[1].lower() in ('passed', 'failed'):
            tried[rest[0].lower()] = (rest[1].lower() == 'passed', date, rest[2])
    for one in (fact for part in parts for fact in part['facts'] or [] if fact['is'] is None and fact['text'].lower() in tried):
        passed, date, how = tried[one['text'].lower()]
        one.update({'is': passed, 'note': f'{"Passed" if passed else "Failed"} on {date}: {how[:200]}', **({'verified': date} if passed else {})})
    return parts


def structure(project, base, prs=(), ai=False, is_live=False, is_read=False, saved=None, on_github=None):
    """The parts and their links, or None when this is not a web app. prs: open pull requests with their files. is_read: the AI's answers were judged on the Tests page.
    saved: the same version, for what goes beyond pages. on_github: whether main is there; else it is told from base."""
    files = run(['git', 'ls-tree', '-r', '--name-only', base], project)[1].splitlines()
    pages = [f for f in files if PAGE.search(f) and not ASIDE.search(f)] or [f for f in files if PAGE.search(f)]
    # A site without a framework: each of its pages is a file of its own.
    if saved and all(f.endswith('.html') for f in pages):
        pages += [f for f in saved.own if re.search(r'\.html?$', f, re.I) and f not in pages and (f.count('/') == 0 or f.startswith('public/'))]
    if saved and not pages:
        pages = sorted((f for f in saved.own if re.search(r'\.html?$', f, re.I) and f.count('/') < 3), key=lambda f: (f.count('/'), f))[:8]
    if not pages:
        return None

    def show(path):
        return run(['git', 'show', f'{base}:{path}'], project)[1]

    def grep(pattern, *where):
        found = run(['git', 'grep', '-lIE', pattern, base, '--', *(where or CODE), *ITSELF], project)[1]
        return [line.split(':', 1)[1] for line in found.splitlines() if ':' in line and not TEST.search(line)]

    try:
        manifest = json.loads(show('package.json') or '{}')
    except ValueError:
        manifest = {}
    deps = {**(manifest.get('dependencies') or {}), **(manifest.get('devDependencies') or {})}
    uses = {kind: [name for name in names if name in deps] for kind, names in PACKAGES.items()}

    with ThreadPoolExecutor(max_workers=8) as pool:
        asked = {
            'actions': pool.submit(grep, r'''^['"]use server['"]'''),
            'pyserver': pool.submit(grep, r'http\.server|from flask|from fastapi|import flask', '*.py'),
            'limits': pool.submit(grep, r'status: ?429|, 429\)'),
            'loose': pool.submit(grep, r'NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE_ROLE|PRIVATE|OPENAI|ANTHROPIC|GEMINI)'),
            'headers': pool.submit(grep, r'Content-Security-Policy|X-Frame-Options', 'next.config.*', 'vercel.json', 'middleware.*', 'proxy.*', 'src/middleware.*', 'src/proxy.*', '*server.py'),
            'visitors': pool.submit(grep, r'googletagmanager|plausible\.io|cdn\.databuddy|goatcounter|umami'),
            'uploads': pool.submit(grep, r'\.storage\s*\.?from\(|\.storage\.from\('),
            'signin': pool.submit(grep, r'signInWith|auth\.getUser\('),
            'webhook': pool.submit(grep, r'constructEvent|unmarshal\(|verifyWebhook'),
            'released': pool.submit(once, RELEASED, project),
            'repo': pool.submit(once, ['gh', 'api', 'repos/{owner}/{repo}'], project),
            'main': pool.submit(once, ['gh', 'api', 'repos/{owner}/{repo}/branches/main', '--jq', '.protected'], project),
            'rules': pool.submit(once, ['gh', 'api', 'repos/{owner}/{repo}/rulesets', '--jq', '[.[]|select(.enforcement=="active")]|length'], project),
        }
        got = {name: job.result() for name, job in asked.items()}

    server = [f for f in files if SERVER.search(f)] + got['actions'] + got['pyserver']
    workflows = {f: show(f) for f in files if re.match(r'\.github/workflows/.+\.ya?ml$', f)}
    on_change = '\n'.join(text for text in workflows.values() if re.search(r'^\s*(pull_request|push)\s*:|on:.*(push|pull_request)', text, re.M))
    tests = [f for f in files if TEST.search(f)]

    def waiting(pattern):
        """An open pull request that brings the missing file."""
        pr = next((one for one in prs if any(pattern.search(f) for f in one.get('files') or [])), None)
        return f' Written already, waiting in pull request #{pr["number"]}.' if pr else ''

    def fact(text, isTrue, note=''):
        return {'text': text, 'is': isTrue, 'note': note.strip()}

    # What runs in the browser. With a backend, that keeps the middle of the map, and this is told in the other components.
    seen = functions.Code(saved) if saved else None
    views, saves, offline, notices, works, workers = ([], [], [], [], [], ([], [])) if not seen else (seen.screens(), seen.saves(), seen.offline(), seen.notices(), seen.works(), seen.workers())
    if workers[0] and not (offline or works):
        works = [functions.item('Service worker', *workers[0])]
    parts, links = [], []
    address = web_address(project, base)

    def add(key, name, about, facts=None, base_level=1, paths=(), where=None):
        parts.append({'id': key, 'name': name, 'about': about, 'facts': facts, 'from': base_level, 'paths': list(paths), 'where': found_in(files, paths if where is None else where)})

    def users(kind):
        """The files that bring in one of the packages this part is made with."""
        names = '|'.join(name.replace('.', '[.]') for name in uses[kind])
        return grep(rf'''['"]({names})(/[^'"]*)?['"]''') if names else []

    count = lambda number, word: f'{number} {word}{"" if number == 1 else "s"}'
    add('screens', 'User interface', f'Pages and controls people use. {count(len(pages), "page")}{"" if not views else " with " + count(len({one["name"].lower() for one in views}), "screen")}.', [
        fact('Crashes show an error page', any(ERROR_PAGE.search(f) for f in files), waiting(ERROR_PAGE)),
        fact('Unknown addresses show a not-found page', any(LOST_PAGE.search(f) for f in files), waiting(LOST_PAGE)),
    ], 1, ['src/app', 'src/features', 'src/components', 'app', 'components', 'public'], ['src/app', 'src/features', 'src/components', 'app', 'components', *([] if any(re.match(r'(src/)?(app|pages|features|components)/', f) for f in files) else pages[:3])])
    if views or len(pages) == 1 or all(f.endswith('.html') for f in pages):
        parts[-1]['holds'] = functions.holds(functions.group('Pages', [functions.item(f, f) for f in pages]), functions.group('Screens', views))
        if seen and seen.having(re.compile(r'<script', re.I)) and len(pages) == 1 and not views:
            parts[-1]['holdsNote'] = 'Unknown: whether this page has several screens. No names for them were found in the code.'

    hosts = {} if server or not seen else {host: found for host, found in seen.hosts().items() if KNOWN.get(host, host)}
    asides = functions.where_of(works) + workers[0]
    modules = [] if server or not seen else seen.modules(asides)
    uses_more = functions.where_of([*saves, *offline, *works], [*notices, *workers[1], *(f for found in hosts.values() for f in found)])
    in_browser = [] if server or not seen else list(dict.fromkeys([f for f in functions.where_of(modules) + seen.inline() + uses_more if f not in asides and not re.search(r'manifest|\.config\.', f)]))
    if in_browser:
        inside = [f for f in in_browser if f.endswith('.html')]
        add('server', 'App logic', 'Code that runs in the browser and decides what happens after a click. ' + ('It is written inside the page.' if inside and len(inside) == len(in_browser) else f'{count(len(in_browser), "file")}.'), None, 1,
            sorted({f.split('/')[0] for f in in_browser if '/' in f}), in_browser)
        parts[-1].update(label='Runs in the browser', why='It does the main job of the app. There is no backend, so everything happens on the visitor’s device.')
        if modules:
            parts[-1]['holds'] = functions.holds(functions.group('Modules', modules))

    if server:
        add('server', 'Backend', f'Server code that handles requests from the user interface. {count(len(set(server)), "file")}.', None, 1, ['src/app/api', 'app/api', 'src/lib', 'lib'], sorted(set(server)))

    # Keys are kept by name only; a name that reaches the browser is the one thing that can be seen from here.
    code, raw = got['repo']
    try:
        repo = json.loads(raw) if code == 0 else {}
    except ValueError:
        repo = {}
    scanning = ((repo.get('security_and_analysis') or {}).get('secret_scanning') or {}).get('status')
    safety = [fact('Browser security headers are sent with every page', bool(got['headers']))]
    if server:
        safety.insert(0, fact('Secret keys stay on the server', not got['loose']))
        safety.append(fact('Requests are rate limited', bool(got['limits'] or uses['limits'])))
    can_be_there = on_github is not False or run(['git', 'remote'], project)[1] != ''
    # What only GitHub can hold is no gap of a project that is not there.
    if can_be_there:
        safety.append(fact('GitHub scans for committed secret keys', None if scanning is None else scanning == 'enabled',
                           'GitHub does not say for this project.' if scanning is None else ''))
    add('safety', 'Security', 'Protects the app and its secret keys from misuse.' if server else 'Protects the people who open a page.', safety, 0, ['middleware.ts', 'proxy.ts', 'next.config.ts'],
        got['headers'] + got['limits'] + users('limits'))

    if server and uses['data']:
        add('data', 'Saved data', 'The database: records that are kept between visits.',
            [fact('A database backup has been restored as a test', None, 'Only the database account can show this.')], 1,
            [f for f in files if re.search(r'schema|migrations|(^|/)db\.[jt]s$', f)][:6], users('data'))
    elif in_browser and uses['data']:
        add('data', 'Saved data', 'An online database that the browser calls directly.',
            [fact('A database backup has been restored as a test', None, 'Only the database account can show this.')], 1, [], users('data'))
    elif saves:
        add('data', 'Saved data', 'Data stored in this browser and kept between visits.', [fact('Saved data is preserved after updates', None, 'Needs a test with data from an older version.')], 1, [], functions.where_of(saves))
    if saves:
        parts[-1]['holds'] = functions.holds(functions.group('Kept in', saves))
    if ai and server:
        add('ai', 'AI', 'The AI model that the backend calls. AI evaluation shows how good its answers are.', None,
            where=grep(r'''['"](openai|@anthropic-ai/sdk|@google/genai|@google/generative-ai|ai|@ai-sdk/[a-z-]+)['"]|^(import|from) (openai|anthropic)'''))
    if uses['login'] or got['signin']:
        add('login', 'Authentication', 'Sign-in and identity.',
            [fact('Each account can open only its own data', None, 'Needs a test with two accounts.')], where=users('login') + got['signin'])
    if uses['payments']:
        add('payments', 'Payments', 'Takes payments through a payment company, which keeps the card numbers.',
            [fact('Payment messages are verified', bool(got['webhook']))], where=users('payments') + got['webhook'])
    if uses['email']:
        add('email', 'Email', 'Emails the app sends automatically, such as a password reset.',
            [fact('Emails arrive in the inbox, not in spam', None, 'Needs a real email to a real inbox.')], where=users('email'))
    if uses['files'] or got['uploads']:
        add('files', 'File storage', 'Uploaded photos, videos and documents. Saved data only records where each one is.',
            [fact('Private files open only for their owner', None, 'Needs a test with two accounts.')], where=users('files') + got['uploads'])

    if server:
        where = sorted(set(server))[:60] + [f for f in files if re.match(r'(src/)?lib/.*\.[jt]s$', f)][:60]
        _, raw = run(['git', 'grep', '-hoIE', r'https://[a-z0-9.-]*(api|googleapis)[a-z0-9.-]*\.[a-z]+', base, '--', *where], project)
        hosts = {line.replace('https://', '') for line in raw.splitlines()}
    names = sorted({KNOWN.get(host, host) for host in hosts} - {None})
    if names:
        add('outside', 'External services', f'APIs run by others: {", ".join(names[:5])}. The app should keep working if one of them stops.', None,
            where=[] if server else list(dict.fromkeys(f for found in hosts.values() for f in found)))

    timed = {f: text for f, text in workflows.items() if re.search(r'^\s*(-\s*)?cron:', text, re.M)}
    crons = '"crons"' in show('vercel.json') if 'vercel.json' in files else False
    if timed or crons:
        # A step that ends in "|| echo" is marked as fine even when it failed.
        hides = any(re.search(r'\|\|\s*(echo|true)\b', text) for text in timed.values())
        add('jobs', 'Background jobs', 'Tasks that run on a schedule, without anyone using the app.',
            [fact('Failed background jobs are reported', False if hides else None, 'It reports success even when the site is down.' if hides else 'The code does not show it.')], 1, list(timed))
        if works:
            parts[-1]['holds'] = functions.holds(functions.group('Also runs', works))
    elif works:
        add('jobs', 'Background work', 'Code in the browser that runs apart from the page.', where=functions.where_of(works))
        parts[-1].update(label='Found in the code', holds=functions.holds(functions.group('Runs', works)), why='It works while the page is busy or closed.')
    if notices:
        add('notices', 'Notifications', 'Messages the app shows outside its own page, after the person allows them.', where=notices)
        parts[-1]['label'] = 'Found in the code'
    if offline:
        can = [one['name'] for one in offline]
        add('offline', 'Offline and install' if len(can) > 1 else 'Installation' if can == ['App manifest'] else 'Offline use',
            {2: 'Files that let people install the app and open it without a connection.'}.get(len(can), 'A file that lets people install the app like any other.' if can == ['App manifest'] else 'A file that lets the app open without a connection.'), where=functions.where_of(offline))
        parts[-1].update(label='Found in the code', holds=functions.holds(functions.group('Made of', offline)))

    # Vercel marks each version of main that it put live. When GitHub cannot be asked, nobody knows.
    released = got['released'][0] == 0 and got['released'][1] not in ('', '0')
    is_unknown = got['released'][0] != 0 and (base == 'origin/main' if on_github is None else on_github)
    if is_live or released:
        add('hosting', 'Hosting', 'Serves the app at a public address. If it stops, the whole app is offline.',
            [fact('It is publicly accessible', True), fact('Merged changes are deployed automatically', released or None, '' if released else 'GitHub does not show this.')], 1, ['vercel.json'])
    elif is_unknown:
        add('hosting', 'Hosting', 'Serves the app at a public address.', [fact('It is publicly accessible', None, 'GitHub could not be reached.')], 1)
    else:
        add('hosting', 'Hosting', 'Serves the app at a public address.', [fact('It is publicly accessible', False, 'No public address was found.')], 0)

    main_code, main = got['main']
    rules_code, rules = got['rules']
    guarded = None if main_code != 0 else main == 'true' or (rules_code == 0 and rules not in ('', '0'))
    add('checks', 'Automated checks', 'Tests and other checks that run before a change is merged.', [
        fact('Every change is built automatically', bool(re.search(r'\bbuild\b', on_change))),
        fact('Tests run on every change', bool(tests) and bool(re.search(r'\b(test|vitest|jest|playwright|pytest)\b', on_change)),
             waiting(TEST) if not tests else f'{count(len(tests), "test file")} exist, but they do not run automatically.' if not re.search(r'\b(test|vitest|jest|playwright|pytest)\b', on_change) else ''),
        *([] if not can_be_there else [fact('Failed checks block merging', guarded,
             'GitHub could not be reached.' if guarded is None else 'GitHub offers this for private projects only on a paid plan.' if not guarded and repo.get('private') and rules_code != 0 else '')]),
    ], 0, ['.github', 'vitest.config.mts', 'tests', 'e2e'])
    for one, word in zip(parts[-1]['facts'], (r'\bbuild\b', r'\b(test|vitest|jest|playwright|pytest)\b')):
        if one['is'] and (path := next((f for f, text in workflows.items() if text in on_change and re.search(word, text)), None)) and address:
            one['url'] = address + path
    if ai:
        evals = [f for f in files if re.search(r'(^|/)evals?(/|\.)', f)]
        add('quality', 'AI evaluation', 'Real AI answers are reviewed, and the mistakes are grouped and counted (error analysis).', [
            fact('AI answers have been reviewed', is_read),
            fact('Common AI mistakes are tested automatically', bool(evals)),
        ], 1, ['evals'])
    add('watching', 'Monitoring', 'Error alerts and usage numbers for the live app.', [
        fact('Errors send an alert', bool(uses['alerts'])),
        fact('Usage is measured', bool(uses['visitors'] or got['visitors'])),
    ], 0, where=users('alerts') + users('visitors') + got['visitors'])

    have = {part['id'] for part in parts}
    for start, end, verb in [('checks', 'hosting', 'before merge'), ('screens', 'safety', 'asks'), ('safety', 'server', 'allows'), ('server', 'data', 'saves'), ('server', 'ai', 'asks'),
                             ('server', 'login', 'identifies'), ('server', 'payments', 'charges'), ('server', 'email', 'sends'), ('server', 'files', 'stores'),
                             ('server', 'outside', 'asks'), ('jobs', 'data', 'refreshes'), ('hosting', 'watching', 'reports'), ('ai', 'quality', 'answers')]:
        if start in have and end in have:
            links.append([start, end, verb])
    if 'jobs' in have and 'data' not in have and 'server' in have:
        links.append(['jobs', 'server', 'starts'])
    if in_browser:
        links = [one for one in links if one[:2] not in (['screens', 'safety'], ['safety', 'server'], ['jobs', 'data'], ['jobs', 'server'])] + [['safety', 'screens', 'protects'], ['screens', 'server', 'runs']]
        links += [['server', 'jobs', 'starts']] if 'jobs' in have and works and not timed and not crons else []
    links += [['server', key, verb] for key, verb in (('notices', 'sends'), ('offline', 'uses')) if key in have and 'server' in have]
    is_local = 'data' in have and not uses['data']
    return {'parts': add_scenes(with_checks(parts, project, base), 'website', is_local=is_local), 'links': links, 'source': address,
            **({'isInBrowser': True} if in_browser else {}), **({'unread': seen.said()} if seen and seen.unread else {})}


if __name__ == '__main__':
    here = sys.argv[1]
    ref = 'origin/main' if run(['git', 'rev-parse', '-q', '--verify', 'origin/main'], here)[0] == 0 else 'HEAD'
    found = structure(here, ref, [], '--ai' in sys.argv, '--live' in sys.argv)
    for part in (found or {'parts': []})['parts']:
        print(part['name'], '|', part['about'])
        for one in part['facts'] or []:
            print('   ', {True: 'yes', False: 'no ', None: '?  '}[one['is']], one['text'], '·', one['note'])
