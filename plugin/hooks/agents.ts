// What each agent of this chat was last seen doing. Only what really happened: a tool it used, an edit or merge that was refused,
// a command that failed again. Kept in memory and told with the chat's other work, so it costs no writing of its own.
import { noteAct, noteFiles } from './record'
import type { AgentFacts, Ask, Helper } from '../types'

export const MAIN = 'main'
// The same command, failed this many times with no success in between, is the sign for "stuck".
const STUCK_AT = 3
const MOST_FILES = 12

type Held = AgentFacts & { failed?: { command: string; what: string; times: number } | undefined }
const seen = new Map<string, Held>()

const of = (agent: string) => {
  const held = seen.get(agent) ?? { since: Date.now() }
  seen.set(agent, held)
  return held
}
const line = (text: unknown, max: number) => {
  const one = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one
}
// The file as she would find it in the project, whichever copy of the project it was changed in.
let projects = '.*/dev'
/** Where the projects are, as a pattern for the start of a path. */
export const inProjects = (root: string) => { projects = root }
const inProject = (path: string) => new RegExp(`^${projects}/[^/]+/(?:\\.claude/worktrees/[^/]+/)?(.+)$`).exec(path)?.[1] ?? path.split('/').pop() ?? ''

function words(tool: string, input: Record<string, unknown>) {
  const file = typeof input.file_path === 'string' ? inProject(input.file_path) : ''
  if (tool === 'Edit' || tool === 'Write') return `Changed ${file}`
  if (tool === 'Read') return `Read ${file}`
  if (tool === 'Grep' || tool === 'Glob') return 'Searched the project'
  if (tool === 'Bash') return line(input.description, 90) || 'Ran a command'
  if (tool === 'WebSearch' || tool === 'WebFetch') return 'Looked something up on the web'
  if (tool === 'Agent' || tool === 'Task') return 'Started a helper'
  if (/browser|chrome/i.test(tool)) return 'Used the browser'
  if (tool.endsWith('__update_plan')) return 'Updated its task list'
  return 'Used a tool'
}

/** A tool was used. One that was refused is no work done. */
export function noteTool(agent: string, input: Record<string, unknown>, result: { deny?: string | undefined; isError?: boolean | undefined }) {
  if (result.deny !== undefined) return
  const tool = String(input.tool ?? '')
  const held = of(agent)
  held.at = Date.now()
  held.last = words(tool, input)
  noteAct(agent, held.last, held.at, result.isError === true)
  // It went on with something else, so it is not waiting any more.
  delete held.waits
  if ((tool === 'Edit' || tool === 'Write') && result.isError !== true && typeof input.file_path === 'string') {
    const file = inProject(input.file_path)
    held.files = [...(held.files ?? []).filter(one => one !== file), file].slice(-MOST_FILES)
    if (input.file_path.startsWith('/')) noteFiles(agent, [{ path: input.file_path, at: held.at, how: 'edit' }])
  }
  if (tool !== 'Bash') return
  const command = line(input.command, 2000)
  if (result.isError !== true) {
    if (held.failed?.command === command) delete held.failed
  } else held.failed = { command, what: line(input.description, 90) || line(command, 90), times: held.failed?.command === command ? held.failed.times + 1 : 1 }
}

// The helpers the main agent stopped itself, by id: a run that ends that way did not fail.
const halted = new Set<string>()
export const noteStop = (helper: unknown) => { if (typeof helper === 'string' && helper !== '') halted.add(helper) }
export const wasHalted = (helper: string) => halted.has(helper)

/** An edit or a merge was refused: this is what it waits for, in her words, until it does something else. */
export const noteWait = (agent: string, why: string) => {
  of(agent).waits = why
}

/** A new turn is new work: what the last one did is no longer what is going on. */
export const noteTurn = () => {
  seen.set(MAIN, { since: Date.now(), at: Date.now() })
}

/** The question this turn ended with, by post id. */
export const noteAsked = (post: string) => {
  of(MAIN).asked = post
}

export function factsOf(agent: string): AgentFacts {
  const { failed, ...facts } = seen.get(agent) ?? {}
  return { ...facts, ...(failed && failed.times >= STUCK_AT ? { stuck: { what: failed.what, times: failed.times } } : {}) }
}

const hasReported = (kind: 'consultant' | 'checker', one: Helper) => one.type === `vibe-team:${kind}` && one.isDone && one.end === 'completed'
/** The run of a helper of this kind that really gave its answer in this chat, or ''. Advice carries the name only with it. */
export const reportOf = (kind: 'consultant' | 'checker', helpers: Helper[]) => helpers.findLast(one => hasReported(kind, one))?.id ?? ''

/** Whose answer to a question from the page this is. The Consultant's only after a run started for that question alone: one for another question can end after this one was asked.
 *  After a run in a turn about several questions nobody can tell. A run counts for one answer: what the main agent adds to it later is its own. */
export function authorOf(ask: Ask, helpers: Helper[]): { by: 'consultant' | 'coordinator'; isUnsure: boolean } {
  const since = ask.answer && ask.by === 'consultant' ? (ask.answeredAt ?? 0) + 1 : ask.at
  const runs = helpers.filter(one => hasReported('consultant', one) && (one.endedAt ?? 0) >= since && one.forAsks?.includes(ask.id))
  const by = runs.some(one => one.forAsks?.length === 1) ? 'consultant' : 'coordinator'
  return { by, isUnsure: by === 'coordinator' && runs.length > 0 }
}
