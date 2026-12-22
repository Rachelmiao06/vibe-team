// A real Chrome for the AI testers of a chat that runs outside the app, with the tools the tester helper knows (the name Claude_Browser itself is the app's own and is refused). It opens this computer's own addresses only.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const folder = mkdtempSync(join(tmpdir(), 'workflow-chrome-'))
// Driven through a pipe, not a port: Chrome closes by itself when this program is gone, also when it was killed and could not clean up.
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--remote-debugging-pipe', `--user-data-dir=${folder}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
const [, , , ask, answers] = chrome.stdio
chrome.on('exit', () => { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); process.exit() })
ask.on('error', () => {})
const stop = () => { chrome.kill(); setTimeout(() => chrome.kill('SIGKILL'), 3000) }
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, stop)

let last = 0
const waits = new Map()
const messages = new Map()
let rest = ''
answers.setEncoding('utf8').on('data', part => {
  const lines = (rest + part).split('\0')
  rest = lines.pop()
  for (const line of lines) hear(JSON.parse(line))
})
function hear(said) {
  waits.get(said.id)?.(said)
  const log = messages.get(said.sessionId)
  if (said.method === 'Runtime.exceptionThrown') log?.push(`error: ${said.params.exceptionDetails.exception?.description ?? said.params.exceptionDetails.text}`)
  if (said.method === 'Runtime.consoleAPICalled') log?.push(`${said.params.type}: ${said.params.args.map(one => one.value ?? one.description).join(' ')}`)
  if (said.method === 'Log.entryAdded') log?.push(`${said.params.entry.level}: ${said.params.entry.text} ${said.params.entry.url ?? ''}`)
}
const cdp = (method, params = {}, sessionId) => new Promise((done, fail) => {
  const id = ++last
  waits.set(id, said => { waits.delete(id); said.error ? fail(new Error(said.error.message)) : done(said.result) })
  ask.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
})
const tabs = new Map()
async function newTab() {
  // Each tab is a visitor of its own: nothing saved by one tester is met by another.
  const { browserContextId } = await cdp('Target.createBrowserContext')
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true })
  messages.set(sessionId, [])
  for (const part of ['Page', 'Runtime', 'Log']) await cdp(`${part}.enable`, {}, sessionId)
  const name = `tab-${tabs.size + 1}`
  tabs.set(name, { sessionId, targetId })
  return name
}
const pause = ms => new Promise(done => setTimeout(done, ms))
const run = async (tab, expression) => {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, replMode: true }, tab.sessionId)
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}
const TREE = `(() => { window.__refs = []; const lines = [location.href]; for (const one of document.querySelectorAll('h1,h2,h3,a,button,input,textarea,select,summary,[role],[tabindex],img,li,p,label')) { const box = one.getBoundingClientRect(); if (!box.width) continue; const ref = window.__refs.push(one); const role = one.getAttribute('role') ?? one.tagName.toLowerCase(); lines.push(role + ' "' + (one.getAttribute('aria-label') ?? one.alt ?? one.innerText ?? one.value ?? '').trim().slice(0, 120) + '" [ref_' + ref + ']' + (one.href ? ' ' + one.getAttribute('href') : '') + (document.activeElement === one ? ' (focused)' : '')) } return lines.join('\\n') })()`
const KEYS = { Tab: 9, Enter: 13, Escape: 27, Space: 32, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8, Return: 13 }
async function computer(tab, { action, ref, coordinate, text, duration, scroll_direction: way }) {
  const mouse = (type, x, y, clickCount = 1) => cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount }, tab.sessionId)
  if (/click|hover/.test(action)) {
    const [x, y] = ref ? await run(tab, `(() => { const one = window.__refs?.[${Number(String(ref).slice(4)) - 1}]; if (!one?.isConnected) throw new Error('This ref is gone: read the page again'); one.scrollIntoView({ block: 'center' }); const box = one.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`) : coordinate
    await mouse('mouseMoved', x, y)
    for (let press = 1; press <= (action === 'double_click' ? 2 : action === 'hover' ? 0 : 1); press++) { await mouse('mousePressed', x, y, press); await mouse('mouseReleased', x, y, press) }
  } else if (action === 'type') await cdp('Input.insertText', { text }, tab.sessionId)
  else if (action === 'key') {
    for (const part of String(text).split(' ').filter(Boolean)) {
      const names = part.split('+')
      const key = names.pop()
      const event = { key: key === 'Space' ? ' ' : key === 'Return' ? 'Enter' : key, code: key, windowsVirtualKeyCode: KEYS[key] ?? key.toUpperCase().charCodeAt(0), modifiers: names.some(one => /shift/i.test(one)) ? 8 : 0 }
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(event.key === 'Enter' ? { text: '\r' } : event.key === ' ' ? { text: ' ' } : {}) }, tab.sessionId)
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...event }, tab.sessionId)
    }
  } else if (action === 'wait') await pause(Math.min(5, duration ?? 1) * 1000)
  else if (action === 'scroll') await run(tab, `scrollBy(0, ${way === 'up' ? -500 : 500})`)
  else if (action !== 'screenshot') throw new Error(`Not possible here: ${action}`)
  await pause(200)
  if (action === 'screenshot') return [{ type: 'image', mimeType: 'image/png', data: (await cdp('Page.captureScreenshot', {}, tab.sessionId)).data }]
  return `Done. Focused now: ${await run(tab, `document.activeElement?.outerHTML.slice(0, 160)`)}`
}
const DOES = {
  tabs_create: async () => `Opened ${await newTab()}. Pass it as tabId.`,
  tabs_close: async tab => { await cdp('Target.closeTarget', { targetId: tab.targetId }); return 'Closed.' },
  navigate: async (tab, { url }) => {
    if (url === 'back' || url === 'forward') await run(tab, `history.${url}()`)
    else if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url)) throw new Error('Only addresses on this computer open here')
    else await cdp('Page.navigate', { url }, tab.sessionId)
    await pause(500)
    return run(tab, TREE)
  },
  read_page: tab => run(tab, TREE),
  get_page_text: tab => run(tab, 'document.body.innerText'),
  find: async (tab, { query }) => (await run(tab, TREE)).split('\n').filter(line => line.toLowerCase().includes(query.toLowerCase())).join('\n') || 'No match',
  javascript_tool: async (tab, { text }) => JSON.stringify(await run(tab, text)) ?? 'undefined',
  read_console_messages: async tab => messages.get(tab.sessionId).join('\n') || 'No messages',
  resize_window: async (tab, { width, height, preset }) => {
    const [w, h] = preset === 'mobile' ? [375, 812] : preset === 'desktop' ? [1280, 800] : [width, height]
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 }, tab.sessionId)
    return `${w} by ${h}`
  },
  computer,
}
const text = { type: 'string' }
const number = { type: 'number' }
const INPUT = { navigate: { url: text }, find: { query: text }, javascript_tool: { text }, resize_window: { width: number, height: number, preset: text }, computer: { action: { type: 'string', enum: ['left_click', 'double_click', 'hover', 'type', 'key', 'wait', 'scroll', 'screenshot'] }, ref: text, coordinate: { type: 'array', items: number }, text, duration: number, scroll_direction: text } }
const answer = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)
createInterface({ input: process.stdin }).on('close', stop).on('line', async line => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize') return answer(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'test_browser', version: '1' } })
  if (method === 'tools/list') return answer(id, { tools: Object.keys(DOES).map(name => ({ name, description: `Browser: ${name.replaceAll('_', ' ')}. Open a tab of your own first with tabs_create and pass its tabId.`, inputSchema: { type: 'object', properties: { ...INPUT[name], tabId: text } } })) })
  if (method !== 'tools/call') return id === undefined ? undefined : answer(id, {})
  try {
    const { tabId, ...input } = params.arguments ?? {}
    if (params.name !== 'tabs_create' && !tabs.has(tabId)) throw new Error('Open a tab with tabs_create first and pass its tabId')
    const said = await DOES[params.name](tabs.get(tabId), input)
    answer(id, { content: Array.isArray(said) ? said : [{ type: 'text', text: String(said) }] })
  } catch (error) {
    answer(id, { isError: true, content: [{ type: 'text', text: error.message }] })
  }
})
