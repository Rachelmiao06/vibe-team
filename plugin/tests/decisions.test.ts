// Is the reason behind a decision kept, and looked at before it is changed? Each test plays one moment of her working with it.
// Nothing here touches a real project: git, GitHub, files and the page are stand-ins.
import { describe, expect, mock, test } from 'claude-code/testing'

import { askOf, contextOf, entriesOf, entryNamed, KEEP_DECISIONS, KEEP_PRESSED, lessonsText, olderText, relatedTo, replacedBy } from '../hooks/memory.js'
import { COORDINATOR, decidedLines } from '../hooks/rules'

const HOME = '/Users/mac/dev'
const WATCHED = 'shop'

const scanOf = (more: Record<string, unknown> = {}) => ({
  project: WATCHED, path: `${HOME}/${WATCHED}`, ok: true, problems: [], where: 'live', versions: 4,
  live: { sha: 'abc1234', date: '2026-12-19', subject: 'Merge pull request #3', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 },
  prs: [], collisions: [], laptopOnly: [], recentMerges: [], cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 },
  hardCodedColours: 0, hasStyles: true, issues: { total: 2, closed: 1 },
  tasks: [{ number: 7, title: 'Cart page', isDone: false, doneWhen: 'the total is right', touches: [], after: [], needsYou: false }],
  stages: [{ name: 'Plan', isDone: true }, { name: 'Build', isDone: false }], steps: [{ name: 'Plan', isDone: true }, { name: 'Build', isDone: false }],
  library: { total: 14, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now', ...more,
})
const pull = (more: Record<string, unknown> = {}) => ({
  number: 12, title: 'Add the cart', branch: 'cart', head: 'aaaaaaa1', isDraft: false, updated: '2026-12-19', hasConflict: false,
  checks: 'passed', preview: null, url: '', fileCount: 2, mergesSince: 0, ...more,
})

// Everything around the plugin. `files` are the paths that exist; `page` is every state the web page was given.
function world(on: any, { scan = scanOf(), files = [] as string[], log = '', store = {} as Record<string, unknown> } = {}) {
  const seen = { log, logs: {} as Record<string, string>, page: [] as any[], prompts: [] as string[], ran: [] as string[][], inbox: '', isUnreadable: false, scan, files, commands: [] as string[], tools: [] as string[], agents: [] as any[] }
  const clock = mock.clock(on)
  mock.store(on, { project: `~/dev/${WATCHED}`, inboxOffset: 0, ...store })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => { seen.commands.push(e.name); return { value: { command: e.name } } })
  on('tool.register', (_: any, e: any) => { seen.tools.push(e.name); return { value: { tool: `mcp__vibe-team__${e.name}` } } })
  on('agent.register', (_: any, e: any) => { seen.agents.push(e); return { value: { agent: e.name } } })
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'session' }] }))
  on('prompt.submit', (_: any, e: any) => {
    if (e.origin.kind === 'plugin') seen.prompts.push(e.text)
    return { text: e.text, context: e.context }
  })
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({}))
  on('agent.spawn', () => ({ model: 'm', agentId: 'helper-1' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('fs.stat', (_: any, e: any) => {
    if (e.path.endsWith('inbox.jsonl')) return { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } }
    if (seen.files.includes(e.path)) return { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }
    return { deny: 'no such file' }
  })
  on('fs.read', (_: any, e: any) => ({ value: seen.inbox.slice(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? seen.inbox.length)) }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    seen.ran.push(argv)
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    const last = argv[argv.length - 1] ?? ''
    let stdout = ''
    if (script === 'scan.py') stdout = JSON.stringify(seen.scan)
    else if (script === 'projects.py') stdout = last.endsWith('.py') ? JSON.stringify([WATCHED, 'blog']) : JSON.stringify({ ok: true })
    else if (script === 'publish.py') seen.page.push(JSON.parse(last))
    else if (argv.join(' ').includes('DECISIONS.md')) {
      if (seen.isUnreadable) return { value: { exitCode: 1, stdout: '', stderr: 'no', isStdoutTruncated: false, isStderrTruncated: false } }
      stdout = seen.logs[last] ?? (last === seen.scan.path ? seen.log : '')
    }
    else if (argv[0] === 'gh') stdout = (seen.scan.prs as any[])[0]?.head ?? ''
    else if (argv[0] === 'cat' && last.includes('/helpers/')) stdout = '---\nname: x\n---\nInstructions'
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock, shown: () => seen.page[seen.page.length - 1] })
}

