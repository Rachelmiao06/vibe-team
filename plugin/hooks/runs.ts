// Whether a shell command ran the result, for a goal without an address to open. It reads the command only: that a script ran is known,
// not that it was the right one, and not whether a branch of the line was reached ("if false; then …").
// Something that is not recognised does not count. The owner can always say what they saw.

// A script of the project by its name in the package file ("npm run build:css"), and one by its file ("build.sh", "test_report.py").
const CHORES = /(^|[:_-])(tests?|specs?|e2e|ci|build|compile|bundle|lint|format|fmt|check|type|types|typecheck|tsc|coverage|install|setup|prepare|deploy|publish|release|clean|all)(?=$|[:_-])/i
const CHORE_FILES = /^(tests?|specs?|build|compile|lint|setup|install|deploy|conftest)(\.\w+)?$|^(run[_-]?)?tests?[_.-]|[._-](tests?|spec)(\.|$)/i
const MODULES = /^(py_compile|compileall|pytest|unittest|pip|venv|ensurepip|http\.server|mypy|black|ruff|flake8|pylint|isort|build|tox|nox|coverage)\b/
const TOOLS = /^(tsc|eslint|prettier|vite|vitest|jest|mocha|webpack|rollup|esbuild|next|gradlew|mvnw|pip3?|pytest|ruff|mypy|black|flake8|activate|configure)$/
// What a package manager does itself. Any other first word is a script of the project.
const MANAGES = /^(i|add|remove|rm|uninstall|un|update|up|upgrade|create|init|audit|outdated|why|list|ls|ll|link|unlink|pack|version|config|cache|info|view|show|login|logout|whoami|help|import|patch|prune|rebuild|root|bin|store|licenses|dedupe|fetch|workspace|workspaces|set|plugin|node|pm|x|t|task|eval|repl|fmt|doc|types?)$/
const SYSTEM = /^\/(usr\/)?(local\/)?s?bin\/|^\/opt\/homebrew\//
const HIDDEN = '__hidden__'

const nameOf = (path: string) => path.split('/').at(-1) ?? ''
const isOwnFile = (path: string) => !CHORE_FILES.test(nameOf(path)) && !/(^|\/)(tests?|specs?|__tests__)\//i.test(path)

// Without the options at the front. Some of them have a value of their own.
const VALUED = /^(--with|--python|--project|--directory|--package|--prefix|--filter|--workspace|--cwd|--dir|-[pCFw])$/
const pastOptions = (words: string[], valued = VALUED) => {
  let at = 0
  while (at < words.length && words[at]?.startsWith('-')) at += valued.test(words[at] ?? '') ? 2 : 1
  return words.slice(at)
}

