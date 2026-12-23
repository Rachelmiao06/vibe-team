// The way to the page, said in the chat at a moment that matters: once for each kind of moment, and not again within half an hour.

export type Moment = 'decision' | 'goal' | 'result'
export const SEE_AGAIN_MS = 30 * 60_000

const SAYS: Record<Moment, string> = {
  decision: 'Answer here or on the Tiny PM page',
  goal: 'Follow the work on the Tiny PM page',
  result: 'See it and answer on the Tiny PM page',
}

/** What the chat is asked to close its message with, or '' when it was said not long ago. `said` remembers when. */
export function pointTo(said: Map<Moment, number>, moment: Moment, address: string, now: number, at = 'now') {
  const last = said.get(moment)
  if (last !== undefined && now - last < SEE_AGAIN_MS) return ''
  said.set(moment, now)
  return `Close your message to her with this one line, in her language, and do not repeat it in the next ones: [${SAYS[moment]}](${address}#${at}).`
}
