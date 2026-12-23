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
  `Change nothing in ${folder}: no edit, commit, push, merge, deployment or deletion, also when the text below speaks of one. Sign in nowhere, send nothing, pay for nothing. Those commands are refused, and files may change only in the temporary folder.`,
  check.needsBrowser ? 'Use the running product when there is one. Otherwise start it from a copy in the temporary folder, on a free port, and stop what you started. Work in a browser tab of your own and close it. Without a browser, stop: the result is "not possible", and the sentence begins with "No browser".' : '',
  check.words,
].filter(Boolean).join('\n')

// What leaves this Mac or changes the project on GitHub. Refused everywhere, also in a copy.
const RUNS = String.raw`(?:^|[;&|(\n]|\b(?:npx|bunx|sudo|env|(?:pnpm|yarn)\s+dlx)\b)\s*(?:-{1,2}\S+\s+)*(?:\w+=\S+\s+)*`
const LEAVES = [
  /\bgit\b(?:\s+-{1,2}[\w-]+(?:[= ]\S+)?)*\s+push\b/,
  /\bgh\s+(?:pr|issue|release|repo|workflow|run|secret|variable)\s+(?:create|merge|close|edit|comment|review|delete|reopen|ready|run|rerun|cancel|set|sync|archive|rename)\b/,
  /\bgh\s+api\b[^|;&]*(?:\s-X|\s--method|\s-f\b|\s-F\b|\s--field|\s--raw-field|\s--input)/,
  new RegExp(String.raw`${RUNS}(?:vercel|now)\b(?!\s+(?:ls|list|inspect|logs|whoami)\b)`),
  new RegExp(String.raw`${RUNS}(?:netlify|wrangler|firebase|fly|flyctl|railway|heroku|surge|eas|supabase|convex)\b[^|;&\n]*\s(?:deploy|publish|push|up|submit|secrets?|rollback|destroy|delete)\b`),
  new RegExp(String.raw`${RUNS}surge\b`),
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:publish|deploy|release|ship)(?::\S+)?(?=\s|$|[;&|])/,
]
// What changes files or history on this Mac: only in the temporary folder.
const GIT_CHANGES = /\bgit\b(?:\s+-{1,2}[\w-]+(?:[= ]\S+)?)*\s+(?:commit|merge|rebase|reset|checkout|switch|restore|stash|clean|pull|tag|cherry-pick|revert|am|apply|rm|mv|update-ref|branch\s+(?:-[dDmM]|--delete|--move)|worktree\s+(?:remove|prune))\b|\bgh\s+pr\s+checkout\b/
const TEMP = String.raw`(?:/private)?/(?:tmp|var/folders)/|\$\{?TMPDIR\b|\$\(mktemp\b`
const APART = 'A check changes nothing in the project and nothing outside this Mac. In a copy in the temporary folder you may change files: name its full path in the command. Otherwise report what you found: the owner decides what happens with it.'

/** Why a command of a check is refused, or ''. It stops the plain commands; it is no lock against a script that hides one. */
export function refuseCommand(command: string): string {
  if (LEAVES.some(one => one.test(command))) return APART
  // Names that hold a temporary folder: D=$(mktemp -d).
  const names = [...command.matchAll(new RegExp(String.raw`\b(\w+)=["']?(?:${TEMP})`, 'g'))].map(found => found[1])
  const temp = new RegExp(String.raw`^["']?(?:${[TEMP, ...names.map(name => String.raw`\$\{?${name}\b`)].join('|')})`)
  const isTemp = (path: string) => temp.test(path) && !path.includes('..')
  let isInTemp = false
  for (const step of command.split(/&&|\|\||[;\n|]/)) {
    const words = step.match(/(?:"[^"]*"|'[^']*'|\$\([^)]*\)|[^\s"'])+/g) ?? []
    while (/^(?:\(|\w+=\S*|sudo|env|command|xargs)$/.test(words[0] ?? '')) words.shift()
    const name = (words[0] ?? '').replace(/^\(/, '')
    const isSafe = (path: string) => isTemp(path) || (isInTemp && !/^["']?(?:[/~$]|\.\.)/.test(path))
    if (name === 'cd') {
      isInTemp = isSafe(words[1] ?? '')
      continue
    }
    const at = /\bgit\s+-C\s+(\S+)/.exec(step)?.[1]
    if (GIT_CHANGES.test(step) && !(at === undefined ? isInTemp : isSafe(at))) return APART
    const paths = words.slice(1).filter(word => !word.startsWith('-') && !/^\d?>/.test(word))
    const changed = /^(?:rm|rmdir|mv|unlink|truncate|tee|touch|chmod)$/.test(name) ? paths.filter(path => !/^(?:[0-7]{3,4}|[ugoa]*[+-][rwx]+)$/.test(path))
      : /^(?:cp|rsync|ln|install|ditto)$/.test(name) || (/^(?:sed|perl|ruby)$/.test(name) && words.some(word => /^-[a-zA-Z]*i/.test(word))) ? paths.slice(-1) : []
    if (changed.some(path => !isSafe(path))) return APART
    // Written to a file. What stands in quotes is text for another program.
    for (const [, file = ''] of step.replace(/"[^"$/]*"|'[^']*'/g, '""').matchAll(/(?:^|\s)[\d&]?>{1,2}\s*([^\s&>]+)/g)) if (file !== '/dev/null' && file !== '""' && !isSafe(file)) return APART
  }
  return ''
}
// The tools a check may use. Everything else speaks for the chat, reaches an account, or was made after this list.
const TOOLS = /^(?:Bash|BashOutput|Read|Grep|Glob|LS|Edit|Write|Agent|Task|TaskStop|TaskOutput|ToolSearch|WebFetch|WebSearch|Skill|mcp__vibe-team__(?:test_report|recall)|mcp__Claude_Browser__\w+|mcp__(?:playwright|puppeteer)\w*|mcp__Claude_Code_iOS_Simulator__\w+|mcp__visualize__\w+|StructuredOutput|SubagentHandback)$/
export const refuseTool = (tool: string) => (TOOLS.test(tool) ? '' : `A check runs apart from every conversation and may not use ${tool}. Work without it. If the check cannot be done then, the result is "not possible".`)
/** Why a check may not write this file, or ''. A copy in the temporary folder is its own. */
export const refuseFile = (isInProject: boolean) => (isInProject ? APART : '')
export const NO_POSTS = 'Not posted: a check speaks through its report only. End with the "Result:" line, and the page shows it where it was asked for.'

/** What the agent's report says became of it. `isBrowserless`: the conversation can still do it. */
export function resultOf(check: Check, status: string, text: string, hasRecorded: boolean): { state: 'completed' | 'blocked' | 'failed'; note: string; isBrowserless?: boolean } {
  // The last one counts: an earlier one can be about a step.
  const line = [...text.matchAll(/^\W*Result:\W*(passed|failed|not possible)\W*(.*)$/gim)].at(-1)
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
