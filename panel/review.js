// Human Review: a result that an agent handed over, shown first and largest, with one box for what you would like to change. It lies over the
// page like an agent does (agent.js), at #now/review/<id>, and shows files the same way. What is said here is kept by the server, with the
// version it was said about; "Looks good" is a yes to the design of exactly that version and to nothing else.

let looksKnown = { project: '', list: [] }
let looksText = ''
const reviewIn = () => {
  const [name, kind, id] = location.hash.slice(1).split('/')
  return name === 'now' && kind === 'review' && id ? decodeURIComponent(id) : ''
}
const reviewLink = id => `#now/review/${encodeURIComponent(id)}`
const looksOf = state => (looksKnown.project === state?.scan.project ? looksKnown.list : [])
const newest = one => one.versions.at(-1)
const lastSaid = one => newest(one).answers.at(-1)
// The yes no longer covers it: its files changed, or they are gone and nobody can tell.
const isPast = one => one.stands === 'changed' || one.stands === 'lost'
// Not answered yet, or no longer covered by the yes.
const isToReview = one => one.stands === 'ready' || isPast(one)
const toReview = state => looksOf(state).filter(isToReview)

async function loadLooks() {
  if (!lastState || document.visibilityState !== 'visible') return
  const project = lastState.scan.project
  try {
    const text = await (await fetch(`looks.json?project=${encodeURIComponent(project)}`)).text()
    if (text !== looksText || looksKnown.project !== project) {
      const { project: about, reviews: list } = JSON.parse(text)
      if (about !== lastState?.scan.project || isHeld()) return
      looksText = text
      looksKnown = { project: about, list }
      draw(lastState)
    }
    if (reviewIn()) await askLive(project, reviewIn())
  } catch {
    // The server is restarting: the next round asks again.
  }
}

// Which reviews of this page have an app that answers now. Only the server asks, and only at the address that was handed over.
const liveNow = new Map()
async function askLive(project, id) {
  const one = looksOf(lastState).find(other => other.id === id)
  if (!one || !newest(one).address) return
  const { isUp } = await (await fetch(`look-up.json?project=${encodeURIComponent(project)}&id=${encodeURIComponent(id)}`)).json()
  if (liveNow.get(id) === isUp) return
  liveNow.set(id, isUp)
  draw(lastState)
}

/** The goals, with a mark on each part whose result you asked to see before it is used. Only what comes after that part waits. */
function markLooks(state) {
  if (!outcome || looksKnown.project !== state.scan.project) return state
  const waits = looksOf(state).filter(one => one.isRequired && one.part && one.stands !== 'approved').map(one => ({ id: one.id, ...one.part }))
  const goals = outcome.withLooks(state.goals ?? [], waits)
  return goals === state.goals ? state : { ...state, goals }
}

// --- On Now ---

/** Your last words about it: on the page, or in the chat when the agent brought them along. */
function wordsBefore(one) {
  const version = newest(one)
  if (version.said) return [{ text: version.said }]
  const told = one.versions.slice(0, -1).findLast(old => old.answers.some(answer => answer.say === 'feedback'))
  return told ? told.answers.filter((answer, index, all) => answer.say === 'feedback' && !all.slice(index + 1).some(later => later.text === answer.text)) : []
}

/** What nobody checked, in words. A check never stands for another one. */
function unchecked({ checks }) {
  return [!checks?.works && 'whether it works', !checks?.facts && 'whether its facts are right', !checks?.expert && 'what an expert says'].filter(Boolean).join(', ')
}

// What became of the words that were sent. Nothing is called done before the new version is here.
function wentWhere(one) {
  const said = lastSaid(one)
  if (!said.isSent) return ['Not sent', 'bad', copiedNow.get(one.id) ?? 'No chat took it. Copy it and paste it into a chat.']
  const request = requestOf(`review-${one.id}`)
  if (!request || request.at < said.at) return Date.now() - said.at < SURE_MS ? ['Sent', 'on', 'Waiting for the chat to receive it.'] : ['Sent', 'wait', 'Not confirmed. Check the chat.']
  const [word, tone, why] = howFar(request)
  if (request.state === 'started' && tone === 'on') return ['Being worked on', 'on', why]
  if (request.state === 'completed') return ['No new version', 'wait', `The main agent reported it as done and handed over nothing new. ${request.note ?? ''}`.trim()]
  return [word, tone, why]
}

