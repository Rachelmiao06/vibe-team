// Big goals: what she wants in the end, in parts (layers, rounds, phases). Small tasks are steps inside a part.
// Pure: nothing here asks or runs anything. The chat's own task list only covers one request and is replaced by the next one.
import { areAllDone, canStart, isOver, isReached, isUnverified, openBefore, takeUp, waitOf } from './outcome.js'
import { agreeTo, designFrom } from './design.js'
import type { Goal, GoalPart, GoalResult, PlanStep } from '../types'

const STATUS = ['next', 'doing', 'done'] as const
const MOST = 8
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const statusOf = (value: unknown) => STATUS.find(one => one === value)
const objects = (value: unknown) => (Array.isArray(value) ? value : []).filter(one => one !== null && typeof one === 'object') as Record<string, unknown>[]

// Built is not reached: a goal stays open until its results were seen.
export const isOpen = (goal: Goal) => !isOver(goal)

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
    return { name: text(row.name, 80), note: row.note === undefined ? (old?.note ?? '') : text(row.note, 200), ...(old?.waits ? { waits: old.waits } : {}), ...(old?.look ? { look: old.look } : {}), status: statusOf(row.status) ?? old?.status ?? 'next', after, steps: old?.steps ?? [], prs: old?.prs ?? [] }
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

// The results as they were agreed. One that keeps its words keeps what was seen.
const resultsFrom = (rows: unknown, was: GoalResult[] = []) =>
  (Array.isArray(rows) ? rows : []).map(row => text(row, 160)).filter(row => row !== '').slice(0, 6)
    .map((row): GoalResult => was.find(one => one.text === row) ?? { text: row, result: '', how: '', by: '', at: 0 })

// What says only that something was sent somewhere, or that it answers. It does not say what a visitor sees.
const SENT = /\b(deploy(ed|ment)?|publish(ed)?|push(ed)?|merged?|live|online|uploaded|build|built|http\s*200|200 ok|returns? 200|status 200|no errors?|reachable|loads?)\b/i
const SAW = /\b(saw|seen|shows?|showed|shown|displays?|displayed|lists?|listed|reads?|says?|contains?|includes?|appears?|appeared|opened|clicked|tapped|pressed|typed|filled|submitted|sent a|received|arrived|played|ran|printed|counted|compared|tried|confirmed)\b/i
const isOnlySent = (how: string) => SENT.test(how) && !SAW.test(how)

