// Does Tiny PM do what Rachel built it for? Each test plays one moment of her working with it.
// Nothing here touches a real project: git, GitHub, files and the page are stand-ins.
import { describe, expect, mock, test } from 'claude-code/testing'
import { letThrough } from '../hooks/edits'

const HOME = '/Users/mac/dev'
const WATCHED = 'shop'

const scanOf = (more: Record<string, unknown> = {}) => ({
  project: WATCHED, path: `${HOME}/${WATCHED}`, ok: true, problems: [], where: 'live', versions: 4,
  live: { sha: 'abc1234', date: '2026-12-19', subject: 'Merge pull request #3', pr: 3 },
  laptopMain: { ahead: 0, behind: 0 }, current: { branch: 'main', uncommitted: 0 },
  prs: [], collisions: [], laptopOnly: [], recentMerges: [], cleanup: { laptopBranches: 0, githubBranches: 0, worktrees: 0 },
  hardCodedColours: 0, hasStyles: true, issues: { total: 2, closed: 1 },
  tasks: [{ number: 7, title: 'Cart page', isDone: false, doneWhen: 'the total is right', touches: [], after: [], needsYou: false }],
  stages: [{ name: 'Plan', isDone: true }, { name: 'Build', isDone: false }], steps: [{ name: 'Plan', isDone: true }, { name: 'Build', isDone: false }],
  library: { total: 14, drafts: 0 }, shot: { sha: 'abc1234' }, scannedAt: 'now', ...more,
})
const pull = (more: Record<string, unknown> = {}) => ({
  number: 12, title: 'Add the cart', branch: 'cart', head: 'a'.repeat(40), isDraft: false, updated: '2026-12-19', hasConflict: false,
  checks: 'passed', preview: null, url: '', fileCount: 2, mergesSince: 0, ...more,
})

// Everything around the plugin. `files` are the paths that exist; `page` is every state the web page was given.
function world(on: any, { scan = scanOf(), files = [] as string[], store = {} as Record<string, unknown>, beforeStore = (_: any) => {} } = {}) {
  const seen = { page: [] as any[], prompts: [] as string[], ran: [] as string[][], inbox: '', isDeaf: false, scan, files, commands: [] as string[], tools: [] as string[], agents: [] as any[], claims: null as any }
  const clock = mock.clock(on)
  // What another chat wrote there since.
  on('store.get', { key: 'claims' }, (_: any, e: any, next: any) => (seen.claims ? { value: seen.claims } : next(e)))
  // A test's own hooks on the store, such as another chat writing at the same moment, come before it.
  beforeStore(on)
  mock.store(on, { project: `~/dev/${WATCHED}`, inboxOffset: 0, ...store })
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.cwd', () => ({ value: '/tmp/elsewhere' }))
  on('command.register', (_: any, e: any) => { seen.commands.push(e.name); return { value: { command: e.name } } })
  on('tool.register', (_: any, e: any) => { seen.tools.push(e.name); return { value: { tool: `mcp__vibe-team__${e.name}` } } })
  on('agent.register', (_: any, e: any) => { seen.agents.push(e); return { value: { agent: e.name } } })
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'session' }] }))
  on('prompt.submit', (_: any, e: any) => {
    if (e.origin.kind === 'plugin' && seen.isDeaf) throw new Error('closed')
    if (e.origin.kind === 'plugin') seen.prompts.push(e.text)
    return { text: e.text, context: e.context }
  })
  on('tool.call', () => ({ result: {} }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'helper-1' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text }))
  on('fs.stat', (_: any, e: any) => {
    if (e.path.endsWith('inbox.jsonl')) return { value: { kind: 'file', size: seen.inbox.length, mtimeMs: 0, isLink: false } }
    if (seen.files.includes(e.path)) return { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }
    return { deny: 'no such file' }
  })
  on('fs.read', (_: any, e: any) => ({ value: seen.inbox.slice(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? seen.inbox.length)) }))
  on('process.run', (_: any, e: any) => {
    const argv: string[] = [...e.argv]
    seen.ran.push(argv)
    const script = argv.find(part => part.endsWith('.py'))?.split('/').pop()
    const last = argv[argv.length - 1] ?? ''
    let stdout = ''
    if (script === 'scan.py') stdout = JSON.stringify(seen.scan)
    else if (script === 'projects.py') stdout = last.endsWith('.py') ? JSON.stringify([WATCHED, 'blog']) : JSON.stringify({ ok: true })
    else if (script === 'publish.py') seen.page.push(JSON.parse(last))
    else if (argv[0] === 'gh') stdout = (seen.scan.prs as any[])[0]?.head ?? ''
    else if (argv[0] === 'cat' && last.includes('/helpers/')) stdout = '---\nname: x\n---\nInstructions'
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return Object.assign(seen, { clock, shown: () => seen.page[seen.page.length - 1] })
}

// Requests for a plan that once opened a plan stop as a go-ahead.
const ASKS_FOR_PLAN = ['go ahead with the plan', 'Ok, go ahead with the plan', 'build it after we have a plan', 'do it once we have a plan', 'build it when the plan is ready', 'go ahead and plan it first', 'go ahead, make me a plan', 'start building after I approve the plan']
// A change of more than a few lines: a small fix needs no plan.
const BIG = 'one\ntwo\nthree\nfour'
const BIGGER = 'one\ntwo\nthree\nfour\nfive'
const says = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
const compose = ($: any) => $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] })
const open = ($: any) => says($, 'vibe coding, open the panel')
// One press of a button on the page, as its server writes it.
async function press(at: any, click: Record<string, unknown>) {
  at.inbox += JSON.stringify({ at: Date.now(), postId: null, choice: null, ...click }) + '\n'
  await at.clock.advance(1000)
  await at.clock.settle()
}

describe('asleep until she asks', () => {
  test('an ordinary chat gets only the commands and no rules, tools or scan', async ($, on) => {
    const at = world(on)
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await says($, 'fix the typo on the home page')
    expect(at.commands).toEqual(['tiny-pm'])
    expect(at.tools).toEqual([])
    expect(at.ran).toEqual([])
    expect((await compose($)).sections).toHaveLength(1)
  })

  for (const text of ['vibe coding', 'open the panel', '打开面板', 'spy coding', 'Tiny PM', 'open Tiny PM', 'open tiny-pm', '怎么用 tiny-pm']) {
    test(`"${text}" wakes it`, async ($, on) => {
      const at = world(on)
      await says($, text)
      expect(at.tools).toEqual(['post', 'test_report', 'goal', 'recall', 'watch', 'impact', 'explore', 'result'])
    })
  }

  for (const text of ['what is vibe coding?', 'vibe coding 是什么?', 'add a panel to the settings page', 'open tiny-pm/panel/app.js', '打开 tiny-pm/panel/app.js', 'Vibe Team', 'open Vibe Team', '打开 vibe team', 'How do I use Vibe Team?', 'open the vibe-team repo']) {
    test(`"${text}" does not`, async ($, on) => {
      const at = world(on)
      await says($, text)
      expect(at.tools).toEqual([])
    })
  }
})

