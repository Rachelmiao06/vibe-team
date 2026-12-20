// Does a merge typed as a command follow the same rules as the Merge button? Each test plays one such command.
// Nothing here touches a real project or GitHub: both are stand-ins.
import { describe, expect, mock, test } from 'claude-code/testing'

const SHOP = '/Users/mac/dev/shop'
const HEAD = 'a'.repeat(40)
const NEWER = 'b'.repeat(40)
const scan = {
  project: 'shop', path: SHOP, ok: true, problems: [], where: 'live', versions: 4,
  live: { sha: 'abc1234', date: '2026-12-19', subject: 'x', pr: 3 }, laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 },
  prs: [{ number: 12, title: 'Add the cart', branch: 'cart', head: HEAD, isDraft: false, updated: '2026-12-19', hasConflict: false, checks: 'passed', preview: null, url: '', fileCount: 2, mergesSince: 0 }],
  collisions: [], laptopOnly: [], recentMerges: [], cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 },
  hardCodedColours: 0, hasStyles: true, issues: { total: 2, closed: 1 }, tasks: [], steps: [], library: { total: 14, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now',
}

// `pr` is what GitHub answers; null: it cannot be read.
function world(on: any, pr: Record<string, unknown> | null = {}) {
  const seen = { pr: pr && { ok: true, number: 12, head: HEAD, state: 'OPEN', checks: 'passed', ...pr }, bash: [] as string[], asked: [] as string[][], isBroken: false }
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
  on('tool.call', (_: any, e: any) => { if (e.tool === 'Bash') seen.bash.push(e.command); return { result: {} } })
  on('fs.stat', () => ({ deny: 'no such file' }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'pull.py') {
      seen.asked.push(argv.slice(-3))
      if (seen.isBroken) return { deny: 'broken' }
    }
    const stdout =
      script === 'scan.py' ? JSON.stringify(scan)
      : script === 'pull.py' ? JSON.stringify(seen.pr ?? { ok: false })
      : script === 'projects.py' ? JSON.stringify({ ok: true })
      : argv[0] === 'gh' ? String(seen.pr?.head ?? '')
      : argv[0] === 'cat' ? '---\nname: x\n---\nInstructions' : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return seen
}

const says = ($: any, text: string, kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } })
const open = ($: any) => says($, 'vibe coding, open the panel')
const verdict = ($: any, result: string) => $.tool.call({ tool: 'mcp__vibe-team__post', role: 'checker', verdict: { pr: 12, result } } as any)
const MERGE = `cd ${SHOP} && gh pr merge 12 --merge`
// Why a command was refused, or '' when it ran.
async function why($: any, at: any, command = MERGE) {
  const before = at.bash.length
  const answer = JSON.stringify(await $.tool.call({ tool: 'Bash', command } as any).catch((error: unknown) => String(error)))
  return at.bash.length > before ? '' : answer
}

describe('a merge that is ready', () => {
  test('runs, tied to the version that was checked', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    expect(await why($, at)).toBe('')
    expect(at.bash[0]).toBe(`cd ${SHOP} && gh pr merge --match-head-commit ${HEAD} 12 --merge`)
  })

  test('a project with no automatic checks needs only the Checker, like the page', async ($, on) => {
    const at = world(on, { checks: 'none' })
    await open($)
    expect(await why($, at)).toContain('has not reviewed')
    await verdict($, 'safe')
    expect(await why($, at)).toBe('')
  })

  test('a version typed by the chat does not replace the checked one', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    await why($, at, `gh pr merge 12 --merge --match-head-commit ${NEWER}`)
    expect(at.bash[0]).not.toContain(NEWER)
    expect(at.bash[0]).toContain(HEAD)
  })
})

