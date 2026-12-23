import { describe, expect, mock, test } from 'claude-code/testing'

import { currentGoal, hasParts, keepPr, keepSteps, moveGoals, tieSteps } from '../hooks/goals'
import { derive } from '../hooks/cards'
import { forget, missingLook, noteProof, wayOf } from '../hooks/proof'
import { pointTo } from '../hooks/pointer'
import { ranResult } from '../hooks/runs'
import { outcomeOf, outcomeWords, reconcile } from '../hooks/outcome.js'

const HOME = '/Users/r/dev'
const scanOf = (project: string) => ({
  project, path: `${HOME}/${project}`, ok: true, problems: [], where: 'live', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
})
const LAYERS = { title: 'A solid base', parts: [{ name: 'Layer 1: clean up' }, { name: 'Layer 2: checks' }, { name: 'Layer 3: verify', after: [1] }] }

function world(on: any, kept: Record<string, unknown> = {}, cwd = '/tmp/elsewhere') {
  const seen = { page: [] as any[], prompts: [] as string[], ran: [] as string[], paths: null as unknown, inbox: '', whileReading: () => {}, whileAsking: () => {} }
  const clock = mock.clock(on)
  // A stand-in for the shared store that a test can write to, as another chat would.
  const store = new Map<string, unknown>(Object.entries({ project: '~/dev/shop', inboxOffset: 0, ...kept }))
  const versions = new Map<string, number>()
  on('store.get', (_: any, e: any) => ({ value: store.get(e.key), ...(e.isVersioned ? { version: versions.get(e.key) ?? 0 } : {}) }))
  on('store.set', (_: any, e: any) => {
    const version = versions.get(e.key) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    store.set(e.key, structuredClone(e.value))
    versions.set(e.key, version + 1)
    return { value: { isSet: true, version: version + 1 } }
  })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: cwd }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [] }))
  on('prompt.submit', (_: any, e: any) => { if (e.origin.kind === 'plugin') seen.prompts.push(e.text); return { text: e.text, context: e.context } })
  on('tool.call', (_: any, e: any) => ({ result: e.tool === 'Bash' ? { stdout: 'https://github.com/r/shop/pull/21\n' } : {} }))
  on('model.complete', () => { seen.whileAsking(); return { value: { isAnswered: true, text: 'Because.' } } })
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('fs.stat', (_: any, e: any) => (e.path.endsWith('inbox.jsonl') ? { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } } : { deny: 'no such file' }))
  on('fs.read', (_: any, e: any) => ({ value: seen.inbox.slice(e.offset ?? 0) }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    seen.ran.push(script ?? argv[0] ?? '')
    if (argv.at(-1) === '--paths' && seen.paths) return { value: { exitCode: 0, stdout: JSON.stringify(seen.paths), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (script === 'scan.py') seen.whileReading()
    if (script === 'publish.py') seen.page.push(JSON.parse(argv.at(-1) ?? ''))
    const stdout = script === 'scan.py' ? JSON.stringify(scanOf(argv.at(-1)?.split('/').pop() ?? '')) : script === 'projects.py' ? JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop', 'cafe'] : { ok: true }) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { clock, seen, store, shown: () => seen.page.at(-1).goals[0] }
}
const says = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } }) as Promise<any>
const open = ($: any) => says($, 'vibe coding, open the panel')
const call = ($: any, name: string, input: Record<string, unknown>) => $.tool.call({ tool: `mcp__${name}`, ...input } as any)
const goal = ($: any, input: Record<string, unknown>) => call($, 'vibe-team__goal', input)
const told = async ($: any, text: string) => (await says($, text)).context?.join() ?? ''
async function press(at: any, postId: string) {
  at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'part', postId, choice: null }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}
const steps = ($: any, input: Record<string, unknown>) => call($, 'ccd_turn__update_plan', input)
const answers = ($: any, answer: string) => $.turn.complete({ answer } as any)

describe('a big goal stays on the page until it is done', () => {
  test('its parts stand there, and a step under way marks its part', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    expect(at.shown().parts.map((part: any) => [part.status, part.after])).toEqual([['next', []], ['next', [1]], ['next', [1]]])
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }, { content: 'Part 1: split the file', status: 'pending' }] })
    await at.clock.settle()
    expect(at.shown().parts[0]).toMatchObject({ status: 'doing', steps: [{ text: 'name the colours', status: 'in_progress' }, { text: 'split the file', status: 'pending' }] })
  })
  test('a small request in between does not wipe it, and the pull request made for a part stays with it', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' } as any)
    await steps($, { advance: true })
    await steps($, { items: [{ content: 'Answer a question', status: 'in_progress' }] })
    await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' } as any)
    await at.clock.settle()
    expect(at.shown().parts.map((part: any) => part.prs)).toEqual([[21], [], []])
    expect(at.shown().parts[0]).toMatchObject({ status: 'doing', steps: [{ text: 'name the colours', status: 'completed' }] })
  })
  test('a new chat finds it, and is told', async ($, on) => {
    const kept = moveGoals([], LAYERS).goals
    const at = world(on, { 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: kept } })
    expect(await told($, 'vibe coding, open the panel')).toContain('Can start: part 1 "Layer 1: clean up"')
    expect(at.shown().title).toBe('A solid base')
  })
  test('each project keeps its own', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await call($, 'vibe-team__watch', { project: 'cafe' })
    expect(at.shown()).toBe(undefined)
    await call($, 'vibe-team__watch', { project: 'shop' })
    expect(at.shown().title).toBe('A solid base')
  })
})

describe('she does not have to remind the chat', () => {
  const LONG = 'We do three things. Layer 1: clean up. Layer 2: checks. Layer 3: verify.'
  test('with every message it knows where the goal stands and goes on', async ($, on) => {
    world(on)
    await open($)
    expect(await told($, 'hi')).toBe('')
    await goal($, LAYERS)
    await goal($, { update: [{ part: 1, status: 'done' }] })
    const line = await told($, 'fix this typo')
    expect(line).toContain('1 of 3 parts done')
    expect(line).toContain('Can start: part 2 "Layer 2: checks", part 3')
    expect(line).toContain('go on with it by yourself')
    await steps($, { items: [{ content: 'Part 2: write the list', status: 'in_progress' }] })
    expect(await told($, 'ok')).toContain('Being done: part 2 "Layer 2: checks", at "write the list"')
    await steps($, { advance: true })
    expect(await told($, 'ok')).toContain('every step done: mark the part done')
  })
  test('a chat that does not work on it is left alone, so two never do the same part', async ($, on) => {
    world(on, { 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: moveGoals([], LAYERS).goals } })
    await open($)
    expect(await told($, 'fix this typo')).toBe('')
  })
  test('an answer in parts that is not on the page brings one reminder', async ($, on) => {
    world(on)
    await open($)
    await answers($, LONG)
    expect(await told($, 'yes, start')).toContain('mcp__vibe-team__goal')
    expect(await told($, 'and?')).toBe('')
    await goal($, { title: 'Perhaps', agreed: false })
    await answers($, LONG)
    expect(await told($, 'yes')).toBe('')
  })
  test('what counts as work in parts', async () => {
    for (const text of [LONG, '第一轮：颜色。第二轮：拆文件。第三轮：规则。', 'Round one, round two and round three.']) expect(hasParts(text)).toBe(true)
    for (const text of ['Step 1, step 2, step 3: press Save.', 'Layer 1 is done. Layer 1 and layer 2 are live.', 'Three files changed.', '第一，第二，第三。']) expect(hasParts(text)).toBe(false)
  })
})

