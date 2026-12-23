// The structure a goal plans, before and while it is built. The chat proposes it with the goal, so the yes to the goal is the yes to it.
// Read by the plugin and by the page (panel/design.js is a link to this file), so both say the same.

/** The components a plan can name, each as the map knows it. "logic" is the server's place when everything runs on the device. */
export const KINDS = ['screens', 'logic', 'server', 'data', 'login', 'payments', 'ai', 'outside', 'email', 'files', 'notices', 'offline', 'jobs', 'hosting', 'other']
export const onMap = kind => (kind === 'logic' ? 'server' : kind)

const clean = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '')
const list = value => (Array.isArray(value) ? value : [])
export const MOST_PARTS = 9

// What a yes is about. The reason and the files can change without her: they are not what she agreed to.
const meaning = part => ({ does: part.does, kind: part.kind, needs: [...part.needs].sort(), isLater: part.isLater })
const isSame = (one, other) => JSON.stringify(meaning(one)) === JSON.stringify(meaning(other))
const agreedOf = part => (part.isAgreed ? meaning(part) : part.agreedAs)

/** What the chat sent, or why it is not taken. Undefined when nothing was sent. */
export function designFrom(input, was, now = Date.now()) {
  if (input === undefined) return { design: was }
  if (input === null || typeof input !== 'object') return { why: 'structure needs components.' }
  const parts = list(input.components).flatMap(row => {
    const name = clean(row?.name, 40)
    // What is left out of a component sent again stays as it was.
    const old = was?.parts.find(other => other.name === name)
    const does = clean(row?.does, 160) || (old?.does ?? '')
    if (name === '' || does === '') return []
    return [{
      name, does,
      kind: KINDS.includes(row.kind) ? row.kind : row.kind === undefined && old ? old.kind : 'other',
      why: clean(row.why, 160) || (old?.why ?? ''),
      needs: row.needs === undefined && old ? old.needs : list(row.needs).map(one => clean(one, 40)).filter(Boolean).slice(0, 6),
      isLater: row.later === undefined && old ? old.isLater : row.later === true,
      paths: list(row.paths).map(one => clean(one, 160).replace(/^\.\//, '')).filter(one => one !== '' && !one.startsWith('/') && !one.split('/').includes('..')).slice(0, 6),
    }]
  })
  if (parts.length === 0) return { why: 'structure needs components, each with a name and what people can do with it.' }
  if (parts.length > MOST_PARTS) return { why: `structure has ${parts.length} components, and ${MOST_PARTS} is the most. Join those that change together; what can wait is one line with later: true.` }
  const twice = parts.find((one, index) => parts.findIndex(other => other.name.toLowerCase() === one.name.toLowerCase()) !== index)
  if (twice) return { why: `"${twice.name}" is in structure twice.` }
  const lost = parts.flatMap(one => one.needs).find(name => !parts.some(one => one.name === name))
  if (lost) return { why: `needs names "${lost}", which is no component of this structure.` }
  // A component sent again keeps what is known of it. Her yes stays only with what she said yes to: another meaning under the same name is a change.
  const gone = was?.dropped ?? []
  for (const one of parts) {
    const old = was?.parts.find(other => other.name === one.name)
    if (one.paths.length === 0) one.paths = old?.paths ?? []
    if (old?.had !== undefined) one.had = old.had
    one.plannedAt = old?.plannedAt ?? now
    const agreed = old ? agreedOf(old) : gone.find(other => other.name === one.name)?.agreedAs
    if (agreed && isSame(one, agreed)) one.isAgreed = true
    else if (agreed) one.agreedAs = agreed
  }
  const dropped = [...gone, ...(was?.parts ?? []).flatMap(one => (agreedOf(one) ? [{ name: one.name, agreedAs: agreedOf(one) }] : []))]
    .filter((one, index, all) => !parts.some(part => part.name === one.name) && all.findIndex(other => other.name === one.name) === index)
  return { design: { parts, ...(dropped.length > 0 ? { dropped } : {}), assumes: list(input.assumes).map(one => clean(one, 200)).filter(Boolean).slice(0, 5) } }
}

/** The goal whose plan the page shows: the open one that has one, else the last. */
export const plannedBy = goals => {
  const all = (goals ?? []).filter(goal => goal.design?.parts?.length)
  return all.find(goal => goal.isAgreed && !goal.verified) ?? all.find(goal => !goal.verified) ?? all[0] ?? null
}

const isKindThere = (part, scan) => part.kind !== 'other' && part.kind !== 'hosting' && (scan?.structure?.parts ?? []).some(one => one.id === onMap(part.kind) && one.where?.length > 0)
const isThere = (part, scan, there) => (part.paths.length > 0 ? part.paths.some(path => there.has(path)) : isKindThere(part, scan))

/** A yes to the goal is a yes to its structure as it stands then. What is added later was not part of that yes. */
export const agreeTo = ({ dropped: _, ...design }) => ({ ...design, parts: design.parts.map(({ agreedAs: __, ...part }) => ({ ...part, isAgreed: true })) })

/** Which kinds were on the map already when they were planned: finding one later proves nothing about this goal. Without a map it stays unknown. */
export const noteBefore = (design, scan) =>
  (scan?.structure === undefined ? design : { ...design, parts: design.parts.map(part => (part.had === undefined ? { ...part, had: isKindThere(part, scan) } : part)) })

/** Was it in the code before it was planned? Files have a date of their own in Git, so it can be told also when they are named later. Null: unknown. */
function wasBefore(part, there, since) {
  if (part.paths.length === 0) return part.had ?? null
  const dates = part.paths.filter(path => there.has(path)).map(path => since?.[path])
  if (part.plannedAt === undefined || dates.some(date => date === undefined)) return null
  return dates.every(date => date * 1000 < part.plannedAt)
}

/**
 * How each component stands. "built" is only said when the code shows something that was not there when it was planned, "found" when nobody can
 * tell, and "verified" only when a requirement about it was tested, passed, and what it is about did not change since.
 * `scan.plannedThere` holds the planned paths that exist, `scan.plannedSince` when each first came into the project, in seconds.
 */
export function standings(goal, scan, holds = () => null) {
  const there = new Set(scan?.plannedThere ?? [])
  return (goal?.design?.parts ?? []).map(part => {
    const isFound = isThere(part, scan, there)
    const proof = isFound ? holds(part) : null
    const stand = proof === true ? 'verified' : proof === false ? 'failed' : isFound ? { true: 'before', false: 'built' }[wasBefore(part, there, scan?.plannedSince)] ?? 'found' : part.isAgreed ? 'approved' : part.agreedAs ? 'reworded' : 'suggested'
    return { ...part, stand }
  })
}
