// The Vibe Team page. It only reads state.json (written by the panel mod) and draws it.
// Buttons copy a sentence for Rachel to paste into the chat; nothing here changes a project.

const seen = new Set(JSON.parse(sessionStorage.getItem('seen') ?? '[]'))
const skipped = new Set(JSON.parse(localStorage.getItem('skipped') ?? '[]'))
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
  const choices = post.choices
    .map((choice, index) => `<button class="btn ${index === 0 ? 'main' : ''}" data-copy="${esc(choice.copy)}" data-log="${esc(post.advice)}" data-decision="Chose: ${esc(choice.label)}">${esc(choice.label)}</button>`)
    .join('')
  const tech = post.detail ? `<details class="tech"><summary>${chev}Technical details</summary><p>${esc(post.detail)}</p></details>` : ''
  return `
    <div class="card${isMain ? fresh(post.id) : ''}">
      <div class="needs">Needs your decision</div>
      <div class="q">${esc(post.text)}</div>
      ${post.context ? `<div class="ctx">${esc(post.context)}</div>` : ''}
      ${recommend}
      <div class="choices">${choices}<button class="btn ghost" data-copy="${esc(post.explain)}">${icon('help')}Explain</button></div>
      <div class="copied">Copied. Paste it into the chat and press send.</div>
      ${tech}
    </div>`
}

function coordinator(posts, updatedAt) {
  const reports = posts.filter(post => post.kind === 'report').slice(-2)
  const decisions = posts.filter(post => post.kind === 'decision')
  const [first, ...rest] = decisions
  const bubbles = reports.map(post => `<div class="bubble${fresh(post.id)}">${esc(post.text)}</div>`).join('')
  const next = rest.length
    ? `<details class="upnext"><summary><b>Up next · ${rest.length}</b><span class="first">${esc(rest[0].text)}</span>${chev}</summary>${rest.map(post => decision(post, false)).join('')}</details>`
    : ''
  return `
    <section>
      <div class="speaker"><div class="avatar">C</div>
        <div><div class="name">Coordinator<span class="meta">${esc(clock(updatedAt))}</span></div>${bubbles || '<div class="bubble">Nothing new since you last looked.</div>'}</div></div>
      ${first ? decision(first, true) : '<p class="empty">No decisions are waiting for you.</p>'}
      ${next}
    </section>`
}

function tip(post) {
  return `
    <div class="tip by-${post.role}${fresh(post.id)}">
      <div class="badge">${icon(roleIcon[post.role])}</div>
      <div class="tip-body">
        <div class="role">${roleName[post.role]}</div>
        <div class="title">${esc(post.text)}</div>
        ${post.context ? `<div class="soft">${esc(post.context)}</div>` : ''}
        ${post.source ? `<div class="source">${icon('book')}${esc(post.source)}</div>` : ''}
        <div class="acts">
          <button class="link go" data-copy="${esc(post.doIt)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Do it">Do it</button>
          <button class="link" data-skip="${esc(post.id)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="Not now">Not now</button>
          <button class="link" data-copy="${esc(post.explain)}">Explain</button>
        </div>
        <div class="copied">Copied. Paste it into the chat and press send.</div>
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

// The branch drawing: main along the bottom with what was merged, open work rising from it.
function graph(scan) {
  const items = [
    ...scan.prs.filter(pr => !pr.isDraft).map(pr => ({ label: headline(pr.title), kind: 'open', state: pr.hasConflict ? 'Conflict' : 'Ready', isBad: pr.hasConflict })),
    ...scan.prs.filter(pr => pr.isDraft).map(pr => ({ label: headline(pr.title), kind: 'draft', state: 'Draft' })),
    ...scan.laptopOnly.map(item => ({ label: shortBranch(item.branch), kind: 'local', state: item.isOnGitHub ? 'No PR yet' : 'Laptop only' })),
  ].slice(0, 6)
  const main = 84 + 36 * items.length
  const height = main + 92
  const merges = [...scan.recentMerges].slice(0, 4).reverse()
  let out = `<path class="ln main" d="M8 ${main} H392"/>`
  merges.forEach((merge, index) => {
    const x = 378 - 50 * (merges.length - index)
    out += `<path class="ln merged" pathLength="1" style="animation-delay:${0.1 * (index + 1)}s" d="M${x} ${main} C${x + 12} ${main} ${x + 12} ${main - 30} ${x + 24} ${main - 30} H${x + 26} C${x + 38} ${main - 30} ${x + 38} ${main} ${x + 50} ${main}"/>`
    out += `<text class="lbl num" x="${x + 25}" y="${main - 41}">#${esc(merge.pr)}</text>`
  })
  items.forEach((item, index) => {
    const y = main - 78 - 36 * index
    const start = 104 - 16 * index
    const tone = item.isBad ? 'conflict' : item.kind
    out += `<path class="ln ${item.kind}" pathLength="1" style="animation-delay:${0.5 + 0.1 * index}s" d="M${start} ${main} C${start + 26 + 4 * index} ${main} ${start + 24 + 4 * index} ${y} ${start + 50 + 8 * index} ${y} H410"/>`
    out += `<circle class="pt ${tone}" cx="410" cy="${y}" r="${item.kind === 'draft' ? 5.5 : 6.5}"/>`
    out += `<text class="lbl" x="166" y="${y - 12}">${esc(clip(item.label, 22))}</text><text class="lbl state ${item.isBad ? 'conflict' : ''}" x="398" y="${y - 12}">${esc(item.state)}</text>`
  })
  const liveMerge = scan.recentMerges.find(merge => String(merge.pr) === String(scan.live.pr))
  const liveText = `${scan.live.pr ? `#${scan.live.pr} ` : ''}${liveMerge ? clip(shortBranch(liveMerge.branch), 18) + ' ' : ''}is live`
  const width = [...liveText].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? 13.5 : 7.2), 0)
  const left = Math.min(411 - width - 18, 360)
  out += `
    <circle class="halo" cx="392" cy="${main}" r="17" style="transform-origin:392px ${main}px"/>
    <circle class="core" cx="392" cy="${main}" r="7"/>
    <text class="lbl time" x="392" y="${main + 33}">${esc(day(scan.live.date))}</text>
    <g class="live-pill">
      <path d="M${left} ${main + 48} H384 L392 ${main + 40} L400 ${main + 48} H411 a17 17 0 0 1 0 34 H${left} a17 17 0 0 1 0 -34 Z"/>
      <circle cx="${left + 5}" cy="${main + 65}" r="4.5"/>
      <text x="${left + 18}" y="${main + 69.5}">${esc(liveText)}</text>
    </g>`
  return `
    <svg class="graph" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 ${height}" role="img" aria-label="${esc(scan.project)} branches">
      <defs><linearGradient id="main-fade" gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="70" y2="0">
        <stop offset="0" style="stop-color:var(--main-line);stop-opacity:0"/><stop offset="1" style="stop-color:var(--main-line);stop-opacity:1"/>
      </linearGradient></defs>
      ${out}
    </svg>`
}

