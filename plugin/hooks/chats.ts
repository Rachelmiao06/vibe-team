// What each open chat is doing. The page shows all of them, so one chat's answer never hides another's work.
import type { EngineInterface } from 'claude-code'
import type { ChatWork } from '../types'

// $.store key: every open chat's work, by the chat's id.
const CHATS = 'chats'
// An open chat renews its mark every 10 seconds. One that closed without a word stops counting.
const CHAT_GONE_MS = 45_000

export async function openChats($: EngineInterface): Promise<Record<string, ChatWork>> {
  const held = await $.store.get(CHATS).catch(() => null)
  return alive(held)
}

const alive = (held: unknown) =>
  Object.fromEntries(Object.entries(held !== null && typeof held === 'object' ? (held as Record<string, ChatWork>) : {}).filter(([, chat]) => Date.now() - chat.at < CHAT_GONE_MS))

/** Writes one chat's work, or takes it out. Two chats can write at once: the later one reads again, so neither is lost. */
export async function keepChat($: EngineInterface, id: string, work: Omit<ChatWork, 'at'> | null) {
  for (let turn = 0; turn < 5; turn += 1) {
    const held = await $.store.get(CHATS, { isVersioned: true })
    const { [id]: _, ...others } = alive(held.value)
    const all = work ? { ...others, [id]: { ...work, at: Date.now() } } : others
    if ((await $.store.set(CHATS, all, { ifVersion: held.version })).isSet) return
  }
}
