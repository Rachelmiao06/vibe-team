import { describe, expect, mock, test } from 'claude-code/testing'

import { backupWords, derive, isBackup, say } from '../hooks/cards'
import { goalLine, keepSteps, moveGoals } from '../hooks/goals'
import { canStart, heldBy, isHers, isLocalGoal, partAsked, splitGate, waitOf } from '../hooks/outcome.js'

const GARDEN = { title: 'Build an interactive prototype of the garden planner', done_when: ['The planner opens on this Mac'], parts: [{ name: 'Data', after: [] }, { name: 'Visual direction', after: [] }, { name: 'Main page', after: [2] }, { name: 'Test it', after: [1, 3] }] }
const planned = (update: unknown[] = []) => moveGoals(moveGoals([], GARDEN).goals, { update }).goals
const scanOf = (more: Record<string, unknown> = {}) => ({
  project: 'garden', path: '/Users/r/dev/garden', ok: true, problems: [], where: 'laptop', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: null },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now', ...more,
}) as any

describe('a part that waits for something', () => {
  test('its own field says what for; a note that begins with it counts too', () => {
    const [goal] = planned([{ part: 2, waits: 'your two reference images' }]) as any
    expect(waitOf(goal.parts[1])).toBe('your two reference images')
    expect(waitOf({ ...goal.parts[0], note: 'Waiting for your two references and the drawing. Then it goes on.' })).toBe('your two references and the drawing')
    expect(waitOf({ ...goal.parts[0], note: 'The waiting list is built.' })).toBe('')
    expect([isHers('your two images'), isHers('the bank to approve it')]).toEqual([true, false])
  })
  test('it cannot start, the chat is told why, and the others can', () => {
    const [goal] = planned([{ part: 2, waits: 'your two reference images' }]) as any
    expect(goal.parts.map((part: any) => canStart(goal, part))).toEqual([true, false, false, false])
    const line = goalLine(goal)
    expect(line).toContain('Waiting: part 2 "Visual direction", for your two reference images.')
    expect(line).not.toContain('Can start: part 1 "Data", part 2')
  })
  test('taken up again it waits no more, and an empty text clears it', () => {
    const held = planned([{ part: 2, waits: 'your two reference images' }])
    expect(moveGoals(held, { update: [{ part: 2, status: 'doing' }] }).goals[0]?.parts[1]).not.toHaveProperty('waits')
    expect(moveGoals(held, { update: [{ part: 2, waits: '' }] }).goals[0]?.parts[1]).not.toHaveProperty('waits')
    // Another word on it leaves the wait as it is.
    expect(moveGoals(held, { update: [{ part: 2, note: 'Two ideas so far' }] }).goals[0]?.parts[1]?.waits).toBe('your two reference images')
  })
  test('an old note that says it waits goes too when the part is taken up, by the tool or by a step', () => {
    const noted = planned([{ part: 2, note: 'Waiting for your three images' }])
    expect(waitOf(moveGoals(noted, { update: [{ part: 2, status: 'doing' }] }).goals?.[0]?.parts[1] as any)).toBe('')
    expect(moveGoals(noted, { update: [{ part: 2, status: 'doing', note: 'Waiting for your OK' }] }).goals?.[0]?.parts[1]?.note).toBe('Waiting for your OK')
    const steps = [{ text: 'Part 2: Draw', status: 'in_progress', goal: 'garden:g1' }] as any
    for (const goals of [noted, planned([{ part: 2, waits: 'your three images' }])]) {
      const part = keepSteps(goals as any, steps, 'garden')[0]?.parts[1] as any
      expect([part.status, waitOf(part)]).toEqual(['doing', ''])
    }
    expect(waitOf(noted?.[0]?.parts[1] as any)).toBe('your three images')
  })
  test('what it holds up is counted through the parts in between', () => {
    const [goal] = planned() as any
    expect(heldBy(goal, goal.parts[1]).map((part: any) => part.name)).toEqual(['Main page', 'Test it'])
    expect(heldBy(goal, goal.parts[3])).toEqual([])
    expect(partAsked([goal], { goal: goal.id, part: 2 })?.part.name).toBe('Visual direction')
    expect(partAsked([goal], { goal: goal.id })).toBe(null)
  })
  test('pressed all the same, the chat first looks whether it is there', () => {
    const [goal] = planned([{ part: 2, waits: 'your two reference images' }]) as any
    expect(say.goal(scanOf(), goal, 2)).toContain('it waits for this: "your two reference images". Check first that it is there now.')
    expect(say.goal(scanOf(), goal, 1)).not.toContain('waits for this')
  })
})

