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
  /** Main holds it already, by its commits or by the same content; `by` is the pull request that brought it in. Null when it does not. gone: its commits are there, but not all of its changes. */
  inMain?: { how: 'commits' | 'content' | 'gone'; by: number | null } | null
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

/** One version of the project. place: main; the branch checked out in the project folder; one in a worktree; or a branch checked out nowhere on this Mac. */
export type MapVersion = { name: string; place: 'main' | 'folder' | 'worktree' | 'branch'; folder?: string }

export type Structure = {
  /** holds: what was recognized inside a component, each with the files it was read from. more: how many are not listed. */
  parts: { id: string; name: string; about: string; from: number; paths: string[]; facts: { text: string; is: boolean | null; note: string; url?: string; verified?: string }[] | null; label?: string; why?: string; where?: string[]; scenes?: Scenario[]
    holds?: { title: string; items: { name: string; where: string[]; note?: string }[]; more?: number }[]; holdsNote?: string }[]
  /** Where this version is read on GitHub, '' when it is not there. */
  source?: string
  links: [string, string, string][]
  /** Set only when it is not a website: whether others are meant to have it. */
  isForOthers?: boolean
  isWriting?: boolean
  /** A website without a backend: the component "server" is the code that runs in the browser. */
  isInBrowser?: boolean
  /** One sentence when not every code file was read. */
  unread?: string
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
  /** README and plan files that exist. Absent in a scan from before 2026-12-21. */
  planFiles?: string[]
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
  decisions?: { count: number; path: string; url: string; entries?: LoggedDecision[]; /** The branch it was read from, when that is not main. */ on?: string } | null
  /** How far the version that holds the product is saved. Counts of commits; `uncommitted` is null when its folder is another worktree. Absent in an older scan. */
  saved?: { sha: string; date: string; name: string; place: string; commits: number; notInMain: number; notOnGitHub: number; only: number; uncommitted: number | null; isMain: boolean; hasMain: boolean; hasGitHub: boolean; hasCopy: boolean }
  /** Files with automated tests in that version. How many there are says nothing about whether they pass. */
  testFiles?: number
  /** Whether the project uses an AI model, and up to 5 plain lines of proof. Absent in a scan kept from before this field. */
  ai?: { has: boolean; evidence: string[] }
  /** The parts of the project and how they connect, in the version that `mapVersion` names; null when it has none to show. Absent in a scan kept from before this field. */
  structure?: Structure | null
  /** The version `structure` was read from, and why that one. Absent, like otherVersions, in a scan kept from before this field: it was main then. */
  mapVersion?: MapVersion & {
    /** Set only when it is another kind of project than main. */
    kind?: Scan['kind']
    /** One sentence, for the page. */
    why: string
    /** Several branches could be the current one, and Git does not show which. */
    isUnsure?: boolean
    /** Files in the project folder that are not committed, so not on the map. */
    uncommitted?: number
    /** Why there is no map, and one step that helps. */
    empty?: { why: string; next: string }
  }
  /** Up to three other versions with app code, each with its own map. */
  otherVersions?: (MapVersion & { kind: { kind: string; name: string; madeWith: string }; structure: Structure })[]
  /** For each requirement that was tried: whether what it is about is still the same. One that cannot be told is absent. */
  evidence?: Record<string, { isSame: boolean; changed: string[]; isGone?: boolean }>
  /** The planned files and folders that exist in the version the map shows. */
  plannedThere?: string[]
  /** When each of those first came into the project, in seconds. One that cannot be told is absent. */
  plannedSince?: Record<string, number>
  scannedAt: string
  /** Set only when GitHub could not be reached: when its part was last read, 0 when never. */
  lastSeen?: number
}

/** One entry of docs/DECISIONS.md. A part that was not recorded is empty. */
export type LoggedDecision = {
  date: string
  title: string
  /** The title was cut from a longer line, because the entry has none of its own. */
  isCut: boolean
  what: string
  why: string
  not: string[]
  scope: string
  source: string
  replaces: string
  status: string
  isKey: boolean
  /** How it was built: files, parameters. The page folds it away. */
  details?: string
  /** The whole old text, when the entry was given a title later. */
  original: string
}

