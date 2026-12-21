import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { allPosts, chips, clip, cut, explainAsk, keepPosts, keepReason, movePlan, openDecisions, prPostIds, RUNNING, say, stageOf, stepReason, stillOpen, whole, LESSON_CHOICES, lessonFrom } from './cards'
import { currentGoal, followParts, goalLine, goOn, hasParts, isOpen, keepPr, keepSteps, keyOf, moveGoals, NOT_ON_PAGE, tieSteps } from './goals'
import { COORDINATOR, decidedLines, HELPERS_NEXT } from './rules'
import { GOAL_TOOL, HELPERS, POST_TOOL, RECALL_TOOL, TEST_TOOL, testsFrom, TOOLS, WATCH_TOOL } from './tools'
import { keepChat, keepShared, openChats, sharedIn } from './chats'
import { isCheckerReport, verdictIn } from './verdict'
import { anywayNumber, isMerge, pinned, plainMerge } from './merge'
import { askOf, entriesOf, entryNamed, lessonsText, lineOf, olderText, relatedText, relatedTo } from './memory.js'
import { verdictFor, waitsFor, type Waits } from './ready.js'
import { briefWithPanel, handedOver, ifStarted, NEW_CHAT_TOOL } from './handover'
import type { Click, Goal, Helper, PanelState, PlanStep, Post, ProjectMemory, Role, Scan, Verdict } from '../types'

const PANE = 'vibe-team'
// Where her projects live. The panel watches one of them at a time.
const DEV = '~/dev'
// The project watched until she picks another.
const DEFAULT_PROJECT = `${DEV}/personal-site`
// $.store key: the project being watched, as "~/dev/<folder name>". Kept between sessions and reloads.
const PROJECT_KEY = 'project'
// A project's folder name: the same rule as the page's server and scripts/projects.py.
const PROJECT_NAME = /^[A-Za-z0-9_.-][A-Za-z0-9_. -]{0,59}$/
// $.store key for what the panel remembers about a project that is not being watched right now.
const bundleKey = (name: string) => `bundle:${name}`
// "~/dev/personal-site" -> "personal-site", which is also what the scan calls the project.
const nameOf = (project: string) => project.replace(/\/+$/, '').split('/').pop() ?? ''
// The app's own task list: what the Coordinator keeps while it works.
const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
// The app's box at the end of a turn: the question the Coordinator leaves her with.
const WRAP_TOOL = 'mcp__ccd_turn__wrap_up'
// Commands after which the project looks different: the panel reads it again.
const CHANGES_PROJECT = /\bgit\b[^|;&]*\b(commit|push|merge|pull|rebase|checkout|switch|branch|worktree)\b|\bgh\s+pr\s+(create|merge|close|reopen|ready)\b/
// The model that writes a page explanation: an alias for the small fast one.
const EXPLAIN_MODEL = 'haiku'
// Where the web page's server writes each button press, one JSON line per click.
const INBOX = '/Users/mac/dev/vibe-team/panel/inbox.jsonl'
// The folder this copy lives in, so that a preview never writes lessons into the page in use.
const homeOf = ($: EngineInterface) => $.plugin.root.replace(/\/+$/, '').replace(/\/[^/]+$/, '')
const lessonsFile = ($: EngineInterface) => `${homeOf($)}/panel/lessons.json`
const STATE_FILE = '/Users/mac/dev/vibe-team/panel/state.json'
// $.store key: how many bytes of the inbox have been handled. Kept between sessions and reloads.
const INBOX_OFFSET = 'inboxOffset'
const INBOX_CHUNK = 1024 * 1024
// A click older than this (the page was used while no session ran) is not acted on.
const CLICK_MAX_AGE_MS = 10 * 60_000

const EMPTY: PanelState = { status: 'idle', scan: null, note: '', posts: [], helpers: [], dismissed: [] }

const panel = atom({ plugin: 'vibe-team', key: 'panel' } as const, EMPTY, { shape: 'panel-2' })

// Records what she decided about a piece of advice, so unused techniques can be found later.
async function logAdvice($: EngineInterface, advice: string, decision: string) {
  await $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/log.py`, advice, decision], { timeoutMs: 10_000 })
    .catch(() => null)
}

let scanTimer: { cancel: () => void } | null = null
let isAutoScanning = false
let wantsScan = false

// Work changed the project: read it again shortly. Several changes close together are one reading.
function scanSoon($: EngineInterface, waitMs = 800) {
  scanTimer?.cancel()
  scanTimer = $.clock.after(waitMs, () => void autoScan($))
}

// Never two readings at once; a change that arrives during one is read right after it.
async function autoScan($: EngineInterface) {
  if (isAutoScanning || isSwitching) {
    wantsScan = true
    if (isSwitching) scanSoon($)
    return
  }
  isAutoScanning = true
  try {
    await scanNow($)
  } finally {
    isAutoScanning = false
    if (wantsScan) {
      wantsScan = false
      scanSoon($)
    }
  }
}

// A new session starts with an empty panel: take out what was kept about the project.
async function restoreMemory($: EngineInterface) {
  const state = await read($, panel)
  if (state.scan !== null || state.posts.length > 0) return
  await swapMemory($, '', nameOf(await watchedProject($)), false).catch(() => null)
}

// The project this chat's work is for. She can put another one on show while it works: the work stays with its own.
let workOn = ''
// The project its task list was written for.
let planFor = ''
// The project on show that this chat was told about, while it works on another.
let toldShown = ''

// Only the chat knows which project a message is about, so it is told when the page shows another one than it works on: once, and with every press there.
async function otherWork($: EngineInterface, isPress = false) {
  // Just after another chat switched, nothing is read of the new project yet, but its name is known.
  const shown = (await read($, panel)).scan?.project ?? nameOf(await watchedProject($))
  if (workOn === '' || workOn === shown) {
    toldShown = ''
    return ''
  }
  if (toldShown === shown && !isPress) return ''
  toldShown = shown
  return `Vibe Team: the page shows ${shown}, and you are working on ${workOn}. If this is work for ${shown}, call ${WATCH_TOOL} with "${shown}" first: until then all you report is kept with ${workOn}.`
}

// The panel as it is for the project this chat works on. While the page shows another one, that is what was put away for it.
async function mine($: EngineInterface): Promise<PanelState> {
  const state = await read($, panel)
  if (workOn === '' || workOn === (state.scan?.project ?? nameOf(await watchedProject($)))) return state
  const memory = await loadMemory($, workOn)
  return { ...state, ...memory, tests: memory.tests ?? undefined, scan: { ...state.scan, project: workOn } as Scan }
}

// All a chat reports is saved with its own project, never with the one that happens to be on show.
async function changeMine($: EngineInterface, change: (was: PanelState) => PanelState) {
  if (workOn === '' || workOn === ((await read($, panel)).scan?.project ?? nameOf(await watchedProject($)))) return update($, panel, change)
  const next = change(await mine($))
  await $.store.set(bundleKey(workOn), memoryOf(next))
  // The list and whether it works are the chat's own, whatever is on show.
  await update($, panel, (was): PanelState => ({ ...was, plan: next.plan ?? [], queued: next.queued ?? [], isWorking: next.isWorking === true }))
}

// Tells the other chats, through the store, what this one is doing.
async function sayHere($: EngineInterface) {
  const state = await read($, panel)
  if (state.isAwake !== true) return
  const project = workOn || (state.scan?.project ?? nameOf(await watchedProject($)))
  const work = { project, planFor: planFor || project, isWorking: state.isWorking === true, onGoal, plan: state.plan ?? [], helpers: state.helpers, queued: state.queued ?? [] }
  await keepChat($, await $.session.id(), work).catch(() => null)
}

// A chat that closed is taken off the page, and one that came back put on it, by one that was open all along: the first by name, so only one does it.
let wereOpen: string[] | null = null
async function watchChats($: EngineInterface) {
  await sayHere($)
  const open = Object.keys(await openChats($)).sort()
  // Also one that came back: after the laptop slept, a working chat can be missing for a moment.
  const before = wereOpen ?? open
  wereOpen = open
  if (String(before) === String(open) || before.find(id => open.includes(id)) !== (await $.session.id())) return
  await catchUp($)
  await publish($)
}

async function publish($: EngineInterface, isFromScan = false) {
  const state = await read($, panel)
  const scan = state.scan
  if (!scan) return
  // Another session switched project: what this one holds is about the old one. Read the new one instead of showing it.
  if (nameOf(await watchedProject($)) !== scan.project) {
    if (!isFromScan && !isSwitching) void scanNow($)
    return
  }
  // Kept on every change, so closing the app or starting a new session loses nothing. Before the page is written: that takes longer.
  if (!isSwitching) await $.store.set(bundleKey(scan.project), memoryOf(state)).catch(() => null)
  const me = await $.session.id()
  await sayHere($)
  const { [me]: mine, ...others } = await openChats($)
  const chats = [mine, ...Object.values(others)].filter(chat => chat !== undefined).map(chat => {
    // Each thing stands with the project it is for: a chat can have moved on while its helper or its list is still about another.
    const isHere = chat.project === scan.project
    return { isWorking: isHere && chat.isWorking, plan: chat.planFor === scan.project ? chat.plan : [], helpers: chat.helpers.filter(helper => (helper.project ?? chat.project) === scan.project), queued: isHere ? chat.queued : [] }
  })
  const card = (post: Post) => ({
    id: post.id,
    role: post.role,
    kind: post.kind,
    text: post.text,
    advice: post.advice,
    context: post.context ?? '',
    reason: post.reason ?? '',
    source: post.source ?? '',
    detail: post.detail ?? '',
    full: post.full ?? '',
    isFromRules: post.isFromRules,
    answered: post.answered ?? '',
    explanation: post.explanation ?? '',
    explainPending: post.explainPending ?? false,
    choices: post.kind === 'decision' ? post.options.map(option => ({ label: option, copy: say.pick(scan, post, option) })) : [],
    doIt: post.kind === 'note' && !post.id.endsWith(RUNNING) ? say.doNote(scan, post) : '',
    explain: say.explain(post),
  })
  const open = Object.keys({ [me]: mine, ...others })
  const payload = {
    updatedAt: Date.now(),
    scan,
    posts: allPosts(state, scan).filter(post => !state.dismissed.includes(post.id)).map(card),
    chats,
    helpers: chats.flatMap(chat => chat.helpers),
    verdicts: state.verdicts ?? {},
    tests: state.tests ?? null,
    projects: state.projects ?? [scan.project],
    plan: chats.flatMap(chat => chat.plan),
    goals: state.goals ?? [],
    shared: (await sharedIn($, scan.project)).map(({ chat, ...one }) => ({ ...one, isOpen: open.includes(chat) })),
    isWorking: chats.some(chat => chat.isWorking),
    queued: chats.flatMap(chat => chat.queued),
    checks: chips(scan),
    stepNote: stepReason(scan),
    copy: { syncMain: say.syncMain(scan), tidy: say.tidy(scan) },
  }
  await $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/publish.py`, JSON.stringify(payload)], { timeoutMs: 10_000 })
    .catch(() => null)
}

