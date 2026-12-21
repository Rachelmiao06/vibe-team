"""Is each kind of project recognised, and are its parts right? Made-up projects in throwaway folders."""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts'))
sys.dont_write_bytecode = True
import kinds  # noqa: E402
import scan  # noqa: E402

GAME = {'README.md': '# Star catcher\n## How to play\nRun it.\n', 'game.py': 'import pygame\nimport json\njson.dump({}, open("save.json", "w"))\n', 'art/star.png': 'x', 'sound/pop.wav': 'x'}
TOOL = {'README.md': '# Rename\nRenames photos.\n', 'rename.py': 'def go():\n    pass\n\nif __name__ == "__main__":\n    go()\n'}
LIBRARY = {'pyproject.toml': '[project]\nname = "dates"\n', 'dates/__init__.py': 'def day():\n    return 1\n', 'tests/test_day.py': 'import dates\n',
           '.github/workflows/test.yml': 'on:\n  push:\njobs:\n  a:\n    steps:\n      - run: pytest\n'}
SHOP = {'package.json': '{"dependencies": {"next": "16", "react-dom": "19"}}', 'src/app/page.tsx': 'export default function Page() { return null }\n'}


class Kinds(unittest.TestCase):
    def read(self, files, tag=False):
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        for path, text in files.items():
            full = os.path.join(held.name, path)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, 'w', encoding='utf-8') as out:
                out.write(text)
        git = lambda *argv: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=held.name, check=True, capture_output=True)
        git('init', '-q', '-b', 'main')
        git('add', '-A', '-f')
        git('commit', '-qm', 'start')
        if tag:
            # True: a version on GitHub. A name: that tag, on GitHub too. 'laptop': a version that never left the laptop.
            git('tag', tag if tag not in (True, 'laptop') else 'v1')
            if tag != 'laptop':
                git('init', '-q', '--bare', 'github.git')
                git('remote', 'add', 'origin', os.path.join(held.name, 'github.git'))
                git('push', '-q', 'origin', '--tags')
        return kinds.Saved(held.name, 'main')

    def kind(self, files):
        found = kinds.kind_of(self.read(files))
        return found['kind'], found['madeWith']

    def facts(self, files, tag=False, **also):
        saved = self.read(files, tag)
        found = kinds.parts_of(saved, kinds.kind_of(saved), **also)
        return {part['id']: part for part in found['parts']}, found['links']

    def test_games(self):
        self.assertEqual(self.kind(GAME), ('game', 'Pygame'))
        self.assertEqual(self.kind({'package.json': '{"dependencies": {"phaser": "3"}, "devDependencies": {"vite": "7"}}', 'index.html': '', 'src/main.js': ''}), ('game', 'Phaser'))
        self.assertEqual(self.kind({'project.godot': '', 'player.gd': 'extends Node'}), ('game', 'Godot'))

    def test_each_part_names_only_files_that_exist(self):
        for files in (GAME, TOOL, LIBRARY):
            parts, _ = self.facts(files)
            for part in parts.values():
                for path in part['where']:
                    self.assertTrue(any(name == path or name.startswith(f'{path}/') for name in files), f'{part["name"]}: {path}')
        parts, _ = self.facts(GAME)
        self.assertEqual((parts['screens']['where'], parts['data']['where'], parts['hosting']['where']), (['game.py'], ['game.py'], []))

    def test_phone_apps(self):
        self.assertEqual(self.kind({'package.json': '{"dependencies": {"expo": "54", "react-dom": "19"}}', 'App.tsx': ''}), ('phone', 'Expo'))
        self.assertEqual(self.kind({'pubspec.yaml': 'name: a\nflutter:\n  uses-material-design: true\n', 'lib/main.dart': ''}), ('phone', 'Flutter'))
        self.assertEqual(self.kind({'A.xcodeproj/project.pbxproj': 'SDKROOT = iphoneos;', 'A/App.swift': '@main struct A {}'}), ('phone', 'Xcode'))

    def test_a_mac_app_is_a_tool_and_not_a_phone_app(self):
        self.assertEqual(self.kind({'A.xcodeproj/project.pbxproj': 'SDKROOT = macosx;', 'A/App.swift': '@main struct A {}'})[0], 'tool')

    def test_tools_libraries_extensions_and_plugins(self):
        self.assertEqual(self.kind(TOOL)[0], 'tool')
        self.assertEqual(self.kind({'package.json': '{"bin": {"go": "go.js"}}', 'go.js': ''})[0], 'tool')
        self.assertEqual(self.kind(LIBRARY)[0], 'library')
        self.assertEqual(self.kind({'package.json': '{"main": "index.js", "types": "index.d.ts"}', 'index.js': ''})[0], 'library')
        self.assertEqual(self.kind({'public/manifest.json': '{"manifest_version": 3}', 'src/a.ts': ''})[0], 'extension')
        self.assertEqual(self.kind({'.claude-plugin/plugin.json': '{}', 'hooks/a.ts': ''})[0], 'plugin')

    def test_only_a_version_on_github_counts_as_given_to_others(self):
        for files in (GAME, LIBRARY):
            for tag, is_out in (('v1.2.0', True), ('2.0', True), ('pre-deploy-2026-07-28', False), ('baseline-v1', False), ('laptop', False)):
                self.assertEqual(self.facts(files, tag=tag)[0]['hosting']['facts'][0]['is'], is_out, tag)
        # An app reaches people through a store, so a version alone does not tell.
        self.assertIsNone(self.facts({'package.json': '{"dependencies": {"expo": "54"}}', 'App.tsx': ''}, tag=True)[0]['hosting']['facts'][0]['is'])

    def test_an_extension_made_with_web_packages_is_an_extension(self):
        react = '{"dependencies": {"react-dom": "19"}, "devDependencies": {"vite": "7"}}'
        for where in ('manifest.json', 'public/manifest.json', 'src/manifest.json'):
            self.assertEqual(self.kind({'package.json': react, 'index.html': '', where: '{"manifest_version": 3}', 'src/a.tsx': ''})[0], 'extension', where)
        self.assertEqual(self.kind({'package.json': '{"dependencies": {"react-dom": "19"}, "devDependencies": {"wxt": "0.20"}}', 'entrypoints/popup/index.html': ''})[0], 'extension')
        # A website's own manifest, or an extension in one of its folders, leaves it a website.
        self.assertEqual(self.kind({**SHOP, 'public/manifest.json': '{"name": "Shop"}', 'extension/manifest.json': '{"manifest_version": 3}'})[0], 'website')

    def test_what_npm_writes_by_itself_does_not_make_a_library(self):
        npm = '{"name": "a", "version": "1.0.0", "main": "index.js", "scripts": {"test": "exit 1"}, "license": "ISC"}'
        self.assertEqual(self.kind({'package.json': npm, 'index.js': 'console.log(1)'})[0], 'unknown')
        self.assertEqual(self.kind({'package.json': npm, 'main.js': 'console.log(1)'})[0], 'tool')
        self.assertEqual(self.kind({'package.json': npm, **{f'apps/web/{path}': text for path, text in SHOP.items()}})[0], 'website')

    def test_websites(self):
        self.assertEqual(self.kind(SHOP)[0], 'website')
        self.assertEqual(self.kind({'index.html': '<p>Hi</p>', 'js/a.js': ''})[0], 'website')
        # An app or a tool in one of its folders does not change what it is.
        self.assertEqual(self.kind({**SHOP, 'apple/A.xcodeproj/project.pbxproj': 'SDKROOT = iphoneos;', 'tools/go.py': 'import pygame\n'})[0], 'website')

    def test_a_website_in_a_folder_or_made_with_python(self):
        self.assertEqual(self.kind({'package.json': '{"private": true}', **{f'apps/web/{path}': text for path, text in SHOP.items()}})[0], 'website')
        self.assertEqual(self.kind({'app.py': 'from flask import Flask\nif __name__ == "__main__":\n    pass\n', 'templates/index.html': '<p>Hi</p>'})[0], 'website')

    def test_writing_gets_no_to_dos_and_no_code_gets_no_map(self):
        saved = self.read({'notes.md': 'x'})
        self.assertIsNone(kinds.parts_of(saved, kinds.kind_of(saved)))
        for files, is_writing in (({**{f'notes/{n}.md': 'x' for n in range(9)}, 'a.py': 'x = 1\n'}, True), ({'a.py': 'x = 1\n'}, False)):
            saved = self.read(files)
            self.assertEqual(kinds.parts_of(saved, kinds.kind_of(saved))['isWriting'], is_writing)

    def test_a_store_link_says_that_people_can_get_it(self):
        phone = {'package.json': '{"dependencies": {"expo": "54"}}', 'App.tsx': ''}
        self.assertIsNone(self.facts(phone)[0]['hosting']['facts'][0]['is'])
        self.assertTrue(self.facts({**phone, 'README.md': 'Get it: https://apps.apple.com/app/id1'})[0]['hosting']['facts'][0]['is'])

    def test_what_cannot_be_told_is_said_to_be_unknown(self):
        for files in ({'notes.md': 'x'}, {'helpers.py': 'def a():\n    pass\n'},
                      {**{f'notes/{n}.md': 'x' for n in range(30)}, 'count.py': 'if __name__ == "__main__":\n    pass\n', 'old/copy/deep/.claude-plugin/plugin.json': '{}'}):
            self.assertEqual(self.kind(files), ('unknown', ''))

    def test_the_parts_of_a_game(self):
        parts, links = self.facts(GAME)
        self.assertEqual([one['name'] for one in parts.values()], ['Controls', 'Game logic', 'Assets', 'Saved progress', 'Distribution', 'Automated checks'])
        self.assertEqual(self.facts(TOOL)[0]['hosting']['name'], 'Your Mac')
        self.assertTrue(parts['screens']['facts'][0]['is'])
        self.assertFalse(parts['hosting']['facts'][0]['is'])
        self.assertIn(['server', 'arts', 'shows'], links)
        self.assertTrue(self.facts(GAME, tag=True)[0]['hosting']['facts'][0]['is'])

    def test_a_game_goes_on_to_others_and_a_tool_ends_finished(self):
        def path(files, total=2, closed=2, tag=False):
            saved = self.read(files, tag)
            stages = scan.stages_of(kinds.parts_of(saved, kinds.kind_of(saved)), False, True, total, closed)
            return [one['name'] for one in stages], next((one['name'] for one in stages if not one['isDone']), None)
        shared = ['Plan', 'Build', 'Shared', 'Production ready']
        self.assertEqual(path(GAME), (shared, 'Build'))
        self.assertEqual(path(GAME, tag=True), (shared, 'Shared'))
        self.assertEqual(path({**LIBRARY, 'README.md': '# Dates\n## Install\npip\n'}, tag=True), (shared, None))
        self.assertEqual(path(TOOL), (['Plan', 'Build', 'Finished'], None))
        self.assertEqual(path(TOOL, closed=1), (['Plan', 'Build', 'Finished'], 'Build'))
        # A tool that was given to others is no longer only hers.
        self.assertEqual(path(TOOL, tag=True), (shared, 'Shared'))

    def test_checks_are_read_and_a_test_that_waits_is_named(self):
        self.assertEqual([fact['is'] for fact in self.facts(LIBRARY)[0]['checks']['facts']], [True, True])
        fact = self.facts(TOOL, prs=[{'number': 7, 'files': ['tests/test_go.py']}])[0]['checks']['facts'][0]
        self.assertEqual((fact['is'], fact['note']), (False, 'Written already, waiting in pull request #7.'))

    def test_a_simulation_rests_on_what_the_scan_read(self):
        scenes = lambda files: {part['id']: part.get('scenes', []) for part in (lambda saved: kinds.parts_of(saved, kinds.kind_of(saved)))(self.read(files))['parts']}
        saves = {'rename.py': TOOL['rename.py'] + 'import json\njson.dump({}, open("a.json", "w"))\n'}
        found = scenes({**TOOL, **saves})['data'][0]
        self.assertEqual([one['is'] for one in found['outcomes']], ['works', 'fails'])
        self.assertEqual(found['outcomes'][0]['where'], 'rename.py')
        self.assertIn('iCloud', found['assumes'])
        # Something in the code sends the data elsewhere, so "only on this Mac" is not claimed.
        self.assertEqual(scenes({**TOOL, **saves, 'sync.py': 'import supabase\n'})['data'], [])
        checks = scenes(LIBRARY)['checks'][0]
        self.assertEqual([one['is'] for one in checks['outcomes']], ['works', 'fails'])

    def test_no_part_speaks_of_a_website(self):
        for files in (GAME, TOOL, LIBRARY, {'helpers.py': 'def a():\n    pass\n'}):
            for part in self.facts(files, ai=True)[0].values():
                self.assertNotRegex(str(part), r'(?i)visitor|vercel|public address|web ?site|server\b(?!\')')

    def test_a_secret_file_is_never_read(self):
        saved = self.read({'a.py': 'x', '.env': 'HIDDEN_WORD=1', 'app/.env.local': 'HIDDEN_WORD=1'})
        self.assertEqual(saved.grep('HIDDEN_WORD'), [])


if __name__ == '__main__':
    unittest.main()
