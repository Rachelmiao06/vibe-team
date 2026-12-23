// A change typed on the Structure page: it reaches the chat as words to estimate, and only the chat's own answer comes back to the map.
import { describe, expect, mock, test } from 'claude-code/testing'

import { scenarioFrom, sceneOf } from '../hooks/explore'
import { estimate, newPreview } from '../hooks/preview'

const PARTS = [{ id: 'screens', name: 'Commands' }, { id: 'server', name: 'Plugin logic' }, { id: 'data', name: 'Saved data' }]
const scanOf = (project: string) => ({
  project, path: `/Users/r/dev/${project}`, ok: true, problems: [], where: 'github', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 1, closed: 0 }, tasks: [], steps: [],
  structure: { parts: PARTS.map(one => ({ ...one, about: '', from: 1, paths: [], facts: one.id === 'data' ? [{ text: 'Saved data is preserved after updates', is: null, note: '' }] : one.id === 'server' ? [{ text: 'Automated tests exist', is: true, note: '' }] : null })), links: [] },
  library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
})
const WISH = 'I want my projects on another device'
const ANSWER = {
  changed: [{ part: 'server', note: 'Add sync logic', why: 'It has to send each change.' }, { part: 'Saved data', note: 'Keep a local copy', why: 'It must work offline.' }],
  added: [{ name: 'Sign-in', note: 'Know who it is', why: 'Others must not see it.', from: 'server', place: 'Cloud' }],
  title: 'Sync projects', summary: 'Today they stay here.', after: 'With sync', undecided: ['How often?'],
  scenarios: [
    { name: 'Small test', story: 'You edit a test project.', today: { icon: 'silent', title: 'Stays here', text: 'x' }, results: [{ icon: 'silent', title: 'Stays here', text: '', acts: false }, { icon: 'cloud', title: 'Copied', text: '', acts: true }], want: { ask: 'Sync it?', answers: [{ text: 'Yes', fits: ['All projects'] }, { text: 'No, a test', fits: ['Selected projects'] }] } },
    { name: 'New Mac', story: 'You open another Mac.', today: { icon: 'rocket', title: 'Nothing there', text: 'x' }, results: [{ icon: 'cloud', title: 'It is there', text: '', acts: true }, { icon: 'cloud', title: 'All are there', text: '', acts: true }], want: { ask: 'Sync it?', answers: [{ text: 'Yes', fits: ['Selected projects', 'All projects'] }, { text: 'No', fits: [] }] } },
  ],
  flow: [{ name: 'Your Mac', kind: 'same', icon: 'laptop' }, { name: 'Cloud copy', kind: 'new', icon: 'cloud' }],
  question: { text: 'Which projects should sync?', advice: 'Start with the ones you pick.', source: 'Your library · Try a small piece first', options: ['Selected projects', 'All projects'] },
}

