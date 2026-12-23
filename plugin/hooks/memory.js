// What the Memory part of the page holds, and what the chat is asked when a button there is pressed.
// Plain JavaScript, because the browser reads it too (panel/memory.js is a link to it): the page shows and copies exactly what
// the plugin sends. A press carries only a verb and an id; every word is worked out here. Nothing here writes a file.
import { isOver as isGoalOver } from './outcome.js'


const text = value => (typeof value === 'string' ? value.trim() : '')
const bare = value => text(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const list = value => (Array.isArray(value) ? value : value ? [value] : []).map(text).filter(Boolean)

// Short, and the same for the same words: how the page and the plugin name one entry to each other.
export function idOf(kind, ...words) {
  let sum = 0x811c9dc5
  for (const char of words.join('|')) sum = Math.imul(sum ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0
  return `${kind}-${sum.toString(36)}`
}

/**
 * Which entry replaced which, only where the newer one names the older in its "Replaces" line: its date, its first words, or both.
 * A name that fits no entry, or more than one, connects nothing. Answers a map from the old entry's place to the new one's.
 */
export function replacedBy(entries) {
  const found = new Map()
  entries.forEach((one, at) => {
    const said = text(one.replaces)
    if (said === '') return
    const date = /\d{4}-\d\d-\d\d/.exec(said)?.[0] ?? ''
    const words = bare(said.replace(date, ''))
    const fits = entries.flatMap((old, index) => {
      if (index === at || (date !== '' && old.date !== date)) return []
      const names = [old.title, old.what, old.original].map(bare).filter(Boolean)
      return (words === '' ? date !== '' : names.some(name => name === words || (words.length >= 8 && name.startsWith(words)))) ? [index] : []
    })
    if (fits.length === 1) found.set(fits[0], at)
  })
  return found
}

const isOver = one => /^(no longer applies|replaced|superseded|dropped|inactive)/i.test(text(one.status))

const LESSON_PARTS = [['record', 'What you tested'], ['worked', 'What worked'], ['wrong', 'What went wrong'], ['change', 'What to do differently']]

/** Every entry of Memory, newest first; one without a date comes last. Nothing is guessed: a part that is empty was not recorded. */
export function entriesOf({ scan, posts = [], goals = [], lessons = [] }) {
  // A scan from before the separate fields has only date, what, why and not.
  const logged = (scan?.decisions?.entries ?? []).map(one => ({ ...one, title: text(one.title) || text(one.what), not: list(one.not), why: text(one.why) === 'reason not given' ? '' : text(one.why) }))
  const ids = logged.map(one => idOf('d', one.date, one.title, one.what, one.original ?? ''))
  const newer = replacedBy(logged)
  const older = new Map([...newer].map(([old, by]) => [by, old]))
  const decided = logged.map((one, at) => ({
    id: ids[at], kind: 'decision', date: one.date, title: one.title,
    // The title is not said a second time as the decision.
    summary: bare(one.what) === bare(one.title) ? '' : text(one.what),
    why: one.why, not: one.not, scope: text(one.scope), source: text(one.source), details: text(one.details), original: text(one.original),
    isCut: one.isCut === true, isKey: one.isKey === true, isActive: !newer.has(at) && !isOver(one), status: text(one.status),
    replaces: text(one.replaces), newer: newer.has(at) ? ids[newer.get(at)] : '', older: older.has(at) ? ids[older.get(at)] : '',
  }))
  const answered = posts.filter(post => post?.kind === 'decision' && post.answered && !post.closed).map(post => ({
    id: idOf('p', post.id), kind: 'answer', date: '', title: text(post.text), summary: `You answered: ${text(post.answered)}`, answer: text(post.answered),
    context: text(post.context), advice: [text(post.advice), text(post.reason)].filter(Boolean).join(': '),
  }))
  const learned = lessons.filter(one => one && typeof one.goal === 'string').map(one => ({
    id: idOf('l', String(one.at ?? ''), one.goal, ...[text(one.title)].filter(Boolean)), kind: 'lesson', date: String(one.at ?? '').slice(0, 10), title: text(one.title) || text(one.goal), goal: text(one.goal),
    // The decision it is about, by the title it was recorded with.
    about: decided.find(old => text(one.decision) && bare(old.title) === bare(text(one.decision)))?.id ?? '',
    summary: text(one.change) || text(one.wrong) || text(one.worked), change: text(one.change), became: list(one.became),
    parts: LESSON_PARTS.map(([key, label]) => [label, text(one[key])]).filter(([, value]) => value),
  }))
  const lessonOf = title => learned.find(one => bare(one.goal) === bare(title))?.id ?? ''
  const finished = [
    ...goals.filter(goal => goal.parts?.length > 0 && isGoalOver(goal))
      .map(goal => ({ id: `g-${goal.id}`, kind: 'done', date: goal.verified ? new Date(goal.verified.at).toLocaleDateString('sv-SE') : '', title: text(goal.title), summary: text(goal.verified?.summary) || goal.parts.map(part => part.name).join(', '), parts: goal.parts.map(part => text(part.name)), lesson: lessonOf(goal.title) })),
    ...(scan?.tasks ?? []).filter(task => task.isDone)
      .map(task => ({ id: `t-${task.number}`, kind: 'done', date: text(task.doneOn), title: text(task.title), summary: text(task.doneWhen), number: task.number, parts: [], lesson: lessonOf(task.title) })),
  ]
  return [...decided, ...answered, ...learned, ...finished].sort((one, other) => (other.date || '0').localeCompare(one.date || '0'))
}

/** One entry as context for any chat: only what is recorded, and what is not says so. */
export function contextOf(name, entry, entries = []) {
  const title = id => entries.find(one => one.id === id)?.title ?? ''
  const rows = {
    decision: () => [
      `Decision${entry.date ? ` (${entry.date})` : ''}: ${entry.title}`,
      entry.summary && `Details: ${entry.summary}`,
      `Why: ${entry.why || 'not recorded'}`,
      entry.not.length > 0 && `Ruled out: ${entry.not.join('; ')}`,
      entry.scope && `Scope: ${entry.scope}`,
      entry.source && `Source: ${entry.source}`,
      `Status: ${entry.isActive ? 'active' : entry.newer ? `replaced by "${title(entry.newer)}"` : entry.status}`,
      entry.original && `Original text: ${entry.original}`,
    ],
    answer: () => [`Question: ${entry.title}`, `Answer: ${entry.answer}`, entry.context && `Context: ${entry.context}`],
    lesson: () => [`Lesson from "${entry.goal}": ${entry.title}`, ...entry.parts.map(([label, value]) => `${label}: ${value}`)],
    done: () => [`Completed${entry.date ? ` (${entry.date})` : ''}: ${entry.title}${entry.number ? ` (task #${entry.number})` : ''}`, entry.number && entry.summary && `Done when: ${entry.summary}`, entry.parts.length > 0 && `Parts: ${entry.parts.join(', ')}`],
  }[entry.kind]()
  return [`Context from the project memory of ${name}.`, ...rows].filter(Boolean).join('\n')
}

// Words that say what to do, or nothing at all, not what it is about.
const PLAIN = new Set(`the and for with that this from into onto over under about after before then than when what why how who which where while
you your yours her she his him our ours its it's they them their there here have has had was were are been being will would should could can may might must
not don't doesn't isn't but also just only still more most much many some any all each every other another same again now new old one two three first last next
make makes made making add adds added adding change changes changed changing fix fixes fixed update updates updated use uses used using want wants need needs let lets get gets give gives
show shows shown showing put set keep keeps kept move moved look looks like see think please help start stop open opens opened close go goes going come work works working build builds built building create created
redesign improve better best good nice right wrong thing things way ways part parts kind lot bit page pages app site website project feature user users people person button buttons
chat claude agent agents decision decisions decide decided reason given instead without within between because so too very really yes okay sure thanks tell say says said ask asks asked
file files code line lines docs time day days today done does did doing run runs try left side top small big full real own actually currently`.split(/\s+/))
const stem = word => (word.length > 4 ? word.replace(/ies$/, 'y').replace(/(?:ing|ed)$/, '').replace(/([^s])s$/, '$1').replace(/e$/, '') : word.length === 4 ? word.replace(/([^s])s$/, '$1') : word)
const wordsOf = value => new Map([...text(value).replace(/https?:\/\/\S+/g, ' ').toLowerCase().matchAll(/[a-z0-9][a-z0-9']{2,}/g)].map(([word]) => word).filter(word => !PLAIN.has(word) && !/^\d+$/.test(word)).map(word => [stem(word), word]))

// What a chat can be given: a decision that still applies, or a lesson.
const canRecall = one => (one.kind === 'decision' && one.isActive) || one.kind === 'lesson'

/** More than this at once is a list to read, not help. */
export const RELATED_MAX = 3

/**
 * The active decisions and lessons a message is about, best first, each with the words both share. Only words are compared, no meaning: a message
 * in another language finds what it names in English, and the chat looks up the rest by title. Rare words count more than common ones;
 * one shared word is enough only when it stands in the title or the scope and few entries have it.
 */
export function relatedTo(message, entries) {
  const active = entries.filter(canRecall)
  const asked = wordsOf(message)
  if (asked.size === 0 || active.length === 0) return []
  const known = active.map(one => ({ one, name: wordsOf(`${one.title} ${one.scope ?? ''}`), body: wordsOf([one.summary, one.why, one.goal, ...(one.not ?? [])].filter(Boolean).join(' ')) }))
  const often = word => known.filter(({ name, body }) => name.has(word) || body.has(word)).length
  const weight = new Map([...asked.keys()].map(word => [word, Math.log(1 + active.length / Math.max(1, often(word)))]))
  const isRare = word => often(word) <= Math.max(3, active.length * 0.12)
  // A long message names much in passing, so it has to share more.
  const least = asked.size > 40 ? 3 : asked.size > 12 ? 2 : 1
  return known.map(({ one, name, body }, at) => {
    const inName = [...asked.keys()].filter(word => name.has(word))
    const inBody = [...asked.keys()].filter(word => !name.has(word) && body.has(word))
    const fits = inName.length >= least && (inName.length + inBody.length >= 2 || inName.some(isRare))
    const score = inName.reduce((sum, word) => sum + 3 * weight.get(word), 0) + inBody.reduce((sum, word) => sum + weight.get(word), 0)
    return { entry: one, words: [...inName, ...inBody].slice(0, 4).map(word => asked.get(word)), score: fits ? score : 0, at }
  }).filter(({ score }) => score > 0).sort((one, other) => other.score - one.score || one.at - other.at)
    .filter(({ score }, _, all) => score >= all[0].score * 0.45).slice(0, RELATED_MAX).map(({ entry, words }) => ({ entry, words }))
}

/** The entry a chat means by a title it was given: the same words, or the only one that starts with them. */
export function entryNamed(title, entries) {
  const asked = bare(title)
  if (asked === '') return undefined
  const known = entries.filter(canRecall)
  const starts = known.filter(one => bare(one.title).startsWith(asked) || asked.startsWith(bare(one.title)))
  return known.find(one => bare(one.title) === asked) ?? (starts.length === 1 ? starts[0] : undefined)
}

/** One entry on one line, with its reason and what was ruled out: what a chat reads. */
export const lineOf = one => [
  `${one.date ? `${one.date} · ` : ''}${one.title}`, one.summary && `${one.kind === 'lesson' ? 'Lesson' : 'Decision'}: ${one.summary}`,
  one.kind === 'decision' && `Why: ${one.why || 'not recorded'}`, one.not?.length > 0 && `Ruled out: ${one.not.join('; ')}`,
].filter(Boolean).join(' · ')

// The page's own tools, as the chat knows them.
const RECALL = 'mcp__vibe-team__recall'
const POST = 'mcp__vibe-team__post'
// A log can be long. The titles together stay under about 2,000 tokens.
const TITLES_MAX = 120

/** The active decisions a chat was not given in full when it opened, as titles: it can tell which matter in any language. */
export function olderText(entries, given = 20) {
  const older = entries.filter(one => one.kind === 'decision' && one.isActive).slice(given).filter(one => !one.isKey)
  if (older.length === 0) return ''
  return `- Older decisions that still apply, as titles only. When a task touches one, read it first with ${RECALL}:\n  ${older.slice(0, TITLES_MAX).map(one => one.title).join(' | ')}${older.length > TITLES_MAX ? `\n  ${older.length - TITLES_MAX} more are only in docs/DECISIONS.md.` : ''}`
}

/** What was learned, newest first. All of it is given at the start: a mistake is repeated by a chat that did not know to ask. */
export function lessonsText(entries, most = 12) {
  const known = entries.filter(one => one.kind === 'lesson')
  if (known.length === 0) return ''
  return `- Lessons from earlier work here. Apply one where it fits, without being asked:\n${known.slice(0, most).map(one => `  ${one.title}${one.change && bare(one.change) !== bare(one.title) ? `: ${one.change.slice(0, 240)}` : ''}`).join('\n')}${known.length > most ? `\n  Older ones, as titles for ${RECALL}: ${known.slice(most, 60).map(one => one.title).join(' | ')}` : ''}`
}

/** What the chat is told with a message that shares words with past decisions. */
export const relatedText = found => [
  '- From the project memory, because this message shares words with them. Judge which apply:',
  ...found.map(({ entry }) => `  ${lineOf(entry).slice(0, 700)}`),
  '  When none applies, do not mention them.',
].join('\n')

/**
 * Said with every message while a decision applies: a list given once, at the start, was read and then not followed.
 * A request for the opposite alone is not a yes: she may not remember what was decided, or why.
 */
export const KEEP_DECISIONS = `- Before you change anything for this message, by an edit or a command, compare it with each decision above and earlier in this chat that still applies.
  It goes against one, also in a detail such as a number, a word or a place: change nothing yet, also not the part that fits and not the decision log. Ask once with ${POST}, as a decision with two options: keep it, or replace it. Its context says what was decided and the reason in that entry, or that no reason was recorded; say the same in the chat, in the language of her message. This holds for a small change too.
  The yes is a message that shows she knows the earlier decision and wants to replace it (it names or refers to it, and says so), or that answers your question. A request for the opposite is not the yes by itself, also with words such as "from now on" or "no longer". On her yes, do it, and in the same work add the new entry to docs/DECISIONS.md with Replaces. Do not ask again.
  One applies and nothing goes against it: follow it, and say in one line of your answer which one and how.
  None applies: do the work and say nothing about decisions, also not that none applies.`

/** The same for a button on the page. It stands in the message, where she can see it, so it is short. */
export const KEEP_PRESSED = `- Decisions apply to a button as to a typed request. Before you change anything, compare this with each active one. It goes against one: change nothing, also not the log, and ask once with ${POST} (keep it, or replace it), with what was decided and its reason, or that none was recorded, as context. The yes is only a press that answers that question or names the decision to replace, never the title or description of the work. On that yes, record the new one with Replaces and do not ask again.`

const HOW = {
  decision: 'Keep to it unless I decide otherwise.', answer: 'Keep to it unless I decide otherwise.',
  lesson: 'Apply it where it fits.', done: 'Build on it instead of doing it again.',
}
// askOf puts the folder of this copy of Tiny PM here.
const HOME = 'VIBE_TEAM_HOME'
const GUIDE = `${HOME}/plugin/guides`
const LESSONS = `${HOME}/panel/lessons.json`
const SAVE = 'Show me the entry first and save it only when I say yes.'

/** Where a lesson can go, and what each choice means. The page shows this beside the button. */
export const LESSON_GOALS = [
  { verb: 'rule', label: 'Make it a project rule', done: 'Project rule', where: 'Applies to this project. Added to CLAUDE.md, which every chat here reads.' },
  { verb: 'technique', label: 'Save it as a technique', done: 'Technique', where: 'Applies to all your projects. Added to your techniques library.' },
  { verb: 'check', label: 'Make it an automated check', done: 'Automated check', where: 'Applies to this project. A test that fails when the mistake happens again.' },
]

// What each button asks. `on` is the kind of entry it belongs to; without it the button is about the whole log.
const ASKS = {
  use: { label: 'Use this in Claude', on: ['decision', 'answer', 'lesson', 'done'],
    ask: (one, all, name) => `${one.isActive === false ? 'This decision no longer applies. Use it only as background.' : `Use this in what we do next. ${HOW[one.kind]}`} Start nothing now: confirm in one line. No report is needed.\n\n${contextOf(name, one, all)}` },
  edit: { label: 'Edit', on: ['decision', 'lesson'],
    ask: one => one.kind === 'lesson'
      ? `I want to change the lesson "${one.title}" (from "${one.goal}") in ${LESSONS}. Ask me what to change. ${SAVE}`
      : `I want to change the entry ${named(one)} in the decision log. Ask me what to change. Follow ${GUIDE}/decisions.md. ${SAVE}` },
  why: { label: 'Ask why', on: ['decision'], fits: one => one.why === '',
    ask: one => `The decision log has no reason for ${named(one)}. Ask me for it in one question. Do not suggest a reason of your own; if I don't know, change nothing. Follow ${GUIDE}/decisions.md. ${SAVE}` },
  key: { label: 'Mark as key', on: ['decision'], fits: one => !one.isKey,
    ask: one => `Mark ${named(one)} as a key decision in the decision log, with the line "Key: yes". Follow ${GUIDE}/decisions.md. ${SAVE}` },
  unkey: { label: 'Remove the key mark', on: ['decision'], fits: one => one.isKey,
    ask: one => `Remove the line "Key: yes" from ${named(one)} in the decision log. Change nothing else in it. ${SAVE}` },
  short: { label: 'Suggest a short version', on: ['decision'],
    ask: one => `The entry ${named(one)} in the decision log is long. Suggest a short version, as "Short versions" in ${GUIDE}/decisions.md says. ${SAVE}` },
  replace: { label: 'Replace this decision', on: ['decision'], fits: one => one.isActive,
    ask: one => `I want to replace ${named(one)}. Ask me what I want instead and why. Keep the old entry and add a new one with a "Replaces:" line, as ${GUIDE}/decisions.md says. ${SAVE} Change no code before that.` },
  ...Object.fromEntries(LESSON_GOALS.map(goal => [goal.verb, { label: goal.label, on: ['lesson'], fits: one => one.change !== '' && !one.became.includes(goal.verb), ask: one => {
    const mark = `Then add "${goal.verb}" to the "became" list of this lesson in ${LESSONS}.`
    const from = `The lesson "${one.title}" (from "${one.goal}") says: "${one.change}".`
    return {
      rule: `${from} Make it a rule of this project. Propose one line for its CLAUDE.md and add it only when I say yes. ${mark}`,
      technique: `${from} Make it a technique for all my projects. Draft it for ${HOME}/library/techniques.md in the format of that file and show it to me. Add it, as approved, only when I say yes. ${mark}`,
      check: `${from} Make it an automated check in this project. First say whether a computer can decide it; if not, say so and suggest a project rule. Otherwise describe the check, build it when I say yes, and show it failing once on the old mistake. ${mark}`,
    }[goal.verb]
  } }])),
  add: { label: 'Add decision', ask: () => `I want to record a decision. Ask me in one message what I decided, why, what else I considered and which feature it applies to. Then write the entry as ${GUIDE}/decisions.md says. ${SAVE}` },
  titles: { label: 'Suggest short versions', fits: all => untitled(all).length > 0,
    ask: all => `${untitled(all).length} entries in the decision log have no short version. Suggest one for each, as "Short versions" in ${GUIDE}/decisions.md says. Keep the original text and save only the rows I approve.` },
  review: { label: 'Review completed work', fits: all => all.some(one => one.kind === 'done'),
    ask: all => {
      const open = all.filter(one => one.kind === 'done' && !one.lesson)
      const names = open.slice(0, 12).map(one => `"${one.title}"`).join(', ')
      return `Review completed work with me. ${open.length ? `Completed, without a lesson yet: ${names}${open.length > 12 ? ` and ${open.length - 12} more` : ''}.` : 'All of it has a lesson already, so ask me what I want to look at again.'} Follow "Learn from it" in ${GUIDE}/finish.md: suggest the one most worth reviewing and ask what I tried and what happened. Save a lesson only when I say yes.`
    } },
}

const named = one => `"${one.title}" (${one.date})`
const untitled = all => all.filter(one => one.kind === 'decision' && one.isCut)

/**
 * What a press asks the chat: `post` is "use:d-1abc" for one entry, "add" for the whole log. Null when the button does not fit what is
 * recorded now, so a press about something that is gone does nothing.
 */
export function askOf(post, { scan, entries, home = 'TINY_PM' }) {
  const [verb, id] = String(post ?? '').split(/:(.*)/s)
  const button = Object.hasOwn(ASKS, verb) ? ASKS[verb] : undefined
  if (!button || !scan?.path) return null
  const entry = button.on ? entries.find(one => one.id === id) : entries
  if (!entry || (button.on ? !button.on.includes(entry.kind) : id !== undefined)) return null
  if (button.fits && !button.fits(entry)) return null
  return { label: button.label, text: `In ${scan.path}: ${button.ask(entry, entries, scan.project)}`.replaceAll(`${HOME}/`, `${home}/`) }
}