const says = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
const compose = ($: any) => $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
const open = ($: any) => says($, 'vibe coding, open the panel')
// One press of a button on the page, as its server writes it.
async function press(at: any, click: Record<string, unknown>) {
  at.inbox += JSON.stringify({ at: Date.now(), postId: null, choice: null, ...click }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}

const ask = ($: any, more: Record<string, unknown> = {}) =>
  $.tool.call({ tool: 'mcp__vibe-team__post', role: 'consultant', kind: 'decision', text: 'Cards or a list?', options: ['Cards', 'List'], advice: 'Use cards', reason: 'A list would look empty.', ...more } as any)
const cardOf = (at: any, text: string) => at.shown().posts.find((post: any) => post.text === text)

test('a question too long to read at a glance is not posted, and the chat is told what to write', async ($, on) => {
  const at = world(on)
  await open($)
  const long = 'Take the stage line (Plan, Build, Online, Ready for many people) off the top of every page?'
  expect(JSON.stringify(await ask($, { text: long }))).toContain('80 is the most')
  expect(cardOf(at, long)).toBeUndefined()
  await ask($, { text: 'Remove the progress tracker from every page?' })
  expect(cardOf(at, 'Remove the progress tracker from every page?')).toBeDefined()
})

describe('the reason is kept, not only the choice', () => {
  test('a press tells the chat what to write down, with what was rejected', async ($, on) => {
    const at = world(on)
    await open($)
    await ask($)
    await press(at, { kind: 'choice', postId: cardOf(at, 'Cards or a list?').id, choice: 1 })
    const told = at.prompts[at.prompts.length - 1] ?? ''
    expect(told).toContain('I choose "List"')
    expect(told).toContain('docs/DECISIONS.md')
    expect(told).toContain('Not: Cards')
    // She did not follow the advice, so its reason must not pass for hers.
    expect(told).toContain('only if she followed that advice')
    expect(told).toContain('reason not given')
  })

  test('an answer in the chat does the same', async ($, on) => {
    world(on)
    await open($)
    await ask($)
    const done = (await $.tool.call({ tool: 'mcp__vibe-team__post', answers: { match: 'cards or a list', choice: 'Cards' } } as any)) as any
    expect(JSON.stringify(done)).toContain('docs/DECISIONS.md')
    expect(JSON.stringify(done)).toContain('Not: List')
  })

  test('merging is routine: nothing to write down', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull()] }) })
    await open($)
    const card = at.shown().posts.find((post: any) => post.kind === 'decision')
    expect(card).toBeDefined()
    await press(at, { kind: 'choice', postId: card.id, choice: 0 })
    expect(at.prompts.length).toBeGreaterThan(0)
    expect(at.prompts.join(' ')).not.toContain('DECISIONS.md')
  })

  test('the words on the page stay short: the instruction is only for the chat', async ($, on) => {
    const at = world(on)
    await open($)
    await ask($)
    expect(JSON.stringify(at.shown())).not.toContain('DECISIONS.md')
  })
})

