#!/usr/bin/env python3
"""Read one project's state from git and GitHub and print it as JSON.

Read-only: it runs `git fetch` (refreshes the view of GitHub) and nothing that
changes files, branches, GitHub or Vercel. To say whether a change can be merged or
undone, git tries it on the side: that touches no file and no branch.

Usage: scan.py /path/to/project
"""
import glob
import json
import os
import re
import sys
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

sys.dont_write_bytecode = True
import command  # noqa: E402
import proof  # noqa: E402
from home import here, project_path, seed  # noqa: E402
from kinds import TEST, kind_of, parts_of, starts_as_website  # noqa: E402
from structure import structure  # noqa: E402
from versions import emptiness, pick  # noqa: E402


# What GitHub said last time, per project.
LAST = here('panel', 'last')


def run(argv, cwd, timeout=40):
    return command.run(argv, cwd, timeout)


def lines(argv, cwd):
    code, out = run(argv, cwd)
    return [line for line in out.splitlines() if line.strip()] if code == 0 else []

# Packages that mean "this project talks to an AI model".
AI_NPM = {'openai', '@anthropic-ai/sdk', 'anthropic', 'ai', 'langchain', '@google/generative-ai', 'replicate',
          'cohere-ai', 'ollama', '@huggingface/inference', 'together-ai', 'groq-sdk'}
AI_NPM_SCOPES = ('@ai-sdk/', '@langchain/')
AI_PY = {'openai', 'anthropic', 'langchain', 'google-generativeai', 'google-genai', 'replicate', 'cohere', 'ollama',
         'huggingface-hub', 'together', 'groq'}
AI_PY_PREFIXES = ('langchain-',)
AI_PY_MODULES = r'openai|anthropic|langchain\w*|google\.generativeai|google\.genai|replicate|cohere|ollama|huggingface_hub|together|groq'
AI_ENV = re.compile(r'^(OPENAI|ANTHROPIC|CLAUDE|GEMINI|GOOGLE_GENERATIVE_AI|GOOGLE_AI|REPLICATE|COHERE|GROQ|TOGETHER|'
                    r'HUGGINGFACE|HUGGING_FACE|HF|MISTRAL|OPENROUTER|OLLAMA|AI_GATEWAY)_'
                    r'(API_KEY|API_TOKEN|TOKEN|KEY|HOST|BASE_URL|MODEL)$')
AI_HOSTS = re.compile(r'api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com')
AI_SKIP = {'node_modules', '.next', '.git', '.claude', 'dist', 'build', '.vercel', '__pycache__', '.venv', 'venv'}
PY_QUOTED = re.compile(r'["\']([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:[<>=!~^][^"\']*)?["\']')
PY_KEYED = re.compile(r'^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=', flags=re.M)
JS_IMPORT = re.compile(
    r'(?:from|require\(|import\(|import)\s*["\']((?:%s)|@ai-sdk/[^"\'/]+|@langchain/[^"\'/]+)(?:/[^"\']*)?["\']'
    % '|'.join(re.escape(name) for name in sorted(AI_NPM, key=len, reverse=True)))
PY_IMPORT = re.compile(r'^\s*(?:import|from)\s+(?:%s)\b' % AI_PY_MODULES, flags=re.M)


def is_ai_npm(name):
    return name in AI_NPM or name.startswith(AI_NPM_SCOPES)


def is_ai_py(name):
    name = name.lower().replace('_', '-')
    return name in AI_PY or name.startswith(AI_PY_PREFIXES)


def read_text(path, limit=300_000):
    try:
        with open(path, encoding='utf-8', errors='ignore') as file:
            return file.read(limit)
    except OSError:
        return ''


def in_words(body):
    """The first plain sentences of a description, without its marks: what the change is, in words."""
    for part in re.split(r'\n\s*\n|\n(?=#|[-*] )|(?<=\n)(?=[^\n]*\n[-*] )', body or ''):
        text = ' '.join(line for line in part.splitlines() if not line.startswith('#')).strip()
        text = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', re.sub(r'[`*]', '', re.sub(r'^[-*] ', '', text))).strip()
        if len(text) < 20:
            continue
        if len(text) <= 180:
            return text[:-1] + '.' if text.endswith(':') else text
        whole = re.match(r'.{40,180}[.!?](?=\s)', text)
        return whole.group(0) if whole else text[:170].rsplit(' ', 1)[0] + '…'
    return ''


def points_in(body):
    """The lists of a description, as it wrote them: what is new for whoever uses the project, and what it says is still to do before merging."""
    lists, title, rows = [], '', []
    for line in re.sub(r'```.*?```', '', body or '', flags=re.S).splitlines() + ['## end']:
        if re.match(r'[-*] ', line):
            # A ticked box is done, so it is not left to do; the marks of an open one are not words.
            if not (re.match(r'[-*] \[[xX]\] ', line) and title.lower().startswith('before merging')):
                rows.append(re.sub(r'^\[[ xX]\] ', '', line[2:]))
        elif line.strip() and not re.match(r'\s', line):
            if rows:
                lists.append((title, rows))
                rows = []
            title = re.sub(r'[#*:]', '', line).strip()
    short = [(name.lower(), [said for said in (first_words(row) for row in rows) if said]) for name, rows in lists]
    before = next((rows for name, rows in short if name.startswith('before merging')), [])
    # Only a list that says it holds the changes: any other could be about tests or about later.
    new = next((rows for name, rows in short if re.match(r"what(?:'s| is)? (?:changed|new|changes|you see)|changes\b|new\b", name)), [])
    if not new and opens_a_list(body) and short and not short[0][0].startswith('before merging'):
        new = short[0][1]
    return new[:4], before[:3]


def opens_a_list(body):
    """A description that starts "Work on two things:" and then lists them: the list says it, the line above only leads in.
    So does one that is nothing but its list."""
    return bool(re.match(r'\s*(?:[^\n#*-][^\n]*:\s*\n+)?[-*] ', body or ''))


def about_of(body):
    return '' if opens_a_list(body) else in_words(body)


def first_words(text, most=200):
    """The first sentence of a line, without its marks, cut between words."""
    text = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', re.sub(r'[`*]', '', text)).strip()
    whole = re.match(r'.{25,}?[.!?](?=\s|$)', text)
    text = whole.group(0) if whole else text
    return text if len(text) <= most else text[:most].rsplit(' ', 1)[0].rstrip(',;:') + '…'