/** Past decisions and lessons one chat was given for what she asked, newest chat first in the store under "shared:<project>". */
export type SharedWith = {
  chat: string
  at: number
  /** Her last message that brought one of them, shortened. */
  ask: string
  /** `words` are those her message shares with the entry; `why` is the chat's own sentence, when it wrote one. */
  items: { id: string; words: string[]; why: string }[]
}

export type Role = 'coordinator' | 'consultant' | 'checker'

/** One message in the panel: a report, a decision for the owner, or a note to notice. */
/** What experience taught, as one row of panel/lessons.json holds it. */
export type Lesson = {
  title: string
  /** Where it was learned: a goal, a test, a correction. */
  goal: string
  wrong: string
  worked?: string
  change: string
  /** The title of the decision it is about. */
  decision?: string
}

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
  /** The chat that asked, by its short name: her answer goes to that one. */
  chat?: string
  /** What it belongs to: the goal or task the chat was on when it asked. */
  about?: string
  /** True when a rule made it from the project's state, false when a session posted it. */
  isFromRules: boolean
  /** When a session posted it. */
  at?: number
  /** Whether the goal waits for it. Absent: it does. Recommended and optional ones never stand under "Needs you". */
  weight?: 'recommended' | 'optional'
  /** What it was posted for: a goal, the part of it that was under way, a request she made. It closes when that is settled. */
  tie?: { goal?: string; part?: number; request?: string }
  /** What the project must show before it is over: a copy on GitHub, or a published site. */
  until?: 'github' | 'online' | ''
  /** Closed without an answer from her, because of what is known now. `answered` is set with it. */
  closed?: { why: string; at: number }
  /** A lesson suggested to her. It is saved only when she presses Save lesson. */
  lesson?: Lesson
  /** What the owner answered for this post: the option's label or "Do it" pressed on the web page, or the choice she gave in the chat. Absent while it is open. */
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
  /** The kind of test this tester ran. Absent in reports from before 2026-12-20. */
  kind?: TestKind
}

/** Git's fingerprint of each file a result is about: in the version that was tried, and in main at that moment. */
export type Mark = { branch: string; files: Record<string, string>; main: Record<string, string> }

/** The kinds of test a chat can run and write down. */
export type TestKind = 'browser' | 'accessibility' | 'ai' | 'manual' | 'agreed'

/** How much a finding matters to one person who meets it, however many did. */
export type Impact = 'blocker' | 'major' | 'minor' | 'suggestion'

/** Found, Fixing, Retesting, Verified; "fixed" is a fix nobody has tried again yet. "later" and "dismissed" are hers. */
export type FindingStatus = 'found' | 'fixing' | 'retesting' | 'fixed' | 'verified' | 'needs-you' | 'later' | 'dismissed'

/** What happened when the steps of a finding were done again after its fix. */
export type Retest = { result: 'passed' | 'failed'; by: string; how: string; at: string }

/** One thing that was agreed, and what happened when it was tried on the product. Its words come from the project's plan or from the "Done when" of a task. */
export type Criterion = {
  id: string
  title: string
  result: 'passed' | 'failed' | 'not-tested'
  /** What should happen, and what did. A result without what was seen is not taken. */
  expected: string
  observed: string
  steps: string[]
  /** Who or what tried it: "Signed-out browser". */
  by: string
  at: string
  /** The version of main at that moment; empty when that is not known. */
  on: string
  /** The goal it belongs to, and the numbers of the parts that have to be built before it can be tried. */
  goal?: string
  needs?: number[]
  /** The planned components it is about, and the files and folders. */
  about?: string[]
  paths?: string[]
  /** What those files were when it was tried (plugin/scripts/standing.py). */
  mark?: Mark
  task?: number
  picture?: string
  /** For one that failed: what to look at or do first. */
  next?: string
  /** She wrote or changed it: a chat does not reword it. */
  isHers?: boolean
}

/** The last time one kind of test was run. */
export type TestRun = {
  kind: TestKind
  target: string
  /** What was really done, one short line. */
  did: string
  at: string
  /** The pull requests it tried, by number, with the commit each was at. */
  prs: Record<string, string>
  /** Where the tested version ran. Absent when that was not said. */
  place?: 'local' | 'preview' | 'live'
}