// How many bytes a text takes in the file (UTF-8), to move the inbox offset by.
const bytesOf = (text: string) => {
  let bytes = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  return bytes
}

// Something she asked while the Coordinator is busy is on the page at once, so she sees it was not lost.
async function queueAsk($: EngineInterface, text: string) {
  if ((await read($, panel)).isWorking !== true) return
  await update($, panel, (was): PanelState => ({ ...was, queued: [...(was.queued ?? []), clip(text.replace(/\s+/g, ' ').trim(), 140)].slice(-8) }))
  void publish($)
}

// A click on the web page becomes a prompt for the Coordinator. Framed as the plugin's message, never as her typed words.
async function submitClick($: EngineInterface, label: string, sentence: string) {
  const note = await otherWork($, true)
  await queueAsk($, `You pressed "${label}"`)
  await $.prompt
    .submit({ text: `Panel click: Rachel pressed "${label}" on the Vibe Team page.\n${sentence}${note && `\n${note}`}` })
    .catch(() => null)
}

// Taking over what another chat saved can bring another project: then what was pressed is no longer on show.
const isStillOn = async ($: EngineInterface, scan: Scan | null) => nameOf(await watchedProject($)) === scan?.project

async function markAnswered($: EngineInterface, post: Post, label: string) {
  const { scan } = await read($, panel)
  await catchUp($)
  if (!(await isStillOn($, scan))) return
  await update($, panel, (was): PanelState => ({
    ...was,
    posts: was.posts.map(one => (one.id === post.id ? { ...one, answered: label } : one)),
    answered: post.isFromRules ? { ...(was.answered ?? {}), [post.id]: label } : (was.answered ?? {}),
  }))
}

// Rachel answered a decision in the chat: the Coordinator names it by id, or by words its headline holds.
// Nothing changes unless exactly one open decision is meant.
async function answerDecision($: EngineInterface, answers: { postId?: unknown; match?: unknown; choice?: unknown }) {
  const choice = String(answers.choice ?? '').trim().slice(0, 60)
  const postId = typeof answers.postId === 'string' ? answers.postId.trim() : ''
  const match = typeof answers.match === 'string' ? answers.match.trim().toLowerCase() : ''
  const own = await mine($)
  const isAway = workOn !== '' && own.scan?.project !== (await read($, panel)).scan?.project
  // Cards made by rules are known only for the project on show; of another one, only what was posted.
  const open = isAway ? own.posts.filter(post => post.kind === 'decision' && !post.answered && !own.dismissed.includes(post.id)) : openDecisions(own)
  const list = open.length === 0 ? 'No decision is open.' : `Open decisions: ${open.map(post => `${post.id} "${post.text}"`).join('; ')}`
  const away = isAway ? ` ${await otherWork($, true)}` : ''
  const no = (why: string) => ({ isDone: false, text: `Nothing was changed: ${why} ${list}${away}` })
  if (choice === '') return no('answers.choice is empty.')
  if (postId === '' && match === '') return no('answers needs a postId or a match.')
  const found = postId !== '' ? open.filter(post => post.id === postId) : open.filter(post => post.text.toLowerCase().includes(match))
  if (found.length === 0) return no(postId !== '' ? `no open decision has the id ${postId}.` : `no open decision's text contains "${match}".`)
  const post = found[0]
  if (found.length > 1 || !post) return no(`${found.length} open decisions contain "${match}"; use postId.`)
  if (post.advice !== '') await logAdvice($, post.advice, `Chose "${choice}" (in the chat)`)
  if (isAway) await changeMine($, was => ({ ...was, posts: was.posts.map(one => (one.id === post.id ? { ...one, answered: choice } : one)) }))
  else await markAnswered($, post, choice)
  const saved = await settleLesson($, workOn || ((await read($, panel)).scan?.project ?? ''), post, choice)
  return { isDone: true, text: `Marked "${post.text}" (${post.id}) as answered: ${choice}.${saved}${askReason(post, choice)}` }
}

// Keeps the verdict in a Checker's report, with the commit it read and the run that gave it. A new verdict reopens that
// pull request's rule posts: an old answer or "Not now" was about the state before it. Answers with what the chat is told.
async function keepVerdict($: EngineInterface, report: string, agent: string): Promise<string> {
  const found = verdictIn(report)
  if ('why' in found) return `Vibe Team kept no verdict: ${found.why}. If this was a pull request, ask the same Checker to end with that line. Never write one for it.`
  await catchUp($)
  const { result, head } = found
  const pr = String(found.pr)
  const ids = prPostIds(found.pr)
  const without = (map: Record<string, string>) => Object.fromEntries(Object.entries(map).filter(([id]) => !ids.includes(id)))
  const keep = (was: Pick<ProjectMemory, 'answered' | 'explained' | 'dismissed' | 'verdicts'>) => ({
    verdicts: { ...was.verdicts, [pr]: { result, head, agent } },
    ...(was.verdicts[pr]?.result === result && was.verdicts[pr]?.head === head
      ? {}
      : { answered: without(was.answered), explained: without(was.explained), dismissed: was.dismissed.filter(id => !ids.includes(id)) }),
  })
  if (found.project === nameOf(await watchedProject($))) {
    await update($, panel, (was): PanelState => ({
      ...was,
      ...keep({ answered: was.answered ?? {}, explained: was.explained ?? {}, dismissed: was.dismissed, verdicts: was.verdicts ?? {} }),
      explaining: (was.explaining ?? []).filter(id => !ids.includes(id)),
    }))
  } else {
    // Another project than the one on show: kept with that project, for when she switches and for the merge guard.
    const memory = await loadMemory($, found.project)
    await $.store.set(bundleKey(found.project), { ...memory, ...keep(memory) })
  }
  const kept = `Vibe Team kept this verdict: ${found.project} #${pr} is ${result} at commit ${head.slice(0, 7)}. It stops counting when anything newer is pushed.`
  return [kept, await picturesMissing($, found.project, found.pr, head)].filter(part => part !== '').join(' ')
}

// Said when it matters instead of in every chat's rules. Quiet only when the pictures of the newest version are known to be there.
async function picturesMissing($: EngineInterface, project: string, number: number, head: string) {
  const scan = (await read($, panel)).scan
  const pr = scan?.project === project ? scan.prs.find(one => one.number === number) : undefined
  if (pr?.proof?.commit === head) return ''
  return `${pr ? `Her card for #${number} has no pictures of this version.` : `If her card for #${number} has no pictures of this version, make them.`} If she can see the change on a screen: run it, look at it yourself, then python3 -B "${$.plugin.root}/scripts/proof.py" <folder it runs in> ${number} --after <http://localhost:port or preview> --tried "<what you did and saw>" --not-checked "<what you did not>", with --page or --size phone when that is where the change is. It opens no login page; if it refuses, tell her why.`
}

// True when the last answer laid out work in parts and no goal is on the page: the next message brings a reminder.
let laidOutParts = false
// The goal this chat took up, with its project ("shop:g1"). Only this chat is told to go on with it, so two chats never do the same part.
let onGoal = ''
const goalNow = (state: PanelState) => currentGoal(state.goals ?? [], state.scan?.project, onGoal)
// The chat's task list, and the same steps kept with the part of the goal they belong to.
const withPlan = (was: PanelState, plan: PlanStep[]): PanelState => {
  const project = was.scan?.project ?? ''
  // Work for another project than the one on show is no part of a goal here.
  if (planFor !== '' && planFor !== project) return { ...was, plan }
  const goal = project === '' ? undefined : goalNow(was)
  const tied = tieSteps(plan, was.plan ?? [], goal ? keyOf(project, goal) : '')
  if (goal && tied.some(step => step.status === 'in_progress' && step.goal === keyOf(project, goal))) onGoal = keyOf(project, goal)
  return { ...was, plan: tied, goals: keepSteps(was.goals ?? [], tied, project) }
}

// The question this turn leaves her with, by post id: the whole answer is added to it when the turn ends.
let askedNow = ''
const ASK = 'ask-'

// A question at the end of a turn is also a decision on the page, so she never has to look for it in the chat.
async function mirrorAsk($: EngineInterface, input: Record<string, unknown>, id: string) {
  const text = typeof input.ask === 'string' ? input.ask.trim() : ''
  const options = (Array.isArray(input.actions) ? input.actions : [])
    .map(one => (one as { label?: unknown } | null)?.label)
    .filter((label): label is string => typeof label === 'string' && label.trim() !== '')
    .slice(0, 3)
  // The Coordinator already put this turn's question on the page itself.
  if (text === '' || options.length === 0 || askedNow !== '') return
  askedNow = `${ASK}${id}`
  const post: Post = { id: askedNow, role: 'coordinator', kind: 'decision', text, options, advice: '', context: cut(String(input.recap ?? ''), 300), isFromRules: false }
  await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts.filter(one => !one.id.startsWith(ASK)), post]) }))
  await publish($)
}

// She answered in the chat: the question does not stay open on the page.
async function closeAsk($: EngineInterface, text: string) {
  const isOpen = (post: Post) => post.id.startsWith(ASK) && !post.answered
  const open = (await mine($)).posts.find(isOpen)
  if (!open) return
  const label = open.options.find(option => option.toLowerCase() === text.trim().toLowerCase()) ?? 'Answered in the chat'
  await changeMine($, was => ({ ...was, posts: was.posts.map(post => (isOpen(post) ? { ...post, answered: label } : post)) }))
  void publish($)
}

