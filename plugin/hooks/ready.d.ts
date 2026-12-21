import type { Verdict } from '../types'

export type Waits = '' | 'checks-failed' | 'checks-running' | 'checks-unread' | 'fix-first' | 'could-not-check' | 'not-reviewed'
export const verdictFor: (held: Verdict | undefined, head: string | undefined) => Verdict['result'] | 'none'
export function waitsFor(checks: string | undefined, verdict: Verdict['result'] | 'none'): Waits