describe('the first time: she does not know the words yet', () => {
  for (const text of [
    'I want to build a personal portfolio website with projects, writing and a contact form. I have just installed Tiny PM. Help me get started.',
    'I have just installed Tiny PM. Isn\'t there a /tiny-pm command or a page I can open? How do I see it?',
    'Tiny PM is a plugin I just installed. How do I open it or see its page? My browser is blank.',
    'How do I use Tiny PM?',
    'How can I get started with tiny-pm, and what does it need from me before it can show anything about the shop I am building with my sister?',
    '我刚安装了 Tiny PM，怎么开始？',
    '怎么用 Tiny PM？',
    'Don’t worry about the tests, open Tiny PM',
    'Use Tiny PM to make me a small website for my weekend pottery class. It needs the three dates and the price.',
    'I want a small website for my weekend pottery class, with three dates and a price. Please make it with Tiny PM.',
    'I\'d like Tiny PM to build a website for my pottery class',
    'Build my pottery website using Tiny PM and put it online',
    'I want a small website for my class, with three dates and prices. I just installed Tiny PM - please use it to make this.',
    'Hi, I just installed Tiny PM. I want to make a small website for my weekend pottery class: what the class is, three dates with prices, and how people can contact me. I want a link to send to my friends.',
    'I have installed Tiny PM and need a landing page for my shop.',
    '用 Tiny PM 帮我做一个网站',
  ]) {
    test(`"${text.slice(0, 60)}" opens it`, async ($, on) => {
      const at = world(on)
      await says($, text)
      expect(at.tools).toContain('post')
    })
  }

  for (const text of [
    'Is the Tiny PM server still running?',
    'How do I run the Tiny PM tests on a machine that has no browser, and which of the two commands in the instructions comes first?',
    'Please do not open Tiny PM in this chat, I only want to know which files the last pull request changed, and whether its checks passed or not.',
    `Read this text and shorten it: ${'word '.repeat(220)} How do I use Tiny PM?`,
    'Don\'t use Tiny PM to build this, I only want a quick page.',
    'I have Tiny PM here. Please don\'t use it for this small page.',
    'Which files did the chat change when it made the page with Tiny PM yesterday?',
  ]) {
    test(`"${text.slice(0, 60)}" only says that it is installed, once`, async ($, on) => {
      const at = world(on)
      const told = ((await says($, text)) as any).context.join('\n')
      expect(told).toContain('/tiny-pm')
      expect(at.tools).toEqual([])
      expect(at.ran).toEqual([])
      expect(((await says($, 'What does Tiny PM do?')) as any).context ?? []).toEqual([])
    })
  }

  for (const text of [
    'fix the typo on the home page', 'I want to build a personal portfolio website with projects and writing. Help me get started.', 'How do I open the settings page?',
    'I just installed Node, what do I do next?', 'open the pull request', 'Why does the contact form not send?', 'Start the server and run the tests', '帮我把标题改大一点', '我刚装了 Node，怎么开始？', 'Which colours does the team page use?',
  ]) {
    test(`"${text}" does not name it: the chat is told nothing`, async ($, on) => {
      const at = world(on)
      expect(((await says($, text)) as any).context ?? []).toEqual([])
      expect(at.tools).toEqual([])
    })
  }

  test('with no project yet, none is named, read or shown', async ($, on) => {
    const at = world(on, { store: { project: undefined } })
    await compose($)
    const told = ((await says($, 'I just installed Tiny PM, help me get started')) as any).context.join('\n')
    expect(told).toContain('No project is on the page yet')
    expect(told).not.toContain('personal-site')
    expect(at.ran.filter(argv => argv.some(part => part.endsWith('scan.py')))).toEqual([])
    expect(at.page).toEqual([])
  })

  test('a goal agreed before there is a project is not called visible, and moves to the project', async ($, on) => {
    const at = world(on, { store: { project: undefined } })
    await open($)
    const goal = { tool: 'mcp__vibe-team__goal', title: 'Launch the portfolio', agreed: true, parts: [{ name: 'Write the plan', note: 'The plan is in the project' }, { name: 'Build the pages', note: 'All pages open' }] }
    const told = JSON.stringify(await $.tool.call({ ...goal, tool_use_id: 'early' } as any))
    expect(told).toContain('not on the page yet')
    expect(told).not.toContain('On the Tiny PM page')
    await $.tool.call({ tool: 'mcp__vibe-team__watch', tool_use_id: 'w', project: WATCHED } as any)
    expect(at.shown().goals.map((one: any) => one.title)).toEqual(['Launch the portfolio'])
  })

  test('it does not mix with the goals of a project that has its own', async ($, on) => {
    const kept = { posts: [], goals: [{ id: 'g1', title: 'Its own goal', isAgreed: true, parts: [{ name: 'One', status: 'todo' }] }], goalCount: 1 }
    const at = world(on, { store: { project: undefined, [`bundle:${WATCHED}`]: kept } })
    await open($)
    await $.tool.call({ tool: 'mcp__vibe-team__goal', tool_use_id: 'early', title: 'Launch the portfolio', agreed: true, parts: [{ name: 'Write the plan', note: 'x' }, { name: 'Build', note: 'y' }] } as any)
    await press(at, { kind: 'watch', project: WATCHED })
    expect(at.shown().goals.map((one: any) => one.title)).toEqual(['Its own goal'])
  })

  test('the first project she opens is read and shown', async ($, on) => {
    const at = world(on, { store: { project: undefined } })
    await open($)
    await press(at, { kind: 'watch', project: WATCHED })
    expect(at.shown().scan.project).toBe(WATCHED)
  })
})

