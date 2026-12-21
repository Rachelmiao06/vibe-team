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
  return `<a class="link go" href="${esc(address)}" target="_blank" rel="noopener">Open the preview ↗</a>`
}

// Before and after, as the chat that built the change photographed them, so she can judge by looking.
function proofBlock(pr) {
  if (!pr) return ''
  const proof = pr.proof
  const tryIt = tryLink(pr)
  if (!proof) return `<p class="soft no-proof">No before and after pictures of this change, and the Checker only reads the code.${tryIt && ` See for yourself: ${tryIt}`}</p>`
  const side = (name, one) => {
    const where = one.address.replace(/^https?:\/\//, '')
    const src = one.file && `shots/${one.file.split('/').map(encodeURIComponent).join('/')}`
    return `<figure>${src ? `<a href="${esc(src)}" target="_blank" rel="noopener" title="Open the whole picture"><img src="${esc(src)}" alt="${name} this change"></a>` : `<div class="no-shot">No picture: ${esc(one.why)}.</div>`}
      <figcaption><b>${name}</b>${where ? `<span class="meta">${esc(where)}</span>` : ''}</figcaption></figure>`
  }
  const says = (title, lines) => `<div><dt>${title}</dt><dd>${lines.map(line => `<span>${esc(line)}</span>`).join('')}</dd></div>`
  const at = `${new Date(proof.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock(proof.at)}`
  return `
    <div class="proof">
      ${proof.commit === pr.head ? '' : '<p class="old">These pictures show an older version. The change was updated after they were taken.</p>'}
      <div class="pair ${proof.size === 'phone' ? 'phone' : ''}">${side('Before', proof.before)}${side('After', proof.after)}</div>
      <dl>${says('Tried', proof.tried)}${says('Not checked', proof.notChecked)}${tryIt && `<div><dt>Try it</dt><dd>${tryIt}</dd></div>`}</dl>
      <p class="meta">${proof.size === 'phone' ? 'Phone' : 'Desktop'} size${proof.page === '/' ? '' : ` · ${esc(proof.page)}`} · taken ${esc(at)} · written by the chat that took them</p>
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
    <span><b>${esc(shot.url.replace(/^https:\/\//, '').replace(/\/$/, ''))}</b><span class="meta">${isOld ? 'Before the latest version' : `Live since ${esc(day(live.date))}`}</span></span></a>`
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

// Memory: what this project decided and why, what it learned, and what it finished. A list with one entry open beside it;
// on a narrow screen the entry opens in its place. What an entry holds and what a button asks is in memory.js, shared with the plugin.
let recall = null
import('./memory.js').then(found => {
  recall = found
  if (lastState && !isHeld()) draw(lastState)
}, () => null)
const VIEWS = ['decisions', 'lessons', 'completed', 'history']
const askedView = location.hash.split('/')[1]
const memory = { project: null, view: VIEWS.includes(askedView) ? askedView : 'decisions', typed: '', words: '', scope: '', status: '', isFiltered: false, chat: 0, id: '', isLong: false, note: null }
const KIND_WORD = { decision: 'Decision', answer: 'Answer', lesson: 'Lesson', done: 'Completed' }
const KIND_ICON = { decision: 'layers', answer: 'help', lesson: 'bulb', done: 'done' }
const UNDATED = 'Date not recorded'
// More rows than this wait behind a button.
const LONG_LIST = 12
// Under what the chat was given, the other decisions are only a start.
const FEW = 5
const isWideMemory = matchMedia('(min-width: 900px)')
isWideMemory.addEventListener('change', () => drawMemory())

function dayLabel(date) {
  if (!date) return UNDATED
  const at = new Date(`${date}T12:00:00`)
  const days = Math.round((new Date(new Date().toDateString()) - new Date(at.toDateString())) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}
const shortDate = date => (date ? `${day(date)}${date.startsWith(String(new Date().getFullYear())) ? '' : `, ${date.slice(0, 4)}`}` : '')
const entriesIn = (state, posts) => recall.entriesOf({ scan: state.scan, posts, goals: state.goals ?? [], lessons: lessonsOf(state.scan.project) })
const findable = entry => (entry.find ??= Object.values(entry).flat(3).filter(value => typeof value === 'string').join(' ').toLowerCase())
const isFound = entry => memory.words.split(/\s+/).every(word => findable(entry).includes(word))

// The rows of one view. "Key" is only what was marked as key in the decision log. What a chat was given stands apart from the rest.
function inView(entries, state) {
  const decided = entries.filter(entry => entry.kind === 'decision')
  const active = decided.filter(entry => entry.isActive)
  const chats = (state.shared ?? []).map(chat => ({ ...chat, given: chat.items.flatMap(item => { const entry = entries.find(one => one.id === item.id); return entry ? [{ ...item, entry }] : [] }) })).filter(chat => chat.given.length)
  const chat = chats[memory.chat] ?? chats[0]
  const shared = chat ? chat.given.map(item => item.entry) : []
  const scopes = [...new Set(decided.map(entry => entry.scope).filter(Boolean))].sort((one, other) => one.localeCompare(other))
  const statuses = [['key', 'Key', active.filter(entry => entry.isKey)], ['old', 'Replaced or inactive', decided.filter(entry => !entry.isActive)]].filter(([, , rows]) => rows.length)
  const status = statuses.find(([name]) => name === memory.status)
  const scope = scopes.includes(memory.scope) || (memory.scope === '-' && scopes.length) ? memory.scope : ''
  const others = (status ? status[2] : [...active, ...decided.filter(entry => !entry.isActive)]).filter(entry => !shared.includes(entry) && (!scope || (scope === '-' ? !entry.scope : entry.scope === scope)))
  return {
    decided, active, chats, chat, shared, scopes, scope, statuses, status: status?.[0] ?? '', others,
    decisions: [...shared, ...others],
    lessons: entries.filter(entry => entry.kind === 'lesson'),
    completed: entries.filter(entry => entry.kind === 'done'),
    history: entries,
  }
}

// Why a chat was given an entry: its own sentence, or the words both share. Nothing else is claimed.
const cameUp = (item, chat) => item.why || (item.words.length ? `Your message mentions ${item.words.map(word => `“${word}”`).join(' and ')}: “${chat.ask}”` : '')

const memoryButton = (post, words, look = '', mark = '') => {
  const isSent = memory.note?.post === post && memory.note.isSent
  return `<button class="btn ${look}"${off(isSent)} data-mem-act="${esc(post)}">${mark && icon(mark)}${isSent ? 'Sent' : words}</button>`
}
const memoryNote = post => (memory.note?.post === post || memory.note?.post.endsWith(`:${post}`) ? `<p class="mem-note" role="status">${esc(memory.note.text)}</p>` : '')

// The log is Markdown: its marks for code and bold are not shown as signs.
const said = value => esc(value.replace(/`|\*\*/g, ''))
// The start of a long text, for reading at a glance: up to the last sentence that fits, else the last clause or word. The whole text stays one press away.
function brief(value, max) {
  const words = value.replace(/`|\*\*/g, '').trim()
  if (words.length <= max) return words
  const start = words.slice(0, max)
  // Never cut inside brackets.
  const isInside = at => start.slice(0, at).split('(').length > start.slice(0, at).split(')').length
  const ends = [...start.matchAll(/[.!?](?=\s)/g)].map(one => one.index + 1).filter(at => at > 30 && !isInside(at))
  if (ends.length) return start.slice(0, ends.at(-1))
  const clause = [...start.matchAll(/;\s|,\s|\s\(|:\s|\s–\s/g)].map(one => one.index).filter(at => at > max * 0.35 && !isInside(at)).at(-1)
  return `${start.slice(0, clause ?? Math.max(start.lastIndexOf(' '), max * 0.6)).trim()}…`
}
// The line under a title. A title cut from the text would be followed by the same words again: then the reason stands there, or nothing.
const under = entry => (entry.isCut ? entry.why : entry.summary)

// Where an entry comes from and what it is connected to, only where that is written down.
function relatedTo(entry, scan, lessons = []) {
  const repo = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+/.exec(scan.decisions?.url ?? '')?.[0]
  const pillLink = (href, mark, words, isOut) => `<a class="mem-pill" href="${esc(href)}"${isOut ? ' target="_blank" rel="noopener"' : ''}>${icon(mark)}${esc(words)}</a>`
  const part = entry.scope && scan.structure?.parts.find(one => one.name.toLowerCase() === entry.scope.toLowerCase())
  const related = part ? [pillLink('#structure', 'layers', `Structure: ${part.name}`)] : []
  const numbers = [...(entry.source ?? '').matchAll(/(pull request|PR|task|issue)\s+#(\d{1,6})/gi)].map(one => [/^(task|issue)$/i.test(one[1]) ? 'Task' : 'Pull request', one[2]])
  if (entry.number) numbers.push(['Task', entry.number])
  let source = ''
  for (const [kind, number] of numbers) {
    const words = `${kind} #${number}`
    const link = repo && `${repo}/${kind === 'Task' ? 'issues' : 'pull'}/${number}`
    if (link && !source) source = `<a class="link go" href="${esc(link)}" target="_blank" rel="noopener">${icon(kind === 'Task' ? 'done' : 'branch')}View ${kind.toLowerCase()} #${number} ↗</a>`
    else related.push(repo ? pillLink(`${repo}/${kind === 'Task' ? 'issues' : 'pull'}/${number}`, kind === 'Task' ? 'done' : 'branch', `${words} ↗`, true) : `<span class="mem-pill">${icon(kind === 'Task' ? 'done' : 'branch')}${words}</span>`)
  }
  for (const lesson of lessons) related.push(`<button class="mem-pill" data-mem-open="${lesson.id}">${icon('bulb')}${esc(lesson.title)}</button>`)
  if (entry.lesson) related.push(`<button class="mem-pill" data-mem-open="${entry.lesson}">${icon('bulb')}Lesson</button>`)
  if (entry.source && !numbers.length) source = `<span class="mem-source">Source: ${esc(entry.source)}</span>`
  return { source, related }
}

function memoryDetail(entry, entries, scan, chat) {
  const { id, kind } = entry
  const part = (title, html) => (html ? `<section><h4>${title}</h4>${html}</section>` : '')
  const words = value => (value ? `<p>${said(value)}</p>` : '')
  const link = (to, before) => { const other = entries.find(one => one.id === to); return other ? `<p class="mem-swap">${before} <button class="link go" data-mem-open="${to}">${esc(other.title)}</button></p>` : '' }
  const isOld = kind === 'decision' && !entry.isActive
  // A decision is shown short. What was left out is under "Original decision record", word for word.
  const short = kind === 'decision' ? { what: brief(entry.summary, 200), why: brief(entry.why, 200), not: entry.not.map(one => brief(one, 140)) } : null
  const isShort = short !== null && [[entry.summary, short.what], [entry.why, short.why], ...entry.not.map((one, at) => [one, short.not[at]])].some(([whole, shown]) => whole.length > shown.length + 12)
  const fold = (name, html) => (html ? `<details class="mem-fold" ${keep(`memory-${name}-${id}`)}><summary>${chev}${name}</summary><div>${html}</div></details>` : '')
  const body = {
    decision: () => [
      isOld && !entry.newer ? `<p class="mem-swap">${esc(entry.status)}</p>` : link(entry.newer, 'Replaced by'),
      entry.replaces && (link(entry.older, 'Replaces') || `<p class="mem-swap">Replaces ${esc(entry.replaces)}</p>`),
      part('Decision', words(short.what)),
      part('Why', entry.why ? words(short.why) : `<p class="soft">Not recorded.${entry.isCut ? ' The decision text may mention it.' : ''}</p>${memoryButton(`why:${id}`, 'Ask why', 'small', 'help')}`),
      part(entry.not.length > 1 ? 'Alternatives considered' : 'Alternative considered', entry.not.length === 1 ? words(short.not[0]) : entry.not.length ? `<ul>${short.not.map(one => `<li>${said(one)}</li>`).join('')}</ul>` : ''),
      `<div class="mem-folds">${fold('Implementation details', words(entry.details))}${fold('Original decision record', entry.original ? words(entry.original) : isShort ? [entry.summary, entry.why && `Why: ${entry.why}`, ...entry.not.map(one => `Alternative: ${one}`)].filter(Boolean).map(words).join('') : '')}</div>`,
      entry.isCut || isShort ? `<section>${memoryButton(`short:${id}`, 'Suggest a short version', 'small')}</section>` : '',
    ],
    answer: () => [part('Your answer', words(entry.answer)), part('Context', words(entry.context)), part('Recommendation', words(entry.advice))],
    lesson: () => [link(entry.about, 'About the decision'), !entry.goal || entry.goal === entry.title ? '' : part('Learned from', words(entry.goal)), ...entry.parts.map(([label, value]) => part(label, words(value))),
      entry.change ? part('Reuse this lesson', `<ul class="mem-reuse">${recall.LESSON_GOALS.map(goal => `<li><span>${esc(goal.where)}</span>${entry.became.includes(goal.verb) ? `<span class="mem-became">${icon('check')}${goal.done}</span>` : memoryButton(`${goal.verb}:${id}`, goal.label, 'small')}</li>`).join('')}</ul><p class="soft">Nothing is saved until you approve the wording in the chat.</p>`) : ''],
    done: () => [entry.number ? part('Done when', words(entry.summary)) : part('Parts', entry.parts.length ? `<ul>${entry.parts.map(one => `<li>${esc(one)}</li>`).join('')}</ul>` : '')],
  }[kind]().filter(Boolean).join('')
  const { source, related } = relatedTo(entry, scan, entries.filter(one => one.about === id))
  const log = /^https:\/\/github\.com\//.test(scan.decisions?.url ?? '') ? scan.decisions.url : ''
  const item = (verb, label) => `<button data-mem-act="${verb}:${id}">${label}</button>`
  const items = [item('use', 'Use this in Claude'), `<button data-mem-copy="${id}">Copy context</button>`,
    ...(kind === 'decision' && entry.isActive ? [entry.isKey ? item('unkey', 'Remove the key mark') : item('key', 'Mark as key'), item('replace', 'Replace this decision')] : []),
    kind === 'decision' && log ? `<a href="${esc(log)}" target="_blank" rel="noopener">Open the decision log ↗</a>` : '']
  const more = `<details class="mem-more"><summary aria-label="More actions">${icon('dots')}</summary><div class="mem-menu">${items.join('')}</div></details>`
  const status = kind !== 'decision' ? KIND_WORD[kind] : isOld ? (entry.newer ? 'Replaced' : 'Inactive') : entry.isKey ? 'Active, key decision' : 'Active'
  const facts = [`<span class="mem-status${kind === 'decision' && !isOld ? ' active' : ''}">${status}</span>`, entry.scope && esc(entry.scope), entry.date ? shortDate(entry.date) : UNDATED].filter(Boolean).join('<i>·</i>')
  const given = chat?.given.find(one => one.entry === entry)
  const why = given ? cameUp(given, chat) : ''
  return `<article class="mem-detail" aria-label="${esc(entry.title)}">
      <header><i class="mem-mark of-${kind}">${icon(KIND_ICON[kind])}</i><div class="mem-name"><h3>${esc(entry.title)}</h3><div class="mem-facts">${facts}</div></div>${kind === 'decision' || kind === 'lesson' ? memoryButton(`edit:${id}`, 'Edit', 'small', 'pencil') : ''}</header>
      <div class="mem-body">${why ? `<section class="mem-why">${icon('star')}<div><h4>Why this came up</h4><p>${esc(why)}</p></div></section>` : ''}${body}${part('Related', related.length ? `<div class="mem-pills">${related.join('')}</div>` : '')}</div>
      <div class="mem-acts">${source}${more}</div>
      ${memoryNote(id)}
    </article>`
}

function memoryBlock(state, posts) {
  const { scan } = state
  if (!recall) return '<section class="memory"><p class="empty">Loading memory…</p></section>'
  if (memory.project !== scan.project) Object.assign(memory, { scope: '', status: '', isFiltered: false, chat: 0, id: '', isLong: false, note: null, typed: memory.project ? '' : memory.typed, words: memory.project ? '' : memory.words, project: scan.project })
  const entries = entriesIn(state, posts)
  const views = inView(entries, state)
  const { view, words } = memory
  const isDecisions = view === 'decisions'
  const shared = isDecisions ? views.shared.filter(isFound) : []
  const rows = isDecisions ? views.others.filter(isFound) : views[view].filter(isFound)
  const most = shared.length ? FEW : LONG_LIST
  const isLong = rows.length > most && !memory.isLong && !words
  const listed = isLong ? rows.slice(0, most) : rows
  const open = [...shared, ...listed].find(entry => entry.id === memory.id) ?? (isWideMemory.matches ? (shared[0] ?? listed[0]) : undefined)
  const detail = open ? memoryDetail(open, entries, scan, views.chat) : ''
  const label = { decisions: 'Decisions', lessons: 'Lessons', completed: 'Completed', history: 'History' }
  const totals = { decisions: views.active.length, lessons: views.lessons.length, completed: views.completed.length, history: '' }
  const marks = { decisions: 'layers', lessons: 'bulb', completed: 'done', history: 'clock' }
  const tabList = VIEWS.map(name => `<button class="mem-view${view === name ? ' on' : ''}" data-mem-view="${name}" aria-pressed="${view === name}">${icon(marks[name])}${label[name]}${totals[name] === '' ? '' : `<span>${totals[name]}</span>`}</button>`).join('')

  const row = (entry, isGiven = false) => {
    const isOpen = entry === open
    const isOld = entry.kind === 'decision' && !entry.isActive
    const isShort = isDecisions && !isGiven && shared.length > 0
    const when = view === 'history' ? KIND_WORD[entry.kind] : isOld ? (entry.newer ? 'Replaced' : 'Inactive') : isGiven ? '' : esc(shortDate(entry.date))
    return `<li class="mem-row${isOpen ? ' on' : ''}${isOld ? ' old' : ''}"><button data-mem-pick="${entry.id}" aria-expanded="${isOpen}"><i class="mem-mark of-${entry.kind}">${icon(KIND_ICON[entry.kind])}</i><span class="mem-title"><b>${esc(entry.title)}</b>${under(entry) && !isShort ? `<span>${said(under(entry))}</span>` : ''}</span><span class="mem-when">${when}</span>${chev}</button>${isOpen && !isWideMemory.matches ? detail : ''}</li>`
  }
  let body = listed.map(entry => row(entry)).join('')
  if (view === 'history') {
    const days = []
    for (const entry of listed) {
      const name = dayLabel(entry.date)
      if (days.at(-1)?.name !== name) days.push({ name, rows: '' })
      days.at(-1).rows += row(entry)
    }
    body = days.map(one => `<li class="mem-day"><h4>${esc(one.name)}</h4><ul>${one.rows}</ul></li>`).join('')
  }

  const canReview = views.completed.length > 0
  const review = canReview ? memoryButton('review', 'Review completed work', 'small', 'bulb') : ''
  const untitled = views.decided.filter(entry => entry.isCut).length
  const unread = (scan.decisions?.count ?? 0) - views.decided.length
  const about = {
    decisions: 'What we chose and why.',
    lessons: 'What worked, what didn’t, and what to do differently.',
    completed: 'What we’ve built and delivered.',
    history: 'How the project has evolved over time.',
  }[view]
  const canFilter = isDecisions && (views.scopes.length > 0 || views.statuses.length > 0)
  const isNarrowed = views.scope !== '' || views.status !== ''
  const filter = canFilter ? `<button class="btn small" data-mem-filter aria-expanded="${memory.isFiltered || isNarrowed}">${icon('sliders')}Filter</button>` : ''
  // The tab already names the view and counts it. A heading is needed only to tell the rest from what a chat was given.
  const act = isDecisions ? filter : view === 'completed' || (view === 'lessons' && views.lessons.length) ? review : ''
  const name = isDecisions && views.shared.length ? `<h3>Other decisions<span>${views.others.length}</span></h3>` : ''
  const head = name || act ? `<div class="mem-top">${name || '<span></span>'}${act}</div>` : ''
  const option = (value, words, now) => `<option value="${esc(value)}"${value === now ? ' selected' : ''}>${words}</option>`
  const of = scope => views.decided.filter(entry => (scope === '-' ? !entry.scope : entry.scope === scope)).length
  const choose = (what, name, now, options) => (options.length ? `<label class="mem-scope">${what}<select data-mem-choose="${name}">${option('', 'All', now)}${options.map(([value, words]) => option(value, words, now)).join('')}</select></label>` : '')
  const tools = canFilter && (memory.isFiltered || isNarrowed) ? `<div class="mem-tools">${choose('Feature', 'scope', views.scope, views.scopes.length ? [...views.scopes, ...(of('-') ? ['-'] : [])].map(scope => [scope, `${scope === '-' ? 'Not recorded' : esc(scope)} (${of(scope)})`]) : [])}${choose('Status', 'status', views.status, views.statuses.map(([value, words, found]) => [value, `${words} (${found.length})`]))}</div>` : ''

  // What a chat was given for what she asked in it. With several chats she can look at each.
  const asked = chat => esc(chat.ask || 'Opened Vibe Team')
  const given = shared.length ? `<section class="mem-given"><h3>${views.chat.isOpen ? 'Shared with this chat' : 'Shared with your last chat'}<span>${views.shared.length}</span></h3>
      ${views.chats.length > 1 ? `<label class="mem-chat">${icon('chat')}<select data-mem-choose="chat" aria-label="Chat">${views.chats.map((chat, at) => option(String(at), asked(chat), String(views.chats.indexOf(views.chat)))).join('')}</select>${chev}</label>` : `<p class="mem-chat">${icon('chat')}<span>${asked(views.chat)}</span></p>`}
      <ul class="mem-list">${shared.map(entry => row(entry, true)).join('')}</ul></section>` : ''

  const elsewhere = view === 'history' ? 0 : entries.filter(isFound).length
  const none = rows.length || shared.length ? '' : words
    ? `<div class="empty"><p>No matching entries.</p>${elsewhere ? `<button class="link go" data-mem-view="history">Show ${elsewhere === 1 ? '1 match' : `${elsewhere} matches`} in History</button>` : ''}</div>`
    : `<div class="empty"><p>${{
      decisions: views.decided.length ? 'No decisions for this filter.' : (scan.decisions?.count ? 'The decision log has no entries with a date, so none can be listed.' : 'No decisions recorded. The chat adds one, with its reason, when you choose a direction.'),
      lessons: 'No lessons recorded. Claude suggests one on Now when a goal is finished, a test failure repeats or you correct a mistake. You save, edit or dismiss it.',
      completed: 'No completed goals or tasks.',
      history: 'No entries. Decisions, lessons and completed tasks appear here.',
    }[view]}</p>${view === 'lessons' ? review : ''}</div>`
  const foot = !isDecisions || words || isLong ? '' : [
    untitled ? `<div class="mem-hint"><p class="soft">${untitled} of ${views.decided.length} entries ${untitled === 1 ? 'has' : 'have'} no short version. The page shows the start of the original text.</p>${memoryButton('titles', 'Suggest short versions', 'small')}</div>` : '',
    unread > 0 && views.decided.length ? `<p class="soft">${unread} more ${unread === 1 ? 'is' : 'are'} only in the log: no date, or older than the newest 200.</p>` : '',
    scan.decisions ? decisionLog(scan.decisions).join('') : '',
  ].join('')
  const general = ['add', 'titles', 'review'].includes(memory.note?.post) ? memoryNote(memory.note.post) : ''
  const all = isLong ? `<button class="link go mem-rest" data-mem-rest>${isDecisions ? `Show all decisions` : `Show all ${rows.length}`} →</button>` : ''
  return `<section class="memory">
    <div class="mem-head"><i class="mem-book">${icon('book')}</i><div><h2>Memory</h2><p>What your team remembers and learns as you build.</p></div><label class="mem-search">${icon('search')}<input type="search" data-mem-search placeholder="Search memory" value="${esc(memory.typed)}" aria-label="Search memory"><kbd>${isMac ? '⌘' : 'Ctrl'} K</kbd></label></div>
    <div class="mem-bar"><div class="mem-views" role="group" aria-label="Memory views">${tabList}</div>${memoryButton('add', 'Add decision', 'small', 'plus')}<p class="mem-about">${about}</p></div>${general}
    <div class="mem-cols${detail && isWideMemory.matches ? '' : ' mem-single'}"><div class="mem-side">${given}${isDecisions && !rows.length && !isNarrowed && shared.length ? '' : head}${tools}
      <ul class="mem-list">${body}</ul>${all}${none}${foot}</div>${isWideMemory.matches ? detail : ''}</div>
    <p class="about"><a class="link" href="#why">Why I built Vibe Team</a></p>
  </section>`
}
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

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

// Only Memory is drawn again, never the page around it, and the search box keeps its place while she types.
function drawMemory(focus) {
  const box = document.getElementById('sheet-review')
  if (!lastState || !box) return
  const typing = document.activeElement?.matches?.('[data-mem-search]') ? document.activeElement.selectionStart : null
  fill('sheet-review', memoryBlock(lastState, lastState.posts.filter(post => !skipped.has(post.id))))
  if (typing !== null) {
    const search = box.querySelector('[data-mem-search]')
    search?.focus({ preventScroll: true })
    search?.setSelectionRange(typing, typing)
  } else if (focus) box.querySelector(focus)?.focus({ preventScroll: true })
  holdDetail()
}
// The open entry stays in view beside a long list. One taller than the window scrolls until its end shows, then stays.
function holdDetail() {
  const detail = document.querySelector('.mem-cols > .mem-detail')
  if (detail) detail.style.top = `${Math.min(isSide() ? 28 : 72, innerHeight - detail.offsetHeight - 28)}px`
}
window.addEventListener('resize', holdDetail)

document.addEventListener('input', event => {
  if (!event.target.matches?.('[data-mem-search]')) return
  memory.typed = event.target.value
  memory.words = event.target.value.trim().toLowerCase()
  drawMemory()
})
document.addEventListener('change', event => {
  const name = event.target.dataset?.memChoose
  if (!name) return
  Object.assign(memory, { [name]: name === 'chat' ? Number(event.target.value) : event.target.value, id: '', isLong: false })
  drawMemory(`[data-mem-choose="${name}"]`)
})
document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'k' && (isMac ? event.metaKey : event.ctrlKey) && !event.shiftKey && !event.altKey && isSheets()) {
    event.preventDefault()
    go('review', false)
    document.querySelector('[data-mem-search]')?.focus({ preventScroll: true })
  }
  if (event.key === 'Escape') {
    const menu = document.querySelector('.mem-more[open]')
    if (menu) {
      menu.open = false
      menu.querySelector('summary').focus()
    }
  }
})

function openEntry(id) {
  if (!lastState || !recall) return
  const entries = entriesIn(lastState, lastState.posts.filter(post => !skipped.has(post.id)))
  const isListed = inView(entries, lastState)[memory.view].some(entry => entry.id === id && isFound(entry))
  // An entry this view does not list is in History, which holds them all.
  if (!isListed) Object.assign(memory, { view: 'history', typed: '', words: '' })
  Object.assign(memory, { id, isLong: true, note: null })
  drawMemory(`[data-mem-pick="${id}"]`)
  document.querySelector(`[data-mem-pick="${id}"]`)?.scrollIntoView({ block: 'nearest' })
}

// Sends a press to the chat; with no chat there, the same words are copied.
async function pressMemory(button) {
  const post = button.dataset.memAct
  if (!lastState || !recall || button.classList.contains('sending') || switcher.pending) return
  const { scan } = lastState
  const entries = entriesIn(lastState, lastState.posts)
  const asked = recall.askOf(post, { scan, entries })
  if (!asked) return
  button.classList.add('sending')
  sending += 1
  const isSent = await send({ dataset: { act: 'memory', post } })
  sending -= 1
  const isCopied = isSent || (await copyText(WAKE + asked.text))
  const goesToMain = /^(edit:d|why|key|unkey|replace|add|titles)/.test(post)
  memory.note = { post, isSent, text: `${isSent ? (lastState?.isWorking ? SENT_BUSY : SENT) : isCopied ? NO_CHAT : 'No chat is connected, and the browser refused to copy the request. Open a chat and try again.'}${isSent && goesToMain ? ' The change shows here once you approve it and it is merged into main.' : ''}` }
  const { note } = memory
  drawMemory()
  setTimeout(() => {
    if (memory.note !== note) return
    memory.note = null
    drawMemory()
  }, 12_000)
}

document.addEventListener('click', async event => {
  const at = name => event.target.closest?.(`[data-mem-${name}]`)
  const menu = document.querySelector('.mem-more[open]')
  if (menu && !event.target.closest('.mem-more')) menu.open = false
  const view = at('view')
  if (view) {
    event.stopPropagation()
    Object.assign(memory, { view: view.dataset.memView, id: '', isLong: false, note: null })
    history.replaceState(null, '', `#review/${memory.view}`)
    return drawMemory(`.mem-view[data-mem-view="${memory.view}"]`)
  }
  if (at('filter')) {
    event.stopPropagation()
    // Closing the filter also takes it off: a list is never narrowed by something out of sight.
    const isOpen = at('filter').getAttribute('aria-expanded') === 'true'
    Object.assign(memory, { isFiltered: !isOpen, scope: '', status: '' })
    return drawMemory('[data-mem-filter]')
  }
  const row = at('pick')
  if (row) {
    event.stopPropagation()
    const id = row.dataset.memPick
    Object.assign(memory, { id: !isWideMemory.matches && memory.id === id ? '' : id, note: null })
    return drawMemory(`[data-mem-pick="${id}"]`)
  }
  const other = at('open')
  if (other) {
    event.stopPropagation()
    return openEntry(other.dataset.memOpen)
  }
  if (at('rest')) {
    event.stopPropagation()
    memory.isLong = true
    return drawMemory()
  }
  const act = at('act')
  if (act) {
    event.stopPropagation()
    if (!act.disabled) await pressMemory(act)
    return
  }
  const button = at('copy')
  if (!button || button.dataset.isBusy || !lastState) return
  event.stopPropagation()
  const entries = entriesIn(lastState, lastState.posts)
  const entry = entries.find(one => one.id === button.dataset.memCopy)
  if (!entry) return
  button.dataset.isBusy = '1'
  const isCopied = await copyText(recall.contextOf(lastState.scan.project, entry, entries))
  const was = button.innerHTML
  button.textContent = isCopied ? 'Copied' : 'Couldn’t copy'
  setTimeout(() => {
    button.innerHTML = was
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
  return whole.length ? `<h2 class="sub">Checks</h2><div class="checks narrow">${whole.map(check => `<div class="check ${check.tone}">${icon(marks[check.tone])}${esc(check.text)}</div>`).join('')}</div>` : ''
}

// The Git page: main along the bottom, merged work as small arches on it, open work rising and running on.
let picked = null

function branchItems(scan, focusPr) {
  // The scan only looks back over the merges it lists, so a count that reaches the end means "at least".
  const far = count => (count >= scan.recentMerges.length ? `${count}+` : `${count}`)
  const clash = number => scan.collisions.filter(hit => hit.a === number || hit.b === number).map(hit => (hit.a === number ? hit.b : hit.a))
  const titleOf = number => { const pr = scan.prs.find(one => one.number === number); return pr ? headline(pr.title) : null }
  const prs = scan.prs.map(pr => {
    // What is wrong is said once, in the mark beside the name; the facts under it say the rest.
    const wrong = [pr.hasConflict && 'conflict', pr.checks === 'failed' && 'checks failed'].filter(Boolean).join(', ')
    const checks = { failed: '', none: 'no automatic checks' }[pr.checks] ?? `checks ${pr.checks}`
    return {
      id: `pr-${pr.number}`, name: headline(pr.title), summary: pr.title, isFocus: pr.number === focusPr,
      kind: pr.isDraft ? 'draft' : 'open', isBad: wrong !== '', state: wrong || (pr.isDraft ? 'draft' : 'ready'),
      behind: pr.mergesSince, behindText: far(pr.mergesSince), preview: pr.preview,
      facts: [wrong && pr.isDraft ? 'still a draft' : '', `${pr.fileCount} files changed`, checks, `last updated ${day(pr.updated)}`].filter(Boolean),
      shares: [...new Set(clash(pr.number).map(titleOf).filter(Boolean))], tech: `#${pr.number} · ${pr.branch}`,
    }
  })
  // Every pull request is shown, so one with a problem never falls off; laptop branches fill the picture up to six.
  return [
    ...prs,
    ...scan.laptopOnly.slice(0, Math.max(0, 6 - prs.length)).map(item => ({
      id: `local-${item.branch}`, name: shortBranch(item.branch), summary: item.subject, kind: 'local', isBad: false,
      state: item.isOnGitHub ? 'no PR yet' : 'laptop only', behind: item.mergesSince, behindText: far(item.mergesSince), preview: '',
      facts: [item.isOnGitHub ? 'On GitHub, not proposed yet' : 'Only on your laptop', `last changed ${day(item.date)}`], shares: [], tech: item.branch,
    })),
  ]
}

function graph(scan, items) {
  const count = items.length
  const main = 84 + 40 * count
  const height = main + 78
  const gap = 150
  const merges = [...scan.recentMerges].slice(0, 16).reverse()
  const at = index => 110 + gap * index
  const liveX = at(Math.max(merges.length - 1, 0))
  const end = liveX + 250
  const width = end + 300
  let out = `<path class="main" d="M0 ${main} H${liveX}"/><path class="main future" d="M${liveX} ${main} H${end + 60}"/><text class="t name" x="${end + 72}" y="${main + 4}">main</text>`
  merges.forEach((merge, index) => {
    const x = at(index)
    const isLive = merge.pr ? String(merge.pr) === String(scan.live.pr) : index === merges.length - 1
    // A version saved straight onto main is a point on the line: only a merged branch gets an arch.
    if (!merge.isCommit) out += `<path class="arch draw" pathLength="1" style="animation-delay:${0.04 * index}s" d="M${x - 46} ${main} V${main - 20} Q${x - 46} ${main - 30} ${x - 36} ${main - 30} H${x - 10} Q${x} ${main - 30} ${x} ${main - 20} V${main}"/>`
    out += isLive
      ? `<circle class="halo" cx="${x}" cy="${main}" r="11"/><circle class="core" cx="${x}" cy="${main}" r="4.5"/>`
      : `<rect class="node" x="${x - 3.5}" y="${main - 3.5}" width="7" height="7" rx="1.5"/>`
    out += `<text class="t mid ${isLive ? 'live' : 'name'}" x="${x}" y="${main + 24}">${isLive ? (whereOf(scan) === 'live' ? 'Live' : 'Latest') : merge.pr ? `#${esc(merge.pr)}` : merge.isCommit ? 'Saved' : 'Merged'}</text>`
    out += `<text class="t mid faint" x="${x}" y="${main + 39}">${esc(merge.isCommit ? clip(merge.branch, 22) : clip(shortBranch(merge.branch), 16))}</text><text class="t mid faint" x="${x}" y="${main + 53}">${esc(day(merge.date))}</text>`
  })
  items.forEach((item, index) => {
    const y = main - 62 - 40 * index
    // It leaves main just after the last merge it already contains.
    const from = at(Math.max(merges.length - 1 - (item.behind ?? 0), 0))
    const start = Math.max(24, Math.min(from + 22, liveX - 30) + 14 * (count - 1 - index) - 14 * count)
    const tone = item.isFocus ? 'focus' : item.kind
    const rise = `M${start} ${main} V${y + 12} Q${start} ${y} ${start + 12} ${y} H${liveX + 40}`
    out += `
      <g class="br ${tone}" data-branch="${esc(item.id)}" style="--wait:${0.3 + 0.12 * index}s">
        <path class="hit" d="${rise} H${end + 260}"/>
        <path class="l draw" pathLength="1" d="${rise}"/><path class="l dash late" d="M${liveX + 40} ${y} H${end}"/>
        <circle class="${item.isBad ? 'dot bad' : 'dot'} late" cx="${end}" cy="${y}" r="4.5"/>
        <text class="t name late" x="${end + 14}" y="${y + 4}">${esc(clip(item.name, 26))}<tspan class="${item.isBad ? 'bad' : 'soft'}"> · ${esc(item.state)}</tspan></text>
      </g>`
  })
  return `<svg class="graph" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(scan.project)} branches">${out}</svg>`
}

function branchCard(item) {
  return `
    <div class="bcard" data-for="${esc(item.id)}">
      <div class="bhead"><b>${esc(item.name)}</b><span class="state ${item.isBad ? 'bad' : 'done'}">${esc(item.state)}</span>
        ${item.preview ? `<a href="${esc(item.preview)}" target="_blank" rel="noopener">Open preview ↗</a>` : ''}</div>
      <div class="bsum">${esc(item.summary)}</div>
      <div class="soft">${item.facts.map(esc).join(' · ')}${item.behind ? ` · ${item.behindText} merges behind main` : ''}</div>
      ${item.shares.length ? `<div class="soft warn">Touches the same files as ${item.shares.map(name => `"${esc(name)}"`).join(' and ')}.</div>` : ''}
      <div class="meta">${esc(item.tech)}</div>
    </div>`
}

function project(scan, copy, focusPr) {
  const items = branchItems(scan, focusPr)
  const old = scan.cleanup.laptopBranches + scan.cleanup.githubBranches
  if (!items.some(item => item.id === picked)) picked = (items.find(item => item.isFocus) ?? items[0])?.id ?? null
  const changed = scan.current?.uncommitted ?? 0
  const facts = [
    changed > 0 ? `<div class="fact"><span class="k">Not saved yet</span><span class="v">${changed} file${changed === 1 ? '' : 's'} changed since the last version</span></div>` : '',
    scan.laptopMain.behind > 0 ? `<div class="fact"><span class="k">Laptop</span><span class="v">${scan.laptopMain.behind} steps behind GitHub</span><button class="link go"${off(sent.has('sync'))} data-act="sync" data-copy="${esc(copy.syncMain)}">${sent.has('sync') ? 'Sent' : 'Update'}</button></div>` : '',
    old > 0 ? `<div class="fact"><span class="k">Old branches</span><span class="v">${old} already merged, safe to clean up</span><button class="link go"${off(sent.has('tidy'))} data-act="tidy" data-copy="${esc(copy.tidy)}">${sent.has('tidy') ? 'Sent' : 'Clean up'}</button></div>` : '',
  ]
  return `
    <section class="git">
      <div class="git-head"><h2>${icon('branch')}${{ live: 'GitHub · Vercel', github: 'GitHub', laptop: 'On this laptop' }[whereOf(scan)]}</h2></div>
      <div class="stage" data-picked="${esc(picked ?? '')}">${graph(scan, items)}</div>
      <div class="bcards">${items.map(branchCard).join('')}</div>
      <div class="facts narrow">${facts.join('')}</div>
    </section>`
}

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
  document.querySelectorAll('.br, .bcard').forEach(node => node.classList.toggle('on', (node.dataset.branch ?? node.dataset.for) === id))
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
  const lead = posts.find(post => post.kind === 'decision' && !post.answered)
  const focusPr = Number((lead?.detail ?? '').match(/#(\d+)/)?.[1] ?? 0)
  const views = {
    now: () => nowPage(state, posts),
    structure: () => structurePage(state, posts),
    git: () => shotBlock(scan.shot, scan.live) + project(scan, state.copy, focusPr) + checksBlock(state.checks),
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
    if (drawn.review) holdDetail()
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
    if (picked) pick(picked)
    // Start at the newest end; older history is a scroll to the left.
    const stage = document.querySelector('.stage')
    stage.scrollLeft = looked ?? stage.scrollWidth
    stage.addEventListener('scroll', () => stage.classList.toggle('at-start', stage.scrollLeft < 4), { passive: true })
    stage.classList.toggle('at-start', stage.scrollLeft < 4)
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
  const view = location.hash.split('/')[1]
  if (page() === 'review' && VIEWS.includes(view)) memory.view = view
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
    else if (act === 'do' || act === 'task' || act === 'part' || act === 'version') markSent(post, 'do')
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
    const marks = await Promise.all(['app.js', 'index.html', 'memory.js'].map(async file => (await fetch(file, { method: 'HEAD', cache: 'no-store' })).headers.get('last-modified')))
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
