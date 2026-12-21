// A chat with Vibe Team opens a new chat for her work: does the new one join the page, and does the old one let the work go?
// Nothing here starts a real chat: the app's tool is a stand-in that keeps what it was sent.
import { describe, expect, mock, test } from 'claude-code/testing'
import { briefWithPanel, NEW_CHAT_TOOL, WAKE } from '../hooks/handover'

const SHOP = '/Users/mac/dev/shop'
const scan = {
  project: 'shop', path: SHOP, ok: true, problems: [], where: 'local', versions: 1,
  live: null, laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 },
  prs: [], collisions: [], laptopOnly: [], recentMerges: [], cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 },
  hardCodedColours: 0, hasStyles: true, issues: { total: 0, closed: 0 }, tasks: [], steps: [], library: { total: 14, drafts: 0 }, scannedAt: 'now',
}

function world(on: any) {
  const seen = { started: [] as any[] }
  mock.clock(on)
  mock.store(on, { project: '~/dev/shop', inboxOffset: 0 })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: SHOP }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'session' }] }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === NEW_CHAT_TOOL) seen.started.push(e)
    return { result: { ok: true } }
  })
  on('fs.stat', () => ({ deny: 'no such file' }))
  on('process.run', (_: any, e: any) => {
    const script = [...e.argv].find((part: string) => part.endsWith('.py'))?.split('/').pop()
    const stdout = script === 'scan.py' ? JSON.stringify(scan) : script === 'projects.py' ? JSON.stringify({ ok: true }) : e.argv[0] === 'cat' ? '---\nname: x\n---\nInstructions' : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return seen
}

const open = ($: any) => $.prompt.submit({ text: 'vibe coding, open the panel', wait: false, origin: { kind: 'composer' } })
const start = ($: any, more: Record<string, unknown> = {}) =>
  $.tool.call({ tool: NEW_CHAT_TOOL, title: 'Add a blog to the shop', prompt: 'Build the blog: one post page, then the list, then the editor.', initiation: 'user_asked', context: 'fresh', ...more } as any)
const told = (answer: any) => (answer.context ?? []).join('\n')

describe('the new chat', () => {
  test('wakes Vibe Team and knows the project, from its first message', async ($, on) => {
    const seen = world(on)
    await open($)
    await start($)
    const brief = String(seen.started[0].prompt)
    expect(brief.startsWith(WAKE)).toBe(true)
    expect(brief).toMatch(/The project: shop, at (~|\/Users\/mac)\/dev\/shop\./)
    expect(brief).toContain('Build the blog')
  })

  test('a brief that already opens the panel is not told twice', () => {
    const brief = briefWithPanel(`Vibe coding, open the panel. Build it in ${SHOP}.`, { name: 'shop', path: SHOP }, '')
    expect(brief).toBe(`Vibe coding, open the panel. Build it in ${SHOP}.`)
  })

  test('nothing is changed while Vibe Team sleeps in this chat', async ($, on) => {
    const seen = world(on)
    await start($)
    expect(seen.started[0].prompt).toBe('Build the blog: one post page, then the list, then the editor.')
  })
})

describe('the chat that opened it', () => {
  test('is told the work is no longer its own, and the page says where it went', async ($, on) => {
    world(on)
    await open($)
    const answer = await start($)
    expect(told(answer)).toContain('Do not do any of it here')
    expect(told(answer)).toContain('"Add a blog to the shop"')
  })

  test('a start that waits for her choice moves nothing until she chose', async ($, on) => {
    world(on)
    await open($)
    const answer = await start($, { initiation: 'offer' })
    expect(told(answer)).toContain('if she chose a new session')
  })

  test('a card she may start later moves nothing', async ($, on) => {
    world(on)
    await open($)
    const answer = await start($, { initiation: 'own_initiative' })
    expect(told(answer)).toBe('')
  })
})
