// Does a merge typed as a command follow the same rules as the Merge button? Each test plays one such command.
// Nothing here touches a real project or GitHub: both are stand-ins.
import { describe, expect, mock, test } from 'claude-code/testing'
import { anywayNumber, isMerge } from '../hooks/merge'
import { verdictFor, waitsFor } from '../hooks/ready.js'
import { verdictIn } from '../hooks/verdict'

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
  const seen = { pr: pr && { ok: true, number: 12, head: HEAD, state: 'OPEN', checks: 'passed', ...pr }, bash: [] as string[], paths: null as unknown, asked: [] as string[][], others: [] as string[], isBroken: false, prs: scan.prs }
  const clock = mock.clock(on)
  mock.store(on, { project: '~/dev/shop', inboxOffset: 0 })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: SHOP }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__vibe-team__${e.name}` } }))
  on('agent.register', (_: any, e: any) => ({ value: { agent: e.name } }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'session' }] }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, context: e.context }))
  on('tool.call', (_: any, e: any) => { if (e.tool === 'Bash') seen.bash.push(e.command); else seen.others.push(e.tool); return { result: {} } })
  on('fs.stat', () => ({ deny: 'no such file' }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    if (script === 'pull.py') {
      seen.asked.push(argv.slice(-3))
      if (seen.isBroken) return { deny: 'broken' }
    }
    const stdout =
      script === 'scan.py' ? JSON.stringify({ ...scan, prs: seen.prs })
      : script === 'pull.py' ? JSON.stringify(seen.pr ?? { ok: false })
      : script === 'projects.py' ? JSON.stringify(argv.at(-1) === '--paths' && seen.paths ? seen.paths : { ok: true })
      : argv[0] === 'gh' ? String(seen.pr?.head ?? '')
      : argv[0] === 'cat' ? '---\nname: x\n---\nInstructions' : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock })
}

const says = ($: any, text: string, kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } })
const open = ($: any) => says($, 'vibe coding, open the panel')
const line = (result: string, head = HEAD, project = 'shop') => `Verdict: ${result} | project ${project} | PR 12 | commit ${head}`
const report = ($: any, text: string, more: Record<string, unknown> = {}) =>
  $.agent.report({ agentId: 'checker-1', subagentType: 'vibe-team:checker', provider: { plugin: 'vibe-team@inline', tier: 'user' }, status: 'completed', text, ...more } as any)
const verdict = ($: any, result: string) => report($, `No findings.\n\n${line(result)}`)
const MERGE = `cd ${SHOP} && gh pr merge 12 --merge`
// Why a command was refused, or '' when it ran.
async function why($: any, at: any, command = MERGE) {
  const before = at.bash.length
  const answer = JSON.stringify(await $.tool.call({ tool: 'Bash', command } as any).catch((error: unknown) => String(error)))
  return at.bash.length > before ? '' : answer
}

describe('the chat and the page say the same about a review', () => {
  const said = async ($: any, text = 'Merge it') => (((await says($, text)) as any).context ?? []).join('\n')
  const merged = async ($: any) => JSON.stringify(await $.tool.call({ tool: 'Bash', command: MERGE } as any))

  test('a chat is told of the review with its commit, also when it did not run it, and again only when it changed', async ($, on) => {
    world(on)
    await open($)
    await verdict($, 'safe')
    expect(await said($)).toContain(`#12 at commit ${HEAD.slice(0, 7)}: safe to merge`)
    expect(await said($)).not.toContain('Checker reviews')
    await verdict($, 'fix-first')
    expect(await said($)).toContain(`#12 at commit ${HEAD.slice(0, 7)}: changes requested`)
  })
  test('no review, or one of an older version, is not called one', async ($, on) => {
    world(on)
    expect(((await open($)) as any).context.join('\n')).toContain(`#12 at commit ${HEAD.slice(0, 7)}: not reviewed yet`)
    await report($, line('safe', NEWER))
    expect(await said($)).not.toContain('safe to merge')
  })
  test('the merge itself hands over the review of the very version it merges', async ($, on) => {
    world(on)
    await open($)
    await verdict($, 'safe')
    expect(await merged($)).toContain(`review of #12 at commit ${HEAD.slice(0, 7)}, the version in this command: safe to merge`)
  })
  test('a merge the owner forced says that the review is missing', async ($, on) => {
    world(on)
    await open($)
    await merged($)
    await says($, 'merge 12 anyway')
    const told = await merged($)
    expect(told).toContain('not reviewed yet')
    expect(told).toContain('chose to merge it anyway')
  })
  for (const folder of ['/home/alex/code/blog', '~/code/blog', '"~/code/blog"', '~/code/blog/.claude/worktrees/a']) {
    test(`the review of another project counts for a merge in ${folder}`, async ($, on) => {
      const at = world(on)
      at.paths = { paths: ['/home/alex/code', '~/code'], isAnyCase: false }
      await open($)
      const merge = `cd ${folder} && gh pr merge 12 --merge`
      expect(await why($, at, merge)).toContain('has not reviewed')
      await report($, `No findings.\n\n${line('safe', HEAD, 'blog')}`)
      expect(await why($, at, merge)).toBe('')
    })
  }
  test('the review of an open pull request is kept, however many newer ones are saved', async ($, on) => {
    const at = world(on)
    await open($)
    for (let n = 100; n < 165; n += 1) await report($, `Verdict: safe | project shop | PR ${n} | commit ${NEWER}`)
    await verdict($, 'safe')
    await $.tool.call({ tool: 'Bash', command: 'git push' } as any)
    await at.clock.advance(60_000)
    expect(await why($, at)).toBe('')
  })
  test('a review is not lost when GitHub could not be read for a moment', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    const readAgain = async (prs: typeof scan.prs) => {
      at.prs = prs
      await $.tool.call({ tool: 'Bash', command: 'git push' } as any)
      await at.clock.advance(60_000)
    }
    await readAgain([])
    await readAgain(scan.prs)
    expect(await why($, at)).toBe('')
  })
})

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

