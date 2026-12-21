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

/** Where an open change stands: 'merge', 'review' or 'not-yet', by the same test as the merge guard. `why` says what is in the way. */
export function placeOf(pr, verdicts = {}) {
  const waits = waitsFor(pr.checks, verdictFor(verdicts[pr.number], pr.head))
  const why =
    conflictOf(pr) === 'yes' ? 'It changes the same lines as newer work.'
    : waits === 'checks-failed' ? 'Its automatic checks failed.'
    : waits === 'fix-first' ? 'The Checker asked for fixes.'
    : pr.isDraft ? 'Still a draft.'
    : waits === 'checks-running' ? 'Its automatic checks are running.'
    : waits === 'checks-unread' ? 'Its automatic checks could not be read.'
    : ''
  if (why !== '') return { place: 'not-yet', why }
  if (waits === 'could-not-check') return { place: 'review', why: 'The Checker could not check it.' }
  if (waits !== '') return { place: 'review', why: 'Nobody has checked its newest version yet.' }
  // Git has not said whether it fits: then it is not called ready.
  if (conflictOf(pr) === 'unknown') return { place: 'not-yet', why: 'Git has not said yet whether it fits.' }
  return { place: 'merge', why: 'Checked and safe. You can have it merged.' }
}

const quoted = text => `“${text}”`
const short = title => title.split(/[,:(]/)[0].trim() || title
const plain = text => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const isDone = goal => goal.parts.length > 0 && goal.parts.every(part => part.status === 'done')
const agentsOf = chat => [...(chat.main ? [{ id: `main-${chat.id ?? ''}`, name: 'The main agent', ...chat.main }] : []), ...(chat.helpers ?? []).filter(one => !one.isDone).map(one => ({ ...one, name: `The helper ${quoted(one.name)}` }))]

/** Every piece of advice that holds now, the most pressing first. `learned` holds the titles of goals with a lesson written down. */
export function adviceFor({ scan, goals = [], verdicts = {}, chats = [], learned = [] }) {
  const found = []
  const PLAN = 'The main agent says what it would do. Nothing starts before your yes.'

  for (const agent of chats.flatMap(agentsOf)) {
    if (!agent.stuck) continue
    found.push({
      id: `tip-stuck-${agent.id}`.slice(0, 80),
      source: 'Your library · No fake fixes',
      title: 'Stop and find the cause first',
      why: `${agent.name} ran the same step ${agent.stuck.times} times and it failed each time: ${quoted(agent.stuck.what)}.`,
      then: 'It stops trying, finds out why it fails, and tells you before it goes on.',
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
      title: 'Merge one of these before you go on with the other',
      why: `${quoted(short(one.title))} and ${quoted(short(other.title))} both change ${file}${files.length > 1 ? ` and ${files.length - 1} more` : ''}. Whichever is merged second may not fit any more.`,
      then: 'Git shows what each of the two changes.',
      go: 'git', goLabel: 'Compare in Git',
      prs: [a, b],
    })
  }

  // Before the first visitors, not at the start of the work: there it would only be in the way.
  const parts = scan.structure?.parts ?? []
  const isSite = !scan.kind || scan.kind.kind === 'website'
  const isOnline = parts.find(one => one.id === 'hosting')?.facts?.[0]?.is
  const isBuilt = scan.stages?.find(stage => stage.name === 'Build')?.isDone === true
  const missing = ['safety', 'checks', 'watching'].flatMap(id => (parts.find(one => one.id === id)?.facts ?? []).filter(fact => fact.is === false).map(fact => fact.text))
  if (isSite && isOnline === false && isBuilt && missing.length) {
    found.push({
      id: 'tip-launch',
      source: 'Launch checklists of Vercel, Supabase and Google',
      title: 'Add the protections before others can open it',
      why: `Not there yet: ${missing.slice(0, 2).join('; ')}${missing.length > 2 ? `; and ${missing.length - 2} more` : ''}.`,
      then: PLAN,
      ask: `Before this project goes online, these are missing: ${missing.join('; ')}. Tell me in plain words which of them matter for my project and what you would do. Start when I say yes.`,
    })
  }

  for (const goal of goals) {
    if (goal.parts.length < BIG || goal.parts.some(part => part.status !== 'next') || SMALL_FIRST.test(goal.parts[0].name)) continue
    found.push({
      id: `tip-small-${goal.id}`,
      source: 'Your library · Try a small piece first',
      title: 'Start with one small piece you can try',
      why: `${quoted(goal.title)} has ${goal.parts.length} parts and none is started. If the direction is wrong, only a small piece is wrong.`,
      then: PLAN,
      ask: `The goal "${goal.title}" (${goal.id}) has ${goal.parts.length} parts and none is started. Propose one small first piece that I can try myself, in plain words. When I say yes, put it in the goal as its first part and start with it.`,
      goal: goal.title,
    })
  }

  const open = scan.prs.filter(pr => placeOf(pr, verdicts).place !== 'not-yet')
  if (open.length >= AT_ONCE) {
    found.push({
      // Named after the oldest one: said once, and again only when that one is gone and there are still too many.
      id: `tip-finish-${Math.min(...open.map(pr => pr.number))}`,
      source: 'Seen in your open changes',
      title: 'Finish what is built before starting more',
      why: `${open.length} changes are built and not merged. The longer they wait, the more likely they no longer fit together.`,
      then: 'Git shows each one and what it still waits for.',
      go: 'git', goLabel: 'Look in Git',
    })
  }

  const goal = goals.find(one => one.isAgreed && isDone(one))
  if (goal && !learned.some(title => plain(title) === plain(goal.title))) {
    found.push({
      id: `tip-lesson-${goal.id}`,
      source: 'Your library · Learn from it (draft)',
      title: 'Write down what you learned',
      why: `Every part of ${quoted(goal.title)} is done, and no lesson is written down for it.`,
      then: 'The main agent asks how it went when you used it, and keeps only what you say.',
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