describe('an old decision is looked at before it is changed', () => {
  test('the chat gets the lines themselves when Tiny PM opens, and after a switch of project', async ($, on) => {
    const at = world(on, { log: '# Decisions\n\n- 2026-11-02 · The home page is white · blue looked cold to her · not: blue\n' })
    await compose($)
    expect(((await open($)) as any).context.join('\n')).toContain('blue looked cold to her')
    at.scan = scanOf({ project: 'blog', path: `${HOME}/blog` })
    const moved = (await $.tool.call({ tool: 'mcp__vibe-team__watch', project: 'blog' } as any)) as any
    expect(JSON.stringify(moved)).toContain('blue looked cold to her')
  })
  test('after a switch on the page the next message brings those of the new project, once, with its name', async ($, on) => {
    const at = world(on, { log: '- 2026-11-02 · The home page is white · blue looked cold to her\n' })
    await open($)
    at.scan = scanOf({ project: 'blog', path: `${HOME}/blog` })
    await press(at, { kind: 'watch', project: 'blog' })
    expect((((await says($, 'make it blue')) as any).context ?? []).join('\n')).toContain('docs/DECISIONS.md of blog')
    expect((((await says($, 'and bigger')) as any).context ?? []).join('\n')).not.toContain('Decided before')
  })
  test('decisions that could not be read are named, and read with the next message', async ($, on) => {
    const at = world(on, { log: '- 2026-11-02 · The home page is white · blue looked cold to her\n' })
    at.isUnreadable = true
    expect((((await open($)) as any).context ?? []).join('\n')).toContain('could not be read just now')
    at.isUnreadable = false
    expect((((await says($, 'make it blue')) as any).context ?? []).join('\n')).toContain('blue looked cold')
  })
  test('nothing is cut without a word, and the newest are kept', async () => {
    const line = (day: number, end = '') => `- 2026-11-${String(day).padStart(2, '0')} · thing ${day}${end}`
    const days = Array.from({ length: 25 }, (_, index) => index + 1)
    const last = decidedLines(days.map(day => line(day)).join('\n'), 'shop')
    expect(last).toContain('thing 25')
    expect(last).not.toContain('thing 5\n')
    expect(last).toContain('There is more in the file')
    expect(decidedLines([...days].reverse().map(day => line(day)).join('\n'), 'shop')).toContain('thing 25')
    expect(decidedLines(`${line(1)}\n  because it looked cold\n`, 'shop')).toContain('thing 1 because it looked cold')
    expect(decidedLines(line(1, 'x'.repeat(400)), 'shop')).toContain('There is more')
    expect(decidedLines(line(1), 'shop')).not.toContain('There is more')
    expect(decidedLines('| date | what |\n', 'shop')).toContain('read it before reversing')
    expect(decidedLines('', 'shop')).toBe('')
    // Numbered decisions count, and text that is no list is never passed over in silence.
    const mixed = '# Log\n\n## Scope\n1. **No 3D map.** Dropped.\n2. No intake form.\n\nAccounts are postponed.\n\n## Files\n- docs/spec.md\n'
    expect(decidedLines(mixed, 'nine')).toContain('No 3D map')
    expect(decidedLines(mixed, 'nine')).toContain('There is more')
    expect(decidedLines('One line each.\n\n1. No 3D map.\n', 'nine')).not.toContain('There is more')
  })
  test('an entry with separate fields is read whole, a replaced one is left out, and a key one is always kept', async () => {
    const entry = (date: string, title: string, ...fields: string[]) => [`- ${date} · ${title}`, ...fields.map(field => `  - ${field}`)].join('\n')
    const old = entry('2026-01-01', 'Build our own form', 'Why: more control')
    const now = entry('2026-01-02', 'Use the city form', 'Decision: Report opens it.', 'Why: it reaches the city', 'Not: our own', 'Scope: Reporting', 'Source: pull request #27', 'Replaces: 2026-01-01 · Build our own form')
    const told = decidedLines([old, now].join('\n'), 'shop')
    expect(told).toContain('Use the city form · Decision: Report opens it. · Why: it reaches the city · Not: our own')
    expect(told).not.toContain('Build our own form')
    expect(told).not.toContain('Source:')
    expect(decidedLines(entry('2026-01-01', 'Weekly mail', 'Status: no longer applies'), 'shop')).toBe('')
    const many = Array.from({ length: 25 }, (_, index) => entry(`2026-02-${String(index + 1).padStart(2, '0')}`, `thing ${index + 1}`, ...(index === 0 ? ['Key: yes'] : [])))
    expect(decidedLines(many.join('\n'), 'shop')).toContain('· thing 1\n')
    expect(decidedLines(many.join('\n'), 'shop')).not.toContain('· thing 2\n')
  })
  test('a replacement is linked only when it names one entry', async () => {
    const all = [{ date: '2026-01-03', title: 'City form', replaces: '2026-01-01 · Build our own' }, { date: '2026-01-01', title: 'Build our own form' }, { date: '2026-01-01', title: 'White page' }]
    expect([...replacedBy(all)]).toEqual([[1, 0]])
    expect([...replacedBy([{ ...all[0], replaces: '2026-01-01' }, all[1], all[2]])]).toEqual([])
    expect([...replacedBy([{ ...all[0], replaces: 'something else' }, all[1]])]).toEqual([])
  })
  test('every message says to keep to the decisions, also one that shares no word with them', async ($, on) => {
    const at = world(on, { log: '- 2026-11-02 · Prices include tax · buyers are consumers\n' })
    const told = async (text: string) => (((await says($, text)) as any).context ?? []).join('\n')
    const first = ((await open($)) as any).context.join('\n')
    expect(first).toContain('Prices include tax')
    expect(first).toContain('compare it with each decision')
    const next = await told('Add Ash 30')
    expect(next).toContain('change nothing yet')
    expect(next).toContain('keep it, or replace it')
    expect(next).toContain('with Replaces')
    // The list itself is given once.
    expect(next).not.toContain('Decided before')
    // Decided in another chat: this one gets the new line, once.
    at.log += '- 2026-11-03 · Show one currency · less to read\n'
    const later = await told('Add Birch 40')
    expect(later).toContain('Decided or reworded since')
    expect(later).toContain('Show one currency')
    expect(later).not.toContain('Prices include tax')
    expect(await told('Add Elm 50')).not.toContain('Show one currency')
  })
  test('one that ends is said to end, and an older one that takes its place in the list is not called new', async ($, on) => {
    const entry = (n: number, more = '') => `- 2026-11-${String(n).padStart(2, '0')} · Thing ${n}\n  - Decision: Do ${n}.\n${more}`
    const log = (over = 0) => Array.from({ length: 25 }, (_, at) => entry(at + 1, at + 1 === over ? '  - Status: no longer applies\n' : '')).join('')
    const at = world(on, { log: log() })
    await open($)
    at.log = log(20)
    const told = (((await says($, 'Add Ash 30')) as any).context ?? []).join('\n')
    expect(told).not.toContain('Decided or reworded since')
    expect(told).toContain('Do not hold to these:\n  - 2026-11-20 · Thing 20')
  })
  test('a log that is gone for a moment, such as on an older branch, ends no decision, and a new wording is not an end', async ($, on) => {
    const [tax, currency] = ['- 2026-11-02 · Prices include tax · consumers\n', '- 2026-11-03 · Show one currency · less to read\n']
    const at = world(on, { log: tax + currency })
    await open($)
    const told = async (log: string) => {
      at.log = log
      return (((await says($, 'Add Ash 30')) as any).context ?? []).join('\n')
    }
    for (const log of [tax, '', tax + currency]) {
      const now = await told(log)
      expect(now).not.toContain('Do not hold to these')
      expect(now).not.toContain('Decided or reworded')
      expect(now).toContain('compare it with each decision')
    }
    const reworded = await told(tax.replace('consumers', 'buyers are consumers') + currency)
    expect(reworded).toContain('buyers are consumers')
    expect(reworded).not.toContain('Do not hold to these')
    const replaced = await told(`${tax}${currency}- 2026-11-09 · Show prices without tax\n  - Replaces: 2026-11-02 · Prices include tax\n`)
    expect(replaced).toContain('Do not hold to these:\n  - 2026-11-02 · Prices include tax')
    expect(replaced).toContain('Show prices without tax')
  })
  test('a chat stays with the decisions of its own project while the page shows another', async ($, on) => {
    const at = world(on, { log: '- 2026-11-02 · Prices include tax · consumers\n' })
    const told = async () => (((await says($, 'Add Ash 30')) as any).context ?? []).join('\n')
    await open($)
    await $.turn.start({ turnId: 't', text: 'x' } as any)
    at.scan = scanOf({ project: 'blog', path: `${HOME}/blog` })
    at.logs = { [`${HOME}/shop`]: '- 2026-11-02 · Prices include tax · consumers\n- 2026-11-06 · Show one currency · less to read\n', [`${HOME}/blog`]: '- 2026-11-05 · Posts are short · busy readers\n' }
    await press(at, { kind: 'watch', project: 'blog' })
    const next = await told()
    expect(next).not.toContain('Posts are short')
    expect(next).toContain('Show one currency')
    expect(next).toContain('compare it with each decision')
  })
  test('a project without the file: nothing is said about old decisions', async ($, on) => {
    world(on)
    await compose($)
    expect(((await open($)) as any).context.join('\n')).not.toContain('Decided before')
    expect(JSON.stringify(await says($, 'Add Ash 30'))).not.toContain('compare it with each decision')
  })
  test('the chat is told to ask before reversing a line', async ($, on) => {
    world(on)
    await compose($)
    const told = ((await open($)) as any).context.join('\n')
    expect(told).toContain('docs/DECISIONS.md')
    expect(told).toContain('would reverse a line')
    expect(told).toContain('never make up the why')
  })
})

