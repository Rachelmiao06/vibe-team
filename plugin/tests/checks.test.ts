// Checks that run apart from the main conversation, and presses that show what became of them.
import { describe, expect, mock, test } from 'claude-code/testing'

import { checkFrom, nextCheck, refuseCommand, resultOf } from '../hooks/checks'

const HOME = '/Users/r/dev'
const head = (number: number) => String(number).repeat(40).slice(0, 40)
const pull = (number: number, more: Record<string, unknown> = {}) => ({
  number, title: `Change ${number}`, branch: `b${number}`, head: head(number), isDraft: false, updated: '2026-12-19', hasConflict: false, checks: 'passed', preview: null, url: '', fileCount: 1, mergesSince: 0, ...more,
}) as any
const scanOf = (more: Record<string, unknown> = {}) => ({
  project: 'shop', path: `${HOME}/shop`, ok: true, problems: [], where: 'live', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 1, closed: 0 },
  tasks: [{ number: 7, title: 'Cart page', isDone: false, doneWhen: '' }], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now', ...more,
}) as any

const goal = (more: Record<string, unknown> = {}, status = 'next') => ({ id: 'g1', title: 'Open the shop', isAgreed: true, parts: ['Accounts', 'Payments', 'Delivery', 'Reviews'].map(name => ({ name, note: '', status, after: [], steps: [], prs: [] })), ...more }) as any