const lookButton = (one, label) => `<a class="btn small look" href="${reviewLink(one.id)}">${label}</a>`

/** The results that wait for you, under "Needs you". One item for each result, also when it comes back changed. */
function reviewRows(state) {
  const ready = toReview(state), later = looksOf(state).filter(one => one.stands === 'later')
  if (!ready.length && !later.length) return ''
  const row = one => {
    const version = newest(one), before = wordsBefore(one)
    const note = one.stands === 'changed' ? 'You said it looks good. Its files changed after that.' : one.stands === 'lost' ? 'You said it looks good. Its files are gone, so later changes cannot be seen.' : one.stands === 'later' ? 'You have not said yes or no.' : before.length ? `You said: “${clip(before.at(-1).text, 140)}”` : version.changed[0] ?? ''
    return taskRow(version.title, `${one.isRequired ? 'You asked to see it before it is used. ' : ''}${note}`, lookButton(one, 'Take a look'), sign('you'))
  }
  return `<div class="group to-review">${ready.length ? `<h3>Ready for you to review<span class="count">${ready.length}</span></h3><ol class="rows list">${ready.map(row).join('')}</ol>` : ''}
    ${later.length ? `<details class="more" ${keep('review-later')}><summary>${chev}Saved for later<span class="count">${later.length}</span></summary><ol class="rows list">${later.map(row).join('')}</ol></details>` : ''}</div>`
}

/** What you asked to change and has not come back yet, with the agents that work. */
function reviewsAway(state) {
  const away = looksOf(state).filter(one => one.stands === 'sent')
  if (!away.length) return ''
  return `<div class="group"><h3>Your feedback<span class="count">${away.length}</span></h3><ol class="rows list">${away.map(one => {
    const [word, tone] = wentWhere(one)
    return `<li class="agent"><a class="task" href="${reviewLink(one.id)}"><i class="dot${tone === 'on' ? ' lit' : ''}" aria-hidden="true"></i><span class="what"><b>${esc(newest(one).title)}</b><span class="soft">You said: “${esc(clip(lastSaid(one).text, 140))}”</span></span><span class="is ${tone}">${word}</span>${chev}</a></li>`
  }).join('')}</ol></div>`
}

const MOST_APPROVED = 3
function approvedBlock(state) {
  const all = looksOf(state).filter(one => one.stands === 'approved')
  if (!all.length) return ''
  const row = one => {
    const left = unchecked(newest(one))
    return taskRow(newest(one).title, `You said the design looks good.${left ? ` Not checked: ${left}.` : ''}`, lookButton(one, 'Change something'), sign('done'))
  }
  return `<section class="approved"><h2>Design approved<span class="count">${all.length}</span></h2><ol class="rows list">${all.slice(0, MOST_APPROVED).map(row).join('')}</ol>
    ${all.length > MOST_APPROVED ? `<details class="more" ${keep('review-approved')}><summary>${chev}${all.length - MOST_APPROVED} more</summary><ol class="rows list">${all.slice(MOST_APPROVED).map(row).join('')}</ol></details>` : ''}</section>`
}

/** On the row of an agent at work: it left something that can be seen. The row opens it. */
const soFar = id => (agentsKnown.list.find(one => one.id === id)?.files.some(file => file.url && file.isThere) ? '<span class="so-far">See it so far</span>' : '')

// --- One result, opened ---

// What this tab has open: which version is on show, whether the real app runs in it, and what was typed or pointed at.
let looking = { id: '' }
const copiedNow = new Map()
const drafts = new Map(JSON.parse(sessionStorage.getItem('review-drafts') ?? '[]'))
const keepDraft = (id, text) => {
  if (text) drafts.set(id, text)
  else drafts.delete(id)
  sessionStorage.setItem('review-drafts', JSON.stringify([...drafts]))
}

