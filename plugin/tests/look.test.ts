// A result handed over for review: what a chat may say, where her words go, and that no chat can say yes for her.
import { describe, expect, mock, test } from 'claude-code/testing'

import { NOT_YOURS, answersForOwner, handedFrom, sentences } from '../hooks/look'
import { reviewWords } from '../hooks/handoff.js'
import { goalLine, moveGoals } from '../hooks/goals'
import { canStart, withLooks } from '../hooks/outcome.js'
import { TOOLS } from '../hooks/tools'

const part = (name: string, status = 'next', after: number[] = [], more = {}) => ({ name, note: '', status, after, steps: [], prs: [], ...more }) as any
const goal = (parts: any[]) => ({ id: 'g1', title: 'Water log', isAgreed: true, doneWhen: [], parts }) as any
const scan = {
  project: 'shop', path: '/Users/r/dev/shop', ok: true, problems: [], where: 'laptop', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: null },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
}
const RESULT = { title: 'Today page: new layout', asked: 'You asked for larger numbers.', changed: ['The numbers are larger.'], files: ['today.html'] }

function world(on: any, { goals = [] as any[], chat = 'chat-a-long', maker = 'chat-a-l', store = {} as Record<string, unknown> } = {}) {
  const seen = { page: [] as any[], prompts: [] as string[], saved: [] as any[], waits: [] as any[], inbox: '', reply: { ok: true, id: 'r-0a1b2c3d', version: 1, isRequired: false } as any, passed: null as any, refused: [] as any[] }
  const clock = mock.clock(on)
  on('store.set', { key: 'passed' }, (_: any, e: any, next: any) => { seen.passed = e.value; return next(e) })
  on('store.set', { key: 'refused' }, (_: any, e: any, next: any) => { seen.refused = e.value; return next(e) })
  mock.store(on, { project: '~/dev/shop', inboxOffset: 0, 'goals:shop': goals, ...store })
  on('session.id', () => ({ value: chat }))
  on('session.cwd', () => ({ value: '/Users/r/dev/shop' }))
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
  on('fs.stat', (_: any, e: any) => (e.path.endsWith('inbox.jsonl') ? { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } } : { deny: 'no such file' }))
  const held = [{ id: 'r-0a1b2c3d', isRequired: true, part: { goal: 'g1', number: 1, name: 'Look' }, versions: [{ number: 1, title: RESULT.title, asked: RESULT.asked, chat: maker, shown: ['today.html'], address: '' }] }]
  on('fs.read', (_: any, e: any) => ({ value: e.path.endsWith('/looks/shop/reviews.json') ? JSON.stringify(held) : e.path.endsWith('inbox.jsonl') ? seen.inbox.slice(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? seen.inbox.length)) : '' }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(one => one.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') seen.page.push(JSON.parse(argv.at(-1) ?? ''))
    if (script === 'reviews.py' && argv.at(-2) === 'save') seen.saved.push(JSON.parse(argv.at(-1) ?? ''))
    const stdout = script === 'scan.py' ? JSON.stringify(scan) : script === 'reviews.py' ? JSON.stringify(argv.at(-2) === 'waits' ? seen.waits : seen.reply)
      : script === 'projects.py' ? (argv.includes('--folder') ? JSON.stringify('/Users/r/dev') : JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop'] : { ok: true })) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock })
}
const says = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
const run = async ($: any, name: string, input: Record<string, unknown>) => String((await $.tool.run({ tool: `mcp__vibe-team__${name}`, ...input } as any)).result)
async function press(at: any, click: Record<string, unknown>) {
  at.inbox += JSON.stringify({ at: Date.now(), kind: 'review', postId: 'r-0a1b2c3d', choice: null, shown: 'shop', version: 1, ...click }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}

test('a chat cannot answer a review for the owner', () => {
  const page = 'http://127.0.0.1:8770/review'
  for (const input of [
    { tool: 'Bash', command: `curl -H 'Origin: http://127.0.0.1:8770' -d '{"say":"good"}' ${page}` },
    { tool: 'Bash', command: `python3 -c "c=http.client.HTTPConnection('127.0.0.1', 8770); c.request('POST', '/review', b)"` },
    { tool: 'Bash', command: 'echo "[]" > ~/x/panel/looks/shop/answers.json' },
    { tool: 'Write', file_path: '/a/vibe-team/panel/looks/shop/answers.json' },
    { tool: 'mcp__Claude_Browser__javascript_tool', text: `document.querySelector('[data-say="good"]').click()` },
  ]) expect(answersForOwner(input)).toBe(true)
  for (const input of [{ tool: 'Bash', command: 'curl localhost:3000/review' }, { tool: 'Bash', command: 'curl localhost:8770/state.json' }, { tool: 'Write', file_path: '/a/shop/answers.json' }, { tool: 'Bash', command: 'git status' }]) expect(answersForOwner(input)).toBe(false)
})
test('the refusal stands also in a chat that is not connected', async ($, on) => {
  world(on)
  expect(await $.tool.call({ tool: 'Bash', command: `curl -d '{}' http://localhost:8770/review` } as any)).toMatchObject({ deny: NOT_YOURS })
})

describe('what a chat may hand over', () => {
  const why = (more: Record<string, unknown>, typed: string[] = []) => handedFrom({ ...RESULT, ...more }, undefined, typed).why ?? ''
  test('a result with its facts is taken as it is', () => {
    expect(handedFrom({ ...RESULT, problems: ['Dark mode was not tested.'], required: true }, goal([part('Look', 'doing')])).handed).toMatchObject({ ...RESULT, problems: ['Dark mode was not tested.'], isRequired: true, part: { goal: 'g1', number: 1, name: 'Look' } })
  })
  test('more than three sentences, nothing to look at, or praise in the title is refused with the reason', () => {
    expect(sentences(['One. Two.', 'Three'])).toBe(3)
    expect(why({ changed: ['One. Two.', 'Three. Four.'] })).toContain('4 sentences')
    expect(why({ files: [] })).toContain('nothing to look at')
    for (const title of ['A calmer Today page', 'Improved layout', 'Beautiful cups', '更清晰的首页']) expect(why({ title })).toContain('judges')
    for (const title of ['Today page: larger numbers', 'Reminder: new text']) expect(why({ title })).toBe('')
    expect(why({ asked: '' })).toContain('asked')
    // A new version need not say it again.
    expect(why({ asked: '', changes: 'r-0a1b2c3d' })).toBe('')
  })
  test('a check without its evidence is no check, and an agent is no expert', () => {
    expect(why({ checks: { works: { passed: true, how: 'ok' } } })).toContain('checks.works')
    expect(why({ checks: { facts: { passed: true, how: 'Opened the source.', source: 'The label' } } })).toContain('not a check')
    expect(why({ checks: { facts: { passed: true, how: 'Compared all six amounts with it: they match.', source: 'The label' } } })).toBe('')
    expect(why({ checks: { expert: { who: 'Checker agent', said: 'Fine' } } })).toContain('not an expert')
    expect(why({ checks: { expert: { who: 'A nurse', said: 'The amounts are usual.' } } })).toBe('')
  })
  test('her words count only when she typed them in this chat', () => {
    expect(why({ said: 'Make it blue' })).toContain('her own words')
    expect(why({ said: 'make it  blue, thanks' }, ['It is nice.\nMake it blue, thanks!'])).toBe('')
    expect(why({ said: 'good' }, ['This is not good.'])).toContain('whole sentences')
  })
  test('the tool has no way to approve', () => {
    const tool = TOOLS.find(one => one.name === 'result')!
    expect(Object.keys((tool.inputSchema as any).properties)).not.toContain('approved')
    expect(JSON.stringify(handedFrom({ ...RESULT, approved: true, say: 'good', answers: [{ say: 'good' }] }, undefined).handed)).not.toMatch(/approved|"good"/)
  })
})

describe('handing over', () => {
  test('the copy is made, and the chat is told where it is and that only she can say yes', async ($, on) => {
    const at = world(on)
    await says($, 'vibe coding, open the panel')
    const told = await run($, 'result', { ...RESULT, approved: true })
    expect(at.saved[0]).toMatchObject({ project: 'shop', cwd: '/Users/r/dev/shop', chat: 'chat-a-l', title: RESULT.title })
    expect(told).toContain('version 1 of r-0a1b2c3d')
    expect(told).toContain('Only she can say yes')
    expect(told).toContain('#now/review/r-0a1b2c3d')
  })
  test('a refusal reaches the chat, and nothing is kept', async ($, on) => {
    const at = world(on)
    await says($, 'vibe coding, open the panel')
    expect(await run($, 'result', { ...RESULT, title: 'A nicer Today page' })).toContain('Not handed over')
    expect(at.saved).toEqual([])
    at.reply = { ok: false, why: 'there is no file today.html.' }
    expect(await run($, 'result', RESULT)).toBe('Not handed over: there is no file today.html.')
  })
})

describe('what she says on the page', () => {
  const said = 'Bigger, please.\n字太小了'
  test('her exact words go to the chat that made it, and the new version answers the request', async ($, on) => {
    const at = world(on)
    await says($, 'vibe coding, open the panel')
    await press(at, { say: 'feedback', text: said, spot: { file: 'today.html', x: 10, y: 20, where: 'upper left' } })
    const sent = at.prompts.at(-1)!
    for (const words of [said, 'Review: r-0a1b2c3d', 'change version 1', 'upper left', 'The result: today.html', 'changes "r-0a1b2c3d"', 'part 1 "Look"', 'no yes']) expect(sent).toContain(words)
    expect(sent).not.toContain('is closed')
    expect(at.page.at(-1).requests.at(-1)).toMatchObject({ from: 'review-r-0a1b2c3d', state: 'received', label: 'Change: Today page: new layout' })
    at.reply = { ...at.reply, version: 2 }
    await run($, 'result', { ...RESULT, changes: 'r-0a1b2c3d' })
    expect(at.page.at(-1).requests.at(-1)).toMatchObject({ from: 'review-r-0a1b2c3d', state: 'completed' })
  })
  test('with that chat closed, this one takes over and is told so', async ($, on) => {
    const at = world(on, { chat: 'chat-b-long' })
    await says($, 'vibe coding, open the panel')
    await press(at, { say: 'feedback', text: said })
    expect(at.prompts.at(-1)).toContain('The chat that made it is closed, so you take it over.')
    expect(at.prompts.at(-1)).toContain('/looks/shop/r-0a1b2c3d/1')
  })
  test('while that chat is open, another one passes it on and does nothing with it', async ($, on) => {
    const at = world(on, { chat: 'chat-b-long', store: { chats: { 'chat-a-long': { at: Date.now() + 60_000, project: 'shop', plan: [], helpers: [], isWorking: false } } } })
    await says($, 'vibe coding, open the panel')
    const before = at.prompts.length
    await press(at, { say: 'feedback', text: said })
    expect(at.prompts.length).toBe(before)
    expect(at.passed.at(-1)).toMatchObject({ to: 'chat-a-long' })
    expect(JSON.parse(at.passed.at(-1).line).text).toBe(said)
  })
  test('a press about a version nobody knows is given back', async ($, on) => {
    const at = world(on)
    await says($, 'vibe coding, open the panel')
    await press(at, { say: 'feedback', text: said, version: 9 })
    expect(at.refused.at(-1)).toMatchObject({ id: 'r-0a1b2c3d' })
  })
})

describe('asked to see it before it is used', () => {
  const parts = () => [part('Look', 'done'), part('Build the look', 'next', [1]), part('Reminders', 'next')]
  test('only the part that comes after it waits', () => {
    const [held] = withLooks([goal(parts())], [{ id: 'r-0a1b2c3d', goal: 'g1', number: 1, name: 'Look' }])
    expect(held!.parts.map(one => canStart(held!, one))).toEqual([false, false, true])
    expect(goalLine(held!)).toContain('waits for her yes to review r-0a1b2c3d')
    expect(goalLine(held!)).toContain('Can start: part 3')
    // The part moved in the list: it is found by its name.
    const [moved] = withLooks([goal([part('First'), ...parts()])], [{ id: 'r-0a1b2c3d', goal: 'g1', number: 1, name: 'Look' }])
    expect(moved!.parts.map(one => one.look ?? '')).toEqual(['', 'r-0a1b2c3d', '', ''])
    expect(withLooks([held!], [])[0]!.parts.some(one => one.look)).toBe(false)
  })
  test('no chat can start that part before her yes', () => {
    const held = withLooks([goal(parts())], [{ id: 'r-0a1b2c3d', goal: 'g1', number: 1, name: 'Look' }])
    for (const status of ['doing', 'done']) expect(moveGoals(held, { update: [{ part: 2, status }] }).why).toContain('she asked to see that first')
    expect(moveGoals(held, { update: [{ part: 3, status: 'doing' }] }).why).toBeUndefined()
  })
  test('her yes lets it go on and tells the chat what it is not; the press alone does not', async ($, on) => {
    const at = world(on)
    await says($, 'vibe coding, open the panel')
    await run($, 'goal', { title: 'Water log', agreed: true, done_when: ['The numbers are large'], parts: [{ name: 'Look', status: 'done' }, { name: 'Build the look' }, { name: 'Reminders', after: [] }] })
    at.waits = [{ id: 'r-0a1b2c3d', goal: 'g1', number: 1, name: 'Look' }]
    at.reply = { ...at.reply, isRequired: true }
    expect(await run($, 'result', { ...RESULT, part: 1, required: true })).toContain('only the parts after this one wait')
    expect(at.page.at(-1).goals[0].parts[0].look).toBe('r-0a1b2c3d')
    const before = at.prompts.length
    // What the server wrote down decides, not the press.
    await press(at, { say: 'good' })
    expect(at.prompts.length).toBe(before)
    expect(at.page.at(-1).goals[0].parts[0].look).toBe('r-0a1b2c3d')
    at.waits = []
    await press(at, { say: 'good' })
    expect(at.page.at(-1).goals[0].parts[0].look).toBeUndefined()
    expect(at.prompts.at(-1)).toContain('yes to the design only')
    expect(at.prompts.at(-1)).toContain('no yes to a merge')
  })
})

test('copied words name the review and claim no request', () => {
  const words = reviewWords({ path: '~/dev/shop', id: 'r-0a1b2c3d', version: 2, title: 'Today page', text: 'Bigger' })
  expect(words).toContain('Review: r-0a1b2c3d')
  expect(words).not.toMatch(/Request|undefined/)
})
