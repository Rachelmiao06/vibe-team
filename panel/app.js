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
const SENT = 'Sent to the Coordinator.'
const SENT_BUSY = 'Sent. It starts when the current step is done.'
// Whether a chat with Vibe Team is there. Unknown until the server has said so.
let hasChat = null
const COPIED = 'Copied. Paste it into the chat and press send.'
const NO_CHAT = 'No Vibe Team chat is open. Copied: paste it into a new chat and press send.'
// Wakes Vibe Team in the chat it is pasted into.
const WAKE = 'Vibe coding, open the panel. '
const EXPLAINING = 'Explaining… the answer will appear here.'
const off = isOff => (isOff ? ' disabled' : '')
const hint = id => `<div class="copied${sent.has(id) ? ' on still' : ''}">${sent.has(id) ? SENT : COPIED}</div>`
const PAGES = ['now', 'git', 'tests', 'review']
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
  const name = location.hash.slice(1)
  return PAGES.includes(name) ? name : name === 'project' ? 'git' : 'now'
}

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

const roleName = { coordinator: 'Coordinator', consultant: 'Consultant', checker: 'Checker' }
const roleIcon = { coordinator: 'note', consultant: 'star', checker: 'shield' }

// The top pill names the project on show. Its name opens the list of projects she can switch to.
// Where main is, in her words: a live website, GitHub only, or only this laptop.
const whereWords = { live: 'is live', github: 'is on GitHub', laptop: 'is saved on this laptop' }
const whereOf = scan => scan.where ?? 'live'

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
        <span>${scan.live.date ? `${whereWords[whereOf(scan)]} · ${esc(day(scan.live.date))}` : 'has nothing saved yet'}</span></div>
      ${canSwitch && switcher.isOpen ? `<div class="pop"><div class="pop-title">Your projects</div>${rows}</div>` : ''}
      ${switcher.note ? `<div class="meta switch-note" role="status">${esc(switcher.note)}</div>` : ''}
    </div>`
}

function strip(scan, stepNote, projects) {
  const now = scan.steps.findIndex(step => !step.isDone)
  const steps = scan.steps
    .map((step, index) => {
      const state = step.isDone ? 'done' : index === now ? 'now' : ''
      return `<div class="step ${state}"><i>${step.isDone ? '<svg><use href="#i-check"/></svg>' : ''}</i>${esc(step.name)}</div>`
    })
    .join('')
  const saved = `${scan.versions ?? 0} version${scan.versions === 1 ? '' : 's'} saved${scan.current?.uncommitted ? ` · ${scan.current.uncommitted} file${scan.current.uncommitted === 1 ? '' : 's'} changed since` : ''}`
  const offline = scan.lastSeen === undefined ? '' : scan.lastSeen ? ` · No connection to GitHub: its part is from ${clock(scan.lastSeen)}, ${new Date(scan.lastSeen).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ' · No connection to GitHub: pull requests and tasks are unknown'
  const note = !scan.steps.length ? saved : now < 0 ? `All ${scan.steps.length} steps done` : `Step ${now + 1} of ${scan.steps.length} ${stepNote ? `· ${esc(stepNote)}` : `· ${esc(scan.steps[now].name)}`}`
  return `
    <div class="top">
      ${pill(scan, projects)}
      <div class="progress">${steps ? `<div class="steps">${steps}</div>` : ''}<div class="meta">${note}${offline}</div></div>
    </div>`
}

function tabs(counts) {
  const label = { now: 'Now', git: 'Git', tests: 'Tests', review: 'Review' }
  return `<nav class="tabs">${PAGES.map(name => `<a href="#${name}">${label[name]}${counts[name] ? `<span>${counts[name]}</span>` : ''}</a>`).join('')}<i class="tab-line" aria-hidden="true"></i></nav>`
}

