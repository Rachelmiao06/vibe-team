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

sys.dont_write_bytecode = True
from command import run  # noqa: E402

CODE = ['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.py']
# This file holds the very words it looks for, so it is left out.
ITSELF = ':(exclude)plugin/scripts/structure.py'
TEST = re.compile(r'(\.(test|spec)\.[jt]sx?$)|((^|/)test_[^/]+\.py$)')
ERROR_PAGE = re.compile(r'(^|/)app/(.*/)?(global-)?error\.[jt]sx?$')
LOST_PAGE = re.compile(r'(^|/)app/(.*/)?(global-)?not-found\.[jt]sx?$')
PAGE = re.compile(r'(^|/)app/(.*/)?page\.[jt]sx?$|(^|/)pages/(?!api/|_)[^.]+\.[jt]sx?$|(^|/)index\.html$')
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


def structure(project, base, prs=(), ai=False, is_live=False, is_read=False):
    """The parts and their links, or None when this is not a web app. prs: open pull requests with their files. is_read: the AI's answers were judged on the Tests page."""
    files = run(['git', 'ls-tree', '-r', '--name-only', base], project)[1].splitlines()
    pages = [f for f in files if PAGE.search(f)]
    if not pages:
        return None

    def show(path):
        return run(['git', 'show', f'{base}:{path}'], project)[1]

    def grep(pattern, *where):
        found = run(['git', 'grep', '-lIE', pattern, base, '--', *(where or CODE), ITSELF], project)[1]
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
            'released': pool.submit(run, RELEASED, project),
            'repo': pool.submit(run, ['gh', 'api', 'repos/{owner}/{repo}'], project),
            'main': pool.submit(run, ['gh', 'api', 'repos/{owner}/{repo}/branches/main', '--jq', '.protected'], project),
            'rules': pool.submit(run, ['gh', 'api', 'repos/{owner}/{repo}/rulesets', '--jq', '[.[]|select(.enforcement=="active")]|length'], project),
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

    parts, links = [], []

    def add(key, name, about, facts=None, base_level=1, paths=(), where=None):
        parts.append({'id': key, 'name': name, 'about': about, 'facts': facts, 'from': base_level, 'paths': list(paths), 'where': found_in(files, paths if where is None else where)})

    def users(kind):
        """The files that bring in one of the packages this part is made with."""
        names = '|'.join(name.replace('.', '[.]') for name in uses[kind])
        return grep(rf'''['"]({names})(/[^'"]*)?['"]''') if names else []

    count = lambda number, word: f'{number} {word}{"" if number == 1 else "s"}'
    add('screens', 'Screens', f'What people see and touch. {count(len(pages), "page")}.', [
        fact('A page of its own when something crashes', any(ERROR_PAGE.search(f) for f in files), waiting(ERROR_PAGE)),
        fact('A page of its own for a wrong address', any(LOST_PAGE.search(f) for f in files), waiting(LOST_PAGE)),
    ], 1, ['src/app', 'src/features', 'src/components', 'app', 'components', 'public'])

    if server:
        add('server', 'Server', f'Works behind the screens, like a kitchen. {count(len(set(server)), "job")} it can do.', None, 1, ['src/app/api', 'app/api', 'src/lib', 'lib'], sorted(set(server)))

    # Keys are kept by name only; a name that reaches the browser is the one thing that can be seen from here.
    code, raw = got['repo']
    try:
        repo = json.loads(raw) if code == 0 else {}
    except ValueError:
        repo = {}
    scanning = ((repo.get('security_and_analysis') or {}).get('secret_scanning') or {}).get('status')
    safety = [fact('Browser protections sent with every page', bool(got['headers']))]
    if server:
        safety.insert(0, fact('Secret keys stay on the server', not got['loose']))
        safety.append(fact('A limit on how often one person can ask', bool(got['limits'] or uses['limits'])))
    safety.append(fact('GitHub warns if a key is saved by mistake', None if scanning is None else scanning == 'enabled',
                       'GitHub does not say for this project.' if scanning is None else ''))
    add('safety', 'Safety', 'The door between the screens and everything behind them.' if server else 'What protects the people who open a page.', safety, 0, ['middleware.ts', 'proxy.ts', 'next.config.ts'],
        got['headers'] + got['limits'] + users('limits'))

    if server and uses['data']:
        add('data', 'Saved data', 'The records: who wrote what, and when. It is still there tomorrow.',
            [fact('A backup that has been tried once', None, 'Only the database account can show this.')], 1,
            [f for f in files if re.search(r'schema|migrations|(^|/)db\.[jt]s$', f)][:6], users('data'))
    if ai and server:
        add('ai', 'AI', 'The AI model the server asks. Whether it answers well is seen in AI quality.', None,
            where=grep(r'''['"](openai|@anthropic-ai/sdk|@google/genai|@google/generative-ai|ai|@ai-sdk/[a-z-]+)['"]|^(import|from) (openai|anthropic)'''))
    if uses['login'] or got['signin']:
        add('login', 'Login', 'Knows who someone is, so their things are theirs on any device.',
            [fact('Each person sees only their own things', None, 'Needs a test with two accounts.')], where=users('login') + got['signin'])
    if uses['payments']:
        add('payments', 'Payments', 'Takes money. The card number stays with the payment company.',
            [fact('The app checks that a payment message is real', bool(got['webhook']))], where=users('payments') + got['webhook'])
    if uses['email']:
        add('email', 'Email', 'Letters the app sends by itself, such as a password reset.',
            [fact('Letters arrive, and not as spam', None, 'Needs a real letter to a real inbox.')], where=users('email'))
    if uses['files'] or got['uploads']:
        add('files', 'File storage', 'The photos, videos and PDFs themselves. Saved data only notes where each one is.',
            [fact('Private files open only for their owner', None, 'Needs a test with two accounts.')], where=users('files') + got['uploads'])

    hosts = set()
    if server:
        where = sorted(set(server))[:60] + [f for f in files if re.match(r'(src/)?lib/.*\.[jt]s$', f)][:60]
        _, raw = run(['git', 'grep', '-hoIE', r'https://[a-z0-9.-]*(api|googleapis)[a-z0-9.-]*\.[a-z]+', base, '--', *where], project)
        hosts = {line.replace('https://', '') for line in raw.splitlines()}
    names = sorted({KNOWN.get(host, host) for host in hosts} - {None})
    if names:
        add('outside', 'Outside services', f'Made by others and asked for help: {", ".join(names[:5])}. If one stops, the app must still stand.', None)

    timed = {f: text for f, text in workflows.items() if re.search(r'^\s*(-\s*)?cron:', text, re.M)}
    crons = '"crons"' in show('vercel.json') if 'vercel.json' in files else False
    if timed or crons:
        # A step that ends in "|| echo" is marked as fine even when it failed.
        hides = any(re.search(r'\|\|\s*(echo|true)\b', text) for text in timed.values())
        add('jobs', 'Background jobs', 'Work that runs on a clock, even when nobody is using the app.',
            [fact('A run that failed says so', False if hides else None, 'It reports success even when the site is down.' if hides else 'Cannot be seen from the code.')], 1, list(timed))

    # Vercel marks each version of main that it put live. When GitHub cannot be asked, nobody knows.
    released = got['released'][0] == 0 and got['released'][1] not in ('', '0')
    is_unknown = got['released'][0] != 0 and base == 'origin/main'
    if is_live or released:
        add('hosting', 'Hosting', 'Keeps the app open to the world. If it stops, everything inside stops.',
            [fact('It is open to the world', True), fact('A saved change goes live by itself', released or None, '' if released else 'Cannot be seen from here.')], 1, ['vercel.json'])
    elif is_unknown:
        add('hosting', 'Hosting', 'Keeps the app open to the world.', [fact('It is open to the world', None, 'GitHub could not be asked.')], 1)
    else:
        add('hosting', 'Hosting', 'Keeps the app open to the world.', [fact('It is open to the world', False, 'No public address was found.')], 0)

    main_code, main = got['main']
    rules_code, rules = got['rules']
    guarded = None if main_code != 0 else main == 'true' or (rules_code == 0 and rules not in ('', '0'))
    add('checks', 'Checks', 'Stand between a change and the live app.', [
        fact('Every change is built and checked by itself', bool(re.search(r'\bbuild\b', on_change))),
        fact('Tests run on every change', bool(tests) and bool(re.search(r'\b(test|vitest|jest|playwright|pytest)\b', on_change)),
             waiting(TEST) if not tests else f'{count(len(tests), "test file")} exist, but nothing runs them by itself.' if not re.search(r'\b(test|vitest|jest|playwright|pytest)\b', on_change) else ''),
        fact('A change that fails cannot go live', guarded,
             'GitHub could not be asked.' if guarded is None else 'GitHub offers this for private projects only on a paid plan.' if not guarded and repo.get('private') and rules_code != 0 else ''),
    ], 0, ['.github', 'vitest.config.mts', 'tests', 'e2e'])
    if ai:
        evals = [f for f in files if re.search(r'(^|/)evals?(/|\.)', f)]
        add('quality', 'AI quality', 'Real answers are read, the mistakes are grouped and counted. This is error analysis.', [
            fact('Answers read and sorted into good and bad', is_read),
            fact('The common mistakes are checked by themselves', bool(evals)),
        ], 1, ['evals'])
    add('watching', 'Watching', 'Looks at the live app and tells you when something breaks.', [
        fact('You are told when it breaks', bool(uses['alerts'])),
        fact('You can see how many people use it', bool(uses['visitors'] or got['visitors'])),
    ], 0, where=users('alerts') + users('visitors') + got['visitors'])

    have = {part['id'] for part in parts}
    for start, end, verb in [('checks', 'hosting', 'lets it in'), ('screens', 'safety', 'asks'), ('safety', 'server', 'lets in'), ('server', 'data', 'saves'), ('server', 'ai', 'asks'),
                             ('server', 'login', 'asks who'), ('server', 'payments', 'charges'), ('server', 'email', 'sends'), ('server', 'files', 'stores'),
                             ('server', 'outside', 'asks'), ('jobs', 'data', 'refreshes'), ('hosting', 'watching', 'shows what happens'), ('ai', 'quality', 'answers')]:
        if start in have and end in have:
            links.append([start, end, verb])
    if 'jobs' in have and 'data' not in have and 'server' in have:
        links.append(['jobs', 'server', 'wakes'])
    return {'parts': parts, 'links': links}


if __name__ == '__main__':
    here = sys.argv[1]
    ref = 'origin/main' if run(['git', 'rev-parse', '-q', '--verify', 'origin/main'], here)[0] == 0 else 'HEAD'
    found = structure(here, ref, [], '--ai' in sys.argv, '--live' in sys.argv)
    for part in (found or {'parts': []})['parts']:
        print(part['name'], '|', part['about'])
        for one in part['facts'] or []:
            print('   ', {True: 'yes', False: 'no ', None: '?  '}[one['is']], one['text'], '·', one['note'])