def find_ai(project):
    """Does the project use an AI model? Reads names only: never .env or .env.local, never a value."""
    packages, env_names, callers = [], [], []

    try:
        manifest = json.loads(read_text(os.path.join(project, 'package.json')) or '{}')
    except ValueError:
        manifest = {}
    for group in ('dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'):
        deps = manifest.get(group) if isinstance(manifest, dict) else None
        for name in (deps if isinstance(deps, dict) else {}):
            if is_ai_npm(name) and name not in packages:
                packages.append(name)

    # Python: one requirement per line, or names in pyproject.toml.
    for line in read_text(os.path.join(project, 'requirements.txt')).splitlines():
        name = re.match(r'\s*([A-Za-z0-9][A-Za-z0-9._-]*)', line.split('#')[0])
        if name and is_ai_py(name.group(1)) and name.group(1) not in packages:
            packages.append(name.group(1))
    pyproject = read_text(os.path.join(project, 'pyproject.toml'))
    for name in PY_QUOTED.findall(pyproject) + PY_KEYED.findall(pyproject):
        if is_ai_py(name) and name not in packages:
            packages.append(name)

    # Only the example files, which hold names and placeholders, never the real ones.
    for example in ('.env.example', '.env.sample', '.env.template'):
        for line in read_text(os.path.join(project, example)).splitlines():
            name = re.match(r'\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=', line)
            if name and AI_ENV.match(name.group(1).upper()) and name.group(1) not in env_names:
                env_names.append(name.group(1))

    # Files that import one of the packages, or call a model's address directly. The walk is capped.
    seen = 0
    for root in ('src', 'app', 'lib'):
        for folder, folders, files in os.walk(os.path.join(project, root)):
            folders[:] = sorted(f for f in folders if f not in AI_SKIP)
            for file in sorted(files):
                if seen >= 1500 or len(callers) >= 5:
                    break
                is_py = file.endswith('.py')
                if not is_py and not file.endswith(('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs')):
                    continue
                seen += 1
                text = read_text(os.path.join(folder, file))
                if (PY_IMPORT if is_py else JS_IMPORT).search(text) or AI_HOSTS.search(text):
                    callers.append(os.path.relpath(os.path.join(folder, file), project))

    groups = [['uses the %s package' % name for name in packages],
              ['asks for %s' % name for name in env_names],
              ['%s calls a model' % path for path in callers]]
    # One from each kind in turn, so five lines show the range of proof.
    evidence = []
    while len(evidence) < 5 and any(groups):
        for group in groups:
            if group and len(evidence) < 5:
                evidence.append(group.pop(0))
    return {'has': len(evidence) > 0, 'evidence': evidence}


def check_word(checks):
    """A pull request's automatic checks in one word: failed, running, passed or none."""
    states = [(c.get('conclusion') or c.get('state') or '').upper() for c in checks or []]
    passed = ('SUCCESS', 'NEUTRAL', 'SKIPPED')
    unfinished = ('', 'PENDING', 'IN_PROGRESS', 'QUEUED', 'EXPECTED', 'WAITING', 'REQUESTED')
    # Anything that is neither finished well nor still going counts as failed: never "passed" by default.
    if any(s not in passed + unfinished for s in states):
        return 'failed'
    return 'running' if any(s in unfinished for s in states) else 'passed' if states else 'none'


# A decision may be this long before it is cut; the whole text is in the file.
DECISION_MAX = 2000
# The lines under an entry, as plugin/guides/decisions.md asks for them.
DECISION_FIELD = re.compile(r'^\s+[-*]\s+(decision|why|not|scope|source|replaces|status|key|details|original):\s*(.*)$', re.I)
DECISION_HEAD = re.compile(r'^- (\d{4}-\d{2}-\d{2})(?: \([^)]*\))?(?::| ·)\s+(\S.*)$')


def short_title(text):
    """A title for an entry that has none: its first clause, and whether anything was left out."""
    text = re.sub(r'\s+', ' ', re.sub(r'[`*]', '', text)).strip()
    if len(text) <= 70:
        return text.rstrip('.;:,'), False
    # What stands in brackets is detail, most often a file name.
    bare, was = re.sub(r'\s*\([^()]*\)', '', text), text
    while bare != was:
        bare, was = re.sub(r'\s*\([^()]*\)', '', bare), bare
    # Never inside a quotation or an open bracket.
    is_whole = lambda part: part.count('(') == part.count(')') and part.count('"') % 2 == 0
    ends = lambda mark, least: [found.start() for found in re.finditer(mark, bare) if least <= found.start() <= 70 and is_whole(bare[:found.start()])]
    clauses = ends(r'[.;:] | — ', 12)
    if clauses:
        return bare[:clauses[0]].rstrip('.;:,'), True
    if len(bare) <= 70:
        return bare.rstrip('.;:,'), True
    # No clause ends in time: cut at a comma or between words, never on a word that only leads on, and show that it goes on.
    commas = ends(r', ', 24)
    cut = bare[:commas[0]] if commas else bare[:68].rsplit(' ', 1)[0]
    while re.search(r' (a|an|the|and|or|in|on|of|at|to|by|for|from|with|is|are|that|which|only)$', cut):
        cut = cut.rsplit(' ', 1)[0]
    return cut.rstrip('.;:,') + '…', True


def old_parts(text):
    """The parts of an entry on one line: what · why · not: what was rejected."""
    parts = [part.strip() for part in text.split(' · ')]
    rejected = [part[4:].strip() for part in parts[1:] if part.lower().startswith('not:')]
    why = ' · '.join(part for part in parts[1:] if not part.lower().startswith('not:'))
    what = parts[0]
    # Some lines name their reason in the sentence itself.
    named = None if why else re.search(r'(?<=[.;]) (?:Why|Reason): (.+)$', what)
    if named:
        what, why = what[:named.start()].strip(), named[1]
    return what, why, rejected


def decided(lines):
    """One entry of the log, its first line and the lines under it, or None when it has no date. Nothing is filled in: a part
    that was not recorded is empty."""
    head = DECISION_HEAD.match(lines[0])
    if not head:
        return None
    held, last = {}, None
    text = head[2]
    for line in lines[1:]:
        field = DECISION_FIELD.match(line)
        if field:
            last = field[1].lower()
            held.setdefault(last, []).append(field[2].strip())
        elif last:
            held[last][-1] += ' ' + re.sub(r'^[-*]\s+', '', line.strip())
        else:
            text += ' ' + re.sub(r'^[-*]\s+', '', line.strip())
    first = lambda name: (held.get(name) or [''])[0][:DECISION_MAX]
    what, why, rejected = old_parts(text)
    _, old_why, old_rejected = old_parts(first('original')) if first('original') else ('', '', [])
    title, is_cut = short_title(what)
    why = first('why') or why or old_why
    return {
        'date': head[1], 'title': title, 'isCut': is_cut, 'what': first('decision') or ('' if held.get('original') else what[:DECISION_MAX]),
        'why': '' if why.lower().strip(' ."') == 'reason not given' else why[:DECISION_MAX],
        'not': [one[:DECISION_MAX] for one in held.get('not') or rejected or old_rejected if one][:8],
        'scope': first('scope')[:60], 'source': first('source')[:200], 'replaces': first('replaces')[:300], 'status': first('status')[:200],
        'details': first('details'), 'isKey': first('key').lower().rstrip('.') == 'yes', 'original': first('original'),
    }


def entries_of(text):
    """The entries of a log: each line that starts with "- ", with the indented lines under it."""
    found = []
    for line in text.splitlines():
        if line.startswith('- '):
            found.append([line])
        elif found and found[-1] and re.match(r'\s+\S', line):
            found[-1].append(line)
        elif line.strip():
            # Any other text ends the entry above it.
            found.append([])
    return [one for one in (decided(lines) for lines in found if lines) if one]