describe('several chats at once', () => {
  const other = (more: Record<string, unknown> = {}) => ({ 'chat-2': { at: Date.now(), project: 'shop', planFor: 'shop', isWorking: true, onGoal: 'shop:g1', queued: [], helpers: [{ id: 'h', name: 'Builder: cart', type: 'x', prompt: '', isDone: false }], plan: [{ text: 'Part 1: name the colours', status: 'in_progress', goal: 'shop:g1' }], ...more } })
  const bundle = { 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: moveGoals([], LAYERS).goals } }
  test('a small answer here does not hide what another chat is doing', async ($, on) => {
    const at = world(on, { ...bundle, chats: other() })
    expect(await told($, 'vibe coding, open the panel')).toContain('Another open chat took it up')
    await steps($, { items: [{ content: 'Answer a question', status: 'in_progress' }] })
    await answers($, 'Yes.')
    await at.clock.settle()
    const page = at.seen.page.at(-1)
    expect(page.isWorking).toBe(true)
    expect(page.helpers.map((one: any) => one.id)).toEqual(['h'])
    expect(page.plan.map((one: any) => one.text)).toEqual(['Answer a question', 'Part 1: name the colours'])
    expect(page.chats.map((one: any) => one.isWorking)).toEqual([false, true])
  })
  for (const [name, more] of [['for another project', { project: 'cafe', planFor: 'cafe' }], ['of a chat that closed without a word', { at: Date.now() - 60_000 }]] as const)
    test(`work ${name} is not shown here`, async ($, on) => {
      const at = world(on, { ...bundle, chats: other(more) })
      await open($)
      await at.clock.settle()
      expect(at.seen.page.at(-1)).toMatchObject({ isWorking: false, helpers: [], plan: [] })
    })
  test('she puts another project on show while this chat works: its steps stay with their own project', async ($, on) => {
    const at = world(on, bundle)
    await open($)
    await $.turn.start({ turnId: 't1' } as any)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'watch', project: 'cafe', postId: null, choice: null }) + '\n'
    await at.clock.advance(1000)
    await at.clock.settle()
    await steps($, { advance: true })
    await at.clock.settle()
    expect(at.seen.page.at(-1)).toMatchObject({ scan: { project: 'cafe' }, isWorking: false, plan: [] })
  })
  // Chat 2 opens cafe, as a chat with an older Tiny PM writes that: one mark for every project.
  const chat2Shows = (at: any, project: string) => { at.store.set('project', `~/dev/${project}`); at.store.set('writer', 'chat-2') }
  const cafeAsks = { posts: [{ id: 'post-c', role: 'coordinator', kind: 'decision', text: 'Which menu?', options: ['Short', 'Long'], advice: '', isFromRules: false }] }
  const both = () => ({ ...bundle, 'bundle:cafe': { ...bundle['bundle:shop'], ...cafeAsks } })
  const pressOn = async (at: any, shown: string, click: Record<string, unknown>) => {
    at.seen.inbox += JSON.stringify({ at: Date.now(), choice: null, shown, ...click }) + '\n'
    await at.clock.advance(1000)
    await at.clock.settle()
  }
  const chatOn = (project: string, more: Record<string, unknown> = {}) => ({ project, planFor: project, isWorking: false, onGoal: '', plan: [], main: {}, helpers: [], queued: [], at: Date.now(), ...more })
  test('another chat that opens a project does not move this one: its page, its work and its presses stay', async ($, on) => {
    const at = world(on, both())
    await open($)
    await $.turn.start({ turnId: 't1' } as any)
    await answers($, 'Ok.')
    chat2Shows(at, 'cafe')
    expect(await told($, 'go on')).not.toContain('the page shows cafe')
    await call($, 'vibe-team__post', { kind: 'report', text: 'The shop colours have names' })
    await at.clock.settle()
    expect(at.seen.page.at(-1).scan.project).toBe('shop')
    expect(JSON.stringify(at.store.get('bundle:shop'))).toContain('The shop colours have names')
    expect(JSON.stringify(at.store.get('bundle:cafe'))).not.toContain('shop colours')
    await pressOn(at, 'shop', { kind: 'part', postId: 'goal-g1:1' })
    expect(at.seen.prompts.at(-1)).toContain('Layer 1: clean up')
  })
  test('a press made on another project never reaches a chat that works on something else, and the page hears it', async ($, on) => {
    const at = world(on, both())
    await open($)
    await $.turn.start({ turnId: 't1' } as any)
    await answers($, 'Ok.')
    const before = at.seen.prompts.length
    await pressOn(at, 'cafe', { kind: 'choice', postId: 'post-c', choice: 1 })
    expect(at.seen.prompts.length).toBe(before)
    expect((at.store.get('bundle:cafe') as any).posts[0].answered).toBeUndefined()
    expect(at.store.get('refused')).toMatchObject([{ project: 'cafe', id: 'post-c' }])
  })
  for (const isFree of [false, true])
    test(`a press is passed to ${isFree ? 'a chat that is on no project yet' : 'the chat that is on its project'}`, async ($, on) => {
      const at = world(on, both())
      await open($)
      await $.turn.start({ turnId: 't1' } as any)
      await answers($, 'Ok.')
      at.store.set('chats', { ...(at.store.get('chats') as any), 'chat-2': chatOn(isFree ? 'shop' : 'cafe', { isFree }) })
      const before = at.seen.prompts.length
      await pressOn(at, 'cafe', { kind: 'choice', postId: 'post-c', choice: 1 })
      expect(at.seen.prompts.length).toBe(before)
      expect(at.store.get('passed')).toMatchObject([{ to: 'chat-2' }])
      expect(at.store.get('refused') ?? []).toEqual([])
    })
  test('a chat that is on no project yet takes up the one the press is about', async ($, on) => {
    const at = world(on, both())
    await open($)
    await pressOn(at, 'cafe', { kind: 'choice', postId: 'post-c', choice: 1 })
    expect(at.seen.prompts.at(-1)).toContain('pressed "Long"')
    expect((at.store.get('bundle:cafe') as any).posts[0].answered).toBe('Long')
  })
  test('a press on a project that cannot be read is said, not dropped', async ($, on) => {
    const at = world(on, bundle)
    at.seen.whileReading = () => { throw new Error('no') }
    await open($)
    await pressOn(at, 'shop', { kind: 'part', postId: 'goal-g1:1' })
    expect(at.seen.prompts.at(-1)).toContain('could not be read')
    expect(at.store.get('refused')).toMatchObject([{ project: 'shop', id: 'goal-g1:1' }])
  })
  test('only looking at the page of another project moves no chat to it', async ($, on) => {
    const at = world(on, both())
    await open($)
    await pressOn(at, 'cafe', { kind: 'read', postId: null })
    expect(at.seen.page.at(-1).scan.project).toBe('shop')
    expect(at.store.get('project')).toBe('~/dev/shop')
  })
  test('how it works is said the first time only, and the way to the page once for a moment that matters', async ($, on) => {
    const at = world(on, bundle)
    expect(await told($, 'vibe coding, open the panel')).toContain('It is the first time she opens Tiny PM')
    expect(at.store.get('met')).toBeDefined()
    const ask = async (text: string) => String(((await call($, 'vibe-team__post', { kind: 'decision', text, options: ['A', 'B'] })) as any).result)
    expect(await ask('Which logo?')).toContain('http://localhost:8770/?project=shop#now')
    expect(await ask('Which menu?')).not.toContain('localhost')
  })
  test('the way to the page is said again after half an hour, and each kind of moment counts alone', () => {
    const said = new Map()
    const at = (moment: any, minute: number) => pointTo(said, moment, 'http://x/?project=shop', minute * 60_000)
    expect(at('decision', 0)).toContain('(http://x/?project=shop#now)')
    expect([at('decision', 29), at('goal', 29) !== '', at('decision', 30) !== '']).toEqual(['', true, true])
  })
  test('what a chat with an older Tiny PM saves is seen once, and does not make the chats read again and again', async ($, on) => {
    const at = world(on, bundle)
    await open($)
    chat2Shows(at, 'shop')
    await says($, 'go on')
    await at.clock.settle()
    const stamp = at.store.get('writer')
    expect(String(stamp)).toContain('stamp:')
    const reads = at.seen.ran.filter(one => one === 'scan.py').length
    await says($, 'and on')
    await at.clock.settle()
    expect(at.store.get('writer')).toBe(stamp)
    expect(at.seen.ran.filter(one => one === 'scan.py').length).toBe(reads)
  })
  // This chat works on shop, its list is finished, and cafe (with a goal of its own) is put on show.
  const awayFromShop = async ($: any, on: any) => {
    const at = world(on, { ...bundle, 'bundle:cafe': bundle['bundle:shop'] })
    await open($)
    await $.turn.start({ turnId: 't1' } as any)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'completed' }] })
    at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'watch', project: 'cafe', postId: null, choice: null }) + '\n'
    await at.clock.advance(1000)
    await at.clock.settle()
    const kept = (project: string) => at.store.get(`bundle:${project}`) as any
    const before = JSON.stringify(kept('cafe').goals)
    return { at, kept, isCafeUntouched: () => JSON.stringify(kept('cafe').goals) === before && !JSON.stringify(kept('cafe')).includes('shop colours') }
  }
  test('all a chat reports is saved with its own project, not with the one on show', async ($, on) => {
    const { at, kept, isCafeUntouched } = await awayFromShop($, on)
    const answer = await goal($, { update: [{ part: 1, status: 'done' }] })
    expect(String((answer as any).result)).toContain('Kept with shop')
    await call($, 'vibe-team__post', { kind: 'report', text: 'The shop colours have names' })
    await call($, 'vibe-team__post', { kind: 'decision', text: 'Are the shop colours right?', options: ['Yes', 'No'] })
    await call($, 'vibe-team__post', { answers: { match: 'are the shop colours', choice: 'Yes' } })
    await call($, 'vibe-team__test_report', { target: 'shop colours', testers: [], failures: [], traces: [] })
    await at.clock.settle()
    expect(kept('shop').goals[0].parts[0].status).toBe('done')
    expect(kept('shop').posts.map((one: any) => [one.text, one.answered])).toEqual([['The shop colours have names', undefined], ['Are the shop colours right?', 'Yes']])
    expect(kept('shop').tests.target).toBe('shop colours')
    expect(isCafeUntouched()).toBe(true)
    expect(JSON.stringify(at.seen.page.at(-1))).not.toContain('shop colours')
  })
  test('a question at the end of a turn is kept and closed with the project it is about', async ($, on) => {
    const { at, kept, isCafeUntouched } = await awayFromShop($, on)
    await call($, 'ccd_turn__wrap_up', { ask: 'Merge the shop colours?', actions: [{ label: 'Merge' }], recap: 'Done.', tool_use_id: 'w1' })
    await answers($, 'The whole answer about the shop colours.')
    await at.clock.settle()
    expect(kept('shop').posts.at(-1)).toMatchObject({ text: 'Merge the shop colours?', full: 'The whole answer about the shop colours.' })
    await says($, 'merge')
    await at.clock.settle()
    expect(kept('shop').posts.at(-1).answered).toBe('Merge')
    expect(isCafeUntouched()).toBe(true)
  })
  test('a chat with a finished list is not moved to the project on show, and is told', async ($, on) => {
    const { at, kept, isCafeUntouched } = await awayFromShop($, on)
    expect(await told($, 'now do part 2')).toContain('the page shows cafe, and you are working on shop')
    await $.turn.start({ turnId: 't2' } as any)
    await steps($, { items: [{ content: 'Part 2: check the shop colours', status: 'in_progress' }] })
    await at.clock.settle()
    expect(at.seen.page.at(-1)).toMatchObject({ scan: { project: 'cafe' }, isWorking: false, plan: [] })
    expect(kept('shop').goals[0].parts[1].status).toBe('doing')
    expect(isCafeUntouched()).toBe(true)
  })
  // Chat 2 finishes part 1 and asks something, as it would write that to the store.
  let mark = 'writer'
  const chat2Saves = (at: any) => {
    const held = at.store.get('bundle:shop') as any
    at.store.set('bundle:shop', { ...held, posts: [...held.posts, { id: 'ask-2', role: 'coordinator', kind: 'decision', text: 'Which logo?', options: ['A', 'B'], advice: '', isFromRules: false }], goals: moveGoals(held.goals, { update: [{ part: 1, status: 'done' }] }).goals })
    at.store.set(mark, 'chat-2')
  }
  const slow: Record<string, ($: any, on: any, at: any) => Promise<void>> = {
    'reads the project': async ($, _, at) => {
      at.seen.whileReading = () => { at.seen.whileReading = () => {}; chat2Saves(at) }
      await $.tool.call({ tool: 'Bash', command: 'git commit -m x' } as any)
    },
    'says which project it works on, already on show': async ($, _, at) => {
      chat2Saves(at)
      await call($, 'vibe-team__watch', { project: 'shop' })
    },
    'opens a pull request': async ($, _, at) => {
      chat2Saves(at)
      await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' } as any)
    },
    'explains something': async ($, _, at) => {
      at.seen.whileAsking = () => chat2Saves(at)
      await call($, 'vibe-team__post', { kind: 'note', text: 'Name the colours once', tool_use_id: 'n' })
      at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'explain', postId: at.seen.page.at(-1).posts.find((post: any) => post.text === 'Name the colours once').id, choice: null }) + '\n'
    },
  }
  for (const [name, act, by] of Object.entries(slow).flatMap(([name, act]) => [[name, act, 'writer'], [name, act, 'writer:shop']] as const))
    test(`what another chat saves while this one ${name} is not written over (${by})`, async ($, on) => {
      mark = by
      const at = world(on, bundle)
      await open($)
      await at.clock.settle()
      await act($, on, at)
      for (let second = 0; second < 3; second += 1) {
        await at.clock.advance(1000)
        await at.clock.settle()
      }
      for (const now of [at.store.get('bundle:shop') as any, at.seen.page.at(-1)]) {
        expect(now.goals[0].parts[0].status).toBe('done')
        expect(now.posts.map((post: any) => post.id)).toContain('ask-2')
      }
    })
  test('what another chat saves to a project while this one switches to it stays', async ($, on) => {
    const at = world(on, { project: '~/dev/cafe', ...bundle })
    await open($)
    await at.clock.settle()
    at.seen.whileReading = () => { at.seen.whileReading = () => {}; chat2Saves(at) }
    await call($, 'vibe-team__watch', { project: 'shop' })
    await at.clock.settle()
    const now = at.store.get('bundle:shop') as any
    expect(now.goals[0].parts[0].status).toBe('done')
    expect(now.posts.map((post: any) => post.id)).toContain('ask-2')
  })
  test('an explanation does not land on a card of the project another chat put on show meanwhile', async ($, on) => {
    const at = world(on, bundle)
    await open($)
    await call($, 'vibe-team__post', { kind: 'note', text: 'Name the colours once', tool_use_id: 'n' })
    const note = at.seen.page.at(-1).posts.find((post: any) => post.text === 'Name the colours once')
    at.seen.whileAsking = () => {
      at.store.set('bundle:cafe', { ...(at.store.get('bundle:shop') as object), posts: [{ ...(at.store.get('bundle:shop') as any).posts.find((post: any) => post.id === note.id), explainPending: false }] })
      at.store.set('project', '~/dev/cafe')
      at.store.set('writer', 'chat-2')
    }
    at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'explain', postId: note.id, choice: null }) + '\n'
    for (let second = 0; second < 3; second += 1) {
      await at.clock.advance(1000)
      await at.clock.settle()
    }
    expect(JSON.stringify(at.store.get('bundle:cafe'))).not.toContain('Because.')
  })
  for (const id of ['chat-0', 'chat-2'])
    test(`a chat that comes back after the laptop slept is on the page again (${id})`, async ($, on) => {
      const at = world(on, bundle)
      await open($)
      await at.clock.advance(10_000)
      await at.clock.settle()
      at.store.set('chats', { ...(at.store.get('chats') as object), [id]: other()['chat-2'] })
      await at.clock.advance(10_000)
      await at.clock.settle()
      expect(at.seen.page.at(-1).isWorking).toBe(true)
    })
  test('two switches at once: one goes through, the other is refused', async ($, on) => {
    const at = world(on, bundle)
    await open($)
    const answers = await Promise.all(['cafe', 'blog'].map(project => call($, 'vibe-team__watch', { project })))
    expect(answers.filter((one: any) => JSON.stringify(one).includes('another switch is still under way'))).toHaveLength(1)
    await at.clock.settle()
    expect(at.store.get('project')).not.toBe('~/dev/shop')
  })
  test('a new list after a switch is not taken for work on the project on show, until the chat moves', async ($, on) => {
    const at = world(on, bundle)
    await open($)
    await $.turn.start({ turnId: 't1' } as any)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'watch', project: 'cafe', postId: null, choice: null }) + '\n'
    await at.clock.advance(1000)
    await at.clock.settle()
    expect(await told($, 'go on')).toContain('the page shows cafe, and you are working on shop')
    expect(await told($, 'go on')).not.toContain('the page shows')
    await $.turn.start({ turnId: 't2' } as any)
    await steps($, { items: [{ content: 'Part 1: name the spacing', status: 'in_progress' }] })
    await at.clock.settle()
    expect(at.seen.page.at(-1).plan).toEqual([])
    await call($, 'vibe-team__watch', { project: 'cafe' })
    await at.clock.settle()
    // It moved, but its list is still the old one.
    expect(at.seen.page.at(-1)).toMatchObject({ isWorking: true, plan: [] })
    await steps($, { items: [{ content: 'Draw the menu', status: 'in_progress' }] })
    await at.clock.settle()
    expect(at.seen.page.at(-1).plan.map((one: any) => one.text)).toEqual(['Draw the menu'])
  })
  test('parts that wait for each other are refused', async () => {
    expect(moveGoals([], { title: 'Loop', parts: [{ name: 'One', after: [2] }, { name: 'Two', after: [1] }] }).why).toContain('wait for itself')
    expect(moveGoals([], LAYERS).why).toBe(undefined)
  })
})

