export type PullRequest = {
  number: number
  title: string
  branch: string
  /** The id of its newest commit. Absent in a scan kept from before this field. */
  head?: string
  isDraft: boolean
  updated: string
  hasConflict: boolean
  /** The same, with room for "nobody could tell". Absent, like the two below, in a scan kept from before this field. */
  conflict?: 'yes' | 'no' | 'unknown'
  /** It comes from somebody else's copy of the project; its branch is then written "owner:branch". */
  isFork?: boolean
  /** The branch it goes into: not main when it is built on another change. */
  into?: string
  /** Who wrote it, read from its versions. */
  by?: string
  checks: 'passed' | 'failed' | 'running' | 'none'
  preview: string | null
  url: string
  /** The first plain sentences of its description. Absent in a scan kept from before this field. */
  about?: string
  /** The task it says it finishes ("Closes #4"). */
  task?: number | null
  /** Its description's own lists: what is new, and what it says is left to do before merging. */
  changes?: string[]
  before?: string[]
  fileCount: number
  /** Up to 40 of its files. Absent in a scan kept from before this field. */
  paths?: string[]
  mergesSince: number
  /** The commit its before and after pictures were taken of. Null when there are none. */
  proof?: { commit: string } | null
}

export type LaptopBranch = {
  branch: string
  date: string
  isOnGitHub: boolean
  subject: string
  mergesSince: number
  /** It was on GitHub, and its copy there was deleted. */
  isGone?: boolean
}

/** One version of main: a merge, or something saved straight onto it (isCommit). Those kept from before 20 December evening have no sha. */
export type Point = {
  date: string
  pr: number | null
  /** The branch it came from; the message when there was none. */
  branch: string
  isCommit?: boolean
  sha?: string
  title?: string
  /** From its pull request's description. */
  about?: string
  changes?: string[]
  fileCount?: number
  /** Taking only this version out of main today: clean; clash (later work changed the same lines); gone (nothing of it is left);
   * first (nothing before it); unknown. */
  undo?: 'clean' | 'clash' | 'gone' | 'first' | 'unknown'
  /** For a clean one: what main would then differ in. */
  effect?: { deleted: string[]; back: string[]; edited: string[]; plus: number; minus: number } | null
  /** For a clash: the later versions that changed the same files, newest first. */
  laterSame?: string[]
}

