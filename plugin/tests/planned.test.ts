import { describe, expect, test } from 'claude-code/testing'

import { designFrom, noteBefore, plannedBy, standings } from '../hooks/design.js'
import { sayTests, takeReport } from '../hooks/findings'
import { moveGoals } from '../hooks/goals'
import { evidenceOf, holdsFor, testPlan } from '../hooks/verify.js'

const list = { name: 'Trip list', does: 'You see every trip.', kind: 'screens', needs: ['Saved trips'], paths: ['src/trips'] }
const saved = { name: 'Saved trips', does: 'Trips are still there tomorrow.', kind: 'data', why: 'Only you use it.' }
const share = { name: 'Share link', does: 'A friend opens a trip.', kind: 'server', later: true }
const structure = { components: [list, saved, share], assumes: ['Trips stay on this Mac.'] }
const plan = { title: 'Plan trips in one place', parts: [{ name: 'Save trips' }, { name: 'Show the list' }], structure }
const stands = (goal: any, scan: any, holds?: any) => standings(goal, scan, holds).map(one => one.stand)

describe('the structure a goal plans', () => {
  test('one yes covers the goal and its structure, and what is added later is shown as added', () => {
    const idea = moveGoals([], { ...plan, agreed: false })
    expect(stands(idea.goal, null)).toEqual(['suggested', 'suggested', 'suggested'])
    const yes = moveGoals(idea.goals!, { goal: 'g1', agreed: true })
    expect(stands(yes.goal, null)).toEqual(['approved', 'approved', 'approved'])
    // She changes it in the conversation: no second yes is asked for, and the page does not say she gave one.
    const more = moveGoals(yes.goals!, { goal: 'g1', structure: { components: [list, saved, { ...share, name: 'Printed plan' }] } })
    expect(more.why).toBeUndefined()
    expect(stands(more.goal, null)).toEqual(['approved', 'approved', 'suggested'])
    // The same name with another meaning is not what she agreed to, "agreed" sent again is no yes to it, and what is left out does not vanish.
    const other = moveGoals(yes.goals!, { goal: 'g1', agreed: true, done_when: ['Trips are listed'], structure: { components: [{ ...list, does: 'You see the trips of everybody.' }, { name: 'Saved trips', paths: ['src/save.ts'] }] } }).goal!
    expect(stands(other, null)).toEqual(['reworded', 'approved'])
    expect(other.design!.parts[0]!.agreedAs!.does).toBe('You see every trip.')
    expect(other.design!.parts[1]).toMatchObject({ does: saved.does, kind: 'data', isAgreed: true, paths: ['src/save.ts'] })
    expect(other.design!.dropped!.map(one => one.name)).toEqual(['Share link'])
    // Put back as it was, it is what she agreed to again.
    const back = moveGoals([other], { goal: 'g1', structure: { components: [list, saved, share] } }).goal!
    expect(stands(back, null)).toEqual(['approved', 'approved', 'approved'])
    expect(back.design!.dropped).toBeUndefined()
    // An update of a part leaves the structure alone.
    expect(moveGoals(more.goals!, { update: [{ part: 1, status: 'done' }] }).goal!.design).toEqual(more.goal!.design)
  })

  test('a structure that says nothing or contradicts itself changes nothing', () => {
    for (const [components, words] of [[[], 'needs components'], [[{ ...list, needs: ['Nowhere'] }], 'no component'], [[saved, { ...saved, name: 'saved trips' }], 'twice'], [Array.from({ length: 10 }, (_, at) => ({ ...saved, name: `Part ${at}` })), '9 is the most']] as const) {
      const { goals, why } = moveGoals([], { ...plan, structure: { components } })
      expect(goals).toBeUndefined()
      expect(why).toContain(words)
    }
    expect(designFrom({ components: [{ ...saved, paths: ['../secret', '/etc/hosts', './src/save.ts'] }] }).design!.parts[0]!.paths).toEqual(['src/save.ts'])
  })

  test('built is said only when the code shows something that was not there when it was planned', () => {
    const { goal } = moveGoals([], plan)
    goal!.design = noteBefore(goal!.design!, { structure: null } as any)
    const [before, after] = [Date.now() / 1000 - 9000, Date.now() / 1000 + 9000]
    const code = (plannedThere: string[], ...ids: string[]) => ({ plannedThere, plannedSince: Object.fromEntries(plannedThere.map(path => [path, after])), structure: { parts: ids.map(id => ({ id, where: ['a.ts'] })) } })
    expect(stands(goal, code([], 'screens', 'data'))).toEqual(['approved', 'built', 'approved'])
    expect(stands(goal, code(['src/trips']))).toEqual(['built', 'approved', 'approved'])
    expect(stands(goal, code(['src/trips'], 'data'), (part: any) => (part.name === 'Trip list' ? true : false))).toEqual(['verified', 'failed', 'approved'])
    // Saved data was there before this goal: finding it proves nothing.
    const later = noteBefore(designFrom(structure).design!, code([], 'data') as any)
    expect(stands({ ...goal, design: later }, code(['src/trips'], 'data'))).toEqual(['built', 'before', 'suggested'])
    // A file named later that is older than the plan was not built by this goal, and what cannot be told is not called built either.
    expect(stands(goal, { ...code(['src/trips']), plannedSince: { 'src/trips': before } })[0]).toBe('before')
    expect(stands(goal, { ...code(['src/trips']), plannedSince: {} })[0]).toBe('found')
    expect(stands(moveGoals([], plan).goal, code([], 'data'))[1]).toBe('found')
  })

  test('the page shows the structure of the goal under way', () => {
    const goals = [{ id: 'g3', isAgreed: false, design: { parts: [1] } }, { id: 'g2', isAgreed: true }, { id: 'g1', isAgreed: true, design: { parts: [1] } }] as any
    expect(plannedBy(goals)!.id).toBe('g1')
    expect(plannedBy([goals[1]])).toBeNull()
  })
})