const asWord = (text: string) => text.replace(/[\s;&|<>()#`$]/g, '_')
// The commands of a line, without what is only text: a file written in place, a comment, or words in quotes. One after "||" ran only when the one before it failed.
const commandsOf = (line: string) =>
  line.replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2(?=\s|$)/g, ' ')
    .replace(/\\\r?\n/g, ' ').replace(/\\ /g, '_')
    .replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (_, double, single) => asWord(String(double ?? single)) + [...String(double ?? '').matchAll(/\$\(([^()]*)\)/g)].map(inner => `\n${inner[1]}\n`).join(''))
    .replace(/(^|\s)#.*$/gm, '$1')
    .replace(/(^|\s)[1&]?>>?\s*\/dev\/null/g, ` ${HIDDEN} `).replace(/(\d|&)?(>>?|<)(&\d|\s*[^\s;|&()]+)/g, ' ')
    .replace(/\$\(|[()`]/g, '\n').replace(/(^|[^&])&(?!&)/g, '$1&\n').replace(/\|\|/g, '\n|| ')
    .split(/&&|[;\n]|(?<!\|)\|(?!\|)/)

function isRun(one: string): boolean {
  // In the background nobody reads what it prints.
  if (/^\s*\|\||&\s*$/.test(one) || one.includes(HIDDEN)) return false
  let words = one.trim().split(/\s+/)
  while (/^(if|elif|while|until|do|then|else|time|env|nohup|exec|\{|!)$|^\w+=/.test(words[0] ?? '')) words.shift()
  if (/^g?timeout$/.test(words[0] ?? '')) words = pastOptions(words.slice(1), /^-[ks]$/).slice(1)
  if (/^(uv|poetry|pipenv)$/.test(words[0] ?? '') && words[1] === 'run') {
    words = pastOptions(words.slice(2))
    if (/\.py$/.test(words[0] ?? '')) words.unshift('python3')
  }
  if (/^(npx|bunx)$/.test(words[0] ?? '')) words = pastOptions(words.slice(1))
  if (/^(npm|pnpm|yarn|bun)$/.test(words[0] ?? '') && /^(exec|dlx|x)$/.test(words[1] ?? '')) words = pastOptions(words.slice(2))
  // "pnpm vitest run" starts that tool, not a script of the project.
  const started = pastOptions(words.slice(1))
  if (/^(pnpm|yarn|bun)$/.test(words[0] ?? '') && (TOOLS.test(started[0] ?? '') || /^(playwright|cypress)$/.test(started[0] ?? ''))) words = started
  const [first = '', ...rest] = words
  if (rest.some(word => /^--(help|version)$/.test(word)) || /^-h$/.test(rest.at(-1) ?? '')) return false
  const tool = nameOf(first)
  const own = pastOptions(rest)
  const flags = rest.slice(0, rest.length - own.length)
  const [target = '', next = ''] = own
  const isFile = target !== '' && isOwnFile(target) && !/^(test|lint)$/.test(next)
  if (/^python[\d.]*$/.test(tool)) return flags.includes('-m') ? !MODULES.test(target) && target !== '' : isFile && !flags.includes('-c')
  if (/^(bash|sh|zsh)$/.test(tool)) return isFile && !flags.some(flag => /^-\w*[cn]$/.test(flag))
  if (/^(node|tsx|ts-node|ruby|perl|php|Rscript|osascript)$/.test(tool)) return isFile && !(tool === 'php' && flags.includes('-r')) && !flags.some(flag => /^(-e|-p|-c|-l|--check|--test|--eval|--print)$/.test(flag))
  if (tool === 'npm') return target === 'start' || (/^run(-script)?$/.test(target) && isScript(pastOptions(own.slice(1))[0]))
  if (/^(pnpm|yarn|bun|deno)$/.test(tool)) {
    const script = target === 'run' ? pastOptions(own.slice(1))[0] : target
    return /\.\w+$/.test(script ?? '') ? isOwnFile(script ?? '') : isScript(script) && (target === 'run' || !MANAGES.test(target))
  }
  if (tool === 'make') return isScript(target)
  if (/^(go|dotnet)$/.test(tool)) return target === 'run'
  if (tool === 'docker') return target === 'run' || (target === 'compose' && own[1] === 'run')
  if (tool === 'cargo') return /^r(un)?$/.test(target)
  if (tool === 'swift') return target === 'run' || /\.swift$/.test(target)
  if (tool === 'java') return !rest.some(word => /^-?-version$/.test(word)) && rest.some(word => !word.startsWith('-'))
  if (tool === 'curl') return !rest.some(word => /^-\w*[IOo]|^--(head|output|remote-name)/.test(word)) && isAddress(one)
  if (/^(wget|lynx)$/.test(tool)) return isAddress(one)
  if (tool === 'playwright') return target === 'screenshot'
  if (/chrom(e|ium)/i.test(tool)) return /--(screenshot|dump-dom)\b/.test(one)
  // A program of the project, started by its path.
  return first.includes('/') && !SYSTEM.test(first) && !TOOLS.test(tool) && isOwnFile(first)
}
const isScript = (name = '') => name !== '' && !CHORES.test(name)
const isAddress = (one: string) => /https?:\/\/|\blocalhost\b|\b127\.0\.0\.1\b/.test(one)

export const ranResult = (command: string) => commandsOf(command).some(isRun)