describe('work started on the page follows the decisions like a typed request', () => {
  const TAX = '- 2026-11-02 · Prices include tax\n  - Decision: Every price is shown with tax.\n  - Why: buyers are consumers\n'
  const entry = { date: '2026-11-02', title: 'Prices include tax', what: 'Every price is shown with tax.', why: 'buyers are consumers', not: [], scope: 'Prices', source: '', replaces: '', status: '', details: '', isKey: false, isCut: false, original: '' }
  const task = { number: 7, title: 'Show prices without tax', isDone: false, doneWhen: 'the total is right', touches: [], after: [], needsYou: false }
  const shop = (more: Record<string, unknown> = {}) => scanOf({ tasks: [task], decisions: { count: 1, path: 'docs/DECISIONS.md', url: '', entries: [entry] }, ...more })
  const typed = async ($: any, text: string) => (((await says($, text)) as any).context ?? []).join('\n') as string
  test('the same request brings the same new decision, related decision and reminder, typed or pressed', async ($, on) => {
    const at = world(on, { scan: shop() })
    await open($)
    at.log = TAX
    await press(at, { kind: 'task', postId: 'task-7' })
    const pressed = at.prompts.at(-1) ?? ''
    expect(at.prompts.at(-1)).toContain('start task #7')
    expect(pressed).toContain('Decided or reworded since')
    expect(pressed).toContain('buyers are consumers')
    expect(pressed).toContain('shares words with')
    expect(pressed).toContain(KEEP_PRESSED)
    expect(pressed).not.toContain(KEEP_DECISIONS)
  })
  test('typed: the same decision and request', async ($, on) => {
    const at = world(on, { scan: shop() })
    await open($)
    at.log = TAX
    const told = await typed($, 'Show prices without tax')
    await at.clock.settle()
    expect(told).toContain('Decided or reworded since')
    expect(told).toContain('buyers are consumers')
    expect(told).toContain('shares words with')
    expect(told).toContain(KEEP_DECISIONS)
  })
  test('a press that only asks something, such as Explain, stays short', async ($, on) => {
    const at = world(on, { scan: shop(), log: TAX })
    await open($)
    await ask($)
    await press(at, { kind: 'explain', postId: cardOf(at, 'Cards or a list?').id })
    expect(at.prompts).toHaveLength(1)
    expect(at.prompts[0]).not.toContain(KEEP_PRESSED)
  })
  test('the answer on a card brings them too, and says that it is the yes', async ($, on) => {
    const at = world(on, { scan: shop(), log: TAX })
    await open($)
    await ask($, { text: 'Replace the tax decision?', options: ['Keep it', 'Replace it'] })
    await press(at, { kind: 'choice', postId: cardOf(at, 'Replace the tax decision?').id, choice: 1 })
    expect(at.prompts.at(-1)).toContain('Replace it')
    expect(at.prompts.at(-1)).toContain('a press that answers that question')
  })
  test('a project without decisions: a press brings no reminder', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'task', postId: 'task-7' })
    expect(at.prompts).toHaveLength(1)
    expect(at.prompts.join()).not.toContain('compare it with each decision')
  })
  test('a press brings the saved review of a pull request, once', async ($, on) => {
    const at = world(on, { scan: shop({ prs: [] }) })
    await open($)
    at.scan = shop({ prs: [pull()] })
    await press(at, { kind: 'read' })
    await at.clock.advance(60_000)
    await at.clock.settle()
    await press(at, { kind: 'task', postId: 'task-7' })
    expect(at.prompts.join('\n').split('Checker reviews of the open pull requests').length).toBe(2)
    expect(await typed($, 'Add Ash 30')).not.toContain('Checker reviews of the open pull requests')
  })
  test('a press about another project than the chat works on names the decisions of that one', async ($, on) => {
    const at = world(on, { scan: shop(), log: TAX })
    await open($)
    await $.turn.start({ turnId: 't', text: 'x' } as any)
    at.scan = scanOf({ project: 'blog', path: `${HOME}/blog` })
    await press(at, { kind: 'watch', project: 'blog' })
    await press(at, { kind: 'task', postId: 'task-7' })
    expect(at.prompts.at(-1)).toContain('This press is about blog, not shop')
    expect(at.prompts.at(-1)).toContain(`docs/DECISIONS.md in ${HOME}/blog`)
    expect(at.prompts.at(-1)).not.toContain('Prices include tax')
  })
  test('when they cannot be read, the press still arrives and says so', async ($, on) => {
    const at = world(on, { scan: shop({ decisions: { count: 1, path: 'docs/DECISIONS.md', url: '', entries: [null] } }), log: TAX })
    await open($).catch(() => null)
    await press(at, { kind: 'task', postId: 'task-7' })
    expect(at.prompts.at(-1)).toContain('start task #7')
    expect(at.prompts.at(-1)).toContain('could not be read just now')
    expect(at.prompts.at(-1)).toContain(KEEP_PRESSED)
  })
  test('a new choice is written down also when it replaces nothing', () => {
    expect(COORDINATOR).toContain('When she changes direction, also when that replaces nothing older, add an entry')
  })
  test('the question is asked in the language she wrote in', () => {
    expect(KEEP_DECISIONS).toContain('in the language of her message')
  })
  test('only a yes that knows the earlier decision replaces it, and the question carries its reason', async () => {
    for (const words of [KEEP_DECISIONS, KEEP_PRESSED]) {
      expect(words).toMatch(/ask once/i)
      expect(words).toMatch(/context/)
      expect(words).toMatch(/no(ne| reason) was recorded/)
      expect(words).toMatch(/not the (decision )?log/)
      expect(words).toMatch(/do not ask again/i)
    }
    expect(KEEP_DECISIONS).toContain('A request for the opposite is not the yes by itself')
    expect(KEEP_PRESSED).toContain('never the title or description of the work')
  })
})

