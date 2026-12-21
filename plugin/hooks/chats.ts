// What each open chat is doing. The page shows all of them, so one chat's answer never hides another's work.
import type { EngineInterface } from 'claude-code'
import type { ChatWork, SharedWith } from '../types'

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

// $.store key: which past decisions each of the last chats was given, by project. The page shows it.
const sharedKey = (project: string) => `shared:${project}`

export async function sharedIn($: EngineInterface, project: string): Promise<SharedWith[]> {
  const held = await $.store.get(sharedKey(project)).catch(() => null)
  return Array.isArray(held) ? (held as SharedWith[]) : []
}

/** Adds to what this chat was given. An entry it already had keeps its place; a new reason replaces the old one. */
export async function keepShared($: EngineInterface, project: string, chat: string, ask: string, given: SharedWith['items']) {
  for (let turn = 0; turn < 5; turn += 1) {
    const held = await $.store.get(sharedKey(project), { isVersioned: true })
    const all = Array.isArray(held.value) ? (held.value as SharedWith[]) : []
    const was = all.find(one => one.chat === chat)
    const items = [
      ...(was?.items ?? []).map(old => { const now = given.find(one => one.id === old.id); return now ? { ...old, why: now.why || old.why, words: now.words.length > 0 ? now.words : old.words } : old }),
      ...given.filter(one => !was?.items.some(old => old.id === one.id)),
    ].slice(-12)
    const next = [{ chat, at: Date.now(), ask: ask || (was?.ask ?? ''), items }, ...all.filter(one => one.chat !== chat)].slice(0, 5)
    if ((await $.store.set(sharedKey(project), next, { ifVersion: held.version })).isSet) return
  }
}
