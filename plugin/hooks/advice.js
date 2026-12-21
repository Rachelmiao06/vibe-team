// What the Consultant column says without asking a model: each piece is a rule with a sign that can be named, read from what is
// known about the project. The page shows it, also when no chat is open; the plugin checks a press against this same file.
// Plain JavaScript, because the browser reads it too (panel/advice.js is a link to it). Words only: nothing here runs anything.
import { verdictFor, waitsFor } from './ready.js'

// More than this at once is another list to work through.
export const MOST = 3
const AT_ONCE = 3
const BIG = 4
const SMALL_FIRST = /\b(try|tries|small|smallest|first version|one page|prototype|skeleton|sketch|mvp)\b|试|小/i

const conflictOf = pr => pr.conflict ?? (pr.hasConflict ? 'yes' : 'no')

/**
 * Where an open pull request stands: 'merge', 'review', 'blocked' (it cannot go on, for a known reason), 'waiting' (something named
 * has to finish first), 'draft' or 'unknown'. Ready only by the same test as the merge guard. `why` says what is in the way, in a few words.
 */
export function placeOf(pr, verdicts = {}, prs = []) {
  const waits = waitsFor(pr.checks, verdictFor(verdicts[pr.number], pr.head))
  const conflict = conflictOf(pr)
  const blocked = conflict === 'yes' ? 'Merge conflict' : waits === 'checks-failed' ? 'Checks failed' : waits === 'fix-first' ? 'Checker asked for fixes' : ''
  if (pr.isDraft) return { place: 'draft', why: blocked || 'Draft' }
  if (blocked) return { place: 'blocked', why: blocked }
  if (waits === 'checks-running') return { place: 'waiting', why: 'Checks running' }
  if (waits === 'checks-unread') return { place: 'unknown', why: 'Checks could not be read' }
  if (waits === 'could-not-check') return { place: 'review', why: 'Checker could not review it' }
  if (waits !== '') return { place: 'review', why: '' }
  if (conflict === 'unknown') return { place: 'unknown', why: 'Conflicts could not be read' }
  // Built on another change: it goes into that branch, not into main. A scan from before this field only knew main.
  if (pr.into && pr.into !== 'main') {
    const base = prs.find(one => one.branch === pr.into)
    return { place: 'waiting', why: `Waits for ${base ? `#${base.number}` : pr.into}` }
  }
  return { place: 'merge', why: '' }
}

const quoted = text => `“${text}”`
const short = title => title.split(/[,:(]/)[0].trim() || title
const plain = text => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const isDone = goal => goal.parts.length > 0 && goal.parts.every(part => part.status === 'done')
const agentsOf = chat => [...(chat.main ? [{ id: `main-${chat.id ?? ''}`, name: 'The Main agent', ...chat.main }] : []), ...(chat.helpers ?? []).filter(one => !one.isDone).map(one => ({ ...one, name: `The agent ${quoted(one.name)}` }))]

/** Every piece of advice that holds now, the most pressing first. `learned` holds the titles of goals with a lesson written down. */
export function adviceFor({ scan, goals = [], verdicts = {}, chats = [], learned = [] }) {
  const found = []
  const PLAN = 'The Main agent proposes a plan and waits for your approval.'

  for (const agent of chats.flatMap(agentsOf)) {
    if (!agent.stuck) continue
    found.push({
      id: `tip-stuck-${agent.id}`.slice(0, 80),
      source: 'Your library · No fake fixes',
      title: 'Find the cause before trying again',
      why: `${agent.name} ran ${quoted(agent.stuck.what)} ${agent.stuck.times} times and it failed each time. Another attempt without a diagnosis is likely to fail too, or to hide the problem.`,
      then: 'The agent stops retrying, finds the cause and reports it before changing anything else.',
      ask: `${agent.name} ran the same step ${agent.stuck.times} times and it failed each time: "${agent.stuck.what}". Stop trying it again. Find out why it fails, and tell me the cause and what you would do in plain words before you go on.`,
    })
  }

  for (const { a, b, files } of scan.collisions ?? []) {
    const [one, other] = [a, b].map(number => scan.prs.find(pr => pr.number === number))
    if (!one || !other) continue
    const file = files[0]?.split('/').pop() ?? 'the same file'
    found.push({
      id: `tip-files-${Math.min(a, b)}-${Math.max(a, b)}`,
      source: 'Your library · Skeleton first, features in parallel after',
      title: 'Merge one of these before continuing the other',
      why: `${quoted(short(one.title))} and ${quoted(short(other.title))} both change ${file}${files.length > 1 ? ` and ${files.length - 1} more` : ''}. Whichever you merge second may have a merge conflict.`,
      then: 'Git shows what each pull request changes.',
      go: 'git', goLabel: 'Compare in Git',
      prs: [a, b],
    })
  }

  for (const goal of goals) {
    if (goal.parts.length < BIG || goal.parts.some(part => part.status !== 'next') || SMALL_FIRST.test(goal.parts[0].name)) continue
    found.push({
      id: `tip-small-${goal.id}`,
      source: 'Your library · Try a small piece first',
      title: 'Build one small piece first',
      why: `${quoted(goal.title)} has ${goal.parts.length} parts and none has started. A small first piece shows whether the direction works before you pay for all of it.`,
      then: PLAN,
      ask: `The goal "${goal.title}" (${goal.id}) has ${goal.parts.length} parts and none is started. Propose one small first piece that I can try myself, in plain words. When I say yes, put it in the goal as its first part and start with it.`,
      goal: goal.title,
    })
  }

  const open = scan.prs.filter(pr => ['merge', 'review'].includes(placeOf(pr, verdicts, scan.prs).place))
  if (open.length >= AT_ONCE) {
    found.push({
      // Named after the oldest one: said once, and again only when that one is gone and there are still too many.
      id: `tip-finish-${Math.min(...open.map(pr => pr.number))}`,
      source: 'Course path · Build in slices',
      title: 'Review what is built before starting more',
      why: `${open.length} pull requests are built and not merged. Finishing one slice at a time keeps each review small and makes merge conflicts less likely.`,
      then: 'Git shows each pull request and what it still needs.',
      go: 'git', goLabel: 'Review in Git',
      prs: open.map(pr => pr.number).sort((one, other) => one - other),
    })
  }

  const goal = goals.find(one => one.isAgreed && isDone(one))
  if (goal && !learned.some(title => plain(title) === plain(goal.title))) {
    found.push({
      id: `tip-lesson-${goal.id}`,
      source: 'Your library · Learn from it (draft)',
      title: 'Record what you learned',
      why: `Every part of ${quoted(goal.title)} is done, and no lesson is recorded for it. Without one, the next goal can repeat the same mistake.`,
      then: 'The Main agent asks how it went when you used it, and records only what you say.',
      ask: `The goal "${goal.title}" is done and has no lesson yet. Follow "Prove it" and "Learn from it" in ~/dev/vibe-team/library/techniques.md: ask me how it went when I used it, and write down only what I tell you.`,
      goal: goal.title,
    })
  }
  return found
}

/** Is this advice already in front of her, in an open question? `posts` are the open decisions and notes of the page. */
export function isAsked(tip, posts) {
  const words = [tip.title, tip.advice].map(plain).filter(Boolean)
  return posts.some(post => {
    if (post.id === tip.id) return false
    // The card "Update it first?" already says that two changes touch the same file.
    if (tip.prs?.some(number => post.id === `rule-pr-${number}` && plain(post.text).startsWith('update'))) return true
    if (tip.id.startsWith('tip-lesson-') && plain(post.text).includes(plain(tip.goal)) && /\b(lesson|learn|went)/i.test(post.text)) return true
    const said = [post.text, post.advice].map(plain).filter(Boolean)
    return words.some(one => said.some(other => one === other || (one.length > 20 && other.includes(one)) || (other.length > 20 && one.includes(other))))
  })
}
