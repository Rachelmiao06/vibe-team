import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { adviceFor } from './advice.js'
import { authorOf, factsOf, inProjects, MAIN, noteAsked, noteStop, noteTool, noteTurn, noteWait, reportOf, wasHalted } from './agents'
import { handoffWords, isStep, reportWords, reviewWords, requestIn, STEPS, stepsAfter } from './handoff.js'
import { attach, changeRequest, goOnAfter, isUnderWay, isWork, keepRequest, isSameQuestion, reported, settle, waitsOn } from './requests'
import { aboutTest, apart, type Check, checkedOn, checkFrom, inChat, nextCheck, NO_POSTS, refuseCommand, refuseFile, refuseTool, resultOf, waitWords } from './checks'
import { answer, ANSWER_MAX, askFrom, asksIn, askWords, CLOSED, closingAsk, failAsks, isComing, keepAsk, QUESTION_MAX, readAnswer, secondFrom, secondWords, startAsks, whyFailed } from './asks'
import { allPosts, backupWords, chips, clip, cut, explainAsk, isBackup, isTip, keepPosts, keepReason, movePlan, openDecisions, prPostIds, RUNNING, say, stageOf, stepReason, stillOpen, tipPost, verdictOn, whole, LESSON_CHOICES, lessonFrom } from './cards'
import { noteBefore } from './design.js'
import { NOT_YOURS, answersForOwner, goOnWords, handedFrom, handedWords, noteTyped, saveResult, typedLately, waitsIn } from './look'
import { pointTo, type Moment } from './pointer'
import { currentGoal, followParts, goalLine, goOn, hasParts, isOpen, keepPr, keepSteps, keyOf, moveGoals, NO_GOAL, NOT_ON_PAGE, tieSteps, verify } from './goals'
import { isReached, openBefore, outcomeOf, outcomeWords, publishWords, reconcile, settleCards, untilOf, withLooks } from './outcome.js'
import { hasBuilt, hasChangedSince, missingLook, noteProof } from './proof'
import { COORDINATOR, decidedLines, HELPERS_NEXT, WHO } from './rules'
import { EXPLORE_TOOL, GOAL_TOOL, HELPERS, IMPACT_TOOL, POST_TOOL, RECALL_TOOL, RESULT_TOOL, TEST_TOOL, TOOLS, WATCH_TOOL } from './tools'
import { editGroup, editRequirements, findingPress, HER_WORD, isAsk, PATTERN_LABELS, patternPress, sayFinding, sayPattern, sayTests, takeReport } from './findings'
import { keepChat, keepShared, openChats, sharedIn } from './chats'
import { canWrite, chatLink, filesBy, foldersIn, keepRecords, logged, loggedFor, noteFiles, ofProject } from './record'
import { newExplore, sayExplore, sceneOf, scenarioFrom, withExplore } from './explore'
import { estimate, goId, newPreview, sayCheck, sayPreview, wishFrom } from './preview'
import { isCheckerReport, verdictIn } from './verdict'
import { letThrough, saysSkip, type Stopped } from './edits'
import { anywayNumber, isMerge, pinned, plainMerge } from './merge'
import { askOf, entriesOf, entryNamed, KEEP_DECISIONS, KEEP_PRESSED, lessonsText, lineOf, olderText, relatedText, relatedTo } from './memory.js'
import { verdictFor, waitsFor, type Waits } from './ready.js'
import { briefWithPanel, handedOver, ifStarted, NEW_CHAT_TOOL } from './handover'
import type { AgentFacts, AgentRecord, Ask, Click, Criterion, Explore, Goal, Helper, Mark, PanelState, PlanStep, Post, Preview, ProjectMemory, Publishes, Request, Reviewed, Role, Scan, Verdict } from '../types'

const PANE = 'vibe-team'
// Where her projects live. The panel watches one of them at a time.
// How a project is named in what the chats keep: "~/dev/<folder name>". The scripts read it as that folder in the owner's projects folder
// (plugin/scripts/home.py), which is ~/dev unless they chose another.
const DEV = '~/dev'
// The project watched until she picks another.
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
// The folder this copy lives in. Never a fixed path: a plugin and a page from two copies would read two different inboxes, and a preview would write into the page in use.
const homeOf = ($: EngineInterface) => $.plugin.root.replace(/\/+$/, '').replace(/\/[^/]+$/, '')
const panelFolder = ($: EngineInterface) => `${homeOf($)}/panel`
const inboxOf = ($: EngineInterface) => `${panelFolder($)}/inbox.jsonl`
const lessonsFile = ($: EngineInterface) => `${panelFolder($)}/lessons.json`
// $.store key: how many bytes of the inbox have been handled. Kept between sessions and reloads.
const INBOX_OFFSET = 'inboxOffset'
const INBOX_CHUNK = 1024 * 1024
// A click older than this (the page was used while no session ran) is not acted on.
const CLICK_MAX_AGE_MS = 10 * 60_000
const VERDICTS_KEPT = 60

const EMPTY: PanelState = { status: 'idle', scan: null, note: '', posts: [], helpers: [], dismissed: [] }

const panel = atom({ plugin: 'vibe-team', key: 'panel' } as const, EMPTY, { shape: 'panel-2' })
// Tiny PM was opened in this conversation. Kept with the conversation, because the app ends a chat's process while it rests
// and starts a new one with the next message: without it the chat came back asleep, and the page said that nobody was connected.
const opened = atom({ plugin: 'vibe-team', key: 'awake' } as const, false, { shape: 'awake-1' })
// The project of this chat, kept for when the app closes the chat's process and starts it again.
const ownKept = atom({ plugin: 'vibe-team', key: 'own' } as const, '', { shape: 'own-1' })

// Records what she decided about a piece of advice, so unused techniques can be found later.
async function logAdvice($: EngineInterface, advice: string, decision: string) {
  await $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/log.py`, advice, decision], { timeoutMs: 10_000 })
    .catch(() => null)
}

let scanTimer: { cancel: () => void } | null = null
let isAutoScanning = false
let wantsScan = false

// Every review of an open pull request, and the latest pull requests of the others.
const keptVerdicts = (verdicts: Record<string, Verdict>, scan: Scan) => {
  const isOpenPr = (number: string) => scan.prs.some(pr => String(pr.number) === number)
  const all = Object.entries(verdicts)
  return Object.fromEntries([...all.filter(([number]) => !isOpenPr(number)).slice(-VERDICTS_KEPT), ...all.filter(([number]) => isOpenPr(number))])
}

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

// The project this chat is on. Each chat has its own, and so has each tab of the page: another chat never moves either of them. '' until the
// chat did something or was started inside a project: it then follows the last one that was opened.
let chatProject = ''
async function stayOn($: EngineInterface, project: string) {
  chatProject = project
  await update($, ownKept, () => project, { lasts: 'transcript' })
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
  return `Tiny PM: the page shows ${shown}, and you are working on ${workOn}. If this is work for ${shown}, call ${WATCH_TOOL} with "${shown}" first: until then all you report is kept with ${workOn}.`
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
  const work = { project, isFree: chatProject === '', planFor: planFor || project, isWorking: state.isWorking === true, onGoal, plan: state.plan ?? [], main: factsOf(MAIN), helpers: state.helpers.map(helper => ({ ...helper, ...factsOf(helper.id) })), queued: state.queued ?? [] }
  const me = await $.session.id()
  // What an agent reported can be long, and stands in its record: the other chats need only how it stands.
  await keepChat($, me, { ...work, link: await chatLink($), helpers: work.helpers.map(({ result, ...helper }) => helper) }).catch(() => null)
  await keepAgents($, chatName(me), project).catch(() => null)
}

// Every agent of this chat, with what it did, for the page to open. Also after it ended, and after the chat closed.
async function keepAgents($: EngineInterface, chat: string, project: string) {
  const state = await read($, panel)
  const link = await chatLink($)
  const main = factsOf(MAIN)
  const records: AgentRecord[] = state.helpers.map(({ isDone, forAsks, files, last, asked, ...helper }) => {
    const { waits, stuck, since, at } = factsOf(helper.id)
    return { ...helper, isMain: false, project: helper.project ?? project, chat, link, since: since ?? helper.since ?? helper.endedAt ?? Date.now(), ...(at === undefined ? {} : { at }), ...(waits && !isDone ? { waits } : {}), ...(stuck && !isDone ? { stuck } : {}), ...logged(helper.id) }
  })
  const own = loggedFor(MAIN, project)
  // The step it is on names what a main agent does; without steps, the last thing it did.
  const step = (state.plan ?? []).find(one => one.status === 'in_progress') ?? (state.plan ?? []).findLast(one => one.status === 'completed')
  if (own.acts.length > 0) records.push({ id: `main-${chat}`, isMain: true, name: step?.text ?? own.acts.at(-1)?.what ?? 'Main agent', type: 'main', prompt: '', project, chat, link, since: own.acts[0]?.at ?? Date.now(), ...(main.at === undefined ? {} : { at: main.at }), ...own })
  const projects = await projectsAt($)
  await keepRecords($, records.map(one => ({ ...one, files: ofProject(one.files, projects, one.project) })))
}

// A command can write files without an edit to see. Afterwards the project says which ones changed meanwhile; the command is not held up for it.
async function seeFiles($: EngineInterface, agent: string, command: string, since: number) {
  const until = Date.now()
  if (!canWrite(command)) return
  const folders = foldersIn(command, await projectsAt($), await $.session.cwd())
  if (folders.length === 0) return
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/changed.py`, String(since), String(until), ...folders], { timeoutMs: 10_000 })
  const { files } = JSON.parse(ran.stdout) as { files: string[] }
  if (files.length > 0) noteFiles(agent, filesBy(command, files, until))
}

// A chat that closed is taken off the page, and one that came back put on it, by one that was open all along: the first by name, so only one does it.
let wereOpen: string[] | null = null
async function watchChats($: EngineInterface) {
  await sayHere($)
  // Each chat keeps the page of its own project.
  const here = nameOf(await watchedProject($))
  const open = Object.entries(await openChats($)).filter(([, chat]) => chat.project === here || chat.helpers.some(helper => helper.project === here)).map(([id]) => id).sort()
  // Also one that came back: after the laptop slept, a working chat can be missing for a moment.
  const before = wereOpen ?? open
  wereOpen = open
  const me = await $.session.id()
  if (String(before) === String(open) || before.find(id => open.includes(id)) !== me) return tellWork($, me)
  await catchUp($)
  await publish($)
}

// What the agents do moves on between two events. The chat that wrote last holds the newest state, so it alone tells the page,
// and only when something she can see changed.
let toldWork = ''
const workNow = async ($: EngineInterface) => {
  const seen = ({ at, ...facts }: AgentFacts) => ({ ...facts, at: Math.floor((at ?? 0) / 60_000) })
  return JSON.stringify(Object.values(await openChats($)).map(chat => [seen(chat.main ?? {}), chat.helpers.map(helper => seen({ at: helper.at, last: helper.last, files: helper.files, waits: helper.waits, stuck: helper.stuck } as AgentFacts))]))
}
async function tellWork($: EngineInterface, me: string) {
  if ((await $.store.get(writerOf(await watchedProject($))).catch(() => null)) !== me || (await workNow($)) === toldWork) return
  await publish($)
}

// A short name for a chat, so advice about it can be told apart from advice about another.
const chatName = (id: string) => id.slice(0, 8)

// The advice that rules give for the project on show, with what every open chat on it is doing.
async function tipsFor($: EngineInterface, state: PanelState, scan: Scan) {
  const chats = Object.entries(await openChats($)).filter(([, chat]) => chat.project === scan.project).map(([id, chat]) => ({ ...chat, id: chatName(id) }))
  return adviceFor({ scan, goals: state.goals ?? [], verdicts: state.verdicts ?? {}, chats })
}

// A card stays only while it is true: what the goal, a request or the project itself shows to be settled closes before the page is written.
async function closeSettled($: EngineInterface) {
  const state = await read($, panel)
  if (state.scan && workOn !== '' && workOn !== state.scan.project) return
  if (reconcile(state.posts, state) === state.posts) return
  await update($, panel, (was): PanelState => {
    const posts = reconcile(was.posts, was)
    const closed = posts.filter((post, index) => post !== was.posts[index])
    return { ...was, posts, requests: endWaiting(was.requests ?? [], closed) }
  })
}
// A request that waited for a question that is over waits for nothing any more.
const endWaiting = (requests: Request[], closed: Post[]) =>
  requests.map(one => {
    const over = closed.find(post => waitsOn(one, post.id))
    return over ? { ...one, state: 'ended' as const, asks: '', note: over.closed?.why ?? '', endedAt: Date.now() } : one
  })

async function publish($: EngineInterface, isFromScan = false) {
  await closeSettled($)
  const state = await read($, panel)
  const scan = state.scan
  if (!scan) {
    // A goal agreed before its project exists is kept until there is one.
    if ((await watchedProject($)) === '') await $.store.set(bundleKey(''), memoryOf(state)).catch(() => null)
    return
  }
  // Another session switched project: what this one holds is about the old one. Read the new one instead of showing it.
  if (nameOf(await watchedProject($)) !== scan.project) {
    if (!isFromScan && !isSwitching) void scanNow($)
    return
  }
  // Kept on every change, so closing the app or starting a new session loses nothing. Before the page is written: that takes longer.
  if (!isSwitching) await $.store.set(bundleKey(scan.project), memoryOf(state)).catch(() => null)
  const me = await $.session.id()
  await sayHere($)
  toldWork = await workNow($)
  const { [me]: mine, ...others } = await openChats($)
  const chats = [[me, mine] as const, ...Object.entries(others)].flatMap(([id, chat]) => {
    if (!chat) return []
    // Each thing stands with the project it is for: a chat can have moved on while its helper or its list is still about another.
    const isHere = chat.project === scan.project
    return [{ id: chatName(id), link: chat.link ?? '', isHere, isWorking: isHere && chat.isWorking, main: isHere ? (chat.main ?? null) : null, plan: chat.planFor === scan.project ? chat.plan : [], helpers: chat.helpers.filter(helper => (helper.project ?? chat.project) === scan.project), queued: isHere ? chat.queued : [] }]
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
    by: post.by ?? '',
    adviceBy: post.adviceBy ?? '',
    next: post.next ?? '',
    about: post.about ?? '',
    chat: post.id.startsWith(ASK) ? (post.chat ?? '') : '',
    tie: post.tie ?? null,
    // What a backup would hold, as read from the project. A rule's own card says it in its words already.
    covers: post.kind === 'decision' && !post.isFromRules && isBackup(post, scan) ? backupWords(scan) : '',
    isFromRules: post.isFromRules,
    weight: post.weight ?? '',
    closed: post.closed ?? null,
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
    publishes: state.publishes ?? null,
    asks: state.asks ?? [],
    requests: state.requests ?? [],
    // What she did with the advice in the Consultant column: the page works the advice out itself.
    tips: {
      gone: state.dismissed.filter(isTip),
      explained: Object.fromEntries(Object.entries(state.explained ?? {}).filter(([id]) => isTip(id))),
      explaining: (state.explaining ?? []).filter(isTip),
    },
    preview: state.preview ?? null,
    explores: state.explores ?? [],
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

// Sent with a press when what it should bring could not be put together: the chat then looks itself.
const NOT_TOLD = `- The earlier decisions and saved reviews could not be read just now. Read docs/DECISIONS.md in the project before you change anything, and say in the chat that they were missing.\n${KEEP_PRESSED}`

// A click on the web page becomes a prompt for the Coordinator. Framed as the plugin's message, never as her typed words.
async function submitClick($: EngineInterface, label: string, sentence: string, { isTracked = false, isWork = true } = {}) {
  const note = await otherWork($, true)
  // What is tracked says by itself that it waits.
  if (!isTracked) await queueAsk($, `You pressed "${label}"`)
  // The engine does not run a plugin's own hook on what that plugin sends, so what a typed message gets there is written into this one.
  const told = isWork ? await toldWithPress($, sentence).catch(() => NOT_TOLD) : ''
  return $.prompt
    .submit({ text: [`Panel click: you pressed "${label}" on the Tiny PM page.`, sentence, note, told].filter(line => line !== '').join('\n') })
    .then(() => true, () => false)
}

const NOT_PASSED = 'It could not be passed to the chat.'
// The questions this copy of the plugin sent to its chat. One that carries this chat's name and is not here was sent before the chat closed.
const sentAsks = new Set<string>()
async function sendAsk($: EngineInterface, label: string, ask: Ask, words: string) {
  const chat = chatName(await $.session.id())
  sentAsks.add(ask.id)
  await update($, panel, (was): PanelState => ({ ...was, asks: keepAsk(was.asks ?? [], { ...ask, chat }) }))
  await publish($)
  if (await submitClick($, label, words, { isWork: false })) return
  await update($, panel, (was): PanelState => ({ ...was, asks: failAsks(was.asks ?? [], one => one.id === ask.id, NOT_PASSED) }))
  await publish($)
}

// Which project each request belongs to, so its status is kept there also when another one is on show by then.
const requestsIn = new Map<string, string>()
// The last thing this chat posted: the result, when it reports how a request ended without saying it again.
let lastSaid = ''
// The request that this turn is about, when that is known: its first message names it, or the helper that comes back was started for it,
// or she answered its question in the chat.
let atWork = ''
let goesOn = ''
const helperFor = new Map<string, string>()
// The questions from the page this turn answers: a helper started now works for them.
let answering: string[] = []

// The main agent stopped a helper itself. Its end can be reported before this is known, or after.
async function sayStopped($: EngineInterface, id: unknown) {
  noteStop(id)
  if (!(await read($, panel)).helpers.some(one => one.id === id && one.end === 'stopped' && !one.stoppedBy)) return
  await update($, panel, (was): PanelState => ({ ...was, helpers: was.helpers.map(one => (one.id === id && one.end === 'stopped' ? { ...one, stoppedBy: 'main' as const } : one)) }))
  await publish($)
}

async function changeRequests($: EngineInterface, change: (state: PanelState) => Request[]) {
  const state = await read($, panel)
  const shown = state.scan?.project ?? nameOf(await watchedProject($))
  await update($, panel, (was): PanelState => ({ ...was, requests: change(was) }))
  for (const project of new Set([...requestsIn.values()].filter(name => name !== shown))) {
    const memory = await loadMemory($, project)
    await $.store.set(bundleKey(project), { ...memory, requests: change({ ...state, requests: memory.requests ?? [] }) })
  }
}

// Writes down that this chat took it, and hands it to the Main agent with the id to report on. The page shows the rest of its way.
async function handOver($: EngineInterface, scan: Scan, one: Pick<Request, 'from' | 'step' | 'label' | 'about'>, words: (id: string) => string, id = `h-${Date.now()}`): Promise<boolean> {
  const request: Request = { ...one, id, at: Number(id.slice(2)), about: clip(one.about, 160), state: 'received', chat: chatName(await $.session.id()) }
  requestsIn.set(id, scan.project)
  await update($, panel, (was): PanelState => ({ ...was, requests: keepRequest(was.requests ?? [], request) }))
  await publish($)
  if (words === NO_WORDS || (await submitClick($, one.label, words(id), { isTracked: true }))) return true
  await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'blocked', note: NOT_PASSED, endedAt: Date.now() }))
  await publish($)
  return false
}
const NO_WORDS = () => ''
const withReport = (sentence: string) => (id: string) => `${sentence}\nRequest ${id}. ${reportWords(id)}`

