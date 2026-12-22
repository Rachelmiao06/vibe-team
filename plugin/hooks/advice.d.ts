import type { AgentFacts, Goal, Helper, PullRequest, Scan, Step, Verdict } from '../types'

export type Tip = {
  id: string
  source: string
  title: string
  why: string
  /** The reasoning behind it, shown when she asks why. */
  more?: string
  /** The next step it offers (handoff.js). Absent when there is nothing for the Main agent to do: then only `go` opens another part of the page. */
  step?: Step
  /** What the step is about here, added to what the step always asks. */
  ask?: string
  files?: string[]
  go?: string
  goLabel?: string
  prs?: number[]
  goal?: string
}
export const MOST: number
export function inMainWords(pr: PullRequest): string
export function isGone(pr?: PullRequest): boolean
export function placeOf(pr: PullRequest, verdicts?: Record<string, Verdict>, prs?: PullRequest[]): { place: 'merge' | 'review' | 'blocked' | 'waiting' | 'in-main' | 'draft' | 'unknown'; why: string }
export function adviceFor(known: { scan: Scan; goals?: Goal[]; verdicts?: Record<string, Verdict>; chats?: { id?: string; main?: AgentFacts | null; helpers?: Helper[] }[]; learned?: string[] }): Tip[]
export function isAsked(tip: Pick<Tip, 'id' | 'title'> & Partial<Tip> & { advice?: string }, posts: { id: string; text: string; advice?: string }[]): boolean
