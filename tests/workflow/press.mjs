// Does a press on the Tests page reach a real chat? Everything is a copy with its own folder, inbox, store and port, so nothing touches the page Rachel uses.
//   node tests/workflow/press.mjs FOLDER
// FOLDER holds the state.json of a finished run.mjs, and its shop. By hand: it asks Claude for real and uses Rachel's plan.
import { spawn } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FROM = resolve(process.argv[2] ?? '')
if (!existsSync(join(FROM, 'state.json'))) throw new Error('Say which folder run.mjs worked in')
const FOLDER = join(FROM, 'press')
const DEV = join(FOLDER, 'dev')
const TEAM = join(DEV, 'vibe-team')
const NAME = 'press-test'
const PORT = 8776
const wait = ms => new Promise(done => setTimeout(done, ms))

rmSync(FOLDER, { recursive: true, force: true })
mkdirSync(join(TEAM, 'panel'), { recursive: true })
cpSync(join(ROOT, 'plugin'), join(TEAM, 'plugin'), { recursive: true })
for (const file of ['server.py', 'index.html', 'app.js']) cpSync(join(ROOT, 'panel', file), join(TEAM, 'panel', file))
cpSync(join(FROM, 'shop'), join(DEV, 'shop'), { recursive: true })
writeFileSync(join(TEAM, 'panel/inbox.jsonl'), '')
// Every place that names the real folder, store or port names the copy.
const files = globSync('**/*.{ts,tsx,py,json,md}', { cwd: TEAM }).map(file => join(TEAM, file))
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  writeFileSync(file, text
    .replaceAll('/Users/mac/dev/vibe-team', TEAM).replaceAll('$HOME/dev', DEV).replaceAll('~/dev', DEV)
    .replaceAll('mcp__vibe-team__', `mcp__${NAME}__`).replaceAll('vibe-team_inline', `${NAME}_inline`).replaceAll("plugin: 'vibe-team'", `plugin: '${NAME}'`).replaceAll('8770', String(PORT))
    .replaceAll('/personal-site`', '/shop`'))
}
const manifest = join(TEAM, 'plugin/.claude-plugin/plugin.json')
writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), name: NAME }))
const left = files.filter(file => /Users\/mac\/dev\/vibe-team\/|vibe-team_inline/.test(readFileSync(file, 'utf8').replaceAll(TEAM, '')))
if (left.length) throw new Error(`Still names the real one: ${left.join(', ')}`)