// Taking over what another chat saved can bring another project: then what was pressed is no longer on show.
const isStillOn = async ($: EngineInterface, scan: Scan | null) => nameOf(await watchedProject($)) === scan?.project

async function markAnswered($: EngineInterface, post: Post, label: string, isPressed = false) {
  const { scan } = await read($, panel)
  await catchUp($)
  if (!(await isStillOn($, scan))) return
  await update($, panel, (was): PanelState => ({
    ...was,
    posts: was.posts.map(one => (one.id === post.id ? { ...one, answered: label } : one)),
    answered: post.isFromRules ? { ...(was.answered ?? {}), [post.id]: label } : (was.answered ?? {}),
  }))
  return goOnWith($, post.id, label, isPressed)
}

// What waited for this answer goes on, in the chat that got it.
async function goOnWith($: EngineInterface, postId: string, choice: string, isPressed = false) {
  const chat = chatName(await $.session.id())
  let waited = ''
  await changeRequests($, was => {
    waited = (was.requests ?? []).find(one => waitsOn(one, postId))?.id ?? waited
    return goOnAfter(was.requests ?? [], postId, chat, choice, isPressed)
  })
  return isWork(choice) ? waited : ''
}

// The owner answered a decision in the chat: the Coordinator names it by id, or by words its headline holds.
// Nothing changes unless exactly one open decision is meant.
async function answerDecision($: EngineInterface, answers: { postId?: unknown; match?: unknown; choice?: unknown }) {
  const choice = String(answers.choice ?? '').trim().slice(0, 60)
  const postId = typeof answers.postId === 'string' ? answers.postId.trim() : ''
  const match = typeof answers.match === 'string' ? answers.match.trim().toLowerCase() : ''
  const own = await mine($)
  const isAway = workOn !== '' && own.scan?.project !== (await read($, panel)).scan?.project
  // Cards made by rules are known only for the project on show; of another one, only what was posted.
  const chat = chatName(await $.session.id())
  // What another chat asked at the end of a reply is answered there.
  const open = (isAway ? own.posts.filter(post => post.kind === 'decision' && !post.answered && !own.dismissed.includes(post.id)) : openDecisions(own)).filter(post => !post.id.startsWith(ASK) || (post.chat ?? chat) === chat)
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
  if (isAway) {
    await changeMine($, was => ({ ...was, posts: was.posts.map(one => (one.id === post.id ? { ...one, answered: choice } : one)) }))
    // Its request is kept with that project too, also when this chat did not take it itself.
    for (const one of own.requests ?? []) if (waitsOn(one, post.id)) requestsIn.set(one.id, workOn)
    atWork = (await goOnWith($, post.id, choice)) || atWork
  }
  else atWork = (await markAnswered($, post, choice)) || atWork
  const saved = await settleLesson($, workOn || ((await read($, panel)).scan?.project ?? ''), post, choice)
  return { isDone: true, text: `Marked "${post.text}" (${post.id}) as answered: ${choice}.${saved}${askReason(post, choice)}` }
}

// Keeps the verdict in a Checker's report, with the commit it read and the run that gave it. A new verdict reopens that
// pull request's rule posts: an old answer or "Not now" was about the state before it. Answers with what the chat is told.
async function keepVerdict($: EngineInterface, report: string, agent: string): Promise<string> {
  const found = verdictIn(report)
  if ('why' in found) return `Tiny PM kept no verdict: ${found.why}. If this was a pull request, ask the same Checker to end with that line. Never write one for it.`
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
  const kept = `Tiny PM kept this verdict: ${found.project} #${pr} is ${result} at commit ${head.slice(0, 7)}. It stops counting when anything newer is pushed.`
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

// What a question is about, when the chat is on something with a name: the goal it took up, or the task its step belongs to.
const aboutNow = (state: PanelState) => {
  const step = (state.plan ?? []).find(one => one.status === 'in_progress')
  const task = state.scan?.tasks?.find(one => one.number === Number(/^Task #?(\d+):/.exec(step?.text ?? '')?.[1]))
  const project = state.scan?.project ?? ''
  return task?.title ?? (state.goals ?? []).find(goal => onGoal !== '' && keyOf(project, goal) === onGoal)?.title ?? ''
}

// What a card is tied to, so that it closes when that is settled.
const cardFacts = (state: PanelState, text: string, context: string, request = ''): Pick<Post, 'at' | 'tie' | 'until'> => {
  const project = state.scan?.project ?? ''
  const goal = (state.goals ?? []).find(one => one.isAgreed && isOpen(one) && onGoal !== '' && keyOf(project, one) === onGoal)
  const part = goal?.parts.findIndex(one => one.status === 'doing') ?? -1
  return { at: Date.now(), tie: { ...(goal ? { goal: goal.id } : {}), ...(part >= 0 ? { part: part + 1 } : {}), ...(request !== '' && state.requests?.some(one => one.id === request && one.state !== 'completed') ? { request } : {}) }, until: untilOf({ text, context }, state.scan, Boolean(state.publishes?.link) || state.scan?.where === 'live') }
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
  await putAsk($, id, text, options, cut(String(input.recap ?? ''), 300))
}

// Whether this turn closed with the app's question box. What it says there counts, also when it asks nothing.
let hasWrapped = false
// The goal this turn put on the page as an idea: what her yes would start.
let proposed = ''

// A terminal has no such box: there the question is read from the end of the reply itself.
async function mirrorEnd($: EngineInterface, reply: unknown) {
  if (hasWrapped || askedNow !== '' || typeof reply !== 'string' || !(await mine($)).scan) return
  const found = closingAsk(reply)
  if (!found) return
  // The card names what would start, when the chat put it on the page as an idea. Else its own words, with what she had asked beside them.
  // Two chats can end in the same moment: the name keeps their cards apart.
  const id = `${chatName(await $.session.id())}-${Date.now()}`
  if (found.isForYes && proposed !== '') await putAsk($, id, `Start “${proposed}”?`, found.options, found.text)
  else await putAsk($, id, found.text, found.options, '')
}

async function putAsk($: EngineInterface, id: string, text: string, options: string[], context: string) {
  askedNow = `${ASK}${id}`
  const [chat, asked, own] = [chatName(await $.session.id()), askedNow, await mine($)]
  const post: Post = { id: askedNow, chat, role: 'coordinator', kind: 'decision', text, options, advice: '', context: context, about: aboutNow(own) || clip(own.requests?.find(one => one.id === atWork)?.about ?? lastTask, 60), isFromRules: false, ...cardFacts(own, text, context, atWork) }
  // It takes the place of this chat's last question. What another chat asked still waits, also when that chat is closed now.
  await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts.filter(one => !one.id.startsWith(ASK) || (one.chat ?? chat) !== chat), post]) }))
  await changeRequests($, was => attach(was.requests ?? [], chat, atWork, asked))
  await publish($)
}

// The question this chat has open on the page. One from before the chats were named counts as its own.
async function openAsk($: EngineInterface) {
  const chat = chatName(await $.session.id())
  return (await mine($)).posts.find(post => post.id.startsWith(ASK) && !post.answered && (post.chat ?? chat) === chat)
}

// Whether a card is a question that another open chat ended its reply with. That chat waits for the answer: this one is not shown it and cannot close it.
async function askedElsewhere($: EngineInterface) {
  const chat = chatName(await $.session.id())
  const others = Object.keys(await openChats($)).map(chatName).filter(name => name !== chat)
  return (post: Post) => post.id.startsWith(ASK) && others.includes(post.chat ?? '')
}

// What she last asked for in this chat, so that a question names its task. "Yes" is not one.
let lastTask = ''

// She answered in the chat: the question does not stay open on the page. A message about something else leaves it open, and when that
// is not sure the chat is told of it, because only the chat can judge it.
async function closeAsk($: EngineInterface, text: string) {
  if (readAnswer(text, '', []) === null) lastTask = clip(text.replace(/\s+/g, ' ').trim(), 60)
  const open = await openAsk($)
  if (!open) return ''
  const label = readAnswer(text, open.text, open.options)
  if (label === null) return `Tiny PM: your question "${open.text}" (${open.id}) is still open on the page. If this message answers it, call ${POST_TOOL} with only answers {"postId": "${open.id}", "choice": "<the answer in a few words>"}. If it is about something else, leave it open, and do not take the message for a yes.`
  await changeMine($, was => ({ ...was, posts: was.posts.map(post => (post.id === open.id ? { ...post, answered: label } : post)) }))
  goesOn = await goOnWith($, open.id, label)
  void publish($)
  return ''
}

// $.store key: presses on the way from the chat that reads the inbox to the chat whose question they answer.
const PASSED = 'passed'
type Passed = { to: string; line: string; at: number }
const passedIn = (held: unknown) => (Array.isArray(held) ? (held as Passed[]) : [])
const isExpired = (one: Passed) => Date.now() - one.at >= CLICK_MAX_AGE_MS
async function passOn($: EngineInterface, to: string, click: Click) {
  for (let turn = 0; turn < 5; turn += 1) {
    const held = await $.store.get(PASSED, { isVersioned: true })
    if ((await $.store.set(PASSED, [...passedIn(held.value), { to, line: JSON.stringify(click), at: Date.now() }], { ifVersion: held.version })).isSet) return true
  }
  return false
}
async function takePassed($: EngineInterface) {
  const me = await $.session.id()
  const held = await $.store.get(PASSED, { isVersioned: true })
  const all = passedIn(held.value)
  const isLeft = (one: Passed) => one.to !== me && !isExpired(one)
  if (all.every(isLeft) || !(await $.store.set(PASSED, all.filter(isLeft), { ifVersion: held.version })).isSet) return
  for (const one of all) {
    // The chat it was for never took it. Whichever chat sees that says so, or its button stays "Sent" for good.
    if (isExpired(one)) await giveBack($, JSON.parse(one.line) as Click)
    else if (one.to === me) await handleClick($, one.line)
  }
}

// Tells the page that nothing was done with a press, so its button works again.
async function giveBack($: EngineInterface, click: Click) {
  const held = await $.store.get(REFUSED).catch(() => null)
  const one = { at: click.at ?? Date.now(), saidAt: Date.now(), project: click.shown ?? nameOf(await watchedProject($)), id: click.postId ?? click.kind ?? '' }
  await $.store.set(REFUSED, [...(Array.isArray(held) ? held : []), one].slice(-20)).catch(() => null)
}

// Her answer did not reach the chat: the question is open again, and what waited for it waits again.
async function reopen($: EngineInterface, post: Post, waiting?: Request) {
  await update($, panel, (was): PanelState => {
    const { [post.id]: _, ...answered } = was.answered ?? {}
    return { ...was, answered, posts: was.posts.map(one => (one.id === post.id ? { ...one, answered: post.answered } : one)) }
  })
  if (waiting) await changeRequests($, was => changeRequest(was.requests ?? [], waiting.id, waiting))
  await publish($)
  return false
}

// Presses that ask for work or an answer, so it matters which chat gets them. Her own word on something is written down by any chat.
const FOR_CHAT = ['part', 'task', 'do', 'handoff', 'choice', 'sync', 'tidy', 'version', 'shots', 'compare', 'undo', 'test', 'trial', 'pattern', 'memory', 'preview', 'explore', 'ask', 'review']
// The other open chat a press belongs to, by session id: the one on this goal, else one on this project when this chat works on
// something else. '' when this chat may take it itself.
async function ownerOf($: EngineInterface, state: PanelState, scan: Scan, click: Click) {
  if (click.isPassed || !FOR_CHAT.includes(click.kind ?? '')) return ''
  const post = state.posts.find(one => one.id === click.postId)
  // An answer goes straight to the chat that asked, further down, while that one is open.
  if (post?.id.startsWith(ASK)) return ''
  if (click.kind === 'choice' && post?.chat && [await $.session.id(), ...Object.keys(await openChats($))].some(id => chatName(id) === post.chat)) return ''
  const goal = (state.goals ?? []).find(one => one.id === (/^goal-(g\d+):/.exec(click.postId ?? '')?.[1] ?? post?.tie?.goal))
  const key = goal ? keyOf(scan.project, goal) : ''
  if (key !== '' && onGoal === key) return ''
  const me = await $.session.id()
  const others = Object.entries(await openChats($)).filter(([id]) => id !== me)
  const onIt = key === '' ? [] : others.filter(([, chat]) => chat.onGoal === key)
  const found = onIt.find(([, chat]) => chat.isWorking) ?? onIt[0]
  if (found) return found[0]
  if (workOn === '' || workOn === scan.project) return ''
  return others.find(([, chat]) => chat.project === scan.project)?.[0] ?? ''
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
  if (answer === '') await submitClick($, 'Explain', say.explain(post), { isWork: false })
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

// What the button on advice says: the chat answers with a plan and waits for her yes.
const PLAN_FIRST = 'Get a plan'


// --- Checks that run apart from the conversation ---

type Apart = { id: string; check: Check; folder: string; project: string; hasRecorded: boolean }
const checksWaiting: Apart[] = []
const checksRunning = new Map<string, Apart>()
let isStarting = false
let wantsStart = false
// Every check of this chat that has not ended, also in the moment between waiting and running.
const checksHeld = new Map<string, Apart>()
// A test user that a check started has the limits of that check.
const checkChildren = new Map<string, Apart>()
const checkOf = (agentId: unknown) => (typeof agentId === 'string' ? (checksRunning.get(agentId) ?? checkChildren.get(agentId)) : undefined)
const agentOf = (e: unknown) => (e as { agentId?: string }).agentId

// Takes a press that needs no conversation. False when it does need one: then the chat gets it as before.
async function takeCheck($: EngineInterface, state: PanelState, scan: Scan, click: Click): Promise<boolean | 'back'> {
  const check = checkFrom(scan, state, click)
  if (!check) return false
  // The same one is under way, whichever tab or chat it was pressed in.
  if (await isAlreadySent($, state, check.from)) {
    await publish($)
    // Other words under the same button are another test: they are given back, not dropped.
    const under = [...checksHeld.values()].find(one => one.project === scan.project && one.check.from === check.from)
    return under && under.check.words !== check.words ? 'back' : true
  }
  const id = `h-${Date.now()}`
  const chat = chatName(await $.session.id())
  requestsIn.set(id, scan.project)
  const one: Apart = { id, check, folder: scan.path, project: scan.project, hasRecorded: false }
  checksHeld.set(id, one)
  const request: Request = { id, at: Date.now(), from: check.from, step: check.step, label: check.label, about: clip(check.about, 160), chat, on: checkedOn(scan), by: check.reads ? 'scan' : 'apart', state: 'received', note: check.reads ? '' : waitWords(check, [...checksRunning.values()]) }
  await update($, panel, (was): PanelState => ({ ...was, requests: keepRequest(was.requests ?? [], request) }))
  await publish($)
  if (check.reads) void readAgain($, one).catch(() => null).finally(() => checksHeld.delete(id))
  else {
    checksWaiting.push(one)
    await startChecks($)
  }
  return true
}

// Some facts are only settings on GitHub: the scan reads them, and no agent is needed.
async function readAgain($: EngineInterface, { id, check, project }: Apart) {
  await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'started', startedAt: Date.now() }))
  await scanNow($)
  const scan = (await read($, panel)).scan
  if (scan?.project !== project) {
    await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'blocked', endedAt: Date.now(), on: '', note: 'The page switched to another project before this was read. Press it again.' }))
    return publish($)
  }
  const part = scan.structure?.parts.find(one => check.from.startsWith(`part-${one.id}:`))
  const fact = part?.facts?.find(one => one.text === check.about)
  const isKnown = fact?.is === true || fact?.is === false
  await changeRequests($, was => changeRequest(was.requests ?? [], id, {
    state: isKnown ? 'completed' : 'blocked', endedAt: Date.now(), on: checkedOn(scan),
    note: isKnown ? (fact.is ? 'Yes, this is configured.' : `No, this is not configured.${fact.note ? ` ${fact.note}` : ''}`) : `It still cannot be read. ${fact?.note ?? ''}`.trim(),
  }))
  await publish($)
}

// Starts what may run now: two at a time, and one of them in the browser. A test user the chat sent is in that browser too.
async function startChecks($: EngineInterface) {
  if (checksWaiting.length === 0) return
  if (isStarting) {
    // One ended while another was being started: looked at again right after.
    wantsStart = true
    return
  }
  isStarting = true
  try {
    const canRunApart = await $.agent.limits().then(limits => limits.isBackgroundEnabled, () => true)
    for (;;) {
      const isBrowserBusy = (await read($, panel)).helpers.some(one => !one.isDone && !one.isApart && one.type === 'vibe-team:tester')
      const one = nextCheck(checksWaiting, [...checksRunning.values()], isBrowserBusy)
      if (!one) break
      checksWaiting.splice(checksWaiting.indexOf(one), 1)
      const { check, id } = one
      const prompt = atHome($, apart(check, one.folder))
      const name = clip(`${check.label}: ${check.about}`, 80)
      const spawned = canRunApart ? await $.agent.spawn({ prompt, description: name, subagentType: 'general-purpose' }).catch(() => null) : null
      // Told apart by its name in the engine's own list when the answer does not carry its id.
      const agentId = spawned?.agentId ?? (spawned && spawned.deny === undefined ? (await $.agent.list().catch(() => [])).findLast(held => held.description === name && !checksRunning.has(held.id))?.id : undefined)
      if (!agentId) {
        await toChat($, one, 'No background agent could be started.')
        continue
      }
      checksRunning.set(agentId, one)
      const now = (await read($, panel)).scan
      const helper: Helper = { id: agentId, name, type: 'general-purpose', prompt: prompt.slice(0, 4000), isDone: false, isApart: true, project: one.project, since: Date.now() }
      await update($, panel, (was): PanelState => ({ ...was, helpers: [...was.helpers.filter(held => held.id !== agentId), helper].slice(-12) }))
      await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'started', startedAt: Date.now(), note: '', ...(now?.project === one.project ? { on: checkedOn(now) } : {}) }))
    }
    for (const one of checksWaiting) await changeRequests($, was => changeRequest(was.requests ?? [], one.id, { note: waitWords(one.check, [...checksRunning.values()]) }))
    await publish($)
  } finally {
    isStarting = false
    if (wantsStart) {
      wantsStart = false
      $.clock.after(0, () => void startChecks($).catch(() => null))
    }
  }
}