// Writes what Explain shows on a post. A rule post is rebuilt on every scan, so its explanation lives in the state's maps.
async function setExplain($: EngineInterface, post: Post, isPending: boolean, explanation?: string) {
  await update($, panel, (was): PanelState => {
    if (!post.isFromRules) {
      return {
        ...was,
        posts: was.posts.map(one =>
          one.id === post.id ? { ...one, explainPending: isPending, ...(explanation === undefined ? {} : { explanation }) } : one,
        ),
      }
    }
    const explaining = (was.explaining ?? []).filter(id => id !== post.id)
    return {
      ...was,
      explaining: isPending ? [...explaining, post.id] : explaining,
      explained: explanation === undefined ? (was.explained ?? {}) : { ...(was.explained ?? {}), [post.id]: explanation },
    }
  })
}

// Explain, answered on the page: marks the post as being explained, asks a small model directly, and keeps
// the answer on the post. When the model cannot be asked, the old way: the Coordinator explains in the chat.
async function explainOnPage($: EngineInterface, scan: Scan, post: Post) {
  if (post.explainPending) return
  if (post.explanation) return publish($)
  await setExplain($, post, true)
  await publish($)
  let answer = ''
  try {
    // Where this version of the app has no $.model, the call throws and the chat explains instead.
    const reply = await $.model.complete({ model: EXPLAIN_MODEL, prompt: explainAsk(scan, post), maxTokens: 400, timeoutMs: 45_000 })
    if (reply.isAnswered) answer = reply.text.trim().slice(0, 1500)
  } catch {
    answer = ''
  }
  // The model took a while: what another chat saved meanwhile stays.
  await catchUp($)
  // She switched project while it was being written: the answer belongs to a post that is no longer shown.
  if (!(await isStillOn($, scan))) return
  await setExplain($, post, false, answer === '' ? undefined : answer)
  await publish($)
  if (answer === '') await submitClick($, 'Explain', say.explain(post))
}

// An explanation cut off by a session ending would stay "being written" for ever: a new session clears those marks.
async function clearPendingExplains($: EngineInterface) {
  await update($, panel, (was): PanelState => ({
    ...was,
    explaining: [],
    posts: was.posts.map(one => (one.explainPending ? { ...one, explainPending: false } : one)),
  }))
}

// What was learned in a project, as the page reads it. The file is only on this Mac.
async function lessonsOf($: EngineInterface, project: string): Promise<unknown[]> {
  const held = await $.fs.read(lessonsFile($)).then(text => JSON.parse(text) as Record<string, unknown> | null, () => null).catch(() => null)
  const found = held?.[project]
  return Array.isArray(found) ? found : []
}

// One line of the inbox. Malformed lines, unknown posts and stale or repeated clicks are dropped.
async function handleClick($: EngineInterface, line: string) {
  if (line.trim() === '') return
  let click: Click
  try {
    click = JSON.parse(line) as Click
  } catch {
    return
  }
  if (click === null || typeof click !== 'object') return
  if (typeof click.at === 'number' && Date.now() - click.at > CLICK_MAX_AGE_MS) return
  // Picking a project on the page is done here, with the same checks as the watch tool; the Coordinator is not asked.
  // Awaited, so a press that follows it in the inbox is about the new project.
  if (click.kind === 'watch') {
    await switchProject($, click.project)
    return
  }
  await catchUp($)
  // These buttons send words the scan holds. One kept from before it held them is read again; without them the press is not used up.
  const needsWords = click.kind === 'sync' || click.kind === 'tidy' || click.kind === 'do'
  // The page is open and what it shows was read a while ago.
  if (click.kind === 'read') return scanSoon($)
  // "Goal 1, part 1" is in every project: a press counts only for the one her page showed. Another chat can have switched since.
  const now = async () => nameOf(await watchedProject($))
  const unlock = async () => {
    const held = await $.store.get(REFUSED).catch(() => null)
    const one = { at: click.at ?? Date.now(), project: click.shown ?? (await now()), id: click.postId ?? click.kind ?? '' }
    await $.store.set(REFUSED, [...(Array.isArray(held) ? held : []), one].slice(-20)).catch(() => null)
  }
  const isElsewhere = async () => {
    const onShow = await now()
    if (click.shown === undefined || click.shown === onShow) return false
    await unlock()
    await submitClick($, 'a button', `She pressed it on the page of ${click.shown}, while the page was changing to ${onShow}. Nothing was done with it. Tell her so in one line; if she still wants it, she goes back to ${click.shown} on the page and presses again.`)
    return true
  }
  if (await isElsewhere()) return
  // Another chat can just have switched project: then the new one is read first.
  const held = (await read($, panel)).scan
  if (!held || (needsWords && !held.say)) {
    await scanNow($)
    // Reading takes a while.
    if (await isElsewhere()) return
  }
  const state = await read($, panel)
  const scan = state.scan
  if (!scan || (needsWords && !scan.say)) {
    await unlock()
    return submitClick($, 'a button', `The project on show (${await now()}) could not be read, so nothing was done with it. Tell her, and ask her to press it again.`)
  }
  if (click.kind === 'sync') return submitClick($, 'Update local main', say.syncMain(scan))
  if (click.kind === 'tidy') return submitClick($, 'Clean up old branches', say.tidy(scan))
  if (click.kind === 'task') {
    const task = scan.tasks?.find(one => `task-${one.number}` === click.postId && !one.isDone)
    if (task) await submitClick($, `Start: ${task.title}`, say.task(scan, task))
    return
  }
  if (click.kind === 'part') {
    const asked = /^goal-(g\d+):(\d+)$/.exec(click.postId ?? '')
    if (asked) {
      const goal = state.goals?.find(one => one.id === asked[1])
      if (!goal) return
      const part = goal.parts[Number(asked[2]) - 1]
      // Starting an idea that has its parts is her yes to it.
      if (part && !goal.isAgreed) await update($, panel, (was): PanelState => ({ ...was, goals: (was.goals ?? []).map(one => (one.id === goal.id ? { ...one, isAgreed: true } : one)) }))
      // While the chat is still on something else, it takes the goal up itself, with the tool.
      if (part && !state.isWorking) onGoal = keyOf(scan.project, goal)
      await publish($)
      return submitClick($, `Start: ${part?.name ?? goal.title}`, say.goal(scan, goal, part ? Number(asked[2]) : 0))
    }
    // "part-hosting" puts the site online; "part-safety:2" is the third thing Safety is judged on.
    const [id, index] = (click.postId ?? '').replace(/^part-/, '').split(':')
    const part = scan.structure?.parts.find(one => one.id === id)
    if (!part) return
    if (index === undefined) return id === 'hosting' ? submitClick($, 'Put it online with Vercel', say.part(scan, part.name, null)) : undefined
    const fact = part.facts?.[Number(index)]
    if (fact?.is === false) await submitClick($, `${part.name}: ${fact.text}`, say.part(scan, part.name, fact.text))
    return
  }
  if (click.kind === 'version') {
    // "version-51:2" is the second version of pull request 51.
    const [, pr, version] = /^version-(\d{1,6}):(\d{1,2})$/.exec(click.postId ?? '') ?? []
    if (pr && version) await submitClick($, `Go back to version ${version}`, say.version(scan, Number(pr), Number(version)))
    return
  }
  if (click.kind === 'memory') {
    const asked = askOf(click.postId, { scan, entries: entriesOf({ scan, posts: allPosts(state, scan), goals: state.goals ?? [], lessons: await lessonsOf($, scan.project) }), home: homeOf($) })
    // The entry was changed or is gone since her page drew it.
    if (!asked) return unlock()
    return submitClick($, asked.label, asked.text)
  }
  if (click.kind === 'shots') {
    const pr = scan.prs.find(one => `shots-${one.number}` === click.postId && !one.isFork)
    if (!pr) return
    if (!scan.say?.shots) return unlock()
    return submitClick($, `Request screenshots for #${pr.number}`, say.shots(scan, pr))
  }
  if (click.kind === 'compare') {
    // "compare-29-28": two open changes that share files, as the page named them.
    const pair = scan.collisions.find(one => `compare-${one.a}-${one.b}` === click.postId)
    const [one, other] = [pair?.a, pair?.b].map(number => scan.prs.find(pr => pr.number === number))
    if (!one || !other) return
    if (!scan.say?.compare) return unlock()
    return submitClick($, `Compare #${one.number} and #${other.number}`, say.compare(scan, one, other))
  }
  if (click.kind === 'undo') {
    // "undo-<commit>" is one version of main that the page showed. One that cannot be taken out has no button.
    const point = scan.recentMerges.find(one => one.sha && `undo-${one.sha}` === click.postId && one.undo !== 'first' && one.undo !== 'gone')
    if (!point) return
    if (!scan.say?.undo) return unlock()
    return submitClick($, `Revert ${point.pr ? `#${point.pr}` : point.title ?? point.branch}`, say.undo(scan, point))
  }
  const post = allPosts(state, scan).find(one => one.id === click.postId)
  if (!post) return
  if (click.kind === 'explain') {
    // Not awaited: the model takes a few seconds, and other clicks should not wait behind it.
    void explainOnPage($, scan, post).catch(() => null)
    return
  }
  if (click.kind === 'skip') {
    if (state.dismissed.includes(post.id)) return
    if (post.role === 'consultant') await logAdvice($, post.text, 'Not now')
    await catchUp($)
    if (!(await isStillOn($, scan))) return
    await update($, panel, (was): PanelState => ({ ...was, dismissed: [...was.dismissed, post.id].slice(-60) }))
    await publish($)
    return
  }
  // A post answered once is not acted on twice.
  if (post.answered) return
  if (click.kind === 'choice') {
    const option = typeof click.choice === 'number' ? post.options[click.choice] : undefined
    if (option === undefined) return
    if (post.advice !== '') await logAdvice($, post.advice, `Chose "${option}"`)
    await markAnswered($, post, option)
    const saved = await settleLesson($, scan.project, post, option)
    await publish($)
    return submitClick($, option, say.pick(scan, post, option) + saved + askReason(post, option))
  }
  if (click.kind === 'do') {
    if (post.role === 'consultant') await logAdvice($, post.text, 'Do it')
    await markAnswered($, post, 'Do it')
    await publish($)
    return submitClick($, 'Do it', say.doNote(scan, post) + askReason(post, 'Do it'))
  }
}

let inboxTimer: { cancel: () => void } | null = null
let isReadingInbox = false

// Reads what the web page added to the inbox since last time. The offset lives in $.store, and is moved
// with compare-and-set before the lines are handled, so two timers or two sessions never handle a click twice.
async function pollInbox($: EngineInterface) {
  if (isReadingInbox) return
  isReadingInbox = true
  try {
    if (!(await hasPresses($))) return
    const size = await $.fs.stat(INBOX).then(
      stat => (stat.kind === 'file' ? stat.size : 0),
      () => 0,
    )
    const held = await $.store.get(INBOX_OFFSET, { isVersioned: true })
    const offset = typeof held.value === 'number' ? held.value : null
    if (offset === null || size < offset) {
      // First run ever: start at the end, so old clicks are never replayed. A file that shrank starts over.
      await $.store.set(INBOX_OFFSET, offset === null ? size : 0, { ifVersion: held.version })
      return
    }
    if (size === offset) return
    const length = Math.min(size - offset, INBOX_CHUNK)
    const text = await $.fs.read(INBOX, { offset, length })
    // Only whole lines: a line still being written waits for the next tick.
    const end = text.lastIndexOf('\n')
    const fresh = end >= 0 ? text.slice(0, end + 1) : length === INBOX_CHUNK ? text : ''
    if (fresh === '') return
    const claim = await $.store.set(INBOX_OFFSET, offset + bytesOf(fresh), { ifVersion: held.version })
    if (!claim.isSet) return
    for (const line of fresh.split('\n')) await handleClick($, line)
  } catch {
    // A missing file or a busy store: try again at the next tick.
  } finally {
    isReadingInbox = false
  }
}

function watchInbox($: EngineInterface) {
  inboxTimer?.cancel()
  let ticks = 0
  inboxTimer = $.clock.every(1000, () => {
    void pollInbox($)
    if (++ticks % 10 === 0) void watchChats($).catch(() => null)
  })
}

// An agent's instructions: helpers/<name>.md, below the front matter. Empty when the file cannot be read.
async function agentPrompt($: EngineInterface, name: string) {
  const file = await $.process.run(['cat', `${$.plugin.root}/helpers/${name}.md`], { timeoutMs: 10_000 }).catch(() => null)
  return (file?.stdout ?? '').split('---').slice(2).join('---').trim()
}

// The project being watched, as "~/dev/<folder name>": the stored one, or the default when none (or nonsense) is stored.
async function watchedProject($: EngineInterface) {
  const held = await $.store.get(PROJECT_KEY).catch(() => undefined)
  const name = typeof held === 'string' && held.startsWith(`${DEV}/`) ? held.slice(DEV.length + 1) : ''
  return PROJECT_NAME.test(name) && !name.includes('..') ? `${DEV}/${name}` : DEFAULT_PROJECT
}

// What the panel remembers about the project on show, to put away while another is watched.
const memoryOf = (state: PanelState): ProjectMemory => ({
  posts: state.posts.map(post => (post.explainPending ? { ...post, explainPending: false } : post)),
  dismissed: state.dismissed,
  answered: state.answered ?? {},
  explained: state.explained ?? {},
  verdicts: state.verdicts ?? {},
  tests: state.tests ?? null,
  goals: state.goals ?? [],
  goalCount: state.goalCount ?? 0,
})

// What was put away for a project; empty for one never watched before, or when what is stored is not a bundle.
async function loadMemory($: EngineInterface, name: string): Promise<ProjectMemory> {
  const held = (await $.store.get(bundleKey(name)).catch(() => undefined)) as Partial<ProjectMemory> | null | undefined
  const kept = held !== null && typeof held === 'object' ? held : {}
  const map = <T,>(value: unknown) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, T>) : {})
  return {
    posts: Array.isArray(kept.posts) ? keepPosts(kept.posts) : [],
    dismissed: Array.isArray(kept.dismissed) ? kept.dismissed.filter(id => typeof id === 'string').slice(-60) : [],
    answered: map<string>(kept.answered),
    explained: map<string>(kept.explained),
    verdicts: map<Verdict>(kept.verdicts),
    tests: kept.tests !== null && typeof kept.tests === 'object' ? kept.tests : null,
    goals: Array.isArray(kept.goals) ? kept.goals.filter(goal => Array.isArray(goal?.parts)) : [],
    goalCount: typeof kept.goalCount === 'number' ? kept.goalCount : 0,
  }
}