const thirdOf = (value, names) => names[Math.min(2, Math.floor(value / 33.34))]
const placeIn = ({ x, y }) => {
  const [down, across] = [thirdOf(y, ['upper', 'middle', 'lower']), thirdOf(x, ['left', 'center', 'right'])]
  return down === 'middle' && across === 'center' ? 'center' : `${down} ${across}`
}

function stageBlock(one) {
  const version = newest(one), last = one.versions.at(-2)
  const was = (last ? last.files : version.before).filter(file => file.url)
  const isWas = looking.view === 'before' && was.length > 0
  const pick = (view, label) => `<button class="${(view === 'before') === isWas ? 'on' : ''}" aria-pressed="${(view === 'before') === isWas}" data-view="${view}">${label}</button>`
  const bar = `<div class="look-bar">${was.length && !looking.isLive ? `<div class="look-pick" role="group" aria-label="Version on show">${pick('now', 'Now')}${pick('before', last ? 'Last time' : 'Before')}</div>` : ''}
    ${version.address && liveNow.get(one.id) && !isWas ? `<button class="btn small" data-live>${looking.isLive ? 'Back to the saved picture' : 'Try it live'}</button>` : ''}</div>`
  if (looking.isLive) {
    const { hostname, host } = new URL(version.address)
    return `${bar}<div class="made"><figure><div class="made-page running${version.screen ? ' on-phone' : ''}"><iframe src="${esc(version.address)}" sandbox="allow-scripts allow-same-origin allow-forms" title="The app, running now"></iframe></div>
      <figcaption><span>The real app, running on this Mac at ${esc(host)}.<span class="soft">${hostname === '127.0.0.1' ? 'Its saved data is kept apart from the app at “localhost”.' : 'It uses the same saved data as your app: what you change here stays changed.'} If it shows an error, an agent may be changing it.</span></span><a class="link go" href="${esc(version.address)}" target="_blank" rel="noopener">Open ↗</a></figcaption></figure></div>`
  }
  const files = isWas ? was : version.files.filter(file => file.url)
  const from = isWas ? (last ? `Version ${last.number} · ${when(last.at)}` : version.beforeIs === 'main' ? 'As it is on main' : 'As it was in the last commit') : `Saved copy · ${when(version.at)}`
  const why = `${esc(version.noPicture ?? '').replace(/\.$/, '')}.`
  const none = !files.length && `<p class="look-none">${version.noPicture ? `No picture could be saved: ${why}` : 'This copy is no longer kept.'}</p>`
  return `${bar}${none || `<div class="made">${files.map(file => madeFigure(file, from)).join('')}</div>`}
    ${files.length && version.noPicture && !isWas ? `<p class="soft">No picture of the running app could be saved: ${why}</p>` : ''}
    ${was.length ? '' : `<p class="soft">${last ? 'The last version is no longer kept.' : 'There is no earlier version to compare with.'}</p>`}`
}

function saidBlock(one) {
  const isAway = one.stands === 'sent'
  const said = isAway ? newest(one).answers.filter(answer => answer.say === 'feedback').slice(-1) : one.stands === 'ready' || one.stands === 'later' ? wordsBefore(one) : []
  if (!said.length) return ''
  const [word, tone, why] = isAway ? wentWhere(one) : []
  return `<div class="you-said"><small>You said</small>${said.map(({ text, spot }) => `<p>${esc(text)}</p>${spot ? `<small>About the ${esc(spot.where)} of ${esc(spot.file)}</small>` : ''}`).join('')}</div>
    ${isAway ? `<p class="progress" role="status"><span class="is ${tone}">${word}</span><span>${esc(why)}</span></p>` : ''}
    ${isAway && word === 'Not sent' ? `<button class="btn small" data-copy-text="${esc(wordsToCopy(one, said[0]))}">Copy it</button>` : ''}`
}