describe('Start on the Structure page sends the one thing it names', () => {
  const structure = { parts: [
    { id: 'safety', name: 'Safety', about: '', from: 0, paths: [], facts: [{ text: 'Secret keys stay on the server', is: true, note: '' }, { text: 'Requests are rate limited', is: false, note: '' }] },
    { id: 'hosting', name: 'Hosting', about: '', from: 0, paths: [], facts: [{ text: 'It is publicly accessible', is: false, note: '' }] },
  ] }
  test('one missing thing, and only that one', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'part', postId: 'part-safety:1' })
    expect(at.prompts.join()).toContain('Requests are rate limited')
    expect(at.prompts.join()).not.toContain('Secret keys')
    expect(at.prompts.join()).toContain('Start when I say yes')
  })
  test('putting the site online asks for Vercel', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'part', postId: 'part-hosting' })
    expect(at.prompts.join()).toContain('online with Vercel')
  })
  test('going back names the version and keeps the rest', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'version', postId: 'version-51:2' })
    expect(at.prompts.join()).toContain('go back to version 2 of pull request #51')
    expect(at.prompts.join()).toContain('do not merge')
  })
  test('a version that is not a number sends nothing', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'version', postId: 'version-51:2; merge it' })
    expect(at.prompts.length).toBe(0)
  })
  const point = (letter: string, undo: string) => ({ date: '2026-12-19', pr: 9, branch: 'cart', title: 'Add the cart', sha: letter.repeat(40), undo })
  const versions = { recentMerges: [point('a', 'clean'), point('b', 'clash'), point('c', 'gone'), point('d', 'first')], say: { syncMain: 's', tidy: 't', doNote: 'n', undo: 'Undo {what}. Do not merge.' } }
  for (const letter of ['a', 'b'])
    test(`undoing version ${letter} names exactly that one and does not merge`, async ($, on) => {
      const at = world(on, { scan: scanOf(versions) })
      await open($)
      await press(at, { kind: 'undo', postId: `undo-${letter.repeat(40)}` })
      expect(at.prompts.join()).toContain(`Undo #9 "Add the cart" (commit ${letter.repeat(40)}). Do not merge.`)
      expect(at.ran.some(argv => argv[0] === 'git' && argv.includes('revert'))).toBe(false)
    })
  for (const [name, id] of [['one with nothing left', 'c'.repeat(40)], ['the first one', 'd'.repeat(40)], ['one the page never showed', 'e'.repeat(40)], ['no version at all', '; merge it']] as const)
    test(`undoing ${name} sends nothing`, async ($, on) => {
      const at = world(on, { scan: scanOf(versions) })
      await open($)
      await press(at, { kind: 'undo', postId: `undo-${id}` })
      expect(at.prompts.length).toBe(0)
    })
  test('asking for screenshots names the pull request, and one that is not open sends nothing', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull(), { ...pull(), number: 14, isFork: true }], say: { syncMain: 's', tidy: 't', doNote: 'n', shots: 'Add screenshots to {what}.' } }) })
    await open($)
    await press(at, { kind: 'shots', postId: 'shots-99' })
    await press(at, { kind: 'shots', postId: 'shots-14' })
    expect(at.prompts.length).toBe(0)
    await press(at, { kind: 'shots', postId: 'shots-12' })
    expect(at.prompts.join()).toContain('Add screenshots to pull request #12, "Add the cart".')
  })
  test('comparing names both pull requests, and a pair that shares nothing sends nothing', async ($, on) => {
    const scan = scanOf({ prs: [pull(), { ...pull(), number: 13, title: 'Add the search' }], collisions: [{ a: 13, b: 12, files: ['x'], count: 1 }], say: { syncMain: 's', tidy: 't', doNote: 'n', compare: 'Compare {what}.' } })
    const at = world(on, { scan })
    await open($)
    await press(at, { kind: 'compare', postId: 'compare-12-99' })
    expect(at.prompts.length).toBe(0)
    await press(at, { kind: 'compare', postId: 'compare-13-12' })
    expect(at.prompts.join()).toContain('Compare #13 "Add the search" and #12 "Add the cart".')
  })
  test('something already there sends nothing', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'part', postId: 'part-safety:0' })
    expect(at.prompts.length).toBe(0)
  })
})

