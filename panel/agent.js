// An agent looked into: what it left, how it stands, what it did and what it was asked. It lies over the page and has an address of its own
// (#now/agent/<id>), so it survives a reload and closes with Back. What is shown was recorded from outside; nothing is guessed.

let agentsKnown = { project: '', list: [] }
let agentsText = ''
// How each agent stands, in the words of its row on Now.
const rowOf = new Map()
const agentIn = () => {
  const [name, kind, id] = location.hash.slice(1).split('/')
  return name === 'now' && kind === 'agent' && id ? decodeURIComponent(id) : ''
}
const agentLink = id => `#now/agent/${encodeURIComponent(id)}`

async function loadAgents() {
  if (!lastState || document.visibilityState !== 'visible') return
  const project = lastState.scan.project
  try {
    const text = await (await fetch(`agents.json?project=${encodeURIComponent(project)}`)).text()
    if (text === agentsText) return
    const { project: about, agents } = JSON.parse(text)
    if (about !== lastState?.scan.project || isHeld()) return
    agentsText = text
    agentsKnown = { project: about, list: agents }
    draw(lastState)
  } catch {
    // The server is restarting: the next round asks again.
  }
}

const recordsOf = state => (agentsKnown.project === state.scan.project ? agentsKnown.list : [])
const isChatOpen = (state, chat) => hasChat !== false && chatsOf(state).some(one => one.id === chat)

const ranFor = ms => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  return minutes < 1 ? 'less than a minute' : minutes < 60 ? count(minutes, 'minute') : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

// The agents that are only in the records: their chat closed, or the main agent of a chat with nothing under way that left files.
function agentsLeft(state, shown) {
  const known = new Set([...shown, ...chatsOf(state).flatMap(chat => (chat.helpers ?? []).map(one => one.id))])
  return recordsOf(state).filter(one => {
    if (known.has(one.id) || Date.now() - (one.endedAt ?? one.at ?? one.since) > DAY_MS) return false
    return one.isMain ? one.files.length > 0 : true
  })
}

function standsOf(state, one) {
  const last = one.at ? `Last active ${when(one.at)}.` : ''
  if (one.end) {
    const why = one.end === 'stopped' ? (one.stoppedBy === 'main' ? 'The main agent stopped it.' : 'Stopped before it finished.') : one.end === 'failed' ? 'It ended before it was finished.' : ''
    return [...ENDS[one.end], [why, one.endedAt && `Ended ${when(one.endedAt)}.`, one.endedAt && one.since && `Ran ${ranFor(one.endedAt - one.since)}.`].filter(Boolean).join(' ')]
  }
  if (isChatOpen(state, one.chat)) return one.isMain ? ['Idle', 'off', last] : stateOf(one, true, AT_WORK[roleOf(one)] ?? 'Working')
  return one.isMain ? ['Chat closed', 'off', last] : ['Stopped', 'off', `Its chat closed before it reported. ${last}`.trim()]
}

const OPENS = { page: 'Page', image: 'Picture', document: 'PDF', text: 'Text' }
const LOOKS_FIRST = ['page', 'image', 'document', 'text']
const MOST_SEEN = 6
const unsure = file => (file.how === 'during' ? '<span class="soft">Changed while this agent’s command ran. Another agent may have made it.</span>' : '')

// One file as it looks. `from` is said in place of the time it was written, where the copy is of another moment (review.js).
function madeFigure(file, from) {
  const open = `<a class="link go" href="${esc(file.url)}" target="_blank" rel="noopener">Open ↗</a>`
  const line = `<figcaption><span><b>${esc(file.name)}</b><small>${OPENS[file.kind]} · ${from ?? when(file.at)}</small>${unsure(file)}</span>${open}</figcaption>`
  if (file.kind === 'image') return `<figure data-file="${esc(file.name)}"><a${file.screen ? ' class="on-phone"' : ''} href="${esc(file.url)}" target="_blank" rel="noopener"><img src="${esc(file.url)}?${file.at}" alt="${esc(file.name)}" loading="lazy"></a>${line}</figure>`
  if (file.kind === 'page' || (from && file.kind === 'text')) return `<figure data-file="${esc(file.name)}"><div class="made-page${file.kind === 'text' ? ' text' : ''}${file.screen ? ' on-phone' : ''}"><iframe src="${esc(file.url)}?${file.at}" sandbox="allow-scripts" loading="lazy" title="${esc(file.name)}"></iframe></div>${line}</figure>`
  return `<figure>${line}</figure>`
}