export type Scan = {
  project: string
  path: string
  ok: boolean
  problems: string[]
  live: { sha: string; date: string; subject: string; pr: number | null }
  /** What four buttons say, written once for the chat and the page's server. Absent in a scan kept from before this field. */
  say?: { syncMain: string; tidy: string; doNote: string; undo?: string; shots?: string; compare?: string }
  laptopMain: { ahead: number; behind: number }
  current: { branch: string; uncommitted: number }
  prs: PullRequest[]
  collisions: { a: number; b: number; files: string[]; count: number; clash?: 'yes' | 'no' | 'unknown'; clashFiles?: number
    /** The shared files, those with edits to the same lines first; for each side the lines added and removed. */
    edits?: { path: string; same: boolean | null; a: [number, number]; b: [number, number] }[] }[]
  laptopOnly: LaptopBranch[]
  /** The last versions of main, newest first. */
  recentMerges: Point[]
  /** The project's page on GitHub, '' when there is none. Absent, like the four below, in a scan kept from before this field. */
  repo?: string
  /** A website's version that visitors see, how many newer ones main holds, and what became of the newest. Null when nobody says. */
  online?: { sha: string; behind: number; newest: 'online' | 'going' | 'failed' | 'unknown' } | null
  /** The folders of this project on this Mac with files not saved as a version. */
  unsaved?: { folder: string; files: number }[]
  /** Those of them git could not read, so nothing is known about their files. */
  unread?: string[]
  /** How many more branches without a pull request there are than laptopOnly holds. */
  laptopOnlyMore?: number
  /** Where main is: a live website, GitHub only, or only this laptop. Absent in a scan kept from before this field. */
  where?: 'live' | 'github' | 'laptop'
  /** What kind of project this is; name is empty when it cannot be told. Absent in a scan kept from before this field. */
  kind?: { kind: string; name: string; madeWith: string }
  /** How many versions main holds. */
  versions?: number
  /** What to settle in the stage she is in: true and false are read from the project, null is a question for her. */
  gate?: { stage: string; items: { text: string; isDone: boolean | null }[] } | null
  /** The newest picture of the live site, when one was taken. */
  shot?: { url: string; at: string; sha: string; file: string } | null
  /** Whether there were style files to count colours in. */
  hasStyles?: boolean
  cleanup: { laptopBranches: number; githubBranches: number; worktrees: number }
  hardCodedColours: number
  issues: { total: number; closed: number }
  /** The project's task list (its GitHub issues), in order. Absent in a scan kept from before this field. */
  tasks?: { number: number; title: string; isDone: boolean; doneWhen: string; doneOn?: string; touches?: string[]; after?: number[]; needsYou?: boolean }[]
  /** The one path of the project, for websites and tools; the first that is not done is where she is. Empty when it
   * could not be worked out. Absent in a scan kept from before this field. */
  stages?: { name: string; isDone: boolean }[]
  /** The same path for a website, empty for a tool. Read `stages` instead: this stays for chats opened before it. */
  steps: { name: string; isDone: boolean }[]
  library: { total: number; drafts: number }
  /** The project's decision log as main holds it; url is empty when it is not on GitHub, null when there is no log. Absent in a scan kept from before this field. */
  decisions?: { count: number; path: string; url: string; entries?: { date: string; what: string; why: string; not: string }[] } | null
  /** Whether the project uses an AI model, and up to 5 plain lines of proof. Absent in a scan kept from before this field. */
  ai?: { has: boolean; evidence: string[] }
  /** The parts of the project and how they connect; null for a website with no pages. isForOthers is set only when it is not a website: whether others are meant to have it. Absent in a scan kept from before this field. */
  structure?: {
    parts: { id: string; name: string; about: string; from: number; paths: string[]; facts: { text: string; is: boolean | null; note: string; url?: string; verified?: string }[] | null; label?: string; why?: string; where?: string[]; scenes?: Scenario[] }[]
    /** Where main is read on GitHub, '' when it is not there. */
    source?: string
    links: [string, string, string][]
    isForOthers?: boolean
    isWriting?: boolean
  } | null
  scannedAt: string
  /** Set only when GitHub could not be reached: when its part was last read, 0 when never. */
  lastSeen?: number
}

export type Role = 'coordinator' | 'consultant' | 'checker'

/** One message in the panel: a report, a decision for Rachel, or a note to notice. */
export type Post = {
  id: string
  role: Role
  kind: 'report' | 'decision' | 'note'
  text: string
  /** For a decision: the choices she can pick. */
  options: string[]
  /** For a decision: the consultant's recommendation, as one short headline. */
  advice: string
  /** One plain sentence under the headline: what is going on. */
  context?: string
  /** Why the consultant recommends it, one sentence. */
  reason?: string
  /** Where the advice comes from, e.g. "Your library · Design tokens". */
  source?: string
  /** Engineering details (numbers, file names), shown only when she opens them. */
  detail?: string
  /** For a question asked at the end of a turn: the whole answer from the chat, so she can decide on the page. */
  full?: string
  /** The run of the Consultant or Checker this came from. Without one, a post under their name is the main agent's own. */
  by?: string
  /** For the Consultant's advice: the next step it offers. */
  next?: Step
  /** Who gives the advice, when that is not who asks: the card "Merge it?" carries the Checker's word. */
  adviceBy?: Role
  /** What it belongs to: the goal or task the chat was on when it asked. */
  about?: string
  /** True when a rule made it from the project's state, false when a session posted it. */
  isFromRules: boolean
  /** What Rachel answered for this post: the option's label or "Do it" pressed on the web page, or the choice she gave in the chat. Absent while it is open. */
  answered?: string
  /** The plain explanation shown under it on the web page, written when she pressed Explain. */
  explanation?: string
  /** True while that explanation is being written. */
  explainPending?: boolean
}

