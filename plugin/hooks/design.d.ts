import type { Design, DesignPart, Goal, Scan } from '../types'

export const KINDS: readonly string[]
export const MOST_PARTS: number
export function onMap(kind: string): string
export function designFrom(input: unknown, was?: Design): { design?: Design; why?: string }
export function plannedBy(goals?: Goal[]): Goal | null
export function agreeTo(design: Design): Design
export function noteBefore(design: Design, scan: Pick<Scan, 'structure'> | null, there?: string[]): Design
export type Stand = 'suggested' | 'approved' | 'before' | 'built' | 'verified' | 'failed'
export function standings(goal: Goal | null, scan: Pick<Scan, 'structure' | 'plannedThere'> | null, holds?: (part: DesignPart) => boolean | null): (DesignPart & { stand: Stand })[]
