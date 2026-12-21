// The Vibe Team page. It only reads state.json (written by the panel mod) and draws it.
// Buttons send Rachel's choice to the Coordinator (POST act); if the server is down they copy a sentence
// for her to paste into the chat instead. Nothing here changes a project.

const seen = new Set(JSON.parse(sessionStorage.getItem('seen') ?? '[]'))
// "Not now" and what was already sent belong to one project: two projects can have an item with the same id.
// Both are loaded for the project on show (scopeTo). What was kept before projects could be switched was personal-site's.
for (const [store, key] of [[localStorage, 'skipped'], [sessionStorage, 'sent']]) {
  const old = store.getItem(key)
  if (old !== null && store.getItem(`${key}:personal-site`) === null) store.setItem(`${key}:personal-site`, old)
  store.removeItem(key)
}
let scope = null
let skipped = new Set()
// What was already sent this session, so a redraw keeps the buttons pressed: post id -> choice index or 'do'.
let sent = new Map()
const list = text => { try { const value = JSON.parse(text ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] } }
function scopeTo(project) {
  if (project === scope) return
  scope = project
  skipped = new Set(list(localStorage.getItem(`skipped:${project}`)))
  sent = new Map(list(sessionStorage.getItem(`sent:${project}`)))
}
// The project list under the top pill: open or not, the project being switched to, and a line to show under the pill.
const switcher = { isOpen: false, pending: null, since: 0, sentAt: 0, want: null, note: '' }
// A chat can close at the moment she switches: send it once more, and after this long give up.
const SWITCH_AGAIN_MS = 12_000
const SWITCH_WAIT_MS = 45_000
// How long switching took last time, so the page can say what to expect.
const usualSwitch = () => Number(localStorage.getItem('switch-ms')) || 3000
const seconds = ms => { const count = Math.max(1, Math.round(ms / 1000)); return `${count} second${count === 1 ? '' : 's'}` }
const SENT = 'Sent to the main agent.'
const SENT_BUSY = 'Queued. The main agent starts it after the current step.'
// Whether a chat with Vibe Team is there. Unknown until the server has said so.
let hasChat = null
const COPIED = 'Copied. Paste it into your chat and send it.'
const NO_CHAT = 'No chat is connected, so the request was copied. Paste it into a new chat and send it.'
// Wakes Vibe Team in the chat it is pasted into.
const WAKE = 'Vibe coding, open the panel. '
const EXPLAINING = 'Preparing an explanation…'
const off = isOff => (isOff ? ' disabled' : '')
const hint = id => `<div class="copied${sent.has(id) ? ' on still' : ''}">${sent.has(id) ? SENT : COPIED}</div>`
const PAGES = ['now', 'structure', 'git', 'tests', 'review']
let lastUpdate = 0
let lastState = null

const esc = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const clip = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = date => {
  const parts = String(date).split('-')
  return parts.length === 3 ? `${MONTHS[Number(parts[1]) - 1] ?? ''} ${Number(parts[2])}` : date
}
const clock = stamp => new Date(stamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const shortBranch = branch => branch.replace(/^(claude|rachel)\//, '').replace(/-[0-9a-f]{6}$/, '')
const headline = title => title.split(/[,:(]/)[0].trim() || title
const icon = (name, extra = '') => `<svg class="icon ${extra}"><use href="#i-${name}"/></svg>`
const chev = `<svg class="chev"><use href="#i-chev"/></svg>`
const page = () => {
  const name = location.hash.slice(1).split('/')[0]
  return PAGES.includes(name) || name === 'why' ? name : name === 'project' ? 'git' : name === 'memory' ? 'review' : 'now'
}
// One long page: each part is a section under the last, and the tabs follow where she is.
// Why I built this and the full map stay pages of their own.
const isSheets = () => page() !== 'why' && !isFull()
const SHEETS = PAGES.map(name => `<section class="sheet" id="sheet-${name}" data-sheet="${name}"></section>`).join('')
let shown = 'now'

// A new item fades in once; one already shown stays put.
const fresh = id => (seen.has(id) ? '' : ' fade')
const remember = ids => {
  ids.forEach(id => seen.add(id))
  sessionStorage.setItem('seen', JSON.stringify([...seen]))
}

// Rows she opened stay open when the page redraws.
const opened = new Set()
const keep = key => `data-keep="${esc(key)}"${opened.has(key) ? ' open' : ''}`
const keyOf = (kind, item, index) => `${kind}-${item.id ?? index}`

const roleName = { coordinator: 'Main agent', consultant: 'Consultant', checker: 'Checker' }
const roleIcon = { coordinator: 'note', consultant: 'star', checker: 'shield' }

// The top pill names the project on show. Its name opens the list of projects she can switch to.
// Where main is, in her words: a live website, GitHub only, or only this laptop.
const whereWords = { live: 'Live', github: 'On GitHub', laptop: 'Only on this Mac' }
const openFact = scan => scan.structure?.parts.find(one => one.id === 'hosting')?.facts?.[0]?.is
const isOnline = scan => openFact(scan) === true
// A scan from before the kinds is a website's, or says nothing about it: both are shown as before.
const isSite = scan => !scan.kind || scan.kind.kind === 'website'
const whereOf = scan => (scan.where === 'live' && !isOnline(scan) ? 'github' : scan.where ?? 'github')

function pill(scan, projects) {
  const names = projects.includes(scan.project) ? projects : [scan.project, ...projects]
  const canSwitch = names.length > 1
  const name = canSwitch
    ? `<button class="where pick" data-switch aria-haspopup="true" aria-expanded="${switcher.isOpen}" title="Switch project">${esc(scan.project)}${chev}</button>`
    : `<span class="where">${esc(scan.project)}</span>`
  const rows = names
    .map(one => `<button class="pop-row" data-watch="${esc(one)}"${one === scan.project ? ' aria-current="true"' : ''}><span><b>${esc(one)}</b></span>${one === scan.project ? icon('check', 'tick') : ''}</button>`)
    .join('')
  if (switcher.pending) {
    return `
    <div class="switcher">
      <div class="live"><span class="live-dot"></span><span>Opening</span><button class="where pick" data-switch aria-haspopup="true" aria-expanded="${switcher.isOpen}" title="Switch project">${esc(switcher.pending)}${chev}</button></div>
      ${switcher.isOpen ? `<div class="pop"><div class="pop-title">Your projects</div>${rows}</div>` : ''}
      <div class="meta switch-note"><span data-wait role="status">About ${seconds(usualSwitch())}</span><button class="link" data-watch="${esc(scan.project)}">Back to ${esc(scan.project)}</button></div>
    </div>`
  }
  return `
    <div class="switcher">
      <div class="live"><span class="live-dot"></span>${name}<span class="sep"></span><span class="where">main</span>
        <span>${scan.live.date ? `${whereWords[whereOf(scan)]} · ${esc(day(scan.live.date))}` : 'No commits'}</span></div>
      ${canSwitch && switcher.isOpen ? `<div class="pop"><div class="pop-title">Your projects</div>${rows}</div>` : ''}
      ${switcher.note ? `<div class="meta switch-note" role="status">${esc(switcher.note)}</div>` : ''}
    </div>`
}

// Said only when it matters: what is on the page was read a while ago.
const OLD_MS = 10 * 60_000
function age(scan) {
  const at = Date.parse(scan.scannedAt ?? '')
  if (!at || Date.now() - at < OLD_MS) return ''
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return ` · Last updated ${isToday ? 'at' : `${new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })},`} ${clock(at)}`
}

function strip(scan, stepNote, projects) {
  // A scan from before the stages shows no path until the next look at the project, rather than a wrong one.
  const stages = scan.stages ?? []
  const now = stages.findIndex(step => !step.isDone)
  const steps = stages
    .map((step, index) => {
      const state = step.isDone ? 'done' : index === now ? 'now' : ''
      return `<div class="step ${state}"><i>${step.isDone ? '<svg><use href="#i-check"/></svg>' : ''}</i>${esc(step.name)}</div>`
    })
    .join('')
  const saved = `${scan.versions ?? 0} commit${scan.versions === 1 ? '' : 's'}${scan.current?.uncommitted ? ` · ${scan.current.uncommitted} uncommitted file${scan.current.uncommitted === 1 ? '' : 's'}` : ''}`
  const offline = scan.lastSeen === undefined ? '' : scan.lastSeen ? ` · GitHub unavailable: showing data from ${clock(scan.lastSeen)}, ${new Date(scan.lastSeen).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ' · GitHub unavailable: pull requests and tasks unknown'
  // The Structure page shows the same path larger, so the small one rests there.
  const isOwnPath = page() === 'structure' && !isSheets()
  const note = !stages.length ? saved : now < 0 ? `All ${stages.length} stages complete` : `Stage ${now + 1} of ${stages.length} · ${esc(stepNote || stages[now].name)}`
  return `
    <div class="top">
      ${pill(scan, projects)}
      <div class="progress">${steps && !isOwnPath ? `<div class="steps">${steps}</div>` : ''}<div class="meta">${isOwnPath ? saved : note}${offline}<span data-age>${age(scan)}</span></div></div>
    </div>`
}

function tabs(counts) {
  const label = { now: 'Now', structure: 'Structure', git: 'Git', tests: 'Tests', review: 'Memory' }
  const mark = { now: 'bolt', structure: 'layers', git: 'branch', tests: 'flask', review: 'book' }
  return `<nav class="tabs">${PAGES.map(name => `<a href="#${name}">${icon(mark[name], 'tab-icon')}<b>${label[name]}</b>${counts[name] ? `<span>${counts[name]}</span>` : ''}</a>`).join('')}<i class="tab-line" aria-hidden="true"></i></nav>
    <a class="link side-about" href="#why">Why I built Vibe Team</a>`
}

// The line under the open tab slides to the next one, so it is moved, never drawn again.
const isSide = () => getComputedStyle(document.querySelector('.tabs') ?? document.body).flexDirection === 'column'
function markTab(isNew) {
  const line = document.querySelector('.tab-line')
  document.querySelectorAll('.tabs a').forEach(link => {
    // Why I built this is opened from Review, and has no tab of its own.
    const isOn = link.hash === `#${isSheets() ? shown : page() === 'why' ? 'review' : page()}`
    link.classList.toggle('on', isOn)
    if (isOn) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
    if (!isOn || !line) return
    if (isNew) line.style.transition = 'none'
    // A row across the top has a line under the open tab; a list down the left has the open row tinted.
    if (isSide()) {
      line.style.width = `${link.offsetWidth}px`
      line.style.height = `${link.offsetHeight}px`
      line.style.transform = `translateY(${link.offsetTop}px)`
    } else {
      line.style.width = `${link.offsetWidth}px`
      line.style.height = ''
      line.style.transform = `translateX(${link.offsetLeft}px)`
    }
    if (isNew) requestAnimationFrame(() => (line.style.transition = ''))
  })
}

// The Coordinator's answer to "Explain", shown right under the item it explains.
function explained(post) {
  if (post.explainPending) return `<div class="recommend explained">${icon('help')}<div><span>Explaining…</span></div></div>`
  if (!post.explanation) return ''
  return `<div class="recommend explained">${icon('help')}<div><b>Explained</b><span>${esc(post.explanation)}</span></div></div>`
}
// Explain rests while an answer is on its way, and stays open once there is one so she can ask again.
const explainOff = (post, isSent) => `${off(post.explainPending || (isSent && !post.explanation))}${post.explanation ? ' data-again="1"' : ''}`

