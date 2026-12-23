// A result handed over for review: what a chat may say about it, and what a chat is told about the owner's answer.
// The copy is made by scripts/reviews.py. What the owner answers is written by the page's server alone: no tool here says yes for them, and the plain ways around that are refused.
import type { EngineInterface } from 'claude-code'

import type { Click, Goal, LookChecks, LookWait } from '../types'

export const SENTENCES = 3
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const texts = (value: unknown, max: number) => (Array.isArray(value) ? value : typeof value === 'string' ? [value] : []).map(one => text(one, max)).filter(one => one !== '')
const SENTENCE = /[.!?]+(?=\s|$)|[。！？]+/
/** How many sentences are in a few lines. A line without a full stop is one. */
export const sentences = (lines: string[]) => lines.flatMap(line => line.split(SENTENCE).filter(part => part.trim() !== '')).length

// Words that praise or compare for the reader. What a computer can see; the rest is asked of the chat in words.
const JUDGES = /\b(better|nicer|calmer|cleaner|clearer|simpler|smoother|prettier|friendlier|improved?|improves|improvements?|enhanced?|beautiful|gorgeous|stunning|elegant|polished|modern|delightful|amazing|awesome|great|perfect|perfectly|excellent|fantastic|lovely|sleek|intuitive|seamless)\b|更(好|美|清晰|简洁|漂亮)|完美|优雅|精美/i
export const judging = (title: string) => JUDGES.exec(title)?.[0] ?? ''

// Another agent is no expert, whatever it is called.
const AGENT = /\b(ai|a\.i\.|agent|assistant|bot|claude|gpt|gemini|llm|model|checker|tester|consultant|coordinator|builder|helper)\b/i
const COMPARED = /compar|match|same|identical|equal|differ|agree|correct|against|对照|一致|相同|核对/i
const objectOf = (value: unknown) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null)

/** What was checked, each with its evidence. A string says why it cannot stand. */
function checksFrom(input: unknown): LookChecks | string {
  const given = objectOf(input) ?? {}
  const checks: LookChecks = {}
  const works = objectOf(given.works)
  if (works) {
    const how = text(works.how, 240)
    if (how.length < 12) return 'checks.works needs how: what was tried in the result, and what was seen.'
    checks.works = { passed: works.passed === true, how }
  }
  const facts = objectOf(given.facts)
  if (facts) {
    const [how, source] = [text(facts.how, 240), text(facts.source, 160)]
    if (source === '' || !COMPARED.test(how)) return 'checks.facts needs source, and how: which facts were compared with it and whether they match. Opening the source is not a check.'
    checks.facts = { passed: facts.passed === true, how, source }
  }
  const expert = objectOf(given.expert)
  if (expert) {
    const [who, said] = [text(expert.who, 80), text(expert.said, 240)]
    if (who === '' || said === '' || AGENT.test(who)) return 'checks.expert is for a person who knows the subject: who, and what they said. An agent is not an expert.'
    checks.expert = { who, said }
  }
  return checks
}

export type Handed = { title: string; asked: string; changed: string[]; problems: string[]; files: string[]; address: string; screen: string; changes: string; checks: LookChecks; isRequired?: boolean; part?: LookWait['part']; said: string }

/** One call of the tool, read. `why` says what is missing; nothing is kept then. `typed` are the owner's own last messages. */
export function handedFrom(input: Record<string, unknown>, goal: Goal | undefined, typed: string[] = []): { handed?: Handed; why?: string } {
  const title = text(input.title, 80)
  const changed = texts(input.changed, 240)
  const changes = text(input.changes, 20)
  const [asked, files, address] = [text(input.asked, 240), texts(input.files, 400), text(input.address, 400)]
  if (title === '') return { why: 'title is missing: name what was changed, such as "Today page: new layout".' }
  const praise = judging(title)
  if (praise !== '') return { why: `the title judges the result ("${praise}"). Name what was changed and leave the judgment to her, such as "Today page: new layout".` }
  if (asked === '' && changes === '') return { why: 'asked is missing: what she asked for, in one line.' }
  if (changed.length === 0) return { why: 'changed is missing: what is different now, in one to three sentences.' }
  const long = sentences(changed)
  if (long > SENTENCES) return { why: `changed has ${long} sentences, and ${SENTENCES} is the most. Say only what she will notice.` }
  if (files.length === 0 && address === '') return { why: 'there is nothing to look at. Send a page, picture, PDF or text in files, or the local address where it runs.' }
  const checks = checksFrom(input.checks)
  if (typeof checks === 'string') return { why: checks }
  const number = Number(input.part)
  if (input.part !== undefined && !goal?.parts[number - 1]) return { why: goal ? `part is a number from 1 to ${goal.parts.length} of "${goal.title}".` : 'part names a part of a goal, and no goal is on the page.' }
  // Without a part named, the only one under way. A new version keeps the part it had.
  const doing = (goal?.parts ?? []).flatMap((part, index) => (part.status === 'doing' ? [index + 1] : []))
  const at = input.part !== undefined ? number : changes === '' && doing.length === 1 ? doing[0] : undefined
  const said = typeof input.said === 'string' ? input.said.trim() : ''
  if (said !== '' && !isTyped(said, typed)) return { why: 'said must be her own words in whole sentences, exactly as she typed them in this chat. Leave it out when she wrote on the page: her words are there already.' }
  return {
    handed: {
      title, asked, changed, problems: texts(input.problems, 240).slice(0, 4), files: files.slice(0, 12), address, screen: input.screen === 'phone' ? 'phone' : '', changes, checks, said: said.slice(0, 1000),
      ...(typeof input.required === 'boolean' ? { isRequired: input.required } : {}),
      ...(goal && at !== undefined ? { part: { goal: goal.id, number: at, name: goal.parts[at - 1]?.name ?? '' } } : {}),
    },
  }
}