describe('better structured: the chat knows how to work', () => {
  test('a chat that wakes is told to say the idea back, where things stand and the next step', async ($, on) => {
    world(on)
    await compose($)
    const told = ((await open($)) as any).context.join('\n')
    expect(told).toContain('cannot be called yet')
    expect(told).toContain('say it back')
    expect(told).toContain('Start when she says yes')
    expect(told).toContain('vibe-team:consultant')
    expect(told).toContain('Stage it is in: Build')
    expect(told).not.toContain('GUIDES/')
  })

  test('a scan from before the stages names no stage, and nothing breaks', async ($, on) => {
    const at = world(on, { scan: scanOf({ stages: undefined, steps: [{ name: 'Skeleton', isDone: false }] }) })
    const told = ((await open($)) as any).context.join('\n')
    expect(told).not.toContain('Skeleton')
    expect(told).not.toContain('Stage it is in')
    expect(at.shown().stepNote).toBe('')
  })

  test('the page is told about the stage, and about checks of the whole project only', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull({ checks: 'failed', hasConflict: true })], hardCodedColours: 3 }) })
    await open($)
    expect(at.shown().stepNote).toBe('1 of 2 tasks done')
    expect(at.shown().checks).toEqual([{ text: '3 hard-coded colors', tone: 'bad' }])
  })

  test('consultant, checker and tester are there, and the consultant cannot change anything', async ($, on) => {
    const at = world(on)
    await open($)
    expect(at.agents.map(one => one.name)).toEqual(['consultant', 'checker', 'tester'])
    expect(at.agents[0].tools).toEqual(['Read', 'Grep', 'Glob'])
    for (const one of at.agents) for (const tool of ['Edit', 'Write']) expect(one.tools).not.toContain(tool)
  })

  test('no plan: code waits until she has spoken, and the plan itself may be written', async ($, on) => {
    world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    expect((await edit()).deny).toContain('no plan yet')
    expect(((await $.tool.call({ tool: 'Write', file_path: `${HOME}/${WATCHED}/docs/SPEC.md`, content: 'plan' })) as any).deny).toBeUndefined()
    // Asking again without her does not get past it.
    expect((await edit()).deny).toContain('no plan yet')
    await says($, 'skip it')
    expect((await edit()).deny).toBeUndefined()
  })

  test('a game waits for a plan too, and is never asked for Vercel', async ($, on) => {
    const game = { kind: 'game', name: 'a game', madeWith: 'Pygame' }
    world(on, { scan: scanOf({ kind: game } as any) })
    await open($)
    const edit = (path: string) => $.tool.call({ tool: 'Write', file_path: `${HOME}/${WATCHED}/${path}`, content: 'x' }) as any
    expect((await edit('game.py')).deny).toContain('no plan yet')
    await says($, 'skip it')
    expect((await edit('game.py')).deny).toBeUndefined()
    expect((await edit('src/app/shop/page.tsx')).deny).toBeUndefined()
  })

  test('only a yes to skipping the plan opens it, not whatever she says next', async ($, on) => {
    const at = world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    for (const text of ['no, write the plan first', 'continue', 'yes, add the line to notes.md', 'skip it?']) {
      expect((await edit()).deny).toContain('no plan yet')
      await says($, text)
    }
    expect((await edit()).deny).toContain('no plan yet')
    // The button of a decision counts when it names what it lets through.
    await $.tool.call({ tool: 'mcp__vibe-team__post', role: 'coordinator', kind: 'decision', text: 'Write a plan first?', options: ['Write the plan', 'Skip the plan'] } as any)
    const post = at.shown().posts.find((one: any) => one.kind === 'decision')
    await press(at, { kind: 'choice', postId: post.id, choice: 1 })
    expect((await edit()).deny).toBeUndefined()
  })

  test('a refusal holds: the edit waits until she says to go on', async ($, on) => {
    world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    expect((await edit()).deny).toContain('no plan yet')
    for (const no of ['no, write the plan first', 'thanks', 'No.', '先别写代码', "don't skip it"]) {
      await says($, no)
      expect((await edit()).deny).toContain('her answer was to wait')
    }
    await says($, "ok, don't wait for the plan, go ahead")
    expect((await edit()).deny).toBeUndefined()
  })

  test('an answer that says wait holds, also when it begins with ok or yes', async ($, on) => {
    world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    await edit()
    for (const no of ['Ok, wait, write the plan first', "okay so don't build it yet", 'yes, but wait until I send the dates', '好的，先等一下']) {
      await says($, no)
      expect((await edit()).deny).toContain('her answer was to wait')
    }
  })

  test('a yes with a condition is still a yes', async ($, on) => {
    world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    for (const yes of ["ok build it, but don't change the footer", "I can't wait to see it, go ahead", '可以，开始吧，别动页脚', '好的，做吧，但不要改页脚']) {
      expect((await edit()).deny).toContain('no plan yet')
      await says($, 'no, the plan first')
      await says($, yes)
      expect((await edit()).deny).toBeUndefined()
      await says($, 'no, the plan first')
    }
  })

  test('she wants no GitHub: the advice to back up leaves the page', async ($, on) => {
    const at = world(on, { scan: scanOf({ where: 'laptop' } as any) })
    await open($)
    const isShown = () => at.shown().posts.some((one: any) => one.id === 'rule-backup')
    expect(isShown()).toBe(true)
    const told = (await $.tool.call({ tool: 'mcp__vibe-team__post', text: 'You keep it on this laptop', settles: ['rule-backup'] } as any)) as any
    expect(JSON.stringify(told)).toContain('Do not suggest it again')
    expect(JSON.stringify(told)).not.toContain('Not open')
    expect(isShown()).toBe(false)
  })

  // Her answer to "no plan yet" belongs to the goal she is on: every chat and helper on it follows it, another goal is asked again.
  const goalOf = (id: string, title: string) => ({ id, title, isAgreed: true, parts: [{ name: 'Build the pages', status: 'doing', after: [] }, { name: 'Go live', status: 'next', after: [] }] })
  const onGoal = (answers: Record<string, unknown> = {}, goals = [goalOf('g1', 'Build the shop')]) =>
    ({ store: { [`bundle:${WATCHED}`]: { posts: [], goals, goalCount: goals.length }, planAnswers: answers } })
  const code = ($: any, path = 'src/cart.ts', agentId?: string) =>
    $.tool.call({ tool: 'Write', file_path: `${HOME}/${WATCHED}/${path}`, content: 'x', ...(agentId ? { agentId } : {}) } as any) as any

  test('a clear yes for a goal lets every chat, helper and worktree on it go on', async ($, on) => {
    world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await says($, 'skip the plan')
    expect((await code($)).deny).toBeUndefined()
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    expect((await code($, '.claude/worktrees/first/src/about.ts')).deny).toBeUndefined()
  })

  test('an unclear answer or another subject opens it for nobody', async ($, on) => {
    world(on, onGoal())
    await open($)
    for (const text of ['continue', 'thanks', 'yes, add the line to notes.md', 'skip it?']) {
      expect((await code($)).deny).toContain('no plan yet')
      await says($, text)
      expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('no plan yet')
    }
  })

  test('a helper stopped by the plan is let through by her clear yes', async ($, on) => {
    world(on, onGoal())
    await open($)
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('no plan yet')
    await says($, 'skip it')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    expect((await code($)).deny).toBeUndefined()
  })

  test('a pressed "Skip the plan" is kept for the goal too', async ($, on) => {
    const at = world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await $.tool.call({ tool: 'mcp__vibe-team__post', role: 'coordinator', kind: 'decision', text: 'Write a plan first?', options: ['Write the plan', 'Skip the plan'] } as any)
    const post = at.shown().posts.find((one: any) => one.kind === 'decision')
    await press(at, { kind: 'choice', postId: post.id, choice: 1 })
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
  })

  test('a skip kept by another chat counts here, but only for its own goal', async ($, on) => {
    const skip = { answer: 'skip', at: 1, said: 'skip the plan' }
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: skip }, [goalOf('g2', 'Add the blog')]))
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    expect((await code($, 'src/blog.ts', 'helper-1')).deny).toContain('no plan yet')
  })

  test('a skip kept by another chat on the same goal counts here', async ($, on) => {
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'skip', at: 1, said: 'skip the plan' } }))
    await open($)
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    expect((await code($)).deny).toBeUndefined()
  })

  test('her wait holds every agent on the goal, until her clear yes', async ($, on) => {
    world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await says($, 'no, write the plan first')
    expect((await code($)).deny).toContain('her answer was to wait')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('her answer was to wait')
    await says($, 'thanks')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('her answer was to wait')
    await says($, 'ok, skip the plan')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    expect((await code($)).deny).toBeUndefined()
  })

  test('a wait kept by another chat holds here too, also after a yes this chat heard', async ($, on) => {
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'wait', at: 1, said: 'plan first' } }))
    await open($)
    expect((await code($)).deny).toContain('her answer was to wait')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('her answer was to wait')
  })

  test('"the plan first" later takes back a skip she gave for the goal', async ($, on) => {
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'skip', at: 1, said: 'skip the plan' } }))
    await open($)
    expect((await code($)).deny).toBeUndefined()
    await says($, 'no wait, the plan first')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('her answer was to wait')
  })

  test('a request for the plan opens it for no chat or helper on the goal; a clear yes still does', async ($, on) => {
    world(on, onGoal())
    await open($)
    for (const text of ASKS_FOR_PLAN) {
      expect([text, (await code($)).deny ?? '']).toEqual([text, expect.stringContaining('no plan yet')])
      await says($, text)
      expect([text, (await code($)).deny ?? '']).toEqual([text, expect.stringContaining('no plan yet')])
      expect([text, (await code($, 'src/shop.ts', 'helper-1')).deny ?? '']).toEqual([text, expect.stringContaining('no plan yet')])
    }
    await says($, 'skip the plan')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
  })

  // Approving a plan, asking for one, an unclear answer and skipping it, in English and in Chinese: only the last is kept for every agent.
  const APPROVES_PLAN = ['go ahead with the plan', 'the plan looks good, build it', '按这个计划做吧', '计划没问题，开始吧']
  const REQUESTS_PLAN = ['build it after we have a plan', 'make me a plan first', '先写个计划', '有了计划再做', '做个计划吧']
  const UNCLEAR = ['ok', 'continue', 'sure, sounds good', '好的', '继续', '嗯']
  const SKIPS_PLAN = ['skip the plan', 'go ahead without a plan', 'ok, skip the plan for now', '跳过计划', '不用计划了，直接写代码']

  for (const [kind, texts] of [['approves the plan', APPROVES_PLAN], ['asks for a plan', REQUESTS_PLAN], ['is unclear', UNCLEAR]] as const)
    for (const text of texts)
      test(`"${text}" ${kind}: it opens the plan stop for nobody on the goal`, async ($, on) => {
        world(on, onGoal())
        await open($)
        expect((await code($)).deny).toContain('no plan yet')
        await says($, text)
        expect((await code($)).deny).toContain('no plan yet')
        expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('no plan yet')
      })

  for (const text of SKIPS_PLAN)
    test(`"${text}" skips the plan: every agent on the goal goes on`, async ($, on) => {
      world(on, onGoal())
      await open($)
      expect((await code($)).deny).toContain('no plan yet')
      await says($, text)
      expect((await code($)).deny).toBeUndefined()
      expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    })

  for (const text of ['build it', 'go ahead', '可以，开始吧'])
    test(`"${text}" is a plain go-ahead: it opens the stop in this chat only, not for the other agents`, async ($, on) => {
      world(on, onGoal())
      await open($)
      expect((await code($)).deny).toContain('no plan yet')
      await says($, text)
      expect((await code($)).deny).toBeUndefined()
      expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('no plan yet')
    })

  test('two goals in one project keep their own answers, and a dropped goal passes none on', async ($, on) => {
    const two = [goalOf('g1', 'Build the shop'), { ...goalOf('g2', 'Add the blog'), parts: [{ name: 'Write the posts', status: 'next', after: [] }] }]
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'wait', at: 1, said: 'plan first' }, [`plan:${WATCHED}:g2`]: { answer: 'skip', at: 1, said: 'skip the plan' } }, two))
    await open($)
    expect((await code($)).deny).toContain('her answer was to wait')
    await $.tool.call({ tool: 'mcp__vibe-team__goal', goal: 'g2', drop: true } as any)
    await $.tool.call({ tool: 'mcp__vibe-team__goal', title: 'Add a newsletter', agreed: true, parts: [{ name: 'Sign-up form' }] } as any)
    await $.tool.call({ tool: 'mcp__vibe-team__goal', goal: 'g1', drop: true } as any)
    expect((await code($)).deny).toContain('no plan yet')
    expect((await code($)).deny).not.toContain('her answer was to wait')
  })

  test('a yes given on a goal does not carry over to the goal after it', async ($, on) => {
    world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await says($, 'skip the plan')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    await $.tool.call({ tool: 'mcp__vibe-team__goal', title: 'Add the blog', agreed: true, parts: [{ name: 'Write the posts' }] } as any)
    await $.tool.call({ tool: 'mcp__vibe-team__goal', goal: 'g1', drop: true } as any)
    expect((await code($)).deny).toContain('no plan yet')
    expect((await code($, 'src/blog.ts', 'helper-1')).deny).toContain('no plan yet')
  })

  test('a finished goal passes its skip to nobody', async ($, on) => {
    const done = { ...goalOf('g1', 'Build the shop'), parts: [{ name: 'Build the pages', status: 'done', after: [] }] }
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'skip', at: 1, said: 'skip the plan' } }, [done, goalOf('g2', 'Add the blog')]))
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    expect((await code($, 'src/blog.ts', 'helper-1')).deny).toContain('no plan yet')
  })

  test('a wait takes back her skip for every agent on the goal', async ($, on) => {
    world(on, onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'skip', at: 1, said: 'skip the plan' } }))
    await open($)
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
    await says($, 'wait')
    expect((await code($)).deny).toContain('her answer was to wait')
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('her answer was to wait')
    expect((await code($, '.claude/worktrees/first/src/about.ts', 'helper-2')).deny).toContain('her answer was to wait')
  })

  test('English and Chinese yes and wait act the same for every agent on the goal', async ($, on) => {
    world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    const pairs = [['skip the plan', 'no, the plan first'], ['跳过计划', '先别写代码'], ['ok, skip the plan for now', "don't build it yet"], ['不用计划了，直接写代码', '等一下，先写计划']]
    for (const [yes, no] of pairs) {
      await says($, yes)
      expect([yes, (await code($)).deny]).toEqual([yes, undefined])
      expect([yes, (await code($, 'src/shop.ts', 'helper-1')).deny]).toEqual([yes, undefined])
      await says($, no)
      expect([no, (await code($)).deny ?? '']).toEqual([no, expect.stringContaining('her answer was to wait')])
      expect([no, (await code($, 'src/shop.ts', 'helper-1')).deny ?? '']).toEqual([no, expect.stringContaining('her answer was to wait')])
    }
  })

  test('the few-lines rule opens only the plan stop: a file in use still waits', async ($, on) => {
    world(on, { store: { claims: { [`${WATCHED}/src/app/page.tsx`]: { session: 'chat-2', agent: 'main', at: Date.now() } } } })
    await open($)
    const done = (await $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: 'Welcom', new_string: 'Welcome' })) as any
    expect(done.deny).toContain('Another chat is changing src/app/page.tsx')
  })

  test('two chats answering at the same moment both keep their answer', async ($, on) => {
    const wrote: any[] = []
    let isFirst = true
    world(on, {
      ...onGoal(),
      beforeStore: (on: any) =>
        on('store.set', { key: 'planAnswers' }, async (_: any, e: any, next: any) => {
          wrote.push(e.value)
          if (!isFirst) return next(e)
          isFirst = false
          // Another chat keeps its wait for another goal between this chat's read and its write.
          await next({ ...e, value: { [`plan:${WATCHED}:g2`]: { answer: 'wait', at: 1, said: 'plan first' } }, ifVersion: undefined })
          return { value: { isSet: false } }
        }),
    })
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await says($, 'skip the plan')
    expect(Object.keys(wrote.at(-1) ?? {}).sort()).toEqual([`plan:${WATCHED}:g1`, `plan:${WATCHED}:g2`])
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toBeUndefined()
  })

  test('a skip lets nobody into a file another chat is changing', async ($, on) => {
    const at = onGoal({ [`plan:${WATCHED}:g1`]: { answer: 'skip', at: 1, said: 'skip the plan' } })
    world(on, { store: { ...at.store, claims: { [`${WATCHED}/src/cart.ts`]: { session: 'chat-2', agent: 'main', at: Date.now() } } } })
    await open($)
    expect((await code($)).deny).toContain('Another chat is changing src/cart.ts')
  })

  test('a fix of a few lines needs no plan; a new file and a larger change still do', async ($, on) => {
    world(on, onGoal())
    await open($)
    const edit = (old_string: string, new_string: string) =>
      $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string, new_string }) as any
    expect((await edit('Welcom', 'Welcome')).deny).toBeUndefined()
    expect((await edit('a\nb\nc\nd', 'a\nb\nc\nd\ne')).deny).toContain('no plan yet')
    expect((await code($)).deny).toContain('no plan yet')
  })

  test('her wait holds a fix of a few lines too, in every chat and helper on the goal', async ($, on) => {
    world(on, onGoal())
    await open($)
    const small = (agentId?: string) => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: 'a', new_string: 'b', ...(agentId ? { agentId } : {}) } as any) as any
    expect((await code($)).deny).toContain('no plan yet')
    await says($, 'no, write the plan first')
    expect((await small()).deny).toContain('her answer was to wait')
    expect((await small('helper-1')).deny).toContain('her answer was to wait')
    await says($, 'skip the plan')
    expect((await small()).deny).toBeUndefined()
  })

  test('a "Skip the plan" that did not reach the chat opens nothing', async ($, on) => {
    const at = world(on, onGoal())
    await open($)
    expect((await code($)).deny).toContain('no plan yet')
    await $.tool.call({ tool: 'mcp__vibe-team__post', role: 'coordinator', kind: 'decision', text: 'Write a plan first?', options: ['Write the plan', 'Skip the plan'] } as any)
    const post = at.shown().posts.find((one: any) => one.kind === 'decision')
    at.isDeaf = true
    await press(at, { kind: 'choice', postId: post.id, choice: 1 })
    expect((await code($, 'src/shop.ts', 'helper-1')).deny).toContain('no plan yet')
  })

  test('a small goal that was agreed is its own plan', async ($, on) => {
    world(on)
    await open($)
    const edit = () => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: BIG, new_string: BIGGER }) as any
    const goal = (more: object) => $.tool.call({ tool: 'mcp__vibe-team__goal', title: 'Publish the class page', agreed: true, done_when: ['The page shows the three dates'], ...more } as any)
    await goal({ parts: [{ name: 'Build the page' }, { name: 'Add the booking form' }] })
    expect((await edit()).deny).toContain('no plan yet')
    await goal({ title: 'Fix the price on the page', parts: [{ name: 'Fix the price' }] })
    expect((await edit()).deny).toBeUndefined()
  })

  test('with a plan, code goes straight through', async ($, on) => {
    world(on, { files: [`${HOME}/${WATCHED}/docs/SPEC.md`] })
    await open($)
    const done = (await $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/app/page.tsx`, old_string: 'a', new_string: 'b' })) as any
    expect(done.deny).toBeUndefined()
  })

  // Vercel is suggested when a piece of work lands; a page waits for nobody.
  for (const path of ['src/app/cart/page.tsx', '.claude/worktrees/first/src/app/cart/page.tsx', 'apps/web/src/app/cart/page.tsx'])
    test(`a new page in ${path.split('/src')[0] || 'the project'} goes through before Vercel is connected`, async ($, on) => {
      world(on, { scan: scanOf({ kind: { kind: 'unknown', name: '', madeWith: '' } }), files: [`${HOME}/${WATCHED}/docs/SPEC.md`] })
      await open($)
      const done = (await $.tool.call({ tool: 'Write', file_path: `${HOME}/${WATCHED}/${path}`, content: 'x' })) as any
      expect(done.deny).toBeUndefined()
    })

  test('a press on a scan from before the buttons had their words reads the project again first', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'tidy' })
    // Still without them: nothing is started, and she hears it.
    expect(at.prompts.length).toBe(1)
    expect(at.prompts[0]).toContain('could not be read')
    at.scan = scanOf({ say: { syncMain: 'sync it', tidy: 'list the merged branches', doNote: 'Follow: {advice}' } }) as any
    await press(at, { kind: 'tidy' })
    expect(at.prompts.join()).toContain('list the merged branches')
  })

  test('an edit to a file another chat is in waits until she lets that file through', async ($, on) => {
    const at = world(on, {
      files: [`${HOME}/${WATCHED}/docs/SPEC.md`],
      store: { claims: { [`${WATCHED}/src/cart.ts`]: { session: 'chat-2', agent: 'main', at: Date.now() } } },
    })
    await open($)
    const edit = (file: string) => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/${file}`, old_string: 'a', new_string: 'b' }) as any
    expect((await edit('src/cart.ts')).deny).toContain('"change it anyway" or "change src/cart.ts anyway"')
    expect((await edit('src/other.ts')).deny).toBeUndefined()
    for (const text of ['No, do not touch that file.', 'Hmm, not sure.', 'What prices are in prices.txt?', 'Cancel that, forget it.', 'Yes, go ahead and add the line to src/other.ts.', 'yes', 'go on', 'skip it']) {
      await says($, text)
      expect((await edit('src/cart.ts')).deny).toContain('Another chat is changing')
    }
    await says($, 'Yes, change it anyway.')
    expect((await edit('src/cart.ts')).deny).toBeUndefined()
    // It was a yes about that chat. When another one takes the file, she is asked again.
    at.claims = { [`${WATCHED}/src/cart.ts`]: { session: 'chat-3', agent: 'main', at: Date.now() } }
    expect((await edit('src/cart.ts')).deny).toContain('Another chat is changing')
  })
})