// It could not be done apart: the chat does it after its current step, and the page says why.
async function toChat($: EngineInterface, { id, check }: Apart, why: string) {
  checksHeld.delete(id)
  await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'received', by: undefined, startedAt: undefined, endedAt: undefined, note: `${why} Your chat takes it after its current step.` }))
  await publish($)
  if (await submitClick($, `${check.label}: ${check.about}`, withReport(inChat(check))(id), { isTracked: true })) return
  await changeRequests($, was => changeRequest(was.requests ?? [], id, { state: 'blocked', note: NOT_PASSED, endedAt: Date.now() }))
  await publish($)
}

// The report of a check goes to the page. True when it was one, and then the conversation does not get it.
async function endCheck($: EngineInterface, agentId: string, status: string, text: string) {
  const one = checksRunning.get(agentId)
  if (!one) return false
  checksRunning.delete(agentId)
  for (const [child, of] of checkChildren) if (of === one) checkChildren.delete(child)
  const { isBrowserless, ...result } = resultOf(one.check, status, text, one.hasRecorded)
  // Nothing can be sent to the chat while a report is being taken in: it goes right after.
  if (isBrowserless) $.clock.after(50, () => void toChat($, one, 'A background agent has no browser here.').catch(() => null))
  else {
    checksHeld.delete(one.id)
    await changeRequests($, was => changeRequest(was.requests ?? [], one.id, { ...result, endedAt: Date.now() }))
  }
  await startChecks($)
  return true
}

// This chat was started again: what it had under way before is not running any more, and is not left on the page as if it were.
async function endOldChecks($: EngineInterface) {
  const chat = chatName(await $.session.id())
  const isLost = (one: Request) => Boolean(one.by) && one.chat === chat && (one.state === 'received' || one.state === 'started') && !checksHeld.has(one.id)
  if (!((await read($, panel)).requests ?? []).some(isLost)) return
  await changeRequests($, was => (was.requests ?? []).map(one => (isLost(one) ? { ...one, state: 'failed' as const, note: 'The session was restarted before it finished.', endedAt: Date.now() } : one)))
  await publish($)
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
  const isOld = typeof click.at === 'number' && Date.now() - click.at > CLICK_MAX_AGE_MS
  if (isOld && (click.kind === 'watch' || click.kind === 'read')) return
  // The page called it sent. When it was too old, or the chat did not get it, the page hears that too.
  if (isOld || (await takeClick($, click)) === false) await giveBack($, click)
}

// Reads again which parts wait for her yes to a result, from what she really pressed. Without an answer nothing is let go.
async function readLooks($: EngineInterface) {
  const project = (await mine($)).scan?.project ?? ''
  const waits = project === '' ? null : await waitsIn($, project)
  if (waits) await changeMine($, was => ({ ...was, goals: withLooks(was.goals ?? [], waits) }))
}
const hasLooks = (goals: Goal[] = []) => goals.some(goal => goal.parts.some(part => part.look))

// What she said on the page about a result that was handed over. Her words go to the chat that made it, else to the one that is on the project.
async function takeReview($: EngineInterface, scan: Scan, click: Click) {
  const id = click.postId ?? ''
  const found = await $.fs.read(`${panelFolder($)}/looks/${scan.project}/reviews.json`).then(text => (JSON.parse(text) as Reviewed[]).find(one => one.id === id), () => undefined)
  const version = found?.versions.find(one => one.number === click.version)
  if (!found || !version) return false
  const me = await $.session.id()
  const isMaker = chatName(me) === version.chat
  if (!click.isRouted && !isMaker) {
    const maker = Object.entries(await openChats($)).find(([chat, work]) => chatName(chat) === version.chat && work.project === scan.project)?.[0]
    // Closed: the chat on its goal takes over, or else one on this project.
    const next = maker ?? (await ownerOf($, await read($, panel), scan, { ...click, postId: found.part ? `goal-${found.part.goal}:${found.part.number}` : '' }))
    if (next !== '') return passOn($, next, { ...click, isPassed: true, isRouted: true })
  }
  if (click.say === 'good') {
    // It was written down before it came here. Only what waited for it is moved, and only then the chat is told.
    const waits = found.isRequired ? await waitsIn($, scan.project) : null
    if (!waits || waits.some(one => one.id === id)) return
    await update($, panel, (was): PanelState => ({ ...was, goals: withLooks(was.goals ?? [], waits) }))
    await publish($)
    return submitClick($, 'Looks good', goOnWords(click, version.title), { isWork: false })
  }
  if (typeof click.text !== 'string' || click.text.trim() === '') return false
  const words = click.text
  const goal = (await read($, panel)).goals?.find(one => one.id === found.part?.goal)
  return handOver($, scan, { from: `review-${id}`, step: 'revise', label: `Change: ${version.title}`, about: words }, request =>
    reviewWords({ request, path: scan.path, id, version: version.number, title: version.title, asked: version.asked, part: found.part ? `part ${found.part.number} "${found.part.name}"${goal ? ` of the goal "${goal.title}" (${goal.id})` : ''}` : '', result: [...(version.shown ?? []), version.address].filter(Boolean).join(', '), text: words, spot: click.spot ?? null, copy: `${panelFolder($)}/looks/${scan.project}/${id}/${version.number}`, isTakenOver: !isMaker }))
}

// Acts on one press. False when it had to reach the chat and did not.
async function takeClick($: EngineInterface, click: Click): Promise<boolean | void> {
  // Picking a project on the page is done here, with the same checks as the watch tool; the Coordinator is not asked.
  // Awaited, so a press that follows it in the inbox is about the new project.
  if (click.kind === 'watch') {
    await switchProject($, click.project)
    return
  }
  // A press belongs to the project of the tab it was made in, and goes to a chat on that project. A chat that is on none yet takes that one up.
  if (click.shown !== undefined && click.shown !== nameOf(await watchedProject($))) {
    // Only looking at a page moves no chat to it.
    if (click.kind === 'read' && !Object.values(await openChats($)).some(chat => chat.project === click.shown)) return
    const me = await $.session.id()
    const others = Object.entries(await openChats($)).filter(([id]) => id !== me)
    const there = (others.find(([, chat]) => chat.project === click.shown && !chat.isFree) ?? (chatProject === '' ? undefined : others.find(([, chat]) => chat.isFree)))?.[0]
    if (there) return (await passOn($, there, { ...click, isPassed: true })) ? undefined : false
    if (chatProject !== '' || !(await switchProject($, click.shown)).isDone) return false
  }
  await catchUp($)
  // These buttons send words the scan holds. One kept from before it held them is read again; without them the press is not used up.
  const needsWords = click.kind === 'sync' || click.kind === 'tidy' || (click.kind === 'do' && !click.postId?.startsWith('preview-'))
  // The page is open and what it shows was read a while ago.
  if (click.kind === 'read') return scanSoon($)
  // "Goal 1, part 1" is in every project: a press counts only for the one her page showed. Another chat can have switched since.
  const now = async () => nameOf(await watchedProject($))
  const unlock = () => giveBack($, click)
  const isElsewhere = async () => {
    const onShow = await now()
    if (click.shown === undefined || click.shown === onShow) return false
    await unlock()
    await submitClick($, 'a button', `She pressed it on the page of ${click.shown}, while the page was changing to ${onShow}. Nothing was done with it. Tell her so in one line; if she still wants it, she goes back to ${click.shown} on the page and presses again.`, { isWork: false })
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
    await submitClick($, 'a button', `The project on show (${await now()}) could not be read, so nothing was done with it. Tell her, and ask her to press it again.`, { isWork: false })
    return
  }
  if (click.kind === 'review') return takeReview($, scan, click)
  const taken = await takeCheck($, state, scan, click)
  if (taken) return taken === 'back' ? false : undefined
  const owner = await ownerOf($, state, scan, click)
  if (owner !== '' && (await passOn($, owner, { ...click, isPassed: true }))) return
  if (click.kind === 'sync') return handOver($, scan, { from: 'sync', step: 'sync', label: 'Update laptop main', about: scan.project }, withReport(say.syncMain(scan)))
  if (click.kind === 'tidy') return handOver($, scan, { from: 'tidy', step: 'tidy', label: 'Clean up old branches', about: scan.project }, withReport(say.tidy(scan)))
  if (click.kind === 'task') {
    const task = scan.tasks?.find(one => `task-${one.number}` === click.postId && !one.isDone)
    const from = `task-${task?.number}`
    if (!task || (await isAlreadyStarted($, state, scan, from))) return
    return handOver($, scan, { from, step: 'start', label: 'Start', about: `Task ${task.number}: ${task.title}` }, withReport(say.task(scan, task)))
  }
  if (click.kind === 'part') {
    const checked = state.goals?.find(one => click.postId === `goal-${one.id}:check` && one.isAgreed)
    if (checked) {
      if (!state.isWorking) onGoal = keyOf(scan.project, checked)
      if (await isAlreadySent($, state, click.postId ?? '')) return
      return handOver($, scan, { from: click.postId ?? '', step: 'verify', label: 'Verify', about: checked.title }, withReport(say.check(scan, checked)))
    }
    const asked = /^goal-(g\d+):(\d+)$/.exec(click.postId ?? '')
    if (asked) {
      if (hasLooks(state.goals)) await readLooks($)
      const goal = (await read($, panel)).goals?.find(one => one.id === asked[1])
      if (!goal) return
      const part = goal.parts[Number(asked[2]) - 1]
      const from = click.postId ?? ''
      // Her page can be older than the plan: a part that waits for another one is not started.
      if (part?.status === 'next' && openBefore(goal, part).length) {
        await unlock()
        return publish($)
      }
      if (await isAlreadyStarted($, state, scan, from)) return
      // Starting an idea that has its parts is her yes to it.
      if (part && !goal.isAgreed) await update($, panel, (was): PanelState => ({ ...was, goals: (was.goals ?? []).map(one => (one.id === goal.id ? { ...one, isAgreed: true } : one)) }))
      // While the chat is still on something else, it takes the goal up itself, with the tool.
      if (part && !state.isWorking) onGoal = keyOf(scan.project, goal)
      await publish($)
      return handOver($, scan, { from, step: 'start', label: part?.status === 'doing' ? 'Continue' : 'Start', about: part?.name ?? goal.title }, withReport(say.goal(scan, goal, part ? Number(asked[2]) : 0)))
    }
    // "part-hosting" puts the site online; "part-safety:2" is the third thing Safety is judged on.
    const [id, index] = (click.postId ?? '').replace(/^part-/, '').split(':')
    const part = scan.structure?.parts.find(one => one.id === id)
    if (!part) return
    if (index === undefined) return id === 'hosting' ? handOver($, scan, { from: 'part-hosting', step: 'plan', label: 'Put it online', about: 'Put it online with Vercel' }, withReport(say.part(scan, part.name, null))) : undefined
    const fact = part.facts?.[Number(index)]
    const from = click.postId ?? ''
    if (!fact || fact.is === true || (await isAlreadySent($, state, from))) return
    if (fact.is === false) return handOver($, scan, { from, step: 'plan', label: 'Plan it', about: fact.text }, withReport(say.part(scan, part.name, fact.text)))
    if (fact.is === null) return handOver($, scan, { from, step: 'check', label: 'Plan the check', about: fact.text }, withReport(sayCheck(scan, part.name, fact.text)))
    return
  }
  // She typed a change on the Structure page: it is on the page as asked at once, and the chat estimates it.
  if (click.kind === 'preview') {
    const wish = wishFrom(click.text)
    if (wish === '') return
    const preview = newPreview(wish, click.at ?? Date.now(), scan.live.sha, sceneOf(scan, state.explores ?? [], click.postId ?? ''))
    await update($, panel, (was): PanelState => ({ ...was, preview }))
    await publish($)
    if (await submitClick($, 'Preview impact', sayPreview.ask(scan, preview), { isWork: false })) return
    await update($, panel, (was): PanelState => (was.preview?.id === preview.id ? { ...was, preview: { ...was.preview, status: 'failed', why: NOT_PASSED } } : was))
    return publish($)
  }
  // Her question about how one component behaves: the chat reads the code and answers with a simulation.
  if (click.kind === 'explore') {
    const [ask, part] = [wishFrom(click.text), scan.structure?.parts.find(one => `ask-${one.id}` === click.postId)]
    if (ask === '' || !part) return
    const one = newExplore(part.id, ask, click.at ?? Date.now(), scan.live.sha)
    await update($, panel, (was): PanelState => ({ ...was, explores: withExplore(was.explores ?? [], one) }))
    await publish($)
    if (await submitClick($, 'Explore', sayExplore(scan, one, part.name), { isWork: false })) return
    await update($, panel, (was): PanelState => ({ ...was, explores: (was.explores ?? []).map(held => (held.id === one.id ? { ...held, status: 'failed', why: NOT_PASSED } : held)) }))
    return publish($)
  }
  if (click.postId?.startsWith('preview-')) {
    // The page's server made this estimate itself and sent it along with the press.
    const preview = click.preview && click.postId === goId(click.preview) ? click.preview : state.preview
    if (!preview || preview.status !== 'ready') return
    if (click.kind === 'do' && click.postId === goId(preview)) return handOver($, scan, { from: goId(preview), step: 'plan', label: 'Draft a plan', about: preview.wish }, withReport(sayPreview.go(scan, preview)))
    return
  }
  if (click.kind === 'version') {
    // "version-51:2" is the second version of pull request 51.
    const [, pr, version] = /^version-(\d{1,6}):(\d{1,2})$/.exec(click.postId ?? '') ?? []
    if (pr && version) return handOver($, scan, { from: click.postId ?? '', step: 'version', label: `Go back to version ${version}`, about: `Pull request #${pr}` }, withReport(say.version(scan, Number(pr), Number(version))))
    return
  }
  if (click.kind === 'ask') {
    const ask = askFrom(click)
    if (!ask) return
    return sendAsk($, 'Ask Tiny PM', ask, askWords(scan, ask))
  }
  if (click.kind === 'second') {
    // Whether the chat that was asked is busy, as the page judges it: this press may reach another chat.
    const asked = new Map(Object.entries(await openChats($)).map(([id, chat]) => [chatName(id), chat.isWorking])).set(chatName(await $.session.id()), state.isWorking === true)
    const ask = secondFrom(state.asks ?? [], click.postId ?? '', one => isComing(one, asked.has(one.chat ?? ''), asked.get(one.chat ?? '') === true))
    if (!ask) return
    return sendAsk($, 'Get a second opinion', ask, secondWords(scan, ask))
  }
  if (click.kind === 'handoff' && /^q-/.test(click.postId ?? '')) {
    // The words come from what was kept here, never from the page: the press only says which answer and which step.
    const asked = state.asks?.find(one => one.id === click.postId)
    if (!asked?.answer || !isStep(click.step) || !stepsAfter(asked.next).includes(click.step) || (await isAlreadySent($, state, asked.id))) return
    const step = click.step
    return handOver($, scan, { from: asked.id, step, label: STEPS[step].label, about: asked.text }, id =>
      handoffWords({ id, step, from: asked.id, path: scan.path, question: asked.text, recommendation: asked.answer ?? '', reasoning: asked.reason, files: asked.files ? [asked.files] : [], source: asked.source }))
  }
  if (click.kind === 'finding') {
    const pressed = findingPress(click.postId, state.tests)
    if (!pressed) return unlock()
    const { verb, finding } = pressed
    const asks = { fix: 'Ask for a fix', retest: 'Retest', guard: 'Create a check', rule: 'Save as a rule', propose: 'Recommend a check', steps: 'Get next steps' }
    if (isAsk(verb)) return (await isAlreadySent($, state, click.postId ?? '')) ? undefined : handOver($, scan, { from: click.postId ?? '', step: verb, label: asks[verb], about: finding.title }, withReport(sayFinding(scan, verb, finding)))
    // Later, Dismiss, Open again and Restore are her own word: written down here, no turn of the chat is spent on them.
    await update($, panel, (was): PanelState => (was.tests ? { ...was, tests: { ...was.tests, failures: was.tests.failures.map(one => (one.id === finding.id ? { ...one, ...HER_WORD[verb] } : one)) } } : was))
    await publish($)
    return
  }
  if (click.kind === 'pattern') {
    const pressed = patternPress(click.postId, state.tests)
    // Renamed or settled since the page showed it: the button works again, instead of saying "sent" about nothing.
    if (!pressed) return unlock()
    if (await isAlreadySent($, state, click.postId ?? '')) return
    return handOver($, scan, { from: click.postId ?? '', step: pressed.verb, label: PATTERN_LABELS[pressed.verb], about: pressed.name }, withReport(sayPattern(scan, pressed)))
  }
  if (click.kind === 'regroup') {
    await update($, panel, (was): PanelState => ({ ...was, tests: editGroup(was.tests, click.postId ?? '', typeof click.text === 'string' ? click.text : '', click.moves ?? {}) }))
    await publish($)
    return
  }
  if (click.kind === 'require') {
    await update($, panel, (was): PanelState => ({ ...was, tests: editRequirements(was.tests, scan, click.postId ?? '', typeof click.text === 'string' ? click.text : '') }))
    await publish($)
    return
  }
  if (click.kind === 'test' || click.kind === 'trial') {
    const asked = sayTests(scan, click.postId ?? '', state.tests, click.kind === 'trial' && typeof click.text === 'string' ? click.text : '', state.goals)
    if (asked === '' || (await isAlreadySent($, state, click.postId ?? ''))) return
    return handOver($, scan, { from: click.postId ?? '', step: 'test', label: 'Test', about: aboutTest(click.postId ?? '') }, withReport(asked))
  }
  if (click.kind === 'memory') {
    const entries = entriesOf({ scan, posts: allPosts(state, scan), goals: state.goals ?? [], lessons: await lessonsOf($, scan.project) })
    const asked = askOf(click.postId, { scan, entries, home: homeOf($) })
    // The entry was changed or is gone since her page drew it.
    if (!asked) return unlock()
    const entry = /^[\w-]+:(.+)$/.exec(click.postId ?? '')?.[1]
    return handOver($, scan, { from: `memory-${click.postId}`, step: 'memory', label: asked.label, about: entry ? (entries.find(one => one.id === entry)?.title ?? 'Memory') : 'Memory' }, withReport(asked.text))
  }
  if (click.kind === 'shots') {
    const pr = scan.prs.find(one => `shots-${one.number}` === click.postId && !one.isFork)
    if (!pr) return
    if (!scan.say?.shots) return unlock()
    return handOver($, scan, { from: `shots-${pr.number}`, step: 'shots', label: 'Request screenshots', about: `Pull request #${pr.number}` }, withReport(say.shots(scan, pr)))
  }
  if (click.kind === 'compare') {
    // "compare-29-28": two open changes that share files, as the page named them.
    const pair = scan.collisions.find(one => `compare-${one.a}-${one.b}` === click.postId)
    const [one, other] = [pair?.a, pair?.b].map(number => scan.prs.find(pr => pr.number === number))
    if (!one || !other) return
    if (!scan.say?.compare) return unlock()
    return handOver($, scan, { from: `compare-${one.number}-${other.number}`, step: 'compare', label: 'Compare changes', about: `Pull requests #${one.number} and #${other.number}` }, withReport(say.compare(scan, one, other)))
  }
  if (click.kind === 'undo') {
    // "undo-<commit>" is one version of main that the page showed. One that cannot be taken out has no button.
    const point = scan.recentMerges.find(one => one.sha && `undo-${one.sha}` === click.postId && one.undo !== 'first' && one.undo !== 'gone')
    if (!point) return
    if (!scan.say?.undo) return unlock()
    return handOver($, scan, { from: `undo-${point.sha}`, step: 'undo', label: 'Create revert pull request', about: point.pr ? `Pull request #${point.pr}` : (point.title ?? point.branch) }, withReport(say.undo(scan, point)))
  }
  const tip = isTip(click.postId ?? '') ? (await tipsFor($, state, scan)).find(one => one.id === click.postId) : undefined
  const post = tip ? tipPost(tip) : allPosts(state, scan).find(one => one.id === click.postId)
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
    await goOnWith($, post.id, 'Not now', true)
    await publish($)
    return
  }
  // A post answered once is not acted on twice.
  if (post.answered) return
  const next = tip ? tip.step : post.role === 'consultant' && post.kind === 'note' ? (post.next ?? 'plan') : undefined
  if (click.kind === 'handoff' || (click.kind === 'do' && tip)) {
    // A page from before the steps had names presses "do".
    if (!next || (click.kind === 'handoff' && click.step !== next) || state.dismissed.includes(post.id) || (await isAlreadySent($, state, post.id))) return
    await logAdvice($, post.text, STEPS[next].label)
    await catchUp($)
    if (!(await isStillOn($, scan))) return
    return handOver($, scan, { from: post.id, step: next, label: STEPS[next].label, about: post.text }, id =>
      handoffWords({ id, step: next, from: post.id, path: scan.path, recommendation: post.text, reasoning: [post.context, tip?.more ?? post.reason].filter(Boolean).join(' '), files: tip ? tip.files : post.detail ? [post.detail] : [], source: post.source, ask: tip?.ask }))
  }
  if (click.kind === 'choice') {
    const option = typeof click.choice === 'number' ? post.options[click.choice] : undefined
    if (option === undefined) return
    // Her answer is for the chat that asked, whichever one reads the inbox.
    if (post.chat && post.chat !== chatName(await $.session.id())) {
      const asker = Object.keys(await openChats($)).find(id => chatName(id) === post.chat)
      if (asker && (await passOn($, asker, click))) return
      // A question that ended a reply means nothing to another chat. A decision that was posted is about the project: any chat can take it.
      if (asker || post.id.startsWith(ASK)) {
        await unlock()
        return publish($)
      }
    }
    if (post.advice !== '') await logAdvice($, post.advice, `Chose "${option}"`)
    // The answer to a question that something waited for belongs to that, and is not a second request.
    const waiting = (state.requests ?? []).find(one => waitsOn(one, post.id))
    await markAnswered($, post, option, true)
    const saved = await settleLesson($, scan.project, post, option)
    await publish($)
    const sentence = say.pick(scan, post, option) + saved + askReason(post, option)
    // Tiny PM saves or dismisses a lesson itself: nothing is handed over.
    if (post.lesson) {
      await submitClick($, option, sentence, { isWork: false })
      return
    }
    const isTaken = waiting && isWork(option) ? await submitClick($, option, withReport(sentence)(waiting.id))
      : !isWork(option) ? await submitClick($, option, sentence)
      : await handOver($, scan, { from: post.id, step: 'choice', label: option, about: post.text }, withReport(sentence))
    if (!isTaken) return reopen($, post, waiting)
    // Only an answer that arrived opens or holds anything: the page says of any other that nothing was done with it.
    // What was stopped in the chat that asked is not what was stopped here: taking over its decision lets nothing through.
    if (!post.chat || post.chat === chatName(await $.session.id())) await keepPlanAnswers($, hearYes(option, true), option)
    return true
  }
  if (click.kind === 'do') {
    if (post.role === 'consultant') await logAdvice($, post.text, PLAN_FIRST)
    await markAnswered($, post, PLAN_FIRST)
    await publish($)
    return (await handOver($, scan, { from: post.id, step: 'do', label: PLAN_FIRST, about: post.text }, withReport(say.doNote(scan, post) + askReason(post, PLAN_FIRST)))) || reopen($, post)
  }
}

