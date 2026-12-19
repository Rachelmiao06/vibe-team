// The Vibe Team page. It only reads state.json (written by the panel mod) and draws it.
// Buttons send Rachel's choice to the Coordinator (POST act); if the server is down they copy a sentence
// for her to paste into the chat instead. Nothing here changes a project.

const seen = new Set(JSON.parse(sessionStorage.getItem('seen') ?? '[]'))
const skipped = new Set(JSON.parse(localStorage.getItem('skipped') ?? '[]'))
// What was already sent this session, so a redraw keeps the buttons pressed: post id -> choice index or 'do'.
const sent = new Map(JSON.parse(sessionStorage.getItem('sent') ?? '[]'))
const SENT = 'Sent to the Coordinator.'
const COPIED = 'Copied. Paste it into the chat and press send.'
const off = isOff => (isOff ? ' disabled' : '')
const hint = id => `<div class="copied${sent.has(id) ? ' on still' : ''}">${sent.has(id) ? SENT : COPIED}</div>`
const PAGES = ['now', 'team', 'project']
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
const page = () => (PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'now')

// A new item fades in once; one already shown stays put.
const fresh = id => (seen.has(id) ? '' : ' fade')
const remember = ids => {
  ids.forEach(id => seen.add(id))
  sessionStorage.setItem('seen', JSON.stringify([...seen]))
}

const roleName = { coordinator: 'Coordinator', consultant: 'Consultant', checker: 'Checker' }
const roleIcon = { coordinator: 'note', consultant: 'star', checker: 'shield' }

function strip(scan, stepNote) {
  const now = scan.steps.findIndex(step => !step.isDone)
  const steps = scan.steps
    .map((step, index) => {
      const state = step.isDone ? 'done' : index === now ? 'now' : ''
      return `<div class="step ${state}"><i>${step.isDone ? '<svg><use href="#i-check"/></svg>' : ''}</i>${esc(step.name)}</div>`
    })
    .join('')
  const note = now < 0 ? `All ${scan.steps.length} steps done` : `Step ${now + 1} of ${scan.steps.length} · ${esc(stepNote)}`
  return `
    <div class="top">
      <div class="live"><span class="live-dot"></span><span class="where">${esc(scan.project)}</span><span class="sep"></span><span class="where">main</span>
        <span>is live · ${esc(day(scan.live.date))}</span></div>
      <div class="progress"><div class="steps">${steps}</div><div class="meta">${note}</div></div>
    </div>`
}

function tabs(counts) {
  const label = { now: 'Now', team: 'Team', project: 'Project' }
  return `<nav class="tabs">${PAGES.map(name => `<a href="#${name}" class="${name === page() ? 'on' : ''}">${label[name]}${counts[name] ? `<span>${counts[name]}</span>` : ''}</a>`).join('')}</nav>`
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
  const tech = post.detail ? `<details class="tech"><summary>${chev}Technical details</summary><p>${esc(post.detail)}</p></details>` : ''
  return `
    <div class="card${isMain ? fresh(post.id) : ''}">
      <div class="needs">Needs your decision</div>
      <div class="q">${esc(post.text)}</div>
      ${post.context ? `<div class="ctx">${esc(post.context)}</div>` : ''}
      ${recommend}
      <div class="choices">${choices}<button class="btn ghost"${off(isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">${icon('help')}Explain</button></div>
      ${hint(post.id)}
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
        <div><div class="name">Coordinator<span class="meta">${esc(clock(updatedAt))}</span></div>${bubbles || '<div class="bubble">Nothing new since you last looked.</div>'}</div></div>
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
          <button class="link go"${off(isSent)} data-act="do" data-post="${esc(post.id)}" data-copy="${esc(post.doIt)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Do it">Do it</button>
          <button class="link"${off(isSent)} data-act="skip" data-post="${esc(post.id)}" data-skip="${esc(post.id)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Not now">Not now</button>
          <button class="link"${off(isSent)} data-act="explain" data-post="${esc(post.id)}" data-copy="${esc(post.explain)}">Explain</button>
        </div>
        ${hint(post.id)}
      </div>
    </div>`
}

