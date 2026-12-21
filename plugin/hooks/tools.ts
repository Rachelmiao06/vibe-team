// The tools and helpers a chat gets. Words only: nothing here runs or asks anything.
import type { EngineInterface } from 'claude-code'

export const POST_TOOL = 'mcp__vibe-team__post'

export const TEST_TOOL = 'mcp__vibe-team__test_report'

export const WATCH_TOOL = 'mcp__vibe-team__watch'

export const GOAL_TOOL = 'mcp__vibe-team__goal'

// What the tester may use: reading tools, and the browser pane's tools by name. No tool that edits a file.
export const TESTER_TOOLS = [
  'Read',
  'Grep',
  'Glob',
  'Bash',
  'mcp__Claude_Browser__navigate',
  'mcp__Claude_Browser__computer',
  'mcp__Claude_Browser__read_page',
  'mcp__Claude_Browser__get_page_text',
  'mcp__Claude_Browser__find',
  'mcp__Claude_Browser__javascript_tool',
  'mcp__Claude_Browser__read_console_messages',
  'mcp__Claude_Browser__resize_window',
  'mcp__Claude_Browser__tabs_create',
  'mcp__Claude_Browser__tabs_close',
  'mcp__Claude_Browser__browser_batch',
]

const IMPACT = {
  type: 'string',
  enum: ['blocker', 'major', 'minor', 'suggestion'],
  description: 'blocker: someone cannot do what they came for. major: they can, but with real trouble, or are told something wrong. minor: a small annoyance. suggestion: nothing is broken, it could be better',
} as const
const STATUS = { type: 'string', enum: ['found', 'fixing', 'retesting', 'fixed', 'verified', 'needs-you', 'later', 'dismissed'], description: 'later and dismissed only when she said so' } as const
const PATTERN = { type: 'string', description: 'The name of the pattern it shares with other findings, in the same words for each: "Interactive elements do not respond"' } as const
const GUARD = {
  type: 'object',
  description: 'What now stops it from coming back, once that exists and was seen failing on the old mistake',
  properties: {
    kind: { type: 'string', enum: ['check', 'rule'], description: 'check: the computer decides it by itself. rule: written down for a chat to follow' },
    what: { type: 'string', description: 'One sentence: "A test opens the menu and presses Escape"' },
    failedOn: { type: 'string', description: 'For a check: what it said when it ran on the original mistake, e.g. "Failed on 3f2a1c0: focus was on the page, not the button". Only from a real run' },
    passedOn: { type: 'string', description: 'For a check: what it said on the fixed version. Only from a real run' },
  },
  required: ['kind', 'what'],
} as const
const BY = { type: 'string', enum: ['consultant', 'coordinator'], description: 'consultant only when vibe-team:consultant gave this advice; else coordinator (you)' } as const
const PROPOSAL = {
  type: 'object',
  description: 'Advice for a fixed and retested finding that nothing guards yet. She decides whether it is made',
  properties: {
    kind: GUARD.properties.kind,
    verifies: { type: 'string', description: 'Exactly what it would do and expect, one sentence: "Close the menu with Escape and expect the focus on the menu button"' },
    why: { type: 'string', description: 'What could bring the problem back, one sentence' },
    by: BY,
  },
  required: ['kind', 'verifies', 'why', 'by'],
} as const
const ACTION = {
  type: 'object',
  description: 'The next step. Needed with status "needs-you"',
  properties: {
    who: { type: 'string', enum: ['you', 'agent'], description: 'you: only Rachel can do it (an account, a setting, a fact). agent: a chat can' },
    title: { type: 'string', description: 'The step as an action: "Check your deployment settings"' },
    why: { type: 'string', description: 'What is wrong and what to find out first, one or two sentences' },
    steps: { type: 'array', items: { type: 'string' }, description: 'For who "you": where to go and what to press, one action a step. Only what you looked up' },
  },
  required: ['who', 'title'],
} as const
const PICTURE = { type: 'string', description: 'What plugin/scripts/evidence.py printed as picture. Never another path' } as const
const RETEST = {
  type: 'object',
  description: 'After the fix, the same steps done again on the fixed version',
  properties: {
    result: { type: 'string', enum: ['passed', 'failed'] },
    by: { type: 'string', description: 'Who did them: a tester\'s name, "Main agent", "Rachel"' },
    how: { type: 'string', description: 'What was done and seen, one plain sentence' },
  },
  required: ['result', 'by', 'how'],
} as const

