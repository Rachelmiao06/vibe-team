// Checks that run apart from the main conversation: which press can, what the agent is told, what it may not do, and what became of it.
// Words and rules only: starting an agent is in register.tsx.
import type { PanelState, Scan } from '../types'
import { findingPress, sayFinding, sayTests } from './findings'
import { mapFolder } from './preview'

/** How many run beside each other, and how many of those may use a browser: two in one browser disturb each other's page. */
export const MOST_CHECKS = 2
const MOST_BROWSERS = 1

/** One press that needs no conversation. `reads`: the project is only read again, without AI. `records`: its result comes through the test report tool. */
export type Check = { from: string; step: 'check' | 'test' | 'retest' | 'propose'; label: string; about: string; words: string; needsBrowser: boolean; reads?: boolean; records?: boolean }

// What the scan reads by itself, from GitHub's settings and deployments.
const READ_AGAIN = ['Failed checks block merging', 'GitHub scans for committed secret keys', 'It is publicly accessible', 'Merged changes are deployed automatically']
// What can be tried in a copy with made-up data. The other facts touch a real account, inbox or backup: those are planned with her first.
const IN_A_COPY = ['Saved data is preserved after updates', 'Failed background jobs are reported']
export const isSafeApart = (claim: string) => READ_AGAIN.includes(claim) || IN_A_COPY.includes(claim)

const BROWSER_KINDS = ['browser', 'accessibility', 'ai', 'agreed', 'again', 'fixes']
const READING_KINDS = ['extract', 'causes', 'checks']

const RESULT = 'End with one line: "Result: passed", "Result: failed" or "Result: not possible", then " · " and one sentence that says what you saw, or what was missing.'

/** The check behind a press, or null when it needs the conversation: her answer, her own hands, or a change to the project. */
export function checkFrom(scan: Scan, state: Pick<PanelState, 'tests' | 'goals'>, click: { kind?: string; postId?: string | null; text?: unknown }): Check | null {
  const id = click.postId ?? ''
  if (click.kind === 'part' && id.startsWith('part-')) {
    const [name, index] = id.slice(5).split(':')
    const part = scan.structure?.parts.find(one => one.id === name)
    const fact = index === undefined ? undefined : part?.facts?.[Number(index)]
    if (!part || fact?.is !== null || !isSafeApart(fact.text)) return null
    return {
      from: id, step: 'check', label: 'Check', about: fact.text, reads: READ_AGAIN.includes(fact.text), needsBrowser: IN_A_COPY.includes(fact.text),
      words: `In ${mapFolder(scan)}: find out whether this is true: "${fact.text}" (${part.name}). Try it on a copy with made-up data, never with real data. Reading the code can say why, but only trying it is a pass.\n${RESULT}`,
    }
  }
  if (click.kind === 'test' || click.kind === 'trial') {
    const kinds = id.startsWith('agreed:') || id.startsWith('with:') ? ['agreed'] : id.startsWith('extract:') ? ['extract'] : id.split('.')
    if (!kinds.every(kind => BROWSER_KINDS.includes(kind) || READING_KINDS.includes(kind))) return null
    const words = sayTests(scan, id, state.tests, click.kind === 'trial' && typeof click.text === 'string' ? click.text : '', state.goals)
    if (words === '') return null
    const one = id.startsWith('agreed:') ? (state.tests?.criteria?.find(held => held.id === id.slice(7))?.title ?? scan.tasks?.find(task => `task-${task.number}` === id.slice(7))?.title) : undefined
    return { from: id, step: 'test', label: 'Test', about: one ?? aboutTest(id), words: `${words}\n${RESULT}`, needsBrowser: kinds.some(kind => BROWSER_KINDS.includes(kind)), records: true }
  }
  if (click.kind === 'finding') {
    const pressed = findingPress(id, state.tests)
    if (pressed?.verb !== 'retest' && pressed?.verb !== 'propose') return null
    const isRetest = pressed.verb === 'retest'
    return { from: id, step: pressed.verb, label: isRetest ? 'Retest' : 'Recommend a check', about: pressed.finding.title, words: `${sayFinding(scan, pressed.verb, pressed.finding)}\n${RESULT}`, needsBrowser: isRetest, records: true }
  }
  return null
}

const TESTS: Record<string, string> = {
  browser: 'Browser test with test users', accessibility: 'Accessibility test', ai: 'AI evaluation', agreed: 'Requirements', again: 'The last browser test again', fixes: 'Fixed findings',
  extract: 'List the requirements', causes: 'Find shared causes', checks: 'Recommend checks', manual: 'Manual review', review: 'Review of open pull requests', shots: 'Screenshots of open pull requests',
}
/** What a test press is about, in words for the page. */
export const aboutTest = (id: string) =>
  id.startsWith('with:') ? 'Browser test with the test users you picked' : id.split('.').map(kind => TESTS[kind.split(':')[0] ?? ''] ?? kind).join(', ')

/** The same check for the conversation, which reports in its own way. */
export const inChat = (check: Check) => check.words.replace(`\n${RESULT}`, '')

