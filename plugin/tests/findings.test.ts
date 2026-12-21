import { describe, expect, test } from 'claude-code/testing'

import { editRequirements, findingPress, patternPress, sayFinding, sayPattern, sayTests, takeReport } from '../hooks/findings'

const scan = { path: '/p/shop', prs: [{ number: 12, title: 'Add the cart', head: 'b'.repeat(40), isDraft: false }], live: { sha: 'abc1234' }, tasks: [{ number: 5, title: 'Cart', doneWhen: 'A cup can be bought.', isDone: true }] } as any
const maya = { id: 'm', name: 'Maya', status: 'done' }
const run = (failures: unknown[], more = {}) => ({ target: 'the preview', testers: [maya], failures, notChecked: ['x'], ...more })
const finding = (id: string, more = {}) => ({ id, title: `Problem ${id}`, impact: 'major', status: 'found', testers: ['Maya'], ...more })
const take = (was: any, input: any) => takeReport(was, input, scan, '2026-12-20T10:00:00Z')
const first = (...failures: unknown[]) => take(undefined, run(failures)).tests

describe('a test report joins what is already there', () => {
  test('a later run keeps what was found before, until the chat drops it', () => {
    const again = take(first(finding('login')), run([finding('menu')]))
    expect(again.tests.failures.map(one => one.id)).toEqual(['menu', 'login'])
    expect(again.notes.join(' ')).toContain('login')
    expect(take(again.tests, { drop: ['login'] }).tests.failures.map(one => one.id)).toEqual(['menu'])
  })

  test('an impact is never made up: an old severity stays one, and nothing given stays nothing', () => {
    const [old, bare] = first(finding('a', { impact: undefined, severity: 'high' }), finding('b', { impact: 'terrible' })).failures
    expect(old).toMatchObject({ severity: 'high' })
    expect(old).not.toHaveProperty('impact')
    expect(bare).not.toHaveProperty('impact')
    expect(bare).not.toHaveProperty('severity')
  })

  test('a field is there only when it was written down', () => {
    const [bare] = first(finding('a', { expected: ' ', steps: [] })).failures
    for (const name of ['expected', 'steps', 'evidence', 'recommend', 'retest', 'picture', 'guard']) expect(bare).not.toHaveProperty(name)
  })

  test('her Later and Dismiss hold when the same thing is met again', () => {
    const was = first(finding('a', { status: 'dismissed' }), finding('b', { status: 'later' }))
    expect(take(was, run([finding('a'), finding('b')])).tests.failures.map(one => one.status)).toEqual(['dismissed', 'later'])
  })
})

describe('nothing is verified until it was tried again', () => {
  const passed = { result: 'passed', by: 'Maya', how: 'Did the steps again' }
  const status = (row: object, was = first(finding('a', { status: 'fixing' }))) => take(was, { update: [{ id: 'a', ...row }] })

  test('"verified" without a passed retest is shown as fixed, and the chat is told', () => {
    const { tests, notes } = status({ status: 'verified' })
    expect(tests.failures[0].status).toBe('fixed')
    expect(notes.join(' ')).toContain('not verified')
  })
  test('with a passed retest it is verified, with who and when', () => {
    expect(status({ status: 'verified', retest: passed }).tests.failures[0]).toMatchObject({ status: 'verified', retest: { result: 'passed', by: 'Maya', at: '2026-12-20T10:00:00Z' } })
  })
  test('a failed retest opens it again, whatever the chat calls it', () => {
    const was = status({ status: 'verified', retest: passed }).tests
    expect(status({ status: 'verified', retest: { ...passed, result: 'failed' } }, was).tests.failures[0].status).toBe('found')
  })
  test('an id nobody knows changes nothing and says so', () => {
    expect(take(first(finding('a')), { update: [{ id: 'z', status: 'fixed' }] }).notes.join(' ')).toContain('no finding has that id')
  })
})

describe('what was agreed', () => {
  const row = { id: 'opens', title: 'Anyone can open it', expected: 'It opens.', observed: 'A login came up.', result: 'failed', by: 'Signed-out browser', picture: 'tests/shop/opens-1797817836340.png' }
  const criteria = (...rows: object[]) => take(undefined, { criteria: rows })

  test('is kept with what was seen, and the version it was seen on', () => {
    expect(criteria(row).tests.criteria).toMatchObject([{ ...row, on: 'abc1234' }])
  })
  test('a result nobody saw is not taken', () => {
    const { tests, notes } = criteria({ ...row, result: 'passed', observed: '' })
    expect(tests.criteria ?? []).toEqual([])
    expect(notes.join(' ')).toContain('what was seen')
  })
  test('what could not be tried stays "not tested", without a picture or something seen', () => {
    const [one] = criteria({ ...row, result: 'not-tested' }).tests.criteria!
    expect(one).toMatchObject({ result: 'not-tested', observed: '' })
    expect(one).not.toHaveProperty('picture')
  })
  test('a new result replaces the old one, with its picture, and keeps its place', () => {
    const was = criteria(row, { ...row, id: 'pays', title: 'Pays' }).tests
    const { tests } = take(was, { criteria: [{ id: 'opens', result: 'passed', observed: 'The page opened.' }] })
    expect(tests.criteria).toMatchObject([{ id: 'opens', title: 'Anyone can open it', expected: 'It opens.', result: 'passed' }, { id: 'pays' }])
    expect(tests.criteria![0]).not.toHaveProperty('picture')
  })
  for (const picture of ['../secret.png', 'tests/../../x-1797817836340.png', 'https://x.example/a.png', 'tests/shop/opens.png']) {
    test(`a picture evidence.py did not take is not shown: ${picture}`, () => {
      const { tests, notes } = criteria({ ...row, picture })
      expect(tests.criteria![0]).not.toHaveProperty('picture')
      expect(notes.join(' ')).toContain('evidence.py')
    })
  }
})

