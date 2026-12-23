// What lets a stopped edit through: her own clear yes to that one thing, as "merge 12 anyway" does for a merge. Words only: nothing here runs anything.
import { YES } from './merge'

/** One edit that was stopped. `turn` is her message it was stopped after: "it" is only what was stopped since her last one. */
export type Stopped = { id: string; kind: 'file' | 'plan' | 'vercel'; file: string; turn: number }

const END = String.raw`(?:[\s,]+(?:please|go ahead))*[\s.!。！]*$`
const CHANGE = [
  new RegExp(String.raw`^\s*${YES}(?:and\s+)?(?:change|edit|write|update|overwrite|do)\s+(.+?)\s+anyway${END}`, 'i'),
  new RegExp(String.raw`^\s*${YES}(?:直接|强行|还是|照样)(?:修改|改|编辑|写)\s*(.*?)\s*吧?${END}`, 'i'),
]
const IT = /^(?:|it|that|this|(?:this|that|the|the same) file|它|这个|这个文件|那个文件)$/i
// What comes after "skip the plan" may say what to build, and not take the yes back.
const REST = String.raw`(?:(?:[\s,，.。;；!！]+(?:and|then|for now|please|go ahead|just)\b|[,，.。;；!！]|了|吧)(.*))?\s*$`
const DOUBT = /\b(?:no|not|don['’]?t|never|wait|until|unless|if|but|cancel|stop)\b|[?？]|不|别|先|等|但/i
const SKIP = [
  new RegExp(String.raw`^\s*${YES}(?:and\s+)?(?:skip|(?:(?:go ahead|continue|start|build|code)\s+)?without|don['’]?t\s+wait\s+for)\s+(?:the |a |any |connecting )?(plan|spec|vercel|it|that|this)${REST}`, 'is'),
  new RegExp(String.raw`^\s*${YES}跳过\s*(计划|规划|vercel|它|这个|这步|这一步)${REST}`, 'is'),
  // "不要这个" is "I don't want this": only a named stage counts after 不要 or 不用.
  new RegExp(String.raw`^\s*${YES}(?:不用|不要)\s*(计划|规划|vercel)${REST}`, 'is'),
]

// Words that say to start building. Right after a plan or Vercel stop, and not an answer to wait, they answer that stop.
// They have to begin a sentence or a clause: "I am not sure we should go ahead" and "I'll do it myself" are not a yes.
const GO = new RegExp(String.raw`(?:^|[,，.。;；!！])\s*${YES}(?:(?:go\s+(?:ahead|on)|proceed|build\s+it|do\s+it|start\s+(?:building|coding|it)|write\s+the\s+code|don['’]?t\s+wait)\b|直接(?:做|开始)|开始(?:吧|做|写代码)|做吧)`, 'i')
// A question, or a request for the plan itself, is not a go-ahead: "go ahead and write the spec", "do it after the plan is written".
// A sentence that names the plan says what to do with it ("go ahead with the plan", "build it once we have a plan"): only the SKIP shapes above may open the stop then.
const ASKS_PLAN = /[?？]|\b(?:plan|plans|planning|spec|specs)\b|计划|规划/i

/** True when her words say in so many words to skip a stage ("skip the plan", "go ahead without a plan", "跳过计划"), not only to go on. */
export const saysSkip = (text: string) => SKIP.some(shape => {
  const found = shape.exec(text)
  return found !== null && !DOUBT.test(found[2] ?? '')
})

/** The ids her message lets through. A no, a question, a doubt, another subject or a yes to another file lets nothing through. */
export function letThrough(text: string, stopped: Stopped[], turn: number, isWait = false): string[] {
  const last = stopped.filter(one => one.turn === turn)
  const it = last.length === 1 ? last : []
  for (const shape of CHANGE) {
    const named = shape.exec(text)?.[1]
    if (named === undefined) continue
    // Chinese can say it with no name ("直接改吧"): only about a file, since "直接写吧" after a plan stop may mean "write the plan".
    if (named === '') return it.filter(one => one.kind === 'file').map(one => one.id)
    if (IT.test(named)) return it.map(one => one.id)
    const name = named.replace(/^["'`“]+|["'`”]+$/g, '').toLowerCase()
    const files = stopped.filter(one => one.kind === 'file' && `/${one.file.toLowerCase()}`.endsWith(`/${name}`))
    // Two files with that name: she has to say which.
    return new Set(files.map(one => one.file)).size === 1 ? files.map(one => one.id) : []
  }
  for (const shape of SKIP) {
    const found = shape.exec(text)
    if (!found || DOUBT.test(found[2] ?? '')) continue
    const what = (found[1] ?? '').toLowerCase()
    const kind = /^(?:plan|spec|计划|规划)$/.test(what) ? 'plan' : what === 'vercel' ? 'vercel' : ''
    // "Skip it" about a file means leaving the file alone.
    return (kind === '' ? it.filter(one => one.kind !== 'file') : stopped.filter(one => one.kind === kind)).map(one => one.id)
  }
  // "Ok build it, but don't change the footer", just after the plan was asked for: a yes with a condition. Never a file: that needs its name or "it".
  if (!isWait && GO.test(text) && !ASKS_PLAN.test(text)) return it.filter(one => one.kind !== 'file').map(one => one.id)
  return []
}
