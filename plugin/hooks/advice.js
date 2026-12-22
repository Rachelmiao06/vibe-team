// What the Consultant column says without asking a model: each piece is a rule with a sign that can be named, read from what is
// known about the project. The page shows it, also when no chat is open; the plugin checks a press against this same file.
// Plain JavaScript, because the browser reads it too (panel/advice.js is a link to it). Words only: nothing here runs anything.
import { isOver } from './outcome.js'
import { verdictFor, waitsFor } from './ready.js'

// More than this at once is another list to work through.
export const MOST = 3
const AT_ONCE = 3
const BIG = 4
const SMALL_FIRST = /\b(try|tries|small|smallest|first version|one page|prototype|skeleton|sketch|mvp)\b|试|小/i

/** "Already in main through #32": how main got the work of an open pull request, for every place that says so. */
export const inMainWords = pr => {
  const through = pr.inMain.by && pr.inMain.by !== pr.number ? ` through #${pr.inMain.by}` : ''
  return isGone(pr) ? `Merged${through}, but changes are missing from main` : `Already in main${through}`
}
/** Main has its commits but not all of its changes: they were reverted or left out. Nothing to merge, and nothing to close yet. */
export const isGone = pr => pr?.inMain?.how === 'gone'

const conflictOf = pr => pr.conflict ?? (pr.hasConflict ? 'yes' : 'no')

/**
 * Where an open pull request stands: 'merge', 'review', 'blocked' (it cannot go on, for a known reason), 'waiting' (something named
 * has to finish first), 'in-main' (nothing is left to merge), 'draft' or 'unknown'. Ready only by the same test as the merge guard. `why` says what is in the way, in a few words.
 */