describe('one press starts it', () => {
  test('the next part of a goal', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    // Her page can be older than the plan: a part that waits for another one is not started.
    await press(at, 'goal-g1:2')
    expect(at.seen.prompts.join()).toBe('')
    await goal($, { update: [{ part: 1, status: 'done' }] })
    await press(at, 'goal-g1:2')
    expect(at.seen.prompts.join()).toContain('start part 2, "Layer 2: checks", of "A solid base"')
  })
  test('Verify, on a goal whose parts are all done', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, { title: 'Put the shop online', parts: [{ name: 'Build' }], done_when: ['The page opens'] })
    await goal($, { update: [{ part: 1, status: 'done' }] })
    await press(at, 'goal-g1:check')
    expect(at.seen.prompts.join()).toContain('Open it as a visitor')
    expect(at.seen.prompts.join()).toContain('The page opens')
  })
  test('an idea with parts: that is her yes', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, { ...LAYERS, agreed: false })
    expect(at.shown().isAgreed).toBe(false)
    await press(at, 'goal-g1:1')
    expect(at.shown().isAgreed).toBe(true)
  })
  test('an idea without parts: it is said back first', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, { title: 'Let friends join', agreed: false })
    await press(at, 'goal-g1:0')
    expect(at.seen.prompts.join()).toContain('Say it back')
    expect(at.shown().isAgreed).toBe(false)
  })
})

