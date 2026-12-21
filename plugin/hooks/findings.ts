// The test report: how what a chat sends is read, how it joins what is already there, and what a press on the Tests page says.
// Nothing here runs or asks anything.
import type { Criterion, FindingStatus, Impact, Retest, Scan, TestFailure, TestKind, TestRun, Tests, TestTester, TestTrace } from '../types'

const KINDS = ['browser', 'accessibility', 'ai', 'manual', 'agreed'] as const
const STATUSES = ['found', 'fixing', 'retesting', 'fixed', 'verified', 'needs-you', 'later', 'dismissed'] as const
const IMPACTS = ['blocker', 'major', 'minor', 'suggestion'] as const
const MAX_FINDINGS = 60
const isClosed = (one: TestFailure) => ['verified', 'fixed', 'dismissed'].includes(one.status)
const isHers = (status: FindingStatus) => status === 'later' || status === 'dismissed'

const rows = (value: unknown, max: number) =>
  (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object').slice(0, max) as Record<string, unknown>[]
const str = (value: unknown, max: number) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)).slice(0, max)
const lines = (value: unknown, max: number, count: number) => (Array.isArray(value) ? value : []).map(line => str(line, max).trim()).filter(line => line !== '').slice(0, count)
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)
const among = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined)
// A press on the page names a finding by its id, so an id holds only what a press may carry.
const idFrom = (value: unknown) => str(value, 60).trim().replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '')

// Only a picture that evidence.py took: it stands in the page's own folder of pictures, under a project's name.
const pictureFrom = (value: unknown) => {
  const file = str(value, 160)
  return /^tests\/(?!\.{1,2}\/)[A-Za-z0-9_. -]{1,60}\/[A-Za-z0-9_.-]{1,60}-\d{13}\.png$/.test(file) ? file : ''
}

const retestFrom = (value: unknown, at: string): Retest | undefined => {
  const row = rows([value], 1)[0]
  const result = among(row?.result, ['passed', 'failed'] as const)
  return row && result ? { result, by: str(row.by, 40), how: str(row.how, 400), at } : undefined
}

// The fields that are there only when they were written down.
const extras = (row: Record<string, unknown>, at: string): Partial<TestFailure> => {
  const steps = lines(row.steps, 200, 12)
  const words = { expected: str(row.expected, 400), evidence: str(row.evidence, 600), recommend: str(row.recommend, 400), pattern: str(row.pattern, 80).trim() }
  const impact = among<Impact>(row.impact, IMPACTS)
  const retest = retestFrom(row.retest, at)
  const guard = rows([row.guard], 1)[0]
  const guardKind = among(guard?.kind, ['check', 'rule'] as const)
  const what = str(guard?.what, 300).trim()
  const picture = pictureFrom(row.picture)
  return {
    ...Object.fromEntries(Object.entries(words).filter(([, text]) => text.trim() !== '')),
    ...(steps.length > 0 ? { steps } : {}),
    ...(picture !== '' ? { picture } : {}),
    ...(impact ? { impact } : {}),
    ...(retest ? { retest } : {}),
    ...(guardKind && what !== '' ? { guard: { kind: guardKind, what } } : {}),
  }
}

