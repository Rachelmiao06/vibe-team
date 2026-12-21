// The report tool of the plugin for a chat that runs outside the app: the real words and the real reading of a report, kept in a file of its own.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { takeReport } from '../../plugin/hooks/findings.ts'
import { TOOLS } from '../../plugin/hooks/tools.ts'

const { STATE, CONSULTED, CALLS, GUIDES } = process.env
const { name, description, inputSchema } = TOOLS.find(one => one.name === 'test_report')
const here = text => text.replaceAll('~/dev/vibe-team', GUIDES)
const answer = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`)

createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'initialize') return answer(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'vibe-team', version: '1' } })
  if (method === 'tools/list') return answer(id, { tools: [{ name, description: here(description), inputSchema }] })
  if (method === 'tools/call') {
    const state = JSON.parse(readFileSync(STATE, 'utf8'))
    const { tests, notes } = takeReport(state.tests, params.arguments, state.scan, undefined, existsSync(CONSULTED))
    writeFileSync(STATE, JSON.stringify({ ...state, tests }, null, 1))
    appendFileSync(CALLS, `${JSON.stringify({ sent: params.arguments, notes })}\n`)
    return answer(id, { content: [{ type: 'text', text: ['Written on the Tests page.', ...notes].join(' ') }] })
  }
  if (id !== undefined) answer(id, {})
})
