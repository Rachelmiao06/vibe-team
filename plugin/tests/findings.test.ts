import { describe, expect, test } from 'claude-code/testing'

import { editGroup, editRequirements, findingPress, patternPress, sayFinding, sayPattern, sayTests, takeReport } from '../hooks/findings'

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
    // Nothing is fixed on a suspicion.
    expect(patternPress('assign:cause.dead-buttons', tests)).toBeNull()
    const sure = { ...tests, causes: [{ name: 'Dead buttons', why: 'x', fix: 'y', by: 'coordinator' as const, at: '', status: 'confirmed' as const, proof: 'z' }] }
    const group = patternPress('assign:cause.dead-buttons', sure)!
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

describe('a suspected cause', () => {
  const grouped = () => take(first(finding('a', { pattern: 'Dead buttons', where: 'Home' }), finding('b', { pattern: 'Dead buttons', where: 'Contact' }), finding('c', { pattern: 'Lost focus' })),
    { patterns: [{ name: 'Dead buttons', why: 'One handler', fix: 'Fix it once', by: 'coordinator', check: { title: 'Read both', why: 'Same code, one fix', by: 'coordinator' } }, { name: 'Lost focus', why: 'x', fix: 'y', by: 'coordinator' }], analyzed: true }).tests
  const cause = (tests: ReturnType<typeof grouped>, name = 'Dead buttons') => tests.causes!.find(one => one.name === name)
  test('is confirmed only by what was seen', () => {
    const said = (more: object) => take(grouped(), { patterns: [{ name: 'dead buttons', why: '', fix: '', by: 'coordinator', ...more }] })
    expect(cause(grouped())!.check!.title).toBe('Read both')
    expect(said({ status: 'confirmed' }).tests.causes!.at(-1)!.status).toBeUndefined()
    expect(said({ status: 'confirmed' }).notes.join(' ')).toContain('still shown as suspected')
    // One finding that was tried says nothing about the other.
    const one = said({ status: 'confirmed', proof: 'Both use ui.js', tried: [{ id: 'a', holds: true, how: 'Pressed it' }] })
    expect(one.tests.causes!.at(-1)!.status).toBeUndefined()
    expect(one.notes.join(' ')).toContain('send tried for b')
    const both = [{ id: 'a', holds: true, how: 'Pressed it' }, { id: 'b', holds: true, how: 'Pressed it too' }]
    expect(said({ status: 'confirmed', proof: 'Both use ui.js', tried: both }).tests.causes!.at(-1)).toMatchObject({ status: 'confirmed', proof: 'Both use ui.js', why: 'One handler', tried: both })
    // The one with another cause leaves the group.
    const split = said({ status: 'confirmed', proof: 'x', tried: [both[0], { ...both[1], holds: false }] }).tests
    expect(split.failures.map(finding => finding.pattern)).toEqual(['Dead buttons', undefined, 'Lost focus'])
    expect(said({ status: 'confirmed', proof: 'x', tried: both.map(each => ({ ...each, holds: false })) }).notes.join(' ')).toContain('no finding holds it')
    expect(said({ status: 'unclear', proof: 'No access to the logs' }).tests.causes!.at(-1)).toMatchObject({ status: 'unclear', proof: 'No access to the logs' })
  })
  test('stays ruled out, and its findings wait to be analyzed again', () => {
    const { tests, notes } = take(grouped(), { patterns: [{ name: 'Dead buttons', why: '', fix: '', by: 'coordinator', status: 'ruled-out', proof: 'Two files' }] })
    expect(tests.failures.map(one => one.pattern)).toEqual(['Dead buttons', 'Dead buttons', 'Lost focus'])
    expect(notes).toEqual([])
    expect(cause(take(tests, { patterns: [{ name: 'Dead buttons', why: 'Again', fix: '', by: 'coordinator', status: 'suspected' }] }).tests)!.status).toBe('ruled-out')
    expect(sayPattern(scan, patternPress('reanalyze:cause.dead-buttons', tests)!)).toContain('was ruled out')
    const again = take(tests, { patterns: [{ name: 'Old cache', why: 'x', fix: 'y', by: 'coordinator' }], update: [{ id: 'a', pattern: 'Old cache' }, { id: 'b', pattern: 'Old cache' }] }).tests
    expect(Object.fromEntries(again.causes!.map(one => [one.name, one.status]))).toEqual({ 'Dead buttons': 'ruled-out', 'Lost focus': undefined, 'Old cache': undefined })
    expect(sayTests(scan, 'causes', tests)).toContain('Already ruled out: "Dead buttons" (Two files)')
    // The Consultant is called only when she asks for it.
    for (const verb of ['causes', 'checks', 'extract', 'browser'] as const) expect(sayTests(scan, verb, tests)).not.toContain('vibe-team:consultant')
  })
  test('keeps the group she corrected, whatever a later analysis says', () => {
    const confirmed = take(grouped(), { patterns: [{ name: 'Dead buttons', why: '', fix: '', by: 'coordinator', status: 'confirmed', proof: 'Same file', tried: ['a', 'b'].map(id => ({ id, holds: true, how: 'Read it' })) }] }).tests
    const edited = editGroup(confirmed, 'cause.dead-buttons', 'Buttons without an action', { b: 'cause.lost-focus' })!
    expect(edited.failures.map(one => one.pattern)).toEqual(['Buttons without an action', 'Lost focus', 'Lost focus'])
    // What was seen was about the old group.
    expect(cause(edited, 'Buttons without an action')!.status).toBeUndefined()
    const later = take(edited, { update: [{ id: 'b', pattern: 'Dead buttons' }] })
    expect(later.tests.failures[1]!.pattern).toBe('Lost focus')
    expect(later.notes.join(' ')).toContain('Rachel grouped it herself')
    expect(sayTests(scan, 'causes', edited)).toContain('a ("Buttons without an action"), b ("Lost focus")')
    const alone = editGroup(edited, 'cause.lost-focus', 'Lost focus', { b: 'none', c: 'none' })!
    expect(alone.failures.slice(1).map(one => one.pattern)).toEqual([undefined, undefined])
    expect(alone.causes!.map(one => one.name)).toEqual(['Buttons without an action'])
    expect(editGroup(edited, 'cause.gone', 'x', {})).toBe(edited)
  })
})