// Puts one project's posts, answers, verdicts and test report away (when isSaving) and takes out another's.
// The scan is emptied: the next one fills it, and the rule posts with it. The helper list is not a project's; it stays.
async function swapMemory($: EngineInterface, from: string, to: string, isSaving: boolean) {
  if (isSaving) await $.store.set(bundleKey(from), memoryOf(await read($, panel)))
  const memory = await loadMemory($, to)
  await update($, panel, (was): PanelState => ({
    status: 'loading',
    scan: null,
    note: '',
    posts: memory.posts,
    helpers: was.helpers,
    dismissed: memory.dismissed,
    answered: memory.answered,
    explained: memory.explained,
    explaining: [],
    verdicts: memory.verdicts,
    ...(memory.tests ? { tests: memory.tests } : {}),
    goals: memory.goals,
    goalCount: memory.goalCount ?? 0,
    ...(was.projects ? { projects: was.projects } : {}),
    ...(was.plan ? { plan: was.plan } : {}),
    ...(was.isWorking ? { isWorking: true } : {}),
    ...(was.queued ? { queued: was.queued } : {}),
    ...(was.isAwake ? { isAwake: true } : {}),
  }))
}

// Is this a project she can watch? A folder name (never a path) directly inside ~/dev that is a git project.
async function findProject($: EngineInterface, asked: unknown): Promise<{ name: string; why: string }> {
  const name = typeof asked === 'string' ? asked.trim() : ''
  if (name === '') return { name: '', why: 'no project name was given.' }
  if (name.includes('/') || name.includes('..') || !PROJECT_NAME.test(name)) {
    return { name: '', why: `"${clip(name, 60)}" is not a folder name inside ${DEV} (a name, not a path: letters, digits, spaces, dot, dash and underscore).` }
  }
  const ran = await $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/projects.py`, name], { timeoutMs: 20_000 })
    .catch(() => null)
  let found: { ok?: boolean; why?: string } = {}
  try {
    found = JSON.parse(ran?.stdout ?? '') as { ok?: boolean; why?: string }
  } catch {
    found = {}
  }
  if (found === null || found.ok !== true) return { name: '', why: `"${name}": ${found?.why ?? 'the folder could not be checked'}.` }
  return { name, why: '' }
}

// The folders she can switch to, newest work first. Empty when they could not be listed.
async function listProjects($: EngineInterface) {
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/projects.py`], { timeoutMs: 20_000 }).catch(() => null)
  try {
    const list = JSON.parse(ran?.stdout ?? '') as unknown
    return Array.isArray(list) ? list.filter((name): name is string => typeof name === 'string' && PROJECT_NAME.test(name)).slice(0, 40) : []
  } catch {
    return []
  }
}

const scanFound = (scan: Scan) =>
  `The scan found ${scan.prs.length} open pull request${scan.prs.length === 1 ? '' : 's'}; ai.has is ${scan.ai?.has === true}.`

let isSwitching = false
let checksTimer: { cancel: () => void } | null = null

// Switches the panel to another project: the watch tool and the page's project list both end here.
// The current project's memory is put away, the other's taken out, and the other project is read and shown.
// When it cannot be read, everything goes back to the project that was on show.
async function switchProject($: EngineInterface, asked: unknown): Promise<{ isDone: boolean; text: string }> {
  const from = nameOf(await watchedProject($))
  const no = (why: string) => ({ isDone: false, text: `Not switched: ${why} The panel is still on ${from}.` })
  const found = await findProject($, asked)
  if (found.why !== '') return no(found.why)
  const to = found.name
  if (to === from) {
    const scan = (await read($, panel)).scan
    return { isDone: true, text: `The panel is already on ${to}.${scan && scan.project === to ? ` ${scanFound(scan)}` : ''}` }
  }
  if (isSwitching) return no('another switch is still under way; try again in a moment.')
  // What is put away is the newest, not what this chat remembers.
  await catchUp($, true)
  if (isSwitching) return no('another switch is still under way; try again in a moment.')
  isSwitching = true
  try {
    try {
      await swapMemory($, from, to, true)
      await $.store.set(PROJECT_KEY, `${DEV}/${to}`)
    } catch {
      await swapMemory($, to, from, false).catch(() => null)
      await scanNow($)
      return no(`the posts of ${from} could not be put away first.`)
    }
    await scanNow($)
    const scan = (await read($, panel)).scan
    if (!scan || scan.project !== to) {
      await swapMemory($, to, from, false).catch(() => null)
      await $.store.set(PROJECT_KEY, `${DEV}/${from}`).catch(() => null)
      await scanNow($)
      return no(`${to} could not be read.`)
    }
    // One line in the new project's own list, so the page says where it is. An older one of these is replaced.
    const post: Post = {
      id: `post-watch-${Date.now()}`,
      role: 'coordinator',
      kind: 'report',
      text: `Switched to ${to}.`,
      options: [],
      advice: '',
      isFromRules: false,
    }
    await update($, panel, (was): PanelState => ({
      ...was,
      posts: keepPosts([...was.posts.filter(one => !one.id.startsWith('post-watch-')), post]),
    }))
    await publish($)
    try {
      $.ui.toast(`Switched to ${to}.`)
    } catch {
      // No toasts in this version of the app: the post says it.
    }
    return { isDone: true, text: `Now watching ${to} (${scan.path}). The panel shows this project now. ${scanFound(scan)}` }
  } finally {
    isSwitching = false
  }
}