def decisions(project, base, on_github, branch='main'):
    """The project's decision log: how many entries that version holds, where to read it, and the entries (newest first, up to 200).
    None when there is none."""
    for path in ('docs/DECISIONS.md', 'DECISIONS.md'):
        code, text = run(['git', 'show', f'{base}:{path}'], project)
        if code != 0:
            continue
        origin = run(['git', 'remote', 'get-url', 'origin'], project)[1].strip()
        repo = re.search(r'github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$', origin)
        entries = entries_of(text)
        # Most logs grow at the end, so of one day the last line is the newest.
        if entries and entries[0]['date'] <= entries[-1]['date']:
            entries.reverse()
        return {'count': len(re.findall(r'^- ', text, re.M)), 'path': path,
                'url': f'https://github.com/{repo.group(1)}/blob/{quote(branch)}/{path}' if on_github and repo else '',
                'entries': sorted(entries, key=lambda one: one['date'], reverse=True)[:200]}
    return None


def saved_of(project, base, shown, on_github, uncommitted):
    """How far the version that holds the product is saved, each step only as far as Git shows it: committed, in main, on GitHub.
    `only` counts the commits that no copy elsewhere holds, as of the last fetch or push. `hasCopy`: a copy exists, on GitHub or not."""
    has_main = base != 'HEAD'
    ref, name = shown.ref, shown.name if has_main else run(['git', 'branch', '--show-current'], project)[1] or 'no branch'
    remote = run(['git', 'config', '--get-regexp', r'^remote\..*\.url$'], project)[1]
    number = lambda *argv: int(run(['git', 'rev-list', '--count', *argv], project)[1] or 0)
    has_copies = run(['git', 'for-each-ref', '--count=1', 'refs/remotes'], project)[1] != ''
    return {'sha': run(['git', 'rev-parse', '--short', ref], project)[1], 'date': run(['git', 'log', '-1', '--format=%cs', ref], project)[1], 'name': name, 'place': shown.place, 'commits': number(ref), 'notInMain': number(ref, f'^{base}') if ref != base else 0,
            'notOnGitHub': number(ref, '--not', '--remotes') if has_copies else number(ref),
            'only': number('--branches', 'HEAD', '--not', '--remotes') if has_copies else number('--branches', 'HEAD'),
            'uncommitted': uncommitted if shown.place != 'worktree' else None, 'isMain': has_main and (ref == base or name in ('main', 'main on this Mac')), 'hasMain': has_main,
            'hasGitHub': has_copies and 'github.com' in remote, 'hasCopy': on_github or has_copies}


def conflict_of(project, pr):
    """Whether a pull request changes the same lines as the branch it goes into: yes, no or unknown. Just after a push
    GitHub has not worked it out yet and answers UNKNOWN, so git tries the merge here, without touching any file."""
    if pr.get('mergeable') in ('CONFLICTING', 'MERGEABLE'):
        return 'yes' if pr['mergeable'] == 'CONFLICTING' else 'no'
    if pr.get('isCrossRepository'):
        return 'unknown'
    code, tree = run(['git', 'merge-tree', '--write-tree', f"origin/{pr.get('baseRefName') or 'main'}", f"origin/{pr['headRefName']}"], project)
    # A command that could not run also ends with 1, but then there is no merged tree.
    return {0: 'no', 1: 'yes'}.get(code, 'unknown') if tree else 'unknown'


# Branches that work is released or collected through: a pull request into one is not finished by reaching main.
LASTING = re.compile(r'^(dev|develop|development|next|staging|stage|prod|production|live|release|releases|gh-pages)([/.-]|$)', re.I)


def undone_since(project, head, base):
    """The commits that a later one on main says it reverts. Reverting a merge takes out all that came with it, also the reverts in it:
    so what was taken out and put back is not in here."""
    _, raw = run(['git', 'log', '--topo-order', f'{head}..{base}', '--format=%x1e%H%x1f%P%x1f%s%x1f%b'], project)
    rows = [(row.strip().split('\x1f') + [''] * 3)[:4] for row in raw.split('\x1e') if row.strip()]
    merges = {sha for sha, parents, _, _ in rows if ' ' in parents}
    numbers = {}
    for sha, _, subject, _ in rows:
        own = re.search(r'^Merge pull request #(\d+)|\(#(\d+)\)\s*$', subject)
        if own:
            numbers[own[1] or own[2]] = sha
    undone = set()
    for sha, _, _, body in rows:  # Newest first: what a later one took out no longer counts.
        if sha in undone:
            continue
        named = [numbers.get(one) for one in re.findall(r'^Reverts \S*#(\d+)', body, re.M)]
        for one in {*re.findall(r'This reverts commit ([0-9a-f]{40})', body), *filter(None, named)}:
            undone.add(one)
            if one in merges:
                undone.update(lines(['git', 'rev-list', f'{one}^1..{one}'], project))
    return undone


def in_main(project, base, head, into='main'):
    """Whether main already holds an open pull request, and through which one. None when it does not, or when that is not certain:
    the page advises closing what this names. GitHub closes a pull request by itself only when its own target branch gets the
    commits: one that was built on another branch, or went in together with others, stays open.
    how: "commits" main has its commits; "content" merging it changes no file; "gone" main has its commits, but not (all) its changes."""
    if not head or base != 'origin/main' or run(['git', 'cat-file', '-e', f'{head}^{{commit}}'], project)[0] != 0:
        return None
    trunk = lines(['git', 'rev-list', '--first-parent', base], project)
    contains = lambda one: run(['git', 'merge-base', '--is-ancestor', one, base], project)[0] == 0
    if into != 'main':
        # Only a branch that went into main itself: not one for releases, and not one that follows main.
        code, target = run(['git', 'rev-parse', '-q', '--verify', f'origin/{into}'], project)
        if code != 0 or LASTING.match(into) or target in trunk or not contains(target):
            return None
    names = lambda one, other: set(run(['git', 'diff', '--name-only', '--no-renames', '-z', one, other], project)[1].split('\0')) - {''}
    if contains(head):
        # A version of main itself brings main somewhere else; nothing was merged.
        if head in trunk:
            return None
        # The oldest version of main that holds it is the one that brought it in.
        holds = set(lines(['git', 'rev-list', '--ancestry-path', f'{head}..{base}'], project))
        first = next((sha for sha in reversed(trunk) if sha in holds), '')
        code, fork = run(['git', 'merge-base', head, f'{first}^1'], project) if first else (1, '')
        if code != 0:
            return None
        found = re.search(r'^Merge pull request #(\d+)|\(#(\d+)\)\s*$', run(['git', 'log', '-1', '--format=%s', first], project)[1])
        by = int(found[1] or found[2]) if found else None
        # A file it changed that stayed as it was when it went in (left out when conflicts were resolved), or is so again today.
        before = f'{first}^1'
        missing = (names(fork, head) & names(before, head) & names(base, head)) - (names(before, first) & names(before, base))
        own = {first, *lines(['git', 'rev-list', f'{fork}..{head}'], project)}
        return {'how': 'gone' if missing or own & undone_since(project, head, base) else 'commits', 'by': by}
    # Squashed or copied, its commits have other names in main. Then merging it changes no file. One without any change is just begun.
    code, fork = run(['git', 'merge-base', head, base], project)
    if code != 0 or not names(fork, head):
        return None
    code, tree = run(['git', 'merge-tree', '--write-tree', base, head], project)
    if code == 0 and tree and tree == run(['git', 'rev-parse', f'{base}^{{tree}}'], project)[1]:
        return {'how': 'content', 'by': None}
    return None