describe('two goals at once', () => {
  const TWO = { title: 'Open the cafe', parts: [{ name: 'Find a room' }, { name: 'Paint it' }] }
  const look = (at: any, id: string) => at.seen.page.at(-1).goals.find((one: any) => one.id === id)
  const of = (at: any, id: string) => look(at, id).parts.map((part: any) => [part.status, part.steps.map((step: any) => step.text), part.prs])
  async function first($: any, on: any) {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await goal($, { update: [{ part: 1, status: 'done' }] })
    await steps($, { items: [{ content: 'Part 2: a2', status: 'in_progress' }] })
    await answers($, 'ok')
    return at
  }
  test('writing down a second one does not take the chat off the first', async ($, on) => {
    const at = await first($, on)
    await goal($, TWO)
    await steps($, { items: [{ content: 'Part 2: a2 again', status: 'in_progress' }] })
    await at.clock.settle()
    expect(of(at, 'g1')[1][1]).toEqual(['a2 again'])
    expect(of(at, 'g2').flatMap((part: any) => part[1])).toEqual([])
    expect(await told($, 'ok')).toContain('"A solid base"')
  })
  test('after Start on the second, its steps and pull request are its own, and a done part stays done', async ($, on) => {
    const at = await first($, on)
    await goal($, TWO)
    await answers($, 'ok')
    await press(at, 'goal-g2:1')
    expect(at.seen.prompts.join()).toContain('(goal "g2", part 1 "doing")')
    await goal($, { goal: 'g2', update: [{ part: 1, status: 'doing' }] })
    await steps($, { items: [{ content: 'Part 1: build b1', status: 'in_progress' }] })
    await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' } as any)
    await at.clock.settle()
    expect(of(at, 'g1')).toEqual([['done', [], []], ['doing', ['a2'], []], ['next', [], []]])
    expect(of(at, 'g2')).toEqual([['doing', ['build b1'], [21]], ['next', [], []]])
    expect(await told($, 'ok')).toContain('"Open the cafe"')
  })
  test('the last step of a finished goal does not move into another, and the chat is not sent to it', async ($, on) => {
    const at = await first($, on)
    await goal($, TWO)
    await goal($, { goal: 'g1', update: [{ part: 2, status: 'done' }, { part: 3, status: 'done' }] })
    await steps($, { advance: true })
    await at.clock.settle()
    expect(of(at, 'g2')).toEqual([['next', [], []], ['next', [], []]])
    // Built is not reached: it is told what this goal still needs, and nothing about the other one.
    expect(await told($, 'ok')).toContain('send done_when')
    expect(await told($, 'ok')).not.toContain('g2')
  })
  test('old steps do not reach the goal of another project', async ($, on) => {
    const at = world(on, { 'bundle:cafe': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: moveGoals([], TWO).goals } })
    await open($)
    await goal($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: a1', status: 'in_progress' }, { content: 'Part 2: a2', status: 'pending' }] })
    await call($, 'vibe-team__watch', { project: 'cafe' })
    await steps($, { advance: true })
    await at.clock.settle()
    expect(of(at, 'g1')).toEqual([['next', [], []], ['next', [], []]])
    expect(await told($, 'ok')).toBe('')
  })
  test('a step that came before her yes was written down finds its part', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, { ...LAYERS, agreed: false })
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    await at.clock.settle()
    expect(at.shown().parts[0].status).toBe('next')
    await goal($, { title: LAYERS.title, agreed: true })
    expect(at.shown().parts[0]).toMatchObject({ status: 'doing', steps: [{ text: 'name the colours' }] })
  })
  test('the open step of a dropped goal does not move into the next new one', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: old work', status: 'in_progress' }] })
    await goal($, { drop: true })
    await goal($, TWO)
    await steps($, { advance: true })
    await at.clock.settle()
    expect(at.seen.page.at(-1).goals.map((one: any) => one.id)).toEqual(['g2'])
    expect(of(at, 'g2')).toEqual([['next', [], []], ['next', [], []]])
  })
  test('a part added in front takes no step from the one that is being done', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: a1', status: 'in_progress' }, { content: 'Part 1: a2', status: 'pending' }] })
    await goal($, { title: LAYERS.title, parts: [{ name: 'Before all' }, ...LAYERS.parts] })
    await steps($, { advance: true })
    await at.clock.settle()
    expect(of(at, 'g1').slice(0, 2)).toEqual([['next', [], []], ['doing', ['a1', 'a2'], []]])
  })
  test('a part that is under way can be put back and taken off, and the chat hears that the numbers moved', async ($, on) => {
    const at = world(on)
    await open($)
    await goal($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: a1', status: 'in_progress' }] })
    const refused = await goal($, { title: LAYERS.title, parts: LAYERS.parts.slice(1, 2) })
    expect(JSON.stringify(refused)).toContain('is being done and is not in the new list')
    await goal($, { update: [{ part: 1, status: 'next' }] })
    expect(JSON.stringify(await goal($, { title: LAYERS.title, parts: LAYERS.parts.slice(1, 2) }))).toContain('The numbers of the parts changed')
    await steps($, { advance: true })
    await at.clock.settle()
    expect(of(at, 'g1')).toEqual([['next', [], []]])
  })
  test('goals kept by a version that did not count them: a dropped id is not given again', async ($, on) => {
    const at = world(on, { 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: moveGoals([], LAYERS).goals } })
    await open($)
    await goal($, { goal: 'g1', drop: true })
    await goal($, TWO)
    expect(at.seen.page.at(-1).goals.map((one: any) => one.id)).toEqual(['g2'])
  })
  test('a list sent again keeps what is done with its own goal', async () => {
    const before = [{ text: 'Part 1: x', status: 'completed' as const, goal: 'shop:g1' }]
    expect(tieSteps([{ text: 'Part 1: x', status: 'completed' }, { text: 'Part 1: y', status: 'in_progress' }, { text: 'Tidy', status: 'pending' }], before, 'shop:g2').map(step => step.goal)).toEqual(['shop:g1', 'shop:g2', undefined])
  })
})