async function scanNow($: EngineInterface): Promise<void> {
  await catchUp($, true)
  await update($, panel, (was): PanelState => ({ ...was, status: 'loading', note: '' }))
  const project = await watchedProject($)
  const name = nameOf(project)
  // Another session switched project: what this one remembers is about the old one, which that session put away.
  const shown = (await read($, panel)).scan?.project
  if (shown !== undefined && shown !== name && !isSwitching) await swapMemory($, shown, name, false).catch(() => null)
  try {
    const [ran, listed] = await Promise.all([
      $.process.run(['python3', '-B', `${$.plugin.root}/scripts/scan.py`, project], { timeoutMs: 120_000 }),
      listProjects($),
    ])
    // She switched while this was being read: it is about the wrong project now.
    if ((await watchedProject($)) !== project) return isSwitching ? undefined : scanNow($)
    const scan = JSON.parse(ran.stdout) as Scan
    // Reading takes a while: another chat can have saved something meanwhile, and that must not be written over.
    await catchUp($, true)
    const projects = listed.includes(name) ? listed : [name, ...listed]
    await update($, panel, (was): PanelState =>
      scan.ok
        ? {
            ...was,
            status: 'ready',
            scan,
            projects,
            note: scan.problems.join('; '),
            answered: stillOpen(scan, was.answered ?? {}, was.verdicts ?? {}),
            explained: stillOpen(scan, was.explained ?? {}, was.verdicts ?? {}),
            // A verdict is kept only while its pull request is still open.
            verdicts: Object.fromEntries(
              Object.entries(was.verdicts ?? {}).filter(([number]) => scan.prs.some(pr => String(pr.number) === number)),
            ),
          }
        : { ...was, status: 'failed', scan: null, projects, note: scan.problems.join('; ') },
    )
  } catch {
    await update($, panel, (was): PanelState => ({ ...was, status: 'failed', note: 'Couldn’t read the project. Check that its folder is still in ~/dev.' }))
  }
  await publish($, true)
  const latest = (await read($, panel)).scan
  if (latest) void takeShot($, latest)
  // Checks finish on GitHub without telling anyone: look again while some are running.
  checksTimer?.cancel()
  checksTimer = latest?.prs.some(pr => !pr.isDraft && pr.checks === 'running') ? $.clock.after(45_000, () => void autoScan($)) : null
}

// --- Asleep until she asks, and one panel shared by every chat that is awake ---

// What opens Vibe Team in a chat. Her dictation writes "vibe coding" in several ways.
const OPENS_PANEL = /(打开|开启|开一下|开)\s*(一下)?\s*(这个|那个)?\s*(vibe\s*team|面板)|\bopen\s+(the\s+)?(panel|vibe\s*team)\b|\bstart\s+vibe\s*(team|coding)\b/i
const SAYS_VIBE = /\b(vibe|spy|wipe|vibes|five|bye)\s*-?\s*cod(e|ing)\b|\bvibe\s*team\b/i
const opensPanel = (text: string) => OPENS_PANEL.test(text) || (text.length <= 120 && SAYS_VIBE.test(text) && !/[?？]|什么是|what is/i.test(text))

const PAGE_URL = 'http://localhost:8770'
// $.store keys shared by all her chats: who wrote last, which chat gets her presses, and who is editing which file.
const WRITER = 'writer'
const OWNER = 'owner'
const CLAIMS = 'claims'
// Presses nothing was done with: the page's server passes them on, and the page makes those buttons pressable again.
const REFUSED = 'refused'
const OWNER_STALE_MS = 30_000
const CLAIM_MS = 45 * 60_000

type Claim = { session: string; agent: string; at: number }

let wasComposedAsleep = false
let beats = 0
// How many times she has spoken since this copy loaded: a refused edit goes through once she has answered.
let asks = 0
const refused = new Map<string, number>()

// Another chat wrote to the panel since this one did: take its version of the project before changing anything.
async function catchUp($: EngineInterface, isReading = false) {
  const me = await $.session.id()
  const writer = await $.store.get(WRITER).catch(() => undefined)
  // While this chat switches project, what it holds is half one and half the other: it takes the rest over afterwards.
  if (writer === me || isSwitching) return
  const { scan, status } = await read($, panel)
  if (writer !== undefined) {
    await swapMemory($, '', nameOf(await watchedProject($)), false).catch(() => null)
    if (scan && scan.project === nameOf(await watchedProject($))) await update($, panel, (was): PanelState => ({ ...was, scan, status }))
    // What this chat read of the project is older than what the other one saw.
    if (!isReading) scanSoon($)
  }
  await $.store.set(WRITER, me).catch(() => null)
}

// The chat she is talking in is the one her presses go to.
async function takePresses($: EngineInterface) {
  await $.store.set(OWNER, { id: await $.session.id(), at: Date.now() }).catch(() => null)
}

// True when presses are for this chat. A chat that closed stops saying so, and another one takes over.
async function hasPresses($: EngineInterface) {
  const held = (await $.store.get(OWNER).catch(() => null)) as { id?: string; at?: number } | null | undefined
  const isMine = held?.id === (await $.session.id())
  if (isMine && ++beats % 10 !== 0) return true
  if (!isMine && Date.now() - Number(held?.at ?? 0) < OWNER_STALE_MS) return false
  await takePresses($)
  return true
}

const readClaims = async ($: EngineInterface) => {
  const held = await $.store.get(CLAIMS).catch(() => null)
  const all = held !== null && typeof held === 'object' ? (held as Record<string, Claim>) : {}
  return Object.fromEntries(Object.entries(all).filter(([, claim]) => Date.now() - claim.at < CLAIM_MS))
}

async function dropClaims($: EngineInterface, isGone: (claim: Claim) => boolean) {
  const all = await readClaims($)
  await $.store.set(CLAIMS, Object.fromEntries(Object.entries(all).filter(([, claim]) => !isGone(claim)))).catch(() => null)
}

const exists = ($: EngineInterface, path: string) => $.fs.stat(path).then(() => true, () => false)

// Why this edit must wait, or nothing. Two kinds: somebody else is in the same file, or a stage was skipped.
async function whyWait($: EngineInterface, file: string, agent: string, isNew: boolean) {
  const at = /^(.*\/dev\/([^/]+))\/(\.claude\/worktrees\/[^/]+\/)?(.+)$/.exec(file)
  if (!at) return ''
  const [, root = '', project = '', tree = '', rest = ''] = at
  const state = await read($, panel)
  const session = await $.session.id()
  const key = `${project}/${rest}`
  const refuse = (id: string, why: string) => {
    const before = refused.get(id)
    if (agent === 'main' && before !== undefined && asks > before) return ''
    if (before === undefined) refused.set(id, asks)
    return why
  }

  const claims = await readClaims($)
  const holder = claims[key]
  const isOtherChat = holder !== undefined && holder.session !== session
  const isOtherHelper =
    holder !== undefined && !isOtherChat && holder.agent !== agent && state.helpers.some(helper => helper.id === holder.agent && !helper.isDone)
  if (isOtherChat || isOtherHelper) {
    const why = refuse(
      `file:${key}:${agent}`,
      `${isOtherChat ? 'Another chat' : 'Another helper'} is changing ${rest} right now (last edit ${Math.max(1, Math.round((Date.now() - holder.at) / 60_000))} min ago). Two people in one file is how conflicts start. ${
        agent === 'main' ? 'Do something else first, or ask Rachel; after she answers, the same edit goes through.' : 'Leave this file and say so in your report.'
      }`,
    )
    if (why !== '') return why
  }

  const kind = state.scan?.kind?.kind ?? 'website'
  const isWebsite = kind === 'website'
  const isCode = /\.(tsx?|jsx?|css|html)$/.test(rest) || (!isWebsite && /\.(py|swift|kt|java|dart|gd|cs|lua|go|rs|c|cpp|m)$/.test(rest))
  if (isCode && state.scan?.project === project && state.scan.steps.length > 0) {
    const inProject = async (...names: string[]) => {
      for (const name of names) if ((await exists($, `${root}/${name}`)) || (tree !== '' && (await exists($, `${root}/${tree}${name}`)))) return true
      return false
    }
    const guide = `${$.plugin.root}/guides/stages.md`
    if (!(await inProject('SPEC.md', 'docs/SPEC.md', 'docs/BLUEPRINT.md', 'CLAUDE.md'))) {
      const why = refuse(`plan:${project}`, `This project has no plan yet, so no code. Read ${guide}, ask Rachel what is open, and write docs/SPEC.md. If she says to skip it, the same edit goes through.`)
      if (why !== '') return why
    }
    // Such a page is itself the sign of a website, also in a worktree or folder the scan has not read yet.
    if ((isWebsite || kind === 'unknown') && isNew && /(^|\/)app\/.+\/page\.(tsx|jsx)$/.test(rest) && !(await inProject('.vercel'))) {
      const why = refuse(`vercel:${project}`, 'Vercel is not connected yet, so nobody could see this page. Connect it before adding pages. If Rachel says to skip it, the same edit goes through.')
      if (why !== '') return why
    }
  }
  await $.store.set(CLAIMS, { ...claims, [key]: { session, agent, at: Date.now() } }).catch(() => null)
  return ''
}

// --- The merge guard: a merge typed as a command follows the same rules as the Merge button on the page ---

const PLAIN_SHAPE = 'Run the merge with Bash, as a command of its own, with the number written out: cd <project folder> && gh pr merge 12 --merge.'
const MERGE_UNCHECKED = 'Merge blocked: Vibe Team couldn\'t check this pull request. Report this in the chat.'
const refuseMerge = (why: string) => ({ deny: `Merge blocked by Vibe Team. ${why} Do not merge it another way.` })
// Pull request number -> the commit that was refused, and those she then let through.
const refusedMerges = new Map<string, string>()
const anyway = new Map<string, string>()

function hearAnyway(text: string) {
  const number = anywayNumber(text)
  const head = refusedMerges.get(number)
  if (head !== undefined) anyway.set(number, head)
}

// Why a merge waits, for each answer of the one test in ready.js.
const MERGE_WAITS: Record<Waits, string> = {
  '': '',
  'checks-failed': 'Its automated checks failed. Fix the cause.',
  'checks-running': 'Its automated checks are still running. Wait for them to finish.',
  'checks-unread': 'Its automated checks could not be read. Check them on GitHub, then try again.',
  'fix-first': 'The Checker requested changes. Fix its findings, then run another Checker review.',
  'could-not-check': 'The Checker review could not be completed. Run it again.',
  'not-reviewed': 'The Checker has not reviewed its latest commit. Run the vibe-team:checker agent on it; the result is recorded automatically.',
}