describe('the words that let a stopped edit through', () => {
  const file = (name: string, turn = 1) => ({ id: name, kind: 'file' as const, file: name, turn })
  const plan = { id: 'plan', kind: 'plan' as const, file: 'src/a.ts', turn: 1 }
  const vercel = { id: 'vercel', kind: 'vercel' as const, file: 'app/x/page.tsx', turn: 1 }
  test('a clear yes to that file', () => {
    for (const text of ['Yes, change it anyway.', 'change src/cart.ts anyway', 'ok, edit `cart.ts` anyway please', 'go ahead and change it anyway', '好的，直接改吧', '还是改 cart.ts 吧', '直接改这个文件'])
      expect(letThrough(text, [file('src/cart.ts')], 1)).toEqual(['src/cart.ts'])
  })
  test('nothing else', () => {
    for (const text of ['yes', 'ok', 'go ahead', 'Continue.', 'no', "don't change it anyway", 'change it anyway?', 'change other.ts anyway', 'should I change it anyway', 'change art.ts anyway', 'merge 12 anyway',
      'Yes, go ahead and add "Tea 12" to the end of extra.txt.', 'No, leave that file alone. Carry on with the rest.', 'skip it', 'skip the plan', '不要改', '别改', '不要改，我再想想', "No, let's do the design first", '先别直接改', '直接改 other.ts', ''])
      expect(letThrough(text, [file('src/cart.ts')], 1)).toEqual([])
  })
  test('"it" is the one thing stopped since her last message, and a name that fits two files is not a yes', () => {
    expect(letThrough('change it anyway', [file('a.ts', 1)], 3)).toEqual([])
    expect(letThrough('change a.ts anyway', [file('a.ts', 1)], 3)).toEqual(['a.ts'])
    expect(letThrough('change it anyway', [file('a.ts'), file('b.ts')], 1)).toEqual([])
    expect(letThrough('change page.tsx anyway', [file('x/page.tsx'), file('y/page.tsx')], 1)).toEqual([])
    expect(letThrough('change y/page.tsx anyway', [file('x/page.tsx'), file('y/page.tsx')], 1)).toEqual(['y/page.tsx'])
  })
  test('a go-ahead right after a plan stop, and what only looks like one', () => {
    for (const text of ["ok build it, but don't change the footer", "I can't wait to see it, go ahead", 'Yes, do it first', '可以，开始吧，别动页脚', '好的，做吧，但不要改页脚'])
      expect(letThrough(text, [plan], 1)).toEqual(['plan'])
    for (const text of ['go ahead and write the spec', 'Should we go ahead without a plan?', 'why did you proceed?', 'I am not sure we should go ahead', 'do it after the plan is written', "I'll do it myself", 'ok build it but write the plan first', '不要这个', '不要它', '直接写吧'])
      expect(letThrough(text, [plan], 1)).toEqual([])
    // A request for the plan, however it is said, is not a skip.
    for (const text of ASKS_FOR_PLAN) expect([text, letThrough(text, [plan], 1)]).toEqual([text, []])
    for (const text of ['skip the plan', 'go ahead without a plan', 'build it', "ok, don't wait for the plan, go ahead"]) expect([text, letThrough(text, [plan], 1)]).toEqual([text, ['plan']])
    expect(letThrough('go ahead', [plan], 2)).toEqual([])
    expect(letThrough('go ahead', [file('src/cart.ts')], 1)).toEqual([])
    expect(letThrough('直接写吧', [file('src/cart.ts')], 1)).toEqual(['src/cart.ts'])
  })
  test('skipping a stage', () => {
    for (const text of ['skip it', 'Skip the plan', 'skip the plan, go ahead', 'Skip the plan and build the first page', 'go ahead without a plan', 'ok, skip the plan for now', '跳过计划', '不用计划了，直接写代码'])
      expect(letThrough(text, [plan], 1)).toEqual(['plan'])
    for (const text of ['skip the plan?', "skip the plan, no wait", 'skip Vercel', 'skip the plan review', 'do not skip the plan', 'write the plan', '别跳过计划', '跳过计划，先等等'])
      expect(letThrough(text, [plan], 1)).toEqual([])
    expect(letThrough('skip Vercel', [plan, vercel], 1)).toEqual(['vercel'])
    expect(letThrough('不用 Vercel', [vercel], 1)).toEqual(['vercel'])
    expect(letThrough('skip it', [plan, file('a.ts')], 1)).toEqual([])
  })
})