// What can be looked at comes first, and is seen here without opening anything. A page runs alone: it cannot reach this one.
function madeBlock(files) {
  const all = files.filter(file => file.url && file.isThere).sort((one, other) => LOOKS_FIRST.indexOf(one.kind) - LOOKS_FIRST.indexOf(other.kind) || other.at - one.at)
  if (!all.length) return ''
  return `<section><h3>What it made</h3><div class="made">${all.slice(0, MOST_SEEN).map(file => madeFigure(file)).join('')}</div>
    ${all.length > MOST_SEEN ? `<details class="more" ${keep('agent-made')}><summary>${chev}${all.length - MOST_SEEN} more</summary><div class="made">${all.slice(MOST_SEEN).map(file => madeFigure(file)).join('')}</div></details>` : ''}</section>`
}

function filesBlock(files, bare) {
  const row = file => `<li>${esc(file.way)}${file.isThere ? '' : '<span class="soft"> · no longer there</span>'}</li>`
  const own = files.filter(file => file.how !== 'during'), near = files.filter(file => file.how === 'during')
  if (!files.length && bare?.length) return `<section><h3>Files changed</h3><ul class="paths">${bare.map(file => `<li>${esc(file)}</li>`).join('')}</ul></section>`
  return `${own.length ? `<section><h3>Files changed<span class="count">${own.length}</span></h3><ul class="paths">${own.map(row).join('')}</ul></section>` : ''}
    ${near.length ? `<section><h3>Changed while it ran commands<span class="count">${near.length}</span></h3><p class="soft">Another agent may have changed these.</p><ul class="paths">${near.map(row).join('')}</ul></section>` : ''}`
}

// The part of the goal it was started for: what that part needs, and what cannot start before it.
function partBlock(state, part) {
  const goal = part && (state.goals ?? []).find(one => one.id === part.goal)
  const found = goal?.parts[part.number - 1]
  if (!found) return ''
  const before = found.after.map(number => goal.parts[number - 1]).filter(one => one && one.status !== 'done')
  const waits = waitOf(found)
  return `<div><dt>Part of</dt><dd>${esc(goal.title)}<span class="soft">Part ${part.number}, “${esc(bareName(found))}”</span></dd></div>
    ${before.length || waits ? `<div><dt>Depends on</dt><dd>${[...before.map(one => `“${esc(bareName(one))}”`), waits && esc(waits)].filter(Boolean).join(', ')}</dd></div>` : ''}
    ${outcome?.heldBy(goal, found).length ? `<div><dt>Holds up</dt><dd>${afterWords(goal, found).trim()}</dd></div>` : ''}`
}

const chatWay = (record, isMain) => record?.link
  ? `<p class="chat-way"><a class="btn" href="${esc(record.link)}">${isMain ? 'Open its chat' : 'Open the chat that started it'}</a><span class="soft">Opens in the Claude app on this Mac.</span></p>`
  : '<p class="soft">Its chat gave no link. Find it by name in the Claude app.</p>'

