#!/usr/bin/env node
// The whole way of a problem through Tests, with real Claude: from the plan to a check that keeps the problem out.
//
//   node tests/workflow/run.mjs FOLDER [step ...]
//
// It uses Rachel's plan and takes about half an hour, so it is run by hand. FOLDER is new or from an earlier run; with steps, only those are done.
// The shop in it is made up and has mistakes put in on purpose. No chat is told about them. Each step is a new chat that gets
// exactly the words the button on the page sends, the plugin's own rules, helpers and report tool, and a real Chrome. The live page and its store are not touched.
// Not covered: the plugin's place inside the app (that is what `claude plugin test plugin` tests) and the app's own browser.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { editRequirements, patternPress, sayPattern, sayTests } from '../../plugin/hooks/findings.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const [target, ...only] = process.argv.slice(2)
if (!target) throw new Error('Say which folder to work in')
const FOLDER = resolve(target)
const SHOP = join(FOLDER, 'shop')
const STATE = join(FOLDER, 'state.json')
const CONSULTED = join(FOLDER, 'consulted')
const PORT = '8790'
// The app hands its own plugins and its line to this chat on to every chat it starts: with them, the made-up shop would land on the live page.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDECODE|CLAUDE_CODE_(PLUGIN_DIRS|MESSAGING_.*|SESSION_ID|CHILD_SESSION)|CLAUDE_AGENT_SDK_MCP_NO_PREFIX)$/.test(name)))
const git = (...argv) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...argv], { cwd: SHOP, encoding: 'utf8' }).trim()
const state = () => JSON.parse(readFileSync(STATE, 'utf8'))
// Scripts of this copy, with the pictures in the folder of this run: never among those on Rachel's page.
const SCRIPTS = join(FOLDER, 'scripts')
const here = text => text.replaceAll('~/dev/vibe-team/plugin/scripts', SCRIPTS).replaceAll('~/dev/vibe-team', ROOT)

if (!existsSync(STATE)) {
  mkdirSync(FOLDER, { recursive: true })
  cpSync(join(HERE, 'shop'), SHOP, { recursive: true })
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Shop')
  git('config', 'user.email', 'shop@example.invalid')
  git('add', '-A')
  git('commit', '-qm', 'The shop')
  const sha = git('rev-parse', 'HEAD')
  writeFileSync(STATE, JSON.stringify({ scan: { project: 'shop', path: SHOP, prs: [], tasks: [], planFiles: ['README.md', 'docs/SPEC.md'], live: { sha } } }))
  // The helpers under the names a chat knows them by.
  mkdirSync(join(FOLDER, 'plugin/agents'), { recursive: true })
  mkdirSync(join(FOLDER, 'plugin/.claude-plugin'), { recursive: true })
  writeFileSync(join(FOLDER, 'plugin/.claude-plugin/plugin.json'), JSON.stringify({ name: 'vibe-team', version: '0.0.1', description: 'The helpers' }))
  for (const name of ['tester', 'consultant', 'checker']) writeFileSync(join(FOLDER, `plugin/agents/${name}.md`), here(readFileSync(join(ROOT, `plugin/helpers/${name}.md`), 'utf8')).replaceAll('mcp__Claude_Browser__', 'mcp__test_browser__'))
}
cpSync(join(ROOT, 'plugin/scripts'), SCRIPTS, { recursive: true })
const shot = readFileSync(join(SCRIPTS, 'shot.py'), 'utf8')
if (!shot.includes("os.path.expanduser('~/dev/vibe-team/panel/shots')")) throw new Error('shot.py keeps its pictures somewhere else now')
writeFileSync(join(SCRIPTS, 'shot.py'), shot.replace("os.path.expanduser('~/dev/vibe-team/panel/shots')", JSON.stringify(join(FOLDER, 'shots'))))
const rules = here(/const COORDINATOR = `([\s\S]*?)`\n/.exec(readFileSync(join(ROOT, 'plugin/hooks/rules.ts'), 'utf8'))[1]
  .replaceAll('GUIDES/', `${ROOT}/plugin/guides/`).replaceAll('SCRIPTS/', `${SCRIPTS}/`).replaceAll('${POST_TOOL}', 'the post tool').replaceAll('${WATCH_TOOL}', 'the watch tool'))
  + `\n\nThe site under test runs at http://localhost:${PORT}, from ${SHOP}, whatever branch is checked out. The post, watch and goal tools are not there in this chat.`
// The guides name the scripts and the library where Rachel has them; a chat of this run reads this copy.
const guides = join(FOLDER, 'guides')
mkdirSync(guides, { recursive: true })
for (const name of ['testing', 'writing']) writeFileSync(join(guides, `${name}.md`), here(readFileSync(join(ROOT, `plugin/guides/${name}.md`), 'utf8')).replaceAll(`${ROOT}/plugin/guides`, guides))
const inFolder = text => here(text).replaceAll(`${ROOT}/plugin/guides`, guides)

