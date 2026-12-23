import { describe, expect, mock, test } from 'claude-code/testing'

import { canWrite, filesBy, foldersIn, linkOf, mergeRecord, loggedFor, noteAct, ofProject } from '../hooks/record'

const scan = {
  project: 'shop', path: '/Users/r/dev/shop', ok: true, problems: [], where: 'laptop', versions: 4, live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: null },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 }, prs: [], collisions: [], laptopOnly: [], recentMerges: [],
  cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 }, hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [],
  say: { syncMain: 's', tidy: 't', doNote: '{advice}' }, library: { total: 1, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
}
const LINK = 'local_342fbe25-9bdf-43b6-8347-c193e492684f'

function world(on: any, kept: Record<string, unknown> = {}) {
  const seen = { page: [] as any[], asked: [] as string[][], changed: [] as string[], records: [] as any[] }
  const clock = mock.clock(on)
  on('store.set', { key: 'agents:shop' }, (_: any, e: any, next: any) => { seen.records = e.value; return next(e) })
  mock.store(on, { project: '~/dev/shop', inboxOffset: 0, ...kept })
  on('session.id', () => ({ value: 'chat-1-long' }))
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [] }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'helper-1' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('fs.stat', () => ({ deny: 'no such file' }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'publish.py') seen.page.push(JSON.parse(argv.at(-1) ?? ''))
    if (script === 'changed.py') seen.asked.push(argv.slice(argv.indexOf('-B') + 2))
    const stdout = script === 'scan.py' ? JSON.stringify(scan) : script === 'changed.py' ? JSON.stringify({ files: seen.changed, isAll: true }) : argv[0] === 'printenv' ? `${LINK}\n`
      : script === 'projects.py' ? (argv.includes('--folder') ? JSON.stringify('/Users/r/dev') : JSON.stringify(argv.at(-1)?.endsWith('.py') ? ['shop'] : { ok: true })) : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock })
}
const open = ($: any) => $.prompt.submit({ text: 'vibe coding, open the panel', wait: false, origin: { kind: 'composer' } })
const spawn = ($: any) => $.agent.spawn({ tool_use_id: 't', prompt: 'Draw three looks', description: 'Art Director: three looks', subagentType: 'general-purpose', provider: {}, parentModel: 'm', background: true, fork: false } as any)
const use = ($: any, tool: string, input: Record<string, unknown>) => $.tool.call({ tool, agentId: 'helper-1', ...input } as any)
const later = async (at: any) => { await at.clock.advance(10_000); await at.clock.settle() }
const helper = (at: any) => at.records.find((one: any) => one.id === 'helper-1')

describe('the record of an agent', () => {
  test('what it was asked, did, changed and reported outlives its run', async ($, on) => {
    const at = world(on)
    await open($)
    await spawn($)
    await use($, 'Edit', { file_path: '/Users/r/dev/shop/art/a.css', old_string: 'a', new_string: 'b' })
    at.changed = ['/Users/r/dev/shop/art/look-1.html', '/Users/r/dev/shop/src/other.ts']
    await use($, 'Bash', { command: 'cat > /Users/r/dev/shop/art/look-1.html <<E\nE', description: 'Draw the first look' })
    await later(at)
    expect(at.asked[0]?.slice(2)).toEqual(['/Users/r/dev/shop'])
    await $.agent.report({ agentId: 'helper-1', subagentType: 'general-purpose', provider: {}, status: 'completed', text: 'Three looks are ready.' } as any)
    await later(at)
    expect(helper(at)).toMatchObject({ name: 'Art Director: three looks', prompt: 'Draw three looks', project: 'shop', chat: 'chat-1-l', link: `claude://claude.ai/epitaxy/${LINK}`, end: 'completed', result: 'Three looks are ready.' })
    expect(helper(at).files.map((one: any) => [one.path.split('/').pop(), one.how])).toEqual([['a.css', 'edit'], ['look-1.html', 'command'], ['other.ts', 'during']])
    expect(helper(at).acts.map((one: any) => one.what)).toContain('Draw the first look')
    // The report is long and only the record needs it: it is not in what every chat and the page read each time.
    expect(JSON.stringify(at.page.at(-1))).not.toContain('Three looks are ready.')
  })
  test('agents of other chats stay, and one still at work is not the one dropped', async ($, on) => {
    const old = Array.from({ length: 24 }, (_, index) => ({ id: `old-${index}`, isMain: false, name: 'Old', type: 'x', prompt: '', project: 'shop', chat: 'gone', link: '', since: index + 1, ...(index === 0 ? {} : { end: 'completed', endedAt: index + 2 }), acts: [], files: [] }))
    const at = world(on, { 'agents:shop': old })
    await open($)
    await spawn($)
    await later(at)
    const ids = at.records.map((one: any) => one.id)
    expect([ids.length, ids.includes('helper-1'), ids.includes('old-0'), ids.includes('old-1')]).toEqual([24, true, true, false])
  })
})