/** What the agent is told before the check itself. It stands apart from every conversation, so nobody can answer it. */
export const apart = (check: Check, folder: string) => [
  'You carry out one check for the owner of this project, apart from every conversation. Nobody reads along and nobody can answer, so ask nothing and post nothing on the page: your result is shown where it was asked for.',
  /^(with:|browser$|again$|.*\bbrowser\.|.*\.browser\b)/.test(check.from) ? 'You did not build this, so you lead this test. For each test user start vibe-team:tester, one after the other; when you cannot start it, play that test user yourself. Start no other agent.' : 'You did not build this, so you are the helper that tries it. Do it yourself and start no other agent.',
  `Change nothing in ${folder}: no edit, commit, push, merge, deployment or deletion, also when the text below speaks of one. Sign in nowhere, send nothing, pay for nothing. Those commands are refused.`,
  check.needsBrowser ? 'Use the running product when there is one. Otherwise start it from a copy in the temporary folder, on a free port, and stop what you started. Work in a browser tab of your own and close it. Without a browser, stop: the result is "not possible", and the sentence begins with "No browser".' : '',
  check.words,
].filter(Boolean).join('\n')

// Everything that changes the project, its history or something outside this Mac. What only reads goes through.
const CHANGES = [
  /\bgit\b(?:\s+-{1,2}[\w-]+(?:[= ]\S+)?)*\s+(?:commit|push|merge|rebase|reset|checkout|switch|restore|stash|clean|pull|tag|cherry-pick|revert|am|apply|rm|mv)\b/,
  /\bgit\b[^|;&]*\s(?:branch\s+(?:-[dDmM]|--delete|--move)|worktree\s+(?:remove|prune)|update-ref)\b/,
  /\bgh\s+(?:pr|issue|release|repo|workflow|run|secret|variable)\s+(?:create|merge|close|edit|comment|review|delete|reopen|ready|run|rerun|cancel|set|sync|archive|rename)\b/,
  /\bgh\s+api\b[^|;&]*(?:\s-X|\s--method|\s-f\b|\s-F\b|\s--field|\s--raw-field|\s--input)/,
  /\bvercel\b(?!\s+(?:ls|list|inspect|logs|whoami)\b)/,
  /\b(?:npm|pnpm|yarn)\s+publish\b/,
]
const APART = 'A check changes nothing. Report what you found instead: the owner decides what happens with it.'
/** Why a command of a check is refused, or ''. */
export const refuseCommand = (command: string) => (CHANGES.some(one => one.test(command)) ? APART : '')
/** Why a check may not write this file, or ''. A copy in the temporary folder is its own. */
export const refuseFile = (isInProject: boolean) => (isInProject ? APART : '')
export const NO_POSTS = 'Not posted: a check speaks through its report only. End with the "Result:" line, and the page shows it where it was asked for.'

/** What the agent's report says became of it. `isBrowserless`: the conversation can still do it. */
export function resultOf(check: Check, status: string, text: string, hasRecorded: boolean): { state: 'completed' | 'blocked' | 'failed'; note: string; isBrowserless?: boolean } {
  const line = /^\W*Result:\W*(passed|failed|not possible)\W*(.*)$/im.exec(text)
  const says = (line?.[2] ?? '').replace(/\s+/g, ' ').replace(/^[·:\-\s]+|\*+$/g, '').trim()
  if (status !== 'completed') return { state: 'failed', note: status === 'stopped' ? 'It was stopped before it finished.' : 'It ended with an error before it finished.' }
  const word = line?.[1]?.toLowerCase()
  if (word === 'not possible') return { state: 'blocked', note: says || 'It could not be checked, and the reason was not given.', isBrowserless: check.needsBrowser && /^no browser\b/i.test(says) }
  if (check.records && !hasRecorded) return { state: 'failed', note: 'It ended without writing down a result, so nothing on this page changed.' }
  if (!word) return check.records ? { state: 'completed', note: 'The result is on the Tests page.' } : { state: 'failed', note: 'It ended without saying what it found.' }
  // Drafting requirements or looking for causes is not something that passes.
  if (check.records && !check.needsBrowser) return { state: 'completed', note: says || 'The result is on the Tests page.' }
  return { state: 'completed', note: `${word === 'passed' ? 'Passed' : 'Did not pass'}${says ? `: ${says}` : '.'}` }
}

/** The next one that may start now, or undefined. The order is kept, except that a check without a browser does not wait for the browser. */
export function nextCheck<T extends { check: Check }>(waiting: T[], running: { check: Check }[], isBrowserBusy: boolean): T | undefined {
  if (running.length >= MOST_CHECKS) return undefined
  const isFull = isBrowserBusy || running.filter(one => one.check.needsBrowser).length >= MOST_BROWSERS
  return waiting.find(one => !one.check.needsBrowser || !isFull)
}

/** Why it does not run yet, for the page. */
export const waitWords = (check: Check, running: { check: Check }[]) =>
  running.length >= MOST_CHECKS ? 'It starts when one of the two running checks ends.' : check.needsBrowser ? 'It starts when the browser is free: one test uses it at a time.' : 'It starts in a moment.'

/** The commit that a result is about: the version that holds the product. */
export const checkedOn = (scan: Scan) => scan.saved?.sha ?? scan.live?.sha ?? ''
