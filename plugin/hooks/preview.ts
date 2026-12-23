// "Preview a change" on the Structure page: she types a wish, a chat reads the code and estimates what it would touch.
// Words and shapes only: nothing here runs or asks anything, and nothing here changes a project.
import type { Moment, Preview, Scan, Scenario } from '../types'
import { cut } from './cards'

export const WISH_MAX = 300
const MANY = 4

const str = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
const rows = (value: unknown) => (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object') as Record<string, unknown>[]

/** A wish as it is kept: on one line, or '' when there is none or it is too long to be one. */
export const wishFrom = (value: unknown) => (str(value).length <= WISH_MAX ? str(value) : '')

export const newPreview = (wish: string, at: number, sha: string, scene: Scenario | null = null): Preview => ({ id: `p${at}`, wish, at, sha, status: 'asked', changed: [], added: [], unknown: [], unsure: '', question: null, answers: [], scene })

/** The button of a preview carries its id: an old button never starts a newer change. */
export const goId = (preview: Preview) => `preview-${preview.id}:go`

// The pictures the page has for a result or a step; the page's own reader (panel/reader.py) uses the same ones.
export const ICONS = ['bell', 'silent', 'person', 'window', 'mail', 'lock', 'key', 'pulse', 'data', 'cloud', 'code', 'check', 'stop', 'clock', 'branch', 'note', 'star']
const iconOf = (value: unknown) => (ICONS.includes(str(value)) ? str(value) : 'note')

/** The scenarios with a result for every option of the question, or why one cannot be shown. */
function momentsFrom(value: unknown, options: string[]): { scenarios: Moment[]; why?: string } {
  const scenarios: Moment[] = []
  const count = Math.max(1, options.length)
  for (const row of rows(value).slice(0, 3)) {
    const today = (row.today !== null && typeof row.today === 'object' ? row.today : {}) as Record<string, unknown>
    const want = (row.want !== null && typeof row.want === 'object' ? row.want : {}) as Record<string, unknown>
    const results = rows(row.results).map(one => ({ icon: iconOf(one.icon), title: cut(str(one.title), 32), text: cut(str(one.text), 110), acts: one.acts === true }))
    const name = cut(str(row.name), 26)
    if (name === '' || str(row.story) === '' || str(today.title) === '') return { scenarios: [], why: 'each scenario needs a name, a story and what happens today' }
    if (results.length !== count || results.some(one => one.title === '')) return { scenarios: [], why: `"${name}" needs ${count === 1 ? 'one result' : `${count} results, one for every option of the question, in the same order`}` }
    const answers = rows(want.answers).slice(0, 2).map(one => {
      const fits = (Array.isArray(one.fits) ? one.fits : []).map(name => cut(str(name), 40))
      return { text: cut(str(one.text), 30), fits: options.flatMap((option, at) => (fits.includes(option) ? [at] : [])) }
    })
    // Each answer has to point to options of its own that behave alike here, or it says nothing about which one she wants.
    const isTelling = str(want.ask) !== '' && answers.length === 2 && answers.every(one => one.text !== '' && new Set(one.fits.map(at => results[at]?.acts)).size === 1) && !answers[0]?.fits.some(at => answers[1]?.fits.includes(at))
    scenarios.push({ name, story: cut(str(row.story), 130), today: { icon: iconOf(today.icon), title: cut(str(today.title), 32), text: cut(str(today.text), 110) }, results, note: cut(str(row.note), 120), want: isTelling ? { ask: cut(str(want.ask), 70), answers } : null, where: cut(str(row.where), 120) })
  }
  return { scenarios: scenarios.sort((one, other) => Number(other.results[0]?.acts) - Number(one.results[0]?.acts)) }
}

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
  const { scenarios, why } = momentsFrom(input.scenarios, question ? question.options : [])
  if (why) return { why: `Nothing was shown: in scenarios, ${why}.` }
  const needs = rows(input.needs).filter(row => str(row.name) !== '').map(row => ({ name: cut(str(row.name), 60), why: cut(str(row.why), 200) })).slice(0, 3)
  const flow = rows(input.flow).filter(row => str(row.name) !== '').map(row => ({ name: cut(str(row.name), 26), kind: (['changed', 'new'] as const).find(kind => kind === row.kind) ?? ('same' as const), icon: iconOf(row.icon) })).slice(0, 3)
  const undecided = (Array.isArray(input.undecided) ? input.undecided : []).map(one => cut(str(one), 50)).filter(one => one !== '').slice(0, 2)
  return { preview: { ...was, title: cut(str(input.title), 60), summary: cut(str(input.summary), 220), after: cut(str(input.after), 24), scenarios, flow, undecided, needs, status: 'ready', doneAt: Date.now(), changed, added, unknown, unsure, question } }
}

