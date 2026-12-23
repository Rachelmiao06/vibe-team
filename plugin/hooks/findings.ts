// The test report: how what a chat sends is read, how it joins what is already there, and what a press on the Tests page says.
// Nothing here runs or asks anything.
import { testPlan } from './verify.js'
import type { Advice, Cause, Criterion, FindingStatus, Goal, Impact, Retest, Scan, TestFailure, TestKind, TestRun, Tests, TestTester, TestTrace } from '../types'

const KINDS = ['browser', 'accessibility', 'ai', 'manual', 'agreed'] as const
const STATUSES = ['found', 'fixing', 'retesting', 'fixed', 'verified', 'needs-you', 'later', 'dismissed'] as const
const IMPACTS = ['blocker', 'major', 'minor', 'suggestion'] as const
const MAX_FINDINGS = 60
const PLACES = ['local', 'preview', 'live'] as const
const isClosed = (one: TestFailure) => ['verified', 'fixed', 'dismissed'].includes(one.status)
const isHers = (status: FindingStatus) => status === 'later' || status === 'dismissed'

// What a finding keeps when a later run meets it again and does not say it once more.
const KEPT = ['expected', 'effect', 'untested', 'steps', 'evidence', 'recommend', 'retest', 'pattern', 'guard', 'picture', 'impact', 'proposal', 'noGuard', 'action', 'isGroupHers'] as const

