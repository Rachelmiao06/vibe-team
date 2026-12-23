"""Where things are. The folder this copy of Tiny PM lives in: the plugin and its page always use the files of the same copy, so a
preview or a test copy never writes into the one in use. VIBE_TEAM_HOME names another folder, for the tests.

The projects folder holds the Git projects Tiny PM can watch, each one folder directly inside it: ~/dev unless
~/.config/tiny-pm/config.json says {"projects": "~/code"}, or TINY_PM_PROJECTS names another folder."""
import json
import os

HOME = os.environ.get('VIBE_TEAM_HOME') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__))))
CONFIG = os.path.expanduser(os.environ.get('TINY_PM_CONFIG') or '~/.config/tiny-pm/config.json')
# How the plugin names a project in what it keeps: the projects folder, whatever it is, followed by the folder name.
SHORT = '~/dev/'


def here(*parts):
    return os.path.join(HOME, *parts)


def settings():
    """The owner's settings: an empty set when there is no file, or it cannot be read."""
    try:
        with open(CONFIG, encoding='utf-8') as file:
            found = json.load(file)
        return found if isinstance(found, dict) else {}
    except (OSError, ValueError):
        return {}


def setting(name):
    """One setting that is a path, or '' when it is missing or not text."""
    value = settings().get(name)
    return value.strip() if isinstance(value, str) else ''


def projects():
    """A name without a folder before it, such as "code", is in the home folder: chats and the page start in different places."""
    chosen = (os.environ.get('TINY_PM_PROJECTS') or '').strip() or setting('projects') or '~/dev'
    return os.path.abspath(os.path.join(os.path.expanduser('~'), os.path.expanduser(chosen)))


def project_path(arg):
    """A project as the plugin names it ("~/dev/shop") or as a path, as the folder on this computer."""
    if arg.startswith(SHORT) and '/' not in arg[len(SHORT):]:
        return os.path.join(projects(), arg[len(SHORT):])
    return os.path.expanduser(arg)


# The owner's own files, made from library/starter/ when they are missing. Git does not keep them, so an update never overwrites them.
OWN = ('techniques.md', 'advice-log.md')


def seed():
    for name in OWN:
        mine, starter = here('library', name), here('library', 'starter', name)
        if not os.path.exists(mine) and os.path.exists(starter):
            try:
                with open(starter, encoding='utf-8') as source, open(mine, 'x', encoding='utf-8') as copy:
                    copy.write(source.read())
            except OSError:
                pass