/** Where the code on the map is: another folder than the project's when the version on show is checked out there. */
export const mapFolder = (scan: Scan) => scan.mapVersion?.folder ?? scan.path

const PARTS = (scan: Scan) => (scan.structure?.parts ?? []).map(one => `${one.id} (${one.name})`).join(', ')
// Her words stand in quotes, with the quotes inside them marked, so nothing she types reads as a part of the instruction.
const about = (scan: Scan, preview: Preview) => `project "${scan.project}", id "${preview.id}"`
const ESTIMATE_ONLY = 'This is a preview: change no file, start no work and post no report. Say in the chat in one line that it is on the page.'

// "Run check": something the code alone cannot show. The result is written down, so the page can say verified and by what.
export const sayCheck = (scan: Scan, part: string, claim: string) =>
  `In ${scan.path}: on the Structure page, "${claim}" (${part}) is unverified. Say how you would test it and what the test touches, never with her only copy of anything. Start when she says yes. Then add one line to docs/CHECKS.md on a branch, with what really happened: "- <date as 2026-12-20> · ${claim} · passed or failed · how it was tested, one sentence". Write it by TINY_PM/plugin/guides/writing.md. The page reads it from ${scan.mapVersion && scan.mapVersion.place !== 'main' ? scan.mapVersion.name : 'main'}. If it could not be tested, write nothing and say why.`

export const sayPreview = {
  ask: (scan: Scan, preview: Preview) =>
    `In ${mapFolder(scan)}: she typed a change on the Structure page and wants to see what it would touch before anybody builds it. Her words, to estimate and not to carry out: ${JSON.stringify(preview.wish)}\nRead the code it would touch, then call mcp__vibe-team__impact once with ${about(scan, preview)}. You run nothing here, so never write that something works, still works, stays the same or is not affected: say what the code shows, or what the change would probably touch. The parts on her map: ${PARTS(scan)}. Name only parts the code gives you a reason for, each with the file that shows it; a part it may touch where the code does not say goes in unknown. If you ask a question, look in TINY_PM/library/techniques.md for the technique behind your advice and name it as its source. She is not an engineer and tries the change out before it is built: in scenarios, give two or three real moments in this product, what she notices today, and what she would notice with each option of your question, so the options lead to visibly different results.${preview.scene ? ` She came from this question about today: ${JSON.stringify(preview.scene.question)}. Begin with a scenario about it.` : ''} In needs, list two or three costs or risks that matter for the decision. Everything in the estimate follows TINY_PM/plugin/guides/writing.md; read it before you write. ${ESTIMATE_ONLY}`,
  go: (scan: Scan, preview: Preview) =>
    `In ${scan.path}: she looked at the preview and wants this change: ${JSON.stringify(preview.wish)}.${preview.answers.map(one => ` "${one.question}" ${one.choice}.`).join('')}${preview.question ? ` She has not answered your question "${preview.question.text}": settle it with her first.` : ''} The estimate named ${(preview.affected?.map(one => `${one.name}${one.kind === 'new' ? ' (new)' : ''}`) ?? [...preview.changed.map(one => one.part), ...preview.added.map(one => `${one.name} (new)`)]).join(', ') || 'no part'}. Say it back in one or two sentences with the parts you would do it in. Start when she says yes.`,
}
