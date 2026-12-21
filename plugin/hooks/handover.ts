// A new chat that a Tiny PM chat opens for her work (Rachel, 20 December: "open a new window with the right prompt").
// A chat stays asleep until its first message opens the panel, so without these words it never reported on the page.

export const NEW_CHAT_TOOL = 'mcp__ccd_session__start_session'
export const WAKE = 'Vibe coding, open the panel.'
const OPENS = /\bopen\s+(the\s+)?(panel|tiny[\s-]*pm|vibe[\s-]*team)\b(?!\/)/i

/** The new chat's first message: it wakes Tiny PM there, names the project, and the part it takes over. */
export function briefWithPanel(prompt: string, project: { name: string; path: string }, takeUp: string) {
  const added = [
    OPENS.test(prompt) ? '' : WAKE,
    project.name === '' || prompt.includes(project.path) ? '' : `The project: ${project.name}, at ${project.path}. When you were given a folder of your own for it, work there.`,
    takeUp,
  ].filter(line => line !== '')
  return added.length === 0 ? prompt : `${added.join('\n')}\n\n${prompt}`
}

/** Told to the chat that opened it: the work is no longer its own. */
export const handedOver = (title: string) =>
  `Tiny PM: the new chat "${title}" now does this work, and its reports go on the page. Do not do any of it here, also when she says yes or go on here: tell her in one line to say it in "${title}". Her presses on the page go to the chat she last wrote in.`

/** Told when the start waits for her answer: only a chat that really started takes the work. */
export const ifStarted = (title: string) =>
  `Tiny PM: if she chose a new session, "${title}" now does this work: post one report that names it, and do none of it here. If she chose to do it here, go on here.`
