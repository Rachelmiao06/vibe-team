// The record of each agent: what it was asked, what it did, the files it left and what it reported. It outlives the run and the chat,
// so an agent that finished or was stopped can still be opened on the page. Only what was seen from outside is in it: never its reasoning.
import type { EngineInterface } from 'claude-code'
import type { AgentAct, AgentFile, AgentRecord } from '../types'

// $.store key: the agents of one project, the last one started first.
const recordsKey = (project: string) => `agents:${project}`
const MOST_AGENTS = 24
const MOST_ACTS = 20
const MOST_FILES = 40
const ASKED_MAX = 3000
const RESULT_MAX = 4000

type Log = { acts: AgentAct[]; files: AgentFile[] }
const logs = new Map<string, Log>()
const logOf = (agent: string) => {
  const held = logs.get(agent) ?? { acts: [], files: [] }
  logs.set(agent, held)
  return held
}

/** One thing it was seen doing. The same thing again is counted, not listed twice. */
export function noteAct(agent: string, what: string, at: number, isFailed: boolean) {
  const log = logOf(agent)
  const last = log.acts.at(-1)
  if (last?.what === what && (last.isFailed === true) === isFailed) log.acts[log.acts.length - 1] = { ...last, at, times: (last.times ?? 1) + 1 }
  else log.acts = [...log.acts, { at, what, ...(isFailed ? { isFailed: true } : {}) }].slice(-MOST_ACTS)
}

const SURE = { edit: 2, command: 1, during: 0 }
const joinFiles = (held: AgentFile[], more: AgentFile[]) => {
  const all = new Map(held.map(one => [one.path, one]))
  for (const one of more) {
    const was = all.get(one.path)
    all.delete(one.path)
    // What is known for certain is not taken back by a weaker sign, and keeps its own time: the later change can be another agent's.
    all.set(one.path, was && SURE[was.how] > SURE[one.how] ? was : one)
  }
  return [...all.values()].slice(-MOST_FILES)
}
export const noteFiles = (agent: string, files: AgentFile[]) => {
  const log = logOf(agent)
  log.files = joinFiles(log.files, files)
}
export const logged = (agent: string): Log => logs.get(agent) ?? { acts: [], files: [] }

// The project the main agent's log is about.
let logFor = ''
/** The main agent's log for this project. On another project it starts over: what it did for the first is not work on the second. */
export function loggedFor(agent: string, project: string): Log {
  if (logFor !== '' && logFor !== project) logs.delete(agent)
  logFor = project
  return logged(agent)
}
/** Without the files of other projects: they are not part of what was made here. `projects` is the pattern of the projects folder. */
export const ofProject = (files: AgentFile[], projects: string, project: string) =>
  files.filter(one => [project, undefined].includes(new RegExp(`^${projects}/([^/]+)/`).exec(one.path)?.[1]))

// Commands that only look: after these nothing can have changed, so the project is not searched.
const LOOKS = /^(?:cd|ls|cat|head|tail|grep|rg|find|wc|pwd|echo|which|stat|file|diff|ps|date|sleep|true|jq|git\s+(?:-C\s+\S+\s+)?(?:status|log|diff|show|branch|fetch|rev-parse|ls-files|ls-tree|remote)|gh\s+(?:pr|issue|run|api)\s*(?:view|list|checks|diff|status)?)\b/
/** Whether a command could have written a file. */
export const canWrite = (command: string) =>
  />(?!\s*(?:\/dev\/null|&))/.test(command.replace(/\d?>\s*(?:\/dev\/null|&\d)/g, '')) || /-exec|-delete|--output|\s-o\s/.test(command) || command.split(/&&|\|\||[;|\n]/).some(part => part.trim() !== '' && !LOOKS.test(part.trim()))

// Where a path ends in a command.
const NOT_PATH = '\\s\'"`;|&()<>'
/** The project folders a command works in, by its words: a copy of a project (worktree) counts as a folder of its own.
 *  `projects` is the pattern of the projects folder, as projectsAt gives it. */
export function foldersIn(command: string, projects: string, cwd: string) {
  const root = projects.replace(/^\.\*/, `[^${NOT_PATH}]*`)
  const folder = `${root}/[^/${NOT_PATH}]+(?:/\\.claude/worktrees/[^/${NOT_PATH}]+)?`
  const at = new RegExp(`^${folder}`).exec(cwd)?.[0]
  return [...new Set([...(at ? [at] : []), ...(command.match(new RegExp(folder, 'g')) ?? [])])].slice(0, 4)
}

