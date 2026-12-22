// Reads a shell command and says whether it would merge a pull request. Words only: nothing here runs or asks anything.
// Text that is only mentioned (a commit message, a search, a comment) is left out; text a shell would run is not.

const MERGE = /(?:^|[\s;&|(){}`!=/])gh(?:\s+-{1,2}[\w-]+(?:=\S+|\s+[^-\s]\S*)?)*?\s+pr(?:\s+-{1,2}[\w-]+(?:=\S+|\s+[^-\s]\S*)?)*?\s+merge(?![\w-])/g
// A shell that is handed text to run, so quoted words count too.
const RUNS_TEXT = /\beval\b|\bssh\b|\b(?:ba|z|da|k)?sh\s+(?:-\S+\s+)*-\w*c\b|\|\s*(?:ba|z|da|k)?sh\b/
// A shell that is handed a file, so a file written in the same command counts too.
const RUNS_FILE = /(?:^|[\s;&|(])(?:ba|z|da|k)?sh(?=\s|$)|(?:^|[\s;&|(])source\s+\S|(?:^|[\s;&|(])\.\s+[\w./~]|(?:^|[\s;&|(])[\w./~-]*\/\S+\.sh\b|\bchmod\b|\|\s*(?:ba|z|da|k)?sh\b/
const ASKS_WEB = /\bgh\s+(?:-\S+\s+)*api\b|\b(?:curl|wget)\b/
const MERGE_ADDRESS = /\/pulls\/[^\s/"']+\/merge\b|\brepos\/[^\s"']+\/merges\b|\bmergePullRequest\b|\benablePullRequestAutoMerge\b/
const HEREDOC = /(^|[^<])<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\2([^\n]*)\n(?:([\s\S]*?)\n)?[ \t]*\3(?![\w])/g

const joined = (command: string) => command.replace(/\\\r?\n/g, ' ')

function closing(text: string, from: number) {
  let depth = 1
  for (let i = from; i < text.length; i++) {
    if (text[i] === '(') depth += 1
    else if (text[i] === ')' && --depth === 0) return i
  }
  return text.length
}

// Text between double quotes: its own words, and the commands inside it that a shell still runs.
function quoted(text: string, from: number, isEnd: (char: string) => boolean) {
  let words = ''
  const runs: string[] = []
  let i = from
  while (i < text.length && !isEnd(text[i] ?? '')) {
    if (text[i] === '\\') {
      words += text[i + 1] ?? ''
      i += 2
    } else if (text[i] === '$' && text[i + 1] === '(') {
      const end = closing(text, i + 2)
      runs.push(text.slice(i + 2, end))
      i = end + 1
    } else if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      runs.push(text.slice(i + 1, end === -1 ? text.length : end))
      i = end === -1 ? text.length : end + 1
    } else {
      words += text[i]
      i += 1
    }
  }
  return { words, runs, end: i }
}

const asRun = (runs: string[]): string => runs.map(run => ` ; ${visible(run)} ; `).join('')
// One quoted word is still a word of the command; a quoted sentence is only text.
const word = (text: string) => (/\s/.test(text) ? 'text' : text)

function visible(command: string): string {
  let out = ''
  let i = 0
  while (i < command.length) {
    const char = command[i] ?? ''
    if (char === '\\') {
      out += command[i + 1] ?? ''
      i += 2
    } else if (char === "'") {
      const end = command.indexOf("'", i + 1)
      if (end === -1) return out + command.slice(i + 1)
      out += word(command.slice(i + 1, end))
      i = end + 1
    } else if (char === '"') {
      const inside = quoted(command, i + 1, one => one === '"')
      out += word(inside.words) + asRun(inside.runs)
      i = inside.end + 1
    } else if (char === '#' && (i === 0 || /[\s;&|(]/.test(command[i - 1] ?? ''))) {
      const end = command.indexOf('\n', i)
      i = end === -1 ? command.length : end
    } else {
      out += char
      i += 1
    }
  }
  return out
}

function withoutDocuments(command: string) {
  const bare = command.replace(HEREDOC, '$1 $4\n')
  if (RUNS_FILE.test(visible(bare))) return command
  return command.replace(HEREDOC, (_all, before: string, quote: string, _name: string, rest: string, body: string | undefined) =>
    `${before} ${rest}\n${quote === '' ? asRun(quoted(body ?? '', 0, () => false).runs) : ''}`,
  )
}

// How many merges a command would run, and whether it uses GitHub's own address for one.
function look(typed: string) {
  const command = withoutDocuments(joined(typed))
  const seen = visible(command)
  const text = RUNS_TEXT.test(seen) ? command.replace(/["'\\]/g, ' ') : seen
  return { merges: text.match(MERGE)?.length ?? 0, isByAddress: ASKS_WEB.test(text) && MERGE_ADDRESS.test(typed) }
}

export const isMerge = (typed: string) => {
  const { merges, isByAddress } = look(typed)
  return merges > 0 || isByAddress
}

// The one shape that can be checked: an optional cd, then the merge, first, with one number or link.
const PLAIN = /^\s*(?:cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)\s*&&\s*)?gh\s+pr\s+merge\b([^\n;&|]*)/

export type Merge = { target: string; repo: string; folder: string }

export function plainMerge(typed: string): Merge | 'help' | null {
  const { merges, isByAddress } = look(typed)
  const found = PLAIN.exec(joined(typed))
  if (merges !== 1 || isByAddress || !found) return null
  const rest = found[2] ?? ''
  const words = rest.replace(/"[^"]*"|'[^']*'/g, 'text').split(/\s+/).filter(one => one !== '')
  if (words.includes('--help') || words.includes('-h')) return 'help'
  const targets = words.filter(one => /^#?\d+$/.test(one) || /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(one))
  const repo = /(?:^|\s)(?:-R|--repo)[= ](\S+)/.exec(rest)?.[1] ?? ''
  const folder = (found[1] ?? '').replace(/^["']|["']$/g, '')
  if (targets.length !== 1 || /[$`]/.test(folder + repo)) return null
  return { target: (targets[0] ?? '').replace('#', ''), repo, folder }
}

// The same merge, tied to one version: if anything else was pushed, GitHub refuses it.
export const pinned = (typed: string, head: string) =>
  joined(typed)
    .replace(/\s--match-head-commit[= ]\S+/g, '')
    .replace(/\bgh\s+pr\s+merge\b/, `gh pr merge --match-head-commit ${head}`)

// "merge 12 anyway" as her whole message, with at most a short yes before it. A question, a doubt or a quote is not an order.
export const YES = String.raw`(?:(?:ok|okay|yes|yeah|sure|fine|i know|please|just|go ahead|好的?|可以|行|我知道了?|没关系)[\s,，.。!！:：]+)*`
const ANYWAY = new RegExp(`^\\s*${YES}(?:(?:and\\s+)?merge\\s+(?:pr\\s*)?#?(\\d+)\\s+anyway|(?:直接|强行|还是)合并\\s*(?:pr\\s*)?#?(\\d+))(?:[\\s,]+please|\\s*吧)?\\s*[.!。！]*\\s*$`, 'i')

export function anywayNumber(text: string) {
  const found = ANYWAY.exec(text)
  return found?.[1] ?? found?.[2] ?? ''
}