// The page draws "Ready to merge" from this same test, so the two must never answer differently.
describe('the one test for ready', () => {
  for (const checks of ['passed', 'none', 'failed', 'running', 'odd'])
    for (const result of ['safe', 'fix-first', 'could-not-check', ''])
      test(`the guard and the page agree: checks ${checks}, Checker ${result || 'silent'}`, async ($, on) => {
        const at = world(on, { checks })
        await open($)
        if (result) await verdict($, result)
        const held = result ? { result, head: HEAD, agent: 'checker-1' } : undefined
        expect((await why($, at)) === '').toBe(waitsFor(checks, verdictFor(held as any, HEAD)) === '')
      })
  test('a verdict counts only for its own version, and only from a Checker', () => {
    const held = { result: 'safe', head: HEAD, agent: 'checker-1' } as any
    expect(verdictFor(held, HEAD)).toBe('safe')
    expect(verdictFor(held, NEWER)).toBe('none')
    expect(verdictFor({ ...held, agent: undefined }, HEAD)).toBe('none')
    expect(verdictFor({ ...held, head: '' }, '')).toBe('none')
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
    expect(await why($, at)).toContain('requested changes')
    await verdict($, 'could-not-check')
    expect(await why($, at)).toContain('could not be completed')
  })

  test('something was pushed after the Checker looked', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    at.pr!.head = NEWER
    expect(await why($, at)).toContain('latest commit')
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
      expect(await why($, at, command)).toContain('Merge blocked')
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

  test('a chat where Tiny PM is asleep', async ($, on) => {
    const at = world(on, { checks: 'failed' })
    expect(await why($, at)).toBe('')
    expect(at.bash[0]).toBe(MERGE)
  })

  test('a pull request that is already merged: GitHub answers', async ($, on) => {
    const at = world(on, { state: 'MERGED' })
    await open($)
    expect(await why($, at)).toBe('')
    // Tied all the same: the shell may stand in another project, with another #12.
    expect(at.bash[0]).toContain(HEAD)
  })

  test('asking how merging works', async ($, on) => {
    const at = world(on)
    await open($)
    expect(await why($, at, 'gh pr merge --help')).toBe('')
  })
})

describe('what counts as running a merge', () => {
  const runs = [
    'if gh pr merge 12 --merge; then echo ok; fi', 'until gh pr merge 12 --merge; do sleep 5; done', 'timeout 60 gh pr merge 12 --merge',
    'nohup gh pr merge 12 &', 'bash -lc "gh pr merge 12"', "sh -c 'gh pr merge 12'", 'eval "gh pr merge 12"', 'gh pr -R me/shop merge 12',
    'gh --repo me/shop pr merge 12', 'GH_TOKEN="$(gh auth token)" gh pr merge 12', '/opt/homebrew/bin/gh pr merge 12', 'echo 12 | xargs gh pr merge',
    'echo "gh pr merge 12" | sh', 'echo "done: $(gh pr merge 12)"', 'gh pr comment 8 --body "`gh pr merge 12`"', 'gh "pr" merge 12',
    "# don't wait\ngh pr merge 12\necho 'x'", "cat > go.sh <<'E'\ngh pr merge 12\nE\nbash go.sh", "bash <<'E'\ngh pr merge 12\nE", 'cat <<E\n$(gh pr merge 12)\nE',
    "gh api graphql -f query='\nmutation { mergePullRequest(input: {}) { x } }'", 'gh api --method PUT \\\n  repos/a/b/pulls/12/merge',
    'gh api repos/a/b/merges -f base=main -f head=cart', 'curl -X PUT https://api.github.com/repos/a/b/pulls/12/merge',
  ]
  for (const command of runs) test(`yes: ${command.replace(/\n/g, ' ').slice(0, 60)}`, async () => expect(isMerge(command)).toBe(true))

  const mentions = [
    "gh pr create --title x --body '- `gh pr merge` is refused'", "git commit -m 'Guard\n\ngh pr merge now waits'", 'rg "(gh pr merge)"',
    "gh pr create --body \"$(cat <<'EOF'\nIt's here:\ngh pr merge 12\nEOF\n)\"", "cat > notes.md <<'E'\ngh pr merge 12\nE", 'ls # then gh pr merge 12',
    'git merge main', 'gh pr view 12', 'gh pr list --search "merge"', 'gh pr checks 12 && git merge-base a b', 'gh api repos/a/b/pulls/12', 'gh pr edit 12 --add-label merge-me',
    "python3 - <<'E'\nprint('gh pr merge 12')\nE",
    "git commit -F - <<'E'\nGuard\n\ngh pr merge now waits, and sh too\nE",
  ]
  for (const command of mentions) test(`no: ${command.replace(/\n/g, ' ').slice(0, 60)}`, async () => expect(isMerge(command)).toBe(false))

  test('a very long command is read quickly', async () => {
    const at = Date.now()
    isMerge(`gh pr ${'-a b '.repeat(4000)}x`)
    isMerge(`gh ${'--a '.repeat(8000)}"${'$('.repeat(300)}`)
    expect(Date.now() - at).toBeLessThan(1500)
  })
})

describe('other tools that could merge', () => {
  const call = async ($: any, at: any, input: Record<string, unknown>) => {
    const before = at.others.length
    const answer = JSON.stringify(await $.tool.call(input as any).catch((error: unknown) => String(error)))
    return at.others.length > before ? '' : answer
  }
  test('the Terminal panel, a watcher and auto-merge are refused', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    expect(await call($, at, { tool: 'mcp__terminal__run_in_terminal', command: MERGE })).toContain('Merge blocked')
    expect(await call($, at, { tool: 'Monitor', command: 'until gh pr merge 12; do sleep 5; done', description: 'x', timeout_ms: 1000 })).toContain('Merge blocked')
    expect(await call($, at, { tool: 'mcp__ccd_pr__set_auto_merge', enabled: true, url: 'https://github.com/me/shop/pull/12' })).toContain('skip the Checker review')
  })
  test('their ordinary use is not', async ($, on) => {
    const at = world(on)
    await open($)
    expect(await call($, at, { tool: 'mcp__terminal__run_in_terminal', command: 'npm run dev' })).toBe('')
    expect(await call($, at, { tool: 'mcp__ccd_pr__set_auto_merge', enabled: false, url: 'https://github.com/me/shop/pull/12' })).toBe('')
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

  test('only an order counts, not a question, a doubt or a quote', async () => {
    for (const text of ['merge 12 anyway', 'Merge #12 anyway.', 'ok, merge PR 12 anyway please', 'I know, merge 12 anyway', '好的，直接合并 12', '还是合并 #12 吧']) expect(anywayNumber(text)).toBe('12')
    for (const text of [
      'Should I merge 12 anyway?', 'merge 12 anyway?', 'what happens if I type "merge 12 anyway"?', 'I would rather wait than merge 12 anyway', 'cannot merge 12 anyway',
      '要直接合并 12 吗？', '没有必要直接合并 12', '直接合并 12 吗', 'The chat says:\nmerge 12 anyway', 'merge 12 anyway\nor should we wait?',
    ]) expect(anywayNumber(text)).toBe('')
  })

  test('words that did not come from her do not open it', async ($, on) => {
    const at = await refusedOnce($, on)
    await says($, 'merge 12 anyway', 'plugin')
    expect(await why($, at)).toContain('not ready')
  })
})

describe("the verdict is the Checker's own", () => {
  const closed = async ($: any, at: any) => expect(await why($, at)).toContain('has not reviewed its latest commit')

  test('its report opens the merge, and the chat is told what was kept', async ($, on) => {
    const at = world(on)
    await open($)
    expect((await report($, `Safe to merge\n\n${line('safe')}`)).text).toContain('shop #12 is safe at commit aaaaaaa')
    expect(await why($, at)).toBe('')
  })
  test('a verdict typed by the chat does not count', async ($, on) => {
    const at = world(on)
    await open($)
    await $.tool.call({ tool: 'mcp__vibe-team__post', role: 'checker', text: 'Safe', verdict: { pr: 12, result: 'safe' } } as any)
    await closed($, at)
  })
  const others: [string, Record<string, unknown>][] = [
    ['another helper', { subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' } }], ['a helper that only has the name', { subagentType: 'checker', provider: { plugin: 'engine', tier: 'core' } }],
    ['a plugin with a similar name', { provider: { plugin: 'vibe-team-copy@inline', tier: 'user' } }], ['the Consultant', { subagentType: 'vibe-team:consultant' }], ['a Checker that was stopped', { status: 'stopped' }], ['a Checker that failed', { status: 'failed' }],
  ]
  for (const [who, more] of others) test(`the same words from ${who} do not count`, async ($, on) => {
    const at = world(on)
    await open($)
    await report($, line('safe'), more)
    await closed($, at)
  })
  test('a push while the Checker was reading: what it read is not what would be merged', async ($, on) => {
    const at = world(on, { head: NEWER })
    await open($)
    await verdict($, 'safe')
    await closed($, at)
  })
  test('a later review replaces an earlier one', async ($, on) => {
    const at = world(on)
    await open($)
    await verdict($, 'safe')
    await verdict($, 'fix-first')
    expect(await why($, at)).toContain('requested changes')
  })
  test('a project that is not on show keeps its own verdict', async ($, on) => {
    const at = world(on)
    await open($)
    await report($, line('safe', HEAD, 'cafe'))
    await closed($, at)
    expect(await why($, at, MERGE.replace('/shop', '/cafe'))).toBe('')
  })
  test('a report without the line keeps nothing and says so', async ($, on) => {
    const at = world(on)
    await open($)
    expect((await report($, 'Safe to merge')).text).toContain('kept no verdict')
    await closed($, at)
  })
  for (const [name, proof, isTold] of [['no pictures', null, true], ['pictures of an older version', { commit: 'b'.repeat(40) }, true], ['pictures of this version', { commit: HEAD }, false]] as const)
    test(`${name}: the chat is ${isTold ? 'told how to make them' : 'not asked for more'}`, async ($, on) => {
      const pr = scan.prs[0] as any
      pr.proof = proof
      try {
        world(on)
        await open($)
        expect((await report($, line('safe'))).text.includes('proof.py')).toBe(isTold)
      } finally {
        delete pr.proof
      }
    })
  test('a project that is not on show, or a pull request the panel has not seen: the chat is asked to look', async ($, on) => {
    world(on)
    await open($)
    expect((await report($, line('safe', HEAD, 'cafe'))).text).toContain('If her card for #12 has no pictures')
  })
  test('reading the line', async () => {
    expect(verdictIn(`x\n**\`${line('safe')}\`**\n`)).toEqual({ result: 'safe', project: 'shop', pr: 12, head: HEAD })
    // Word for word what a real Checker wrote on 20 December: the word "project" was missing.
    expect(verdictIn('Safe to merge\nVerdict: safe | study-notebook | PR 114 | commit f98df6733d5e27fcfa2db7063a77d1f1e16c8287'))
      .toEqual({ result: 'safe', project: 'study-notebook', pr: 114, head: 'f98df6733d5e27fcfa2db7063a77d1f1e16c8287' })
    expect('why' in verdictIn(`Verdict: safe | PR 12 | commit ${HEAD}`)).toBe(true)
    // A closing note, or an honest line about what was not checked, does not throw a good verdict away.
    for (const text of [`${line('safe')}\n\nFiles I read:\n- src/cart.ts`, `Could not check the live site.\nFix first the typo, if you like.\nSafe to merge\n${line('safe')}`])
      expect('why' in verdictIn(text)).toBe(false)
    for (const text of ['', 'Safe to merge', `${line('safe')}${'\nOne more thing'.repeat(30)}`, `Could not check: no access\n${line('safe')}`, `${line('fix-first')}\n${line('safe')}`, `Fix first\n${line('safe')}`, line('safe', 'abc1234'), line('safe', HEAD, '../x'), line('maybe'), `It said "${line('safe')}"`])
      expect('why' in verdictIn(text)).toBe(true)
  })
})