/** One persona's run in a test. */
export type TestTester = {
  id: string
  name: string
  persona: string
  method: string
  status: 'waiting' | 'running' | 'done' | 'could-not-test'
  found: number
}

/** One problem the testers met, merged across testers. */
export type TestFailure = {
  id: string
  title: string
  /** How many times it was seen. */
  seen: number
  /** The names of the testers who met it. */
  testers: string[]
  example: string
  where: string
  severity: 'high' | 'medium' | 'low'
  status: 'found' | 'fixing' | 'fixed' | 'needs-you'
  fix: string
}

/** One exchange with the site's AI: what a tester typed and what came back. */
export type TestTrace = {
  id: string
  tester: string
  input: string
  output: string
  verdict: 'ok' | 'bad'
  note: string
}

/** The latest test report. The Coordinator sends all of it but ranAt, which the mod adds. */
export type Tests = {
  target: string
  testers: TestTester[]
  failures: TestFailure[]
  traces: TestTrace[]
  /** What nobody tried. Reports from before 2026-12-20 do not have it. */
  notChecked?: string[]
  /** ISO time the report was last written. */
  ranAt: string
}

/** What the Checker said about one pull request, and which commit it had looked at. */
export type Verdict = {
  result: 'safe' | 'fix-first' | 'could-not-check'
  /** The commit the Checker read. */
  head: string
  /** The Checker's run that gave it. Without one the verdict does not count. */
  agent?: string
}

/** What one agent was last seen doing. Each is there only when it was really seen; times are in milliseconds. */
export type AgentFacts = {
  since?: number
  at?: number
  /** The last thing it did, in plain words. */
  last?: string
  /** The files it changed, the last one at the end. */
  files?: string[]
  /** What it was refused and has not got past yet. */
  waits?: string
  /** The same command failed this many times with no success in between. */
  stuck?: { what: string; times: number }
  /** The question its last turn ended with, by post id. */
  asked?: string
}

/** A question she typed on the page, with the answer once there is one. */
export type Ask = {
  id: string
  tab: 'now' | 'structure' | 'git' | 'tests' | 'review'
  text: string
  at: number
  answer?: string
  answeredAt?: number
  /** What the answer came with: handed over with it when she asks for work on it. */
  reason?: string
  source?: string
  files?: string
  next?: Step
  /** Consultant only when that helper really ran for it. */
  by?: 'consultant' | 'coordinator'
}

/** The one next step a recommendation offers (hooks/handoff.js). */
export type Step = 'investigate' | 'review' | 'plan' | 'dependencies' | 'test' | 'fix' | 'lesson' | 'act'

/** Something she asked for on the page, and how far it came. "copied" and "sent" are known only to the page. */
export type Request = {
  id: string
  at: number
  /** What it was pressed on: the id of the tip, post or question. */
  from: string
  /** A step, or the kind of button. */
  step: string
  label: string
  about: string
  state: 'received' | 'started' | 'completed' | 'blocked' | 'approval' | 'ended'
  /** The chat that took it, by its short name. */
  chat: string
  startedAt?: number
  endedAt?: number
  /** The result, in the Main agent's words. */
  note?: string
  /** The id of the question it waits for. */
  asks?: string
}

/** A helper the session started, with the exact prompt it was given. */
export type Helper = AgentFacts & {
  id: string
  name: string
  type: string
  prompt: string
  isDone: boolean
  /** How its run ended, and when. Absent while it runs. */
  end?: 'completed' | 'failed' | 'stopped'
  endedAt?: number
  /** The project it was started for. */
  project?: string
}