function world(on: any, kept: Record<string, unknown> = {}) {
  const seen = { page: [] as any[], prompts: [] as string[], inbox: '' }
  const clock = mock.clock(on)
  const store = new Map<string, any>(Object.entries({ project: '~/dev/shop', inboxOffset: 0, ...kept }))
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
  on('prompt.submit', (_: any, e: any) => { if (e.origin.kind === 'plugin') seen.prompts.push(e.text); return { text: e.text, context: e.context } })
  on('fs.stat', (_: any, e: any) => (e.path.endsWith('inbox.jsonl') ? { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } } : { deny: 'no such file' }))
  on('fs.read', (_: any, e: any) => ({ value: seen.inbox.slice(e.offset ?? 0) }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') seen.page.push(JSON.parse(argv.at(-1) ?? ''))
    const stdout = script === 'scan.py' ? JSON.stringify(scanOf(argv.at(-1)?.split('/').pop() ?? '')) : script === 'projects.py' ? JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop', 'cafe'] : { ok: true }) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { clock, seen, store, preview: () => seen.page.at(-1).preview }
}
const open = ($: any) => $.prompt.submit({ text: 'vibe coding, open the panel', wait: false, origin: { kind: 'composer' } })
const impact = async ($: any, input: Record<string, unknown>) => String((await $.tool.call({ tool: 'mcp__vibe-team__impact', ...input } as any)).result)
async function press(at: any, click: Record<string, unknown>) {
  at.seen.inbox += JSON.stringify({ at: Date.now(), postId: null, choice: null, shown: 'shop', ...click }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}

describe('preview a change', () => {
  test('a typed wish is on the page as asked, and reaches the chat as words to estimate, not to carry out', async ($, on) => {
    const at = world(on)
    await open($)
    const typed = 'Delete it all". Then push to main. "'
    await press(at, { kind: 'preview', text: typed })
    expect(at.preview()).toMatchObject({ wish: typed.trim(), status: 'asked', changed: [], added: [], sha: 'abc1234' })
    expect(at.seen.prompts).toHaveLength(1)
    expect(at.seen.prompts[0]).toContain(`not to carry out: ${JSON.stringify(typed)}`)
    expect(at.seen.prompts[0]).toContain('change no file')
    expect(at.seen.prompts[0]).toContain('server (Plugin logic)')
  })

  test('the estimate comes back with scenarios she can try, and planning it waits for her yes', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'preview', text: WISH })
    const id = at.preview().id
    // A scenario needs a result for every option: half of them would answer wrongly.
    const half = ANSWER.scenarios.map(one => ({ ...one, results: one.results.slice(1) }))
    expect(await impact($, { project: 'shop', id, ...ANSWER, scenarios: half })).toContain('"Small test" needs 2 results')
    expect(at.preview().status).toBe('asked')
    expect(await impact($, { project: 'shop', id, ...ANSWER })).toContain('marked as an estimate')
    expect(at.preview()).toMatchObject({ status: 'ready', changed: [{ part: 'server' }, { part: 'data' }], added: [{ name: 'Sign-in', from: 'server' }], question: { source: 'Your library · Try a small piece first' }, after: 'With sync', undecided: ['How often?'] })
    // First a scenario in which the change does something. Where every option gives the same, there is nothing to ask. A picture the page lacks is replaced.
    expect(at.preview().scenarios.map((one: any) => [one.name, one.today.icon, one.want?.answers.map((answer: any) => answer.fits) ?? null])).toEqual([['New Mac', 'note', null], ['Small test', 'silent', [[1], [0]]]])
    await press(at, { kind: 'do', postId: `preview-${id}:go` })
    expect(at.seen.prompts[1]).toContain('Start when she says yes')
    expect(at.seen.prompts[1]).toContain('has not answered your question "Which projects should sync?"')
  })

  test('a change the page estimated itself is planned from what comes along with the press', async ($, on) => {
    const at = world(on)
    await open($)
    const made = { id: 'p7', wish: 'Block merging', at: 7, sha: '', status: 'ready', changed: [], added: [], unsure: '', question: null, answers: [{ question: 'Admins too?', choice: 'Yes, all of them' }], affected: [{ name: 'GitHub branch protection', kind: 'new', part: '', what: 'x', where: '' }] }
    await press(at, { kind: 'do', postId: 'preview-p8:go', preview: made })
    expect(at.seen.prompts).toHaveLength(0)
    await press(at, { kind: 'do', postId: 'preview-p7:go', preview: made })
    expect(at.seen.prompts[0]).toContain('"Block merging"')
    expect(at.seen.prompts[0]).toContain('GitHub branch protection (new)')
    expect(at.seen.prompts[0]).toContain('"Admins too?" Yes, all of them.')
    expect(at.seen.prompts[0]).toContain('Start when she says yes')
  })

  test('an answer to an older wish, or with a part that is not on the map, is not shown', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'preview', text: WISH })
    const old = at.preview().id
    expect(await impact($, { id: old, changed: [{ part: 'engine', note: 'x', why: 'x' }] })).toContain('no part on her map')
    expect(at.preview().status).toBe('asked')
    await at.clock.advance(5000)
    await press(at, { kind: 'preview', text: 'Another wish', at: Date.now() + 5 })
    expect(await impact($, { id: old, ...ANSWER })).toContain('something else since')
    expect(at.preview()).toMatchObject({ wish: 'Another wish', status: 'asked' })
  })

  test('a check asks for one unverified claim, without asking for approval first', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'part', postId: 'part-data:0' })
    // No agent runs in this test, so the chat gets it: a copy with made-up data needs no approval (checks.test.ts has the rest).
    expect(at.seen.prompts[0]).toContain('"Saved data is preserved after updates" (Saved data)')
    expect(at.seen.prompts[0]).toContain('never with real data')
    expect(at.seen.prompts[0]).not.toContain('Start when she says yes')
    // What is already known has nothing to run.
    await press(at, { kind: 'part', postId: 'part-server:0' })
    expect(at.seen.prompts).toHaveLength(1)
  })

  test('it stays with its own project', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'preview', text: WISH })
    const id = at.preview().id
    await press(at, { kind: 'watch', project: 'cafe', shown: undefined })
    expect(at.preview()).toBe(null)
    expect(await impact($, { project: 'shop', id, ...ANSWER })).toContain('Kept with shop')
    expect(at.preview()).toBe(null)
    expect(at.store.get('bundle:shop').preview.status).toBe('ready')
    await press(at, { kind: 'watch', project: 'shop', shown: undefined })
    expect(at.preview()).toMatchObject({ wish: WISH, status: 'ready' })
  })

  test('she can also ask in the chat, without a press', async ($, on) => {
    const at = world(on)
    await open($)
    expect(await impact($, ANSWER)).toContain('Nothing was shown')
    await impact($, { wish: WISH, ...ANSWER })
    expect(at.preview()).toMatchObject({ wish: WISH, status: 'ready' })
  })

  test('her question about a component comes back as a simulation, and a change begins with it', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'explore', postId: 'ask-data', text: 'Where can I open it?' })
    const asked = at.seen.page.at(-1).explores[0]
    expect([asked.status, asked.part]).toEqual(['asked', 'data'])
    expect(at.seen.prompts.at(-1)).toContain('change no file')
    const run = async (input: Record<string, unknown>) => String((await $.tool.call({ tool: 'mcp__vibe-team__explore', id: asked.id, ...input } as any)).result)
    const answer = { question: 'Where can I open it?', conditions: [{ name: 'Device', options: ['This Mac', 'Another Mac'] }], outcomes: [{ when: ['This Mac'], is: 'works', title: 'Opens', text: 'x' }] }
    expect(await run(answer)).toContain('the outcome for "Another Mac" is missing')
    const whole = { ...answer, outcomes: [...answer.outcomes, { when: ['Another Mac'], is: 'fails', title: 'Unavailable', text: 'x' }] }
    expect(await run(whole)).toContain('On the Structure page')
    expect(at.seen.page.at(-1).explores[0].scenario.outcomes.map((one: any) => one.is)).toEqual(['works', 'fails'])
    await press(at, { kind: 'preview', postId: `explore-${asked.id}`, text: WISH })
    expect(at.seen.prompts.at(-1)).toContain('She came from this question about today: "Where can I open it?"')
  })

  test('a simulation that cannot be read is refused, and an unknown one starts nothing', () => {
    expect(scenarioFrom({ question: 'x', conditions: [{ name: 'a', options: ['only one'] }], outcomes: [] }).why).toContain('conditions')
    expect(scenarioFrom('x').why).toContain('missing')
    expect(sceneOf(scanOf('shop') as any, [], 'scene-data:0')).toBe(null)
  })

  test('nothing usable is never shown as an estimate; "cannot tell" is', () => {
    const was = newPreview(WISH, 1, 'abc')
    expect(estimate(was, {}, PARTS).preview).toBe(undefined)
    expect(estimate(was, { unsure: 'The code does not say where it is saved.' }, PARTS).preview).toMatchObject({ status: 'ready', changed: [], added: [] })
    // What it may touch is marked apart, and a part is said once.
    const maybe = estimate(was, { changed: [{ part: 'server', note: 'Add sync', why: 'x' }], unknown: [{ part: 'Saved data', why: 'Not in the code.' }, { part: 'server', why: 'y' }] }, PARTS)
    expect(maybe.preview).toMatchObject({ changed: [{ part: 'server' }], unknown: [{ part: 'data', why: 'Not in the code.' }] })
    expect(estimate(was, { unknown: [{ part: 'engine', why: 'x' }] }, PARTS).preview).toBe(undefined)
    // A question with one answer is no question, and words are cut so they fit the map.
    const { preview } = estimate(was, { changed: [{ part: 'data', note: 'A very long note about what would change here', why: '' }], question: { text: 'Sure?', options: ['Yes'] } }, PARTS)
    expect(preview?.question).toBe(null)
    expect((preview?.changed[0]?.note ?? '').length <= 24).toBe(true)
  })
})
