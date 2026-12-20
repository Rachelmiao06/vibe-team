import { describe, expect, mock, test } from 'claude-code/testing'

import { hasParts, keepSteps, movePlanParts } from '../hooks/bigplan'

const HOME = '/Users/r/dev'
const scanOf = (project: string) => ({
  project, path: `${HOME}/${project}`, ok: true, problems: [], where: 'live', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
})
const LAYERS = { title: 'A solid base', parts: [{ name: 'Layer 1: clean up' }, { name: 'Layer 2: checks' }, { name: 'Layer 3: verify', after: [1] }] }

function world(on: any, kept: Record<string, unknown> = {}) {
  const seen = { page: [] as any[] }
  const clock = mock.clock(on)
  mock.store(on, { project: '~/dev/shop', inboxOffset: 0, ...kept })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [] }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  on('fs.stat', () => ({ deny: 'no such file' }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') seen.page.push(JSON.parse(argv.at(-1) ?? ''))
    const stdout = script === 'scan.py' ? JSON.stringify(scanOf(argv.at(-1)?.split('/').pop() ?? '')) : script === 'projects.py' ? JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop', 'cafe'] : { ok: true }) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { clock, shown: () => seen.page.at(-1).bigPlan }
}
const says = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } }) as Promise<any>
const open = ($: any) => says($, 'vibe coding, open the panel')
const call = ($: any, name: string, input: Record<string, unknown>) => $.tool.call({ tool: `mcp__${name}`, ...input } as any)
const plan = ($: any, input: Record<string, unknown>) => call($, 'vibe-team__big_plan', input)
const steps = ($: any, input: Record<string, unknown>) => call($, 'ccd_turn__update_plan', input)
const answers = ($: any, answer: string) => $.turn.complete({ answer } as any)

describe('a plan of several parts is on the page', () => {
  test('its parts stand there, and a step under way marks its part', async ($, on) => {
    const at = world(on)
    await open($)
    await plan($, LAYERS)
    expect(at.shown().parts.map((part: any) => [part.status, part.after])).toEqual([['next', []], ['next', [1]], ['next', [1]]])
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }, { content: 'Part 1: split the file', status: 'pending' }] })
    await at.clock.settle()
    expect(at.shown().parts[0]).toMatchObject({ status: 'doing', steps: [{ text: 'name the colours', status: 'in_progress' }, { text: 'split the file', status: 'pending' }] })
  })
  test('the next request does not wipe it', async ($, on) => {
    const at = world(on)
    await open($)
    await plan($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    await steps($, { advance: true })
    await steps($, { items: [{ content: 'Answer a question', status: 'in_progress' }] })
    await at.clock.settle()
    expect(at.shown().parts[0]).toMatchObject({ status: 'doing', steps: [{ text: 'name the colours', status: 'completed' }] })
  })
  test('a new chat finds it, and is told', async ($, on) => {
    const kept = movePlanParts(undefined, LAYERS).plan
    const at = world(on, { 'bundle:shop': { posts: [], dismissed: [], answered: {}, explained: {}, verdicts: {}, tests: null, bigPlan: kept } })
    expect((await open($)).context.join()).toContain('part 2 Layer 2: checks (next)')
    expect(at.shown().title).toBe('A solid base')
  })
  test('each project keeps its own', async ($, on) => {
    const at = world(on)
    await open($)
    await plan($, LAYERS)
    await call($, 'vibe-team__watch', { project: 'cafe' })
    expect(at.shown()).toBe(null)
    await call($, 'vibe-team__watch', { project: 'shop' })
    expect(at.shown().title).toBe('A solid base')
  })
})

describe('the chat does not forget it', () => {
  const LONG = 'We do three things. Layer 1: clean up. Layer 2: checks. Layer 3: verify.'
  test('an answer in parts that is not on the page brings one reminder', async ($, on) => {
    world(on)
    await open($)
    await answers($, LONG)
    expect((await says($, 'yes, start')).context?.join() ?? '').toContain('big_plan')
    expect((await says($, 'and?')).context?.join() ?? '').not.toContain('big_plan')
  })
  test('no reminder once it is there', async ($, on) => {
    world(on)
    await open($)
    await plan($, LAYERS)
    await answers($, LONG)
    expect((await says($, 'yes')).context?.join() ?? '').not.toContain('big_plan')
  })
  test('a part whose steps are all done is asked about', async ($, on) => {
    world(on)
    await open($)
    await plan($, LAYERS)
    await steps($, { items: [{ content: 'Part 1: name the colours', status: 'in_progress' }] })
    await steps($, { advance: true })
    expect((await says($, 'ok')).context?.join() ?? '').toContain('every step of part 1')
  })
  test('what counts as a plan in parts', async () => {
    for (const text of [LONG, '第一轮：颜色。第二轮：拆文件。第三轮：规则。', 'Round one, round two and round three.']) expect(hasParts(text)).toBe(true)
    for (const text of ['Step 1, step 2, step 3: press Save.', 'Layer 1 is done. Layer 1 and layer 2 are live.', 'Three files changed.', '第一，第二，第三。']) expect(hasParts(text)).toBe(false)
  })
})

describe('changing a plan', () => {
  const was = movePlanParts(undefined, LAYERS).plan
  test('one part is marked, the others stay', async () => {
    expect(movePlanParts(was, { update: [{ part: 1, status: 'done' }] }).plan?.parts.map(part => part.status)).toEqual(['done', 'next', 'next'])
    expect(movePlanParts(was, { update: [{ part: 9, status: 'done' }] }).plan).toBe(undefined)
    expect(movePlanParts(undefined, { update: [{ part: 1 }] }).plan).toBe(undefined)
  })
  test('an unfinished plan is not replaced by accident', async () => {
    const other = { title: 'Other', parts: [{ name: 'A' }, { name: 'B' }] }
    expect(movePlanParts(was, other).why).toContain('not finished')
    expect(movePlanParts(was, { ...other, replaces: true }).plan?.title).toBe('Other')
  })
  test('sent again with the same title, it keeps what was done', async () => {
    const done = movePlanParts(was, { update: [{ part: 1, status: 'done' }] }).plan
    expect(movePlanParts(done, LAYERS).plan?.parts[0]?.status).toBe('done')
  })
  test('steps of another part are left alone', async () => {
    expect(keepSteps(was, [{ text: 'Part 2: x', status: 'in_progress' }])?.parts.map(part => part.status)).toEqual(['next', 'doing', 'next'])
  })
})
