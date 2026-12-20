// A big plan: the parts she agreed to (layers, rounds, phases), which one is being done and which wait in line.
// Pure: nothing here asks or runs anything. The chat's own task list only covers one request and is replaced by the next one.
import type { BigPart, BigPlan, PlanStep } from '../types'

const STATUS = ['next', 'doing', 'done'] as const
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const statusOf = (value: unknown) => STATUS.find(one => one === value)
const objects = (value: unknown) => (Array.isArray(value) ? value : []).filter(one => one !== null && typeof one === 'object') as Record<string, unknown>[]

export const isOpenPlan = (plan: BigPlan | undefined): plan is BigPlan => plan !== undefined && plan.parts.some(part => part.status !== 'done')

/** One call of the tool: a whole plan, or a change to some of its parts. `why` is set when nothing was kept. */
export function movePlanParts(was: BigPlan | undefined, input: Record<string, unknown>): { plan?: BigPlan; why?: string } {
  if (input.parts !== undefined) {
    const rows = objects(input.parts).filter(row => text(row.name, 80) !== '').slice(0, 12)
    const title = text(input.title, 100)
    if (title === '' || rows.length < 2) return { why: 'A plan needs a title and at least two parts with a name.' }
    const isSame = was?.title === title
    if (isOpenPlan(was) && !isSame && input.replaces !== true)
      return { why: `"${was.title}" is on the page and is not finished. Ask Rachel whether the new plan takes its place; if so, send it again with replaces: true.` }
    return {
      plan: {
        title,
        parts: rows.map((row, index): BigPart => {
          const old = isSame ? was?.parts.find(part => part.name === text(row.name, 80)) : undefined
          // Left out, a part waits for the one before it: that is how people say a plan.
          const after = Array.isArray(row.after) ? row.after.map(Number).filter(number => Number.isInteger(number) && number > 0 && number <= rows.length && number !== index + 1) : index > 0 ? [index] : []
          return { name: text(row.name, 80), note: text(row.note, 200), status: statusOf(row.status) ?? old?.status ?? 'next', after, steps: old?.steps ?? [] }
        }),
      },
    }
  }
  if (was === undefined) return { why: 'There is no plan on the page yet. Send its title and parts first.' }
  const changes = objects(input.update)
  const wrong = changes.find(row => was.parts[Number(row.part) - 1] === undefined)
  if (changes.length === 0 || wrong) return { why: `Nothing changed: name the part by its number, 1 to ${was.parts.length}.` }
  const parts = was.parts.map(part => ({ ...part }))
  for (const row of changes) {
    const part = parts[Number(row.part) - 1]
    if (!part) continue
    part.status = statusOf(row.status) ?? part.status
    if (row.note !== undefined) part.note = text(row.note, 200)
  }
  return { plan: { ...was, parts } }
}

/** Steps of the chat's task list that begin with "Part 2: " are kept with that part, and a step under way means the part is. */
export function keepSteps(plan: BigPlan | undefined, steps: PlanStep[]): BigPlan | undefined {
  if (!isOpenPlan(plan)) return plan
  return {
    ...plan,
    parts: plan.parts.map((part, index) => {
      const own = steps.flatMap(step => {
        const found = /^Part #?(\d+):\s*(.+)$/i.exec(step.text)
        return found && Number(found[1]) === index + 1 ? [{ ...step, text: found[2] ?? '' }] : []
      })
      if (own.length === 0) return part
      // What an earlier request finished for this part stays; its open steps are replaced by the new list.
      const before = part.steps.filter(step => step.status === 'completed' && !own.some(one => one.text === step.text))
      return { ...part, status: own.some(step => step.status === 'in_progress') ? 'doing' : part.status, steps: [...before, ...own].slice(-20) }
    }),
  }
}

/** How a chat that was not there is told about it. */
export const planLine = (plan: BigPlan) =>
  `- The big plan "${plan.title}": ${plan.parts.map((part, index) => `part ${index + 1} ${part.name} (${part.status === 'doing' ? 'being done' : part.status})`).join(', ')}.`

const ORDERED = /\b(layer|phase|round|milestone|part)\s+(\d{1,2}|one|two|three|four|five|six)\b|第\s*([一二三四五六七八九十]|\d{1,2})\s*(层|轮|阶段|部分|期)/gi

/** Does this answer lay out a plan in parts? The same word with three different numbers: "Layer 1 … Layer 2 … Layer 3". */
export function hasParts(answer: string) {
  const seen = new Map<string, Set<string>>()
  for (const found of answer.matchAll(ORDERED)) {
    const word = (found[1] ?? found[4] ?? '').toLowerCase()
    seen.set(word, (seen.get(word) ?? new Set()).add((found[2] ?? found[3] ?? '').toLowerCase()))
  }
  return [...seen.values()].some(numbers => numbers.size >= 3)
}

export const NOT_ON_PAGE =
  'Vibe Team: your last answer laid out work in numbered parts, and the page does not show them. If Rachel has agreed to it as a plan, put it there now with mcp__vibe-team__big_plan. If it is not a plan for this project, or she has not agreed, do nothing and do not mention this.'

export const partLeftOpen = (plan: BigPlan | undefined) => {
  const index = isOpenPlan(plan) ? plan.parts.findIndex(part => part.status === 'doing' && part.steps.length > 0 && part.steps.every(step => step.status === 'completed')) : -1
  return index < 0
    ? ''
    : `Vibe Team: every step of part ${index + 1}, "${plan?.parts[index]?.name}", is done, but the page still shows the part as being done. If it is finished, mark it with mcp__vibe-team__big_plan; if something is left, give it a note that says what.`
}
