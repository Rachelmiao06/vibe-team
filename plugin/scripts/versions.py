"""Which version of a project the Structure page shows: the branch being worked on, or main. Read only: no checkout, no fetch.

A project has the branch checked out in its folder, those checked out in its worktrees, main, and other branches. The branch being
worked on is shown only when Git says so clearly; otherwise main is, and the page says that. Every choice comes with its reason.
"""
import os
import re

from command import run
from kinds import ASIDE, CODE, TEST, Saved

# Other versions to look at, besides the one shown, and how many branches are compared to find them.
OFFERED, COMPARED = 3, 12
CONFIG = re.compile(r'(^|/)(\.[^/]+/|[^/]*\.config\.\w+$|\.[^/]+$)')
PAGE = re.compile(r'\.(html?|vue|svelte|astro)$', re.I)


def is_product(path):
    """A file that is the product itself: code or a page, not a setting, a test or an example."""
    return bool(CODE.search(path) or PAGE.search(path)) and not (CONFIG.search(path) or TEST.search(path) or ASIDE.search(path))


class Version:
    """One branch: `place` is main, folder (checked out in the project's folder), worktree, or branch (checked out nowhere on this Mac)."""

    def __init__(self, project, base, ref, name, place, folder=''):
        self.project, self.base, self.ref, self.name, self.place, self.folder = project, base, ref, name, place, folder
        self.saved = Saved(project, ref)
        self.has = any(is_product(f) for f in self.saved.files)
        said = run(['git', 'log', '-1', '--format=%H %ct', ref], project)[1].split()
        self.sha, self.date = (said[0], int(said[1])) if len(said) == 2 else ('', 0)
        counts = run(['git', 'rev-list', '--left-right', '--count', f'{base}...{ref}'], project)[1].split() if ref != base else []
        self.behind, self.ahead = map(int, counts) if len(counts) == 2 else (0, 0)
        self.differs = ref != base and self.ahead > 0 and self.changes()

    def changes(self):
        """Whether its product differs from the one on main. A branch whose changes were merged as one commit is still ahead, with nothing new."""
        out = run(['git', '-c', 'core.quotePath=false', 'diff', '--name-only', self.base, self.ref], self.project)[1]
        return any(is_product(f) for f in out.splitlines())

    def holds(self, other):
        return run(['git', 'merge-base', '--is-ancestor', other.sha, self.sha], self.project)[0] == 0

    def said(self):
        """For the page: its name, where it is, and the folder a chat can read it in."""
        return {'name': self.name, 'place': self.place, **({'folder': self.folder} if self.folder else {})}


def places(project):
    """The branches that are checked out: (the one in the project's folder, [(branch, folder), …] for its other folders)."""
    here, others, folder = '', [], ''
    for line in run(['git', 'worktree', 'list', '--porcelain'], project)[1].splitlines():
        if line.startswith('worktree '):
            folder = line[9:]
        elif line.startswith('branch refs/heads/'):
            if os.path.realpath(folder) == os.path.realpath(project):
                here = line[18:]
            else:
                others.append((line[18:], folder))
    return here, others