def clash_of(project, one, other):
    """Whether two open pull requests edit the same lines (yes, no or unknown), and in which files. A branch
    of a fork is not here, and one with the same name here is another branch."""
    if one.get('isFork') or other.get('isFork'):
        return 'unknown', []
    code, out = run(['git', '-c', 'core.quotePath=false', 'merge-tree', '--write-tree', '--name-only', '--no-messages', f"origin/{one['branch']}", f"origin/{other['branch']}"], project)
    if not out or code not in (0, 1):
        return 'unknown', []
    return ('yes', sorted(set(out.splitlines()[1:]))) if code == 1 else ('no', [])


def clashes(project, pr):
    return conflict_of(project, pr) == 'yes'


# Which versions of main Vercel says it put online. Asked of GitHub, where Vercel leaves its word on each version.
DEPLOYED = ['gh', 'api', 'graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f',
            'query=query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ref(qualifiedName: "refs/heads/main") '
            '{ target { ... on Commit { history(first: 60) { nodes { oid status { contexts { context state } } } } } } } } }',
            '--jq', '.data.repository.ref.target.history.nodes[]? | .oid as $o | [.status.contexts[]? | select(.context | startswith("Vercel")) | .state] | select(length > 0) | "\\($o) \\(join(","))"']


def online_of(project, base, said):
    """The version of main that visitors see, how many newer ones main holds, and what became of the newest. None when nobody says."""
    states = dict(line.split(' ', 1) for line in said.splitlines() if re.fullmatch(r'[0-9a-f]{40} [A-Z,]+', line))
    # A version inside a branch has a mark too, but from its preview.
    main = lines(['git', 'log', base, '--first-parent', '-60', '--format=%H'], project)
    for behind, sha in enumerate(main):
        if sha in states and set(states[sha].split(',')) == {'SUCCESS'}:
            newest = set(states.get(main[0], '').split(','))
            return {'sha': sha, 'behind': behind, 'newest': 'online' if behind == 0 else 'failed' if newest & {'FAILURE', 'ERROR'} else 'going' if 'PENDING' in newest else 'unknown'}
    return None


def undo_of(project, base, tree, sha):
    """What would happen if one version were taken back out of main while everything after it stays: clean, clash (later work
    changed the same lines), gone (nothing of it is left), first (nothing before it) or unknown. Tried on the side, by git.
    With it, for a clean one, what main would then differ in."""
    code, before = run(['git', 'rev-parse', '--verify', '--quiet', f'{sha}^1^{{tree}}'], project)
    if code != 0:
        return 'first', None
    # A stand-in for "that version, taken back": always the same one, so asking again leaves nothing new behind.
    code, back = run(['env', 'GIT_AUTHOR_DATE=2000-01-01T00:00:00Z', 'GIT_COMMITTER_DATE=2000-01-01T00:00:00Z', 'git', '-c', 'user.name=vibe-team',
                      '-c', 'user.email=vibe-team@localhost', 'commit-tree', before, '-p', sha, '-m', 'undo'], project)
    if code != 0:
        return 'unknown', None
    code, out = run(['git', 'merge-tree', '--write-tree', base, back], project)
    if not out or code not in (0, 1):
        return 'unknown', None
    after = out.split()[0]
    return ('clash', None) if code == 1 else ('gone', None) if after == tree else ('clean', effect_of(project, base, after))


def effect_of(project, base, after):
    """What main would differ in after a revert: files that would be deleted, come back, or return to their earlier text."""
    code, out = run(['git', '-c', 'core.quotePath=false', 'diff', '--no-renames', '--raw', '--numstat', base, after], project)
    if code != 0:
        return None
    effect = {'deleted': [], 'back': [], 'edited': [], 'plus': 0, 'minus': 0}
    for line in out.splitlines():
        marks, _, path = line.rpartition('\t')
        if line.startswith(':'):
            effect[{'D': 'deleted', 'A': 'back'}.get(marks[-1:], 'edited')].append(path)
        else:
            plus, minus = (marks.split('\t') + ['0', '0'])[:2]
            effect['plus'] += int(plus) if plus.isdigit() else 0
            effect['minus'] += int(minus) if minus.isdigit() else 0
    return effect


def points_of(project, base, limit=16):
    """The last versions of main, newest first: what each brought, and whether it can be undone."""
    code, raw = run(['git', 'log', base, '--first-parent', '-m', '--name-only', f'-{limit}', '--format=%x1e%H%x1f%P%x1f%cI%x1f%s%x1f%b%x1f'], project)
    points = []
    # `run` trims the ends, and the first mark counts as a space.
    for row in [one for one in raw.split('\x1e') if one.strip()] if code == 0 else []:
        sha, parents, date, subject, body, files = (row.split('\x1f') + [''] * 6)[:6]
        is_merge = ' ' in parents
        number = re.search(r'^Merge pull request #(\d+)', subject) if is_merge else re.search(r'\(#(\d+)\)\s*$', subject)
        source = re.search(r'from [^/\s]+/(\S+)', subject)
        first = next((line.strip() for line in body.splitlines() if line.strip()), '')
        title = first if is_merge and source and first else re.sub(r'\s*\(#\d+\)\s*$', '', subject)
        points.append({'date': date, 'sha': sha, 'pr': int(number.group(1)) if number else None, 'title': title[:160],
                       'branch': source.group(1) if source else subject[:80], 'files': [line for line in files.splitlines() if line.strip()],
                       **({} if is_merge or number else {'isCommit': True})})
    _, tree = run(['git', 'rev-parse', f'{base}^{{tree}}'], project)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for point, (undo, effect) in zip(points, pool.map(lambda one: undo_of(project, base, tree, one['sha']), points)):
            point['undo'] = undo
            point['effect'] = effect
    # The later versions that changed the same files, for the one that cannot simply be taken out.
    for index, point in enumerate(points):
        after = [later for later in points[:index] if set(later['files']) & set(point['files'])] if point['undo'] == 'clash' else []
        point['laterSame'] = [f"#{later['pr']}" if later['pr'] else f'"{later["title"][:60]}"' for later in after]
    for point in points:
        point['fileCount'] = len(point.pop('files'))
    return points


def unsaved_of(project):
    """Every folder of this project on this Mac with files that are not saved as a version yet. None for one git could not read."""
    def count_of(folder):
        code, out = run(['git', 'status', '--porcelain'], folder)
        return len(out.splitlines()) if code == 0 else None
    folders = [line[len('worktree '):] for line in lines(['git', 'worktree', 'list', '--porcelain'], project) if line.startswith('worktree ')]
    with ThreadPoolExecutor(max_workers=8) as pool:
        counts = list(pool.map(lambda folder: count_of(folder) if os.path.isdir(folder) else 0, folders))
    return [{'folder': 'main folder' if index == 0 else os.path.basename(folder), 'files': count}
            for index, (folder, count) in enumerate(zip(folders, counts)) if count != 0]