describe('what the first run with a real chat showed', () => {
  test('a requirement nobody could try this time keeps what was seen before', () => {
    const seen = take(undefined, { criteria: [{ id: 'saves', title: 'Saves', result: 'failed', observed: 'Nothing happened.' }] }).tests
    expect(take(seen, { criteria: [{ id: 'saves', title: 'Saves', result: 'not-tested' }] }).tests.criteria).toEqual(seen.criteria)
    expect(take(seen, { criteria: [{ id: 'saves', title: 'Saves', result: 'not-tested' }] }).notes.join(' ')).toContain('keeps its earlier result (failed)')
    // A result under a new id would leave the old one standing as failed.
    const other = take(seen, { criteria: [{ id: 'save-again', title: 'Saves', result: 'passed', observed: 'Saved.' }] })
    expect(other.tests.criteria).toEqual(seen.criteria)
    expect(other.notes.join(' ')).toContain('saves (Saves)')
  })
  test('a new test is told what is on the page, so one problem stays one finding', () => {
    const tests = first(finding('save-dead', { where: 'Home' }), finding('old', { status: 'dismissed' }))
    for (const press of ['agreed', 'with:maya']) expect(sayTests(scan, press, tests)).toMatch(/On the page already: save-dead \("Problem save-dead", Home\)\. When the same problem/)
    expect(sayTests(scan, 'extract', tests)).not.toContain('On the page already')
  })
  test('an analysis leaves the last test and its test users alone, and takes causes that explain nothing away', () => {
    const was = take(undefined, { target: 'local', did: 'Walked it', testers: [{ id: 'm', name: 'Maya', status: 'done' }], failures: [finding('a', { pattern: 'Old name' })], patterns: [{ name: 'Old name', why: 'x', fix: 'y', by: 'coordinator' }] }).tests
    const { tests, isRun } = take(was, { target: 'the findings', did: 'Read the code', failures: [], analyzed: true, update: [{ id: 'a', pattern: 'New name' }], patterns: [{ name: 'New name', why: 'x', fix: 'y', by: 'coordinator' }] })
    expect(isRun).toBe(false)
    expect(tests.runs).toEqual(was.runs)
    expect(tests.testers).toEqual(was.testers)
    expect(tests.causes!.map(one => one.name)).toEqual(['New name'])
  })
  test('long text ends at a sentence or a word', () => {
    const why = (text: string) => take(first(finding('a', { pattern: 'P' })), { patterns: [{ name: 'P', why: text, fix: 'y', by: 'coordinator' }] }).tests.causes![0]!.why
    expect(why(`${'One sentence here. '.repeat(40)}`)).toMatch(/here\.$/)
    expect(why('word '.repeat(200))).toMatch(/word…$/)
  })
  test('what the test users saw is not mixed with what the check of the requirements saw', () => {
    const save = (more: object) => ({ kind: 'browser', target: 'local', failures: [finding('save', more)] })
    const users = take(undefined, { ...save({ testers: ['Maya', 'Ivy'], example: 'Save does nothing.', effect: 'Nothing is kept.', untested: 'Removing a cup' }), testers: [{ id: 'm', name: 'Maya', status: 'done' }, { id: 'i', name: 'Ivy', status: 'done' }] }).tests
    const both = take(users, { ...save({ testers: ['Requirements tester'], example: 'Save and Remove do nothing.' }), kind: 'agreed' }).tests.failures[0]!
    expect(both).toMatchObject({ source: 'users', testers: ['Maya', 'Ivy'], of: 2, example: 'Save does nothing.', untested: 'Removing a cup' })
    const checked = take(undefined, { ...save({ testers: ['Requirements tester'] }), kind: 'agreed' }).tests
    expect(checked.failures[0]!.source).toBe('requirements')
    expect(take(checked, save({ testers: ['Maya'], example: 'Seen by Maya.' })).tests.failures[0]).toMatchObject({ source: 'users', testers: ['Maya'], example: 'Seen by Maya.' })
  })
})