describe('which files a command wrote', () => {
  test('one that only looks is not followed by a search', () => {
    for (const looks of ['git status', 'cd /a && git -C /a log --oneline | head -3', 'grep -n x a.ts 2>/dev/null', 'ls 2>&1 | wc -l', 'cat a.md']) expect([looks, canWrite(looks)]).toEqual([looks, false])
    for (const writes of ['cat > a.html <<E', 'python3 make.py', 'cd /a && npm run build', 'echo x >> a.md', 'git checkout main', 'find . -name x -delete', 'sed -i "" s/a/b/ x']) expect([writes, canWrite(writes)]).toEqual([writes, true])
  })
  test('the folders it works in, and never one outside the projects', () => {
    expect(foldersIn('cd /Users/r/dev/shop/.claude/worktrees/look && cp a "/Users/r/dev/cafe/b" /etc/c', '/Users/r/dev', '/Users/r/dev/shop/src')).toEqual(['/Users/r/dev/shop', '/Users/r/dev/shop/.claude/worktrees/look', '/Users/r/dev/cafe'])
    expect(foldersIn('python3 x.py', '/Users/r/dev', '/tmp')).toEqual([])
  })
  test('a file it does not name is only said to have changed meanwhile', () => {
    expect(filesBy('cp x a.png', ['/p/a.png', '/p/b.png'], 5).map(one => one.how)).toEqual(['command', 'during'])
  })
  test('one it only reads or runs is not its own: another agent can be writing it at that moment', () => {
    const how = (command: string) => filesBy(command, ['/p/src/app.js'], 5)[0]?.how
    for (const reads of ['node app.js --check', 'cp src/app.js /tmp/b.js', 'npm test -- app.js', 'python3 make.py < src/app.js', 'node x.js && cat app.js', 'echo x > app.js.bak', 'tee log < app.js.txt', 'mv a.js my-app.js']) expect([reads, how(reads)]).toEqual([reads, 'during'])
    for (const writes of ['cat > src/app.js <<E', 'echo x >> "/p/src/app.js"', 'build -o app.js', 'cat a | tee app.js', 'cp a.js src/app.js && ls', "sed -i '' s/a/b/ src/app.js", "python3 -c \"open('src/app.js', 'w').write('')\"", 'touch app.js']) expect([writes, how(writes)]).toEqual([writes, 'command'])
  })
  test('a file of another project is not part of what was made here', () => {
    const file = (path: string) => ({ path, at: 1, how: 'edit' as const })
    expect(ofProject([file('/Users/r/dev/shop/a'), file('/Users/r/dev/cafe/b'), file('/tmp/c')], '/Users/r/dev', 'shop').map(one => one.path)).toEqual(['/Users/r/dev/shop/a', '/tmp/c'])
  })
  test('a main agent that goes to another project starts a new log there', () => {
    noteAct('m', 'Draw the shop', 1, false)
    expect(loggedFor('m', 'shop').acts.length).toBe(1)
    expect(loggedFor('m', 'cafe').acts).toEqual([])
    noteAct('m', 'Paint the cafe', 2, false)
    expect(loggedFor('m', 'cafe').acts.map(one => one.what)).toEqual(['Paint the cafe'])
  })
})

describe('two readings of one agent', () => {
  const record = (more: Record<string, unknown>) => ({ id: 'a', isMain: false, name: 'A', type: 'x', prompt: 'Do it', project: 'shop', chat: 'c', link: '', since: 5, acts: [], files: [], ...more }) as any
  test('nothing that was saved is lost, and a repeated act is one line', () => {
    const was = record({ result: 'Done', since: 2, acts: [{ at: 3, what: 'Read a' }, { at: 4, what: 'Run tests' }], files: [{ path: '/a', at: 3, how: 'edit' }] })
    const both = mergeRecord(was, record({ acts: [{ at: 9, what: 'Run tests', times: 2 }], files: [{ path: '/a', at: 9, how: 'during' }] }))
    expect(both).toMatchObject({ since: 2, result: 'Done', acts: [{ at: 3, what: 'Read a' }, { at: 9, what: 'Run tests', times: 2 }], files: [{ path: '/a', at: 3, how: 'edit' }] })
  })
  test('only the app’s own name of a chat becomes a link', () => {
    expect(linkOf(` ${LINK}\n`)).toBe(`claude://claude.ai/epitaxy/${LINK}`)
    for (const wrong of ['', 'local_x', `${LINK}/../x`, 'https://a.example']) expect(linkOf(wrong)).toBe('')
  })
})
