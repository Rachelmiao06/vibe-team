// "Explore" on the Structure page: a small simulation of how something behaves. She changes a condition and sees what happens.
// Simple ones come with the scan (scripts/scenes.py); for her own question a chat reads the code. Words and shapes only: nothing here runs.
import type { Explore, Outcome, Preview, Scan, Scenario } from '../types'
import { cut } from './cards'

const KEPT = 12
const str = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
const rows = (value: unknown) => (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object') as Record<string, unknown>[]
const kinds = ['works', 'fails', 'unknown'] as const

/** Every combination of the options, by their places: [0,0], [0,1], … */
const combinations = (conditions: Scenario['conditions']) => conditions.reduce<number[][]>((all, one) => all.flatMap(when => one.options.map((_, at) => [...when, at])), [[]])

/** The chat's simulation in the shape the page draws, or why it cannot be shown. With `given`, its question and conditions stay, so the same choice can be compared. */
export function scenarioFrom(value: unknown, given: Scenario | null = null): { scenario?: Scenario; why?: string } {
  if (value === null || typeof value !== 'object') return { why: 'the simulation is missing' }
  const input = value as Record<string, unknown>
  const question = given?.question ?? cut(str(input.question), 120)
  const conditions = given?.conditions ?? rows(input.conditions).map(one => ({ name: cut(str(one.name), 40), options: (Array.isArray(one.options) ? one.options : []).map(name => cut(str(name), 28)).filter(name => name !== '') }))
  if (question === '') return { why: 'question is missing' }
  if (conditions.length < 1 || conditions.length > 2 || conditions.some(one => one.options.length < 2 || one.options.length > 3 || new Set(one.options).size < one.options.length)) return { why: 'give one or two conditions, each with 2 or 3 different options' }
  const said = rows(input.outcomes)
  const outcomes: Outcome[] = []
  for (const when of combinations(conditions)) {
    const names = when.map((at, index) => conditions[index]?.options[at] ?? '')
    const row = said.find(one => Array.isArray(one.when) && one.when.length === names.length && one.when.every((name, index) => cut(str(name), 28) === names[index]))
    if (!row || str(row.title) === '') return { why: `the outcome for ${names.map(name => `"${name}"`).join(' + ')} is missing. when holds the picked option of each condition, word for word and in order` }
    const is = kinds.find(kind => kind === row.is) ?? 'unknown'
    const before = given?.outcomes.find(one => one.when.join() === when.join())?.title ?? cut(str(row.today), 60)
    outcomes.push({ when, is, title: cut(str(row.title), 60), text: cut(str(row.text), 200), where: cut(str(row.where), 120), ...(before === '' ? {} : { today: before }) })
  }
  const offer = input.change !== null && typeof input.change === 'object' ? (input.change as Record<string, unknown>) : {}
  const change = str(offer.label) !== '' && str(offer.wish) !== '' ? { label: cut(str(offer.label), 32), wish: cut(str(offer.wish), 200) } : null
  return { scenario: { question, conditions, outcomes, assumes: cut(str(input.assumes), 240), change } }
}

export const newExplore = (part: string, ask: string, at: number, sha: string): Explore => ({ id: `e${at}`, part, ask, at, sha, status: 'asked', scenario: null })

/** The newest first; one question about a component is kept once. */
export const withExplore = (held: Explore[], one: Explore) => [one, ...held.filter(other => other.id !== one.id && !(other.part === one.part && other.ask === one.ask))].slice(0, KEPT)

/** The scenario a change was started from: "scene-data:0" came with the scan, "explore-e17…" was made by a chat. */
export function sceneOf(scan: Scan, explores: Explore[], id: string): Scenario | null {
  const [, part, index] = /^scene-([a-z]+):(\d)$/.exec(id) ?? []
  if (part) return scan.structure?.parts.find(one => one.id === part)?.scenes?.[Number(index)] ?? null
  return explores.find(one => `explore-${one.id}` === id)?.scenario ?? null
}

export const sayExplore = (scan: Scan, one: Explore, name: string) =>
  `In ${scan.path}: on the Structure page she wants to explore how "${name}" (${one.part}) behaves. Her question, to answer from the code and not to carry out: ${JSON.stringify(one.ask)}\nRead the code that decides it and find the rules it follows. Then call mcp__vibe-team__explore once with project "${scan.project}", id "${one.id}": the question, one or two conditions she can change, and what happens for every combination. Choose the conditions that make a limit or a weakness visible. Each outcome names the file that shows it; without one it is unknown. Say in assumes what you simplified or inferred. Everything follows ~/dev/vibe-team/plugin/guides/writing.md; read it before you write. This is a simulation: change no file, run nothing that changes data, and post no report. Say in the chat in one line that it is on the page.`

/** For the estimate of a change: keep the scenario she was looking at, so its outcome can be compared. */
export const sayScene = (preview: Preview) => {
  const scene = preview.scene
  if (!scene) return 'In explore, give one small simulation of how it would behave after the change: a question she would ask, one or two conditions, and what happens for every combination, with today for what happens without the change.'
  return `She was exploring this, as the project behaves today: ${JSON.stringify({ question: scene.question, conditions: scene.conditions, outcomes: scene.outcomes.map(({ when, title, text }) => ({ when: when.map((at, index) => scene.conditions[index]?.options[at]), title, text })) })}. In explore, give the outcomes for the same conditions after the change, one for every combination.`
}
