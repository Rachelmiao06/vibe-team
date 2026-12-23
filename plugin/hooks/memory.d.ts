import type { Goal, Scan } from '../types'

export type MemoryEntry = {
  /** "d-1abc" and the like: the same for the page and the plugin. */
  id: string
  kind: 'decision' | 'answer' | 'lesson' | 'done'
  date: string
  title: string
  summary: string
  [more: string]: unknown
}
type Logged = { date?: string; title?: string; what?: string; original?: string; replaces?: string }
export const LESSON_GOALS: { verb: 'rule' | 'technique' | 'check'; label: string; done: string; where: string }[]
export function idOf(kind: string, ...words: string[]): string
export function replacedBy(entries: Logged[]): Map<number, number>
export function entriesOf(known: { scan: Scan; posts?: { id: string; kind: string; text: string; answered?: string }[]; goals?: Goal[]; lessons?: unknown[] }): MemoryEntry[]
export const RELATED_MAX: number
export function relatedTo(message: string, entries: MemoryEntry[]): { entry: MemoryEntry; words: string[] }[]
export function entryNamed(title: string, entries: MemoryEntry[]): MemoryEntry | undefined
export const lineOf: (entry: MemoryEntry) => string
export function olderText(entries: MemoryEntry[], given?: number): string
export function lessonsText(entries: MemoryEntry[], most?: number): string
/** Said with every message while a decision applies. */
export const KEEP_DECISIONS: string
export const KEEP_PRESSED: string
export const relatedText: (found: { entry: MemoryEntry; words: string[] }[]) => string
export function contextOf(name: string, entry: MemoryEntry, entries?: MemoryEntry[]): string
export function askOf(post: string | null | undefined, known: { scan: Scan; entries: MemoryEntry[]; home?: string }): { label: string; text: string } | null
