// The Vibe Team page. It only reads state.json (written by the panel mod) and draws it.
// Buttons copy a sentence for Rachel to paste into the chat; nothing here changes a project.

const seen = new Set(JSON.parse(sessionStorage.getItem('seen') ?? '[]'))
const skipped = new Set(JSON.parse(localStorage.getItem('skipped') ?? '[]'))
let lastUpdate = 0

const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const clip = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text)
const day = date => {
  const parts = String(date).split('-')
  return parts.length === 3 ? `${Number(parts[1])}月${Number(parts[2])}日` : date
}
const shortBranch = branch => branch.replace(/^(claude|rachel)\//, '').replace(/-[0-9a-f]{6}$/, '')
const mark = (name, small = false) => `<svg class="mark${small ? ' small' : ''}"><use href="#m-${name}"/></svg>`

// A new item fades in once; one already shown stays put.
const fresh = id => (seen.has(id) ? '' : ' fade')
const remember = ids => {
  ids.forEach(id => seen.add(id))
  sessionStorage.setItem('seen', JSON.stringify([...seen]))
}

const roleName = { coordinator: 'Coordinator', consultant: '顾问', checker: 'Checker' }

function header(scan, stepNote) {
  const now = scan.steps.findIndex(step => !step.isDone)
  const steps = scan.steps
    .map((step, index) => {
      const state = step.isDone ? 'done' : index === now ? 'now' : ''
      return `<div class="step ${state}">${mark(step.isDone ? 'check' : index === now ? 'dot' : 'empty')}${esc(step.name)}</div>`
    })
    .join('')
  const note = now < 0 ? `${scan.steps.length} 步都做完了` : `第 ${now + 1} 步，共 ${scan.steps.length} 步 · ${esc(stepNote)}`
  return `
    <div class="card live"><div class="face">
      <span class="live-dot"></span>
      <span><span class="where">${esc(scan.project)} • main</span>&nbsp; 已上线 · ${esc(day(scan.live.date))}</span>
    </div></div>
    <div class="steps">${steps}</div>
    <div class="steps-note">${note}</div>`
}

function streamItem(post) {
  const who = `<div class="who">${roleName[post.role]} · ${post.kind === 'decision' ? '需要你决定' : '汇报'}</div>`
  if (post.kind !== 'decision') {
    return `<div class="${fresh(post.id).trim()}">${who}<div class="bubble">${esc(post.text)}</div></div>`
  }
  const advice = post.advice
    ? `<div class="advice">${mark('dot')}<span><b>顾问：</b><span class="why">${esc(post.advice)}</span></span></div>`
    : ''
  const choices = post.choices
    .map((choice, index) => `<button class="${index === 0 ? 'main' : ''}" data-copy="${esc(choice.copy)}" data-log="${esc(post.advice)}" data-decision="选了「${esc(choice.label)}」">${esc(choice.label)}</button>`)
    .join('')
  const explain = post.advice ? `<button class="quiet" data-copy="${esc(post.explain)}">Explain</button>` : ''
  return `
    <div class="decision${fresh(post.id)}">${who}
      <div class="card"><div class="face">
        <div class="q">${esc(post.text)}</div>
        ${advice}
        <div class="choices">${choices}${explain}</div>
        <div class="filled">已复制。粘贴到对话里，按发送才算数。</div>
      </div></div>
    </div>`
}

function noteItem(post) {
  return `
    <div class="note by-${post.role}${fresh(post.id)}">
      ${mark('dot')}
      <div class="note-body"><div class="t"><b>${roleName[post.role]}</b> · ${post.role === 'checker' ? '注意' : '建议'}</div>
        <p>${esc(post.text)}</p>
        <div class="note-actions">
          <button class="link" data-copy="${esc(post.doIt)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="照做">照做</button>
          <button class="link" data-skip="${esc(post.id)}" data-log="${post.role === 'consultant' ? esc(post.text) : ''}" data-decision="先不用">先不用</button>
          <button class="link" data-copy="${esc(post.explain)}">Explain</button>
        </div>
        <div class="filled">已复制。粘贴到对话里，按发送才算数。</div>
      </div>
    </div>`
}

function crew(helpers, checks) {
  const colours = ['h-a', 'h-b']
  const rows = helpers.slice(-5).map((helper, index) => {
    const kind = `${helper.type} ${helper.name}`.toLowerCase()
    const colour = /review|check|审|查/.test(kind) ? 'h-k' : /consult|advis|顾问/.test(kind) ? 'h-c' : colours[index % 2]
    const label = helper.type === 'general-purpose' || !helper.type ? `助手 ${index + 1}` : helper.type.replace('vibe-team:', '')
    return `
      <details class="agent-wrap">
        <summary class="agent${helper.isDone ? ' is-done' : ''}"><span class="dot ${colour}"></span><span class="name">${esc(clip(label, 10))}</span>
          <span class="doing">${esc(helper.name)}</span><span class="state">${helper.isDone ? '做完了' : '在干活'}</span></summary>
        <pre class="prompt">${esc(helper.prompt)}</pre>
      </details>`
  })
  const list = rows.length ? rows.join('') : `<p class="empty">现在没有助手在干活。Coordinator 派活以后会显示在这里。</p>`
  const chips = checks
    .map(check => `<span class="check ${check.tone}">${mark(check.tone === 'ok' ? 'check' : check.tone === 'bad' ? 'cross' : 'empty', true)}${esc(check.text)}</span>`)
    .join('')
  return `${list}<div class="checks">${chips}</div>`
}

// The branch drawing: main along the bottom, open work rising from it in S-curves.
function branches(scan) {
  const items = [
    ...scan.prs.filter(pr => !pr.isDraft).map(pr => ({ label: `#${pr.number} ${pr.title}`, kind: 'open', state: pr.hasConflict ? '有冲突' : '可以看了', isBad: pr.hasConflict })),
    ...scan.prs.filter(pr => pr.isDraft).map(pr => ({ label: `#${pr.number} ${pr.title}`, kind: 'draft', state: '草稿' })),
    ...scan.laptopOnly.map(item => ({ label: shortBranch(item.branch), kind: 'local', state: item.isOnGitHub ? '没开 PR' : '只在电脑上' })),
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
  const liveText = `${scan.live.pr ? `#${scan.live.pr} ` : ''}${liveMerge ? clip(shortBranch(liveMerge.branch), 18) + ' ' : ''}已上线`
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
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 ${height}" role="img" aria-label="${esc(scan.project)} 的分支图">
      <defs><linearGradient id="main-fade" gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="70" y2="0">
        <stop offset="0" style="stop-color:var(--main-line);stop-opacity:0"/><stop offset="1" style="stop-color:var(--main-line);stop-opacity:1"/>
      </linearGradient></defs>
      ${out}
    </svg>`
}

function rows(scan, copy) {
  const previews = scan.prs.filter(pr => pr.preview)
  const list = [`<div class="row"><span class="k">线上</span><span class="v">${scan.live.pr ? `#${esc(scan.live.pr)} · ` : ''}${esc(day(scan.live.date))}</span></div>`]
  if (previews.length) {
    list.push(`<div class="row"><span class="k">预览</span><span class="v">${previews.map(pr => `<a href="${esc(pr.preview)}" target="_blank" rel="noopener">#${pr.number} 看预览</a>`).join('　')}</span></div>`)
  }
  if (scan.laptopMain.behind > 0) {
    list.push(`<div class="row"><span class="k">电脑</span><span class="v">main 比 GitHub 旧 ${scan.laptopMain.behind} 步</span><button class="link" data-copy="${esc(copy.syncMain)}">更新</button></div>`)
  }
  const old = scan.cleanup.laptopBranches + scan.cleanup.githubBranches
  if (old > 0) {
    list.push(`<div class="row"><span class="k">旧的</span><span class="v">${old} 个已合并的分支可以清理</span><button class="link" data-copy="${esc(copy.tidy)}">清理</button></div>`)
  }
  return list.join('')
}

function draw(state) {
  const { scan } = state
  const posts = state.posts.filter(post => !skipped.has(post.id))
  const stream = posts.filter(post => post.kind !== 'note')
  const notes = posts.filter(post => post.kind === 'note')
  document.getElementById('app').innerHTML = `
    ${header(scan, state.stepNote)}
    <section><h2>Coordinator</h2><div class="stream">${stream.map(streamItem).join('')}</div></section>
    <section class="notes"><h2>建议和提醒</h2>
      ${notes.map(noteItem).join('') || '<p class="empty">现在没有要提醒的。</p>'}
      <p class="source">顾问的依据：技巧库 ${scan.library.total} 条${scan.library.drafts ? `，其中 ${scan.library.drafts} 条是草稿` : ''}。</p>
    </section>
    <section class="crew"><h2>正在干活</h2>${crew(state.helpers, state.checks)}</section>
    <section class="git"><h2>GitHub · Vercel</h2>${branches(scan)}<div class="rows">${rows(scan, state.copy)}</div></section>`
  remember(posts.map(post => post.id))
}

async function refresh() {
  try {
    const state = await (await fetch(`state.json?${Date.now()}`)).json()
    if (state.updatedAt === lastUpdate) return
    lastUpdate = state.updatedAt
    draw(state)
  } catch {
    if (!lastUpdate) document.getElementById('app').innerHTML = '<p class="empty">还没有读到项目的状态。在对话里打开 Vibe Team 面板后，这里会自己出现。</p>'
  }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button')
  if (!button) return
  if (button.dataset.log) {
    fetch('log', { method: 'POST', body: JSON.stringify({ advice: button.dataset.log, decision: button.dataset.decision }) }).catch(() => null)
  }
  if (button.dataset.skip) {
    skipped.add(button.dataset.skip)
    localStorage.setItem('skipped', JSON.stringify([...skipped]))
    lastUpdate = 0
    refresh()
    return
  }
  if (!button.dataset.copy) return
  await navigator.clipboard.writeText(button.dataset.copy).catch(() => null)
  const box = button.closest('.face, .note-body')
  if (button.parentElement.classList.contains('choices') && !button.classList.contains('quiet')) {
    box.querySelectorAll('.choices button').forEach(other => other.classList.remove('picked', 'main'))
    button.classList.add('picked')
  }
  const hint = box?.querySelector('.filled')
  if (hint) hint.classList.add('on')
  else {
    const was = button.textContent
    button.textContent = '已复制'
    setTimeout(() => (button.textContent = was), 1600)
  }
})

refresh()
setInterval(refresh, 3000)
