// What this chat has really looked at, and what it published. A goal counts as reached only when somebody saw the result after the last
// change: a deployment that ended well, or a page that answers "200", shows neither the right words nor the right price.
import type { Publishes } from '../types'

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

// Without an address, only a command that runs the result shows it. What is not known to do that does not count: the owner can say that they saw it.
const NOT_IT = /^(tests?|specs?|build|compile|bundle|lint|format|check|typecheck|install|setup|deploy|publish|release|clean|dev|start|serve|watch|preview|prepare)(?![a-z])|[._-](test|spec)\b/i
const NOT_MODULES = /^(py_compile|compileall|pytest|unittest|pip|venv|ensurepip|http\.server|mypy|black|ruff|flake8|pylint|isort|build|tox|nox|coverage)\b/
const TOOLS = /^(tsc|eslint|prettier|vite|vitest|jest|mocha|playwright|webpack|rollup|esbuild|next|gradlew|mvnw|pip3?|pytest|ruff|mypy|black|flake8|activate|configure)$/
const nameOf = (path: string) => path.split('/').at(-1) ?? ''
const isOwnScript = (path: string) => !NOT_IT.test(nameOf(path)) && !/(^|\/)(tests?|specs?|__tests__)\//i.test(path)

// The commands of one line, without what is only text: a file written in place, a comment, or words in quotes.
const commandsOf = (line: string) =>
  line.replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2(?=\s|$)/g, ' ')
    .replace(/\\\r?\n/g, ' ').replace(/\\ /g, '_')
    .replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (_, double, single) => String(double ?? single).replace(/[\s;&|#<>()]/g, '_'))
    .replace(/(^|\s)#.*$/gm, '$1').replace(/\d*[<>]+&?\s*\S+/g, ' ')
    .replace(/(^|[^&])&(?!&)/g, '$1&\n')
    .split(/&&|\|\||[;|\n]/)

function runsResult(one: string): boolean {
  // In the background nobody reads what it prints.
  if (/&\s*$/.test(one)) return false
  const words = one.trim().split(/\s+/)
  while (/^(do|then|else|time|env|nohup|\(|\{|!)$|^\w+=/.test(words[0] ?? '')) words.shift()
  if (/^g?timeout$/.test(words[0] ?? '')) words.splice(0, 2)
  if (/^(uv|poetry|pipenv)$/.test(words[0] ?? '') && words[1] === 'run') {
    words.splice(0, 2)
    if (/\.py$/.test(words[0] ?? '')) words.unshift('python3')
  }
  if (/^(npx|bunx)$/.test(words[0] ?? '')) words.shift()
  const [first = '', ...rest] = words
  const tool = nameOf(first)
  const flags = rest.slice(0, Math.max(0, rest.findIndex(word => !word.startsWith('-'))))
  const target = rest.find(word => !word.startsWith('-')) ?? ''
  if (/^python[\d.]*$/.test(tool)) {
    const module = rest.indexOf('-m')
    if (module === 0 || (module > 0 && module <= flags.length)) return !NOT_MODULES.test(rest[module + 1] ?? '')
    return target !== '' && !flags.includes('-c') && isOwnScript(target)
  }
  if (/^(node|tsx|ts-node|ruby|perl|php|Rscript|osascript|bash|sh|zsh)$/.test(tool)) return target !== '' && !flags.some(flag => /^(-e|-p|-c|-n|-l|--check|--test|--eval|--print)$/.test(flag)) && isOwnScript(target)
  if (/^(npm|pnpm|yarn|bun|deno)$/.test(tool)) return rest[0] === 'run' && rest[1] !== undefined && isOwnScript(rest[1])
  if (/^(go|cargo|swift|dotnet)$/.test(tool)) return rest[0] === 'run'
  if (tool === 'java') return rest.includes('-jar')
  if (/^(curl|wget|lynx)$/.test(tool)) return /https?:\/\/|\blocalhost\b/.test(one)
  if (tool === 'playwright') return rest[0] === 'screenshot'
  if (/chrom(e|ium)/i.test(tool)) return /--(screenshot|dump-dom)\b/.test(one)
  // A program of the project, started by its path.
  return first.includes('/') && !TOOLS.test(tool) && isOwnScript(first)
}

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
  if (input.run_in_background !== true && commandsOf(command).some(one => runsResult(one)) && !HEAD_ONLY.test(command)) seen.set(ANY, now)
  if (HEAD_ONLY.test(command)) return null
  if (READS.test(command)) for (const url of command.match(URLS) ?? []) seen.set(hostOf(url), now)
  return null
}

/** Did this chat look at the result after its last change? '' when it did, else what is missing. */
export function missingLook(link: string) {
  const host = hostOf(link)
  const at = seen.get(host === '' ? ANY : host)
  if (at !== undefined && at >= Math.max(editedAt, publishedAt)) return ''
  if (at !== undefined) return `${host === '' ? 'Run or open the result' : `Open ${link}`} again: something changed after you last looked.`
  if (host === '') return 'Run or open the result once and read what it shows. No tool in this chat has done that; a build, a test run or a search does not show it. If you cannot run it here, ask the owner to look, and send what they saw with by: "you".'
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