/** One call of the report tool: a whole run, moves of single findings, or both. */
export function takeReport(was: Tests | undefined, input: Record<string, unknown>, scan: Pick<Scan, 'prs' | 'live'> | null, at = new Date().toISOString()) {
  const notes: string[] = []
  let tests: Tests = was
    ? { ...was, failures: was.failures.map(one => ({ ...one, id: idFrom(one.id) || one.id })) }
    : { target: '', testers: [], failures: [], traces: [], ranAt: at }
  // Nothing is verified because somebody says so: the steps were done again and passed, and that is written with it.
  const proved = (next: TestFailure, given: Retest | undefined, before: TestFailure | undefined): TestFailure => {
    if (given?.result === 'failed' && isClosed(next)) return { ...next, status: 'found' }
    if (next.status !== 'verified' || given?.result === 'passed' || (before?.status === 'verified' && before.retest?.result === 'passed')) return next
    notes.push(`"${next.title}" is shown as fixed, not verified: do its steps again on the fixed version, then send update with retest.`)
    return { ...next, status: 'fixed' }
  }

  const isRun = ['target', 'testers', 'failures', 'traces', 'did'].some(key => input[key] !== undefined)
  if (isRun) {
    const traces = rows(input.traces, 60).map((row, index): TestTrace => ({
      id: str(row.id, 60) || `trace-${index + 1}`,
      tester: str(row.tester, 40),
      input: str(row.input, 1000),
      output: str(row.output, 2000),
      verdict: among(row.verdict, ['ok', 'bad'] as const) ?? 'ok',
      note: str(row.note, 300),
    }))
    const kind: TestKind = among(input.kind, KINDS) ?? 'browser'
    const testers = rows(input.testers, 12).map((row, index): TestTester => ({
      id: str(row.id, 60) || `tester-${index + 1}`,
      name: str(row.name, 40),
      persona: str(row.persona, 300),
      method: str(row.method, 300),
      status: among(row.status, ['waiting', 'running', 'done', 'could-not-test'] as const) ?? 'waiting',
      found: count(row.found),
      kind,
    }))
    const of = testers.filter(one => one.status !== 'could-not-test').length
    const before = new Map(tests.failures.map(one => [one.id, one]))
    // What was found earlier keeps the number of testers of its own run.
    const oldOf = tests.testers.filter(one => one.status !== 'could-not-test').length
    const used = new Set<string>()
    const found = rows(input.failures, 40).map((row, index): TestFailure => {
      const base = idFrom(row.id) || `finding-${index + 1}`
      let id = base
      for (let copy = 2; used.has(id); copy++) id = `${base}-${copy}`
      used.add(id)
      const held = before.get(id)
      const names = lines(row.testers, 40, 12)
      const more = extras(row, at)
      const severity = among(row.severity, ['high', 'medium', 'low'] as const)
      const given = among<FindingStatus>(row.status, STATUSES) ?? 'found'
      const next: TestFailure = {
        ...(held?.expected ? { expected: held.expected } : {}),
        ...(held?.steps ? { steps: held.steps } : {}),
        ...(held?.evidence ? { evidence: held.evidence } : {}),
        ...(held?.recommend ? { recommend: held.recommend } : {}),
        ...(held?.retest ? { retest: held.retest } : {}),
        ...(held?.pattern ? { pattern: held.pattern } : {}),
        ...(held?.guard ? { guard: held.guard } : {}),
        ...(held?.picture ? { picture: held.picture } : {}),
        ...(held?.impact ? { impact: held.impact } : {}),
        ...(severity && !more.impact && !held?.impact ? { severity } : {}),
        ...more,
        id,
        title: str(row.title, 200),
        seen: Math.max(count(row.seen), names.length, 1),
        testers: names,
        example: str(row.example, 600),
        where: str(row.where, 200),
        // Her "Later" and "Dismiss" hold when the same thing is met again.
        status: held && isHers(held.status) && (given === 'found' || given === 'needs-you') ? held.status : given,
        fix: str(row.fix, 400),
        ...(of > 0 ? { of } : {}),
        foundAt: held ? (held.foundAt ?? tests.ranAt) : at,
      }
      return proved(next, more.retest, held)
    })
    const kept = tests.failures.filter(one => !used.has(one.id)).map(one => ({ ...one, foundAt: one.foundAt ?? tests.ranAt, ...(one.of || oldOf === 0 ? {} : { of: oldOf }) }))
    // Over the limit, what is settled goes first.
    const all = [...found, ...kept]
    const failures = all.length <= MAX_FINDINGS ? all : [...all.filter(one => !isClosed(one)), ...all.filter(isClosed)].slice(0, MAX_FINDINGS)
    const heads = Object.fromEntries((Array.isArray(input.prs) ? input.prs : []).slice(0, 20).flatMap(number => {
      const pr = scan?.prs.find(one => one.number === number)
      return pr?.head ? [[String(number), pr.head]] : []
    }))
    const target = str(input.target, 300)
    const run: TestRun = { kind, target, did: str(input.did, 200), at, prs: heads }
    const notChecked = lines(input.notChecked, 200, 5)
    tests = {
      ...tests,
      target,
      // Those who ran another kind of test stay with it.
      testers: [...testers, ...tests.testers.filter(one => (one.kind ?? kindOf(tests, one)) !== kind).map(one => ({ ...one, kind: one.kind ?? kindOf(tests, one) }))],
      failures,
      traces: traces.length > 0 || kind === 'ai' ? traces : tests.traces,
      // A check of what was agreed walks no pages: what the test users left out stays said.
      notChecked: notChecked.length > 0 || testers.length > 0 ? notChecked : (tests.notChecked ?? []),
      runs: [run, ...(tests.runs ?? oldRuns(tests)).filter(one => one.kind !== kind)],
      ranAt: at,
    }
    const isOver = testers.length > 0 && testers.every(one => one.status === 'done' || one.status === 'could-not-test')
    if (isOver && notChecked.length === 0) notes.push('The page says that nobody wrote down what was not checked: send notChecked with the report.')
    const open = kept.filter(one => !isClosed(one))
    if (open.length > 0) notes.push(`Still on the page from before: ${open.map(one => one.id).join(', ')}. Drop only those you merged into another or that were a mistake.`)
    const hers = failures.filter(one => one.status === 'dismissed')
    if (hers.length > 0) notes.push(`She dismissed these, do not report them again: ${hers.map(one => `"${one.title}"`).join(', ')}.`)
  }

  for (const row of rows(input.update, 40)) {
    const id = idFrom(row.id)
    const held = tests.failures.find(one => one.id === id)
    if (!held) {
      notes.push(`Nothing changed for "${id}": no finding has that id.`)
      continue
    }
    const more = extras(row, at)
    const next: TestFailure = { ...held, ...more, status: among<FindingStatus>(row.status, STATUSES) ?? held.status, ...(typeof row.fix === 'string' ? { fix: str(row.fix, 400) } : {}) }
    if (more.impact) delete next.severity
    const kept = proved(next, more.retest, held)
    tests = { ...tests, failures: tests.failures.map(one => (one.id === id ? kept : one)) }
  }
  const known = new Map((tests.criteria ?? []).map(one => [one.id, one]))
  const criteria = rows(input.criteria, 40).flatMap((row): Criterion[] => {
    const task = count(row.task)
    const id = task > 0 ? `task-${task}` : idFrom(row.id)
    const held = known.get(id)
    const title = str(row.title, 200).trim() || held?.title || ''
    const result = among(row.result, ['passed', 'failed', 'not-tested'] as const)
    if (id === '' || !result || (title === '' && task === 0)) {
      notes.push(`"${id || title}" was left out: a requirement needs an id, a title and a result.`)
      return []
    }
    const observed = result === 'not-tested' ? '' : str(row.observed, 400).trim()
    if (result !== 'not-tested' && observed === '') {
      notes.push(`"${id}" was left out: say in "observed" what was seen when it was tried.`)
      return []
    }
    const steps = lines(row.steps, 200, 12)
    const picture = result === 'not-tested' ? '' : pictureFrom(row.picture)
    if (picture === '' && str(row.picture, 1) !== '') notes.push(`The picture of "${id}" is not shown: give the picture that evidence.py printed.`)
    return [{
      id, title, result, observed,
      expected: str(row.expected, 400).trim() || held?.expected || '',
      steps: steps.length > 0 ? steps : (held?.steps ?? []),
      by: str(row.by, 60), at, on: scan?.live.sha ?? '',
      ...(task > 0 ? { task } : {}),
      ...(picture !== '' ? { picture } : {}),
    }]
  })
  if (criteria.length > 0) tests = { ...tests, criteria: [...(tests.criteria ?? []).map(one => criteria.find(now => now.id === one.id) ?? one), ...criteria.filter(one => !known.has(one.id))].slice(-100) }
  const dropped = lines(input.drop, 60, 40).map(idFrom)
  if (dropped.length > 0) {
    tests = { ...tests, failures: tests.failures.filter(one => !dropped.includes(one.id)), ...(tests.criteria ? { criteria: tests.criteria.filter(one => !dropped.includes(one.id)) } : {}) }
  }
  return { tests, notes, isRun, isEmpty: !isRun && criteria.length === 0 && notes.length === 0 && rows(input.update, 1).length === 0 && dropped.length === 0 }
}