describe('a button on the Memory page asks the chat', () => {
  const entry = { date: '2026-01-02', title: 'Use the city form', what: 'Report opens it.', why: '', not: ['Our own form'], scope: 'Reporting', source: '', replaces: '', status: '', isKey: false, isCut: false, original: '' }
  const scan = () => scanOf({ decisions: { count: 1, path: 'docs/DECISIONS.md', url: '', entries: [entry] }, tasks: [{ number: 7, title: 'Cart page', isDone: true, doneWhen: 'the total is right', touches: [], after: [], needsYou: false }] })
  const idOfEntry = () => entriesOf({ scan: scan() } as any).find((one: any) => one.kind === 'decision')!.id

  test('the press names an entry; the plugin finds its words', async ($, on) => {
    const at = world(on, { scan: scan() })
    await open($)
    await press(at, { kind: 'memory', postId: `use:${idOfEntry()}` })
    const told = at.prompts.join()
    expect(told).toContain('Use the city form')
    expect(told).toContain('Why: not recorded')
    expect(told).toContain('Start nothing now')
  })
  test('a missing reason is asked for, never suggested', async ($, on) => {
    const at = world(on, { scan: scan() })
    await open($)
    await press(at, { kind: 'memory', postId: `why:${idOfEntry()}` })
    expect(at.prompts.join()).toContain('Do not suggest a reason of your own')
    expect(at.prompts.join()).toContain('save it only when I say yes')
  })
  test('completed work is reviewed as finish.md says', async ($, on) => {
    const at = world(on, { scan: scan() })
    await open($)
    await press(at, { kind: 'memory', postId: 'review' })
    expect(at.prompts.join()).toContain('"Cart page"')
    expect(at.prompts.join()).toContain('finish.md')
  })
  test('an entry that is gone, or a button that does not fit it, sends nothing', async ($, on) => {
    const at = world(on, { scan: scan() })
    await open($)
    await press(at, { kind: 'memory', postId: 'use:d-gone' })
    await press(at, { kind: 'memory', postId: `unkey:${idOfEntry()}` })
    await press(at, { kind: 'memory', postId: `rule:${idOfEntry()}` })
    expect(at.prompts.length).toBe(0)
  })
  test('every use of a lesson says where it goes and waits for a yes', async () => {
    const entries = entriesOf({ scan: scan(), lessons: [{ at: '2026-01-03', goal: 'Cart page', change: 'Check the total on a phone.', became: ['rule'] }] } as any)
    const lesson = entries.find((one: any) => one.kind === 'lesson')!
    const asked = (verb: string) => askOf(`${verb}:${lesson.id}`, { scan: scan(), entries } as any)?.text ?? ''
    expect(asked('rule')).toBe('')
    expect(asked('technique')).toContain('library/techniques.md')
    for (const verb of ['technique', 'check']) expect(asked(verb)).toMatch(/when I say yes/)
    expect(contextOf('shop', lesson, entries)).toContain('Check the total on a phone.')
    expect(entries.find((one: any) => one.kind === 'done')!.lesson).toBe(lesson.id)
  })
})