describe('what a test result is worth now', () => {
  const { goals, goal } = moveGoals([], { ...plan, update: [{ part: 1, status: 'done' }] })
  const scan = { path: '/p/trips', prs: [], live: { sha: 'abc1234' }, tasks: [], planFiles: [] } as any
  const mark = { branch: 'main', files: { 'src/trips': 'a' }, main: { 'src/trips': 'a' } }
  const report = (criteria: unknown[]) => takeReport(undefined, { criteria }, scan, '2026-12-23T10:00:00Z', false, goal).tests
  const rows = [
    { id: 'saves', title: 'A trip is saved', result: 'passed', observed: 'It was there after a restart.', needs: [1], about: ['Saved trips'], paths: ['./src/trips', '../x'] },
    { id: 'lists', title: 'All trips are listed', result: 'not-tested', needs: [2, 9] },
    { id: 'adds', title: 'A trip can be added', result: 'not-tested', needs: [1] },
    { id: 'edits', title: 'A trip can be changed', result: 'passed', observed: 'The new name was shown.', needs: [1] },
    { id: 'dates', title: 'Trips stand in order of date', result: 'failed', observed: 'May came before March.', needs: [1] },
  ]
  const tests = report(rows)
  tests.criteria = tests.criteria!.map(one => (['saves', 'edits', 'dates'].includes(one.id) ? { ...one, mark } : one))
  const evidence = { saves: { isSame: true, changed: [] }, edits: { isSame: false, changed: ['src/trips'] }, dates: { isSame: true, changed: [] } }
  const standOf = (id: string) => evidenceOf(tests.criteria!.find(one => one.id === id)!, goals, evidence).stand

  test('it knows what is ready, what waits, what still counts and what is old', () => {
    expect(tests.criteria![0]).toMatchObject({ goal: 'g1', needs: [1], about: ['Saved trips'], paths: ['src/trips'] })
    expect(tests.criteria![1]!.needs).toEqual([2])
    expect(rows.map(one => standOf(one.id))).toEqual(['passed', 'waiting', 'ready', 'changed', 'failed'])
    // Nothing recorded about the version: nobody can say.
    expect(evidenceOf({ id: 'saves', result: 'passed' }, goals, evidence).stand).toBe('undated')
    expect(evidenceOf(tests.criteria![0]!, goals, {}).stand).toBe('undated')
  })

  test('a chat is told to test what a test can still tell something about, and nothing else', () => {
    const said = sayTests({ ...scan, evidence }, 'agreed', tests, '', goals)
    const [, listed] = /Requirements: ([^\n]*)/.exec(said.split('\n').slice(2).join('\n')) ?? []
    for (const id of ['adds', 'edits', 'dates']) expect(listed).toContain(`id ${id}`)
    for (const id of ['saves', 'lists']) expect(listed).not.toContain(`id ${id}`)
    expect(said).toContain('has not changed since they passed: saves.')
    expect(said).toContain('lists ("Show the list")')
    expect(testPlan(tests.criteria, goals, evidence).holds.map(({ one }) => one.id)).toEqual(['saves'])
  })

  test('a component is verified only while every result about it counts', () => {
    const about = (id: string) => ({ ...tests.criteria!.find(one => one.id === id)!, about: ['Saved trips'] })
    const holds = (...ids: string[]) => holdsFor({ name: 'Saved trips' }, ids.map(about), goals, evidence)
    expect([holds('saves'), holds('saves', 'edits'), holds('saves', 'dates'), holds()]).toEqual([true, null, false, null])
  })

  test('a result sent again starts without the mark of the one before', () => {
    const again = takeReport(tests, { criteria: [{ ...rows[0], observed: 'Seen again.' }] }, scan, '2026-12-24T10:00:00Z', false, goal).tests.criteria![0]!
    expect(again.mark).toBeUndefined()
    expect(again.paths).toEqual(['src/trips'])
  })
})