// The Coordinator's own words from the chat: paragraphs, lists, tables, bold and links. Everything else stays text.
function plain(text) {
  const inline = part => esc(part)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => inline(cell.trim()))
  const out = []
  const lines = text.split('\n')
  for (let at = 0; at < lines.length; at++) {
    const take = test => { const found = []; while (at < lines.length && test.test(lines[at])) found.push(lines[at++]); at--; return found }
    const line = lines[at]
    if (/^\s*\|/.test(line)) {
      const [head, ...rows] = take(/^\s*\|/).filter(row => !/^[\s|:-]+$/.test(row))
      out.push(`<table><tr>${cells(head).map(cell => `<th>${cell}</th>`).join('')}</tr>${rows.map(row => `<tr>${cells(row).map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`)
    } else if (/^\s*[-*] /.test(line)) out.push(`<ul>${take(/^\s*[-*] /).map(one => `<li>${inline(one.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`)
    else if (/^\s*\d+\. /.test(line)) out.push(`<ol>${take(/^\s*\d+\. /).map(one => `<li>${inline(one.replace(/^\s*\d+\. /, ''))}</li>`).join('')}</ol>`)
    else if (line.trim()) out.push(`<p>${inline(line.replace(/^#+ /, ''))}</p>`)
  }
  return out.join('')
}

// The pull request a card made by the rules is about.
const prOf = post => { const found = /^rule-pr-(\d+)(-|$)/.exec(post.id); return found && lastState?.scan.prs.find(pr => pr.number === Number(found[1])) }

// The change itself, running, at the page the pictures show. Not while checks run or have failed: the preview may still be the version before.
function tryLink(pr) {
  if (!['passed', 'none'].includes(pr.checks) || !/^https:\/\//.test(pr.preview ?? '')) return ''
  const page = pr.proof?.page ?? '/'
  const address = page === '/' ? pr.preview : new URL(pr.preview).origin + page
  return `<a class="link go" href="${esc(address)}" target="_blank" rel="noopener">Open preview ↗</a>`
}

const proofOld = (proof, head) => (proof.commit === head ? '' : '<p class="old">These screenshots show an earlier commit. The pull request was updated after they were taken.</p>')
function proofPair(proof) {
  const side = (name, one) => {
    const where = one.address.replace(/^https?:\/\//, '')
    const src = one.file && `shots/${one.file.split('/').map(encodeURIComponent).join('/')}`
    return `<figure>${src ? `<a href="${esc(src)}" target="_blank" rel="noopener" title="Open full size"><img src="${esc(src)}" alt="${name} this change"></a>` : `<div class="no-shot">No screenshot: ${esc(one.why)}.</div>`}
      <figcaption><b>${name}</b>${where ? `<span class="meta">${esc(where)}</span>` : ''}</figcaption></figure>`
  }
  return `<div class="pair ${proof.size === 'phone' ? 'phone' : ''}">${side('Before', proof.before)}${side('After', proof.after)}</div>`
}

// Before and after, as the chat that built the change photographed them, so she can judge by looking.
function proofBlock(pr) {
  if (!pr) return ''
  const proof = pr.proof
  const tryIt = tryLink(pr)
  if (!proof) return `<p class="soft no-proof">No screenshots. The Checker reviews code only, so the result has not been checked visually.${tryIt && ` ${tryIt}`}</p>`
  const says = (title, lines) => `<div><dt>${title}</dt><dd>${lines.map(line => `<span>${esc(line)}</span>`).join('')}</dd></div>`
  const at = `${new Date(proof.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock(proof.at)}`
  return `
    <div class="proof">
      ${proofOld(proof, pr.head)}
      ${proofPair(proof)}
      <dl>${says('Tested', proof.tried)}${says('Not tested', proof.notChecked)}${tryIt && `<div><dt>Preview</dt><dd>${tryIt}</dd></div>`}</dl>
      <p class="meta">${proof.size === 'phone' ? 'Phone' : 'Desktop'} size${proof.page === '/' ? '' : ` · ${esc(proof.page)}`} · taken ${esc(at)} · reported by the chat that took them, not verified</p>
    </div>`
}

function decision(post) {
  const recommend = post.advice
    ? `<div class="recommend">${icon('star')}<div><b>${esc(post.advice)}</b>${post.reason ? `<span>${esc(post.reason)}</span>` : ''}</div></div>`
    : ''
  const done = sent.get(post.id)
  const isSent = sent.has(post.id)
  const look = index => (done === index ? 'picked' : index === 0 && !isSent ? 'main' : '')
  const choices = post.choices
    .map((choice, index) => `<button class="btn ${look(index)}"${off(isSent)} data-act="choice" data-post="${esc(post.id)}" data-choice="${index}" data-copy="${esc(choice.copy)}" data-log="${esc(post.advice)}" data-decision="Chose: ${esc(choice.label)}">${esc(choice.label)}</button>`)
    .join('')
  const tech = post.detail ? `<details class="tech" ${keep(`tech-${post.id}`)}><summary>${chev}Technical details</summary><p>${esc(post.detail)}</p></details>` : ''
  return `
    <div class="card">
      <div class="q">${esc(post.text)}</div>
      ${post.context ? `<div class="ctx">${esc(post.context)}</div>` : ''}
      ${post.full ? `<div class="full" data-full="${esc(`full-${post.id}`)}">${plain(post.full)}</div>` : ''}
      ${proofBlock(prOf(post))}
      ${recommend}
      <div class="choices">${choices}<button class="btn ghost"${explainOff(post, isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">${icon('help')}Explain</button></div>
      ${hint(post.id)}
      ${explained(post)}
      ${tech}
    </div>`
}

function tip(post) {
  const isSent = sent.has(post.id)
  return `
    <div class="tip by-${post.role}">
      <div class="badge">${icon(roleIcon[post.role])}</div>
      <div class="tip-body">
        <div class="role">${roleName[post.role]}</div>
        <div class="title">${esc(post.text)}</div>
        ${post.context ? `<div class="soft">${esc(post.context)}</div>` : ''}
        ${post.source ? `<div class="source">${icon('book')}${esc(post.source)}</div>` : ''}
        <div class="acts">
          ${post.doIt ? `<button class="link go"${off(isSent)} data-act="do" data-post="${esc(post.id)}" data-copy="${esc(post.doIt)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Do it">Do it</button>` : ''}
          <button class="link"${off(isSent)} data-act="skip" data-post="${esc(post.id)}" data-skip="${esc(post.id)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Not now">Not now</button>
          <button class="link"${explainOff(post, isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">Explain</button>
        </div>
        ${hint(post.id)}
        ${explained(post)}
      </div>
    </div>`
}

// What to settle in this stage. A filled mark is read from the project; an empty ring is hers to answer.
function gateBlock(gate) {
  if (!gate?.items?.length) return ''
  const marks = gate.items.map(item => `<li class="${item.isDone ? 'ok' : ''}">${icon(item.isDone ? 'check' : 'ring')}<span>${esc(item.text)}</span></li>`).join('')
  const title = ['Online', 'Shared'].includes(gate.stage) ? 'Before many people use it' : `To finish ${esc(gate.stage)}`
  return `<section class="gate"><h2>${title}</h2><ul class="marks">${marks}</ul></section>`
}

// The live site as a visitor sees it now.
function shotBlock(shot, live) {
  if (!shot?.file || !/^https:\/\//.test(shot.url)) return ''
  const isOld = shot.sha !== live.sha
  return `<a class="shot" href="${esc(shot.url)}" target="_blank" rel="noopener"><img src="shots/${encodeURIComponent(shot.file)}?${encodeURIComponent(shot.sha)}" alt="The live site">
    <span><b>${esc(shot.url.replace(/^https:\/\//, '').replace(/\/$/, ''))}</b><span class="meta">${isOld ? 'Taken before the latest change' : `Live since ${esc(day(live.date))}`}</span></span></a>`
}

// Two tasks clash when one changes a file or folder the other changes too.
const isSame = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)
const clashes = (one, other) => (one.touches ?? []).some(a => (other.touches ?? []).some(b => isSame(a, b)))

// Sorts the open tasks: what is being done, what can start beside it, what needs her, what must wait and for which task.
// A step of the chat's list that begins with "Task 3:" belongs to task 3.
function sortTasks(tasks, plan, isInGoal = () => false) {
  const steps = new Map()
  const loose = []
  for (const step of plan) {
    // The steps of a part of a goal stand with that part.
    if (isInGoal(step)) continue
    const found = /^Task #?(\d+):\s*(.+)$/.exec(step.text)
    const task = found && tasks.find(one => one.number === Number(found[1]))
    if (task) steps.set(task.number, [...(steps.get(task.number) ?? []), { ...step, text: found[2][0].toUpperCase() + found[2].slice(1) }])
    else loose.push(step)
  }
  const isOn = task => (steps.get(task.number) ?? []).some(step => step.status !== 'completed')
  const open = tasks.filter(task => !task.isDone)
  const groups = { working: open.filter(isOn), ready: [], you: [], later: [], done: tasks.filter(task => task.isDone) }
  for (const task of open.filter(one => !isOn(one))) {
    const before = open.find(one => (task.after ?? []).includes(one.number))
    const busy = [...groups.working, ...groups.ready].find(one => clashes(one, task))
    if (task.needsYou) groups.you.push({ ...task, why: '' })
    else if (before) groups.later.push({ ...task, why: `After task ${before.number}.` })
    else if (busy) groups.later.push({ ...task, why: `After task ${busy.number}: both change the same files.` })
    else if (!(task.touches ?? []).length && groups.working.length + groups.ready.length > 0) groups.later.push({ ...task, why: 'On its own: nobody has said yet which files it changes.' })
    else groups.ready.push({ ...task, why: '' })
  }
  return { groups, steps, loose }
}

function startButton(scan, task, isMain) {
  const id = `task-${task.number}`
  const copy = `In ${scan.path}: start task #${task.number}, "${task.title}".${task.doneWhen ? ` It is done when: ${task.doneWhen}` : ''} When it is done, close it on GitHub.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(sent.has(id))} data-act="task" data-post="${id}" data-copy="${esc(copy)}">${sent.has(id) ? 'Sent' : 'Start'}</button>`
}
// Starts one named improvement of a part, or puts the site online. The chat explains first and waits for her yes.
function partButton(scan, key, name, isMain) {
  const copy = `In ${scan.path}: I want to do this next: "${name}". Tell me in plain words what you would do. Start when I say yes.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(sent.has(key))} data-act="part" data-post="${key}" data-copy="${esc(copy)}">${sent.has(key) ? 'Sent' : 'Start'}</button>`
}
// The circle in front of a thing says how far it is, with the same signs as the stages at the top.
const signs = { open: 'Not started', now: 'Being done', you: 'Waits for you', built: 'Built, not merged yet', done: 'Done', idea: 'Not agreed yet' }
const sign = (look, isLive) => `<i class="sign ${look}${isLive ? ' lit' : ''}" role="img" aria-label="${signs[look]}">${look === 'done' ? icon('check') : ''}</i>`
const taskRow = (name, note, end, mark = '') => `<li class="task">${mark}<div class="what"><b>${esc(name)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}</div>${end}</li>`
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`

// Everything that waits for her, in one place: decisions, results from the night, tasks only she can do, suggestions.
function yourTurn(scan, decisions, notes, night, tasks, turns) {
  const rows = [
    ...night.map(one => taskRow(one.title, one.note, nightEnd(one)) + versionRows(scan, one)),
    ...tasks.map(task => taskRow(task.title, task.doneWhen && `Done when: ${task.doneWhen}`, startButton(scan, task, false))),
    ...turns.map(({ goal, part, number }, index) => {
      const last = goal.parts.filter(one => one.status === 'done').at(-1)
      return taskRow(part.name, `${part.status === 'doing' ? `Started, and nobody is on it now. ${part.note ? `${part.note.replace(/\.$/, '')}. ` : ''}It is part of` : `${last ? `${shortName(last)} is done. ` : ''}This is next in`} “${goal.title}”.`, goalButton(scan, goal, number, index === 0 && !decisions.length))
    }),
  ]
  const isQuiet = !decisions.length && !rows.length && !notes.length
  return `
    <section class="yours"><h2>Needs you</h2>
      ${decisions.map(decision).join('')}
      ${rows.length ? `<ol class="rows">${rows.join('')}</ol>` : ''}
      ${notes.map(tip).join('')}
      ${isQuiet ? '<p class="empty">Nothing right now.</p>' : ''}
    </section>`
}

// Is the chat at work on this right now? A part or task can be started while nobody is on it.
const isBusyNow = state => hasChat !== false && state.isWorking === true
// Every open chat's own work. A page from before there were several is one chat.
const chatsOf = state => state.chats ?? [{ isWorking: state.isWorking === true, plan: state.plan ?? [] }]
// Is a chat at work right now on a step like this?
const isOnStep = (state, isIt) => hasChat !== false && chatsOf(state).some(chat => chat.isWorking && chat.plan.some(isIt))
const aside = word => `<span class="soft aside">${word}</span>`
const mark = (word, look) => `<span class="state ${look}">${word}</span>`

// What is being done outside a big goal, one row each: what it is, and who does it. A goal says so in its own row.
function doingRows(state, work) {
  const { groups, steps, loose } = work.sorted
  const isGone = hasChat === false
  const who = isBusy => isBusy ? mark('Main agent · working', 'working') : isGone ? mark('stopped', 'waiting') : mark('started', 'found')
  const row = (title, note, end, inside, key, isBusy = !isGone) => (inside ? foldRow(title, note, end, inside, key, sign('now', isBusy)) : taskRow(title, note, end, sign('now', isBusy)))
  const doingIt = { Checker: 'Being reviewed.', Tester: 'Being tried out.', Consultant: 'Getting advice.', Builder: 'Being built.' }
  // One row for each chat: its own list, at its own step.
  const lists = chatsOf(state).flatMap((chat, index) => {
    const own = loose.filter(step => chat.plan.includes(step))
    const left = own.filter(step => step.status !== 'completed')
    const now = left.find(step => step.status === 'in_progress') ?? left[0]
    const isBusy = !isGone && chat.isWorking
    return now ? [row(now.text, own.length > 1 ? `Step ${own.indexOf(now) + 1} of ${own.length}` : '', who(isBusy), own.length > 1 ? stepList(own, isGone) : '', `loose-steps${index || ''}`, isBusy)] : []
  })
  return [
    ...groups.working.map(task => {
      const own = steps.get(task.number) ?? []
      const isBusy = isOnStep(state, step => step.status !== 'completed' && Number(/^Task #?(\d+):/.exec(step.text)?.[1]) === task.number)
      return row(task.title, own.find(step => step.status === 'in_progress')?.text ?? '', who(isBusy), own.length ? stepList(own, isGone) : '', `task-${task.number}`, isBusy)
    }),
    ...lists,
    ...state.helpers.filter(helper => !helper.isDone).map(helper => {
      const label = roleOf(helper)
      const what = helper.name.replace(new RegExp(`^(${label}|helper)\\s*:?\\s*`, 'i'), '')
      return row(what[0] ? what[0].toUpperCase() + what.slice(1) : helper.name, doingIt[label], mark(`${label} · working`, 'working'), helper.prompt && `<pre class="told">${esc(helper.prompt)}</pre>`, `helper-${helper.id ?? helper.name}`)
    }),
    ...work.night.away.map(one => taskRow(one.title, '', mark('Cloud · working', 'working'), sign('now', true))),
    ...(state.queued ?? []).map(text => taskRow(text, 'You asked for this.', aside('next'), sign('open'))),
  ]
}

// What an online site still needs before many people use it, the most important first.
// Something already written in an open pull request is in the list as that change, not a second time.
function improvements(state) {
  const { scan } = state
  // A folder of writing that holds a few scripts needs no tests.
  if (isSite(scan) ? !isOnline(scan) : scan.structure?.isWriting) return []
  const order = isSite(scan) ? ['safety', 'checks', 'watching', 'screens'] : ['screens', 'checks', 'hosting']
  const rank = id => (order.includes(id) ? order.indexOf(id) : order.length)
  const isWritten = fact => scan.prs.some(pr => pr.number === Number(/waiting in pull request #(\d+)/.exec(fact.note)?.[1]))
  return (scan.structure?.parts ?? []).filter(one => one.facts && standOf(scan, one) !== 'own').sort((one, other) => rank(one.id) - rank(other.id))
    .flatMap(one => one.facts.map((fact, index) => ({ fact, key: `part-${one.id}:${index}` })).filter(({ fact }) => fact.is === false && TODO[fact.text] && !isWritten(fact))
      .map(({ fact, key }, index) => ({ key, name: TODO[fact.text], why: index === 0 ? one.why ?? WHY[one.id] ?? '' : '' })))
}

// All open work, sorted once. The Now page lists it; the Structure page names only the first thing, so both always agree.
const ONLINE = 'Put it online with Vercel'
function openWork(state, posts) {
  const { scan } = state
  const goals = openGoals(state)
  const partsNow = goals.flatMap(goal => goal.parts.filter(part => part.status === 'doing'))
  const sorted = sortTasks(scan.tasks ?? [], chatsOf(state).flatMap(chat => chat.plan), inGoal(state))
  const { groups } = sorted
  const decisions = posts.filter(post => post.kind === 'decision' && !post.answered)
  const turns = goalTurns(state, decisions)
  const notes = posts.filter(post => post.kind === 'note' && !post.answered)
  const rows = Array.isArray(overnight[scan.project]) ? overnight[scan.project] : []
  const isBack = one => one.status === 'ready' || one.status === 'stuck'
  const night = { back: rows.filter(isBack), away: rows.filter(one => !isBack(one)) }
  const isStuck = pr => pr.hasConflict || pr.checks === 'failed'
  // What already stands under "Needs you" is not listed again. First what can move now, then what is stuck, then drafts.
  const prs = scan.prs.filter(pr => ![...decisions, ...notes].some(post => new RegExp(`^rule-pr-${pr.number}(\\D|$)`).test(post.id)))
    .sort((one, other) => one.isDraft - other.isDraft || isStuck(one) - isStuck(other) || one.mergesSince - other.mergesSince)
  // A website nobody else can open yet: the consultant suggests Vercel, and the chat starts on her yes.
  const wantsVercel = scan.where === 'live' && openFact(scan) === false
  const better = improvements(state)
  const named = (list, name) => list.map(one => ({ name: name(one) }))
  const next = [
    ...named(decisions, post => post.text), ...named(night.back, one => one.title), ...named(groups.you, task => task.title), ...named(turns, one => one.part.name), ...named(notes.filter(post => post.doIt), post => post.text),
    ...named((scan.gate?.items ?? []).filter(item => scan.stages?.length && scan.gate.stage === 'Plan' && item.isDone === false), item => item.text),
    ...named([...groups.working, ...partsNow.map(part => ({ title: part.name }))], task => task.title).map(one => ({ ...one, isDoing: hasChat !== false })),
    ...named(prs.filter(pr => !pr.isDraft), pr => headline(pr.title)), ...named([...groups.ready, ...groups.later], task => task.title),
    ...named(prs.filter(pr => pr.isDraft), pr => headline(pr.title)), ...(wantsVercel ? [{ name: ONLINE }] : []), ...named(better, one => one.name),
  ][0] ?? null
  return { sorted, decisions, notes, night, prs, wantsVercel, better, next, goals, turns }
}

// Big goals: each is one job with its parts inside. A part holds its steps and the pull requests made for it.
const isOpenGoal = goal => !goal.parts.length || goal.parts.some(part => part.status !== 'done')
const openGoals = state => (state.goals ?? []).filter(isOpenGoal)
// Does this step of the chat's list stand inside a goal on the page? One that does not is shown on its own, so no work is hidden.
const inGoal = state => step => {
  const number = Number(/^Part #?(\d+):/i.exec(step.text)?.[1])
  const goal = step.goal && openGoals(state).find(one => one.isAgreed && `${state.scan.project}:${one.id}` === step.goal)
  return Boolean(goal) && ['next', 'doing'].includes(goal.parts[number - 1]?.status)
}
const openBefore = (goal, part) => (part.after ?? []).map(number => goal.parts[number - 1]).filter(one => one && one.status !== 'done')
const canStartPart = (goal, part) => goal.isAgreed && part.status === 'next' && !openBefore(goal, part).length
const isPartLive = (state, goal, part) => part.status === 'doing' && isOnStep(state, step => step.status === 'in_progress' && step.goal === `${state.scan.project}:${goal.id}` && Number(/^Part #?(\d+):/i.exec(step.text)?.[1]) === goal.parts.indexOf(part) + 1)
const shortName = part => part.name.split(/[:：]/)[0]
const stepList = (steps, isGone) => {
  const words = { completed: ['done', 'done'], in_progress: isGone ? ['stopped', 'waiting'] : ['now', 'working'], pending: ['next', 'waiting'] }
  return `<ol class="steps-of">${steps.map(step => `<li class="${step.status}"><span>${esc(step.text)}</span><span class="state ${words[step.status][1]}">${words[step.status][0]}</span></li>`).join('')}</ol>`
}
// Part 0 starts an idea that has no parts yet: the chat says it back first.
function goalButton(scan, goal, number, isMain) {
  const id = `goal-${goal.id}:${number}`
  const isLeft = goal.parts[number - 1]?.status === 'doing'
  const copy = number
    ? `In ${scan.path}: ${isLeft ? 'go on with' : 'start'} part ${number}, "${goal.parts[number - 1].name}", of "${goal.title}". ${isLeft ? 'It was started and left: first look at what is there. ' : ''}${goal.isAgreed ? '' : 'This is my yes to it. '}Take it up with mcp__vibe-team__goal (goal "${goal.id}", ${goal.isAgreed ? '' : 'agreed true, '}part ${number} "doing"). Begin each of its steps in your own task list with "Part ${number}: ". When it is done, go on with the next part by yourself.`
    : `In ${scan.path}: I want to do this idea: "${goal.title}". Say it back in one or two sentences with the parts you would do it in. Start when I say yes.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(sent.has(id))} data-act="part" data-post="${id}" data-copy="${esc(copy)}">${sent.has(id) ? 'Sent' : isLeft ? 'Go on' : 'Start'}</button>`
}
// Is a cloud agent on this, under the same name? Then it gets no button: one press would start the work twice.
const isAway = (state, title) => (Array.isArray(overnight[state.scan.project]) ? overnight[state.scan.project] : []).some(one => one.title === title && one.status !== 'ready' && one.status !== 'stuck')
// Nobody is on a goal: the part that was started and left, else the next one, waits for her and stands under "Needs you".
// Not while a helper works, and not when the part only waits for a merge that stands there already.
function goalTurns(state, decisions) {
  if (hasChat !== false && (state.isWorking || state.helpers.some(helper => !helper.isDone))) return []
  return openGoals(state).filter(goal => goal.isAgreed).flatMap(goal => {
    const part = goal.parts.find(one => one.status === 'doing') ?? goal.parts.find(one => canStartPart(goal, one))
    if (!part || isAway(state, part.name) || isAway(state, goal.title) || (part.prs ?? []).some(number => decisions.some(post => new RegExp(`^rule-pr-${number}(\\D|$)`).test(post.id)))) return []
    return [{ goal, part, number: goal.parts.indexOf(part) + 1 }]
  })
}

const foldRow = (title, note, end, inside, key, lead = '') => `<li><details ${keep(key)}><summary class="task">${lead}<span class="what"><b>${esc(title)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}</span>${end}${chev}</summary><div class="inside">${inside}</div></details></li>`

function goalRows(state, goal, turns, prRow) {
  const { scan } = state
  const parts = goal.parts.map((part, index) => {
    const before = openBefore(goal, part)
    const isTurn = turns.some(one => one.part === part)
    const lead = sign(part.status === 'done' ? 'done' : isTurn ? 'you' : part.status === 'doing' ? 'now' : 'open', isPartLive(state, goal, part))
    const end = part.status === 'done' ? aside('done') : isTurn ? mark('waits for you', 'needs') : part.status === 'doing' ? (isPartLive(state, goal, part) ? mark('Main agent · working', 'working') : mark('started', 'found')) : before.length ? aside('in line') : isAway(state, part.name) || isAway(state, goal.title) ? aside('in the cloud') : goalButton(scan, goal, index + 1, false)
    const note = part.status === 'done' ? '' : [part.note, before.length && part.status === 'next' ? `After ${before.map(shortName).join(' and ')}.` : ''].filter(Boolean).join(' ')
    const made = part.status === 'done' ? [] : scan.prs.filter(pr => (part.prs ?? []).includes(pr.number))
    const inside = (part.status === 'doing' && part.steps?.length ? stepList(part.steps, hasChat === false) : '') + (made.length ? `<ol class="rows">${made.map(prRow).join('')}</ol>` : '')
    return inside ? foldRow(part.name, note, end, inside, `part-${goal.id}-${index + 1}`, lead) : taskRow(part.name, note, end, lead)
  })
  const done = goal.parts.filter(part => part.status === 'done').length
  // Closed, the goal is one row like any other task, and still says where it is.
  const now = goal.parts.find(part => part.status === 'doing')
  const turn = turns.find(one => one.goal === goal)?.part
  const open = scan.prs.filter(pr => goal.parts.some(part => part.status !== 'done' && (part.prs ?? []).includes(pr.number))).length
  const where = [now ? `Now: ${now.name}` : turn ? `Next: ${turn.name}` : '', open ? `${count(open, 'change')} built, not merged yet` : ''].filter(Boolean).join(' · ')
  const who = turn ? mark('waits for you', 'needs') : now ? (isPartLive(state, goal, now) ? mark('Main agent · working', 'working') : mark('started', 'found')) : ''
  return foldRow(goal.title, where, `<span class="bar" aria-hidden="true">${goal.parts.map(part => `<i class="${part.status}"></i>`).join('')}</span><span class="soft aside">${done} of ${goal.parts.length} done</span>${who}`, `<ol class="rows list">${parts.join('')}</ol>`, `goal-${goal.id}`, sign(turn ? 'you' : now ? 'now' : 'open', now && isPartLive(state, goal, now)))
}

// The whole picture: everything that is not finished, each thing once, with who is on it. What waits for her is in it too,
// in one short line: its button is above, under "Needs you".
function pictureBlock(state, work, canStart) {
  const { scan } = state
  const { wantsVercel, better, turns, sorted: { groups } } = work
  const agreed = work.goals.filter(goal => goal.isAgreed)
  const ideas = work.goals.filter(goal => !goal.isAgreed)
  // A change made for a part stands with that part, not a second time in the list.
  const own = new Set(agreed.flatMap(goal => goal.parts.filter(part => part.status !== 'done').flatMap(part => part.prs ?? [])))
  const prs = work.prs.filter(pr => !own.has(pr.number))
  const doing = doingRows(state, work)
  const waiting = [...work.decisions.map(post => [post.text, 'Answer it above.']), ...work.night.back.map(one => [one.title, 'Look at it above.']), ...groups.you.map(task => [task.title, 'Only you can do this.']), ...work.notes.map(post => [post.text, 'Read it above.'])]
  // The same test as the merge rules: a verdict counts only with the run that gave it.
  const isSafe = pr => Boolean(state.verdicts?.[pr.number]?.agent) && state.verdicts?.[pr.number]?.result === 'safe' && state.verdicts[pr.number].head === pr.head
  const why = pr => (pr.hasConflict ? 'It cannot be merged yet: it changes the same lines as newer work.' : pr.checks === 'failed' ? 'It cannot be merged yet: its automatic checks failed.' : pr.isDraft ? 'Still a draft.' : pr.checks === 'running' ? 'Its automatic checks are running.' : isSafe(pr) ? 'Checked and safe. You can have it merged.' : 'Ready to be checked.')
  const link = pr => (/^https:\/\/github\.com\//.test(pr.url ?? '') ? `<a class="link" href="${esc(pr.url)}" target="_blank" rel="noopener">Open ↗</a>` : '')
  const prRow = pr => taskRow(headline(pr.title), [pr.about, why(pr)].filter(Boolean).join(' '), aside('built, not merged') + link(pr), sign('built'))
  const isNear = (scan.tasks ?? []).length > 0 && groups.working.length + groups.ready.length + groups.later.length + groups.you.length <= 1
  const vercel = wantsVercel ? [taskRow(ONLINE, isNear ? 'It is nearly done. You get a link to share.' : 'Worth doing early, so you see every change on a real page.', aside('suggested') + partButton(scan, 'part-hosting', ONLINE, false), sign('idea'))] : []
  // Three at a time keeps it calm; the rest is one click away.
  const suggested = aside('suggested')
  const betterRows = better.map((one, index) => taskRow(one.name, one.why, suggested + partButton(scan, one.key, one.name, index === 0 && canStart && work.next?.name === one.name), sign('idea')))
  const more = betterRows.length > 3 ? `<details class="more" ${keep('improvements')}><summary>${chev}${betterRows.length - 3} more</summary><ol class="rows list">${betterRows.slice(3).join('')}</ol></details>` : ''
  // One list. Each row says at its end how it stands, so no group needs a title.
  const rows = [
    ...agreed.map(goal => goalRows(state, goal, turns, prRow)),
    ...doing,
    ...waiting.map(([name, note]) => taskRow(name, note, mark('waits for you', 'needs'), sign('you'))),
    ...prs.map(prRow),
    ...groups.ready.map((task, index) => taskRow(task.title, task.doneWhen && `Done when: ${task.doneWhen}`, startButton(scan, task, index === 0 && canStart), sign('open'))),
    ...groups.later.map(task => taskRow(task.title, task.why, aside('in line'), sign('open'))),
    ...ideas.map(goal => taskRow(goal.title, goal.parts.map(part => part.name).join(' · '), aside('idea') + goalButton(scan, goal, goal.parts.length ? 1 : 0, false), sign('idea'))),
    ...vercel,
  ]
  const total = rows.length + better.length
  const asked = waiting.length + turns.length
  const cloud = work.night.away.length
  const running = doing.length - (state.queued ?? []).length - cloud + agreed.filter(goal => goal.parts.some(part => part.status === 'doing') && !turns.some(one => one.goal === goal)).length
  const tips = better.length + vercel.length
  const said = [asked && `${asked} ${asked === 1 ? 'waits' : 'wait'} for you`, ...(hasChat === false ? [running && `${running} stopped`, cloud && `${cloud} being done`] : [running + cloud > 0 && `${running + cloud} being done`]), groups.ready.length > 1 && `${groups.ready.length} can start at the same time`, tips && (better.length && isSite(scan) ? `${tips} to make it ready for many people` : `${tips} suggested`)].filter(Boolean).join(', ')
  return `
    <section class="who-does"><h2>The whole picture</h2>
      <p class="soft sum">${total ? `${count(total, 'thing')} not finished${said ? ` · ${said}` : ''}` : (scan.tasks ?? []).length ? 'Nothing is left. Everything on the list is done.' : 'Nothing is open, and there is no task list yet.'}${isBusyNow(state) && !running && !cloud ? ' The main agent is answering you.' : ''}</p>
      ${hasChat === false ? '<p class="soft">No chat is connected. Open one and say “vibe coding, open the panel”.</p>' : ''}
      ${total ? `<ol class="rows list">${rows.join('')}${betterRows.slice(0, 3).join('')}</ol>` : ''}${more}
    </section>`
}

// The project's own record of what was decided and why. Nothing is said about it in a scan from before it was read.
function decisionLog(log) {
  if (log === undefined) return []
  if (log === null) return ['<p class="soft">No decision log. The first decision that changes direction creates it.</p>']
  const many = log.count > 0 ? ` (${log.count})` : ''
  if (!/^https:\/\/github\.com\//.test(log.url)) return [`<p class="soft">Full decision log${many}: ${esc(log.path)}, only on this Mac.</p>`]
  return [`<p class="log-link"><a class="link go" href="${esc(log.url)}" target="_blank" rel="noopener">Open the full decision log${many} ↗</a></p>`]
}

// What was learned when a big goal ended, from her own record of trying it. The chat writes it on her yes; the page only shows it.
let lessons = {}
const LESSON_SAID = [['record', 'What you tested'], ['worked', 'What worked'], ['wrong', 'What went wrong'], ['change', 'What to change']]
const lessonsOf = project => (Array.isArray(lessons[project]) ? lessons[project] : []).filter(one => one && typeof one.goal === 'string')
async function loadLessons() {
  try {
    const reply = await fetch('lessons.json')
    const found = (reply.ok && await reply.json()) || {}
    if (JSON.stringify(found) === JSON.stringify(lessons) || isHeld()) return
    lessons = found
    if (lastState) draw(lastState)
  } catch {
    // Being written right now: the next look finds it.
  }
}

// Memory: what this project chose and why, what it learned, and what it finished, newest first, so a week away
// costs one look. Each entry opens to its reasons and can be handed to a new chat.
const memory = { kind: 'all', words: '', typed: '' }
const MEMORY_KINDS = [['all', 'All'], ['decision', 'Decisions'], ['lesson', 'Lessons'], ['done', 'Completed']]
const KIND_WORD = { decision: 'Decision', lesson: 'Lesson', done: 'Completed' }
const KIND_ICON = { decision: 'branch', lesson: 'bulb', done: 'done' }
const UNDATED = 'Date not recorded'

function dayLabel(date) {
  if (!date) return UNDATED
  const at = new Date(`${date}T12:00:00`)
  const days = Math.round((new Date(new Date().toDateString()) - new Date(at.toDateString())) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}

function memoryEntries(state, posts) {
  const { scan } = state
  const name = scan.project
  const facts = rows => rows.filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')
  const entries = []
  for (const one of scan.decisions?.entries ?? []) {
    entries.push({ kind: 'decision', date: one.date, title: one.what, body: facts([['Reason', one.why && one.why !== 'reason not given' ? one.why : 'Not recorded'], ['Rejected', one.not]]),
      copy: `Context from ${name}'s memory: on ${one.date} we decided "${one.what}". Reason: ${one.why && one.why !== 'reason not given' ? one.why : 'not recorded'}.${one.not ? ` Rejected: ${one.not}.` : ''} Keep to it unless I say otherwise.` })
  }
  for (const post of posts.filter(one => one.kind === 'decision' && one.answered)) {
    entries.push({ kind: 'decision', date: '', title: post.answered, ask: post.text,
      body: facts([['Question', post.text], ['Context', post.context], ['Recommendation', [post.advice, post.reason].filter(Boolean).join(': ')]]),
      copy: `Context from ${name}'s memory: to "${post.text}" I answered "${post.answered}".${post.context ? ` ${post.context}` : ''} Keep to it unless I say otherwise.` })
  }
  for (const one of lessonsOf(name)) {
    const said = LESSON_SAID.filter(([key]) => one[key]).map(([key, label]) => `${label}: ${one[key]}`).join('. ')
    entries.push({ kind: 'lesson', date: String(one.at ?? '').slice(0, 10), title: one.goal, body: facts(LESSON_SAID.map(([key, label]) => [label, one[key]])),
      copy: `Context from ${name}'s memory, a lesson from "${one.goal}". ${said}. Keep it in mind.`,
      rule: one.change ? `In ${scan.path}: make this lesson permanent, so the mistake does not happen again: "${one.change}". Tell me whether it should be a line in the project's rules or an automatic check, then do it when I say yes.` : '' })
  }
  for (const goal of (state.goals ?? []).filter(goal => !isOpenGoal(goal))) {
    entries.push({ kind: 'done', date: '', title: goal.title, body: facts([['Parts', goal.parts.map(part => part.name).join(', ')]]),
      copy: `Context from ${name}'s memory: the goal "${goal.title}" is finished (${goal.parts.map(part => part.name).join(', ')}). Build on it rather than doing it again.` })
  }
  for (const task of (scan.tasks ?? []).filter(task => task.isDone)) {
    entries.push({ kind: 'done', date: task.doneOn ?? '', title: task.title, body: facts([['Done when', task.doneWhen], ['Task', `#${task.number} on GitHub`]]),
      copy: `Context from ${name}'s memory: task #${task.number} "${task.title}" is finished.${task.doneWhen ? ` It was done when: ${task.doneWhen}` : ''} Build on it rather than doing it again.` })
  }
  // Newest first; what has no date comes last, and says so.
  return entries.sort((one, other) => (other.date || '0').localeCompare(one.date || '0'))
}

const isShown = entry => (memory.kind === 'all' || memory.kind === entry.kind) && (!memory.words || entry.find.includes(memory.words))

function memoryBlock(state, posts) {
  const { scan } = state
  const entries = memoryEntries(state, posts).map((entry, index) => ({ ...entry, key: `mem-${entry.kind}-${index}-${entry.title.slice(0, 40)}`,
    find: `${entry.title} ${entry.ask ?? ''} ${entry.body.replace(/<[^>]+>/g, ' ')}`.toLowerCase() }))
  const count = kind => entries.filter(entry => kind === 'all' || entry.kind === kind).length
  const filters = MEMORY_KINDS.map(([kind, label]) => `<button class="mem-filter${memory.kind === kind ? ' on' : ''}" data-mem-kind="${kind}" aria-pressed="${memory.kind === kind}">${label}<span>${count(kind)}</span></button>`).join('')
  const row = entry => `
    <details class="mem-row" data-mem="${entry.kind}" data-find="${esc(entry.find)}" ${keep(entry.key)}${isShown(entry) ? '' : ' hidden'}>
      <summary><i class="mem-mark ${entry.kind}">${icon(KIND_ICON[entry.kind])}</i><span class="mem-title"><b>${esc(entry.title)}</b>${entry.ask ? `<span class="soft">${esc(entry.ask)}</span>` : ''}</span><span class="mem-kind">${KIND_WORD[entry.kind]}</span>${chev}</summary>
      <div class="mem-body">
        ${entry.body ? `<dl>${entry.body}</dl>` : ''}
        <div class="mem-acts"><button class="btn small mem-copy" data-mem-copy="${esc(entry.copy)}">${icon('copy')}Copy for Claude</button>${entry.rule ? `<button class="btn small ghost" data-mem-copy="${esc(entry.rule)}">${icon('shield')}Copy request for a rule or check</button>` : ''}</div>
      </div>
    </details>`
  const days = []
  for (const entry of entries) {
    const label = dayLabel(entry.date)
    if (days.at(-1)?.label !== label) days.push({ label, rows: [] })
    days.at(-1).rows.push(entry)
  }
  const list = days.map(day => `<div class="mem-day"${day.rows.some(isShown) ? '' : ' hidden'}><h3>${esc(day.label)}</h3>${day.rows.map(row).join('')}</div>`).join('')
  const none = entries.length ? `<p class="empty mem-none"${entries.some(isShown) ? ' hidden' : ''}>No matching entries.</p>` : '<p class="empty">No entries yet. Decisions, lessons and completed tasks appear here.</p>'
  return `<section class="memory">
    <div class="mem-head"><h2>Project memory</h2><label class="mem-search">${icon('search')}<input type="search" data-mem-search placeholder="Search memory" value="${esc(memory.typed)}" aria-label="Search memory"></label></div>
    ${entries.length ? `<div class="mem-filters" role="group" aria-label="Show">${filters}</div>` : ''}
    <div class="mem-list">${list}</div>${none}
    ${decisionLog(scan.decisions).join('')}
    <p class="about"><a class="link" href="#why">Why I built Vibe Team</a></p>
  </section>`
}

// Some browsers, the one inside the Claude app among them, refuse the clipboard to a page: then the older way is tried.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text })
    box.style.cssText = 'position:fixed;top:0;opacity:0'
    const back = document.activeElement
    document.body.append(box)
    box.select()
    const isCopied = document.execCommand('copy')
    box.remove()
    back?.focus?.({ preventScroll: true })
    return isCopied
  }
}