// The line under the open tab slides to the next one, so it is moved, never drawn again.
function markTab(isNew) {
  const line = document.querySelector('.tab-line')
  document.querySelectorAll('.tabs a').forEach(link => {
    const isOn = link.hash === `#${page()}`
    link.classList.toggle('on', isOn)
    if (isOn) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
    if (!isOn || !line) return
    if (isNew) line.style.transition = 'none'
    line.style.width = `${link.offsetWidth}px`
    line.style.transform = `translateX(${link.offsetLeft}px)`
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

function decision(post, isMain) {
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
    <div class="card${isMain ? fresh(post.id) : ''}">
      <div class="needs">Needs your decision</div>
      <div class="q">${esc(post.text)}</div>
      ${post.context ? `<div class="ctx">${esc(post.context)}</div>` : ''}
      ${post.full ? `<div class="full">${plain(post.full)}</div>` : ''}
      ${recommend}
      <div class="choices">${choices}<button class="btn ghost"${explainOff(post, isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">${icon('help')}Explain</button></div>
      ${hint(post.id)}
      ${explained(post)}
      ${tech}
    </div>`
}

function coordinator(posts, updatedAt) {
  const reports = posts.filter(post => post.kind === 'report').slice(-2)
  const decisions = posts.filter(post => post.kind === 'decision' && !post.answered)
  const answered = posts.filter(post => post.kind === 'decision' && post.answered)
  const settled = answered.map(post => `<div class="answered">✓ ${esc(post.text)} — ${esc(post.answered)}</div>`).join('')
  const [first, ...rest] = decisions
  const bubbles = reports.map(post => `<div class="bubble${fresh(post.id)}">${esc(post.text)}</div>`).join('')
  const next = rest.map(post => decision(post, false)).join('')
  return `
    <section>
      <div class="speaker"><div class="avatar">C</div>
        <div><div class="name">Messages from your Coordinator<span class="meta">${hasChat === false ? 'No chat connected' : lastState?.isWorking ? 'Working' : hasChat ? 'Ready' : esc(clock(updatedAt))}</span></div>${bubbles || '<div class="bubble">Nothing new since you last looked.</div>'}</div></div>
      ${first ? decision(first, true) : '<p class="empty">No decisions are waiting for you.</p>'}
      ${next}
      ${settled}
    </section>`
}

function tip(post) {
  const isSent = sent.has(post.id)
  return `
    <div class="tip by-${post.role}${fresh(post.id)}">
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

// What to settle before the next step. A filled mark is read from the project; an empty ring is hers to answer.
function gateBlock(gate) {
  if (!gate?.items?.length) return ''
  const marks = gate.items.map(item => `<li class="${item.isDone ? 'ok' : ''}">${icon(item.isDone ? 'check' : 'ring')}<span>${esc(item.text)}</span></li>`).join('')
  return `<section class="gate"><h2>To finish ${esc(gate.stage)}</h2><ul class="marks">${marks}</ul></section>`
}

// The live site as a visitor sees it now.
function shotBlock(shot, live) {
  if (!shot?.file || !/^https:\/\//.test(shot.url)) return ''
  const isOld = shot.sha !== live.sha
  return `<a class="shot" href="${esc(shot.url)}" target="_blank" rel="noopener"><img src="shots/${encodeURIComponent(shot.file)}?${encodeURIComponent(shot.sha)}" alt="The live site">
    <span><b>${esc(shot.url.replace(/^https:\/\//, '').replace(/\/$/, ''))}</b><span class="meta">${isOld ? 'Before the latest version' : `Live since ${esc(day(live.date))}`}</span></span></a>`
}

function advice(notes, library) {
  const shown = notes.slice(0, 2)
  const hidden = notes.slice(2)
  const more = hidden.length ? `<details class="more" ${keep('more')}><summary>${chev}View ${hidden.length} more</summary>${hidden.map(tip).join('')}</details>` : ''
  return `
    <section>
      <h2>Advice and reminders<span class="count">${notes.length || ''}</span></h2>
      ${shown.map(tip).join('') || '<p class="empty">Nothing to flag right now.</p>'}
      ${more}
      <div class="library">${icon('book')}Techniques library · ${library.total} entries${library.drafts ? ` · ${library.drafts} drafts` : ''}</div>
    </section>`
}

// What the Coordinator is doing: the current step, how far along, and the whole list when opened.
function planBlock(plan, helpers, queued = []) {
  const asked = queued.length ? `<ol class="asked">${queued.map(text => `<li class="pending"><span>${esc(text)}</span><span class="state waiting">asked</span></li>`).join('')}</ol>` : ''
  if (!plan.length) return asked && `<div class="plan">${asked}</div>`
  const done = plan.filter(step => step.status === 'completed').length
  const now = plan.find(step => step.status === 'in_progress')
  const busy = helpers.filter(helper => !helper.isDone)
  const isStopped = hasChat === false
  const label = { completed: 'done', in_progress: isStopped ? 'stopped' : 'now', pending: 'next' }
  const pill = { completed: 'done', in_progress: isStopped ? 'waiting' : 'working', pending: 'waiting' }
  const title = isStopped && done < plan.length ? `Stopped when the chat closed: ${(now ?? plan.find(step => step.status === 'pending')).text}` : now ? now.text : done === plan.length ? 'Everything on the list is done' : plan.find(step => step.status === 'pending').text
  return `
    <details class="plan" data-keep="plan"${opened.has('plan') || (!closedPlan && done < plan.length) ? ' open' : ''}>
      <summary><span class="plan-bar" aria-hidden="true"><i style="transform:scaleX(${done / plan.length})"></i></span>
        <span class="plan-now">${esc(title)}</span>
        <span class="soft">${done} of ${plan.length} done${busy.length ? ` · ${busy.length} helper${busy.length === 1 ? '' : 's'} at the same time` : ''}</span>${chev}</summary>
      <ol>${plan.map(step => `<li class="${step.status}"><span>${esc(step.text)}</span><span class="state ${pill[step.status]}">${label[step.status]}</span></li>`).join('')}</ol>${asked}
    </details>`
}

// The list is open while there is work on it; once she folds it, it stays folded.
let closedPlan = false

// Two tasks clash when one changes a file or folder the other changes too.
const isSame = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)
const clashes = (one, other) => (one.touches ?? []).some(a => (other.touches ?? []).some(b => isSame(a, b)))

// Sorts the open tasks: what is being done, what can start beside it, what needs her, what must wait and for which task.
// A step of the chat's list that begins with "Task 3:" belongs to task 3.
function sortTasks(tasks, plan) {
  const steps = new Map()
  const loose = []
  for (const step of plan) {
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

// One list for everything: the project's tasks, and under each the steps the chat is on.
function tasksBlock(scan, plan, queued = []) {
  const tasks = scan.tasks ?? []
  if (!tasks.length) return ''
  const { groups, steps, loose } = sortTasks(tasks, plan)
  const isStopped = hasChat === false
  const words = { completed: ['done', 'done'], in_progress: isStopped ? ['stopped', 'waiting'] : ['now', 'working'], pending: ['next', 'waiting'] }
  const stepRow = step => `<li class="${step.status}"><span>${esc(step.text)}</span><span class="state ${words[step.status][1]}">${words[step.status][0]}</span></li>`
  const row = (task, end, note) => `<li class="task"><span class="num">${task.number}</span><div class="what"><b>${esc(task.title)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}${steps.has(task.number) && !task.isDone ? `<ol class="steps-of">${steps.get(task.number).map(stepRow).join('')}</ol>` : ''}</div>${end}</li>`
  const start = (task, isMain) => {
    const id = `task-${task.number}`
    const copy = `In ${scan.path}: start task #${task.number}, "${task.title}".${task.doneWhen ? ` It is done when: ${task.doneWhen}` : ''} When it is done, close it on GitHub.`
    return `<button class="btn small${isMain ? ' main' : ''}"${off(sent.has(id))} data-act="task" data-post="${id}" data-copy="${esc(copy)}">${sent.has(id) ? 'Sent' : 'Start'}</button>`
  }
  const group = (title, rows) => (rows.length ? `<h3>${title}</h3><ol>${rows.join('')}</ol>` : '')
  const isBusy = loose.some(step => step.status !== 'completed')
  const also = [
    ...(isBusy ? loose.map(stepRow) : []),
    ...queued.map(text => `<li class="pending"><span>${esc(text)}</span><span class="state waiting">asked</span></li>`),
  ]
  const together = groups.ready.length > 1 ? 'You can start these together' : groups.working.length ? 'You can start this beside it' : 'You can start'
  return `
    <section class="tasks"><h2>Tasks<span class="count">${scan.issues.closed} of ${scan.issues.total} done</span></h2>
      ${group(isStopped ? 'Stopped when the chat closed' : groups.working.length > 1 ? 'Working on now, at the same time' : 'Working on now', groups.working.map(task => row(task, '', '')))}
      ${also.length ? `<h3>${groups.working.length ? 'Also' : 'Working on now'}</h3><ol class="steps-of">${also.join('')}</ol>` : ''}
      ${group(together, groups.ready.map((task, index) => row(task, start(task, index === 0 && !groups.working.length), task.doneWhen)))}
      ${group('Needs you', groups.you.map(task => row(task, '', task.doneWhen)))}
      ${group('Later', groups.later.map(task => row(task, '', task.why)))}
      ${group('Done', groups.done.map(task => row(task, '<span class="state done">done</span>', '')))}
    </section>`
}

// Each kind of helper has its own colour and mark, while it works and after.
function roleOf(helper) {
  const kind = `${helper.type} ${helper.name}`.toLowerCase()
  if (/consult|advis/.test(kind)) return ['Consultant', 'w-c', 'star']
  if (/tester|re-test/.test(kind)) return ['Tester', 'w-b', 'ring']
  if (/review|checker/.test(kind)) return ['Checker', 'w-k', 'shield']
  return ['Builder', 'w-a', 'branch']
}

function team(helpers, checks) {
  // Whoever is working comes first; of the finished ones, only the latest few.
  const busy = helpers.filter(helper => !helper.isDone)
  const shown = [...busy, ...helpers.filter(helper => helper.isDone).slice(-3).reverse()]
  const rows = shown.map(helper => {
    const [label, colour, mark] = roleOf(helper)
    return `
      <details class="worker${helper.isDone ? ' is-done' : ''}" ${keep(`helper-${helper.id ?? helper.name}`)}>
        <summary><span class="badge ${colour}">${icon(mark)}</span><span class="who ${colour}">${esc(label)}</span><span class="doing">${esc(helper.name)}</span>
          <span class="state ${helper.isDone ? 'done' : 'working'}">${helper.isDone ? 'done' : 'working'}</span>${chev}</summary>
        <pre class="told">${esc(helper.prompt)}</pre>
      </details>`
  })
  const marks = { ok: 'check', bad: 'cross', run: 'ring' }
  return `
    <div class="grid team">
    <section>
      <h2>Helpers${busy.length ? `<span class="count">${busy.length} working</span>` : ''}</h2>
      ${rows.join('') || '<p class="empty">Nobody is helping right now.</p>'}
    </section>
    <section>
      <h2>Checks</h2>
      ${checks.length ? '' : '<p class="empty">This project has no automatic checks yet.</p>'}<div class="checks">${checks.map(check => `<div class="check ${check.tone}">${icon(marks[check.tone])}${esc(check.text)}</div>`).join('')}</div>
    </section>
    </div>`
}

// The Git page: main along the bottom, merged work as small arches on it, open work rising and running on.
let picked = null

function branchItems(scan, focusPr) {
  // The scan only looks back over the merges it lists, so a count that reaches the end means "at least".
  const far = count => (count >= scan.recentMerges.length ? `${count}+` : `${count}`)
  const clash = number => scan.collisions.filter(hit => hit.a === number || hit.b === number).map(hit => (hit.a === number ? hit.b : hit.a))
  const titleOf = number => { const pr = scan.prs.find(one => one.number === number); return pr ? headline(pr.title) : null }
  return [
    ...scan.prs.map(pr => ({
      id: `pr-${pr.number}`, name: headline(pr.title), summary: pr.title, isFocus: pr.number === focusPr,
      kind: pr.isDraft ? 'draft' : 'open', isBad: pr.hasConflict, state: pr.hasConflict ? 'conflict' : pr.isDraft ? 'draft' : 'ready',
      behind: pr.mergesSince, behindText: far(pr.mergesSince), preview: pr.preview,
      facts: [`${pr.fileCount} files changed`, `checks ${pr.checks}`, `last updated ${day(pr.updated)}`],
      shares: [...new Set(clash(pr.number).map(titleOf).filter(Boolean))], tech: `#${pr.number} · ${pr.branch}`,
    })),
    ...scan.laptopOnly.map(item => ({
      id: `local-${item.branch}`, name: shortBranch(item.branch), summary: item.subject, kind: 'local', isBad: false,
      state: item.isOnGitHub ? 'no PR yet' : 'laptop only', behind: item.mergesSince, behindText: far(item.mergesSince), preview: '',
      facts: [item.isOnGitHub ? 'On GitHub, not proposed yet' : 'Only on your laptop', `last changed ${day(item.date)}`], shares: [], tech: item.branch,
    })),
  ].slice(0, 6)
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
  const bad = items.filter(item => item.isBad)
  const old = scan.cleanup.laptopBranches + scan.cleanup.githubBranches
  if (!items.some(item => item.id === picked)) picked = (items.find(item => item.isFocus) ?? items[0])?.id ?? null
  const errors = bad.length
    ? `<details class="errs"><summary><i></i>${bad.length} ${bad.length === 1 ? 'conflict' : 'conflicts'}</summary>
        <div class="pop"><div class="pop-title">Branches that need attention</div>
          ${bad.map(item => `<button class="pop-row" data-branch="${esc(item.id)}"><span><b>${esc(item.name)}</b><span class="meta">${item.behindText} merges behind main</span></span><em>Conflict</em></button>`).join('')}
        </div></details>`
    : ''
  const changed = scan.current?.uncommitted ?? 0
  const facts = [
    changed > 0 ? `<div class="fact"><span class="k">Not saved yet</span><span class="v">${changed} file${changed === 1 ? '' : 's'} changed since the last version</span></div>` : '',
    scan.laptopMain.behind > 0 ? `<div class="fact"><span class="k">Laptop</span><span class="v">${scan.laptopMain.behind} steps behind GitHub</span><button class="link go"${off(sent.has('sync'))} data-act="sync" data-copy="${esc(copy.syncMain)}">${sent.has('sync') ? 'Sent' : 'Update'}</button></div>` : '',
    old > 0 ? `<div class="fact"><span class="k">Old branches</span><span class="v">${old} already merged, safe to clean up</span><button class="link go"${off(sent.has('tidy'))} data-act="tidy" data-copy="${esc(copy.tidy)}">${sent.has('tidy') ? 'Sent' : 'Clean up'}</button></div>` : '',
  ]
  return `
    <section class="git">
      <div class="git-head"><h2>${icon('branch')}${{ live: 'GitHub · Vercel', github: 'GitHub', laptop: 'On this laptop' }[whereOf(scan)]}</h2>${errors}</div>
      <div class="stage" data-picked="${esc(picked ?? '')}">${graph(scan, items)}</div>
      <div class="bcards">${items.map(branchCard).join('')}</div>
      <div class="facts narrow">${facts.join('')}</div>
    </section>`
}

// The Tests page: who tried the site, what broke, and (for a project with AI output) how the AI answered.
const CAST = ['Maya, rushed recruiter on a phone', 'Sam, taps everything', 'Lin, reads every link', 'Omar, slow network', 'Ivy, keyboard only']

function testerCards(list) {
  if (!list.length) return '<p class="empty">No test users have started yet.</p>'
  const pill = { waiting: 'waiting', running: 'working', done: 'done' }
  const cards = list.map((tester, index) => {
    const status = pill[tester.status] ? tester.status : 'waiting'
    const name = String(tester.name ?? `Tester ${index + 1}`)
    return `
      <div class="card tester${fresh(keyOf('tester', tester, index))}">
        <div class="thead"><span class="face f-${(index % 5) + 1}${status === 'running' ? ' is-on' : ''}">${esc(name.trim().charAt(0).toUpperCase())}</span><b>${esc(name)}</b>
          <span class="state ${pill[status]}">${status}</span></div>
        ${tester.persona ? `<div class="persona" title="${esc(tester.persona)}">${esc(tester.persona)}</div>` : ''}
        ${tester.method ? `<div class="soft">${esc(tester.method)}</div>` : ''}
        <div class="meta">found ${Number(tester.found) || 0}</div>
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
        <p class="empty">No test run yet. Ask the Coordinator to test the site and the test users will appear here.</p>
        <p class="soft">${CAST.map(esc).join(' · ')}</p>
        ${tail}
      </section>`
  }
  const testers = run.testers ?? []
  const failures = run.failures ?? []
  const when = [run.target, run.ranAt ? day(String(run.ranAt).slice(0, 10)) : ''].filter(Boolean).join(' · ')
  return `
    <section class="tests">
      <h2${when ? ' class="titled"' : ''}>Test users</h2>
      ${when ? `<div class="meta lede">Tested ${esc(when)}</div>` : ''}
      ${testerCards(testers)}
      <h2 class="sub">Failure modes<span class="count">${failures.length || ''}</span></h2>
      ${failureRows(failures, testers.length)}
      ${tail}
    </section>`
}

// The Review page: was Vibe Team worth it on this project, what it was compared with, and what got in her way.
let reviews = {}

// The five problems Vibe Team was built for, on one sheet of glass floating over the review: does it really solve them?
function problemNotes(review) {
  const asked = reviews['vibe-team']?.problems ?? []
  const notes = review?.problems ?? asked.map(one => ({ title: one.title }))
  if (!notes.length) return ''
  return `
    <div class="notes-light" aria-hidden="true"></div>
    <aside class="notes" aria-label="The problems you started with">
      <div class="meta notes-head">The problems you started with</div>
      ${notes.map((one, index) => {
        const parts = one.parts ?? []
        const done = parts.filter(part => part.isDone).length
        const word = parts.length ? `${done} of ${parts.length}` : 'Not judged'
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
  if (page() !== 'review') hasArrived = false
  if (page() !== 'review' || hasArrived || !sheet) return
  hasArrived = true
  if (isCalm.matches) return
  sheet.animate(
    [{ opacity: 0, transform: 'translate(56px, -10px) scale(.97)' }, { opacity: 1, transform: 'none' }],
    { duration: 760, easing: 'cubic-bezier(.2, .9, .25, 1)' },
  )
}

function reviewPage(review) {
  const side = (row, name) => `<span class="${row.better === name ? 'wins' : ''}" data-side="${name === 'with' ? 'With' : 'Without'}">${esc(row[name])}${row.better === name ? icon('check') : ''}</span>`
  const compare = (review?.compare ?? []).map(row => `<div class="vs"><b>${esc(row.what)}</b>${side(row, 'without')}${side(row, 'with')}</div>`).join('')
  const friction = (review?.friction ?? [])
    .map(item => `<div class="snag"><b>${esc(item.text)}</b>${item.note ? `<div class="soft">${esc(item.note)}</div>` : ''}${item.by === 'you' ? `<div class="meta">You said${item.at ? ` · ${esc(day(item.at))}` : ''}</div>` : ''}</div>`)
    .join('')
  return `
    <div class="review">
      <section>
        <h2 class="titled">${review?.verdict ? esc(review.verdict) : 'No verdict on this project yet'}</h2>
        <p class="lede">${review?.reason ? esc(review.reason) : 'It comes when the project is wrapping up, or any time you ask for a review.'}</p>
        ${compare ? `<div class="vs vs-head meta"><span></span><span>Without Vibe Team</span><span>With Vibe Team</span></div>${compare}
        ${review.basis ? `<p class="meta basis">${esc([review.basis, review.at ? day(review.at) : ''].filter(Boolean).join(' · '))}</p>` : ''}` : ''}
        ${review?.good?.length ? `<h2 class="sub">What helps</h2><ul class="marks good">${review.good.map(text => `<li>${icon('check')}<span>${esc(text)}</span></li>`).join('')}</ul>` : ''}
        <h2 class="sub">Friction</h2>
        <p class="soft">Where the panel itself gets in your way.</p>
        ${friction || '<p class="empty">Nothing noted. Say it in the chat and it is added here.</p>'}
        ${review?.past?.length ? `<p class="soft past">No longer: ${esc(review.past.join(' · '))}</p>` : ''}
      </section>
      ${problemNotes(review)}
    </div>`
}

// What runs in the cloud while she is away. The Coordinator writes it; the page only shows it.
let overnight = {}
const nightWords = { working: ['in the cloud', 'working'], ready: ['ready', 'done'], stuck: ['needs you', 'needs'] }
function overnightBlock(rows) {
  if (!Array.isArray(rows) || !rows.length) return ''
  const row = one => {
    const [word, look] = nightWords[one.status] ?? nightWords.working
    const isLink = /^https:\/\//.test(one.url ?? '')
    const open = isLink ? `<a class="link" href="${esc(one.url)}" target="_blank" rel="noopener">${one.status === 'ready' ? 'Open the preview' : 'Open it'}</a>` : ''
    return `<li class="task"><div class="what"><b>${esc(one.title)}</b>${one.note ? `<span class="soft">${esc(one.note)}</span>` : ''}${open}</div><span class="state ${look}">${word}</span></li>`
  }
  return `<section class="tasks"><h2>Overnight</h2><ol>${rows.map(row).join('')}</ol></section>`
}
async function loadOvernight() {
  try {
    const reply = await fetch('overnight.json')
    const found = reply.ok ? await reply.json() : {}
    if (JSON.stringify(found) === JSON.stringify(overnight) || isHeld()) return
    overnight = found
    if (lastState) draw(lastState)
  } catch {
    // Being written right now: the next look finds it.
  }
}

async function loadReviews() {
  try {
    const found = await (await fetch('reviews.json')).json()
    if (JSON.stringify(found) === JSON.stringify(reviews) || isHeld()) return
    reviews = found
    if (lastState) draw(lastState)
  } catch {
    // No reviews yet, or one is being written: the next look finds it.
  }
}

function pick(id) {
  picked = id
  document.querySelectorAll('.br, .bcard').forEach(node => node.classList.toggle('on', (node.dataset.branch ?? node.dataset.for) === id))
  document.querySelector('.errs')?.removeAttribute('open')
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
  switcher.note = `Could not open ${name}${why ? `: ${why}` : ''}. Still on ${lastState?.scan.project ?? 'the same project'}.`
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
  const notes = posts.filter(post => post.kind === 'note' && !post.answered)
  const counts = {
    now: posts.filter(post => post.kind === 'decision' && !post.answered).length,
    git: 0,
    tests: (state.tests?.failures ?? []).filter(failure => failure.status !== 'fixed').length,
    review: 0,
  }
  const lead = posts.find(post => post.kind === 'decision' && !post.answered)
  const focusPr = Number((lead?.detail ?? '').match(/#(\d+)/)?.[1] ?? 0)
  const body = {
    now: () => `${overnightBlock(overnight[scan.project])}${scan.tasks?.length ? tasksBlock(scan, state.plan ?? [], state.queued) : planBlock(state.plan ?? [], state.helpers, state.queued)}<div class="grid">${coordinator(posts, state.updatedAt)}<div>${shotBlock(scan.shot, scan.live)}${gateBlock(scan.gate)}${advice(notes, scan.library)}</div></div>${team(state.helpers, state.checks)}`,
    git: () => project(scan, state.copy, focusPr),
    tests: () => testsPage(state.tests ?? null, scan?.ai),
    review: () => reviewPage(reviews[scan.project]),
  }[page()]()
  // A redraw while she is looking at older history must not throw her back to the newest end.
  const before = document.querySelector('.stage')
  const looked = before && before.scrollLeft + before.clientWidth < before.scrollWidth - 4 && drawnFor === scan.project ? before.scrollLeft : null
  const isOther = drawnFor !== null && drawnFor !== scan.project
  const isTurned = drawnPage !== null && drawnPage !== page()
  drawnFor = scan.project
  drawnPage = page()
  fill('top', strip(scan, state.stepNote, state.projects ?? []))
  markTab(fill('tabs', tabs(counts)))
  const isDrawn = fill('body', body)
  if (isOther) rise(document.querySelector('.live'))
  if (isOther || isTurned) rise(document.querySelector('#body > .review > section') ?? document.getElementById('body'))
  arrive()
  remember(posts.map(post => post.id))
  if (page() === 'tests' && state.tests) {
    const ids = (kind, list) => (list ?? []).map((item, index) => keyOf(kind, item, index))
    remember([...ids('tester', state.tests.testers), ...ids('fail', state.tests.failures), ...ids('trace', state.tests.traces)])
  }
  // Once the Coordinator has answered a post, its sent mark is no longer needed.
  state.posts.filter(post => post.answered).forEach(post => sent.delete(post.id))
  if (page() === 'git' && isDrawn) {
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
const press = event => { if (event.target.closest?.('button, a, summary, [data-branch]')) isPressing = true }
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
    if (!lastState) fill('body', '<p class="empty">No project state yet. It appears here once the Vibe Team panel is open in the chat.</p>')
  }
}

// "toggle" does not bubble, so it is caught on the way down.
document.addEventListener('toggle', event => {
  const key = event.target.dataset?.keep
  if (!key) return
  if (event.target.open) opened.add(key)
  else opened.delete(key)
  if (key === 'plan') closedPlan = !event.target.open
}, true)

window.addEventListener('resize', () => markTab(true))
document.fonts?.ready.then(() => markTab(true))
window.addEventListener('hashchange', () => lastState && draw(lastState))

// Tell the Coordinator which button was pressed. True only when a chat is there to take it.
async function send(button) {
  const { act, post, choice } = button.dataset
  if (!act) return false
  const body = { kind: act }
  if (post) body.postId = post
  if (act === 'choice') body.choice = Number(choice)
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
    else if (act === 'do' || act === 'task') markSent(post, 'do')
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

// Says whether anyone is there to take a press, before she makes one.
async function checkChat() {
  try {
    const found = (await (await fetch('alive')).json()).hasChat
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