/** The same words as a chat would get, for when the page can only copy them. */
function wordsToCopy(one, { text, spot }) {
  const version = newest(one), goal = one.part && (lastState.goals ?? []).find(other => other.id === one.part.goal)
  return WAKE + steps.reviewWords({ path: lastState.scan.path, id: one.id, version: version.number, title: version.title, asked: version.asked, result: [...(version.shown ?? []), version.address].filter(Boolean).join(', '),
    part: one.part ? `part ${one.part.number} "${one.part.name}"${goal ? ` of the goal "${goal.title}" (${goal.id})` : ''}` : '', text, spot })
}

const CHECKED = { true: ['ok', 'Passed'], false: ['bad', 'Did not pass'] }
function answersBlock(one) {
  const { checks = {} } = newest(one)
  const design = { approved: `You said it looks good, ${when(lastSaid(one)?.at)}.`, changed: 'You said it looks good. Its files changed after that, so your yes does not cover them.', lost: 'You said it looks good. The files it was made from are gone, so it is unknown whether your yes still covers it.', later: 'Saved for later. That is not a yes.', sent: 'You asked for a change.' }[one.stands] ?? 'You have not answered yet.'
  const line = (title, inside) => `<div><dt>${title}</dt><dd>${inside}</dd></div>`
  const by = (check, more) => (check ? `${more}<span class="soft">Reported by the agent.</span>` : 'Not checked')
  return `<dl class="about-agent">
    ${line('Design', esc(design))}
    ${line('Does it work?', by(checks.works, checks.works && `${CHECKED[checks.works.passed][1]}. ${esc(checks.works.how)}`))}
    ${line('Are the facts right?', by(checks.facts, checks.facts && `${checks.facts.passed ? 'They match' : 'They do not all match'} ${esc(checks.facts.source)}. ${esc(checks.facts.how)}`))}
    ${line('Expert', by(checks.expert, checks.expert && `${esc(checks.expert.who)}: ${esc(checks.expert.said)}`))}
  </dl>`
}

function sayBlock(state, one) {
  const version = newest(one)
  const isOpen = one.stands === 'ready' || one.stands === 'later'
  const isTaken = hasChat !== false && !isChatOpen(state, version.chat)
  const label = one.stands === 'ready' && one.versions.length === 1 || one.stands === 'later' ? 'What would you like to change?' : 'Anything else you would like to change?'
  const canPoint = !looking.isLive && looking.view !== 'before' && version.files.some(file => file.url && file.kind !== 'document')
  return `<div class="look-ask"><label for="review-words">${label}</label>${canPoint ? `<button class="link" data-point aria-pressed="${Boolean(looking.isPointing)}">${looking.isPointing ? 'Now press the spot' : 'Point at a spot'}</button>` : ''}</div>
    ${looking.spot ? `<p class="look-spot">About the ${placeIn(looking.spot)} of ${esc(looking.spot.file)}<button class="link" data-unpoint aria-label="Remove the spot"><svg class="icon"><use href="#i-cross"/></svg></button></p>` : ''}
    <textarea id="review-words" rows="3" maxlength="4000" placeholder="Say it in your own words, in any language"></textarea>
    ${looking.note ? `<p class="look-note" role="status">${esc(looking.note)}</p>` : ''}
    <div class="look-acts"><button class="btn main" data-say="feedback" disabled>Send feedback</button>
      ${isOpen ? '<button class="btn" data-say="good">Looks good</button>' : isPast(one) ? '<button class="btn" data-say="feedback" data-words="Show me the new version.">Ask for the new version</button>' : ''}
      ${one.stands === 'ready' ? '<button class="btn ghost" data-say="later">Later</button>' : ''}</div>
    ${hasChat === false ? '<p class="look-fine">No chat is connected. Your words are kept with this version and copied, not sent.</p>' : isTaken ? '<p class="look-fine">The chat that made this is closed. The main agent of this project takes over.</p>' : ''}
    ${isOpen ? '<p class="look-fine">“Looks good” is your yes to the design only. It does not mean that it works or that its facts are right. Nothing is merged or published.</p>' : ''}`
}