// Filtering and searching act on what is drawn, so typing never redraws the page under her.
function applyMemory() {
  document.querySelectorAll('.mem-filter').forEach(one => {
    const isOn = one.dataset.memKind === memory.kind
    one.classList.toggle('on', isOn)
    one.setAttribute('aria-pressed', isOn)
  })
  const fits = row => (memory.kind === 'all' || row.dataset.mem === memory.kind) && (!memory.words || row.dataset.find.includes(memory.words))
  document.querySelectorAll('.mem-row').forEach(row => (row.hidden = !fits(row)))
  document.querySelectorAll('.mem-day').forEach(day => (day.hidden = !day.querySelector('.mem-row:not([hidden])')))
  const none = document.querySelector('.mem-none')
  if (none) none.hidden = Boolean(document.querySelector('.mem-row:not([hidden])'))
}
document.addEventListener('input', event => {
  if (!event.target.matches?.('[data-mem-search]')) return
  memory.typed = event.target.value
  memory.words = event.target.value.trim().toLowerCase()
  applyMemory()
})
document.addEventListener('click', async event => {
  const filter = event.target.closest?.('[data-mem-kind]')
  if (filter) {
    event.stopPropagation()
    memory.kind = filter.dataset.memKind
    return applyMemory()
  }
  const button = event.target.closest?.('[data-mem-copy]')
  if (!button) return
  event.stopPropagation()
  if (button.dataset.isBusy) return
  button.dataset.isBusy = '1'
  const isCopied = await copyText(button.dataset.memCopy)
  const was = button.innerHTML
  button.textContent = isCopied ? 'Copied. Paste it into a chat' : 'Couldn’t copy'
  button.classList.toggle('done-copy', isCopied)
  setTimeout(() => {
    button.innerHTML = was
    button.classList.remove('done-copy')
    delete button.dataset.isBusy
  }, 1800)
}, true)

function nowPage(state, posts) {
  const { scan } = state
  const work = openWork(state, posts)
  const { sorted, decisions, notes, night } = work
  return yourTurn(scan, decisions, notes, night.back, sorted.groups.you, work.turns) + pictureBlock(state, work, decisions.length === 0 && work.turns.length === 0 && !state.isWorking) + (scan.stages?.length ? gateBlock(scan.gate) : '')
}

// Each kind of helper has its own colour and mark, while it works and after.
function roleOf(helper) {
  const kind = `${helper.type} ${helper.name}`.toLowerCase()
  if (/consult|advis/.test(kind)) return 'Consultant'
  if (/tester|re-test/.test(kind)) return 'Tester'
  if (/review|checker/.test(kind)) return 'Checker'
  return 'Builder'
}

