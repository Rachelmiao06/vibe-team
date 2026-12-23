import type { Step } from '../types'

export const STEPS: Record<Step, { label: string; hint?: string; then: string; does: string }>
export function isStep(step: unknown): step is Step
export function stepsAfter(next?: string): Step[]
export function reportWords(id: string): string
export function handoffWords(one: { id: string; step: Step; from: string; path: string; question?: string; recommendation: string; reasoning?: string; files?: string[]; source?: string; ask?: string }): string
export function requestIn(text: string): { id: string; step: Step; from: string; about: string } | null
export function reviewWords(one: { request?: string; path: string; id: string; version: number; title: string; asked?: string; part?: string; result?: string; text: string; spot?: { file: string; x: number; y: number; where: string } | null; copy?: string; isTakenOver?: boolean }): string
