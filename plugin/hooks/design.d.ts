import type { Design, DesignPart, Goal, Scan } from '../types'

export const KINDS: readonly string[]
export const MOST_PARTS: number
export function onMap(kind: string): string
export function designFrom(input: unknown, was?: Design, now?: number): { design?: Design; why?: string }
export function plannedBy(goals?: Goal[]): Goal | null
export function agreeTo(design: Design): Design
export function noteBefore(design: Design, scan: Pick<Scan, 'structure'> | null): Design
export type Stand = 'suggested' | 'approved' | 'reworded' | 'before' | 'found' | 'built' | 'verified' | 'failed'
export function standings(goal: Goal | null, scan: Pick<Scan, 'structure' | 'plannedThere' | 'plannedSince'> | null, holds?: (part: DesignPart) => boolean | null): (DesignPart & { stand: Stand })[]