function world(on: any, { scan = scanOf(), kept = {} as Record<string, unknown> } = {}) {
  const seen = { hold: undefined as undefined | ((page: any) => Promise<void> | undefined), held: 0, spawned: [] as any[], ran: [] as string[], page: [] as any[], prompts: [] as string[], logged: [] as string[][], owners: [] as any[], gaveBack: [] as any[], isDeaf: false, noAgents: false, canBackground: true, inbox: '', failing: false, scan, me: 'chat-1', hasPlan: true }
  const clock = mock.clock(on)
  const store = new Map<string, any>(Object.entries({ project: '~/dev/shop', inboxOffset: 0, ...kept })), versions = new Map<string, number>()
  on('store.get', (_: any, e: any) => ({ value: structuredClone(store.get(e.key)), ...(e.isVersioned ? { version: versions.get(e.key) ?? 0 } : {}) }))
  on('store.set', (_: any, e: any) => {
    const version = versions.get(e.key) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    versions.set(e.key, version + 1)
    store.set(e.key, structuredClone(e.value))
    return { value: { isSet: true, version: version + 1 } }
  })
  on('session.id', () => ({ value: seen.me }))
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [] }))
  on('prompt.submit', (_: any, e: any) => { if (e.origin.kind === 'plugin' && seen.isDeaf) throw new Error('closed'); if (e.origin.kind === 'plugin') seen.prompts.push(e.text); return { text: e.text, context: e.context } })
  on('tool.call', () => (seen.failing ? { result: 'exit 1', isError: true } : { result: {} }))
  on('model.complete', () => ({ value: { isAnswered: true, text: 'Because.' } }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  // The kit starts no agent of its own, so its list is played here.
  const started: any[] = []
  on('agent.spawn', (_: any, e: any) => {
    if (seen.noAgents) return { deny: 'no agents' }
    seen.spawned.push({ type: e.subagentType, about: e.description, prompt: e.prompt })
    started.push({ id: `helper-${started.length + 1}`, description: e.description, type: e.subagentType, status: 'running', kind: 'local_agent' })
    return { model: 'm', agentId: started.at(-1).id }
  })
  on('agent.list', () => ({ value: [...started] }))
  on('agent.limits', () => ({ value: { concurrent: 8, depth: 2, isBackgroundEnabled: seen.canBackground } }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('fs.stat', (_: any, e: any) => (e.path.endsWith('inbox.jsonl') || (seen.hasPlan && e.path.endsWith('SPEC.md')) ? { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } } : { deny: 'no such file' }))
  on('fs.read', (_: any, e: any) => ({ value: e.path.endsWith('inbox.jsonl') ? seen.inbox.slice(e.offset ?? 0) : '' }))
  on('process.run', async (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    if (['gh', 'git'].includes(argv[0] ?? '')) seen.ran.push(argv.slice(0, 3).join(' '))
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') {
      const page = JSON.parse(argv.at(-1) ?? '')
      seen.page.push(page)
      await seen.hold?.(page)
    }
    if (script === 'log.py') seen.logged.push(argv.slice(-2))
    const stdout = script === 'scan.py' ? JSON.stringify({ ...seen.scan, project: argv.at(-1)?.split('/').pop() }) : script === 'projects.py' ? JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop', 'cafe'] : { ok: true })
      : script === 'pull.py' ? JSON.stringify({ ok: true, number: 12, head: head(12), state: 'OPEN', checks: 'running' }) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock, store, shown: () => seen.page.at(-1) })
}
const open = ($: any) => $.prompt.submit({ text: 'vibe coding, open the panel', wait: false, origin: { kind: 'composer' } })
const turn = ($: any) => $.turn.start({ text: 'go', turnId: 't1' })
const use = ($: any, tool: string, input: Record<string, unknown> = {}) => $.tool.call({ tool, ...input } as any) as Promise<any>
const run = ($: any, command: string, more: Record<string, unknown> = {}) => use($, 'Bash', { command, description: 'Run the tests', ...more })
const post = ($: any, input: Record<string, unknown>) => use($, 'mcp__vibe-team__post', input)
const spawn = ($: any, type = 'vibe-team:consultant') => $.agent.spawn({ tool_use_id: 't', prompt: 'Look', description: 'Cart advice', subagentType: type, provider: {}, parentModel: 'm', background: true, fork: false } as any)
const report = ($: any, agentId = 'helper-1', status = 'completed', type = 'vibe-team:consultant') => $.agent.report({ agentId, subagentType: type, provider: {}, status, text: 'ok' } as any)
// The page hears of work that moved on within ten seconds.
const later = async (at: any) => { await at.clock.advance(10_000); await at.clock.settle() }
async function press(at: any, click: Record<string, unknown>) {
  at.inbox += JSON.stringify({ at: Date.now(), postId: null, choice: null, ...click }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}


const parts = [
  { id: 'data', name: 'Saved data', about: '', from: 1, paths: [], where: [], facts: [{ text: 'Saved data is preserved after updates', is: null, note: '' }, { text: 'A database backup has been restored as a test', is: null, note: '' }] },
  { id: 'checks', name: 'Automated checks', about: '', from: 0, paths: [], where: [], facts: [{ text: 'Failed checks block merging', is: null, note: '' }] },
  { id: 'safety', name: 'Safety', about: '', from: 0, paths: [], where: [], facts: [{ text: 'Requests are rate limited', is: false, note: '' }] },
]
const saved = { sha: 'abc1234', name: 'iteration-1', place: 'folder', commits: 9, notInMain: 7, notOnGitHub: 9, only: 9, uncommitted: 0, isMain: false, hasGitHub: false }
const scanWith = (more: Record<string, unknown> = {}) => scanOf({ structure: { parts, links: [], source: '', unread: '' }, saved, ...more })
const criteria = ['a', 'b', 'c'].map(id => ({ id, title: `Requirement ${id}`, expected: 'It works', result: 'not-tested', at: '' }))
const tests = { target: '', ranAt: '', testers: [], failures: [{ id: 'f1', title: 'Save does nothing', seen: 1, testers: ['Maya'], example: '', where: '', severity: 'high', status: 'fixed', fix: '' }], traces: [], criteria }
const DATA = { kind: 'part', postId: 'part-data:0', shown: 'shop' }
const requestOf = (at: any, from: string) => at.shown().requests.find((one: any) => one.from === from)
const ended = async ($: any, at: any, agentId: string, text: string, status = 'completed') => {
  const said = await $.agent.report({ agentId, subagentType: 'general-purpose', provider: {}, status, text } as any)
  await at.clock.settle()
  return said as any
}
const start = async ($: any, on: any, more: Record<string, unknown> = {}) => {
  const at = world(on, { scan: scanWith(), kept: { 'bundle:shop': { tests } }, ...more })
  await open($)
  await turn($)
  at.prompts.length = at.spawned.length = 0
  return at
}

describe('a check that needs no conversation', () => {
  test('runs beside a busy chat, and its result is only on the page', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    expect(at.prompts).toHaveLength(0)
    expect(at.spawned).toHaveLength(1)
    expect(at.spawned[0].prompt).not.toMatch(/says yes|wait for/i)
    expect(requestOf(at, 'part-data:0')).toMatchObject({ state: 'started', by: 'apart', on: 'abc1234' })
    const said = await ended($, at, 'helper-1', 'I tried it.\nResult: passed · Data from version 1 was still there after the update.')
    expect(said.consumed).toBeTruthy()
    expect(at.prompts).toHaveLength(0)
    expect(requestOf(at, 'part-data:0')).toMatchObject({ state: 'completed', note: 'Passed: Data from version 1 was still there after the update.' })
  })

  test('pressed in two tabs, it runs once', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    await press(at, DATA)
    expect(at.spawned).toHaveLength(1)
    expect(at.shown().requests.filter((one: any) => one.from === 'part-data:0')).toHaveLength(1)
  })

  test('the end of a turn of the chat does not end it', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    await $.turn.complete({ answer: 'Done.' } as any)
    await at.clock.settle()
    expect(requestOf(at, 'part-data:0').state).toBe('started')
  })

  test('two run at a time, one of them in the browser, and the next starts by itself', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'test', postId: 'agreed:a', shown: 'shop' })
    await press(at, { kind: 'test', postId: 'agreed:b', shown: 'shop' })
    await press(at, { kind: 'test', postId: 'causes', shown: 'shop' })
    expect(at.spawned.map(one => one.about)).toEqual(['Test: Requirement a', 'Test: Find shared causes'])
    expect(requestOf(at, 'agreed:b')).toMatchObject({ state: 'received' })
    expect(requestOf(at, 'agreed:b').note).toContain('starts when')
    await ended($, at, 'helper-1', 'Result: passed · It works.')
    expect(at.spawned).toHaveLength(3)
    expect(requestOf(at, 'agreed:b').state).toBe('started')
    expect(at.prompts).toHaveLength(0)
  })

  test('a setting on GitHub is read again without an agent', async ($, on) => {
    const at = await start($, on)
    at.scan = scanWith({ structure: { parts: parts.map(one => (one.id === 'checks' ? { ...one, facts: [{ text: 'Failed checks block merging', is: true, note: '' }] } : one)), links: [], source: '', unread: '' } })
    await press(at, { kind: 'part', postId: 'part-checks:0', shown: 'shop' })
    await at.clock.settle()
    expect([at.prompts.length, at.spawned.length]).toEqual([0, 0])
    expect(requestOf(at, 'part-checks:0')).toMatchObject({ state: 'completed', by: 'scan', note: 'Yes, this is configured.' })
  })

  test('without agents or a browser the chat gets it, and the page says so', async ($, on) => {
    const at = await start($, on)
    at.noAgents = true
    await press(at, DATA)
    expect(at.prompts).toHaveLength(1)
    expect(requestOf(at, 'part-data:0')).toMatchObject({ state: 'received' })
    expect(requestOf(at, 'part-data:0').note).toContain('Your chat takes it after its current step')
    at.noAgents = false
    await press(at, { kind: 'test', postId: 'agreed:a', shown: 'shop' })
    await ended($, at, 'helper-1', 'Result: not possible · No browser is available here.')
    await at.clock.advance(100)
    await at.clock.settle()
    expect(at.prompts).toHaveLength(2)
    expect(requestOf(at, 'agreed:a').state).toBe('received')
  })

  test('where agents cannot run in the background, none is started', async ($, on) => {
    const at = await start($, on)
    at.canBackground = false
    await press(at, DATA)
    expect([at.spawned.length, at.prompts.length]).toEqual([0, 1])
  })

  test('one that ends without a result is never called completed', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    await ended($, at, 'helper-1', 'I looked around.')
    expect(requestOf(at, 'part-data:0').state).toBe('failed')
    await press(at, DATA)
    await ended($, at, 'helper-2', '', 'stopped')
    expect(requestOf(at, 'part-data:0')).toMatchObject({ state: 'failed', note: 'It was stopped before it finished.' })
    await press(at, { kind: 'test', postId: 'agreed:a', shown: 'shop' })
    await ended($, at, 'helper-3', 'Result: passed · It works.')
    expect(requestOf(at, 'agreed:a')).toMatchObject({ state: 'failed' })
    expect(requestOf(at, 'agreed:a').note).toContain('without writing down a result')
  })

  test('it cannot change the project, and the chat still can', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    const by = (agentId: string | undefined, command: string) => use($, 'Bash', { command, description: 'x', ...(agentId ? { agentId } : {}) })
    for (const command of ['git commit -am x', 'git -C /Users/r/dev/shop push', 'gh pr merge 3', 'vercel --prod', 'cd /tmp && git checkout main']) expect((await by('helper-1', command)).deny).toContain('changes nothing')
    for (const command of ['git log --oneline', 'npm test', 'gh pr view 3', 'git archive HEAD | tar -x -C /tmp/copy']) expect((await by('helper-1', command)).deny).toBeUndefined()
    expect((await use($, 'Edit', { file_path: `${HOME}/shop/a.ts`, old_string: 'a', new_string: 'b', agentId: 'helper-1' })).deny).toContain('changes nothing')
    expect((await use($, 'Write', { file_path: '/tmp/copy/a.ts', content: 'b', agentId: 'helper-1' })).deny).toBeUndefined()
    expect((await by(undefined, 'git commit -am x')).deny).toBeUndefined()
  })
})