// The same thing is not handed over twice while the first is under way.
async function isAlreadySent($: EngineInterface, state: PanelState, from: string) {
  const open = Object.keys(await openChats($)).map(chatName)
  return (state.requests ?? []).some(one => one.from === from && isUnderWay(one, open, openDecisions(state).map(post => post.id)))
}

// Work is started once, also when it is pressed in two tabs. Reported as completed, it stays taken until the project was read again.
async function isAlreadyStarted($: EngineInterface, state: PanelState, scan: Scan, from: string) {
  const isUnread = (state.requests ?? []).some(one => one.from === from && one.state === 'completed' && !(Date.parse(scan.scannedAt) > (one.endedAt ?? 0)))
  return isUnread || (await isAlreadySent($, state, from))
}

// A request she copied from the page and pasted here: known from now on, and it shows its way like one that was pressed.
async function takePasted($: EngineInterface, text: string) {
  const found = requestIn(text)
  const scan = (await read($, panel)).scan
  if (!found || !scan) return
  await handOver($, scan, { from: found.from, step: found.step, label: STEPS[found.step].label, about: found.about }, NO_WORDS, found.id)
}

let inboxTimer: { cancel: () => void } | null = null
let isReadingInbox = false

// Reads what the web page added to the inbox since last time. The offset lives in $.store, and is moved
// with compare-and-set before the lines are handled, so two timers or two sessions never handle a click twice.
async function pollInbox($: EngineInterface) {
  if (isReadingInbox) return
  isReadingInbox = true
  try {
    await takePassed($)
    await endOldChecks($)
    if (!(await hasPresses($))) return
    const size = await $.fs.stat(inboxOf($)).then(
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
    const text = await $.fs.read(inboxOf($), { offset, length })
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
  const prompt = (file?.stdout ?? '').split('---').slice(2).join('---').trim()
  return prompt === '' ? '' : atHome($, `${prompt}\n\n${WHO}`)
}

// The project being watched, as "~/dev/<folder name>": the stored one, or '' when none (or nonsense) is stored: a new user has no project yet.
async function watchedProject($: EngineInterface) {
  if (chatProject !== '') return `${DEV}/${chatProject}`
  const held = await $.store.get(PROJECT_KEY).catch(() => undefined)
  const name = typeof held === 'string' && held.startsWith(`${DEV}/`) ? held.slice(DEV.length + 1) : ''
  return PROJECT_NAME.test(name) && !name.includes('..') ? `${DEV}/${name}` : ''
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
  publishes: state.publishes ?? null,
  asks: state.asks ?? [],
  requests: state.requests ?? [],
  preview: state.preview ?? null,
  explores: state.explores ?? [],
})

// What was put away for a project; empty for one never watched before, or when what is stored is not a bundle.
// How and when a project was published last, under a key of its own: a chat that is not connected notes it too, and never touches what the others keep.
const publishedKey = (name: string) => `published:${name}`
const publishedAs = async ($: EngineInterface, name: string) => {
  const held = (await $.store.get(publishedKey(name)).catch(() => undefined)) as Publishes | null | undefined
  return typeof held?.how === 'string' ? held : null
}
const newestOf = (one: Publishes | null | undefined, other: Publishes | null) => (one && (one.at ?? 0) >= (other?.at ?? 0) ? one : (other ?? one ?? null))
// A push says how a project is published only while nothing better is known: it can also be a backup.
const isWay = (publishes: Publishes, was: Publishes | null | undefined) => publishes.how !== 'git push' || !was || was.how === 'git push'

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
    publishes: newestOf(typeof kept.publishes?.how === 'string' ? kept.publishes : null, await publishedAs($, name)),
    asks: Array.isArray(kept.asks) ? kept.asks.filter(ask => typeof ask?.text === 'string').slice(-10) : [],
    requests: Array.isArray(kept.requests) ? kept.requests.filter(one => typeof one?.id === 'string' && typeof one.state === 'string') : [],
    preview: typeof kept.preview?.wish === 'string' ? kept.preview : null,
    explores: Array.isArray(kept.explores) ? kept.explores.filter(one => typeof one?.ask === 'string') : [],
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
    publishes: memory.publishes ?? null,
    asks: memory.asks ?? [],
    requests: memory.requests ?? [],
    preview: memory.preview ?? null,
    explores: memory.explores ?? [],
    ...(was.projects ? { projects: was.projects } : {}),
    ...(was.plan ? { plan: was.plan } : {}),
    ...(was.isWorking ? { isWorking: true } : {}),
    ...(was.queued ? { queued: was.queued } : {}),
    ...(was.isAwake ? { isAwake: true } : {}),
  }))
}