function agentPanel(state, id) {
  const record = recordsOf(state).find(one => one.id === id)
  const row = rowOf.get(id)
  if (!record && !row) return agentsKnown.project === state.scan.project ? { made: '', rest: '<h2 id="over-name">This agent is not in the records</h2><p>Tiny PM keeps the last 24 agents of a project.</p>' } : null
  const facts = { ...record, ...row?.facts }
  const isMain = record?.isMain ?? row.look === 'main'
  const [word, tone, why] = row?.state ?? standsOf(state, record)
  const role = row?.role ?? (isMain ? 'Main agent' : titleOf(record))
  const name = row?.name ?? nameIn(record)
  const line = (title, inside) => (inside ? `<div><dt>${title}</dt><dd>${inside}</dd></div>` : '')
  const acts = [...(record?.acts ?? [])].reverse()
  const files = record?.files ?? []
  const told = record?.prompt || row?.told
  return {
    made: madeBlock(files),
    head: `<p class="over-role"><i class="dot by-${row?.look ?? (isMain ? 'main' : roleOf(record).toLowerCase())}" aria-hidden="true"></i>${esc(role)}<span class="is ${tone}">${esc(word)}</span></p>
      <h2 id="over-name">${esc(name)}</h2>${why ? `<p class="soft">${esc(why)}</p>` : ''}`,
    rest: `
      ${record?.result ? `<section><h3>What it reported</h3><p class="soft">In its own words. Tiny PM did not check them.</p><pre class="told">${esc(record.result)}</pre></section>` : ''}
      <dl class="about-agent">
        ${line('Started', facts.since && when(facts.since))}
        ${!record?.end && tone === 'on' && facts.since ? line('Running for', ranFor(Date.now() - facts.since)) : ''}
        ${tone === 'wait' ? line('Waiting for', esc(why)) : ''}
        ${partBlock(state, record?.part ?? facts.part)}
        ${row?.steps?.length > 1 ? line('Steps', stepList(row.steps, hasChat === false)) : ''}
      </dl>
      ${filesBlock(files, facts.files?.every(one => typeof one === 'string') ? facts.files : [])}
      ${acts.length ? `<section><h3>Recent actions</h3><ol class="acts">${acts.map(act => `<li><time>${clock(act.at)}</time><span>${esc(act.what)}${act.times > 1 ? ` · ${act.times} times` : ''}${act.isFailed ? '<span class="is bad"> Failed</span>' : ''}</span></li>`).join('')}</ol></section>`
        : facts.last ? `<section><h3>Recent actions</h3><p>${esc(facts.last)}</p></section>` : ''}
      ${told ? `<section><details class="more" ${keep('agent-told')}><summary>${chev}Instructions it was given</summary><pre class="told">${esc(told)}</pre></details></section>` : ''}
      <section>${chatWay(record, isMain)}</section>
      <p class="soft over-note">${record ? 'Tiny PM records an agent’s latest 20 actions and 40 files, not everything it did.' : 'Its chat runs an older Tiny PM, so only its current state is known.'}</p>`,
  }
}

const nameIn = one => {
  const name = bareStep(String(one.name))
  const role = one.isMain ? '' : titleOf(one)
  const what = role && name.startsWith(`${role}:`) ? name.slice(role.length + 1).trim() : name
  return what ? what[0].toUpperCase() + what.slice(1) : role
}

// Drawn beside the page. The previews stand apart: a clock that moves on must not load them again.
const drawnOver = {}
const OVER = ['head', 'made', 'rest', 'say', 'more']
function drawAgent(state) {
  const over = document.getElementById('over')
  const id = agentIn() || reviewIn()
  const found = id && state ? (agentIn() ? agentPanel : reviewPanel)(state, id) : null
  if (!id) {
    if (over.open) over.close()
    delete drawnOver.id
    return
  }
  if (!found) return
  if (drawnOver.id !== id) {
    for (const part of OVER) delete drawnOver[part]
    drawnOver.id = id
    over.scrollTop = 0
  }
  for (const part of OVER) {
    const html = found[part] ?? ''
    if (drawnOver[part] === html) continue
    drawnOver[part] = html
    document.getElementById(`over-${part}`).innerHTML = html
  }
  dressReview()
  if (!over.open) over.showModal()
}

// Closing goes back to where she was on Now.
const over = document.getElementById('over')
over.addEventListener('close', () => { if (agentIn() || reviewIn()) location.hash = '#now' })
// A press beside the panel closes it.
over.addEventListener('click', event => { if (event.target === over || event.target.closest('[data-close]')) over.close() })
setInterval(loadAgents, 3000)
