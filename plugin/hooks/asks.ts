// The questions she types under "Ask Tiny PM", the second opinions she asks for, and the answers that come back to the same place. Words only: nothing here runs or asks anything.
import { cut } from './cards'
import { isWork } from './requests'
import type { Ask, Click, Scan } from '../types'

const TABS = { now: 'Now', structure: 'Structure', git: 'Git', tests: 'Tests', review: 'Memory' } as const
const MOST = 10
const LONGEST = 300
export const ANSWER_MAX = 1500
// A question she decides on is read at a glance.
export const QUESTION_MAX = 80

/** Her question from the page, or null. The server checked it too: this file can be written by others. */
export function askFrom(click: Click): Ask | null {
  const text = typeof click.text === 'string' ? click.text.replace(/\s+/g, ' ').trim() : ''
  if (text.length < 2 || text.length > LONGEST) return null
  const at = click.at ?? Date.now()
  return { id: `q-${at}`, tab: Object.hasOwn(TABS, click.tab ?? '') ? (click.tab as Ask['tab']) : 'now', text, at }
}

/** A second opinion on an answered question, never on the Consultant's own answer. One that failed can be asked again, in the same place: only the Consultant's answer uses it up. */
export function secondFrom(asks: Ask[], id: string, isUnderWay: (ask: Ask) => boolean, at = Date.now()): Ask | null {
  const first = asks.find(one => one.id === id)
  if (!first?.answer || first.of !== undefined || first.by === 'consultant') return null
  const before = asks.find(one => one.of === id)
  if (before && (before.answer ? before.by === 'consultant' : isUnderWay(before))) return null
  return { id: before?.id ?? `q-${at}`, tab: first.tab, text: first.text, at, of: first.id }
}

const NEW_MS = 20_000
/** Still coming: just sent, waiting behind other work of an open chat, or being answered there. */
export const isComing = (ask: Ask, isOpen: boolean, isWorking: boolean, now = Date.now()) =>
  !ask.answer && !ask.failed && (now - ask.at < NEW_MS || (isOpen && (ask.startedAt !== undefined || isWorking)))

/** The questions a turn is about: its first message names them. */
export const asksIn = (text: string) => [...text.matchAll(/\breplyTo "(q-\d{1,16})"/g)].map(found => found[1] ?? '')
export const startAsks = (asks: Ask[], ids: string[], chat: string) =>
  asks.map(one => (ids.includes(one.id) && !one.answer ? { ...one, chat, startedAt: Date.now(), failed: undefined } : one))

export const CLOSED = 'The chat closed before the answer.'
/** Why a turn ended, as the app says it, in words for the page. */
export const whyFailed = (reason: unknown) =>
  reason === 'aborted' ? 'It was stopped before the answer.'
  : reason === 'error' || reason === 'refusal' ? 'Claude returned an error before the answer.'
  : 'The main agent finished without an answer here. Check the chat.'
export const failAsks = (asks: Ask[], isOver: (ask: Ask) => boolean, why: string) =>
  asks.map(one => (!one.answer && !one.failed && isOver(one) ? { ...one, failed: why } : one))

export const keepAsk = (asks: Ask[], ask: Ask) => [...asks.filter(one => one.id !== ask.id), ask].slice(-MOST)

// Her words travel as a quoted text with what they are, so a question never reads as an order.
export const askWords = (scan: Scan, ask: Ask) =>
  [
    `She typed a question on the ${TABS[ask.tab]} part of the page, about ${scan.project} (${scan.path}). Her words: ${JSON.stringify(ask.text)}`,
    'It is a question to answer, not work to start: change no file, merge nothing, and do not add a decision to the page for it.',
    'Answer it yourself, after reading what in the project bears on it. Call the vibe-team:consultant helper only when her words name the Consultant, and then wait for its answer in this turn.',
    `Then send the answer with mcp__vibe-team__post: replyTo "${ask.id}", and as text at most 5 sentences in the language she wrote in. It appears where she asked. Write it as an experienced engineer advising a product manager: the answer first, then the trade-off in one or two sentences, about this project. Recommend only what it needs now; when it needs nothing, say so. When the files show something more serious than what she asked, lead with that. Name the technique from TINY_PM/library/techniques.md it comes from, and say when it is a draft; when it comes from none, name none. Say "you". Keep what you saw in the files apart from what you assume and what you cannot know. Send the parts of the advice apart as well, so she can hand it over without typing it again: reason (the trade-off), source (the technique), detail (the files it is about, separated by commas), and next (the one step that would follow) only when there is something to do. The standard is TINY_PM/plugin/guides/writing.md.`,
  ].join('\n')

