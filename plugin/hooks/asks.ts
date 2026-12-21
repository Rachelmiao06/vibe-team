// The questions she types under "Ask Consultant", and the answers that come back to the same place. Words only: nothing here runs or asks anything.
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