describe('two helpers in one chat', () => {
  test('a file one helper is in is closed to the other until the first has reported', async ($, on) => {
    world(on, { files: [`${HOME}/${WATCHED}/docs/SPEC.md`] })
    await open($)
    const helper = { prompt: 'Build', description: 'Builder', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' } }
    await $.agent.spawn({ tool_use_id: 't', ...helper, parentModel: 'm', background: true, fork: false } as any)
    const edit = (agentId?: string) => $.tool.call({ tool: 'Edit', file_path: `${HOME}/${WATCHED}/src/cart.ts`, old_string: 'a', new_string: 'b', ...(agentId ? { agentId } : {}) } as any) as any
    expect((await edit('helper-1')).deny).toBeUndefined()
    expect((await edit('helper-2')).deny).toContain('Another helper is changing src/cart.ts')
    await $.agent.report({ agentId: 'helper-1', subagentType: 'general-purpose', provider: helper.provider, status: 'completed', text: 'ok' } as any)
    expect((await edit('helper-2')).deny).toBeUndefined()
  })
})

describe('she can see what is going on', () => {
  test('the page shows the steps as they move', async ($, on) => {
    const at = world(on)
    await open($)
    const plan = (input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__ccd_turn__update_plan', ...input } as any)
    await plan({ items: [{ content: 'Draw the cart', status: 'in_progress' }, { content: 'Test it', status: 'pending' }] })
    await plan({ advance: true })
    await at.clock.settle()
    expect(at.shown().plan).toEqual([{ text: 'Draw the cart', status: 'completed' }, { text: 'Test it', status: 'in_progress' }])
  })

  test('a helper shows with the exact words it was given, and as finished when it reports', async ($, on) => {
    const at = world(on)
    await open($)
    await $.agent.spawn({ tool_use_id: 't', prompt: 'Which technique fits the cart?', description: 'Consultant: cart', subagentType: 'vibe-team:consultant', provider: {}, parentModel: 'm', background: false, fork: false } as any)
    expect(at.shown().helpers[0]).toMatchObject({ prompt: 'Which technique fits the cart?', isDone: false })
    await $.agent.report({ agentId: 'helper-1', subagentType: 'vibe-team:consultant', provider: {}, status: 'completed', text: 'ok' } as any)
    expect(at.shown().helpers[0].isDone).toBe(true)
  })

  test('a question at the end of a turn is also on the page, and closes when she answers in the chat', async ($, on) => {
    const at = world(on)
    await open($)
    await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', ask: 'Which look?', recap: 'Two are ready.', actions: [{ label: 'Warm' }, { label: 'Plain' }] } as any)
    await at.clock.settle()
    const asked = () => at.shown().posts.find((post: any) => post.text === 'Which look?')
    expect(asked().choices.map((one: any) => one.label)).toEqual(['Warm', 'Plain'])
    await says($, 'warm')
    await at.clock.settle()
    expect(asked().answered).toBe('Warm')
  })
})

describe('the consultant\'s advice becomes her decision', () => {
  // Advice carries the Consultant's name only after that helper has answered.
  const advise = async ($: any) => {
    await $.agent.spawn({ tool_use_id: 't', prompt: 'Which way?', description: 'Cart', subagentType: 'vibe-team:consultant', provider: {}, parentModel: 'm', background: false, fork: false } as any)
    await $.agent.report({ agentId: 'helper-1', subagentType: 'vibe-team:consultant', provider: {}, status: 'completed', text: 'ok' } as any)
    return $.tool.call({
      tool: 'mcp__vibe-team__post', role: 'consultant', kind: 'decision', text: 'How should the cart be built?',
      options: ['One page first', 'All at once'], advice: 'Try a small piece first', reason: 'A wrong direction costs one page.',
    })
  }

  test('it is shown with its reason; one press reaches the chat once and is recorded', async ($, on) => {
    const at = world(on)
    await open($)
    await advise($)
    const post = at.shown().posts.find((one: any) => one.text === 'How should the cart be built?')
    expect(post).toMatchObject({ role: 'consultant', advice: 'Try a small piece first', reason: 'A wrong direction costs one page.' })
    await press(at, { kind: 'choice', postId: post.id, choice: 0 })
    await press(at, { kind: 'choice', postId: post.id, choice: 1 })
    expect(at.prompts).toHaveLength(1)
    expect(at.prompts[0]).toContain('I choose "One page first"')
    expect(at.ran.filter(argv => argv.some(part => part.endsWith('log.py'))).map(argv => argv.slice(-2))).toEqual([['Try a small piece first', 'Chose "One page first"']])
  })

  test('a press from long ago does nothing', async ($, on) => {
    const at = world(on)
    await open($)
    await advise($)
    const post = at.shown().posts.find((one: any) => one.kind === 'decision')
    await press(at, { kind: 'choice', postId: post.id, choice: 0, at: Date.now() - 11 * 60_000 })
    expect(at.prompts).toEqual([])
  })

  test('starting a task hands over what done means', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'task', postId: 'task-7' })
    expect(at.prompts[0]).toContain('start task #7')
    expect(at.prompts[0]).toContain('It is done when: the total is right')
  })

  test('a task pressed in two tabs is started once, and again only when that start is over', async ($, on) => {
    const at = world(on)
    await open($)
    const start = () => press(at, { kind: 'task', postId: 'task-7' })
    const begun = () => at.prompts.filter((text: string) => text.includes('start task #7')).length
    const line = JSON.stringify({ at: Date.now(), kind: 'task', postId: 'task-7' }) + '\n'
    at.inbox += line + line
    await at.clock.advance(1000)
    await at.clock.settle()
    expect(begun()).toBe(1)
    const request = () => at.shown().requests.find((one: any) => one.from === 'task-7')
    expect(request()).toMatchObject({ state: 'received', step: 'start', label: 'Start' })
    await $.turn.start({ turnId: 't', text: at.prompts[0] } as any)
    await start()
    expect(begun()).toBe(1)
    // Done, and the project was not read since: the task still looks open.
    await $.tool.call({ tool: 'mcp__vibe-team__post', role: 'coordinator', kind: 'note', text: 'The total is right.', request: { id: request().id, status: 'completed' } } as any)
    expect(request().state).toBe('completed')
    await start()
    expect(begun()).toBe(1)
    // The project was read again and the task is still open: she can start it again.
    at.scan = scanOf({ scannedAt: new Date(Date.now() + 60_000).toISOString() })
    await press(at, { kind: 'read' })
    await at.clock.advance(5000)
    await at.clock.settle()
    await start()
    expect(begun()).toBe(2)
    // Stopped without a report: over as well.
    await $.turn.start({ turnId: 't2', text: at.prompts.at(-1) } as any)
    await $.turn.complete({ turnId: 't2', answer: 'I stopped.' } as any)
    expect(request().state).toBe('ended')
    await start()
    expect(begun()).toBe(3)
  })
})