const rows = (value: unknown, max: number) =>
  (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object').slice(0, max) as Record<string, unknown>[]
const str = (value: unknown, max: number) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)).slice(0, max)
// Words that are read on the page end at a sentence, or at a word, never in the middle of one.
const brief = (value: unknown, max: number) => {
  const text = str(value, 4000).trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trim()}…`
}
const isSame = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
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
  return row && result ? { result, by: str(row.by, 40), how: brief(row.how, 400), at } : undefined
}

// The Consultant's name stands only on advice that helper gave: the plugin knows whether it ran.
type Who = { at: string; hasConsulted: boolean }
const adviceFrom = (row: Record<string, unknown>, { at, hasConsulted }: Who): Advice => ({ why: brief(row.why, 400), by: row.by === 'consultant' && hasConsulted ? 'consultant' : 'coordinator', at })

// The fields that are there only when they were written down.
const extras = (row: Record<string, unknown>, who: Who): Partial<TestFailure> => {
  const steps = lines(row.steps, 200, 12)
  const words = { expected: brief(row.expected, 400), effect: brief(row.effect, 300), untested: brief(row.untested, 300), evidence: brief(row.evidence, 600), recommend: brief(row.recommend, 400), pattern: str(row.pattern, 80).trim() }
  const impact = among<Impact>(row.impact, IMPACTS)
  const retest = retestFrom(row.retest, who.at)
  const guard = rows([row.guard], 1)[0]
  const guardKind = among(guard?.kind, ['check', 'rule'] as const)
  const what = brief(guard?.what, 300)
  const proof = { failedOn: brief(guard?.failedOn, 300), passedOn: brief(guard?.passedOn, 300) }
  const proposal = rows([row.proposal], 1)[0]
  const proposalKind = among(proposal?.kind, ['check', 'rule'] as const)
  const verifies = brief(proposal?.verifies, 300)
  const action = rows([row.action], 1)[0]
  const actor = among(action?.who, ['you', 'agent'] as const)
  const title = str(action?.title, 120).trim()
  const picture = pictureFrom(row.picture)
  return {
    ...Object.fromEntries(Object.entries(words).filter(([, text]) => text.trim() !== '')),
    ...(steps.length > 0 ? { steps } : {}),
    ...(picture !== '' ? { picture } : {}),
    ...(impact ? { impact } : {}),
    ...(retest ? { retest } : {}),
    ...(guardKind && what !== '' ? { guard: { kind: guardKind, what, ...Object.fromEntries(Object.entries(proof).filter(([, text]) => text !== '')) } } : {}),
    ...(proposal && proposalKind && verifies !== '' ? { proposal: { kind: proposalKind, verifies, ...adviceFrom(proposal, who) } } : {}),
    ...(action && actor && title !== '' ? { action: { who: actor, title, why: brief(action.why, 300), steps: lines(action.steps, 200, 8) } } : {}),
  }
}

/** One call of the report tool: a whole run, moves of single findings, or both. */
export function takeReport(was: Tests | undefined, input: Record<string, unknown>, scan: Pick<Scan, 'prs' | 'live'> | null, at = new Date().toISOString(), hasConsulted = false, goal?: Pick<Goal, 'id' | 'parts'>) {
  const notes: string[] = []
  const who: Who = { at, hasConsulted }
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
  // A group she corrected herself stays as she made it.
  const grouped = (next: TestFailure, before: TestFailure | undefined): TestFailure => {
    if (!before?.isGroupHers || next.pattern === before.pattern) return next
    notes.push(`"${next.title}" stays ${before.pattern ? `in "${before.pattern}"` : 'without a group'}: you grouped it yourself.`)
    const { pattern: _, ...rest } = next
    return { ...rest, ...(before.pattern ? { pattern: before.pattern } : {}) }
  }

  // An analysis is no test: what it says it looked at never replaces the last run and its test users.
  const isAnalysis = (input.analyzed === true || rows(input.patterns, 1).length > 0) && !['testers', 'failures', 'traces'].some(key => rows(input[key], 1).length > 0)
  const isRun = !isAnalysis && ['target', 'testers', 'failures', 'traces', 'did'].some(key => input[key] !== undefined)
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
      // Two tests can meet one problem. What the test users saw themselves is not mixed with what a check of the requirements saw.
      const isUsers = kind !== 'agreed'
      const isTheirs = !isUsers && held?.source === 'users'
      const names = isTheirs ? held.testers : lines(row.testers, 40, 12)
      const more = extras(row, who)
      const severity = among(row.severity, ['high', 'medium', 'low'] as const)
      const given = among<FindingStatus>(row.status, STATUSES) ?? 'found'
      const next: TestFailure = {
        ...Object.fromEntries(KEPT.flatMap(key => (held?.[key] ? [[key, held[key]]] : []))),
        ...(severity && !more.impact && !held?.impact ? { severity } : {}),
        ...more,
        id,
        title: str(row.title, 200),
        seen: Math.max(count(row.seen), names.length, 1),
        testers: names,
        source: isUsers || isTheirs ? 'users' : 'requirements',
        example: isTheirs ? held.example : brief(row.example, 600),
        where: str(row.where, 200),
        // Her "Later" and "Dismiss" hold when the same thing is met again.
        status: held && isHers(held.status) && (given === 'found' || given === 'needs-you') ? held.status : given,
        fix: brief(row.fix, 400),
        ...(isTheirs ? (held.of || oldOf ? { of: held.of || oldOf } : {}) : of > 0 && isUsers ? { of } : {}),
        foundAt: held ? (held.foundAt ?? tests.ranAt) : at,
      }
      return grouped(proved(next, more.retest, held), held)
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
    const run: TestRun = { kind, target, did: str(input.did, 200), at, prs: heads, ...(among(input.place, PLACES) ? { place: among(input.place, PLACES) } : {}) }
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
    const more = extras(row, who)
    const next: TestFailure = { ...held, ...more, status: among<FindingStatus>(row.status, STATUSES) ?? held.status, ...(typeof row.fix === 'string' ? { fix: brief(row.fix, 400) } : {}) }
    if (more.impact) delete next.severity
    const kept = grouped(proved(next, more.retest, held), held)
    if (more.guard?.kind === 'check' && !(more.guard.failedOn && more.guard.passedOn)) notes.push(`The check for "${held.title}" is shown as not proven: run it on the original mistake and on the fix, then send guard with failedOn and passedOn.`)
    tests = { ...tests, failures: tests.failures.map(one => (one.id === id ? kept : one)) }
  }
  const causes = rows(input.patterns, 20).flatMap((row): Cause[] => {
    const name = str(row.name, 80).trim()
    if (name === '') return []
    const proof = brief(row.proof, 400)
    const said = among(row.status, ['suspected', 'confirmed', 'ruled-out', 'unclear'] as const)
    const was = tests.causes?.find(one => isSame(one.name, name))
    const members = tests.failures.filter(one => isSame(one.pattern ?? '', name) && !isClosed(one) && one.status !== 'later')
    const tried = rows(row.tried, 40).flatMap(one => (typeof one.holds === 'boolean' && tests.failures.some(held => held.id === idFrom(one.id)) ? [{ id: idFrom(one.id), holds: one.holds, how: brief(one.how, 300) }] : []))
    // One finding that was looked at says nothing about the others: that is how a suspicion confirms itself.
    const untried = members.filter(one => !tried.some(each => each.id === one.id && each.how !== ''))
    const why = proof === '' ? 'say in proof what was seen that settles it, or what is still missing' : said !== 'confirmed' ? ''
      : untried.length > 0 ? `try each finding by itself and send tried for ${untried.map(one => one.id).join(', ')}` : members.length > 0 && !members.some(one => tried.some(each => each.id === one.id && each.holds)) ? 'no finding holds it, so it is ruled out' : ''
    if (said && said !== 'suspected' && why !== '') notes.push(`"${name}" is still shown as suspected: ${why}.`)
    if (was?.status === 'ruled-out' && said === 'suspected') notes.push(`"${name}" was ruled out and stays so: give another cause another name.`)
    const isHeld = was?.status !== undefined && (said === undefined || (said === 'suspected' && was.status === 'ruled-out'))
    const settled = said && said !== 'suspected' && why === '' ? { status: said, proof, ...(tried.length > 0 ? { tried } : {}) } : isHeld ? { status: was.status, proof: was.proof ?? '', ...(was.tried ? { tried: was.tried } : {}) } : {}
    const technical = brief(row.technical, 500) || was?.technical || ''
    const check = rows([row.check], 1)[0]
    const title = str(check?.title, 120).trim()
    return [{
      name, fix: brief(row.fix, 400) || was?.fix || '', ...adviceFrom(row, who), why: brief(row.why, 400) || was?.why || '', ...(technical === '' ? {} : { technical }), ...settled,
      ...(check && title !== '' ? { check: { title, detail: brief(check.detail, 400), ...adviceFrom(check, who) } } : was?.check ? { check: was.check } : {}),
    }]
  })
  if (causes.length > 0) tests = { ...tests, causes: [...(tests.causes ?? []).filter(one => !causes.some(now => isSame(now.name, one.name))), ...causes].slice(-40) }
  // A cause that explains nothing any more goes, unless it was ruled out: that is worth knowing next time.
  if (causes.length > 0) tests = { ...tests, causes: tests.causes!.filter(one => one.status === 'ruled-out' || causes.includes(one) || tests.failures.some(finding => isSame(finding.pattern ?? '', one.name))) }
  if (input.analyzed === true) tests = { ...tests, analyzedAt: at }
  // A finding that turned out to have another cause leaves the group; what she grouped herself stays. A group that was ruled out waits as it is to be analyzed again.
  const apart = causes.filter(one => one.status === 'confirmed' && one.tried?.some(each => !each.holds))
  if (apart.length > 0) {
    tests = { ...tests, failures: tests.failures.map(one => {
      if (one.isGroupHers || !apart.some(cause => isSame(cause.name, one.pattern ?? '') && cause.tried!.some(each => each.id === one.id && !each.holds))) return one
      const { pattern: _, ...rest } = one
      return rest
    }) }
  }
  for (const one of causes) if (one.status !== 'ruled-out' && !tests.failures.some(finding => isSame(finding.pattern ?? '', one.name))) notes.push(`No finding carries the pattern "${one.name}": send update with pattern for each that shares it.`)
  if (!hasConsulted && JSON.stringify([input.patterns, input.failures, input.update]).includes('"by":"consultant"')) notes.push('The advice is shown as yours: vibe-team:consultant did not run in this chat.')
  const known = new Map((tests.criteria ?? []).map(one => [one.id, one]))
  const criteria = rows(input.criteria, 40).flatMap((row): Criterion[] => {
    const task = count(row.task)
    const id = task > 0 ? `task-${task}` : idFrom(row.id)
    const held = known.get(id)
    const title = held?.isHers ? held.title : str(row.title, 200).trim() || held?.title || ''
    const result = among(row.result, ['passed', 'failed', 'not-tested'] as const)
    if (id === '' || !result || (title === '' && task === 0)) {
      notes.push(`"${id || title}" was left out: a requirement needs an id, a title and a result.`)
      return []
    }
    if (tests.removed?.includes(id)) {
      notes.push(`"${id}" was left out: she removed this requirement.`)
      return []
    }
    // The list is hers to extend. A result under a new id would stand beside the old one, which goes on saying "failed".
    if (!held && known.size > 0 && task === 0 && result !== 'not-tested') {
      notes.push(`"${id}" was left out: it is not on her list. Send its result again with the id of the requirement it belongs to: ${[...known.values()].map(one => `${one.id} (${one.title})`).join(', ')}.`)
      return []
    }
    // Not tried this time says nothing against what was seen before.
    if (result === 'not-tested' && held && held.result !== 'not-tested') {
      notes.push(`"${id}" keeps its earlier result (${held.result}), because it was not tried this time. Tell her, with what would settle it.`)
      return [held]
    }
    const observed = result === 'not-tested' ? '' : brief(row.observed, 400)
    if (result !== 'not-tested' && observed === '') {
      notes.push(`"${id}" was left out: say in "observed" what was seen when it was tried.`)
      return []
    }
    const steps = lines(row.steps, 200, 12)
    const picture = result === 'not-tested' ? '' : pictureFrom(row.picture)
    if (picture === '' && str(row.picture, 1) !== '') notes.push(`The picture of "${id}" is not shown: give the picture that evidence.py printed.`)
    return [{
      id, title, result, observed,
      expected: brief(row.expected, 400) || held?.expected || '',
      steps: steps.length > 0 ? steps : (held?.steps ?? []),
      by: str(row.by, 60), at, on: scan?.live.sha ?? '',
      ...(task > 0 ? { task } : {}),
      ...(picture !== '' ? { picture } : {}),
      ...(result === 'failed' && brief(row.next, 200) !== '' ? { next: brief(row.next, 200) } : {}),
      ...(held?.isHers ? { isHers: true } : {}),
      ...tiesFrom(row, held, goal),
    }]
  })
  if (criteria.length > 0) tests = { ...tests, criteria: [...(tests.criteria ?? []).map(one => criteria.find(now => now.id === one.id) ?? one), ...criteria.filter(one => !known.has(one.id))].slice(-100) }
  const dropped = lines(input.drop, 60, 40).map(idFrom)
  if (dropped.length > 0) {
    tests = { ...tests, failures: tests.failures.filter(one => !dropped.includes(one.id)), ...(tests.criteria ? { criteria: tests.criteria.filter(one => !dropped.includes(one.id)) } : {}) }
  }
  return { tests, notes, isRun, isEmpty: !isRun && causes.length === 0 && input.analyzed !== true && criteria.length === 0 && notes.length === 0 && rows(input.update, 1).length === 0 && dropped.length === 0 }
}

// A report from before the kinds: a run in which every tester only asked the AI walked no page.
export const kindOf = (tests: Pick<Tests, 'traces' | 'testers'>, tester: TestTester): TestKind =>
  tester.name === 'Noor' || (tests.traces.length > 0 && tests.testers.every(one => tests.traces.some(trace => trace.tester === one.name))) ? 'ai' : 'browser'
const oldRuns = (tests: Tests): TestRun[] =>
  [...new Set(tests.testers.map(one => one.kind ?? kindOf(tests, one)))].map(kind => ({ kind, target: tests.target, did: '', at: tests.ranAt, prs: {} }))

/** A press on a finding: "fix:login-screen". */
export const FINDING_VERBS = ['fix', 'retest', 'later', 'dismiss', 'reopen', 'guard', 'rule', 'propose', 'noguard', 'reguard', 'steps'] as const
export type FindingVerb = (typeof FINDING_VERBS)[number]
export function findingPress(postId: string | null | undefined, tests: Tests | undefined) {
  const [, verb, id] = /^([a-z]+):(.+)$/.exec(postId ?? '') ?? []
  const finding = tests?.failures.find(one => one.id === id)
  return finding && FINDING_VERBS.includes(verb as FindingVerb) ? { verb: verb as FindingVerb, finding } : null
}
// What she decides herself is on the page at once; the chat is not asked.
export const HER_WORD: Partial<Record<FindingVerb, Partial<TestFailure>>> = { later: { status: 'later' }, dismiss: { status: 'dismissed' }, reopen: { status: 'found' }, noguard: { noGuard: true }, reguard: { noGuard: false } }

/** Her own requirements: "add", or the id of the one she changes, with her words; "remove:<id>" takes one out. No turn of the chat is spent. */
export function editRequirements(was: Tests | undefined, scan: Pick<Scan, 'tasks'>, postId: string, text: string, at = new Date().toISOString()): Tests | undefined {
  const tests: Tests = was ?? { target: '', testers: [], failures: [], traces: [], ranAt: at }
  const criteria = tests.criteria ?? []
  const gone = /^remove:(.+)$/.exec(postId)?.[1]
  if (gone !== undefined) return criteria.some(one => one.id === gone && !one.task) ? { ...tests, criteria: criteria.filter(one => one.id !== gone), removed: [...new Set([...(tests.removed ?? []), gone])].slice(-100) } : was
  const title = text.trim().slice(0, 200)
  if (title === '') return was
  // Changed words are another requirement: what was seen before says nothing about it.
  const fresh = { title, result: 'not-tested' as const, expected: '', observed: '', steps: [], by: '', at, on: '', isHers: true }
  if (postId === 'add') return { ...tests, criteria: [...criteria, { ...fresh, id: `yours-${Date.parse(at).toString(36)}` }].slice(-100) }
  return criteria.some(one => one.id === postId && !one.task) ? { ...tests, criteria: criteria.map(one => (one.id === postId ? { ...fresh, id: one.id } : one)) } : was
}

/** She corrects a group: its name, and findings that belong elsewhere ("cause.<words>") or to no group ("none"). No turn of the chat is spent. */
export function editGroup(was: Tests | undefined, postId: string, text: string, moves: Record<string, string> = {}): Tests | undefined {
  const slug = (name = '') => `cause.${idFrom(name.trim().toLowerCase())}`
  const names = [...new Set((was?.failures ?? []).flatMap(one => (one.pattern ? [one.pattern] : [])))]
  const old = names.find(name => slug(name) === postId)
  const name = text.trim().slice(0, 80)
  if (!was || old === undefined || name === '') return was
  const touched = new Set<string>()
  const failures = was.failures.map(one => {
    const to = moves[one.id]
    const isIn = isSame(one.pattern ?? '', old)
    const target = isIn && to === undefined ? name : isIn && to === 'none' ? '' : isIn && to !== undefined ? names.find(held => slug(held) === to) : undefined
    if (target === undefined) return one
    if (to !== undefined) for (const group of [name, target]) touched.add(group.toLowerCase())
    const { pattern: _, ...rest } = one
    return { ...rest, isGroupHers: true, ...(target === '' ? {} : { pattern: target }) }
  })
  const isUsed = (cause: Cause) => failures.some(one => isSame(one.pattern ?? '', cause.name))
  // What was seen in the code was about the findings that were in the group then.
  const causes = (was.causes ?? []).map(cause => (isSame(cause.name, old) ? { ...cause, name } : cause)).map(cause => {
    if (!touched.has(cause.name.toLowerCase()) || !cause.status || cause.status === 'ruled-out') return cause
    const { status: _, proof: __, tried: ___, ...rest } = cause
    return rest
  }).filter((cause, index, all) => (isUsed(cause) || cause.status === 'ruled-out') && all.findIndex(one => isSame(one.name, cause.name)) === index)
  return { ...was, failures, causes }
}

const PATTERN_VERBS = ['investigate', 'gather', 'reanalyze', 'assign', 'retest', 'prevent', 'guard'] as const
type PatternVerb = (typeof PATTERN_VERBS)[number]
export const PATTERN_LABELS: Record<PatternVerb, string> = { investigate: 'Investigate', gather: 'Gather more evidence', reanalyze: 'Reanalyze', assign: 'Assign fix', retest: 'Retest affected findings', prevent: 'Recommend a check', guard: 'Create check' }

/** A group on Error analysis: "cause.<words>" shares a pattern, "page.<words>" a place. */
export function patternPress(postId: string | null | undefined, tests: Tests | undefined) {
  const [, verb, by, id] = /^([a-z]+):(cause|page)\.(.+)$/.exec(postId ?? '') ?? []
  if (!PATTERN_VERBS.includes(verb as PatternVerb) || !tests || (by === 'page' && verb !== 'investigate')) return null
  const names = (one: TestFailure) => (by === 'cause' ? [one.pattern ?? ''] : one.where.split(','))
  const list = tests.failures.filter(one => one.status !== 'dismissed' && names(one).some(name => idFrom(name.trim().toLowerCase()) === id))
  const first = list[0]
  if (!first) return null
  const name = names(first).find(one => idFrom(one.trim().toLowerCase()) === id)!.trim()
  const cause = tests.causes?.find(one => by === 'cause' && one.name.toLowerCase() === name.toLowerCase())
  // Nothing is fixed on a suspicion.
  if (verb === 'assign' && cause?.status !== 'confirmed') return null
  return { verb: verb as PatternVerb, by: by as 'cause' | 'page', name, list, cause }
}
const TRY_EACH = 'Try every finding by itself: do its action, run the code behind it directly, and see whether the suspected cause explains that one. Look for what would prove the suspicion wrong; one finding says nothing about the others. '
const VERDICT = `Then send mcp__vibe-team__test_report: patterns with the same name, tried (for each finding: id, holds, and how: what was seen), proof, why, technical, fix, and status: "confirmed" when it explains what you tried, "ruled-out" when it does not, "unclear" when you could not find out, with proof saying what is missing. Being wrong is a good result: say so. A finding with another cause gets that one in pattern (update).`
export const sayPattern = (scan: Pick<Scan, 'path'>, { verb, by, name, list, cause }: NonNullable<ReturnType<typeof patternPress>>) => {
  const open = list.filter(one => !isClosed(one) && one.status !== 'later')
  const what = by === 'cause' ? `that share the pattern "${name}"` : `on "${name}"`
  const asks: Record<PatternVerb, [string, TestFailure[]]> = {
    investigate: [by === 'cause' ? `find out whether these findings ${what} really have one cause. Change no code. ${TRY_EACH}${VERDICT}`
      : `find out why these findings ${what} happen. Change no code. A page is not a cause: read their evidence and the code behind them, then send ${REPORT}: patterns, with name, why (the suspected cause), technical (what in the code points to it) and fix, and update with the same words in pattern for each finding that shares it.`, open],
    gather: [`the evidence for the cause of these findings ${what} was not enough. Get what is missing, by another way than last time. Change no code. ${TRY_EACH}${VERDICT}`, open],
    reanalyze: [`the suspected cause of these findings ${what} was ruled out. Change no code. Start from their evidence, not from the old idea: read each again with the code behind it, and look for other causes. They may have one each. Send ${REPORT}: patterns, each with a new name, why, technical, fix and check, and update with the new words in pattern for every one of these findings. They are suspected until somebody investigates them.`, open],
    assign: [`fix the shared cause of these findings ${what} once, not each symptom, and only this. Set them to "fixing" (${REPORT}, update). Fix it on a branch with a pull request, do the steps of every one again on the fixed version, then send update with retest for each. A requirement that failed because of it still says failed: have a helper that did not make the fix try it again, and send criteria. If the fix is a choice of taste, ask her with a decision first.`, open],
    retest: [`these findings ${what} were fixed and not tried again. Change no code. Set them to "retesting" (${REPORT}, update). Have a helper that did not make the fix do the steps of each one on the fixed version, then send update with retest for each: "verified" when they pass, "found" when they do not. Requirements that failed because of them are tried again the same way: send criteria with their ids.`, list.filter(one => one.status === 'fixed')],
    prevent: [`these findings ${what} are fixed and retested. Build nothing. Decide which one check would stop their shared cause from coming back, and send update with the same proposal for each finding it covers: kind, verifies (exactly what the check would do and expect) and why.`, list.filter(one => one.status === 'verified' && !one.guard)],
    guard: [`create the one check she agreed to for the shared cause of these findings ${what}, on a branch with a pull request. Run it on the original mistake, where it must fail, and on the fix, where it must pass. Then send update (${REPORT}) with guard for each finding it really covers, with failedOn and passedOn.`, list.filter(one => one.status === 'verified' && !one.guard)],
  }
  const [ask, about] = asks[verb]
  const isOpenQuestion = verb === 'investigate' || verb === 'gather'
  const checks = [...new Set(about.flatMap(one => (one.proposal ? [one.proposal.verifies] : [])))]
  return `In ${scan.path}: ${ask}`
    + (cause?.why ? `\n${{ confirmed: 'Confirmed', 'ruled-out': 'Ruled out', unclear: 'Suspected' }[cause.status ?? 'unclear']} cause: ${cause.why}` : '') + (cause?.technical ? `\nIn the code: ${cause.technical}` : '') + (cause?.proof ? `\n${cause.status === 'unclear' ? 'Missing' : 'Seen'}: ${cause.proof}` : '') + (cause?.check && isOpenQuestion ? `\nRecommended check: ${cause.check.title}. ${cause.check.detail || cause.check.why}` : '') + (cause?.fix && verb === 'assign' ? `\nRecommended: ${cause.fix}` : '')
    + (verb === 'guard' && checks.length > 0 ? `\nThe check: ${checks.join(' ')}` : '')
    + `\n${(about.length > 0 ? about : list).map(told).join('\n')}`
}

const CAST = ['maya', 'sam', 'lin', 'omar', 'ivy']
const REPORT = 'mcp__vibe-team__test_report'
const GUIDE = 'TINY_PM/plugin/guides/testing.md'
const told = (one: TestFailure) =>
  [
    `"${one.title}" (${one.id})`,
    one.where && `Where: ${one.where}`,
    one.example && `What happened: ${one.example}`,
    one.expected && `Expected: ${one.expected}`,
    one.steps?.length && `Steps: ${one.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}`,
    one.recommend && `Recommended: ${one.recommend}`,
    one.pattern && `Pattern: ${one.pattern}`,
    one.fix && `Written about it before: ${one.fix}`,
  ].filter(Boolean).join('\n')

const FINDING_ASKS = {
  fix: (_: TestFailure) => `fix this finding of a test, and only this. First set it to "fixing" (${REPORT}, update). Fix it on a branch with a pull request, do its steps again on the fixed version, then send update: "verified" with retest when they pass, "found" with retest when they do not. A requirement that failed because of it still says failed: have a helper that did not make the fix try it again, and send criteria. If the fix is a choice of taste or something only she can do, ask her with a decision first.`,
  retest: (_: TestFailure) => `retest this finding of a test. Change no code. First set it to "retesting" (${REPORT}, update). Read ${GUIDE}, do its steps again on the version that should have the fix, then send update with retest: "verified" when they pass, "found" when they do not. If it cannot be tried, set it back and tell her why.`,
  guard: (one: TestFailure) => `this finding is fixed. Add something that stops it from coming back: a test, a lint rule or a refused command, on a branch with a pull request, run on the original mistake, where it must fail, and on the fix, where it must pass. Then send update with guard (${REPORT}): what, failedOn and passedOn, each with what the check said. If only a person can judge it, offer her a written rule instead.${one.proposal ? ` It verifies: ${one.proposal.verifies}` : ''}`,
  rule: (one: TestFailure) => `write a rule in the project's CLAUDE.md that stops this fixed finding from coming back, on a branch with a pull request: one sentence, only what no computer can decide. Then send update with guard, kind "rule" (${REPORT}).${one.proposal ? ` Proposed: ${one.proposal.verifies}` : ''}`,
  propose: (_: TestFailure) => `advise how to stop this fixed finding from coming back. Build nothing. Send update with proposal (${REPORT}): kind, verifies (exactly what the check would do and expect) and why.`,
  steps: (_: TestFailure) => `write down the next step for this finding. Change no code. When only she can take it (an account, a setting, a fact only she knows), look up the exact steps and send update with action (${REPORT}): who "you", title, why and steps. When it is a choice of taste, ask her with a decision. When you can do it yourself, send action with who "agent".`,
}
export const isAsk = (verb: FindingVerb): verb is keyof typeof FINDING_ASKS => verb in FINDING_ASKS
export const sayFinding = (scan: Pick<Scan, 'path'>, verb: keyof typeof FINDING_ASKS, one: TestFailure) => `In ${scan.path}: ${FINDING_ASKS[verb](one)}\n${told(one)}`