describe('the list of the stage follows the goal', () => {
  const gate = { stage: 'Build', items: [{ text: 'Project rules in CLAUDE.md', isDone: true }, { text: 'Vercel connected', isDone: false }, { text: 'First pull request merged', isDone: false }, { text: 'Colors defined as design tokens', isDone: false }] } as any
  test('a local prototype does not need a deployment; what is done already stays done', () => {
    const [goal] = planned() as any
    const { now, later } = splitGate(gate, goal, scanOf())
    expect(now.map(item => item.text)).toEqual(['Project rules in CLAUDE.md', 'Colors defined as design tokens'])
    expect(later.map(item => item.text)).toEqual(['Vercel connected', 'First pull request merged'])
  })
  test('a goal that speaks of publishing, or a project that is on GitHub, keeps the whole list', () => {
    const goal = (title: string, results: string[] = []) => moveGoals([], { title, done_when: results, parts: [{ name: 'Build' }] }).goals[0] as any
    // Only on this Mac, and nothing about publishing was agreed: a deployment is early, but it is not said that the goal stays local.
    // Published straight from this Mac, or with a copy whose branch is not main: it is not only here.
    for (const [more, publishes] of [[{}, { link: 'https://shop.vercel.app', how: 'vercel' }], [{ saved: { hasCopy: true } }, null]] as any) expect(splitGate(gate, goal('Open the shop'), scanOf(more), publishes).later).toEqual([])
    expect([splitGate(gate, goal('Open the shop'), scanOf()).later.length, isLocalGoal(goal('Open the shop'), scanOf()), splitGate(gate, goal('Open the shop'), scanOf({ where: 'github' })).later.length]).toEqual([2, false, 0])
    for (const one of [goal('Build a prototype', ['It opens at a public link']), goal('Deploy the prototype'), goal('Clickable prototype', ['Anyone can open it from a URL']), goal('Prototype to hosted site'), goal('Replace the prototype with the real app for customers')]) expect(splitGate(gate, one, scanOf()).later).toEqual([])
    expect(isLocalGoal(planned()[0] as any, scanOf({ where: 'live' }))).toBe(false)
    // "Prototype" alone is taken for local only while the project is nowhere else; "nothing is published" is no wish to publish.
    expect([isLocalGoal(goal('Build a prototype'), scanOf()), isLocalGoal(goal('Build a prototype'), scanOf({ where: 'github' }))]).toEqual([true, false])
    expect(isLocalGoal(goal('Local prototype', ['Nothing is published']), scanOf())).toBe(true)
  })
})

describe('a backup says what it holds', () => {
  const scan = scanOf({ current: { branch: 'iteration-1', uncommitted: 1 }, laptopOnly: [{ branch: 'iteration-1', commits: 8, subject: 'x', isOnGitHub: false }], versions: 1 })
  test('the branches that are only here, and the files in no commit', () => {
    expect(backupWords(scan)).toBe('Branches only on this Mac: main and iteration-1. 1 uncommitted file is not in them and must be committed first.')
    expect(backupWords(scanOf())).toBe('Branch only on this Mac: main.')
  })
  test('a chat that names only main is put right, and her yes brings the whole list', () => {
    const post = { id: 'post-1', kind: 'decision', role: 'coordinator', text: 'Back up main to a private repository?', context: 'main holds 1 commit.', options: ['Create it', 'Not now'], advice: '' } as any
    expect(isBackup(post, scan)).toBe(true)
    expect(say.pick(scan, post, 'Create it')).toContain('Include every branch that is only on this Mac: main and iteration-1.')
    expect(say.pick(scan, post, 'Not now')).not.toContain('Include every branch')
    // Declining in other words brings no order to upload, and a feature of the product is not a backup of the project.
    for (const option of ['Keep it only on this Mac', 'Leave it for later', 'Use a local copy instead']) expect(say.pick(scan, post, option)).not.toContain('Include every branch')
    expect(isBackup({ ...post, text: 'Which colour?', context: '' }, scan)).toBe(false)
    expect(isBackup({ ...post, text: 'Should the app back up reminders to iCloud?', context: 'The project has none.' }, scan)).toBe(false)
  })
  test('the rule of Tiny PM says it too', () => {
    const card = derive(scan, {}).find(one => one.id === 'rule-backup')
    expect(card?.context).toContain('iteration-1')
  })
})

// --- With the plugin running ---

