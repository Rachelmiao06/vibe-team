import type { Criterion, DesignPart, Goal, GoalPart, Scan } from '../types'

export type EvidenceStand = 'waiting' | 'ready' | 'passed' | 'failed' | 'changed' | 'undated'
export type Judged = { stand: EvidenceStand; missing: GoalPart[]; changed: string[] }
type Requirement = Pick<Criterion, 'id' | 'result'> & Partial<Pick<Criterion, 'goal' | 'needs' | 'about' | 'mark'>>
export function missingParts(one: Requirement, goals?: Goal[]): GoalPart[]
export function evidenceOf(one: Requirement, goals?: Goal[], evidence?: Scan['evidence']): Judged
export function testPlan<One extends Requirement>(criteria: One[] | undefined, goals?: Goal[], evidence?: Scan['evidence']): Record<'now' | 'holds' | 'waits', (Judged & { one: One })[]>
export function holdsFor(part: Pick<DesignPart, 'name'>, criteria: Requirement[] | undefined, goals?: Goal[], evidence?: Scan['evidence']): boolean | null