// What to do with a command: leave it alone, refuse it, or run it pinned to the commit that was checked.
async function guardMerge($: EngineInterface, typed: string): Promise<{ deny?: string; command?: string }> {
  if (!isMerge(typed) || !(await isAwake($))) return {}
  const merge = plainMerge(typed)
  if (merge === 'help') return {}
  if (merge === null) return refuseMerge(PLAIN_SHAPE)
  const folder = merge.folder || (await $.session.cwd())

  const ran = await $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/pull.py`, folder, merge.target, merge.repo], { timeoutMs: 20_000 })
    .catch(() => null)
  let pr: { ok?: boolean; number?: number; head?: string; state?: string; checks?: string } = {}
  try {
    pr = (JSON.parse(ran?.stdout ?? '') ?? {}) as typeof pr
  } catch {
    pr = {}
  }
  const head = pr.head ?? ''
  if (pr.ok !== true || !/^[0-9a-f]{7,40}$/.test(head)) return refuseMerge('The pull request could not be read from GitHub, so its status is unknown. Check the number and the folder, then try again.')
  // Already merged or closed: GitHub answers that itself. Still tied, in case the shell stands in another project.
  if (pr.state !== 'OPEN') return { command: pinned(typed, head) }

  const number = String(pr.number)
  if (anyway.get(number) !== head) {
    await catchUp($)
    const project = /\/dev\/([^/]+)/.exec(folder)?.[1] ?? ''
    const held = [(await read($, panel)).verdicts?.[number], project === '' ? undefined : (await loadMemory($, project)).verdicts[number]]
    const verdict = held.map(one => verdictFor(one, head)).find(one => one !== 'none') ?? 'none'
    const why = MERGE_WAITS[waitsFor(pr.checks, verdict)]
    if (why !== '') {
      refusedMerges.set(number, head)
      return refuseMerge(`Pull request #${number} is not ready to merge. ${why} Explain this in the chat. Only the project owner can override it, by typing "merge ${number} anyway" as the whole message.`)
    }
  }
  return { command: pinned(typed, head) }
}

// The page's small server, started when it is not running.
async function startPage($: EngineInterface) {
  const start = `curl -s -m 2 -o /dev/null ${PAGE_URL} || { cd "$HOME/dev/vibe-team/panel" && nohup python3 server.py >/dev/null 2>&1 </dev/null & }`
  await $.process.run(['sh', '-c', start], { timeoutMs: 8000 }).catch(() => null)
}

// The decisions of the project on show, from its folder on the laptop. Once for each project: she can also switch on the page.
let decidedFor = ''
async function decided($: EngineInterface) {
  const { path, project } = (await read($, panel)).scan ?? {}
  if (!path || !project || project === decidedFor) return ''
  const ran = await $.process.run(['sh', '-c', 'for file in docs/DECISIONS.md DECISIONS.md; do [ -e "$1/$file" ] && exec cat "$1/$file"; done; exit 0', 'sh', path], { timeoutMs: 5000 }).catch(() => null)
  // Not read (too slow, or stopped): said, and tried again with the next message. No file is an answer too.
  if (ran?.exitCode !== 0) return `- The decisions made before in ${project} could not be read just now: look in docs/DECISIONS.md before reversing anything.`
  decidedFor = project
  const entries = await recorded($)
  return [decidedLines(ran.stdout, project), olderText(entries), lessonsText(entries)].filter(line => line !== '').join('\n')
}

// The decisions and lessons of the project this chat works on. Empty while the page shows another one: its scan is not about this chat's work.
async function recorded($: EngineInterface) {
  const { scan } = await read($, panel)
  if (!scan || (workOn !== '' && workOn !== scan.project)) return []
  return entriesOf({ scan, lessons: await lessonsOf($, scan.project) })
}

// What this chat was given already is not sent twice.
const given = new Set<string>()
let lastAsk = ''

// Past decisions that share words with what she just asked, in full, and noted for the page.
async function related($: EngineInterface, asked: string) {
  const entries = await recorded($)
  lastAsk = clip(asked.replace(/\s+/g, ' ').trim(), 80)
  const found = relatedTo(asked, entries).filter(({ entry }) => !given.has(entry.id))
  if (found.length === 0) return ''
  const project = (await read($, panel)).scan?.project ?? ''
  await keepShared($, project, await $.session.id(), lastAsk, found.map(({ entry, words }) => ({ id: entry.id, words, why: '' }))).catch(() => null)
  for (const { entry } of found) given.add(entry.id)
  void publish($)
  return relatedText(found)
}

// Her choice that may belong in the decision log, until the log is changed. Said once with her next message, so a reason is not lost.
let owed = ''
const LESSON_FROM_TEST = 'When several failures share one cause, or a failure came back after a fix, suggest one lesson with the post tool\'s lesson. Otherwise none.'
const LESSON_FROM_GOAL = 'This goal is finished. When something in the work was corrected, failed or had to be redone, and a later task could repeat it, suggest one lesson with the post tool\'s lesson. Otherwise none.'
const unrecorded = () => {
  const text = owed === '' ? '' : `- Not in the decision log yet: the choice "${owed}". If it changed direction, add it to docs/DECISIONS.md with this work. If not, leave it and do not mention this.`
  owed = ''
  return text
}
// Saves a lesson she approved, so that it does not wait for the chat. What the chat has to know about her answer comes back.
async function settleLesson($: EngineInterface, project: string, post: Post, choice: string) {
  if (!post.lesson) return ''
  if (/^dismiss/i.test(choice)) return ' It is not saved. Do not suggest it again.'
  if (!/^(save|yes)/i.test(choice)) return ' It is not saved. Ask in one question what to change, then suggest the changed lesson the same way.'
  const row = { at: new Date().toISOString().slice(0, 10), ...Object.fromEntries(Object.entries(post.lesson).filter(([, value]) => value)) }
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/lessons.py`, project, JSON.stringify(row)], { timeoutMs: 10_000 }).catch(() => null)
  return ran?.exitCode === 0
    ? ' Vibe Team saved it: it is on the Memory page, and new chats get it. When a computer could catch the mistake, offer an automated check once, in one line. Otherwise nothing is left to do.'
    : ` Vibe Team could not save it. Add it to ${lessonsFile($)} yourself, as guides/finish.md says: ${JSON.stringify(row)}`
}

// Remembers that the reason was asked for.
const askReason = (post: Post, choice: string) => {
  const text = keepReason(post, choice)
  if (text !== '') owed = `${cut(post.text, 120)}: ${choice}`
  return text
}
const noteLogged = (input: unknown) => {
  if (owed !== '' && JSON.stringify(input).includes('DECISIONS.md')) owed = ''
}

// A chat that opens Vibe Team gets them whatever was told before.
const decidedAgain = ($: EngineInterface) => {
  decidedFor = ''
  return decided($)
}

// Where things stand, for a chat that was not there: what was done, what waits for her, who is in which file.
async function standing($: EngineInterface) {
  const state = await read($, panel)
  const project = state.scan?.project ?? nameOf(await watchedProject($))
  const me = await $.session.id()
  const busy = Object.entries(await readClaims($)).filter(([key, claim]) => claim.session !== me && key.startsWith(`${project}/`))
  const stage = stageOf(state.scan)
  const taken = Object.entries(await openChats($)).filter(([id]) => id !== me).map(([, chat]) => chat.onGoal)
  return [
    `Vibe Team is open in this chat. The panel is on ${project}, at ${PAGE_URL}: show that page to Rachel in the browser pane, and say in one line where things stand.`,
    `If she means another project, switch with ${WATCH_TOOL}.`,
    ...state.posts.filter(post => post.kind === 'report').slice(-3).map(post => `- Done before: ${post.text}`),
    ...openDecisions(state).slice(0, 4).map(post => `- Waiting for her: ${post.text}`),
    stage ? `- Stage it is in: ${stage}` : '',
    ...(state.goals ?? []).filter(goal => goal.isAgreed && isOpen(goal)).map(goal => `- ${goalLine(goal)} ${taken.includes(keyOf(project, goal)) ? 'Another open chat took it up: do not start a part of it here, unless she says that chat stopped.' : 'If she wants to go on with it, start there.'}`),
    busy.length > 0 ? `- Another chat is changing: ${busy.slice(0, 6).map(([key]) => key.slice(project.length + 1)).join(', ')}` : '',
    await decidedAgain($),
    '- Techniques she has approved: ~/dev/vibe-team/library/techniques.md',
  ].filter(line => line !== '').join('\n')
}

const rules = ($: EngineInterface) => COORDINATOR.replaceAll('GUIDES/', `${$.plugin.root}/guides/`).replaceAll('SCRIPTS/', `${$.plugin.root}/scripts/`)

// Opens Vibe Team in this chat: its tools, its helpers, and the project as the last chat left it.
async function wake($: EngineInterface, isFirst: boolean) {
  await registerTools($)
  await update($, panel, (was): PanelState => ({ ...was, isAwake: true }))
  if (isFirst) await startPage($)
  await clearPendingExplains($)
  await restoreMemory($)
  await catchUp($)
  await takePresses($)
  watchInbox($)
  // The first version drew a small panel beside the chat. The page replaced it: close one that is still open.
  void $.ui.close({ id: PANE }).catch(() => null)
  if (!isFirst) return void scanNow($)
  // A chat started inside a project is about that project.
  const here = /\/dev\/([^/]+)/.exec(await $.session.cwd())?.[1]
  if (here && here !== nameOf(await watchedProject($))) {
    const moved = await switchProject($, here)
    if (moved.isDone) return
  }
  // With no chat awake the page can show another project by itself: start from the one she left there.
  if (!here) {
    const left = await $.process.run(['cat', STATE_FILE], { timeoutMs: 5000 }).catch(() => null)
    try {
      const page = JSON.parse(left?.stdout ?? '') as { by?: string; scan?: { project?: string } }
      if (page.by === 'page' && page.scan?.project !== nameOf(await watchedProject($)) && (await switchProject($, page.scan?.project)).isDone) return
    } catch {
      // Nothing on show yet.
    }
  }
  await scanNow($)
}

const isAwake = async ($: EngineInterface) => (await read($, panel)).isAwake === true

// A picture of the live site, taken again only when a new version is live. Never waited for.
async function takeShot($: EngineInterface, scan: Scan) {
  if (scan.where !== 'live' || scan.shot?.sha === scan.live.sha) return
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/shot.py`, scan.path, scan.live.sha], { timeoutMs: 60_000 }).catch(() => null)
  if ((ran?.stdout ?? '').includes('"isNew": true')) scanSoon($)
}