export function placeOf(pr, verdicts = {}, prs = []) {
  // Before anything else: no review, comparison, conflict or merge matters for what main holds already.
  if (pr.inMain) return { place: isGone(pr) ? 'blocked' : 'in-main', why: inMainWords(pr) }
  const waits = waitsFor(pr.checks, verdictFor(verdicts[pr.number], pr.head))
  const conflict = conflictOf(pr)
  const blocked = conflict === 'yes' ? 'Merge conflict' : waits === 'checks-failed' ? 'Checks failed' : waits === 'fix-first' ? 'Checker requested changes' : ''
  if (pr.isDraft) return { place: 'draft', why: blocked || 'In progress' }
  if (blocked) return { place: 'blocked', why: blocked }
  if (waits === 'checks-running') return { place: 'waiting', why: 'Waiting for checks' }
  if (waits === 'checks-unread') return { place: 'unknown', why: 'Checks could not be read' }
  if (waits === 'could-not-check') return { place: 'review', why: 'Checker could not review it' }
  if (waits !== '') return { place: 'review', why: '' }
  if (conflict === 'unknown') return { place: 'unknown', why: 'Conflicts could not be read' }
  // Built on another change: it goes into that branch, not into main. A scan from before this field only knew main.
  if (pr.into && pr.into !== 'main') {
    const base = prs.find(one => one.branch === pr.into)
    // Its target has nothing left to merge, so waiting for it would never end.
    if (base?.inMain && !isGone(base)) return { place: 'waiting', why: `Change its target to main: #${base.number} is already there` }
    if (isGone(base)) return { place: 'blocked', why: `Built on #${base.number}, whose changes are missing from main` }
    return { place: 'waiting', why: `Waiting for ${base ? `#${base.number}` : pr.into}` }
  }
  return { place: 'merge', why: '' }
}

const quoted = text => `“${text}”`
// The name of a change says what it does: "Now: a list" is not cut to "Now".
const short = title => {
  const first = title.split(/[,:(]/)[0].trim()
  const rest = title.slice(first.length).match(/^:\s*([^,:(]+)/)
  return /\s/.test(first) ? first : rest ? `${first}: ${rest[1].trim()}` : title
}
const plain = text => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const isDone = goal => goal.parts.length > 0 && goal.parts.every(part => part.status === 'done')
const agentsOf = chat => [...(chat.main ? [{ id: `main-${chat.id ?? ''}`, name: 'The Main agent', ...chat.main }] : []), ...(chat.helpers ?? []).filter(one => !one.isDone).map(one => ({ ...one, name: `The agent ${quoted(one.name)}` }))]

/** Every piece of advice that holds now, the most pressing first. `learned` holds the titles of goals with a lesson written down. */
export function adviceFor({ scan, goals = [], verdicts = {}, chats = [], learned = [] }) {
  const found = []
  for (const agent of chats.flatMap(agentsOf)) {
    if (!agent.stuck) continue
    found.push({
      id: `tip-stuck-${agent.id}`.slice(0, 80),
      source: 'Your library · No fake fixes',
      title: 'Find the cause before trying again',
      why: `${agent.name} ran ${quoted(agent.stuck.what)} ${agent.stuck.times} times and it failed each time.`,
      more: 'Another attempt without a diagnosis is likely to fail too, or to hide the problem.',
      step: 'fix',
      ask: `${agent.name} ran the same step ${agent.stuck.times} times and it failed each time: "${agent.stuck.what}". Stop trying it again.`,
    })
  }

  // One piece of advice about all changes that touch the same files. A change that has a conflict already stands under "Blocked", and
  // one that is built on the other belongs with it: only what may still go wrong is said here.
  const pairs = (scan.collisions ?? [])
    .map(({ a, b, files, count }) => ({ files, one: scan.prs.find(pr => pr.number === a), other: scan.prs.find(pr => pr.number === b), shared: count ?? files.length }))
    .filter(({ one, other }) => one && other && ![one, other].some(pr => pr.isDraft || pr.inMain || conflictOf(pr) === 'yes') && one.into !== other.branch && other.into !== one.branch)
    .sort((first, second) => second.shared - first.shared)
  if (pairs.length) {
    const [{ one, other, shared }] = pairs
    const all = [...new Set(pairs.flatMap(pair => [pair.one.number, pair.other.number]))].sort((first, second) => first - second)
    const same = shared === 1 ? 'the same file' : `${shared} of the same files`
    found.push({
      id: `tip-files-${all.join('-')}`.slice(0, 80),
      source: 'Course path · Build in slices',
      title: `${all.length === 2 ? 'Two' : all.length} changes may conflict`,
      why: `${quoted(short(one.title))} and ${quoted(short(other.title))} both change ${same}. ${all.length === 2 ? 'Compare them before merging.' : 'Compare these two first.'}`,
      more: 'This is a risk, not a confirmed conflict: GitHub reports none yet. After you merge one of them, the others may need an update before they can be merged.',
      step: 'investigate',
      files: [...new Set(pairs.flatMap(pair => pair.files))].slice(0, 12),
      ask: `The pull requests are ${all.map(number => `#${number}`).join(', ')}. Start with #${one.number} and #${other.number}.`,
      go: 'git', goLabel: 'Compare changes in Git', isPair: true,
      prs: [one.number, other.number],
    })
  }

  for (const goal of goals) {
    if (goal.parts.length < BIG || goal.parts.some(part => part.status !== 'next') || SMALL_FIRST.test(goal.parts[0].name)) continue
    found.push({
      id: `tip-small-${goal.id}`,
      source: 'Your library · Try a small piece first',
      title: 'Build one small piece first',
      why: `${quoted(goal.title)} has ${goal.parts.length} parts and none has started.`,
      more: 'A small first piece shows whether the direction works before you pay for all of it.',
      step: 'plan',
      ask: `The goal "${goal.title}" (${goal.id}) has ${goal.parts.length} parts and none is started. Propose one small first piece that I can try myself. When I approve it, put it in the goal as its first part.`,
      goal: goal.title,
    })
  }

  const open = scan.prs.filter(pr => ['merge', 'review'].includes(placeOf(pr, verdicts, scan.prs).place))
  // One at a time, the oldest first: a review costs far more than reading.
  const unreviewed = open.filter(pr => placeOf(pr, verdicts, scan.prs).place === 'review').sort((one, other) => one.number - other.number)[0]
  // Both are about what to merge first: said once.
  if (open.length >= AT_ONCE && !pairs.length) {
    found.push({
      // Named after the oldest one: said once, and again only when that one is gone and there are still too many.
      id: `tip-finish-${Math.min(...open.map(pr => pr.number))}`,
      source: 'Course path · Build in slices',
      title: 'Review what is built before starting more',
      why: `${open.length} pull requests are built and not merged.`,
      more: 'Finishing one slice at a time keeps each review small and makes merge conflicts less likely.',
      ...(unreviewed ? { step: 'review', ask: `Review one change only: pull request #${unreviewed.number}, "${unreviewed.title}".` } : {}),
      go: 'git', goLabel: 'Review in Git',
      prs: open.map(pr => pr.number).sort((one, other) => one - other),
    })
  }

  const goal = goals.find(one => one.isAgreed && isDone(one) && isOver(one))
  if (goal && !learned.some(title => plain(title) === plain(goal.title))) {
    found.push({
      id: `tip-lesson-${goal.id}`,
      source: 'Your library · Learn from it (draft)',
      title: 'Record what you learned',
      why: `Every part of ${quoted(goal.title)} is done, and no lesson is recorded for it.`,
      more: 'Without one, the next goal can repeat the same mistake.',
      step: 'lesson',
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