/** `goal` says which goal a step that begins with "Part 2: " belongs to, with its project: "shop:g1". */
export type PlanStep = { text: string; status: 'pending' | 'in_progress' | 'completed'; goal?: string }

/** One part of a goal. `after` holds the numbers, counted from 1, of the parts it waits for; `prs` the pull requests made for it. */
export type GoalPart = { name: string; note: string; status: 'next' | 'doing' | 'done'; after: number[]; steps: PlanStep[]; prs: number[] }

/** Something big she wants, in parts. Not agreed yet, it is an idea. It belongs to the project and outlives the chat that wrote it down. */
export type Goal = { id: string; title: string; isAgreed: boolean; parts: GoalPart[] }

/** What happens under one combination of conditions: `when` holds the option picked for each condition, by its place. */
export type Outcome = { when: number[]; is: 'works' | 'fails' | 'unknown'; title: string; text: string; where: string }

/** A small simulation on the Structure page: a question, conditions to change, and what happens for each combination. */
export type Scenario = {
  question: string
  conditions: { name: string; options: string[] }[]
  outcomes: Outcome[]
  /** What it takes for granted, '' when nothing. */
  assumes: string
  /** The change it suggests previewing. */
  change: { label: string; wish: string } | null
}

/** A question she asked about one component, and the simulation a chat made from the code. */
export type Explore = { id: string; part: string; ask: string; at: number; sha: string; status: 'asked' | 'ready'; scenario: Scenario | null }

/** A change she typed on the Structure page, and a chat's estimate of what it would touch. Nothing of it is built. */
/** One moment in a preview. acts: the change does something in it; want: what she would like to happen, each answer with the options that fit it. */
export type Moment = {
  name: string
  story: string
  today: { icon: string; title: string; text: string }
  results: { icon: string; title: string; text: string; acts: boolean }[]
  note: string
  want: { ask: string; answers: { text: string; fits: number[] }[] } | null
  where: string
}

export type Preview = {
  id: string
  /** Her own words. */
  wish: string
  /** When she asked, and which version of main it was about. */
  at: number
  sha: string
  status: 'asked' | 'ready'
  doneAt?: number
  /** Parts on the map that would change; isGone: it would be taken out; where: the file the estimate rests on, '' when it is inferred. */
  changed: { part: string; note: string; why: string; where?: string; isGone: boolean }[]
  /** Parts the project does not have yet; `from` is the part on the map that would use it, '' when none was named. */
  added: { name: string; note: string; why: string; from: string; place: string; verb?: string }[]
  /** Parts it may touch, where the code does not say; missing in previews from before this was added. */
  unknown?: { part: string; why: string }[]
  /** What else the chat could not tell, about no part in particular. */
  unsure: string
  /** source: the technique the advice comes from, with "(draft)" when she has not approved it; '' when none fits. */
  question: { text: string; advice: string; source: string; options: string[] } | null
  answers: { question: string; choice: string }[]
  /** The change in a few words, for the title. */
  title?: string
  /** The simulation she was exploring when she asked, as the project behaves today. */
  scene?: Scenario | null
  /** What changes in two sentences, and the heading of the side with the change: "With alerts". */
  summary?: string
  after?: string
  /** Real moments in the product, each with a result for every option of the question. */
  scenarios?: Moment[]
  /** The few steps the change touches, in order. */
  flow?: { name: string; kind: 'same' | 'changed' | 'new'; icon: string }[]
  /** Choices of hers that can wait until the plan. */
  undecided?: string[]
  /** By its usual name, what is really touched; only in an estimate the page's server made itself. */
  affected?: { name: string; kind: string; part: string; what: string; where: string }[]
  /** What to weigh before building it. */
  needs?: { name: string; why: string }[]
}