/** Why, who said so, and when. "consultant" only when that helper really ran. */
export type Advice = { why: string; by: 'consultant' | 'coordinator'; at: string }
/** What several findings have in common. `name` is the `pattern` those findings carry. */
export type Cause = Advice & {
  name: string
  fix: string
  /** The same in the words of the code. */
  technical?: string
  /** Absent: only suspected. `proof` says what was seen, or for "unclear" what is still missing. */
  status?: 'confirmed' | 'ruled-out' | 'unclear'
  proof?: string
  /** What was seen when each finding of the group was tried by itself. */
  tried?: { id: string; holds: boolean; how: string }[]
  /** The cheapest way to find out whether the suspicion is right. */
  check?: Advice & { title: string; detail: string }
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
  /** Only in reports from before 2026-12-20, or when a chat gave no impact. Never turned into one. */
  severity?: 'high' | 'medium' | 'low'
  impact?: Impact
  status: FindingStatus
  /** What was or will be done about it. */
  fix: string
  /** The rest is there only when it was written down. */
  expected?: string
  steps?: string[]
  evidence?: string
  recommend?: string
  /** The cause it shares with other findings, in a few words. */
  pattern?: string
  /** She put it in this group, or in none: an analysis does not move it. */
  isGroupHers?: boolean
  // What it costs the person who meets it, and what nobody could try because of it.
  effect?: string
  untested?: string
  // Which test met it: the test users, or the check of the requirements. The plugin knows it from the kind of run.
  source?: 'users' | 'requirements'
  /** What stops it from coming back: something the computer decides, or a written rule. */
  guard?: {
    kind: 'check' | 'rule'
    what: string
    /** The proof of a check: what it said on the original mistake, and on the fixed version. Without both it is shown as not proven. */
    failedOn?: string
    passedOn?: string
  }
  /** A check or rule somebody advises and nobody has made yet. */
  proposal?: Advice & { kind: 'check' | 'rule'; verifies: string }
  /** She wants no check or rule for this one. */
  noGuard?: boolean
  /** The next step, and who can take it: with "you" only she can, so the page offers no "Ask for a fix". */
  action?: { who: 'you' | 'agent'; title: string; why: string; steps: string[] }
  /** A picture taken with plugin/scripts/evidence.py, inside panel/shots. */
  picture?: string
  retest?: Retest
  /** How many testers there were when it was found, and when that was. */
  of?: number
  foundAt?: string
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

/** The test report. A finding stays until the chat drops it; testers and runs are those of the last run of each kind. */
export type Tests = {
  target: string
  testers: TestTester[]
  failures: TestFailure[]
  traces: TestTrace[]
  /** What nobody tried. Reports from before 2026-12-20 do not have it. */
  notChecked?: string[]
  /** What was agreed, each with its last result. */
  criteria?: Criterion[]
  /** The last run of each kind. Absent in reports from before 2026-12-20. */
  runs?: TestRun[]
  /** The suspected causes, and when the findings were last read for them. */
  causes?: Cause[]
  analyzedAt?: string
  /** Ids of requirements she took out: a chat does not bring them back. */
  removed?: string[]
  /** ISO time of the last run. */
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
  /** The question this asks the Consultant about again, as a second opinion. */
  of?: string
  /** Consultant only when that helper really ran for it. */
  by?: 'consultant' | 'coordinator'
  /** The Consultant ran in a turn about several questions, so whose answer this is cannot be known. */
  isUnsure?: boolean
  /** The chat that took it, when its turn began, and why no answer came. Each only when it was seen. */
  chat?: string
  startedAt?: number
  failed?: string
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
  state: 'received' | 'started' | 'completed' | 'blocked' | 'approval' | 'ended' | 'failed'
  /** Who carries it out: a background agent, or the scan itself. Absent: the Main agent. */
  by?: 'apart' | 'scan'
  /** The commit a check was made on. The page says so when the code has changed since. */
  on?: string
  /** What changed and where to look at it: files, a branch, a pull request. */
  detail?: string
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
  /** It carries out a check from the page, apart from the conversation: the main agent does not wait for it. */
  isApart?: boolean
  id: string
  name: string
  type: string
  prompt: string
  /** The questions from the page that the turn was answering when this helper started. */
  forAsks?: string[]
  isDone: boolean
  /** How its run ended, and when. Absent while it runs. */
  end?: 'completed' | 'failed' | 'stopped'
  endedAt?: number
  /** The main agent stopped it itself. Absent when nobody saw who did. */
  stoppedBy?: 'main'
  /** The project it was started for. */
  project?: string
  /** The part of a goal that was under way when it started. */
  part?: { goal: string; number: number }
  /** What it reported when it ended. Told to the page with its record, not with every change. */
  result?: string
}

/** One thing an agent was seen doing: how often in a row, and whether it failed. */
export type AgentAct = { at: number; what: string; times?: number; isFailed?: boolean }

/** A file an agent left, by its full path. edit: changed with an edit tool. command: named in a command that ran while it changed.
 *  during: it changed while a command of this agent ran, and somebody else can have written it. */
export type AgentFile = { path: string; at: number; how: 'edit' | 'command' | 'during' }

/** What is kept about one agent of a project, after its run and after its chat. Kept in $.store under "agents:<project>". */
export type AgentRecord = {
  /** The helper's own id, or "main-<chat>" for the main agent of a chat. */
  id: string
  isMain: boolean
  name: string
  type: string
  /** What it was asked to do. Empty for a main agent: that one works on her messages. */
  prompt: string
  project: string
  /** The chat it belongs to, by its short name, and the link that opens it in Claude. */
  chat: string
  link: string
  since: number
  at?: number
  end?: 'completed' | 'failed' | 'stopped'
  endedAt?: number
  stoppedBy?: 'main'
  waits?: string
  stuck?: { what: string; times: number }
  /** The part of a goal that was under way when it started. */
  part?: { goal: string; number: number }
  acts: AgentAct[]
  files: AgentFile[]
  /** What it reported when it ended, in its own words. */
  result?: string
}

/** `goal` says which goal a step that begins with "Part 2: " belongs to, with its project: "shop:g1". */
export type PlanStep = { text: string; status: 'pending' | 'in_progress' | 'completed'; goal?: string }

/** One part of a goal. `after` holds the numbers, counted from 1, of the parts it waits for; `prs` the pull requests made for it. */
export type GoalPart = {
  name: string
  note: string
  status: 'next' | 'doing' | 'done'
  after: number[]
  /** What it waits for besides other parts, such as "your three reference images". Absent when nothing was written down. */
  waits?: string
  /** A result of this part that she asked to see before it is used, and has not said yes to: the id of the review. */
  look?: string
  steps: PlanStep[]
  prs: number[]
}

/** What was checked of a result, each with its evidence. One that is missing was not checked, and none stands for another. */
export type LookChecks = {
  works?: { passed: boolean; how: string }
  facts?: { passed: boolean; how: string; source: string }
  /** A person who knows the subject, never an agent. */
  expert?: { who: string; said: string }
}
/** What a chat reads of a result that was handed over: panel/looks/<project>/reviews.json, written by scripts/reviews.py. */
export type Reviewed = { id: string; isRequired?: boolean; part?: { goal: string; number: number; name: string }; versions: { number: number; title: string; asked: string; chat: string; shown: string[]; address: string }[] }
/** A review that holds up what comes after a part of a goal. */
export type LookWait = { id: string; part: { goal: string; number: number; name: string } }

/** Something big she wants, in parts. Not agreed yet, it is an idea. It belongs to the project and outlives the chat that wrote it down. */
export type Goal = {
  id: string
  title: string
  isAgreed: boolean
  parts: GoalPart[]
  /** The results she agreed to, each something a person can see. Absent on goals from before 2026-12-21: those end with their last part. Empty: nobody wrote them down yet. */
  doneWhen?: GoalResult[]
  /** What was accomplished and seen. Present only while every result is still the one that was seen. */
  verified?: GoalProof
  /** The components it needs and how they connect, as the chat proposed them. */
  design?: Design
}

/** One planned component. `kind` is what the map would call it. */
export type DesignPart = {
  name: string
  kind: string
  /** What people can do with it. */
  does: string
  why: string
  needs: string[]
  /** Not needed for the first version. */
  isLater: boolean
  /** Where it is, or will be, in the code. */
  paths: string[]
  /** Its kind was on the map already when it was planned; asked only when it names no files. Absent: unknown. */
  had?: boolean
  /** When it was first planned, in milliseconds. */
  plannedAt?: number
  /** It is what the owner said yes to. */
  isAgreed?: boolean
  /** What the owner said yes to under this name, when a chat changed it since. */
  agreedAs?: AgreedPart
}
export type AgreedPart = Pick<DesignPart, 'does' | 'kind' | 'needs' | 'isLater'>
/** dropped: what the owner said yes to and a chat left out since. */
export type Design = { parts: DesignPart[]; assumes: string[]; dropped?: { name: string; agreedAs: AgreedPart }[] }

/** One agreed result, and what was seen when somebody looked. */
export type GoalResult = { text: string; result: '' | 'passed' | 'failed'; how: string; by: '' | 'agent' | 'you'; at: number }
export type GoalProof = {
  /** What was accomplished, in one or two sentences. */
  summary: string
  /** Where it can be opened, or ''. */
  link: string
  /** Where to find or use it, when there is no link. */
  see: string
  /** An example of a change she could ask for next. */
  next: string
  at: number
  /** The version of the project that was checked. */
  sha: string
}

/** How this project was last published by a chat, so a later one does it the same way. */
export type Publishes = { how: string; link: string; at: number }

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
export type Explore = { id: string; part: string; ask: string; at: number; sha: string; status: 'asked' | 'ready' | 'failed'; why?: string; scenario: Scenario | null }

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
  status: 'asked' | 'ready' | 'failed'
  /** Why there is no estimate; only when it failed. */
  why?: string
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
  /** The test report, written by the test_report tool and by her presses on a finding. */
  tests?: Tests
  /** The Checker's latest verdict on each open pull request, by its number. */
  verdicts?: Record<string, Verdict>
  /** The Coordinator's own task list, copied as it works. It belongs to the session, not to a project. */
  plan?: PlanStep[]
  /** The project's big goals and ideas, the one last changed first. */
  goals?: Goal[]
  /** How many goals the project ever had, so the id of a dropped one is never given again. */
  goalCount?: number
  publishes?: Publishes | null
  /** Her last questions under "Ask Tiny PM", and the second opinions she asked for. */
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
  /** True once she opened Tiny PM in this chat. Until then the plugin adds nothing to it. */
  isAwake?: boolean
  /** Folder names directly inside the projects folder that are git projects, most recently worked on first: what she can switch to. */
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
  /** On no project of its own yet: it takes up the one whose page asks something of it. */
  isFree?: boolean
  /** Opens this chat in Claude on this Mac; '' when the app gave none. */
  link?: string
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
  publishes?: Publishes | null
  asks?: Ask[]
  requests?: Request[]
  preview?: Preview | null
  explores?: Explore[]
}

