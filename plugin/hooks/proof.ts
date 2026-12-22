// What this chat has really looked at, and what it published. A goal counts as reached only when somebody saw the result after the last
// change: a deployment that ended well, or a page that answers "200", shows neither the right words nor the right price.
import type { Publishes } from '../types'
import { ranResult } from './runs'

let editedAt = 0
let publishedAt = 0
let current = ''
const seen = new Map<string, number>()
const ANY = '*'

const URLS = /https?:\/\/[^\s"'`\\<>)\]}|;]+/g
const hostOf = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? ''

// Each way of publishing, by the name it is told again. The command itself is not kept: it can hold a token.
const WAYS: [RegExp, string][] = [
  [/\bvercel(?:@\S+)?(?!\S)(?!\s+(?:login|logout|whoami|ls|list|link|env|help|inspect|logs?|domains?|dns|certs|alias|project|teams?|switch|pull|dev|build|init|rm|remove)\b)(?![^|;&\n]*\s(?:--help|-h|--version|-v)\b)[^|;&\n]*--prod\b/, 'vercel --prod'],
  [/\bnetlify\s+deploy\b[^|;&\n]*--prod\b/, 'netlify deploy --prod'],
  [/\bwrangler\s+(?:pages\s+)?deploy\b/, 'wrangler deploy'],
  [/\bfirebase\s+deploy\b/, 'firebase deploy'],
  [/\bgh-pages\b(?!\S)[^|;&\n]*\s-d\s/, 'gh-pages'],
  [/\bsurge\b\s+\S/, 'surge'],
  [/\bgit\b[^|;&\n]*\spush\b/, 'git push'],
]
export const wayOf = (command: string) => WAYS.find(([is]) => is.test(command))?.[1] ?? ''

// A request that reads no content shows only that something answers.
const HEAD_ONLY = /\bcurl\b(?=[^|;&\n]*(?:\s-[a-zA-Z]*I\b|\s--head\b|\/dev\/null))/
const READS = /\b(curl|wget|lynx|playwright|puppeteer|chrome|chromium|shot|screenshot)\b/i

/** Any tool, by the main agent or a helper. Answers how it published, when it did. */
export function noteProof(input: Record<string, unknown>, result: { deny?: string | undefined; isError?: boolean | undefined }, now = Date.now()): Publishes | null {
  if (result.deny !== undefined || result.isError === true) return null
  const tool = String(input.tool ?? '')
  if (tool === 'Edit' || tool === 'Write') {
    // Notes about the project are not the project.
    if (!/\.(md|txt)$/i.test(String(input.file_path ?? ''))) editedAt = now
    return null
  }
  if (/browser|chrome|simulator|computer-use|webfetch/i.test(tool)) {
    const urls = JSON.stringify(input).match(URLS) ?? []
    if (urls.length > 0) current = hostOf(urls.at(-1) ?? '')
    for (const host of [ANY, current, ...urls.map(hostOf)]) if (host !== '') seen.set(host, now)
    return null
  }
  if (tool !== 'Bash') return null
  const command = String(input.command ?? '')
  const how = wayOf(command)
  if (how !== '') {
    publishedAt = now
    // One deployment has a longer address of its own; the shortest is the one that stays.
    const links = (JSON.stringify(result).match(URLS) ?? []).filter(url => !/github\.com|vercel\.com|\.netlify\.com\/|localhost|127\.0\.0\.1/.test(url))
    return { how, link: links.sort((a, b) => hostOf(a).length - hostOf(b).length)[0] ?? '', at: now }
  }
  if (input.run_in_background !== true && ranResult(command)) seen.set(ANY, now)
  if (HEAD_ONLY.test(command)) return null
  if (READS.test(command)) for (const url of command.match(URLS) ?? []) seen.set(hostOf(url), now)
  return null
}

/** Did this chat look at the result after its last change? '' when it did, else what is missing. */
export function missingLook(link: string) {
  const host = hostOf(link)
  const at = seen.get(host === '' ? ANY : host)
  if (at !== undefined && at >= Math.max(editedAt, publishedAt)) return ''
  if (at !== undefined) return `${host === '' ? 'Run the result' : `Open ${link}`} again: something changed after you last looked.`
  if (host === '') return `No command since the last change was recognised as running the result. Run it in the foreground and read what it prints, such as "python3 report.py", "./report.sh" or "npm start", or look at it with a browser or screen tool. A build, a test run, a search, "--help" and "open" do not show it. If that is not possible here, ask the owner to look, and send by: "you" only for what they then say they saw.`
  return `Open ${link} and read what it shows. No tool in this chat has done that; a deployment, or a page that only answers "200", does not show it.`
}
export const hasChangedSince = (at: number) => editedAt > at
/** Has this chat changed any file of a project? */
export const hasBuilt = () => editedAt > 0
export const forget = () => {
  editedAt = publishedAt = 0
  current = ''
  seen.clear()
}