describe('changing goals', () => {
  const was = moveGoals([], LAYERS).goals ?? []
  test('one part is marked, the others stay', async () => {
    expect(moveGoals(was, { update: [{ part: 1, status: 'done' }] }).goal?.parts.map(part => part.status)).toEqual(['done', 'next', 'next'])
    expect(moveGoals(was, { update: [{ part: 9, status: 'done' }] }).goals).toBe(undefined)
    expect(moveGoals([], { update: [{ part: 1 }] }).why).toContain('no goal')
    expect(moveGoals([], { title: 'Big' }).why).toContain('needs its parts')
  })
  test('a second goal stands beside the first, and an idea never takes the steps', async () => {
    const both = moveGoals(was, { title: 'Other', agreed: false }).goals ?? []
    expect(both.map(one => [one.id, one.title])).toEqual([['g2', 'Other'], ['g1', 'A solid base']])
    expect(currentGoal(both)?.id).toBe('g1')
    expect(moveGoals(both, { goal: 'g2', drop: true }).goals?.length).toBe(1)
  })
  test('sent again with the same title, it keeps what was done', async () => {
    const done = moveGoals(was, { update: [{ part: 1, status: 'done' }] }).goals ?? []
    expect(moveGoals(done, LAYERS).goal?.parts[0]?.status).toBe('done')
  })
  test('a clearer name keeps what was done, and a new part does not take it over', async () => {
    const done = moveGoals(was, { update: [{ part: 1, status: 'done' }] }).goals ?? []
    expect(moveGoals(done, { update: [{ part: 1, name: 'Clean up the old code' }] }).goal?.parts[0]).toMatchObject({ name: 'Clean up the old code', status: 'done' })
    expect(moveGoals(done, { title: LAYERS.title, parts: [{ name: 'Before all' }, ...LAYERS.parts] }).goal?.parts.map(part => part.status)).toEqual(['next', 'done', 'next', 'next'])
  })
  test('other work in the place of a finished part is not finished, and no progress is lost without a word', async () => {
    const done = moveGoals(was, { update: [{ part: 1, status: 'done' }] }).goals ?? []
    const other = { title: LAYERS.title, parts: [{ name: 'Something else' }, ...LAYERS.parts.slice(1)] }
    expect(moveGoals(done, other).goals).toBe(undefined)
    expect(moveGoals(done, other).why).toContain('"Layer 1: clean up" is done and is not in the new list')
    // The same label is not the same work either.
    for (const parts of [[{ name: 'Layer 1: take payments' }, ...LAYERS.parts.slice(1)], [{ name: 'Layer 1: new first' }, { name: 'Layer 2: clean up' }, { name: 'Layer 3: checks' }]])
      expect(moveGoals(done, { title: LAYERS.title, parts }).goals).toBe(undefined)
    expect(moveGoals(was, other).goal?.parts.map(part => part.status)).toEqual(['next', 'next', 'next'])
  })
  test('steps and pull requests go to their own part only', async () => {
    const steps = [{ text: 'Part 2: x', status: 'in_progress' as const, goal: 'shop:g1' }]
    expect(keepSteps(was, steps, 'shop')[0]?.parts.map(part => part.status)).toEqual(['next', 'doing', 'next'])
    expect(keepPr(was, steps, 'shop', 5)[0]?.parts.map(part => part.prs)).toEqual([[], [5], []])
    expect(keepPr(was, [{ text: 'Something else', status: 'in_progress' }], 'shop', 5)).toEqual(was)
  })
})