async function registerTools($: EngineInterface) {
  for (const tool of TOOLS) await $.tool.register(tool)
  // The watched project is a stored value: written once here, so every later read finds the same one.
  await $.store.set(PROJECT_KEY, await watchedProject($)).catch(() => null)
  for (const helper of HELPERS) {
    const prompt = await agentPrompt($, helper.name)
    if (prompt !== '') await $.agent.register({ ...helper, prompt })
  }
}

export const register: Register = on => {
  // A chat starts with the command alone. Everything else waits until she opens Vibe Team.
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'vibe-team', description: 'Open the Vibe Team panel in this chat' })
    const state = await read($, panel)
    if (state.isAwake || state.scan !== null) await wake($, false)

    return next(e)
  })

  // "Vibe coding, open the panel": the chat wakes before the model reads the message.
  on('prompt.submit', async ($, e, next) => {
    const isHers = e.origin.kind === 'composer' || e.origin.kind === 'bridge' || e.origin.kind === 'sdk'
    if (!isHers) return next(e)
    asks += 1
    hearAnyway(e.text)
    if (await isAwake($)) {
      await takePresses($)
      await catchUp($)
      await closeAsk($, e.text)
      await queueAsk($, e.text)
      const state = await read($, panel)
      const own = await mine($)
      const goal = onGoal === '' ? undefined : (own.goals ?? []).find(one => one.isAgreed && isOpen(one) && keyOf(own.scan?.project ?? '', one) === onGoal)
      const told = [await decided($), await related($, e.text), unrecorded(), await otherWork($), goal ? goOn(goal) : '', laidOutParts ? NOT_ON_PAGE : ''].filter(line => line !== '').join('\n')
      laidOutParts = false
      return next(told === '' ? e : { ...e, context: [...(e.context ?? []), told] })
    }
    if (!opensPanel(e.text)) return next(e)
    const needsRules = wasComposedAsleep
    await wake($, true)
    const told = `${needsRules ? `${rules($)}\n\n` : ''}${[await standing($), await related($, e.text)].filter(line => line !== '').join('\n')}\n${HELPERS_NEXT}`

    return next({ ...e, context: [...(e.context ?? []), told] })
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (await isAwake($)) {
      const me = await $.session.id()
      await dropClaims($, claim => claim.session === me)
      await keepChat($, me, null).catch(() => null)
      // The page knows at once that nobody is there, instead of waiting for the mark to go stale.
      const held = (await $.store.get(OWNER).catch(() => null)) as { id?: string } | null | undefined
      if (held?.id === me) await $.store.set(OWNER, null).catch(() => null)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'vibe-team' }, async $ => {
    await wake($, true)

    return { text: `Vibe Team is open in this chat: ${PAGE_URL}` }
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (!(await isAwake($))) {
      wasComposedAsleep = true
      return composed
    }

    return {
      ...composed,
      sections: [...composed.sections, { id: 'vibe-team-coordinator', text: rules($), scope: 'session' as const }],
    }
  })

  // A session speaks into the panel.
  on('tool.run', { tool: POST_TOOL }, async ($, e) => {
    const input = e as unknown as {
      role?: Role
      kind?: Post['kind']
      text?: string
      options?: string[]
      advice?: string
      context?: string
      reason?: string
      source?: string
      detail?: string
      answers?: { postId?: unknown; match?: unknown; choice?: unknown }
      lesson?: unknown
      verdict?: unknown
      tool_use_id: string
    }
    await catchUp($)
    const said: string[] = []
    if (input.answers && typeof input.answers === 'object') {
      const answer = await answerDecision($, input.answers)
      // Not exactly one decision meant: nothing is changed and nothing is posted.
      if (!answer.isDone) return { result: answer.text }
      said.push(answer.text)
    }
    if (input.verdict !== undefined) said.push('No verdict was kept: it comes only from the Checker\'s own report.')
    const post: Post = {
      id: `post-${input.tool_use_id}`,
      role: input.role ?? 'coordinator',
      kind: input.kind ?? 'report',
      text: String(input.text ?? '').slice(0, 400),
      options: (input.options ?? []).slice(0, 3).map(option => cut(String(option), 40)),
      advice: cut(String(input.advice ?? ''), 300),
      context: cut(String(input.context ?? ''), 300),
      reason: cut(String(input.reason ?? ''), 300),
      source: String(input.source ?? '').slice(0, 120),
      detail: String(input.detail ?? '').slice(0, 400),
      isFromRules: false,
    }
    if (input.lesson !== undefined) {
      const state = await mine($)
      const lesson = lessonFrom(input.lesson, state.posts, (await lessonsOf($, state.scan?.project ?? '')).map(one => String((one as { title?: unknown } | null)?.title ?? '')))
      if (typeof lesson === 'string') return { result: [...said, lesson].join(' ') }
      // A report sent in the same call stays a report of its own.
      if (input.kind === 'report' && post.text.trim() !== '') {
        const report = { ...post }
        await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts, report]) }))
        post.id += '-lesson'
      }
      Object.assign(post, { role: 'coordinator', kind: 'decision', text: `A lesson worth remembering: ${lesson.title}`, options: LESSON_CHOICES, advice: '', reason: '', context: [lesson.wrong || lesson.worked, `Next time: ${lesson.change}`].filter(Boolean).join(' '), detail: '', source: '', lesson })
    }
    // A call that only answers a decision may come without words of its own.
    if (post.text.trim() !== '') {
      await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts, post]) }))
      if (post.kind === 'decision') askedNow = post.id
      const away = await otherWork($, true)
      if (away !== '') said.push(`Kept with ${workOn}, so she does not see it on the page now${post.kind === 'decision' ? `: ask her in the chat too. This decision's id is ${post.id}` : ''}. ${away}`)
      else said.push(post.kind === 'decision' ? `Shown in the Vibe Team panel. This decision's id is ${post.id}.` : 'Shown in the Vibe Team panel.')
    }

    await publish($)

    return { result: said.join(' ') || 'Nothing to show: the post had no text.' }
  })

  // The Coordinator hands in the test report: it replaces the last one whole.
  on('tool.run', { tool: TEST_TOOL }, async ($, e) => {
    await catchUp($)
    const tests = testsFrom(e as unknown as Record<string, unknown>)
    await changeMine($, was => ({ ...was, tests }))
    const isOver = tests.testers.length > 0 && tests.testers.every(one => one.status === 'done' || one.status === 'could-not-test')

    await publish($)

    const away = await otherWork($, true)

    return {
      result: `${away === '' ? 'Test report shown on the Vibe Team page' : `${away} Test report kept with ${workOn}, not on the page now`}: ${tests.testers.length} testers, ${tests.failures.length} failures, ${tests.traces.length} traces.${isOver && !tests.notChecked?.length ? ' The page says that nobody wrote down what was not checked: send the report again with notChecked.' : ''}${isOver && tests.failures.length > 0 ? ` ${LESSON_FROM_TEST}` : ''}`,
    }
  })

  // Something big she wants, or a change to it.
  on('tool.run', { tool: GOAL_TOOL }, async ($, e) => {
    await catchUp($)
    const state = await mine($)
    const input = e as unknown as Record<string, unknown>
    const was = goalNow(state)
    const { goals, goal, why, from } = moveGoals(state.goals ?? [], input, was, state.goalCount)
    if (!goals) return { result: why ?? 'Nothing changed.' }
    laidOutParts = false
    // Writing down a second goal does not take the chat off the first; starting a part of it does.
    const starts = Array.isArray(input.update) && input.update.some(row => (row as { status?: unknown } | null)?.status === 'doing')
    const isBusy = was !== undefined && was.id !== goal?.id && was.parts.some(part => part.status === 'doing')
    if (goal?.isAgreed && state.scan && (starts || !isBusy)) onGoal = keyOf(state.scan.project, goal)
    // Steps that came before her yes was written down find their part now, and steps follow a part that moved.
    const isNew = goal?.isAgreed === true && state.goals?.find(one => one.id === goal.id)?.isAgreed !== true
    const isMoved = from?.some((old, index) => old >= 0 && old !== index) === true
    const key = goal && state.scan ? keyOf(state.scan.project, goal) : ''
    const goalCount = Math.max(state.goalCount ?? 0, ...[...(state.goals ?? []), ...goals].map(one => Number(one.id.slice(1)) || 0))
    await changeMine($, now => {
      const plan = from && key !== '' ? followParts(now.plan ?? [], key, from) : (now.plan ?? [])
      return from || isNew ? withPlan({ ...now, goals, goalCount, plan }, plan) : { ...now, goals, goalCount }
    })
    await publish($)
    const isAllDone = (one?: Goal) => one !== undefined && one.parts.length > 0 && one.parts.every(part => part.status === 'done')
    const isFinished = isAllDone(goal) && !isAllDone(state.goals?.find(one => one.id === goal?.id))
    const away = await otherWork($, true)
    return { result: !goal ? 'Taken off the page.' : away !== '' ? `Kept with ${workOn}. ${goalLine(goal)} ${away}` : goal.isAgreed ? `On the Vibe Team page. ${goalLine(goal)}${isFinished ? ` ${LESSON_FROM_GOAL}` : ''}${isMoved ? ' The numbers of the parts changed: send your task list again with the new ones.' : ''}` : `On the Vibe Team page as an idea (${goal.id}). Start only when she says yes.` }
  })

  // The chat reads past decisions in full, and says why they matter now.
  on('tool.run', { tool: RECALL_TOOL }, async ($, e) => {
    await catchUp($)
    const asked = (e as unknown as { decisions?: unknown }).decisions
    const rows = (Array.isArray(asked) ? asked : []).slice(0, 6) as ({ title?: unknown; why?: unknown } | null)[]
    const entries = await recorded($)
    const found = rows.map(row => ({ title: String(row?.title ?? ''), why: cut(String(row?.why ?? '').replace(/\s+/g, ' ').trim(), 300), entry: entryNamed(String(row?.title ?? ''), entries) }))
    const known = found.flatMap(({ entry, why }) => (entry ? [{ entry, why }] : []))
    if (known.length > 0) {
      await keepShared($, (await read($, panel)).scan?.project ?? '', await $.session.id(), lastAsk, known.map(({ entry, why }) => ({ id: entry.id, words: [], why })))
      for (const { entry } of known) given.add(entry.id)
      await publish($)
    }
    const missing = found.filter(({ entry }) => !entry).map(({ title }) => `"${title}"`)
    return { result: [...known.map(({ entry }) => lineOf(entry)), missing.length > 0 ? `Not found by that title: ${missing.join(', ')}. Read docs/DECISIONS.md.` : ''].filter(line => line !== '').join('\n') || 'Nothing was asked for.' }
  })

  // Rachel asked in the chat for another project: the panel moves to it.
  on('tool.run', { tool: WATCH_TOOL }, async ($, e) => {
    const input = e as unknown as { project?: unknown }
    const answer = await switchProject($, input.project)
    // The chat says which project it is on. Its old list stays with the old one until it writes a new one.
    if (answer.isDone) {
      workOn = nameOf(await watchedProject($))
      await catchUp($)
      await publish($)
    }

    return { result: [answer.text, answer.isDone ? await decided($) : ''].filter(line => line !== '').join('\n') }
  })

  // The Coordinator's task list, shown on the page as it moves. Helpers keep lists of their own: not this one.
  on('tool.call', { tool: PLAN_TOOL }, async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && result.deny === undefined && result.isError !== true && (await isAwake($))) {
      await catchUp($)
      const input = e as unknown as Record<string, unknown>
      if (Array.isArray(input.items)) planFor = workOn || nameOf(await watchedProject($))
      await changeMine($, was => withPlan({ ...was, ...(Array.isArray(input.items) ? { queued: [] } : {}) }, movePlan(was.plan ?? [], input)))
      void publish($)
    }

    return result
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: WRAP_TOOL }, async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && result.deny === undefined && result.isError !== true && (await isAwake($))) {
      await catchUp($)
      // The app ticks its list off here, so the page does too. Work that stops for her answer is not finished,
      // and neither is work a helper is still doing: those steps stay as they are.
      const isWaiting = (e as unknown as { blocked?: unknown }).blocked === true
      if (!isWaiting)
        await changeMine($, was =>
          was.helpers.some(helper => !helper.isDone) ? was : withPlan(was, (was.plan ?? []).map(step => ({ ...step, status: 'completed' as const }))),
        )
      await mirrorAsk($, e as unknown as Record<string, unknown>, e.tool_use_id)
      void publish($)
    }

    return result
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined && (await isAwake($))) {
      await catchUp($)
      // A chat stays with its project, whatever is on show, until it says so itself with the watch tool: every guess marked work nobody did.
      if (workOn === '') workOn = nameOf(await watchedProject($))
      await update($, panel, (was): PanelState => ({ ...was, isWorking: true }))
      void publish($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && (await isAwake($))) {
      await catchUp($)
      const id = askedNow
      askedNow = ''
      laidOutParts = hasParts(e.answer) && !(await mine($)).goals?.some(isOpen)
      await changeMine($, was => ({
        ...was,
        isWorking: false,
        queued: [],
        posts: id === '' ? was.posts : was.posts.map(post => (post.id === id ? { ...post, full: e.answer.slice(0, 6000) } : post)),
      }))
      await publish($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // A commit, a push, a pull request: by the Coordinator or by a helper, the panel follows by itself.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const typed = String((e as unknown as { command?: unknown }).command ?? '')
    noteLogged(typed)
    const guard = await guardMerge($, typed)
    if (guard.deny !== undefined) return { deny: guard.deny }
    const result = await next(guard.command === undefined ? e : ({ ...e, command: guard.command } as typeof e))
    if (CHANGES_PROJECT.test(typed) && (await isAwake($))) {
      scanSoon($)
      const made = /\bgh\s+pr\s+create\b/.test(typed) ? /github\.com\/[^\s"/]+\/[^\s"/]+\/pull\/(\d+)/.exec(JSON.stringify(result)) : null
      if (made) {
        await catchUp($)
        await changeMine($, was => ({ ...was, goals: keepPr(was.goals ?? [], was.plan ?? [], was.scan?.project ?? '', Number(made[1])) }))
        void publish($)
      }
    }

    return result
  }).catch(($, e, next) =>
    // An error must not open the guard: a merge that was not checked does not run.
    next.called || !isMerge(String((e as unknown as { command?: unknown }).command ?? '')) ? next(e) : { deny: MERGE_UNCHECKED },
  )

  // The other ways a chat could merge: a command in the Terminal panel or a watcher, and the app's auto-merge.
  for (const tool of ['mcp__terminal__run_in_terminal', 'Monitor'] as const) {
    on('tool.call', { tool }, async ($, e, next) =>
      isMerge(String((e as unknown as { command?: unknown }).command ?? '')) && (await isAwake($)) ? refuseMerge(PLAIN_SHAPE) : next(e),
    ).catch(($, e, next) =>
      next.called || !isMerge(String((e as unknown as { command?: unknown }).command ?? '')) ? next(e) : { deny: MERGE_UNCHECKED },
    )
  }
  on('tool.call', { tool: 'mcp__ccd_pr__set_auto_merge' }, async ($, e, next) =>
    (e as unknown as { enabled?: unknown }).enabled !== false && (await isAwake($))
      ? refuseMerge('Auto-merge would skip the Checker review. Only the project owner can turn it on, in the app.')
      : next(e),
  ).catch(($, e, next) => (next.called || (e as unknown as { enabled?: unknown }).enabled === false ? next(e) : { deny: MERGE_UNCHECKED }))

  // A new chat she asked for joins the page from its first message, and the chat that opened it lets the work go.
  on('tool.call', { tool: NEW_CHAT_TOOL }, async ($, e, next) => {
    const input = e as unknown as { prompt?: unknown; title?: unknown; initiation?: unknown; tool_use_id: string }
    // A card picked up later by its proposal, or a start with no brief yet, has no first message to change.
    if (e.agentId !== undefined || typeof input.prompt !== 'string' || input.prompt.trim() === '' || !(await isAwake($))) return next(e)
    await catchUp($)
    const own = await mine($)
    const scan = own.scan
    const goal = onGoal === '' ? undefined : (own.goals ?? []).find(one => isOpen(one) && keyOf(scan?.project ?? '', one) === onGoal)
    // Just after the page opened, the project may not be read yet: the one it watches is named instead.
    const watched = await watchedProject($)
    const project = { name: scan?.project ?? nameOf(watched), path: scan?.path ?? watched }
    const takeUp = goal ? `${goalLine(goal)} You take it over: before you start, take it up with ${GOAL_TOOL} (goal "${goal.id}", the part you start "doing").` : ''
    const result = await next({ ...e, prompt: briefWithPanel(input.prompt, project, takeUp) } as typeof e)
    if (result.deny !== undefined || result.isError === true) return result
    const title = clip(String(input.title ?? '').trim() || 'the new chat', 60)
    // A card she may start later, or never: nothing moves yet.
    if (input.initiation === 'own_initiative') return result
    if (input.initiation === 'offer') return { ...result, context: [...(result.context ?? []), ifStarted(title)] }
    if (goal) onGoal = ''
    const post: Post = {
      id: `post-${input.tool_use_id}`, role: 'coordinator', kind: 'report', text: `Moved to a new chat: ${title}`.slice(0, 400), options: [], advice: '',
      context: 'Talk to that chat about this work. Its reports appear here.', reason: '', source: '', detail: '', isFromRules: false,
    }
    await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts, post]) }))
    void publish($)
    return { ...result, context: [...(result.context ?? []), handedOver(title)] }
  }).catch(($, e, next) =>
    // Once the chat is opened, a second try would open another one.
    next.called ? { deny: 'Vibe Team could not finish handing this work over. Look in the sidebar for the new chat before starting another.' } : next(e),
  )

  // Files being edited in the watched project: read it again once the editing pauses.
  for (const tool of ['Edit', 'Write'] as const) {
    on('tool.call', { tool }, async ($, e, next) => {
      const file = String((e as unknown as { file_path?: unknown }).file_path ?? '')
      if (!(await isAwake($))) return next(e)
      noteLogged(file)
      const why = await whyWait($, file, e.agentId ?? 'main', tool === 'Write' && !(await exists($, file)))
      if (why !== '') return { deny: why }
      const result = await next(e)
      const path = (await read($, panel)).scan?.path
      if (path && file.startsWith(`${path}/`)) scanSoon($, 2500)

      return result
    }).catch(($, e, next) => next(e))
  }

  // Helpers the session starts, with the exact prompt each one got.
  on('agent.spawn', async ($, e, next) => {
    const spawned = await next(e)
    if (!(await isAwake($))) return spawned
    await catchUp($)
    const id = spawned.agentId ?? e.tool_use_id
    const helper: Helper = { id, name: e.description, type: e.subagentType, prompt: e.prompt.slice(0, 4000), isDone: false, project: workOn || nameOf(await watchedProject($)) }
    await update($, panel, (was): PanelState => ({ ...was, helpers: [...was.helpers, helper].slice(-12) }))

    await publish($)

    return spawned
  }).catch(($, e, next) => next(e))

  on('agent.report', async ($, e, next) => {
    if (!(await isAwake($))) return next(e)
    await catchUp($)
    await dropClaims($, claim => claim.agent === e.agentId)
    await update($, panel, (was): PanelState => ({
      ...was,
      helpers: was.helpers.map(helper => (helper.id === e.agentId ? { ...helper, isDone: true } : helper)),
    }))
    const said = isCheckerReport(e) ? await keepVerdict($, e.text, e.agentId) : ''

    await publish($)

    const answer = await next(e)
    return said === '' || answer.consumed !== undefined ? answer : { ...answer, text: `${answer.text}\n\n${said}` }
  }).catch(($, e, next) => next(e))
}