describe('she can ask why', () => {
  const advise = ($: any) => $.tool.call({ tool: 'mcp__vibe-team__post', role: 'consultant', kind: 'note', text: 'Name the library' })
  const note = (at: any) => at.shown().posts.find((one: any) => one.text === 'Name the library')

  test('Explain answers on the page, from facts about her own project, without disturbing the chat', async ($, on) => {
    const at = world(on)
    const asked: string[] = []
    on('model.complete', (_: any, e: any) => {
      asked.push(e.prompt)
      return { value: { isAnswered: true, text: 'A library is ready-made work.' } }
    })
    await open($)
    await advise($)
    await press(at, { kind: 'explain', postId: note(at).id })
    expect(asked[0]).toContain('Project name: shop')
    expect(asked[0]).toContain('Stage the project is in: Build')
    expect(note(at)).toMatchObject({ explanation: 'A library is ready-made work.', explainPending: false })
    expect(at.prompts).toEqual([])
  })

  test('when it cannot be answered there, the chat explains instead', async ($, on) => {
    const at = world(on)
    on('model.complete', () => ({ value: { isAnswered: false, reason: 'error' } }))
    await open($)
    await advise($)
    await press(at, { kind: 'explain', postId: note(at).id })
    expect(at.prompts[0]).toContain('Explain: Name the library')
    expect(note(at).explainPending).toBe(false)
  })
})