// The tools a chat gets when Vibe Team opens.
export const TOOLS: Parameters<EngineInterface['tool']['register']>[0][] = [
  {
    name: 'post',
    description:
      'Post one message to the Vibe Team page, which Rachel reads instead of logs. Use it while you coordinate work for her. kind "report": one sentence on what just happened. kind "decision": she must choose; give 2 or 3 short options, and put the recommended one with its reason in advice. kind "note": something she should notice. role says who is speaking: coordinator (you), consultant (advice on a better way), checker (what a review or check found); left out, role is coordinator and kind is report. A decision post answers with its id: keep it for answers. Plain words, no logs, in the language she is writing in.',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', enum: ['coordinator', 'consultant', 'checker'] },
        kind: { type: 'string', enum: ['report', 'decision', 'note'] },
        text: { type: 'string', description: 'A short plain headline: what happened, the question to decide, or the advice in a few words. Say what it means for her site, not its ticket number; put numbers and file names in detail' },
        options: { type: 'array', items: { type: 'string' }, description: 'For a decision: 2 or 3 short choices, each a whole phrase of a few words (40 letters at most)' },
        context: { type: 'string', description: 'One plain sentence under the headline: what is going on. No ticket numbers or file names' },
        advice: { type: 'string', description: 'For a decision: the recommendation as a short headline, e.g. "Consultant recommends updating first"' },
        reason: { type: 'string', description: 'For a decision: why, in one sentence' },
        source: { type: 'string', description: 'For consultant advice: where it comes from, e.g. "Your library · Name the library"' },
        detail: { type: 'string', description: 'Engineering details (PR numbers, file names, branch names). Hidden until she opens them: anything she would lose or that stops working goes in context, never only here' },
        answers: {
          type: 'object',
          description:
            'Marks an earlier decision as answered, for when Rachel answered it in the chat instead of pressing its button. Give postId (the id the decision post returned), or match (words its headline contains, any case; it must fit exactly one open decision). The call may carry only this and a short report text',
          properties: {
            postId: { type: 'string', description: 'The exact id of the decision, e.g. post-… or rule-pr-12' },
            match: { type: 'string', description: 'Used when there is no postId: words the headline of exactly one open decision contains' },
            choice: { type: 'string', description: 'What she chose, in a few words' },
          },
          required: ['choice'],
        },
      },
      required: ['text'],
    },
    isDeferred: false,
  },
  {
    name: 'test_report',
    description:
      'Write what a test found on the Tests page, which Rachel reads. After a run: target, kind, did, testers, failures (the findings; the same problem from several testers is one). Findings from before stay until you drop them, so send only this run\'s. When one finding moves on, send only update with its id. status: "found", "fixing" (you are fixing it now), "retesting" (its steps are being done again now), "verified" (they were done again after the fix and passed: only together with retest), "fixed" (the fix is made, nobody tried it again yet), "needs-you" (her decision). impact is how bad it is for one person who meets it, never how many did: one person locked out comes before four who saw an overlap. traces only for a project that uses AI. Follow ~/dev/vibe-team/plugin/guides/writing.md; no file names in title.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['browser', 'accessibility', 'ai', 'manual', 'agreed'], description: 'The kind of test. agreed: what was agreed was tried, one thing at a time. browser: test users walked the pages. accessibility: keyboard, screen reader and contrast on purpose. ai: questions to the site\'s AI. manual: Rachel tried it herself and told you what she saw. Left out: browser' },
        target: { type: 'string', description: 'What was tested, in a few words: "a local copy with pull request 48", "the preview"' },
        place: { type: 'string', enum: ['local', 'preview', 'live'], description: 'Where the tested version ran: a local copy, the preview of a pull request, or the live site' },
        did: { type: 'string', description: 'What was really done, one short line, e.g. "Keyboard only, on three pages"' },
        prs: { type: 'array', items: { type: 'number' }, description: 'Numbers of the pull requests the tested version holds; left out when it was only main' },
        testers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string', description: 'The persona\'s name, e.g. Maya' },
              persona: { type: 'string', description: 'Who they are, one short line' },
              method: { type: 'string', description: 'How they use the site, one short line' },
              status: { type: 'string', enum: ['waiting', 'running', 'done', 'could-not-test'], description: 'could-not-test: the tester answered "Could not test"' },
              found: { type: 'number', description: 'How many findings this tester reported' },
            },
            required: ['id', 'name', 'status'],
          },
        },
        failures: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short words and dashes, e.g. "login-screen". The same finding keeps its id in every call, also when a later run meets it again' },
              title: { type: 'string', description: 'What fails for the person, one thing they try to do, no code: "Saving a product fails", "Visitors hit a login screen", "Mobile tap targets are too small". Two things that fail are two findings, also with one cause' },
              seen: { type: 'number', description: 'How many times it was seen across testers' },
              testers: { type: 'array', items: { type: 'string' }, description: 'Names of the testers who met it themselves. Never one who could not get that far' },
              example: { type: 'string', description: 'What happened, one or two short sentences: "Clicking Save does nothing. The Saved page remains empty."' },
              where: { type: 'string', description: 'Only the names of the pages, separated by commas: "Home, Saved, Contact"' },
              impact: IMPACT,
              expected: { type: 'string', description: 'What should have happened, one sentence' },
              effect: { type: 'string', description: 'What it costs the person, one sentence: "Visitors cannot save products for later."' },
              untested: { type: 'string', description: 'What nobody could try because of it: "Removing a saved product". Left out when nothing was blocked' },
              steps: { type: 'array', items: { type: 'string' }, description: 'The exact steps to see it again' },
              evidence: { type: 'string', description: 'What proves it: the words on the page, an error, a size. File names and code belong here' },
              recommend: { type: 'string', description: 'The fix you recommend, one plain sentence without code: "Make the Save button respond to clicks and to the keyboard."' },
              action: ACTION,
              picture: PICTURE,
              pattern: PATTERN,
              guard: GUARD,
              status: STATUS,
              fix: { type: 'string', description: 'What was done about it, one plain sentence; empty while nothing was' },
              retest: RETEST,
            },
            required: ['id', 'title', 'impact', 'status'],
          },
        },
        update: {
          type: 'array',
          description: 'Findings that moved on. Only what changed; everything else stays',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, status: STATUS, impact: IMPACT, recommend: { type: 'string' }, fix: { type: 'string' }, retest: RETEST, pattern: PATTERN, action: ACTION, proposal: PROPOSAL, guard: GUARD },
            required: ['id'],
          },
        },
        patterns: {
          type: 'array',
          description: 'Error analysis: one entry for each cause. The findings it explains carry the same name in pattern',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'What goes wrong, in a few words, not a page and no code: "Buttons aren\'t connected to their actions"' },
              why: { type: 'string', description: 'The suspected cause, one or two short sentences without code words: "Save, Remove and Copy look like buttons, but the code that handles clicks skips them." Never a tag, a function or a file name' },
              technical: { type: 'string', description: 'The same in the words of the code: files, lines, selectors' },
              fix: { type: 'string', description: 'The one fix you recommend for all of them, one or two short sentences' },
              by: BY,
              status: { type: 'string', enum: ['suspected', 'confirmed', 'ruled-out', 'unclear'], description: 'suspected: grouped from the findings. The others only after it was investigated, with proof; confirmed also needs tried for every open finding of the group. unclear: it could not be settled' },
              tried: {
                type: 'array',
                description: 'What was seen when each finding was tried by itself',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, holds: { type: 'boolean', description: 'true: this cause explains this finding. false: it has another cause' }, how: { type: 'string', description: 'What was done and seen, one sentence: "Called directly, Remove emptied the list; pressed, nothing happened."' } },
                  required: ['id', 'holds', 'how'],
                },
              },
              proof: { type: 'string', description: 'What was seen that settles it, at most two sentences. For unclear: what is still missing to know' },
              check: {
                type: 'object',
                description: 'The cheapest way to find out whether the suspected cause is right, before anything is fixed. Left out when nothing is left to find out',
                properties: {
                  title: { type: 'string', description: 'The question the check answers, without code words: "Check whether these buttons share the same problem"' },
                  why: { type: 'string', description: 'What the answer decides, one or two sentences: "Test each action by itself. If the actions work, fixing how the buttons trigger them may resolve all three."' },
                  detail: { type: 'string', description: 'How it is tested, step by step in one to three sentences, for every finding of the group and not only the first' },
                  by: BY,
                },
                required: ['title', 'why', 'by'],
              },
            },
            required: ['name', 'why', 'fix', 'by'],
          },
        },
        analyzed: { type: 'boolean', description: 'true when all findings were read for shared causes, also when none was found' },
        criteria: {
          type: 'array',
          description: 'What was agreed, each tried on the running product. Send only those that are new or were tried again; the others stay',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short words and dashes, the same in every call: "opens-from-github". Left out when task is given' },
              task: { type: 'number', description: 'The number of the task, when this is its "Done when"' },
              title: { type: 'string', description: 'What was agreed, as something a person can do: "Anyone can open my portfolio from GitHub"' },
              expected: { type: 'string', description: 'What should happen, one short sentence' },
              observed: { type: 'string', description: 'What did happen, one short sentence. Left out when not tested' },
              result: { type: 'string', enum: ['passed', 'failed', 'not-tested'], description: 'not-tested: nobody could try it, or not yet' },
              steps: { type: 'array', items: { type: 'string' }, description: 'The exact steps that were done' },
              by: { type: 'string', description: 'Who or what tried it, not the one who built it: "Signed-out browser", "Ivy, by keyboard"' },
              next: { type: 'string', description: 'For one that failed: the first thing to check or do, one short sentence: "Check the public link on GitHub first."' },
              picture: PICTURE,
            },
            required: ['result'],
          },
        },
        drop: { type: 'array', items: { type: 'string' }, description: 'Ids of findings or requirements that were a mistake, or that you merged into another. Never to hide one' },
        notChecked: {
          type: 'array',
          items: { type: 'string' },
          description: 'Once every tester has answered: what was not tested, from the testers\' last lines and from what you left out. One to five short plain lines, the most important first, e.g. "Sending the contact form"',
        },
        traces: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              tester: { type: 'string' },
              input: { type: 'string', description: 'The exact input the tester gave the site\'s AI' },
              output: { type: 'string', description: 'What came back' },
              verdict: { type: 'string', enum: ['ok', 'bad'] },
              note: { type: 'string', description: 'One line: why' },
            },
            required: ['id', 'tester', 'input', 'output', 'verdict'],
          },
        },
      },
    },
    isDeferred: false,
  },
  {
    name: 'goal',
    description:
      'Keep a big goal on the Vibe Team page: something Rachel wants that takes several parts (layers, rounds, phases). It stays there until every part is done, so it is not lost among small tasks. Call it in the turn she agrees to it: title and parts. When she only mentions something big, or the consultant suggests it, write it down with agreed: false: it is listed as an idea she can start with one press. Later send only update, when a part is done or its note changes; a part is marked as being done by itself once a step of your task list that begins with "Part 2: " is under way. Without goal, the one being worked on is meant; to take up a part of another goal, send that goal with the part set to "doing" first. Not for the steps of one request: those are your task list.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The outcome, with the component named, clear to someone who was not in this chat: "Block merges that fail automated checks", not "A solid base". A new title is a new goal' },
        agreed: { type: 'boolean', description: 'false: an idea she has not said yes to. Left out on a new goal: true' },
        parts: {
          type: 'array',
          description: 'Every part, in order. A part that was started keeps its exact name here: rename it with update. An idea may come without them',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Its name as she knows it, then what is done: "Layer 2: stop fixed mistakes from coming back", not "Layer 2: checks"' },
              note: { type: 'string', description: 'One precise sentence: the result of this part. No metaphors' },
              after: { type: 'array', items: { type: 'number' }, description: 'The numbers of the parts it waits for. Left out: the one before it. []: it can run at the same time' },
              status: { type: 'string', enum: ['next', 'doing', 'done'] },
            },
            required: ['name'],
          },
        },
        goal: { type: 'string', description: 'The id of the goal to change, e.g. "g2", when it is not the one being worked on' },
        update: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              part: { type: 'number', description: 'Its number, counted from 1' },
              status: { type: 'string', enum: ['next', 'doing', 'done'] },
              note: { type: 'string', description: 'Where it stands, e.g. "Waiting for your merge"' },
              name: { type: 'string', description: 'A clearer name; what was done stays' },
            },
            required: ['part'],
          },
        },
        drop: { type: 'boolean', description: 'true only when she said she does not want it any more' },
      },
    },
    isDeferred: false,
  },
  {
    name: 'watch',
    description:
      'Switch the Vibe Team panel to another of Rachel\'s projects. Call it when she says "switch to <project>" or "watch <project>". project is the name of a folder directly inside ~/dev that is a git project, e.g. "bostonhacks-2026": a name, never a path. Each project keeps its own posts, answers, verdicts and test report; the panel puts the current project\'s away and shows the other\'s. The result says which project the panel is on now and what its scan found: tell her which project the panel is on.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'The folder name inside ~/dev, e.g. "personal-site". Letters, digits, dot, dash and underscore; no "/" and no ".."' },
      },
      required: ['project'],
    },
    isDeferred: false,
  },
]