describe('a press on the Tests page', () => {
  test('names a finding that is there, and something that can be done with it', () => {
    const tests = first(finding('login'))
    expect(findingPress('fix:login', tests)).toMatchObject({ verb: 'fix', finding: { id: 'login' } })
    for (const id of ['fix:gone', 'delete:login', 'login', '', null]) expect(findingPress(id, tests)).toBeNull()
  })
  test('a fix or a retest carries what happened, and asks for the steps to be done again', () => {
    const [one] = first(finding('login', { example: 'A login came up', steps: ['Open it'] })).failures
    for (const verb of ['fix', 'retest'] as const) expect(sayFinding(scan, verb, one)).toMatch(/steps again[\s\S]*A login came up[\s\S]*1\. Open it/)
    expect(sayFinding(scan, 'retest', one)).toContain('Change no code')
  })
  test('several tests go in one message, and a kind nobody knows asks nothing', () => {
    expect(sayTests(scan, 'browser.accessibility', undefined)).toMatch(/Browser journeys[\s\S]*Accessibility[\s\S]*#12 Add the cart/)
    expect(sayTests(scan, 'nothing', undefined)).toBe('')
  })
  test('one thing that was agreed is tested alone, also a task nobody tried yet', () => {
    expect(sayTests(scan, 'agreed:task-5', undefined)).toMatch(/task 5[\s\S]*A cup can be bought/)
    expect(sayTests(scan, 'agreed:gone', undefined)).toBe('')
  })
})

describe('what a press says when it needs more than one finding', () => {
  const tests = first(finding('a', { pattern: 'Dead buttons', where: 'Home' }), finding('b', { pattern: 'Dead buttons', where: 'Home, About' }), finding('c', { where: 'About' }))
  test('a group is found by its cause or its page, and a fix is asked for once', () => {
    const group = patternPress('assign:cause.dead-buttons', tests)!
    expect(group.list.map(one => one.id)).toEqual(['a', 'b'])
    expect(sayPattern(scan, group)).toMatch(/shared cause[\s\S]*once[\s\S]*Problem a[\s\S]*Problem b/)
    expect(patternPress('investigate:page.about', tests)!.list.map(one => one.id)).toEqual(['b', 'c'])
    for (const id of ['assign:cause.gone', 'delete:cause.dead-buttons', '', null]) expect(patternPress(id, tests)).toBeNull()
  })
  test('a new test names the test users she picked and her words', () => {
    const said = sayTests(scan, 'with:maya.ivy', tests, 'Send the form')
    expect(said).toMatch(/Maya, Ivy[\s\S]*Send the form/)
    expect(sayTests(scan, 'with:nobody', tests)).toBe('')
  })
  test('a checklist is only drafted, from the sources she ticked', () => {
    const said = sayTests({ ...scan, planFiles: ['README.md', 'docs/SPEC.md'] }, 'extract:plan', undefined)
    expect(said).toMatch(/test nothing yet[\s\S]*Read only: docs\/SPEC\.md\./)
    expect(said).not.toContain('README.md.')
  })
})

describe('advice carries the name of who gave it', () => {
  const proposal = { kind: 'check', verifies: 'It opens', why: 'x', by: 'consultant' }
  test('the Consultant is named only when that helper ran', () => {
    const was = first(finding('a'))
    const by = (hasConsulted: boolean) => takeReport(was, { update: [{ id: 'a', proposal }] }, scan, 'now', hasConsulted)
    expect(by(true).tests.failures[0]!.proposal!.by).toBe('consultant')
    expect(by(false).tests.failures[0]!.proposal!.by).toBe('coordinator')
    expect(by(false).notes.join(' ')).toContain('did not run')
  })
  test('a check without both runs is told to prove itself', () => {
    const was = first(finding('a'))
    expect(take(was, { update: [{ id: 'a', guard: { kind: 'check', what: 'x' } }] }).notes.join(' ')).toContain('not proven')
    expect(take(was, { update: [{ id: 'a', guard: { kind: 'check', what: 'x', failedOn: 'f', passedOn: 'p' } }] }).notes).toEqual([])
  })
})

describe('her own requirements', () => {
  test('are kept in her words, start again when changed, and stay out when she takes them out', () => {
    const at = '2026-12-20T10:00:00Z'
    const added = editRequirements(undefined, scan, 'add', 'Anyone can open it', at)!
    const { id } = added.criteria![0]!
    expect(added.criteria).toMatchObject([{ title: 'Anyone can open it', result: 'not-tested', isHers: true }])
    const tested = take(added, { criteria: [{ id, title: 'Reworded', result: 'passed', observed: 'Opened.' }] }).tests
    expect(tested.criteria).toMatchObject([{ title: 'Anyone can open it', result: 'passed', isHers: true }])
    expect(editRequirements(tested, scan, id, 'Anyone can buy it', at)!.criteria).toMatchObject([{ id, title: 'Anyone can buy it', result: 'not-tested', observed: '' }])
    const gone = editRequirements(tested, scan, `remove:${id}`, '', at)!
    expect(gone.criteria).toEqual([])
    const back = take(gone, { criteria: [{ id, title: 'x', result: 'not-tested' }] })
    expect(back.tests.criteria).toEqual([])
    expect(back.notes.join(' ')).toContain('she removed')
  })
})