describe('a goal is reached when its results were seen, not when something was deployed', () => {
  const SITE = { title: 'Put the pottery class website online', parts: [{ name: 'Build the page' }, { name: 'Publish it' }], done_when: ['The page lists three dates, each with a price', 'Other people can open the link'] }
  const LINK = 'https://pottery.vercel.app'
  const VERIFIED = { summary: 'The pottery class website is online.', link: LINK, checks: [{ result: 1, passed: true, how: 'Opened the page: it lists March 7, 14 and 21, each with a price.' }, { result: 2, passed: true, how: 'Opened the public link without signing in and saw the page.' }] }
  const DONE = [{ part: 1, status: 'done' }, { part: 2, status: 'done' }]
  const look = ($: any, url = LINK) => $.tool.call({ tool: 'mcp__Claude_Browser__navigate', url } as any)
  const deploys = ($: any) => $.tool.call({ tool: 'Bash', command: 'vercel deploy --prod --yes' } as any)
  const begins = async ($: any, on: any) => {
    const at = world(on)
    await open($)
    await $.tool.call({ tool: 'Write', file_path: `${HOME}/shop/index.html`, content: 'x' } as any)
    await goal($, SITE)
    return at
  }

  test('with every part done and the site deployed it is still not complete', async ($, on) => {
    const at = await begins($, on)
    await deploys($)
    const said = await goal($, { update: DONE })
    expect(said.result).toContain('Not complete yet')
    expect(at.shown().verified).toBe(undefined)
  })
  test('a check without a look at the result is refused, and so is one that only names the deployment', async ($, on) => {
    const at = await begins($, on)
    await deploys($)
    expect((await goal($, { update: DONE, verified: VERIFIED })).result).toContain(`Open ${LINK}`)
    // It answers: that is all this shows.
    await $.tool.call({ tool: 'Bash', command: `curl -s -o /dev/null -w "%{http_code}" ${LINK}` } as any)
    expect((await goal($, { verified: VERIFIED })).result).toContain('Not verified')
    await look($)
    const only = { ...VERIFIED, checks: [VERIFIED.checks[0], { result: 2, passed: true, how: 'Deployed to production, returns HTTP 200.' }] }
    expect((await goal($, { verified: only })).result).toContain('is not proof')
    expect((await goal($, { verified: { ...VERIFIED, checks: [VERIFIED.checks[0]] } })).result).toContain('nothing says what was seen for 2')
    // The parts it sent with the refused check are kept.
    expect(at.shown().parts.map((part: any) => part.status)).toEqual(['done', 'done'])
    expect(at.shown().verified).toBe(undefined)
  })
  test('seen after the last change it is complete, and the chat is told to say what the page says', async ($, on) => {
    const at = await begins($, on)
    await deploys($)
    await look($)
    const said = (await goal($, { update: DONE, verified: VERIFIED })).result
    for (const part of ['what was accomplished', 'how you checked it', LINK, 'nothing', 'change something later']) expect(said).toContain(part)
    expect(at.shown().verified).toMatchObject({ link: LINK, sha: 'abc1234' })
    expect(at.shown().doneWhen[0]).toMatchObject({ result: 'passed', by: 'agent' })
    expect(at.seen.page.at(-1).publishes).toMatchObject({ how: 'vercel --prod' })
  })
  test('a push does not become the way to publish when a command is known: it can be a backup', async ($, on) => {
    const at = await begins($, on)
    await deploys($)
    await $.tool.call({ tool: 'Bash', command: 'git push origin main' } as any)
    await look($)
    await goal($, { update: DONE, verified: VERIFIED })
    expect(at.seen.page.at(-1).publishes).toMatchObject({ how: 'vercel --prod' })
  })
  // A command-line tool, a script or a desktop app has no address to open: only a command that runs it shows the result.
  const accepts = (command: string, link = '', extra: Record<string, unknown> = {}) => {
    forget()
    noteProof({ tool: 'Edit', file_path: '/p/src/report.py' }, {}, 1000)
    if (command !== '') noteProof({ tool: 'Bash', command, ...extra }, {}, 2000)
    const is = missingLook(link) === ''
    forget()
    return is
  }
  test('without a link, a command that does not run the result shows nothing', () => {
    const idle = [
      '', 'npm run build', 'npm test', 'npm run lint', 'npm run ci', 'npm run e2e', 'npm run type-check', 'npm run app:build', 'npm run --silent build', 'npm install', 'pnpm add react', 'yarn', 'yarn test', 'bun test', 'npm start &', 'npx tsc --noEmit', 'cd app && npm run build', 'pnpm build', 'make', 'swift build', 'cargo test', './gradlew build', 'node_modules/.bin/vitest run',
      'grep -n total src/report.py', 'sed -n 1,20p report.py', 'sleep 1', 'date', 'ls', 'cat report.py | wc -l', 'chmod +x ./report.sh', 'which python3', 'open report.html',
      'python3 -m py_compile report.py', 'python3 -m pytest -q', 'python3 tests/test_report.py', 'python3 --version', 'python3 -c "print(1)"', 'node --check cli.js', 'node --test', 'bash -n report.sh', 'python3 -m http.server 8000',
      'echo "then run; python3 report.py"', "cat > run.sh <<'EOF'\npython3 report.py\nEOF", 'curl -I http://localhost:3000', 'curl -s -o /dev/null http://localhost:3000', 'python3 report.py &', 'python3 server.py & sleep 2; echo started', 'npx playwright install', '# python3 report.py',
      'python3 report.py --help', './report.sh --help', 'node cli.js -h', 'go run . --help', 'true || python3 report.py', './scripts/run_tests.sh', 'python3 manage.py test', "bash -lc 'npm run build'",
      '/bin/ls', '/bin/cat report.py', '/bin/sleep 1', 'python3 report.py > /dev/null 2>&1', 'python3 report.py &>/dev/null', 'curl -LO https://nodejs.org/dist/x.tgz', 'bash build.sh', 'make all', 'docker build .', 'java -version',
    ]
    expect(idle.filter(command => accepts(command))).toEqual([])
    expect(accepts('python3 server.py', '', { run_in_background: true })).toBe(false)
  })
  test('without a link, running the result shows it', () => {
    const runs = [
      'python3 report.py --month 2026-11', 'cd ~/dev/shop && python3 -u report.py', 'MONTH=11 python3 "my report.py" | head -5', '.venv/bin/python report.py', 'uv run report.py', 'python3 -m report --month 11', 'timeout 20 node cli.js add milk',
      './report.sh', 'bash scripts/report.sh 2>&1', 'npx tsx src/cli.ts', 'npm run report', 'go run . --month 11', 'cargo run -- list', 'swift run', 'java -jar report.jar', 'npm run build && node dist/index.js', 'for m in 10 11; do python3 report.py $m; done', 'curl -s http://localhost:3000/',
      'npm start', 'npm run start', 'npm run dev', 'python3 start.py', './start.sh', 'python3 build_report.py', 'python3 format_report.py', 'python3 publish_report.py', 'python3 check.py', 'python3 clean.py',
      'pnpm report', 'yarn report', 'bun cli.ts', 'npx --yes tsx a.ts', 'npm --prefix app run report', 'pnpm --filter app run report', 'uv run --with pandas report.py', 'make run', 'docker run --rm report', 'java -cp out Report', 'swift report.swift', 'cargo r',
      '(python3 report.py)', 'out=$(python3 report.py); echo "$out"', 'echo "Total: $(python3 report.py)"', 'python3 report.py &> out.txt; cat out.txt', 'bash -e report.sh', 'if python3 report.py; then echo ok; fi', 'timeout -k 5 10 python3 report.py',
      'python3 report.py || true', 'python3 report.py 2>/dev/null', 'python3 report.py && curl -I http://localhost:3000', 'python3 -W ignore report.py',
      'python3 predict.py', 'python3 server.py & sleep 2; curl -s localhost:8000', 'npx playwright screenshot http://localhost:3000 page.png', 'python3 report.py 2>&1 | tail -3',
    ]
    expect(runs.filter(command => !accepts(command))).toEqual([])
  })
  test('it holds for commands that the rule was not written from', () => {
    const runs = ['npm run -s report','node -r dotenv/config cli.js','yarn --cwd app report','./bin/mytool list','~/dev/shop/report.sh','cd app; ./report','python3.12 report.py | grep Total','set -e; python3 report.py','PYTHONPATH=src python3 -m shop.cli total','deno run --allow-net main.ts','ruby report.rb','poetry run python report.py','pipenv run python report.py','time ./report.sh','.build/debug/MyTool --month 11','target/release/report','npm start -- --month 11','sleep 1 && python3 report.py','python3 report.py < input.txt','cat data.csv | python3 report.py','timeout -s KILL 5 ./report.sh','docker compose run app','php artisan report','python3 report.py --title "Q3; draft & final"','npm exec tsx a.ts','bun run report','python3 src/latest_prices.py','node contest.js','python3 manage.py report','python3 report.py -h 20']
    const idle = ['','python3','node','python3 -m unittest discover tests','git status','git commit -m "run python3 report.py"','git commit -m "$(cat <<\'EOF\'\npython3 report.py\nEOF\n)"','rg "python3 report.py"','npm ci','npx vitest','npx eslint .','npx tsc','bunx playwright install','xcodebuild -scheme App','swift test','go build ./...','go test ./...','cargo build --release','cargo check','pytest','.venv/bin/pytest','.venv/bin/pip install x','python3 -m pip install x','black report.py','head report.py','tail -5 out.txt','find . -name "*.py"','echo done','echo "$(date)"','touch report.py','./gradlew test','make test','make clean','python3 - <<EOF\nprint(1)\nEOF','python3 -c "import report"','npm view react','pnpm i','yarn install','brew install jq','vercel dev','node --version','wc -l report.py','sh -c "ls"','nohup ./server.sh &','diff a b','jq . package.json','npm run test:unit','kill 123','docker ps','docker build -t report .','cp a b && ls','source .venv/bin/activate','. .venv/bin/activate','python3 tests/e2e.py']
    expect(runs.filter(command => !ranResult(command))).toEqual([])
    expect(idle.filter(command => ranResult(command))).toEqual([])
  })
  test('a test or a build started through pnpm or yarn is still a test or a build', () => {
    const idle = ['pnpm vitest run', 'yarn jest', 'yarn eslint .', 'pnpm next build', 'yarn vite build', 'pnpm playwright test', 'yarn cypress run', 'bun vitest', 'pnpm tsc --noEmit', 'pnpm --filter app vitest run']
    expect(idle.filter(command => ranResult(command))).toEqual([])
    expect(['pnpm playwright screenshot http://localhost:3000 a.png', 'pnpm report', 'yarn report'].every(command => ranResult(command))).toBe(true)
  })
  test('both refusals say which commands count', () => {
    forget()
    noteProof({ tool: 'Edit', file_path: '/p/report.py' }, {}, 1000)
    expect(missingLook('')).toContain('python3 report.py')
    noteProof({ tool: 'Bash', command: 'python3 report.py' }, {}, 2000)
    noteProof({ tool: 'Edit', file_path: '/p/report.py' }, {}, 3000)
    expect(missingLook('')).toContain('python3 report.py')
    forget()
  })
  test('with a link, only opening the link shows it, as before', () => {
    expect(accepts('python3 report.py', LINK)).toBe(false)
    expect(accepts('npm run build', LINK)).toBe(false)
    expect(accepts(`curl -s ${LINK}`, LINK)).toBe(true)
    expect(accepts(`curl -sI ${LINK}`, LINK)).toBe(false)
  })
  test('a goal without a link is not complete after a build only; it is after a run, or when the owner saw it', async ($, on) => {
    const at = world(on)
    await open($)
    await $.tool.call({ tool: 'Write', file_path: `${HOME}/shop/report.py`, content: 'x' } as any)
    await goal($, { title: 'Report the monthly total', parts: [{ name: 'Write the report' }], done_when: ['The report prints the total for November'] })
    const seen = (by?: string) => ({ summary: 'The report prints the monthly total.', see: 'python3 report.py', checks: [{ result: 1, passed: true, how: 'The report shows the total for November.', ...(by ? { by } : {}) }] })
    await $.tool.call({ tool: 'Bash', command: 'npm run build' } as any)
    const said = (await goal($, { update: [{ part: 1, status: 'done' }], verified: seen() })).result
    expect(said).toContain('Not verified')
    expect(said).toContain('ask the owner')
    expect(said).toContain('python3 report.py')
    expect(at.shown().verified).toBe(undefined)
    expect((await goal($, { verified: seen('you') })).result).not.toContain('Not verified')
    expect(at.shown().doneWhen[0]).toMatchObject({ result: 'passed', by: 'you' })
  })
  test('the address that is kept is the one that stays, not the one of a single deployment', () => {
    expect(noteProof({ tool: 'Bash', command: 'vercel --prod' }, { value: 'https://clay-eb8d221-sample.vercel.app Production: https://clay.vercel.app https://clay-eb8d221-sample.vercel.app' } as any)).toMatchObject({ link: 'https://clay.vercel.app' })
  })
  test('publishing is told by its kind, however it is typed, and never the command itself', () => {
    expect(['npx vercel@latest deploy --prod --token abc', 'vercel --prod', 'cd shop && npx vercel --prod --yes', 'git push -u origin main', 'git -C shop push'].map(wayOf)).toEqual(['vercel --prod', 'vercel --prod', 'vercel --prod', 'git push', 'git push'])
    expect(['vercel --help', 'vercel deploy --prod --help', 'vercel ls --prod', 'vercel', 'git status', 'npm run build'].map(wayOf)).toEqual(['', '', '', '', '', ''])
  })
  test('a look from before the last change does not count', async ($, on) => {
    const at = await begins($, on)
    await look($)
    await at.clock.advance(1000)
    await $.tool.call({ tool: 'Edit', file_path: `${HOME}/shop/index.html`, old_string: 'x', new_string: 'y' } as any)
    expect((await goal($, { update: DONE, verified: VERIFIED })).result).toContain('again: something changed')
  })
  test('a result that failed keeps it open, and asking for more opens it again', async ($, on) => {
    const at = await begins($, on)
    await look($)
    const failed = { ...VERIFIED, checks: [{ ...VERIFIED.checks[0], passed: false, how: 'Opened the page: the third date has no price.' }, VERIFIED.checks[1]] }
    expect((await goal($, { update: DONE, verified: failed })).result).toContain('did not pass')
    expect(at.shown().doneWhen[0].result).toBe('failed')
    await goal($, { verified: VERIFIED })
    expect(at.shown().verified).toBeTruthy()
    await goal($, { goal: 'g1', update: [{ part: 1, status: 'doing' }] })
    expect(at.shown().verified).toBe(undefined)
  })
  test('an agreed result is not taken off without her yes', async ($, on) => {
    const at = await begins($, on)
    expect((await goal($, { done_when: ['A page exists'] })).result).toContain('Nothing changed')
    expect(at.shown().doneWhen).toHaveLength(2)
    await goal($, { done_when: [SITE.done_when[0]], agreed: true })
    expect(at.shown().doneWhen).toHaveLength(1)
  })
  test('what she saw herself needs no look of the chat', async ($, on) => {
    const at = await begins($, on)
    await deploys($)
    await goal($, { update: DONE, verified: { ...VERIFIED, checks: VERIFIED.checks.map(one => ({ ...one, by: 'you' })) } })
    expect(at.shown().doneWhen[0].by).toBe('you')
  })
  test('a goal from before there were results ends with its last part, as it did', () => {
    const old = { id: 'g1', title: 'Old', isAgreed: true, parts: [{ name: 'One', note: '', status: 'done' as const, after: [], steps: [], prs: [] }] }
    expect(currentGoal([old])).toBe(undefined)
  })

  const post = ($: any, input: Record<string, unknown>) => call($, 'vibe-team__post', input)
  const card = (at: any, words: string) => at.seen.page.at(-1).posts.find((one: any) => one.text.includes(words))
  test('cards for the goal close when it is reached, with the reason; a recommendation stays and is not asked', async ($, on) => {
    const at = await begins($, on)
    await steps($, { items: [{ content: 'Part 2: publish', status: 'in_progress' }] })
    await post($, { kind: 'decision', text: 'Sign in to Vercel?', options: ['Signed in', 'Later'] })
    await post($, { kind: 'decision', text: 'Keep a copy elsewhere?', options: ['Yes', 'No'], needed: 'recommended' })
    await at.clock.advance(10)
    await look($)
    await goal($, { update: DONE, verified: VERIFIED })
    expect(card(at, 'Sign in to Vercel').answered).toBe('No longer needed')
    expect(card(at, 'Sign in to Vercel').closed.why).toContain('is complete')
    expect(card(at, 'Keep a copy').answered).toBe('')
    expect(card(at, 'Keep a copy').weight).toBe('recommended')
  })
  test('a note closes with its part, and a question does not', async ($, on) => {
    const at = await begins($, on)
    await steps($, { items: [{ content: 'Part 1: write it', status: 'in_progress' }] })
    await post($, { kind: 'note', text: 'The link does not work yet' })
    await post($, { kind: 'decision', text: 'Which color?', options: ['Red', 'Blue'] })
    await goal($, { update: [{ part: 1, status: 'done' }] })
    expect(card(at, 'The link').closed.why).toContain('Build the page')
    expect(card(at, 'Which color').answered).toBe('')
  })
  test('a good report shows the chat what it left open, and the chat can close it', async ($, on) => {
    const at = await begins($, on)
    await post($, { kind: 'note', text: 'The link stays dead until you sign in' })
    const id = card(at, 'stays dead').id
    expect((await post($, { kind: 'report', text: 'The site is online' })).result).toContain(id)
    expect((await post($, { text: 'The site is online now', settles: [id, 'post-none'] })).result).toContain('Not open, so not closed: post-none')
    expect(card(at, 'stays dead').closed.why).toBe('The site is online now')
    expect((await post($, { kind: 'report', text: 'All good' })).result).not.toContain(id)
  })
  test('a request that waited for a closed question waits no longer', () => {
    const base = { role: 'coordinator' as const, options: [], advice: '', isFromRules: false, at: 1 }
    const posts = [{ ...base, id: 'p1', kind: 'decision' as const, text: 'Sign in to GitHub?', until: 'github' as const }, { ...base, id: 'p2', kind: 'decision' as const, text: 'Which color?' }]
    const now = reconcile(posts, { scan: { ...scanOf('shop'), where: 'github' } as any })
    expect(now.map(one => one.answered)).toEqual(['No longer needed', undefined])
    expect(reconcile(posts, { scan: { ...scanOf('shop'), where: 'laptop' } as any })).toBe(posts)
  })
})