describe('past decisions reach the chat by themselves', () => {
  const entry = (title: string, more: Record<string, unknown> = {}) => ({ date: '2026-01-02', title, what: '', why: 'a reason', not: [], scope: '', source: '', replaces: '', status: '', isKey: false, isCut: false, original: '', ...more })
  const log = [entry('Keep the Consultant read-only', { scope: 'Consultant', not: ['Let the Consultant edit files'], why: 'Advice stays apart from changes' }), entry('Keep the Git history visible', { scope: 'Git' }), entry('Use one accent color'), entry('Send mail every week', { status: 'no longer applies' })]
  const known = (entries = log) => scanOf({ decisions: { count: entries.length, path: 'docs/DECISIONS.md', url: '', entries } })
  const of = (entries = log) => entriesOf({ scan: known(entries) } as any)
  const names = (message: string, entries = log) => relatedTo(message, of(entries)).map(one => one.entry.title)
  const told = (answer: any) => (answer.context ?? []).join('\n')

  test('a message finds what it names, and nothing when it names nothing', async () => {
    expect(names('Give the Consultant an action button')).toEqual(['Keep the Consultant read-only'])
    expect(names('Redesign the Git page')).toEqual(['Keep the Git history visible'])
    expect(names('改一下 Consultant 的按钮')).toEqual(['Keep the Consultant read-only'])
    for (const plain of ['yes go ahead', 'deploy it', '好的', '', 'fix the button on the page']) expect(names(plain)).toEqual([])
    // What no longer applies binds nobody.
    expect(names('stop the weekly mail')).toEqual([])
  })
  test('a long message that names something once in passing brings nothing', async () => {
    const long = Array.from({ length: 60 }, (_, index) => `word${String.fromCharCode(97 + (index % 26))}${index}x`).join(' ')
    expect(names(`${long} consultant`)).toEqual([])
  })
  test('never more than three', async () => {
    expect(names('cart total', Array.from({ length: 9 }, (_, index) => entry(`Cart total rule ${index}`))).length).toBe(3)
  })
  test('the chat gets the reason with the message, once, and the page says so', async ($, on) => {
    const at = world(on, { scan: known(), log: '- 2026-01-02 · Keep the Consultant read-only' })
    await open($)
    const first = told(await says($, 'Give the Consultant an action button'))
    expect(first).toContain('Advice stays apart from changes')
    expect(first).toContain('Let the Consultant edit files')
    expect(first).toContain('change nothing yet')
    expect(told(await says($, 'and make the Consultant button blue'))).not.toContain('From the project memory')
    await at.clock.settle()
    const [shared] = at.shown().shared
    expect(shared.ask).toContain('action button')
    expect(shared.isOpen).toBe(true)
    expect(shared.items.length).toBe(1)
    expect(shared.items[0].words).toEqual(['consultant'])
    // Which chat it was is not for the page.
    expect(JSON.stringify(at.shown().shared)).not.toContain('chat-1')
  })
  test('older decisions come as titles, and the chat reads one in full with its reason for asking', async ($, on) => {
    const many = [...Array.from({ length: 22 }, (_, index) => entry(`Rule number ${index}`, { date: '2026-05-01' })), entry('Require approval for refunds', { why: 'Fraud in March' })]
    expect(olderText(of(many))).toContain('Require approval for refunds')
    expect(olderText(of(many))).not.toContain('Rule number 3')
    expect(olderText(of())).toBe('')
    const at = world(on, { scan: known(many), log: '- 2026-05-01 · Rule number 0' })
    expect(told(await open($))).toContain('Require approval for refunds')
    await says($, '退款不用审了')
    const answer = JSON.stringify(await $.tool.call({ tool: 'mcp__vibe-team__recall', decisions: [{ title: 'Require approval for refunds', why: 'You asked to skip the review.' }, { title: 'No such title', why: '' }] } as any))
    expect(answer).toContain('Fraud in March')
    expect(answer).toContain('No such title')
    const [shared] = at.shown().shared
    expect(shared.ask).toBe('退款不用审了')
    expect(shared.items[0].why).toBe('You asked to skip the review.')
    expect(entryNamed('Rule number', of(many))).toBeUndefined()
  })
  test('a choice that was not written down is asked about once', async ($, on) => {
    const at = world(on)
    await open($)
    await ask($)
    await press(at, { kind: 'choice', postId: cardOf(at, 'Cards or a list?').id, choice: 1 })
    expect(told(await says($, 'thanks'))).toContain('Not in the decision log yet: the choice "Cards or a list?: List"')
    expect(told(await says($, 'go on'))).not.toContain('Not in the decision log yet')
  })
  test('and not when the log was changed', async ($, on) => {
    const at = world(on)
    await open($)
    await ask($)
    await press(at, { kind: 'choice', postId: cardOf(at, 'Cards or a list?').id, choice: 1 })
    await $.tool.call({ tool: 'Edit', file_path: '/elsewhere/docs/DECISIONS.md', old_string: 'a', new_string: 'b' } as any)
    expect(told(await says($, 'thanks'))).not.toContain('Not in the decision log yet')
  })
})