function advice(notes, library) {
  const shown = notes.slice(0, 2)
  const hidden = notes.slice(2)
  const more = hidden.length ? `<details class="more"><summary>${chev}View ${hidden.length} more</summary>${hidden.map(tip).join('')}</details>` : ''
  return `
    <section>
      <h2>Advice and reminders<span class="count">${notes.length || ''}</span></h2>
      ${shown.map(tip).join('') || '<p class="empty">Nothing to flag right now.</p>'}
      ${more}
      <div class="library">${icon('book')}Techniques library · ${library.total} entries${library.drafts ? ` · ${library.drafts} drafts` : ''}</div>
    </section>`
}

function team(helpers, checks) {
  const colours = ['w-a', 'w-b']
  const rows = helpers.slice(-6).map((helper, index) => {
    const kind = `${helper.type} ${helper.name}`.toLowerCase()
    const colour = /review|check/.test(kind) ? 'w-k' : /consult|advis/.test(kind) ? 'w-c' : colours[index % 2]
    const label = helper.type === 'general-purpose' || !helper.type ? `Helper ${index + 1}` : helper.type.replace('vibe-team:', '')
    return `
      <details class="worker${helper.isDone ? ' is-done' : ''}">
        <summary><span class="dot ${colour}"></span><span class="who">${esc(label)}</span><span class="doing">${esc(helper.name)}</span>
          <span class="state ${helper.isDone ? 'done' : 'working'}">${helper.isDone ? 'done' : 'working'}</span>${chev}</summary>
        <pre class="told">${esc(helper.prompt)}</pre>
      </details>`
  })
  const marks = { ok: 'check', bad: 'cross', run: 'ring' }
  return `
    <section class="narrow">
      <h2>Working now</h2>
      ${rows.join('') || '<p class="empty">No helpers are working right now. They appear here when the Coordinator hands out work.</p>'}
      <h2 class="sub">Checks</h2>
      <div class="checks">${checks.map(check => `<div class="check ${check.tone}">${icon(marks[check.tone])}${esc(check.text)}</div>`).join('')}</div>
    </section>`
}

// The Project page: main along the bottom, merged work as small arches on it, open work rising and running on.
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
    const isLive = String(merge.pr) === String(scan.live.pr)
    out += `<path class="arch draw" pathLength="1" style="animation-delay:${0.04 * index}s" d="M${x - 46} ${main} V${main - 20} Q${x - 46} ${main - 30} ${x - 36} ${main - 30} H${x - 10} Q${x} ${main - 30} ${x} ${main - 20} V${main}"/>`
    out += isLive
      ? `<circle class="halo" cx="${x}" cy="${main}" r="11"/><circle class="core" cx="${x}" cy="${main}" r="4.5"/>`
      : `<rect class="node" x="${x - 3.5}" y="${main - 3.5}" width="7" height="7" rx="1.5"/>`
    out += `<text class="t mid ${isLive ? 'live' : 'name'}" x="${x}" y="${main + 24}">${isLive ? 'Live' : `#${esc(merge.pr)}`}</text>`
    out += `<text class="t mid faint" x="${x}" y="${main + 39}">${esc(clip(shortBranch(merge.branch), 16))}</text><text class="t mid faint" x="${x}" y="${main + 53}">${esc(day(merge.date))}</text>`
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
  const facts = [
    scan.laptopMain.behind > 0 ? `<div class="fact"><span class="k">Laptop</span><span class="v">${scan.laptopMain.behind} steps behind GitHub</span><button class="link go"${off(sent.has('sync'))} data-act="sync" data-copy="${esc(copy.syncMain)}">${sent.has('sync') ? 'Sent' : 'Update'}</button></div>` : '',
    old > 0 ? `<div class="fact"><span class="k">Old branches</span><span class="v">${old} already merged, safe to clean up</span><button class="link go"${off(sent.has('tidy'))} data-act="tidy" data-copy="${esc(copy.tidy)}">${sent.has('tidy') ? 'Sent' : 'Clean up'}</button></div>` : '',
  ]
  return `
    <section class="git">
      <div class="git-head"><h2>${icon('branch')}GitHub · Vercel</h2>${errors}</div>
      <div class="stage" data-picked="${esc(picked ?? '')}">${graph(scan, items)}</div>
      <div class="bcards">${items.map(branchCard).join('')}</div>
      <div class="facts narrow">${facts.join('')}</div>
    </section>`
}

function pick(id) {
  picked = id
  document.querySelectorAll('.br, .bcard').forEach(node => node.classList.toggle('on', (node.dataset.branch ?? node.dataset.for) === id))
  document.querySelector('.errs')?.removeAttribute('open')
}

