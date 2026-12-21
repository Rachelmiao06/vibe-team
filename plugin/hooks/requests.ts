// What became of each thing she asked for on the page: only what was seen, or what the Main agent reported. Words only: nothing here runs anything.
import type { PanelState, Request } from '../types'

const MOST = 12
const NOTE = 300
// She answered a question, and that asks for no work.
const NO_WORK = /^(later|not now|skip)\b/i
export const isWork = (choice: string) => !NO_WORK.test(choice.trim())

export const keepRequest = (all: Request[], one: Request) => [...all.filter(was => was.id !== one.id && !(was.from === one.from && was.step === one.step)), one].slice(-MOST)
export const changeRequest = (all: Request[], id: string, change: Partial<Request>) => all.map(one => (one.id === id ? { ...one, ...change } : one))

/** Still on its way: the same thing is not sent twice. One whose chat has closed can be sent again. */
export const isUnderWay = (one: Request, openChats: string[]) =>
  one.state === 'approval' || ((one.state === 'received' || one.state === 'started') && openChats.includes(one.chat))

const REPORTED = { completed: 'completed', blocked: 'blocked', needs_approval: 'approval' } as const
/** What the Main agent reported about a request, or null when it is not one of the three results. */
export function reported(status: unknown, text: string): Pick<Request, 'state' | 'note' | 'endedAt'> | null {
  if (typeof status !== 'string' || !Object.hasOwn(REPORTED, status)) return null
  return { state: REPORTED[status as keyof typeof REPORTED], note: text.trim().slice(0, NOTE), endedAt: Date.now() }
}

/**
 * The turn is over. A request that was started and never reported did not succeed as far as anyone knows, and is not called completed.
 * It waits for her when the turn ended with a question, and goes on while a helper still works.
 */
export const settle = (state: PanelState, chat: string, asked: string): Request[] =>
  (state.requests ?? []).map(one => {
    if (one.chat !== chat || one.state !== 'started') return one
    if (asked !== '' && !state.posts.some(post => post.id === asked && post.answered)) return { ...one, state: 'approval', asks: asked }
    return state.helpers.some(helper => !helper.isDone) ? one : { ...one, state: 'ended', endedAt: Date.now() }
  })

/**
 * She answered the question it waited for. "Not now" ends it. Otherwise it goes on: at once when she answered in the chat, and with the
 * next turn when she pressed, because the turn that asked can still be writing its last words and must not settle it a second time.
 */
export const goOnAfter = (all: Request[], postId: string, chat: string, choice: string, isPressed: boolean) =>
  all.map(one =>
    one.state !== 'approval' || one.asks !== postId ? one
    : isWork(choice) ? { ...one, state: isPressed ? ('received' as const) : ('started' as const), chat, asks: '', note: '' }
    : { ...one, state: 'ended' as const, asks: '', note: `You answered "${choice.trim().slice(0, 60)}".`, endedAt: Date.now() })