// A report from before the kinds: a run in which every tester only asked the AI walked no page.
export const kindOf = (tests: Pick<Tests, 'traces' | 'testers'>, tester: TestTester): TestKind =>
  tester.name === 'Noor' || (tests.traces.length > 0 && tests.testers.every(one => tests.traces.some(trace => trace.tester === one.name))) ? 'ai' : 'browser'
const oldRuns = (tests: Tests): TestRun[] =>
  [...new Set(tests.testers.map(one => one.kind ?? kindOf(tests, one)))].map(kind => ({ kind, target: tests.target, did: '', at: tests.ranAt, prs: {} }))

/** A press on a finding: "fix:login-screen". */
export const FINDING_VERBS = ['fix', 'retest', 'later', 'dismiss', 'reopen', 'guard'] as const
export type FindingVerb = (typeof FINDING_VERBS)[number]
export function findingPress(postId: string | null | undefined, tests: Tests | undefined) {
  const [, verb, id] = /^([a-z]+):(.+)$/.exec(postId ?? '') ?? []
  const finding = tests?.failures.find(one => one.id === id)
  return finding && FINDING_VERBS.includes(verb as FindingVerb) ? { verb: verb as FindingVerb, finding } : null
}
// What she decides herself is on the page at once; the chat is not asked.
export const HER_STATUS: Partial<Record<FindingVerb, FindingStatus>> = { later: 'later', dismiss: 'dismissed', reopen: 'found' }