export type PanelState = {
  status: 'idle' | 'loading' | 'ready' | 'failed'
  scan: Scan | null
  note: string
  posts: Post[]
  helpers: Helper[]
  dismissed: string[]
  /** Answers to rule posts, by post id: rule posts are rebuilt on every scan, so their answer is kept here. */
  answered?: Record<string, string>
  /** Explanations of rule posts, by post id, kept for the same reason. */
  explained?: Record<string, string>
  /** Ids of rule posts whose explanation is being written. */
  explaining?: string[]
  /** The latest test report, replaced whole by the test_report tool. */
  tests?: Tests
  /** The Checker's latest verdict on each open pull request, by its number. */
  verdicts?: Record<string, Verdict>
  /** The Coordinator's own task list, copied as it works. It belongs to the session, not to a project. */
  plan?: PlanStep[]
  /** The project's big goals and ideas, the one last changed first. */
  goals?: Goal[]
  /** How many goals the project ever had, so the id of a dropped one is never given again. */
  goalCount?: number
  /** Her last questions to the Consultant. */
  asks?: Ask[]
  /** What she asked for on the page, the newest last. */
  requests?: Request[]
  /** The change she is previewing on the Structure page. Only the last one is kept. */
  preview?: Preview | null
  /** Her questions about how the project behaves, the newest first. */
  explores?: Explore[]
  /** True while the Coordinator is in a turn. */
  isWorking?: boolean
  /** What she asked while it was working, until its task list is written again. */
  queued?: string[]
  /** True once she opened Vibe Team in this chat. Until then the plugin adds nothing to it. */
  isAwake?: boolean
  /** Folder names directly inside ~/dev that are git projects, most recently worked on first: what she can switch to. */
  projects?: string[]
}

/** What one open chat is doing, kept where every chat can read it. */
export type ChatWork = {
  /** When the chat last said it is still open. */
  at: number
  /** The project it works on: not always the one on show. */
  project: string
  /** The project its task list was written for. */
  planFor: string
  isWorking: boolean
  /** The goal it took up, as "shop:g1", or ''. */
  onGoal: string
  plan: PlanStep[]
  /** What the main agent of the chat was last seen doing. Absent from a chat opened with an older version. */
  main?: AgentFacts
  helpers: Helper[]
  queued: string[]
}

/**
 * What the panel remembers about one project, kept in $.store under "bundle:<folder name>" while another
 * project is watched. Rule posts are not in it: they come from that project's next scan.
 */
export type ProjectMemory = {
  posts: Post[]
  dismissed: string[]
  answered: Record<string, string>
  explained: Record<string, string>
  verdicts: Record<string, Verdict>
  tests: Tests | null
  goals: Goal[]
  /** How many goals the project ever had, so the id of a dropped one is never given again. */
  goalCount?: number
  asks?: Ask[]
  requests?: Request[]
  preview?: Preview | null
  explores?: Explore[]
}

/** One line of panel/inbox.jsonl: a button Rachel pressed on the web page. */
export type Click = {
  at?: number
  kind?: 'choice' | 'do' | 'explain' | 'skip' | 'sync' | 'tidy' | 'task' | 'part' | 'version' | 'undo' | 'shots' | 'compare' | 'ask' | 'handoff' | 'watch' | 'read' | 'preview' | 'explore'
  postId?: string | null
  choice?: number | null
  /** For kind "watch": the folder name inside ~/dev to switch the panel to. */
  project?: string
  /** What she typed. For kind "ask": her question, and the part of the page she asked it on. For "preview": the change. */
  text?: string
  tab?: string
  /** For kind "handoff": which step she asked for. */
  step?: string
  /** The project her page showed at the press. Absent from a page opened by an older version. */
  shown?: string
  /** With "Draft a plan": the estimate, when the page's server made it and no chat has seen it. */
  preview?: Preview
}

declare module 'claude-code' {
  interface PluginState {
    'vibe-team': { panel: Shaped<PanelState>; awake: Shaped<boolean> }
  }
}