def task_of(body):
    """The task a pull request says it finishes, in the words GitHub itself acts on ("Closes #4"). None when it names none or several."""
    # An example written as code is not a promise; GitHub does not act on it either.
    body = re.sub(r'```.*?```|`[^`\n]*`', ' ', body or '', flags=re.S)
    found = set(re.findall(r'\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)\b', body, re.I))
    return int(found.pop()) if len(found) == 1 else None


def maker_of(project, base, branch):
    """Who wrote the versions of a branch: Claude when they are signed that way, else the name on the newest one."""
    said = lines(['git', 'log', f'{base}..origin/{branch}', '-50', '--format=%an%x1f%(trailers:key=Co-authored-by,valueonly,separator=%x2C)'], project)
    if any('claude' in line.lower() for line in said):
        return 'Claude'
    return said[0].split('\x1f')[0].strip() if said else ''


# Any of these holds the plan.
PLANS = ('SPEC.md', 'docs/SPEC.md', 'docs/BLUEPRINT.md', 'CLAUDE.md')


def part_facts(found, key):
    return next((part['facts'] or [] for part in (found or {}).get('parts', []) if part['id'] == key), [])


def is_online(found):
    """Whether anyone can open the site: the first thing Hosting is judged on. None when it cannot be told."""
    return next((fact['is'] for fact in part_facts(found, 'hosting')), False)


def has_judged_answers(name):
    """Whether the Tests page holds answers of the project's AI that were judged. The chats keep them in their shared memory."""
    try:
        newest = max(glob.glob(os.path.expanduser('~/.claude/plugins/store/vibe-team_inline-*.json')), key=os.path.getmtime)
        with open(newest, encoding='utf-8') as held:
            return bool(json.load(held)[f'bundle:{name}']['tests']['traces'])
    except (OSError, ValueError, KeyError, TypeError):
        return False


def stages_of(found, is_site, is_planned, total, closed, is_main=True):
    """The one path of a project: its big stages, in order. The first that is not done is where she is.
    The page and the chat read it from here, so they always give the same answer."""
    is_open = is_main and is_online(found) is True
    # Set only for a project that is not a website: whether others are meant to have it.
    is_shared = (found or {}).get('isForOthers')
    if is_shared or (is_shared is None and (is_open or (is_site and found))):
        judged = [part['facts'] for part in found['parts'] if part['facts'] is not None]
        is_ready = is_open and all(fact['is'] is True for facts in judged for fact in facts)
        # A site people can open is past planning and building, whatever file is missing. It stays at Online until every part is ready.
        path = [('Plan', is_planned or is_open), ('Build', is_open), ('Shared' if is_shared else 'Online', is_ready), ('Production ready', is_ready)]
    else:
        is_built = is_main and total > 0 and closed == total
        path = [('Plan', is_planned), ('Build', is_built), ('Finished', is_built)]
    # One path: a stage counts as done only when every stage before it is done.
    stages, reached = [], True
    for name, is_done in path:
        reached = reached and is_done
        stages.append({'name': name, 'isDone': reached})
    return stages


def gate_items(stage, has, scan, colours):
    """What to settle in this stage. True and false are facts from the folder; None is a question only she can answer.
    Left out: what the Now page already lists as a to-do, such as putting the site online."""
    found = scan.get('structure')
    is_site = scan['kind']['kind'] == 'website'
    if stage == 'Plan':
        return [('Write the plan', False), ('Target user and their main task', None),
                ('Whether it needs saved data or accounts', None), ('How you will confirm it is finished', None)]
    if stage == 'Build':
        left = [task for task in scan['tasks'] if not task['isDone']]
        tasks = [('Tasks listed as GitHub issues', scan['issues']['total'] > 0),
                 # Tasks that all name their files are sorted by the page itself.
                 *([] if left and all(task['touches'] for task in left) else [('Tasks that can run in parallel', None)])]
        if not is_site:
            return [('Project rules in CLAUDE.md', has('CLAUDE.md')), *([('Visual direction chosen from two or three options', None)] if scan['kind']['kind'] in ('game', 'phone') else []), *tasks]
        is_offered = scan['where'] == 'live' and bool(found)
        return [*([] if is_offered else [('Vercel connected', has('.vercel')), ('One change confirmed in production', None)]),
                ('Project rules in CLAUDE.md', has('CLAUDE.md')), ('Automated checks on every pull request', has('.github/workflows')),
                ('Visual direction chosen from two or three options', None),
                ('Colors defined as design tokens' + (f' ({colours} hard-coded)' if colours > 10 else ''), colours <= 10),
                *tasks]
    if stage == 'Shared':
        return [('Tested by a first-time user', None), *((fact['text'], None) for part in found['parts'] for fact in part['facts'] or [] if fact['is'] is None)]
    if stage == 'Online':
        goes_live = [fact['is'] for fact in part_facts(found, 'hosting')[1:2]] == [True]
        # What code cannot show keeps a site at Online too, so it is asked here: otherwise nothing would say why.
        unknown = [fact['text'] for part in found['parts'] if part['id'] != 'hosting' for fact in part['facts'] or [] if fact['is'] is None]
        return [*([] if has(*PLANS) else [('Written plan', False)]), *([] if has('CLAUDE.md') else [('Project rules in CLAUDE.md', False)]),
                *([] if goes_live else [('One change confirmed in production', None)]), ('Checked on a phone', None), *((text, None) for text in unknown)]
    return []


def uses_web(project):
    try:
        with open(os.path.join(project, 'package.json'), encoding='utf-8') as held:
            manifest = json.load(held)
        return any(name in {**(manifest.get('dependencies') or {}), **(manifest.get('devDependencies') or {})}
                   for name in ('next', 'react', 'vite', 'astro', 'svelte', 'vue'))
    except (OSError, ValueError, AttributeError, TypeError):
        return True


def owner_names(project):
    """The words that name the owner in a task's "Needs:" line: you, me, owner, their GitHub login and their Git name."""
    names = {'you', 'me', 'owner', 'the owner'}
    for argv in (['gh', 'api', 'user', '--jq', '.login'], ['git', 'config', 'user.name']):
        code, said = run(argv, project, 10)
        if code == 0 and said.strip():
            names.add(said.strip().lower())
    return names


def is_owner(needs, owner):
    first = re.split(r'[,;(]| and ', needs.strip().lower())[0].strip().lstrip('@')
    return first != '' and any(first == name or first.startswith(name + ' ') for name in owner)