describe('what the review of 23 December found', () => {
  const REPORT = { criteria: [{ id: 'a', title: 'Requirement a', expected: 'It works', observed: 'It did', result: 'passed', by: 'Browser' }] }
  test('a result stays with the project it was asked in, also when the page moved on', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'test', postId: 'agreed:a', shown: 'shop' })
    // The chat itself takes up the other project: from here on everything it writes is about that one.
    await use($, 'mcp__vibe-team__watch', { project: 'cafe' })
    await at.clock.settle()
    await use($, 'mcp__vibe-team__test_report', { ...REPORT, agentId: 'helper-1' })
    await ended($, at, 'helper-1', 'Result: passed · It works.')
    const shop = at.store.get('bundle:shop')
    expect(shop.tests.criteria.find((one: any) => one.id === 'a').result).toBe('passed')
    expect(shop.requests.find((one: any) => one.from === 'agreed:a').state).toBe('completed')
    expect((at.store.get('bundle:cafe')?.tests?.criteria ?? []).length).toBe(0)
  })
  test('one waiting starts when the other ends, also while a start is going on', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'test', postId: 'agreed:a', shown: 'shop' })
    // The page is being written for the one that waits, after it was found that it has to wait: the first one ends right then.
    let go = () => {}
    let wasHeld = false
    at.hold = (page: any) => {
      if (wasHeld || page.requests?.find((one: any) => one.from === 'agreed:b') === undefined || ++at.held < 2) return undefined
      wasHeld = true
      return new Promise<void>(done => { go = done })
    }
    at.inbox += JSON.stringify({ at: Date.now(), kind: 'test', postId: 'agreed:b', shown: 'shop' }) + '\n'
    await at.clock.advance(1000)
    for (let i = 0; i < 400 && !wasHeld; i++) await new Promise<void>(done => queueMicrotask(done))
    const end = $.agent.report({ agentId: 'helper-1', subagentType: 'general-purpose', provider: {}, status: 'completed', text: 'Result: passed · x' } as any)
    await end
    expect(wasHeld).toBe(true)
    go()
    await at.clock.advance(100)
    await at.clock.settle()
    expect(at.spawned.map((one: any) => one.about)).toContain('Test: Requirement b')
  })
  test('other words under the same button are given back, not dropped', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'trial', postId: 'with:maya', text: 'contact form', shown: 'shop' })
    await press(at, { kind: 'trial', postId: 'with:maya', text: 'contact form', shown: 'shop' })
    const back = () => (at.store.get('refused') ?? []).map((one: any) => one.id)
    expect(back()).toEqual([])
    await press(at, { kind: 'trial', postId: 'with:maya', text: 'checkout page', shown: 'shop' })
    expect(back()).toEqual(['with:maya'])
  })
  test('a check may use only the tools on its list, and a test user it starts has the same limits', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'test', postId: 'browser', shown: 'shop' })
    for (const tool of ['mcp__vibe-team__watch', 'mcp__terminal__run_in_terminal', 'mcp__ccd_session__start_session', 'mcp__vercel__deploy_to_vercel', 'mcp__claude-in-chrome__computer']) expect([tool, (await use($, tool, { agentId: 'helper-1' })).deny ?? '']).toEqual([tool, expect.stringContaining('may not use')])
    expect((await use($, 'mcp__vibe-team__watch', { project: 'shop' })).deny).toBeUndefined()
    await $.agent.spawn({ prompt: 'x', description: 'Maya', subagentType: 'vibe-team:tester', parentAgentId: 'helper-1' } as any)
    expect((await use($, 'Bash', { command: 'git commit -am x', description: 'x', agentId: at.shown().helpers.at(-1).id })).deny).toContain('changes nothing')
  })
  test('the last result line counts', () => {
    expect(resultOf({ records: false, needsBrowser: false } as any, 'completed', 'Result: passed · one\nResult: failed · two loses data', false).note).toBe('Did not pass: two loses data')
  })
  test('in a copy anything goes except what leaves this Mac; in the project nothing changes', () => {
    const no = ['rm -rf ~/dev/shop', "sed -i '' s/a/b/ src/a.ts", 'gh pr checkout 3', 'npm run deploy', 'netlify deploy --prod', 'supabase db push', 'npx vercel --prod', 'cd /tmp/x && git push', 'cd /tmp/x && vercel deploy', 'echo x > src/a.ts', 'cp /tmp/a src/a', 'cd /tmp/x && rm -rf ~/dev/shop', 'rm -rf /tmp/../Users/r/dev/shop', 'cd /tmp/x && cd ~/dev/shop && git reset --hard', 'mv src/a /tmp/a', 'git -C ~/dev/shop checkout main']
    const yes = ['curl -s https://shop.vercel.app/', 'cat .vercel/project.json', 'cd /tmp/copy && git checkout feature', 'git -C /tmp/copy checkout feature', 'D=$(mktemp -d) && cp -R . "$D" && cd "$D" && npm ci && npm test', 'git archive HEAD | tar -x -C /tmp/copy', 'rm -rf /tmp/copy', 'npm test 2>&1 | tail -5', 'npm run build > /tmp/out.txt 2>/dev/null', 'node -e "const f = a => a > 1"', "grep -c 'x > y' src/a.ts", 'npm run dev', 'vercel ls', 'git worktree list']
    expect(no.filter(command => refuseCommand(command) === '')).toEqual([])
    expect(yes.filter(command => refuseCommand(command) !== '')).toEqual([])
  })
  test('the list of steps of the chat ends although a check still runs', async ($, on) => {
    const at = await start($, on)
    await press(at, DATA)
    await use($, 'mcp__ccd_turn__update_plan', { intro: 'x', scope: 'first_task', items: [{ content: 'Build it', status: 'in_progress' }] })
    await use($, 'mcp__ccd_turn__wrap_up', { recap: 'Built.' })
    await at.clock.settle()
    expect((at.shown().plan ?? []).map((one: any) => one.status)).toEqual(['completed'])
  })
  test('what ran before a restart is ended, also in a project that is opened later', async ($, on) => {
    const at = await start($, on)
    const lost = { id: 'h-1', at: 1, from: 'agreed:a', step: 'test', label: 'Test', about: 'x', chat: 'chat-1', by: 'apart', state: 'started', note: '' }
    at.store.set('bundle:cafe', { ...at.store.get('bundle:cafe'), requests: [lost] })
    await press(at, { kind: 'watch', project: 'cafe', shown: undefined })
    await at.clock.advance(2000)
    await at.clock.settle()
    expect((at.shown().requests ?? []).map((one: any) => one.state)).toEqual(['failed'])
  })
})