def pick(project, base):
    """(the version to show, the others worth a look, why this one, whether that is only for want of a better sign)."""
    main_name = 'main' if base in ('origin/main', 'main') else run(['git', 'branch', '--show-current'], project)[1] or 'this version'
    main = Version(project, base, base, main_name, 'main' if base != 'HEAD' else 'folder')
    here, worktrees = places(project)
    made = {}

    def version(name, place, folder='', ref=''):
        ref = ref or f'refs/heads/{name}'
        if ref not in made:
            made[ref] = Version(project, base, ref, name, place, folder)
        return made[ref]

    # Without a branch called main the checked-out version is all there is to compare with.
    if base == 'HEAD':
        return main, [], 'This project has no main branch.', False
    now = version(here if here != 'main' else 'main on this Mac', 'folder', project, f'refs/heads/{here}') if here and not (here == 'main' and base == 'main') else None
    # Branches in other folders, the newest first. Those checked out nowhere are read only when main has nothing to show.
    dated = [row.split(' ', 1) for row in run(['git', 'for-each-ref', '--sort=-committerdate', '--no-merged', base, '--format=%(refname) %(objectname)', 'refs/heads', 'refs/remotes/origin'], project)[1].splitlines()]
    at = dict(worktrees)
    in_folders = [ref[11:] for ref, _ in dated if ref.startswith('refs/heads/') and ref[11:] in at and ref[11:] != here][:COMPARED]
    others = [version(name, 'worktree', at[name]) for name in in_folders]
    if not main.has:
        local = {ref[11:] for ref, _ in dated if ref.startswith('refs/heads/')}
        for ref, _ in dated:
            name = ref.split('/', 2)[2] if ref.startswith('refs/heads/') else ref.split('/', 3)[3]
            if len(others) >= COMPARED:
                break
            if name not in (here, 'HEAD', *in_folders) and not (ref.startswith('refs/remotes/') and name in local):
                others.append(version(name, 'branch', '', ref))
    others = [one for one in others if one.has and one.differs]
    is_new = now is not None and now.has and now.differs

    def result(shown, why, is_unsure=False):
        rest = [one for one in (main if main.has else None, now if is_new else None, *others) if one is not None and one is not shown]
        return shown, rest[:OFFERED], why, is_unsure

    commits = lambda number: f'{number} commit{"" if number == 1 else "s"}'
    if is_new and not main.has:
        return result(now, 'main has no app code yet.')
    if is_new and now.date >= main.date:
        return result(now, f'It has {commits(now.ahead)} that main does not have' + (f', and lacks {commits(now.behind)} from main.' if now.behind else '.'))
    if main.has:
        if is_new:
            return result(main, f'{now.name} is checked out in the project folder, but main has newer commits.')
        if now is not None and now.name != 'main on this Mac':
            return result(main, f'{now.name} is checked out in the project folder, and its app code is ' + ('the same.' if now.has else 'missing.'))
        return result(main, 'It is checked out in the project folder.' if here == 'main' else 'No branch is checked out in the project folder.')
    # Main is empty and so is the folder: a branch is shown only when it holds everything the others have.
    whole = next((one for one in others if all(one is other or one.holds(other) for other in others)), None)
    if whole:
        return result(whole, 'main has no app code yet. ' + ('This is the only branch with app code.' if len(others) == 1 else 'This branch includes the commits of every other branch with app code.'))
    if others:
        return result(main, f'main has no app code yet. {len(others)} branches have some, and Git does not show which one is current.', True)
    return result(main, '')


def emptiness(shown, others, uncommitted, is_site, is_broken):
    """Why there is no map, and one step that helps: {'why', 'next'}. The step is an instruction for the person, and names no command."""
    if is_broken:
        return {'why': f'The code on {shown.name} could not be read.', 'next': 'Refresh the page. If it happens again, ask the chat: “Run the Tiny PM scan of this project and tell me why the structure fails.”'}
    if others:
        return {'why': 'There is no map for main.', 'next': 'Choose one of the branches above to see its map.'}
    if shown.has:
        return {'why': f'{shown.name} has code, but no web page was recognized in it.' if is_site else f'{shown.name} has files, but no code that could be read.',
                'next': 'Ask the chat: “Which file starts this project, and is it committed?”'}
    if uncommitted:
        return {'why': f'No branch has app code yet. The project folder has {uncommitted} uncommitted file{"" if uncommitted == 1 else "s"}, and only commits are read.', 'next': 'Ask the chat to commit the files to a branch. The map appears after the next scan.'}
    return {'why': 'No branch of this project has app code yet.', 'next': 'Ask the chat to build the first version. The map appears once it is committed to any branch.'}