describe('a test report says what nobody tried', () => {
  const hand = ($: any, status: string, more: Record<string, unknown> = {}) =>
    $.tool.call({ tool: 'mcp__vibe-team__test_report', target: 'the preview', testers: [{ id: 'm', name: 'Maya', status }], failures: [], traces: [], ...more } as any)

  test('a tester that could not test is kept as that, and what was not checked is kept', async ($, on) => {
    const at = world(on)
    await open($)
    const answer = await hand($, 'could-not-test', { notChecked: ['Sending the contact form', ' ', 7] })
    expect(at.shown().tests).toMatchObject({ testers: [{ status: 'could-not-test' }], notChecked: ['Sending the contact form', '7'] })
    expect(JSON.stringify(answer)).not.toContain('notChecked')
  })

  test('the chat is asked for it once every tester has answered, not before', async ($, on) => {
    world(on)
    await open($)
    expect(JSON.stringify(await hand($, 'running'))).not.toContain('notChecked')
    expect(JSON.stringify(await hand($, 'done'))).toContain('notChecked')
  })
})

describe('her presses on a finding', () => {
  const report = ($: any) => $.tool.call({ tool: 'mcp__vibe-team__test_report', target: 'the preview', testers: [], failures: [{ id: 'login', title: 'A login comes up', impact: 'blocker', status: 'found' }] } as any)

  for (const [verb, status] of [['later', 'later'], ['dismiss', 'dismissed'], ['reopen', 'found']] as const) {
    test(`"${verb}" is on the page at once and costs no turn of the chat`, async ($, on) => {
      const at = world(on)
      await open($)
      await report($)
      const asked = at.prompts.length
      await press(at, { kind: 'finding', postId: `${verb}:login` })
      expect(at.shown().tests.failures[0].status).toBe(status)
      expect(at.prompts.length).toBe(asked)
    })
  }

  test('"Ask for a fix" goes to the chat, and the page does not say it is being fixed before it is', async ($, on) => {
    const at = world(on)
    await open($)
    await report($)
    await press(at, { kind: 'finding', postId: 'fix:login' })
    expect(at.prompts.at(-1)).toContain('A login comes up')
    expect(at.shown().tests.failures[0].status).toBe('found')
  })

  test('"Start the first test" goes to the chat', async ($, on) => {
    const at = world(on)
    await open($)
    await press(at, { kind: 'test', postId: 'browser' })
    expect(at.prompts.at(-1)).toContain('Browser journeys')
  })
})

