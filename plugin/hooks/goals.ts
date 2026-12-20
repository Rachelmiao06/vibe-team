// Big goals: what she wants in the end, in parts (layers, rounds, phases). Small tasks are steps inside a part.
// Pure: nothing here asks or runs anything. The chat's own task list only covers one request and is replaced by the next one.
import type { Goal, GoalPart, PlanStep } from '../types'

const STATUS = ['next', 'doing', 'done'] as const
const MOST = 8
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const statusOf = (value: unknown) => STATUS.find(one => one === value)
const objects = (value: unknown) => (Array.isArray(value) ? value : []).filter(one => one !== null && typeof one === 'object') as Record<string, unknown>[]

export const isOpen = (goal: Goal) => goal.parts.length === 0 || goal.parts.some(part => part.status !== 'done')
const isWaitedFor = (goal: Goal, part: GoalPart) => part.after.some(number => goal.parts[number - 1] !== undefined && goal.parts[number - 1]?.status !== 'done')
export const canStart = (goal: Goal, part: GoalPart) => part.status === 'next' && !isWaitedFor(goal, part)

/** A goal's name across projects: ids start again at g1 in each. */
export const keyOf = (project: string, goal: Goal) => `${project}:${goal.id}`

/** The goal the chat is on: the one it took up (`on`, a key), else one with a part being done, else the first she agreed to. */
export const currentGoal = (goals: Goal[], project = '', on = '') => {
  const open = goals.filter(goal => goal.isAgreed && isOpen(goal))
  return open.find(goal => keyOf(project, goal) === on) ?? open.find(goal => goal.parts.some(part => part.status === 'doing')) ?? open[0]
}

// Which part of the old list each row is. Only the same name counts: every guess (by place, by "Layer 2:") marked work done that nobody did.
const comesFrom = (rows: Record<string, unknown>[], was?: Goal) => rows.map(row => was?.parts.findIndex(part => part.name === text(row.name, 80)) ?? -1)

const partsFrom = (rows: Record<string, unknown>[], from: number[], was?: Goal) =>
  rows.map((row, index): GoalPart => {
    const old = was?.parts[from[index] ?? -1]
    // Left out, a part waits for the one before it: that is how people say a plan.
    const after = Array.isArray(row.after) ? row.after.map(Number).filter(number => Number.isInteger(number) && number > 0 && number <= rows.length && number !== index + 1) : index > 0 ? [index] : []
    return { name: text(row.name, 80), note: row.note === undefined ? (old?.note ?? '') : text(row.note, 200), status: statusOf(row.status) ?? old?.status ?? 'next', after, steps: old?.steps ?? [], prs: old?.prs ?? [] }
  })

// A part that waits, through the parts before it, for itself.
const waitInCircle = (parts: GoalPart[]) =>
  parts.find((_, start) => {
    const seen = new Set<number>()
    const todo = [...(parts[start]?.after ?? [])]
    for (let number = todo.pop(); number !== undefined; number = todo.pop()) {
      if (number === start + 1) return true
      if (!seen.has(number)) todo.push(...(parts[number - 1]?.after ?? []))
      seen.add(number)
    }
    return false
  })

/**
 * One call of the tool: a goal written down, changed or dropped. `why` is set when nothing was kept.
 * `count` is how many goals the project ever had: the id of a dropped one is never given again, its steps still carry it.
 * `from` says, when the parts were sent again, which old part each one was.
 */
export function moveGoals(was: Goal[], input: Record<string, unknown>, current = currentGoal(was), count = 0): { goals?: Goal[]; goal?: Goal; why?: string; from?: number[] } {
  const title = text(input.title, 100)
  const found = was.find(goal => goal.id === input.goal) ?? (title !== '' ? was.find(goal => goal.title === title) : input.goal === undefined ? current : undefined)
  if (!found && title === '') return { why: was.length === 0 ? 'There is no goal on the page yet. Send its title first.' : `Which goal? ${was.map(goal => `${goal.id} "${goal.title}"`).join(', ')}.` }
  if (found && input.drop === true) return { goals: was.filter(goal => goal !== found) }

  const rows = input.parts === undefined ? undefined : objects(input.parts).filter(row => text(row.name, 80) !== '').slice(0, 12)
  const from = rows && comesFrom(rows, found)
  const lost = from && found?.parts.find((part, index) => part.status !== 'next' && !from.includes(index))
  if (lost) return { why: `Nothing changed: "${lost.name}" is ${lost.status === 'done' ? 'done' : 'being done'} and is not in the new list. For a clearer name, send update with its number and name. To take it off, set it to "next" first.` }
  const isAgreed = typeof input.agreed === 'boolean' ? input.agreed : (found?.isAgreed ?? true)
  const goal: Goal = {
    id: found?.id ?? `g${1 + Math.max(count, ...was.map(one => Number(one.id.slice(1)) || 0))}`,
    title: title || (found?.title ?? ''),
    isAgreed,
    parts: rows && from ? partsFrom(rows, from, found) : (found?.parts ?? []).map(part => ({ ...part })),
  }
  if (isAgreed && goal.parts.length === 0) return { why: 'A goal she agreed to needs its parts. Without them, keep it as an idea with agreed: false.' }
  const changes = objects(input.update)
  if (changes.some(row => goal.parts[Number(row.part) - 1] === undefined)) return { why: `Nothing changed: "${goal.title}" has parts 1 to ${goal.parts.length}.` }
  for (const row of changes) {
    const part = goal.parts[Number(row.part) - 1]
    if (!part) continue
    part.status = statusOf(row.status) ?? part.status
    part.name = text(row.name, 80) || part.name
    if (row.note !== undefined) part.note = text(row.note, 200)
  }
  const stuck = waitInCircle(goal.parts)
  if (stuck) return { why: `Nothing changed: "${stuck.name}" would wait for itself, so it could never start. Change "after".` }
  // Finished ones make room first; an open one is never pushed out.
  const others = was.filter(one => one !== found)
  while (others.length >= MOST && others.some(one => !isOpen(one))) others.splice(others.findLastIndex(one => !isOpen(one)), 1)
  if (others.length >= MOST) return { why: `${MOST} goals and ideas are open already. Ask Rachel which one to drop.` }
  return { goal, goals: [goal, ...others], ...(found && from ? { from } : {}) }
}

