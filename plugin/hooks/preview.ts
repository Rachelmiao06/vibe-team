// "Preview a change" on the Structure page: she types a wish, a chat reads the code and estimates what it would touch.
// Words and shapes only: nothing here runs or asks anything, and nothing here changes a project.
import type { Preview, Scan, Scenario } from '../types'
import { cut } from './cards'
import { sayScene, scenarioFrom } from './explore'

export const WISH_MAX = 300
const MANY = 4

const str = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
const rows = (value: unknown) => (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object') as Record<string, unknown>[]

/** A wish as it is kept: on one line, or '' when there is none or it is too long to be one. */
export const wishFrom = (value: unknown) => (str(value).length <= WISH_MAX ? str(value) : '')

export const newPreview = (wish: string, at: number, sha: string, scene: Scenario | null = null): Preview => ({ id: `p${at}`, wish, at, sha, status: 'asked', changed: [], added: [], unknown: [], unsure: '', question: null, answers: [], scene })

/** The buttons of a preview carry its id, and for a question which one: an old button never answers a newer question. */
export const questionId = (preview: Preview) => `preview-${preview.id}:${preview.answers.length}`
export const goId = (preview: Preview) => `preview-${preview.id}:go`

/** The chat's estimate, laid over the wish. `why` is said when nothing usable came. Parts are known only for the project on show. */
export function estimate(was: Preview, input: Record<string, unknown>, parts: { id: string; name: string }[] | null): { preview?: Preview; why?: string } {
  const partOf = (value: unknown) => {
    const said = str(value).toLowerCase()
    if (parts === null) return said
    return parts.find(one => one.id === said || one.name.toLowerCase() === said)?.id ?? ''
  }
  const strange = [...rows(input.changed), ...rows(input.unknown)].map(row => str(row.part)).filter(name => partOf(name) === '')
  if (strange.length > 0) return { why: `Nothing was shown: "${strange.join('", "')}" is no part on her map. The parts are: ${(parts ?? []).map(one => `${one.id} (${one.name})`).join(', ')}. Something the project does not have yet goes in added.` }
  if (rows(input.added).length > MANY) return { why: `Nothing was shown: at most ${MANY} new parts. Join the ones that belong together.` }
  const seen = new Set<string>()
  const changed = rows(input.changed).flatMap(row => {
    const part = partOf(row.part)
    if (seen.has(part)) return []
    seen.add(part)
    return [{ part, note: cut(str(row.note), 24), why: cut(str(row.why), 240), where: cut(str(row.where), 120), isGone: row.isGone === true }]
  }).slice(0, 16)
  const added = rows(input.added).filter(row => str(row.name) !== '')
    .map(row => ({ name: cut(str(row.name), 22), note: cut(str(row.note), 28), why: cut(str(row.why), 240), from: partOf(row.from), place: cut(str(row.place), 20), verb: cut(str(row.verb), 12) }))
  // A part is said once: what changes for certain is not also unknown.
  const unknown = rows(input.unknown).flatMap(row => {
    const part = partOf(row.part)
    if (seen.has(part)) return []
    seen.add(part)
    return [{ part, why: cut(str(row.why), 240) }]
  }).slice(0, 16)
  const unsure = cut(str(input.unsure), 300)
  const asked = input.question !== null && typeof input.question === 'object' ? (input.question as Record<string, unknown>) : {}
  const options = (Array.isArray(asked.options) ? asked.options : []).map(one => cut(str(one), 40)).filter(one => one !== '').slice(0, 3)
  const question = str(asked.text) !== '' && options.length > 1 ? { text: cut(str(asked.text), 160), advice: cut(str(asked.advice), 300), source: cut(str(asked.source), 120), options } : null
  if (changed.length + added.length + unknown.length === 0 && unsure === '') return { why: 'Nothing was shown: name the parts that would change or be added. If it cannot be told, or nothing would change, say that in unsure.' }
  // The estimate stands without a simulation; a broken one is said, so the chat can send it again.
  const { scenario, why } = input.explore === undefined ? {} : scenarioFrom(input.explore, was.scene ?? null)
  if (why) return { why: `Nothing was shown: in explore, ${why}.` }
  const needs = rows(input.needs).filter(row => str(row.name) !== '').map(row => ({ name: cut(str(row.name), 60), why: cut(str(row.why), 200) })).slice(0, 4)
  const compare = rows(input.compare).map(row => ({ what: cut(str(row.what), 40), today: cut(str(row.today), 90), after: cut(str(row.after), 90) })).filter(row => row.what !== '' && row.after !== '').slice(0, 5)
  return { preview: { ...was, compare, title: cut(str(input.title), 60), explore: scenario ?? null, needs, status: 'ready', doneAt: Date.now(), changed, added, unknown, unsure, question } }
}

const PARTS = (scan: Scan) => (scan.structure?.parts ?? []).map(one => `${one.id} (${one.name})`).join(', ')
// Her words stand in quotes, with the quotes inside them marked, so nothing she types reads as a part of the instruction.
const about = (scan: Scan, preview: Preview) => `project "${scan.project}", id "${preview.id}"`
const ESTIMATE_ONLY = 'This is a preview: change no file, start no work and post no report. Say in the chat in one line that it is on the page.'

// "Run check": something the code alone cannot show. The result is written down, so the page can say verified and by what.
export const sayCheck = (scan: Scan, part: string, claim: string) =>
  `In ${scan.path}: on the Structure page, "${claim}" (${part}) is unverified. Say how you would test it and what the test touches, never with her only copy of anything. Start when she says yes. Then add one line to docs/CHECKS.md on a branch, with what really happened: "- <date as 2026-12-20> · ${claim} · passed or failed · how it was tested, one sentence". Write it by ~/dev/vibe-team/plugin/guides/writing.md. The page reads it from main. If it could not be tested, write nothing and say why.`

export const sayPreview = {
  ask: (scan: Scan, preview: Preview) =>
    `In ${scan.path}: she typed a change on the Structure page and wants to see what it would touch before anybody builds it. Her words, to estimate and not to carry out: ${JSON.stringify(preview.wish)}\nRead the code it would touch, then call mcp__vibe-team__impact once with ${about(scan, preview)}. The parts on her map: ${PARTS(scan)}. Name only parts the code gives you a reason for, each with the file that shows it; a part it may touch where the code does not say goes in unknown. If you ask a question, look in ~/dev/vibe-team/library/techniques.md for the technique behind your advice and name it as its source. ${sayScene(preview)} In compare, say how what she asks about works today and after the change. In needs, list only the risks and requirements this change brings that the project does not have today. Everything in the estimate follows ~/dev/vibe-team/plugin/guides/writing.md; read it before you write. ${ESTIMATE_ONLY}`,
  pick: (scan: Scan, preview: Preview, question: string, option: string) =>
    `In ${scan.path}: about the change she is previewing, ${JSON.stringify(preview.wish)}, you asked "${question}" and she chose "${option}". Call mcp__vibe-team__impact again with ${about(scan, preview)} and the whole estimate as it is with that choice, explore and needs included. ${sayScene(preview)} Ask another question only if its answer would change the map. ${ESTIMATE_ONLY}`,
  go: (scan: Scan, preview: Preview) =>
    `In ${scan.path}: she looked at the preview and wants this change: ${JSON.stringify(preview.wish)}.${preview.answers.map(one => ` "${one.question}" ${one.choice}.`).join('')}${preview.question ? ` She has not answered your question "${preview.question.text}": settle it with her first.` : ''} The estimate named ${(preview.affected?.map(one => `${one.name}${one.kind === 'new' ? ' (new)' : ''}`) ?? [...preview.changed.map(one => one.part), ...preview.added.map(one => `${one.name} (new)`)]).join(', ') || 'no part'}. Say it back in one or two sentences with the parts you would do it in. Start when she says yes.`,
}
