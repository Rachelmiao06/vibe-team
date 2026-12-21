"""The folder this copy of Vibe Team lives in. The plugin and its page always use the files of the same copy, so a preview or a
test copy never writes into the one in use. VIBE_TEAM_HOME names another folder, for the tests."""
import os

HOME = os.environ.get('VIBE_TEAM_HOME') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__))))


def here(*parts):
    return os.path.join(HOME, *parts)