describe('when the page offers a merge', () => {
  const texts = (at: any) => at.shown().posts.map((post: any) => post.text)
  const verdict = ($: any, result: string) => $.agent.report({ agentId: 'checker-1', subagentType: 'vibe-team:checker', provider: { plugin: 'vibe-team@inline', tier: 'user' }, status: 'completed', text: `No findings.\n\nVerdict: ${result} | project shop | PR 12 | commit ${'a'.repeat(40)}` } as any)

  test('no merge is offered before the Checker, only a review', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull()] }) })
    await open($)
    expect(texts(at)).toContain('Request a Checker review of "Add the cart"?')
    expect(texts(at)).not.toContain('Merge "Add the cart"?')
  })

  for (const [result, checks, isOffered] of [['safe', 'passed', true], ['safe', 'failed', false], ['safe', 'running', false], ['fix-first', 'passed', false], ['could-not-check', 'passed', false]] as const) {
    test(`Checker says ${result}, checks ${checks}: merge ${isOffered ? 'is' : 'is not'} offered`, async ($, on) => {
      const at = world(on, { scan: scanOf({ prs: [pull({ checks })] }) })
      await open($)
      await verdict($, result)
      expect(texts(at).includes('Merge "Add the cart"?')).toBe(isOffered)
    })
  }

  test('a change without automatic checks is offered after the Checker, and the page says so', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull({ checks: 'none' })] }) })
    await open($)
    await verdict($, 'safe')
    const card = at.shown().posts.find((post: any) => post.text === 'Merge "Add the cart"?')
    expect(card.context).toContain('no automated checks')
    // Whatever the button is called, pressing it asks for a last look at the checks.
    expect(card.choices[0].copy).toContain('Right before merging, check on GitHub')
    expect(card.choices[1].copy).not.toContain('Right before merging')
  })

  for (const [what, more] of [['clashes with main', { hasConflict: true }], ['is still a draft', { isDraft: true }]] as const) {
    test(`a change that ${what} is not offered, even when the Checker says safe`, async ($, on) => {
      const at = world(on, { scan: scanOf({ prs: [pull(more)] }) })
      await open($)
      await verdict($, 'safe')
      expect(texts(at)).not.toContain('Merge "Add the cart"?')
    })
  }

  // Git shows no merge for these either: both ask placeOf.
  for (const [what, more] of [['goes into another branch', { into: 'claude/base-08af45' }], ['has no result of the conflict check', { conflict: 'unknown' }]] as const) {
    test(`a change that ${what} is not offered, and nothing is asked about it`, async ($, on) => {
      const at = world(on, { scan: scanOf({ prs: [pull(more)] }) })
      await open($)
      await verdict($, 'safe')
      expect(at.shown().posts.filter((post: any) => post.id.startsWith('rule-pr-12'))).toEqual([])
    })
  }

  test('a conflict names the branch it is with', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull({ hasConflict: true, into: 'claude/base-08af45' })] }) })
    await open($)
    expect(at.shown().posts.find((post: any) => post.id === 'rule-pr-12').context).toContain('conflict with base,')
  })

  test('a new commit after the check takes the merge away again', async ($, on) => {
    const at = world(on, { scan: scanOf({ prs: [pull()] }) })
    await open($)
    await verdict($, 'safe')
    expect(texts(at)).toContain('Merge "Add the cart"?')
    at.scan = scanOf({ prs: [pull({ head: 'b'.repeat(40) })] })
    await $.tool.call({ tool: 'Bash', command: 'git push' })
    await at.clock.advance(1000)
    expect(texts(at)).not.toContain('Merge "Add the cart"?')
  })
})