const ASK: Record<string, string> = {
  browser: 'Browser journeys: test users walk the pages in a browser. One or two of them for a small change; all five (Maya, Sam, Lin, Omar, Ivy) when nothing was tested yet.',
  accessibility: 'Accessibility: Ivy goes through the main pages with the keyboard only and as a screen reader reads them, and you measure the contrast of the text in the browser. Kind "accessibility".',
  ai: 'AI evaluation: Noor asks the AI the same thing many ways, with traces. Kind "ai".',
  manual: 'Manual review: tell the owner in at most three short lines what to try herself, wait for what she saw, then write it down in her words. Kind "manual".',
  agreed: `Requirements: test the ones listed below, and every closed task with a "Done when". Add none. One helper that did not build it tries each on the running product, not by reading the code, and takes a picture of what it saw with evidence.py. Send criteria with kind "agreed", also those nobody could try, as "not-tested". A finding is one thing that fails for a person in one place, not a requirement: a Save button that fails three requirements is one finding, a Save button and a Copy button are two, also when you suspect one cause.`,
  again: 'The last browser test once more: the same test users and the same scope, on the newest version. Kind "browser".',
  extract: `List the requirements, and test nothing yet. Read the project's plan (docs, README, the "Done when" of its tasks) and send criteria: what the product must do for the people who use it, at most ten, each something anyone could try, with expected, all "not-tested". Leave out what the plan does not say, and tasks that have a "Done when": those are listed already. She reviews, edits and confirms the list before anything is tested.`,
  checks: 'Advise how to stop the fixed and retested findings from coming back. Build nothing. Look at all of them together, then send update with proposal for each: kind, verifies (exactly what the check would do and expect) and why.',
  review: 'Have vibe-team:checker review each open pull request whose newest version it has not reviewed. Its verdict is kept by itself.',
  shots: 'Take before and after pictures of the open pull requests that change something visible and have none of their newest version, with TINY_PM/plugin/scripts/proof.py (its first lines say how).',
  causes: 'Error analysis, no new test: read all findings again with their evidence, and the code behind them. Look across pages: put findings that one mistake explains into one group, named after what goes wrong, without code words, ("Buttons aren\'t connected to their actions"), never after a page, and specific enough to act on. What does not fit stays out. An open finding with a cause of its own gets a group of its own; do not force two together. For each group, name the cheapest way to find out whether the suspected cause is right; it is tried later. Send patterns, each with name, why (the suspected cause, in words without code), technical (what in the code points to it), fix and check; update with the same words in pattern for each finding; and analyzed. A cause is only suspected until somebody pressed Investigate.',
  fixes: 'Retest the findings that are fixed but were not tried again: do their steps again, then send update with retest for each.',
}
// A task with a "Done when" is a requirement before anybody has tried it.
const names = (value: unknown, max: number) => lines(value, max, 8)
// What a requirement hangs on: the goal and its parts, the planned components, and the files. What is left out stays as it was.
function tiesFrom(row: Record<string, unknown>, held: Criterion | undefined, goal: Pick<Goal, 'id' | 'parts'> | undefined): Partial<Criterion> {
  const needs = Array.isArray(row.needs) && goal ? [...new Set(row.needs.map(Number))].filter(number => goal.parts[number - 1] !== undefined) : held?.needs
  const owner = Array.isArray(row.needs) ? goal?.id : held?.goal ?? goal?.id
  const about = row.about === undefined ? held?.about : names(row.about, 40)
  const paths = row.paths === undefined ? held?.paths : names(row.paths, 160).map(path => path.replace(/^\.\//, '')).filter(path => !path.startsWith('/') && !path.split('/').includes('..'))
  return { ...(owner ? { goal: owner } : {}), ...(needs?.length ? { needs } : {}), ...(about?.length ? { about } : {}), ...(paths?.length ? { paths } : {}) }
}

function requirement(scan: Pick<Scan, 'tasks'>, tests: Tests | undefined, id: string): Pick<Criterion, 'id' | 'title' | 'expected' | 'observed' | 'steps' | 'task'> | null {
  const held = tests?.criteria?.find(one => one.id === id)
  const task = scan.tasks?.find(one => `task-${one.number}` === id)
  if (!held && !task) return null
  return { id, title: held?.title || task?.title || '', expected: held?.expected || task?.doneWhen || '', observed: held?.observed ?? '', steps: held?.steps ?? [], ...(task ? { task: task.number } : {}) }
}

/** "test" names one requirement ("agreed:task-12"), one kind, or several with a dot between them, as the recommended ones are. */
export function sayTests(scan: Pick<Scan, 'path' | 'prs' | 'tasks' | 'planFiles' | 'evidence'>, postId: string, tests: Tests | undefined, text = '', goals: Goal[] = []) {
  const one = postId.startsWith('agreed:') ? requirement(scan, tests, postId.slice(7)) : null
  if (one) {
    return [
      `In ${scan.path}: test this one thing that was agreed again, on the running product, by a helper that did not build it. Read ${GUIDE} first. Change no code. Send the result with ${REPORT}: criteria, with the same ${one.task ? `task ${one.task}` : `id "${one.id}"`}, and a picture of what was seen.`,
      `Agreed: ${one.title}`, one.expected && `Expected: ${one.expected}`, one.observed && `Seen last time: ${one.observed}`,
      one.steps.length > 0 ? `Steps: ${one.steps.map((step, index) => `${index + 1}. ${step}`).join(' ')}` : '',
    ].filter(Boolean).join('\n')
  }
  // A new test: the test users she picked, and what she wants tried.
  const cast = /^with:(.+)$/.exec(postId)?.[1]?.split('.').filter(name => CAST.includes(name)).map(name => name.charAt(0).toUpperCase() + name.slice(1)) ?? []
  if (postId.startsWith('with:') && cast.length === 0) return ''
  const last = tests?.runs?.find(run => run.kind === 'browser')
  const lastCrew = (tests?.testers ?? []).filter(one => one.kind === undefined || one.kind === 'browser').map(one => one.name)
  // The sources she ticked for the checklist.
  const from = /^extract:(.+)$/.exec(postId)?.[1]?.split('.')
  const files = scan.planFiles ?? []
  const sources = from?.flatMap(name => (name === 'readme' ? ['README.md'] : name === 'plan' ? files.filter(file => file !== 'README.md') : name === 'tasks' ? ['the agreed tasks on GitHub'] : []))
  const kinds = from ? ['extract'] : postId.split('.')
  const asked = cast.length > 0 ? [`- Browser journeys with ${cast.join(', ')}, and nobody else. Kind "browser".${text === '' ? '' : ` What she wants tested, in her words: "${text}"`}`] : [...new Set(kinds)].flatMap(kind => (ASK[kind] ? [`- ${ASK[kind]}`] : []))
  if (asked.length === 0) return ''
  const waiting = (tests?.failures ?? []).filter(one => one.status === 'fixed').map(one => one.id)
  // Only what a test can still tell something about: a result that holds is not tried again, and what is not built yet cannot be tried.
  const plan = testPlan(tests?.criteria, goals, scan.evidence)
  const listed = kinds.includes('agreed') || kinds.includes('extract') ? (kinds.includes('extract') ? (tests?.criteria ?? []) : plan.now.map(({ one }) => one)).map(one => `${one.title || `Task ${one.task}`} (${one.task ? `task ${one.task}` : `id ${one.id}`})${one.expected ? `, expected: ${one.expected}` : ''}`) : []
  const known = (tests?.failures ?? []).filter(one => !isClosed(one))
  const isTest = !kinds.every(kind => ['extract', 'checks', 'review', 'shots', 'causes'].includes(kind))
  const open = scan.prs.filter(pr => !pr.isDraft && !pr.inMain).map(pr => `#${pr.number} ${pr.title}`)
  return [
    `In ${scan.path}: ${isTest ? `run ${asked.length === 1 ? 'this test' : 'these tests'}` : 'do this'}. Read ${GUIDE} first, and write what comes out with ${REPORT}. Change no code.`,
    ...asked,
    sources?.length ? `Read only: ${sources.join(', ')}.` : '',
    listed.length > 0 ? `${kinds.includes('extract') ? 'On the list already, keep their ids' : 'Requirements'}: ${listed.join('; ')}.` : '',
    kinds.includes('agreed') && plan.holds.length > 0 ? `Do not test these again, what they are about has not changed since they passed: ${plan.holds.map(({ one }) => one.id).join(', ')}.` : '',
    kinds.includes('agreed') && plan.waits.length > 0 ? `Leave these out, they wait for a part that is not built: ${plan.waits.map(({ one, missing }) => `${one.id} (${missing.map(part => `"${part.name}"`).join(', ')})`).join(', ')}.` : '',
    kinds.includes('again') && lastCrew.length > 0 ? `Last time: ${lastCrew.join(', ')}${last ? `, on ${last.target}${last.did ? ` (${last.did})` : ''}` : ''}.` : '',
    kinds.includes('causes') && (tests?.failures ?? []).some(one => one.isGroupHers) ? `She grouped these herself, keep them as they are: ${tests!.failures.filter(one => one.isGroupHers).map(one => `${one.id} (${one.pattern ? `"${one.pattern}"` : 'no group'})`).join(', ')}.` : '',
    kinds.includes('causes') && (tests?.causes ?? []).some(one => one.status === 'ruled-out') ? `Already ruled out: ${tests!.causes!.filter(one => one.status === 'ruled-out').map(one => `"${one.name}" (${one.proof})`).join('; ')}.` : '',
    kinds.includes('causes') ? (tests?.failures ?? []).filter(one => !isClosed(one)).map(told).join('\n') : '',
    kinds.includes('fixes') && waiting.length > 0 ? `Fixed, not tried again: ${waiting.join(', ')}.` : '',
    open.length > 0 && !kinds.every(kind => ['extract', 'causes', 'checks'].includes(kind)) ? `Open changes: ${open.slice(0, 6).join('; ')}.${isTest ? ' Test the version she would merge, name its pull requests in prs, and say in place where it ran.' : ''}` : '',
    isTest && known.length > 0 ? `On the page already: ${known.map(one => `${one.id} ("${one.title}"${one.where ? `, ${one.where}` : ''})`).join('; ')}. When the same problem is met again, send it with that id; never a second finding for it. Leave the others alone.${kinds.includes('agreed') ? '' : ' Write in it only what these test users saw themselves. What they could not reach goes in untested, never in the title.'}` : '',
    isTest && tests?.notChecked?.length ? `Not checked last time: ${tests.notChecked.join('; ')}.` : '',
  ].filter(line => line !== '').join('\n')
}