const REPORT = 'mcp__vibe-team__test_report'
const GUIDE = '~/dev/vibe-team/plugin/guides/testing.md'
const told = (one: TestFailure) =>
  [
    `"${one.title}" (${one.id})`,
    one.where && `Where: ${one.where}`,
    one.example && `What happened: ${one.example}`,
    one.expected && `Expected: ${one.expected}`,
    one.steps?.length && `Steps: ${one.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}`,
    one.recommend && `Recommended: ${one.recommend}`,
    one.fix && `Written about it before: ${one.fix}`,
  ].filter(Boolean).join('\n')

export const sayFinding = (scan: Pick<Scan, 'path'>, verb: 'fix' | 'retest' | 'guard', one: TestFailure) => `In ${scan.path}: ${{
  fix: `fix this finding of a test, and only this. First set it to "fixing" (${REPORT}, update). Fix it on a branch with a pull request, do its steps again on the fixed version, then send update: "verified" with retest when they pass, "found" with retest when they do not. If the fix is a choice of taste or something only she can do, ask her with a decision first.`,
  retest: `retest this finding of a test. Change no code. First set it to "retesting" (${REPORT}, update). Read ${GUIDE}, do its steps again on the version that should have the fix, then send update with retest: "verified" when they pass, "found" when they do not. If it cannot be tried, set it back and tell her why.`,
  guard: `this finding is fixed. Add something that stops it from coming back: a test, a lint rule or a refused command, on a branch with a pull request, seen failing on the old mistake and passing on the fix. Then send update with guard (${REPORT}). If only a person can judge it, offer her a written rule instead.`,
}[verb]}\n${told(one)}`