describe('a new chat in a project that is followed', () => {
  const kept = (more: Record<string, unknown> = {}) => ({ 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: [{ id: 'g1', title: 'Put the shop online', isAgreed: true, parts: [{ name: 'Build', note: '', status: 'done', after: [], steps: [], prs: [] }], doneWhen: [{ text: 'It opens', result: 'passed', how: 'Opened it', by: 'agent', at: 5 }], verified: { summary: 'The shop is online.', link: 'https://shop.example', see: '', next: '', at: 5, sha: 'abc1234' } }], publishes: { how: 'vercel --prod', link: 'https://shop.example', at: 4 }, ...more } })
  test('it knows where the page is, that the goal is reached, and how a change reaches visitors, and stays closed', async ($, on) => {
    const at = world(on, kept(), `${HOME}/shop`)
    const line = await told($, 'the first date is $39 now')
    for (const part of ['http://localhost:8770', 'joins the page by itself', 'The shop is online.', 'vercel --prod', 'finished when they see it']) expect(line).toContain(part)
    expect(at.seen.page).toHaveLength(0)
    expect(await told($, 'thanks')).toBe('')
  })
  test('what it publishes without being connected is noted, so the page says the check is older', async ($, on) => {
    const at = world(on, kept(), `${HOME}/shop`)
    const ran = (await $.tool.call({ tool: 'Bash', command: 'vercel --prod' } as any)) as any
    const noted = at.store.get('published:shop') as any
    expect(noted).toMatchObject({ how: 'vercel --prod' })
    const goals = (kept() as any)['bundle:shop'].goals
    expect(outcomeOf({ goals, publishes: noted })).toMatchObject({ stage: 'complete', isChanged: true })
    expect(outcomeOf({ goals, publishes: { ...noted, at: 4 } }).isChanged).toBe(false)
    // It joined the page by itself and is asked to look again.
    expect(JSON.stringify(ran.context)).toContain('send done_when again')
    await at.clock.settle()
    expect(at.seen.page.length).toBeGreaterThan(0)
    // Connected now: one more version after the check is asked to be looked at too.
    const again = (await $.tool.call({ tool: 'Bash', command: 'vercel --prod' } as any)) as any
    expect(JSON.stringify(again.context)).toContain('was verified before this version')
    await at.clock.settle()
  })
  test('a question about the result keeps the goal from being called complete, another question does not', () => {
    const goals = (kept() as any)['bundle:shop'].goals
    const ask = (about: string) => ({ id: 'post-1', role: 'coordinator', kind: 'decision', text: 'Change Sunday to Saturday?', about, isFromRules: false }) as any
    const about = outcomeOf({ goals, posts: [ask(goals[0].title)] })
    expect(about.asks).toHaveLength(1)
    expect(outcomeWords(about)).toContain('do not call it finished')
    expect(outcomeOf({ goals, posts: [ask('Another goal')] }).asks).toEqual([])
    expect(outcomeWords(outcomeOf({ goals }))).toContain('is complete')
  })
  test('while the page shows another project it only notes it, and does not take the page over', async ($, on) => {
    const at = world(on, { ...kept(), project: '~/dev/cafe' }, `${HOME}/shop`)
    const ran = (await $.tool.call({ tool: 'Bash', command: 'vercel --prod' } as any)) as any
    expect(at.store.get('published:shop')).toMatchObject({ how: 'vercel --prod' })
    expect(ran.context ?? []).toEqual([])
    expect(at.seen.page).toHaveLength(0)
  })
  // The projects are in ~/code, on a disk that takes ~/Code for the same folder.
  const CODE = { paths: ['/home/alex/code'], isAnyCase: true }
  for (const [where, isIn] of [['/home/alex/code/shop', true], ['/home/alex/code/shop/src/app', true], ['/home/alex/Code/shop', true], ['/home/alex/code/shop/.claude/worktrees/a', true], ['/home/alex/archive/shop', false], ['/home/alex/code/blog/shop', false], ['/home/alex/dev/shop', false]] as const) {
    test(`a chat in ${where} is ${isIn ? '' : 'not '}in the followed project ~/code/shop`, async ($, on) => {
      const at = world(on, { ...kept(), project: '~/dev/cafe' }, where)
      at.seen.paths = CODE
      expect((await told($, 'change the price')).includes('follows this project (shop)')).toBe(isIn)
      await $.tool.call({ tool: 'Bash', command: 'vercel --prod' } as any)
      expect(at.store.get('published:shop') !== undefined).toBe(isIn)
    })
  }
  test('a chat whose path names no followed project runs nothing', async ($, on) => {
    const at = world(on, kept(), '/home/alex/code/blog')
    expect(await told($, 'change the price')).toBe('')
    expect(at.seen.ran).toEqual([])
  })
  test('and in a project nobody followed nothing is noted', async ($, on) => {
    const world2 = world(on, {}, `${HOME}/other`)
    await $.tool.call({ tool: 'Bash', command: 'vercel --prod' } as any)
    expect(world2.store.get('published:other')).toBe(undefined)
  })
  test('in a project nobody followed it says nothing', async ($, on) => {
    world(on, {}, `${HOME}/other`)
    expect(await told($, 'change the price')).toBe('')
  })
})

describe('the backup is asked once', () => {
  const laptop = { ...scanOf('shop'), where: 'laptop' } as any
  const titles = (asked: string[]) => derive(laptop, {}, asked).map(post => post.id)
  test('by the project itself when nothing else asks', () => expect(titles(['Build the page'])).toContain('rule-backup'))
  test('not again when the next part, or a question, is the backup', () => {
    expect(titles(['Back up the project on GitHub'])).not.toContain('rule-backup')
    expect(titles(['Create a private GitHub repository?'])).not.toContain('rule-backup')
  })
})
