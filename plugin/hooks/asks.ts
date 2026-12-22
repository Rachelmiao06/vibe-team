// The questions she types under "Ask Consultant", and the answers that come back to the same place. Words only: nothing here runs or asks anything.
import { cut } from './cards'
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

export const keepAsk = (asks: Ask[], ask: Ask) => [...asks.filter(one => one.id !== ask.id), ask].slice(-MOST)

// Her words travel as a quoted text with what they are, so a question never reads as an order.
export const askWords = (scan: Scan, ask: Ask) =>
  [
    `She typed a question on the ${TABS[ask.tab]} part of the page, about ${scan.project} (${scan.path}). Her words: ${JSON.stringify(ask.text)}`,
    'It is a question to answer, not work to start: change no file, merge nothing, and do not add a decision to the page for it.',
    'Have the vibe-team:consultant helper answer it: give it her words, the project path and what you know. She asked the Consultant, so do not answer in its place, even when you know the answer. Only when the helper cannot run, answer yourself and say so.',
    `Then send the answer with mcp__vibe-team__post: replyTo "${ask.id}", and as text at most 5 sentences in the language she wrote in. It appears where she asked. Write it as an experienced engineer advising a product manager: the recommendation first, then the trade-off in one or two sentences, about this project. Name the technique from ~/dev/vibe-team/library/techniques.md it comes from, and say when it is a draft; when it comes from none, name none. Say "you". Keep what you verified apart from what you assume. Send the parts of the advice apart as well, so she can hand it over without typing it again: reason (the trade-off), source (the technique), detail (the files it is about, separated by commas), and next (the one step that would follow) only when there is something to do. The standard is ~/dev/vibe-team/plugin/guides/writing.md.`,
  ].join('\n')

export const answer = (asks: Ask[], id: string, text: string, by: Ask['by'], came: Pick<Ask, 'reason' | 'source' | 'files' | 'next'> = {}) =>
  asks.map(one => (one.id === id ? { ...one, answer: text, by, answeredAt: Date.now(), ...came } : one))

// How a reply says that work waits for her yes without asking it as a question.
const WAITS_FOR_YES = /\b(?:say|reply|answer|type|send)\s+["“']?(?:yes|go|ok)\b|\b(?:once|when|as soon as|until|after)\s+you(?:['’]ve)?\s+(?:say\s+yes|said\s+yes|agree|approve|confirm)|(?:你|您)?(?:说|回复|回)\s*[“"「]?(?:好|可以|yes|ok|确认|开始)/i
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
    const isForYes = !isQuestion && WAITS_FOR_YES.test(said)
    if ((!isQuestion && !isForYes) || SMALL_TALK.test(said)) continue
    const isSimple = isForYes ? !/\byes[”’\"']?\s+with\b|\bor\b/i.test(said) : YES_OR_NO.test(said) && !EITHER_OR.test(said)
    return { text: cut(said, 200), options: isSimple ? ['Yes', 'Not now'] : [], isForYes }
  }
  return null
}