/** Writes down what was seen. `why` says what is missing; nothing is changed then. */
export function verify(goal: Goal, input: unknown, known: { sha: string; missingLook: (link: string) => string }, now = Date.now()): { goal?: Goal; why?: string } {
  const given = (input ?? {}) as Record<string, unknown>
  const results = goal.doneWhen ?? []
  if (!goal.isAgreed) return { why: 'An idea cannot be verified: she has not agreed to it yet.' }
  if (results.length === 0) return { why: 'Not verified: this goal has no agreed results. Send done_when with it: what she asked to have, as results a person can see.' }
  const checks = objects(given.checks)
  const next = results.map((one, index) => {
    const check = checks.find(row => Number(row.result) === index + 1)
    if (!check) return one
    const how = text(check.how, 240)
    return { ...one, result: check.passed === false ? ('failed' as const) : ('passed' as const), how, by: check.by === 'you' ? ('you' as const) : ('agent' as const), at: now }
  })
  const unknown = checks.find(row => results[Number(row.result) - 1] === undefined)
  if (unknown) return { why: `Not verified: there is no result ${String(unknown.result)}. The results are ${results.map((one, index) => `${index + 1} "${one.text}"`).join(', ')}.` }
  const vague = next.find((one, index) => checks.some(row => Number(row.result) === index + 1) && (one.how.length < 12 || (one.result === 'passed' && isOnlySent(one.how))))
  if (vague) return { why: `Not verified: for "${vague.text}", "how" has to say what was seen in the result itself, such as the words, the price or what happened after a click. That it was deployed, or that it answers, is not proof.` }
  const missing = next.filter(one => one.result === '')
  if (missing.length > 0) return { why: `Not verified: nothing says what was seen for ${missing.map(one => `${next.indexOf(one) + 1} "${one.text}"`).join(', ')}. Check each one and send them together.` }
  const failed = next.filter(one => one.result === 'failed')
  if (failed.length > 0) return { goal: { ...goal, doneWhen: next, verified: undefined }, why: `Kept: ${failed.map(one => `"${one.text}"`).join(', ')} did not pass, so the goal stays open. Fix it, then check again.` }
  if (!areAllDone(goal)) return { why: `Not verified: ${goal.parts.filter(part => part.status !== 'done').map(part => `"${part.name}"`).join(', ')} is not done. Mark it done in the same call when it is.` }
  const link = text(given.link, 300)
  const see = text(given.see, 200)
  const summary = text(given.summary, 300)
  if (summary === '') return { why: 'Not verified: send summary, what was accomplished in one or two sentences.' }
  if (link !== '' && !/^https?:\/\//i.test(link)) return { why: 'Not verified: link is a web address. For anything else, say in "see" where to find it.' }
  if (link === '' && see === '') return { why: 'Not verified: say where the result can be seen or used, in link or in see.' }
  const unseen = checks.every(row => row.by === 'you') ? '' : known.missingLook(link)
  if (unseen !== '') return { why: `Not verified: ${unseen} Then send the same call again.` }
  return { goal: { ...goal, doneWhen: next, verified: { summary, link, see, next: text(given.next, 160), at: now, sha: known.sha } } }
}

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
  const planned = designFrom(input.structure, found?.design)
  if (planned.why) return { why: `Nothing changed: ${planned.why}` }
  // The yes to the goal covers the structure as it stands then. What a chat changes later is shown as changed, without asking again,
  // and "agreed" sent once more with something else is no yes to it.
  const isYes = isAgreed && !found?.isAgreed
  const design = planned.design && isYes ? agreeTo(planned.design) : planned.design
  const goal: Goal = {
    id: found?.id ?? `g${1 + Math.max(count, ...was.map(one => Number(one.id.slice(1)) || 0))}`,
    title: title || (found?.title ?? ''),
    isAgreed,
    parts: rows && from ? partsFrom(rows, from, found) : (found?.parts ?? []).map(part => ({ ...part })),
    // A goal agreed from now on has results to check, also while nobody wrote them down. An older one is left as it was.
    ...(input.done_when !== undefined ? { doneWhen: resultsFrom(input.done_when, found?.doneWhen) } : found?.doneWhen ? { doneWhen: found.doneWhen } : isAgreed && !found?.isAgreed ? { doneWhen: [] } : {}),
    ...(found?.verified ? { verified: found.verified } : {}),
    ...(design ? { design } : {}),
  }
  // What she agreed to is not made easier on the way.
  const gone = found?.isAgreed && input.agreed !== true ? (found.doneWhen ?? []).find(one => !goal.doneWhen?.some(other => other.text === one.text)) : undefined
  if (gone) return { why: `Nothing changed: "${gone.text}" was agreed as a result of this goal. Keep it in done_when with the same words. If she said yes to dropping or changing it, send agreed: true with the new list.` }
  if (isAgreed && goal.parts.length === 0) return { why: 'A goal she agreed to needs its parts. Without them, keep it as an idea with agreed: false.' }
  const changes = objects(input.update)
  if (changes.some(row => goal.parts[Number(row.part) - 1] === undefined)) return { why: `Nothing changed: "${goal.title}" has parts 1 to ${goal.parts.length}.` }
  for (const row of changes) {
    const part = goal.parts[Number(row.part) - 1]
    if (!part) continue
    // She asked to see a result before it is used. Only she can let go what uses it, on the page.
    const unseen = part.status === 'next' && (statusOf(row.status) ?? 'next') !== 'next' ? openBefore(goal, part).find(one => one.look) : undefined
    if (unseen) return { why: `Nothing changed: "${part.name}" uses "${unseen.name}", and she asked to see that first. It waits for her yes to review ${unseen.look} on the page. Go on with another part.` }
    part.status = statusOf(row.status) ?? part.status
    part.name = text(row.name, 80) || part.name
    // Taken up or done, it waits for nothing any more, unless the same call says what.
    if ((statusOf(row.status) ?? 'next') !== 'next') takeUp(part)
    if (row.note !== undefined) part.note = text(row.note, 200)
    if (row.waits !== undefined) part.waits = text(row.waits, 160)
    if (!part.waits) delete part.waits
  }
  // Reopened, or asked for more: what was seen before no longer covers it.
  if (!isReached(goal)) delete goal.verified
  const stuck = waitInCircle(goal.parts)
  if (stuck) return { why: `Nothing changed: "${stuck.name}" would wait for itself, so it could never start. Change "after".` }
  // Finished ones make room first; an open one is never pushed out.
  const others = was.filter(one => one !== found)
  while (others.length >= MOST && others.some(one => !isOpen(one))) others.splice(others.findLastIndex(one => !isOpen(one)), 1)
  if (others.length >= MOST) return { why: `${MOST} goals and ideas are open already. Ask the owner which one to drop.` }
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
      const isTaken = part.status === 'next' && own.some(step => step.status === 'in_progress')
      return { ...(isTaken ? takeUp({ ...part }) : part), status: isTaken ? ('doing' as const) : part.status, steps: [...earlier, ...own].slice(-20) }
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

const VERIFY = (goal: Goal) =>
  `Not complete yet: nobody has looked at the result. Open it as she will, check ${(goal.doneWhen ?? []).map((one, index) => `${index + 1} "${one.text}"`).join(', ')}, and send verified. Deployed is not checked.`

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
    ...goal.parts.filter(part => waitOf(part) !== '' && !openBefore(goal, part).length).map(part => `Waiting: ${name(part)}, for ${waitOf(part)}.`),
    ...goal.parts.filter(part => part.look).map(part => `What comes after ${name(part)} waits for her yes to review ${part.look}, on the page.`),
    goal.doneWhen?.length === 0 && goal.isAgreed ? 'Its results are not written down: send done_when, what she asked to have, as results a person can see.' : '',
    isUnverified(goal) && goal.doneWhen?.length ? VERIFY(goal) : '',
  ].filter(line => line !== '').join(' ')
}

/** Told with each of her messages, only to the chat that works on the goal, so she never has to ask "where are you?". */
export const goOn = (goal: Goal) =>
  `Tiny PM: ${goalLine(goal)} When what she asks now is settled, go on with it by yourself, or say in one line what it waits for. She should not have to remind you.`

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

/** Said to a chat that builds in a project where nothing was agreed: without a goal, nothing can be called finished. */
export const NO_GOAL =
  'Tiny PM: no goal is on the page for this project, so it cannot show what is finished. If she asked you to build or finish something, write it down now with mcp__vibe-team__goal, also when it is small and has one part: title, parts, and done_when, the results she asked for. If this is only a question or a small fix, do nothing and do not mention this.'

export const NOT_ON_PAGE =
  'Tiny PM: your last answer laid out work in numbered parts, and the page does not show them. Put them there now with mcp__vibe-team__goal: agreed: true when she has said yes, agreed: false when it is still an idea. If it is not work for this project, do nothing and do not mention this.'
