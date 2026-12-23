// The structure a goal plans, before and while it is built. The chat proposes it with the goal, so the yes to the goal is the yes to it.
// Read by the plugin and by the page (panel/design.js is a link to this file), so both say the same.

/** The components a plan can name, each as the map knows it. "logic" is the server's place when everything runs on the device. */
export const KINDS = ['screens', 'logic', 'server', 'data', 'login', 'payments', 'ai', 'outside', 'email', 'files', 'notices', 'offline', 'jobs', 'hosting', 'other']
export const onMap = kind => (kind === 'logic' ? 'server' : kind)

const clean = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '')
const list = value => (Array.isArray(value) ? value : [])
export const MOST_PARTS = 9

/** What the chat sent, or why it is not taken. Undefined when nothing was sent. */
export function designFrom(input, was) {
  if (input === undefined) return { design: was }
  if (input === null || typeof input !== 'object') return { why: 'structure needs components.' }
  const parts = list(input.components).flatMap(row => {
    const name = clean(row?.name, 40), does = clean(row?.does, 160)
    if (name === '' || does === '') return []
    return [{
      name, does,
      kind: KINDS.includes(row.kind) ? row.kind : 'other',
      why: clean(row.why, 160),
      needs: list(row.needs).map(one => clean(one, 40)).filter(Boolean).slice(0, 6),
      isLater: row.later === true,
      paths: list(row.paths).map(one => clean(one, 160).replace(/^\.\//, '')).filter(one => one !== '' && !one.startsWith('/') && !one.split('/').includes('..')).slice(0, 6),
    }]
  })
  if (parts.length === 0) return { why: 'structure needs components, each with a name and what people can do with it.' }
  if (parts.length > MOST_PARTS) return { why: `structure has ${parts.length} components, and ${MOST_PARTS} is the most. Join those that change together; what can wait is one line with later: true.` }
  const twice = parts.find((one, index) => parts.findIndex(other => other.name.toLowerCase() === one.name.toLowerCase()) !== index)
  if (twice) return { why: `"${twice.name}" is in structure twice.` }
  const lost = parts.flatMap(one => one.needs).find(name => !parts.some(one => one.name === name))
  if (lost) return { why: `needs names "${lost}", which is no component of this structure.` }
  // Where one is found in the code stays known when the chat sends the plan again without it.
  for (const one of parts) if (one.paths.length === 0) one.paths = was?.parts.find(other => other.name === one.name)?.paths ?? []
  return { design: { parts, assumes: list(input.assumes).map(one => clean(one, 200)).filter(Boolean).slice(0, 5) } }
}

/** The goal whose plan the page shows: the open one that has one, else the last. */
export const plannedBy = goals => {
  const all = (goals ?? []).filter(goal => goal.design?.parts?.length)
  return all.find(goal => goal.isAgreed && !goal.verified) ?? all.find(goal => !goal.verified) ?? all[0] ?? null
}

/**
 * How each component stands: suggested, approved, built or verified. Built is only said when the code shows it; verified only when a requirement
 * about it was tested, passed, and what it is about did not change since. `there` holds the planned paths that exist.
 */
export function standings(goal, scan, holds = () => null) {
  const found = new Map((scan?.structure?.parts ?? []).map(part => [part.id, part]))
  const there = new Set(scan?.plannedThere ?? [])
  return (goal?.design?.parts ?? []).map(part => {
    const isKindThere = part.kind !== 'other' && part.kind !== 'hosting' && found.has(onMap(part.kind)) && found.get(onMap(part.kind)).level !== 0
    const isBuilt = part.paths.length > 0 ? part.paths.some(path => there.has(path)) : isKindThere
    const proof = isBuilt ? holds(part) : null
    return { ...part, stand: !isBuilt ? (goal.isAgreed ? 'approved' : 'suggested') : proof === true ? 'verified' : proof === false ? 'failed' : 'built' }
  })
}