/** One line of panel/inbox.jsonl: a button the owner pressed on the web page. */
export type Click = {
  at?: number
  kind?: 'choice' | 'do' | 'explain' | 'skip' | 'sync' | 'tidy' | 'task' | 'part' | 'version' | 'undo' | 'shots' | 'compare' | 'ask' | 'second' | 'handoff' | 'finding' | 'test' | 'pattern' | 'trial' | 'require' | 'regroup' | 'memory' | 'watch' | 'read' | 'preview' | 'explore' | 'review'
  /** For kind "review": the version she saw, what she said about it, and the place she pointed at. `text` is her words, `postId` the review. */
  version?: number
  say?: 'good' | 'feedback'
  spot?: { file: string; x: number; y: number; where: string }
  /** Already given to the chat that made the result, or to the one that takes over. */
  isRouted?: boolean
  /** For kind "regroup": the findings she moves, each to a group ("cause.dead-links") or to "none". */
  moves?: Record<string, string>
  postId?: string | null
  choice?: number | null
  /** For kind "watch": the folder name inside the projects folder to switch the panel to. */
  project?: string
  /** What she typed. For kind "ask": her question, and the part of the page she asked it on. For "preview": the change. */
  text?: string
  tab?: string
  /** For kind "handoff": which step she asked for. */
  step?: string
  /** Another chat took it from the inbox and gave it to the one it is for: it is not passed on a second time. */
  isPassed?: boolean
  /** The project her page showed at the press. Absent from a page opened by an older version. */
  shown?: string
  /** With "Draft a plan": the estimate, when the page's server made it and no chat has seen it. */
  preview?: Preview
}

declare module 'claude-code' {
  interface PluginState {
    'vibe-team': { panel: Shaped<PanelState>; awake: Shaped<boolean>; own: Shaped<string> }
  }
}