const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDECODE|CLAUDE_CODE_(PLUGIN_DIRS|MESSAGING_.*|SESSION_ID|CHILD_SESSION)|CLAUDE_AGENT_SDK_MCP_NO_PREFIX)$/.test(name))), PORT: String(PORT) }
const page = spawn('python3', ['-B', 'server.py'], { cwd: join(TEAM, 'panel'), env, stdio: 'ignore' })
const log = join(FOLDER, 'chat.jsonl')
writeFileSync(log, '')
const chat = spawn('claude', ['-p', '--model', 'sonnet', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--plugin-dir', join(TEAM, 'plugin'), '--allowedTools', `mcp__${NAME}__test_report,ToolSearch`, '--disallowedTools', 'Agent,Edit,Write,Bash,Read', '--append-system-prompt', 'This chat tests whether messages arrive. When a message starts with "Panel click:", do nothing it asks: answer with an exact copy of the whole message, and use no tool.'], { cwd: join(DEV, 'shop'), env, stdio: ['pipe', 'pipe', 'inherit'] })
let ends = 0
chat.stdout.on('data', part => {
  appendFileSync(log, part)
  ends += (String(part).match(/"type":"result"/g) ?? []).length
})
const say = text => chat.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`)
const until = async (what, isTrue, seconds) => {
  for (let tick = 0; tick < seconds * 4; tick++) {
    if (await isTrue()) return true
    await wait(250)
  }
  console.log(`NOT SEEN in ${seconds} s: ${what}`)
  return false
}
const stop = () => { chat.kill(); page.kill() }
process.on('exit', stop)
const ask = (path, body) => fetch(`http://localhost:${PORT}/${path}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { origin: `http://localhost:${PORT}` } } : {}).then(answer => answer.json()).catch(() => ({}))
const store = () => { const found = globSync(join(homedir(), `.claude/plugins/store/${NAME}_inline-*.json`)); return found.length ? JSON.parse(readFileSync(found[0], 'utf8')) : {} }

say('Vibe coding, open the panel. Answer only: ready.')
await until('the chat is awake', async () => (await ask('alive')).hasChat === true, 60)
await until('the first answer', () => ends > 0, 90)
console.log('chat awake:', (await ask('alive')).hasChat, '| owner:', Boolean(store().owner))
// The findings of the finished run go in through the plugin's own tool.
const tests = JSON.parse(readFileSync(join(FROM, 'state.json'), 'utf8')).tests
const report = {
  kind: 'browser', target: tests.target, did: 'The run before', testers: tests.testers.filter(one => (one.kind ?? 'browser') === 'browser'),
  failures: tests.failures.slice(0, 3).map(one => ({ ...one, status: 'found' })),
  patterns: [{ name: 'Press test cause', why: 'Suspected.', fix: 'One fix.', by: 'coordinator' }],
  update: tests.failures.slice(0, 2).map(one => ({ id: one.id, pattern: 'Press test cause' })), analyzed: true,
}
// One more finding for each state a cause can be in, so that every button of Error analysis is pressed once.
const seen = { result: 'passed', evidence: 'Its steps were done again.' }
const STATES = [
  ['gather', { status: 'unclear', proof: 'The log is missing.' }], ['reanalyze', { status: 'ruled-out', proof: 'It has another cause.' }], ['assign', { status: 'confirmed', proof: 'Seen in the code.' }],
  ['retest', {}, { status: 'fixed' }], ['prevent', {}, { status: 'verified', retest: seen }], ['guard', {}, { status: 'verified', retest: seen, proposal: { kind: 'check', verifies: 'Presses the button and expects an answer.', why: 'It came back before.', by: 'coordinator' } }],
]
for (const [verb, cause, update] of STATES) {
  const id = `state-${verb}`
  report.failures.push({ id, title: `Problem to ${verb}`, seen: 1, testers: [], example: 'It broke.', where: 'Home', impact: 'minor', status: 'found', fix: '' })
  report.patterns.push({ name: `Cause to ${verb}`, why: 'Suspected.', fix: 'One fix.', by: 'coordinator', ...cause, ...(cause.status ? { tried: [{ id, holds: cause.status === 'confirmed', how: 'Pressed it.' }] } : {}) })
  report.update.push({ id, pattern: `Cause to ${verb}` })
  if (update) (report.later ??= []).push({ id, ...update })
}
const { later } = report
delete report.later
const onPage = () => { try { return JSON.parse(readFileSync(join(TEAM, 'panel/state.json'), 'utf8')).tests } catch { return null } }
say(`Call test_report once with exactly this, then answer only: done. ${JSON.stringify(report)}`)
await until('the findings are on the page', () => (onPage()?.failures ?? []).length === 3 + STATES.length, 120) || process.exit(1)
await until('the chat rests', () => ends > 1, 60)
// Now that every finding has its cause: the verdicts and what was fixed.
say(`Call test_report once with exactly this, then answer only: done. ${JSON.stringify({ patterns: report.patterns.filter(one => one.status), update: later })}`)
await until('every state is on the page', () => STATES.every(([verb, cause, update]) => (onPage()?.causes ?? []).find(one => one.name === `Cause to ${verb}`)?.status === cause.status && (!update || onPage().failures.find(one => one.id === `state-${verb}`)?.status === update.status)), 90) || process.exit(1)
await until('the chat rests again', () => ends > 2, 60)

if (process.argv[3] === 'stay') {
  console.log(`Open http://localhost:${PORT}/#tests/users . Make ${join(FOLDER, 'stop')} to end.`)
  await until('the end', () => existsSync(join(FOLDER, 'stop')), 1500)
} else {
  let isGood = true
  const check = (what, is) => { isGood &&= Boolean(is); console.log(is ? 'ok  ' : 'FAIL', what) }
  const said = () => readFileSync(log, 'utf8')
  const [one, two, three] = onPage().failures
  const press = (kind, postId, more = {}) => ask('act', { kind, postId, shown: 'shop', ...more })
  const find = id => onPage().failures.find(each => each.id === id)
  check('Later is taken', (await press('finding', `later:${three.id}`)).ok)
  check('Later shows on the page', await until('later', () => find(three.id).status === 'later', 15))
  check('A corrected group is taken', (await press('regroup', 'cause.press-test-cause', { text: 'Renamed by hand', moves: { [two.id]: 'none' } })).ok)
  check('The new name shows, and the finding moved out', await until('regroup', () => find(one.id).pattern === 'Renamed by hand' && !find(two.id).pattern, 15))
  for (const [what, kind, postId, words] of [['Ask for a fix', 'finding', `fix:${one.id}`, one.title], ['Investigate cause', 'pattern', 'investigate:cause.renamed-by-hand', 'Renamed by hand'], ['New test with Maya', 'test', 'with:maya', 'Maya'], ...STATES.map(([verb]) => [`"${verb}" for a cause`, 'pattern', `${verb}:cause.cause-to-${verb}`, `Problem to ${verb}`])]) {
    const [at, was] = [said().length, ends]
    check(`${what} is taken`, (await press(kind, postId)).ok)
    check(`${what} reaches the chat with its words`, await until(what, () => ends > was && said().slice(at).includes('Panel click') && said().slice(at).includes(words.slice(0, 40)), 60))
  }
  chat.stdin.end()
  await until('the page knows the chat is gone', async () => (await ask('alive')).hasChat === false, 40)
  const inbox = () => readFileSync(join(TEAM, 'panel/inbox.jsonl'), 'utf8')
  const before = inbox()
  check('With the chat closed a press is refused, and is not kept for later', (await press('finding', `retest:${one.id}`)).ok !== true && inbox() === before)
  process.exitCode = isGood ? 0 : 1
}
chat.stdin.end()
stop()
rmSync(globSync(join(homedir(), `.claude/plugins/store/${NAME}_inline-*.json`))[0] ?? join(FOLDER, 'none'), { force: true })
process.exit()