const ASK: Record<string, string> = {
  browser: 'Browser journeys: test users walk the pages in a browser. One or two of them for a small change; all five (Maya, Sam, Lin, Omar, Ivy) when nothing was tested yet.',
  accessibility: 'Accessibility: Ivy goes through the main pages with the keyboard only and as a screen reader reads them, and you measure the contrast of the text in the browser. Kind "accessibility".',
  ai: 'AI evaluation: Noor asks the AI the same thing many ways, with traces. Kind "ai".',
  manual: 'Manual review: tell Rachel in at most three short lines what to try herself, wait for what she saw, then write it down in her words. Kind "manual".',
  agreed: `What was agreed: read the project's plan (docs, README, the "Done when" of its tasks) and list, in plain words, what the product must do for the people who use it: at most ten, each something anyone could try. Never ask Rachel for them, and never list what the plan does not say. Then one helper that did not build it tries each on the running product, not by reading the code, and takes a picture of what it saw with evidence.py. Send criteria with kind "agreed", also those nobody could try, as "not-tested". One that failed is a finding too.`,
  scenario: 'A scenario of hers: ask Rachel in one line what somebody should try, then send one test user who does exactly that. Kind "browser".',
  causes: 'No test this time: read the findings on the page again and find those that share one cause. Send update with the same few words in pattern for each of them; leave alone what stands by itself.',
  fixes: 'Retest the findings that are fixed but were not tried again: do their steps again, then send update with retest for each.',
}
// A task with a "Done when" is a requirement before anybody has tried it.
function requirement(scan: Pick<Scan, 'tasks'>, tests: Tests | undefined, id: string): Pick<Criterion, 'id' | 'title' | 'expected' | 'observed' | 'steps' | 'task'> | null {
  const held = tests?.criteria?.find(one => one.id === id)
  const task = scan.tasks?.find(one => `task-${one.number}` === id)
  if (!held && !task) return null
  return { id, title: held?.title || task?.title || '', expected: held?.expected || task?.doneWhen || '', observed: held?.observed ?? '', steps: held?.steps ?? [], ...(task ? { task: task.number } : {}) }
}

/** "test" names one requirement ("agreed:task-12"), one kind, or several with a dot between them, as the recommended ones are. */
export function sayTests(scan: Pick<Scan, 'path' | 'prs' | 'tasks'>, postId: string, tests: Tests | undefined) {
  const one = postId.startsWith('agreed:') ? requirement(scan, tests, postId.slice(7)) : null
  if (one) {
    return [
      `In ${scan.path}: test this one thing that was agreed again, on the running product, by a helper that did not build it. Read ${GUIDE} first. Change no code. Send the result with ${REPORT}: criteria, with the same ${one.task ? `task ${one.task}` : `id "${one.id}"`}, and a picture of what was seen.`,
      `Agreed: ${one.title}`, one.expected && `Expected: ${one.expected}`, one.observed && `Seen last time: ${one.observed}`,
      one.steps.length > 0 ? `Steps: ${one.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}` : '',
    ].filter(Boolean).join('\n')
  }
  const asked = [...new Set(postId.split('.'))].flatMap(kind => (ASK[kind] ? [`- ${ASK[kind]}`] : []))
  if (asked.length === 0) return ''
  const waiting = (tests?.failures ?? []).filter(one => one.status === 'fixed' && one.impact).map(one => one.id)
  const open = scan.prs.filter(pr => !pr.isDraft).map(pr => `#${pr.number} ${pr.title}`)
  return [
    `In ${scan.path}: run ${asked.length === 1 ? 'this test' : 'these tests'}. Read ${GUIDE} first, and write what comes out with ${REPORT}. Change no code.`,
    ...asked,
    postId.split('.').includes('fixes') && waiting.length > 0 ? `Fixed, not tried again: ${waiting.join(', ')}.` : '',
    open.length > 0 ? `Open changes: ${open.slice(0, 6).join('; ')}. Test the version she would merge, and name its pull requests in prs.` : '',
    tests?.notChecked?.length ? `Not checked last time: ${tests.notChecked.join('; ')}.` : '',
  ].filter(line => line !== '').join('\n')
}
