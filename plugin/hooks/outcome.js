// How far the project is from what was agreed: one answer for the page and for every chat, so they never disagree.
// Six things are kept apart: the agreed goal, the work it still requires, what blocks it, what is recommended, what is optional,
// and what the project would need for production. Only the first three can keep a goal open. Words only: nothing here runs anything.

const text = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

// --- Is the goal reached? ---

/** Goals from before there were results to check have no `doneWhen`. They end with their last part, as they always did. */
export const isTracked = goal => Array.isArray(goal?.doneWhen)
export const areAllDone = goal => goal.parts.length > 0 && goal.parts.every(part => part.status === 'done')
/** Reached: agreed, every part done, and each result that was agreed was seen. Published is not reached. */
export const isReached = goal => goal?.isAgreed === true && isTracked(goal) && goal.doneWhen.length > 0 && areAllDone(goal) && Boolean(goal.verified) && goal.doneWhen.every(one => one.result === 'passed')
/** Nothing is left to do for it. */
export const isOver = goal => (isTracked(goal) ? isReached(goal) : areAllDone(goal))
/** Built, and nobody has looked whether it does what was agreed. */
export const isUnverified = goal => goal.isAgreed && isTracked(goal) && areAllDone(goal) && !isReached(goal)

// --- What each card is about ---

const RULES = [[/^rule-(backup|unsaved|main)$/, 'recommended'], [/^rule-(tokens|issues)$/, 'optional']]
/** required: the goal, or a merge, waits for it. A rule about the project itself is advice once the goal is reached. */
export function weightOf(post, isComplete = false) {
  if (post.weight === 'recommended' || post.weight === 'optional') return post.weight
  if (!isComplete) return 'required'
  if (post.lesson || /^A lesson worth remembering:/.test(text(post.text))) return 'optional'
  return RULES.find(([is]) => is.test(post.id))?.[1] ?? 'required'
}
const isOpenCard = post => (post.kind === 'decision' || post.kind === 'note') && !post.answered

/** Published once more after the check, by any chat. A push is seen in the commits. */
export const isNewer = (publishes, verified) => Boolean(publishes) && publishes.how !== 'git push' && (publishes.at ?? 0) > (verified?.at ?? 0)

/**
 * The state of the project. `stage`: none (nothing agreed), idea, work, check (built, not verified), complete.
 * `required` is what the goal still needs, `blocking` what waits for a person, and the rest never keeps the goal open.
 */
export function outcomeOf({ scan = null, goals = [], posts = [], publishes = null }) {
  const agreed = goals.filter(goal => goal.isAgreed)
  const open = agreed.filter(goal => !isOver(goal))
  const reached = agreed.filter(isReached).sort((one, other) => (other.verified.at ?? 0) - (one.verified.at ?? 0))[0] ?? null
  const goal = open[0] ?? reached
  const stage = open.length ? (open.every(isUnverified) ? 'check' : 'work') : reached ? 'complete' : goals.length ? 'idea' : 'none'
  const isComplete = stage === 'complete'
  const cards = posts.filter(isOpenCard)
  // Asked about the goal itself after it was checked, such as a date that may be wrong: she would not call it finished before she answers.
  const isAboutGoal = post => post.kind === 'decision' && !post.isFromRules && !post.lesson && (post.tie?.goal === goal.id || text(post.about) === text(goal.title))
  const by = weight => cards.filter(post => weightOf(post, isComplete) === weight)
  return {
    stage, goal, isComplete,
    required: open.flatMap(one => [
      ...one.parts.filter(part => part.status !== 'done').map(part => part.name),
      ...(isTracked(one) ? one.doneWhen.filter(row => row.result !== 'passed').map(row => row.text) : []),
    ]),
    blocking: by('required'),
    asks: isComplete ? by('required').filter(isAboutGoal) : [],
    recommended: by('recommended'),
    optional: by('optional'),
    readiness: ['Online', 'Shared'].includes(scan?.gate?.stage) ? (scan.gate.items ?? []).filter(item => !item.isDone) : [],
    // Something newer than what was checked. The goal stays reached: it says only what was not looked at.
    isChanged: isComplete && ((Boolean(goal.verified.sha) && Boolean(scan?.live?.sha) && scan.live.sha !== goal.verified.sha) || isNewer(publishes, goal.verified)),
  }
}

// --- Cards that are over close by themselves ---