function draw(state) {
  const { scan } = state
  const posts = state.posts.filter(post => !skipped.has(post.id))
  const notes = posts.filter(post => post.kind === 'note' && !post.answered)
  const counts = {
    now: posts.filter(post => post.kind === 'decision' && !post.answered).length,
    team: state.helpers.filter(helper => !helper.isDone).length,
    project: 0,
  }
  const lead = posts.find(post => post.kind === 'decision' && !post.answered)
  const focusPr = Number((lead?.detail ?? '').match(/#(\d+)/)?.[1] ?? 0)
  const body = {
    now: () => `<div class="grid">${coordinator(posts, state.updatedAt)}${advice(notes, scan.library)}</div>`,
    team: () => team(state.helpers, state.checks),
    project: () => project(scan, state.copy, focusPr),
  }[page()]()
  document.getElementById('app').innerHTML = `${strip(scan, state.stepNote)}${tabs(counts)}${body}`
  remember(posts.map(post => post.id))
  // Once the Coordinator has answered a post, its sent mark is no longer needed.
  state.posts.filter(post => post.answered).forEach(post => sent.delete(post.id))
  if (page() === 'project') {
    if (picked) pick(picked)
    // Start at the newest end; older history is a scroll to the left.
    const stage = document.querySelector('.stage')
    stage.scrollLeft = stage.scrollWidth
    stage.addEventListener('scroll', () => stage.classList.toggle('at-start', stage.scrollLeft < 4), { passive: true })
    stage.classList.toggle('at-start', stage.scrollLeft < 4)
  }
}

async function refresh() {
  try {
    const state = await (await fetch(`state.json?${Date.now()}`)).json()
    if (state.updatedAt === lastUpdate) return
    lastUpdate = state.updatedAt
    lastState = state
    draw(state)
  } catch {
    if (!lastState) document.getElementById('app').innerHTML = '<p class="empty">No project state yet. It appears here once the Vibe Team panel is open in the chat.</p>'
  }
}

window.addEventListener('hashchange', () => lastState && draw(lastState))

// Tell the Coordinator which button was pressed. True only when the server took it.
async function send(button) {
  const { act, post, choice } = button.dataset
  if (!act) return false
  const body = { kind: act }
  if (post) body.postId = post
  if (act === 'choice') body.choice = Number(choice)
  try {
    const answer = await fetch('act', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(3000) })
    return answer.ok
  } catch {
    return false
  }
}

const markSent = (key, value) => {
  sent.set(key, value)
  sessionStorage.setItem('sent', JSON.stringify([...sent]))
}

document.addEventListener('click', async event => {
  const branch = event.target.closest('[data-branch]')
  if (branch) return pick(branch.dataset.branch)
  const button = event.target.closest('button')
  if (!button || button.disabled) return
  if (button.dataset.log) {
    fetch('log', { method: 'POST', body: JSON.stringify({ advice: button.dataset.log, decision: button.dataset.decision }) }).catch(() => null)
  }
  if (button.dataset.skip) {
    send(button)
    skipped.add(button.dataset.skip)
    localStorage.setItem('skipped', JSON.stringify([...skipped]))
    if (lastState) draw(lastState)
    return
  }
  if (!button.dataset.copy) return
  const { act, post } = button.dataset
  const isSent = await send(button)
  if (!isSent) await navigator.clipboard.writeText(button.dataset.copy).catch(() => null)
  const box = button.closest('.card, .tip-body')
  const isChoice = button.classList.contains('btn') && !button.classList.contains('ghost')
  if (isChoice) {
    box.querySelectorAll('.btn').forEach(other => other.classList.remove('picked', 'main'))
    button.classList.add('picked')
  }
  if (isSent) {
    // An answer closes the whole item; asking for an explanation only rests that one button.
    if (act === 'explain') button.disabled = true
    else if (box) box.querySelectorAll('button').forEach(other => (other.disabled = true))
    else button.disabled = true
    if (act === 'choice') markSent(post, Number(button.dataset.choice))
    else if (act === 'do') markSent(post, 'do')
    else if (act === 'sync' || act === 'tidy') markSent(act, true)
  }
  const note = box?.querySelector('.copied')
  if (note) {
    note.textContent = isSent ? SENT : COPIED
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

refresh()
setInterval(refresh, 3000)
