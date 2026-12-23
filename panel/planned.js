// The structure a goal plans, on the Structure page: the whole page while there is no code to draw, one quiet block beside the map once there is.
// The rules are the plugin's own (design.js, verify.js), so the page and the chat never disagree.


const PLANNED = { suggested: ['Suggested', 'waiting'], approved: ['Planned', 'found'], reworded: ['Changed since your approval', 'waiting'], before: ['In the code before', 'found'], found: ['In the code, unknown since when', 'found'], built: ['In the code, not tested', 'fixing'], verified: ['Verified', 'fixed'], failed: ['Test failed', 'bad'] }

// Each component one step to the right of what uses it, so the arrows read "uses", as on the map. What can wait is not drawn.
function plannedMap(parts) {
  const [W, H, STEP, GAP] = [176, 52, 236, 74]
  const shown = parts.filter(one => !one.isLater)
  const users = one => shown.filter(other => other !== one && other.needs.includes(one.name))
  const column = new Map()
  const place = (one, seen = []) => {
    if (column.has(one)) return column.get(one)
    const at = Math.max(0, ...users(one).filter(other => !seen.includes(other)).map(other => place(other, [...seen, one]) + 1))
    column.set(one, at)
    return at
  }
  shown.forEach(one => place(one))
  const columns = [...new Set(column.values())].sort((a, b) => a - b).map(at => shown.filter(one => column.get(one) === at))
  const most = Math.max(...columns.map(one => one.length))
  const at = new Map(columns.flatMap((list, x) => list.map((one, y) => [one, [4 + x * STEP, 6 + (y + (most - list.length) / 2) * GAP]])))
  const usesOf = one => one.needs.map(name => shown.find(other => other.name === name)).filter(Boolean)
  const reaches = (one, goal, seen = []) => usesOf(one).some(other => other === goal || (!seen.includes(other) && reaches(other, goal, [...seen, one])))
  // What is reached through another component gets no arrow of its own; its row still names it.
  const lines = shown.flatMap(one => usesOf(one).filter(other => !usesOf(one).some(between => between !== other && reaches(between, other))).map(other => {
    const [[x, y], [to, top]] = [at.get(one), at.get(other)]
    const [start, bend] = [x + W + (STEP - W) / 2, to - (STEP - W) / 2]
    // Past a whole column the arrow runs in the gap under the boxes, never through one.
    const under = y + H + (GAP - H) / 2
    const way = bend - start > 1 ? `H${start}V${under}H${bend}` : `H${bend}`
    return to > x ? `<path class="way" d="M${x + W} ${y + H / 2}${way}V${top + H / 2}H${to - 2}" marker-end="url(#tip-planned)"/>` : ''
  })).join('')
  const fit = text => (text.length * 7.6 > W - 18 ? ` textLength="${W - 18}" lengthAdjust="spacingAndGlyphs"` : '')
  const boxes = shown.map(one => {
    const [x, y] = at.get(one)
    const look = { built: 'plain', before: 'plain', found: 'plain', verified: 'ready', failed: 'plain' }[one.stand] ?? 'none'
    return `<g class="part planned ${look}"><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="14"/><text x="${x + W / 2}" y="${y + 22}" text-anchor="middle"${fit(one.name)}>${esc(one.name)}</text><text class="word" x="${x + W / 2}" y="${y + 40}" text-anchor="middle">${PLANNED[one.stand][0]}</text></g>`
  }).join('')
  const [wide, tall] = [8 + (columns.length - 1) * STEP + W, 24 + (most - 1) * GAP + H]
  return `<div class="map"><svg viewBox="0 0 ${wide} ${tall}" style="max-width:${Math.round(wide * 1.1)}px;min-width:${Math.min(wide, 560)}px" role="img" aria-label="The planned components and what each one uses"><defs><marker id="tip-planned" class="way" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>${lines}${boxes}</svg></div>`
}

const plannedRow = (goal, one) => {
  const [word, look] = one.stand === 'suggested' && goal.isAgreed ? ['Added since your approval', 'waiting'] : PLANNED[one.stand]
  const about = [!one.agreedAs ? '' : one.agreedAs.does !== one.does ? `You approved: “${one.agreedAs.does.replace(/\.$/, '')}”.` : 'What it uses, its kind or when it is needed changed since your approval.', one.needs.length ? `Uses ${one.needs.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : '', one.why].filter(Boolean).join(' ')
  return `<li><div class="what"><b>${esc(one.name)}</b><span>${esc(one.does)}</span>${about ? `<span class="soft">${esc(about)}</span>` : ''}</div><span class="state ${look}">${word}</span></li>`
}

/** '' when no goal has a structure, or when it is built and the map tells it better. */
function plannedBlock(state, hasMap) {
  const goal = planner?.plannedBy(state.goals)
  if (!goal || state.scan.isLookOnly || (hasMap && goal.verified)) return ''
  const parts = planner.standings(goal, state.scan, part => judge?.holdsFor(part, state.tests?.criteria, state.goals, state.scan.evidence) ?? null)
  const [now, later] = [parts.filter(one => !one.isLater), parts.filter(one => one.isLater)]
  const done = parts.filter(one => ['built', 'verified', 'failed', 'before', 'found'].includes(one.stand)).length
  const says = !goal.isAgreed ? 'Suggested for this goal. Nothing is built yet, and approving the goal approves it.' : `${done} of ${parts.length} components are in the code.`
  const inside = `${hasMap ? '' : plannedMap(parts)}
    <ul class="plan-parts">${now.map(one => plannedRow(goal, one)).join('')}</ul>
    ${later.length ? `<h4>Can wait</h4><ul class="plan-parts">${later.map(one => plannedRow(goal, one)).join('')}</ul>` : ''}
    ${goal.design.dropped?.length ? `<h4>Removed since your approval</h4><ul class="plan-parts">${goal.design.dropped.map(one => `<li><div class="what"><b>${esc(one.name)}</b><span>${esc(one.agreedAs.does)}</span></div></li>`).join('')}</ul>` : ''}
    ${goal.design.assumes.length ? `<h4>Assumed, easy to change later</h4><ul class="plan-assumes">${goal.design.assumes.map(one => `<li>${esc(one)}</li>`).join('')}</ul>` : ''}
    <p class="soft">To change the structure, say in the chat what should be different.</p>`
  const act = goal.isAgreed ? '' : `<div class="test-acts">${goalButton(state.scan, goal, goal.parts.length ? 1 : 0, true)}</div>`
  const head = `<h3>Planned structure</h3><p class="soft">${esc(goal.title)} · ${says}</p>`
  if (!hasMap) return `<section class="planned"><div class="plan-head"><div>${head}</div>${act}</div>${inside}</section>`
  return `<section class="planned beside"><details ${keep(`planned-${goal.id}`)}><summary><div>${head}</div>${chev}</summary>${inside}${act}</details></section>`
}