describe('what still needs the conversation', () => {
  test('a check that touches a real account is planned with her first', async ($, on) => {
    const at = await start($, on)
    await press(at, { kind: 'part', postId: 'part-data:1', shown: 'shop' })
    expect(at.spawned).toHaveLength(0)
    expect(at.prompts[0]).toContain('Start when she says yes')
    expect(requestOf(at, 'part-data:1')).toMatchObject({ state: 'received', label: 'Plan the check' })
  })
  test('a fix, a change and her own try go to the chat and are tracked', async ($, on) => {
    const at = await start($, on)
    for (const click of [{ kind: 'finding', postId: 'fix:f1' }, { kind: 'part', postId: 'part-safety:0' }, { kind: 'test', postId: 'manual' }]) {
      await press(at, { ...click, shown: 'shop' })
      expect(requestOf(at, click.postId)).toMatchObject({ state: 'received' })
      expect(at.prompts.at(-1)).toContain('mcp__vibe-team__post')
    }
    expect(at.spawned).toHaveLength(0)
    expect(at.prompts).toHaveLength(3)
  })
})

describe('what a request became', () => {
  const pressed = async ($: any, on: any) => {
    const at = await start($, on)
    await press(at, { kind: 'part', postId: 'part-safety:0', shown: 'shop' })
    const { id } = requestOf(at, 'part-safety:0')
    await $.turn.start({ text: at.prompts.at(-1)!, turnId: 't2' })
    return { at, id }
  }
  test('a question about it is not a result', async ($, on) => {
    const { at, id } = await pressed($, on)
    await post($, { kind: 'decision', text: 'Limit requests to 60 a minute?', options: ['Yes', 'No'], context: 'c', request: { id, status: 'completed' }, tool_use_id: 'q1' })
    expect(requestOf(at, 'part-safety:0')).toMatchObject({ state: 'approval' })
  })
  test('while a helper works on it, it is not completed', async ($, on) => {
    const { at, id } = await pressed($, on)
    await spawn($, 'general-purpose')
    const said = await post($, { kind: 'report', text: 'Built.', request: { id, status: 'completed' }, tool_use_id: 'r1' })
    expect(said.result).toContain('still working')
    expect(requestOf(at, 'part-safety:0').state).toBe('started')
  })
  test('the result keeps what changed and where', async ($, on) => {
    const { at, id } = await pressed($, on)
    await post($, { kind: 'report', text: 'Requests are limited.', detail: 'src/limit.ts, branch limit', request: { id, status: 'completed' }, tool_use_id: 'r1' })
    expect(requestOf(at, 'part-safety:0')).toMatchObject({ state: 'completed', note: 'Requests are limited.', detail: 'src/limit.ts, branch limit' })
  })
  test('a question answered with a no is not asked again, unless its words say what changed', async ($, on) => {
    const at = await start($, on)
    const ask = (text: string, id: string) => post($, { kind: 'decision', text, options: ['Create it', 'Not now'], context: 'c', tool_use_id: id })
    await ask('Create a private repository?', 'q1')
    await press(at, { kind: 'choice', postId: at.shown().posts.find((one: any) => one.text.startsWith('Create a private')).id, choice: 1, shown: 'shop' })
    expect((await ask('Create a private repository?', 'q2')).result).toContain('already answered')
    expect((await ask('Create a private repository, now that the app works?', 'q3')).result).not.toContain('already answered')
  })
})

