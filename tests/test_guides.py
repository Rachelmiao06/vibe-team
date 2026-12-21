"""One entrance: every guide can be found from the rules, and nothing needs the old skills any more."""
import importlib.util
import os
import re
import unittest
import unittest.mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUIDES = os.path.join(ROOT, 'plugin', 'guides')


def text(*path):
    with open(os.path.join(ROOT, *path), encoding='utf-8') as held:
        return held.read()


class Guides(unittest.TestCase):
    def test_every_guide_the_rules_name_is_there(self):
        named = set(re.findall(r'GUIDES/([\w-]+\.md)', text('plugin', 'hooks', 'rules.ts')))
        self.assertTrue({'idea.md', 'setup.md', 'stages.md'} <= named)
        self.assertEqual(named - set(os.listdir(GUIDES)), set())

    def test_no_guide_is_left_where_no_chat_finds_it(self):
        found = set(re.findall(r'GUIDES/([\w-]+\.md)', text('plugin', 'hooks', 'rules.ts')))
        waiting = list(found)
        while waiting:
            for name in re.findall(r'\b([a-z-]+\.md)\b', text('plugin', 'guides', waiting.pop())):
                if name in os.listdir(GUIDES) and name not in found:
                    found.add(name)
                    waiting.append(name)
        self.assertEqual(set(os.listdir(GUIDES)) - found, set())

    def test_nothing_reads_the_old_skills(self):
        for folder in ('plugin', 'library', 'panel'):
            for base, _, names in os.walk(os.path.join(ROOT, folder)):
                for name in names:
                    if name.endswith(('.md', '.ts', '.tsx', '.py', '.js')):
                        with self.subTest(file=name):
                            self.assertNotRegex(text(os.path.relpath(os.path.join(base, name), ROOT)), r'skills/vibe-(coach|project)')

    def test_a_test_chat_never_loads_the_installed_plugin(self):
        # It would post made-up work on the owner's real page.
        with unittest.mock.patch.dict(os.environ, {'CLAUDE_CODE_PLUGIN_DIRS': '/somewhere/plugin'}):
            spec = importlib.util.spec_from_file_location('behaviour', os.path.join(ROOT, 'tests', 'behaviour.py'))
            behaviour = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(behaviour)
        self.assertNotIn('CLAUDE_CODE_PLUGIN_DIRS', behaviour.APART)
        self.assertIn('env={**APART,', text('tests', 'behaviour.py'))

    def test_the_consultant_finds_both_its_files(self):
        for name in re.findall(r'~/dev/vibe-team/(library/[\w-]+\.md)', text('plugin', 'helpers', 'consultant.md')):
            self.assertTrue(os.path.isfile(os.path.join(ROOT, name)), name)