const STANDING = { approved: ['Design approved', 'done'], changed: ['Changed after your yes', 'wait'], lost: ['Unknown whether it changed', 'wait'], later: ['Saved for later', 'off'] }
function reviewPanel(state, id) {
  const one = looksOf(state).find(other => other.id === id)
  if (!one) return looksKnown.project === state.scan.project ? { made: '', rest: '<h2 id="over-name">This result is not in the records</h2><p>Tiny PM keeps the last 30 results of a project.</p>' } : null
  const version = newest(one)
  if (looking.id !== id) looking = { id, version: version.number, view: 'now' }
  if (looking.version !== version.number) looking = { id, version: version.number, view: 'now', note: drafts.has(id) ? 'A newer version came in while you were writing. Your words are still here.' : '' }
  const [word, tone] = STANDING[one.stands] ?? []
  const failed = [version.checks?.works, version.checks?.facts].filter(check => check && !check.passed).map(check => check.how)
  const left = unchecked(version)
  const earlier = one.versions.slice(0, -1).toReversed()
  return {
    head: `${word ? `<p class="over-role"><span class="is ${tone}">${word}</span></p>` : ''}<h2 id="over-name">${esc(version.title)}</h2>
      <p class="soft">${esc(version.asked)}</p>`,
    made: stageBlock(one),
    rest: `${saidBlock(one)}
      ${one.stands === 'changed' ? '<p class="look-warn">The project’s files changed after you said it looks good. This copy is from before.</p>' : one.stands === 'lost' ? '<p class="look-warn">The files this was made from are gone. It is unknown whether the project still has what you said yes to.</p>' : ''}
      <h3>What changed</h3><ul class="look-changed">${version.changed.map(line => `<li>${esc(line)}</li>`).join('')}</ul>
      ${[...failed, ...version.problems].map(line => `<p class="look-warn">${esc(line)}</p>`).join('')}
      ${left ? `<p class="look-warn">Not checked: ${left}.</p>` : ''}
      ${one.isRequired && one.part && one.stands !== 'approved' ? '<p class="soft">You asked to see it before it is used. Only the parts that come after it wait.</p>' : ''}`,
    say: sayBlock(state, one),
    more: `<details class="more" ${keep('review-details')}><summary>${chev}Details</summary>${answersBlock(one)}
      <dl class="about-agent">${partBlock(state, one.part)}
        ${earlier.length ? `<div><dt>Earlier versions</dt><dd>${earlier.map(old => `<p>Version ${old.number} · ${when(old.at)}<br>${esc(old.title)}${old.answers.filter(answer => answer.say !== 'later').map(answer => `<span class="soft">${answer.say === 'good' ? 'You said it looks good.' : `You said: “${esc(answer.text)}”`}</span>`).join('')}${old.files.filter(file => file.url).map(file => ` <a class="link go" href="${esc(file.url)}" target="_blank" rel="noopener">${esc(file.name)} ↗</a>`).join('')}</p>`).join('')}</dd></div>` : ''}
        ${version.missed ? `<div><dt>Copy</dt><dd>${count(version.missed, 'file')} it uses could not be saved, so it may look different here.</dd></div>` : ''}
        ${one.isWatched ? '' : '<div><dt>Later changes</dt><dd>No project files were named, so this page cannot notice when it changes.</dd></div>'}</dl>
      ${chatWay(version, true)}</details>`,
  }
}

// After a part of the panel was drawn anew: her words, the spot and the button that waits for words.
function dressReview() {
  const over = document.getElementById('over'), id = reviewIn(), box = document.getElementById('review-words')
  over.classList.toggle('is-review', Boolean(id))
  over.classList.toggle('is-pointing', Boolean(id && looking.isPointing))
  if (!id || !box) return
  if (box.value !== (drafts.get(id) ?? '')) box.value = drafts.get(id) ?? ''
  over.querySelector('[data-say="feedback"]:not([data-words])').disabled = !box.value.trim()
  over.querySelectorAll('.look-mark').forEach(mark => mark.remove())
  if (!looking.spot || looking.view === 'before') return
  const seen = [...over.querySelectorAll('#over-made figure')].find(figure => figure.dataset.file === looking.spot.file)?.querySelector('.made-page, a:has(img)')
  if (!seen) return
  const mark = Object.assign(document.createElement('i'), { className: 'look-mark' })
  mark.style.cssText = `left:${looking.spot.x}%;top:${looking.spot.y}%`
  seen.append(mark)
}