// The Consultant gets her question, not the first answer: an opinion that read the first one is not a second one.
export const secondWords = (scan: Scan, ask: Ask) =>
  [
    `She asked for a second opinion from the Consultant on a question about ${scan.project} (${scan.path}). Her words: ${JSON.stringify(ask.text)}`,
    'It is a question to answer, not work to start: change no file, merge nothing, and do not add a decision to the page for it.',
    'Have the vibe-team:consultant helper answer it: give it her words, the project path, the part of the page she asked from and what you know of the project, but not the answer you or anyone gave before, so its opinion is its own. Run it in the foreground and wait for its answer in this turn: not in the background.',
    `Then send its answer as it stands with mcp__vibe-team__post: replyTo "${ask.id}", text, and reason, source, detail and next when it gave them. Do not add your own view to it. If it is too long to send, have the helper shorten it, not you. If the helper cannot run, send that as the text, and do not answer in its place.`,
  ].join('\n')

type Came = Pick<Ask, 'reason' | 'source' | 'files' | 'next'>
/** An answer that stands is never lost: a later one from the same agent is added under it, and the main agent's never replaces the Consultant's. */
export const answer = (asks: Ask[], id: string, text: string, by: Ask['by'], came: Came = {}, isUnsure = false) =>
  asks.map(one => {
    if (one.id !== id || (one.answer && one.by === 'consultant' && by !== 'consultant')) return one
    const given = { by, answeredAt: Date.now(), failed: undefined, isUnsure: isUnsure || undefined }
    if (!one.answer || one.by !== by) return { ...one, ...given, answer: text, ...came }
    const said = Object.fromEntries(Object.entries(came).filter(([, value]) => value)) as Came
    return { ...one, ...given, ...said, answer: one.answer.includes(text) ? one.answer : `${one.answer}\n\nAdded later: ${text}` }
  })