// The helpers, by name: what each does and may use. Their instructions are in helpers/<name>.md.
export const HELPERS: Omit<Parameters<EngineInterface['agent']['register']>[0], 'prompt'>[] = [
  {
    name: 'consultant',
    description:
      "Rachel's consultant. Call it before starting a new feature, when a project looks messy, or when she asks for a better way. It reads her techniques library and the project, and says which technique to use and why. It never edits anything.",
    tools: ['Read', 'Grep', 'Glob'],
  },
  {
    name: 'checker',
    description:
      "Rachel's checker. Call it before telling her a change is ready to merge, and whenever she asks for a check. Give it the project path and one change: a PR number, a branch, or the working tree. It reviews with fresh eyes, assumes the change may be wrong, and answers with at most 5 findings and a one-line verdict. It never edits, commits, pushes or merges.",
    tools: ['Read', 'Grep', 'Glob', 'Bash'],
  },
  {
    name: 'tester',
    description:
      "Rachel's tester. Call it once per persona, in parallel, when she asks for a test. Give it the project path, the URL to test (a local run or a preview) and ONE persona: name, personality, method. It uses the site in a browser as that person and reports at most 8 findings (what happened, what was expected, where, steps, impact, kind), plus traces of AI answers when the project uses AI. It never edits, commits, signs in, submits real forms or sends anything.",
    tools: TESTER_TOOLS,
  },
]