async function answerReview(say, given) {
  const one = looksOf(lastState).find(other => other.id === reviewIn())
  if (!one || sending) return
  const { id } = one, version = newest(one), isFeedback = say === 'feedback'
  const text = given ?? drafts.get(id)?.trim() ?? ''
  if (isFeedback && !text) return
  const spot = isFeedback && !given && looking.spot ? looking.spot : null
  const body = { project: lastState.scan.project, review: id, version: version.number, hash: version.hash, say, ...(isFeedback ? { text } : {}), ...(spot ? { spot } : {}) }
  sending += 1
  let told = null
  try {
    const answer = await fetch('review', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(12_000) })
    if (answer.ok) told = await answer.json()
  } catch {
    told = null
  }
  looking.note = told?.ok ? '' : told?.why === 'newer' ? 'A newer version came in. Nothing was sent, and your words are still here.' : told?.why === 'changed' ? 'The files changed since this copy was saved, so your yes was not kept. Ask for the new version.' : told?.why === 'lost' ? 'The files this was made from are gone, so your yes was not kept. Ask for a new version.' : 'Not saved. Tiny PM did not answer. Try again.'
  if (told?.ok) {
    if (isFeedback && !given) {
      keepDraft(id, '')
      looking.spot = null
    }
    if (isFeedback && !told.isSent) copiedNow.set(id, (await copyText(wordsToCopy(one, { text, spot: spot && { ...spot, where: placeIn(spot) } }))) ? NO_CHAT : 'Not copied either. Use “Copy it”, then paste it into a chat.')
  }
  looking.isPointing = false
  sending -= 1
  if (told?.ok && say === 'later') location.hash = '#now'
  looksText = ''
  await loadLooks()
  draw(lastState)
}

document.addEventListener('input', event => {
  if (event.target.id !== 'review-words' || !reviewIn()) return
  keepDraft(reviewIn(), event.target.value)
  document.querySelector('#over [data-say="feedback"]:not([data-words])').disabled = !event.target.value.trim()
})
// A spot is taken before the picture's own link opens.
document.addEventListener('click', event => {
  const seen = looking.isPointing && event.target.closest?.('#over-made figure :is(.made-page, a:has(img))')
  if (!seen) return
  event.preventDefault()
  event.stopPropagation()
  const box = seen.getBoundingClientRect(), share = (at, from, size) => Math.min(100, Math.max(0, Math.round((at - from) / size * 100)))
  Object.assign(looking, { isPointing: false, spot: { file: seen.closest('figure').dataset.file, x: share(event.clientX, box.left, box.width), y: share(event.clientY, box.top, box.height) } })
  draw(lastState)
  document.getElementById('review-words')?.focus({ preventScroll: true })
}, true)
document.addEventListener('click', event => {
  const button = reviewIn() && event.target.closest?.('#over button')
  if (!button) return
  const { say, words, view } = button.dataset
  if (say) return void answerReview(say, words)
  if (view) Object.assign(looking, { view, isPointing: false })
  else if ('live' in button.dataset) Object.assign(looking, { isLive: !looking.isLive, isPointing: false })
  else if ('point' in button.dataset) looking.isPointing = !looking.isPointing
  else if ('unpoint' in button.dataset) looking.spot = null
  else return
  draw(lastState)
})
document.getElementById('over').addEventListener('cancel', event => {
  if (!looking.isPointing) return
  event.preventDefault()
  looking.isPointing = false
  draw(lastState)
})
setInterval(loadLooks, 3000)
// The first time, and after a change of project, without a wait.
setInterval(() => { if (lastState && looksKnown.project !== lastState.scan.project) void loadLooks() }, 400)
window.addEventListener('hashchange', () => { if (reviewIn()) void loadLooks() })