export const NO_LONGER = 'No longer needed'
const close = (post, why, now) => ({ ...post, answered: NO_LONGER, closed: { why, at: now } })
const partOf = (goals, tie) => goals.find(goal => goal.id === tie?.goal)?.parts[(tie?.part ?? 0) - 1]

/** What the project itself must show before this card is over, read from its words when the chat did not say it. */
export function untilOf(post, scan, isPublished = false) {
  const words = `${text(post.text)} ${text(post.context)}`
  if (scan?.where === 'laptop' && /\b(github (account|repo|repository)|(sign|log)(ed)? ?in(to)? (to )?github|back(ing)? ?up)\b/i.test(words)) return 'github'
  if (!isPublished && /\b(vercel account|(sign|log)(ed)? ?in(to)? (to )?vercel)\b/i.test(words)) return 'online'
  return ''
}

/**
 * Closes what current evidence shows to be settled, and says why. Nothing is closed on a guess: a question she was asked closes only with
 * the goal or request it was asked for, or when the project shows what it waited for. A note also closes with its part.
 */
export function reconcile(posts, { goals = [], requests = [], scan = null, publishes = null }, now = Date.now()) {
  let isChanged = false
  const next = posts.map(post => {
    if (!isOpenCard(post) || post.isFromRules || post.lesson) return post
    const goal = goals.find(one => one.id === post.tie?.goal)
    const part = partOf(goals, post.tie)
    const request = requests.find(one => one.id === post.tie?.request)
    const isGoalDone = goal !== undefined && isReached(goal) && weightOf(post) === 'required' && (post.at ?? 0) <= goal.verified.at
    const why = isGoalDone ? `The goal “${goal.title}” is complete.`
      : request?.state === 'completed' ? `The request “${request.label}” is completed.`
      : post.until === 'github' && scan && scan.where !== 'laptop' ? 'The project is on GitHub now.'
      : post.until === 'online' && (publishes?.link || scan?.where === 'live') ? 'The project is online now.'
      : post.kind === 'note' && part?.status === 'done' ? `“${part.name}” is done.`
      : ''
    if (why === '') return post
    isChanged = true
    return close(post, why, now)
  })
  return isChanged ? next : posts
}

/** Closes the cards a chat names, with its reason. Answers with the ids that were not open. */
export function settleCards(posts, ids, why, now = Date.now()) {
  const wanted = new Set(ids)
  const open = posts.filter(post => wanted.has(post.id) && isOpenCard(post) && !post.isFromRules)
  return { posts: posts.map(post => (open.includes(post) ? close(post, why, now) : post)), closed: open, unknown: ids.filter(id => !open.some(post => post.id === id)) }
}

// --- The same state, in words for a chat ---

/** A change to something people already see is finished when they see it. */
export const publishWords = publishes =>
  !publishes?.how ? ''
  : publishes.how === 'git push' ? 'This project is published from main. When she asks for a change that visitors should see, bring it into main the way the project does it, then open the link and check what it shows. A push that changes nothing there did not publish it: find out how this project is published, and do that.'
  : `This project was published with "${publishes.how}"${publishes.link ? `, at ${publishes.link}` : ''}. A change that visitors should see is finished when they see it: publish it the same way, open the link and check what it shows. That is part of what she asked, unless she says to wait.`

/** Told to a chat. What it says in the chat then matches what the page shows. */
export function outcomeWords(outcome, publishes = null) {
  const { goal, stage } = outcome
  const waits = outcome.blocking.filter(post => !post.isFromRules).slice(0, 5)
  const cards = waits.length ? `Open under "Needs you" on the page: ${waits.map(post => `${post.id} "${text(post.text)}"`).join('; ')}. If one is settled, close it with the post tool's settles.` : ''
  if (stage !== 'complete') return cards
  const { verified } = goal
  const state = outcome.asks.length ? 'was checked, and waits only for her answer to the question about it. Until then do not call it finished' : 'is complete'
  return [
    `The goal "${goal.title}" (${goal.id}) ${state}: ${verified.summary}${verified.link ? ` It is at ${verified.link}.` : verified.see ? ` ${verified.see}` : ''} Suggestions on the page are optional. Never present them as unfinished work.`,
    outcome.isChanged ? 'The project has a newer version than the one that was checked.' : '',
    publishWords(publishes),
    'After a change to it, look at the result again and send verified again, so the page keeps saying what is true.',
    cards,
  ].filter(Boolean).join(' ')
}