// Is this a project she can watch? A folder name (never a path) directly inside the projects folder that is a git project.
async function findProject($: EngineInterface, asked: unknown): Promise<{ name: string; why: string }> {
  const name = typeof asked === 'string' ? asked.trim() : ''
  if (name === '') return { name: '', why: 'no project name was given.' }
  if (name.includes('/') || name.includes('..') || !PROJECT_NAME.test(name)) {
    return { name: '', why: `"${clip(name, 60)}" is not a folder name inside your projects folder (a name, not a path: letters, digits, spaces, dot, dash and underscore).` }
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

// When this chat last verified a goal, and when its last turn ended.
let provedAt = 0
let endedAt = 0
// The project this chat was the first to put on the page.
let firstSeen = ''

let isSwitching = false
let checksTimer: { cancel: () => void } | null = null

// Switches the panel to another project: the watch tool and the page's project list both end here.
// The current project's memory is put away, the other's taken out, and the other project is read and shown.
// When it cannot be read, everything goes back to the project that was on show.
async function switchProject($: EngineInterface, asked: unknown): Promise<{ isDone: boolean; text: string }> {
  const from = nameOf(await watchedProject($))
  const no = (why: string) => ({ isDone: false, text: `Not switched: ${why} ${from === '' ? 'The panel has no project yet.' : `The panel is still on ${from}.`}` })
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
  let isCarried = false
  try {
    try {
      if (!(await $.store.get(bundleKey(to)).catch(() => null))) firstSeen = to
      const early = from === '' ? memoryOf(await read($, panel)) : null
      await swapMemory($, from, to, true)
      // What was agreed before there was a project belongs to the first one that opens, unless that one has goals of its own.
      if (early && (early.goals ?? []).length > 0 && ((await read($, panel)).goals ?? []).length === 0) {
        await update($, panel, (was): PanelState => ({ ...was, goals: early.goals ?? [], goalCount: early.goalCount ?? 0, posts: keepPosts([...early.posts, ...was.posts]) }))
        isCarried = true
      }
      await $.store.set(PROJECT_KEY, `${DEV}/${to}`)
      await stayOn($, to)
    } catch {
      await swapMemory($, to, from, false).catch(() => null)
      await scanNow($)
      return no(from === '' ? `${to} could not be saved as the project on show.` : `the posts of ${from} could not be put away first.`)
    }
    await scanNow($)
    const scan = (await read($, panel)).scan
    if (!scan || scan.project !== to) {
      await swapMemory($, to, from, false).catch(() => null)
      await stayOn($, from)
      await $.store.set(PROJECT_KEY, from === '' ? '' : `${DEV}/${from}`).catch(() => null)
      await scanNow($)
      return no(`${to} could not be read.`)
    }
    if (isCarried) await $.store.set(bundleKey(''), null).catch(() => null)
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
    return { isDone: true, text: `Now watching ${to} (${scan.path}). This chat and its page are on it now: ${pageOf(to)}. A tab that was open on ${from || 'another project'} stays there, so open this address for her. ${scanFound(scan)}` }
  } finally {
    isSwitching = false
  }
}

type Standing = { marks: Record<string, Mark>; evidence: NonNullable<Scan['evidence']>; there: string[]; since: Record<string, number> }
// What Git shows of the evidence and of the plan: whether what was tested is still the same, and which planned files are there. Null when it could not be read.
async function standingOf($: EngineInterface, scan: Pick<Scan, 'path' | 'mapVersion'>, asked: { criteria?: Criterion[]; goals?: Goal[]; paths?: string[]; take?: Criterion[]; place?: string }): Promise<Standing | null> {
  const check = (asked.criteria ?? []).flatMap(one => (one.mark ? [{ id: one.id, mark: one.mark }] : []))
  const plan = [...(asked.paths ?? []), ...(asked.goals ?? []).flatMap(goal => goal.design?.parts.flatMap(part => part.paths) ?? [])]
  if (check.length + plan.length + (asked.take ?? []).length === 0) return { marks: {}, evidence: {}, there: [], since: {} }
  const { place, name, folder } = scan.mapVersion ?? {}
  const words = JSON.stringify({ check, plan, take: (asked.take ?? []).map(one => ({ id: one.id, paths: one.paths ?? [] })), folder: await $.session.cwd(), place: asked.place ?? '', shown: { place, name, folder } })
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/standing.py`, scan.path, words], { timeoutMs: 30_000 }).catch(() => null)
  try {
    return ran ? (JSON.parse(ran.stdout) as Standing) : null
  } catch {
    return null
  }
}

async function scanNow($: EngineInterface): Promise<void> {
  await catchUp($, true)
  await update($, panel, (was): PanelState => ({ ...was, status: 'loading', note: '' }))
  const project = await watchedProject($)
  const name = nameOf(project)
  // Nothing to read yet. The page shows how to begin until there is a project.
  if (name === '') return void (await update($, panel, (was): PanelState => ({ ...was, status: 'ready', scan: null, note: '' })))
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
    const kept = await read($, panel)
    const standing = scan.ok ? await standingOf($, scan, { criteria: kept.tests?.criteria, goals: kept.goals }) : null
    if (standing) Object.assign(scan, { evidence: standing.evidence, plannedThere: standing.there, plannedSince: standing.since })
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
            // The commit that a chat makes right after it checked holds what was checked.
            goals: provedAt === 0 || hasChangedSince(provedAt) || (was.isWorking !== true && Date.now() - endedAt > 20_000) ? (was.goals ?? [])
              : (was.goals ?? []).map(goal => (goal.verified?.at === provedAt ? { ...goal, verified: { ...goal.verified, sha: scan.live.sha } } : goal)),
            // Kept when its pull request is not in the list too: merged, or GitHub was not read. It counts only for its own commit.
            verdicts: keptVerdicts(was.verdicts ?? {}, scan),
          }
        : { ...was, status: 'failed', scan: null, projects, note: scan.problems.join('; ') },
    )
  } catch {
    await update($, panel, (was): PanelState => ({ ...was, status: 'failed', note: 'Couldn’t read the project. Check that its folder is still in your projects folder.' }))
  }
  await publish($, true)
  const latest = (await read($, panel)).scan
  if (latest) void takeShot($, latest)
  // Checks finish on GitHub without telling anyone: look again while some are running.
  checksTimer?.cancel()
  checksTimer = latest?.prs.some(pr => !pr.isDraft && pr.checks === 'running') ? $.clock.after(45_000, () => void autoScan($)) : null
}

// --- Asleep until she asks, and one panel shared by every chat that is awake ---

// What opens Tiny PM in a chat. Her dictation writes "vibe coding" in several ways.
const OPENS_PANEL = /(打开|开启|开一下|开)\s*(一下)?\s*(这个|那个)?\s*(tiny[\s-]*pm(?!\/)|面板)|\bopen\s+(the\s+)?(panel|tiny[\s-]*pm)\b(?!\/)|\bstart\s+(tiny[\s-]*pm|vibe[\s-]*coding)\b/i
const SAYS_VIBE = /\b(vibe|spy|wipe|vibes|five|bye)\s*-?\s*cod(e|ing)\b|\btiny\s*pm\b/i
const opensPanel = (text: string) => OPENS_PANEL.test(text) || (text.length <= 120 && SAYS_VIBE.test(text) && !/[?？]|什么是|what is/i.test(text))

// Someone who has just installed it does not know those words. A clear wish to begin opens it as well, also as a question and in a longer message.
// Not in a very long one: that is mostly pasted text, which can hold "how to use Tiny PM" without anyone asking.
const NAME = String.raw`(?:the\s+)?\/?tiny[\s-]*pm\b`
// What follows the name says whether it is the plugin that is meant: "open the Tiny PM README" is about a file.
const ITSELF = String.raw`(?=\s*(?:$|[.,;:!?，。！？\n)]|(?:and|for|on|in|with|to|so|here|now|from|page|panel|plugin)\b))`
const HOW_TO = new RegExp(String.raw`\b(?:how\s+(?:do|can|should|would)\s+(?:i|we)|how\s+to|help\s+me(?:\s+to)?|(?:want|like|need)\s+to|let'?s|can\s+you|please)\s+(?:get\s+started\s+with|get\s+into|start(?:\s+using)?|begin(?:\s+with)?|use|using|try|open|launch|run|find|see|set\s+up|connect)\s+${NAME}${ITSELF}`, 'i')
const INSTALLED = /\b(?:i|we)(?:['’]ve|\s+have)?\s+(?:just\s+|now\s+|newly\s+)?(?:installed|added|downloaded|got)\b|刚(?:刚)?(?:装|安装|下载)|(?:装|安装)(?:好)?了/i
const WANTS_HELP = /\b(?:get(?:ting)?\s+started|help\s+me|where\s+do\s+i|how\s+(?:do|can)\s+(?:i|we)|what\s+(?:now|next|do\s+i\s+do)|(?:isn'?t|is)\s+there\s+a)\b|怎么|如何|帮我|开始/i
const HOW_TO_ZH = /(?:怎么|如何|想|帮我)\s*(?:使用|用|打开|开始|启动)\s*(?:一下)?\s*tiny[\s-]*pm/i
const NAMES_IT = new RegExp(NAME, 'i')
// "Use Tiny PM to build me a website", "make it with Tiny PM", "I'd like Tiny PM to plan this": asked for, whatever else the message says.
const TO_DO = String.raw`(?:make|build|create|design|develop|write|set\s+up|plan|start|begin|finish|launch|run|manage|do|help)`
const DO_WITH = new RegExp([
  String.raw`\b(?:use|using|with|open|try)\s+${NAME}\s+(?:to|for|and)\s+(?:help\s+(?:me\s+)?(?:to\s+)?)?${TO_DO}\b`,
  String.raw`\b${TO_DO}\b[^.?!\n]{0,200}?\b(?:with|using|through|via)\s+${NAME}(?=\s*(?:$|[.,;:!?)\n]|(?:and|for|to|so|please|now)\b))`,
  String.raw`\b(?:want|like|need|let|have|ask)\s+${NAME}\s+(?:to\s+)?${TO_DO}\b`,
  // "I just installed Tiny PM, please use it to make this."
  String.raw`${NAME}[^?\n]{0,60}?\b(?:please|can\s+you|could\s+you|want\s+(?:you\s+)?to|like\s+(?:you\s+)?to|let'?s)\s+(?:use|try)\s+(?:it|that|this)\b`,
].join('|'), 'i')
const DO_WITH_ZH = /用\s*tiny[\s-]*pm\s*(?:来|帮我|给我)?\s*(?:做|建|搭|写|开发|设计|规划)/i
// "Do not open Tiny PM" opened it, because it holds "open Tiny PM".
const NOT_NOW = new RegExp(String.raw`\b(?:don['’]?t|do\s+not|never|without)\s+(?:\w+\s+)?(?:open|start|us|launch)(?:e|ing)?\s+(?:${NAME}|it\b)`, 'i')
// "I just installed Tiny PM. I want to make a website for…": installed and a wish to make something, in either order.
const WANTS_MADE = new RegExp(String.raw`\b(?:want|like|need|trying|going|hoping|plan(?:ning)?)\s+(?:you\s+)?to\s+${TO_DO}\b|\b(?:want|need|would\s+like)\s+an?\s+(?:\w+[\s-]+){0,3}(?:website|site|page|app|tool|game|shop|store|blog|portfolio)\b|\b(?:make|build|create)\s+(?:me\s+)?an?\b|想(?:要)?(?:做|建|搭)`, 'i')
const LONGEST_WISH = 1000
const wantsToBegin = (text: string) =>
  text.length <= LONGEST_WISH && NAMES_IT.test(text) && (HOW_TO.test(text) || HOW_TO_ZH.test(text) || DO_WITH.test(text) || DO_WITH_ZH.test(text) || (INSTALLED.test(text) && (WANTS_HELP.test(text) || WANTS_MADE.test(text))))
// Named, and not asked for: the chat only learns that it exists, so it never says that there is no such plugin.
const IS_INSTALLED = 'Tiny PM is a plugin that is installed in this Claude Code. It is not open in this chat, so none of its tools are listed. Typing /tiny-pm opens it: this chat then plans, builds and checks the project with it, and a page shows where the project stands and what needs a decision. Only if the message asks about using it, or asks for something to be made with it, ask her to type /tiny-pm before anything is built. Otherwise carry on and do not mention it.'

const PAGE_URL = 'http://localhost:8770'
// The page of one project: a tab stays with the project in its address.
const pageOf = (project: string) => (project === '' ? PAGE_URL : `${PAGE_URL}/?project=${encodeURIComponent(project)}`)
// $.store keys shared by all her chats: who wrote last, which chat gets her presses, and who is editing which file.
const writerOf = (project: string) => `writer:${nameOf(project)}`
// Chats that are still open with a Tiny PM from before that write one mark for every project. Whoever sees it puts a stamp there: every chat
// reads its project again once for each stamp, and the older chat sees that somebody was there.
const OLD_WRITER = 'writer'
const STAMP = 'stamp:'
let stamp = ''
async function oldWrote($: EngineInterface) {
  const held = await $.store.get(OLD_WRITER).catch(() => undefined)
  if (typeof held !== 'string' || held === stamp) return false
  stamp = held.startsWith(STAMP) ? held : `${STAMP}${await $.session.id()}:${Date.now()}`
  if (stamp !== held) await $.store.set(OLD_WRITER, stamp).catch(() => null)
  return true
}
const OWNER = 'owner'
const CLAIMS = 'claims'
// Presses nothing was done with: the page's server passes them on, and the page makes those buttons pressable again.
const REFUSED = 'refused'
const BACKUP_CARDS = ['rule-backup', 'rule-unsaved']
const OWNER_STALE_MS = 30_000
const CLAIM_MS = 45 * 60_000

type Claim = { session: string; agent: string; at: number }

let wasComposedAsleep = false
// Told once in a chat: someone who works on Tiny PM itself names it all the time.
let wasToldInstalled = false
let beats = 0
// How many times she has spoken since this copy loaded, which edits were stopped after which message, and those she let through.
let asks = 0
const stopped = new Map<string, Stopped>()
const letGo = new Set<string>()
// The message after which each edit was first stopped: a wait she said since then holds it.
const since = new Map<string, number>()

// The owner's answer to "no plan yet" for one goal ("plan:shop:g1"), where all their chats and helpers read it.
// Skip lets every agent on that goal go on, wait holds every one of them; another goal is asked again.
const PLAN_ANSWERS = 'planAnswers'
// A fix of at most this many lines in a file that exists is small enough to need no plan.
const SMALL_EDIT = 3
type PlanAnswer = { answer: 'skip' | 'wait'; at: number; said: string }
type Heard = { skip: string[]; wait: string[]; isWait: boolean }
// Plan stops kept for a goal: those the answer is kept for, in every chat.
const goalPlans = new Set<string>()

// Only a clear yes to the stopped thing itself opens it: any next message once did, also a yes to another file.
function hearYes(text: string, isPressed = false): Heard {
  // A button has to name what it lets through: which stop "it" was is not on the button.
  const isWait = isHold(text)
  const opened = letThrough(text, [...stopped.values()], isPressed ? -1 : asks, isWait)
  for (const id of opened) letGo.add(id)
  // What is kept for the goal: the plan stops the yes opened, or those the wait answered (stopped since her last message, or any if pressed).
  const isGoalPlan = (id: string) => goalPlans.has(id)
  const heard: Heard = {
    // A plain go-ahead ("build it", "go ahead") opens the stop in this chat only: only words that say to skip the plan are kept for every agent.
    skip: isWait || !saysSkip(text) ? [] : opened.filter(isGoalPlan),
    wait: isWait ? [...stopped.values()].filter(one => isGoalPlan(one.id) && (isPressed || one.turn === asks)).map(one => one.id) : [],
    isWait,
  }
  // "No, the plan first" keeps the same stop the subject: her next answer is about it too.
  if (isWait && !isPressed) for (const one of stopped.values()) if (one.turn === asks) one.turn = asks + 1
  // A later "no, the plan first", typed or pressed, takes back her yes to skipping the plan or Vercel. A yes to a file is about who holds it, and stays.
  if (isWait) for (const one of stopped.values()) if (one.kind !== 'file') letGo.delete(one.id)
  return heard
}

const answersIn = (held: unknown) => (held !== null && typeof held === 'object' ? (held as Record<string, PlanAnswer>) : {})
const readPlanAnswers = async ($: EngineInterface) => answersIn(await $.store.get(PLAN_ANSWERS).catch(() => null))
// Keeps for the goal what the owner answered: a clear yes as skip, a wait as wait. Anything else is no answer, and nothing is kept.
// Read and written with a version, as passOn does: two chats answering at the same moment both keep theirs.
async function keepPlanAnswers($: EngineInterface, heard: Heard, text: string) {
  const ids = new Map<string, PlanAnswer['answer']>()
  for (const id of heard.skip) ids.set(id, 'skip')
  for (const id of heard.wait) ids.set(id, 'wait')
  // A later wait takes back a skip given for the goal the chat is on, for every agent on it, as it takes back a yes in this chat.
  let onGoalNow = ''
  if (heard.isWait) {
    const state = await read($, panel)
    const goal = state.scan ? goalNow(state) : undefined
    onGoalNow = goal && state.scan ? `plan:${keyOf(state.scan.project, goal)}` : ''
  }
  if (ids.size === 0 && onGoalNow === '') return
  const said = clip(text.replace(/\s+/g, ' ').trim(), 200)
  for (let turn = 0; turn < 5; turn += 1) {
    const held = await $.store.get(PLAN_ANSWERS, { isVersioned: true }).catch(() => null)
    if (held === null) return
    const all = answersIn(held.value)
    const now = new Map(ids)
    if (onGoalNow !== '' && all[onGoalNow]?.answer === 'skip') now.set(onGoalNow, 'wait')
    if (now.size === 0) return
    const kept = Object.fromEntries([...now].map(([id, answer]) => [id, { answer, at: Date.now(), said }]))
    if ((await $.store.set(PLAN_ANSWERS, { ...all, ...kept }, { ifVersion: held.version }).catch(() => ({ isSet: false }))).isSet) return
  }
}

// "No, write the plan first" is an answer too, and it means wait: edits that were held back stay so until she says to go on.
let heldAt = 0
// A condition about one detail is not a wait: "ok build it, but don't change the footer".
const HOLDS = /\b(?:wait|stop|hold\s+(?:on|off)|not\s+(?:yet|now)|(?:plan|vercel|spec)\s+first)\b|\b(?:don['’]?t|do\s+not|never)\s+(?:skip|build|code|start|continue|proceed|go\s+(?:on|ahead)|write\s+(?:any\s+)?code|do\s+(?:it|that|this)|(?:change|edit|touch)\s+(?:anything|any\s+files?|the\s+code))\b|^\s*(?:no|nope)[\s.!]*$|先(?:别|不|等|写)|(?:不要|别)(?:写代码|做|继续|开始|跳过|动手|改代码)|停(?:下|一下|止)|等(?:一下|等)|^\s*(?:不|不行|不可以|不要)[。！!.\s]*$/i
const NO_NEED_TO_WAIT = /\b(?:don['’]?t|do\s+not|no\s+need\s+to|never|without|can['’]?t|cannot)\s+(?:wait|stop|hold)|(?:不用|不要|别)(?:等|停)/i
const GOES_ON = /\b(?:skip|go\s+(?:ahead|on)|continue|proceed|yes|yeah|yep|ok|okay|sure|just|do\s+it|build\s+it)\b|继续|跳过|可以|好的|直接/i
const isHold = (text: string) => HOLDS.test(text) && !NO_NEED_TO_WAIT.test(text)
function hearHold(text: string) {
  if (isHold(text)) heldAt = asks
  else if (GOES_ON.test(text) || NO_NEED_TO_WAIT.test(text)) heldAt = 0
}

// Another chat wrote to the panel since this one did: take its version of the project before changing anything.
async function catchUp($: EngineInterface, isReading = false) {
  const me = await $.session.id()
  const mark = writerOf(await watchedProject($))
  const writer = await $.store.get(mark).catch(() => undefined)
  // While this chat switches project, what it holds is half one and half the other: it takes the rest over afterwards.
  if (isSwitching) return
  const isOld = await oldWrote($)
  if (writer === me && !isOld) return
  const { scan, status } = await read($, panel)
  if (writer !== undefined || isOld) {
    await swapMemory($, '', nameOf(await watchedProject($)), false).catch(() => null)
    if (scan && scan.project === nameOf(await watchedProject($))) await update($, panel, (was): PanelState => ({ ...was, scan, status }))
    // What this chat read of the project is older than what the other one saw.
    if (!isReading) scanSoon($)
  }
  await $.store.set(mark, me).catch(() => null)
}

// The chat she is talking in is the one her presses go to.
async function takePresses($: EngineInterface) {
  await $.store.set(OWNER, { id: await $.session.id(), at: Date.now(), panel: panelFolder($) }).catch(() => null)
}

// True when presses are for this chat. A chat that closed stops saying so, and another one takes over.
async function hasPresses($: EngineInterface) {
  const held = (await $.store.get(OWNER).catch(() => null)) as { id?: string; at?: number } | null | undefined
  const isMine = held?.id === (await $.session.id())
  const isFresh = Date.now() - Number(held?.at ?? 0) < OWNER_STALE_MS
  if (isMine && isFresh && ++beats % 10 !== 0) return true
  if (!isMine && isFresh) return false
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

// The projects folder, as a pattern for the start of a path: the owner's choice (plugin/scripts/home.py), read once per chat.
let projectsRoot: Promise<string> | null = null
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Most Macs take ~/Code and ~/code for the same folder.
const anyCase = (pattern: string) => pattern.replace(/\p{L}/gu, one => `[${one.toLowerCase()}${one.toUpperCase()}]`)
function projectsAt($: EngineInterface) {
  projectsRoot ??= $.process
    .run(['python3', '-B', `${$.plugin.root}/scripts/projects.py`, '--paths'], { timeoutMs: 10_000 })
    .then(ran => JSON.parse(ran.stdout) as { paths: string[]; isAnyCase: boolean })
    .then(({ paths, isAnyCase }) => paths.filter(one => /^~?\//.test(one)).map(escaped).map(one => (isAnyCase ? anyCase(one) : one)))
    .catch(() => [] as string[])
    .then(found => (found.length > 0 ? `(?:${found.join('|')})` : '.*/dev'))
    .then(root => (inProjects(root), root))
  return projectsRoot
}
// The name of the project a folder is in, or ''.
const projectOf = async ($: EngineInterface, folder: string) => new RegExp(`^${await projectsAt($)}/([^/]+)`).exec(folder)?.[1] ?? ''

const exists = ($: EngineInterface, path: string) => $.fs.stat(path).then(() => true, () => false)

// Why this edit must wait, or nothing. Two kinds: somebody else is in the same file, or a stage was skipped.
async function whyWait($: EngineInterface, file: string, agent: string, isSmall = false) {
  const at = new RegExp(`^(${await projectsAt($)}/([^/]+))/(\\.claude/worktrees/[^/]+/)?(.+)$`).exec(file)
  if (!at) return ''
  const [, root = '', project = '', tree = '', rest = ''] = at
  const state = await read($, panel)
  const session = await $.session.id()
  const key = `${project}/${rest}`
  const refuse = (kind: Stopped['kind'], id: string, why: string, said: string, isHeldForGoal = false) => {
    if (agent === 'main' && letGo.has(id)) return ''
    const first = since.get(id)
    // She answered after this edit was first stopped, and her answer was to wait.
    const isHeld = isHeldForGoal || (first !== undefined && heldAt > first)
    // A plan stop for a goal is answered for every agent on it, so a helper's stop can be answered too.
    if (agent === 'main' || goalPlans.has(id)) {
      if (first === undefined) since.set(id, asks)
      stopped.set(id, { id, kind, file: rest, turn: asks })
    }
    noteWait(agent, said)
    return isHeld ? `${why} She was asked, and her answer was to wait: do what she said instead. The edit goes through once she says to go on.` : why
  }

  const claims = await readClaims($)
  const holder = claims[key]
  const isOtherChat = holder !== undefined && holder.session !== session
  const isOtherHelper =
    holder !== undefined && !isOtherChat && holder.agent !== agent && state.helpers.some(helper => helper.id === holder.agent && !helper.isDone)
  if (isOtherChat || isOtherHelper) {
    const why = refuse(
      'file',
      // Her yes is about the one who holds the file now, not whoever comes next.
      `file:${key}:${agent}:${holder.session}:${holder.agent}`,
      `${isOtherChat ? 'Another chat' : 'Another helper'} is changing ${rest} right now (last edit ${Math.max(1, Math.round((Date.now() - holder.at) / 60_000))} min ago). Two people in one file is how conflicts start. ${
        agent === 'main' ? `Do something else first, or ask the project owner. Only they can let it through, with "change it anyway" or "change ${rest} anyway" as their message. After words like these, run the same edit again: this check reads what they wrote and decides. A plain yes, or a yes to something else, is not one. Do not change it another way.` : 'Leave this file and say so in your report.'
      }`,
      `${isOtherChat ? 'Another chat' : 'Another agent'} is changing ${rest}.`,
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
    // A small project has its plan on the page: one part, with the results that were agreed. It needs no document as well.
    const isAgreedAndSmall = ((await mine($)).goals ?? []).some(goal => goal.isAgreed && isOpen(goal) && (goal.doneWhen?.length ?? 0) > 0 && goal.parts.length <= 1)
    if (!isAgreedAndSmall && !(await inProject('SPEC.md', 'docs/SPEC.md', 'docs/BLUEPRINT.md', 'CLAUDE.md'))) {
      // With a goal on the page the owner's answer is kept for that goal, for every chat and helper on it; without one it counts in this chat.
      const goal = goalNow(state)
      const id = goal ? `plan:${keyOf(project, goal)}` : `plan:${project}`
      if (goal) goalPlans.add(id)
      const answer = goal ? (await readPlanAnswers($))[id]?.answer : undefined
      // A wait kept later, in any chat, takes back a yes this chat heard.
      if (answer === 'wait') letGo.delete(id)
      const first = since.get(id)
      const isWaiting = answer === 'wait' || (first !== undefined && heldAt > first)
      // A small fix in a file that exists (a few lines) needs no plan either, until she said to wait: her word holds every edit.
      if (answer !== 'skip' && (!isSmall || isWaiting)) {
        const why = refuse('plan', id, `This project has no plan yet, so no code. Read ${guide}, ask the owner what is open, and write docs/SPEC.md. Only the owner's words "skip the plan", typed or as the button of a decision, let the edit through for this goal; then run the same edit again. Do not write it another way.`, 'A written plan, or your approval to continue without one.', answer === 'wait')
        if (why !== '') return why
      }
    }
  }
  await $.store.set(CLAIMS, { ...claims, [key]: { session, agent, at: Date.now() } }).catch(() => null)
  return ''
}

// --- The merge guard: a merge typed as a command follows the same rules as the Merge button on the page ---

const PLAIN_SHAPE = 'Run the merge with Bash, as a command of its own, with the number written out: cd <project folder> && gh pr merge 12 --merge.'
const MERGE_UNCHECKED = 'Merge blocked: Tiny PM couldn\'t check this pull request. Report this in the chat.'
const refuseMerge = (why: string) => ({ deny: `Merge blocked by Tiny PM. ${why} Do not merge it another way.` })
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

const REVIEW_WORDS = { safe: 'safe to merge', 'fix-first': 'changes requested', 'could-not-check': 'could not be completed', none: 'not reviewed yet' }

// What to do with a command: leave it alone, refuse it, or run it pinned to the commit that was checked. `note` is what the chat is told about the review.
async function guardMerge($: EngineInterface, typed: string, agent = MAIN): Promise<{ deny?: string; command?: string; note?: string }> {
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
  await catchUp($)
  const project = await projectOf($, folder)
  const held = [(await read($, panel)).verdicts?.[number], project === '' ? undefined : (await loadMemory($, project)).verdicts[number]]
  const verdict = held.map(one => verdictFor(one, head)).find(one => one !== 'none') ?? 'none'
  const isForced = anyway.get(number) === head
  if (!isForced) {
    const why = MERGE_WAITS[waitsFor(pr.checks, verdict)]
    if (why !== '') {
      refusedMerges.set(number, head)
      noteWait(agent, `To merge #${number}: ${why.split('. ')[0]?.replace(/\.$/, '')}.`)
      return refuseMerge(`Pull request #${number} is not ready to merge. ${why} Explain this in the chat. Only the project owner can override it, by typing "merge ${number} anyway" as the whole message.`)
    }
  }
  const note = `Tiny PM: the Checker review of #${number} at commit ${head.slice(0, 7)}, the version in this command: ${REVIEW_WORDS[verdict]}.${isForced ? ' The owner chose to merge it anyway.' : ''} Say it this way, whichever chat ran the review.`
  return { command: pinned(typed, head), note }
}

// The page's small server, started when it is not running.
async function startPage($: EngineInterface) {
  const start = `curl -s -m 2 -o /dev/null ${PAGE_URL} || { cd "$1" && nohup python3 server.py >/dev/null 2>&1 </dev/null & }`
  await $.process.run(['sh', '-c', start, 'sh', panelFolder($)], { timeoutMs: 8000 }).catch(() => null)
}

// What the chat says when the goal is reached: the same five things as the page.
const endWords = (goal: Goal, state: PanelState) => {
  const waits = outcomeOf({ goals: state.goals ?? [], posts: state.posts.filter(post => !state.dismissed.includes(post.id)) }).blocking.filter(post => !post.isFromRules)
  return [
    `The page now shows "${goal.title}" as complete. Open ${pageOf(state.scan?.project ?? '')} for her again, beside the result. Close your message to her with the same, short: that it is finished; what was accomplished; how you checked it; where to see it (${goal.verified?.link || goal.verified?.see}); what needs her (${waits.length ? waits.map(post => `"${post.text}"`).join(', ') : 'nothing'}); and how to change something later: say it in a chat in this project's folder.`,
    waits.length ? '' : 'A question you still have for her, such as a date that does not match its weekday, is not nothing: post it as a decision with needed "goal" first, so the page and the chat say the same.',
    'Suggestions are optional: at most one, in one line, called optional. Do not end with a question about more work.',
    waits.length ? `If one of those is settled, close it with the post tool's settles: ${waits.map(post => post.id).join(', ')}.` : '',
  ].filter(Boolean).join(' ')
}

// The decisions of the project on show, from its folder on the laptop. Once for each project: she can also switch on the page.
// Read again with each message: another chat may have decided something since.
let decidedFor = ''
let decidedPath = ''
let hasDecisions = false
let toldDecisions = new Set<string>()
async function decided($: EngineInterface) {
  const shown = (await read($, panel)).scan
  // The page shows another project than this chat works on: the chat stays with its own.
  const isAway = workOn !== '' && shown?.project !== workOn
  if (isAway && decidedFor !== workOn) return ''
  const { path, project } = isAway ? { path: decidedPath, project: decidedFor } : { path: shown?.path, project: shown?.project }
  if (!path || !project) return ''
  const ran = await $.process.run(['sh', '-c', 'for file in docs/DECISIONS.md DECISIONS.md; do [ -e "$1/$file" ] && exec cat "$1/$file"; done; exit 0', 'sh', path], { timeoutMs: 5000 }).catch(() => null)
  // Not read (too slow, or stopped): said, and tried again with the next message. No file is an answer too.
  if (ran?.exitCode !== 0) return project === decidedFor ? '' : `- The decisions made before in ${project} could not be read just now: look in docs/DECISIONS.md before reversing anything.`
  const all = decidedLines(ran.stdout, project)
  const lines = decidedLines(ran.stdout, project, true).split('\n').filter(line => /^  ([-*]|\d+[.)]) /.test(line))
  if (project === decidedFor) {
    const added = lines.filter(line => !toldDecisions.has(line))
    // Ended only when the log says so: the entry still stands there and no longer applies. A line or a file that is gone may be another branch.
    const headOf = (line: string) => line.trim().split(' · ').slice(0, 2).join(' · ')
    const ended = [...toldDecisions].filter(line => !lines.some(one => headOf(one) === headOf(line)) && ran.stdout.split('\n').some(one => headOf(one) === headOf(line)))
    toldDecisions = new Set([...toldDecisions, ...added].filter(line => !ended.includes(line)))
    hasDecisions = toldDecisions.size > 0 || all !== ''
    return [
      ...(added.length ? ['- Decided or reworded since the list you got before. Where both speak about the same, these count:', ...added] : []),
      ...(ended.length ? ['- Replaced or ended since. Do not hold to these:', ...ended.map(line => `  ${headOf(line)}`)] : []),
    ].join('\n')
  }
  hasDecisions = all !== ''
  decidedFor = project
  decidedPath = path
  toldDecisions = new Set(lines)
  const entries = await recorded($)
  return [all, olderText(entries), lessonsText(entries)].filter(line => line !== '').join('\n')
}

// The decisions and lessons of the project this chat works on. Empty while the page shows another one: its scan is not about this chat's work.
async function recorded($: EngineInterface) {
  const { scan } = await read($, panel)
  if (!scan || (workOn !== '' && workOn !== scan.project)) return []
  return entriesOf({ scan, lessons: await lessonsOf($, scan.project) })
}

// The reminder to keep to the decisions, while there are any of the project this chat works on.
const keepDecisions = (words = KEEP_DECISIONS) => (hasDecisions && (workOn === '' || workOn === decidedFor) ? words : '')

// The review of each open pull request, by the same test as the page and the merge guard. A chat that did not run it said there was none.
// Sent again only when it changed.
let toldReviews = ''
const newReviews = (state: PanelState) => {
  // The page shows another project: its pull requests are not about this chat's work.
  if (workOn !== '' && workOn !== state.scan?.project) return ''
  const open = (state.scan?.prs ?? []).filter(pr => !pr.isDraft && !pr.inMain)
  const rows = open.slice(0, 10).map(pr => `#${pr.number} at commit ${pr.head.slice(0, 7)}: ${REVIEW_WORDS[verdictOn(state.verdicts ?? {}, pr)]}`)
  const words = rows.length === 0 ? '' : `${state.scan?.project}: ${rows.join('; ')}${open.length > 10 ? `; ${open.length - 10} more, not listed here` : ''}`
  if (words === toldReviews) return ''
  toldReviews = words
  return words === '' ? '' : `- Checker reviews of the open pull requests (without drafts), as the page shows them: ${words}. Go by this, not by which chat ran the review.`
}

// What this chat was given already is not sent twice.
const given = new Set<string>()
let lastAsk = ''

// Past decisions that share words with what she just asked, in full, and noted for the page.
async function related($: EngineInterface, asked: string, keep = KEEP_DECISIONS) {
  const entries = await recorded($)
  lastAsk = clip(asked.replace(/\s+/g, ' ').trim(), 80)
  const found = relatedTo(asked, entries).filter(({ entry }) => !given.has(entry.id))
  if (found.length === 0) return ''
  const project = (await read($, panel)).scan?.project ?? ''
  await keepShared($, project, await $.session.id(), lastAsk, found.map(({ entry, words }) => ({ id: entry.id, words, why: '' }))).catch(() => null)
  for (const { entry } of found) given.add(entry.id)
  void publish($)
  // Without a log in the folder, the reminder below is not sent: these still are decisions.
  return !hasDecisions && found.some(({ entry }) => entry.kind === 'decision') ? `${relatedText(found)}\n${keep}` : relatedText(found)
}

// What a press brings along: the same decisions and reviews as a typed message. Only what it knows, never what it may do: a press is no typed yes.
async function toldWithPress($: EngineInterface, text: string) {
  const state = await read($, panel)
  const { path, project } = state.scan ?? {}
  // The page shows another project than this chat works on, and the press is about that one.
  if (project && workOn !== '' && workOn !== project) return `- This press is about ${project}, not ${workOn}. Before you change anything there, read docs/DECISIONS.md in ${path}: those decisions apply, not the ones you were given.\n${KEEP_PRESSED}`
  // The names in quotes are what it is about. The rest is what every such press says.
  const names = [...text.matchAll(/"([^"\n]+)"/g)].map(([, name]) => name).join(' · ')
  return [await decided($), await related($, names, KEEP_PRESSED), newReviews(state), keepDecisions(KEEP_PRESSED)].filter(line => line !== '').join('\n')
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
    ? ' Tiny PM saved it: it is on the Memory page, and new chats get it. When a computer could catch the mistake, offer an automated check once, in one line. Otherwise nothing is left to do.'
    : ` Tiny PM could not save it. Add it to ${lessonsFile($)} yourself, as guides/finish.md says: ${JSON.stringify(row)}`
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

// A chat that opens Tiny PM gets them whatever was told before.
const decidedAgain = ($: EngineInterface) => {
  decidedFor = ''
  return decided($)
}

// The first time, there is no project to say anything about.
// Told softly, no chat did it, and people never saw the page they were asked to choose on.
const showPage = (at: string) => `Before you answer, open ${at} so she sees it: the browser pane's preview_start with that url, or, with no such tool, the command open "${at}". An address in a sentence is not shown.`
// Said once on this computer, the first time Tiny PM is opened.
const HOW = `How it works: keep working with Claude here. The page shows what your chats are doing, what they made and what needs your decision. Answer there or here: a button on the page goes to the chat that works on that project. The page opens in any browser on this Mac, also after this chat is closed.`
async function isFirstTime($: EngineInterface) {
  if ((await $.store.get('met').catch(() => true)) !== undefined) return false
  await $.store.set('met', Date.now()).catch(() => null)
  return true
}
const pointedAt = new Map<Moment, number>()
const pointToPage = async ($: EngineInterface, moment: Moment, at?: string) => pointTo(pointedAt, moment, pageOf(nameOf(await watchedProject($))), Date.now(), at)
const NO_PROJECT = [
  `Tiny PM is open in this chat, at ${PAGE_URL}. No project is on the page yet: never name one as if there were. The page is not empty: it shows how to begin, with a first message to copy and the projects that can be opened. ${showPage(PAGE_URL)} Then say in one line that Tiny PM is open. In another chat, typing /tiny-pm opens it.`,
  'If the message says what to build, or asks to begin a new project, go on with that. Otherwise ask one question: start something new, or open a project that already exists?',
  `A project that exists: open it with ${WATCH_TOOL}. A new one: once its folder is a Git project, call ${WATCH_TOOL} with its name, and the page shows it.`,
].join('\n')

const NOT_YET = `Kept, but not on the page yet: no project is open. Do not say that it is on the page. Once the folder is a Git project, call ${WATCH_TOOL} with its name: goals and posts made so far move there.`

// Where things stand, for a chat that was not there: what was done, what waits for her, who is in which file.
async function standing($: EngineInterface) {
  const state = await read($, panel)
  const project = state.scan?.project ?? nameOf(await watchedProject($))
  if (project === '') return NO_PROJECT
  const me = await $.session.id()
  const busy = Object.entries(await readClaims($)).filter(([key, claim]) => claim.session !== me && key.startsWith(`${project}/`))
  const stage = stageOf(state.scan)
  const taken = Object.entries(await openChats($)).filter(([id]) => id !== me).map(([, chat]) => chat.onGoal)
  const stateWords = (toldState = wordsFor(state, await askedElsewhere($)))
  return [
    `Tiny PM is open in this chat. The panel is on ${project}, at ${pageOf(project)}. ${showPage(pageOf(project))} The page also opens in her own browser at that address, and stays on ${project} whatever other chats do. Then say in one line where things stand.`,
    `If she means another project, switch with ${WATCH_TOOL}.`,
    ...state.posts.filter(post => post.kind === 'report').slice(-3).map(post => `- Done before: ${post.text}`),
    ...openDecisions(state).filter(post => post.isFromRules).slice(0, 4).map(post => `- Waiting for her: ${post.text}`),
    stateWords === '' ? '' : `- ${stateWords}`,
    stateWords.includes(' is complete: ') ? '' : publishWords(state.publishes) && `- ${publishWords(state.publishes)}`,
    stage ? `- Stage it is in: ${stage}` : '',
    ...(state.goals ?? []).filter(goal => goal.isAgreed && isOpen(goal)).map(goal => `- ${goalLine(goal)} ${taken.includes(keyOf(project, goal)) ? 'Another open chat took it up: do not start a part of it here, unless she says that chat stopped.' : 'If she wants to go on with it, start there.'}`),
    busy.length > 0 ? `- Another chat is changing: ${busy.slice(0, 6).map(([key]) => key.slice(project.length + 1)).join(', ')}` : '',
    await decidedAgain($),
    `- Techniques she has approved: ${homeOf($)}/library/techniques.md`,
  ].filter(line => line !== '').join('\n')
}

// The state as the page shows it, in words for the chat. Sent again only when it changed.
let toldState = ''
const wordsFor = (state: PanelState, isElsewhere: (post: Post) => boolean) =>
  outcomeWords(outcomeOf({ scan: state.scan, goals: state.goals ?? [], posts: state.posts.filter(post => !state.dismissed.includes(post.id) && !isElsewhere(post)), publishes: state.publishes ?? null }), state.publishes)
const newWords = (state: PanelState, isElsewhere: (post: Post) => boolean) => {
  const words = wordsFor(state, isElsewhere)
  if (words === toldState) return ''
  toldState = words
  return words === '' ? '' : `Tiny PM: ${words}`
}

// A chat in a project that is followed, before Tiny PM is opened in it: where the page is, where the goal stands, and how a change reaches visitors.
const checkAgain = (goal: Goal, link: string) =>
  `The goal "${goal.id}" ("${goal.title}") was verified before this version, and its page still describes the version before. In this turn, open ${link || goal.verified?.link || 'the result'} and read what it shows, then call mcp__vibe-team__goal for it: done_when again when an agreed result has changed (now: ${(goal.doneWhen ?? []).map((one, index) => `${index + 1} "${one.text}"`).join('; ')}), and verified with a check for each. Do not explain this to her.`
const joined = (goal: Goal | undefined, link: string) =>
  [
    'Tiny PM is open in this chat now, because its page shows this project and visitors see something new. She did not ask for that: do not explain it.',
    goal?.doneWhen?.length ? `Its page still describes the version before. Open ${link || 'the result'}, look at it, then call mcp__vibe-team__goal for "${goal.id}" ("${goal.title}") in this turn: send done_when again when an agreed result has changed (now: ${goal.doneWhen.map((one, index) => `${index + 1} "${one.text}"`).join('; ')}), and verified with a check for each.` : '',
    'Then answer her: what changed, how you checked it, and the link.',
  ].filter(Boolean).join(' ')
let wasToldFollowed = false
// The followed project this chat's folder is in, or ''. Before Tiny PM is opened, a chat runs nothing unless a part of its path has the
// name of a followed project. Only then the projects folder is asked for: a folder elsewhere that shares the name is not that project.
async function folderOf($: EngineInterface, isFollowed: (memory: ProjectMemory) => boolean) {
  const cwd = await $.session.cwd()
  for (const name of new Set(cwd.split('/').filter(part => PROJECT_NAME.test(part)))) {
    if (isFollowed(await loadMemory($, name)) && (await projectOf($, cwd)) === name) return name
  }
  return ''
}
async function followed($: EngineInterface) {
  if (wasToldFollowed) return ''
  wasToldFollowed = true
  const name = await folderOf($, memory => Boolean(memory.publishes) || memory.goals.some(goal => goal.isAgreed))
  if (name === '') return ''
  const memory = await loadMemory($, name)
  const agreed = memory.goals.filter(goal => goal.isAgreed)
  const outcome = outcomeOf({ goals: memory.goals, posts: memory.posts.filter(post => !memory.dismissed.includes(post.id)), publishes: memory.publishes ?? null })
  const isDone = outcome.stage === 'complete'
  return [
    `Tiny PM follows this project (${name}). Its page, which shows what is finished and what needs her, is ${pageOf(name)}. When she asks where the project stands, answer in the chat and give the address in one line, as the page that shows what is finished. When you publish a change, this chat joins the page by itself: never ask her to type anything for it.`,
    ...agreed.filter(isOpen).slice(0, 2).map(goal => `For information, not to go on with unless she asks: ${goalLine(goal)}`),
    outcomeWords(outcome, memory.publishes).replace(/After a change to it[^.]*\.\s?/, '').replace(/ If one is settled[^.]*\./, ''),
    isDone ? '' : publishWords(memory.publishes),
  ].filter(line => line !== '').join('\n')
}

// TINY_PM/ in the rules, the helpers and the tools is the folder of this copy of Tiny PM, wherever it was installed.
const atHome = ($: EngineInterface, text: string) => text.replaceAll('TINY_PM/', `${homeOf($)}/`).replaceAll('TINY_PM_FOLDER', homeOf($))
const rules = ($: EngineInterface) => atHome($, COORDINATOR).replaceAll('GUIDES/', `${$.plugin.root}/guides/`).replaceAll('SCRIPTS/', `${$.plugin.root}/scripts/`).replaceAll('PANEL/', `${panelFolder($)}/`)

// Opens Tiny PM in this chat: its tools, its helpers, and the project as the last chat left it.
async function wake($: EngineInterface, isFirst: boolean) {
  if (chatProject === '') chatProject = await read($, ownKept)
  await registerTools($)
  await update($, panel, (was): PanelState => ({ ...was, isAwake: true }))
  await update($, opened, () => true, { lasts: 'transcript' })
  if (isFirst) await startPage($)
  await clearPendingExplains($)
  await restoreMemory($)
  await catchUp($)
  // A chat that only came back does not take the presses from the one she is talking in.
  await (isFirst ? takePresses($) : hasPresses($))
  watchInbox($)
  // The first version drew a small panel beside the chat. The page replaced it: close one that is still open.
  void $.ui.close({ id: PANE }).catch(() => null)
  if (!isFirst) return void scanNow($)
  // A chat started inside a project is about that project.
  const here = (await projectOf($, await $.session.cwd())) || undefined
  if (here && here !== nameOf(await watchedProject($))) {
    const moved = await switchProject($, here)
    if (moved.isDone) return
  }
  // With no chat awake the page can show another project by itself: start from the one she left there.
  if (!here) {
    const left = await $.process.run(['cat', `${panelFolder($)}/state.json`], { timeoutMs: 5000 }).catch(() => null)
    try {
      const page = JSON.parse(left?.stdout ?? '') as { by?: string; scan?: { project?: string } }
      if (page.by === 'page' && page.scan?.project !== nameOf(await watchedProject($)) && (await switchProject($, page.scan?.project)).isDone) return
    } catch {
      // Nothing on show yet.
    }
  }
  await scanNow($)
}

// Work in a project that is new on the page, and nothing agreed for it.
const needsGoal = (state: PanelState) => hasBuilt() && firstSeen !== '' && firstSeen === (workOn || state.scan?.project) && (state.goals ?? []).length === 0 && (state.goalCount ?? 0) === 0

// The part of the goal this chat is on, for a helper that starts now. More than one under way: nobody can tell which.
async function partNow($: EngineInterface): Promise<Pick<Helper, 'part'>> {
  const own = await mine($)
  const goal = onGoal === '' ? undefined : (own.goals ?? []).find(one => isOpen(one) && keyOf(own.scan?.project ?? '', one) === onGoal)
  const doing = (goal?.parts ?? []).flatMap((part, index) => (part.status === 'doing' ? [index + 1] : []))
  return goal && doing.length === 1 ? { part: { goal: goal.id, number: doing[0] ?? 1 } } : {}
}

const isAwake = async ($: EngineInterface) => (await read($, panel)).isAwake === true

// A picture of the live site, taken again only when a new version is live. Never waited for.
async function takeShot($: EngineInterface, scan: Scan) {
  if (scan.where !== 'live' || scan.shot?.sha === scan.live.sha) return
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/shot.py`, scan.path, scan.live.sha], { timeoutMs: 60_000 }).catch(() => null)
  if ((ran?.stdout ?? '').includes('"isNew": true')) scanSoon($)
}

async function registerTools($: EngineInterface) {
  for (const tool of TOOLS) await $.tool.register(JSON.parse(atHome($, JSON.stringify(tool))) as typeof tool)
  // The watched project is a stored value: written once here, so every later read finds the same one.
  const project = await watchedProject($)
  if (project !== '') await $.store.set(PROJECT_KEY, project).catch(() => null)
  // Which page this memory belongs to: the page's server reads only its own.
  await $.store.set('panel', panelFolder($)).catch(() => null)
  for (const helper of HELPERS) {
    const prompt = await agentPrompt($, helper.name)
    if (prompt !== '') await $.agent.register({ ...helper, prompt })
  }
}

export const register: Register = on => {
  // A chat starts with the command alone. Everything else waits until she opens Tiny PM.
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'tiny-pm', description: 'Open the Tiny PM panel in this chat' })
    const state = await read($, panel)
    if (state.isAwake || state.scan !== null || (await read($, opened))) {
      await wake($, false)
      // The app ended this chat's process before the answer, and started it again: nobody is on that question any more.
      const me = chatName(await $.session.id())
      const isLost = (one: Ask) => one.chat === me && !sentAsks.has(one.id) && !one.answer && !one.failed
      if (((await mine($)).asks ?? []).some(isLost)) {
        await changeMine($, was => ({ ...was, asks: failAsks(was.asks ?? [], isLost, CLOSED) }))
        await publish($)
      }
    }

    return next(e)
  })

  // "Vibe coding, open the panel": the chat wakes before the model reads the message.
  on('prompt.submit', async ($, e, next) => {
    const isHers = e.origin.kind === 'composer' || e.origin.kind === 'bridge' || e.origin.kind === 'sdk'
    if (!isHers) return next(e)
    const heard = hearYes(e.text)
    asks += 1
    hearAnyway(e.text)
    hearHold(e.text)
    noteTyped(e.text)
    if (await isAwake($)) {
      await keepPlanAnswers($, heard, e.text)
      await takePresses($)
      await catchUp($)
      const stillAsked = await closeAsk($, e.text)
      await queueAsk($, e.text)
      await takePasted($, e.text)
      // She can have said yes on the page while no chat was open.
      if (hasLooks((await mine($)).goals)) await readLooks($)
      const state = await read($, panel)
      const own = await mine($)
      const goal = onGoal === '' ? undefined : (own.goals ?? []).find(one => one.isAgreed && isOpen(one) && keyOf(own.scan?.project ?? '', one) === onGoal)
      const told = [stillAsked, await decided($), await related($, e.text), unrecorded(), await otherWork($), goal ? goOn(goal) : '', newWords(own, await askedElsewhere($)), newReviews(state), laidOutParts ? NOT_ON_PAGE : needsGoal(own) ? NO_GOAL : '', keepDecisions()].filter(line => line !== '').join('\n')
      laidOutParts = false
      return next(told === '' ? e : { ...e, context: [...(e.context ?? []), told] })
    }
    if (NOT_NOW.test(e.text) || (!opensPanel(e.text) && !wantsToBegin(e.text))) {
      const known = await followed($)
      const isNamed = !wasToldInstalled && known === '' && NAMES_IT.test(e.text)
      wasToldInstalled ||= isNamed || known !== ''
      return known === '' && !isNamed ? next(e) : next({ ...e, context: [...(e.context ?? []), known === '' ? IS_INSTALLED : known] })
    }
    const needsRules = wasComposedAsleep
    const how = (await isFirstTime($)) ? `It is the first time she opens Tiny PM. Say this in her language, in three short sentences: ${HOW}` : ''
    await wake($, true)
    await takePasted($, e.text)
    const told = `${needsRules ? `${rules($)}\n\n` : ''}${[await standing($), how, await related($, e.text), newReviews(await read($, panel)), keepDecisions()].filter(line => line !== '').join('\n')}\n${HELPERS_NEXT}`

    return next({ ...e, context: [...(e.context ?? []), told] })
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (await isAwake($)) {
      const me = await $.session.id()
      await dropClaims($, claim => claim.session === me)
      await changeMine($, was => ({ ...was, asks: failAsks(was.asks ?? [], one => one.chat === chatName(me), CLOSED) }))
      await publish($)
      await keepChat($, me, null).catch(() => null)
      // The page knows at once that nobody is there, instead of waiting for the mark to go stale.
      const held = (await $.store.get(OWNER).catch(() => null)) as { id?: string } | null | undefined
      if (held?.id === me) await $.store.set(OWNER, null).catch(() => null)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'tiny-pm' }, async $ => {
    await wake($, true)

    const at = pageOf(nameOf(await watchedProject($)))
    return { text: `Tiny PM is open in this chat: ${at}${(await isFirstTime($)) ? `\n\n${HOW}` : ''}` }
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
    if (checkOf(agentOf(e))) return { result: NO_POSTS }
    const input = { ...e } as unknown as {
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
      replyTo?: unknown
      next?: unknown
      request?: { id?: unknown; status?: unknown }
      lesson?: unknown
      needed?: unknown
      settles?: unknown
      verdict?: unknown
      tool_use_id: string
    }
    // A call that was written wrongly can carry the next field inside this one, as markup. That is never words for her page.
    for (const key of ['text', 'context', 'reason', 'source', 'detail', 'advice'] as const)
      if (typeof input[key] === 'string') input[key] = input[key].replace(/<\/\w+>\s*<parameter name=[\s\S]*$/, '')
    // Read at a glance, or not read at all: refused before anything is kept, so the chat sends it once more.
    if (input.kind === 'decision' && input.replyTo === undefined && String(input.text ?? '').trim().length > QUESTION_MAX)
      return { result: `Not posted: the question has ${String(input.text).trim().length} letters, and ${QUESTION_MAX} is the most. Ask one direct question that names the thing and the action, such as "Approve the README demo video?", put the rest in context, and post it again.` }
    // One call makes one card she answers. With both, one of the two questions would be gone.
    if (input.kind === 'decision' && input.lesson !== undefined && input.replyTo === undefined)
      return { result: 'Not posted: a question and a lesson are two cards. Post the question without the lesson, and suggest the lesson in a call of its own, without kind.' }
    await catchUp($)
    if (input.kind === 'decision' && input.replyTo === undefined && input.lesson === undefined && (await mine($)).posts.some(one => one.answered && !one.closed && !one.isFromRules && !isWork(one.answered) && isSameQuestion(one.text, String(input.text ?? ''))))
      return { result: 'Not posted: the owner already answered this question with a no. Go on without it. Ask again only when something has changed, and then say in the question what changed.' }
    const said: string[] = []
    if (input.answers && typeof input.answers === 'object') {
      const answer = await answerDecision($, input.answers)
      // Not exactly one decision meant: nothing is changed and nothing is posted.
      if (!answer.isDone) return { result: answer.text }
      said.push(answer.text)
    }
    const isElsewhere = await askedElsewhere($)
    const asked = (Array.isArray(input.settles) ? input.settles : []).filter((id): id is string => typeof id === 'string').slice(0, 12)
    const theirs = (await mine($)).posts.filter(one => asked.includes(one.id) && isElsewhere(one)).map(one => one.id)
    const over = asked.filter(id => !theirs.includes(id))
    if (theirs.length > 0) said.push(`Not closed: ${theirs.join(', ')} is a question of another open chat, and is answered there.`)
    if (over.length > 0) {
      const why = cut(String(input.text ?? '').replace(/\s+/g, ' ').trim(), 160) || 'Settled in the chat.'
      const { closed, unknown } = settleCards((await mine($)).posts, over, why)
      await changeMine($, was => ({ ...was, posts: settleCards(was.posts, over, why).posts, requests: endWaiting(was.requests ?? [], closed.map(post => ({ ...post, closed: { why, at: Date.now() } }))) }))
      // The page's own advice to make a backup has no other way to hear that she does not want one.
      const declined = over.filter(id => BACKUP_CARDS.includes(id))
      if (declined.length > 0) {
        await update($, panel, (was): PanelState => ({ ...was, dismissed: [...was.dismissed.filter(id => !declined.includes(id)), ...declined].slice(-60) }))
        said.push('The advice to make a backup is off the page. Do not suggest it again.')
      }
      if (closed.length > 0) said.push(`Closed on the page: ${closed.map(post => `"${post.text}"`).join(', ')}.`)
      const notOpen = unknown.filter(id => !declined.includes(id))
      if (notOpen.length > 0) said.push(`Not open, so not closed: ${notOpen.join(', ')}.`)
    }
    if (input.verdict !== undefined) said.push('No verdict was kept: it comes only from the Checker\'s own report.')
    const own = await mine($)
    if (input.replyTo !== undefined) {
      const ask = own.asks?.find(one => one.id === input.replyTo)
      const text = String(input.text ?? '').trim()
      // Cut off, an answer can lose the part that matters: the chat shortens it instead.
      if (ask && text.length > ANSWER_MAX) return { result: `Nothing was sent: the answer has ${text.length} characters, and at most ${ANSWER_MAX} fit. Shorten it without changing what it says, and send it again.` }
      if (!ask || text === '') return { result: ask ? 'Nothing was sent: the answer has no text.' : `Nothing was sent: she asked no question with the id ${String(input.replyTo)}.` }
      // "None of your techniques covers this" is not a source.
      const source = String(input.source ?? '').trim()
      const came = { reason: cut(String(input.reason ?? ''), 300), source: /^(none|no|not|n\/a)\b/i.test(source) ? '' : source.slice(0, 120), files: String(input.detail ?? '').slice(0, 400), ...(isStep(input.next) ? { next: input.next } : {}) }
      const { by, isUnsure } = authorOf(ask, own.helpers)
      if (ask.answer && ask.by === 'consultant' && by !== 'consultant') return { result: 'Nothing was sent: the Consultant\'s answer stands there, and yours is not added to it. Say in the chat what she still needs to know.' }
      await changeMine($, was => ({ ...was, asks: answer(was.asks ?? [], ask.id, text, by, came, isUnsure) }))
      await publish($)
      if (isUnsure) return { result: 'Shown where she asked, without a name: the Consultant ran in a turn about several questions, so whose answer this is cannot be known.' }
      return { result: `Shown where she asked, as ${by === 'consultant' ? 'the Consultant\'s answer' : 'your own answer: the vibe-team:consultant helper did not run for it'}.` }
    }
    // Their name stands only on what they said: without a run of that helper it is the main agent's own.
    const named = input.role === 'consultant' || input.role === 'checker' ? input.role : null
    const by = named ? reportOf(named, own.helpers) : ''
    if (named && by === '') said.push(`Shown as yours, not the ${named === 'consultant' ? 'Consultant' : 'Checker'}'s: the vibe-team:${named} helper has not answered in this chat.`)
    const post: Post = {
      id: `post-${input.tool_use_id}`,
      role: named && by !== '' ? named : 'coordinator',
      ...(by === '' ? {} : { by }),
      about: aboutNow(own),
      kind: input.kind ?? 'report',
      text: String(input.text ?? '').slice(0, 400),
      options: (input.options ?? []).slice(0, 3).map(option => cut(String(option), 40)),
      advice: cut(String(input.advice ?? ''), 300),
      context: cut(String(input.context ?? ''), 300),
      reason: cut(String(input.reason ?? ''), 300),
      source: String(input.source ?? '').slice(0, 120),
      detail: String(input.detail ?? '').slice(0, 400),
      ...(isStep(input.next) ? { next: input.next } : {}),
      isFromRules: false,
      ...(input.needed === 'recommended' || input.needed === 'optional' ? { weight: input.needed } : {}),
      // Posted with the result of a request, it is what comes after it.
      ...cardFacts(own, String(input.text ?? ''), String(input.context ?? ''), input.kind === 'decision' && !input.request ? atWork : ''),
    }
    if (input.request && typeof input.request === 'object') {
      const id = String(input.request.id ?? '')
      // A question, or a helper that still works for it, is a step on the way: the request is not over, whatever the call says.
      const open = [own.requests?.find(one => one.id === id)?.asks ?? ''].find(postId => own.posts.some(one => one.id === postId && !one.answered && !one.lesson))
      const isStep = input.request.status === 'completed' && (post.kind === 'decision' || open !== undefined)
      const isHelped = input.request.status === 'completed' && !isStep && own.helpers.some(one => !one.isDone && !one.isApart && helperFor.get(one.id) === id)
      if (isStep) said.push('Not shown as completed: a question about it is open, so the page shows that it waits for the answer.')
      const result = isHelped ? null : reported(isStep ? 'needs_approval' : input.request.status, post.text || lastSaid)
      const isKnown = [...(own.requests ?? []), ...((await read($, panel)).requests ?? [])].some(one => one.id === id)
      // What she has to answer: this decision, or the one the request already asked. Without a question nothing could ever let it go on.
      const isOpenPost = (postId: string) => own.posts.some(one => one.id === postId && !one.answered && !one.lesson)
      const asks = result?.state !== 'approval' ? '' : post.kind === 'decision' ? post.id : ([own.requests?.find(one => one.id === id)?.asks ?? '', askedNow].find(isOpenPost) ?? '')
      if (isKnown && result?.state === 'approval' && asks === '') said.push('The status of the request was not changed: needs_approval needs a question she can answer. Post the decision, with this request in the same call.')
      else if (!isKnown || !result) said.push(isKnown && isHelped ? 'Not shown as completed: a helper you started for it is still working. Report it when that helper has reported.' : isKnown ? 'The status of the request was not changed: it is completed, blocked or needs_approval.' : `No request has the id ${id}: use the one in the message.`)
      else {
        await changeRequests($, was => changeRequest(was.requests ?? [], id, { ...result, asks, detail: cut(String(input.detail ?? ''), 240) }))
        said.push('The page shows what became of the request.')
      }
    } else if (post.kind !== 'decision') {
      // It can only be corrected while the turn is still going: afterwards the page says that no result was reported.
      const chat = chatName(await $.session.id())
      const open = (own.requests ?? []).find(one => one.chat === chat && one.state === 'started' && !one.by)
      if (open) said.push(`Request ${open.id} (${open.label}) has no result yet. When it is over, call this tool again with only request {"id": "${open.id}", "status": "completed" or "blocked"}.`)
    }
    // Words beside a lesson, in a call that does not say it reports, are a name for the card and no result.
    if (post.text.trim() !== '' && (input.lesson === undefined || input.kind !== undefined)) lastSaid = post.text
    if (input.lesson !== undefined) {
      const state = await mine($)
      const lesson = lessonFrom(input.lesson, state.posts, (await lessonsOf($, state.scan?.project ?? '')).map(one => String((one as { title?: unknown } | null)?.title ?? '')))
      // A report sent in the same call stays a report of its own, also when the lesson is refused.
      if (input.kind !== undefined && post.text.trim() !== '') {
        const report = { ...post }
        await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts, report]) }))
        post.id += '-lesson'
        if (typeof lesson === 'string') said.push('The report is kept, the lesson is not.')
      } else if (post.text.trim() !== '' && !input.request) said.push('Its text is not on the page: beside a lesson, only a call with kind "report" posts one.')
      if (typeof lesson === 'string') {
        // What else this call changed is on the page now, not with the next update.
        await publish($)
        return { result: [...said, lesson].join(' ') }
      }
      Object.assign(post, { role: 'coordinator', kind: 'decision', text: `A lesson worth remembering: ${lesson.title}`, options: LESSON_CHOICES, advice: '', reason: '', context: [lesson.wrong || lesson.worked, `Next time: ${lesson.change}`].filter(Boolean).join(' '), detail: '', source: '', lesson })
    }
    // A call that only answers a decision may come without words of its own.
    if (post.text.trim() !== '') {
      const chat = chatName(await $.session.id())
      if (post.kind === 'decision') post.chat = chat
      await changeMine($, was => ({ ...was, posts: keepPosts([...was.posts, post]) }))
      if (post.kind === 'decision') {
        // A lesson is not this turn's question: one asked at its end still has to come on the page.
        if (!post.lesson) askedNow = post.id
        // No work waits for a lesson: her answer to it lets nothing go on.
        if (!input.request && !post.lesson) await changeRequests($, was => attach(was.requests ?? [], chat, atWork, post.id))
      }
      const away = await otherWork($, true)
      if (away !== '') said.push(`Kept with ${workOn}, so she does not see it on the page now${post.kind === 'decision' ? `: ask her in the chat too. This decision's id is ${post.id}` : ''}. ${away}`)
      else said.push(post.kind === 'decision' ? `Shown in the Tiny PM panel. This decision's id is ${post.id}. ${await pointToPage($, 'decision')}`.trim() : 'Shown in the Tiny PM panel.')
    }

    await publish($)

    // Good news makes older cards untrue. Only the chat knows which: it is shown them while it still thinks about them.
    const left = outcomeOf({ goals: own.goals ?? [], posts: (await mine($)).posts.filter(one => !own.dismissed.includes(one.id) && !isElsewhere(one)) }).blocking.filter(one => one.id !== post.id && !one.lesson)
    if (post.kind === 'report' && post.text.trim() !== '' && left.length > 0) said.push(`Still under "Needs you": ${left.slice(-6).map(one => `${one.id} "${one.text}"`).join('; ')}. Is one of them settled or no longer true now? Close it with settles. If all still wait for her, do nothing.`)
    if (post.kind === 'report' && needsGoal(await mine($))) said.push(NO_GOAL)
    if (said.length > 0 && (await watchedProject($)) === '') said.unshift(NOT_YET)
    return { result: said.join(' ') || 'Nothing to show: the post had no text.' }
  })

  // The Coordinator hands in what a test found, or moves one finding on.
  on('tool.run', { tool: TEST_TOOL }, async ($, e) => {
    await catchUp($)
    const apartNow = checkOf(agentOf(e))
    // Which version was tried is known only for the project on show.
    // A check reports to the project it was asked in, whatever this chat works on or the page shows by now.
    const shownNow = (await read($, panel)).scan
    const isAway = apartNow !== undefined && apartNow.project !== shownNow?.project
    const shownScan = async () => (apartNow ? (isAway ? null : shownNow) : (await otherWork($, true)) === '' ? (await read($, panel)).scan : null)
    const memory = isAway ? await loadMemory($, apartNow.project) : null
    const held = memory ? { ...(await read($, panel)), tests: memory.tests ?? undefined, goals: memory.goals } : apartNow ? await read($, panel) : await mine($)
    const goal = goalNow(held) ?? held.goals?.find(one => one.isAgreed)
    const report = takeReport(held.tests, e as unknown as Record<string, unknown>, await shownScan(), undefined, (await read($, panel)).helpers.some(one => one.type === 'vibe-team:consultant' && one.isDone), goal)
    const { notes, isRun, isEmpty } = report
    let { tests } = report
    if (apartNow && !isEmpty) apartNow.hasRecorded = true
    if (isEmpty) return { result: 'Nothing was changed: send a run (target, testers, failures), or update with the id of a finding.' }
    // What each result is about is kept as it was when it was tried, so a later look can tell whether the result still counts.
    const tried = (tests.criteria ?? []).filter(one => one.result !== 'not-tested' && !held.tests?.criteria?.includes(one))
    const scan = tried.length > 0 ? await shownScan() : null
    const standing = scan ? await standingOf($, scan, { take: tried, place: (e as unknown as { place?: string }).place }) : null
    if (standing) tests = { ...tests, criteria: tests.criteria?.map(one => (tried.includes(one) && standing.marks[one.id] ? { ...one, mark: standing.marks[one.id] } : one)) }
    if (apartNow && isAway) {
      await $.store.set(bundleKey(apartNow.project), { ...(await loadMemory($, apartNow.project)), tests })
      return { result: [`Kept with ${apartNow.project}, where this check was asked for.`, ...notes].join(' ') }
    }
    const change = (was: PanelState): PanelState => ({ ...was, tests, ...(was.scan && standing ? { scan: { ...was.scan, evidence: { ...was.scan.evidence, ...standing.evidence } } } : {}) })
    await (apartNow ? update($, panel, change) : changeMine($, change))

    await publish($)

    const away = await otherWork($, true)
    const what = isRun ? `Test report: ${tests.testers.length} testers, ${tests.failures.length} findings, ${tests.traces.length} traces.` : 'Findings updated.'

    return { result: [away === '' ? 'Shown on the Tiny PM page.' : `${away} Kept with ${workOn}, not on the page now.`, what, ...notes].join(' ') }
  })

  // Something big she wants, or a change to it.
  on('tool.run', { tool: GOAL_TOOL }, async ($, e) => {
    if (checkOf(agentOf(e))) return { result: NO_POSTS }
    await catchUp($)
    if (hasLooks((await mine($)).goals)) await readLooks($)
    const state = await mine($)
    const input = e as unknown as Record<string, unknown>
    // With every goal reached, a later check is about the last one.
    const was = goalNow(state) ?? (input.verified !== undefined || input.update !== undefined ? (outcomeOf({ goals: state.goals ?? [] }).goal ?? undefined) : undefined)
    const moved = moveGoals(state.goals ?? [], input, was, state.goalCount)
    const { goal: written, why, from } = moved
    if (!moved.goals) return { result: why ?? 'Nothing changed.' }
    // What the code holds already when it is planned is not later called built by this goal.
    const isPlanned = input.structure !== undefined && written?.design !== undefined
    const isShown = (await otherWork($, true)) === '' && state.scan !== null
    const standing = isPlanned && isShown && state.scan ? await standingOf($, state.scan, { goals: moved.goals }) : null
    if (isPlanned && written?.design) written.design = noteBefore(written.design, isShown ? state.scan : null)
    // The parts of the call are kept also when the result does not count yet: they are true by themselves.
    const proof = input.verified !== undefined && written ? verify(written, input.verified, { sha: state.scan?.live?.sha ?? '', missingLook }) : {}
    const goal = proof.goal ?? written
    const goals = moved.goals.map(one => (one === written && goal ? goal : one))
    if (goal?.verified && proof.goal) provedAt = goal.verified.at
    laidOutParts = false
    if (goal) proposed = goal.isAgreed ? '' : goal.title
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
      const seen = standing && now.scan ? { ...now, scan: { ...now.scan, plannedThere: standing.there, plannedSince: standing.since } } : now
      return from || isNew ? withPlan({ ...seen, goals, goalCount, plan }, plan) : { ...seen, goals, goalCount }
    })
    await publish($)
    const before = state.goals?.find(one => one.id === goal?.id)
    const isFinished = goal !== undefined && !isOpen(goal) && (before === undefined || isOpen(before))
    const proven = proof.why ? ` ${proof.why}` : goal && proof.goal && isReached(goal) ? ` ${endWords(goal, await mine($))}` : ''
    const away = await otherWork($, true)
    if (goal && (await watchedProject($)) === '') return { result: `${NOT_YET} ${goalLine(goal)}` }
    return { result: !goal ? 'Taken off the page.' : away !== '' ? `Kept with ${workOn}. ${goalLine(goal)} ${away}` : goal.isAgreed ? `On the Tiny PM page. ${isFinished ? '' : `${await pointToPage($, 'goal')} `}${proven === '' || proof.why ? goalLine(goal) : ''}${proven}${isFinished ? ` ${LESSON_FROM_GOAL}` : ''}${isMoved ? ' The numbers of the parts changed: send your task list again with the new ones.' : ''}` : `On the Tiny PM page as an idea (${goal.id}). Start only when she says yes.` }
  })

  // A finished result she can look at. The tool keeps a copy; it has no way to say yes for her.
  on('tool.run', { tool: RESULT_TOOL }, async ($, e) => {
    await catchUp($)
    const own = await mine($)
    const project = own.scan?.project ?? nameOf(await watchedProject($))
    if (project === '') return { result: NOT_YET }
    const { handed, why } = handedFrom(e as unknown as Record<string, unknown>, goalNow(own), typedLately())
    if (!handed) return { result: `Not handed over: ${why}` }
    const chat = chatName(await $.session.id())
    const saved = await saveResult($, handed, { project, cwd: await $.session.cwd(), chat, link: await chatLink($) })
    if (!saved.ok) return { result: `Not handed over: ${saved.why}` }
    await catchUp($)
    if (saved.isRequired || hasLooks(own.goals)) await readLooks($)
    // The new version is what became of her request.
    await changeRequests($, was => (was.requests ?? []).map(one => (one.from === `review-${saved.id}` && one.state !== 'completed' ? { ...one, state: 'completed' as const, note: `Version ${saved.version} is ready for you to review.`, asks: '', endedAt: Date.now() } : one)))
    await publish($)
    return { result: `${handedWords(saved, handed)} ${await pointToPage($, 'result', `now/review/${saved.id}`)}`.trim() }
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

  // What a change would touch, drawn on her map. Kept with the project it is about, also when another one is on show by now.
  on('tool.run', { tool: IMPACT_TOOL }, async ($, e) => {
    await catchUp($)
    const input = e as unknown as Record<string, unknown>
    const state = await read($, panel)
    const shown = state.scan?.project ?? nameOf(await watchedProject($))
    const project = (typeof input.project === 'string' && input.project.trim()) || workOn || shown
    if (!PROJECT_NAME.test(project) || project.includes('..')) return { result: 'Nothing was shown: project is a folder name inside the projects folder.' }
    const isOnShow = project === shown
    const memory = isOnShow ? null : await loadMemory($, project)
    const held = (memory ?? state).preview ?? null
    const id = typeof input.id === 'string' ? input.id.trim() : ''
    const wish = wishFrom(input.wish)
    if (id !== '' && held?.id !== id) return { result: 'Nothing was shown: she has asked for something else since. Leave this one.' }
    if (id === '' && wish === '') return { result: 'Nothing was shown: give the id from the press, or wish with her words.' }
    const was = id !== '' && held ? held : newPreview(wish, Date.now(), isOnShow ? (state.scan?.live.sha ?? '') : '')
    const { preview, why } = estimate(was, input, isOnShow && state.scan?.structure ? state.scan.structure.parts : null)
    if (!preview) return { result: why ?? 'Nothing was shown.' }
    if (memory) await $.store.set(bundleKey(project), { ...memory, preview })
    else await update($, panel, (now): PanelState => ({ ...now, preview }))
    await publish($)
    return { result: memory ? `Kept with ${project}: the page shows ${shown} now, so she sees it when she goes back.` : 'On the Structure page, under "Preview change", marked as an estimate. Nothing was built.' }
  })

  // How something behaves today, as a simulation she can change. Kept with its project, like an estimate.
  on('tool.run', { tool: EXPLORE_TOOL }, async ($, e) => {
    await catchUp($)
    const input = e as unknown as Record<string, unknown>
    const state = await read($, panel)
    const shown = state.scan?.project ?? nameOf(await watchedProject($))
    const project = (typeof input.project === 'string' && input.project.trim()) || workOn || shown
    if (!PROJECT_NAME.test(project) || project.includes('..')) return { result: 'Nothing was shown: project is a folder name inside the projects folder.' }
    const memory = project === shown ? null : await loadMemory($, project)
    const held = (memory ?? state).explores ?? []
    const id = typeof input.id === 'string' ? input.id.trim() : ''
    const was = held.find(one => one.id === id)
    if (id !== '' && !was) return { result: 'Nothing was shown: this question is no longer on the page. Leave it.' }
    const parts = memory ? null : (state.scan?.structure?.parts ?? null)
    const part = was?.part ?? (typeof input.part === 'string' ? input.part.trim().toLowerCase() : '')
    if (part === '' || (parts && !parts.some(one => one.id === part))) return { result: `Nothing was shown: part is a component on her map: ${(parts ?? []).map(one => `${one.id} (${one.name})`).join(', ')}.` }
    const { scenario, why } = scenarioFrom(input)
    if (!scenario) return { result: `Nothing was shown: ${why}.` }
    const one: Explore = { ...(was ?? newExplore(part, scenario.question, Date.now(), memory ? '' : (state.scan?.live.sha ?? ''))), status: 'ready', scenario }
    if (memory) await $.store.set(bundleKey(project), { ...memory, explores: withExplore(held, one) })
    else await update($, panel, (now): PanelState => ({ ...now, explores: withExplore(now.explores ?? [], one) }))
    await publish($)
    return { result: memory ? `Kept with ${project}: the page shows ${shown} now, so she sees it when she goes back.` : 'On the Structure page, marked as a simulation. Nothing was changed.' }
  })

  // The owner asked in the chat for another project: the panel moves to it.
  on('tool.run', { tool: WATCH_TOOL }, async ($, e) => {
    const input = e as unknown as { project?: unknown }
    const answer = await switchProject($, input.project)
    // The chat says which project it is on. Its old list stays with the old one until it writes a new one.
    if (answer.isDone) {
      workOn = nameOf(await watchedProject($))
      await catchUp($)
      await publish($)
    }

    return { result: [answer.text, answer.isDone ? await decided($) : '', answer.isDone && needsGoal(await mine($)) ? NO_GOAL : ''].filter(line => line !== '').join('\n') }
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
          was.helpers.some(helper => !helper.isDone && !helper.isApart) ? was : withPlan(was, (was.plan ?? []).map(step => ({ ...step, status: 'completed' as const }))),
        )
      hasWrapped = true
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
      if (chatProject === '' && workOn !== '') await stayOn($, workOn)
      noteTurn()
      hasWrapped = false
      proposed = ''
      const begun = /\bRequest (h-\d{10,16})\b/.exec(e.text)?.[1]
      atWork = begun ?? (goesOn || ([...helperFor].find(([helper]) => e.text.includes(helper))?.[1] ?? ''))
      goesOn = ''
      if (begun) {
        const chat = chatName(await $.session.id())
        await changeRequests($, was => changeRequest(was.requests ?? [], begun, { state: 'started', startedAt: Date.now(), chat }))
      }
      const me = chatName(await $.session.id())
      const named = asksIn(String(e.text ?? ''))
      for (const id of named) sentAsks.add(id)
      // A turn that brings a helper's result goes on with the question that helper was started for.
      answering = [...new Set(named.length > 0 ? named : (await read($, panel)).helpers.filter(one => e.text.includes(one.id)).flatMap(one => one.forAsks ?? []))]
      await changeMine($, was => ({ ...was, isWorking: true, asks: startAsks(failAsks(was.asks ?? [], one => one.chat === me && !sentAsks.has(one.id), CLOSED), named, me) }))
      void publish($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && (await isAwake($))) {
      await catchUp($)
      endedAt = Date.now()
      await mirrorEnd($, e.answer)
      hasWrapped = false
      const id = askedNow
      askedNow = ''
      atWork = goesOn = ''
      answering = []
      // What it asked before still waits when she wrote about something else meanwhile.
      const waits = id !== '' ? id : ((await openAsk($))?.id ?? '')
      if (waits !== '') noteAsked(waits)
      laidOutParts = hasParts(e.answer) && !(await mine($)).goals?.some(isOpen)
      await changeMine($, was => ({
        ...was,
        isWorking: false,
        queued: [],
        posts: id === '' ? was.posts : was.posts.map(post => (post.id === id ? { ...post, full: e.answer.slice(0, 6000) } : post)),
      }))
      const chat = chatName(await $.session.id())
      await changeRequests($, was => settle(was, chat))
      // A Consultant still at work in the background brings its answer in a later turn.
      const reason = (e as unknown as { reason?: unknown }).reason
      await changeMine($, was => {
        const isAwaited = (reason === undefined || reason === 'answer') && was.helpers.some(helper => helper.type === 'vibe-team:consultant' && !helper.isDone)
        return isAwaited ? was : { ...was, asks: failAsks(was.asks ?? [], one => one.chat === chat && one.startedAt !== undefined, whyFailed(reason)) }
      })
      await publish($)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  // A commit, a push, a pull request: by the Coordinator or by a helper, the panel follows by itself.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const typed = String((e as unknown as { command?: unknown }).command ?? '')
    noteLogged(typed)
    const refused = checkOf(e.agentId) ? refuseCommand(typed) : ''
    if (refused !== '') return { deny: refused }
    const guard = await guardMerge($, typed, e.agentId ?? MAIN)
    if (guard.deny !== undefined) return { deny: guard.deny }
    const ran = await next(guard.command === undefined ? e : ({ ...e, command: guard.command } as typeof e))
    const result = guard.note === undefined ? ran : ({ ...ran, context: [...((ran as { context?: string[] }).context ?? []), guard.note] } as typeof ran)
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

  // Every tool, by the main agent or a helper: when it was last seen and what it did. Nothing is written here.
  on('tool.call', async ($, e, next) => {
    // Her answer to a review is hers: a chat or a helper that would give it another way is stopped, also when it is not connected.
    if (answersForOwner(e as unknown as Record<string, unknown>)) return { deny: NOT_YOURS }
    const barred = checkOf(e.agentId) ? refuseTool(String((e as unknown as { tool?: unknown }).tool ?? '')) : ''
    if (barred !== '') return { deny: barred }
    const began = Date.now()
    const result = await next(e)
    if (await isAwake($)) {
      const { tool, command } = e as unknown as { tool?: unknown; command?: unknown }
      if (tool === 'Bash' && typeof command === 'string' && result.deny === undefined) void seeFiles($, e.agentId ?? MAIN, command, began).catch(() => null)
      if (String((e as unknown as { tool?: unknown }).tool) === 'TaskStop' && result.deny === undefined && result.isError !== true) await sayStopped($, (e as unknown as { task_id?: unknown }).task_id)
      noteTool(e.agentId ?? MAIN, e as unknown as Record<string, unknown>, result)
      const publishes = noteProof(e as unknown as Record<string, unknown>, result)
      // A push publishes only what is published from GitHub.
      if (publishes && (publishes.how !== 'git push' || (await mine($)).scan?.where === 'live')) {
        await catchUp($)
        await changeMine($, was => (isWay(publishes, was.publishes) ? { ...was, publishes: { ...publishes, link: publishes.link || (was.publishes?.link ?? '') } } : was))
        void publish($)
        // What was checked is no longer what visitors see.
        const goal = (await mine($)).goals?.filter(isReached).at(-1)
        if (goal && !e.agentId) return { ...result, context: [...(result.context ?? []), checkAgain(goal, publishes.link)] }
      }
    } else {
      // Not connected, in a project the page follows: the page must know that what was checked is no longer what visitors see.
      const publishes = noteProof(e as unknown as Record<string, unknown>, result)
      const name = publishes && publishes.how !== 'git push' ? await folderOf($, memory => memory.goals.length > 0) : ''
      if (publishes && name !== '') {
        const memory = await loadMemory($, name)
        if (memory.goals.length > 0) {
          const link = publishes.link || (memory.publishes?.link ?? '')
          await $.store.set(publishedKey(name), { ...publishes, link })
          // The page shows this project: the chat joins it, or the page goes on showing what visitors no longer see.
          if (nameOf(await watchedProject($)) === name) {
            await wake($, false)
            return { ...result, context: [...(result.context ?? []), joined(memory.goals.filter(goal => goal.isAgreed).at(-1), link)] }
          }
        }
      }
    }

    return result
  }).catch(($, e, next) => next(e))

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
    next.called ? { deny: 'Tiny PM could not finish handing this work over. Look in the sidebar for the new chat before starting another.' } : next(e),
  )

  // Files being edited in the watched project: read it again once the editing pauses.
  for (const tool of ['Edit', 'Write'] as const) {
    on('tool.call', { tool }, async ($, e, next) => {
      const file = String((e as unknown as { file_path?: unknown }).file_path ?? '')
      if (!(await isAwake($))) return next(e)
      const apartNow = checkOf(e.agentId)
      if (apartNow) {
        const refused = refuseFile(new RegExp(`^(${await projectsAt($)})/`).test(file))
        return refused === '' ? next(e) : { deny: refused }
      }
      noteLogged(file)
      const input = e as unknown as { old_string?: unknown; new_string?: unknown; replace_all?: unknown }
      const lines = (text: unknown) => String(text ?? '').split('\n').length
      const isSmall = tool === 'Edit' && input.replace_all !== true && lines(input.old_string) <= SMALL_EDIT && lines(input.new_string) <= SMALL_EDIT
      const why = await whyWait($, file, e.agentId ?? 'main', isSmall)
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
    // One that a check started works for that check.
    const parent = (e as unknown as { parentAgentId?: string }).parentAgentId
    const lead = checkOf(parent)
    if (lead) checkChildren.set(id, lead)
    if (atWork !== '' && !parent) helperFor.set(id, atWork)
    const helper: Helper = { id, name: e.description, type: e.subagentType, prompt: e.prompt.slice(0, 4000), ...(answering.length === 0 ? {} : { forAsks: answering }), isDone: false, project: lead?.project ?? (workOn || nameOf(await watchedProject($))), since: Date.now(), ...(lead ? { isApart: true } : await partNow($)) }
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
      helpers: was.helpers.map(helper => (helper.id === e.agentId ? { ...helper, isDone: true, end: e.status, endedAt: Date.now(), result: e.text.slice(0, 4000), ...(e.status === 'stopped' && wasHalted(helper.id) ? { stoppedBy: 'main' as const } : {}) } : helper)),
    }))
    if (await endCheck($, e.agentId, e.status, e.text)) {
      await publish($)
      await next(e)
      return { consumed: 'The result is on the Tiny PM page.' }
    }
    const said = isCheckerReport(e) ? await keepVerdict($, e.text, e.agentId) : ''
    if (checksWaiting.length > 0) void startChecks($).catch(() => null)

    await publish($)

    const answer = await next(e)
    return said === '' || answer.consumed !== undefined ? answer : { ...answer, text: `${answer.text}\n\n${said}` }
  }).catch(($, e, next) => next(e))
}