// Only what is about the project as a whole. A chat from before 20 December still sends a row for each pull request ("#12 has
// a conflict"); that is said on its branch card.
function checksBlock(checks) {
  const marks = { ok: 'check', bad: 'cross' }
  const whole = checks.filter(check => !/^#\d+ /.test(check.text))
  return whole.length ? `<h2 class="sub">Project checks</h2><div class="checks narrow">${whole.map(check => `<div class="check ${check.tone}">${icon(marks[check.tone])}${esc(check.text)}</div>`).join('')}</div>` : ''
}

// The Git part: what changed, what may be merged, and whether it can be undone. Main runs along the bottom, each version of it a
// point; open changes rise from the point they started at. A click on a change or a point opens its card.
let picked = null
let drawnLines = ''
// The drawing shows what belongs to the picked change; this shows all of it.
let isAllShown = false
// The other change a pull request is compared with, by number.
const against = new Map()

// The same test the merge guard uses, read from the same file. Until it is here, nothing is called ready.
let mergeRule = null
import('./ready.js').then(rule => {
  mergeRule = rule
  if (lastState && !isHeld()) draw(lastState)
}).catch(() => null)

const conflictOf = pr => pr.conflict ?? (pr.hasConflict ? 'yes' : 'no')
const parentOf = (scan, pr) => scan.prs.find(one => one.branch === pr.into)
const targetOf = (scan, pr) => ((pr.into ?? 'main') === 'main' ? 'main' : parentOf(scan, pr) ? `#${parentOf(scan, pr).number}` : shortBranch(pr.into))

// Other open changes in the same files. The one it is built on is not among them: it holds that work already.
const overlapsOf = (scan, pr) => scan.collisions.filter(hit => hit.a === pr.number || hit.b === pr.number)
  .map(hit => ({ ...hit, other: scan.prs.find(one => one.number === (hit.a === pr.number ? hit.b : hit.a)) ?? { number: hit.a === pr.number ? hit.b : hit.a } }))
  .filter(({ other }) => !(other.branch && other.branch === pr.into) && other.into !== pr.branch)

// Where an open change stands. "Ready to merge" only when the guard would let it through and git says that it fits.
function standing(state, pr) {
  const verdict = mergeRule?.verdictFor(state.verdicts?.[pr.number], pr.head) ?? 'none'
  const waits = mergeRule?.waitsFor(pr.checks, verdict)
  const conflict = conflictOf(pr)
  const isBad = conflict === 'yes' || waits === 'checks-failed' || waits === 'fix-first'
  const [word, look] = pr.isDraft ? ['In progress', isBad ? 'needs' : 'done']
    : isBad ? [conflict === 'yes' ? 'Blocked: conflict' : waits === 'checks-failed' ? 'Blocked: checks failed' : 'Blocked: changes requested', 'needs']
    : waits === undefined || waits === 'checks-unread' ? ['Unknown', 'done']
    : waits === 'checks-running' ? ['Waiting for checks', 'done']
    : waits !== '' ? ['Ready for Checker review', 'fixing']
    : conflict === 'unknown' ? ['Unknown', 'done']
    : targetOf(state.scan, pr) !== 'main' ? [`Waiting for ${targetOf(state.scan, pr)}`, 'done']
    : ['Ready to merge', 'fixing']
  return { verdict, waits, conflict, isBad, word, look, isReady: word === 'Ready to merge' }
}

const LINE_MARK = { ok: 'check', bad: 'cross', wait: '', info: 'note', note: 'note', overlap: 'layers' }
// One line of evidence; a second, quieter line says what it means or what to do.
const reviewLines = lines => `<ul class="lines">${lines.map(([look, text, more]) => `<li class="${look}"><i>${LINE_MARK[look] ? icon(LINE_MARK[look]) : ''}</i><span>${more ? `<b>${esc(text)}</b><small>${esc(more)}</small>` : esc(text)}</span></li>`).join('')}</ul>`

function goesLive(scan, pr) {
  const target = targetOf(scan, pr)
  if (target !== 'main') return `Merges into ${target}, not main, so production does not change`
  const goes = scan.structure?.parts.find(one => one.id === 'hosting')?.facts
  if (!isSite(scan) || goes?.[0]?.is === false) return 'Merging updates main only. Nothing is deployed'
  if (goes?.[0]?.is !== true || goes[1]?.is !== true) return 'Unknown whether merging deploys to production'
  const behind = scan.online?.behind ?? 0
  return `Merging deploys to production${behind ? `, together with ${count(behind, 'change')} not live yet` : ''}`
}

// The conclusion first, then what is still open with what to do about it, then what is done.
function mergeReview(state, pr, now) {
  const { scan } = state
  const target = targetOf(scan, pr)
  const last = scan.lastSeen === undefined ? '' : ', as of the last GitHub update'
  const held = state.verdicts?.[pr.number]
  const since = pr.mergesSince ?? 0
  const needs = []
  const facts = []
  const notes = []
  if (pr.isDraft) needs.push(['wait', 'Still a draft', 'It has not been marked as finished.'])
  if (now.conflict === 'yes') needs.push(['bad', `Conflicts with ${target}`, 'Both edit the same lines. Update this branch and choose which edits to keep.'])
  else if (now.conflict === 'no') facts.push(['ok', `No conflicts with ${target}`])
  else needs.push(['wait', `Conflicts with ${target}: unknown`, 'GitHub and a trial merge gave no result. Refresh to try again.'])
  if (pr.checks === 'passed') facts.push(['ok', `Automated checks passed${last}`])
  else if (pr.checks === 'none') notes.push('This project has no automated checks, so only the Checker review covers this change')
  else needs.push(pr.checks === 'failed' ? ['bad', `Automated checks failed${last}`, 'Fix the cause. A failure can mean a broken feature.']
    : pr.checks === 'running' ? ['wait', 'Automated checks are still running', 'Wait for the results.']
    : ['wait', 'Couldn\'t read the automated checks', 'Open the pull request on GitHub to see them.'])
  if (now.verdict === 'safe') facts.push(['ok', 'Checker review: safe to merge'])
  else needs.push(now.verdict === 'fix-first' ? ['bad', 'The Checker requested changes', 'Fix its findings, then run another review.']
    : now.verdict === 'could-not-check' ? ['wait', 'The Checker review could not be completed', 'Run it again.']
    : held?.agent && held.head !== pr.head ? ['wait', 'The Checker review is out of date', 'Commits were added after it. Run a new review.']
    : ['wait', 'Checker review pending', 'An independent agent has not reviewed the latest commit yet.'])
  if (target !== 'main') needs.push(['wait', `Built on ${target}`, `Merge ${target} first.`])
  for (const said of pr.before ?? []) needs.push(['note', 'Noted in its description', said])
  for (const [clash, line] of [
    ['yes', (who, hits) => [`Conflicts with ${who}`, hits.length > 1 ? 'A trial merge found edits to the same lines.' : `A trial merge found edits to the same lines in ${count(hits[0].clashFiles || 1, 'file')}.`]],
    ['no', (who, hits) => [`${hits.length > 1 ? 'Files' : count(hits[0].count, 'file')} also changed in ${who}`, 'A trial merge found no conflict. Whether they work together is not verified.']],
    [undefined, (who, hits) => [`${hits.length > 1 ? 'Files' : count(hits[0].count, 'file')} also changed in ${who}`, 'Whether they conflict is unknown.']],
  ]) {
    const hits = overlapsOf(scan, pr).filter(hit => clashOf(hit) === clash)
    if (hits.length) needs.push(['overlap', ...line(allOf(hits), hits)])
  }
  if (since) notes.push(`${since >= scan.recentMerges.length ? `${since} or more changes` : count(since, 'change')} on main ${since === 1 && scan.recentMerges.length > 1 ? 'is' : 'are'} not in this branch`)
  notes.push(goesLive(scan, pr))
  const [verdict, look] = now.isReady ? ['Ready to merge', 'good'] : now.word === 'Unknown' ? ['Merge status unknown', ''] : ['Not ready to merge', now.isBad ? 'bad' : '']
  return `<h4 class="verdict ${look}">${verdict}</h4>
    ${needs.length ? `<h5>${now.isReady ? 'Good to know' : 'Still open'}</h5>${reviewLines(needs)}` : ''}
    ${facts.length ? `<h5>Done</h5>${reviewLines(facts)}` : ''}
    <p class="soft notes-line">${notes.map(note => `${esc(note)}.`).join(' ')}</p>`
}

const clashOf = hit => (['yes', 'no'].includes(hit.clash) ? hit.clash : undefined)
const allOf = hits => hits.map(hit => `#${hit.other.number}`).join(', ').replace(/, (#\d+)$/, ' and $1')

// One recommendation, and the button that does it: the same press as the card about this change on Now.
function nextStep(state, pr, now) {
  const { scan } = state
  const shares = overlapsOf(scan, pr)
  const target = targetOf(scan, pr)
  if (now.waits === undefined) return 'Merge status is loading.'
  if (pr.isDraft) return 'This is a draft. No action is needed yet.'
  if (now.conflict === 'yes') return `Update this branch from ${target} and resolve the conflicts. They block the merge.`
  if (now.waits === 'checks-failed') return now.verdict === 'safe' ? 'Fix the failed checks before merging. A failure can mean a broken feature.' : 'Run a Checker review. The failed checks block the merge, and the review may find the cause.'
  if (now.waits === 'checks-running') return now.verdict === 'safe' ? 'Wait for the automated checks. You can merge if they pass.' : 'Run a Checker review while the automated checks finish.'
  if (now.waits === 'checks-unread') return 'Open the pull request on GitHub to see its checks. They couldn\'t be read here.'
  if (now.waits === 'fix-first') return 'Fix the Checker\'s findings, then run another review.'
  if (now.waits === 'could-not-check') return 'Run the Checker review again before merging. The last one could not be completed.'
  if (now.waits) return 'Run a Checker review before merging. The latest commit has no independent review.'
  if (now.conflict === 'unknown') return `Wait for the conflict check. It is not known yet whether this merges cleanly into ${target}.`
  if (pr.before?.length && target === 'main') return 'Settle the notes in its description, then merge.'
  if (target !== 'main') return `Merge ${target} first. This branch is built on it.`
  if (shares.length) return `Merge this pull request, then check ${allOf(shares)}, which change${shares.length === 1 ? 's' : ''} the same files.`
  return !pr.proof && /^https:/.test(pr.preview ?? '') ? 'Open the preview, then merge. There are no screenshots of this change.' : 'Merge this pull request. The Checker found no blocking problems.'
}

// Which of her techniques (library/techniques.md) the recommendation comes from; nothing when it is only common sense.
const TECHNIQUES = { review: 'Have a fresh helper review it', fix: 'No fake fixes', share: 'Skeleton first, features in parallel after' }
function techniqueOf(scan, pr, now) {
  if (pr.isDraft || now.waits === undefined || now.conflict === 'yes' || now.waits === 'checks-running' || now.waits === 'checks-unread') return ''
  if (now.waits === 'checks-failed' || now.waits === 'fix-first') return TECHNIQUES.fix
  if (now.waits) return TECHNIQUES.review
  if (!now.isReady) return ''
  return overlapsOf(scan, pr).length ? TECHNIQUES.share : TECHNIQUES.review
}

// What the first button of a pull request's card does. Told by the card's id, so its own words may change.
const stepOf = (post, pr) => (post.id.endsWith('-review') ? 'Run Checker review' : post.id.endsWith('-checks') ? 'Fix failed checks' : pr.hasConflict ? 'Update branch' : 'Merge pull request')
function stepButton(state, pr, now) {
  const post = state.posts.find(one => new RegExp(`^rule-pr-${pr.number}(-review|-checks|-fix)?$`).test(one.id))
  if (!post) return ['', '']
  if (post.answered) return [`<span class="soft">You chose "${esc(post.answered)}"</span>`, '']
  const choice = post.choices?.[0]
  // A merge is offered here only when the card above it says ready too.
  if (post.kind === 'decision' ? !choice || (stepOf(post, pr) === 'Merge pull request' && (!now.isReady || targetOf(state.scan, pr) !== 'main')) : !post.doIt) return ['', '']
  const isSent = sent.has(post.id)
  const button = post.kind === 'decision'
    ? `<button class="btn main"${off(isSent)} data-act="choice" data-post="${esc(post.id)}" data-choice="0" data-copy="${esc(choice.copy)}">${stepOf(post, pr)}</button>`
    : `<button class="btn main"${off(isSent)} data-act="do" data-post="${esc(post.id)}" data-copy="${esc(post.doIt)}">Fix findings</button>`
  return [button, hint(post.id)]
}

// What the Consultant says about the picked change: what decides it, what to do, and on request why. Conflicts between open changes
// come before the routine next step, because they decide the order of merging.
function guidance(state, pr, now) {
  const { scan } = state
  const target = targetOf(scan, pr)
  const me = `#${pr.number}`
  const [first, ...rest] = nextStep(state, pr, now).split(/(?<=[.])\s+/)
  const step = { title: first.replace(/\.$/, ''), text: rest.join(' '), why: '', technique: techniqueOf(scan, pr, now) }
  if (now.waits === undefined || pr.isDraft || now.isBad) return step
  const hits = overlapsOf(scan, pr).sort((a, b) => (b.clashFiles ?? 0) - (a.clashFiles ?? 0))
  const bad = hits.filter(hit => hit.clash === 'yes')
  if (bad.length) {
    const names = allOf(bad)
    const ready = bad.map(hit => hit.other).find(other => other.checks && standing(state, other).isReady)
    return {
      title: bad.length === 1 ? `${me} and ${names} change the same lines` : `${me} conflicts with ${count(bad.length, 'open pull request')}`,
      text: now.isReady ? `Merge ${me} first: it is ready. Then update ${names}.`
        : ready ? `Merge #${ready.number} first: it is ready. Then update ${me}.`
        : target !== 'main' ? `Merge ${target} first, then these one at a time. Compare their edits before you choose the order.`
        : `Compare their edits before merging ${bad.length > 1 ? 'any of them' : 'either one'}.`,
      why: `A trial merge found edits to the same lines in ${bad.map(hit => `${count(hit.clashFiles || 1, 'file')} with #${hit.other.number}`).join(', ')}. Each one that merges later has to be updated, and someone has to choose which edits to keep.${ready || now.isReady ? '' : ' Nothing in the code favors one order, so start with the change you need most.'}`,
      technique: TECHNIQUES.share, isCompare: true,
    }
  }
  const above = scan.prs.filter(one => one.into === pr.branch)
  if (above.length) return { ...step, title: `Merge ${me} first`, text: `${allOf(above.map(other => ({ other })))} ${above.length === 1 ? 'is' : 'are'} built on it. ${now.isReady ? 'It is ready.' : nextStep(state, pr, now)}`,
    why: `${above.length === 1 ? 'That branch contains' : 'Those branches contain'} the commits of ${me}, so ${above.length === 1 ? 'it' : 'they'} can only go into main after it.` }
  if (hits.length) return {
    title: hits.length === 1 ? `${me} and ${allOf(hits)} share ${count(hits[0].count, 'file')}` : `${me} shares files with ${count(hits.length, 'open pull request')}`,
    text: now.isReady ? `Merge ${me}, then check ${allOf(hits)}.` : `Compare their edits before merging ${hits.length > 1 ? 'any of them' : 'either one'}.`,
    why: hits.every(hit => hit.clash === 'no') ? 'A trial merge found no conflict. That does not show that the changes work together: no test has run them as one.' : 'Whether they conflict is unknown: a trial merge gave no result.',
    technique: TECHNIQUES.share, isCompare: true }
  return step
}

const sayBox = (title, text, more, act) => `<aside class="gsay" aria-label="Consultant">${icon('star')}<div class="gsay-text"><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}${more}</div>${act}</aside>`

function sayAbout(state) {
  const { scan } = state
  const pr = scan.prs.find(one => `pr-${one.number}` === picked)
  if (pr) {
    const says = guidance(state, pr, standing(state, pr))
    const why = [says.why && esc(says.why), says.technique && `<span class="soft">Technique: ${esc(says.technique)}</span>`].filter(Boolean).join(' ')
    const isOpen = opened.has(`compare-${pr.number}`)
    return sayBox(says.title, says.text, why ? `<details ${keep('git-why')}><summary>Why?</summary><p>${why}</p></details>` : '',
      says.isCompare ? `<button class="link go" data-git="compare-${pr.number}" aria-expanded="${isOpen}">${isOpen ? 'Close comparison' : 'Compare changes'}</button>` : '')
  }
  const point = scan.recentMerges.find((one, index) => pointId(one, index) === picked)
  if (!point || !isPreviewed(point)) return ''
  return sayBox(`Previewing a revert of ${point.pr ? `#${point.pr}` : `"${pointTitle(point)}"`}`, 'Nothing changes on main until you merge the revert.', '', `<button class="link go" data-git="undo-${esc(point.sha)}">Exit preview</button>`)
}

// Two open changes side by side: in which files they meet, and whether they edit the same lines there.
function comparison(state, pr) {
  const { scan } = state
  const hits = overlapsOf(scan, pr).sort((a, b) => (b.clashFiles ?? 0) - (a.clashFiles ?? 0))
  if (!opened.has(`compare-${pr.number}`) || !hits.length) return ''
  const hit = hits.find(one => one.other.number === against.get(pr.number)) ?? hits[0]
  const [mine, theirs] = hit.a === pr.number ? ['a', 'b'] : ['b', 'a']
  const size = ([plus, minus]) => `<td class="num">+${plus} −${minus}</td>`
  const rows = (hit.edits ?? []).map(one => `<tr><td class="path">${esc(one.path)}</td><td class="${one.same ? 'same' : 'soft'}">${one.same ? 'Same lines' : one.same === false ? 'Different lines' : 'Unknown'}</td>${size(one[mine])}${size(one[theirs])}</tr>`)
  const key = `compare-${hit.a}-${hit.b}`
  const name = one => `#${one.number} "${one.title}"`
  const [first, second] = hit.a === pr.number ? [pr, hit.other] : [hit.other, pr]
  const copy = scan.say?.compare && hit.other.title ? scan.say.compare.replace('{what}', () => `${name(first)} and ${name(second)}`) : ''
  return `<div class="compare"><h4>Compared with ${hits.length > 1 ? `<span class="chips">${hits.map(one => `<button data-git="against-${pr.number}-${one.other.number}" aria-pressed="${one === hit}">#${one.other.number}</button>`).join('')}</span>` : `#${hit.other.number}`} <span class="soft">${esc(hit.other.title ? branchName(hit.other) : '')}</span></h4>
    ${rows.length ? `<div class="wide-table"><table><thead><tr><th>File</th><th>Edits</th><th class="num">#${pr.number}</th><th class="num">#${hit.other.number}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="soft">${count(hit.count, 'shared file')}. Refresh the project to list the edits.</p>`}
    ${hit.count > rows.length && rows.length ? `<p class="soft">and ${hit.count - rows.length} more shared files</p>` : ''}
    ${copy ? `<div class="gacts"><span class="soft">The chat reads both changes and explains what each one does there. Nothing is merged.</span><button class="btn"${off(sent.has(key))} data-act="compare" data-post="${key}" data-copy="${esc(copy)}">${sent.has(key) ? 'Sent' : 'Explain the difference'}</button></div>${hint(key)}` : ''}</div>`
}

const outLink = (address, words) => (/^https:\/\//.test(address ?? '') ? `<a class="link go" href="${esc(address)}" target="_blank" rel="noopener">${words} ↗</a>` : '')
// The checks of a new version run first; its preview may still be the one before.
const previewLink = pr => tryLink(pr) || outLink(pr.preview, 'Open preview (may be out of date)')
const picturesOf = (proof, head) => (proof ? `<div class="proof">${proofOld(proof, head)}${proofPair(proof)}</div>` : '')

// What a change does, in the words of its own description.
function saidOf(one) {
  // A description without an opening line starts with its list: the first of it is said once.
  const lines = (one.changes ?? []).filter(line => line !== one.about)
  return `${one.about ? `<p>${esc(one.about)}</p>` : ''}${lines.length ? `<ul class="said">${lines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}`
}

// Screenshots are worth asking for when the change touches what people see and none show its latest commit.
function askShots(scan, pr) {
  if (!scan.say?.shots || pr.proof?.commit === pr.head || !(pr.paths ?? []).some(path => /\.(tsx|jsx|css|scss|html|vue|svelte)$/.test(path))) return ''
  const key = `shots-${pr.number}`
  const copy = scan.say.shots.replace('{what}', () => `pull request #${pr.number}, "${pr.title}"`)
  return `<button class="link go"${off(sent.has(key))} data-act="shots" data-post="${key}" data-copy="${esc(copy)}">${sent.has(key) ? 'Sent' : 'Request screenshots'}</button>${hint(key)}`
}

function changeCard(state, pr) {
  const now = standing(state, pr)
  const [button, note] = stepButton(state, pr, now)
  const task = state.scan.tasks?.find(one => one.number === pr.task)
  const facts = [pr.by && `Made by ${pr.by}`, `${count(pr.fileCount, 'file')} changed`, `last updated ${day(pr.updated)}`].filter(Boolean)
  return `
    <div class="card gcard" data-for="pr-${pr.number}">
      <div class="ghead"><h3><span>#${pr.number}</span> ${esc(pr.title)}</h3><span class="state ${now.look}">${now.word}</span>${outLink(pr.url, 'View on GitHub')}</div>
      <div class="soft">${facts.map(esc).join(' · ')}</div>
      <div class="gcols">
        <div><h4>What changed</h4>${saidOf(pr) || '<p class="soft">The pull request has no description. Open the files to see what changed.</p>'}${task?.doneWhen ? `<p><b>Done when</b> ${esc(task.doneWhen)} <span class="soft">Task #${task.number}, ${esc(task.title)}</span></p>` : ''}
          <h5>Before and after</h5>${picturesOf(pr.proof, pr.head) || '<p class="soft">No screenshots of this change.</p>'}${askShots(state.scan, pr)}
          <div class="glinks">${outLink(pr.url && `${pr.url}/files`, 'View changed files')}${previewLink(pr)}</div></div>
        <div>${mergeReview(state, pr, now)}${button ? `<div class="gacts">${button}</div>` : ''}${note}</div>
      </div>
      ${comparison(state, pr)}
    </div>`
}

const pointId = (point, index) => `main-${point.sha ?? index}`
const pointTitle = point => point.title ?? (point.isCommit ? point.branch : shortBranch(point.branch))
const isLivePoint = (scan, point) => Boolean(point.sha) && scan.online?.sha === point.sha
const pointWord = (scan, point, index) => (isLivePoint(scan, point) ? 'Live' : index === 0 ? 'Latest on main' : '')

// Being on main and being live are two things: this says which is known.
function whereIs(scan, point, index) {
  if (!isSite(scan) || scan.where !== 'live') return ['info', 'Merged to main', 'This project has no website, so nothing is deployed.']
  if (openFact(scan) === false) return ['info', 'Merged to main', 'The website is not live yet.']
  if (!scan.online) return ['wait', 'Merged to main', 'Whether it is live is unknown: no deployment record was found.']
  if (index >= scan.online.behind) return ['ok', 'Merged and live', 'Visitors see this change.']
  return ['wait', 'Merged, not live yet', { going: 'The deployment is in progress.', failed: 'The latest deployment failed. Visitors see an earlier version.' }[scan.online.newest] ?? 'Visitors see an earlier version.']
}

const isPreviewed = point => ['clean', 'clash', 'unknown'].includes(point.undo ?? 'unknown') && Boolean(point.sha) && opened.has(`undo-${point.sha}`)

// What main would differ in, as far as a trial revert showed it.
function afterRevert(point) {
  const { effect } = point
  if (point.undo === 'clash') return '<p>Unknown until the conflicts are resolved. The chat shows you the options first.</p>'
  if (!effect) return '<p>Unknown. The chat tries the revert before it opens a pull request.</p>'
  const some = list => `${list.slice(0, 4).map(path => `<code>${esc(path)}</code>`).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}`
  const lines = [[effect.deleted, 'would be deleted'], [effect.back, 'would come back'], [effect.edited, 'would lose the edits of this change']]
    .filter(([list]) => list.length).map(([list, words]) => `<li>${count(list.length, 'file')} ${words}: ${some(list)}</li>`)
  return `<p>What it added would no longer be on main.</p><ul class="said">${lines.join('')}</ul>`
}

// An older version of main: what it was, and asking the chat to take only that one out again.
function pointCard(scan, point, index) {
  const word = pointWord(scan, point, index)
  const id = pointId(point, index)
  // The one picture of the live site stands with the version visitors see.
  const isPictured = scan.online ? isLivePoint(scan, point) : index === 0
  const what = `${point.pr ? `#${point.pr} ` : ''}"${pointTitle(point)}"`
  const later = point.laterSame ?? []
  const names = later.slice(0, 3).join(', ') + (later.length > 3 ? ` and ${later.length - 3} more` : '')
  const line = {
    clean: ['ok', 'No merge conflicts detected', 'Tested with a trial revert on the latest main.'],
    clash: ['overlap', `Conflicts with later changes${names ? `: ${names}` : ''}`, 'The chat asks you how to resolve them before it edits anything.'],
    gone: ['info', 'No longer on main: already reverted or replaced'],
    first: ['info', 'The first commit of the project cannot be reverted'],
  }[point.undo] ?? ['wait', 'Merge conflicts unknown', point.sha ? 'The chat checks for conflicts before it reverts anything.' : 'Refresh the project to see whether this can be reverted.']
  const canUndo = Boolean(point.sha && scan.say?.undo) && !['gone', 'first'].includes(point.undo)
  const key = `undo-${point.sha}`
  const isSent = sent.has(key)
  const copy = canUndo ? scan.say.undo.replace('{what}', () => `${what} (commit ${point.sha})`) : ''
  const isOpen = canUndo && isPreviewed(point)
  // Two different facts: git can take it out, and the app still works without it. Only the first one is known here.
  const checks = reviewLines([line, ...(canUndo ? [
    index ? (point.undo === 'clean' ? ['ok', `${count(index, 'later change')} kept`] : ['info', `${index === 1 ? 'The later change' : `The ${index} later changes`} may need edits`]) : ['ok', 'All earlier changes kept'],
    ['wait', 'Behavior not tested', 'The project has not been run without this change.'],
  ] : [])])
  const files = scan.repo && point.sha ? outLink(point.pr ? `${scan.repo}/pull/${point.pr}/files` : `${scan.repo}/commit/${point.sha}`, 'View changed files') : ''
  const said = saidOf(point) || '<p class="soft">This change has no description.</p>'
  return `
    <div class="card gcard" data-for="${esc(id)}">
      <div class="ghead"><h3>${point.pr ? `<span>#${point.pr}</span> ` : ''}${esc(pointTitle(point))}</h3><span class="state fixed">${word === 'Live' ? 'Live' : 'Merged'}</span>${scan.repo && point.sha ? outLink(point.pr ? `${scan.repo}/pull/${point.pr}` : `${scan.repo}/commit/${point.sha}`, 'View on GitHub') : ''}</div>
      <div class="soft">${[`On main since ${day(point.date)}`, point.fileCount === undefined ? '' : `${count(point.fileCount, 'file')} changed`].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="gcols">${isOpen ? `
        <div><h4>What would change</h4><ol class="turn"><li><b>Now</b>${said}</li><li class="after"><b>After revert</b>${afterRevert(point)}</li></ol><div class="glinks">${files}</div></div>
        <div><h4>Revert checks</h4>${checks}
          <div class="gacts"><button class="btn main"${off(isSent)} data-act="undo" data-post="${esc(key)}" data-copy="${esc(copy)}">Create revert pull request</button><button class="btn ghost" data-git="${esc(key)}">Cancel</button></div>${hint(key)}
          <p class="soft notes-line">The chat opens it. It needs a Checker review before you can merge it.</p></div>` : `
        <div><h4>What changed</h4>${said}<h5>Before and after</h5>${picturesOf(point.proof, point.proof?.commit) || (isPictured ? shotBlock(scan.shot, scan.live) : '') || '<p class="soft">No screenshots of this change.</p>'}<div class="glinks">${files}</div></div>
        <div><h4>Where it is</h4>${reviewLines([whereIs(scan, point, index)])}<h5>If you revert it</h5>${checks}
          ${canUndo ? `<div class="gacts"><button class="btn"${off(isSent)} data-git="${esc(key)}">${isSent ? 'Sent' : 'Preview revert'}</button></div>` : ''}</div>`}
      </div>
    </div>`
}

// Words set in lines of a drawing: broken between words, never cut.
function linesOf(text, max) {
  const lines = ['']
  for (const word of text.split(/\s+/)) {
    if (lines.at(-1) && lines.at(-1).length + word.length + 1 > max) lines.push('')
    lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim()
  }
  return lines
}

// How an open change relates to the picked one: itself, the one it is built on, one built on it, a conflict, shared files, or nothing.
function relationOf(scan, pr) {
  const me = scan.prs.find(one => `pr-${one.number}` === picked)
  if (!me) return ''
  if (me === pr) return 'self'
  if (pr.branch === me.into) return 'parent'
  if (me.branch === pr.into) return 'child'
  const hit = overlapsOf(scan, me).find(one => one.other.number === pr.number)
  return hit ? (hit.clash === 'yes' ? 'clash' : 'shares') : ''
}

// A title that opens with one word and a colon says too little without what follows.
const branchName = pr => (/\s/.test(headline(pr.title)) ? headline(pr.title) : pr.title.split(/[,(]/)[0].trim())

const FEW = 4
const RELATED = ['self', 'parent', 'clash', 'child', 'shares']
// The open changes in the drawing: all of them, or the picked one with at most three it depends on or meets.
function shownPrs(scan) {
  if (isAllShown || (scan.prs.length <= FEW && picked?.startsWith('pr-'))) return scan.prs
  const files = pr => overlapsOf(scan, pr).find(hit => `pr-${hit.other.number}` === picked)?.clashFiles ?? 0
  const near = scan.prs.map(pr => ({ pr, rank: RELATED.indexOf(relationOf(scan, pr)) })).filter(one => one.rank >= 0)
    .sort((a, b) => a.rank - b.rank || files(b.pr) - files(a.pr)).slice(0, FEW).map(one => one.pr)
  return scan.prs.filter(pr => near.includes(pr))
}

// The words under a name in the drawing, and its color: ready, needs attention, or not known yet.
function besideOf(state, pr, now, relation) {
  const { scan } = state
  const me = Number(picked?.slice(3))
  const hits = overlapsOf(scan, pr)
  const files = hits.find(hit => hit.other.number === me)
  const bad = hits.filter(hit => hit.clash === 'yes').length
  const words = now.isBad || relation === 'self' ? now.word
    : relation === 'parent' ? 'Merge this one first'
    : relation === 'child' ? `Built on #${me}`
    : relation === 'clash' ? `Conflicts with #${me} in ${count(files.clashFiles || 1, 'file')}`
    : relation === 'shares' ? `Shares ${count(files.count, 'file')} with #${me}`
    : `${now.word}${bad ? `, conflicts with ${bad}` : ''}`
  const isWaiting = pr.isDraft || !['Ready for Checker review', 'Ready to merge'].includes(now.word)
  return { words, tone: now.isBad || relation === 'clash' || (!relation && bad) ? 'warn' : isWaiting ? 'wait' : 'ready' }
}

function graph(state) {
  const { scan } = state
  const all = [...scan.recentMerges].slice(0, 16)
  const chosen = all.findIndex((point, index) => pointId(point, index) === picked)
  const proposed = chosen >= 0 && isPreviewed(all[chosen]) ? all[chosen] : null
  // A branch built on another one rises from that branch, so it is drawn above it. Older starts stand higher: no line crosses another.
  const prs = shownPrs(scan)
  const inOrder = []
  const add = pr => {
    if (inOrder.includes(pr)) return
    inOrder.push(pr)
    prs.filter(one => one.into === pr.branch).forEach(add)
  }
  const isRoot = pr => !prs.some(one => one !== pr && one.branch === pr.into)
  prs.filter(isRoot).sort((a, b) => (a.mergesSince ?? 0) - (b.mergesSince ?? 0)).forEach(add)
  prs.forEach(add)
  const rows = inOrder.map(pr => {
    const now = standing(state, pr)
    const relation = relationOf(scan, pr)
    return { pr, now, relation, ...besideOf(state, pr, now, relation), names: linesOf(`#${pr.number} ${branchName(pr)}`, 30), started: Math.min(pr.mergesSince ?? 0, all.length) }
  })
  const deepest = Math.max(0, chosen, ...rows.map(row => row.started))
  const points = isAllShown ? all : all.slice(0, Math.max(4, deepest + 2))
  // As wide as the place it stands in, so nothing is left empty; more versions than fit scroll.
  const wide = Math.max(4, proposed ? 15 : 0, ...rows.map(row => Math.max(row.words.length, ...row.names.map(name => name.length))))
  const label = 34 + wide * 7
  const room = (document.querySelector('.stage')?.clientWidth || Math.min(1048, innerWidth - 72)) - label
  const tail = Math.max(110, 40 + 26 * rows.length)
  const gap = Math.min(190, Math.max(100, (room - 60 - tail) / Math.max(1, points.length - 1)))
  const at = index => 60 + gap * (points.length - 1 - index)  // 0 is the newest, at the right
  const newestX = at(0)
  // Each row is as high as its name needs, counted up from main.
  let up = 0
  for (const row of rows) row.up = up = up + Math.max(48, row.names.length * 16 + 26)
  const main = up + (rows.length ? 18 : proposed ? 78 : 26)
  const curve = 54
  rows.forEach((row, index) => {
    const parent = rows.slice(0, index).find(one => one.pr.branch === row.pr.into)
    // The higher of two that start at one place starts first, so the lines lie beside each other.
    const beside = rows.filter((one, place) => place > index && (parent ? one.pr.into === row.pr.into : one.started === row.started && !rows.some(other => other.pr.branch === one.pr.into))).length
    row.x = (parent ? parent.x + curve + 14 : row.started >= points.length ? 6 : at(row.started) + 8) + 13 * beside
    row.from = parent ? main - parent.up : main
  })
  const end = Math.max(newestX + 90, room - 10, ...rows.map(row => row.x + curve + 26))
  const width = end + label
  const button = (id, words) => `data-branch="${esc(id)}" role="button" tabindex="0" aria-label="${esc(words)}"`
  const bend = (x, from, y) => `M${x} ${from} C${x + curve * .5} ${from} ${x + curve * .35} ${y} ${x + curve} ${y}`
  let out = `<path class="main" d="M0 ${main} H${newestX}"/><path class="main future" d="M${newestX} ${main} H${end}"/><text class="t" x="${end + 18}" y="${main + 4}">main</text>`
  points.forEach((point, index) => {
    const x = at(index)
    const word = pointWord(scan, point, index)
    // A version saved straight onto main is a point on the line: only a merged branch gets an arch.
    if (!point.isCommit) out += `<path class="arch draw" pathLength="1" style="animation-delay:${0.04 * (points.length - 1 - index)}s" d="M${x - 40} ${main} V${main - 8} Q${x - 40} ${main - 18} ${x - 30} ${main - 18} H${x - 10} Q${x} ${main - 18} ${x} ${main - 8} V${main}"/>`
    out += `<g class="pt" ${button(pointId(point, index), `${point.pr ? `#${point.pr} ` : ''}${pointTitle(point)}, on main since ${day(point.date)}`)}>
        <rect class="hit" x="${x - 34}" y="${main - 16}" width="68" height="62"/><circle class="ring" cx="${x}" cy="${main}" r="11"/>
        ${word ? `<circle class="halo" cx="${x}" cy="${main}" r="11"/><circle class="core" cx="${x}" cy="${main}" r="4.5"/>` : `<circle class="node" cx="${x}" cy="${main}" r="4"/>`}
        <text class="t mid ${word ? 'live' : 'name'}" x="${x}" y="${main + 26}">${word || (point.pr ? `#${point.pr}` : point.isCommit ? 'Commit' : 'Merge')}</text>
        <text class="t mid faint" x="${x}" y="${main + 42}">${esc(day(point.date))}</text>
      </g>`
  })
  const isOnPr = rows.some(row => row.relation === 'self')
  // The picked line is drawn last, so it lies on top.
  rows.map((row, index) => ({ ...row, index })).sort((a, b) => (a.relation === 'self') - (b.relation === 'self')).forEach(({ pr, words, tone, relation, names, up, x, from, index }) => {
    const y = main - up
    const line = `${bend(x, from, y)} H${end}`
    out += `
      <g class="br ${tone}${relation === 'clash' ? ' clash' : ''}${isOnPr && !relation ? ' apart' : ''}" ${button(`pr-${pr.number}`, `#${pr.number} ${branchName(pr)}, ${words}`)} style="--wait:${0.3 + 0.12 * index}s">
        <path class="hit" d="${line} H${width - 40}"/><rect class="lab" x="${end + 8}" y="${y - 14}" width="${width - end - 12}" height="${names.length * 16 + 25}" rx="12"/>
        <path class="l draw" pathLength="1" d="${line}"/><circle class="glow late" cx="${end}" cy="${y}" r="10"/><circle class="dot late${pr.isDraft ? ' draft' : ''}" cx="${end}" cy="${y}" r="4.5"/>
        <text class="t name late">${names.map((name, row) => `<tspan x="${end + 18}" y="${y + 4 + 16 * row}">${esc(name)}</tspan>`).join('')}<tspan class="${tone === 'warn' ? 'warn' : 'soft'}" x="${end + 18}" y="${y + 4 + 16 * names.length}">${esc(words)}</tspan></text>
      </g>`
  })
  // A revert is a new change on top of the newest version, not a step back: dashed, because it does not exist yet.
  if (proposed) out += `<g class="proposal"><path d="${bend(newestX + 8, main, main - 56)} H${end - 6}"/><circle cx="${end}" cy="${main - 56}" r="5"/><text class="t name" x="${end + 18}" y="${main - 52}">Proposed revert</text></g>`
  return `<svg class="graph" xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${main + 50}" viewBox="0 0 ${Math.round(width)} ${main + 50}" role="group" aria-label="Commits on main and open pull requests of ${esc(scan.project)}">${out}</svg>`
}

// The name of the drawing, how much of it is shown, and the way to the rest.
function graphHead(scan) {
  const total = scan.prs.length
  const isOnPr = Boolean(picked?.startsWith('pr-'))
  const shown = shownPrs(scan).length
  const hidden = total > shown || scan.recentMerges.length > 4
  const name = isAllShown ? 'All changes' : isOnPr ? 'Related branches' : 'Merge history'
  const says = !total && isOnPr ? 'No open pull requests' : !isOnPr && !isAllShown ? 'Select a change to see or revert it' : isOnPr && shown < total ? `${shown} of ${count(total, 'open pull request')}` : count(total, 'open pull request')
  return `<div class="gline"><h3>${name}</h3><span class="soft">${says}</span>${!isOnPr && !isAllShown && total ? `<button class="link go" data-git="open">${count(total, 'open pull request')}</button>` : ''}${isAllShown || hidden ? `<button class="link go" data-git="all" aria-pressed="${isAllShown}">${isAllShown ? 'Show related only' : isOnPr && shown < total ? `Show all ${total}` : 'Show all changes'}</button>` : ''}</div>`
}

// Where to start: what is ready, then what the most other changes are built on.
function firstPr(state) {
  const { scan } = state
  const built = pr => scan.prs.filter(one => one.into === pr.branch).length
  return scan.prs.find(pr => standing(state, pr).isReady) ?? [...scan.prs].sort((a, b) => built(b) - built(a) || standing(state, a).isBad - standing(state, b).isBad)[0]
}

// The three places a version can be, each only as far as it was really read.
function whereLine(scan) {
  const files = unsavedOf(scan).reduce((sum, one) => sum + one.files, 0)
  const one = (mark, name, says) => `<li>${mark}<b>${name}</b><span>${esc(says)}</span></li>`
  const github = scan.where === 'laptop' ? 'not on GitHub yet'
    : scan.lastSeen === undefined ? `main updated ${day(scan.live.date)}` : `couldn't be reached${scan.lastSeen ? `, showing data from ${clock(scan.lastSeen)}` : ''}`
  const live = () => {
    if (openFact(scan) === false) return ['off', 'not live yet']
    if (!scan.online) return ['off', 'version unknown']
    const { behind, newest } = scan.online
    if (!behind) return ['', 'up to date with main']
    return ['late', `${count(behind, 'change')} behind main${{ going: ', deployment in progress', failed: ', latest deployment failed' }[newest] ?? ''}`]
  }
  const [look, words] = isSite(scan) && scan.where === 'live' ? live() : []
  const site = /^https:\/\//.test(scan.shot?.url ?? '') ? `<a href="${esc(scan.shot.url)}" target="_blank" rel="noopener">Live ↗</a>` : 'Live'
  return `<ul class="where">${one(icon('laptop'), 'Mac', files ? `${count(files, 'file')} changed, saved here but not committed to Git` : 'all changes are committed')}${one(icon('branch'), 'GitHub', github)}${words ? one(`<i class="live-mark ${look}"></i>`, site, words) : ''}</ul>`
}

const unsavedOf = scan => scan.unsaved ?? (scan.current?.uncommitted ? [{ folder: 'main folder', files: scan.current.uncommitted }] : [])

// What can be tidied: one quiet row, closed until she wants it.
function careBlock(scan, copy) {
  const files = unsavedOf(scan)
  const alone = scan.laptopOnly.filter(item => !item.isOnGitHub)
  const apart = scan.laptopOnly.filter(item => item.isOnGitHub)
  const more = scan.laptopOnlyMore ?? 0
  const old = scan.cleanup.laptopBranches + scan.cleanup.githubBranches
  const { ahead = 0, behind = 0 } = scan.laptopMain
  const says = [
    old && `${old} merged branch${old === 1 ? '' : 'es'}`,
    alone.length && `${alone.length}${more ? '+' : ''} branch${alone.length === 1 && !more ? '' : 'es'} only on this Mac`,
    files.length && `uncommitted changes in ${count(files.reduce((sum, one) => sum + one.files, 0), 'file')}`,
    behind && scan.where !== 'laptop' && 'local main is behind GitHub',
  ].filter(Boolean)
  const row = (name, lines, button = '') => `<div class="fact"><span class="k">${name}</span><span class="v">${lines.map(line => `<span>${line}</span>`).join('')}</span>${button}</div>`
  const branch = item => `<b>${esc(shortBranch(item.branch))}</b> ${esc(item.subject)} <span class="soft">${item.isGone ? 'deleted on GitHub, ' : ''}last changed ${esc(day(item.date))}</span>`
  const act = (kind, words, text) => `<button class="link go"${off(sent.has(kind))} data-act="${kind}" data-copy="${esc(text)}">${sent.has(kind) ? 'Sent' : words}</button>`
  const rows = [
    files.length ? row('Uncommitted changes', files.map(one => `${count(one.files, 'file')} in ${one.folder === 'main folder' ? 'the main folder' : `the worktree <b>${esc(shortBranch(one.folder))}</b>`}`)) : '',
    ahead > 0 && scan.where !== 'laptop' ? row('Not pushed', [`${count(ahead, 'commit')} on local main, not on GitHub yet`]) : '',
    alone.length ? row('Only on this Mac', alone.map(branch)) : '',
    apart.length || more ? row('No pull request', [...apart.map(branch), ...(more ? [`and ${more} older`] : [])]) : '',
    behind > 0 ? row('Local main', [`${count(behind, 'commit')} behind GitHub`], act('sync', 'Update main', copy.syncMain)) : '',
    old > 0 ? row('Merged branches', [`${scan.cleanup.laptopBranches} on this Mac and ${scan.cleanup.githubBranches} on GitHub. You approve the list before anything is deleted`], act('tidy', 'Clean up branches', copy.tidy)) : '',
  ].join('')
  return rows ? `<details class="care" ${keep('git-care')}><summary>${chev}<b>Maintenance</b><span class="soft">${esc(says.join(' · '))}</span></summary><div class="facts">${rows}</div></details>` : ''
}

function project(state) {
  const { scan } = state
  const points = scan.recentMerges.slice(0, 16)
  const ids = [...scan.prs.map(pr => `pr-${pr.number}`), ...points.map(pointId)]
  if (!ids.includes(picked)) picked = scan.prs.length ? `pr-${firstPr(state).number}` : ids[0] ?? null
  return `
    <section class="git">
      <div class="gtop"><h2>Git</h2><span>${esc(scan.project)}</span>${outLink(scan.repo, 'Open GitHub')}</div>
      ${whereLine(scan)}
      ${sayAbout(state)}
      ${graphHead(scan)}
      <div class="stage" data-picked="${esc(picked ?? '')}">${graph(state)}</div>
      <div class="gcards">${scan.prs.map(pr => changeCard(state, pr)).join('')}${points.map((point, index) => pointCard(scan, point, index)).join('')}</div>
      ${careBlock(scan, state.copy)}
    </section>`
}

// Draws the Git part again after a choice in it, and leaves the keyboard where it was. Nothing is sent by these.
function turnGit() {
  const section = document.querySelector('section.git')
  if (!section || !lastState) return
  const held = section.contains(document.activeElement) ? document.activeElement : null
  const at = held?.dataset.branch ? `[data-branch="${held.dataset.branch}"]` : held?.dataset.git ? `[data-git="${held.dataset.git}"]` : ''
  section.outerHTML = project(lastState)
  settleGit(null, true)
  if (at) (document.querySelector(`.git ${at}`) ?? document.querySelector('.gcard.on [data-git], .gline button'))?.focus({ preventScroll: true })
}

function markPicked() {
  document.querySelectorAll('.br, .pt, .gcard').forEach(node => node.classList.toggle('on', (node.dataset.branch ?? node.dataset.for) === picked))
}

function settleGit(looked, isTurned) {
  markPicked()
  const stage = document.querySelector('.stage')
  // The lines draw themselves once, not again when only a card changed or something else was picked.
  const lines = stage.querySelector('.graph').outerHTML.replaceAll(' on"', '"')
  stage.classList.toggle('drawn', isTurned || lines === drawnLines)
  drawnLines = lines
  // Start at the newest end; older history is a scroll to the left. A picked version of main is kept in view.
  stage.scrollLeft = looked ?? stage.scrollWidth
  const ring = stage.querySelector('.pt.on .ring')
  if (looked === null && ring) stage.scrollLeft = Math.min(stage.scrollLeft, Number(ring.getAttribute('cx')) - 70)
  const ends = () => {
    stage.classList.toggle('at-start', stage.scrollLeft < 4)
    stage.classList.toggle('at-end', stage.scrollLeft + stage.clientWidth > stage.scrollWidth - 4)
  }
  stage.addEventListener('scroll', ends, { passive: true })
  ends()
}

document.addEventListener('click', event => {
  const [, kind, more] = /^(all|open|compare|against|undo)(?:-(.+))?$/.exec(event.target.closest?.('[data-git]')?.dataset.git ?? '') ?? []
  if (!kind) return
  const key = `${kind}-${more}`
  if (kind === 'all') isAllShown = !isAllShown
  else if (kind === 'open') picked = null
  else if (kind === 'against') against.set(...more.split('-').map(Number))
  else if (opened.has(key)) opened.delete(key)
  else opened.add(key)
  turnGit()
  if (kind === 'compare' && opened.has(key)) document.querySelector('.gcard.on .compare')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})
document.addEventListener('keydown', event => {
  const branch = (event.key === 'Enter' || event.key === ' ') && event.target.closest?.('[data-branch]')
  if (!branch) return
  event.preventDefault()
  pick(branch.dataset.branch)
})

// The Structure page: the parts of the app, how they connect, and where each one stands.
// Every part a web app can have. "when" is said for a part this project does not use.
const PARTS = {
  screens: ['Screens', 'What people see and touch.', ''],
  safety: ['Safety', 'The door between the screens and everything behind them.', ''],
  server: ['Server', 'Works behind the screens, like a kitchen.', 'when the app must save something, keep a secret key, or ask another service'],
  jobs: ['Background jobs', 'Work that runs on a clock, even when nobody is using the app.', 'when something must happen without anybody pressing a button, such as a nightly update'],
  ai: ['AI', 'The AI model the server asks.', 'when the app has to read, write or judge something a fixed rule cannot'],
  outside: ['Outside services', 'Made by others and asked for help, such as maps or weather.', 'when somebody else already has the data or does the job better'],
  login: ['Login', 'Knows who someone is, so their things are theirs on any device.', 'when people must find their own things again on another phone, or see things others may not'],
  payments: ['Payments', 'Takes money. The card number stays with a payment company such as Stripe.', 'when people pay inside the app'],
  email: ['Email', 'Letters the app sends by itself, such as a password reset.', 'when the app must reach someone who is not looking at it'],
  files: ['File storage', 'The photos, videos and PDFs themselves. Saved data only notes where each one is.', 'when people upload something and expect to find it later'],
  arts: ['Art and sound', 'The pictures, sounds and letters.', ''],
  data: ['Saved data', 'The records: who wrote what, and when. It is still there tomorrow.', 'when something must still be there tomorrow, or be seen by someone else'],
  hosting: ['Hosting', 'Keeps the app open to the world.', ''],
  checks: ['Checks', 'Stand between a change and the live app.', ''],
  quality: ['AI quality', 'Real answers are read, the mistakes are grouped and counted. This is error analysis.', 'as soon as the app has AI in it'],
  watching: ['Watching', 'Looks at the live app and tells you when something breaks.', ''],
}
const LINKS = [['checks', 'hosting', 'lets it in'], ['screens', 'safety', 'asks'], ['safety', 'server', 'lets in'], ['server', 'ai', 'asks'], ['server', 'outside', 'asks'],
  ['server', 'login', 'asks'], ['server', 'payments', 'charges'], ['server', 'email', 'sends'], ['server', 'files', 'stores'], ['server', 'data', 'saves'], ['server', 'arts', 'shows'],
  ['jobs', 'data', 'refreshes'], ['ai', 'quality', 'answers'], ['hosting', 'watching', 'shows what happens']]
// Why a part matters, said in the consultant's note when the part's own line does not say it already.
const WHY = {
  screens: 'It is all a visitor ever sees.', safety: 'Without it, a stranger could read a secret key or use up what you pay for.',
  server: 'The screens ask and it does the work, so secrets never reach a visitor.', jobs: 'Nobody watches it run, so it can fail quietly.',
  ai: 'It can be wrong and still sound sure.', login: 'If it goes wrong, one person sees what belongs to another.', email: 'If it fails, people wait for a letter that never comes.',
  data: 'It is the part you cannot make again.', checks: 'Without them, a mistake goes in before anybody sees it.', quality: 'It is the only way to know whether the AI is good, not just working.',
  watching: 'Without it, you hear about a problem from a visitor.',
}
const isFull = () => location.hash === '#structure/full'
let part = null

// 0 not started, 1 demo, 1.5 on its way, 2 ready for real users. "Grown" cannot be proved from code, so it is never given.
function levelOf(one) {
  if (!one?.facts) return null
  const met = one.facts.filter(fact => fact.is === true).length
  if (met === one.facts.length) return 2
  if (one.from === 0) return met === 0 ? 0 : met / one.facts.length < 0.5 ? 1 : 1.5
  return met === 0 ? 1 : 1.5
}
// What to do about each thing a part does not have yet.
const TODO = {
  'A page of its own when something crashes': 'Add a page for when something crashes', 'A page of its own for a wrong address': 'Add a page for a wrong address',
  'Secret keys stay on the server': 'Move the secret keys to the server', 'Browser protections sent with every page': 'Add browser protections to every page',
  'A limit on how often one person can ask': 'Limit how often one person can ask', 'GitHub warns if a key is saved by mistake': 'Let GitHub warn you when a key is saved by mistake',
  'The app checks that a payment message is real': 'Check that payment messages are real', 'A run that failed says so': 'Let a failed background job say so',
  'Every change is built and checked by itself': 'Build and check every change automatically', 'Tests run on every change': 'Run tests on every change', 'A change that fails cannot go live': 'Stop a failed change from going live',
  'Answers read and sorted into good and bad': 'Read the AI’s answers and sort good from bad', 'The common mistakes are checked by themselves': 'Check the AI’s common mistakes automatically',
  'How to start it is written down': 'Write down how to start this project', 'A version others can get': 'Make a version other people can download', 'There are tests': 'Add a first automatic test',
  'You are told when it breaks': 'Get told when the app breaks', 'You can see how many people use it': 'See how many people use it',
}
const STANDS = { off: 'Not used here', none: 'Not yet', demo: 'Demo', nearly: 'Nearly ready', ready: 'Ready', plain: 'In use', own: 'On your Mac', unsure: 'Cannot tell' }
// The words on a part. A website's are its own; another kind brings the names that fit it.
const standWord = (scan, stand) => (!isSite(scan) && { demo: 'Works', nearly: 'Nearly there', own: 'Runs here' }[stand]) || STANDS[stand]
const partName = (real, id) => real.get(id)?.name ?? PARTS[id][0]
// One word for where a part stands. A tool for herself runs on her Mac, so being open to the world is not missing there.
function standOf(scan, one) {
  if (!one) return 'off'
  if (!isSite(scan)) {
    if (one.id === 'hosting' && !scan.structure.isForOthers) return 'own'
    if (one.facts?.every(fact => fact.is === null)) return 'unsure'
  }
  if (isSite(scan) && one.id === 'hosting' && scan.where !== 'live' && !isOnline(scan)) return 'own'
  const level = levelOf(one)
  return level === null ? 'plain' : level === 0 ? 'none' : level === 1 ? 'demo' : level === 1.5 ? 'nearly' : 'ready'
}

// Which part of the app most of these files belong to.
function partFinder(parts) {
  const partOf = path => {
    if (/(\.(test|spec)\.|^\.github|^tests?\/|^e2e\/)/.test(path)) return 'checks'
    if (/(^|\/)(api|route\.[jt]s)(\/|$)/.test(path)) return 'server'
    let best = null
    for (const one of parts.values()) for (const root of one.paths) if (isSame(path, root) && root.length > (best?.length ?? 0)) best = { id: one.id, length: root.length }
    return best?.id ?? null
  }
  return paths => {
    const tally = new Map()
    for (const id of paths.map(partOf).filter(Boolean)) tally.set(id, (tally.get(id) ?? 0) + 1)
    return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
}

// How many open changes and tasks each part still has, by the files they touch.
function openOn(scan, parts) {
  const most = partFinder(parts)
  const at = new Map()
  const inside = path => path.replace(new RegExp(`^${scan.project}/`), '')
  for (const paths of [...scan.prs.map(pr => pr.paths ?? []), ...(scan.tasks ?? []).filter(task => !task.isDone).map(task => (task.touches ?? []).map(inside))]) {
    const id = most(paths)
    if (parts.has(id)) at.set(id, (at.get(id) ?? 0) + 1)
  }
  return at
}

// Which part each agent is on: a checker is at Checks, a tester at the screens, a builder where the files it was told about are.
function agentsOn(state, parts) {
  const at = new Map()
  const most = partFinder(parts)
  const put = (id, who) => { if (parts.has(id)) at.set(id, [...new Set([...(at.get(id) ?? []), who])]) }
  for (const helper of state.helpers.filter(one => !one.isDone)) {
    const role = roleOf(helper)
    if (role === 'Checker') put('checks', role)
    else if (role === 'Tester') put('screens', role)
    else if (role === 'Builder') put(most(helper.prompt.match(/(?:src|app|lib|components|public|\.github|tests?)\/[\w./[\]-]+/g) ?? []), role)
  }
  if (hasChat !== false && state.isWorking) {
    const { groups } = sortTasks(state.scan.tasks ?? [], state.plan ?? [], inGoal(state))
    for (const task of groups.working) put(most((task.touches ?? []).map(path => path.replace(new RegExp(`^${state.scan.project}/`), ''))), 'Main agent')
  }
  return at
}

// Where the whole project is: the stages the scan worked out, the one she is in, and one sentence about it.
function stageBlock(scan) {
  const stages = scan.stages ?? []
  if (!stages.length) return ''
  const here = stages.findIndex(stage => !stage.isDone)
  const name = stages[here]?.name
  const isShown = stages.some(stage => stage.name === 'Online')
  const judged = (scan.structure?.parts ?? []).filter(one => one.facts)
  const ready = judged.filter(one => standOf(scan, one) === 'ready').length
  const built = scan.issues.total ? `${scan.issues.closed} of ${count(scan.issues.total, 'task')} ${scan.issues.closed === 1 ? 'is' : 'are'} done.` : ''
  const says = name === 'Plan' ? 'There is no written plan yet.'
    : !isSite(scan) ? kindSays(scan, name, ready, judged.length, built)
    : isShown && name === 'Build' ? `It is being built and nobody else can open it yet. ${built}`
    : isShown ? `Anyone can open it. ${name ? `${ready} of its ${judged.length} parts ${ready === 1 ? 'is' : 'are'} ready for many people.` : 'Every part is ready for many people.'} ${built}`
    : !name ? `It is a tool for you, and everything on its list is done. ${built}`
    : `It is a tool for you, on your Mac. ${built || 'It has no task list, so how far along it is cannot be seen.'}`
  return `<div class="stages"><ol>${stages.map((stage, index) => `<li class="${stage.isDone ? 'done' : index === here ? 'here' : ''}"${index === here ? ' aria-current="step"' : ''}><i>${stage.isDone ? icon('check') : ''}</i><b>${esc(stage.name)}</b>${index === here ? `<span>You are here</span>` : ''}</li>`).join('')}</ol><p>${isSite(scan) ? '' : `${kindLine(scan)} `}${says}</p></div>`
}

const kindLine = ({ kind, structure }) => (kind.kind === 'unknown' ? `Cannot tell what kind of project this is${structure ? ', so the map is a general one' : ''}.` : `This is ${kind.name}${kind.madeWith ? `, made with ${esc(kind.madeWith)}` : ''}.`)
// The sentence under the stages for a project that is not a website.
function kindSays(scan, name, ready, parts, built) {
  if (!scan.structure?.isForOthers) return !name ? `Everything on its list is done. ${built}` : `It is on your Mac, for you. ${built || 'It has no task list, so how far along it is cannot be seen.'}`
  if (name === 'Build') return `It is being built. ${openFact(scan) === null ? 'Whether others can get it cannot be seen from here; a link to the store in its README would show it.' : 'Nobody else can get it yet.'} ${built}`
  return `Others can get it. ${name ? `${ready} of its ${parts} parts ${ready === 1 ? 'is' : 'are'} ready for many people.` : 'Every part is ready for many people.'} ${built}`
}

// The one next thing, by the name it has on the Now page. Starting it, and everything after it, is there.
function nextLine(state, posts) {
  const { next } = openWork(state, posts)
  return next ? `<p class="next-one"><span class="soft">${next.isDoing ? 'Being done now' : 'Next'}</span><b>${esc(next.name)}</b><a class="link go" href="#now">Open it on Now</a></p>` : ''
}

// How to read the drawing, in the order a visitor's request travels.
function readingBlock(scan, real) {
  const asks = ['ai', 'outside', 'login', 'payments', 'email', 'files', 'data'].filter(id => real.has(id)).map(id => PARTS[id][0])
  const road = real.has('server') ? `A visitor opens Screens. What they ask passes Safety and reaches the Server${asks.length ? `, which turns to ${asks.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}.` : 'A visitor opens Screens, and Safety protects them. There is no server behind it.'
  if (!isSite(scan)) {
    const names = ['arts', 'ai', 'data'].filter(id => real.has(id)).map(id => `“${partName(real, id)}”`).join(', ').replace(/, ([^,]*)$/, ' and $1')
    const way = `It begins at “${esc(partName(real, 'screens'))}” and reaches “${esc(partName(real, 'server'))}”${names ? `, which uses ${esc(names)}` : ''}.`
    return readingTip(way, real.has('quality') ? '<dt>Below it</dt><dd>Whether the AI answers well.</dd>' : '')
  }
  return readingTip(road, '<dt>Below it</dt><dd>What tells you how the app is doing.</dd>')
}
function readingTip(road, below) {
  return `<div class="tip by-consultant reading"><div class="badge">${icon(roleIcon.consultant)}</div><div class="tip-body"><div class="role">${roleName.consultant} · how to read the map</div>
    <dl><dt>Inside the box</dt><dd>${road}</dd><dt>Above it</dt><dd>What a change goes through before it gets in.</dd>${below}</dl></div></div>`
}

// The consultant's notes: one for each numbered part on the drawing. What it is, why it matters, and what stands or is missing.
function notesBlock(scan, real, ids) {
  const marks = { true: ['ok', 'check'], false: ['', 'ring'], null: ['', 'help'] }
  const row = fact => `<li class="${marks[fact.is][0]}">${icon(marks[fact.is][1])}<span>${esc(fact.text)}${fact.is === null ? ' <em>cannot tell from here</em>' : fact.is === false ? ' <em>not yet</em>' : ''}</span></li>`
  return `<ol class="part-notes">${ids.map((id, index) => {
    const one = real.get(id)
    const stand = standOf(scan, one)
    const facts = stand === 'own' ? [] : one?.facts ?? []
    const about = stand === 'own' ? 'It runs on your Mac. There is no public address, and it does not need one.' : one?.about ?? PARTS[id][1]
    const why = stand === 'own' ? '' : one ? one.why ?? WHY[id] ?? '' : `An app needs it ${PARTS[id][2]}.`
    const order = [true, false, null]
    return `<li id="note-${id}" class="${stand}${part === id ? ' picked' : ''}"><i>${index + 1}</i>
      <div class="says-it"><h3>${esc(partName(real, id))}<span class="stand ${stand}">${standWord(scan, stand)}</span></h3><p>${esc(about)}</p>${why ? `<p class="soft">${esc(why)}</p>` : ''}</div>
      ${facts.length ? `<ul class="marks">${[...facts].sort((a, b) => order.indexOf(a.is) - order.indexOf(b.is)).map(row).join('')}</ul>` : ''}</li>`
  }).join('')}</ol>`
}

function structurePage(state, posts) {
  const { scan } = state
  const found = scan.structure
  if (found === undefined) return '<section><h2>Structure</h2><p class="empty">Reading the project. It shows here after the next look at the code.</p></section>'
  if (!found) return `<section><h2>Structure</h2>${stageBlock(scan)}${nextLine(state, posts)}<p class="empty">${isSite(scan) ? 'This project has no web pages, so there is no app to draw.' : 'There is no code in this project, so there is nothing to draw.'}</p></section>`
  const real = new Map(found.parts.map(one => [one.id, one]))
  // The full list is a website's; another kind shows its own parts only.
  const full = isFull() && isSite(scan)
  const shown = Object.keys(PARTS).filter(id => (full && id !== 'arts') || real.has(id))
  const on = id => shown.includes(id)
  if (part !== null && !on(part)) part = null
  const agents = agentsOn(state, real)
  const waiting = openOn(scan, real)

  // Where each part is drawn. What the server uses stands in one column; saved data is last, beside the jobs that refresh it.
  const W = 150, H = 50, STEP = 64, TOP = 128
  const used = ['arts', 'ai', 'outside', 'login', 'payments', 'email', 'files', 'data'].filter(on)
  // Without a Safety door the server stands in its place, and what it uses moves up beside it.
  const S = on('safety') ? 524 : 300, U = S + 240
  const rows = Math.max(on('jobs') ? 2 : 1, used.length)
  const middle = on('jobs') ? Math.floor((rows - 1) / 2) : (rows - 1) / 2
  const y = row => TOP + 46 + row * STEP
  const at = { you: [20, 16], checks: [300, 16], screens: [76, y(middle)], safety: [300, y(middle)] }
  if (on('server')) at.server = [S, y(middle)]
  if (on('jobs')) at.jobs = [S, y(rows - 1)]
  used.forEach((id, index) => { at[id] = [U, y(rows - used.length + index)] })
  const right = on('server') ? (used.length || on('safety') ? U + 192 : S + W + 22) : 476
  const bottom = y(rows - 1) + H + 22
  const low = bottom + 46
  if (on('watching')) at.watching = [300, low]
  if (on('quality')) at.quality = [U, low]
  const height = on('watching') || on('quality') ? low + H + (on('quality') ? 40 : 16) : bottom + 16
  const mid = id => at[id][1] + H / 2

  const path = (from, to) => {
    if (from === 'checks') return `M375 66V${TOP - 2}`
    if (from === 'hosting') return `M375 ${bottom}V${low - 2}`
    if (from === 'ai') return `M${U + W} ${mid('ai')}H${U + 172}V${low + H / 2}H${U + W + 2}`
    if (from === 'jobs') return `M${S + W} ${mid('jobs') + 8}H${U - 2}`
    if (from === 'server') return mid(to) === mid('server') ? `M${S + W} ${mid('server')}H${U - 2}` : `M${S + W} ${mid('server')}H${S + 180}V${mid(to) - (to === 'data' && on('jobs') ? 8 : 0)}H${U - 2}`
    return `M${at[from][0] + W} ${mid(from)}H${at[to][0] - 2}`
  }
  const word = (from, to) => {
    if (from === 'checks') return [385, 100]
    if (from === 'hosting') return [385, low - 14]
    if (from === 'ai') return [U + 166, bottom + 30, 'end']
    if (from === 'jobs') return [S + 156, mid('jobs') + 24]
    if (from === 'server') return [S + 186, mid(to) - (to === 'data' && on('jobs') ? 14 : 6)]
    return [(at[from][0] + W + at[to][0]) / 2, mid(from) - 8, 'middle']
  }
  const isReal = id => real.has(id)
  const near = new Set([part])
  const line = (d, from, to, says) => {
    const isLit = from === part || to === part
    if (isLit) { near.add(from); near.add(to) }
    return `<path class="way${isLit ? ' lit' : ''}${(isReal(from) || from === 'you') && (isReal(to) || to === 'you') ? '' : ' off'}" d="${d}" marker-end="url(#tip-${isLit ? 'lit' : 'way'})"/>${says ? `<text class="says" x="${says[1][0]}" y="${says[1][1]}" text-anchor="${says[1][2] ?? 'start'}">${says[0]}</text>` : ''}`
  }
  const back = (id, from) => line(from, id, 'you', null)
  const ways = [
    line('M170 41H298', 'you', 'checks', ['sends a change', [235, 33, 'middle']]),
    ...(on('safety') ? LINKS : [['screens', 'server', 'asks'], ...LINKS]).filter(([from, to]) => on(from) && on(to)).map(([from, to, says]) => line(path(from, to), from, to, [says, word(from, to)])),
    ...(on('watching') ? [back('watching', `M300 ${low + H / 2}H40V68`)] : []),
    ...(on('quality') ? [back('quality', `M${U + 75} ${low + H}V${low + H + 20}H40V68`)] : []),
  ].join('')
  // Numbers follow the road a request takes, and each one has its note under the drawing.
  const ids = ['screens', 'safety', 'server', 'jobs', ...used, 'hosting', 'checks', 'watching', 'quality'].filter(on)
  const mark = (id, x, top) => `<g class="num"><circle cx="${x}" cy="${top}" r="10"/><text x="${x}" y="${top + 4}" text-anchor="middle">${ids.indexOf(id) + 1}</text></g>`
  const nowOn = id => agents.get(id)?.join(', ') ?? (waiting.has(id) ? 'being built' : '')
  const classes = (id, stand) => `part ${stand}${near.has(id) ? ' near' : ''}${part === id ? ' picked' : ''}${nowOn(id) ? ' building' : ''}${agents.has(id) ? ' busy' : ''}`
  const node = id => {
    const [x, top] = at[id]
    if (id === 'you') return `<g class="part plain you"><rect x="${x}" y="${top}" width="${W}" height="${H}" rx="14"/><text x="${x + W / 2}" y="${top + 30}" text-anchor="middle">You and agents</text></g>`
    const stand = standOf(scan, real.get(id))
    const now = nowOn(id)
    return `<g class="${classes(id, stand)}" data-part="${id}" tabindex="0" role="button" aria-label="${esc(partName(real, id))}, ${standWord(scan, stand)}${now ? `, ${now}` : ''}">
      <rect x="${x}" y="${top}" width="${W}" height="${H}" rx="14"/><text x="${x + W / 2}" y="${top + 21}" text-anchor="middle">${esc(partName(real, id))}</text><text class="word" x="${x + W / 2}" y="${top + 39}" text-anchor="middle">${now || standWord(scan, stand)}</text>${mark(id, x + 2, top + 2)}</g>`
  }
  const home = standOf(scan, real.get('hosting'))
  const house = `<g class="${classes('hosting', home)} house" data-part="hosting" tabindex="0" role="button" aria-label="${esc(partName(real, 'hosting'))}, ${standWord(scan, home)}">
    <rect x="56" y="${TOP}" width="${right - 56}" height="${bottom - TOP}" rx="22"/><text x="76" y="${TOP + 27}">${esc(partName(real, 'hosting'))}</text><text class="word" x="${isSite(scan) ? 136 : 76 + partName(real, 'hosting').length * 8 + 8}" y="${TOP + 27}">${nowOn('hosting') || standWord(scan, home)}</text>${mark('hosting', 62, TOP + 4)}</g>`
  const drawn = ['you', ...shown.filter(id => id !== 'hosting')]
  const tip = kind => `<marker id="tip-${kind}" class="${kind}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>`
  const wide = Math.max(right + 4, on('server') && on('safety') ? 960 : 510)
  return `
    <section class="structure">
      <div class="git-head"><h2>Structure</h2>${isSite(scan) ? `<div class="views"><a href="#structure"${full ? '' : ' class="on" aria-current="true"'}>This app</a><a href="#structure/full"${full ? ' class="on" aria-current="true"' : ''}>Full structure</a></div>` : ''}</div>
      ${stageBlock(scan)}${nextLine(state, posts)}
      ${readingBlock(scan, real)}
      <div class="map"><svg viewBox="0 0 ${wide} ${height}" style="max-width:${wide * 1.09}px;min-width:${Math.min(wide, 820)}px" role="group" aria-label="The parts of ${esc(scan.project)} and how they connect"><defs>${tip('way')}${tip('lit')}</defs>${house}${ways}${drawn.map(node).join('')}</svg></div>
      <div class="scale"><span><i class="ready"></i>${isSite(scan) ? 'Ready for many people' : 'Nothing is missing'}</span><span><i class="demo"></i>${isSite(scan) ? 'Works, not ready for many people yet' : 'Works, or cannot be told from here'}</span><span><i class="none"></i>Not there yet</span><span><i class="building"></i>Being built now</span>${full ? '<span class="soft">Grey text: not used here</span>' : ''}</div>
      ${notesBlock(scan, real, ids)}
    </section>`
}

function pickPart(id) {
  part = id
  if (lastState) draw(lastState)
  document.querySelector(`[data-part="${id}"]`)?.focus({ preventScroll: true })
  document.getElementById(`note-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

// The Tests page: who tried the site, what broke, and (for a project with AI output) how the AI answered.
const CAST = ['Maya, rushed recruiter on a phone', 'Sam, taps everything', 'Lin, reads every link', 'Omar, slow network', 'Ivy, keyboard only']

function testerCards(list) {
  if (!list.length) return '<p class="empty">No test users have started yet.</p>'
  const pill = { waiting: 'waiting', running: 'working', done: 'done', 'could-not-test': 'needs' }
  // Its words are too long to stand beside the name, so they stand where the number found would.
  const cards = list.map((tester, index) => {
    const status = pill[tester.status] ? tester.status : 'waiting'
    const name = String(tester.name ?? `Tester ${index + 1}`)
    return `
      <div class="card tester${fresh(keyOf('tester', tester, index))}">
        <div class="thead"><span class="face f-${(index % 5) + 1}${status === 'running' ? ' is-on' : ''}">${esc(name.trim().charAt(0).toUpperCase())}</span><b>${esc(name)}</b>
          ${status === 'could-not-test' ? '' : `<span class="state ${pill[status]}">${status}</span>`}</div>
        ${tester.persona ? `<div class="persona" title="${esc(tester.persona)}">${esc(tester.persona)}</div>` : ''}
        ${tester.method ? `<div class="soft">${esc(tester.method)}</div>` : ''}
        <div class="meta">${status === 'could-not-test' ? `<span class="state ${pill[status]}">could not test</span>` : `found ${Number(tester.found) || 0}`}</div>
      </div>`
  })
  return `<div class="testers">${cards.join('')}</div>`
}

function failureRows(list, total) {
  if (!list.length) return '<p class="empty">No problems found so far.</p>'
  const pill = { found: ['found', 'Found'], fixing: ['fixing', 'Fixing'], fixed: ['fixed', 'Fixed'], 'needs-you': ['needs', 'Needs you'] }
  const rows = list.map((failure, index) => {
    const key = keyOf('fail', failure, index)
    const names = failure.testers ?? []
    const count = failure.seen ?? names.length
    const seen = total ? `${count} of ${total} testers` : `${count} ${count === 1 ? 'tester' : 'testers'}`
    const [look, word] = pill[failure.status] ?? pill.found
    const status = failure.status === 'fixed' && failure.fix ? `${word} · ${failure.fix}` : word
    const example = String(failure.example ?? '')
    return `
      <details class="fail${fresh(key)}" ${keep(key)}>
        <summary class="f-grid">
          <span class="issue"><b>${failure.severity === 'high' ? '<i class="sev" title="High severity"></i>' : ''}${esc(failure.title)}</b>${failure.where ? `<span class="soft">${esc(failure.where)}</span>` : ''}</span>
          <span class="soft" title="${esc(names.join(', '))}">${esc(seen)}</span>
          <span class="one soft">${esc(example)}</span>
          <span class="state ${look}" title="${esc(status)}">${esc(status)}</span>${chev}
        </summary>
        <pre class="told">${esc(example || 'No example recorded.')}</pre>
      </details>`
  })
  return `
    <div class="cols f-grid meta"><span>Issue</span><span>Seen</span><span>Example</span><span>Status</span><span></span></div>
    ${rows.join('')}`
}

function analysis(ai, traces) {
  const evidence = (ai.evidence ?? []).map(line => String(line).trim().replace(/\.$/, '')).filter(Boolean)
  const rows = traces.map((trace, index) => {
    const key = keyOf('trace', trace, index)
    const isBad = trace.verdict === 'bad'
    return `
      <details class="trace${fresh(key)}" ${keep(key)}>
        <summary class="t-grid">
          <b>${esc(trace.tester)}</b><span class="clamp">${esc(trace.input)}</span><span class="clamp">${esc(trace.output)}</span>
          <span class="state ${isBad ? 'bad' : 'fixed'}">${isBad ? 'bad' : 'ok'}</span><span class="clamp soft">${esc(trace.note)}</span>${chev}
        </summary>
      </details>`
  })
  return `
    <h2 class="sub">Error analysis<span class="count">${traces.length || ''}</span></h2>
    <p class="soft lede">This project uses AI${evidence.length ? `: ${esc(evidence.join(', '))}` : ''}.</p>
    ${rows.length ? `<div class="cols t-grid meta"><span>Tester</span><span>Asked</span><span>Answered</span><span>Verdict</span><span>Note</span><span></span></div>${rows.join('')}` : '<p class="empty">No traces recorded yet.</p>'}`
}

function testsPage(run, ai) {
  const hasAi = ai?.has === true
  const tail = hasAi ? analysis(ai, run?.traces ?? []) : '<p class="meta tail">Error analysis appears here when a project has AI output.</p>'
  if (!run) {
    return `
      <section class="tests">
        <h2>Test users</h2>
        <p class="empty">No test run yet. Ask the main agent to test the site and the test users will appear here.</p>
        <p class="soft">${CAST.map(esc).join(' · ')}</p>
        ${tail}
      </section>`
  }
  const testers = run.testers ?? []
  const able = testers.filter(one => one.status !== 'could-not-test')
  const isOver = testers.length > 0 && testers.every(one => ['done', 'could-not-test'].includes(one.status))
  const missed = run.notChecked?.length ? run.notChecked : ['Nobody wrote this down.']
  const failures = run.failures ?? []
  const when = [run.target, run.ranAt ? day(String(run.ranAt).slice(0, 10)) : ''].filter(Boolean).join(' · ')
  return `
    <section class="tests">
      <h2${when ? ' class="titled"' : ''}>Test users</h2>
      ${when ? `<div class="meta lede">Tested ${esc(when)}</div>` : ''}
      ${testerCards(testers)}
      ${isOver ? `<div class="proof"><dl><div><dt>Not checked</dt><dd>${missed.map(line => `<span>${esc(line)}</span>`).join('')}</dd></div></dl></div>` : ''}
      <h2 class="sub">Failure modes<span class="count">${failures.length || ''}</span></h2>
      ${testers.length && !able.length && !failures.length ? '<p class="empty">Nobody could test, so this says nothing about the site.</p>' : failureRows(failures, able.length)}
      ${tail}
    </section>`
}

// Why I built this: her reasons and what she borrowed (why.md), then whether Vibe Team is worth it. About the tool, not about the project on show.
let why = ''
let reviews = {}

// The five problems Vibe Team was built for, on one sheet of glass floating over the review: does it really solve them?
function problemNotes(review) {
  const asked = reviews['vibe-team']?.problems ?? []
  const notes = review?.problems ?? asked.map(one => ({ title: one.title }))
  if (!notes.length) return ''
  return `
    <div class="notes-light" aria-hidden="true"></div>
    <aside class="notes" aria-label="Original problems">
      <div class="meta notes-head">Original problems</div>
      ${notes.map((one, index) => {
        const parts = one.parts ?? []
        const done = parts.filter(part => part.isDone).length
        const word = parts.length ? `${done} of ${parts.length}` : 'Not assessed'
        const look = !parts.length ? 'a-none' : done === parts.length ? 'a-yes' : done ? 'a-part' : 'a-no'
        const rows = parts.map(part => `<li class="${part.isDone ? 'ok' : ''}">${icon(part.isDone ? 'check' : 'ring')}<span>${esc(part.text)}</span></li>`).join('')
        return `<div class="note"><span class="num">${index + 1}</span><div><div class="note-top"><b>${esc(one.title)}</b><span class="state ${look}">${word}</span></div>${rows ? `<ul class="marks small">${rows}</ul>` : ''}</div></div>`
      }).join('')}
    </aside>`
}

// The sheet glides in when she opens the page, and does not do it again on later updates.
let hasArrived = false
function arrive() {
  const sheet = document.querySelector('.notes')
  if (page() !== 'why') hasArrived = false
  if (page() !== 'why' || hasArrived || !sheet) return
  hasArrived = true
  if (isCalm.matches) return
  sheet.animate(
    [{ opacity: 0, transform: 'translate(56px, -10px) scale(.97)' }, { opacity: 1, transform: 'none' }],
    { duration: 760, easing: 'cubic-bezier(.2, .9, .25, 1)' },
  )
}

function whyPage(review) {
  const [, ...sections] = why.split(/^## /m)
  const told = sections.map(one => { const [title, ...rest] = one.split('\n'); return `<h2 class="sub">${esc(title)}</h2><div class="told-why">${plain(rest.join('\n'))}</div>` }).join('')
  const side = (row, name) => `<span class="${row.better === name ? 'wins' : ''}" data-side="${name === 'with' ? 'With' : 'Without'}">${esc(row[name])}${row.better === name ? icon('check') : ''}</span>`
  const compare = (review?.compare ?? []).map(row => `<div class="vs"><b>${esc(row.what)}</b>${side(row, 'without')}${side(row, 'with')}</div>`).join('')
  const friction = (review?.friction ?? [])
    .map(item => `<div class="snag"><b>${esc(item.text)}</b>${item.note ? `<div class="soft">${esc(item.note)}</div>` : ''}${item.by === 'you' ? `<div class="meta">Reported by you${item.at ? ` · ${esc(day(item.at))}` : ''}</div>` : ''}</div>`)
    .join('')
  return `
    <div class="review">
      <section>
        <a class="link" href="#review">Back to Memory</a>
        <h2 class="titled">Why I built this</h2>
        ${told || '<p class="empty">Not written yet.</p>'}
        <h2 class="sub">Assessment</h2>
        <p class="lede">${review?.verdict ? `<b>${esc(review.verdict)}</b> ${esc(review.reason)}` : 'Not assessed.'}</p>
        ${compare ? `<div class="vs vs-head meta"><span></span><span>Without Vibe Team</span><span>With Vibe Team</span></div>${compare}
        ${review.basis ? `<p class="meta basis">${esc([review.basis, review.at ? day(review.at) : ''].filter(Boolean).join(' · '))}</p>` : ''}` : ''}
        ${review?.good?.length ? `<h2 class="sub">Benefits</h2><ul class="marks good">${review.good.map(text => `<li>${icon('check')}<span>${esc(text)}</span></li>`).join('')}</ul>` : ''}
        <h2 class="sub">Friction</h2>
        <p class="soft">Problems with Vibe Team itself.</p>
        ${friction || '<p class="empty">No problems recorded. Report one in a chat to add it.</p>'}
        ${review?.past?.length ? `<p class="soft past">Resolved: ${esc(review.past.join(' · '))}</p>` : ''}
      </section>
      ${problemNotes(review)}
    </div>`
}

// What runs in the cloud while she is away. The Coordinator writes it; the page only shows it.
let overnight = {}
const nightWords = { working: ['in the cloud', 'working'], ready: ['ready', 'done'], stuck: ['needs you', 'needs'] }
function nightEnd(one) {
  const [word, look] = nightWords[one.status] ?? nightWords.working
  const open = /^https:\/\//.test(one.url ?? '') ? `<a class="link" href="${esc(one.url)}" target="_blank" rel="noopener">${one.status === 'ready' ? 'Open the preview' : 'Open it'}</a>` : ''
  return `${open}<span class="state ${look}">${word}</span>`
}
// The points she can go back to: one for each choice the cloud made by itself. Every one is a whole, working result.
function versionRows(scan, one) {
  const versions = Array.isArray(one.versions) ? one.versions : []
  if (versions.length < 2 || !Number.isInteger(one.pr)) return ''
  const now = Number.isInteger(one.current) ? one.current : versions.length
  return versions.map((version, index) => {
    const number = index + 1
    const key = `version-${one.pr}:${number}`
    const copy = `In ${scan.path}: go back to version ${number} of pull request #${one.pr}, "${version.name}". Keep every other version, and do not merge.`
    const look = /^https:\/\//.test(version.url ?? '') ? `<a class="link" href="${esc(version.url)}" target="_blank" rel="noopener">Look</a>` : ''
    const end = number === now ? '<span class="state done">this one now</span>'
      : `<button class="btn small"${off(sent.has(key))} data-act="version" data-post="${key}" data-copy="${esc(copy)}">${sent.has(key) ? 'Sent' : 'Go back to this'}</button>`
    return `<li class="task version"><div class="what"><b>Version ${number}: ${esc(version.name)}</b>${version.note ? `<span class="soft">${esc(version.note)}</span>` : ''}</div>${look}${end}</li>`
  }).join('')
}
async function loadOvernight() {
  try {
    const reply = await fetch('overnight.json')
    const found = reply.ok ? await reply.json() : {}
    if (JSON.stringify(found) === JSON.stringify(overnight) || isHeld()) return
    // The cloud's results changed, for example she went back: every version can be pressed again.
    if (Object.keys(overnight).length) [...sent.keys()].filter(key => key.startsWith('version-')).forEach(key => sent.delete(key))
    overnight = found
    if (lastState) draw(lastState)
  } catch {
    // Being written right now: the next look finds it.
  }
}

async function loadReviews() {
  try {
    const [found, text] = await Promise.all([fetch('reviews.json').then(one => one.json()), fetch('why.md').then(one => (one.ok ? one.text() : ''))])
    if ((JSON.stringify(found) === JSON.stringify(reviews) && text === why) || isHeld()) return
    reviews = found
    why = text
    if (lastState) draw(lastState)
  } catch {
    // No reviews yet, or one is being written: the next look finds it.
  }
}

function pick(id) {
  picked = id
  turnGit()
}

// Draws only the top again, so opening the project list does not restart the page below it.
function redrawTop(focus) {
  const top = document.querySelector('.top')
  if (!top || !lastState) return
  fill('top', strip(lastState.scan, lastState.stepNote, lastState.projects ?? []))
  if (focus) document.querySelector(focus)?.focus()
}

// The page has three parts. One whose content did not change is left alone: its buttons stay put under
// the pointer and its motion runs on instead of starting again.
const filled = {}
function fill(part, html) {
  if (filled[part] === html) return false
  filled[part] = html
  document.getElementById(part).innerHTML = html
  return true
}

const isCalm = matchMedia('(prefers-reduced-motion: reduce)')
function rise(node) {
  if (!node || isCalm.matches) return
  node.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2, .7, .2, 1)' })
}

function closeSwitcher(isFocusBack) {
  if (!switcher.isOpen) return
  switcher.isOpen = false
  redrawTop(isFocusBack ? '[data-switch]' : null)
}

// She picked a project in the list, or went back while another was still opening. Shown at once; the last pick wins.
async function watch(name) {
  switcher.isOpen = false
  switcher.note = ''
  if (!lastState) return
  const isBack = name === lastState.scan.project
  if (isBack && !switcher.pending) return redrawTop('[data-switch]')
  switcher.want = name
  switcher.pending = isBack ? null : name
  switcher.since = Date.now()
  redrawTop('[data-switch]')
  await askSwitch(name)
}

// A chat that is awake makes the switch; without one the page's own server does, and answers when it is done.
async function askSwitch(name) {
  switcher.sentAt = Date.now()
  let answer = null
  try {
    answer = await (await fetch('act', { method: 'POST', body: JSON.stringify({ kind: 'watch', project: name }), signal: AbortSignal.timeout(40_000) })).json()
  } catch {
    answer = { ok: false, why: 'the page could not reach its server' }
  }
  // She picked something else while this one was on its way.
  if (switcher.want !== name) return
  if (answer.ok) return refresh()
  stopSwitch(answer.why)
}

function stopSwitch(why) {
  const name = switcher.pending
  switcher.pending = null
  switcher.want = null
  if (!name) return
  switcher.note = `Couldn’t open ${name}${why ? `: ${why}` : ''}. Still on ${lastState?.scan.project ?? 'the same project'}.`
  redrawTop(null)
}

// Says how long it has taken, without drawing the pill again.
function tellWait() {
  const line = document.querySelector('[data-wait]')
  if (!line) return
  const spent = Date.now() - switcher.since
  line.textContent = spent < usualSwitch() + 1500 ? `About ${seconds(usualSwitch())}` : `Taking longer than usual: ${seconds(spent)}`
}

let drawnFor = null
let drawnPage = null

function draw(state) {
  const { scan } = state
  scopeTo(scan.project)
  if (switcher.pending === scan.project) {
    localStorage.setItem('switch-ms', Math.min(Date.now() - switcher.since, 30_000))
    switcher.pending = null
  }
  const posts = state.posts.filter(post => !skipped.has(post.id))
  const counts = {
    now: posts.filter(post => post.kind === 'decision' && !post.answered).length,
    git: 0,
    tests: (state.tests?.failures ?? []).filter(failure => failure.status !== 'fixed').length,
    review: 0,
  }
  const views = {
    now: () => nowPage(state, posts),
    structure: () => structurePage(state, posts),
    git: () => project(state) + checksBlock(state.checks),
    tests: () => testsPage(state.tests ?? null, scan?.ai),
    review: () => memoryBlock(state, posts),
    why: () => whyPage(reviews['vibe-team']),
  }
  // A redraw while she is looking at older history must not throw her back to the newest end.
  const before = document.querySelector('.stage')
  const looked = before && before.scrollLeft + before.clientWidth < before.scrollWidth - 4 && drawnFor === scan.project ? before.scrollLeft : null
  const isOther = drawnFor !== null && drawnFor !== scan.project
  const view = isSheets() ? 'sheets' : page()
  const isTurned = drawnPage !== null && drawnPage !== view
  drawnFor = scan.project
  drawnPage = view
  fill('top', strip(scan, state.stepNote, state.projects ?? []))
  markTab(fill('tabs', tabs(counts)))
  // Where she had moved the map to on a narrow screen stays.
  const slid = document.querySelector('.map')?.scrollLeft ?? 0
  let isDrawn = false
  let isGitDrawn = false
  if (isSheets()) {
    // Typing in Memory's search box survives a redraw of the page around it.
    const typing = document.activeElement?.matches?.('[data-mem-search]') ? document.activeElement.selectionStart : null
    const isLaid = fill('body', SHEETS)
    if (isLaid) PAGES.forEach(name => delete filled[`sheet-${name}`])
    const drawn = Object.fromEntries(PAGES.map(name => [name, fill(`sheet-${name}`, views[name]())]))
    isDrawn = drawn.structure
    isGitDrawn = drawn.git
    if (typing !== null && drawn.review) {
      const box = document.querySelector('[data-mem-search]')
      box?.focus({ preventScroll: true })
      box?.setSelectionRange(typing, typing)
    }
    if (isLaid) land()
  } else {
    isDrawn = fill('body', views[page()]())
  }
  fold()
  if (isDrawn && slid && !isOther) document.querySelector('.map')?.scrollTo({ left: slid, behavior: 'instant' })
  if (isOther) rise(document.querySelector('.live'))
  if (isOther || (isTurned && !isSheets())) rise(document.querySelector('#body > .review > section') ?? document.getElementById('body'))
  arrive()
  remember(posts.map(post => post.id))
  if (isSheets() && state.tests) {
    const ids = (kind, list) => (list ?? []).map((item, index) => keyOf(kind, item, index))
    remember([...ids('tester', state.tests.testers), ...ids('fail', state.tests.failures), ...ids('trace', state.tests.traces)])
  }
  // Once the Coordinator has answered a post, its sent mark is no longer needed.
  state.posts.filter(post => post.answered).forEach(post => sent.delete(post.id))
  // The chat took the part up: if it is left again, the button works again.
  if (state.isWorking) for (const goal of openGoals(state)) goal.parts.forEach((part, index) => part.status === 'doing' && sent.delete(`goal-${goal.id}:${index + 1}`))
  if (isGitDrawn) {
    settleGit(looked ?? null, false)
  }
}

// A redraw replaces every button, so one that lands between press and release would lose the click.
// While something is pressed or being sent, the page waits; it catches up right after.
let isPressing = false
let sending = 0
const isHeld = () => isPressing || sending > 0

function release() {
  if (!isPressing) return
  // The click arrives just after the release: let it through before drawing again.
  setTimeout(() => {
    isPressing = false
    refresh()
  }, 50)
}
const press = event => { if (event.target.closest?.('button, a, summary, [data-branch], [data-part]')) isPressing = true }
document.addEventListener('pointerdown', press)
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', release)
document.addEventListener('keydown', event => { if (event.key === ' ' || event.key === 'Enter') press(event) })
window.addEventListener('keyup', release)
window.addEventListener('blur', release)

async function refresh() {
  if (switcher.want && Date.now() - switcher.since > SWITCH_WAIT_MS) stopSwitch('it took too long')
  else if (switcher.pending && Date.now() - switcher.sentAt > SWITCH_AGAIN_MS) void askSwitch(switcher.pending)
  tellWait()
  const old = document.querySelector('[data-age]')
  if (old && lastState) old.textContent = age(lastState.scan)
  try {
    const state = await (await fetch(`state.json?${Date.now()}`)).json()
    if (state.updatedAt === lastUpdate || isHeld()) return
    // On its way to another project: what still arrives about a different one is not drawn.
    if (switcher.want && state.scan.project !== switcher.want) return
    // Going back leaves a short while in which the project she left can still arrive.
    if (switcher.want && (switcher.pending || Date.now() - switcher.since > 8000)) switcher.want = null
    lastUpdate = state.updatedAt
    lastState = state
    draw(state)
  } catch {
    if (!lastState) fill('body', '<p class="empty">No project connected. In a chat, say “vibe coding, open the panel” to connect one.</p>')
  }
}

// "toggle" does not bubble, so it is caught on the way down.
document.addEventListener('toggle', event => {
  const key = event.target.dataset?.keep
  if (!key) return
  if (event.target.open) opened.add(key)
  else opened.delete(key)
}, true)

window.addEventListener('resize', () => markTab(true))
document.fonts?.ready.then(() => markTab(true))
window.addEventListener('hashchange', () => {
  if (!lastState) return
  draw(lastState)
  if (isSheets()) go(page(), false)
})

// Tell the Coordinator which button was pressed. True only when a chat is there to take it.
async function send(button) {
  const { act, post, choice } = button.dataset
  if (!act) return false
  const body = { kind: act }
  if (post) body.postId = post
  if (act === 'choice') body.choice = Number(choice)
  // Another chat can be switching project just now: the press is about what she sees.
  if (lastState) body.shown = lastState.scan.project
  try {
    const answer = await fetch('act', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(9000) })
    return answer.ok && (await answer.json()).ok === true
  } catch {
    return false
  }
}

const markSent = (key, value) => {
  sent.set(key, value)
  sessionStorage.setItem(`sent:${scope}`, JSON.stringify([...sent]))
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && switcher.isOpen) closeSwitcher(true)
  const piece = (event.key === 'Enter' || event.key === ' ') && event.target.closest?.('[data-part]')
  if (piece) {
    event.preventDefault()
    pickPart(piece.dataset.part)
  }
})

document.addEventListener('click', async event => {
  if (event.target.closest('[data-switch]')) {
    switcher.isOpen = !switcher.isOpen
    switcher.note = ''
    return redrawTop('[data-switch]')
  }
  const row = event.target.closest('[data-watch]')
  if (row) return watch(row.dataset.watch)
  // A click anywhere else closes the project list, and still does what it was for.
  if (!event.target.closest('.switcher .pop')) closeSwitcher(false)
  const branch = event.target.closest('[data-branch]')
  if (branch) return pick(branch.dataset.branch)
  const piece = event.target.closest('[data-part]')
  if (piece) return pickPart(piece.dataset.part)
  const button = event.target.closest('button')
  if (!button || button.disabled) return
  // While the panel is moving to another project, what is on screen is the old one: no press is sent about it.
  if (switcher.pending) return
  // The advice record is written by the Vibe Team mod when it accepts the press (choice, Do it, Not now),
  // never from here: two writers made two rows for one press.
  if (button.dataset.skip) {
    send(button)
    skipped.add(button.dataset.skip)
    localStorage.setItem(`skipped:${scope}`, JSON.stringify([...skipped]))
    if (lastState) draw(lastState)
    return
  }
  if (!button.dataset.copy) return
  const { act, post } = button.dataset
  // Shows at once that the press was taken, and a second press does not send it twice.
  if (button.classList.contains('sending')) return
  button.classList.add('sending')
  sending += 1
  const isSent = await send(button)
  sending -= 1
  button.classList.remove('sending')
  if (!isSent) await navigator.clipboard.writeText(WAKE + button.dataset.copy).catch(() => null)
  const box = button.closest('.card, .tip-body')
  const isChoice = box && button.classList.contains('btn') && !button.classList.contains('ghost')
  if (isChoice) {
    box.querySelectorAll('.btn').forEach(other => other.classList.remove('picked', 'main'))
    button.classList.add('picked')
  }
  if (isSent) {
    // An answer closes the whole item; asking for an explanation only rests that one button.
    if (act === 'explain') button.disabled = !button.dataset.again
    else if (box) box.querySelectorAll('button').forEach(other => (other.disabled = !other.dataset.again))
    else button.disabled = true
    if (act === 'choice') markSent(post, Number(button.dataset.choice))
    else if (act === 'do' || act === 'task' || act === 'part' || act === 'version' || act === 'undo' || act === 'shots' || act === 'compare') markSent(post, 'do')
    else if (act === 'sync' || act === 'tidy') markSent(act, true)
  }
  const note = box?.querySelector('.copied')
  if (note) {
    note.textContent = !isSent ? NO_CHAT : act === 'explain' ? EXPLAINING : lastState?.isWorking ? SENT_BUSY : SENT
    note.classList.remove('still')
    note.classList.add('on')
  } else if (isSent) {
    button.textContent = 'Sent'
  } else {
    const was = button.textContent
    button.textContent = 'Copied'
    setTimeout(() => (button.textContent = was), 1600)
  }
})

// Nothing was done with these presses (another project came on show, or it could not be read): their buttons work again, and a card hidden by "Not now" is back.
function unlock(refused) {
  const key = one => `${one.at} ${one.id}`
  const before = list(sessionStorage.getItem('unlocked'))
  const news = refused.filter(one => !before.includes(key(one)))
  if (!news.length) return
  for (const { project, id } of news)
    for (const [store, name, of] of [[sessionStorage, `sent:${project}`, one => one[0]], [localStorage, `skipped:${project}`, one => one]])
      store.setItem(name, JSON.stringify(list(store.getItem(name)).filter(one => of(one) !== id)))
  sessionStorage.setItem('unlocked', JSON.stringify([...before, ...news.map(key)].slice(-50)))
  // Read again what is locked, and draw also when the words are the same: a press turns its button off by hand.
  scope = null
  delete filled.body
  if (lastState) draw(lastState)
}

// Says whether anyone is there to take a press, before she makes one.
async function checkChat() {
  try {
    const { hasChat: found, refused } = await (await fetch(document.visibilityState === 'visible' ? 'alive?looking' : 'alive')).json()
    // A press that is still on its way is marked as sent only after this.
    if (refused?.length && !isHeld()) unlock(refused)
    if (found === hasChat) return
    hasChat = found
    if (lastState && !isHeld()) draw(lastState)
  } catch {
    // The server is restarting.
  }
}

refresh()
setInterval(refresh, 1000)
checkChat()
setInterval(checkChat, 2000)
loadReviews()
setInterval(loadReviews, 5000)
loadOvernight()
setInterval(loadOvernight, 5000)
loadLessons()
setInterval(loadLessons, 5000)

// The page itself was changed: an open tab loads the new version by itself, never while she has the project list open.
let version = null
async function checkVersion() {
  try {
    const marks = await Promise.all(['app.js', 'index.html'].map(async file => (await fetch(file, { method: 'HEAD', cache: 'no-store' })).headers.get('last-modified')))
    const found = marks.join('|')
    if (version !== null && found !== version && !isHeld() && !switcher.isOpen && !switcher.pending) return location.reload()
    version ??= found
  } catch {
    // The server is restarting: the next check finds it.
  }
}
checkVersion()
setInterval(checkVersion, 5000)

// Moving through the one long page. A tab, or a link to one of its parts, glides there instead of
// swapping the page; the line under the tabs follows whatever part is in view.
let isHeldSpy = 0
function go(name, isSmooth) {
  const sheet = document.getElementById(`sheet-${name}`)
  if (!sheet) return
  shown = name
  markTab(false)
  isHeldSpy = performance.now() + 1200
  const behavior = isSmooth && !isCalm.matches ? 'smooth' : 'instant'
  if (name === PAGES[0]) window.scrollTo({ top: 0, behavior })
  else sheet.scrollIntoView({ behavior, block: 'start' })
}

// The page was laid out again: land on the part the address names, then let the parts below rise into view.
const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if (!entry.isIntersecting) return
  reveal.unobserve(entry.target)
  rise(entry.target)
}), { rootMargin: '0px 0px -10% 0px' })
function land() {
  go(page(), false)
  requestAnimationFrame(() => document.querySelectorAll('.sheet').forEach(sheet => sheet.getBoundingClientRect().top > innerHeight && reveal.observe(sheet)))
}

function spy() {
  if (!isSheets() || performance.now() < isHeldSpy) return
  const line = (isSide() ? 0 : document.getElementById('tabs').getBoundingClientRect().bottom) + 120
  let found = PAGES[0]
  for (const name of PAGES) if ((document.getElementById(`sheet-${name}`)?.getBoundingClientRect().top ?? Infinity) <= line) found = name
  if (found === shown) return
  shown = found
  markTab(false)
  history.replaceState(null, '', `#${found}`)
}
let isSpyQueued = false
window.addEventListener('scroll', () => {
  if (isSpyQueued) return
  isSpyQueued = true
  requestAnimationFrame(() => {
    isSpyQueued = false
    spy()
  })
}, { passive: true })
window.addEventListener('scrollend', () => {
  isHeldSpy = 0
  spy()
})

document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href^="#"]')
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
  const name = link.getAttribute('href').slice(1)
  if (!PAGES.includes(name) || !lastState) return
  event.preventDefault()
  if (isSheets()) {
    history.replaceState(null, '', `#${name}`)
    return go(name, true)
  }
  // From a page of its own back into the long page.
  history.pushState(null, '', `#${name}`)
  draw(lastState)
  go(name, false)
})