function project(scan, copy) {
  const previews = scan.prs.filter(pr => pr.preview)
  const old = scan.cleanup.laptopBranches + scan.cleanup.githubBranches
  const facts = [
    `<div class="fact"><span class="k">Live</span><span class="v">${scan.live.pr ? `#${esc(scan.live.pr)}, ` : ''}since ${esc(day(scan.live.date))}</span></div>`,
    previews.length ? `<div class="fact"><span class="k">Previews</span><span class="v">${previews.map(pr => `<a href="${esc(pr.preview)}" target="_blank" rel="noopener">${esc(headline(pr.title))} ↗</a>`).join('')}</span></div>` : '',
    scan.laptopMain.behind > 0 ? `<div class="fact"><span class="k">Laptop</span><span class="v">${scan.laptopMain.behind} steps behind GitHub</span><button class="link go" data-copy="${esc(copy.syncMain)}">Update</button></div>` : '',
    old > 0 ? `<div class="fact"><span class="k">Old branches</span><span class="v">${old} already merged, safe to clean up</span><button class="link go" data-copy="${esc(copy.tidy)}">Clean up</button></div>` : '',
  ]
  return `
    <section class="git narrow">
      <h2>${icon('branch')}GitHub · Vercel</h2>
      ${graph(scan)}
      <div class="facts">${facts.join('')}</div>
    </section>`
}

function draw(state) {
  const { scan } = state
  const posts = state.posts.filter(post => !skipped.has(post.id))
  const notes = posts.filter(post => post.kind === 'note')
  const counts = {
    now: posts.filter(post => post.kind === 'decision').length,
    team: state.helpers.filter(helper => !helper.isDone).length,
    project: 0,
  }
  const body = {
    now: () => `<div class="grid">${coordinator(posts, state.updatedAt)}${advice(notes, scan.library)}</div>`,
    team: () => team(state.helpers, state.checks),
    project: () => project(scan, state.copy),
  }[page()]()
  document.getElementById('app').innerHTML = `${strip(scan, state.stepNote)}${tabs(counts)}${body}`
  remember(posts.map(post => post.id))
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

document.addEventListener('click', async event => {
  const button = event.target.closest('button')
  if (!button) return
  if (button.dataset.log) {
    fetch('log', { method: 'POST', body: JSON.stringify({ advice: button.dataset.log, decision: button.dataset.decision }) }).catch(() => null)
  }
  if (button.dataset.skip) {
    skipped.add(button.dataset.skip)
    localStorage.setItem('skipped', JSON.stringify([...skipped]))
    if (lastState) draw(lastState)
    return
  }
  if (!button.dataset.copy) return
  await navigator.clipboard.writeText(button.dataset.copy).catch(() => null)
  const box = button.closest('.card, .tip-body')
  if (button.classList.contains('btn') && !button.classList.contains('ghost')) {
    box.querySelectorAll('.btn').forEach(other => other.classList.remove('picked', 'main'))
    button.classList.add('picked')
  }
  const hint = box?.querySelector('.copied')
  if (hint) hint.classList.add('on')
  else {
    const was = button.textContent
    button.textContent = 'Copied'
    setTimeout(() => (button.textContent = was), 1600)
  }
})

refresh()
setInterval(refresh, 3000)