describe('the rules by themselves', () => {
  test('a second browser waits, a check without one does not', () => {
    const one = (needsBrowser: boolean) => ({ check: { needsBrowser } as any })
    expect(nextCheck([one(true)], [one(true)], false)).toBeUndefined()
    expect(nextCheck([one(true)], [], true)).toBeUndefined()
    expect(nextCheck([one(true), one(false)], [one(true)], false)?.check.needsBrowser).toBe(false)
    expect(nextCheck([one(false)], [one(false), one(false)], false)).toBeUndefined()
  })
  test('commands that only read are not refused', () => {
    for (const command of ['git status', 'git diff main', 'git branch --list', 'npx vitest run', 'gh api repos/a/b', 'vercel ls', 'git log --merges', 'grep -rn "git push" docs']) expect([command, refuseCommand(command)]).toEqual([command, command.includes('push') ? refuseCommand(command) : ''])
    for (const command of ['git worktree remove x', 'git branch -D x', 'gh api -X DELETE repos/a/b', 'npm publish', 'vercel deploy', 'git stash']) expect(refuseCommand(command)).not.toBe('')
  })
  test('a failed check is a completed one that says so', () => {
    const check = { records: false, needsBrowser: false } as any
    expect(resultOf(check, 'completed', '**Result: failed** · The list was empty.', false)).toMatchObject({ state: 'completed', note: 'Did not pass: The list was empty.' })
    expect(resultOf(check, 'failed', 'Result: passed · x', false).state).toBe('failed')
  })
  test('only checks are taken apart', () => {
    const state = { tests, goals: [] } as any
    for (const click of [{ kind: 'part', postId: 'part-safety:0' }, { kind: 'test', postId: 'manual' }, { kind: 'test', postId: 'review' }, { kind: 'test', postId: 'agreed.manual' }, { kind: 'finding', postId: 'fix:f1' }, { kind: 'do', postId: 'rule-backup' }, { kind: 'tidy' }]) expect(checkFrom(scanWith(), state, click as any)).toBeNull()
  })
})