// A long answer is shown in part, with a fade, instead of in a box that scrolls inside the page.
const FOLD_PX = 300
function fold() {
  document.querySelectorAll('.full[data-full]:not([data-measured])').forEach(box => {
    box.dataset.measured = '1'
    if (box.scrollHeight <= FOLD_PX + 60) return
    const key = box.dataset.full
    const isOpen = opened.has(key)
    box.classList.add('long')
    box.classList.toggle('open', isOpen)
    if (isOpen) box.style.maxHeight = 'none'
    box.insertAdjacentHTML('afterend', `<button class="link more-full" data-fold="${esc(key)}" aria-expanded="${isOpen}">${isOpen ? 'Show less' : 'Show all'}</button>`)
  })
}
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-fold]')
  if (!button) return
  event.stopPropagation()
  const key = button.dataset.fold
  const box = button.previousElementSibling
  const isOpen = !opened.has(key)
  if (isOpen) opened.add(key)
  else opened.delete(key)
  button.textContent = isOpen ? 'Show less' : 'Show all'
  button.setAttribute('aria-expanded', isOpen)
  box.classList.toggle('open', isOpen)
  // Height cannot glide to "auto", so it glides to the measured height and is then let go.
  box.style.maxHeight = `${isOpen ? FOLD_PX : box.scrollHeight}px`
  requestAnimationFrame(() => (box.style.maxHeight = `${isOpen ? box.scrollHeight : FOLD_PX}px`))
  if (isOpen) box.addEventListener('transitionend', () => opened.has(key) && (box.style.maxHeight = 'none'), { once: true })
  else box.closest('.card')?.scrollIntoView({ block: 'nearest', behavior: isCalm.matches ? 'instant' : 'smooth' })
}, true)