function world(on: any, kept: Record<string, unknown> = {}) {
  const seen = { page: [] as any[], prompts: [] as string[], inbox: '' }
  const clock = mock.clock(on)
  const store = new Map<string, any>(Object.entries({ project: '~/dev/garden', inboxOffset: 0, ...kept }))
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
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [] }))
  on('prompt.submit', (_: any, e: any) => { if (e.origin.kind === 'plugin') seen.prompts.push(e.text); return { text: e.text, context: e.context } })
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'helper-1' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('fs.stat', (_: any, e: any) => (e.path.endsWith('inbox.jsonl') ? { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } } : { deny: 'no such file' }))
  on('fs.read', (_: any, e: any) => ({ value: seen.inbox.slice(e.offset ?? 0) }))
  on('process.run', (_: any, e: any) => {
    const script = [...e.argv].find((part: string) => part.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') seen.page.push(JSON.parse(e.argv.at(-1)))
    const stdout = script === 'scan.py' ? JSON.stringify(scanOf()) : script === 'projects.py' ? JSON.stringify(e.argv.at(-1).endsWith('.py') ? ['garden', 'cafe'] : { ok: true }) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { clock, seen, store, shown: () => seen.page.at(-1) }
}
const open = ($: any) => $.prompt.submit({ text: 'vibe coding, open the panel', wait: false, origin: { kind: 'composer' } })
async function press(at: any, postId: string) {
  at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'part', postId, choice: null }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}
const bundle = () => ({ 'bundle:garden': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, goals: planned() } })
const other = (more: Record<string, unknown> = {}) => ({ 'chat-2': { at: Date.now(), project: 'garden', planFor: 'garden', isWorking: true, onGoal: 'garden:g1', queued: [], helpers: [], plan: [], ...more } })

describe('a press reaches the chat it belongs to', () => {
  test('Start on a goal another open chat is on goes to that chat, once', async ($, on) => {
    const at = world(on, { ...bundle(), chats: other() })
    await open($)
    await press(at, 'goal-g1:1')
    expect(at.seen.prompts).toEqual([])
    const passed = at.store.get('passed')
    expect(passed.map((one: any) => one.to)).toEqual(['chat-2'])
    expect(JSON.parse(passed[0].line)).toMatchObject({ postId: 'goal-g1:1', isPassed: true })
  })
  test('with no other chat on the goal, this one takes it', async ($, on) => {
    const at = world(on, { ...bundle(), chats: other({ project: 'cafe', planFor: 'cafe', onGoal: 'cafe:g1' }) })
    await open($)
    await press(at, 'goal-g1:1')
    expect(at.seen.prompts.join()).toContain('start part 1, "Data"')
    expect(at.store.get('passed') ?? []).toEqual([])
  })
  test('an answer goes straight to the chat that asked, not by way of the chat on the goal', async ($, on) => {
    const post = { id: 'post-font', chat: 'chat-3', role: 'coordinator', kind: 'decision', text: 'Which font?', options: ['Inter', 'Lora'], advice: '', context: '', isFromRules: false, at: Date.now(), tie: { goal: 'g1', part: 1 } }
    const kept = bundle()
    const at = world(on, { 'bundle:garden': { ...kept['bundle:garden'], posts: [post] }, chats: { ...other(), 'chat-3': { ...other()['chat-2'], onGoal: '', isWorking: false } } })
    await open($)
    at.seen.inbox += JSON.stringify({ at: Date.now(), kind: 'choice', postId: 'post-font', choice: 0 }) + '\n'
    await at.clock.advance(1000)
    await at.clock.settle()
    expect(at.store.get('passed').map((one: any) => one.to)).toEqual(['chat-3'])
    expect(at.seen.prompts).toEqual([])
  })
  test('one that was passed here is not passed on again', async ($, on) => {
    const line = JSON.stringify({ at: Date.now(), kind: 'part', postId: 'goal-g1:1', isPassed: true })
    const at = world(on, { ...bundle(), chats: other(), passed: [{ to: 'chat-1', line, at: Date.now() }] })
    await open($)
    await at.clock.advance(1000)
    await at.clock.settle()
    expect(at.seen.prompts.join()).toContain('start part 1, "Data"')
    expect(at.store.get('passed')).toEqual([])
  })
})

describe('a helper that was stopped', () => {
  const helper = { prompt: 'Draw three looks', description: 'Art Director: three looks', subagentType: 'general-purpose', provider: {} }
  const start = ($: any) => $.agent.spawn({ tool_use_id: 't', ...helper, parentModel: 'm', background: true, fork: false } as any)
  const ends = ($: any) => $.agent.report({ agentId: 'helper-1', subagentType: 'general-purpose', provider: {}, status: 'stopped', text: '' } as any)
  const stop = ($: any) => $.tool.call({ tool: 'TaskStop', task_id: 'helper-1' } as any)
  test('by the main agent: said, whichever of the two is reported first', async ($, on) => {
    const at = world(on)
    await open($)
    await start($)
    await ends($)
    // Nobody saw who stopped it: nothing is claimed.
    expect(at.shown().helpers[0]).toMatchObject({ end: 'stopped' })
    expect(at.shown().helpers[0]).not.toHaveProperty('stoppedBy')
    await stop($)
    await at.clock.settle()
    expect(at.shown().helpers[0]).toMatchObject({ end: 'stopped', stoppedBy: 'main' })
  })
})
