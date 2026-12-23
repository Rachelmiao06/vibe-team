import type { Goal, GoalPart, Post, Publishes, Request, Scan } from '../types'

export type Weight = 'required' | 'recommended' | 'optional'
export type Outcome = {
  stage: 'none' | 'idea' | 'work' | 'check' | 'complete'
  goal: Goal | null
  isComplete: boolean
  required: string[]
  blocking: Post[]
  /** Questions about the goal itself that are open after it was checked. */
  asks: Post[]
  recommended: Post[]
  optional: Post[]
  readiness: { text: string; isDone: boolean | null }[]
  isChanged: boolean
}
export const NO_LONGER: string
export const isTracked: (goal: Goal) => boolean
export const areAllDone: (goal: Goal) => boolean
export const isReached: (goal: Goal) => boolean
export const isOver: (goal: Goal) => boolean
export const isUnverified: (goal: Goal) => boolean
export const openBefore: (goal: Goal, part: GoalPart) => GoalPart[]
export function withLooks(goals: Goal[], waits: { id: string; goal: string; number: number; name: string }[]): Goal[]
export function takeUp(part: GoalPart): GoalPart
export function waitOf(part: GoalPart): string
export const isHers: (waits: string) => boolean
export const canStart: (goal: Goal, part: GoalPart) => boolean
export function heldBy(goal: Goal, part: GoalPart): GoalPart[]
export function partAsked(goals: Goal[], tie: Post['tie']): { goal: Goal; part: GoalPart } | null
type GateItem = { text: string; isDone: boolean | null }
export function isLocalGoal(goal: Goal | null | undefined, scan: Scan | null | undefined): boolean
export function isOnlyHere(scan: Scan | null | undefined, publishes?: { link?: string; how?: string } | null): boolean
export function isEarly(goal: Goal | null | undefined, scan: Scan | null | undefined, publishes?: { link?: string; how?: string } | null): boolean
export function splitGate(gate: Scan['gate'], goal: Goal | null | undefined, scan: Scan | null | undefined, publishes?: { link?: string; how?: string } | null): { now: GateItem[]; later: GateItem[] }
export function weightOf(post: Post, isComplete?: boolean): Weight
export const isNewer: (publishes: Publishes | null | undefined, verified: Goal['verified'] | null) => boolean
export function outcomeOf(known: { scan?: Scan | null; goals?: Goal[]; posts?: Post[]; publishes?: Publishes | null }): Outcome
export function untilOf(post: Pick<Post, 'text' | 'context'>, scan: Scan | null, isPublished?: boolean): '' | 'github' | 'online'
export function reconcile(posts: Post[], known: { goals?: Goal[]; requests?: Request[]; scan?: Scan | null; publishes?: Publishes | null }, now?: number): Post[]
export function settleCards(posts: Post[], ids: string[], why: string, now?: number): { posts: Post[]; closed: Post[]; unknown: string[] }
export const publishWords: (publishes: Publishes | null | undefined) => string
export function outcomeWords(outcome: Outcome, publishes?: Publishes | null): string
