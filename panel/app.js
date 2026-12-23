// The Tiny PM page. It only reads state.json (written by the panel mod) and draws it.
// Buttons send the owner's choice to the Coordinator (POST act); if the server is down they copy a sentence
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
  pressed = new Map(list(sessionStorage.getItem(`pressed:${project}`)))
  // A half-written wish and its messages belong to the project they were written for.
  Object.assign(preview, { typed: null, note: '', copy: '', isEditing: false })
}
// The project list under the top pill: open or not, the project being switched to, and a line to show under the pill.
// The project list opens under the button that was pressed: the one in the sidebar, or the one beside the Tests heading.
// The project of this tab. It stands in the address, so a reload, a bookmark or another tab each keep their own, and no chat changes it.
const projectAsked = () => new URLSearchParams(location.search).get('project') ?? ''
let tabProject = projectAsked()
function stayWith(project, isMove) {
  tabProject = project
  document.title = `${project} · Tiny PM`
  if (projectAsked() === project) return
  const at = `?project=${encodeURIComponent(project)}${location.hash}`
  if (isMove) history.pushState(null, '', at)
  else history.replaceState(null, '', at)
}
const switcher = { isOpen: false, isInBar: false, pending: null, since: 0, sentAt: 0, want: null, note: '' }
// A chat can close at the moment she switches: send it once more, and after this long give up.
const SWITCH_AGAIN_MS = 12_000
const SWITCH_WAIT_MS = 45_000
// How long switching took last time, so the page can say what to expect.
const usualSwitch = () => Number(localStorage.getItem('switch-ms')) || 3000
const seconds = ms => { const count = Math.max(1, Math.round(ms / 1000)); return `${count} second${count === 1 ? '' : 's'}` }
const SENT = 'Sent to the main agent.'
const SENT_BUSY = 'Queued. The main agent starts it after the current step.'
// Whether a chat with Tiny PM is there. Unknown until the server has said so.
let hasChat = null
// The chats are connected to another copy of this page. And how many Claude sessions run in this project, connected or not.
let isPreview = false
let sessions = 0
// The way back to the chat on this project, and the other projects that have an open chat.
let chatLink = ''
let others = []
// Whether the page's own server can read the code by itself: Claude Code is on this Mac.
let canRead = null
const COPIED = 'Copied. Paste it into your chat and send it.'
const NO_CHAT = 'Copied, not sent. No chat is connected: paste it into a chat and send it.'
const NOT_SENT = 'Not sent and not copied. Select this request, copy it, and send it in a chat.'
// Wakes Tiny PM in the chat it is pasted into.
const WAKE = 'Vibe coding, open the panel. '
const EXPLAINING = 'Preparing an explanation…'
const off = isOff => (isOff ? ' disabled' : '')
// What became of a press, under the button it was made with. Until the chat's own word is there, only that it was sent.
const hint = id => {
  const known = progress(id)
  return `${known}<div class="copied${sent.has(id) && !known ? ' on still' : ''}" role="status">${sent.has(id) ? SENT : COPIED}</div>`
}
// Pressed and not over: the button rests, in every tab and after a reload.
const isPending = id => {
  const one = requestOf(id)
  return sent.has(id) || Boolean(one) && isUnderWay(one)
}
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
const shortBranch = branch => branch.replace(/^[a-z][a-z0-9_-]+\//, '').replace(/-[0-9a-f]{6}$/, '')
const headline = title => title.split(/[,:(]/)[0].trim() || title
// The name of a task says what is done. One word before a colon ("Now: …") does not, so then the words after it stand too.
const workName = title => {
  const first = headline(title)
  if (/\s/.test(first)) return first
  const rest = title.slice(first.length).match(/^:\s*(.+)/)
  const name = rest ? `${first}: ${headline(rest[1])}` : title
  return name.length <= 60 ? name : `${name.slice(0, 59).replace(/\s+\S*$/, '')}…`
}
const icon = (name, extra = '') => `<svg class="icon ${extra}"><use href="#i-${name}"/></svg>`
const chev = `<svg class="chev"><use href="#i-chev"/></svg>`
const page = () => {
  const name = location.hash.slice(1).split('/')[0]
  return PAGES.includes(name) || name === 'why' ? name : name === 'project' ? 'git' : name === 'memory' ? 'review' : 'now'
}
// Five pages, one on show. All five stay drawn, so what was opened, typed or filtered on one is still there when it is opened again.
// Why I built this and the full map are pages of their own.
const isSheets = () => page() !== 'why' && !isFull()
const SHEETS = PAGES.map(name => `<section class="sheet" id="sheet-${name}" data-sheet="${name}" hidden></section>`).join('')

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
const isOnlyHere = scan => outcome?.isOnlyHere(scan, lastState?.publishes) === true
const whereOf = scan => (scan.where === 'live' && !isOnline(scan) ? 'github' : scan.where ?? 'github')

const namesOf = (scan, projects) => (projects.includes(scan.project) ? projects : [scan.project, ...projects])
const projectList = (scan, projects) => `<div class="pop"><div class="pop-title">Your projects</div>${namesOf(scan, projects)
  .map(one => `<button class="pop-row" data-watch="${esc(one)}"${one === scan.project ? ' aria-current="true"' : ''}><span><b>${esc(one)}</b></span>${one === scan.project ? icon('check', 'tick') : ''}</button>`).join('')}</div>`

function pill(scan, projects) {
  const canSwitch = namesOf(scan, projects).length > 1
  const isOpen = switcher.isOpen && !switcher.isInBar
  const name = canSwitch
    ? `<button class="pill-name pick" data-switch aria-haspopup="true" aria-expanded="${isOpen}" title="Switch project">${esc(scan.project)}${chev}</button>`
    : `<span class="pill-name">${esc(scan.project)}</span>`
  if (switcher.pending) {
    return `
    <div class="switcher">
      <div class="live"><span class="live-dot"></span><span>Opening</span><button class="pill-name pick" data-switch aria-haspopup="true" aria-expanded="${isOpen}" title="Switch project">${esc(switcher.pending)}${chev}</button></div>
      ${isOpen ? projectList(scan, projects) : ''}
      <div class="meta switch-note"><span data-wait role="status">About ${seconds(usualSwitch())}</span><button class="link" data-watch="${esc(scan.project)}">Back to ${esc(scan.project)}</button></div>
    </div>`
  }
  return `
    <div class="switcher">
      <div class="live"><span class="live-dot"></span>${name}</div>
      ${canSwitch && isOpen ? projectList(scan, projects) : ''}
      ${switcher.note ? `<div class="meta switch-note" role="status">${esc(switcher.note)}</div>` : ''}
    </div>`
}

// Said only when it matters: what is on the page was read a while ago.
const OLD_MS = 10 * 60_000
function age(scan) {
  const at = Date.parse(scan.scannedAt ?? '')
  if (!at) return ''
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return `${Date.now() - at < OLD_MS ? 'Updated' : 'Last updated'} ${isToday ? '' : `${new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, `}${clock(at)}`
}

// What each page answers. The top bar says it, so no page repeats its own name.
const HEAD = {
  now: ['Now', 'What needs your attention?'],
  structure: ['Structure', 'How does your product work?'],
  git: ['Git', 'What changed, and is it safe to merge?'],
  tests: ['Tests', 'Does your product work?'],
  review: ['Memory', 'What did you decide and learn?'],
  why: ['About Tiny PM', ''],
}
function bar(scan) {
  const [name, asks] = HEAD[page()]
  const offline = scan.lastSeen === undefined ? '' : `<span class="off-line">GitHub unavailable: ${scan.lastSeen ? `showing data from ${clock(scan.lastSeen)}, ${new Date(scan.lastSeen).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'pull requests and tasks unknown'}</span>`
  const projects = lastState?.projects ?? []
  const isOpen = switcher.isOpen && switcher.isInBar
  // Tests names its project beside the heading: a result only means something for the project it came from.
  const project = page() !== 'tests' ? '' : namesOf(scan, projects).length < 2 ? `<span class="bar-project">${esc(scan.project)}</span>`
    : `<div class="bar-project"><button data-switch="bar" aria-haspopup="true" aria-expanded="${isOpen}" title="Switch project"><span>${esc(switcher.pending ?? scan.project)}</span>${chev}</button>${isOpen ? projectList(scan, projects) : ''}</div>`
  // Published straight from this Mac: visitors see it, although GitHub has no copy. Git says where the code is.
  const sent = whereOf(scan) !== 'live' && lastState?.publishes?.link ? lastState.publishes : null
  const stands = sent ? `${whereWords.live} · ${new Date(sent.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : scan.live.date ? `${whereWords[whereOf(scan)]} · ${esc(day((whereOf(scan) === 'laptop' && scan.saved?.date) || scan.live.date))}` : 'No commits'
  return `<div class="bar-name"><h1>${name}</h1>${project}${asks ? `<p>${asks}</p>` : ''}</div>
    <div class="bar-state meta">${offline}<span>${stands}</span><span class="fresh" data-age>${age(scan)}</span></div>`
}

const TAB_MARK = { now: 'bolt', structure: 'layers', git: 'branch', tests: 'flask', review: 'book' }
function tabs(counts) {
  return `<nav class="tabs" aria-label="Pages">${PAGES.map(name => `<a href="#${name}">${icon(TAB_MARK[name], 'tab-icon')}<b>${HEAD[name][0]}</b>${counts[name] ? `<span>${counts[name]}</span>` : ''}</a>`).join('')}<i class="tab-line" aria-hidden="true"></i></nav>`
}

// The end of the sidebar: whether a press on this page reaches a chat, and what Tiny PM is.
function foot() {
  const [look, says] = hasChat === null ? ['', 'Checking the connection'] : hasChat ? [' lit', 'Connected to Claude Code'] : ['', unconnected()]
  return `<div class="link-state" role="status"><i class="dot${look}" aria-hidden="true"></i><span>${says}</span></div>
    ${hasChat && chatLink ? `<a class="link go" href="${esc(chatLink)}" title="Opens in the Claude app on this Mac">Go to its chat</a>` : ''}
    ${hasChat === false && !isPreview ? `<button class="link go" data-copy-text="${esc(connectWords())}">Copy connection prompt</button>` : ''}
    <button class="link go" data-copy-text="${esc(pageAddress())}" title="Opens this project in any browser on this Mac">Copy page address</button>
    <a class="link side-about" href="#why">${icon('info')}About Tiny PM</a>`
}

// The line under the open tab slides to the next one, so it is moved, never drawn again.
const isSide = () => getComputedStyle(document.querySelector('.tabs') ?? document.body).flexDirection === 'column'
function markTab(isNew) {
  const line = document.querySelector('.tab-line')
  // Why I built this is opened from the end of the sidebar, and has no tab.
  if (line) line.style.opacity = page() === 'why' ? 0 : 1
  document.querySelector('.side-about')?.classList.toggle('on', page() === 'why')
  document.querySelectorAll('.tabs a').forEach(link => {
    const isOn = link.hash === `#${page()}`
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

// --- Now: what needs her, who is doing what, what is left, and the advice beside it ---

// Advice carries the name of a helper only when that helper really gave it. A card made by a rule says so itself.
const speaker = post => (post.isFromRules ? (post.role === 'checker' && !/^rule-pr-/.test(post.id) ? 'coordinator' : post.role) : post.by ? post.role : 'coordinator')
const adviser = post => post.adviceBy || speaker(post)
const SAYS = { coordinator: 'Main agent recommends', consultant: 'Consultant recommends', checker: 'Checker says' }
// Advice made by the page's own rules is Tiny PM's, never an agent's.
const nameOf = post => (post.isFromRules && speaker(post) === 'consultant' ? 'Tiny PM' : roleName[speaker(post)])
// Who says it stands above the advice, so the advice does not repeat it.
const bare = advice => {
  const text = advice.replace(/^(the )?(consultant|checker|main agent|coordinator) (recommends|suggests|says|advises)( that)?:?\s+/i, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
// Advice she may take or leave stands in the Advice column, never among what needs her.
const isAdvice = post => post.kind === 'note' && speaker(post) === 'consultant'

// The first thing stands open until she closes it herself.
const shut = new Set()
const keepFirst = (key, isFirst) => (isFirst ? `data-keep="${esc(key)}" data-first${shut.has(key) ? '' : ' open'}` : keep(key))

// The page a question is about, when its words hold a link to one.
function lookLink(post) {
  return openLink(`${post.context} ${post.detail}`)
}
// The first address in saved words that may be opened: a secure one, or this computer's own. Nothing is asked of it, so nothing is claimed.
function addressIn(text) {
  for (const [found] of String(text ?? '').matchAll(/https?:\/\/[^\s)"'<>`]+[^\s)"'<>`.,;:!?]/gi)) {
    if (!URL.canParse(found)) continue
    const { protocol, hostname, username, password } = new URL(found)
    const isLocal = ['localhost', '127.0.0.1'].includes(hostname)
    if (!username && !password && (protocol === 'https:' || isLocal)) return { url: found, isLocal }
  }
  return null
}
const LOCAL_NOTE = 'Opens only while the project runs on this Mac. It may show an error while agents are changing it.'
function openLink(text) {
  const found = addressIn(text)
  return found ? `<p class="look-at"><a class="link go" href="${esc(found.url)}" target="_blank" rel="noopener">Open ${esc(clip(found.url.replace(/^https?:\/\//i, '').replace(/\/$/, ''), 48))} ↗</a>${found.isLocal ? `<span class="soft">${LOCAL_NOTE}</span>` : ''}</p>` : ''
}
// What a part that is done left behind, as its own words say it: a file by its place. An address stands as a link instead.
const madeOf = part => (part.status === 'done' && !addressIn(part.note) && /(^|\s)[\w~.-]*\/[\w~./-]*\.[a-z][a-z0-9]{1,4}\b/i.test(part.note ?? '') ? part.note : '')

const plainWords = text => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// Says nothing that the other does not say already.
const same = (one, other) => !plainWords(other) || plainWords(one).includes(plainWords(other))

// Set apart from the goal, no answer stands out: nothing waits for it.
function decision(post, isFirst, isAside = false) {
  const who = adviser(post)
  // One explanation. A card made by a rule already says there what the advice would say again.
  const said = same(post.text, post.context) ? post.reason : post.context
  // What a backup would hold changes with every commit: the chat's words are from the day it asked, so what is read now takes their place.
  const why = post.covers || said
  const recommend = post.advice && !post.isFromRules
    ? `<div class="recommend by-${who}">${icon(roleIcon[who])}<div><small>${SAYS[who]}</small><b>${esc(bare(post.advice))}</b></div></div>`
    : ''
  const done = sent.get(post.id)
  const isSent = sent.has(post.id)
  const look = index => (done === index ? 'picked' : index === 0 && !isSent && !isAside ? 'main' : '')
  // Her answer can reach only the chat that asked. While others are open and that one is not, a button would reach nobody.
  const isAway = Boolean(post.chat) && (lastState?.chats ?? []).length > 0 && !lastState.chats.some(chat => chat.id === post.chat)
  const later = !isAway ? '' : `<button class="btn"${off(isSent)} data-act="skip" data-post="${esc(post.id)}" data-skip="${esc(post.id)}">Not now</button>`
  const choices = (isAway ? [] : post.choices)
    .map((choice, index) => `<button class="btn ${look(index)}"${off(isSent)} data-act="choice" data-post="${esc(post.id)}" data-choice="${index}" data-copy="${esc(choice.copy)}" data-log="${esc(post.advice)}" data-decision="Chose: ${esc(choice.label)}">${esc(choice.label)}</button>`)
    .join('')
  const pr = prOf(post)
  // Whether it is ready to merge is judged by looking: only that question needs to say that there are no pictures.
  const isMerge = pr && post.id === `rule-pr-${pr.number}`
  const changes = pr && /^https:\/\/github\.com\//.test(pr.url ?? '') ? `<a class="link" href="${esc(pr.url)}/files" target="_blank" rel="noopener">View changes ↗</a>` : ''
  const explain = `<button class="btn ghost"${explainOff(post, isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">${icon('help')}Explain</button>`
  const about = post.about || (pr ? `PR #${pr.number}` : '')
  // For a pull request the technical line repeats its name and its checks: only its size is new.
  const technical = pr && post.isFromRules ? `${count(pr.fileCount, 'file')} changed` : post.detail
  // What it is for, when that was written down: the part of the goal, and what comes after that part.
  const tied = isAside ? null : outcome?.partAsked(lastState?.goals ?? [], post.tie)
  const asker = (lastState?.requests ?? []).find(one => one.state === 'approval' && one.asks === post.id)
  const needsFiles = !isAway && post.choices.some(choice => /\b(attach|upload|paste|drop)/i.test(choice.label))
  const more = [post.covers && said && `<p>When it was asked${post.at ? `, ${esc(when(post.at))}` : ''}: ${esc(said)}</p>`, post.reason !== said && post.reason && `<p>${esc(post.reason)}</p>`, post.full && `<div class="full">${plain(post.full)}</div>`, technical && `<p>${esc(technical)}</p>`].filter(Boolean).join('')
  return `
    <details class="need${post.chat ? ' asked' : ''}" ${keepFirst(`need-${post.id}`, isFirst)}>
      <summary>${isAside ? icon('star', 'suggests') : sign('you')}${isAside ? `<span class="from">${nameOf(post)}${about ? ` · ${esc(about)}` : ''}</span>` : kindOf('Decision', tied ? outcome.heldBy(tied.goal, tied.part).length : 0, `<span class="from"> · ${nameOf(post)}${about ? ` · ${esc(about)}` : ''}</span>`)}<b class="q">${esc(post.text)}</b>${chev}</summary>
      <div class="need-in">
        ${why ? `<div class="ctx">${esc(why)}</div>` : ''}
        ${tied ? `<p class="soft">For part ${tied.goal.parts.indexOf(tied.part) + 1}, “${esc(bareName(tied.part))}”.${afterWords(tied.goal, tied.part)}</p>` : ''}
        ${asker ? `<p class="soft">Asked for your request “${esc(asker.label)}”${same(post.text, asker.about) ? '' : `: ${esc(asker.about)}`}.</p>` : ''}
        ${!pr ? lookLink(post) : isMerge || pr.proof ? proofBlock(pr) : tryLink(pr) && `<p class="look-at">${tryLink(pr)}</p>`}
        ${recommend}
        ${isAway ? '<p class="soft">The chat that asked this is not open. Open it to answer, or choose “Not now” to put the question away.</p>' : post.choices.length || post.isFromRules ? '' : '<p class="soft">Answer this question in the chat.</p>'}
        <div class="choices">${choices}${later}${changes}${changes && more ? '' : explain}
          ${more ? `<details class="context" ${keep(`tech-${post.id}`)}><summary>Context${chev}</summary><div>${more}${changes && explain}</div></details>` : ''}</div>
        ${needsFiles ? '<p class="soft">Files go in the Claude chat: attach them there. This page can only send your choice.</p>' : ''}
        ${hint(post.id)}
        ${explained(post)}
      </div>
    </details>`
}

// What kind of thing waits, and how much waits with it.
const kindOf = (word, held, from = '') => `<span class="kind">${word}${held ? ` · holds up ${count(held, 'part')}` : ''}${from}</span>`
// The number is said beside it, so a name that begins with one is said without.
const bareName = part => clip(part.name.replace(/^(part|step)\s*\d+\s*[:：.]\s*/i, ''), 60)
const afterWords = (goal, part) => {
  const held = outcome?.heldBy(goal, part) ?? []
  return held.length ? ` ${esc(joined(held.map(one => `“${bareName(one)}”`)))} cannot start before it is done.` : ''
}

// A part that cannot go on without something from her: what is missing, what waits for it, and the press for when it is there.
function blocker(scan, { goal, part, number, held }, isFirst) {
  const waits = waitOf(part)
  return `
    <details class="need" ${keepFirst(`need-goal-${goal.id}:${number}`, isFirst)}>
      <summary>${sign('you')}${kindOf('Blocked', held.length + 1)}<b class="q">Waiting for ${esc(waits)}</b>${chev}</summary>
      <div class="need-in">
        <div class="ctx">Part ${number}, “${esc(bareName(part))}”, cannot ${part.status === 'doing' ? 'go on' : 'start'} yet.${afterWords(goal, part)}</div>
        <p class="soft">Send what is missing in the Claude chat, then press the button. The chat checks that it is there before it starts.</p>
        <div class="choices">${goalButton(scan, goal, number, isFirst)}</div>
        ${hint(`goal-${goal.id}:${number}`)}
      </div>
    </details>`
}

function tip(post) {
  const isSent = sent.has(post.id)
  const who = speaker(post)
  return `
    <div class="tip by-${who}">
      <div class="badge">${icon(roleIcon[who])}</div>
      <div class="tip-body">
        <div class="role">${nameOf(post)}</div>
        <div class="title">${esc(post.text)}</div>
        ${post.context ? `<div class="soft">${esc(post.context)}</div>` : ''}
        ${post.source ? `<div class="source">${icon('book')}${esc(post.source)}</div>` : ''}
        <div class="acts">
          ${post.doIt ? `<button class="link go"${off(isSent)} data-act="do" data-post="${esc(post.id)}" data-copy="${esc(post.doIt)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Get a plan">Get a plan</button>` : ''}
          <button class="link"${off(isSent)} data-act="skip" data-post="${esc(post.id)}" data-skip="${esc(post.id)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Not now">Not now</button>
          <button class="link"${explainOff(post, isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">Explain</button>
        </div>
        ${hint(post.id)}
        ${explained(post)}
      </div>
    </div>`
}

// What to settle in this stage. A filled mark is read from the project; an empty ring is hers to answer.
// For a goal that stays on this computer, what only a published product needs stands apart and does not count.
function gateBlock(scan, goals) {
  const { gate } = scan
  if (!gate?.items?.length) return ''
  const agreed = goals.filter(goal => goal.isAgreed)
  const isLocal = Boolean(outcome) && agreed.length > 0 && agreed.every(goal => outcome.isEarly(goal, scan, lastState?.publishes))
  const { now, later } = isLocal ? outcome.splitGate(gate, agreed[0], scan, lastState?.publishes) : { now: gate.items, later: [] }
  const marks = items => items.map(item => `<li class="${item.isDone ? 'ok' : ''}">${icon(item.isDone ? 'check' : 'ring')}<span>${esc(item.text)}</span></li>`).join('')
  const rest = later.length ? `<details class="more" ${keep('gate-later')}><summary>${chev}For later<span class="count">${later.length}</span></summary><p class="soft">${outcome.isLocalGoal(agreed[0], scan) ? `“${esc(agreed[0].title)}” runs on this computer and does not need these.` : 'The project is only on this Mac, and the goal does not mention publishing. These can wait.'}</p><ul class="marks">${marks(later)}</ul></details>` : ''
  const title = ['Online', 'Shared'].includes(gate.stage) ? 'Production readiness' : `To finish ${esc(gate.stage)}`
  return `<section class="gate"><h2>${title}</h2>${now.length ? `<ul class="marks">${marks(now)}</ul>` : ''}${rest}</section>`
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
    else if (before) groups.later.push({ ...task, why: `Waiting for task ${before.number}`, because: `Task ${before.number}, ${before.title}` })
    else if (busy) groups.later.push({ ...task, why: `Waiting for task ${busy.number}`, because: `Task ${busy.number}, ${busy.title}: both change the same files` })
    else if (!(task.touches ?? []).length && groups.working.length + groups.ready.length > 0) groups.later.push({ ...task, why: 'Files not listed', because: 'The task does not say which files it changes, so it cannot run beside another one' })
    else groups.ready.push({ ...task, why: '' })
  }
  return { groups, steps, loose }
}

function startButton(scan, task, isMain) {
  const id = `task-${task.number}`
  const copy = `In ${scan.path}: start task #${task.number}, "${task.title}".${task.doneWhen ? ` It is done when: ${task.doneWhen}` : ''} When it is done, close it on GitHub.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(isTaken(id))} data-act="task" data-post="${id}" data-copy="${esc(copy)}">${isTaken(id) ? 'Sent' : 'Start'}</button>`
}
// Starts one named improvement of a part, or puts the site online. The chat explains first and waits for her yes.
function partButton(scan, key, name, isMain) {
  const copy = `In ${scan.path}: I want to do this next: "${name}". Tell me what you would do. Start when I say yes.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(isPending(key))} data-act="part" data-post="${key}" data-copy="${esc(copy)}">${isPending(key) ? 'Sent' : 'Get a plan'}</button>`
}
// The circle in front of a thing says how far it is, with the same signs as the stages at the top.
const signs = { open: 'Not started', now: 'In progress', you: 'Needs you', built: 'Reviewed', bad: 'Blocked', done: 'Done', idea: 'Proposed' }
const sign = (look, isLive) => `<i class="sign ${look}${isLive ? ' lit' : ''}" role="img" aria-label="${signs[look]}">${look === 'done' ? icon('check') : ''}</i>`
const taskRow = (name, note, end, mark = '', kind = '') => `<li class="task">${mark}<div class="what">${kind ? `<span class="kind">${kind}</span>` : ''}<b>${esc(name)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}</div>${end}</li>`
const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`

// Everything that waits for her, in one place: decisions, results from the night, tasks only she can do, reminders. The number
// beside the title is the one on the tab.
const needsCount = work => work.decisions.length + toReview(lastState).length + work.night.back.length + work.sorted.groups.you.length + work.turns.length + work.unverified.length + work.notes.filter(post => !isAdvice(post)).length
function yourTurn(scan, work, isComplete = false) {
  const { decisions, turns, unverified, night, sorted: { groups } } = work
  const notes = work.notes.filter(post => !isAdvice(post))
  // What holds up the most comes first. Of two that hold up as much, the missing thing before the decision.
  const first = [
    ...turns.filter(one => one.kind === 'blocked').map(one => ({ held: one.held.length + 1, html: isFirst => blocker(scan, one, isFirst) })),
    ...decisions.map(post => {
      const tied = outcome?.partAsked(lastState?.goals ?? [], post.tie)
      return { held: tied ? outcome.heldBy(tied.goal, tied.part).length + 1 : 0, html: isFirst => decision(post, isFirst) }
    }),
  ].sort((one, other) => other.held - one.held)
  const rows = [
    ...night.back.map(one => taskRow(one.title, one.note, nightEnd(one), sign('you')) + versionRows(scan, one)),
    ...groups.you.map(task => taskRow(task.title, task.doneWhen && `Done when: ${task.doneWhen}`, startButton(scan, task, false), sign('you'))),
    ...turns.filter(one => one.kind !== 'blocked').map(({ goal, part, number, kind }, index) => {
      const last = goal.parts.filter(one => one.status === 'done').at(-1)
      return taskRow(part.name, `${part.status === 'doing' ? `Started, but no agent is working on it. ${part.note ? `${part.note.replace(/\.$/, '')}. ` : ''}Part of` : `${last ? `${shortName(last)} is done. ` : ''}Next part of`} “${goal.title}”.`, goalButton(scan, goal, number, index === 0 && !first.length), sign('you'), kind === 'paused' ? 'Paused' : 'Ready to start')
    }),
  ]
  rows.push(...unverified.map(goal => taskRow(`Verify “${goal.title}”`, 'Every part is done. The result has not been checked yet.', checkButton(scan, goal, !decisions.length && !turns.length), sign('you'), 'Ready to verify') + (progress(`goal-${goal.id}:check`) && `<li class="opens">${progress(`goal-${goal.id}:check`)}</li>`) + madeIn(goal)))
  const count = needsCount(work)
  // Once the goal is reached, that is said there.
  if (isComplete && !count) return ''
  return `
    <section class="yours${count || notes.length ? '' : ' calm'}">${count || notes.length ? `<h2>Needs you${count ? `<span class="count">${count}</span>` : ''}</h2>` : `<p class="quiet-line">${icon('check')}<span>No decisions needed</span></p>`}
      ${first.map((one, index) => one.html(index === 0)).join('')}
      ${rows.length ? `<ol class="rows list">${rows.join('')}</ol>` : ''}
      ${reviewRows(lastState)}
      ${notes.map(tip).join('')}
      ${isComplete ? '' : closedCards(work)}
    </section>`
}

// Cards that closed without an answer, because of what is known now. Shown for three days, so nothing disappears without a word.
const CLOSED_MS = 3 * 24 * 3600_000
function closedCards({ closed }) {
  if (!closed.length) return ''
  return `<details class="more closed-cards" ${keep('closed-cards')}><summary>${chev}${count(closed.length, 'earlier item')} closed automatically</summary><ul>${closed.map(post => `<li><b>${esc(post.text)}</b><span class="soft">${esc(post.closed.why)}</span></li>`).join('')}</ul></details>`
}

// Where the result can be seen before it was verified: the newest address its parts or results name. The row above says that nobody checked it.
function madeIn(goal) {
  const opens = [...(goal.doneWhen ?? []).map(one => one.how), ...goal.parts.map(part => part.note)].reverse().map(openLink).find(Boolean)
  return opens ? `<li class="opens">${opens}</li>` : ''
}

// Asks a chat to look at the result. The page never calls a goal complete by itself.
function checkButton(scan, goal, isMain, label = 'Verify') {
  const id = `goal-${goal.id}:check`
  const copy = `In ${scan.path}: every part of "${goal.title}" is done, and its newest version is not verified. Open it as a visitor or user would, check each agreed result (${(goal.doneWhen ?? []).map((one, index) => `${index + 1} "${one.text}"`).join(', ') || 'none is written down: ask me what must be true'}), fix what does not pass, and send verified with mcp__vibe-team__goal (goal "${goal.id}").`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(isPending(id))} data-act="part" data-post="${id}" data-copy="${esc(copy)}">${isPending(id) ? 'Sent' : label}</button>`
}

// The goal is reached. Five things, in the order they are asked: what was accomplished, how it was verified, where to see it, what needs
// attention, and how to change something later. While agents work on something else it is one line.
function reachedBlock(state, work, isBusy) {
  const { scan } = state
  const { goal, isChanged } = work.standing
  const { summary, link, see, next, at } = goal.verified
  const isLink = /^https?:\/\//i.test(link)
  const place = link.replace(/^https?:\/\//i, '').replace(/\/$/, '')
  const open = look => (isLink ? `<a class="${look}" href="${esc(link)}" target="_blank" rel="noopener">Open ${esc(clip(place, 44))} ↗</a>` : '')
  const date = new Date(at)
  // The chat asked something about the result itself: nothing here says that it is finished until she answers.
  const isAsked = work.standing.asks.length > 0
  const stands = isAsked ? 'Waiting for your answer' : 'Goal complete'
  const mark = sign(isAsked ? 'you' : 'done')
  if (isBusy) return `<section class="reached brief"><p class="quiet-line">${mark}<span>${stands}: ${esc(goal.title)}</span>${open('link go')}</p></section>`
  const waits = needsCount(work)
  // A chat can call its question recommended and still wait for the answer: the page does not say that there is none.
  const asked = work.standing.recommended.filter(post => post.kind === 'decision')
  const isHers = goal.doneWhen.every(one => one.by === 'you')
  const checks = goal.doneWhen.map(one => `<li class="ok">${icon('check')}<span><b>${esc(one.text)}</b><small>${one.by === 'you' && !isHers ? 'You confirmed it. ' : ''}${esc(one.how)}</small></span></li>`).join('')
  const example = next ? ` For example: “${esc(next)}”` : ''
  const row = (name, inside) => `<div><dt>${name}</dt><dd>${inside}</dd></div>`
  return `
    <section class="reached" aria-labelledby="reached-name">
      <p class="reached-state${isAsked ? ' is-asked' : ''}">${mark}${stands}</p>
      <h2 id="reached-name">${esc(goal.title)}</h2>
      <p class="reached-sum">${esc(summary)}</p>
      ${isLink ? `<p class="look-at">${open(waits ? 'btn' : 'btn main')}${addressIn(link)?.isLocal ? `<span class="soft">${LOCAL_NOTE}</span>` : ''}</p>` : ''}
      <dl class="about-agent">
        ${see ? row('Where to find it', esc(see)) : ''}
        ${row('Verified', `<ul class="marks">${checks}</ul><span class="soft">${isHers ? 'You confirmed this' : 'Checked by the Main agent'} on ${esc(date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))} at ${clock(at)}.${isChanged ? `${scan.live?.sha && goal.verified.sha && scan.live.sha !== goal.verified.sha ? ` The project changed after this check${scan.live.subject ? `: “${esc(clip(scan.live.subject, 70))}”` : ''}.` : ' It was published again after this check.'} That version is not verified.` : ''}</span>${isChanged ? `<span class="again">${checkButton(scan, goal, false, 'Verify again')}</span>` : ''}`)}
        ${row('Needs you', `${waits ? `${count(waits, 'item')}, listed ${isAsked ? 'above' : 'below'}` : asked.length ? `Nothing is required. ${count(asked.length, 'question')} for you under Recommended: “${esc(clip(asked[0].text, 90))}”` : 'Nothing. The goal needs no more work.'}${closedCards(work)}`)}
        ${row('Change it later', hasChat ? `Tell Claude in the connected chat what should be different.${example}` : `Start a Claude Code chat in the folder <b>${esc(scan.project)}</b> and say what should be different.${example} Typing <code>/tiny-pm</code> there connects this page.`)}
      </dl>
    </section>`
}

// What the goal does not depend on, folded: worth doing, nice to have, and what public use at scale would ask for.
function beyondBlock(state, work) {
  const { scan } = state
  const { standing, better, wantsVercel } = work
  const rowsOf = list => list.map(one => jobRow({ key: one.key, look: 'suggested', name: one.name, end: partButton(scan, one.key, one.name, false), about: [['Why', esc(one.why)]] }))
  const cards = list => list.filter(post => !isAdvice(post)).map(post => (post.kind === 'decision' ? decision(post, false, true) : tip(post))).join('')
  const jobs = rows => (rows.length ? `<ol class="rows jobs">${rows.join('')}</ol>` : '')
  const open = isSite(scan) ? better : []
  const marks = standing.readiness.length ? `<ul class="marks">${standing.readiness.map(item => `<li>${icon('ring')}<span>${esc(item.text)}</span></li>`).join('')}</ul>` : ''
  const hosting = wantsVercel ? [{ key: 'part-hosting', name: ONLINE, why: 'You get a link to share, and a preview of every pull request.' }] : []
  const groups = [
    ['Recommended', standing.recommended.filter(post => !isAdvice(post)).length, cards(standing.recommended)],
    ['Optional improvements', standing.optional.filter(post => !isAdvice(post)).length + hosting.length + (isSite(scan) ? 0 : better.length), cards(standing.optional) + jobs(rowsOf([...hosting, ...(isSite(scan) ? [] : better)]))],
    ['Production readiness', standing.readiness.length + open.length, marks + jobs(rowsOf(open))],
  ].filter(([, total]) => total)
  if (!groups.length) return ''
  return `<section class="beyond"><h2>Not part of this goal</h2><p class="soft">Suggestions for later. The goal is complete without them.</p>
    ${groups.map(([name, total, inside]) => `<details class="group" ${keep(`beyond-${name.split(' ')[0].toLowerCase()}`)}><summary><h3>${name}<span class="count">${total}</span></h3>${chev}</summary>${inside}</details>`).join('')}</section>`
}

// Is the chat at work on this right now? A part or task can be started while nobody is on it.
const isBusyNow = state => hasChat !== false && state.isWorking === true
// Every open chat's own work. A page from before there were several is one chat.
const chatsOf = state => state.chats ?? [{ isWorking: state.isWorking === true, plan: state.plan ?? [], helpers: state.helpers ?? [] }]
// Is a chat at work right now on a step like this?
const isOnStep = (state, isIt) => hasChat !== false && chatsOf(state).some(chat => chat.isWorking && chat.plan.some(isIt))
const aside = word => `<span class="soft aside">${word}</span>`
const mark = (word, look) => `<span class="state ${look}">${word}</span>`

const when = at => {
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return `${isToday ? '' : `${new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, `}${clock(at)}`
}
// With no sign of an agent for this long, the page says when the last one was instead of guessing why.
const SILENT_MS = 10 * 60_000
const ENDED_MS = 30 * 60_000
const DAY_MS = 24 * 3600_000

// How an agent stands: a word, its colour and why. "Stuck" and "Waiting" only on something that was seen; else when it was last active.
function stateOf(facts, isAtWork, word, isWaitingFor = '') {
  const last = facts.at ? `Last active ${when(facts.at)}.` : ''
  if (hasChat === false) return ['Stopped', 'off', `Its chat is closed. ${last}`]
  if (facts.stuck) return ['Stuck', 'bad', `The same step failed ${facts.stuck.times} times in a row: “${facts.stuck.what}”.`]
  if (!isAtWork && isWaitingFor) return ['Waiting', 'wait', isWaitingFor]
  if (facts.waits) return ['Waiting', 'wait', facts.waits]
  if (!isAtWork) return ['Idle', 'off', last || 'Its steps are not finished.']
  return [word, 'on', facts.at && Date.now() - facts.at > SILENT_MS ? last : '']
}

const bareStep = text => text.replace(/^(Task|Part) #?\d+:\s*/i, '')

// A row says who, what and how it stands. A press opens the agent itself (agent.js); one in the cloud leaves no record here.
function agentRow(role, look, name, state, facts, id, more = {}) {
  const [word, tone, why] = state
  const note = [more.note, why].filter(Boolean).join(' ')
  const line = `<i class="dot by-${look}${tone === 'on' ? ' lit' : ''}" aria-hidden="true"></i><span class="what"><span class="line"><span class="who">${esc(role)}</span><b>${esc(name)}</b></span>${note ? `<span class="soft">${esc(note)}</span>` : ''}${id && tone === 'on' ? soFar(id) : ''}</span><span class="is ${tone}">${esc(word)}</span>`
  if (id) rowOf.set(id, { role, look, name, state, facts, steps: more.steps, told: more.told })
  const html = id ? `<li class="agent"><a class="task" href="${esc(agentLink(id))}">${line}${chev}</a></li>` : `<li class="agent task">${line}</li>`
  return { html, tone, isThing: more.isThing !== false, id }
}

// One row for each agent on this project: the main agent of every open chat, its helpers, and those in the cloud.
const AT_WORK = { Checker: 'Reviewing', Tester: 'Testing', Consultant: 'Advising', Builder: 'Working' }
function agentRows(state, work) {
  const chats = chatsOf(state).flatMap((chat, index) => {
    const helpers = chat.helpers ?? []
    const running = helpers.filter(one => !one.isDone)
    const facts = chat.main ?? {}
    const left = chat.plan.filter(step => step.status !== 'completed')
    const step = left.find(one => one.status === 'in_progress') ?? left[0]
    const asked = facts.asked && work.decisions.find(post => post.id === facts.asked)
    const isShown = chat.isHere !== false && (chat.isWorking || left.length || asked || facts.waits || facts.stuck)
    const task = (state.scan.tasks ?? []).find(one => one.number === Number(/^Task #?(\d+):/.exec(step?.text ?? '')?.[1]))
    const name = step ? bareStep(step.text) : asked ? asked.text : chat.isWorking ? 'Answering your message' : facts.last || 'No current step'
    const waits = asked ? 'Your decision, under Needs you.' : running.length ? `${joined([...new Set(running.map(titleOf))])} to finish.` : ''
    const note = [task && `${task.title}.`, chat.plan.length > 1 && step && `Step ${chat.plan.indexOf(step) + 1} of ${chat.plan.length}.`].filter(Boolean).join(' ')
    return [
      ...(isShown ? [agentRow('Main agent', 'main', name[0].toUpperCase() + name.slice(1), stateOf(facts, chat.isWorking, 'Working', waits), facts, `main-${chat.id ?? index}`, { steps: chat.plan.map(one => ({ ...one, text: bareStep(one.text) })), note, isThing: !(step && inGoal(state)(step)) })] : []),
      ...helpers.flatMap(helper => {
        // One that failed stands with the others for a while. One that finished or was stopped is listed under them.
        const isBad = helper.isDone && helper.end === 'failed' && Date.now() - helper.endedAt < ENDED_MS
        if (helper.isDone && !isBad) return []
        return [helperRow(helper, isBad ? ['Failed', 'bad', 'It ended before it was finished.'] : stateOf(helper, true, AT_WORK[roleOf(helper)] ?? 'Working'))]
      }),
    ]
  })
  return [...chats, ...work.night.away.map(one => agentRow('Cloud agent', 'cloud', one.title, ['Working', 'on', one.note ?? ''], {}, ''))]
}

function helperRow(helper, stands) {
  const role = titleOf(helper)
  const what = helper.name.startsWith(`${role}:`) ? helper.name.slice(role.length + 1).trim() : helper.name.replace(new RegExp(`^(${roleOf(helper)}|helper)\\s*:?\\s*`, 'i'), '')
  return agentRow(role, roleOf(helper).toLowerCase(), what ? what[0].toUpperCase() + what.slice(1) : helper.name, stands, helper, String(helper.id ?? helper.name), { told: helper.prompt })
}
// The agents that are done, newest first. A stop on purpose is not a failure, and who stopped it is said only when it was seen.
const ENDS = { completed: ['Finished', 'done'], stopped: ['Stopped', 'off'], failed: ['Failed', 'bad'] }
function endedAgents(state, rows) {
  const ended = chatsOf(state).flatMap(chat => chat.helpers ?? [])
    .filter(one => one.isDone && ENDS[one.end] && Date.now() - one.endedAt < DAY_MS && !(one.end === 'failed' && Date.now() - one.endedAt < ENDED_MS))
  const left = agentsLeft(state, rows.map(row => row.id))
  const all = [...ended, ...left].sort((one, other) => (other.endedAt ?? other.at ?? 0) - (one.endedAt ?? one.at ?? 0))
  if (!all.length) return ''
  const list = all.map(one => (one.isMain ? agentRow('Main agent', 'main', nameIn(one), standsOf(state, one), one, one.id) : helperRow(one, standsOf(state, one))).html)
  return `<details class="more" ${keep('agents-ended')}><summary>${chev}Ended recently<span class="count">${all.length}</span></summary><ol class="rows list">${list.join('')}</ol></details>`
}

// Why nobody is connected, as far as it can be read. A Claude session works without Tiny PM until it is opened there.
const connectWords = () => WAKE.trim() + (tabProject ? ` The project is ${tabProject}.` : '')
// The address of this project's page: it works in any browser on this Mac, and stays on this project.
const pageAddress = () => `${location.origin}/${tabProject ? `?project=${encodeURIComponent(tabProject)}` : ''}`
const unconnected = () =>
  isPreview ? 'This is a preview. Your sessions are connected to localhost:8770.'
  : others.length ? `No open chat works on ${esc(tabProject)}. Chats are open on ${esc(others.join(', '))}.`
  : sessions ? `${count(sessions, 'Claude session')} running, none connected`
  : 'Not connected to Claude Code'

// With nobody at work this is one quiet line; what was left unfinished opens under it.
function doingBlock(state, work, rows) {
  const list = `<ol class="rows list">${rows.map(row => row.html).join('')}</ol>`
  // A failure in a chat that is closed is history, not something at work.
  const isActive = row => row.tone !== 'off' && !(hasChat === false && row.tone === 'bad')
  const requests = reviewsAway(state) + endedAgents(state, rows) + requestList(state, work)
  if (rows.some(isActive)) return `<section class="doing"><h2>Agents<span class="count">${rows.length}</span></h2>${list}${requests}</section>`
  const seenAt = Math.max(0, ...chatsOf(state).flatMap(chat => [chat.main?.at ?? 0, ...(chat.helpers ?? []).map(one => one.endedAt ?? one.at ?? 0)]))
  // Without a chat the sidebar says so. Here is only what is left of it.
  if (hasChat === false && !rows.length && !requests) return ''
  return `
    <section class="doing rest" aria-label="Agents">
      ${hasChat === false ? '' : `<p class="quiet-line"><i class="dot" aria-hidden="true"></i><span>No active agents${seenAt ? ` · Last activity ${when(seenAt)}` : ''}</span></p>`}
      ${rows.length ? `<details class="more" ${keep('agents-stopped')}><summary>${chev}${count(rows.length, 'agent')} stopped before finishing</summary>${list}</details>` : ''}
      ${requests}
    </section>`
}

// The advice that rules give, and whether a change is ready: one file for the page and the chats. Without it nothing is called ready.
let advisor = null
// The steps a recommendation can offer, and the words that go with each.
let steps = null
// Whether the goal is reached, and what still keeps it open: the same file as in the chats, so the two never disagree.
let outcome = null
let [planner, judge] = [null, null] // design.js and verify.js: what a goal plans, and whether a test result still counts
const isLoaded = Promise.all([import('./outcome.js').then(found => { outcome = found }, () => null), import('./advice.js').then(found => { advisor = found }, () => null), import('./handoff.js').then(found => { steps = found }, () => null), import('./design.js').then(found => { planner = found }, () => null), import('./verify.js').then(found => { judge = found }, () => null)])
const placeOf = (state, pr) => advisor?.placeOf(pr, state.verdicts ?? {}, state.scan.prs) ?? { place: 'unknown', why: 'Status could not be read' }

// At most three pieces of advice, each once: not when the same is asked under "Needs you" or listed as a thing to do.
function tipsNow(state, work) {
  if (!advisor) return []
  const { scan } = state
  const own = work.notes.filter(isAdvice).map(post => ({ id: post.id, isRule: post.isFromRules, source: post.source || 'No technique named', title: post.text, why: post.context, step: post.next || 'plan', more: post.reason, files: post.detail ? [post.detail] : [], explain: post.explain, explanation: post.explanation, explainPending: post.explainPending }))
  const known = state.tips ?? {}
  const rules = advisor.adviceFor({ scan, goals: state.goals ?? [], verdicts: state.verdicts ?? {}, chats: hasChat === false ? [] : chatsOf(state), learned: lessonsOf(scan.project).map(one => one.goal) })
    .filter(one => !(known.gone ?? []).includes(one.id) && !skipped.has(one.id))
    .map(one => ({ ...one, explain: `Explain this recommendation, with one example from my own project: ${one.title}. ${one.why}`, explanation: known.explained?.[one.id], explainPending: (known.explaining ?? []).includes(one.id) }))
  const isStuck = one => one.id.startsWith('tip-stuck-')
  const asked = [...work.decisions, ...work.notes.filter(post => !isAdvice(post)), ...work.better.map(one => ({ id: one.key, text: one.name }))]
  const shown = []
  for (const one of [...rules.filter(isStuck), ...own.filter(one => !one.isRule), ...rules.filter(one => !isStuck(one)), ...own.filter(one => one.isRule)])
    if (!advisor.isAsked(one, [...asked, ...shown.map(({ id, title }) => ({ id, text: title }))])) shown.push(one)
  return shown.slice(0, advisor.MOST)
}

// --- Handing a recommendation to the Main agent, and what became of it ---

// What only this page knows: a request it copied or sent. The plugin's own word replaces it as soon as there is one.
let pressed = new Map()
const SURE_MS = 15_000
const requestOf = from => {
  const own = pressed.get(from)
  const known = (lastState?.requests ?? []).findLast(one => one.from === from)
  return own && !(known && (known.id === own.id || known.at >= own.at - 2000)) ? own : known
}
const isOpenChat = id => hasChat !== false && chatsOf(lastState).some(chat => chat.id === id)

// A word, its colour and what it means. Nothing is called done before the Main agent reported it.
function howFar(one) {
  const isGone = !isOpenChat(one.chat)
  switch (one.state) {
    case 'failed': return one.chat ? ['Failed', 'bad', `${one.note} You can start it again.`] : ['Not sent', 'bad', 'No session took it, and the browser refused the copy. Try again.']
    case 'copied': return ['Copied', 'off', 'Not sent. Paste it into a Claude session.']
    case 'sent': return Date.now() - one.at < SURE_MS ? ['Sent', 'on', 'Waiting for the Main agent to receive it.'] : ['Sent', 'wait', 'Not confirmed. The connected session may use an older version of Tiny PM. Check it there.']
    case 'received': return isGone ? ['Interrupted', 'bad', 'The session closed before it started.'] : one.by ? ['Queued', 'wait', one.note || 'It starts in a moment.']
      : chatsOf(lastState).some(chat => chat.id === one.chat && chat.isWorking) ? ['Queued', 'on', one.note || 'The Main agent starts it after its current step.'] : ['Received', 'on', one.note || 'The Main agent starts it next.']
    case 'started': return isGone ? ['Interrupted', 'bad', 'The session closed before it reported a result.'] : ['Running', 'on', one.by === 'apart' ? 'A background agent does it. Your chat is not interrupted.' : one.by ? 'Tiny PM reads it, without an agent.' : 'The Main agent is working on it.']
    case 'completed': return ['Completed', 'done', [one.note || 'Reported by the Main agent.', checkedAt(one)].filter(Boolean).join(' ')]
    case 'blocked': return ['Blocked', 'bad', one.note]
    case 'approval': return isAsked(one) ? ['Waiting for your answer', 'wait', `Its question is under ${optionalAsks.has(one.asks) ? 'Suggested' : 'Needs you'}.`] : ['Closed', 'off', 'Its question is no longer open. You can send it again.']
    default: return one.note ? ['Closed', 'off', one.note] : ['No result reported', 'wait', 'The Main agent stopped without a report. Check the session.']
  }
}
// A check is about one commit. When the product moved on, its result may not hold any more.
const checkedAt = one => {
  const now = lastState?.scan.saved?.sha
  return !one.on || !one.by ? '' : `${one.by === 'scan' ? 'Read' : 'Started'} at commit ${one.on}.${now && now !== one.on ? ' The code has changed since.' : ''}`
}
// Where the result can be looked at, by what was pressed.
const PLACE = [[/^(part-(?!hosting)|preview-)/, 'structure', 'Structure'], [/^memory-/, 'review', 'Memory'], [/^(sync|tidy|undo-|version-|compare-|shots-)/, 'git', 'Git'],
  [/^(with:|agreed|extract|browser|accessibility|ai|manual|again|fixes|causes|checks|review$|shots$|(fix|retest|guard|rule|propose|steps|prevent|investigate|gather|assign|reanalyze):)/, 'tests', 'Tests']]
const spotOf = one => PLACE.find(([is]) => is.test(one.from))
// What changed and where, in the words of the report. An address in it is a link.
const detailOf = one => (one.state === 'completed' && one.detail ? `<br><span class="soft">${esc(one.detail).replace(/https:\/\/[^\s<)]+[^\s<).,;]/g, url => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`)}</span>` : '')
// The questions the goal does not wait for, by post id: they stand under Suggested.
let optionalAsks = new Set()
// One that nobody confirmed can be sent again: a chat that did take it acts on it once.
const isAsked = one => Boolean(one.asks) && (lastState?.posts ?? []).some(post => post.id === one.asks && !post.answered)
const isUnderWay = one => (one.state === 'approval' && isAsked(one)) || (one.state === 'sent' && Date.now() - one.at < SURE_MS) || (['received', 'started'].includes(one.state) && isOpenChat(one.chat))

// A start is taken once, whichever tab it was pressed in: while it is under way, and until the project was read after it was completed.
const isTaken = id => {
  const one = requestOf(id)
  return sent.has(id) || Boolean(one) && (isUnderWay(one) || (one.state === 'completed' && !(Date.parse(lastState.scan.scannedAt) > one.endedAt)))
}
// A start that ended blocked says so on the task itself; the reason is under Requests, and Start tries again.
const startNote = id => {
  const one = requestOf(id)
  if (!isTaken(id)) return one?.state === 'blocked' ? 'Blocked' : 'Ready to start'
  return one && isUnderWay(one) ? howFar(one)[0] : 'Sent'
}

function progress(from) {
  const one = requestOf(from)
  if (!one) return ''
  const [word, tone, why] = howFar(one)
  return `<p class="progress" role="status"><span class="is ${tone}">${word}</span><span>${esc(one.label)} · ${when(one.endedAt ?? one.startedAt ?? one.at)}${why ? `<br>${esc(why)}` : ''}${detailOf(one)}</span></p>`
}

const copyOf = (ask, step, id) => WAKE + steps.handoffWords({ ...ask, id, step, path: lastState.scan.path })
const handButton = (ask, step, look = ' go') => {
  const had = requestOf(ask.from)
  offers.set(ask.from, ask)
  return had && (isUnderWay(had) || (had.state === 'completed' && had.step === step)) ? '' : `<button class="link${look}" data-step="${step}" data-from="${esc(ask.from)}">${steps.STEPS[step].label}${look ? ' →' : ''}</button>`
}
// After an answer each step says what pressing it starts.
const stepOffer = (ask, step, look) => {
  const button = handButton(ask, step, look)
  return button && `<div>${button}<span class="meta">${esc(steps.STEPS[step].hint ?? steps.STEPS[step].then)}</span></div>`
}
// What each button on show would hand over. Only the id and the step are sent: the plugin builds the words from what it kept.
const offers = new Map()

async function handOver(from, step) {
  const ask = offers.get(from)
  if (!ask || !steps || sending || switcher.pending) return
  sending += 1
  const at = Date.now()
  const one = { id: `h-${at}`, at, from, step, label: steps.STEPS[step].label, about: ask.recommendation }
  // Decided before the clipboard is touched: a browser takes a copy only right after the press.
  let isSent = false
  if (hasChat !== false) {
    try {
      const body = { kind: 'handoff', postId: from, step, shown: lastState.scan.project }
      const answer = await fetch('act', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(9000) })
      isSent = answer.ok && (await answer.json()).ok === true
    } catch {
      isSent = false
    }
  }
  sending -= 1
  const isCopied = !isSent && await copyText(copyOf(ask, step, one.id))
  pressed.set(from, { ...one, state: isSent ? 'sent' : isCopied ? 'copied' : 'failed' })
  sessionStorage.setItem(`pressed:${scope}`, JSON.stringify([...pressed]))
  if (isSent) setTimeout(() => lastState && !isHeld() && draw(lastState), SURE_MS + 500)
  draw(lastState)
}
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-step]')
  if (button) void handOver(button.dataset.from, button.dataset.step)
})

// One whose question is on the page is not listed: the question says which request it came from.
// What became of the presses that have no card of their own any more: an answered question, a version, advice that no longer holds.
function requestList(state, work) {
  const onShow = new Set([...tipsNow(state, work).map(one => one.id), ...(state.asks ?? []).map(one => one.id)])
  const rows = (state.requests ?? []).filter(one => !onShow.has(one.from) && !one.from.startsWith('review-') && !(one.state === 'approval' && isAsked(one)) && (isUnderWay(one) || Date.now() - (one.endedAt ?? one.at) < 24 * 3600_000)).toReversed().sort((one, other) => isUnderWay(other) - isUnderWay(one)).slice(0, 5)
  if (!rows.length) return ''
  return `<div class="group"><h3>Requests<span class="count">${rows.length}</span></h3><ol class="rows list">${rows.map(one => {
    const [word, tone, why] = howFar(one)
    return `<li class="agent asked-for task"><i class="dot${tone === 'on' ? ' lit' : ''}" aria-hidden="true"></i><span class="what"><span class="line"><b>${esc(one.label)}</b></span><span class="soft">${esc(one.about)}${why ? `<br>${esc(why)}` : ''}${detailOf(one)}${spotOf(one) && ['completed', 'blocked'].includes(one.state) ? `<br><a class="link go" href="#${spotOf(one)[1]}">Open ${spotOf(one)[2]}</a>` : ''}</span></span><span class="is ${tone}">${word}</span></li>`
  }).join('')}</ol></div>`
}

function tipCard(one) {
  const isSent = sent.has(one.id)
  const ask = steps && one.step ? { from: one.id, recommendation: one.title, reasoning: [one.why, one.more].filter(Boolean).join(' '), files: one.files, source: one.source, ask: one.ask } : null
  const look = one.go ? `<a class="link${ask ? '' : ' go'}" href="#${one.go}"${one.prs?.length ? ` data-pick="pr-${one.prs[0]}"` : ''}${one.isPair ? ` data-against="${one.prs.slice(0, 2).join('-')}"` : ''}>${esc(one.goLabel)}${ask ? '' : ' →'}</a>` : ''
  const action = `${ask ? handButton(ask, one.step) : ''}${look}`
  return `
    <li class="tip-body">
      <b>${esc(one.title)}</b>
      ${one.why ? `<p>${esc(one.why)}</p>` : ''}
      <div class="acts">${action}
        <details class="reason" ${keep(`why-${one.id}`)}><summary>Why?</summary><div>${one.more ? `<p>${esc(one.more)}</p>` : ''}${one.step && steps ? `<p>${esc(steps.STEPS[one.step].then)}</p>` : ''}
          <button class="link go"${explainOff(one, isSent)} data-act="explain" data-post="${esc(one.id)}" data-copy="${esc(one.explain)}">Explain with an example</button></div></details>
        <button class="link"${off(isSent)} data-act="skip" data-post="${esc(one.id)}" data-skip="${esc(one.id)}">Dismiss</button></div>
      <span class="tip-from">${esc(one.source.replace(/^(Your library|Course path)(?= · )/, name => ({ 'Your library': 'From your library', 'Course path': 'Technique' })[name]))}</span>
      ${progress(one.id)}
      ${explained(one)}
    </li>`
}

// The first stands, the rest behind one press: advice must not compete with what needs her.
function consultantBlock(state, work) {
  const tips = tipsNow(state, work)
  // Nothing to say and nothing asked: no empty column. The button at the corner still takes a question.
  if (!tips.length && !(state.asks ?? []).length) return ''
  // With the goal reached, advice waits until she asks for it.
  const isFolded = work.standing.isComplete && !opened.has('more-tips')
  return `
    <aside class="advisor" aria-labelledby="advisor-name"><h2 id="advisor-name">${icon('star')}Advice</h2>
      ${tips.length && !isFolded ? `<ol class="tips${opened.has('more-tips') ? ' all' : ''}">${tips.map(tipCard).join('')}</ol>` : ''}
      ${tips.length > (isFolded ? 0 : 1) && !opened.has('more-tips') ? `<button class="link more-tips" data-more-tips>${isFolded ? count(tips.length, 'optional suggestion') : `${tips.length - 1} more`} ${chev}</button>` : ''}
      ${askBox(state, 'now')}
    </aside>`
}

// --- Ask Tiny PM: her own question, from any part of the page, answered by the main agent where she asked.
// The Consultant answers only as a second opinion she asks for, and its name stands only on what it said ---

const TAB_NAME = Object.fromEntries(PAGES.map(name => [name, HEAD[name][0]]))
// What she is typing in each box, and what became of the last question sent from it. Kept here, so a redraw loses nothing.
const asking = { now: { typed: '', note: '' }, pop: { typed: '', note: '' }, isOpen: false, tab: 'now', sentAt: 0 }
const readAnswers = new Set(list(localStorage.getItem('answers-read')))
const isRead = ask => readAnswers.has(`${scope}:${ask.id}`)
const ANSWER_SOON_MS = 20_000
const here = () => (page() === 'why' ? 'now' : page())

// Where a question without an answer is: each word only when the plugin saw it happen.
function askState(state, ask) {
  const chat = chatsOf(state).find(one => one.id === ask.chat)
  const isOpen = hasChat !== false && (chat !== undefined || (!ask.chat && Boolean(state.isWorking)))
  const isWorking = chat ? chat.isWorking : Boolean(state.isWorking)
  if (ask.failed) return ['Failed', 'bad', ask.failed]
  if (isOpen && ask.startedAt) {
    const isHere = ask.of && (state.helpers ?? []).some(one => /consultant/.test(one.type) && !one.isDone)
    return ['Working', 'on', `${isHere ? 'The Consultant is reading the project' : ask.of ? 'The main agent passes it to the Consultant' : 'The main agent is on it'}. Started ${when(ask.startedAt)}.`]
  }
  if (hasChat !== false && Date.now() - ask.at < ANSWER_SOON_MS) return ['Waiting', 'off', 'Sent to the main agent.']
  if (isOpen && isWorking) return ['Waiting', 'off', 'The main agent takes it after its current step.']
  if (!ask.chat) return ['Failed', 'bad', 'No answer was recorded here. Check the chat.']
  return ['Failed', 'bad', isOpen ? 'The chat did not take it.' : 'The chat closed before the answer.']
}
const askStatus = ([word, tone, why]) => `<p class="progress" role="status"><span class="is ${tone}">${word}</span><span>${esc(why)}</span></p>`

function askedRow(state, ask, place, isUnder = false) {
  // The Consultant did not answer: what the main agent said of it is no second opinion.
  const isMissed = Boolean(ask.of && ask.answer && ask.by !== 'consultant')
  const again = ask.of ? secondOffer(state, (state.asks ?? []).find(one => one.id === ask.of), true) : ''
  const answer = ask.answer
    ? `${isMissed ? askStatus(ask.isUnsure ? ['Unclear', 'off', 'Several questions were answered together, so whether the Consultant wrote this is not known.'] : ['Failed', 'bad', 'The Consultant did not answer.']) : ''}<p>${esc(ask.answer)}</p>${ask.reason && !same(ask.answer, ask.reason) ? `<p>${esc(ask.reason)}</p>` : ''}${ask.source ? `<span class="tip-from">${esc(ask.source)}</span>` : ''}<span class="meta">${ask.by === 'consultant' ? 'Consultant' : ask.isUnsure ? 'Author not known' : 'Main agent'} · ${when(ask.answeredAt)}</span>${isMissed ? again : secondOffer(state, ask)}`
    : `${askStatus(askState(state, ask))}${again}`
  // Advice can be taken further from here, with the question and everything the answer came with.
  const from = { from: ask.id, question: ask.text, recommendation: ask.answer, reasoning: ask.reason, files: ask.files ? [ask.files] : [], source: ask.source }
  const further = ask.answer && !isMissed && steps ? `${progress(ask.id)}<div class="offers">${steps.stepsAfter(ask.next).map((step, index) => stepOffer(from, step, index ? '' : ' go')).join('')}</div>` : ''
  return `<li><span class="meta">${ask.of ? 'You asked for a second opinion' : 'You asked'}${place === 'now' && ask.tab !== 'now' ? ` on ${TAB_NAME[ask.tab] ?? 'the page'}` : ''}</span>${isUnder ? '' : `<b>${esc(ask.text)}</b>`}${answer}${further}</li>`
}

const askCopy = text => `${WAKE}A question about ${lastState?.scan.project ?? ''}: ${text}`
// Offered until the Consultant has answered. With no chat, the same press copies the request.
function secondOffer(state, ask, isAgain = false) {
  if (!ask || ask.of || ask.by === 'consultant') return ''
  const before = (state.asks ?? []).find(one => one.of === ask.id)
  // One that failed carries the button itself, and it is asked again in the same place.
  if (before && (!isAgain || (before.answer ? before.by === 'consultant' : askState(state, before)[0] !== 'Failed'))) return ''
  const copy = `Get a second opinion from the vibe-team:consultant helper on my question about ${state.scan.project}: ${JSON.stringify(ask.text)}. Give it my question, not your answer, and show its answer as it stands.`
  return `<button class="link second" data-act="second" data-post="${esc(ask.id)}" data-copy="${esc(copy)}">${hasChat === false ? 'Copy a request for a second opinion' : before ? 'Try again' : 'Get a second opinion'}</button>`
}
function askBox(state, place) {
  const { typed, note } = asking[place]
  const all = (state.asks ?? []).filter(one => place === 'now' || one.tab === asking.tab).toReversed()
  const isNew = one => !one.answer || Date.now() - one.answeredAt < 24 * 3600_000
  // A second opinion stands under the answer it was asked about, so the two are read together.
  const top = all[0] && isNew(all[0]) ? [...all.filter(one => one.id === all[0].of), all[0]] : []
  const [first, rest] = [top, all.filter(one => !top.includes(one))]
  const copy = askCopy(typed.trim())
  return `
    ${first.length ? `<ol class="asked">${first.map((one, index) => askedRow(state, one, place, index > 0 && one.of === first[0].id)).join('')}</ol>` : ''}
    ${rest.length ? `<details class="more earlier" ${keep(`asked-${place}`)}><summary>${chev}Earlier questions<span class="count">${rest.length}</span></summary><ol class="asked">${rest.map(one => askedRow(state, one, place)).join('')}</ol></details>` : ''}
    <div class="ask-box" data-ask="${place}"><input type="text" maxlength="300" autocomplete="off" placeholder="Ask Tiny PM…" aria-label="Ask Tiny PM a question" value="${esc(typed)}"><button data-ask-send aria-label="${hasChat === false ? 'Copy the question' : 'Send the question'}"${off(typed.trim().length < 2)}>${icon(hasChat === false ? 'copy' : 'send')}</button></div>
    <div class="ask-note" role="status">${
      note === 'sent' ? 'Sent. The answer appears here.'
      : note === 'copied' ? 'Copied. Paste it into Claude Code.'
      : note ? `${note === 'no chat' ? 'Not sent: no Tiny PM chat is open.' : 'Not sent: it could not be passed on.'} <button class="link go" data-copy-text="${esc(copy)}">Copy it for a chat</button>`
      : hasChat === false ? 'Copy your question into Claude Code.' : 'The main agent answers. You can then ask the Consultant for a second opinion.'}</div>`
}

// The button at the corner of every part, and the small sheet it opens. On Now the box itself is on the page.
function askCorner(state) {
  const news = (state.asks ?? []).filter(one => one.answer && one.tab !== 'now' && !isRead(one))
  return `
    ${asking.isOpen ? `<div class="ask-pop" role="dialog" aria-label="Ask Tiny PM"><div class="ask-top"><b>${icon('star')}Ask Tiny PM</b><span class="meta">about ${TAB_NAME[asking.tab]}</span><button class="link" data-ask-close>Close</button></div>${askBox(state, 'pop')}</div>` : ''}
    <button class="ask-open${news.length ? ' news' : ''}" data-ask-open aria-expanded="${asking.isOpen}">${icon('star')}<span>${news.length ? 'Answer ready' : 'Ask Tiny PM'}</span>${news.length ? '<i aria-hidden="true"></i>' : ''}</button>`
}

// Draws something with a box in it, and puts her back where she was typing.
function keepTyping(change) {
  const box = document.activeElement?.closest?.('[data-ask]')
  const [place, from, to] = box ? [box.dataset.ask, document.activeElement.selectionStart, document.activeElement.selectionEnd] : []
  const isDrawn = change()
  const input = place && document.querySelector(`[data-ask="${place}"] input`)
  if (input && input !== document.activeElement) {
    input.focus({ preventScroll: true })
    if (from !== null) input.setSelectionRange(from, to)
  }
  return isDrawn
}

function drawAsk(state = lastState) {
  if (!state) return
  if (asking.now.note === 'sent' || asking.pop.note === 'sent')
    if ((state.asks ?? []).some(one => one.at >= asking.sentAt - 2000)) asking.now.note = asking.pop.note = ''
  if (asking.isOpen) {
    const read = (state.asks ?? []).filter(one => one.answer && one.tab === asking.tab && !isRead(one))
    read.forEach(one => readAnswers.add(`${scope}:${one.id}`))
    if (read.length) localStorage.setItem('answers-read', JSON.stringify([...readAnswers].slice(-60)))
  }
  keepTyping(() => fill('ask', askCorner(state)))
  restAsk()
}
// While the box on Now is in view the button would say the same thing twice.
function restAsk() {
  const box = document.querySelector('[data-ask="now"]')?.getBoundingClientRect()
  document.getElementById('ask')?.classList.toggle('rest', !asking.isOpen && Boolean(box) && box.top < innerHeight && box.bottom > 0)
}

async function sendAsk(place) {
  const box = asking[place]
  const text = box.typed.replace(/\s+/g, ' ').trim()
  if (text.length < 2 || sending || switcher.pending || !lastState) return
  // With no chat there is nobody to send it to: the press copies it, and what she wrote stays in the box.
  if (hasChat === false && (await copyText(askCopy(text)))) {
    box.note = 'copied'
    return draw(lastState)
  }
  sending += 1
  let answer = { ok: false, why: '' }
  try {
    const body = { kind: 'ask', text, tab: place === 'now' ? 'now' : asking.tab, shown: lastState.scan.project }
    answer = await (await fetch('act', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(9000) })).json()
  } catch {
    // The page's server is restarting, or refused it: what she wrote stays in the box.
  }
  sending -= 1
  if (answer.ok === true) {
    box.typed = ''
    asking.sentAt = Date.now()
    // When no answer comes, that is said too.
    setTimeout(() => lastState && !isHeld() && draw(lastState), ANSWER_SOON_MS + 1000)
  }
  box.note = answer.ok === true ? 'sent' : answer.why === 'no chat' ? 'no chat' : 'failed'
  draw(lastState)
}

document.addEventListener('input', event => {
  const box = event.target.closest?.('[data-ask]')
  if (!box) return
  asking[box.dataset.ask].typed = event.target.value
  if (asking[box.dataset.ask].note === 'copied') asking[box.dataset.ask].note = ''
  box.querySelector('[data-ask-send]').disabled = event.target.value.trim().length < 2
})
document.addEventListener('keydown', event => {
  const box = event.target.closest?.('[data-ask]')
  if (event.key === 'Enter' && !event.isComposing && box && event.target.matches('input')) return void sendAsk(box.dataset.ask)
  if (event.key === 'Escape' && asking.isOpen) {
    asking.isOpen = false
    drawAsk()
    document.querySelector('[data-ask-open]')?.focus()
  }
})
document.addEventListener('click', event => {
  const send = event.target.closest?.('[data-ask-send]')
  if (send) return void sendAsk(send.closest('[data-ask]').dataset.ask)
  if (event.target.closest?.('[data-ask-close]')) {
    asking.isOpen = false
    return drawAsk()
  }
  if (!event.target.closest?.('[data-ask-open]') || !lastState) return
  const news = (lastState.asks ?? []).findLast(one => one.answer && one.tab !== 'now' && !isRead(one))
  const onNow = here() === 'now' && !news && document.querySelector('[data-ask="now"]')
  if (onNow) {
    onNow.scrollIntoView({ block: 'center', behavior: isCalm.matches ? 'instant' : 'smooth' })
    return onNow.querySelector('input').focus({ preventScroll: true })
  }
  asking.isOpen = !asking.isOpen
  // It stays about the part where she opened it, also when the page scrolls on.
  asking.tab = news?.tab ?? here()
  drawAsk()
  if (asking.isOpen) document.querySelector('[data-ask="pop"] input')?.focus({ preventScroll: true })
})
window.addEventListener('scroll', restAsk, { passive: true })
window.addEventListener('resize', restAsk)

// What an online site still needs before many people use it, the most important first.
// Something already written in an open pull request is in the list as that change, not a second time.
function improvements(state) {
  const { scan } = state
  // A folder of writing that holds a few scripts needs no tests.
  if (isSite(scan) ? !isOnline(scan) : scan.structure?.isWriting) return []
  const rank = urgency(scan)
  const isWritten = fact => scan.prs.some(pr => pr.number === Number(/waiting in pull request #(\d+)/.exec(fact.note)?.[1]))
  return (scan.structure?.parts ?? []).filter(one => one.facts && standOf(scan, one) !== 'own').sort((one, other) => rank(one.id) - rank(other.id))
    .flatMap(one => one.facts.map((fact, index) => ({ fact, key: `part-${one.id}:${index}` })).filter(({ fact }) => fact.is === false && TODO[fact.text] && !isWritten(fact))
      .map(({ fact, key }, index) => ({ key, name: TODO[fact.text], why: index === 0 ? one.why ?? WHY[one.id] ?? '' : '' })))
}

// The parts whose gaps come first, the same on Now and on Structure.
function urgency(scan) {
  const order = isSite(scan) ? ['safety', 'checks', 'watching', 'screens'] : ['screens', 'checks', 'hosting']
  return id => (order.includes(id) ? order.indexOf(id) : order.length)
}

// All open work, sorted once. The Now page lists it; the Structure page names only the first thing, so both always agree.
const ONLINE = 'Deploy this project to Vercel'
function openWork(state, posts) {
  const { scan } = state
  const goals = openGoals(state)
  const partsNow = goals.flatMap(goal => goal.parts.filter(part => part.status === 'doing'))
  const sorted = sortTasks(scan.tasks ?? [], chatsOf(state).flatMap(chat => chat.plan), inGoal(state))
  const { groups } = sorted
  // Only what the goal waits for needs her. What is recommended or optional is listed apart.
  const standing = outcome?.outcomeOf({ scan, goals: state.goals ?? [], posts, publishes: state.publishes ?? null }) ?? { isComplete: false, asks: [], recommended: [], optional: [], readiness: [] }
  optionalAsks = new Set(standing.isComplete ? [] : [...standing.recommended, ...standing.optional].map(post => post.id))
  const isNeeded = post => !standing.recommended.includes(post) && !standing.optional.includes(post)
  const decisions = posts.filter(post => post.kind === 'decision' && !post.answered && isNeeded(post))
  const turns = goalTurns(state, decisions)
  const notes = posts.filter(post => post.kind === 'note' && !post.answered && (isNeeded(post) || isAdvice(post)))
  const unverified = outcome && !isAtWork(state) ? goals.filter(goal => outcome.isUnverified(goal) && !isAway(state, goal.title)) : []
  const closed = posts.filter(post => post.closed && Date.now() - post.closed.at < CLOSED_MS)
  const rows = Array.isArray(overnight[scan.project]) ? overnight[scan.project] : []
  const isBack = one => one.status === 'ready' || one.status === 'stuck'
  const night = { back: rows.filter(isBack), away: rows.filter(one => !isBack(one)) }
  const isStuck = pr => pr.inMain?.how === 'gone' || !pr.inMain && (pr.hasConflict || pr.checks === 'failed')
  // What already stands under "Needs you" is not listed again. First what can move now, then what is stuck, then drafts.
  const prs = scan.prs.filter(pr => ![...decisions, ...notes].some(post => new RegExp(`^rule-pr-${pr.number}(\\D|$)`).test(post.id)))
    .sort((one, other) => one.isDraft - other.isDraft || isStuck(one) - isStuck(other) || one.mergesSince - other.mergesSince)
  // A website nobody else can open yet: the consultant suggests Vercel, and the chat starts on her yes.
  const wantsVercel = scan.where === 'live' && openFact(scan) === false
  const better = improvements(state)
  const named = (list, name) => list.map(one => ({ name: name(one) }))
  const next = [
    ...named(turns.filter(one => one.kind === 'blocked'), one => `Waiting for ${waitOf(one.part)}`), ...named(decisions, post => post.text), ...named(toReview(state), one => `Review “${newest(one).title}”`), ...named(night.back, one => one.title), ...named(groups.you, task => task.title), ...named(turns.filter(one => one.kind !== 'blocked'), one => one.part.name), ...named(unverified, goal => `Verify “${goal.title}”`), ...named(notes.filter(post => post.doIt && !isAdvice(post)), post => post.text),
    ...named((scan.gate?.items ?? []).filter(item => scan.stages?.length && scan.gate.stage === 'Plan' && item.isDone === false), item => item.text),
    ...named([...groups.working, ...partsNow.map(part => ({ title: part.name }))], task => task.title).map(one => ({ ...one, isDoing: hasChat !== false })),
    ...named(prs.filter(pr => !pr.isDraft), pr => workName(pr.title)), ...named([...groups.ready, ...groups.later], task => task.title),
    ...named(prs.filter(pr => pr.isDraft), pr => workName(pr.title)), ...(wantsVercel ? [{ name: ONLINE }] : []), ...named(better, one => one.name),
  ][0] ?? null
  return { sorted, decisions, notes, night, prs, wantsVercel, better, next, goals, turns, unverified, closed, standing }
}

// Big goals: each is one job with its parts inside. A part holds its steps and the pull requests made for it.
const isOpenGoal = goal => (outcome ? !outcome.isOver(goal) : !goal.parts.length || goal.parts.some(part => part.status !== 'done'))
const openGoals = state => (state.goals ?? []).filter(isOpenGoal)
// Does this step of the chat's list stand inside a goal on the page? One that does not is shown on its own, so no work is hidden.
const inGoal = state => step => {
  const number = Number(/^Part #?(\d+):/i.exec(step.text)?.[1])
  const goal = step.goal && openGoals(state).find(one => one.isAgreed && `${state.scan.project}:${one.id}` === step.goal)
  return Boolean(goal) && ['next', 'doing'].includes(goal.parts[number - 1]?.status)
}
const openBefore = (goal, part) => (part.after ?? []).map(number => goal.parts[number - 1]).filter(one => one && (one.status !== 'done' || one.look))
// What it waits for besides other parts: the same words as in the chats.
const waitOf = part => outcome?.waitOf(part) ?? ''
const canStartPart = (goal, part) => goal.isAgreed && part.status === 'next' && !openBefore(goal, part).length && !waitOf(part)
const isPartLive = (state, goal, part) => part.status === 'doing' && isOnStep(state, step => step.status === 'in_progress' && step.goal === `${state.scan.project}:${goal.id}` && Number(/^Part #?(\d+):/i.exec(step.text)?.[1]) === goal.parts.indexOf(part) + 1)
const shortName = part => part.name.split(/[:：]/)[0]
const stepList = (steps, isGone) => {
  const words = { completed: ['Done', 'done'], in_progress: isGone ? ['Stopped', 'waiting'] : ['In progress', 'working'], pending: ['Not started', 'waiting'] }
  return `<ol class="steps-of">${steps.map(step => `<li class="${step.status}"><span>${esc(step.text)}</span><span class="state ${words[step.status][1]}">${words[step.status][0]}</span></li>`).join('')}</ol>`
}
// Part 0 starts an idea that has no parts yet: the chat says it back first.
function goalButton(scan, goal, number, isMain) {
  const id = `goal-${goal.id}:${number}`
  const isLeft = goal.parts[number - 1]?.status === 'doing'
  const waits = number ? waitOf(goal.parts[number - 1]) : ''
  const label = !number ? 'Plan this goal' : waits ? (outcome.isHers(waits) ? 'It’s ready, continue' : 'Check if it’s ready') : isLeft ? 'Continue' : goal.isAgreed ? 'Start' : 'Approve and start'
  const copy = number
    ? `In ${scan.path}: ${isLeft ? 'go on with' : 'start'} part ${number}, "${goal.parts[number - 1].name}", of "${goal.title}". ${isLeft ? 'It was started and left: first look at what is there. ' : ''}${goal.isAgreed ? '' : 'This is my yes to it. '}Take it up with mcp__vibe-team__goal (goal "${goal.id}", ${goal.isAgreed ? '' : 'agreed true, '}part ${number} "doing"). Begin each of its steps in your own task list with "Part ${number}: ". When it is done, go on with the next part by yourself.${waits ? ` The page says it waits for this: "${waits}". Check first that it is there now. If it is not, tell me what is missing and start nothing.` : ''}`
    : `In ${scan.path}: I want to do this idea: "${goal.title}". Say it back in one or two sentences with the parts you would do it in. Start when I say yes.`
  return `<button class="btn small${isMain ? ' main' : ''}"${off(isTaken(id))} data-act="part" data-post="${id}" data-copy="${esc(copy)}">${isTaken(id) ? 'Sent' : label}</button>`
}
// Is a cloud agent on this, under the same name? Then it gets no button: one press would start the work twice.
const isAway = (state, title) => (Array.isArray(overnight[state.scan.project]) ? overnight[state.scan.project] : []).some(one => one.title === title && one.status !== 'ready' && one.status !== 'stuck')
// Nobody is on a goal: the part that was started and left, else the next one, waits for her and stands under "Needs you".
// Not while a helper works, and not when the part only waits for a merge that stands there already.
const isAtWork = state => hasChat !== false && (state.isWorking || state.helpers.some(helper => !helper.isDone))
// A part that waits for something only she can give stands there also while others work: they cannot get past it.
const isMergeAsked = (part, decisions) => (part.prs ?? []).some(number => decisions.some(post => new RegExp(`^rule-pr-${number}(\\D|$)`).test(post.id)))
function goalTurns(state, decisions) {
  const agreed = openGoals(state).filter(goal => goal.isAgreed)
  const asks = decisions.map(post => outcome?.partAsked(agreed, post.tie)?.part)
  const blocked = agreed.flatMap(goal => goal.parts
    // Not when its question says the same, or when it only waits for a merge that stands there already.
    .filter(part => waitOf(part) && outcome.isHers(waitOf(part)) && !openBefore(goal, part).length && !isMergeAsked(part, decisions) && !decisions.some(post => outcome.partAsked([goal], post.tie)?.part === part && same(`${post.text} ${post.context}`, waitOf(part))))
    .map(part => ({ goal, part, number: goal.parts.indexOf(part) + 1, kind: 'blocked', held: outcome.heldBy(goal, part) })))
  if (isAtWork(state)) return blocked
  return [...blocked, ...agreed.flatMap(goal => {
    const part = goal.parts.find(one => one.status === 'doing' && !waitOf(one)) ?? goal.parts.find(one => canStartPart(goal, one))
    if (!part || isAway(state, part.name) || isAway(state, goal.title) || isMergeAsked(part, decisions)) return []
    // Its question is on the page: the answer moves it, not a second start.
    if (asks.includes(part)) return []
    return [{ goal, part, number: goal.parts.indexOf(part) + 1, kind: part.status === 'doing' ? 'paused' : 'ready' }]
  })]
}

const foldRow = (title, note, end, inside, key, lead = '') => `<li><details ${keep(key)}><summary class="task">${lead}<span class="what"><b>${esc(title)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}</span>${end}${chev}</summary><div class="inside">${inside}</div></details></li>`

function goalRows(state, goal, { turns, decisions }, prRow) {
  const { scan } = state
  const asked = decisions.map(post => outcome?.partAsked([goal], post.tie)?.part)
  const parts = goal.parts.map((part, index) => {
    const before = openBefore(goal, part)
    const isTurn = turns.some(one => one.part === part) || asked.includes(part)
    const waits = waitOf(part)
    const lead = sign(part.status === 'done' ? 'done' : isTurn ? 'you' : part.status === 'doing' ? 'now' : 'open', isPartLive(state, goal, part))
    const end = part.status === 'done' ? aside('Done') : isTurn ? mark('Needs you', 'needs') : waits && !before.length ? aside('Waiting') + goalButton(scan, goal, index + 1, false) : part.status === 'doing' ? (isPartLive(state, goal, part) ? mark('Main agent · working', 'working') : mark('In progress', 'found')) : before.length ? aside('Waiting') : isAway(state, part.name) || isAway(state, goal.title) ? aside('Cloud agent · working') : goalButton(scan, goal, index + 1, false)
    const note = part.status === 'done' ? madeOf(part) : [part.note, waits && !same(part.note, waits) ? `Waiting for ${waits.replace(/\.$/, '')}.` : '', before.length && part.status === 'next' ? `Waiting for ${before.map(one => (one.look ? `your review of ${shortName(one)}` : shortName(one))).join(' and ')}.` : ''].filter(Boolean).join(' ')
    const made = part.status === 'done' ? [] : scan.prs.filter(pr => (part.prs ?? []).includes(pr.number))
    const inside = (part.status === 'doing' && part.steps?.length ? stepList(part.steps, hasChat === false) : '') + (made.length ? `<ol class="rows jobs">${made.map(pr => prRow({ pr, ...placeOf(state, pr) })).join('')}</ol>` : '')
    const opens = openLink(part.note)
    return (inside ? foldRow(part.name, note, end, inside, `part-${goal.id}-${index + 1}`, lead) : taskRow(part.name, note, end, lead)) + (opens ? `<li class="opens">${opens}</li>` : '')
  })
  const done = goal.parts.filter(part => part.status === 'done').length
  // Closed, the goal is one row like any other task, and still says where it is.
  const now = goal.parts.find(part => part.status === 'doing')
  const turn = turns.find(one => one.goal === goal)?.part
  const open = scan.prs.filter(pr => goal.parts.some(part => part.status !== 'done' && (part.prs ?? []).includes(pr.number))).length
  const where = [now ? `Now: ${now.name}` : turn ? `Next: ${turn.name}` : '', open ? count(open, 'open pull request') : ''].filter(Boolean).join(' · ')
  const isUnchecked = outcome?.isUnverified(goal) === true
  // What was agreed, with what was seen of it.
  const results = goal.doneWhen?.length ? `<div class="agreed"><h4>Done when</h4><ul class="marks">${goal.doneWhen.map(one => `<li class="${one.result === 'passed' ? 'ok' : ''}">${icon(one.result === 'passed' ? 'check' : 'ring')}<span>${esc(one.text)}${one.result === 'failed' ? `<small>Did not pass. ${esc(one.how)}</small>` : ''}</span></li>`).join('')}</ul></div>` : ''
  const who = isUnchecked ? mark('Not verified', 'found') : turn ? mark('Needs you', 'needs') : now ? (isPartLive(state, goal, now) ? mark('Main agent · working', 'working') : mark('In progress', 'found')) : ''
  return foldRow(goal.title, where, `<span class="bar" aria-hidden="true">${goal.parts.map(part => `<i class="${part.status}"></i>`).join('')}</span><span class="soft aside">${done} of ${goal.parts.length} parts done</span>${who}`, `<ol class="rows list">${parts.join('')}</ol>${results}`, `goal-${goal.id}`, sign(turn ? 'you' : now ? 'now' : 'open', now && isPartLive(state, goal, now)))
}

// One row of the task list: what it is, what it waits for or is ready for, and what she can do. Opened, it shows the facts behind it.
const facts = rows => rows.filter(([, inside]) => inside).map(([title, inside]) => `<div><dt>${title}</dt><dd>${inside}</dd></div>`).join('')
function jobRow({ key, look, name, note = '', isBad = false, end = '', about = [] }) {
  const more = facts(about)
  const line = `${look === 'suggested' ? icon('star', 'suggests') : sign(look)}<b>${esc(name)}</b><span class="stands${isBad ? ' bad' : ''}">${esc(note)}</span><span class="end">${end}</span>`
  return more
    ? `<li><details ${keep(`job-${key}`)}><summary class="job">${line}${chev}</summary><dl class="about-agent">${more}</dl></details></li>`
    : `<li class="job">${line}</li>`
}

// Every open task of the project: the goals, then the rest by how far each one is. What can be acted on stands open; only the facts
// behind a row, and what is merely suggested, are folded. What waits for her or is being done stands above and is not listed again.
// How far the project is, in words, beside the work it is made of.
function stageSays(scan) {
  const at = (scan.stages ?? []).findIndex(one => !one.isDone)
  return at < 0 ? '' : `<span class="stage-says">Stage ${at + 1} of ${scan.stages.length}: ${esc(scan.stages[at].name)}</span>`
}
// What the last tests found and nobody has fixed, as one row that opens the findings.
function findingRows(state) {
  const open = (state.tests?.failures ?? []).filter(isOpenFinding)
  if (!open.length) return []
  const [first] = byImpact(open, state.tests.testers ?? [])
  return [jobRow({ key: 'findings', look: 'open', name: `${count(open.length, 'usability issue')} found`, note: first.title, end: '<a class="link go" href="#tests/users">View findings →</a>' })]
}

function tasksBlock(state, work, agents) {
  const { scan } = state
  const { standing, sorted: { groups } } = work
  // With the goal reached, suggestions stand apart from the tasks.
  const { wantsVercel, better } = standing.isComplete ? { wantsVercel: false, better: [] } : work
  const extra = standing.isComplete ? [] : [...standing.recommended, ...standing.optional].filter(post => !isAdvice(post))
  const agreed = work.goals.filter(goal => goal.isAgreed)
  const ideas = work.goals.filter(goal => !goal.isAgreed)
  // A change made for a part stands with that part, not a second time in the list.
  const own = new Set(agreed.flatMap(goal => goal.parts.filter(part => part.status !== 'done').flatMap(part => part.prs ?? [])))
  const prs = work.prs.filter(pr => !own.has(pr.number)).map(pr => ({ pr, ...placeOf(state, pr) }))
  const inGit = (pr, label) => `<a class="link go" href="#git" data-pick="pr-${pr.number}">${label} →</a>`
  const titleOf = number => { const found = scan.prs.find(one => one.number === number); return found ? `#${number} ${workName(found.title)}` : `#${number}` }
  const prRow = ({ pr, place, why }) => {
    const shares = scan.collisions.filter(hit => hit.a === pr.number || hit.b === pr.number).map(hit => titleOf(hit.a === pr.number ? hit.b : hit.a))
    const status = { merge: 'Reviewed by the Checker at its newest commit', review: why ? '' : 'Its newest commit has no Checker review' }[place] ?? ''
    return jobRow({
      key: `pr-${pr.number}`, name: workName(pr.title), note: why || `#${pr.number}`, isBad: place === 'blocked',
      look: { merge: 'built', review: 'now', blocked: 'bad' }[place] ?? 'open',
      end: inGit(pr, { review: 'Review', blocked: 'Investigate' }[place] ?? 'Open in Git'),
      about: [['Description', esc(pr.about)], ['Status', esc(status)], ['Pull request', `#${pr.number} · ${count(pr.fileCount, 'file')}`], ['Same files as', esc(shares.join(', '))],
        ['On GitHub', /^https:\/\/github\.com\//.test(pr.url ?? '') ? `<a href="${esc(pr.url)}" target="_blank" rel="noopener">Open the pull request ↗</a>` : '']],
    })
  }
  const at = place => prs.filter(one => one.place === place).map(prRow)
  const taskAbout = task => [['Done when', esc(task.doneWhen)], ['Depends on', esc(task.because)], ['Files', esc((task.touches ?? []).join(', '))], ['Pull request', esc(scan.prs.filter(pr => pr.task === task.number).map(pr => titleOf(pr.number)).join(', '))]]
  // One black button, on what comes first, and only when nothing else asks for her.
  const canStart = needsCount(work) === 0 && !state.isWorking
  const missing = ['safety', 'checks', 'watching'].flatMap(id => (scan.structure?.parts ?? []).find(one => one.id === id)?.facts ?? []).filter(fact => fact.is === false).map(fact => fact.text)
  const vercel = wantsVercel ? [jobRow({ key: 'hosting', look: 'suggested', name: ONLINE, note: 'Not deployed', end: partButton(scan, 'part-hosting', ONLINE, false),
    about: [['Why', 'You get a link to share, and a preview of every pull request.'], ['Not added yet', missing.map(text => `<span>${esc(text)}</span>`).join('')]] })] : []
  const queued = (state.queued ?? []).map((text, index) => jobRow({ key: `queued-${index}`, look: 'open', name: text, note: 'Queued by you' }))
  const list = [
    ['in-main', 'Already in main', at('in-main')],
    ['drafts', 'In progress', at('draft')],
    ['merge', 'Ready to merge', at('merge')],
    ['review', 'Ready for Checker review', at('review')],
    ['findings', 'Found in tests', findingRows(state)],
    ['next', 'Up next', [...queued, ...groups.ready.map((task, index) => jobRow({ key: `task-${task.number}`, look: 'open', name: task.title, note: startNote(`task-${task.number}`), end: startButton(scan, task, index === 0 && canStart), about: taskAbout(task) }))]],
    ['waiting', 'Waiting', [...at('waiting'), ...groups.later.map(task => jobRow({ key: `task-${task.number}`, look: 'open', name: task.title, note: task.why, about: taskAbout(task) }))]],
    ['unknown', 'Unknown', at('unknown')],
    ['ideas', 'Proposed goals', ideas.map(goal => jobRow({ key: `idea-${goal.id}`, look: 'idea', name: goal.title, note: 'Not approved', end: goalButton(scan, goal, goal.parts.length ? 1 : 0, false), about: [['Parts', goal.parts.map(part => `<span>${esc(part.name)}</span>`).join('')]] }))],
  ].filter(([, , rows]) => rows.length)
  // All that is optional, in one place: questions and advice the goal does not wait for, and improvements read from the project.
  const ideasFor = [...vercel, ...better.map((one, index) => jobRow({ key: one.key, look: 'suggested', name: one.name, note: isSite(scan) ? 'Production readiness' : 'Project setup', end: partButton(scan, one.key, one.name, index === 0 && canStart && work.next?.name === one.name), about: [['Why', esc(one.why)]] }))]
  const suggested = extra.length + ideasFor.length
  // What stops progress comes first, before the goals.
  const blocked = at('blocked')
  // What waits for a review or is blocked is never cut; of a longer list the first three show.
  const isWhole = ['blocked', 'merge', 'review']
  const few = (key, rows) => {
    const shown = isWhole.includes(key) || rows.length <= 4 ? rows.length : 3
    return `<ol class="rows jobs">${rows.slice(0, shown).join('')}</ol>${rows.length > shown ? `<details class="more" ${keep(`more-${key}`)}><summary>${chev}${rows.length - shown} more</summary><ol class="rows jobs">${rows.slice(shown).join('')}</ol></details>` : ''}`
  }
  // Suggestions stand folded, unless there is nothing else to do.
  const isAlone = canStart && !agents.length && !agreed.length && !blocked.length && !list.length && !extra.length
  const group = ([key, title, rows]) => {
    const name = `${title}<span class="count">${rows.length}</span>`
    return `<div class="group"><h3>${name}</h3>${few(key, rows)}</div>`
  }
  // The number beside the title is what is listed here.
  const total = suggested + blocked.length + agreed.length + list.reduce((sum, [, , rows]) => sum + rows.length, 0)
  if (standing.isComplete && !total) return ''
  return `
    <section class="who-does"><h2>Project tasks${total ? `<span class="count">${total}</span>` : ''}${standing.isComplete ? '' : stageSays(scan)}</h2>
      ${total ? '' : `<p class="empty">${(scan.tasks ?? []).length ? 'No other open tasks.' : 'No other open tasks, and this project has no task list yet.'}</p>`}
      ${blocked.length ? group(['blocked', 'Blocked', blocked]) : ''}
      ${agreed.length ? `<div class="group"><h3>Goals<span class="count">${agreed.length}</span></h3><ol class="rows list">${agreed.map(goal => goalRows(state, goal, work, prRow)).join('')}</ol></div>` : ''}
      ${list.map(group).join('')}
      ${suggested ? `<details class="group" ${keepFirst('group-suggested', isAlone)}><summary><h3>Suggested<span class="count">${suggested}</span></h3>${chev}</summary><p class="soft">Optional.${agreed.length ? ' The goal does not need these.' : ''}</p>${extra.map(post => (post.kind === 'decision' ? decision(post, false, true) : tip(post))).join('')}${ideasFor.length ? few('suggested', ideasFor) : ''}</details>` : ''}
    </section>`
}

// The project's own record of what was decided and why. Nothing is said about it in a scan from before it was read.
function decisionLog(log) {
  if (log === undefined) return []
  if (log === null) return ['<p class="soft">No decision log. The first decision that changes direction creates it.</p>']
  const many = log.count > 0 ? ` (${log.count})` : ''
  if (!/^https:\/\/github\.com\//.test(log.url)) return [`<p class="soft">Full decision log${many}: ${esc(log.path)}, ${log.on ? `on the branch ${esc(log.on)}` : 'only on this Mac'}.</p>`]
  return [`<p class="log-link"><a class="link go" href="${esc(log.url)}" target="_blank" rel="noopener">Open the full decision log${many} ↗</a></p>`]
}

// What was learned when a big goal ended, from her own record of trying it. The chat writes it on her yes; the page only shows it.
let lessons = {}
let isLessonsUnread = false
const lessonsOf = project => (Array.isArray(lessons[project]) ? lessons[project] : []).filter(one => one && typeof one.goal === 'string')
async function loadLessons() {
  try {
    const reply = await fetch('lessons.json')
    if (!reply.ok) throw new Error('not read')
    const found = await reply.json()
    if (found === null || typeof found !== 'object' || Array.isArray(found)) throw new Error('another form')
    if ((JSON.stringify(found) === JSON.stringify(lessons) && !isLessonsUnread) || isHeld()) return
    lessons = found
    isLessonsUnread = false
    if (lastState) draw(lastState)
  } catch {
    // Read before, it keeps what it had. Never read, "no lessons" would be wrong.
    if (isLessonsUnread || Object.keys(lessons).length || isHeld()) return
    isLessonsUnread = true
    if (lastState) draw(lastState)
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
const LESSONS_UNREAD = 'Lessons could not be read, so none are shown. Nothing was deleted. Ask Claude to check panel/lessons.json.'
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
// The last press about this entry, or about the whole log.
const memoryTrace = post => {
  const last = (lastState?.requests ?? []).filter(one => one.from === `memory-${post}` || one.from.startsWith('memory-') && one.from.endsWith(`:${post}`)).at(-1)
  return last ? progress(last.from) : ''
}
const memoryNote = post => memoryTrace(post) + (memory.note?.post === post || memory.note?.post.endsWith(`:${post}`) ? `<p class="mem-note" role="status">${esc(memory.note.text)}</p>` : '')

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
  const inside = `${why ? `<section class="mem-why">${icon('star')}<div><h4>Why this came up</h4><p>${esc(why)}</p></div></section>` : ''}${body}${part('Related', related.length ? `<div class="mem-pills">${related.join('')}</div>` : '')}`
  return `<article class="mem-detail" aria-label="${esc(entry.title)}">
      <header><i class="mem-mark of-${kind}">${icon(KIND_ICON[kind])}</i><div class="mem-name"><h3>${esc(entry.title)}</h3><div class="mem-facts">${facts}</div></div>${kind === 'decision' || kind === 'lesson' ? memoryButton(`edit:${id}`, 'Edit', 'small', 'pencil') : ''}</header>
      ${inside ? `<div class="mem-body">${inside}</div>` : ''}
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
  const totals = { decisions: views.active.length, lessons: isLessonsUnread ? '' : views.lessons.length, completed: views.completed.length, history: '' }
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
  const head = name ? `<div class="mem-top">${name}${act}</div>` : ''
  // Without a heading the button stands beside the subtitle, so the list starts at the same height on every tab.
  const line = `<div class="mem-line"><div><p>${about}</p>${name ? '' : act}</div></div>`
  const option = (value, words, now) => `<option value="${esc(value)}"${value === now ? ' selected' : ''}>${words}</option>`
  const of = scope => views.decided.filter(entry => (scope === '-' ? !entry.scope : entry.scope === scope)).length
  const choose = (what, name, now, options) => (options.length ? `<label class="mem-scope">${what}<select data-mem-choose="${name}">${option('', 'All', now)}${options.map(([value, words]) => option(value, words, now)).join('')}</select></label>` : '')
  const tools = canFilter && (memory.isFiltered || isNarrowed) ? `<div class="mem-tools">${choose('Feature', 'scope', views.scope, views.scopes.length ? [...views.scopes, ...(of('-') ? ['-'] : [])].map(scope => [scope, `${scope === '-' ? 'Not recorded' : esc(scope)} (${of(scope)})`]) : [])}${choose('Status', 'status', views.status, views.statuses.map(([value, words, found]) => [value, `${words} (${found.length})`]))}</div>` : ''

  // What a chat was given for what she asked in it. With several chats she can look at each.
  const asked = chat => esc(chat.ask || 'Opened Tiny PM')
  const given = shared.length ? `<section class="mem-given"><h3>${views.chat.isOpen ? 'Shared with this chat' : 'Shared with your last chat'}<span>${views.shared.length}</span></h3>
      ${views.chats.length > 1 ? `<label class="mem-chat">${icon('chat')}<select data-mem-choose="chat" aria-label="Chat">${views.chats.map((chat, at) => option(String(at), asked(chat), String(views.chats.indexOf(views.chat)))).join('')}</select>${chev}</label>` : `<p class="mem-chat">${icon('chat')}<span>${asked(views.chat)}</span></p>`}
      <ul class="mem-list">${shared.map(entry => row(entry, true)).join('')}</ul></section>` : ''

  const elsewhere = view === 'history' ? 0 : entries.filter(isFound).length
  const none = rows.length || shared.length ? '' : words
    ? `<div class="empty"><p>No matching entries.</p>${elsewhere ? `<button class="link go" data-mem-view="history">Show ${elsewhere === 1 ? '1 match' : `${elsewhere} matches`} in History</button>` : ''}</div>`
    : `<div class="empty"><p>${{
      decisions: views.decided.length ? 'No decisions for this filter.' : (scan.decisions?.count ? 'The decision log has no entries with a date, so none can be listed.' : `No decision log was found on ${scan.mapVersion && scan.mapVersion.place !== 'main' ? `${scan.mapVersion.name} or main` : 'main'}. The chat adds an entry, with its reason, when you choose a direction.`),
      lessons: isLessonsUnread ? LESSONS_UNREAD : 'No lessons recorded. Claude suggests one on Now when a goal is finished, a test failure repeats or you correct a mistake. You save, edit or dismiss it.',
      completed: 'No completed goals or tasks.',
      history: 'No entries. Decisions, lessons and completed tasks appear here.',
    }[view]}</p>${view === 'lessons' ? review : ''}</div>`
  const missing = isLessonsUnread && view === 'history' ? `<p class="soft" role="status">${LESSONS_UNREAD}</p>` : ''
  const foot = !isDecisions || words || isLong ? missing : [
    untitled ? `<div class="mem-hint"><p class="soft">${untitled} of ${views.decided.length} entries ${untitled === 1 ? 'has' : 'have'} no short version. The page shows the start of the original text.</p>${memoryButton('titles', 'Suggest short versions', 'small')}</div>` : '',
    unread > 0 && views.decided.length ? `<p class="soft">${unread} more ${unread === 1 ? 'is' : 'are'} only in the log: no date, or older than the newest 200.</p>` : '',
    scan.decisions?.on ? `<p class="soft">Read from the branch ${esc(scan.decisions.on)}, which holds the current product. Only committed entries are shown.</p>` : '',
    scan.decisions ? decisionLog(scan.decisions).join('') : '',
  ].join('')
  const general = ['add', 'titles', 'review'].map(memoryNote).join('')
  const all = isLong ? `<button class="link go mem-rest" data-mem-rest>${isDecisions ? `Show all decisions` : `Show all ${rows.length}`} →</button>` : ''
  return `<section class="memory">
    <div class="mem-bar"><div class="mem-views" role="group" aria-label="Memory views">${tabList}</div>${memoryButton('add', 'Add decision', 'small', 'plus')}<label class="mem-search">${icon('search')}<input type="search" data-mem-search placeholder="Search memory" value="${esc(memory.typed)}" aria-label="Search memory"><kbd>${isMac ? '⌘' : 'Ctrl'} K</kbd></label></div>${line}${general}
    <div class="mem-cols${isWideMemory.matches ? '' : ' mem-single'}"><div class="mem-side">${given}${isDecisions && !rows.length && !isNarrowed && shared.length ? '' : head}${tools}
      <ul class="mem-list">${body}</ul>${all}${none}${foot}</div>${isWideMemory.matches ? detail : ''}</div>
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
// What is on show before a press, so that the next picture can move on from it.
const MEM_VIEW = '.mem-view.on'
const MEM_ROW = '.mem-row.on > button'
const memoryLook = box => {
  const place = one => { const at = box.querySelector(one); return at && { x: at.offsetLeft, y: at.offsetTop, w: at.offsetWidth, h: at.offsetHeight } }
  const detail = box.querySelector('.mem-detail')
  return { view: box.querySelector(MEM_VIEW)?.dataset.memView, id: box.querySelector(MEM_ROW)?.dataset.memPick, tab: place(MEM_VIEW), row: place(MEM_ROW), height: detail?.offsetHeight }
}
const MEM_EASE = { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' }
// The tint glides from the old place to the new one, under the words. It is there only while it moves.
function glideTint(at, from) {
  if (!at || !from) return
  const tint = Object.assign(document.createElement('i'), { className: 'mem-tint' })
  const to = { x: at.offsetLeft, y: at.offsetTop, w: at.offsetWidth, h: at.offsetHeight }
  const frame = one => ({ transform: `translate(${one.x}px, ${one.y}px)`, width: `${one.w}px`, height: `${one.h}px` })
  at.offsetParent.append(tint)
  at.classList.add('gliding')
  const end = () => {
    // The real tint is back in the same frame: with its usual fade there would be a blink.
    at.style.transition = 'none'
    at.classList.remove('gliding')
    void at.offsetWidth
    at.style.transition = ''
    tint.remove()
  }
  tint.animate([frame(from), frame(to)], { ...MEM_EASE, fill: 'both' }).finished.then(end, end)
}
// Only a press moves anything: fresh facts from the server are drawn without motion.
function glide(box, was) {
  const now = memoryLook(box)
  const isNewView = was.view !== undefined && was.view !== now.view
  const rise = (at, delay = 0) => at?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { ...MEM_EASE, delay, fill: 'backwards' })
  if (isNewView) {
    glideTint(box.querySelector(MEM_VIEW), was.tab)
    // The old view already turns into this one: nothing comes in a second time.
    if (turning) return
    rise(box.querySelector('.mem-line > div'))
    rise(box.querySelector('.mem-side'))
  }
  if (was.view === undefined || !now.id || (was.id === now.id && !isNewView)) return
  const detail = box.querySelector('.mem-detail')
  if (!isNewView && isWideMemory.matches) glideTint(box.querySelector(MEM_ROW), was.row)
  for (const part of detail.children) rise(part, 40)
  // The card grows or shrinks to its new length instead of jumping.
  const from = isWideMemory.matches ? was.height : 0
  if (from !== undefined && from !== detail.offsetHeight) detail.animate([{ height: `${from}px`, overflow: 'hidden' }, { height: `${detail.offsetHeight}px`, overflow: 'hidden' }], MEM_EASE)
}

function drawMemory(focus) {
  const box = document.getElementById('sheet-review')
  if (!lastState || !box) return
  const typing = document.activeElement?.matches?.('[data-mem-search]') ? document.activeElement.selectionStart : null
  const was = memoryLook(box)
  fill('sheet-review', memoryBlock(lastState, lastState.posts.filter(post => !skipped.has(post.id))))
  if (typing !== null) {
    const search = box.querySelector('[data-mem-search]')
    search?.focus({ preventScroll: true })
    search?.setSelectionRange(typing, typing)
  } else if (focus) box.querySelector(focus)?.focus({ preventScroll: true })
  holdDetail()
  if (!isCalm.matches && typing === null) glide(box, was)
}
// The open entry stays in view beside a long list. One taller than the window scrolls until its end shows, then stays.
function holdDetail() {
  const detail = document.querySelector('.mem-cols > .mem-detail')
  if (detail) detail.style.top = `${Math.min((isSide() ? document.getElementById('bar').offsetHeight : 0) + 28, innerHeight - detail.offsetHeight - 28)}px`
}
window.addEventListener('resize', holdDetail)

// A Chinese word is put together from several key presses. The list waits for the finished word: a redraw before that would break it.
for (const kind of ['input', 'compositionend']) document.addEventListener(kind, event => {
  if (!event.target.matches?.('[data-mem-search]') || event.isComposing) return
  memory.typed = event.target.value
  memory.words = event.target.value.trim().toLowerCase()
  // A press on a button ends the word too. A redraw before the release would take that button away, and the click with it.
  const show = () => (isPressing ? setTimeout(show, 60) : drawMemory())
  show()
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
    go('review', 'top', () => document.querySelector('[data-mem-search]')?.focus({ preventScroll: true }))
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
    if (!isComposing) drawMemory()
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
    return smooth(() => drawMemory(`.mem-view[data-mem-view="${memory.view}"]`))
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
  const agents = agentRows(state, work)
  const { isComplete } = work.standing
  const isBusy = isAtWork(state)
  // A question about the result comes before the result.
  const top = isComplete ? [reachedBlock(state, work, isBusy), yourTurn(scan, work, !isBusy)] : []
  if (isComplete) return `<div class="now-grid">${(work.standing.asks.length ? top.reverse() : top).join('')}${consultantBlock(state, work)}${isBusy || agents.length || endedAgents(state, agents) || reviewsAway(state) || requestList(state, work) ? doingBlock(state, work, agents) : ''}${tasksBlock(state, work, agents)}${approvedBlock(state)}${beyondBlock(state, work)}</div>`
  return `<div class="now-grid">${yourTurn(scan, work)}${consultantBlock(state, work)}${doingBlock(state, work, agents)}${tasksBlock(state, work, agents)}${approvedBlock(state)}${scan.stages?.length ? gateBlock(scan, work.goals) : ''}</div>`
}

// What an agent is called: the role it was given when it was started ("Art Director: …"), else its kind. "Agent" when nothing says more.
const NO_ROLE = /^(part|task|step|pr|fix|add|build|check|review|test|update|find|write|make|create|read|research|note|helper)\b/i
function titleOf(helper) {
  const given = /^(\p{Lu}[\p{L}\d&/ -]{1,38}):\s+\S/u.exec(helper.name)?.[1].trim()
  if (given && given.split(/\s+/).length <= 4 && !NO_ROLE.test(given)) return given
  const kind = roleOf(helper)
  if (kind !== 'Builder' || /build/i.test(`${helper.type} ${helper.name}`)) return kind
  const type = String(helper.type ?? '').split(':').at(-1).replace(/[-_]+/g, ' ').trim()
  if (/^explore$/i.test(type)) return 'Researcher'
  if (/^plan$/i.test(type)) return 'Planner'
  return !type || /^(general purpose|claude|fork|agent)$/i.test(type) ? 'Agent' : type[0].toUpperCase() + type.slice(1)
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
let isPickedByHand = false
let drawnLines = ''
// The other change a pull request is compared with, by number.
const against = new Map()

// The same test the merge guard uses, read from the same file. Until it is here, nothing is called ready.
let mergeRule = null
import('./ready.js').then(rule => {
  mergeRule = rule
  // What was picked without knowing which change is ready is picked again, unless she chose it.
  if (!isPickedByHand) picked = null
  if (lastState && !isHeld()) draw(lastState)
}).catch(() => null)

const conflictOf = pr => pr.conflict ?? (pr.hasConflict ? 'yes' : 'no')
const parentOf = (scan, pr) => scan.prs.find(one => one.branch === pr.into)
const isLost = pr => pr?.inMain?.how === 'gone'
const isMerged = pr => Boolean(pr?.inMain) && pr.inMain.how !== 'gone'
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
  const isGone = pr.inMain?.how === 'gone'
  const isBad = isGone || !pr.inMain && (conflict === 'yes' || waits === 'checks-failed' || waits === 'fix-first')
  const [word, look] = isGone ? ['Blocked: changes missing', 'needs'] : pr.inMain ? ['Already in main', 'done'] : pr.isDraft ? ['In progress', isBad ? 'needs' : 'done']
    : isBad ? [conflict === 'yes' ? 'Blocked: conflict' : waits === 'checks-failed' ? 'Blocked: checks failed' : 'Blocked: changes requested', 'needs']
    : waits === undefined || waits === 'checks-unread' ? ['Unknown', 'done']
    : waits === 'checks-running' ? ['Waiting for checks', 'done']
    : waits !== '' ? ['Ready for Checker review', 'fixing']
    : conflict === 'unknown' ? ['Unknown', 'done']
    : targetOf(state.scan, pr) !== 'main' ? [isMerged(parentOf(state.scan, pr)) ? 'Needs main as its target' : isLost(parentOf(state.scan, pr)) ? 'Blocked: base has missing changes' : `Waiting for ${targetOf(state.scan, pr)}`, 'done']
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
  if (pr.inMain?.how === 'gone') return `<h4 class="verdict bad">Changes missing from main</h4>${reviewLines([['bad', placeOf(state, pr).why, 'They were reverted or left out. Merging this pull request again would not bring them back.']])}`
  if (pr.inMain) return `<h4 class="verdict">Nothing left to merge</h4>${reviewLines([['ok', placeOf(state, pr).why, pr.inMain.how === 'content' ? 'Merging it would change no file.' : 'Main has all of its commits.']])}`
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
  if (target !== 'main') needs.push(['wait', `Built on ${target}`, isMerged(parentOf(scan, pr)) ? `${target} is already in main. Change the target branch to main.` : isLost(parentOf(scan, pr)) ? `Some changes of ${target} are missing from main. Compare it with main first.` : `Merge ${target} first.`])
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
  if (pr.inMain?.how === 'gone') return 'Compare this pull request with main. Some of its changes are missing there.'
  if (pr.inMain) return 'Close this pull request without merging. Main already has its commits.'
  if (now.waits === undefined) return 'Merge status is loading.'
  if (pr.isDraft) return 'This is a draft. No action is needed yet.'
  if (now.conflict === 'yes') return `Update this branch from ${target} and resolve the conflicts. They block the merge.`
  if (now.waits === 'checks-failed') return now.verdict === 'safe' ? 'Fix the failed checks before merging. A failure can mean a broken feature.' : 'Run a Checker review. The failed checks block the merge, and the review may find the cause.'
  if (now.waits === 'checks-running') return now.verdict === 'safe' ? (target === 'main' ? 'Wait for the automated checks. You can merge if they pass.' : `Wait for the automated checks. Then merge ${target} first.`) : 'Run a Checker review while the automated checks finish.'
  if (now.waits === 'checks-unread') return 'Open the pull request on GitHub to see its checks. They couldn\'t be read here.'
  if (now.waits === 'fix-first') return 'Fix the Checker\'s findings, then run another review.'
  if (now.waits === 'could-not-check') return 'Run the Checker review again before merging. The last one could not be completed.'
  if (now.waits) return 'Run a Checker review before merging. The latest commit has no independent review.'
  if (now.conflict === 'unknown') return `Wait for the conflict check. It is not known yet whether this merges cleanly into ${target}.`
  if (pr.before?.length && target === 'main') return 'Settle the notes in its description, then merge.'
  if (isLost(parentOf(scan, pr))) return `Compare ${target} with main first. Some of its changes are missing there, and this branch is built on it.`
  if (isMerged(parentOf(scan, pr))) return `Change the target branch to main. ${target} is already in main.`
  if (target !== 'main') return `Merge ${target} first. This branch is built on it.`
  if (shares.length) return `Merge this pull request, then check ${allOf(shares)}, which change${shares.length === 1 ? 's' : ''} the same files.`
  return !pr.proof && /^https:/.test(pr.preview ?? '') ? 'Open the preview, then merge. There are no screenshots of this change.' : 'Merge this pull request. The Checker found no blocking problems.'
}

// Which of her techniques (library/techniques.md) the recommendation comes from; nothing when it is only common sense.
const TECHNIQUES = { review: 'Have a fresh helper review it', fix: 'No fake fixes', share: 'Skeleton first, features in parallel after' }
function techniqueOf(scan, pr, now) {
  if (pr.inMain || pr.isDraft || now.waits === undefined || now.conflict === 'yes' || now.waits === 'checks-running' || now.waits === 'checks-unread') return ''
  if (now.waits === 'checks-failed' || now.waits === 'fix-first') return TECHNIQUES.fix
  if (now.waits) return TECHNIQUES.review
  if (!now.isReady) return ''
  return overlapsOf(scan, pr).length ? TECHNIQUES.share : TECHNIQUES.review
}

// What the first button of a pull request's card does. Told by the card's id, so its own words may change.
const stepOf = (post, pr) => (post.id.endsWith('-review') ? 'Run Checker review' : post.id.endsWith('-checks') ? 'Fix failed checks' : post.id.endsWith('-close') ? 'Close pull request' : post.id.endsWith('-missing') ? 'Compare with main' : pr.hasConflict ? 'Update branch' : 'Merge pull request')
function stepButton(state, pr, now) {
  const post = state.posts.find(one => new RegExp(`^rule-pr-${pr.number}(-review|-checks|-close|-missing|-fix)?$`).test(one.id))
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

// What the page's own rules say about the picked change: what decides it, what to do, and on request why. Conflicts between open changes
// come before the routine next step, because they decide the order of merging.
function guidance(state, pr, now) {
  const { scan } = state
  const target = targetOf(scan, pr)
  const me = `#${pr.number}`
  const [first, ...rest] = nextStep(state, pr, now).split(/(?<=[.])\s+/)
  const step = { title: first.replace(/\.$/, ''), text: rest.join(' '), why: '', technique: techniqueOf(scan, pr, now) }
  if (pr.inMain || now.waits === undefined || pr.isDraft || now.isBad) return step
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

const sayBox = (title, text, more, act) => `<aside class="gsay" aria-label="Recommendation">${icon('star')}<div class="gsay-text"><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}${more}</div>${act}</aside>`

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

// Screenshots are worth asking for when the change touches what people see and none show its latest commit. Taking them runs the
// code, so not for a change from somebody else's copy of the project.
function askShots(scan, pr) {
  if (!scan.say?.shots || pr.isFork || pr.proof?.commit === pr.head || !(pr.paths ?? []).some(path => /\.(tsx|jsx|css|scss|html|vue|svelte)$/.test(path))) return ''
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
      <div class="ghead"><h3><span>#${pr.number}</span> ${esc(pr.title)}</h3><span class="state ${now.look}">${esc(now.word)}</span>${outLink(pr.url, 'View on GitHub')}</div>
      <div class="soft">${facts.map(esc).join(' · ')}</div>
      <div class="gcols">
        <div><h4>What changed</h4>${saidOf(pr) || `<p class="soft">${pr.hasText ? 'Its description has no summary to show here. Read it on GitHub.' : 'The pull request has no description. Open the files to see what changed.'}</p>`}${task?.doneWhen ? `<p><b>Done when</b> ${esc(task.doneWhen)} <span class="soft">Task #${task.number}, ${esc(task.title)}</span></p>` : ''}
          <h5>Before and after</h5>${picturesOf(pr.proof, pr.head) || '<p class="soft">No screenshots of this change.</p>'}${pr.inMain ? '' : askShots(state.scan, pr)}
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
  if (!isSite(scan)) return ['info', 'Merged to main', 'This project has no website, so nothing is deployed.']
  if (scan.where !== 'live') return ['info', 'Merged to main', isOnlyHere(scan) ? 'Nothing is published yet, so no visitor sees it.' : 'Whether visitors see it is not known here.']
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
  const said = saidOf(point) || `<p class="soft">${point.hasText === false ? 'This change has no description.' : point.hasText ? 'Its description has no summary to show here. Read it on GitHub.' : point.pr ? 'Its description could not be read.' : 'A commit made directly on main, without a pull request description.'}</p>`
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

// The words under a name in the drawing, and its color: ready, needs attention, or not known yet.
function besideOf(state, pr, now, relation) {
  const { scan } = state
  const me = Number(picked?.slice(3))
  const hits = overlapsOf(scan, pr)
  const files = hits.find(hit => hit.other.number === me)
  const bad = hits.filter(hit => hit.clash === 'yes').length
  const words = now.isBad || pr.inMain || relation === 'self' ? now.word
    : relation === 'parent' ? 'Merge this one first'
    : relation === 'child' ? `Built on #${me}`
    : relation === 'clash' ? `Conflicts with #${me} in ${count(files.clashFiles || 1, 'file')}`
    : relation === 'shares' ? `Shares ${count(files.count, 'file')} with #${me}`
    : `${now.word}${bad ? `, conflicts with ${bad}` : ''}`
  const isWaiting = pr.isDraft || !['Ready for Checker review', 'Ready to merge'].includes(now.word)
  return { words, tone: now.isBad || relation === 'clash' || (!relation && bad) ? 'warn' : isWaiting ? 'wait' : 'ready' }
}

// The drawing the owner chose (20 December): every open change at once, square turns, solid up to today and dashed after it, the rest
// faint beside the picked one. What is new in it: a conflict with the picked change is amber, and a revert can be previewed.
function graph(state) {
  const { scan } = state
  const points = [...scan.recentMerges].slice(0, 16)
  const proposed = points.find((point, index) => pointId(point, index) === picked && isPreviewed(point))
  const gap = 150
  const at = index => 110 + gap * (points.length - 1 - index)  // 0 is the newest, at the right
  const newestX = at(0)
  // Older starts stand higher, and one that others are built on stands under them: no line crosses another.
  const isBase = pr => scan.prs.some(one => one.into === pr.branch)
  const rows = [...scan.prs].sort((a, b) => (a.mergesSince ?? 0) - (b.mergesSince ?? 0) || isBase(b) - isBase(a)).map(pr => {
    const now = standing(state, pr)
    const relation = relationOf(scan, pr)
    return { pr, now, relation, ...besideOf(state, pr, now, relation), name: `#${pr.number} ${branchName(pr)}`, started: Math.min(pr.mergesSince ?? 0, points.length) }
  })
  rows.forEach((row, index) => {
    // It leaves main just after the last version it already holds. The highest of those that start together starts first.
    const beside = rows.filter((one, place) => place > index && one.started === row.started).length
    row.x = (row.started >= points.length ? 24 : at(row.started) + 10) + 14 * beside
  })
  const first = proposed ? 102 : 62
  const main = first + 22 + 40 * Math.max(0, rows.length - 1)
  const today = Math.max(newestX + 40, ...rows.map(row => row.x + 26))
  const end = today + 210
  const width = end + 34 + 7 * Math.max(4, proposed ? 15 : 0, ...rows.map(row => Math.max(row.name.length, row.words.length)))
  const button = (id, words) => `data-branch="${esc(id)}" role="button" tabindex="0" aria-label="${esc(words)}"`
  const rise = (x, y) => `M${x} ${main} V${y + 12} Q${x} ${y} ${x + 12} ${y}`
  let out = `<path class="main" d="M0 ${main} H${newestX}"/><path class="main future" d="M${newestX} ${main} H${end}"/><text class="t" x="${end + 18}" y="${main + 4}">main</text>`
  points.forEach((point, index) => {
    const x = at(index)
    const word = pointWord(scan, point, index)
    // A version saved straight onto main is a point on the line: only a merged branch gets an arch.
    if (!point.isCommit) out += `<path class="arch draw" pathLength="1" style="animation-delay:${0.04 * (points.length - 1 - index)}s" d="M${x - 46} ${main} V${main - 20} Q${x - 46} ${main - 30} ${x - 36} ${main - 30} H${x - 10} Q${x} ${main - 30} ${x} ${main - 20} V${main}"/>`
    out += `<g class="pt" ${button(pointId(point, index), `${point.pr ? `#${point.pr} ` : ''}${pointTitle(point)}, on main since ${day(point.date)}`)}>
        <rect class="hit" x="${x - 56}" y="${main - 16}" width="112" height="76"/><circle class="ring" cx="${x}" cy="${main}" r="11"/>
        ${word ? `<circle class="halo" cx="${x}" cy="${main}" r="11"/><circle class="core" cx="${x}" cy="${main}" r="4.5"/>` : `<rect class="node" x="${x - 3.5}" y="${main - 3.5}" width="7" height="7" rx="1.5"/>`}
        <text class="t mid ${word ? 'live' : 'name'}" x="${x}" y="${main + 24}">${word || (point.pr ? `#${point.pr}` : point.isCommit ? 'Commit' : 'Merge')}</text>
        <text class="t mid faint" x="${x}" y="${main + 39}">${esc(point.isCommit ? '' : shortBranch(point.branch).replace(/^(.{16}).{2,}$/, '$1…'))}</text><text class="t mid faint" x="${x}" y="${main + 53}">${esc(day(point.date))}</text>
      </g>`
  })
  // The picked line is drawn last, so it lies on top.
  rows.map((row, index) => ({ ...row, index })).sort((a, b) => (a.relation === 'self') - (b.relation === 'self')).forEach(({ pr, words, tone, relation, name, x, index }) => {
    const y = main - first - 40 * index
    out += `
      <g class="br ${tone}${relation === 'clash' ? ' clash' : ''}" ${button(`pr-${pr.number}`, `${name}, ${words}`)} style="--wait:${0.3 + 0.12 * index}s">
        <path class="hit" d="${rise(x, y)} H${width - 20}"/><rect class="lab" x="${end + 8}" y="${y - 18}" width="${width - end - 12}" height="37" rx="11"/>
        <g class="way"><path class="l draw" pathLength="1" d="${rise(x, y)} H${today}"/><path class="l dash late" d="M${today} ${y} H${end}"/></g>
        <circle class="glow late" cx="${end}" cy="${y}" r="10"/><circle class="dot late${pr.isDraft ? ' draft' : ''}" cx="${end}" cy="${y}" r="4.5"/>
        <text class="t name late"><tspan x="${end + 18}" y="${y - 3}">${esc(name)}</tspan><tspan class="${tone === 'warn' ? 'warn' : 'soft'}" x="${end + 18}" y="${y + 12}">${esc(words)}</tspan></text>
      </g>`
  })
  // A revert is a new change on top of the newest version, not a step back: dashed all the way, because it does not exist yet.
  if (proposed) out += `<g class="proposal"><path d="${rise(newestX + 10, main - 62)} H${end - 6}"/><circle cx="${end}" cy="${main - 62}" r="5"/><text class="t name" x="${end + 18}" y="${main - 58}">Proposed revert</text></g>`
  return `<svg class="graph" xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${main + 62}" viewBox="0 0 ${Math.round(width)} ${main + 62}" role="group" aria-label="Commits on main and open pull requests of ${esc(scan.project)}">${out}</svg>`
}

// Where to start: what is ready, then what the most other changes are built on.
function firstPr(state) {
  const { scan } = state
  const built = pr => scan.prs.filter(one => one.into === pr.branch).length
  return scan.prs.find(pr => standing(state, pr).isReady) ?? [...scan.prs].sort((a, b) => Boolean(a.inMain) - Boolean(b.inMain) || built(b) - built(a) || standing(state, a).isBad - standing(state, b).isBad)[0]
}

// The three places a version can be, each only as far as it was really read.
function whereLine(scan) {
  const files = unsavedOf(scan).reduce((sum, one) => sum + one.files, 0)
  const one = (mark, name, says) => `<li>${mark}<b>${name}</b><span>${esc(says)}</span></li>`
  const saved = scan.saved
  // Four steps, each only as far as Git shows it: changed, committed, merged into main, published.
  const committed = !saved ? '' : saved.hasMain === false ? `${count(saved.commits, 'commit')} on ${saved.name}` : saved.isMain || !saved.notInMain ? `${count(saved.commits, 'commit')} on ${saved.isMain ? 'main' : `${saved.name}, all of them in main`}` : `${count(saved.notInMain, 'commit')} on ${saved.name}, not in main`
  const github = saved && saved.only && scan.where !== 'laptop' && scan.lastSeen === undefined ? `main updated ${day(scan.live.date)}. ${count(saved.only, 'commit')} on this Mac not pushed` : saved && scan.where === 'laptop' ? (!saved.hasCopy ? `no copy of ${count(saved.only, 'commit')}` : saved.only ? `${count(saved.only, 'commit')} on this Mac not pushed` : 'all commits pushed') : scan.where === 'laptop' ? 'not on GitHub yet'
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
  return `<ul class="where">${one(icon('laptop'), 'Mac', files ? `${count(files, 'file')} not committed` : scan.unread?.length ? `${count(scan.unread.length, 'folder')} could not be read` : 'all changes are committed')}${committed ? one(icon('check'), 'Committed', committed) : ''}${one(icon('branch'), saved?.hasCopy && !saved.hasGitHub ? 'Copy' : 'GitHub', github)}${words ? one(`<i class="live-mark ${look}"></i>`, site, words) : ''}</ul>`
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
  const act = (kind, words, text) => `<button class="link go"${off(isPending(kind))} data-act="${kind}" data-copy="${esc(text)}">${isPending(kind) ? 'Sent' : words}</button>`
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
      <div class="gtop">${whereLine(scan)}${outLink(scan.repo, 'Open GitHub')}</div>
      ${sayAbout(state)}
      <div class="gline"><h3>Branches</h3><span class="soft">${scan.prs.length ? `${count(scan.prs.length, 'open pull request')}. Select one to review it, or` : 'No open pull requests. Select'} a change on main to see or revert it.${scan.saved?.notInMain && !scan.prs.some(pr => pr.branch === scan.saved.name) ? ` Not drawn: ${count(scan.saved.notInMain, 'commit')} on ${esc(scan.saved.name)}, which has no pull request.` : ''}</span></div>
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
  const looked = section.querySelector('.stage').scrollLeft
  const at = held?.dataset.branch ? `[data-branch="${held.dataset.branch}"]` : held?.dataset.git ? `[data-git="${held.dataset.git}"]` : ''
  section.outerHTML = project(lastState)
  // The drawing stays where it was, except to bring a proposed revert into view.
  settleGit(document.querySelector('.proposal') ? null : looked, true)
  if (at) (document.querySelector(`.git ${at}`) ?? document.querySelector('.gcard.on [data-git]'))?.focus({ preventScroll: true })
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
  const [, kind, more] = /^(compare|against|undo)(?:-(.+))?$/.exec(event.target.closest?.('[data-git]')?.dataset.git ?? '') ?? []
  if (!kind) return
  const key = `${kind}-${more}`
  if (kind === 'against') against.set(...more.split('-').map(Number))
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
  screens: ['User interface', 'Pages and controls people use.', ''],
  safety: ['Security', 'Protects the app and its secret keys from misuse.', ''],
  server: ['Backend', 'Server code that handles requests from the user interface.', 'when it has to save data, keep a key secret, or call another service'],
  jobs: ['Background jobs', 'Tasks that run on a schedule, without anyone using the app.', 'when something has to happen automatically, such as a nightly update'],
  ai: ['AI', 'The AI model that the backend calls.', 'when it has to read, write or judge something a fixed rule cannot'],
  outside: ['External services', 'APIs run by others, such as maps or weather.', 'when someone else already has the data or does the job better'],
  login: ['Authentication', 'Sign-in and identity.', 'when people need their own data on another device, or see things others may not'],
  payments: ['Payments', 'Takes payments through a payment company such as Stripe, which keeps the card numbers.', 'when people pay inside the app'],
  email: ['Email', 'Emails the app sends automatically, such as a password reset.', 'when it has to reach someone who is not using it'],
  files: ['File storage', 'Uploaded photos, videos and documents. Saved data only records where each one is.', 'when people upload files and expect to find them later'],
  arts: ['Assets', 'Images, sounds and fonts.', ''],
  data: ['Saved data', 'The database: records that are kept between visits.', 'when data has to be kept between visits, or shared with someone else'],
  notices: ['Notifications', 'Messages the app shows outside its own page.', 'when it has to remind someone who is not looking at it'],
  offline: ['Offline use', 'Files that let the app open without a connection or be installed.', 'when people use it without a connection'],
  hosting: ['Hosting', 'Serves the app at a public address.', ''],
  checks: ['Automated checks', 'Tests and other checks that run before a change is merged.', ''],
  quality: ['AI evaluation', 'Real AI answers are reviewed, and the mistakes are grouped and counted (error analysis).', 'as soon as the app uses AI'],
  watching: ['Monitoring', 'Error alerts and usage numbers for the live app.', ''],
}
const LINKS = [['checks', 'hosting', 'before merge'], ['screens', 'safety', 'asks'], ['safety', 'server', 'allows'], ['server', 'ai', 'asks'], ['server', 'outside', 'asks'],
  ['server', 'login', 'asks'], ['server', 'payments', 'charges'], ['server', 'email', 'sends'], ['server', 'files', 'stores'], ['server', 'data', 'saves'], ['server', 'arts', 'shows'],
  ['jobs', 'data', 'refreshes'], ['ai', 'quality', 'answers'], ['hosting', 'watching', 'reports'],
  ['server', 'notices', 'sends'], ['server', 'offline', 'uses']]
// Without a backend the code runs in the browser: Security protects the pages, and they start that code. Background work is started by code, and only a schedule refreshes data.
const linksOf = scan => (scan.structure?.isInBrowser ? [['safety', 'screens', 'protects'], ['screens', 'server', 'runs'], ...LINKS.filter(([from, to]) => from !== 'safety' && to !== 'safety' && from !== 'jobs')] : LINKS.filter(([from]) => from !== 'jobs' || (scan.structure?.links ?? []).some(([one, to]) => one === 'jobs' && to === 'data')))
  .concat((scan.structure?.links ?? []).filter(([from, to]) => from === 'server' && to === 'jobs'))
// Why a part matters, said in the recommendation when the part's own line does not say it already.
const WHY = {
  screens: 'It is the only part of the app that visitors see.', outside: 'They already have this data, or do this job better.', payments: 'People can pay without you storing a card number.',
  files: 'Photos and videos are too large for the database.', arts: 'They decide most of the first impression.', safety: 'Without it, a stranger could read a secret key or use up the services you pay for.',
  server: 'It keeps secret keys away from the browser and handles what the user interface cannot do alone.', jobs: 'It keeps data current without anyone pressing a button. It can fail without anyone noticing.',
  ai: 'It handles what fixed rules cannot. It can be wrong and still sound certain.', login: 'It keeps each person’s data separate.', email: 'It reaches people who are not using the app.',
  data: 'It keeps your data between uses. Lost data cannot be recreated.', checks: 'They find a mistake before it is merged.', quality: 'It shows whether the AI answers are good, not only whether they arrive.',
  watching: 'It tells you about a problem before a visitor does.', notices: 'It reaches you when the project is not on the screen.', offline: 'The app can open without a connection, or from its own icon.',
}
// What stops without a part, in general. The page cannot try it, so it is called an estimate; asking about this project is one press away.
// Two sentences where a website's differs from the other kinds'.
const GONE = {
  screens: 'No one could use the project. The code behind it would remain, but nothing could start it.',
  safety: 'The app would still open, without protection against misuse.',
  server: ['Pages would still open, but every request for data would fail.', 'The commands would start, and then do nothing.'],
  jobs: 'The app would keep the last data it received, which would go out of date.',
  ai: 'Everything the AI writes or judges would stop.',
  outside: 'The places that show their data would be empty.',
  login: 'The app could not tell people apart, so personal data could not stay private.',
  payments: 'No one could pay. Earlier payments stay with the payment company.',
  email: 'The app could not reach people who are not using it.',
  files: 'Uploaded files would be lost.',
  arts: 'The project would look unfinished, and could stop where it waits for an image.',
  data: 'Everything saved so far would be lost, and nothing would be kept between uses.',
  hosting: ['No one could open the app. The code stays on GitHub.', 'No one new could install it. Installed copies keep working.'],
  checks: 'The project would keep working. Mistakes would be found later, by using it.',
  quality: 'The AI would keep answering, but you would not know how often it is wrong.',
  watching: 'The app would keep working. You would learn about problems from visitors.',
  notices: 'The project would keep working, and would no longer show messages outside its own window.',
  offline: 'The app would open only with a connection, or only from the browser.',
}
// Every fact the look at the code can bring: its short name, why it matters, when it is needed and how to get it.
// The last mark: only needed once other people use the project.
const GAPS = {
  'Crashes show an error page': ['Error page', 'Without one, a crash shows a blank or technical page, and visitors leave.', 'Before you share the link', 'Add one page with a short apology and a link back.', true],
  'Unknown addresses show a not-found page': ['“Page not found” page', 'An old or mistyped link opens a page that does not look like yours.', 'Before you share the link', 'Add one page with a link home.', true],
  'Secret keys stay on the server': ['Secret keys kept on the server', 'A key that reaches the browser can be copied, and you pay for how others use it.', 'Now', 'Move the key to the backend and replace it, because the old one may already be known.'],
  'Browser security headers are sent with every page': ['Browser security headers', 'They stop another site from embedding yours or running its own code in it.', 'Before public use', 'Add a few lines of configuration. The design does not change.', true],
  'Requests are rate limited': ['Rate limiting', 'One person or a bot could use up the services you pay for.', 'Before strangers can reach it', 'Count requests in the backend and refuse them above a limit.', true],
  'GitHub scans for committed secret keys': ['Secret scanning on GitHub', 'A key committed by mistake stays in the history, where others can find it.', 'As soon as the project uses a secret key', 'Turn on secret scanning in the project settings on GitHub.'],
  'A database backup has been restored as a test': ['Tested backup', 'Saved data cannot be recreated if it is lost.', 'Before it holds data you would miss', 'Turn on database backups, then restore one to confirm that it works.'],
  'Each account can open only its own data': ['Access limited to each account', 'A mistake here shows one person another person’s data.', 'Before a second person signs in', 'Sign in with two accounts, and try to open the other account’s data.', true],
  'Payment messages are verified': ['Payment verification', 'Without it, anyone could send a false “paid” message.', 'Before the first real payment', 'Verify the payment company’s signature on each message in the backend.'],
  'Emails arrive in the inbox, not in spam': ['Email delivery', 'An email that lands in spam looks like a broken app.', 'Before anyone depends on an email', 'Send one to two real inboxes and check where it arrives.'],
  'Private files open only for their owner': ['Private file access', 'Otherwise a link may be enough to open someone else’s file.', 'Before people upload private files', 'Try to open one account’s file from another account.', true],
  'Failed background jobs are reported': ['Failed background jobs are reported', 'Without a report, old data looks up to date.', 'As soon as you rely on the data it brings', 'Let the job end as failed, so GitHub emails you.'],
  'It is publicly accessible': ['Public deployment', 'Without one, only you can open it.', 'When you want to share it', 'Connect it to a hosting service such as Vercel.', true],
  'Merged changes are deployed automatically': ['Automatic deployment', 'Without it, visitors may see an older version than the one in main.', 'Once it is online', 'Connect the hosting service to GitHub.', true],
  'Every change is built automatically': ['Automated build', 'A change can look correct and still stop the project from starting.', 'Once you make more than one change at a time', 'Add a GitHub workflow that builds every pull request.'],
  'Tests run on every change': ['Continuous integration', 'A test that does not run finds no problems.', 'Once there are tests', 'Add a GitHub workflow that runs them on every pull request.'],
  'Failed checks block merging': ['Failed changes blocked from merging', 'A failed check is easy to miss, and the change can still be merged.', 'Before people depend on it', 'Protect main on GitHub, so a failed check blocks the merge.', true],
  'AI answers have been reviewed': ['Reviewed AI answers', 'AI can be wrong and still sound certain. Reading real answers shows how often.', 'As soon as there are real answers', 'Read them one by one, and record what is wrong with each.'],
  'Common AI mistakes are tested automatically': ['Tests for common AI mistakes', 'A fix for one answer can break another.', 'After the answers were reviewed', 'Turn each repeated mistake into a test with a correct answer.'],
  'Errors send an alert': ['Error alerts', 'Without them, you learn about a problem from the people it affected.', 'Before others depend on it', 'Add a service that emails you when an error happens.', true],
  'Usage is measured': ['Usage analytics', 'Without them, you do not know whether people come back.', 'Once you share it', 'Add a small counter that stores no names.', true],
  'Setup instructions are written': ['Setup instructions', 'Without them, you or a new chat must work out how to start it again.', 'Now: it takes a few lines', 'Add a short “How to start” section to the README.'],
  'Saved data is preserved after updates': ['Saved data after an update', 'A new version may fail to read data that an older one saved.', 'Before the format of the saved data changes', 'Open the new version with data saved by the old one.'],
  'A public version is available': ['Public distribution', 'Other people cannot use what they cannot download.', 'When someone else wants it', 'Publish a numbered version on GitHub or in a store.', true],
  'Automated tests exist': ['Automated tests', 'Without them, each change is tested by hand or not at all.', 'When a change breaks something that worked', 'Start with one test for the most important feature.'],
}
// Facts are matched by their text. A scan saved before the wording changed still brings the old one, until the next scan replaces it.
const OLD_FACTS = {
  'A page of its own when something crashes': 'Crashes show an error page',
  'A page of its own for a wrong address': 'Unknown addresses show a not-found page',
  'Browser protections sent with every page': 'Browser security headers are sent with every page',
  'A limit on how often one person can ask': 'Requests are rate limited',
  'GitHub warns if a key is saved by mistake': 'GitHub scans for committed secret keys',
  'A backup that has been tried once': 'A database backup has been restored as a test',
  'Each person sees only their own things': 'Each account can open only its own data',
  'The app checks that a payment message is real': 'Payment messages are verified',
  'Letters arrive, and not as spam': 'Emails arrive in the inbox, not in spam',
  'A run that failed says so': 'Failed background jobs are reported',
  'A saved change goes live by itself': 'Merged changes are deployed automatically',
  'Every change is built and checked by itself': 'Every change is built automatically',
  'A change that fails cannot go live': 'Failed checks block merging',
  'Answers read and sorted into good and bad': 'AI answers have been reviewed',
  'The common mistakes are checked by themselves': 'Common AI mistakes are tested automatically',
  'You are told when it breaks': 'Errors send an alert',
  'How to start it is written down': 'Setup instructions are written',
  'A version others can get': 'A public version is available',
  'There are tests': 'Automated tests exist',
  'It is open to the world': 'It is publicly accessible',
  'It survives an update': 'Saved data is preserved after updates',
  'You can see how many people use it': 'Usage is measured',
}
function withNewNames(state) {
  for (const one of state?.scan?.structure?.parts ?? []) for (const fact of one.facts ?? []) fact.text = OLD_FACTS[fact.text] ?? fact.text
  return state
}
const isFull = () => location.hash === '#structure/full'
// The whole map with its colours is the first view. She can narrow it to what runs, and the page remembers that.
const isFocused = () => !isFull() && localStorage.getItem('map-focus') === '1'
let part = null
// Kept for the preview, which begins at the component she was looking at.
let lastPart = null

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
  'Crashes show an error page': 'Add an error page', 'Unknown addresses show a not-found page': 'Add a not-found page',
  'Secret keys stay on the server': 'Move the secret keys to the backend', 'Browser security headers are sent with every page': 'Add browser security headers',
  'Requests are rate limited': 'Add rate limiting', 'GitHub scans for committed secret keys': 'Turn on secret scanning on GitHub',
  'Payment messages are verified': 'Verify payment messages', 'Failed background jobs are reported': 'Report failed background jobs',
  'Every change is built automatically': 'Build every pull request automatically', 'Tests run on every change': 'Run tests on every pull request', 'Failed checks block merging': 'Block merging when checks fail',
  'AI answers have been reviewed': 'Review real AI answers', 'Common AI mistakes are tested automatically': 'Add tests for common AI mistakes',
  'Setup instructions are written': 'Write setup instructions', 'A public version is available': 'Publish a version others can install', 'Automated tests exist': 'Add the first automated test',
  'Errors send an alert': 'Add error alerts', 'Usage is measured': 'Add usage analytics',
}
// What a component is called at each stand. Only what the scan saw: "configured" is in the code, "unverified" has not been checked.
function standWord(scan, stand, one) {
  if (stand === 'off') return 'Not used'
  if (stand === 'own') return ''
  if (stand === 'unsure') return 'Unverified'
  if (one?.id === 'hosting') return isSite(scan) ? (stand === 'none' ? 'Not online' : 'Online') : stand === 'none' ? 'Not published' : 'Published'
  if (stand === 'none') return 'Not configured'
  if (stand === 'ready') return 'Configured'
  if (stand === 'plain' || one?.id === 'screens' && !isSite(scan)) return one?.label || (isSite(scan) ? 'In use' : 'Available')
  return `${one.facts.filter(fact => fact.is === true).length} of ${one.facts.length} configured`
}
const partName = (real, id) => real.get(id)?.name ?? PARTS[id][0]
// One word for where a part stands. A tool for herself runs on her Mac, so being open to the world is not missing there.
function standOf(scan, one) {
  if (!one) return 'off'
  if (!isSite(scan) && one.id === 'hosting' && !scan.structure.isForOthers) return 'own'
  if (one.facts?.length && one.facts.every(fact => fact.is === null)) return 'unsure'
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

// Who can use it, as far as the look at the code could tell.
const isPersonal = scan => (isSite(scan) ? Boolean(scan.stages?.length) && !scan.stages.some(stage => stage.name === 'Online') : !scan.structure?.isForOthers)
function whereItRuns(scan) {
  const open = openFact(scan)
  if (isPersonal(scan) && open !== true) return 'Runs on your Mac'
  if (isSite(scan)) return open === true ? 'Open to everyone' : open === false ? 'Not online yet' : 'Not verified whether it is online'
  return open === true ? 'Published' : open === false ? 'Not published yet' : 'Not verified whether it is published: a store link in the README would show it'
}
const scannedWhen = scan => {
  const at = new Date(scan.scannedAt)
  return Number.isNaN(at.getTime()) ? 'recently' : `${at.toDateString() === new Date().toDateString() ? '' : `${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, `}${clock(at)}`
}
// The line under the title: what kind of project this is, and where it runs.
function kindLine(scan) {
  const { kind, structure } = scan
  if (kind?.kind === 'unknown') return `Unknown kind of project${structure ? ', so this is a general map' : ''}`
  const name = (kind?.name ?? 'a website').replace(/^an? /, '')
  return `${esc(name[0].toUpperCase() + name.slice(1))}${kind?.madeWith ? `, made with ${esc(kind.madeWith)}` : ''}<i></i>${whereItRuns(scan)}${scan.structure && scan.scannedAt ? `<i></i>Map updated ${esc(scannedWhen(scan))}` : ''}`
}
// The number of each part on the whole map: the road a request takes first, then what stands around it.
const numbered = (real, full, isInBrowser) => [...(isInBrowser ? ['safety', 'screens'] : ['screens', 'safety']), 'server', 'jobs', 'arts', 'ai', 'outside', 'login', 'payments', 'email', 'files', 'notices', 'offline', 'data', 'hosting', 'checks', 'watching', 'quality'].filter(id => real.has(id) || (full && id !== 'arts'))
// How to read the drawing, in the order a visitor's request travels.
function readingBlock(state, real, full) {
  const { scan } = state
  // The same numbers as on the map, so a step can be found on it.
  const order = numbered(real, full, scan.structure.isInBrowser)
  const nr = id => ` <i class="nr">${order.indexOf(id) + 1}</i>`
  const above = `Checks required before merging${nr('checks')}.`
  const asks = ['ai', 'outside', 'login', 'payments', 'email', 'files', 'notices', 'offline', 'data'].filter(id => real.has(id)).map(id => esc(partName(real, id)) + nr(id))
  const using = asks.length ? `, which uses ${asks.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''
  const road = scan.structure.isInBrowser ? `A visitor opens the user interface${nr('screens')}, which Security${nr('safety')} protects. It runs the App logic${nr('server')} in the browser${using}. There is no backend.` : real.has('server') ? `A visitor opens the user interface${nr('screens')}. Requests pass Security${nr('safety')} and reach the Backend${nr('server')}${using}.` : `A visitor opens the user interface${nr('screens')}, which Security${nr('safety')} protects. There is no backend.`
  if (!isSite(scan)) {
    const names = ['arts', 'ai', 'notices', 'data'].filter(id => real.has(id)).map(id => `“${esc(partName(real, id))}”${nr(id)}`).join(', ').replace(/, ([^,]*)$/, ' and $1')
    const way = `It starts at “${esc(partName(real, 'screens'))}”${nr('screens')} and reaches “${esc(partName(real, 'server'))}”${nr('server')}${names ? `, which uses ${names}` : ''}.`
    return readingTip(way, real.has('checks') ? above : '', real.has('quality') ? `Whether the AI answers well${nr('quality')}.` : '')
  }
  return readingTip(road, above, `How the live app is performing${nr('watching')}${real.has('quality') ? `, and whether the AI answers well${nr('quality')}` : ''}.`)
}
function readingTip(road, above, below) {
  const say = (title, words) => (words ? `<dt>${title}</dt><dd>${words}</dd>` : '')
  return `<details class="reading" ${keep('read-map')}><summary>${icon('help')}How to read the map</summary>
    <div class="float"><dl>${say('Inside the box', road)}${say('Above it', above)}${say('Below it', below)}<dt>Arrows</dt><dd>Inferred from the components found. They are not traced in the code.</dd></dl></div></details>`
}

// The parts that need this one: the arrows of the map, read as "uses". Three arrows show something else, so they are turned or left out.
function usersOf(id, real, scan) {
  if (id === 'hosting') return [...real.keys()].filter(other => !['hosting', 'checks', 'quality', 'watching'].includes(other))
  const uses = [...linksOf(scan).filter(([from]) => !['checks', 'ai', 'hosting'].includes(from)), ...(real.has('safety') || scan.structure.isInBrowser ? [] : [['screens', 'server']]), ['server', 'ai'], ['quality', 'ai']]
  return [...new Set(uses.filter(([from, to]) => to === id && real.has(from)).map(([from]) => from))]
}
const joined = names => names.join(', ').replace(/, ([^,]*)$/, ' and $1')
const byKind = (scan, words) => (Array.isArray(words) ? words[isSite(scan) ? 0 : 1] : words)

// Where a part is in the code: only files the look at the code really found.
function whereInCode(scan, one, stand) {
  if (one.where === undefined) return 'It shows here after the next scan of the code.'
  if (!one.where.length) return one.id === 'hosting' ? (stand === 'own' ? 'Not in the code. It runs on your Mac.' : 'Not in the code. It is a service outside the project.') : stand === 'none' ? 'No code yet.' : 'Unknown. The scan found no file for it.'
  const more = one.where.length - 3
  return `${one.where.slice(0, 3).map(path => `<span class="path">${esc(path)}</span>`).join('')}${more > 0 ? `<span class="soft">and ${more} more</span>` : ''}`
}

// Said before she presses: who reads the code, how long it takes, or that nobody can.
const whoReads = otherwise => (canRead ? 'Claude reads the code on this Mac and changes nothing. It usually takes one to three minutes and counts toward your Claude plan.'
  : hasChat === false ? `Claude Code was not found on this Mac, and no Tiny PM chat is open. ${otherwise}` : hasChat ? 'The open Tiny PM chat reads the code and changes nothing. This can take a minute.' : '')

const wishLink = (scan, wish, label) => scan.isLookOnly ? '' : `<button class="link go" data-wish-for="${esc(wish)}">${label}</button>`

const MARKS = { notices: 'bell', screens: 'window', server: 'code', data: 'data', safety: 'shield', checks: 'check', quality: 'flask', files: 'data', watching: 'bolt' }
const markOf = (scan, id, stand) => (id === 'hosting' ? (stand === 'own' ? 'laptop' : 'cloud') : id === 'screens' && ['plugin', 'tool', 'library'].includes(scan.kind?.kind) ? 'terminal' : MARKS[id] ?? 'layers')
const small = words => words[0].toLowerCase() + words.slice(1)

// The map's title and the way into Explore, by the component that is picked.
const HOW = {
  data: ['How data is saved', 'Explore how saving works'], checks: ['How changes are checked', 'Explore how the checks work'], safety: ['How requests are protected', 'Explore how protection works'],
  login: ['How people sign in', 'Explore how sign-in works'], payments: ['How people pay', 'Explore how payments work'], jobs: ['How background jobs run', 'Explore how background jobs work'],
  watching: ['How errors are reported', 'Explore how monitoring works'], quality: ['How AI answers are evaluated', 'Explore how evaluation works'], email: ['How emails are sent', 'Explore how email works'],
  notices: ['How notifications are sent', 'Explore how notifications work'], offline: ['How it works offline', 'Explore how offline use works'],
  files: ['How files are stored', 'Explore how file storage works'], ai: ['How the AI is used', 'Explore how the AI works'],
}
// What a component does, in two or three words, for the map that shows only the running project. A status is one click away, on the full map.
const DOES = { screens: 'Shows pages', safety: 'Filters requests', server: 'Handles requests', jobs: 'Run on a schedule', ai: 'Generates answers', outside: 'Provide data', login: 'Identifies people', payments: 'Charges customers', email: 'Sends emails', files: 'Stores uploads', data: 'Database', notices: 'Shows messages', offline: 'Opens without a connection', arts: 'Images and sounds' }
const DOES_LOCAL = { screens: 'Start here', server: 'Runs the main logic', data: 'Local files' }
const doesWord = (scan, one) => one.label || (!isSite(scan) && DOES_LOCAL[one.id]) || DOES[one.id] || ''
// Questions to start from, when the scan has no simulation for a component.
const ASKS = {
  data: ['What happens if saving stops halfway?', 'What happens if saved data is damaged?'], server: ['What happens if two actions run at the same time?', 'What happens if a request fails?'],
  screens: ['What happens if I lose the connection?'], checks: ['Can a change be merged after new edits?'], ai: ['What happens if the AI does not answer?'], outside: ['What happens if this service stops?'],
  notices: ['What happens if notifications are not allowed?'], offline: ['What happens if I lose the connection?'],
  login: ['What happens when a session ends?'], payments: ['What happens if a payment fails?'], email: ['What happens if an email cannot be delivered?'], files: ['What happens if an upload stops halfway?'],
}

// Explore: a simulation she changes herself. The scan brings simple ones; for her own question a chat reads the code.
const explore = { isOpen: false, isAsking: false, typed: null, note: '', copy: '', asked: null, scene: null, picks: new Map() }
const scenesOf = (state, id) => [
  ...(state.explores ?? []).filter(one => one.part === id && one.scenario).map(one => ({ key: `explore-${one.id}`, isByChat: true, isOld: Boolean(one.sha && state.scan.live?.sha && one.sha !== state.scan.live.sha), ...one.scenario })),
  ...(state.scan.structure.parts.find(one => one.id === id)?.scenes ?? []).map((one, index) => ({ key: `scene-${id}:${index}`, ...one })),
]
const picksFor = scene => {
  const held = explore.picks.get(scene.question) ?? []
  return scene.conditions.map((one, index) => (held[index] < one.options.length ? held[index] : 0))
}
const BAND = { works: 'done', fails: 'warn', unknown: 'help' }
// The conditions and what happens under them.
function simulation(scene) {
  const picks = picksFor(scene)
  const found = scene.outcomes.find(one => one.when.join() === picks.join())
  const isMany = scene.conditions.length > 1
  const switches = scene.conditions.map((one, index) => `<div class="cond">${isMany ? `<span class="soft">${esc(one.name)}</span>` : ''}<div class="switch" role="group" aria-label="${esc(one.name)}">${one.options.map((name, at) => `<button data-cond="${index}:${at}" data-question="${esc(scene.question)}" aria-pressed="${picks[index] === at}">${esc(name)}</button>`).join('')}</div></div>`).join('')
  const basis = [found?.where && `Based on ${found.where}.`, scene.assumes && `Assumes: ${scene.assumes}`, scene.isOld && 'The project has changed since.'].filter(Boolean).join(' ')
  return `<h4>${esc(scene.question)}</h4><div class="conds">${switches}</div>
    <div class="band ${found?.is ?? 'unknown'}" role="status">${icon(BAND[found?.is] ?? 'help')}<p><b>${esc(found?.title ?? 'Unknown')}</b> ${esc(found?.text ?? 'This combination was not simulated.')}</p></div>
    ${basis ? `<p class="soft basis">${esc(basis)}</p>` : ''}`
}
const isWaitingAsk = (state, id) => explore.asked?.project === state.scan.project && explore.asked.part === id && !(state.explores ?? []).some(one => one.part === id && one.at >= explore.asked.at)
// What to paste when no chat is there to ask.
const exploreCopy = (scan, name, ask) => `In ${scan.path}: I want to explore how "${name}" behaves. My question: ${JSON.stringify(ask)}. Read the code, then call mcp__vibe-team__explore with project "${scan.project}". Change no file.`

function exploreBlock(state, id, name) {
  const scenes = scenesOf(state, id)
  const scene = scenes.find(one => one.key === explore.scene) ?? scenes[0]
  const pending = (state.explores ?? []).find(one => one.part === id && one.status === 'asked')
  const failed = [(state.explores ?? []).find(one => one.part === id)].find(one => one?.status === 'failed')
  const isLate = isWaitingAsk(state, id) && Date.now() - explore.asked.at > TAKEN_MS
  const waiting = isLate ? 'The open chat did not take this up. It may have been opened before Explore was added. Open a new chat, say “vibe coding, open the panel”, and ask again.'
    : isWaitingAsk(state, id) ? 'Sent. The chat reads the code first, so this can take a minute.'
      : pending?.by === 'page' ? `Claude is reading the code for “${esc(pending.ask)}”. This usually takes about a minute.`
      : failed ? `No answer to “${esc(failed.ask)}”. ${esc(failed.why)} <button class="link go" data-ask-idea="${esc(failed.ask)}">Try again</button>`
      : pending ? (hasChat === false ? `The chat that was reading the code for “${esc(pending.ask)}” is closed. Ask again in a new one.` : `A chat is reading the code for “${esc(pending.ask)}”. The simulation appears here when it finishes.`) : ''
  const others = scenes.filter(one => one !== scene).map(one => `<button class="link go" data-scene="${esc(one.key)}">${esc(one.question)}</button>`)
  const isAsking = explore.isAsking || (!scene && !waiting)
  const ideas = (ASKS[id] ?? ['What happens if this fails?']).filter(ask => !scenes.some(one => one.question === ask))
  const form = !isAsking ? '' : `<form class="wish" data-ask-form="${id}">${icon('help')}<textarea data-ask rows="1" maxlength="${WISH_MAX}" aria-label="Your question about ${esc(name)}" placeholder="Ask what happens when something changes">${esc(explore.typed ?? '')}</textarea><button class="btn main" type="submit">Explore</button></form>
    <div class="ideas">${ideas.map(ask => `<button class="link go" data-ask-idea="${esc(ask)}">${esc(ask)}</button>`).join('')}</div>${explore.note ? `<p class="soft wish-note">${esc(explore.note)}</p>` : `<p class="soft wish-note">${whoReads('You get text to paste into a new chat.')}</p>`}${requestText('explore', explore.copy)}`
  const next = scene?.change ? `<button class="btn main" data-wish-now="${esc(scene.change.wish)}" data-from-scene="${esc(scene.key)}">${esc(scene.change.label)}${icon('arrow')}</button>` : `<button class="btn" data-view="preview">Preview a change${icon('arrow')}</button>`
  return `<div class="explore" data-about="${id}"><div class="ex-head"><h5>Explore</h5>${scene ? '<span class="tag">Simulation</span>' : ''}</div>
    ${scene ? simulation(scene) : isAsking ? `<h4>What do you want to know about ${esc(name)}?</h4>` : ''}${waiting ? `<p class="wait-line">${waiting}</p>` : ''}${form}
    ${others.length ? `<div class="ideas">${others.join('')}</div>` : ''}
    <div class="ex-foot">${scene && !explore.isAsking ? '<button class="link go" data-ask-open>Ask another question</button>' : '<span></span>'}${next}</div></div>`
}

const sourceLink = (scan, one) => (/^https:\/\/github\.com\//.test(scan.structure.source ?? '') && one?.where?.length ? `<a class="link go" href="${esc(scan.structure.source + one.where[0])}" target="_blank" rel="noreferrer">View source${icon('out')}</a>` : '')

// What was recognized inside a component, each with its file. A file that holds all of one list is named once.
function holdsBlock(one) {
  const rows = (one?.holds ?? []).map(({ title, items, more }) => {
    const files = new Set(items.flatMap(item => item.where))
    const file = item => (item.where.length && item.where[0] !== item.name ? ` <span class="soft">${esc(item.where.join(', '))}</span>` : '')
    // A module is named after its file, so the file says it all.
    const isFile = item => item.where.length === 1 && item.where[0].split('/').pop().split('.')[0] === item.name
    const says = files.size === 1 && items.length > 1 && !items.some(item => item.note) ? `${esc(items.map(item => item.name).join(', '))} <span class="soft">${esc([...files][0])}</span>`
      : items.map(item => `<span class="path">${isFile(item) ? esc(item.where[0]) : `${esc(item.name)}${file(item)}`}${item.note ? ` <span class="soft">${esc(item.note)}</span>` : ''}</span>`).join('')
    return `<div><dt>${esc(title)}</dt><dd>${says}${more ? `<span class="soft">and ${more} more</span>` : ''}</dd></div>`
  }).join('')
  return `${rows ? `<dl class="holds">${rows}</dl>` : ''}${one?.holdsNote ? `<p class="soft">${esc(one.holdsNote)}</p>` : ''}`
}

// What a component is, how it behaves, and one click further what it depends on and what is uncertain.
function partCard(state, real, id) {
  const { scan } = state
  const one = real.get(id)
  const stand = standOf(scan, one)
  const name = partName(real, id)
  const about = stand === 'own' ? 'The project runs here. It does not need a public address.' : one?.about ?? PARTS[id][1]
  const why = stand === 'own' ? 'You are the only user, so your own computer is enough.' : id === 'hosting' ? (isSite(scan) ? 'Without it, only you can open the app.' : 'It is how other people get the project.') : one?.why || (isSite(scan) || !/visitor/.test(WHY[id] ?? '') ? WHY[id] ?? '' : '')
  const open = stand === 'own' ? [] : (one?.facts ?? []).filter(fact => fact.is !== true && GAPS[fact.text]).map(fact => riskTitle(fact))
  const names = ids => esc(joined(ids.map(other => partName(real, other))))
  const [usedBy, uses] = one ? [usersOf(id, real, scan), [...real.keys()].filter(other => other !== 'hosting' && usersOf(other, real, scan).includes(id))] : [[], []]
  const linked = [usedBy.length && `Used by ${names(usedBy)}.`, uses.length && `Uses ${names(uses)}.`].filter(Boolean).join(' ')
  const say = (title, words) => (words ? `<div><dt>${title}</dt><dd>${words}</dd></div>` : '')
  const more = !one ? '' : `<details class="more-on" ${keep(`more-${id}`)}><summary>${chev}Details</summary><dl>
      ${say('Purpose', esc(why || (id === 'server' ? 'It does the main job of the project. The other components support it.' : '')))}
      ${say('Dependencies', linked ? `${linked} <span class="soft">Inferred from the map.</span>` : 'None on this map.')}
      ${say('Missing or unverified', open.map(words => `${esc(words)}.`).join('<br>'))}
      ${say('Source files', whereInCode(scan, one, stand))}
      ${say('Impact of removal', `${esc(stand === 'own' ? 'The project would need another place to run.' : byKind(scan, GONE[id]))} <span class="soft">A general estimate.</span>${id === 'hosting' && stand === 'own' ? '' : wishLink(scan, `Remove “${name}”`, `Preview removal${icon('arrow')}`)}`)}</dl></details>`
  const end = !one ? wishLink(scan, `Add “${name}”`, `Preview adding it${icon('arrow')}`) : sourceLink(scan, one)
  return `<div class="part-card has-mark" id="part-card">${icon(markOf(scan, id, stand))}<div>
    <div class="pc-head"><h3>${esc(name)}</h3>${end}<button class="fold" data-explore-close aria-label="Close ${esc(name)}">${icon('chev')}</button></div><p class="soft">${esc(about)}${one ? '' : ` Add it ${esc(PARTS[id][2] || 'as the project grows')}.`}</p>${holdsBlock(one)}${more}</div>${one && !scan.isLookOnly ? exploreBlock(state, id, name) : ''}</div>`
}

// What to press for a fact that is missing. It opens Preview change with the wish filled in: the effect first, then the work.
const ADD = {
  'Setup instructions are written': 'Add instructions', 'Automated tests exist': 'Add a test', 'Tests run on every change': 'Add workflow', 'Every change is built automatically': 'Add workflow',
  'Failed checks block merging': 'Protect main', 'Errors send an alert': 'Add alerts', 'Usage is measured': 'Add analytics', 'Crashes show an error page': 'Add page', 'Unknown addresses show a not-found page': 'Add page',
  'Secret keys stay on the server': 'Move keys', 'Browser security headers are sent with every page': 'Add headers', 'Requests are rate limited': 'Add limit', 'GitHub scans for committed secret keys': 'Turn on scanning',
  'It is publicly accessible': 'Deploy', 'Merged changes are deployed automatically': 'Connect GitHub', 'A public version is available': 'Publish version', 'Payment messages are verified': 'Add verification',
  'AI answers have been reviewed': 'Review answers', 'Common AI mistakes are tested automatically': 'Add tests', 'Failed background jobs are reported': 'Report failures',
}
// What to say when a fact is missing, and when it is unverified. A sentence, because it stands alone as a heading.
const LACKS = {
  'Crashes show an error page': ['Crashes don’t show your own error page'], 'Unknown addresses show a not-found page': ['Wrong addresses don’t show your own page'], 'Secret keys stay on the server': ['A secret key may reach the browser'],
  'Browser security headers are sent with every page': ['Browser security headers are missing'], 'Requests are rate limited': ['Requests are not limited'], 'GitHub scans for committed secret keys': ['Secret scanning is off', 'Secret scanning is unverified'],
  'A database backup has been restored as a test': ['Backup recovery failed', 'Backup recovery is unverified'], 'Each account can open only its own data': ['Accounts can open each other’s data', 'Access between accounts is unverified'],
  'Payment messages are verified': ['Payment messages are not verified'], 'Emails arrive in the inbox, not in spam': ['Emails don’t reach the inbox', 'Email delivery is unverified'], 'Private files open only for their owner': ['Private files open for other people', 'Private file access is unverified'],
  'Failed background jobs are reported': ['Failed background jobs are hidden', 'Failure reports for background jobs are unverified'], 'It is publicly accessible': ['The app has no public address', 'Public access is unverified'],
  'Merged changes are deployed automatically': ['Merged changes are not deployed automatically', 'Automatic deployment is unverified'], 'Every change is built automatically': ['Changes are not built automatically'], 'Tests run on every change': ['Tests don’t run on pull requests'],
  'Failed checks block merging': ['Failed checks don’t block merging', 'Merge protection is unverified'], 'AI answers have been reviewed': ['AI answers have not been reviewed'], 'Common AI mistakes are tested automatically': ['Common AI mistakes are not tested'],
  'Errors send an alert': ['Errors don’t send an alert'], 'Usage is measured': ['Usage is not measured'], 'Setup instructions are written': ['Setup instructions are missing'], 'Saved data is preserved after updates': ['Saved data is lost after an update', 'Saved data after an update is unverified'],
  'A public version is available': ['No public version is available', 'Public availability is unverified'], 'Automated tests exist': ['There are no automated tests'],
}
const riskTitle = fact => {
  const name = GAPS[fact.text]?.[0] ?? fact.text
  return fact.is === true ? name : (LACKS[fact.text]?.[fact.is === null ? 1 : 0] ?? `${name}: ${fact.is === null ? 'unverified' : 'missing'}`)
}
// What loses data or money, or exposes someone, comes first, in this order. What only helps a project grow comes last.
const URGENT = ['Secret keys stay on the server', 'Payment messages are verified', 'Each account can open only its own data', 'Private files open only for their owner', 'A database backup has been restored as a test', 'Saved data is preserved after updates', 'Failed checks block merging']
const MINE = ['Secret keys stay on the server', 'Payment messages are verified', 'Saved data is preserved after updates']
const GROWTH = ['Usage is measured', 'Common AI mistakes are tested automatically', 'Merged changes are deployed automatically', 'A public version is available']
const CHECK = { 'A database backup has been restored as a test': 'Test restore', 'Saved data is preserved after updates': 'Test an update', 'Each account can open only its own data': 'Test access', 'Private files open only for their owner': 'Test access', 'Emails arrive in the inbox, not in spam': 'Test delivery' }
// Which gap is unfolded: undefined for the first one, null when she closed it.
let openGap
// What the project lacks, ranked by the consequence for this project. Two at most are in view; the rest is folded.
function missingBlock(scan, real) {
  const all = [...real.values()].flatMap(one => (one.facts ?? []).map((fact, index) => {
    const [name, why, when, how, isForPeople] = GAPS[fact.text] ?? [fact.text]
    return { fact, id: one.id, key: `part-${one.id}:${index}`, name, why, when, how }
  }))
  if (!all.length) return ''
  // A site that is only on this Mac has no visitors, whatever it will be one day.
  const isUnborn = isSite(scan) && isOnlyHere(scan)
  const isOnlyMine = isPersonal(scan) || isUnborn
  // While one person uses it on their own computer, only what is known to lose data or money cannot wait.
  const isMineNow = fact => fact.is === false && MINE.includes(fact.text)
  const groupOf = ({ fact }) => (fact.is === true ? 'have' : isOnlyMine ? (isMineNow(fact) ? 'now' : GROWTH.includes(fact.text) ? 'grow' : 'release') : GROWTH.includes(fact.text) ? 'grow' : URGENT.includes(fact.text) ? 'now' : 'release')
  const of = name => all.filter(gap => groupOf(gap) === name)
  const order = gap => (URGENT.includes(gap.fact.text) ? URGENT.indexOf(gap.fact.text) : URGENT.length)
  const [now, release, grow, have] = [of('now').sort((one, other) => order(one) - order(other)), of('release').sort((one, other) => order(one) - order(other)), of('grow'), of('have')]
  const first = openGap === undefined ? now[0]?.key : openGap
  const act = ({ fact, key, id, name }, isMain) => {
    // The buttons act on the version that was scanned as current, never on another one that is only looked at.
    if (scan.isLookOnly && fact.is !== true) return ''
    const kind = isMain ? 'btn main' : 'link go'
    const arrow = isMain ? '' : icon('arrow')
    if (fact.is === false) return `<button class="${kind}" data-wish-for="${esc(TODO[fact.text] ?? `Add: ${name}`)}">${ADD[fact.text] ?? 'Preview adding it'}${arrow}</button>`
    if (fact.is === null) return `<button class="${kind}"${off(isPending(key))} data-act="part" data-post="${esc(key)}" data-copy="${esc(`In ${scan.path}: check whether this is true: "${fact.text}". Try it on a copy with made-up data, never with real data. If it needs a real account, ask me first.`)}">${isPending(key) ? 'Sent' : `${CHECK[fact.text] ?? 'Run check'}${arrow}`}</button>`
    if (fact.text === 'Automated tests exist') return `<a class="link go" href="#tests">View tests${arrow}</a>`
    if (/^https:\/\/github\.com\//.test(fact.url ?? '')) return `<a class="link go" href="${esc(fact.url)}" target="_blank" rel="noreferrer">View workflow${icon('out')}</a>`
    return ''
  }
  const row = gap => {
    const { fact, id, key } = gap
    const isOpen = first === key
    const state = fact.is === true ? (fact.verified ? 'Verified' : 'Configured') : fact.is === null ? 'Unverified' : 'Missing'
    return `<li class="risk tip-body${isOpen ? ' open' : ''}"><div class="rk-head"><button class="rk-name" data-gap="${esc(key)}" data-again="1" aria-expanded="${isOpen}"><span class="is ${fact.is === true ? 'yes' : 'no'}" role="img" aria-label="${state}">${icon(fact.is === true ? 'check' : fact.is === null ? 'help' : 'warn')}</span><b>${esc(riskTitle(fact))}</b></button>
      <button class="chip" data-show-part="${esc(id)}" data-again="1" aria-label="Show ${esc(partName(real, id))} on the map">${icon(markOf(scan, id, standOf(scan, real.get(id))))}${esc(partName(real, id))}</button><span class="end">${isOpen ? '' : act(gap, false)}<button class="fold" data-gap="${esc(key)}" data-again="1" aria-label="${isOpen ? 'Close' : 'Open'} ${esc(riskTitle(fact))}" aria-expanded="${isOpen}">${icon('chev')}</button></span></div>
      ${isOpen ? `<div class="rk-more"><p>${esc(gap.why ?? '')}${fact.note ? ` <span class="soft">${esc(fact.note)}</span>` : ''}</p>${fact.is === true ? `<div class="rk-foot"><span></span>${act(gap, false)}</div>` : `<div class="rk-foot"><p class="advice">${icon('star')}<b class="role">Tiny PM</b><span>${esc(gap.how ?? '')}</span></p>${act(gap, true)}</div>`}</div>` : ''}${hint(key)}</li>`
  }
  const list = gaps => `<ul class="risks">${gaps.map(row).join('')}</ul>`
  const group = (key, title, gaps, mark = '') => (gaps.length ? `<details class="rk-group" ${keep(`ready-${key}`)}><summary>${mark}<h4>${title}</h4><span>${gaps.length}</span>${chev}</summary>${list(gaps)}</details>` : '')
  const kind = (scan.kind?.name ?? 'project').replace(/^an? |Claude Code /g, '').replace(/,.*$/, '') || 'project'
  return `<section class="missing"><div class="ready-head"><h3>Project readiness</h3><p><span>${have.length} of ${all.length} configured</span><i></i><span>Ranked for a ${esc(kind)} ${isUnborn && !isPersonal(scan) ? 'that is only on this Mac' : isOnlyMine ? 'only you use' : 'other people can use'}</span></p></div>
    <div class="rk-now"><h4>Needs attention now</h4><span>${now.length}</span></div>
    ${now.length ? list(now.slice(0, 2)) : `<p class="rk-none">${icon('done')}${isOnlyMine ? (isUnborn && !isPersonal(scan) ? 'Nothing here needs attention while it is only on this Mac.' : 'Nothing here needs attention while only you use it.') : 'Nothing needs attention now.'}</p>`}${group('more', 'More that needs attention now', now.slice(2))}
    ${group('release', isOnlyMine ? 'Before other people use it' : 'Before your next release', release)}${group('grow', 'As your project grows', grow)}${group('have', 'Already configured', have, `<span class="is yes">${icon('done')}</span>`)}</section>`
}

// Another version she chose to look at, by its name; kept for this tab, like the view.
const versionKey = () => `structure-version:${scope}`
const lookedAt = scan => (scan.otherVersions ?? []).find(one => one.name === sessionStorage.getItem(versionKey()))
const VERSION_AT = { main: '', folder: ', checked out in the project folder', worktree: ', checked out in a worktree on this Mac', branch: ', not checked out on this Mac' }
// The state as the map draws it. What only looks at a version has no Explore and no Preview change: both read the files of the version on show.
function atVersion(state) {
  const { scan } = state
  const other = lookedAt(scan)
  // What kind of project it is can differ too: the other pages stay about main.
  if (!other) return scan.mapVersion?.kind || scan.mapVersion?.place === 'branch' ? { ...state, scan: { ...scan, kind: scan.mapVersion.kind ?? scan.kind, ...(scan.mapVersion.place === 'branch' && { isLookOnly: true }) } } : state
  return { ...state, scan: { ...scan, kind: other.kind, structure: other.structure, isLookOnly: true } }
}
// Which version the map shows and why, in one line, and the others there are.
function versionLine(scan) {
  const { mapVersion: shown, otherVersions: others = [] } = scan
  if (!shown) return '<p class="version">The version shown is unknown, because this scan is an old one. Refresh to read the project again.</p>'
  const other = lookedAt(scan)
  const at = other ?? shown
  const left = shown.uncommitted ? ` ${count(shown.uncommitted, 'uncommitted file')} in the project folder ${shown.uncommitted === 1 ? 'is' : 'are'} not included.` : ''
  const why = other ? (shown.empty ? 'Check it out to use Explore and Preview change.' : `Explore and Preview change use ${esc(shown.name)}.`) : `${esc(shown.why)}${shown.place === 'branch' && !shown.empty ? ' Check it out to use Explore and Preview change.' : ''}${shown.empty ? '' : left}`
  const unread = (other ?? scan).structure?.unread
  const rest = [...(other && !shown.empty ? [shown] : []), ...others.filter(one => one !== other)]
  return `<p class="version">Showing <b>${esc(at.name)}</b>${VERSION_AT[at.place] ?? ''}. ${why}${unread ? ` ${esc(unread)}` : ''}${rest.length ? `<span class="also">${shown.empty && !other ? 'Look at' : 'Other versions'}${rest.map(one => `<button class="link go" data-version="${esc(one.name)}">${esc(one.name)}</button>`).join('')}</span>` : ''}</p>`
}

function structurePage(whole) {
  const version = versionLine(whole.scan)
  const state = atVersion(whole)
  const { scan } = state
  const found = scan.structure
  const empty = scan.mapVersion?.empty
  if (found === undefined && !empty) return '<section class="structure"><p class="empty">Scanning the project. The map shows here when the scan is done.</p></section>'
  const goalPlan = plannedBlock(state, false)
  if (!found && goalPlan) return `<section class="structure">${goalPlan}</section>`
  if (!found) return `<section class="structure"><div class="st-head"><div><p>${kindLine(scan)}</p>${version}</div></div><p class="empty">${empty ? `${esc(empty.why)} ${esc(empty.next)}` : isSite(scan) ? 'No web pages in this project yet, so there is no map.' : 'No code in this project yet, so there is no map.'}</p></section>`
  const real = new Map(found.parts.map(one => [one.id, one]))
  const isPreview = preview.isOn() && !scan.isLookOnly
  const plan = isPreview ? planned(state) : null
  const keys = [...real.keys(), ...(isFull() && isSite(scan) ? Object.keys(PARTS) : [])]
  if (part !== null && !isPreview && !isFull()) lastPart = part
  // One part is always open, so the card is never empty: hers, or the first the page has something to say about.
  const isThere = id => keys.includes(id) || (isPreview && /^new-\d$/.test(id ?? '') && Number(id.slice(4)) < plan.added.length)
  if (part !== null && !isThere(part)) part = null
  // Saved data first: losing it is what cannot be undone. Then any component the scan has a simulation for.
  const home = ['data', 'screens', 'server', ...real.keys()].find(id => real.get(id)?.scenes?.length) ?? 'screens'
  const from = plan?.changed.find(one => one.part === (lastPart ?? home)) ?? plan?.changed[0]
  const first = !isPreview ? home : from?.part ?? (plan.added.length ? 'new-0' : null)
  const open = part ?? first
  const { map } = mapBlock(state, real, plan, open)
  const views = `<div class="switch" role="group" aria-label="What the map shows"><button data-view="current" aria-pressed="${!isPreview}">Current</button><button data-view="preview" aria-pressed="${isPreview}">Preview change</button></div>`
  const head = `<div class="st-head"><div>${isPreview ? '' : `<p>${kindLine(scan)}</p>`}${version}</div>${scan.isLookOnly ? '' : views}</div>`
  if (isPreview) return `<section class="structure preview">${head}${proposalHead(state)}${effectBlock(state, real, map)}</section>`
  const [title, way] = HOW[open] ?? [`How the ${isSite(scan) ? 'app' : { plugin: 'plugin', tool: 'tool', game: 'game', extension: 'extension' }[scan.kind?.kind] ?? 'project'} works`, `Explore ${partName(real, open)}`]
  const narrow = on => `<button class="link go" data-map-focus="${on}">${on ? 'Main components' : 'Whole map'}</button>`
  const ways = isFull() ? `${readingBlock(state, real, true)}<a class="link go" href="#structure">Used components</a>`
    : isFocused() ? narrow('')
      : `${readingBlock(state, real, false)}${narrow('1')}${isSite(scan) ? `<a class="link go" href="#structure/full">Full structure${icon('out')}</a>` : ''}`
  return `
    <section class="structure">
      ${head}
      <div class="map-head"><h3>${isFull() ? 'Full structure' : title}</h3><div class="map-help">${ways}</div></div>
      ${map}${isFocused() ? '' : legendBlock(state, real, isFull() && isSite(scan))}
      ${explore.isOpen ? partCard(state, real, open) : `<button class="link go ex-way" data-explore-open>${esc(scan.isLookOnly ? `About ${partName(real, open)}` : way)}${icon('arrow')}</button>`}
      ${plannedBlock(state, true)}
      ${missingBlock(scan, real)}
    </section>`
}

// Only the marks that are on this map.
function legendBlock(state, real, full) {
  const { scan } = state
  const stands = new Set([...real.values()].map(one => standOf(scan, one)))
  const isBuilding = agentsOn(state, real).size + openOn(scan, real).size > 0
  const key = (isOn, kind, word) => (isOn ? `<span><i class="${kind}"></i>${word}</span>` : '')
  return `<div class="scale">${key(stands.has('ready'), 'ready', 'Configured')}${key(['demo', 'nearly', 'plain'].some(one => stands.has(one)), 'plain', 'In use or partly configured')}${key(stands.has('none'), 'none', 'Not configured')}${key(isBuilding, 'building', 'In development')}${stands.has('unsure') ? `<span class="maybe">${icon('help')}Unverified</span>` : ''}${full ? '<span>Grey text: not used</span>' : ''}</div>`
}

// The drawing. With a plan (a change she is previewing) the parts it touches are marked and the new ones stand below it.
function mapBlock(state, real, plan, open) {
  const { scan } = state
  // The full list is a website's; another kind shows its own parts only.
  const full = isFull() && isSite(scan) && !plan
  const agents = plan ? new Map() : agentsOn(state, real)
  const waiting = plan ? new Map() : openOn(scan, real)
  const effect = new Map([...(plan?.unknown ?? []).map(one => [one.part, { ...one, isUnknown: true }]), ...(plan?.changed ?? []).map(one => [one.part, one])])

  // Only what runs, unless she asked for everything, or what is picked or changed stands outside it.
  const OUTSIDE = ['checks', 'quality', 'watching']
  const isBare = (plan ? !isFull() : isFocused()) && !OUTSIDE.some(id => id === open || (effect.has(id) && !effect.get(id).isUnknown) || (plan?.added ?? []).some(one => one.from === id))
  // The whole map has a number on each part and a purple edge on what is being built.
  const isWhole = !plan && !isFocused()
  const order = numbered(real, full, scan.structure.isInBrowser)
  const mark = (id, x, top) => (isWhole ? `<g class="num"><circle cx="${x + 3}" cy="${top + 3}" r="10"/><text x="${x + 3}" y="${top + 7}" text-anchor="middle">${order.indexOf(id) + 1}</text></g>` : '')
  const shown = Object.keys(PARTS).filter(id => ((full && id !== 'arts') || real.has(id)) && !(isBare && OUTSIDE.includes(id)))
  const on = id => shown.includes(id)

  // Where each part is drawn. What the server uses stands in one column; saved data is last, beside the jobs that refresh it.
  const W = 150, H = 50, STEP = 64, TOP = isBare ? 6 : 128
  const used = ['arts', 'ai', 'outside', 'login', 'payments', 'email', 'files', 'notices', 'offline', 'data'].filter(on)
  // Without a Safety door the server stands in its place, and what it uses moves up beside it.
  const S = on('safety') ? 524 : 300, U = S + 240
  const rows = Math.max(on('jobs') ? 2 : 1, used.length)
  const middle = on('jobs') ? Math.floor((rows - 1) / 2) : (rows - 1) / 2
  const y = row => TOP + 46 + row * STEP
  const at = { ...(isBare ? {} : { you: [20, 16], checks: [300, 16] }), ...(scan.structure.isInBrowser ? { safety: [76, y(middle)], screens: [300, y(middle)] } : { screens: [76, y(middle)], safety: [300, y(middle)] }) }
  if (on('server')) at.server = [S, y(middle)]
  if (on('jobs')) at.jobs = [S, y(rows - 1)]
  used.forEach((id, index) => { at[id] = [U, y(rows - used.length + index)] })
  // The arrows back to her run down the left side; without them the box begins at the edge.
  const L = on('watching') || on('quality') ? 56 : 20
  const right = on('server') ? (used.length || on('safety') ? U + 192 : S + W + 22) : 476
  const bottom = y(rows - 1) + H + 22
  const low = bottom + 46
  if (on('watching')) at.watching = [300, low]
  if (on('quality')) at.quality = [U, low]
  const height = isBare ? bottom + 6 : on('watching') || on('quality') ? low + H + (on('quality') ? 40 : 16) : bottom + 16
  const mid = id => at[id][1] + H / 2

  const path = (from, to) => {
    if (from === 'checks') return `M375 66V${TOP - 2}`
    if (from === 'hosting') return `M375 ${bottom}V${low - 2}`
    if (from === 'ai') return `M${U + W} ${mid('ai')}H${U + 172}V${low + H / 2}H${U + W + 2}`
    if (from === 'jobs') return `M${S + W} ${mid('jobs') + 8}H${U - 2}`
    if (from === 'server' && to === 'jobs') return `M${S + W / 2} ${at.server[1] + H}V${at.jobs[1] - 2}`
    if (from === 'server') return mid(to) === mid('server') ? `M${S + W} ${mid('server')}H${U - 2}` : `M${S + W} ${mid('server')}H${S + 180}V${mid(to) - (to === 'data' && on('jobs') ? 8 : 0)}H${U - 2}`
    return `M${at[from][0] + W} ${mid(from)}H${at[to][0] - 2}`
  }
  const word = (from, to) => {
    if (from === 'checks') return [385, 100]
    if (from === 'hosting') return [385, low - 14]
    if (from === 'ai') return [U + 166, bottom + 30, 'end']
    if (from === 'jobs') return [S + 156, mid('jobs') + 24]
    // Right under each other there is no room for a word.
    if (from === 'server' && to === 'jobs') return at.jobs[1] - at.server[1] > STEP ? [S + W / 2 + 8, at.jobs[1] - 8] : null
    if (from === 'server') return [S + 186, mid(to) - (to === 'data' && on('jobs') ? 14 : 6)]
    return [(at[from][0] + W + at[to][0]) / 2, mid(from) - 8, 'middle']
  }
  const isReal = id => real.has(id)
  const near = new Set()
  const line = (d, from, to, says) => {
    const isLit = !plan && !isBare && part !== null && (from === part || to === part)
    if (isLit) { near.add(from); near.add(to) }
    return `<path class="way${isLit ? ' lit' : ''}${(isReal(from) || from === 'you') && (isReal(to) || to === 'you') ? '' : ' off'}" d="${d}" marker-end="url(#tip-${isLit ? 'lit' : 'way'})"/>${says ? `<text class="says" x="${says[1][0]}" y="${says[1][1]}" text-anchor="${says[1][2] ?? 'start'}">${says[0]}</text>` : ''}`
  }
  const back = (id, from) => line(from, id, 'you', null)
  const ways = [
    ...(isBare ? [] : [line('M170 41H298', 'you', 'checks', ['submit changes', [235, 33, 'middle']])]),
    ...(on('safety') || scan.structure.isInBrowser ? linksOf(scan) : [['screens', 'server', isSite(scan) ? 'asks' : 'starts'], ...linksOf(scan)]).filter(([from, to]) => on(from) && on(to)).map(([from, to, says]) => line(path(from, to), from, to, word(from, to) && [says, word(from, to)])),
    ...(on('watching') ? [back('watching', `M300 ${low + H / 2}H40V68`)] : []),
    ...(on('quality') ? [back('quality', `M${U + 75} ${low + H}V${low + H + 20}H40V68`)] : []),
  ].join('')
  // The map of what runs says what each component does. The full one says how far each is.
  const isMain = id => (plan || isFocused()) && !OUTSIDE.includes(id) && id !== 'hosting'
  const nowOn = id => agents.get(id)?.join(', ') ?? (waiting.has(id) ? 'In development' : '')
  const touched = id => (effect.has(id) ? (effect.get(id).isGone ? ' gone' : effect.get(id).isUnknown ? ' maybe' : ' changed') : '')
  const wordOf = (id, stand) => (effect.has(id) ? (effect.get(id).isGone ? 'Removed' : effect.get(id).isUnknown ? 'Impact unknown' : esc(effect.get(id).note)) : nowOn(id) || (real.has(id) && isMain(id) ? esc(doesWord(scan, real.get(id))) : plan ? '' : standWord(scan, stand, real.get(id))))
  // A long note is drawn a little closer together, so it never leaves its box.
  const fit = (text, room) => (text.length * 6.3 > room ? ` textLength="${room}" lengthAdjust="spacingAndGlyphs"` : '')
  // In a preview only the change is coloured: how far a part is belongs to Current.
  const classes = (id, stand) => `part ${plan || isMain(id) || (isBare && id === 'hosting') ? 'plain' : stand}${touched(id)}${near.has(id) ? ' near' : ''}${open === id ? ' picked' : ''}${nowOn(id) ? ' building' : ''}${agents.has(id) ? ' busy' : ''}`
  const node = id => {
    const [x, top] = at[id]
    if (id === 'you') return `<g class="part plain you"><rect x="${x}" y="${top}" width="${W}" height="${H}" rx="14"/><text x="${x + W / 2}" y="${top + 30}" text-anchor="middle">You and agents</text></g>`
    const stand = standOf(scan, real.get(id))
    const now = effect.has(id) ? wordOf(id, stand) : nowOn(id)
    const isUnknown = effect.get(id)?.isUnknown
    const isOpen = !plan && !isMain(id) && stand === 'unsure' && !nowOn(id)
    return `<g class="${classes(id, stand)}" data-part="${id}" tabindex="0" role="button" aria-label="${esc(partName(real, id))}, ${standWord(scan, stand, real.get(id))}${now ? `, ${now}` : ''}">
      <rect x="${x}" y="${top}" width="${W}" height="${H}" rx="14"/><text x="${x + W / 2 + (isUnknown ? 9 : 0)}" y="${top + (wordOf(id, stand) ? 21 : 30)}" text-anchor="middle">${esc(partName(real, id))}</text>${isUnknown ? `<use class="ask-mark" href="#i-help" x="${x + W / 2 - Math.min(72, partName(real, id).length * 4.5 + 13)}" y="${top + 8}" width="16" height="16"/>` : ''}${isOpen ? `<use class="ask-mark" href="#i-help" x="${x + W / 2 - 42}" y="${top + 27.5}" width="15" height="15"/>` : ''}<text class="word" x="${x + W / 2 + (isOpen ? 9 : 0)}" y="${top + 39}" text-anchor="middle"${fit(wordOf(id, stand), W - 12)}>${wordOf(id, stand)}</text>${mark(id, x, top)}</g>`
  }
  const home = standOf(scan, real.get('hosting'))
  const house = `<g class="${classes('hosting', home)} house" data-part="hosting" tabindex="0" role="button" aria-label="${esc(partName(real, 'hosting'))}, ${standWord(scan, home, real.get('hosting'))}">
    <rect x="${L}" y="${TOP}" width="${right - L}" height="${bottom - TOP}" rx="22"/><use class="place-mark" href="#i-${home === 'own' ? 'laptop' : 'cloud'}" x="${L + 18}" y="${TOP + 12}" width="20" height="20"/><text x="${L + 46}" y="${TOP + 27}">${esc(partName(real, 'hosting'))}</text><text class="word" x="${L + 46 + partName(real, 'hosting').length * 8 + 10}" y="${TOP + 27}">${wordOf('hosting', home)}</text>${mark('hosting', L, TOP)}</g>`
  const drawn = [...(isBare ? [] : ['you']), ...shown.filter(id => id !== 'hosting')]
  const tip = kind => `<marker id="tip-${kind}" class="${kind}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker>`
  let wide = Math.max(right + 4, on('server') && on('safety') ? 960 : 510, on('quality') ? U + W + 4 : 0)
  // New parts stand in one row under everything, each as near as it can be to the part that would use it.
  const NW = 184, ROW = height + 44
  const middleOf = id => (id === 'hosting' ? null : at[id]?.[0] + W / 2)
  let edge = 210
  const news = (plan?.added ?? []).map((one, nr) => ({ ...one, id: `new-${nr}` })).sort((a, b) => (middleOf(a.from) || 0) - (middleOf(b.from) || 0)).map((one, index) => {
    const x = Math.max(edge, (middleOf(one.from) || 0) - NW / 2)
    edge = x + NW + 20
    return { ...one, x, index }
  })
  // One or two new components stand beside a small project; more of them, or a wide one, go in a row below.
  const isBeside = isBare && news.length > 0 && news.length < 3 && right < 800
  if (isBare && !isBeside) wide = Math.max(right + 4, 510)
  if (isBeside) wide = right + 86 + NW + 4
  else if (news.length) wide = Math.max(wide, edge - 16)
  const tall = news.length && !isBeside ? ROW + H + 20 : height
  const toNew = one => {
    const to = one.x + NW / 2
    if (one.from === 'hosting') return `M${to} ${bottom}V${ROW - 2}`
    if (!at[one.from]) return ''
    const [x, top] = at[one.from]
    const start = x + W / 2
    const isBlocked = Object.entries(at).some(([id, [left, y]]) => id !== one.from && y > top && start > left - 6 && start < left + W + 6)
    const bus = ROW - 14 - one.index * 6
    if (!isBlocked) return Math.abs(start - to) < 2 ? `M${to} ${top + H}V${ROW - 2}` : `M${start} ${top + H}V${bus}H${to}V${ROW - 2}`
    return `M${x + W} ${top + H - 12}H${x + W + 12}V${bus}H${to}V${ROW - 2}`
  }
  const places = [...new Set(news.map(one => one.place).filter(Boolean))]
  const isMac = /mac|laptop|computer/i.test(places[0] ?? '')
  const below = news.map(one => `<g class="part new${open === one.id ? ' picked' : ''}" data-part="${one.id}" tabindex="0" role="button" aria-label="${esc(one.name)}, new"><rect x="${one.x}" y="${ROW}" width="${NW}" height="${H}" rx="14"/><text x="${one.x + NW / 2}" y="${ROW + 21}" text-anchor="middle"${one.name.length * 8 > NW - 16 ? ` textLength="${NW - 16}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(one.name)}</text><text class="word" x="${one.x + NW / 2}" y="${ROW + 39}" text-anchor="middle"${fit(one.note, NW - 12)}>${esc(one.note)}</text></g>`).join('')
    + (news.length ? `<g class="part place">${places.length === 1 ? `<use class="place-mark" href="#i-${isMac ? 'laptop' : 'cloud'}" x="20" y="${ROW + 7}" width="20" height="20"/><text x="48" y="${ROW + 21}">${esc(places[0])}</text>` : ''}<text class="word" x="${places.length === 1 ? 48 : 20}"y="${ROW + (places.length === 1 ? 39 : 30)}">Proposed</text></g>` : '')
  const isAlone = news.length === 1
  const beside = news.map((one, index) => {
    const [x, h] = [right + 86, isAlone ? 86 : 54]
    const y0 = (TOP + bottom) / 2 + (isAlone ? -h / 2 : index * (h + 10) - h - 5)
    const [c, m] = [x + NW / 2, y0 + h / 2]
    const base = isAlone ? y0 + 34 : y0 + 2
    return {
      box: `<g class="part new${open === one.id ? ' picked' : ''}" data-part="${one.id}" tabindex="0" role="button" aria-label="${esc(one.name)}, new"><rect x="${x}" y="${y0}" width="${NW}" height="${h}" rx="14"/>${isAlone ? `<use class="new-mark" href="#i-${/mac|laptop|computer|device/i.test(one.place) ? 'laptop' : 'cloud'}" x="${c - 13}" y="${y0 + 9}" width="26" height="26"/>` : ''}<text x="${c}" y="${base + 20}" text-anchor="middle"${one.name.length * 8 > NW - 16 ? ` textLength="${NW - 16}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(one.name)}</text><text class="word" x="${c}" y="${base + 38}" text-anchor="middle"${fit(one.note, NW - 12)}>${esc(one.note)}</text></g>`,
      way: `<path class="way new" d="M${right} ${m}H${x - 2}" marker-end="url(#tip-new)"/>${one.verb ? `<text class="says new" x="${right + 42}" y="${m - 9}" text-anchor="middle">${esc(one.verb)}</text>` : ''}`,
    }
  })
  const newWays = isBeside ? beside.map(one => one.way).join('') : news.map(toNew).filter(Boolean).map(d => `<path class="way new" d="${d}" marker-end="url(#tip-new)"/>`).join('')
  const from = L - 20 ? 0 : isWhole ? 10 : 18
  const map = `<div class="map${isWhole ? ' whole' : ''}"><svg viewBox="${from} 0 ${wide - from} ${tall}" style="max-width:${Math.max(wide * 1.09, Math.min(1040, wide * 1.45))}px;min-width:${Math.min(wide, 820)}px" role="group" aria-label="The parts of ${esc(scan.project)} and how they connect"><defs>${tip('way')}${tip('lit')}${tip('new')}</defs>${house}${ways}${newWays}${drawn.map(node).join('')}${isBeside ? beside.map(one => one.box).join('') : below}</svg></div>`
  return { map, full }
}

// Preview a change: she types a wish, a chat reads the code and estimates what it would touch. Until then nothing is marked on the map.
const WISH_MAX = 300
// An open chat puts the wish on the page at once. One that has not after this long is from before this was added, or gone.
const TAKEN_MS = 12_000
const viewKey = () => `structure-view:${scope}`
const preview = {
  typed: null, note: '', copy: '', isEditing: false, asked: null,
  isOn: () => sessionStorage.getItem(viewKey()) === 'preview',
}
function setView(name) {
  sessionStorage.setItem(viewKey(), name)
  part = null
  if (lastState) draw(lastState)
}
// The estimate on show: only one a chat really gave, never while a different wish is waiting.
const planned = state => {
  const kept = state.preview
  return kept && !isWaitingWish(state) && (kept.status === 'ready' || kept.changed.length + kept.added.length > 0) ? kept : { changed: [], added: [], unknown: [] }
}
const isWaitingWish = state => preview.asked?.project === state.scan.project && !((state.preview?.at ?? 0) >= preview.asked.at)
// What to paste when no chat is there to ask: the same request, in words.
const wishCopy = (scan, wish) => `In ${scan.path}: I want to see what a change would affect before anybody builds it. The change: ${JSON.stringify(wish)}. Read the code, then call mcp__vibe-team__impact with project "${scan.project}" and that wish. Change no file.`

// The change as a title once a chat has read it; before that, and while she edits, the box to type in.
function proposalHead(state) {
  const kept = state.preview
  if (preview.isEditing || isWaitingWish(state) || kept?.status !== 'ready') return wishBox(state)
  return `<div class="idea"><h3>${esc(kept.title || kept.wish)}</h3><button class="link go" data-wish-edit>${icon('edit')}Edit</button></div>
    <p class="soft your-words">${esc(state.scan.project)}<i></i>Preview only<i></i>No changes made<i></i>Nothing was run</p>${kept.summary ? `<p class="gist">${esc(kept.summary)}</p>` : ''}`
}

function wishBox(state) {
  const { scan } = state
  const kept = state.preview
  const isAsked = isWaitingWish(state)
  const wish = isAsked ? preview.asked.wish : kept?.wish
  const isOpen = preview.isEditing || !wish
  const box = isOpen
    ? `<form class="wish" data-wish-form>${icon('star')}<textarea data-wish rows="1" maxlength="${WISH_MAX}" aria-label="The change you want" placeholder="What do you want to change? For example: I want to use it on another device">${esc(preview.typed ?? wish ?? '')}</textarea><button class="btn main" type="submit">Preview impact</button></form>`
    : `<div class="wish">${icon('star')}<p>${esc(wish)}</p><button class="link go" data-wish-edit>Edit</button></div>`
  const paste = requestText('preview', preview.copy)
  const note = preview.note || (isOpen ? whoReads('You can still describe the change, and you get text to paste into a new chat.') : '')
  // Changes the scan already has a simulation for: real gaps of this project, not made-up examples.
  const ideas = isOpen && !paste ? scan.structure.parts.flatMap(one => (one.scenes ?? []).flatMap((scene, index) => (scene.change ? [{ ...scene.change, key: `scene-${one.id}:${index}` }] : []))).slice(0, 4) : []
  const back = preview.isEditing && kept?.status === 'ready' ? '<button class="link go" data-wish-cancel>Back to the last preview</button>' : ''
  return `${box}${note ? `<p class="soft wish-note">${esc(note)}</p>` : ''}${paste}${ideas.length || back ? `<div class="ideas">${back}${ideas.map(one => `<button class="link go" data-wish-now="${esc(one.wish)}" data-from-scene="${esc(one.key)}">${esc(one.wish.replace(/\.$/, ''))}</button>`).join('')}</div>` : ''}`
}

// Trying a change out: the moment she looks at, the option she picked, and what she would want in each moment. Kept while the tab is open.
const trialKey = kept => `trial:${kept.id}`
const trialOf = kept => ({ at: 0, option: 0, wants: {}, ...JSON.parse(sessionStorage.getItem(trialKey(kept)) ?? '{}') })
const isLike = (kept, wants, option) => Object.entries(wants).every(([at, answer]) => kept.scenarios[at]?.want?.answers?.[answer]?.fits.includes(option))
function setTrial(kept, news) {
  const trial = { ...trialOf(kept), ...news }
  // Her answers point to an option: the one she has when it fits, or the first that does.
  if (news.wants && kept.question && !isLike(kept, trial.wants, trial.option)) {
    const fits = kept.question.options.findIndex((_, option) => isLike(kept, trial.wants, option))
    if (fits >= 0) trial.option = fits
  }
  sessionStorage.setItem(trialKey(kept), JSON.stringify(trial))
}

const KIND_OF = { new: 'New', changed: 'Changes', removed: 'Removed', unknown: 'Unknown' }
const pic = name => icon(name === 'note' ? 'info' : name)
// A change she can try before anybody builds it: a real moment, today and with the change, and beside it the one decision that shapes it.
function effectBlock(state, real, map) {
  const { scan } = state
  const kept = state.preview
  const again = '<button class="link go" data-wish-again>Ask again</button>'
  const line = (words, end = '') => `<p class="wait-line" role="status">${words} ${end}</p>`
  if (isWaitingWish(state)) return Date.now() - preview.asked.at > TAKEN_MS ? line('The open chat did not take this up. It may have been opened before previews were added. Open a new chat, say “vibe coding, open the panel”, and ask again.', again) : line('Sent. Claude reads the code first, so this can take a minute.')
  // While she types another change, the last answer would look like the answer to it.
  if (!kept || preview.isEditing) return ''
  if (kept.status === 'failed') return line(`No preview yet. ${esc(kept.why)}`, again)
  if (kept.status === 'asked') return kept.by !== 'page' && hasChat === false ? line('The chat that was reading the code is closed.', again)
    : line(`Claude is reading the code to find real situations in your product. This usually takes one to three minutes. Asked at ${clock(kept.at)}.`, kept.by === 'page' ? '' : again)
  const trial = trialOf(kept)
  const isOld = kept.sha && scan.live?.sha && kept.sha !== scan.live.sha
  const needs = kept.needs ?? []
  const notes = [isOld && 'The project has changed since this preview. Ask again before you decide.', kept.unsure].filter(Boolean)
  return `${notes.map(one => `<p class="caution">${icon('warn')}<span>${esc(one)}</span></p>`).join('')}
    <div class="trial">${momentBlock(kept, trial)}${adviceBlock(scan, kept, trial)}</div>
    ${flowBlock(kept)}
    ${needs.length ? `<section class="weigh"><h3>Things to consider</h3>${restsOn('estimate')}<ul>${needs.map(one => `<li><b>${esc(one.name)}</b><span>${esc(one.why)}</span></li>`).join('')}</ul></section>` : ''}
    ${sourcesBlock(state, real, map, again)}`
}

// What a sentence of a preview rests on. Nothing was run, so one that says how the product behaves, such as "Save still works", is never a fact here.
const CLAIMS = /\b(?:works|working|still|unaffected|unchanged|untouched|intact|safe)\b|\b(?:will|would|should|can|to|not|does|do)(?:n['’]t)?\s+work\b|\b(?:not|never|isn['’]t|aren['’]t|won['’]t be)\s+(?:be\s+)?(?:affected|broken|touched)\b|\b(?:does|do|will|would)(?:\s+not|n['’]t)\s+(?:break|affect|change)\b|\b(?:stays?|remains?|keeps?)\s+(?:the same|as (?:it is|before)|working)\b|\b(?:as before|nothing else changes)\b/i
const restsOn = (kind, where = '') => `<small class="rests ${kind}">${kind === 'seen' ? `Seen in the code · ${esc(where)}` : kind === 'unverified' ? 'Not verified' : 'Estimated impact'}</small>`
function statement(title, text, where, extra = '') {
  const kind = where === undefined ? 'estimate' : where ? 'seen' : 'unverified'
  const isClaim = CLAIMS.test(title)
  const said = String(text ?? '').match(/[^.!?。！？]+(?:[.!?。！？]+(?=\s|$)|[.!?。！？](?=\S)|$)/g)?.reduce((all, piece) => {
    // "route.ts" and "$1.50" hold a dot that ends no sentence.
    if (all.length && !/^\s/.test(piece)) all[all.length - 1] += piece
    else all.push(piece)
    return all
  }, []) ?? []
  const is = piece => isClaim || CLAIMS.test(piece)
  const [plainly, claimed] = [said.filter(piece => !is(piece)), said.filter(is)].map(all => all.join('').trim())
  const line = words => (words ? `<span>${esc(words)}</span>` : '')
  const head = title ? `<b>${esc(title)}</b>${extra}` : ''
  if (isClaim || kind === 'unverified') return `${head}${line(isClaim ? claimed : String(text ?? ''))}${restsOn('unverified')}`
  return `${title || plainly ? `${head}${line(plainly)}${restsOn(kind, where)}` : ''}${claimed ? `${line(claimed)}${restsOn('unverified')}` : ''}`
}

function momentBlock(kept, trial) {
  const moments = kept.scenarios ?? []
  if (!moments.length) return ''
  const at = moments[trial.at] ? trial.at : 0
  const one = moments[at]
  const result = one.results[trial.option] ?? one.results[0]
  const wanted = trial.wants[at]
  const chips = moments.map((other, index) => `<button data-moment="${index}" aria-pressed="${index === at}">${esc(other.name)}</button>`).join('')
  const want = !one.want?.answers ? '' : `<div class="want" role="group" aria-label="${esc(one.want.ask)}"><b>${esc(one.want.ask)}</b><div>${one.want.answers.map((answer, index) => `<button class="btn small" data-want="${index}" aria-pressed="${wanted === index}">${esc(answer.text)}</button>`).join('')}</div></div>`
  return `<section class="part-card moment" id="part-card"><div class="ex-head"><h4>Try a scenario</h4><span class="tag">Simulation</span></div>
    <div class="moments" role="group" aria-label="Scenarios">${chips}</div><p class="story">${esc(one.story)}</p>
    <div class="sides" aria-live="polite"><div><h5>Today</h5><div class="side">${pic(one.today.icon)}<p>${statement(one.today.title, one.today.text, one.where ?? '')}</p></div></div>
      <div class="after"><h5>${esc(kept.after || 'With this change')}</h5><div class="side${result.acts ? ' acts' : ''}">${pic(result.icon)}<p>${statement(result.title, result.text, undefined, result.acts && result.icon === 'bell' ? '<i>Just now</i>' : '')}</p></div></div></div>
    ${one.note ? `<p class="stays">${icon('info')}<span>${statement('', one.note)}</span></p>` : ''}${want}</section>`
}

// The main agent's question about a preview. Picking an option changes the scenario beside it at once, and goes along when a plan is asked for.
function adviceBlock(scan, kept, trial) {
  const { question } = kept
  const goes = `preview-${kept.id}:go`
  const isSent = sent.has(goes)
  // A plan needs a chat: said before she presses, not after.
  const isAlone = hasChat === false
  const option = question?.options[trial.option] ?? question?.options[0]
  const count = Object.keys(trial.wants).length
  const fits = !question || !count ? '' : isLike(kept, trial.wants, trial.option) ? `Matches your ${count === 1 ? 'answer' : `${count} answers`} in the scenarios.` : kept.question.options.some((_, index) => isLike(kept, trial.wants, index)) ? 'Does not match your answers in the scenarios.' : 'No option matches all your answers. Pick the closest one.'
  const request = `In ${scan.path}: draft a plan for this change, ${JSON.stringify(kept.wish)}.${question ? ` "${question.text}" ${option}.` : ''} I tried it in a preview${kept.summary ? `: ${kept.summary}` : '.'} Say back what you would do and in which components. Start when I say yes.`
  return `<aside class="advice-side tip-body"><h4>${icon('star')}${roleName.coordinator}</h4>
    ${question ? `<h5 id="ask-${esc(kept.id)}">${esc(question.text)}</h5><p class="says">${esc(question.advice)}${question.source ? `<span class="soft source">${esc(question.source)}</span>` : ''}</p>
      <div class="options" role="radiogroup" aria-labelledby="ask-${esc(kept.id)}">${question.options.map((name, index) => `<label><input type="radio" name="option" value="${index}" data-option="${index}"${index === trial.option ? ' checked' : ''}><span>${esc(name)}</span></label>`).join('')}</div>${fits ? `<p class="soft fits" role="status">${fits}</p>` : ''}`
    : '<h5>Is this what you want?</h5><p class="says">This change leaves nothing to choose first. If the scenarios look right, a plan is the next step.</p>'}
    <button class="btn main"${off(isSent)} data-act="do" data-post="${esc(goes)}"${question ? ` data-choice="${trial.option}"` : ''} data-copy="${esc(request)}">${isAlone ? 'Copy the plan request' : `Draft a plan${icon('arrow')}`}</button>
    <p class="soft">${isAlone ? 'No chat is open. Paste the request into a new one. You’ll review the plan before work starts.' : 'You’ll review the plan before work starts.'}</p>${hint(goes)}</aside>`
}

// Only the few steps this change touches, in the order they happen.
function flowBlock(kept) {
  const steps = kept.flow ?? []
  if (!steps.length) return ''
  return `<section class="flow"><h3>What would change</h3>${restsOn('estimate')}<ol>${steps.map(one => `<li class="${one.kind}">${pic(one.icon)}<b>${esc(one.name)}</b>${one.kind === 'same' ? '' : `<span class="tag ${one.kind}">${KIND_OF[one.kind] ?? ''}</span>`}</li>`).join(`<li class="to" aria-hidden="true">${icon('arrow')}</li>`)}</ol></section>`
}

// What can wait, and one click further what the preview rests on.
function sourcesBlock(state, real, map, again) {
  const { scan, preview: kept } = state
  const { changed, added } = planned(state)
  // A chat's estimate names components of the map only; the page's own names what is really touched.
  const rows = kept.affected ?? [...changed.map(one => ({ name: partName(real, one.part), part: one.part, kind: one.isGone ? 'removed' : 'changed', what: one.why, where: one.where })),
    ...added.map(one => ({ name: one.name, part: '', kind: 'new', what: `${one.why}${one.place ? ` Where it would run: ${one.place}.` : ''}`, where: '' })),
    ...(kept.unknown ?? []).filter(one => !changed.some(other => other.part === one.part)).map(one => ({ name: partName(real, one.part), part: one.part, kind: 'unknown', what: one.why, where: '' }))]
  const row = one => `<li>${icon(one.part && real.has(one.part) ? markOf(scan, one.part, standOf(scan, real.get(one.part))) : 'layers')}<div><b>${esc(one.name)}</b><span class="tag ${one.kind}">${KIND_OF[one.kind] ?? ''}</span><span class="why">${statement('', one.what)}</span>${one.where ? `<span class="soft basis">Based on ${esc(one.where)}</span>` : ''}</div></li>`
  const files = [...new Set((kept.scenarios ?? []).map(one => one.where).filter(Boolean))]
  const basis = [files.length && `The scenarios are based on ${joined(files)}.`, kept.assumes, 'Nothing was run.'].filter(Boolean).join(' ')
  const still = kept.undecided ?? []
  return `<div class="ends">${still.length ? `<p class="still"><b>Still to decide</b>${still.map(one => `<span>${esc(one)}</span>`).join('')}</p>` : ''}
    <details class="sources" ${keep('preview-sources')}><summary>Technical details and sources${chev}</summary>
      ${rows.length ? `<ul class="touched">${rows.map(row).join('')}</ul>` : ''}<p class="soft basis">${esc(basis)}</p>
      ${changed.length + added.length ? `${map}<div class="scale"><span><i class="changed"></i>Changes</span><span><i class="new"></i>New</span></div>` : ''}
      <p class="soft your-words">You asked: ${esc(kept.wish)}${again}</p></details></div>`
}

// Neither this page nor a chat could take it. What she reads is what happened and what to do; the request is written for Claude, so it stays folded.
const notStarted = (what, isCopied) => `${what} Claude could not start from this page, and no chat is connected. ${isCopied ? 'The request is copied: paste it into a Claude chat.' : 'Copy the request and paste it into a Claude chat.'}`
const requestText = (id, copy) => !copy ? '' : `<div class="request-text"><button class="link go" data-copy-text="${esc(copy)}">Copy request</button><details ${keep(`request-${id}`)}><summary class="link">View request${chev}</summary><p class="paste">${esc(copy)}</p></details></div>`
// Her words go to the chat. Without one, she gets the same request to paste.
async function askWish(typed, from = '') {
  const wish = String(typed ?? '').replace(/\s+/g, ' ').trim()
  if (!lastState || switcher.pending || sending) return
  const { scan } = lastState
  document.activeElement?.blur?.()
  preview.copy = ''
  if (wish.length < 2 || wish.length > WISH_MAX) {
    preview.note = wish.length < 2 ? 'Write in a few words what you want to change.' : `That is too long: ${WISH_MAX} letters at most.`
    preview.typed = typed
    return draw(lastState)
  }
  const at = Date.now()
  sending += 1
  document.querySelector('[data-wish-form] button')?.classList.add('sending')
  let answer = null
  try {
    answer = await (await fetch('act', { method: 'POST', body: JSON.stringify({ kind: 'preview', text: wish, shown: scan.project, ...(from ? { postId: from } : {}) }), signal: AbortSignal.timeout(9000) })).json()
  } catch {
    // Said below as "not sent".
  }
  sending -= 1
  if (answer?.ok === true) {
    // The page's server has it already: what it wrote says so.
    preview.asked = answer.by === 'page' ? null : { wish, at, project: scan.project }
    if (answer.by === 'page') await loadReadings()
    preview.note = ''
    preview.typed = null
    preview.isEditing = false
    setTimeout(() => lastState && !isHeld() && draw(lastState), TAKEN_MS + 500)
  } else {
    preview.copy = WAKE + wishCopy(scan, wish)
    const say = isCopied => notStarted('No preview was made.', isCopied)
    Object.assign(preview, { note: say(false), typed: wish, isEditing: true })
    // The words are on the page first: a browser can take long to answer about the clipboard, or never do.
    const copy = preview.copy
    if (lastState?.scan.project === scan.project) draw(lastState)
    if (!(await copyText(copy)) || preview.copy !== copy) return
    preview.note = say(true)
  }
  if (lastState?.scan.project === scan.project) draw(lastState)
}
// Her question goes to the chat; without one, she gets the words to paste.
async function askExplore(id, typed) {
  const ask = String(typed ?? '').replace(/\s+/g, ' ').trim()
  if (!lastState || switcher.pending || sending) return
  const { scan } = lastState
  document.activeElement?.blur?.()
  Object.assign(explore, { copy: '', note: '', typed: ask })
  if (ask.length < 2 || ask.length > WISH_MAX) {
    explore.note = ask.length < 2 ? 'Write a short question first.' : `That is too long: ${WISH_MAX} letters at most.`
    return draw(lastState)
  }
  const at = Date.now()
  sending += 1
  let answer = null
  try {
    answer = await (await fetch('act', { method: 'POST', body: JSON.stringify({ kind: 'explore', postId: `ask-${id}`, text: ask, shown: scan.project }), signal: AbortSignal.timeout(9000) })).json()
  } catch {
    // Said below as "not sent".
  }
  sending -= 1
  if (answer?.ok === true) {
    if (answer.by === 'page') await loadReadings()
    Object.assign(explore, { asked: answer.by === 'page' ? null : { part: id, ask, at, project: scan.project }, typed: null, isAsking: false, scene: null })
    setTimeout(() => lastState && !isHeld() && draw(lastState), TAKEN_MS + 500)
  } else {
    explore.copy = WAKE + exploreCopy(scan, scan.structure.parts.find(one => one.id === id)?.name ?? id, ask)
    const say = isCopied => notStarted('The question was not answered.', isCopied)
    Object.assign(explore, { isAsking: true, note: say(false) })
    // On the page first, as above.
    const copy = explore.copy
    if (lastState?.scan.project === scan.project) draw(lastState)
    if (!(await copyText(copy)) || explore.copy !== copy) return
    explore.note = say(true)
  }
  if (lastState?.scan.project === scan.project) draw(lastState)
}
document.addEventListener('submit', event => {
  if (event.target.matches('[data-ask-form]')) {
    event.preventDefault()
    return void askExplore(event.target.dataset.askForm, event.target.querySelector('[data-ask]').value)
  }
  if (!event.target.matches('[data-wish-form]')) return
  event.preventDefault()
  void askWish(event.target.querySelector('[data-wish]').value)
})
document.addEventListener('input', event => {
  if (event.target.matches?.('[data-wish]')) preview.typed = event.target.value
  if (event.target.matches?.('[data-ask]')) explore.typed = event.target.value
})
document.addEventListener('change', event => {
  if (!event.target.matches?.('[data-option]') || !lastState?.preview) return
  setTrial(lastState.preview, { option: Number(event.target.value) })
  draw(lastState)
  document.querySelector('[data-option]:checked')?.focus({ preventScroll: true })
})
// Enter sends, but not the Enter that picks a word while writing Chinese.
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229 || !event.target.matches?.('[data-wish], [data-ask]')) return
  event.preventDefault()
  event.target.form.requestSubmit()
})
// The page waited while she was typing: it catches up now.
document.addEventListener('focusout', event => { if (event.target.matches?.('[data-wish], [data-ask]')) lastUpdate = 0 })
// The buttons of Structure that only change what is shown. True when the click was one of them.
function clickExplore(target) {
  const redraw = (to = '') => {
    if (lastState) draw(lastState)
    if (to) document.querySelector(to)?.focus({ preventScroll: true })
    return true
  }
  const cond = target.closest('[data-cond]')
  if (cond) {
    const [index, at] = cond.dataset.cond.split(':').map(Number)
    const held = [...(explore.picks.get(cond.dataset.question) ?? [])]
    for (let i = 0; i < index; i++) held[i] ??= 0
    held[index] = at
    explore.picks.set(cond.dataset.question, held)
    return redraw(`[data-cond="${cond.dataset.cond}"]`)
  }
  if (target.closest('[data-explore-open]')) {
    explore.isOpen = true
    redraw('[data-explore-close]')
    document.getElementById('part-card')?.scrollIntoView({ block: 'nearest', behavior: isCalm.matches ? 'instant' : 'smooth' })
    return true
  }
  if (target.closest('[data-explore-close]')) { explore.isOpen = false; return redraw('[data-explore-open]') }
  const scene = target.closest('[data-scene]')
  if (scene) { Object.assign(explore, { scene: scene.dataset.scene, isAsking: false }); return redraw() }
  if (target.closest('[data-ask-open]')) { explore.isAsking = true; return redraw('[data-ask]') }
  const idea = target.closest('[data-ask-idea]')
  if (idea) { void askExplore(idea.closest('.explore').dataset.about, idea.dataset.askIdea); return true }
  // The same change is not asked for twice: what a chat already said about it is still there.
  const wish = target.closest('[data-wish-now]')
  if (wish) {
    const { wishNow, fromScene } = wish.dataset
    const isThere = lastState?.preview?.wish === wishNow && lastState.preview.status === 'ready' && !isWaitingWish(lastState)
    Object.assign(preview, { typed: null, note: '', copy: '', isEditing: false })
    smooth(() => {
      setView('preview')
      document.querySelector('.structure')?.scrollIntoView({ block: 'start', behavior: 'instant' })
      if (!isThere) void askWish(wishNow, fromScene)
    })
    return true
  }
  const version = target.closest('[data-version]')
  if (version) {
    // The version on show is the default, so going back to it forgets the choice.
    if (version.dataset.version === lastState?.scan.mapVersion?.name) sessionStorage.removeItem(versionKey())
    else sessionStorage.setItem(versionKey(), version.dataset.version)
    part = null
    return redraw('[data-version]')
  }
  const narrow = target.closest('[data-map-focus]')
  if (narrow) { localStorage.setItem('map-focus', narrow.dataset.mapFocus); return redraw('[data-map-focus]') }
  const gap = target.closest('[data-gap]')
  if (gap) { openGap = gap.getAttribute('aria-expanded') === 'true' ? null : gap.dataset.gap; return redraw(`.rk-name[data-gap="${gap.dataset.gap}"]`) }
  // From a risk to its component: marked on the map, which is brought into view.
  const show = target.closest('[data-show-part]')
  if (show) {
    part = show.dataset.showPart
    redraw()
    document.querySelector('.map-head')?.scrollIntoView({ block: 'center', behavior: isCalm.matches ? 'instant' : 'smooth' })
    return true
  }
  return false
}

function clickPreview(target) {
  const view = target.closest('[data-view]')
  if (view) { smooth(() => setView(view.dataset.view)); return true }
  const kept = lastState?.preview
  const moment = target.closest('[data-moment]')
  const want = target.closest('[data-want]')
  if (kept && (moment || want)) {
    const trial = trialOf(kept)
    const answer = Number(want?.dataset.want)
    // Pressed again, an answer is taken back.
    const { [trial.at]: was, ...others } = trial.wants
    setTrial(kept, moment ? { at: Number(moment.dataset.moment) } : { wants: was === answer ? others : { ...others, [trial.at]: answer } })
    draw(lastState)
    document.querySelector(moment ? `[data-moment="${moment.dataset.moment}"]` : `[data-want="${want.dataset.want}"]`)?.focus({ preventScroll: true })
    return true
  }
  const wanted = target.closest('[data-wish-for]')
  const isEdit = target.closest('[data-wish-edit]')
  if (wanted || isEdit) {
    // Filled in and not sent: she reads it, changes it, and sends it herself.
    Object.assign(preview, { typed: wanted ? wanted.dataset.wishFor : null, note: '', copy: '', isEditing: true })
    setView('preview')
    const box = document.querySelector('[data-wish]')
    box?.focus({ preventScroll: true })
    box?.setSelectionRange(box.value.length, box.value.length)
    if (wanted) document.querySelector('.structure')?.scrollIntoView({ block: 'start', behavior: isCalm.matches ? 'instant' : 'smooth' })
    return true
  }
  if (target.closest('[data-wish-cancel]')) {
    Object.assign(preview, { typed: null, note: '', copy: '', isEditing: false })
    if (lastState) draw(lastState)
    return true
  }
  if (target.closest('[data-wish-again]')) {
    void askWish(isWaitingWish(lastState) ? preview.asked.wish : lastState?.preview?.wish)
    return true
  }
  return false
}

function pickPart(id) {
  if (id !== part) Object.assign(explore, { isAsking: false, typed: null, note: '', copy: '', scene: null })
  explore.isOpen = true
  part = id
  if (lastState) draw(lastState)
  document.querySelector(`[data-part="${id}"]`)?.focus({ preventScroll: true })
  document.getElementById('part-card')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

// The Tests page: does it work, where could it break, what was not tried yet. Findings first, the most serious on top.
const CAST = [
  { name: 'Maya', persona: 'A rushed recruiter on a phone, with 30 seconds', method: 'Reads only the first screen, taps the single most obvious thing, and leaves.' },
  { name: 'Sam', persona: 'Chaotic and impatient', method: 'Taps everything, twice, while it is still loading. Goes back, reloads, types unexpected input.' },
  { name: 'Lin', persona: 'A careful reader', method: 'Opens every link and menu, reads every sentence, notices what contradicts itself.' },
  { name: 'Omar', persona: 'A slow network and a small old phone', method: 'Does not wait: acts the moment anything appears, and gives up after a few seconds.' },
  { name: 'Ivy', persona: 'Keyboard only, with a screen reader', method: 'Never uses a pointer. Notes what cannot be reached, named or left again.' },
]
const testerFace = (name, index, isOn) => {
  const known = CAST.findIndex(one => one.name === name)
  return `<span class="face f-${((known < 0 ? index : known) % 5) + 1}${isOn ? ' is-on' : ''}" aria-hidden="true">${esc(name.trim().charAt(0).toUpperCase())}</span>`
}

// How bad it is for one person who meets it. A report from before the levels says only what it said: its severity, never a level made up for it.
const LEVELS = { blocker: [0, 'Blocker', 'bad'], major: [2, 'Major', 'needs'], minor: [4, 'Minor', ''], suggestion: [6, 'Suggestion', ''] }
const SEVERITIES = { high: [1, 'High severity', 'bad'], medium: [3, 'Medium severity', ''], low: [5, 'Low severity', ''] }
const levelOfFinding = one => LEVELS[one.impact] ?? SEVERITIES[one.severity] ?? [7, 'No level recorded', '']
const isSetAside = one => one.status === 'later' || one.status === 'dismissed'
const isFixed = one => one.status === 'fixed' || one.status === 'verified'
const isOpenFinding = one => !isFixed(one) && !isSetAside(one)
const cameThrough = list => list.filter(one => one.status !== 'could-not-test')
// Only testers of the run count; "Trial run" met something too, but was not one of the five.
const metBy = (one, testers) => (one.testers ?? []).filter(name => testers.some(who => who.name === name))
function seenBy(one, testers) {
  if (one.source === 'requirements') return 'Found in Verification'
  const names = one.testers ?? []
  const known = one.of ? names : metBy(one, testers)
  const total = one.of ?? cameThrough(testers).length
  if (known.length && total >= known.length) return `${known.length} of ${total} AI tester${total === 1 ? '' : 's'}`
  if (names.length) return `Reported by ${names.join(', ')}`
  return one.seen > 1 ? `Observed ${one.seen} times` : ''
}
// The level decides. How many met it only orders findings of the same level.
const byImpact = (list, testers) => list
  .map((one, index) => [one, levelOfFinding(one)[0], (metBy(one, testers).length || (one.testers ?? []).length), index])
  .sort((a, b) => a[1] - b[1] || b[2] - a[2] || a[3] - b[3])
  .map(([one]) => one)

// The runs a report holds. In one from before the kinds, a run in which every tester only asked the AI walked no page.
const kindOfTester = (run, tester) => tester.kind ?? (tester.name === 'Noor' || (run.traces?.length && run.testers.every(one => run.traces.some(trace => trace.tester === one.name))) ? 'ai' : 'browser')
const testersOf = (run, kind) => (run?.testers ?? []).filter(one => kindOfTester(run, one) === kind)
const lastRun = (run, kind) => run?.runs?.find(one => one.kind === kind) ?? (!run?.runs && testersOf(run, kind).length ? { kind, target: run.target, did: '', at: run.ranAt, prs: {} } : null)
const isTesting = (run, kind) => testersOf(run, kind).some(one => one.status === 'running' || one.status === 'waiting')
// A moment is the day it was here, not in London; a plain date stays what it says.
const localDate = at => {
  const text = String(at ?? '')
  const moment = /T\d/.test(text) ? new Date(text) : null
  return moment && !Number.isNaN(moment.getTime()) ? [moment.getFullYear(), moment.getMonth() + 1, moment.getDate()].map(part => String(part).padStart(2, '0')).join('-') : text.slice(0, 10)
}
const dayOf = at => (at ? day(localDate(at)) : '')

// What she looks at: which findings, and whether all of them. The first one is open until she closes it.
const findings = { view: 'open', isAll: false, leadFor: null }
const FEW_FINDINGS = 6

// One press on this page. Sent, it rests until the finding or the run has moved on.
function testButton(act, id, label, copy, look) {
  const isSent = isPending(id)
  return `<button class="${look}"${off(isSent)} data-act="${act}" data-post="${esc(id)}" data-copy="${esc(copy)}">${isSent ? 'Sent' : esc(label)}</button>`
}
// `ids`: the presses this place is about. The last one with a result shows it.
const pressNote = (isSent, ids = []) => {
  const last = ids.map(requestOf).filter(Boolean).sort((one, other) => other.at - one.at)[0]
  return last ? `${progress(last.from)}<div class="copied" role="status"></div>` : `<div class="copied${isSent ? ' on still' : ''}" role="status">${isSent ? SENT : ''}</div>`
}
// When the answer to a request of this kind last came in.
const latest = stamps => stamps.filter(Boolean).sort().at(-1)
function answered(run, kind) {
  if (kind === 'fixes') return latest((run?.failures ?? []).map(one => one.retest?.at))
  if (kind === 'checks') return latest((run?.failures ?? []).map(one => one.proposal?.at))
  if (kind === 'causes') return run?.analyzedAt
  if (kind === 'extract' || kind === 'agreed') return latest((run?.criteria ?? []).filter(one => !one.isHers || one.result !== 'not-tested').map(one => one.at))
  // A review and pictures show in the scan, not in the report: asking again is possible after a while.
  if (kind === 'review' || kind === 'shots') return new Date(Date.now() - 10 * 60_000).toISOString()
  return lastRun(run, kind === 'again' ? 'browser' : kind)?.at
}
function settleTests(run) {
  for (const [id, at] of [...sent]) {
    const [act, name] = String(id).split(/:(.*)/)
    const one = (run?.failures ?? []).find(finding => finding.id === name)
    const isNewer = stamp => stamp && Date.parse(stamp) > Number(at)
    if (one && act === 'fix' && (one.status !== 'found' && one.status !== 'needs-you' || isNewer(one.retest?.at))) sent.delete(id)
    if (one && act === 'retest' && (one.status === 'retesting' || isNewer(one.retest?.at))) sent.delete(id)
    if (one && (act === 'guard' || act === 'rule') && one.guard) sent.delete(id)
    if (one && act === 'propose' && isNewer(one.proposal?.at)) sent.delete(id)
    if (one && act === 'steps' && (one.action || one.status !== 'needs-you')) sent.delete(id)
    if (['investigate', 'gather', 'reanalyze'].includes(act) && (isNewer(run?.analyzedAt) || (run?.causes ?? []).some(cause => `cause.${idOfName(cause.name)}` === name && isNewer(cause.at)))) sent.delete(id)
    if (act === 'assign' && !patternsOf(run, name.startsWith('cause.') ? 'cause' : 'page').find(group => group.id === name)?.list.some(finding => finding.status === 'found' || finding.status === 'needs-you')) sent.delete(id)
    const inGroup = ['prevent', 'retest', 'guard'].includes(act) && name.startsWith('cause.') ? patternsOf(run, 'cause').find(group => group.id === name)?.list : null
    if (inGroup && (act === 'retest' ? !inGroup.some(finding => finding.status === 'fixed') : inGroup.some(finding => (act === 'guard' ? finding.guard : isNewer(finding.proposal?.at))))) sent.delete(id)
    if (act === 'agreed' && name && isNewer(run?.criteria?.find(held => held.id === name)?.at)) sent.delete(id)
    if (act === 'extract' && isNewer(answered(run, 'extract'))) sent.delete(id)
    if (act === 'with' && isNewer(lastRun(run, 'browser')?.at)) sent.delete(id)
    // The name of a kind of test, or several with a dot between them.
    if (name === undefined && String(id).split('.').some(kind => runCopy[kind] && isNewer(answered(run, kind)))) sent.delete(id)
  }
}

function findingButtons(scan, one) {
  // A name from an old report can hold signs a press may not carry: then there is no button, rather than one that does nothing.
  if (!/^[A-Za-z0-9_.-]{1,60}$/.test(one.id ?? '')) return ''
  const about = `the test finding "${one.title}"${one.where ? ` (${one.where})` : ''}`
  const what = one.example ? ` What happened: ${one.example}` : ''
  const make = (verb, label, copy, look) => testButton('finding', `${verb}:${one.id}`, label, `In ${scan.path}: ${copy}`, look)
  const fix = look => make('fix', 'Ask for a fix', `fix ${about}, and only this.${what} Then do its steps again and write the result on the Tests page.`, look)
  const retest = look => make('retest', 'Retest', `retest ${about}. Change no code.${what} Write the result on the Tests page.`, look)
  const reopen = make('reopen', 'Open again', `set ${about} back to found on the Tests page.`, 'btn small')
  if (isSetAside(one)) return reopen
  if (one.status === 'verified') return `${retest('btn small')}`
  if (one.status === 'fixed' || one.status === 'retesting') return `${retest('btn small')}${reopen}`
  // What only she can do is never offered as a fix the chat could make. When it is not said who can, the chat is asked for the next step.
  const steps = one.action?.steps?.length ? `<details class="did" ${keep(`fail-steps-${one.id}`)}><summary class="btn small">View instructions${chev}</summary><ol>${one.action.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol></details>` : ''
  const first = one.action?.who === 'agent' || (one.status !== 'needs-you' && !one.action) ? fix('btn small')
    : steps || make('steps', 'Get next steps', `write down the next step for ${about}: what I have to do, step by step, or what I have to decide.${what} Change no code.`, 'btn small')
  return `${first}${retest('btn small')}
    <span class="set-aside">${make('later', 'Later', `set ${about} to later on the Tests page.`, 'link')}${make('dismiss', 'Dismiss', `set ${about} to dismissed on the Tests page: I do not want it changed.`, 'link')}</span>`
}

// What the test saw, as a picture. A file that is gone is said (see the listener below), and stays said when the page is drawn again.
const missingShots = new Set()
const NO_SHOT = '<p class="soft no-file">Screenshot unavailable: its file is missing.</p>'
function seenPicture(file, about) {
  if (!/^tests\/(?!\.{1,2}\/)[\w. -]{1,60}\/[\w.-]{1,60}-\d{13}\.png$/.test(file ?? '')) return ''
  const src = `shots/${file.split('/').map(encodeURIComponent).join('/')}`
  if (missingShots.has(new URL(src, location.href).href)) return NO_SHOT
  return `<a class="seen-shot" href="${esc(src)}" target="_blank" rel="noopener" title="Open full screenshot"><span class="bar" aria-hidden="true"><i></i><i></i><i></i></span><img src="${esc(src)}" alt="Screenshot: ${esc(about)}"><span class="open" aria-hidden="true">${icon('expand')}</span></a>`
}
document.addEventListener('error', event => {
  const frame = event.target.closest?.('.seen-shot')
  if (!frame) return
  missingShots.add(event.target.src)
  frame.outerHTML = NO_SHOT
}, true)

const LOOP = ['Found', 'Fixing', 'Retesting', 'Verified']
function loopLine(one) {
  if (isSetAside(one)) return `<p class="soft loop-word">${one.status === 'later' ? 'You postponed this finding.' : 'You dismissed this finding.'}</p>`
  const at = { fixing: 1, retesting: 2, fixed: 1, verified: 3 }[one.status] ?? 0
  const steps = LOOP.map((name, index) => {
    const isPast = index < at || one.status === 'verified' || (one.status === 'fixed' && index === 1)
    const word = one.status === 'fixed' && index === 1 ? 'Fixed' : isPast && index === 1 ? 'Fixed' : isPast && index === 2 ? 'Retested' : name
    return `<li class="${isPast ? 'past' : index === at ? 'here' : ''}"${index === at ? ' aria-current="step"' : ''}><i>${isPast ? icon('check') : ''}</i>${word}</li>`
  })
  // Who it waits for: a finding the chats go on with by themselves needs no word here.
  const waits = one.status === 'needs-you' ? '<li class="waits"><span class="state needs">Needs you</span></li>' : ''
  return `<ol class="loop" aria-label="How far this finding is">${steps.join('')}${waits}</ol>`
}

function findingRow(scan, one, testers, index) {
  const key = keyOf('fail', one, index)
  const [, level, look] = levelOfFinding(one)
  const seen = seenBy(one, testers)
  const word = { fixing: ['fixing', 'Fixing'], retesting: ['fixing', 'Retesting'], fixed: ['found', 'Fixed'], verified: ['fixed', 'Verified'], later: ['found', 'Later'], dismissed: ['found', 'Dismissed'] }[one.status]
  const facts = [
    one.steps?.length ? ['Steps', `<ol>${one.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>`] : null,
    one.evidence ? ['Evidence', esc(one.evidence)] : null,
    one.testers?.length ? ['Reported by', esc(one.testers.join(', '))] : null,
    one.foundAt ? ['Found', esc(dayOf(one.foundAt))] : null,
  ].filter(Boolean)
  const row = ([name, html]) => `<div><dt>${name}</dt><dd>${html}</dd></div>`
  // Said by the main agent, so it never carries the Consultant's name.
  const advice = one.action && isOpenFinding(one) ? [one.action.title, one.action.why] : one.recommend ? ['Recommended fix', one.recommend] : null
  const note = one.fix ? [isFixed(one) ? 'Fix' : 'Main agent', one.fix] : null
  const said = [
    one.expected ? ['Expected', esc(one.expected)] : null,
    one.expected || one.effect || one.untested ? ['Actual', one.example ? esc(one.example) : 'Not recorded'] : null,
    one.effect ? ['Impact', esc(one.effect)] : null,
    one.untested ? ['Not tested', esc(one.untested)] : null,
    note && isFixed(one) ? [note[0], esc(note[1])] : null,
    one.retest ? [isOpenFinding(one) && one.retest.result === 'passed' ? 'Earlier retest' : 'Retest', `<b class="${one.retest.result === 'passed' ? 'good' : 'bad'}">${one.retest.result === 'passed' ? 'Passed' : 'Failed'}</b> ${esc([dayOf(one.retest.at), one.retest.by].filter(Boolean).join(' · '))}${one.retest.how ? `<br>${esc(one.retest.how)}` : ''}`] : null,
  ].filter(Boolean)
  const box = advice ?? (note && isOpenFinding(one) ? note : null)
  const presses = ['fix', 'retest', 'steps'].map(verb => `${verb}:${one.id}`)
  const isSent = presses.some(isPending)
  const buttons = findingButtons(scan, one)
  return `
    <details class="finding${fresh(key)}" ${keep(key)}>
      <summary>
        <span class="f-head"><b>${esc(one.title)}</b>
          <span class="soft">${look ? `<span class="state ${look}">${level}</span>` : `<span>${level}</span>`}${[one.where, seen].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('')}</span></span>
        ${word ? `<span class="state ${word[0]}">${word[1]}</span>` : ''}${chev}
      </summary>
      <div class="f-body">
        ${one.expected || one.effect || one.untested ? '' : one.example ? `<p>${esc(one.example)}</p>` : '<p class="soft">What happened wasn’t recorded.</p>'}
        ${said.length ? `<dl>${said.map(row).join('')}</dl>` : ''}
        ${seenPicture(one.picture, one.title)}
        ${box ? `<div class="recommend"><svg class="icon"><use href="#i-bulb"/></svg><div><b>${box[0]}</b><span>${esc(box[1])}</span></div></div>` : ''}
        ${loopLine(one)}
        ${buttons ? `<div class="test-acts"><div class="choices">${buttons}</div>${pressNote(isSent, presses)}</div>` : ''}
        ${facts.length ? `<details class="tech" ${keep(`${key}-more`)}><summary>${one.steps?.length || one.evidence ? 'Evidence and steps' : 'Details'}${chev}</summary><dl>${facts.map(row).join('')}</dl></details>` : ''}
      </div>
    </details>`
}

function findingsBlock(scan, run) {
  const all = run.failures ?? []
  const testers = run.testers ?? []
  if (!all.length) {
    const isUntested = testers.length && !cameThrough(testers).length
    const isGoing = testers.some(one => one.status === 'running' || one.status === 'waiting')
    return `<h2>Findings</h2><p class="empty">${isUntested ? 'No tester could open the site, so there are no results.' : isGoing ? 'Testing in progress. Findings appear here.' : 'No findings in what was tested.'}</p>`
  }
  const groups = { open: all.filter(isOpenFinding), later: all.filter(one => one.status === 'later'), fixed: all.filter(isFixed), all }
  const view = groups[findings.view]?.length || findings.view === 'open' ? findings.view : 'open'
  const list = byImpact(groups[view], testers)
  if (findings.leadFor !== scan.project && list.length) {
    findings.leadFor = scan.project
    findings.isAll = false
    findings.view = 'open'
    opened.add(keyOf('fail', list[0], 0))
  }
  const tab = (name, word) => `<button data-find="${name}" aria-pressed="${view === name}"${view === name ? ' class="on"' : ''}><b data-word="${word}">${word}</b> <span>${groups[name].length}</span></button>`
  const few = findings.isAll ? list : list.slice(0, FEW_FINDINGS)
  return `
    <h2>Findings<span class="count">${all.length}</span></h2>
    <div class="find-tabs">${tab('open', 'Open')}${groups.later.length ? tab('later', 'Later') : ''}${tab('fixed', 'Fixed')}${tab('all', 'All')}<span class="soft">Highest impact first</span></div>
    ${few.length ? `<div class="tests-flow">${few.map((one, index) => findingRow(scan, one, testers, index)).join('')}</div>` : `<p class="empty">${view === 'open' ? 'No open findings.' : 'No findings.'}</p>`}
    ${list.length > few.length ? `<button class="link go more-found" data-find-all>Show ${list.length - few.length} more</button>` : ''}`
}

// The five, whole: who each is, how they use the site, and what each found in the last run.
function testerCards(run) {
  const tried = testersOf(run, 'browser')
  const words = { waiting: ['waiting', 'Waiting'], running: ['working', 'Testing'], 'could-not-test': ['needs', 'Couldn’t test'] }
  const cards = (tried.length ? tried : CAST).map((tester, index) => {
    const name = String(tester.name || `Tester ${index + 1}`)
    const titles = byImpact((run?.failures ?? []).filter(one => (one.testers ?? []).includes(name)), run?.testers ?? [])
    const state = words[tester.status]
    return `
      <li>${testerFace(name, index, tester.status === 'running')}
        <div><div class="who-line"><b>${esc(name)}</b>${state ? `<span class="state ${state[0]}">${state[1]}</span>` : tester.status === 'done' ? `<span class="soft">${count(Number(tester.found) || 0, 'finding')}</span>` : ''}</div>
          ${tester.persona ? `<p>${esc(tester.persona)}</p>` : ''}${tester.method ? `<p class="soft">${esc(tester.method)}</p>` : ''}
          ${titles.length ? `<ul>${titles.map(one => `<li>${esc(one.title)}</li>`).join('')}</ul>` : ''}</div></li>`
  })
  return `<ul class="cast">${cards.join('')}</ul>`
}

// Which kinds of test fit this project. One that was run is always shown.
const hasPages = (scan, run) => Boolean(lastRun(run, 'browser')) || (isSite(scan) || (scan.kind.kind === 'unknown' && !scan.structure?.isWriting) || /phaser|three|pixi|p5/i.test(scan.kind.madeWith ?? ''))
const runCopy = {
  browser: 'test the site in a browser with your test users', accessibility: 'test it with the keyboard only and a screen reader, and measure the contrast', ai: 'have Noor ask the AI the same things many ways',
  manual: 'tell me in a few lines what to try myself, then write down what I saw', fixes: 'do the steps of the fixed findings again', again: 'run the last browser test again, with the same test users, on the newest version',
  agreed: 'test each requirement on the Tests page by using the product, not by reading the code', extract: 'list what the plan, the README and the agreed tasks say this product must do, as requirements, and test nothing yet',
  causes: 'read all findings for the causes several of them share, and name each pattern with its suspected cause and the fix', checks: 'recommend which check or rule would stop each fixed finding from coming back, and build nothing yet',
  review: 'have the Checker review the open pull requests it has not read', shots: 'take before and after pictures of the open pull requests that have none',
}
const runButton = (scan, kinds, label, look) => testButton('test', kinds, label, `In ${scan.path}: ${kinds.split('.').map(kind => runCopy[kind]).join('; ')}. Write the result on the Tests page.`, look)

const coverRow = (mark, name, says, act = '', more = '') => `
    <li class="test-acts"><div class="cover">${icon(mark)}<div class="what"><b>${name}</b><span class="soft">${esc(says)}</span></div>${act}</div>${more}</li>`
function coverage(scan, run, isFirst) {
  const row = coverRow
  const button = (kind, label) => (isFirst || isTesting(run, kind) ? '' : runButton(scan, kind, label, 'link go') )
  const note = kind => pressNote(sent.has(kind), [kind])
  const whenOf = (held, words) => [words, held.did, dayOf(held.at)].filter(Boolean).join(' · ')
  const crew = kind => {
    const list = testersOf(run, kind)
    const over = list.filter(one => one.status === 'done').length
    return isTesting(run, kind) ? `${over} of ${list.length} testers done` : list.length ? (cameThrough(list).length ? `${cameThrough(list).length} AI tester${cameThrough(list).length === 1 ? '' : 's'}` : 'Couldn’t test') : ''
  }
  const rows = []
  if (hasPages(scan, run)) {
    const walked = lastRun(run, 'browser')
    const faces = testersOf(run, 'browser').length ? testersOf(run, 'browser') : CAST
    rows.push(row('window', 'Browser journeys', walked ? whenOf(walked, crew('browser')) : 'Not run', '',
      `<details class="meet" ${keep('testers')}><summary><span class="faces">${faces.map((one, index) => testerFace(String(one.name || 'T'), index, one.status === 'running')).join('')}</span><span class="soft">View testers</span>${chev}</summary>${testerCards(run)}</details>`))
  }
  if (hasPages(scan, run)) {
    const held = lastRun(run, 'accessibility')
    const keys = held ? null : testersOf(run, 'browser').find(one => one.status === 'done' && /keyboard|screen reader/i.test(`${one.persona} ${one.method}`))
    rows.push(row('access', 'Accessibility', held ? whenOf(held, held.did ? '' : crew('accessibility')) : keys ? `Keyboard only, by ${keys.name} · ${dayOf(lastRun(run, 'browser').at)}` : 'Not run',
      button('accessibility', held ? 'Rerun' : keys ? 'Run full test' : 'Run'), note('accessibility')))
    rows.push(row('bolt', 'Performance', 'Not measured'))
  }
  const tried = lastRun(run, 'manual')
  rows.push(row('clipboard', 'Manual review', tried ? whenOf(tried, 'Tested by you') : 'No results recorded', button('manual', 'Add results'), note('manual')))
  return `<h2>Test coverage</h2><ul class="covers">${rows.join('')}</ul>`
}

// Up to three checks worth running, worked out from what is already read: the files of each open change, the kind of project, the last runs.
const PAGE_FILE = /\.(tsx|jsx|vue|svelte|astro|html|css|scss)$/i
const CONTROL_FILE = /\.(css|scss)$|(^|\/)(layout|template)\.|component|button|menu|nav|header|footer|form|dialog|modal/i
const AI_FILE = /(^|[/_.-])(ai|llm|prompts?|openai|anthropic|claude|gemini|gpt)([/_.-]|$)/i
function recommended(scan, run) {
  const isCovered = (kind, pr) => {
    const held = lastRun(run, kind)
    if (!held) return false
    // A report from before this was kept only names the change in its words, and the day.
    return run.runs ? held.prs?.[pr.number] === pr.head : new RegExp(`#${pr.number}(?!\\d)`).test(held.target ?? '') && pr.updated <= String(held.at).slice(0, 10)
  }
  const touching = (kind, sign) => (scan.prs ?? []).filter(pr => !pr.isDraft && !pr.inMain && !isTesting(run, kind) && !isCovered(kind, pr) && (pr.paths ?? []).some(path => sign.test(path) && !/(^|[/.])(tests?|spec|docs)[/.]/i.test(path)))
  const names = list => `"${headline(list[0].title)}"${list.length > 1 ? ` and ${count(list.length - 1, 'other pull request')}` : ''}`
  const does = (list, one, many) => (list.length > 1 ? many : one)
  const rows = []
  const waiting = (run?.failures ?? []).filter(one => one.status === 'fixed')
  if (waiting.length) rows.push(['fixes', `Retest ${count(waiting.length, 'fix').replace('fixs', 'fixes')}`, `Fixed, not retested.`])
  const [untested, stale] = ['not-tested', 'changed'].map(look => agreedOn(scan, run).filter(one => one.look === look))
  if (stale.length) rows.push(['agreed', `Test ${count(stale.length, 'requirement')} again`, `"${headline(stale[0].title)}"${stale.length > 1 ? ` and ${stale.length - 1} more` : ''}: the code ${stale.length > 1 ? 'they cover' : 'it covers'} changed since the last test.`])
  else if (untested.length) rows.push(['agreed', `Test ${count(untested.length, 'requirement')}`, `"${headline(untested[0].title)}"${untested.length > 1 ? ` and ${untested.length - 1} more` : ''}: built, but not tested against ${untested.length > 1 ? 'their' : 'its'} acceptance criteria.`])
  if (hasPages(scan, run)) {
    const pages = touching('browser', PAGE_FILE)
    const left = run?.notChecked?.[0]
    if (pages.length) rows.push(['browser', 'Test the changed pages', `${names(pages)} ${does(pages, 'modifies', 'modify')} visible pages and ${does(pages, 'has', 'have')} no user test at this commit.${left ? ` Not tested last time: ${left}.` : ''}`])
  }
  if (scan.ai?.has === true) {
    const answers = touching('ai', AI_FILE)
    if (answers.length) rows.push(['ai', 'Evaluate the AI again', `${names(answers)} ${does(answers, 'touches', 'touch')} AI code, so the answers may have changed.`])
  }
  if (hasPages(scan, run)) {
    const controls = touching('accessibility', CONTROL_FILE)
    if (controls.length) rows.push(['accessibility', 'Test keyboard access', `${names(controls)} ${does(controls, 'touches', 'touch')} styles or controls, with no accessibility test since.`])
  }
  return rows.slice(0, 3)
}
function recommendedBlock(scan, run) {
  const rows = recommended(scan, run)
  if (!rows.length) return ''
  const kinds = rows.map(([kind]) => kind).join('.')
  return `
    <section class="worth test-acts">
      <h2>${rows.some(([kind]) => !['fixes', 'agreed'].includes(kind)) ? 'Recommended before merging' : 'Recommended tests'}</h2>
      <ul>${rows.map(([, name, why]) => `<li><b>${esc(name)}</b><span class="soft">${esc(why)}</span></li>`).join('')}</ul>
      ${runButton(scan, kinds, rows.length === 1 ? 'Run this test' : `Run ${rows.length} tests`, 'btn small')}${pressNote(sent.has(kinds), [kinds])}
    </section>`
}

function analysis(ai, traces, scan, run) {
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
    <h2>AI evaluation</h2>
    <p class="soft lede">This project uses AI${evidence.length ? `: ${esc(evidence.join(', '))}` : ''}.${traces.length ? ` ${count(traces.length, 'answer')} judged, ${traces.filter(one => one.verdict === 'bad').length || 'none'} bad.` : ''}</p>
    <div class="test-acts">${isTesting(run, 'ai') ? '' : runButton(scan, 'ai', traces.length ? 'Rerun evaluation' : 'Evaluate the AI', 'btn small')}${pressNote(sent.has('ai'), ['ai'])}</div>
    ${rows.length ? `<div class="cols t-grid meta"><span>Tester</span><span>Asked</span><span>Answered</span><span>Verdict</span><span>Note</span><span></span></div>${rows.join('')}` : '<p class="empty">No answers recorded.</p>'}`
}

// The test that says most about this project: test users where there are pages, questions where there is only an AI, else her own try.
const mainTest = (scan, run) => (hasPages(scan, run) ? 'browser' : scan.ai?.has === true ? 'ai' : 'manual')
function firstTest(scan) {
  const says = {
    browser: 'Five AI testers use your site in a real browser and report what is broken, confusing or blocked. They submit no forms and change no code.',
    ai: 'An AI tester, Noor, asks your AI the same questions in different ways and records wrong or inconsistent answers.',
    manual: 'AI testers can’t open this project in a browser. The main agent suggests what to try, and records your results.',
  }[mainTest(scan, null)]
  return `<h2>No test results</h2><p class="first-says">${says}</p>`
}

// The four questions of this page, each a view of its own. They read the same report.
const TEST_VIEWS = {
  verification: ['Verification', 'Did we build what we agreed on?'],
  users: ['User testing', 'Can people actually use it?'],
  errors: ['Error analysis', 'Why are these problems happening?'],
  prevention: ['Prevention', 'How do we prevent this from happening again?'],
}
const askedTestView = () => (location.hash.startsWith('#tests/') && Object.hasOwn(TEST_VIEWS, location.hash.slice(7)) ? location.hash.slice(7) : null)
let testView = { project: null, name: 'verification' }
// The address names the view too, so a reload and the back button find it again.
const addressOf = name => (name === 'tests' && testView.project ? `tests/${testView.name}` : name === 'review' && memory.view !== VIEWS[0] ? `review/${memory.view}` : name)

// What was agreed: what the chat read in the plan, and every "Done when" of a task. A closed task only means built; whether it does what was agreed has to be tried.
// A result counts while what it is about stays the same (verify.js). One that waits for a part of the goal cannot be tried yet.
const REQUIREMENTS = { failed: ['cross', 'Failed', 'bad'], changed: ['', 'Changed since tested', 'needs'], 'not-tested': ['', 'Not tested', 'found'], waiting: ['', 'Not ready to test', 'waiting'], undated: ['', 'Passed before, may be outdated', 'found'], passed: ['check', 'Verified', 'fixed'], open: ['', 'Not built', 'found'] }
const DUE = ['failed', 'changed', 'not-tested']
function lookOf(one) {
  const { stand, missing = [], changed = [] } = judge?.evidenceOf(one, lastState?.goals, lastState?.scan.evidence) ?? { stand: one.result }
  const result = ['passed', 'failed'].includes(one.result) ? one.result : 'not-tested'
  return { look: { waiting: 'waiting', changed: 'changed', undated: one.result === 'passed' ? 'undated' : undefined }[stand] ?? result, stand, missing, changed, isGone: lastState?.scan.evidence?.[one.id]?.isGone === true }
}
// Why a result does or does not count now, in one sentence.
function standingWords(one) {
  const was = one.result === 'failed' ? 'It failed' : 'It passed'
  const files = one.changed ?? []
  if (one.look === 'waiting') return `It can be tested when ${joined(one.missing.map(part => `“${bareName(part)}”`))} ${one.missing.length > 1 ? 'are' : 'is'} built.`
  if (one.look === 'changed') return one.isGone ? `${was}, but the branch it was tested on is gone and main does not have that version.` : `${was}, and ${files.length ? `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''} changed since` : 'the code changed since'}. Test it again to know.`
  if (one.stand === 'passed') return 'What it covers has not changed since it was tested, so it does not need another test.'
  if (one.stand === 'undated' && one.result === 'passed') return 'Which files it covers was not recorded, so whether it still applies is unknown.'
  return ''
}
function agreedOn(scan, run) {
  const held = run?.criteria ?? []
  const tasks = (scan.tasks ?? []).filter(task => task.doneWhen)
  const written = held.map(one => {
    const task = tasks.find(task => task.number === one.task)
    return { ...one, title: one.title || task?.title || `Task ${one.task}`, expected: one.expected || task?.doneWhen || '', ...lookOf(one) }
  })
  const silent = tasks.filter(task => !held.some(one => one.task === task.number))
    .map(task => ({ id: `task-${task.number}`, title: task.title, expected: task.doneWhen, look: task.isDone ? 'not-tested' : 'open' }))
  const order = Object.keys(REQUIREMENTS)
  return [...written, ...silent].map((one, index) => [one, index]).sort((a, b) => order.indexOf(a[0].look) - order.indexOf(b[0].look) || a[1] - b[1]).map(([one]) => one)
}
const verified = { leadFor: null }

// The one form open on this page, with what she typed so far: a requirement to add or change, or a new test.
let form = null
const formBox = (label, hint, sendLabel, more = '') => `
    <div class="t-form test-acts"><label><b>${label}</b><input data-words maxlength="300" autocomplete="off" placeholder="${esc(hint)}" value="${esc(form.text)}"></label>${more}
      <div class="choices"><button class="btn small main" data-form-send data-copy="-"${form.what === 'test' && !form.cast.length ? ' disabled' : ''}>${sendLabel}</button><button class="btn small ghost" data-form="">Cancel</button></div>${pressNote(false)}</div>`

// Where the tested version ran, what it held and when: read from the report, or from its words when it is an older one.
const PLACES = { local: 'Local copy', preview: 'Preview', live: 'Live site' }
function scopeOf(held) {
  if (!held) return ''
  const target = String(held.target ?? '')
  const place = held.place ?? (/\blocal(host)?\b/i.test(target) ? 'local' : /\bpreview\b/i.test(target) ? 'preview' : /\b(live|production)\b/i.test(target) ? 'live' : '')
  const inWords = [...target.matchAll(/#(\d+)/g)].map(found => found[1])
  const prs = [...new Set([...Object.keys(held.prs ?? {}), ...inWords])]
  const known = [PLACES[place], prs.length ? `PR ${prs.map(number => `#${number}`).join(', ')}` : ''].filter(Boolean)
  return [...(known.length ? known : [target.trim().replace(/\.$/, '')]), dayOf(held.at)].filter(Boolean).join(' · ')
}

function requirementRow(scan, one) {
  const key = `agreed-${one.id}`
  const [sign, word, look] = REQUIREMENTS[one.look]
  const isOlder = one.look === 'undated' && one.on && scan.live?.sha && one.on !== scan.live.sha
  const isUntried = one.look === 'not-tested' || one.look === 'waiting'
  const when = one.at && !isUntried ? [one.by, dayOf(one.at), isOlder ? 'main has changed since' : ''].filter(Boolean).join(' · ') : ''
  const id = `agreed:${one.id}`
  const isPressable = /^[A-Za-z0-9_.-]{1,60}$/.test(one.id ?? '')
  const test = (label, look) => (one.look === 'open' || one.look === 'waiting' || !isPressable ? ''
    : testButton('test', id, label, `In ${scan.path}: try this again on the running product, not by reading the code: "${one.title}".${one.expected ? ` Expected: ${one.expected}` : ''} Write the result on the Tests page.`, look))
  const said = (name, text) => (text ? `<dt>${name}</dt><dd>${esc(text)}</dd>` : '')
  const evidence = [one.steps?.length ? `<ol>${one.steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol>` : '', when ? `<p class="soft">${esc(when)}</p>` : ''].join('')
  const proof = evidence && !isUntried ? `<details class="did" ${keep(`${key}-steps`)}><summary class="link go">View evidence${chev}</summary>${evidence}</details>` : ''
  // A "Done when" is changed on the task itself.
  const edit = one.task || /^task-/.test(one.id) || !isPressable ? '' : `<span class="set-aside"><button class="link" data-form="${esc(one.id)}">Edit</button>${testButton('require', `remove:${one.id}`, 'Remove', `In ${scan.path}: remove the requirement "${one.title}" from the Tests page.`, 'link')}</span>`
  const isUntested = one.look === 'not-tested' || one.look === 'changed'
  const counts = standingWords(one)
  return `
    <details class="req is-${one.look}" ${keep(key)}>
      <summary><span class="verdict-sign" aria-hidden="true">${sign ? icon(sign) : ''}</span><b>${esc(one.title)}</b>${isPending(id) ? `<span class="state ${requestOf(id)?.state === 'started' ? 'working' : 'waiting'}">${requestOf(id) ? howFar(requestOf(id))[0] : 'Sent'}</span>` : `<span class="state ${look}">${word}</span>`}${chev}</summary>
      <div class="req-body">
        <div>
          ${one.expected || one.observed ? `<dl>${said('Expected', one.expected)}${said('Actual', one.observed)}</dl>` : `<p class="soft">${one.look === 'open' ? 'This task isn’t finished.' : 'No expected result recorded.'}</p>`}
          ${counts ? `<p class="soft">${esc(counts)}</p>` : ''}
        </div>
        ${seenPicture(one.picture, one.title)}
      </div>
      ${one.look === 'failed' && one.next ? `<div class="recommend"><svg class="icon"><use href="#i-bulb"/></svg><div><span>${esc(one.next)}</span></div></div>` : ''}
      ${form?.what === one.id ? formBox('Requirement', 'Visitors can download the résumé', 'Save')
        : `<div class="test-acts"><div class="choices">${test(isUntested && one.look !== 'changed' ? 'Run check' : 'Retest', 'btn small')}${proof}${edit}</div>${pressNote(sent.has(id), [id])}</div>`}
    </details>`
}

// Her own look at the results stands beside the tests and never counts as one: a yes to a design says nothing about whether it works.
function yourReview(row) {
  const all = looksOf(lastState)
  const [open, sent, good] = [toReview(lastState), all.filter(one => one.stands === 'sent'), all.filter(one => one.stands === 'approved')]
  const said = [open.length && `${open.length} to review`, sent.length && `${sent.length} with your feedback`, good.length && `${count(good.length, 'design')} approved, which does not mean tested`].filter(Boolean).join(' · ')
  return said ? row('person', 'Your review', said, open.length ? `<a class="link go" href="${reviewLink(open[0].id)}">Take a look</a>` : '') : ''
}

// What was looked at besides the running product: the code, the automated checks and pictures of the open pull requests. What is missing says how to get it.
function reviewBlock(scan, run) {
  const prs = (scan.prs ?? []).filter(pr => !pr.isDraft && !pr.inMain)
  const row = (mark, name, status, act, isGood = false) => `<li class="test-acts"><div class="cover">${icon(mark)}<div class="what"><b>${name}</b><span class="soft">${isGood ? icon('done', 'good') : ''}${status}</span></div>${act}</div></li>`
  const yours = yourReview(row)
  if (!prs.length) return `<section><h2>Code review &amp; evidence</h2>${yours ? `<ul class="covers">${yours}</ul>` : ''}<p class="empty">${scan.prs?.some(pr => pr.inMain) ? 'No open pull request needs a review.' : 'No open pull requests.'}</p></section>`
  const verdicts = lastState?.verdicts ?? {}
  const tally = (list, words) => words.map(([look, word]) => [list.filter(one => one === look).length, word]).filter(([number]) => number).map(([number, word]) => (list.length === 1 || number === list.length ? word : `${number} ${word}`)).join(' · ')
  const read = prs.map(pr => (verdicts[pr.number]?.agent && verdicts[pr.number].head === pr.head ? verdicts[pr.number].result : ''))
  const checks = prs.map(pr => pr.checks)
  const isPassed = checks.every(one => one === 'passed')
  const bare = prs.filter(pr => pr.proof?.commit !== pr.head)
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1)
  return `
    <section><h2>Code review &amp; evidence</h2>
      <p class="soft lede">${prs.length > 3 ? count(prs.length, 'open pull request') : `PR ${prs.map(pr => `#${pr.number}`).join(', ')}`}</p>
      <ul class="covers">
        ${row('shield', 'Checker review', capital(tally(read, [['fix-first', 'needs fixes'], ['could-not-check', 'not verified'], ['', 'not reviewed'], ['safe', 'safe to merge']])), read.includes('') ? runButton(scan, 'review', 'Request review', 'link go') : '', read.every(one => one === 'safe'))}
        ${row('code', 'Automated checks', capital(tally(checks, [['failed', 'failed'], ['running', 'running'], ['none', 'not set up'], ['passed', 'passed']])), checks.some(one => one !== 'none') ? '<a class="link go" href="#git">View results</a>' : '', isPassed)}
        ${hasPages(scan, run) ? row('picture', 'Before and after', !bare.length ? 'Recorded' : bare.length === prs.length ? 'No screenshots' : `${bare.length} of ${prs.length} missing`, bare.length ? runButton(scan, 'shots', 'Capture', 'link go') : '', !bare.length) : ''}
        ${yours}
      </ul></section>`
}

// What a checklist can be drafted from: only files that are there. An older scan does not say, and then no source is named.
const unticked = new Set()
function sourcesOf(scan) {
  const files = scan.planFiles ?? []
  const plans = files.filter(file => file !== 'README.md')
  return [files.includes('README.md') && ['readme', 'note-file', 'README.md'], plans.length && ['plan', 'note-file', plans.join(', ')], scan.tasks?.length && ['tasks', 'list', `Agreed tasks (${scan.tasks.length})`]].filter(Boolean)
}
const sourceRows = scan => `<ul class="plan-sources">${sourcesOf(scan).map(([id, mark, name]) => `<li><button data-source="${id}" role="checkbox" aria-checked="${!unticked.has(id)}"><i>${unticked.has(id) ? '' : icon('check')}</i>${icon(mark)}${esc(name)}</button></li>`).join('')}</ul>`
function draftButton(scan, look) {
  const all = sourcesOf(scan)
  const chosen = all.filter(([id]) => !unticked.has(id))
  if (all.length && !chosen.length) return `<button class="${look}" disabled>Draft checklist</button>`
  return testButton('test', chosen.length ? `extract:${chosen.map(([id]) => id).join('.')}` : 'extract', 'Draft checklist', `In ${scan.path}: ${runCopy.extract}${chosen.length ? `. Read only: ${chosen.map(([, , name]) => name).join(', ')}` : ''}. Write the list on the Tests page.`, look)
}

function verificationView(scan, run, list) {
  // The first one that failed is open until she closes it.
  if (verified.leadFor !== scan.project && list.length) {
    verified.leadFor = scan.project
    if (list[0].look === 'failed') opened.add(`agreed-${list[0].id}`)
  }
  const silent = (scan.tasks ?? []).filter(task => !task.doneWhen).length
  const passed = list.filter(one => one.look === 'passed').length
  const add = form?.what === 'add' ? formBox('New requirement', 'Visitors can download the résumé', 'Add requirement') : ''
  const inBar = ['passed', 'undated', 'failed', 'changed', 'not-tested', 'waiting', 'open']
  const signs = [...list].sort((a, b) => inBar.indexOf(a.look) - inBar.indexOf(b.look))
  const drafts = [...new Set([...sent.keys(), ...(lastState?.requests ?? []).map(one => one.from)])].filter(id => String(id).startsWith('extract'))
  const extracting = pressNote(drafts.some(id => sent.has(id)), drafts)
  const filled = !list.length ? `
      <h2>Requirements</h2>
      <section class="blank test-acts">
        <div class="blank-top"><span class="blank-sign">${icon('clipboard')}</span><div><h2>Start with your project plan</h2>
          <p>The main agent drafts a checklist of requirements. You review it before any test runs.</p></div></div>
        ${sourceRows(scan)}
        <div class="choices">${draftButton(scan, 'btn main')}<button class="btn" data-form="add">Add manually</button></div>${extracting}${add}</section>
      <div class="example">${icon('star')}<div><span class="soft">Example requirement</span><b>${hasPages(scan, run) ? 'Visitors can open the site without signing in.' : 'Saved data is still there after a restart.'}</b><span class="soft">${hasPages(scan, run) ? 'Tested in a signed-out browser.' : 'Tested by closing and opening the app.'}</span></div></div>` : `
      <h2>Requirements<span class="count">${passed} of ${list.length} verified</span></h2>
      <div class="req-bar" aria-hidden="true">${signs.map(one => `<i class="is-${one.look}"></i>`).join('')}</div>
      <p class="soft unsaid">Verified means it was tried on the running product and the result was written down.${scan.testFiles ? ` The ${count(scan.testFiles, 'automated test file')} in the code ${scan.testFiles === 1 ? 'is' : 'are'} separate: ${scan.testFiles === 1 ? 'it checks' : 'they check'} the code, and whether ${scan.testFiles === 1 ? 'it passes' : 'they pass'} is not known here.` : ''}</p>
      <div class="reqs tests-flow">${list.map(one => requirementRow(scan, one)).join('')}</div>
      ${add || `<div class="req-more test-acts"><button class="link go" data-form="add">Add requirement</button>${(run?.criteria ?? []).some(one => !one.isHers) ? '' : draftButton(scan, 'link go')}${extracting}</div>`}
      ${silent > 0 ? `<p class="soft unsaid">${count(silent, 'task')} ${silent === 1 ? 'has' : 'have'} no "Done when" and ${silent === 1 ? 'is' : 'are'} not listed here.</p>` : ''}`
  return `<div class="tests-grid"><div>${filled}</div>${reviewBlock(scan, run)}</div>`
}

function usersView(scan, run) {
  const testers = run?.testers ?? []
  const isOver = testers.length > 0 && testers.every(one => ['done', 'could-not-test'].includes(one.status))
  const missed = run?.notChecked?.length ? run.notChecked : ['Test coverage wasn’t recorded.']
  return `
    <div class="tests-grid">
      <div>${run && (run.failures?.length || testers.length) ? findingsBlock(scan, run) : firstTest(scan)}</div>
      <div>
        ${recommendedBlock(scan, run)}
        ${coverage(scan, run, !run)}
        ${isOver ? `<div class="proof"><dl><div><dt>Not tested</dt><dd>${missed.map(line => `<span>${esc(line)}</span>`).join('')}</dd></div></dl></div>` : ''}
      </div>
    </div>`
}

// Error analysis: the same mistake is one group, counted; what is worst among the open ones first, then the largest.
// "cause": findings that carry the same pattern. "page": where they happened, which is known without any analysis.
const idOfName = name => name.trim().toLowerCase().slice(0, 60).trim().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '')
const pagesOf = one => String(one.where ?? '').split(',').map(name => name.trim()).filter(Boolean)
function patternsOf(run, by) {
  const groups = new Map()
  for (const one of run?.failures ?? []) {
    if (one.status === 'dismissed') continue
    for (const name of by === 'cause' ? [one.pattern].filter(Boolean) : pagesOf(one)) {
      const key = name.toLowerCase()
      if (!groups.has(key)) groups.set(key, { id: idOfName(name) && `${by}.${idOfName(name)}`, name: name.charAt(0).toUpperCase() + name.slice(1), list: [], cause: by === 'cause' ? run.causes?.find(cause => cause.name.toLowerCase() === key) : undefined })
      groups.get(key).list.push(one)
    }
  }
  const worst = group => Math.min(8, ...group.list.filter(isOpenFinding).map(one => levelOfFinding(one)[0]))
  // One finding can have a cause of its own; one finding on a page repeats nothing.
  return [...groups.values()].filter(group => by === 'cause' || group.list.length > 1).map(group => ({ ...group, open: group.list.filter(isOpenFinding).length })).sort((a, b) => worst(a) - worst(b) || b.list.length - a.list.length)
}
let grouping = 'cause'
let focusCause = ''
const saidBy = by => (by === 'consultant' ? 'Consultant recommendation' : 'Recommended by the main agent')
const adviceBox = (by, body) => `<div class="recommend"><svg class="icon"><use href="#i-${by === 'consultant' ? 'star' : 'bulb'}"/></svg><div>${body}</div></div>`
const CAUSES = { confirmed: ['fixed', 'Confirmed cause'], 'ruled-out': ['found', 'Ruled out'], unclear: ['needs', 'Insufficient evidence'] }

// What comes next for a cause: [verb, label] of its one main button, and the word for where it stands.
// The open findings decide first; then what is fixed and not tried again; then what is verified and has no check yet.
function nextFor(group) {
  const { list, cause } = group
  const has = status => list.filter(one => one.status === status)
  if (has('found').length || has('needs-you').length) {
    const status = cause?.status
    return { pill: CAUSES[status] ?? ['guess', 'Suspected cause'], press: status === 'confirmed' ? ['assign', 'Assign fix'] : status === 'ruled-out' ? ['reanalyze', 'Reanalyze'] : status === 'unclear' ? ['gather', 'Gather more evidence'] : ['investigate', 'Investigate cause'] }
  }
  if (has('fixing').length) return { pill: ['fixing', 'Fixing'] }
  if (has('retesting').length) return { pill: ['fixing', 'Retesting'] }
  if (has('fixed').length) return { pill: ['found', 'Fixed, not retested'], press: ['retest', 'Retest affected findings'] }
  const bare = has('verified').filter(one => !one.guard && !one.noGuard)
  if (!has('verified').length) return { pill: ['found', 'Later'] }
  if (!bare.length) return { pill: ['fixed', 'Verified'], isDone: true }
  // What a check verifies is read before it is created.
  return { pill: ['fixed', 'Verified'], press: bare.every(one => one.proposal?.kind === 'check') ? ['guard', 'Create prevention check'] : bare.some(one => one.proposal) ? null : ['prevent', 'Recommend a prevention check'], plan: [...new Set(bare.flatMap(one => (one.proposal ? [one.proposal.verifies] : [])))], isDone: true }
}
const PATTERN_COPY = {
  investigate: name => `find out whether these findings really share one cause ("${name}"): try each by itself, and change no code.`,
  gather: name => `get the evidence that is missing about the cause "${name}", and change no code.`,
  reanalyze: name => `the cause "${name}" was ruled out. Look for other causes of these findings, and change no code.`,
  assign: name => `fix the shared cause of these findings ("${name}") once, then do the steps of each again.`,
  retest: name => `retest the findings that were fixed ("${name}"), and change no code.`,
  prevent: name => `recommend the one check that would stop "${name}" from coming back. Build nothing.`,
  guard: name => `create the proposed check for "${name}", and run it on the original mistake and on the fix.`,
}
const isPossible = group => group.open > 0 && group.cause?.status !== 'ruled-out'
// What to do first: one fix that helps several findings, or else the worst one. Said only as sure as it is.
function firstFix(run, groups) {
  const possible = groups.filter(isPossible)
  if (!possible.length) return ''
  const shared = possible.find(group => group.open > 1)
  const open = shared?.list.filter(isOpenFinding) ?? []
  const pages = new Set(open.flatMap(pagesOf)).size
  const top = possible[0]
  const levelOf = group => LEVELS[byImpact(group.list.filter(isOpenFinding), run.testers ?? [])[0]?.impact]?.[1]
  const level = levelOf(shared ?? top)
  return `<section class="first-fix"><h2>What to fix first</h2><b>${shared ? `${shared.cause?.status === 'confirmed' ? 'One' : 'If confirmed, one'} fix could resolve ${count(open.length, 'finding')}${pages > 1 ? ` across ${count(pages, 'page')}` : ''}.` : groups.some(group => !group.open && group.list.length > 1) ? 'No other shared cause found. Each open finding needs its own fix.' : 'No shared cause found. Each finding needs its own fix.'}</b>
    <span>${shared && shared !== top ? `After “${esc(top.name)}”${levelOf(top) ? ` (${levelOf(top)})` : ''}, look at “${esc(shared.name)}”.` : `Start with “${esc((shared ?? top).name)}”${level ? ` (${level})` : ''}.`}</span></section>`
}

// She corrects what an analysis grouped: the name, and where each finding belongs.
const groupForm = (run, group) => {
  const others = patternsOf(run, 'cause').filter(one => one.id && one.id !== group.id)
  return `
    <div class="t-form test-acts"><label><b>Group name</b><input data-words maxlength="80" autocomplete="off" value="${esc(form.text)}"></label>
      <ul class="moves">${group.list.map(one => `<li><label><span>${esc(one.title)}</span><select data-move="${esc(one.id)}"><option value="">Keep in this group</option>${others.map(to => `<option value="${esc(to.id)}"${form.moves[one.id] === to.id ? ' selected' : ''}>Move to: ${esc(to.name)}</option>`).join('')}<option value="none"${form.moves[one.id] === 'none' ? ' selected' : ''}>Remove from this group</option></select></label></li>`).join('')}</ul>
      <div class="choices"><button class="btn small main" data-form-send data-copy="-">Save group</button><button class="btn small ghost" data-form="">Cancel</button></div>${pressNote(false)}</div>`
}
function patternRow(scan, run, group) {
  const list = byImpact(group.list, run.testers ?? []).sort((a, b) => isOpenFinding(b) - isOpenFinding(a))
  const { cause, open } = group
  const pages = new Set(list.flatMap(pagesOf)).size
  const isCause = group.id.startsWith('cause.')
  const press = (verb, label, copy, look) => (group.id ? testButton('pattern', `${verb}:${group.id}`, label, `In ${scan.path}: ${copy} The findings: ${list.map(one => `"${one.title}"`).join(', ')}. Write the result on the Tests page.`, look) : '')
  const next = nextFor(group)
  const act = !isCause ? (open ? press('investigate', 'Investigate', `find out why these findings on "${group.name}" happen, and change no code.`, 'btn') : '')
    : next.press ? press(next.press[0], next.press[1], PATTERN_COPY[next.press[0]](group.name), 'btn main') : next.isDone ? '<button class="link go" data-tests="prevention">View Prevention</button>' : ''
  const [look, pill] = next.pill
  const word = { fixing: 'Fixing', retesting: 'Retesting', fixed: 'Fixed', verified: 'Verified', later: 'Later' }
  const key = `pattern-${group.id || group.name}`
  const isEditing = form?.what === `group:${group.id}`
  const triedOf = one => cause?.tried?.find(each => each.id === one.id)
  // Before it is investigated: who met it. After: whether this one was tried, and whether the cause explains it.
  const proofOf = one => {
    const tried = triedOf(one)
    return tried ? (tried.holds ? `<span class="tried">${icon('check')}Same cause</span>` : 'Another cause') : esc(one.source === 'requirements' ? 'Failed in Verification' : seenBy(one, run.testers ?? []) || 'Not recorded')
  }
  const title = one => `<b>${esc(one.title)}${word[one.status] ? ` <span class="soft">${word[one.status]}</span>` : ''}</b>`
  const line = one => (isCause ? `${title(one)}<span class="soft">${esc(one.where || 'Page not recorded')}</span><span class="soft">${proofOf(one)}</span>` : `<span class="soft">${esc(levelOfFinding(one)[1])}</span>${title(one)}`)
  const row = one => {
    const more = [one.example && `<p>${esc(one.example)}</p>`, triedOf(one)?.how && `<p>Tried: ${esc(triedOf(one).how)}</p>`, one.evidence && `<p class="soft">Evidence: ${esc(one.evidence)}</p>`].filter(Boolean).join('')
    return more ? `<li><details ${keep(`${key}-${one.id}`)}><summary>${line(one)}${chev}</summary><div>${more}</div></details></li>` : `<li><div>${line(one)}</div></li>`
  }
  const deep = [cause?.technical && ['In the code', cause.technical], cause?.proof && cause.status !== 'unclear' && [cause.status === 'confirmed' ? 'How it was confirmed' : 'How it was ruled out', cause.proof]].filter(Boolean)
  const verbs = [...Object.keys(PATTERN_COPY)]
  return `
    <details class="finding pattern" ${keep(key)}>
      <summary><span class="f-head"><b>${esc(group.name)}</b></span><span class="times">${open ? count(open, 'finding') : pill}</span>${chev}</summary>
      <div class="f-body">
        <p class="p-meta">${isCause ? `<span class="state ${look}">${pill}</span>` : ''}<span class="soft">${count(list.length, 'finding')}${open && open < list.length ? `, ${open} open` : ''}${isCause && pages ? ` · ${count(pages, 'page')} affected` : ''}</span></p>
        ${isCause ? `<h4>${open ? 'What’s happening' : 'What happened'}</h4><p>${cause?.why ? esc(cause.why) : 'No explanation recorded.'}</p>` : ''}
        ${cause?.status === 'unclear' ? `<h4>What’s missing</h4><p>${esc(cause.proof)}</p>` : ''}
        ${cause?.status === 'ruled-out' && open ? '<p class="soft">This explanation was wrong. These findings need another one.</p>' : ''}
        <ul class="proofs${isCause ? ' by-cause' : ''}">${isCause ? '<li class="heads" aria-hidden="true"><div><span>Affected finding</span><span>Page</span><span>Evidence</span></div></li>' : ''}${list.map(row).join('')}</ul>
        ${cause?.status === 'confirmed' && cause.fix && open ? adviceBox(cause.by, `<b>${saidBy(cause.by)}</b><span>${esc(cause.fix)}</span>`) : ''}
        ${next.plan?.length ? `<h4>Proposed check</h4><p>${esc(next.plan.join(' '))}</p>` : ''}
        ${isEditing ? groupForm(run, group) : act || isCause ? `<div class="test-acts"><div class="choices">${act}${isCause ? `<button class="link" data-form="group:${esc(group.id)}">Edit group</button>` : ''}</div>${pressNote(verbs.some(verb => sent.has(`${verb}:${group.id}`)))}</div>` : ''}
        ${deep.length ? `<details class="tech" ${keep(`${key}-tech`)}><summary>Technical details${chev}</summary><dl>${deep.map(([name, text]) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl></details>` : ''}
      </div>
    </details>`
}
const looseOf = run => (run?.failures ?? []).filter(one => isOpenFinding(one) && !one.pattern && !one.isGroupHers)
function errorsView(scan, run) {
  const groups = { cause: patternsOf(run, 'cause'), page: patternsOf(run, 'page') }
  const by = groups.cause.length ? grouping : 'page'
  const shown = groups[by]
  // The first cause is open until she closes it.
  if (by === 'cause' && focusCause === '' && shown[0]) opened.add(focusCause = `pattern-${shown[0].id || shown[0].name}`)
  const focused = by === 'cause' ? shown.find(group => focusCause === `pattern-${group.id || group.name}` && opened.has(focusCause)) : null
  const check = focused?.open && focused.cause && (!focused.cause.status || focused.cause.status === 'unclear') ? focused.cause.check : null
  const tab = (name, word) => `<button data-group="${name}" aria-pressed="${by === name}"${by === name ? ' class="on"' : ''}><b data-word="${word}">${word}</b></button>`
  const hasAi = scan.ai?.has === true || lastRun(run, 'ai')
  const loose = groups.cause.length ? looseOf(run).length : 0
  // The groups by page need not add up to the open findings: some are on several pages, some on a page of their own.
  const open = (run?.failures ?? []).filter(isOpenFinding)
  const onPages = one => shown.filter(group => group.list.includes(one)).length
  const onTwo = by === 'page' && shown.length ? open.filter(one => onPages(one) > 1).length : 0
  const alone = by === 'page' && shown.length ? open.filter(one => !onPages(one)).length : 0
  const sums = [onTwo && `${onTwo} of the ${count(open.length, 'open finding')} ${onTwo === 1 ? 'is' : 'are'} on more than one page and counted on each.`, alone && `${alone} ${alone === 1 ? 'is' : 'are'} not listed, because no other finding is on the same page.`].filter(Boolean).join(' ')
  const wrong = (run?.causes ?? []).filter(cause => cause.status === 'ruled-out' && !groups.cause.some(group => group.cause === cause))
  const listed = shown.length ? `<div class="patterns tests-flow">${shown.map(group => patternRow(scan, run, group)).join('')}</div>`
    : `<p class="empty">${run?.failures?.length ? 'No recurring findings.' : 'No findings yet. Run a user test to find recurring problems.'}</p>`
  return `
    <div class="tests-grid"><div>
      <h2>${by === 'cause' || !shown.length ? 'Causes' : 'Pages'}${shown.length ? `<span class="count">${shown.length}</span>` : ''}</h2>
      ${shown.length ? `<div class="find-tabs">${groups.cause.length ? tab('cause', 'By cause') : ''}${tab('page', 'By page')}<span class="soft">Highest impact first</span></div>` : ''}
      ${listed}
      ${sums ? `<p class="soft unsaid">${sums}</p>` : ''}
    </div><div class="stack">${by === 'cause' ? firstFix(run, shown) : ''}${check ? `<section class="cause-advice"><h2>${icon(check.by === 'consultant' ? 'star' : 'bulb')}${check.by === 'consultant' ? 'Consultant' : 'Main agent'}</h2>
      <div class="advice-box"><b>${esc(check.title)}</b><p>${esc(check.why)}</p>${check.detail ? `<details ${keep(`why-${focused.id}`)}><summary class="link go">How this will be tested${chev}</summary><p>${esc(check.detail)}</p></details>` : ''}</div></section>` : ''}
      <section><h2>Analysis coverage</h2><ul class="covers">
        ${coverRow('search', 'Last analysis', run?.analyzedAt || groups.cause.length ? [run?.analyzedAt && dayOf(run.analyzedAt), open.length && (loose ? `${count(loose, 'open finding')} ${loose === 1 ? 'belongs' : 'belong'} to no cause yet` : 'Every open finding has a cause')].filter(Boolean).join(' · ') : 'Not run yet')}
        ${coverRow('cross', 'Ruled-out causes', wrong.length ? wrong.map(cause => `${cause.name}: ${cause.proof}`).join(' ') : 'None')}
      </ul></section></div></div>
    ${hasAi ? `<div class="answers">${analysis(scan.ai ?? {}, run?.traces ?? [], scan, run)}</div>` : ''}`
}
// One group is open at a time, and the advice beside the list is about that one.
document.addEventListener('toggle', event => {
  const row = event.target
  if (!row.matches?.('.pattern') || !row.isConnected || !lastState) return
  const key = row.dataset.keep
  if (row.open === (focusCause === key)) return
  if (row.open) { opened.delete(focusCause); focusCause = key } else focusCause = 'none'
  if (form?.what.startsWith('group:')) form = null
  setTimeout(() => draw(lastState))
}, true)
document.addEventListener('change', event => {
  const id = event.target.dataset?.move
  if (id && form?.moves) form.moves[id] = event.target.value
})

// Prevention: a fix is worth guarding once it was tried again and passed. Until then it is only said to be fixed.
function preventing(run) {
  const all = byImpact(run?.failures ?? [], run?.testers ?? [])
  const free = all.filter(one => !one.guard && isFixed(one))
  return {
    awaiting: free.filter(one => one.status === 'verified' && !one.noGuard),
    unproven: free.filter(one => one.status === 'fixed' && !one.noGuard),
    declined: free.filter(one => one.noGuard),
    guarded: all.filter(one => one.guard),
  }
}
const isProven = guard => guard.kind === 'check' && Boolean(guard.failedOn && guard.passedOn)
const GUARDS = { check: 'Automated check', rule: 'Written rule' }
const prevention = { leadFor: null }
function preventionView(scan, run) {
  const { awaiting, unproven, declined, guarded } = preventing(run)
  if (prevention.leadFor !== scan.project && awaiting.length) {
    prevention.leadFor = scan.project
    opened.add(`prevent-${awaiting[0].id}`)
  }
  const press = (one, verb, label, copy, look = 'btn small') => (/^[A-Za-z0-9_.-]{1,60}$/.test(one.id ?? '') ? testButton('finding', `${verb}:${one.id}`, label, `In ${scan.path}: ${copy} Write the result on the Tests page.`, look) : '')
  // An older report wrote "Sam re-tested" in its note and no result: that is said once, above the list.
  const saysRetested = one => /\bre-?tested\b/i.test(one.fix ?? '')
  const prOf = one => /#\d+/.exec(one.fix ?? '')?.[0]
  const row = one => {
    const { proposal } = one
    const isRule = proposal?.kind === 'rule'
    const make = proposal ? `${press(one, 'guard', 'Create check', `create the check for "${one.title}": ${proposal.verifies} Run it on the original mistake and on the fix.`)}${press(one, 'rule', 'Save as rule', `write a rule that stops "${one.title}" from coming back.`)}`
      : press(one, 'propose', 'Recommend a check', `recommend a check that would stop "${one.title}" from coming back. Build nothing.`)
    return `
      <details class="finding" ${keep(`prevent-${one.id}`)}>
        <summary><span class="f-head"><b>${esc(one.title)}</b><span class="soft"><span class="tried">${icon('check')}Fixed and retested</span>${[prOf(one) && `PR ${prOf(one)}`, one.retest?.by, dayOf(one.retest?.at)].filter(Boolean).map(text => `<span>${esc(text)}</span>`).join('')}</span></span>
          <span class="state found">${proposal ? (isRule ? 'Rule proposed' : 'Check proposed') : 'No proposal'}</span>${chev}</summary>
        <div class="f-body">
          ${proposal ? `<div class="recommend"><svg class="icon"><use href="#i-${proposal.by === 'consultant' ? 'star' : 'bulb'}"/></svg><div><b>${saidBy(proposal.by)}</b><span>${esc(proposal.verifies)}</span></div></div>
          ${proposal.why ? `<dl><div><dt>Why this ${isRule ? 'rule' : 'check'}</dt><dd>${esc(proposal.why)}</dd></div></dl>` : ''}` : '<p class="soft">You see what a check verifies before it is created.</p>'}
          <div class="test-acts"><div class="choices">${make}<span class="set-aside">${press(one, 'noguard', 'Dismiss', `no check or rule is needed for "${one.title}".`, 'link')}</span></div>${pressNote(['guard', 'rule', 'propose'].some(verb => sent.has(`${verb}:${one.id}`)))}</div>
        </div>
      </details>`
  }
  const guardRow = one => {
    const { guard } = one
    const word = isOpenFinding(one) ? ['needs', 'Problem is back'] : isProven(guard) ? ['fixed', 'Proven check'] : guard.kind === 'check' ? ['found', 'Not proven'] : ['found', 'Written rule']
    const line = (name, text) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`
    return `
      <details class="finding" ${keep(`guard-${one.id}`)}><summary><span class="f-head"><b>${esc(one.title)}</b><span class="soft"><span>${esc(guard.what)}</span></span></span><span class="state ${word[0]}">${word[1]}</span>${chev}</summary>
        <div class="f-body"><dl>${guard.kind === 'check' ? `${line('Original mistake', guard.failedOn || 'No run recorded')}${line('Fixed version', guard.passedOn || 'No run recorded')}` : line('How it works', 'Agents read this rule. No automated check enforces it.')}</dl>
          ${guard.kind === 'check' && !isProven(guard) ? `<div class="test-acts"><div class="choices">${press(one, 'guard', 'Prove this check', `prove the check for "${one.title}": run it on the original mistake, where it must fail, and on the fix, where it must pass.`)}</div>${pressNote(sent.has(`guard:${one.id}`))}</div>` : ''}</div></details>`
  }
  const known = lessonsOf(scan.project).length
  const open = (run?.failures ?? []).filter(isOpenFinding).length
  const checked = (scan.prs ?? []).filter(pr => pr.checks !== 'none')
  const word = look => checked.filter(pr => pr.checks === look).length
  const says = !checked.length ? 'No recent results'
    : [['failed', 'failed'], ['running', 'running'], ['passed', 'passed']].filter(([look]) => word(look)).map(([look, said]) => `${word(look)} ${said}`).join(' · ') + ` · ${count(checked.length, 'pull request')}`
  // How many of the fixes are protected, as Verification shows how many requirements are verified.
  const fixes = [...guarded.map(one => isProven(one.guard) && !isOpenFinding(one)), ...awaiting.map(() => false), ...unproven.map(() => false)].sort((a, b) => b - a)
  const bar = `<div class="req-bar" aria-hidden="true">${fixes.map(isDone => `<i class="${isDone ? 'is-passed' : ''}"></i>`).join('')}</div>`
  let isFirst = true
  const block = (title, list, body, lede = '') => {
    if (!list.length) return ''
    const top = isFirst && fixes.length ? bar : ''
    isFirst = false
    return `<section><h2>${title}<span class="count">${list.length}${top && fixes.length > list.length ? ` of ${fixes.length} fixes` : ''}</span></h2>${top}${lede ? `<p class="soft lede">${lede}</p>` : ''}<div class="tests-flow">${body}</div></section>`
  }
  const plainRow = (one, note, act) => `<li class="test-acts"><div class="what"><b>${esc(one.title)}</b>${note ? `<span class="soft">${esc(note)}</span>` : ''}</div>${act}</li>`
  return `
    <div class="tests-grid">
      <div class="stack">
        ${block('Fixes awaiting prevention', awaiting, awaiting.map(row).join(''))}
        ${block('Awaiting verification', unproven, `<ul class="agreed">${unproven.map(one => plainRow(one, saysRetested(one) ? prOf(one) && `PR ${prOf(one)}` : one.fix, press(one, 'retest', 'Retest', `retest "${one.title}". Change no code.`, 'link go'))).join('')}</ul>`, `${unproven.some(saysRetested) ? 'Earlier notes mention a retest, but its outcome was not recorded.' : 'No retest result is recorded.'} Once a retest passes, a check can be created.`)}
        ${block('Checks and rules created', guarded, guarded.map(guardRow).join(''))}
        ${block('Dismissed', declined, `<ul class="agreed">${declined.map(one => plainRow(one, '', press(one, 'reguard', 'Restore', `a check for "${one.title}" is wanted after all.`, 'link'))).join('')}</ul>`)}
        ${awaiting.length + unproven.length + guarded.length + declined.length ? '' : `<section class="none-yet"><h2>No verified fixes yet</h2><p class="soft">${open ? `You have ${count(open, 'open finding')}. Fix and retest ${open === 1 ? 'it' : 'them'} to start building automated checks.` : 'Checks are created from findings that were fixed and retested. There are no open findings.'}</p>${open ? '<button class="link go" data-tests="users">View open findings</button>' : ''}</section>`}
      </div>
      <div><h2>Project safeguards</h2><ul class="covers">
        ${coverRow('code', 'PR checks', says, checked.length ? '<a class="link go" href="#git">View Git</a>' : '')}
        ${coverRow('bulb', 'Lessons', known ? `${count(known, 'lesson')} recorded` : 'None recorded yet', known ? '<a class="link go" href="#review">View Memory</a>' : '')}
      </ul></div>
    </div>`
}

// The line under each question, and what to press there: [kinds, label] of the main button.
function headOf(name, scan, run, list) {
  if (name === 'verification') {
    const last = list.map(one => (['passed', 'undated', 'failed', 'changed'].includes(one.look) ? one.at : '')).filter(Boolean).sort().at(-1)
    const held = lastRun(run, 'agreed')
    return [held ? scopeOf(held) : last ? `Last checked ${dayOf(last)}` : list.length ? 'Review this checklist, then confirm it to run the checks.' : 'Choose what to verify before running checks.', list.some(one => DUE.includes(one.look) || one.stand === 'undated') ? ['agreed', last ? 'Rerun checks' : 'Confirm and run checks'] : null]
  }
  if (name === 'users') {
    const kind = mainTest(scan, run)
    const held = lastRun(run, kind)
    return [held ? scopeOf(held) : '', held && kind === 'browser' ? ['again', 'Rerun last test'] : [kind, held ? 'Rerun last test' : run ? 'Run user test' : 'Run the first test']]
  }
  if (name === 'errors') {
    const possible = patternsOf(run, 'cause').filter(isPossible)
    const sure = possible.filter(group => group.cause?.status === 'confirmed').length
    const suspected = possible.length - sure
    const open = (run?.failures ?? []).filter(isOpenFinding).length
    const pages = patternsOf(run, 'page').length
    const isAnalyzed = patternsOf(run, 'cause').length > 0
    const says = isAnalyzed ? `${count(open, 'open finding')} · ${count(suspected, 'suspected cause')} · ${sure} confirmed`
      : open > 1 ? `${pages ? `${count(pages, 'group')} identified by page. ` : ''}Analyze these findings to discover shared causes.` : ''
    // Once there are causes, the main button is the next step of the open one.
    return [says, isAnalyzed ? ['causes', 'Rerun analysis', 'btn'] : open > 1 ? ['causes', 'Analyze findings'] : null]
  }
  const { awaiting, unproven } = preventing(run)
  const bare = awaiting.filter(one => !one.proposal).length
  return ['Turn verified fixes into reusable checks.', bare ? ['checks', bare === 1 ? 'Recommend a check' : `Recommend ${bare} checks`] : !awaiting.length && unproven.length ? ['fixes', unproven.length === 1 ? 'Retest the fix' : `Retest ${unproven.length} fixes`] : null]
}

function testsPage(held, scan) {
  // A report that only holds requirements has tested no users yet.
  const run = held && (held.testers?.length || held.failures?.length || held.traces?.length || held.runs?.length) ? held : null
  settleTests(held)
  const list = agreedOn(scan, held)
  const all = run?.failures ?? []
  if (testView.project !== scan.project) {
    // Only the first drawing follows the address: another project starts at its own first view.
    const asked = testView.project ? null : askedTestView()
    testView = { project: scan.project, name: asked ?? (list.some(one => one.look !== 'open') ? 'verification' : 'users') }
    if (askedTestView()) history.replaceState(null, '', `#${addressOf('tests')}`)
    form = null
  }
  const { awaiting, unproven } = preventing(run)
  const counts = {
    verification: list.filter(one => DUE.includes(one.look)).length,
    users: all.filter(isOpenFinding).length,
    errors: patternsOf(run, 'cause').length ? patternsOf(run, 'cause').filter(isPossible).length : patternsOf(run, 'page').filter(group => group.open).length,
    prevention: awaiting.length + unproven.length,
  }
  const units = { verification: 'not verified', users: 'open', errors: patternsOf(run, 'cause').length ? (counts.errors === 1 ? 'cause' : 'causes') : counts.errors === 1 ? 'page' : 'pages', prevention: 'to do' }
  const { name } = testView
  const [says, act] = headOf(name, scan, name === 'verification' ? held : run, list)
  const [kind, label, look = 'btn main'] = act ?? []
  const isNew = name === 'users' && hasPages(scan, run)
  const press = !kind ? '' : isTesting(run, kind === 'again' ? 'browser' : kind) ? '<span class="state working">Testing</span>' : runButton(scan, kind, label, look)
  const views = { verification: verificationView, users: usersView, errors: errorsView, prevention: preventionView }
  const cast = `<div class="cast-pick" role="group" aria-label="Testers">${CAST.map((one, index) => {
    const id = one.name.toLowerCase()
    const isOn = form?.cast?.includes(id)
    return `<button data-cast="${id}" aria-pressed="${Boolean(isOn)}"${isOn ? ' class="on"' : ''}>${testerFace(one.name, index, false)}<span><b>${one.name}</b>${esc(one.persona)}</span></button>`
  }).join('')}</div>`
  return `
    <section class="tests">
      <nav class="test-views" aria-label="Tests">${Object.entries(TEST_VIEWS).map(([view, [word]]) => `<button data-tests="${view}"${name === view ? ' class="on" aria-current="true"' : ''}><b data-word="${word}">${word}</b>${counts[view] ? ` <span>${counts[view]} ${units[view]}</span>` : ''}</button>`).join('')}</nav>
      <div class="asks test-acts"><div class="asks-line"><div><h3>${TEST_VIEWS[name][1]}</h3>${says ? `<p>${esc(says)}</p>` : ''}</div>
        <div class="asks-end"><div class="choices">${isNew ? '<button class="btn" data-form="test">New test</button>' : ''}${press}</div></div></div>${kind ? pressNote(sent.has(kind) || (isNew && [...sent.keys()].some(id => String(id).startsWith('with:'))), [kind, ...(isNew ? (lastState?.requests ?? []).map(one => one.from).filter(id => id.startsWith('with:')) : [])]) : ''}</div>
      ${isNew && form?.what === 'test' ? formBox('What should be tested?', 'Send the contact form on a phone', 'Start test', cast) : ''}
      ${views[name](scan, name === 'verification' ? held : run, list)}
    </section>`
}

// Her words go with the press. An empty box is a test without a wish of hers; a requirement needs words.
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-form-send]')
  if (!button || !form || !lastState) return
  const { path } = lastState.scan
  const words = form.text.replace(/\s+/g, ' ').trim()
  const isTest = form.what === 'test'
  if (words.length < 2 && !(isTest && !words)) {
    event.stopImmediatePropagation()
    return void button.closest('.t-form').querySelector('input').focus()
  }
  if (form.what.startsWith('group:')) {
    const moves = Object.entries(form.moves).filter(([, to]) => to)
    const titles = new Map((lastState.tests?.failures ?? []).map(one => [one.id, one.title]))
    Object.assign(button.dataset, { act: 'regroup', post: form.what.slice(6), text: words, copy: `In ${path}: on the Tests page, name the group of findings "${form.what.slice(12)}" "${words}".${moves.map(([id, to]) => ` Move "${titles.get(id)}" ${to === 'none' ? 'out of this group' : `to the group "${to.slice(6)}"`}.`).join('')}` })
    if (moves.length) button.dataset.moves = JSON.stringify(Object.fromEntries(moves))
    return
  }
  const names = isTest ? CAST.filter(one => form.cast.includes(one.name.toLowerCase())).map(one => one.name) : []
  Object.assign(button.dataset, isTest
    ? { act: words ? 'trial' : 'test', post: `with:${names.join('.').toLowerCase()}`, copy: `In ${path}: test the site in a browser with ${names.join(', ')}.${words ? ` What I want tested: ${words}` : ''} Write the result on the Tests page.` }
    : { act: 'require', post: form.what, copy: `In ${path}: ${form.what === 'add' ? 'add this requirement to' : `change the requirement "${form.what}" on`} the Tests page: ${words}` })
  if (words) button.dataset.text = words
  else delete button.dataset.text
})
document.addEventListener('input', event => { if (form && event.target.matches?.('[data-words]')) form.text = event.target.value })
document.addEventListener('focusout', event => { if (event.target.matches?.('[data-words]')) lastUpdate = 0 })
document.addEventListener('keydown', event => {
  if (!event.target.matches?.('[data-words]') || event.isComposing) return
  if (event.key === 'Enter') event.target.closest('.t-form').querySelector('[data-form-send]').click()
  if (event.key === 'Escape') { form = null; event.target.blur(); draw(lastState) }
})
document.addEventListener('click', event => {
  if (!lastState) return
  const button = event.target.closest?.('[data-form], [data-cast], [data-source]')
  if (!button) return
  // Inside the head of a row, the press is for the button, not for the row.
  const { form: what, cast, source } = button.dataset
  if (source) {
    if (!unticked.delete(source)) unticked.add(source)
    draw(lastState)
    return void document.querySelector(`[data-source="${source}"]`)?.focus({ preventScroll: true })
  }
  document.activeElement?.blur()
  if (cast) form.cast = form.cast.includes(cast) ? form.cast.filter(one => one !== cast) : [...form.cast, cast]
  else if (what?.startsWith('group:')) form = { what, text: patternsOf(lastState.tests, 'cause').find(group => `group:${group.id}` === what)?.name ?? '', moves: {} }
  else form = what ? { what, text: (lastState.tests?.criteria ?? []).find(one => one.id === what)?.title ?? '', cast: ['maya', 'sam'] } : null
  draw(lastState)
  document.querySelector(cast ? `[data-cast="${cast}"]` : form ? '[data-words]' : what === '' ? '[data-form]' : null)?.focus({ preventScroll: Boolean(cast) })
})

// A redraw puts the focus back on the tab. Pressed with the mouse, the underline is enough; with the keyboard the ring shows where she is.
addEventListener('pointerdown', () => (document.documentElement.dataset.input = 'mouse'), true)
addEventListener('keydown', () => (document.documentElement.dataset.input = 'keys'), true)
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-tests], [data-find], [data-find-all], [data-group]')
  if (!button || !lastState) return
  const { tests: view, find, group } = button.dataset
  if (view) {
    if (view !== testView.name || page() !== 'tests') {
      history.replaceState(null, '', `#${addressOf('tests')}`)
      testView.name = view
      history.pushState(null, '', `#${addressOf('tests')}`)
    }
    form = null
  }
  else if (group) grouping = group
  else findings.isAll = !find
  if (find) findings.view = find
  // A shorter view must not pull the page up under the pointer: the page stays long enough for where it is scrolled to.
  const body = document.getElementById('body'), at = scrollY
  body.style.minHeight = at ? `${at + innerHeight - body.offsetTop}px` : ''
  const show = () => {
    draw(lastState)
    window.scrollTo({ top: at, behavior: 'instant' })
    document.querySelector(view ? `[data-tests="${view}"]` : find ? `[data-find="${find}"]` : group ? `[data-group="${group}"]` : '[data-none]')?.focus({ preventScroll: true })
  }
  // What is the same in both stays where it is; what changed turns into the new.
  smooth(show)
})
window.addEventListener('hashchange', () => { if (askedTestView() && askedTestView() !== testView.name) { testView.name = askedTestView(); form = null } }, true)

// Why I built this: her reasons and what she borrowed (why.md), then whether Tiny PM is worth it. About the tool, not about the project on show.
let why = ''
let reviews = {}

// The five problems Tiny PM was built for, on one sheet of glass floating over the review: does it really solve them?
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
        <h2 class="titled">Why I built Tiny PM</h2>
        ${told || '<p class="empty">Not written yet.</p>'}
        <h2 class="sub">Assessment</h2>
        <p class="lede">${review?.verdict ? `<b>${esc(review.verdict)}</b> ${esc(review.reason)}` : 'Not assessed.'}</p>
        ${compare ? `<div class="vs vs-head meta"><span></span><span>Without Tiny PM</span><span>With Tiny PM</span></div>${compare}
        ${review.basis ? `<p class="meta basis">${esc([review.basis, review.at ? day(review.at) : ''].filter(Boolean).join(' · '))}</p>` : ''}` : ''}
        ${review?.good?.length ? `<h2 class="sub">Benefits</h2><ul class="marks good">${review.good.map(text => `<li>${icon('check')}<span>${esc(text)}</span></li>`).join('')}</ul>` : ''}
        <h2 class="sub">Friction</h2>
        <p class="soft">Problems with Tiny PM itself.</p>
        ${friction || '<p class="empty">No problems recorded. Report one in a chat to add it.</p>'}
        ${review?.past?.length ? `<p class="soft past">Resolved: ${esc(review.past.join(' · '))}</p>` : ''}
      </section>
      ${problemNotes(review)}
    </div>`
}

// What runs in the cloud while she is away. The Coordinator writes it; the page only shows it.
let overnight = {}
const nightWords = { working: ['In progress', 'working'], ready: ['Ready for review', 'done'], stuck: ['Blocked', 'needs'] }
function nightEnd(one) {
  const [word, look] = nightWords[one.status] ?? nightWords.working
  const open = /^https:\/\//.test(one.url ?? '') ? `<a class="link" href="${esc(one.url)}" target="_blank" rel="noopener">${one.status === 'ready' ? 'Open the preview' : 'Open the task'}</a>` : ''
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
    const look = /^https:\/\//.test(version.url ?? '') ? `<a class="link" href="${esc(version.url)}" target="_blank" rel="noopener">Open the version</a>` : ''
    const end = number === now ? '<span class="state done">Current version</span>'
      : `<button class="btn small"${off(sent.has(key))} data-act="version" data-post="${key}" data-copy="${esc(copy)}">${sent.has(key) ? 'Sent' : 'Restore this version'}</button>`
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

// What the page's server worked out by itself: estimates of a change and simulations, per project. A chat may have made some too; the newest counts.
let readings = {}
function withReadings(state) {
  const { preview: made, explores = [] } = readings[state.scan?.project] ?? {}
  state.byChat ??= { preview: state.preview ?? null, explores: state.explores ?? [] }
  const { byChat } = state
  state.preview = made && made.at >= (byChat.preview?.at ?? 0) ? made : byChat.preview
  state.explores = [...explores, ...byChat.explores].sort((a, b) => b.at - a.at)
  return state
}
async function loadReadings() {
  try {
    const reply = await fetch('readings.json')
    const found = reply.ok ? await reply.json() : {}
    if (JSON.stringify(found) === JSON.stringify(readings) || isHeld()) return
    readings = found
    if (lastState) draw(withReadings(lastState))
  } catch {
    // Being written right now: the next look finds it.
  }
}

async function loadReviews() {
  try {
    // Each by itself: a copy with no review yet still shows why the tool was built.
    const [found, text] = await Promise.all([fetch('reviews.json').then(one => (one.ok ? one.json() : {})).catch(() => ({})), fetch('why.md').then(one => (one.ok ? one.text() : ''))])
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
  isPickedByHand = true
  smooth(() => {
    turnGit()
    // The old card already turns into this one: it does not come in a second time.
    const card = document.querySelector('.gcard.on')
    if (card && turning) card.style.animation = 'none'
  })
}

// Draws only the top again, so opening the project list does not restart the page below it.
function redrawTop(focus) {
  const top = document.querySelector('.switcher')
  if (!top || !lastState) return
  fill('top', pill(lastState.scan, lastState.projects ?? []))
  fill('bar', bar(lastState.scan))
  if (focus) document.querySelector(focus === '[data-switch]' && switcher.isInBar ? '[data-switch="bar"]' : focus)?.focus()
}

// The page has three parts. One whose content did not change is left alone: its buttons stay put under
// the pointer and its motion runs on instead of starting again.
const filled = {}
function fill(part, html) {
  if (filled[part] === html) return false
  const box = document.activeElement
  if (form && box?.matches('[data-words]') && document.getElementById(part).contains(box)) return false
  filled[part] = html
  document.getElementById(part).innerHTML = html
  return true
}

const isCalm = matchMedia('(prefers-reduced-motion: reduce)')
// After a press the old content turns into the new one, instead of leaving an empty page for a moment. The browser keeps a picture of the
// old one and runs `change` just after, so nothing that follows a call may count on it. With `isInPlace` the blocks of Now also slide to
// their new place. Without this in the browser, or with less motion asked for, the change is simply there.
let turning = null
function smooth(change, isInPlace = false) {
  if (!document.startViewTransition || isCalm.matches || document.hidden) return void change()
  document.documentElement.classList.toggle('in-place', isInPlace)
  let isDone = false
  const once = () => { if (!isDone) { isDone = true; change() } }
  const turn = document.startViewTransition(once)
  turning = turn
  // A window that is not being painted would keep the change waiting: it then comes without the turn.
  setTimeout(() => { if (!isDone) { once(); turn.skipTransition() } }, 150)
  // A newer one takes over: the browser ends the older one, which is no mistake.
  turn.ready.catch(() => {})
  turn.finished.catch(() => {}).then(() => {
    if (turning !== turn) return
    turning = null
    document.documentElement.classList.remove('in-place')
  })
}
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
  // The first page: there is no project to go back to.
  if (!lastState) {
    Object.assign(switcher, { want: name, pending: name, since: Date.now() })
    drawStart()
    return askSwitch(name)
  }
  const isBack = name === lastState.scan.project
  if (isBack && !switcher.pending) return redrawTop('[data-switch]')
  switcher.want = name
  switcher.pending = isBack ? null : name
  switcher.since = Date.now()
  redrawTop('[data-switch]')
  await askSwitch(name)
}

// The page's own server reads the project and answers when it is done. No chat is moved.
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
  if (answer.ok) {
    stayWith(name, true)
    lastUpdate = 0
    await refresh()
    return void checkChat()
  }
  stopSwitch(answer.why)
}

function stopSwitch(why) {
  const name = switcher.pending
  switcher.pending = null
  switcher.want = null
  if (!name) return
  switcher.note = `Couldn’t open ${name}${why ? `: ${why}` : ''}.${lastState ? ` Still on ${lastState.scan.project}.` : ''}`
  if (!lastState) return drawStart()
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
// The drawing of the branches has to be measured, which only works while Git is on show.
let isGitUnsettled = false

// The control of Structure that has the keyboard, so a redraw can give it back.
function heldInStructure() {
  const held = document.activeElement?.closest?.('.structure') ? document.activeElement : null
  return held ? [...held.attributes].filter(one => one.name.startsWith('data-') && one.name !== 'data-copy').map(one => `[${one.name}="${CSS.escape(one.value)}"]`).join('') : ''
}

// What was saved could not be read: empty lists below would otherwise look like nothing was ever saved.
const unreadLine = state => (state.unread ? `<p class="caution unread" role="status">${icon('warn')}<span>Saved goals, questions and test results could not be read, so this page may look empty. Nothing was deleted. Do not delete the file: ask Claude to check ${esc(state.unread)}.</span></p>` : '')

function draw(read) {
  const state = markLooks(read)
  const { scan } = state
  scopeTo(scan.project)
  if (switcher.pending === scan.project) {
    localStorage.setItem('switch-ms', Math.min(Date.now() - switcher.since, 30_000))
    switcher.pending = null
  }
  const posts = state.posts.filter(post => !skipped.has(post.id))
  const counts = {
    now: needsCount(openWork(state, posts)),
    git: 0,
    tests: (state.tests?.failures ?? []).filter(isOpenFinding).length,
    review: 0,
  }
  // While she types a wish, Structure stays as it is: a redraw would break off the word she is writing.
  const isTyping = document.activeElement?.matches?.('[data-wish], [data-ask]') && drawnFor === scan.project
  const views = {
    now: () => unreadLine(state) + nowPage(state, posts),
    structure: () => (isTyping && filled[isSheets() ? 'sheet-structure' : 'body']) || structurePage(state),
    git: () => project(state) + checksBlock(state.checks),
    tests: () => unreadLine(state) + testsPage(state.tests ?? null, scan),
    review: () => memoryBlock(state, posts),
    why: () => whyPage(reviews['vibe-team']),
  }
  // A redraw while she is looking at older history must not throw her back to the newest end.
  const before = document.querySelector('.stage')
  const looked = before && before.scrollLeft + before.clientWidth < before.scrollWidth - 4 && drawnFor === scan.project ? before.scrollLeft : null
  const isOther = drawnFor !== null && drawnFor !== scan.project
  const view = isSheets() ? 'sheets' : page()
  leave(isOther)
  drawnFor = scan.project
  rowsDrawn = rowsOf(state)
  fill('top', pill(scan, state.projects ?? []))
  fill('bar', bar(scan))
  fill('foot', foot())
  markTab(fill('tabs', tabs(counts)))
  // Where she had moved the map to on a narrow screen stays.
  const slid = document.querySelector('.map')?.scrollLeft ?? 0
  let isDrawn = false
  let isGitDrawn = false
  if (isSheets()) {
    // Typing in Memory's search box survives a redraw of the page around it.
    const typing = document.activeElement?.matches?.('[data-mem-search]') ? document.activeElement.selectionStart : null
    const held = heldInStructure()
    const isLaid = fill('body', SHEETS)
    if (isLaid) PAGES.forEach(name => delete filled[`sheet-${name}`])
    const drawn = Object.fromEntries(PAGES.map(name => [name, keepTyping(() => fill(`sheet-${name}`, views[name]()))]))
    isDrawn = drawn.structure
    if (isDrawn && held) document.querySelector(`.structure ${held}`)?.focus({ preventScroll: true })
    isGitDrawn = drawn.git
    if (typing !== null && drawn.review) {
      const box = document.querySelector('[data-mem-search]')
      box?.focus({ preventScroll: true })
      box?.setSelectionRange(typing, typing)
    }
  } else {
    isDrawn = fill('body', views[page()]())
  }
  if (isSheets()) document.querySelectorAll('.sheet').forEach(sheet => (sheet.hidden = sheet.dataset.sheet !== page()))
  if (isOther) asking.now.note = asking.pop.note = ''
  drawAsk(state)
  drawAgent(state)
  if (isDrawn && slid && !isOther) document.querySelector('.map')?.scrollTo({ left: slid, behavior: 'instant' })
  const isGitNew = isGitDrawn || isGitUnsettled
  isGitUnsettled = isGitNew && page() !== 'git'
  if (isGitNew && !isGitUnsettled) {
    settleGit(isOther ? null : looked ?? kept.git?.stage ?? null, false)
  }
  arriveAt()
  if (isOther) rise(document.querySelector('.live'))
  arrive()
  remember(posts.map(post => post.id))
  if (isSheets() && state.tests) {
    const ids = (kind, list) => (list ?? []).map((item, index) => keyOf(kind, item, index))
    remember([...ids('tester', state.tests.testers), ...ids('fail', state.tests.failures), ...ids('trace', state.tests.traces)])
  }
  // Once the Coordinator has answered a post, its sent mark is no longer needed.
  state.posts.filter(post => post.answered).forEach(post => sent.delete(post.id))
  // A start that is over can be pressed again, in every tab. A press the chat has not taken yet keeps its mark.
  for (const one of state.requests ?? []) {
    const at = Number(sent.get(one.from)) || 0
    if (sent.has(one.from) && !isUnderWay(one) && ((one.endedAt ?? 0) > at || Date.now() - at > SURE_MS)) sent.delete(one.from)
  }
  // The chat took the part up: if it is left again, the button works again.
  if (state.isWorking) for (const goal of openGoals(state)) goal.parts.forEach((part, index) => part.status === 'doing' && sent.delete(`goal-${goal.id}:${index + 1}`))
}

// A redraw replaces every button, so one that lands between press and release would lose the click.
// While something is pressed or being sent, the page waits; it catches up right after. So it does while a Chinese character is being
// put together in the search box: a new box would keep the letters typed so far.
let isPressing = false
let composing = null
let sending = 0
const isHeld = () => isPressing || Boolean(composing?.isConnected) || sending > 0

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
// The box itself is kept: once it is off the page its end never arrives, and it holds nothing back any more.
document.addEventListener('compositionstart', event => { composing = event.target })
document.addEventListener('compositionend', () => {
  composing = null
  // The box takes the finished character first.
  setTimeout(refresh, 50)
})

// The first page, before there is a project: what this is, whether a chat is connected, and the two ways to begin.
// The message opens Tiny PM by itself, so it works in a chat that is not connected as well.
const FIRST_MESSAGE = 'I want to start a new project. Open Tiny PM and ask me what you need to know first.'
const NEWEST = 5
let startList = null
let startFolder = '~/dev'
let startAt = 0
async function loadStart() {
  if (Date.now() - startAt < 5000) return
  startAt = Date.now()
  try {
    const start = await (await fetch('start.json')).json()
    startList = start.projects
    startFolder = start.folder || '~/dev'
  } catch {
    // The server is restarting: the next round asks again.
  }
}

function startPage() {
  const rows = names => `<ul class="rows start-list">${names.map(name => `<li><button class="link go" data-watch="${esc(name)}"${off(switcher.pending)}>${esc(name)}</button></li>`).join('')}</ul>`
  const says = switcher.pending ? `Opening ${esc(switcher.pending)}…` : esc(switcher.note)
  const head = hasChat === null ? 'Checking the connection' : hasChat ? 'Tiny PM is connected' : 'No chat is connected yet'
  return `<div class="start">
    <section><h2>${head}</h2>
      <p>You work with Claude in Claude Code. This page shows what your chats are doing, what they made and what needs your decision.</p>
      <ol class="how">
        <li>Tell Claude what you want, in a Claude Code chat.${hasChat === false ? ' Type <code>/tiny-pm</code> in a chat to connect it, or send the message below.' : ''}</li>
        <li>Follow the work here. Open any agent to see what it made.</li>
        <li>Answer here or in the chat. A button here goes to the chat that works on the same project.</li>
      </ol>
      <p>Keep this page open in any browser on this Mac: <code>${esc(location.host)}</code> <button class="link go" data-copy-text="${esc(location.origin)}">Copy address</button><br>Each tab stays on its own project, also when you close the chat.</p></section>
    <section><h3>Start a new project</h3>
      <p>${hasChat ? 'If you already told Claude what you want to build, continue in that chat: the project appears here once its folder is created. Otherwise, send this message.' : 'Send this message in a Claude Code chat.'} Claude asks what you want to build, and creates nothing until you agree.</p>
      <blockquote>${esc(FIRST_MESSAGE)}</blockquote>
      <button class="btn main" data-copy-text="${esc(FIRST_MESSAGE)}">Copy message</button></section>
    ${startList === null ? '' : `<section><h3>Open an existing project</h3>
      ${startList.length ? `<p>Git projects in <code>${esc(startFolder)}</code>, newest work first.</p>${rows(startList.slice(0, NEWEST))}
      ${startList.length > NEWEST ? `<details ${keep('start-all')}><summary class="link">Show ${startList.length - NEWEST} more</summary>${rows(startList.slice(NEWEST))}</details>` : ''}`
      : `<p>None found. Tiny PM looks for Git projects in <code>${esc(startFolder)}</code>.</p>`}
      <p class="meta" role="status">${says}</p></section>`}
  </div>`
}

function drawStart() {
  void loadStart()
  fill('bar', '<div class="bar-name"><h1>Tiny PM</h1></div>')
  fill('body', startPage())
}

// Which rows Now has, or which findings are open on Tests, without what they say. What was drawn is kept: an answer that is on its way still stands on the page.
let rowsDrawn = ''
function rowsOf(state) {
  if (page() === 'tests') return JSON.stringify([state.scan.project, (state.tests?.failures ?? []).map(one => [one.id, isOpenFinding(one)])])
  if (page() !== 'now') return ''
  const posts = state.posts.filter(post => !skipped.has(post.id)), work = openWork(state, posts)
  return JSON.stringify([state.scan.project, needsCount(work), work.decisions.map(post => post.id), work.notes.map(post => post.id), agentRows(state, work).map(row => row.tone === 'off')])
}

async function refresh() {
  if (switcher.want && Date.now() - switcher.since > SWITCH_WAIT_MS) stopSwitch('it took too long')
  else if (switcher.pending && Date.now() - switcher.sentAt > SWITCH_AGAIN_MS) void askSwitch(switcher.pending)
  tellWait()
  const old = document.querySelector('[data-age]')
  if (old && lastState) old.textContent = age(lastState.scan)
  try {
    const asked = tabProject
    const answer = await fetch(`state.json?project=${encodeURIComponent(asked)}&at=${Date.now()}`)
    // Nobody opened this project here yet: the server reads it. Without a project it is the first page.
    if (answer.status === 404 && asked && !switcher.pending && !switcher.note) return void watch(asked)
    if (answer.status === 404 && !lastState) return isHeld() ? undefined : drawStart()
    const state = await answer.json()
    if (state.updatedAt === lastUpdate || isHeld()) return
    // She picked another project while this was on its way.
    if (asked !== tabProject || (switcher.want && state.scan.project !== switcher.want)) return
    stayWith(state.scan.project, false)
    // Going back leaves a short while in which the project she left can still arrive.
    if (switcher.want && (switcher.pending || Date.now() - switcher.since > 8000)) switcher.want = null
    lastUpdate = state.updatedAt
    lastState = withReadings(withNewNames(state))
    // A row that comes or goes moves everything under it. A press that began meanwhile is let through first.
    if (rowsDrawn && rowsDrawn !== rowsOf(lastState)) smooth(() => (isHeld() ? (lastUpdate = 0) : draw(lastState)), page() === 'now')
    else draw(lastState)
  } catch {
    if (!lastState) fill('body', '<p class="empty">The project could not be read. Trying again.</p>')
  }
}

// "toggle" does not bubble, so it is caught on the way down.
document.addEventListener('toggle', event => {
  const key = event.target.dataset?.keep
  if (!key) return
  // The first one opens by itself, so only closing it is hers to remember.
  if (event.target.dataset.first !== undefined) return event.target.open ? shut.delete(key) : shut.add(key)
  if (event.target.open) opened.add(key)
  else opened.delete(key)
}, true)

window.addEventListener('resize', () => markTab(true))
document.fonts?.ready.then(() => markTab(true))
window.addEventListener('hashchange', () => {
  if (!lastState) return
  const view = location.hash.split('/')[1]
  if (page() === 'review') memory.view = VIEWS.includes(view) ? view : VIEWS[0]
  if (shown !== place()) smooth(() => draw(lastState))
  else draw(lastState)
})

// Tell the Coordinator which button was pressed. True only when a chat is there to take it.
async function send(button) {
  const { act, post, choice } = button.dataset
  if (!act) return false
  const body = { kind: act }
  if (post) body.postId = post
  if (choice !== undefined) body.choice = Number(choice)
  if (button.dataset.text) body.text = button.dataset.text
  if (button.dataset.moves) body.moves = JSON.parse(button.dataset.moves)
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
  const opener = event.target.closest('[data-switch]')
  if (opener) {
    const isInBar = opener.dataset.switch === 'bar'
    switcher.isOpen = !switcher.isOpen || switcher.isInBar !== isInBar
    switcher.isInBar = isInBar
    switcher.note = ''
    return redrawTop('[data-switch]')
  }
  const row = event.target.closest('[data-watch]')
  if (row) return watch(row.dataset.watch)
  // A click anywhere else closes the project list, and still does what it was for.
  if (!event.target.closest('.pop')) closeSwitcher(false)
  const branch = event.target.closest('[data-branch]')
  if (branch) return pick(branch.dataset.branch)
  if (clickExplore(event.target) || clickPreview(event.target)) return
  const piece = event.target.closest('[data-part]')
  if (piece) return pickPart(piece.dataset.part)
  const button = event.target.closest('button')
  if (!button || button.disabled) return
  // While the panel is moving to another project, what is on screen is the old one: no press is sent about it.
  if (switcher.pending) return
  // The advice record is written by the Tiny PM mod when it accepts the press (choice, Do it, Not now),
  // never from here: two writers made two rows for one press.
  if (button.dataset.skip) {
    send(button)
    skipped.add(button.dataset.skip)
    localStorage.setItem(`skipped:${scope}`, JSON.stringify([...skipped]))
    if (lastState) smooth(() => draw(lastState), page() === 'now')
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
  const isCopied = !isSent && await copyText(WAKE + button.dataset.copy)
  const box = button.closest('.need-in, .tip-body, .test-acts')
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
    else if (act === 'task' || /^goal-/.test(post)) markSent(post, Date.now())
    else if (act === 'do' || act === 'part' || act === 'version' || act === 'undo' || act === 'shots' || act === 'compare') markSent(post, Date.now())
    else if (act === 'sync' || act === 'tidy') markSent(act, Date.now())
    // Later and Dismiss show in the list at once; a fix, a retest or a run rests until it has moved on.
    else if (['test', 'trial', 'pattern'].includes(act) || /^(fix|retest|guard|rule|propose|steps):/.test(post)) markSent(post, Date.now())
    if (button.dataset.formSend !== undefined) {
      // The box is gone with the words that were in it; only then is the page drawn anew.
      form = null
      document.activeElement?.blur()
      if (lastState) draw(lastState)
    }
  }
  const note = box?.querySelector('.copied')
  if (note) {
    note.textContent = !isSent ? (isCopied ? NO_CHAT : NOT_SENT) : act === 'explain' ? EXPLAINING : lastState?.isWorking ? SENT_BUSY : SENT
    // Nothing went anywhere: the words themselves are the only way left.
    if (!isSent && !isCopied) note.append(Object.assign(document.createElement('textarea'), { value: WAKE + button.dataset.copy, readOnly: true, rows: 4, ariaLabel: 'Request to copy' }))
    note.classList.remove('still')
    note.classList.add('on')
  } else if (isSent) {
    button.textContent = 'Sent'
  } else {
    const was = button.textContent
    button.textContent = isCopied ? 'Copied' : 'Not sent'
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
    const { hasChat: found, isElsewhere, running, canRead: reads, refused, chat = '', others: elsewhere = [] } = await (await fetch(`alive?project=${encodeURIComponent(tabProject)}${document.visibilityState === 'visible' ? '&looking' : ''}`)).json()
    // A press that is still on its way is marked as sent only after this.
    if (refused?.length && !isHeld()) unlock(refused)
    if (found === hasChat && Boolean(isElsewhere) === isPreview && (running ?? 0) === sessions && reads === canRead && chat === chatLink && String(elsewhere) === String(others)) return
    hasChat = found
    chatLink = chat
    others = elsewhere
    isPreview = Boolean(isElsewhere)
    sessions = running ?? 0
    canRead = reads
    if (lastState && !isHeld()) draw(lastState)
  } catch {
    // The server is restarting.
  }
}

// Back to the project this tab showed before.
window.addEventListener('popstate', () => { if (projectAsked() && projectAsked() !== tabProject && lastState) void watch(projectAsked()) })
isLoaded.then(refresh)
setInterval(refresh, 1000)
checkChat()
setInterval(checkChat, 2000)
loadReviews()
setInterval(loadReviews, 5000)
loadReadings()
setInterval(loadReadings, 2000)
loadOvernight()
setInterval(loadOvernight, 5000)
loadLessons()
setInterval(loadLessons, 5000)

// The page itself was changed: an open tab loads the new version by itself, never while she has the project list open.
let version = null
async function checkVersion() {
  try {
    const marks = await Promise.all(['app.js', 'agent.js', 'review.js', 'planned.js', 'index.html', 'design.js', 'verify.js', 'advice.js', 'ready.js', 'handoff.js', 'memory.js'].map(async file => (await fetch(file, { method: 'HEAD', cache: 'no-store' })).headers.get('last-modified')))
    const found = marks.join('|')
    if (version !== null && found !== version && !isHeld() && !switcher.isOpen && !switcher.pending) return location.reload()
    version ??= found
  } catch {
    // The server is restarting: the next check finds it.
  }
}
checkVersion()
setInterval(checkVersion, 5000)

// Moving between pages. Only the sidebar, a link or the browser's own back button changes the page; scrolling never does. A page opened again
// stands where it was left. A link to one thing on another page goes to that thing instead.
history.scrollRestoration = 'manual'
const place = () => (isFull() ? 'full' : page())
const isReload = performance.getEntriesByType('navigation')[0]?.type === 'reload'
const kept = isReload ? JSON.parse(sessionStorage.getItem('kept') ?? '{}') : {}
let shown = null
let aim = ''
const hold = () => { if (shown) kept[shown] = { y: Math.round(scrollY), ...(shown === 'git' ? { stage: stageAt() } : {}) } }
// Null at the newest end, so new changes on main come into view.
const stageAt = () => {
  const stage = document.querySelector('.stage')
  return stage && stage.scrollLeft + stage.clientWidth < stage.scrollWidth - 4 ? stage.scrollLeft : null
}
function leave(isOther) {
  if (isOther) for (const name of Object.keys(kept)) delete kept[name]
  if (isOther) shown = null
  else if (shown !== place()) hold()
  if (shown !== place()) document.getElementById('body').style.minHeight = ''
}
function arriveAt() {
  if (page() === 'review') holdDetail()
  const isTurned = shown !== place()
  if (!isTurned && !aim) return
  const was = kept[place()]
  if (isTurned && !aim) window.scrollTo({ top: was?.y ?? 0, behavior: 'instant' })
  restAsk()
  if (isTurned && !turning) rise(document.querySelector('#body > .sheet:not([hidden]) > *, #body > .review > section') ?? document.getElementById('body'))
  shown = place()
  if (!aim) return
  const target = aim === 'top' ? null : document.querySelector(aim)
  if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' })
  else if (isTurned) window.scrollTo({ top: 0, behavior: 'instant' })
  aim = ''
  restAsk()
}
function go(name, at = '', then = () => {}) {
  aim = at
  if (location.hash !== `#${addressOf(name)}`) history.pushState(null, '', `#${addressOf(name)}`)
  // What needs the new page, like the focus, comes in `then`: the page is drawn a moment later.
  if (lastState) smooth(() => { draw(lastState); then() })
}
window.addEventListener('pagehide', () => {
  hold()
  sessionStorage.setItem('kept', JSON.stringify(kept))
})

document.addEventListener('click', event => {
  if (!event.target.closest?.('[data-more-tips]')) return
  opened.add('more-tips')
  if (lastState) draw(lastState)
}, true)

document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href^="#"]')
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || !lastState) return
  // An entry of the sidebar brings the page back as it was; any other link is about something on it.
  const isEntry = Boolean(link.closest('.tabs'))
  const { pick: change, against: pair } = link.dataset
  if (change) pick(change)
  if (pair) {
    against.set(...pair.split('-').map(Number))
    opened.add(`compare-${pair.split('-')[0]}`)
  }
  const name = link.getAttribute('href').slice(1)
  if (!PAGES.includes(name)) return void (aim = isEntry ? '' : 'top')
  event.preventDefault()
  // The entry of the page on show goes back to its top.
  if (isEntry && page() === name && isSheets()) return window.scrollTo({ top: 0, behavior: isCalm.matches ? 'instant' : 'smooth' })
  go(name, isEntry ? '' : pair ? '.gcard.on .compare' : change ? '.gcard.on' : 'top')
})

// A text to take to a chat, when no chat is connected.
document.addEventListener('click', async event => {
  const button = event.target.closest?.('[data-copy-text]')
  if (!button || button.dataset.isBusy) return
  button.dataset.isBusy = '1'
  const was = button.textContent
  button.textContent = (await copyText(button.dataset.copyText)) ? 'Copied' : 'Couldn’t copy'
  setTimeout(() => {
    button.textContent = was
    delete button.dataset.isBusy
  }, 1800)
})