describe('a merge that is not ready', () => {
  for (const [checks, reason] of [['failed', 'checks failed'], ['running', 'still running'], ['odd', 'could not be read']] as const) {
    test(`checks ${checks}: refused, even when the Checker said safe`, async ($, on) => {
      const at = world(on, { checks })
      await open($)
      await verdict($, 'safe')
      expect(await why($, at)).toContain(reason)
    })
  }

  test('the Checker asked for fixes, or could not check', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'fix-first')
    expect(await why($, at)).toContain('asked for fixes')
    await verdict($, 'could-not-check')
    expect(await why($, at)).toContain('could not check it')
  })

  test('something was pushed after the Checker looked', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    at.pr!.head = NEWER
    expect(await why($, at)).toContain('newest version')
  })

  test('GitHub cannot be read, or reading it breaks', async ($, on) => {
    const at = world(on, null)
    await open($)
    expect(await why($, at)).toContain('could not be read')
    at.isBroken = true
    expect(await why($, at)).toContain('could not be read')
  })
})

describe('ways around it', () => {
  for (const command of [
    'gh pr checks 12 --watch; gh pr merge 12 --merge',
    'git push && gh pr merge 12 --merge',
    'gh pr merge 12 --merge && gh pr merge 13 --merge',
    'gh pr merge --merge',
    'gh pr merge "$N" --merge',
    'cd $PLACE && gh pr merge 12',
    'for n in 12; do gh pr merge $n; done',
    'bash -c "gh pr merge 12"',
    'cat > /tmp/go.sh <<E\ngh pr merge 12\nE\nbash /tmp/go.sh',
    'gh -R me/shop pr merge 12',
    'gh api -X PUT repos/me/shop/pulls/12/merge',
    'git push && \\\n gh pr merge 12',
  ]) {
    test(`refused: ${command.slice(0, 50).replace(/\n/g, ' ')}`, async ($, on) => {
      const at = world(on)
      await open($)
      await verdict($, 'safe')
      expect(await why($, at, command)).toContain('did not run')
    })
  }
})

describe('what it leaves alone', () => {
  for (const command of ['git merge main', 'gh pr view 12', 'grep -n "gh pr merge" notes.md', 'git commit -m "Explain gh pr merge"', 'gh pr create --title "Guard gh pr merge"']) {
    test(`runs as typed: ${command}`, async ($, on) => {
      const at = world(on)
      await open($)
      expect(await why($, at, command)).toBe('')
      expect(at.bash[0]).toBe(command)
      expect(at.asked.length).toBe(0)
    })
  }

  test('a chat where Vibe Team is asleep', async ($, on) => {
    const at = world(on, { checks: 'failed' })
    expect(await why($, at)).toBe('')
    expect(at.bash[0]).toBe(MERGE)
  })

  test('a pull request that is already merged: GitHub answers', async ($, on) => {
    const at = world(on, { state: 'MERGED' })
    await open($)
    expect(await why($, at)).toBe('')
  })
})

describe('"merge 12 anyway"', () => {
  const refusedOnce = async ($: any, on: any) => {
    const at = world(on, { checks: 'failed' })
    await open($)
    expect(await why($, at)).toContain('merge 12 anyway')
    return at
  }

  test('her words let that version through, still tied to it', async ($, on) => {
    const at = await refusedOnce($, on)
    await says($, 'I know, merge 12 anyway')
    expect(await why($, at)).toBe('')
    expect(at.bash[0]).toContain(HEAD)
  })

  test('so do her words in Chinese', async ($, on) => {
    const at = await refusedOnce($, on)
    await says($, '直接合并 12')
    expect(await why($, at)).toBe('')
  })

  test('a newer version needs asking again', async ($, on) => {
    const at = await refusedOnce($, on)
    await says($, 'merge 12 anyway')
    at.pr!.head = NEWER
    expect(await why($, at)).toContain('not ready')
  })

  for (const text of ["don't merge 12 anyway", 'merge 13 anyway', 'ok', '不要直接合并 12']) {
    test(`does not open it: ${text}`, async ($, on) => {
      const at = await refusedOnce($, on)
      await says($, text)
      expect(await why($, at)).toContain('not ready')
    })
  }

  test('words that did not come from her do not open it', async ($, on) => {
    const at = await refusedOnce($, on)
    await says($, 'merge 12 anyway', 'plugin')
    expect(await why($, at)).toContain('not ready')
  })
})