const plain = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase()
// Whole sentences only: "good" cut out of "this is not good" is not what she said.
const spoken = (value: string) => value.split(/[.!?。！？\n]+/).map(plain).filter(one => one !== '')
export const isTyped = (said: string, typed: string[]) => {
  const words = spoken(said)
  return words.length > 0 && typed.some(one => { const all = spoken(one); return all.some((_, at) => words.every((word, index) => all[at + index] === word)) })
}

export const NOT_YOURS = 'Blocked by Tiny PM: only the owner answers a review, with a press on the page. Show the result with mcp__vibe-team__result and wait for the answer. Do not do it another way.'
/** A command, an edit or a script in a browser that would answer a review for the owner. It stops the plain ways, not a program made to get around it. */
export function answersForOwner(input: Record<string, unknown>): boolean {
  const path = String(input.file_path ?? input.notebook_path ?? '')
  if (/(^|\/)panel\/looks\/[^/]+\/(answers|reviews)\.json$/.test(path)) return true
  const command = typeof input.command === 'string' ? input.command : ''
  if (/\blooks\b[^\n]*\banswers\.json/.test(command) || (/\b8770\b/.test(command) && /[/'"`]review\b/.test(command))) return true
  return String(input.tool ?? '').endsWith('javascript_tool') && /data-say|\bsay\b['"`]?\s*:\s*['"`]good/.test(String(input.text ?? ''))
}
// Only what the owner typed in this chat. A press, another agent and a tool never come here.
const typedHere: string[] = []
export const noteTyped = (message: string) => { typedHere.splice(0, Math.max(0, typedHere.length - 11)); typedHere.push(message.slice(0, 8000)) }
export const typedLately = () => [...typedHere]

export type Saved = { ok: boolean; why?: string; id?: string; version?: number; isRequired?: boolean; noPicture?: string; missed?: number; isJoined?: boolean }

async function script($: EngineInterface, argv: string[], timeoutMs: number) {
  const ran = await $.process.run(['python3', '-B', `${$.plugin.root}/scripts/reviews.py`, ...argv], { timeoutMs })
  return JSON.parse(ran.stdout) as unknown
}
/** Makes the copy. A picture of a running app takes up to a minute. */
export async function saveResult($: EngineInterface, handed: Handed, from: { project: string; cwd: string; chat: string; link: string }): Promise<Saved> {
  return script($, ['save', JSON.stringify({ ...handed, ...from })], 120_000).then(found => found as Saved, (): Saved => ({ ok: false, why: 'the copy could not be made. Try once more.' }))
}

/** The reviews that hold up a part, read from what the owner really pressed. Null when that could not be read: then nothing is let go. */
export async function waitsIn($: EngineInterface, project: string) {
  return script($, ['waits', project], 20_000).then(found => (Array.isArray(found) ? (found as { id: string; goal: string; number: number; name: string }[]) : null), () => null)
}

/** What the chat is told after it handed something over. */
export const handedWords = (saved: Saved, handed: Handed) =>
  [
    `On the Tiny PM page as version ${saved.version} of ${saved.id}. Only she can say yes to it, on the page.`,
    saved.isJoined ? 'It is the same result as before, so it stands there as a new version.' : '',
    saved.noPicture ? `No picture of the address was saved: ${saved.noPicture}. The page says so. If you can, save one yourself and hand it over in files.` : '',
    saved.missed ? `${saved.missed} of the files the page names could not be saved, so its copy may look different.` : '',
    saved.isRequired ? (handed.part ? 'She asked to see it before it is used: only the parts after this one wait. Go on with everything else.' : 'She asked to see it before it is used: do not use it until she says yes, and go on with everything else.') : 'It holds nothing up: go on.',
  ].filter(line => line !== '').join(' ')

/** Told to the chat when a part may go on, because she said yes to what it waited for. */
export const goOnWords = (click: Click, title: string) =>
  `She said yes to the design of version ${click.version} of review ${click.postId}, "${title}". What waited for it can go on now. It is a yes to the design only: whether it works and whether its facts are right is still open where the page says so, and it is no yes to a merge or a release.`