const PART = /^Part #?(\d+):\s*(.+)$/i

/** Each step that begins with "Part 2: " is tied to one goal when it first comes, and stays with it when another goal is taken up. */
export const tieSteps = (steps: PlanStep[], before: PlanStep[], goal: string): PlanStep[] =>
  steps.map(step => {
    if (step.goal !== undefined || !PART.test(step.text)) return step
    const tied = before.find(one => one.text === step.text && (step.status === 'completed' || one.status !== 'completed'))?.goal ?? goal
    return tied === '' ? step : { ...step, goal: tied }
  })

/** The parts were sent again in another order: the steps of the list follow their own part. A step whose part is gone stands alone. */
export const followParts = (steps: PlanStep[], goal: string, from: number[]): PlanStep[] =>
  steps.map(step => {
    const found = PART.exec(step.text)
    if (step.goal !== goal || !found) return step
    const index = from.indexOf(Number(found[1]) - 1)
    return index < 0 ? { ...step, goal: '' } : { ...step, text: `Part ${index + 1}: ${found[2]}` }
  })

/** Steps are kept with their part of their own goal, and a step under way means the part is. A part marked done stays done. */
export const keepSteps = (goals: Goal[], steps: PlanStep[], project: string): Goal[] =>
  goals.map(goal => {
    const mine = steps.filter(step => step.goal === keyOf(project, goal))
    if (mine.length === 0) return goal
    const parts = goal.parts.map((part, index) => {
      const own = mine.flatMap(step => {
        const found = PART.exec(step.text)
        return found && Number(found[1]) === index + 1 ? [{ text: found[2] ?? '', status: step.status }] : []
      })
      if (own.length === 0) return part
      // What an earlier request finished for this part stays; its open steps are replaced by the new list.
      const earlier = part.steps.filter(step => step.status === 'completed' && !own.some(one => one.text === step.text))
      return { ...part, status: part.status === 'next' && own.some(step => step.status === 'in_progress') ? ('doing' as const) : part.status, steps: [...earlier, ...own].slice(-20) }
    })
    return { ...goal, parts }
  })

/** A pull request opened while a step of a part is under way belongs to that part. */
export function keepPr(goals: Goal[], steps: PlanStep[], project: string, number: number): Goal[] {
  const step = steps.find(one => one.status === 'in_progress')
  const index = Number(PART.exec(step?.text ?? '')?.[1]) - 1
  return goals.map(goal =>
    step?.goal === keyOf(project, goal) && goal.parts[index]
      ? { ...goal, parts: goal.parts.map((part, at) => (at === index ? { ...part, prs: [...new Set([...part.prs, number])].slice(-10) } : part)) }
      : goal,
  )
}

/** Where a goal stands, in one line for the chat. */
export function goalLine(goal: Goal) {
  const name = (part: GoalPart) => `part ${goal.parts.indexOf(part) + 1} "${part.name}"`
  const doing = goal.parts.filter(part => part.status === 'doing')
  const free = goal.parts.filter(part => canStart(goal, part))
  return [
    `The goal "${goal.title}" (${goal.id}): ${goal.parts.filter(part => part.status === 'done').length} of ${goal.parts.length} parts done.`,
    ...doing.map(part => {
      const left = part.steps.find(step => step.status !== 'completed')
      return `Being done: ${name(part)}${left ? `, at "${left.text}"` : part.steps.length ? ', every step done: mark the part done, or give it a note that says what is left' : ''}.`
    }),
    free.length ? `Can start: ${free.map(name).join(', ')}.` : '',
  ].filter(line => line !== '').join(' ')
}

/** Told with each of her messages, only to the chat that works on the goal, so she never has to ask "where are you?". */
export const goOn = (goal: Goal) =>
  `Vibe Team: ${goalLine(goal)} When what she asks now is settled, go on with it by yourself, or say in one line what it waits for. She should not have to remind you.`

const ORDERED = /\b(layer|phase|round|milestone|part)\s+(\d{1,2}|one|two|three|four|five|six)\b|第\s*([一二三四五六七八九十]|\d{1,2})\s*(层|轮|阶段|部分|期)/gi

/** Does this answer lay out work in parts? The same word with three different numbers: "Layer 1 … Layer 2 … Layer 3". */
export function hasParts(answer: string) {
  const seen = new Map<string, Set<string>>()
  for (const found of answer.matchAll(ORDERED)) {
    const word = (found[1] ?? found[4] ?? '').toLowerCase()
    seen.set(word, (seen.get(word) ?? new Set()).add((found[2] ?? found[3] ?? '').toLowerCase()))
  }
  return [...seen.values()].some(numbers => numbers.size >= 3)
}

export const NOT_ON_PAGE =
  'Vibe Team: your last answer laid out work in numbered parts, and the page does not show them. Put them there now with mcp__vibe-team__goal: agreed: true when she has said yes, agreed: false when it is still an idea. If it is not work for this project, do nothing and do not mention this.'
