// Is the reason behind a decision kept, and looked at before it is changed? Each test plays one moment of her working with it.
// Nothing here touches a real project: git, GitHub, files and the page are stand-ins.
import { describe, expect, mock, test } from 'claude-code/testing'

import { askOf, contextOf, entriesOf, replacedBy } from '../hooks/memory.js'
import { decidedLines } from '../hooks/rules'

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
  const seen = { page: [] as any[], prompts: [] as string[], ran: [] as string[][], inbox: '', isUnreadable: false, scan, files, commands: [] as string[], tools: [] as string[], agents: [] as any[] }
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
  on('turn.start', () => ({}))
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
      stdout = last === seen.scan.path ? log : ''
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
  test('the chat gets the lines themselves when Vibe Team opens, and after a switch of project', async ($, on) => {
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
  test('a project without the file: nothing is said about old decisions', async ($, on) => {
    world(on)
    await compose($)
    expect(((await open($)) as any).context.join('\n')).not.toContain('Decided before')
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

describe('Start on the Structure page sends the one thing it names', () => {
  const structure = { parts: [
    { id: 'safety', name: 'Safety', about: '', from: 0, paths: [], facts: [{ text: 'Secret keys stay on the server', is: true, note: '' }, { text: 'A limit on how often one person can ask', is: false, note: '' }] },
    { id: 'hosting', name: 'Hosting', about: '', from: 0, paths: [], facts: [{ text: 'It is open to the world', is: false, note: '' }] },
  ] }
  test('one missing thing, and only that one', async ($, on) => {
    const at = world(on, { scan: scanOf({ structure }) })
    await open($)
    await press(at, { kind: 'part', postId: 'part-safety:1' })
    expect(at.prompts.join()).toContain('A limit on how often one person can ask')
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