describe('a lesson is suggested, and saved only on her press', () => {
  const suggest = ($: any, more: Record<string, unknown> = {}) => $.tool.call({ tool: 'mcp__vibe-team__post', tool_use_id: `u${Math.random()}`, text: 'Lesson', lesson: { title: 'Show the connection status first', wrong: 'The button did nothing.', change: 'Say whether a chat is connected before offering an action.', from: 'Your correction', ...more } } as any)
  const card = (at: any) => at.shown().posts.find((one: any) => one.text.startsWith('A lesson worth remembering'))
  const saved = (at: any) => at.ran.filter((argv: string[]) => argv.some(part => part.endsWith('lessons.py')))

  test('the card always has the same three choices', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($)
    expect(card(at).text).toBe('A lesson worth remembering: Show the connection status first')
    expect(card(at).choices.map((one: any) => one.label)).toEqual(['Save lesson', 'Edit', 'Dismiss'])
    expect(card(at).context).toContain('Next time: Say whether a chat is connected')
    expect(saved(at)).toEqual([])
  })
  test('Save writes it at once, and nobody asks for a decision entry', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($)
    await press(at, { kind: 'choice', postId: card(at).id, choice: 0 })
    expect(saved(at).length).toBe(1)
    expect(saved(at)[0]!.join(' ')).toContain('Say whether a chat is connected')
    expect(at.prompts.at(-1)).toContain('Tiny PM saved it')
    expect(at.prompts.at(-1)).not.toContain('docs/DECISIONS.md')
    expect(JSON.stringify(await says($, 'go on'))).not.toContain('Not in the decision log yet')
  })
  test('Edit and Dismiss save nothing, and a dismissed one does not come back', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($)
    await press(at, { kind: 'choice', postId: card(at).id, choice: 1 })
    expect(at.prompts.at(-1)).toContain('Ask in one question what to change')
    await suggest($)
    const again = at.shown().posts.filter((one: any) => one.text.startsWith('A lesson')).at(-1)
    await press(at, { kind: 'choice', postId: again.id, choice: 2 })
    expect(JSON.stringify(await suggest($))).toContain('was dismissed')
    expect(saved(at)).toEqual([])
  })
  test('it needs what it came from, because the page shows no lesson without it', async ($, on) => {
    const at = world(on)
    await open($)
    expect(JSON.stringify(await suggest($, { from: '' }))).toContain('what it came from')
    expect(card(at)).toBe(undefined)
  })
  test('one dismissed in the chat, in other words, does not come back either', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($)
    await $.tool.call({ tool: 'mcp__vibe-team__post', tool_use_id: 'no', answers: { postId: card(at).id, choice: 'dismiss it' } } as any)
    expect(JSON.stringify(await suggest($))).toContain('was dismissed')
    expect(saved(at)).toEqual([])
  })
  test('a report in the same call is kept', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($, {}).then(() => undefined)
    await press(at, { kind: 'choice', postId: card(at).id, choice: 0 })
    await $.tool.call({ tool: 'mcp__vibe-team__post', tool_use_id: 'both', kind: 'report', text: 'The button is fixed', lesson: { title: 'Test without a server', change: 'Try each action offline.', from: 'Your correction' } } as any)
    const texts = at.shown().posts.map((one: any) => one.text)
    expect(texts).toContain('The button is fixed')
    expect(texts).toContain('A lesson worth remembering: Test without a server')
  })
  test('a report is kept when its lesson is refused, and a question is not lost behind one', async ($, on) => {
    const at = world(on)
    await open($)
    await suggest($)
    const both = (kind: string, text: string) => $.tool.call({ tool: 'mcp__vibe-team__post', tool_use_id: `b-${kind}`, kind, text, options: ['Yes'], lesson: { title: 'Another one', change: 'Try it offline.', from: 'Your correction' } } as any)
    const told = JSON.stringify(await both('report', 'The button is fixed'))
    expect(told).toContain('The report is kept, the lesson is not. Another lesson waits')
    expect(at.shown().posts.map((one: any) => one.text)).toContain('The button is fixed')
    expect(JSON.stringify(await both('decision', 'Ship the button?'))).toContain('Not posted: a question and a lesson are two cards')
    expect(at.shown().posts.map((one: any) => one.text)).not.toContain('Ship the button?')
  })
  test('one at a time', async ($, on) => {
    world(on)
    await open($)
    await suggest($)
    expect(JSON.stringify(await suggest($, { title: 'Another one' }))).toContain('one at a time')
  })
  test('every new chat gets them, in any language, and a lesson knows its decision', async () => {
    const scan = scanOf({ decisions: { count: 1, path: 'docs/DECISIONS.md', url: '', entries: [{ date: '2026-01-02', title: 'Keep the Consultant read-only', what: '', why: 'x', not: [] }] } })
    const entries = entriesOf({ scan, lessons: [{ at: '2026-01-03', title: 'Show the status', goal: 'Your correction', change: 'Say it before the press.', decision: 'Keep the Consultant read-only' }] } as any)
    expect(lessonsText(entries)).toContain('Show the status: Say it before the press.')
    expect(lessonsText([])).toBe('')
    expect((entries.find((one: any) => one.kind === 'lesson') as any).about).toBe(entries.find((one: any) => one.kind === 'decision')!.id)
  })
})
