// What became of each thing she asked for on the page: only what was seen, or what the Main agent reported. Words only: nothing here runs anything.
import type { PanelState, Request } from '../types'

const MOST = 40
const NOTE = 300
// An option that only says no asks for no work. One that says what to do instead ("No sidebar", "别的方案") does.
const NO_WORK = /^(?:(?:no|nope|not now|not yet|not today|later|maybe later|skip|cancel|never ?mind|do nothing|don['’]t)(?: (?:it|this|for now))?(?:,? (?:thanks|thank you))?|(?:no,? )?(?:keep|leave) (?:it|this)(?: as (?:it )?is)?|(?:不|不用|不要|不需要|暂不|暂时不用|先不|先不用|先不要|以后|以后再说|跳过|取消|算了)[了吧]?)[\s.!。！]*$/i
export const isWork = (choice: string) => !NO_WORK.test(choice.trim())

const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** The same words: a question that was answered with a no is not asked again. Another word in it can be what changed. */
export const isSameQuestion = (one: string, other: string) => bare(one) !== '' && bare(one) === bare(other)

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
 * The chat asked something. The question belongs to the request its turn is about, and to none when the turn names none: a guess could
 * let the wrong one go on with her answer.
 */
export const attach = (all: Request[], chat: string, current: string, postId: string): Request[] =>
  all.map(one => (one.id === current && one.chat === chat && one.state === 'started' ? { ...one, asks: postId } : one))

/**
 * The turn is over. A request that was started and never reported did not succeed as far as anyone knows, and is not called completed.
 * It waits for her when it asked her something she has not answered, and goes on while a helper still works.
 */
export const settle = (state: PanelState, chat: string): Request[] =>
  (state.requests ?? []).map(one => {
    // A background check ends with its own report, not with a turn of the chat.
    if (one.chat !== chat || one.state !== 'started' || one.by) return one
    if (one.asks) return { ...one, state: 'approval' }
    return state.helpers.some(helper => !helper.isDone && !helper.isApart) ? one : { ...one, state: 'ended', endedAt: Date.now() }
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