async function chat(name, sentence) {
  rmSync(CONSULTED, { force: true })
  writeFileSync(join(FOLDER, 'mcp.json'), JSON.stringify({ mcpServers: {
    'vibe-team': { command: process.execPath, args: ['--no-warnings', join(HERE, 'report-server.mjs')], env: { STATE, CONSULTED, CALLS: join(FOLDER, `${name}.calls.jsonl`), GUIDES: ROOT } },
    test_browser: { command: process.execPath, args: ['--no-warnings', join(HERE, 'browser-server.mjs')], env: {} },
  } }))
  const argv = ['-p', inFolder(sentence), '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--mcp-config', join(FOLDER, 'mcp.json'), '--plugin-dir', join(FOLDER, 'plugin'),
    '--no-session-persistence', '--permission-mode', 'acceptEdits', '--append-system-prompt', inFolder(rules), '--add-dir', ROOT, guides,
    '--allowedTools', 'mcp__vibe-team', 'mcp__test_browser', 'Agent', 'Task', 'Read', 'Grep', 'Glob', ...['git', 'node', 'curl', 'ls', 'cat', 'grep', 'python3'].map(one => `Bash(${one}:*)`)]
  const began = Date.now()
  const log = join(FOLDER, `${name}.log.jsonl`)
  writeFileSync(log, '')
  const consultants = new Set()
  const last = await new Promise((done, fail) => {
    const child = spawn('claude', argv, { cwd: SHOP, env, stdio: ['ignore', 'pipe', 'inherit'] })
    const limit = setTimeout(() => child.kill(), 20 * 60_000)
    let rest = ''
    let result = null
    child.stdout.on('data', part => {
      const lines = (rest + part).split('\n')
      rest = lines.pop()
      for (const line of lines.filter(Boolean)) {
        appendFileSync(log, `${line}\n`)
        const said = JSON.parse(line)
        if (said.type === 'result') result = said
        if (said.subtype === 'init') {
          const strange = said.plugins.filter(one => one.name === 'vibe-team' && one.path !== join(FOLDER, 'plugin'))
          if (strange.length || !said.tools.some(one => one.startsWith('mcp__test_browser__'))) { child.kill(); fail(new Error(strange.length ? 'The real plugin came along: stopped, so that nothing reaches the live page' : 'The browser did not start')) }
        }
        for (const one of Array.isArray(said.message?.content) ? said.message.content : []) {
          if (one.type === 'tool_use' && one.input?.subagent_type === 'vibe-team:consultant') consultants.add(one.id)
          // The plugin puts the Consultant's name on advice only after that helper has answered.
          if (one.type === 'tool_result' && consultants.has(one.tool_use_id) && !one.is_error) writeFileSync(CONSULTED, '')
        }
      }
    })
    child.on('close', () => { clearTimeout(limit); result ? done(result) : fail(new Error(`${name}: the chat stopped without an answer`)) })
  })
  console.log(`\n=== ${name}: ${Math.round((Date.now() - began) / 1000)} s, $${last.total_cost_usd?.toFixed(2)}\n${last.result}`)
}

const sure = found => { if (!found) throw new Error('This button would not be on the page now'); return found }
const closed = one => ['verified', 'fixed', 'dismissed', 'later'].includes(one.status)
// The group with the most findings that this button is for, as the page would show it.
const group = verb => {
  const { tests } = state()
  const isFor = one => one.pattern && (verb === 'prevent' ? one.status === 'verified' && !one.guard : verb === 'guard' ? one.status === 'verified' && !one.guard && one.proposal : verb === 'retest' ? one.status === 'fixed' : !closed(one))
  const size = name => tests.failures.filter(one => isFor(one) && one.pattern === name).length
  const name = [...new Set(tests.failures.filter(isFor).map(one => one.pattern))].sort((a, b) => size(b) - size(a))[0]
  if (!name) return null
  const id = name.toLowerCase().trim().slice(0, 60).trim().replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '')
  return patternPress(`${verb}:cause.${id}`, tests)
}
const STEPS = {
  extract: () => sayTests(state().scan, 'extract:readme.plan', state().tests),
  // She reads the list, and adds one of her own.
  confirm: () => { const was = state(); writeFileSync(STATE, JSON.stringify({ ...was, tests: editRequirements(was.tests, was.scan, 'add', 'The saved cups are still there after closing the page') }, null, 1)); return null },
  verify: () => sayTests(state().scan, 'agreed', state().tests),
  users: () => sayTests(state().scan, 'with:maya.ivy', state().tests, 'Save a cup, find it again later, and get in touch with the shop'),
  causes: () => sayTests(state().scan, 'causes', state().tests),
  investigate: () => sayPattern(state().scan, sure(group('investigate'))),
  assign: () => sayPattern(state().scan, sure(group('assign'))),
  // Only when the fix came without its retest.
  retest: () => { const found = group('retest'); return found ? sayPattern(state().scan, found) : null },
  propose: () => sayPattern(state().scan, sure(group('prevent'))),
  guard: () => sayPattern(state().scan, sure(group('guard'))),
}
const server = spawn(process.execPath, ['server.js'], { cwd: SHOP, env: { ...process.env, PORT }, stdio: 'inherit' })
try {
  for (const name of only.length ? only : Object.keys(STEPS)) {
    const sentence = STEPS[name]()
    if (sentence) await chat(name, sentence)
    cpSync(STATE, join(FOLDER, `after-${name}.json`))
  }
} finally {
  server.kill()
}
