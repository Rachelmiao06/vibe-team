// What became of each thing she asked for on the page: only what was seen, or what the Main agent reported. Words only: nothing here runs anything.
import type { PanelState, Request } from '../types'

const MOST = 12
const NOTE = 300
// She answered a question, and that asks for no work.
const NO_WORK = /^(?:(?:later|not|no|nope|skip|cancel|don['’]t|do not|never ?mind)\b|不|暂|先不|先别|别|以后|跳过|取消|算了)/i
export const isWork = (choice: string) => !NO_WORK.test(choice.trim())

export const keepRequest = (all: Request[], one: Request) => [...all.filter(was => was.id !== one.id && !(was.from === one.from && was.step === one.step)), one].slice(-MOST)
export const changeRequest = (all: Request[], id: string, change: Partial<Request>) => all.map(one => (one.id === id ? { ...one, ...change } : one))

/** Still on its way: the same thing is not sent twice. One whose chat or question has closed can be sent again. */
export const isUnderWay = (one: Request, openChats: string[], openQuestions: string[]) =>
  (one.state === 'approval' && openQuestions.includes(one.asks ?? '')) || ((one.state === 'received' || one.state === 'started') && openChats.includes(one.chat))

const REPORTED = { completed: 'completed', blocked: 'blocked', needs_approval: 'approval' } as const
/** What the Main agent reported about a request, or null when it is not one of the three results. */
export function reported(status: unknown, text: string): Pick<Request, 'state' | 'note' | 'endedAt'> | null {
  if (typeof status !== 'string' || !Object.hasOwn(REPORTED, status)) return null
  return { state: REPORTED[status as keyof typeof REPORTED], note: text.trim().slice(0, NOTE), endedAt: Date.now() }
}

/**
 * The chat asked something. The question belongs to the request its turn is about, or to the only one under way. With several under way
 * and none named, nobody knows, so it is given to none: an answer must never let the wrong one go on.
 */
export function attach(all: Request[], chat: string, current: string, postId: string): Request[] {
  const started = all.filter(one => one.chat === chat && one.state === 'started')
  const mine = started.find(one => one.id === current) ?? (current === '' && started.length === 1 ? started[0] : undefined)
  return mine ? changeRequest(all, mine.id, { asks: postId }) : all
}

/**
 * The turn is over. A request that was started and never reported did not succeed as far as anyone knows, and is not called completed.
 * It waits for her when it asked her something she has not answered, and goes on while a helper still works.
 */
export const settle = (state: PanelState, chat: string): Request[] =>
  (state.requests ?? []).map(one => {
    if (one.chat !== chat || one.state !== 'started') return one
    if (one.asks) return { ...one, state: 'approval' }
    return state.helpers.some(helper => !helper.isDone) ? one : { ...one, state: 'ended', endedAt: Date.now() }
  })

/**
 * She answered the question it waited for. "Not now" ends it. Otherwise it goes on: at once when she answered in the chat, and with the
 * next turn when she pressed, because the turn that asked can still be writing its last words and must not settle it a second time.
 */
export const goOnAfter = (all: Request[], postId: string, chat: string, choice: string, isPressed: boolean) =>
  all.map(one =>
    !waitsOn(one, postId) ? one
    : isWork(choice) ? { ...one, state: isPressed ? ('received' as const) : ('started' as const), chat, asks: '', note: '' }
    : { ...one, state: 'ended' as const, asks: '', note: `You answered "${choice.trim().slice(0, 60)}".`, endedAt: Date.now() })

/** This request, and no other, waits for the answer to this question. */
export const waitsOn = (one: Request, postId: string) => one.asks === postId && (one.state === 'approval' || one.state === 'started')