// The places in a command where the name of a file means that it is written: after > or -o, by tee, touch or sed -i, as the last word of cp or mv, or opened to write in a script.
const END = `(?=$|[\\s'"\`;|&)])`
function writes(command: string, name: string) {
  const file = `['"]?(?:[^\\s'"\`;|&()<>]*/)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
  return [
    `(?:>|\\s-o|--(?:output|out|screenshot)[= ])\\s*${file}${END}`,
    `\\b(?:tee|touch|sed\\s+-i)\\b[^;|&\\n]*\\s${file}${END}`,
    `\\b(?:cp|mv|ln)\\s[^;|&\\n]*\\s${file}['"]?\\s*(?=$|[;|&\\n)])`,
    `\\bopen\\(\\s*[rf]?${file}['"]\\s*,\\s*['"][wax]`,
    `\\bwriteFile(?:Sync)?\\(\\s*${file}${END}`,
  ].some(at => new RegExp(at).test(command))
}
/** Files that changed while a command ran. One it writes by its own words is its own. Of any other, also one it only reads, another agent can be the author. */
export function filesBy(command: string, found: string[], at: number): AgentFile[] {
  return found.map(path => ({ path, at, how: writes(command, path.split('/').pop() ?? path) ? 'command' : 'during' }) as const)
}

const cutTo = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)

/** A new record over the old one. What only the old one holds stays: a chat that was started again remembers less than what was saved. */
export function mergeRecord(was: AgentRecord | undefined, now: AgentRecord): AgentRecord {
  const seen = new Map((was?.acts ?? []).map(one => [one.at, one]))
  for (const one of now.acts) {
    // The same thing done again moved on in time: it takes the place of the shorter count.
    const old = [...seen.values()].at(-1)
    if (old && old.what === one.what && old.at < one.at && (one.times ?? 1) > (old.times ?? 1)) seen.delete(old.at)
    seen.set(one.at, one)
  }
  return {
    ...was, ...now,
    prompt: cutTo(now.prompt || (was?.prompt ?? ''), ASKED_MAX),
    ...(now.result ?? was?.result ? { result: cutTo(now.result ?? was?.result ?? '', RESULT_MAX) } : {}),
    since: Math.min(was?.since ?? now.since, now.since),
    acts: [...seen.values()].sort((one, other) => one.at - other.at).slice(-MOST_ACTS),
    files: joinFiles(was?.files ?? [], now.files),
  }
}

export async function recordsIn($: EngineInterface, project: string): Promise<AgentRecord[]> {
  const held = await $.store.get(recordsKey(project)).catch(() => null)
  return Array.isArray(held) ? (held as AgentRecord[]) : []
}

// What was written last, so an agent that did nothing new costs nothing.
const written = new Map<string, string>()

/** Saves the agents of this chat with the project each works for. Two chats can write at once: the later one reads again. */
export async function keepRecords($: EngineInterface, records: AgentRecord[]) {
  const news = records.filter(one => written.get(`${one.project} ${one.id}`) !== JSON.stringify(one))
  for (const project of new Set(news.map(one => one.project))) {
    if (project === '') continue
    const mine = news.filter(one => one.project === project)
    for (let turn = 0; turn < 5; turn += 1) {
      const held = await $.store.get(recordsKey(project), { isVersioned: true })
      const all = Array.isArray(held.value) ? (held.value as AgentRecord[]) : []
      const next = [...mine.map(one => mergeRecord(all.find(old => old.id === one.id), one)), ...all.filter(old => !mine.some(one => one.id === old.id))]
      // One still at work is never the one that is dropped.
      const kept = next.sort((one, other) => Number(one.end !== undefined) - Number(other.end !== undefined) || other.since - one.since).slice(0, MOST_AGENTS)
      if (!(await $.store.set(recordsKey(project), kept, { ifVersion: held.version })).isSet) continue
      mine.forEach(one => written.set(`${project} ${one.id}`, JSON.stringify(one)))
      break
    }
  }
}

// The app's own name for this chat. Its link opens the chat in Claude on this Mac; without one the page says how to find it.
let link: Promise<string> | null = null
export function chatLink($: EngineInterface) {
  link ??= $.process.run(['printenv', 'CLAUDE_CODE_HOST_SESSION_ID'], { timeoutMs: 3000 }).then(ran => linkOf(ran.stdout), () => '')
  return link
}
export const linkOf = (id: string) => (/^local_[0-9a-f-]{36}$/.test(id.trim()) ? `claude://claude.ai/epitaxy/${id.trim()}` : '')
