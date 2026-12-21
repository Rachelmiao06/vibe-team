"""Where a project is: one path, worked out once in the scan. Made-up projects in throwaway folders."""
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'plugin', 'scripts')
sys.path.insert(0, SCRIPTS)
sys.dont_write_bytecode = True
import scan  # noqa: E402

NAMES = ['Plan', 'Build', 'Online', 'Production ready']


def app(is_open, *others):
    """What structure.py says of an app: whether it is open, and one fact for each other part."""
    facts = [[{'text': 'x', 'is': is_true, 'note': ''}] for is_true in others]
    return {'parts': [{'id': 'hosting', 'facts': [{'text': 'It is publicly accessible', 'is': is_open, 'note': ''}]}, {'id': 'server', 'facts': None},
                      *({'id': f'part-{index}', 'facts': one} for index, one in enumerate(facts))], 'links': []}


def here(stages):
    return next((stage['name'] for stage in stages if not stage['isDone']), None)


class Stages(unittest.TestCase):
    def test_a_website(self):
        for found, is_planned, stage in ((app(False), False, 'Plan'), (app(False, True), True, 'Build'), (app(True, True, False), True, 'Online'), (app(True, False), False, 'Online'),
                                         (app(True, True, None), True, 'Online'), (app(True, True), True, None)):
            stages = scan.stages_of(found, True, is_planned, 4, 4)
            self.assertEqual([one['name'] for one in stages], NAMES)
            self.assertEqual(here(stages), stage)

    def test_a_tool(self):
        for total, closed, stage in ((0, 0, 'Build'), (3, 2, 'Build'), (3, 3, None)):
            for found in (None, app(False)):
                stages = scan.stages_of(found, False, True, total, closed)
                self.assertEqual([one['name'] for one in stages], ['Plan', 'Build', 'Finished'])
                self.assertEqual(here(stages), stage)

    def read(self, files, is_broken=False, released='exit 1', on_github=True, traces=None):
        """The whole scan of a project that is on (a stand-in for) GitHub."""
        with tempfile.TemporaryDirectory() as home:
            project = os.path.join(home, 'dev', 'shop')
            tools = os.path.join(home, 'bin')
            os.makedirs(tools)
            with open(os.path.join(tools, 'gh'), 'w', encoding='utf-8') as fake:
                fake.write(f'#!/bin/sh\ncase "$1 $2" in pr*|issue*) echo "[]";; "api graphql") {released};; *) exit 1;; esac\n')
            os.chmod(fake.name, os.stat(fake.name).st_mode | stat.S_IXUSR)
            for path, text in files.items():
                full = os.path.join(project, path)
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, 'w', encoding='utf-8') as out:
                    out.write(text)
            env = {**os.environ, 'HOME': home, 'PATH': tools + os.pathsep + os.environ['PATH'], 'GIT_CONFIG_GLOBAL': os.devnull}
            git = lambda *argv: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *argv], cwd=project, env=env, check=True, capture_output=True)
            git('init', '-q', '-b', 'main')
            git('add', '-A', '-f')
            git('commit', '-qm', 'start')
            if on_github:
                git('update-ref', 'refs/remotes/origin/main', 'main')
            if traces is not None:
                store = os.path.join(home, '.claude', 'plugins', 'store')
                os.makedirs(store)
                with open(os.path.join(store, 'vibe-team_inline-1.json'), 'w', encoding='utf-8') as out:
                    json.dump({'bundle:shop': {'tests': {'traces': traces}}}, out)
            code = 'import sys, scan\n' + ('def fail(*_): raise ValueError\nscan.structure = fail\n' if is_broken else '') + 'scan.main()'
            done = subprocess.run([sys.executable, '-B', '-c', code, project], env={**env, 'PYTHONPATH': SCRIPTS}, capture_output=True, text=True, timeout=60)
            self.assertEqual(done.returncode, 0, done.stderr)
            return json.loads(done.stdout)

    SITE = {'CLAUDE.md': '# Shop', 'package.json': '{}', 'src/app/page.tsx': 'x', '.vercel/project.json': '{}'}

    def test_an_online_site_without_a_setup_file_is_not_sent_back_to_the_start(self):
        found = self.read(self.SITE)
        self.assertEqual(here(found['stages']), 'Online')
        self.assertEqual(found['steps'], found['stages'])
        # Only questions that code cannot answer are left; what is missing is in the list on the Now page.
        self.assertEqual({item['isDone'] for item in found['gate']['items']}, {None})
        self.assertIn('Checked on a phone', [item['text'] for item in found['gate']['items']])

    def test_a_tool_has_stages_and_no_steps(self):
        found = self.read({'tool.py': 'print(1)'})
        self.assertEqual([one['name'] for one in found['stages']], ['Plan', 'Build', 'Finished'])
        self.assertEqual((here(found['stages']), found['steps'], found['gate']), ('Build', [], None))

    def test_when_the_structure_cannot_be_read_no_path_is_claimed(self):
        found = self.read(self.SITE, is_broken=True)
        self.assertEqual((found['stages'], found['gate']), ([], None))
        # Still known as a website, so the edit guard keeps working.
        self.assertTrue(found['steps'])


    BARE = {'CLAUDE.md': '# Shop', 'package.json': '{"dependencies": {"next": "1"}}', 'src/app/page.tsx': 'x'}

    def test_online_is_never_guessed_from_one_answer(self):
        self.assertEqual(here(self.read(self.BARE, released='echo 3')['stages']), 'Online')
        self.assertEqual(here(self.read(self.BARE, released='echo 0')['stages']), 'Build')
        # GitHub cannot be asked: nobody knows, so nothing is claimed.
        found = self.read(self.BARE, released='exit 1')
        self.assertEqual((found['stages'], found['gate']), ([], None))

    def test_an_online_site_without_a_plan_is_told_so(self):
        found = self.read({name: text for name, text in self.SITE.items() if name != 'CLAUDE.md'})
        self.assertEqual(here(found['stages']), 'Online')
        missing = [item['text'] for item in found['gate']['items'] if item['isDone'] is False]
        self.assertEqual(missing, ['Written plan', 'Project rules in CLAUDE.md'])

    def test_answers_judged_on_the_tests_page_count_everywhere(self):
        ai = {**self.SITE, 'package.json': '{"dependencies": {"next": "1", "openai": "1"}}', 'src/app/api/ask/route.ts': 'import OpenAI from "openai"'}
        for traces, is_read in ((None, False), ([], False), ([{'verdict': 'ok'}], True)):
            part = next(one for one in self.read(ai, traces=traces)['structure']['parts'] if one['id'] == 'quality')
            self.assertEqual(part['facts'][0]['is'], is_read)

    def test_a_new_website_not_on_github_is_a_website_and_a_command_tool_is_not(self):
        self.assertEqual([one['name'] for one in self.read(self.BARE, on_github=False)['stages']], NAMES)
        tool = self.read({'CLAUDE.md': '# Tool', 'package.json': '{"bin": "cli.js"}', 'cli.js': 'x'})
        self.assertEqual(([one['name'] for one in tool['stages']], tool['gate']), (['Plan', 'Build', 'Finished'], None))


if __name__ == '__main__':
    unittest.main()