def main():
    seed()
    project = project_path(sys.argv[1])
    # Asked of GitHub once, alongside everything else.
    owner_asked = ThreadPoolExecutor(max_workers=1).submit(owner_names, project)
    name = project.rstrip('/').split('/')[-1]
    result = {'project': name, 'path': project, 'ok': True, 'problems': []}

    code, _ = run(['git', 'rev-parse', '--git-dir'], project)
    if code != 0:
        print(json.dumps({'project': name, 'ok': False, 'problems': [command.why_no_git(project)]}))
        return

    # GitHub is asked these things at the same time. A project that has no GitHub copy is read from the laptop alone.
    has_remote = run(['git', 'remote'], project)[1] != ''
    pr_code, pr_raw, issue_code, issue_raw, deployed = 0, '[]', 0, '[]', ''
    merged_code, merged_raw = 1, ''
    if has_remote:
        with ThreadPoolExecutor(max_workers=5) as pool:
            fetching = pool.submit(run, ['git', 'fetch', '--quiet', '--prune'], project)
            asking_prs = pool.submit(run, ['gh', 'pr', 'list', '--state', 'open', '--limit', '30', '--json',
                                           'number,title,headRefName,headRefOid,baseRefName,isDraft,updatedAt,mergeable,body,'
                                           'statusCheckRollup,files,url,comments,isCrossRepository,headRepositoryOwner'], project, 60)
            asking_issues = pool.submit(run, ['gh', 'issue', 'list', '--state', 'all', '--limit', '200',
                                              '--json', 'state,number,title,body,closedAt'], project)
            asking_online = pool.submit(run, DEPLOYED, project)
            asking_merged = pool.submit(run, ['gh', 'pr', 'list', '--state', 'merged', '--limit', '30', '--json', 'number,body'], project)
            fetched, _ = fetching.result()
            pr_code, pr_raw = asking_prs.result()
            issue_code, issue_raw = asking_issues.result()
            deployed = asking_online.result()[1]
            merged_code, merged_raw = asking_merged.result()
        if fetched != 0:
            result['problems'].append('could not reach GitHub; showing the last known state')

    # Without GitHub, what it said last time is shown, never an empty list that looks like "nothing is waiting".
    kept = os.path.join(LAST, f'{name}.json')
    if has_remote and pr_code == 0 and issue_code == 0:
        try:
            os.makedirs(LAST, exist_ok=True)
            with open(kept + '.tmp', 'w', encoding='utf-8') as out:
                json.dump({'prs': pr_raw, 'issues': issue_raw}, out)
            os.replace(kept + '.tmp', kept)
        except OSError:
            pass
    elif has_remote:
        try:
            with open(kept, encoding='utf-8') as held:
                last = json.load(held)
            result['lastSeen'] = int(os.path.getmtime(kept) * 1000)
            if pr_code != 0:
                pr_code, pr_raw = 0, last['prs']
            if issue_code != 0:
                issue_code, issue_raw = 0, last['issues']
        except (OSError, ValueError, KeyError):
            result['lastSeen'] = 0

    # The line everything is compared with: GitHub's main, or the laptop's own when there is no GitHub copy.
    def exists(ref):
        return run(['git', 'rev-parse', '--verify', '--quiet', ref], project)[0] == 0
    on_github = exists('origin/main')
    base = 'origin/main' if on_github else 'main' if exists('main') else 'HEAD'
    # What kind of project this is. One that is on Vercel is a website, unless it is clearly a game or an app.
    is_linked = os.path.exists(os.path.join(project, '.vercel'))
    # The version the Structure page shows. Everything else on the pages stays about main, unless main has no app code yet.
    shown, others, why, is_unsure = pick(project, base)
    main_map = next((one for one in others if one.place == 'main'), shown)
    # While main is empty, a branch tells what is being built, and never that it is built or online.
    is_main = main_map.ref == base

    def kind_in(version):
        kind = kind_of(version.saved)
        if (kind['kind'] in ('tool', 'library', 'unknown') and is_linked) or (kind['kind'] == 'unknown' and starts_as_website(project)):
            kind = {**kind, 'kind': 'website', 'name': 'a website'}
        return kind
    kinds = {one.ref: kind_in(one) for one in (shown, *others)}
    kind = kinds[main_map.ref]
    public_kind = lambda version: {name: kinds[version.ref][name] for name in ('kind', 'name', 'madeWith')}
    result['kind'] = public_kind(main_map)
    is_website = kind['kind'] == 'website'
    is_site = is_website and any(os.path.exists(os.path.join(project, n)) for n in ('package.json', '.vercel'))
    result['where'] = 'laptop' if not on_github else 'live' if is_site else 'github'
    result['versions'] = int(run(['git', 'rev-list', '--count', base], project)[1] or 0)

    # The log of the version that holds the product. Main's own only while that version has none: it can lie behind by all the work.
    held = decisions(project, shown.ref, exists(f'refs/remotes/origin/{shown.name}'), shown.name) if shown.ref != base else None
    result['decisions'] = {**held, 'on': shown.name} if held else decisions(project, base, on_github)

    # The project's page on GitHub, and what visitors of its website see.
    origin = run(['git', 'remote', 'get-url', 'origin'], project)[1]
    repo = re.search(r'github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$', origin)
    result['repo'] = f'https://github.com/{repo.group(1)}' if repo else ''
    result['online'] = online_of(project, base, deployed) if is_website and on_github else None

    # What is live: the newest commit on GitHub's main.
    _, live = run(['git', 'log', base, '-1', '--format=%h|%cI|%s'], project)
    sha, when, subject = (live.split('|', 2) + ['', '', ''])[:3]
    merged_pr = re.search(r'#(\d+)', subject)
    result['live'] = {'sha': sha, 'date': when[:10], 'subject': subject,
                      'pr': int(merged_pr.group(1)) if merged_pr else None}

    # Laptop main compared with GitHub main.
    _, counts = run(['git', 'rev-list', '--left-right', '--count', 'main...origin/main'], project)
    ahead, behind = (counts.split() + ['0', '0'])[:2] if counts else ('0', '0')
    result['laptopMain'] = {'ahead': int(ahead), 'behind': int(behind)}

    _, branch = run(['git', 'branch', '--show-current'], project)
    result['current'] = {'branch': branch,
                         'uncommitted': len(lines(['git', 'status', '--porcelain'], project))}
    result['saved'] = saved_of(project, base, shown, on_github, result['current']['uncommitted'])
    unsaved = unsaved_of(project)
    result['unsaved'] = [one for one in unsaved if one['files']]
    result['unread'] = [one['folder'] for one in unsaved if one['files'] is None]

    # Open pull requests.
    code, raw = pr_code, pr_raw
    prs = []
    if code != 0:
        result['problems'].append('could not read pull requests from GitHub')
    else:
        for pr in json.loads(raw or '[]'):
            preview = None
            for comment in reversed(pr.get('comments') or []):
                found = re.search(r'https://[A-Za-z0-9.-]+\.vercel\.app[^\s)\]"<]*', comment.get('body') or '')
                if found:
                    preview = found.group(0)
                    break
            conflict = conflict_of(project, pr)
            new, before = points_in(pr.get('body'))
            # Somebody else's copy can have a branch called main too. "owner:main", as GitHub writes it, can be no branch of this project.
            is_fork = bool(pr.get('isCrossRepository'))
            branch = f"{(pr.get('headRepositoryOwner') or {}).get('login') or 'fork'}:{pr['headRefName']}" if is_fork else pr['headRefName']
            prs.append({
                'number': pr['number'], 'title': pr['title'], 'branch': branch, 'isFork': is_fork, 'hasText': bool((pr.get('body') or '').strip()),
                'head': pr.get('headRefOid') or '',
                'isDraft': bool(pr.get('isDraft')), 'updated': (pr.get('updatedAt') or '')[:10],
                'hasConflict': conflict == 'yes', 'conflict': conflict,
                # Open on GitHub does not mean that anything is left to merge.
                'inMain': in_main(project, base, pr.get('headRefOid'), pr.get('baseRefName') or 'main'),
                # The branch it goes into: not main when it is built on another change.
                'into': pr.get('baseRefName') or 'main',
                'by': '' if is_fork else maker_of(project, base, branch),
                'checks': check_word(pr.get('statusCheckRollup')),
                'preview': preview, 'url': pr.get('url'), 'about': about_of(pr.get('body')), 'task': task_of(pr.get('body')),
                'changes': new, 'before': before,
                'files': {f['path']: [f.get('additions') or 0, f.get('deletions') or 0] for f in pr.get('files') or []},
            })
    prs.sort(key=lambda p: p['number'], reverse=True)

    # Which open pull requests change the same file.
    collisions = []
    for i, first in enumerate(prs):
        for second in prs[i + 1:]:
            shared = sorted(set(first['files']) & set(second['files']))
            # What main holds already cannot get in the way of anything.
            if shared and not first['inMain'] and not second['inMain']:
                collisions.append({'a': first['number'], 'b': second['number'], 'files': shared[:6],
                                   'count': len(shared), 'shared': shared})
    # Files in common are only a hint. Whether the edits collide is tried by merging the two on the side.
    by_number = {pr['number']: pr for pr in prs}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for hit, (clash, files) in zip(collisions, pool.map(lambda one: clash_of(project, by_number[one['a']], by_number[one['b']]), collisions)):
            hit['clash'], hit['clashFiles'] = clash, len(files)
            # File by file, for the comparison: the ones with edits to the same lines first.
            hit['edits'] = sorted(({'path': path, 'same': path in files if clash != 'unknown' else None, 'a': by_number[hit['a']]['files'][path], 'b': by_number[hit['b']]['files'][path]}
                                   for path in hit.pop('shared')), key=lambda one: (not one['same'], -sum(one['a']) - sum(one['b'])))[:14]
    with_files = [{'number': pr['number'], 'files': list(pr['files'])} for pr in prs if not pr['inMain']]
    # A few of the files, so the Structure page can show which part of the app each change is about.
    for pr in prs:
        pr['paths'] = list(pr['files'])[:40]
        pr['fileCount'] = len(pr.pop('files'))
    result['prs'] = prs
    result['collisions'] = collisions

    # Work that exists on the laptop but has no open pull request.
    pr_branches = {pr['branch'] for pr in prs}
    laptop = []
    for row in lines(['git', 'for-each-ref', '--sort=-committerdate', 'refs/heads', '--no-merged', base,
                      '--format=%(refname:short)|%(committerdate:short)|%(upstream:short)|%(upstream:track)|%(subject)'], project):
        ref, date, upstream, track, subject = (row.split('|', 4) + ['', '', '', '', ''])[:5]
        if ref in pr_branches or ref == 'main':
            continue
        laptop.append({'branch': ref, 'date': date, 'isOnGitHub': bool(upstream), 'subject': subject,
                       # It was on GitHub, and its copy there was deleted.
                       **({'isGone': True} if track == '[gone]' else {})})
    result['laptopOnly'] = laptop[:12]
    result['laptopOnlyMore'] = max(0, len(laptop) - 12)

    # The last versions of main, newest first, for the branch drawing and for going back.
    merges = points_of(project, base)
    try:
        said = {pr['number']: pr.get('body') for pr in json.loads(merged_raw)} if merged_code == 0 else {}
    except ValueError:
        said = {}
    for point in merges:
        point['about'] = about_of(said.get(point['pr']))
        point['changes'] = points_in(said.get(point['pr']))[0]
        point['hasText'] = bool((said[point['pr']] or '').strip()) if point['pr'] in said else None
    result['recentMerges'] = merges

    # Where each open branch left main: how many of those merges happened after it.
    def merges_since(ref):
        code, fork = run(['git', 'merge-base', base, ref], project)
        if code != 0 or not fork:
            return len(merges)
        _, base_date = run(['git', 'log', '-1', '--format=%cI', fork], project)
        return sum(1 for merge in merges if merge['date'] > base_date)

    for pr in prs:
        pr['mergesSince'] = 0 if pr['isFork'] else merges_since('origin/' + pr['branch'])
    for item in result['laptopOnly']:
        item['mergesSince'] = merges_since(item['branch'])
    for merge in merges:
        merge['date'] = merge['date'][:10]

    # What can be tidied.
    local_merged = [b.strip() for b in lines(['git', 'branch', '--merged', base], project)
                    if not b.startswith('*') and not b.startswith('+') and b.strip() != 'main']
    remote_merged = [b.strip() for b in lines(['git', 'branch', '-r', '--merged', base], project)
                     if 'HEAD' not in b and b.strip() != 'origin/main']
    worktrees = [w for w in lines(['git', 'worktree', 'list', '--porcelain'], project) if w.startswith('worktree ')]
    result['cleanup'] = {'laptopBranches': len(local_merged), 'githubBranches': len(remote_merged),
                         'worktrees': max(0, len(worktrees) - 1)}

    # Does the site use an AI model? Decides whether the AI tester is sent.
    result['ai'] = find_ai(project)

    # The parts of the app and how they connect, for the Structure page. A failure here must not take the rest down.
    is_judged = has_judged_answers(name)

    def map_of(version):
        found = kinds[version.ref]
        if found['kind'] == 'website':
            held = structure(project, version.ref, with_files, result['ai']['has'], is_linked, is_judged, version.saved, on_github)
        else:
            held = parts_of(version.saved, found, result['ai']['has'], with_files, is_linked, is_judged)
        for fact in [] if is_main else part_facts(held, 'hosting')[:1]:
            if fact['is'] is True:
                fact.update({'is': None, 'note': 'main has no app code yet, so it is unknown what is at the public address.'})
        return held

    def tried(version):
        try:
            return True, map_of(version)
        except Exception:
            return False, None

    # The one on show first: it asks GitHub, and the others use the same answers.
    is_read, found = tried(shown)
    if is_read:
        result['structure'] = found
    else:
        result['problems'].append('could not read the structure')
    with ThreadPoolExecutor(max_workers=3) as pool:
        maps = dict(zip([one.ref for one in others], pool.map(tried, others)))
    result['otherVersions'] = [{**one.said(), 'kind': public_kind(one), 'structure': maps[one.ref][1]} for one in others if maps[one.ref][1]]
    waiting = result['current']['uncommitted'] if shown.place != 'worktree' else 0
    result['mapVersion'] = {**shown.said(), 'why': why, **({'kind': public_kind(shown)} if public_kind(shown) != result['kind'] else {}), **({'isUnsure': True} if is_unsure else {}), **({'uncommitted': waiting} if shown.place == 'folder' and waiting else {}),
                            **({} if found else {'empty': emptiness(shown, result['otherVersions'], waiting, kinds[shown.ref]['kind'] == 'website', not is_read)})}
    # Where the project stands is read from main, or from the version on show while main is empty.
    is_main_read, of_main = (is_read, found) if main_map is shown else maps[main_map.ref]

    # Where the project is on the course path: each step is a fact read from the folder.
    def has(*names):
        return any(os.path.exists(os.path.join(project, n)) for n in names)

    colours = 0
    styled = 0
    for root in ('src', 'app', 'components'):
        base = os.path.join(project, root)
        for folder, _, files in os.walk(base):
            for file in files:
                if not file.endswith(('.tsx', '.ts', '.jsx', '.css')) or file == 'globals.css':
                    continue
                try:
                    text = open(os.path.join(folder, file), encoding='utf-8', errors='ignore').read()
                except OSError:
                    continue
                styled += 1
                colours += len(re.findall(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])|rgba?\(', text))
    # What says what the project must do: the Tests page offers these to draft a checklist from.
    result['planFiles'] = [name for name in ('README.md', *PLANS) if name != 'CLAUDE.md' and has(name)]
    result['testFiles'] = sum(1 for path in shown.saved.files if TEST.search(path))
    result['hardCodedColours'] = colours
    result['hasStyles'] = styled > 0

    code, raw = issue_code, issue_raw
    issues = json.loads(raw or '[]') if code == 0 else []
    closed = sum(1 for issue in issues if issue.get('state') == 'CLOSED')
    result['issues'] = {'total': len(issues), 'closed': closed}
    # The tasks themselves, in the order they were written; the open ones first when there are many.
    tasks = []
    owner = owner_asked.result()
    for issue in sorted((one for one in issues if one.get('number')), key=lambda one: (one.get('state') == 'CLOSED', one['number']))[:30]:
        def says(label):
            found = re.search(rf'^{label}:[ \t]*(.+)$', issue.get('body') or '', re.M | re.I)
            return found.group(1).strip() if found else ''
        tasks.append({'number': issue['number'], 'title': (issue.get('title') or '')[:120], 'isDone': issue.get('state') == 'CLOSED',
                      # The day it was finished, when GitHub says it.
                      'doneOn': (issue.get('closedAt') or '')[:10] if issue.get('state') == 'CLOSED' else '',
                      'doneWhen': says('Done when')[:200],
                      # Folders or files it changes, as "project/path"; a path without a project is in this one.
                      'touches': [part.strip().strip('/') for part in says('Touches').split(',') if part.strip()][:12],
                      'after': [int(number) for number in re.findall(r'#(\d+)', says('After'))],
                      'needsYou': is_owner(says('Needs'), owner)})
    result['tasks'] = sorted(tasks, key=lambda one: one['number'])

    # Scripts and menu bar tools have no website path: for them `steps` stays empty, which is how a chat tells them apart.
    other_code = ('.py', '.js', '.mjs', '.swift', '.html', '.sh', '.ts', '.tsx', '.go', '.rs')
    is_other = not is_site and (kind['kind'] not in ('website', 'unknown') or any(f.endswith(other_code) for f in lines(['git', 'ls-files'], project)))
    found = of_main
    # A small script needs no plan. Everything else does: a website, what is made for others, and anything with a package list.
    is_small = is_other and not (found or {}).get('isForOthers') and not (has('package.json', '.vercel') and not is_website)
    stages = stages_of(found, is_site, is_small or has(*PLANS), len(issues), closed, is_main)
    # When nobody knows whether the site is online: no path, rather than a wrong one.
    is_unclear = not is_main_read or (is_main and is_site and found and is_online(found) is None)
    result['stages'] = [] if is_unclear else stages
    # The same path under its old name: chats opened before 20 December still read it.
    result['steps'] = [] if is_small else stages
    due = next((stage['name'] for stage in result['stages'] if not stage['isDone']), None)
    # A command-line tool has a package.json too, and needs no Vercel and no look.
    is_tool = is_other or (has('package.json') and not found and not has('.vercel') and not uses_web(project))
    items = [] if is_tool and due != 'Plan' and not (found or {}).get('isForOthers') else gate_items(due, has, {**result, 'kind': kind, 'structure': of_main}, colours)
    result['gate'] = {'stage': due, 'items': [{'text': text, 'isDone': done} for text, done in items]} if items else None

    # The newest picture of the live site, when shot.py has taken one.
    try:
        result['shot'] = json.loads(read_text(here('panel', 'shots', f'{name}.json')) or 'null')
    except ValueError:
        result['shot'] = None

    # The before and after pictures a chat took of each change, when proof.py has been run for it.
    for pr in prs + [merge for merge in merges if merge['pr']]:
        pr['proof'] = proof.read(name, pr['pr'] if 'pr' in pr else pr['number'])

    # What the consultant can draw on: her techniques library.
    library = here('library', 'techniques.md')
    try:
        text = open(library, encoding='utf-8').read()
    except OSError:
        text = ''
    result['library'] = {
        'total': len(re.findall(r'^## ', text, flags=re.M)),
        'drafts': len(re.findall(r'^- (状态：草稿|Status: draft)', text, flags=re.M)),
    }

    # What these buttons say, written once: the chat's plugin and the page's server both read it here.
    result['say'] = {
        'syncMain': f"In {project}: local main is {result['laptopMain']['behind']} commit{'' if result['laptopMain']['behind'] == 1 else 's'} behind GitHub. Confirm that it has no local commits that would be lost, then update it to match GitHub.",
        'tidy': f'In {project}: list the branches already merged into main and the unused worktrees, and say which are on this Mac and which are on GitHub. Delete them only after I approve the list. Do not touch unmerged branches.',
        'undo': f'In {project}: revert one change on main and keep every later change: {{what}}. Create a branch from the latest main, revert only that commit (for a merge commit, use its first parent), run the tests, and open a pull request that says what is removed. If the revert conflicts with later changes, explain the options and wait for my decision. Never reset main or force-push. Do not merge: the pull request needs automated checks and a Checker review first.',
        'compare': f'In {project}: compare two open pull requests before either is merged: {{what}}. Read both diffs in the files they share. Explain in product terms what each one changes there, whether the edits contradict each other or only touch the same lines, and what would be lost by keeping only one side. Recommend which to merge first and give the reason; if the order does not matter, say so. Change nothing and do not merge.',
        'shots': f'In {project}: add before and after screenshots to {{what}}. Run its latest commit, look at the change yourself, then run python3 -B "{os.path.dirname(os.path.abspath(__file__))}/proof.py" <folder it runs in> <pull request number> --after <http://localhost:port or preview> --tried "<what you tested and saw>" --not-checked "<what you did not test>", with --page or --size phone when that is where the change is. If the change is not visible on a screen, or the script refuses, say why. Do not merge.',
        'doNote': f'In {project}. Follow this advice: {{advice}} Tell me your plan first and wait for my OK.',
    }

    result['scannedAt'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
