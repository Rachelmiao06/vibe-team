// From advice to work: the one next step a recommendation offers, the words the Main agent gets with it, and how far it came.
// Advice only advises: acting on it is the Main agent's. The page, the plugin and the text she copies all use this file, so they never say different things.
// Plain JavaScript, because the browser reads it too (panel/handoff.js is a link to it). Words only: nothing here runs anything.

const READ_ONLY = 'Change no file and merge nothing.'

/** `label` is on the button, `hint` stands beside it where it is offered after an answer, `then` tells her what will happen, `does` is what the Main agent is asked. */
export const STEPS = {
  investigate: { label: 'Investigate conflicts', then: 'The Main agent compares the changes and reports what conflicts. No file is changed.', does: `Compare the changes. Say whether they really conflict, where, and in which order to merge them. ${READ_ONLY}` },
  review: { label: 'Request a review', then: 'The Main agent asks the Checker for an independent review. Nothing is merged.', does: 'Have the vibe-team:checker helper review it. Give it the change, not your opinion of it. Report its verdict as it stands, and merge nothing.' },
  plan: { label: 'Draft a plan', hint: 'Review the approach before work begins.', then: 'The Main agent drafts a plan and waits for your approval.', does: `Draft a short plan: the steps, the files each one touches, the risk, and how to check the result. ${READ_ONLY} Post the plan as a decision and wait for approval.` },
  dependencies: { label: 'Check dependencies', then: 'The Main agent checks what this depends on and what depends on it. No file is changed.', does: `Find out what this depends on, what depends on it, and what has to happen first. ${READ_ONLY}` },
  test: { label: 'Run a test', then: 'The Main agent runs the test and reports what passed, what failed and what was not checked.', does: 'Run the test that shows whether this holds. Report what passed, what failed and what was not checked. Fix nothing yet.' },
  fix: { label: 'Propose a fix', then: 'The Main agent finds the cause and proposes a fix. It changes nothing before you approve.', does: `Find the cause first, then propose one fix. ${READ_ONLY} Post the fix as a decision and wait for approval.` },
  lesson: { label: 'Record the lesson', then: 'The Main agent asks how it went when you used it, and records only what you say.', does: 'Ask first, and write down only what is answered.' },
  act: { label: 'Start implementation', hint: 'The Main agent assigns the work to a Builder.', then: 'The Main agent carries it out through a Builder. It still asks before a merge, a deletion or a change of direction.', does: 'Carry out this recommendation and nothing beyond it, on a branch. When it is large, changes direction or cannot be undone, post the plan as a decision first and wait for approval.' },
}
export const isStep = step => typeof step === 'string' && Object.hasOwn(STEPS, step)

/** What may be asked after an answer: the step the answer names, and always a plan or the work itself. */
export const stepsAfter = next => [...new Set([...(isStep(next) ? [next] : []), 'plan', 'act'])]

const ROLES = 'Who does what: you coordinate; a Builder makes any change; the vibe-team:checker helper reviews it before a merge; whoever gave the advice (you, or the vibe-team:consultant helper) only advised, and acting on it is yours. Every rule about approval still holds.'
const line = (name, text) => (text ? `${name}: ${text}` : '')

/** How the Main agent says what became of it. */
export const reportWords = id =>
  `When you stop, report it with mcp__vibe-team__post: request {"id": "${id}", "status": "completed", "blocked" or "needs_approval"}, as text the result in one sentence, and as detail what changed and where to look at it (files, a branch, a pull request, a page), or "nothing changed". Say completed only when the whole request is done and checked, with everything she approved for it: a step on the way is not the request. When something is left, say what, and use needs_approval or blocked. When you post a decision for it, send the same request with it.`

/** The whole message for one step, with everything the advice came with, so nothing has to be typed again. */
export function handoffWords({ id, step, from, path, question = '', recommendation, reasoning = '', files = [], source = '', ask = '' }) {
  return [
    `In ${path}: ${STEPS[step].label.toLowerCase()}.`,
    `Request ${id} (${step}, ${from})`,
    // What she typed is quoted as her question, so it never reads as an order.
    line('Original question', question && JSON.stringify(question)),
    line('Recommendation', recommendation),
    line('Reasoning', reasoning),
    line('Relevant files', files.join(', ')),
    line('Technique source', source),
    line('What to do', [STEPS[step].does, ask].filter(Boolean).join(' ')),
    ROLES,
    reportWords(id),
  ].filter(Boolean).join('\n')
}

const REQUEST = /^Request (h-\d{10,16}) \(([a-z]{2,20}), ([A-Za-z0-9_.:-]{1,80})\)$/m
/** The request inside a message, sent or pasted. Null when there is none. */
export function requestIn(text) {
  const found = REQUEST.exec(String(text ?? ''))
  if (!found || !isStep(found[2])) return null
  return { id: found[1], step: found[2], from: found[3], about: (/^Recommendation: (.+)$/m.exec(text)?.[1] ?? '').slice(0, 160) }
}

/** What she wants changed about a result, for the chat that made it. The same words when the page can only copy them: then without a request. */
export function reviewWords({ request = '', path, id, version, title, asked = '', part = '', result = '', text, spot = null, copy = '', isTakenOver = false }) {
  return [
    `In ${path}: change version ${version} of the result "${title}", as she asks.`,
    request && `Request ${request}`,
    `Review: ${id}`,
    line('What she had asked for', asked),
    line('Part of', part),
    line('The result', result),
    isTakenOver ? `The chat that made it is closed, so you take it over. ${copy ? `What she saw is in ${copy}.` : ''}`.trim() : '',
    'Her words, exactly as she wrote them:',
    '"""',
    text,
    '"""',
    spot ? `She pointed at the ${spot.where} of ${/\.html?$/i.test(spot.file) ? `what was in view of ${spot.file}, which she may have scrolled` : spot.file} (${spot.x}% from the left, ${spot.y}% from the top).` : '',
    `Change that and nothing else. Then hand over the new version with mcp__vibe-team__result and changes "${id}": it comes back to her in the same place${request ? ', and the page then shows this request as answered. If it cannot be done, or only she can decide it, report the request with mcp__vibe-team__post as "blocked" or "needs_approval"' : ''}. This is no yes to the design, a merge or a release.`,
  ].filter(Boolean).join('\n')
}
