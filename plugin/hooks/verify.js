// What the evidence for a requirement is worth now. Read by the plugin and by the page (panel/verify.js is a link to this file).

import { isOpen } from './outcome.js'

/** The parts of a goal this requirement cannot be tried without, that are not done. */
export function missingParts(one, goals) {
  const goal = (goals ?? []).find(goal => goal.id === one.goal)
  if (!goal) return []
  return (one.needs ?? []).map(number => goal.parts[number - 1]).filter(part => part && part.status !== 'done')
}

/**
 * How a requirement stands:
 *  waiting   what it needs is not built yet: testing it now would only find that
 *  ready     built as far as is known, never tried: a claim, not a result
 *  passed    tried, worked, and what it is about is as it was
 *  failed    tried, did not work, and nothing it is about changed since
 *  changed   tried, but what it is about changed since: the result is old
 *  undated   tried, but what was tried was not kept: nobody can say whether it still counts
 */
export function evidenceOf(one, goals, evidence) {
  const missing = missingParts(one, goals)
  if (one.result !== 'passed' && one.result !== 'failed') return { stand: missing.length > 0 ? 'waiting' : 'ready', missing, changed: [] }
  const now = evidence?.[one.id]
  if (!one.mark || !now) return { stand: 'undated', missing, changed: [] }
  if (now.isSame) return { stand: one.result, missing, changed: [] }
  return { stand: 'changed', missing, changed: now.changed ?? [] }
}

/** What is worth testing now, and what is not, so a test is not done twice for nothing. */
export function testPlan(criteria, goals, evidence) {
  const all = (criteria ?? []).map(one => ({ one, ...evidenceOf(one, goals, evidence) }))
  return {
    now: all.filter(({ stand }) => stand === 'ready' || stand === 'changed' || stand === 'failed' || stand === 'undated'),
    holds: all.filter(({ stand }) => stand === 'passed'),
    waits: all.filter(({ stand }) => stand === 'waiting'),
  }
}

/** For one planned component: true when a requirement about it passed and still counts and none failed, false when one failed, else null. */
export function holdsFor(part, criteria, goals, evidence) {
  const stands = (criteria ?? []).filter(one => (one.about ?? []).includes(part.name)).map(one => evidenceOf(one, goals, evidence).stand)
  return stands.includes('failed') ? false : stands.length > 0 && stands.every(stand => stand === 'passed') ? true : null
}

export const openGoal = goals => (goals ?? []).find(goal => goal.isAgreed && isOpen(goal)) ?? null