// How a reply says that work waits for her yes without asking it as a question.
const WAITS_FOR_YES = /\b(?:say|reply|answer|type|send)\s+["“']?(?:yes|go|ok)\b|\b(?:once|when|as soon as|until|after)\s+you(?:['’]ve)?\s+(?:say\s+yes|said\s+yes|agree|approve|confirm)|(?:你|您)?(?:说|回复|回)\s*[“"「]?(?:好|可以|yes|ok|确认|开始)/i
// "No need to say yes" waits for nothing, and "after you said yes, I merged it" is over.
const NO_YES_NEEDED = /\b(?:no need|need not|needn['’]?t|(?:don['’]?t|do not) (?:have|need) to|without)\b|不用|不需要|无需|不必/i
const STILL_TO_COME = /\b(?:i['’]ll|will|won['’]?t|can|wait|waiting)\b|就|再|会|等/i
// A polite ending is not a question that anything waits for.
const SMALL_TALK = /\banything else\b|\bwhat(?:['’]s| is) next\b|\bwhat (?:do|would|should) (?:you|we|i) (?:want|like)?\s*(?:me |us )?(?:to )?(?:build|change|do|work on|start)\b[^?]*\b(?:first|next|today|now)\b|还有(?:什么|别的|其他)|接下来(?:想|要)?(?:做|干)?什么/i
const YES_OR_NO = /^(?:(?:so|then|and|ok|okay)[, ]+)?(?:should i|shall i|do you want|want me|would you like|may i|can i|could i|is (?:that|this|it) (?:ok|okay|fine|right)|are you (?:ok|okay|happy)|ready (?:for me )?to|(?:需要|要|想要|想让|可以让)我|要不要|可以(?:开始|合并|提交)?吗)/i
const EITHER_OR = /\bor\b|还是/i
const LIST = /^\s*(?:[-*•]|\d+[.)])\s/

/** The question a reply leaves her with, for a chat without the app's question box (a terminal). Buttons only when yes or no answers it. Null when it asks nothing. */
export function closingAsk(answer: string): { text: string; options: string[]; isForYes: boolean } | null {
  const blocks = answer.replace(/```[\s\S]*?(?:```|$)/g, '').split(/\n\s*\n/).map(block => block.trim()).filter(block => block !== '')
  // The choices listed under a question belong to it.
  while (blocks.length > 1 && blocks.at(-1)!.split('\n').every(line => LIST.test(line) || /^\s{2,}\S/.test(line))) blocks.pop()
  const lines = (blocks.at(-1) ?? '').split('\n').filter(line => !LIST.test(line) && !line.trim().startsWith('|') && !line.trim().startsWith('>'))
  const last = lines.join(' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`#]|__/g, '').replace(/\s+/g, ' ').trim()
  const sentences = last.split(/(?<=[.!?]["”’)]?)\s+|(?<=[。！？])/).map(one => one.trim()).filter(one => one !== '')
  for (const [index, said] of [...sentences.entries()].reverse()) {
    const isEnd = index === sentences.length - 1
    // One that ends in a quotation mark is quoted. One in the middle must speak to her, or it is how the reply explains itself.
    const isQuestion = /[?？]$/.test(said) && (isEnd || /\b(?:you|your|i|me|we)\b|[你您我]/i.test(said))
    const isForYes = !isQuestion && WAITS_FOR_YES.test(said) && STILL_TO_COME.test(said) && !NO_YES_NEEDED.test(said)
    if ((!isQuestion && !isForYes) || SMALL_TALK.test(said)) continue
    const isSimple = isForYes ? !/\byes[”’\"']?\s+with\b|\bor\b/i.test(said) : YES_OR_NO.test(said) && !EITHER_OR.test(said)
    return { text: cut(said, 200), options: isSimple ? ['Yes', 'Not now'] : [], isForYes }
  }
  return null
}

// Words that only a reply can start with. "No footer, please" and "ok now fix the header" start the same way and are not one: what follows decides.
const YES = /^(?:yes|yeah|yep|yup|absolutely|definitely|go ahead|go for it|do it|please do|proceed|sounds good|approved)(?![\w'’-])/i
const FINE = /^(?:ok|okay|sure|fine|alright|all right)(?![\w'’-])/i
const NO = /^(?:no|nope|nah|not now|not yet|not today|maybe later|later|never ?mind|wait|hold on|hold off|stop)(?![\w'’-])/i
const DO_NOT = /^(?:please\s+)?(?:don['’]?t|do not)(?![\w'’-])/i
const ENDS = /^(?:[\s,.;:!，。；！]|please\b|thanks\b|thank you\b|now\b)*$/i
const HAS_CONDITION = /^[\s,.;:—–-]*(?:but|if|once|when|after|as long as|only|unless|until|except|with)\b/i
const PICKS = /^(?:the\s+)?(?:first|second|third|former|latter|both|either)(?:\s+(?:one|option))?[\s.!]*$|^(?:第[一二三]个|都行|都可以|随便)[吧。！!\s]*$/i
const COMMON = new Set('you your the now and for can may let want should shall would like with have this that these those first start will are was from into not yes its our what which'.split(' '))
const YES_ZH = /^(?:是的?|对的?|可以的?|行|要的?|同意|没问题)/
const FINE_ZH = /^(?:好的|好吧|好|嗯)/
const NO_ZH = /^(?:不用|不要|不行|不可以|不必|不需要|不|先别|先不要|先不用|先不|别|暂时不要|暂时不用|暂时不|还不行|等一下|等一等|等等|以后再说|算了)/
const ENDS_ZH = /^[了吧啊呀呢的现在先\s,.!，。！]*$/

/**
 * What her message answers to the question that is open, as the page writes it down: a button's label, or that she answered in the chat.
 * Null when it is not surely an answer: another subject, a question back, or words only the chat can judge. Then the question stays open.
 */
export function readAnswer(text: string, question: string, options: string[]): string | null {
  const said = text.replace(/\s+/g, ' ').trim()
  const low = said.toLowerCase()
  const picked = options.find(option => low.startsWith(option.toLowerCase()) && ENDS.test(said.slice(option.length)))
  if (picked) return picked
  if (said === '' || /[?？]/.test(said)) return null
  const ANSWERED = 'Answered in the chat'
  const isChoice = options.length === 0 && EITHER_OR.test(question)
  const no = isChoice ? ANSWERED : (options.find(option => !isWork(option)) ?? 'Not now')
  const yes = options.find(option => /^yes$/i.test(option)) ?? ANSWERED
  const asked = question.toLowerCase()
  const verbs = new Set((asked.match(/[a-z]{3,}/g) ?? []).filter(word => !COMMON.has(word)))
  // "Yes, commit it": the first word after the yes is what was asked about.
  const isAbout = (rest: string) => {
    const word = /^[\s,.;:!—–-]*(?:and\s+|please\s+|just\s+)*([a-z]+)(?:\s+(it|that|this|them))?/i.exec(rest)
    return word !== null && (verbs.has((word[1] ?? '').toLowerCase()) || /^(?:do|go|start|build)$/i.test(word[1] ?? ''))
  }
  // Chinese has no spaces: two characters in a row that the question holds too, before the first comma.
  const isAboutZh = (rest: string) => {
    const first = rest.replace(/^[\s,，。]+/, '').split(/[,，。；;！!]/)[0] ?? ''
    return [...first].some((_, at) => /^[\u4e00-\u9fff]{2}$/.test(first.slice(at, at + 2)) && !/^(?:现在|我们|一下|这个|那个|可以|需要)$/.test(first.slice(at, at + 2)) && question.includes(first.slice(at, at + 2)))
  }
  if (PICKS.test(said)) return ANSWERED
  // "No, go ahead and commit it", "不用再改了，直接提交": it starts with a no and then says yes. Which one counts only the chat can tell.
  const turnsToYes = (rest: string) => {
    const without = rest.replace(/\b(?:don['’]?t|do not|never|not)\s+[a-z]+(?:\s+(?:it|that|this|them))?/gi, '')
    return /\b(?:yes|yeah|go ahead|go for it|do it|please do|proceed)\b/i.test(without) || without.split(/[,.;:!—–]|\b(?:then|and|but|just)\b/i).some(clause => isAbout(clause))
  }
  const turnsToYesZh = (rest: string) => rest.split(/[,，。；;！!]/).slice(1).some(clause => !/[不别没再]/.test(clause) && (/直接|可以|继续|开始/.test(clause) || isAboutZh(clause)))
  // "先别提交" refuses what was asked. "不要忘了提交" and "不要提交错文件" hold the same word and do not.
  const isJustZh = (rest: string) => {
    const what = (rest.split(/[,，。；;！!]/)[0] ?? '').replace(/^(?:现在|先|急着|马上)+/, '').replace(/[了吧啊呢\s]+$/, '')
    return /^[\u4e00-\u9fff]{2,}$/.test(what) && question.includes(what)
  }

  const refusal = NO.exec(said)
  if (refusal) {
    const rest = said.slice(refusal[0].length)
    if (turnsToYes(rest)) return null
    if (ENDS.test(rest) || HAS_CONDITION.test(rest) || /^\s*[,.;:!—–-]/.test(rest)) return no
    return null
  }
  const dont = DO_NOT.exec(said)
  if (dont) {
    const rest = said.slice(dont[0].length)
    // "Don't commit it yet", and not "don't commit the wrong file".
    const what = /^\s*([a-z]+)(?:\s+(?:it|that|this|them|anything))?(?:\s+yet)?(.*)$/i.exec(rest)
    const isRefused = what !== null && isAbout(what[1] ?? '') && (ENDS.test(what[2] ?? '') || HAS_CONDITION.test(what[2] ?? '') || /^\s*[,.;:!—–-]/.test(what[2] ?? ''))
    return ENDS.test(rest) || (isRefused && !turnsToYes(what?.[2] ?? '')) ? no : null
  }
  if (/^not (?:until|unless|before)\b/i.test(said)) return no

  const agreed = YES.exec(said)
  if (agreed) {
    const rest = said.slice(agreed[0].length)
    if (ENDS.test(rest)) return yes
    return HAS_CONDITION.test(rest) || /^\s*[,.;:!—–-]/.test(rest) || isAbout(rest) ? ANSWERED : null
  }
  const fine = FINE.exec(said)
  if (fine) {
    const rest = said.slice(fine[0].length)
    if (ENDS.test(rest)) return /thank/i.test(rest) ? null : yes
    return HAS_CONDITION.test(rest) || isAbout(rest) ? ANSWERED : null
  }
  // "If the tests pass, commit it", "only if the tests pass".
  if (/^only (?:if|when|after|once)\b/i.test(said)) return ANSWERED
  const condition = /^(?:if|once|when|after|as long as)\b[^,]*,\s*(?:then\s+)?(.+)$/i.exec(said)
  if (condition) return YES.test(condition[1] ?? '') || isAbout(condition[1] ?? '') ? ANSWERED : null
  // "Commit it": the question's own word, about the same thing.
  const command = /^(?:please\s+|just\s+)*([a-z]{3,})(?:\s+(?:it|that|this|them))?(.*)$/i.exec(said)
  if (command && verbs.has((command[1] ?? '').toLowerCase()) && (ENDS.test(command[2] ?? '') || HAS_CONDITION.test(command[2] ?? ''))) return ANSWERED

  // "等测试通过再提交" puts it off; "如果测试通过就提交" is a yes with a condition.
  if (/^等.+(?:再|之后|以后|了)/.test(said)) return isAboutZh(said) && !turnsToYesZh(said) ? no : null
  if (/^(?:如果|要是|只要)/.test(said)) return isAboutZh(said.replace(/^[^,，就]*[,，就]/, '')) || /(?:就|，|,)(?:可以|好|行)[吧。！\s]*$/.test(said) ? ANSWERED : null
  const refusedZh = NO_ZH.exec(said)
  if (refusedZh) {
    const rest = said.slice(refusedZh[0].length)
    if (turnsToYesZh(rest)) return null
    return ENDS_ZH.test(rest) || /^[了吧\s]*[,，。；;！!]/.test(rest) || isJustZh(rest) ? no : null
  }
  const agreedZh = YES_ZH.exec(said)
  if (agreedZh) {
    const rest = said.slice(agreedZh[0].length)
    if (ENDS_ZH.test(rest)) return yes
    return /^[了吧啊\s]*[,，。；;！!]/.test(rest) || isAboutZh(rest) ? ANSWERED : null
  }
  const fineZh = FINE_ZH.exec(said)
  if (fineZh) {
    const rest = said.slice(fineZh[0].length)
    if (ENDS_ZH.test(rest)) return yes
    return /^[\s,，。]*(?:但|不过|如果|只要|开始|继续|直接|做吧)/.test(rest) || isAboutZh(rest) ? ANSWERED : null
  }
  return /^(?:直接|那就)?[\u4e00-\u9fff]{2}[吧了]?[。！!\s]*$/.test(said) && isAboutZh(said.replace(/^(?:直接|那就)/, '')) ? ANSWERED : null
}
