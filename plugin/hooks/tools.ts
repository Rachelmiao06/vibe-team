// The tools and helpers a chat gets, and how a test report is read. Words only: nothing here runs or asks anything.
import type { EngineInterface } from 'claude-code'

import { STEPS } from './handoff.js'
import type { TestFailure, TestTester, TestTrace, Tests } from '../types'
import { ICONS } from './preview'

export const POST_TOOL = 'mcp__vibe-team__post'

export const TEST_TOOL = 'mcp__vibe-team__test_report'

export const WATCH_TOOL = 'mcp__vibe-team__watch'

export const GOAL_TOOL = 'mcp__vibe-team__goal'

export const IMPACT_TOOL = 'mcp__vibe-team__impact'

export const EXPLORE_TOOL = 'mcp__vibe-team__explore'

// A simulation of how something behaves today.
const CONDITIONS = {
  type: 'array',
  description: 'One or two things she can change',
  items: { type: 'object', properties: { name: { type: 'string', description: 'One to three words: "Device", "Automated checks"' }, options: { type: 'array', items: { type: 'string' }, description: '2 or 3 options of one to three words' } }, required: ['name', 'options'] },
}
const OUTCOMES = {
  type: 'array',
  description: 'What happens, one for every combination of the options',
  items: {
    type: 'object',
    properties: {
      when: { type: 'array', items: { type: 'string' }, description: 'The picked option of each condition, word for word and in the same order: ["Another Mac"]' },
      is: { type: 'string', enum: ['works', 'fails', 'unknown'], description: 'Whether she gets what she wants. unknown when the code does not show it' },
      title: { type: 'string', description: 'What she would see, two to four words: "Project unavailable"' },
      text: { type: 'string', description: 'Why, in one sentence: "The file is on the original Mac."' },
      where: { type: 'string', description: 'The one file that shows this. Leave it out when you infer it' },
    },
    required: ['when', 'is', 'title', 'text'],
  },
}
// What somebody notices in a scenario.
const SEEN = { icon: { type: 'string', enum: ICONS, description: 'bell: a notification arrives. silent: nobody is told' }, title: { type: 'string', description: 'The words of what is seen, at most 32 letters: "Report failed"' }, text: { type: 'string', description: 'One short sentence' } }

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

// The test report as the page reads it: every field present and of the right kind, whatever the tool was sent.
export const testsFrom = (input: Record<string, unknown>): Tests => {
  const rows = (value: unknown, max: number) =>
    (Array.isArray(value) ? value : []).filter(row => row !== null && typeof row === 'object').slice(0, max) as Record<string, unknown>[]
  const str = (value: unknown, max: number) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)).slice(0, max)
  const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)
  const oneOf = <T extends string>(value: unknown, allowed: readonly T[], otherwise: T): T =>
    allowed.includes(value as T) ? (value as T) : otherwise
  const testers = rows(input.testers, 12).map((row, index): TestTester => ({
    id: str(row.id, 60) || `tester-${index + 1}`,
    name: str(row.name, 40),
    persona: str(row.persona, 300),
    method: str(row.method, 300),
    status: oneOf(row.status, ['waiting', 'running', 'done', 'could-not-test'] as const, 'waiting'),
    found: count(row.found),
  }))
  const failures = rows(input.failures, 40).map((row, index): TestFailure => {
    const names = (Array.isArray(row.testers) ? row.testers : []).slice(0, 12).map(name => str(name, 40)).filter(name => name !== '')
    return {
      id: str(row.id, 60) || `failure-${index + 1}`,
      title: str(row.title, 200),
      seen: Math.max(count(row.seen), names.length, 1),
      testers: names,
      example: str(row.example, 600),
      where: str(row.where, 200),
      severity: oneOf(row.severity, ['high', 'medium', 'low'] as const, 'medium'),
      status: oneOf(row.status, ['found', 'fixing', 'fixed', 'needs-you'] as const, 'found'),
      fix: str(row.fix, 400),
    }
  })
  const traces = rows(input.traces, 60).map((row, index): TestTrace => ({
    id: str(row.id, 60) || `trace-${index + 1}`,
    tester: str(row.tester, 40),
    input: str(row.input, 1000),
    output: str(row.output, 2000),
    verdict: oneOf(row.verdict, ['ok', 'bad'] as const, 'ok'),
    note: str(row.note, 300),
  }))
  const notChecked = (Array.isArray(input.notChecked) ? input.notChecked : []).map(line => str(line, 200).trim()).filter(line => line !== '').slice(0, 5)
  return { target: str(input.target, 300), testers, failures, traces, notChecked, ranAt: new Date().toISOString() }
}

// The tools a chat gets when Vibe Team opens.
export const TOOLS: Parameters<EngineInterface['tool']['register']>[0][] = [
  {
    name: 'post',
    description:
      'Post one message to the Vibe Team page, which Rachel reads instead of logs. Use it while you coordinate work for her. kind "report": one sentence on what just happened. kind "decision": she must choose; give 2 or 3 short options, and put the recommended one with its reason in advice. kind "note": something she should notice. role says who is speaking: coordinator (you), consultant (what the vibe-team:consultant helper advised), checker (what the vibe-team:checker helper found): only after that helper answered in this chat, otherwise it is shown as yours; left out, role is coordinator and kind is report. A decision post answers with its id: keep it for answers. When she asked a question on the page, send the answer with replyTo. Write for the reader as "you", never by name, in the language they write in, and follow ~/dev/vibe-team/plugin/guides/writing.md: precise terms from its glossary, no logs.',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', enum: ['coordinator', 'consultant', 'checker'] },
        kind: { type: 'string', enum: ['report', 'decision', 'note'] },
        text: { type: 'string', description: 'A short headline that makes sense to someone who was not in the chat: what happened, one direct question of at most 80 letters for a decision, that starts with a verb and lists nothing in brackets ("Remove the progress tracker from every page?"), or the action advised. Name the component or change, not only its number; put file names in detail' },
        options: { type: 'array', items: { type: 'string' }, description: 'For a decision: 2 or 3 short choices, each a verb and an object (40 letters at most)' },
        context: { type: 'string', description: 'One sentence under the headline: what the reader must know to decide, and what happens if they do nothing. No file names' },
        advice: { type: 'string', description: 'For a decision: the recommendation as a short headline, e.g. "Update it first". Not who says it: the page writes that above it' },
        reason: { type: 'string', description: 'For a decision: the trade-off, in one or two sentences' },
        source: { type: 'string', description: 'For consultant advice: where it comes from, e.g. "Your library · Name the library"' },
        detail: { type: 'string', description: 'Engineering details (PR numbers, file names, branch names). Hidden until she opens them: anything she would lose or that stops working goes in context, never only here' },
        next: { type: 'string', enum: Object.keys(STEPS), description: 'For the consultant\'s advice, as a note or with replyTo: the one step that would follow, which becomes a button. investigate: compare changes that may conflict; review: an independent review by the Checker; plan; dependencies; test; fix: find the cause and propose a fix. Leave it out when there is nothing to do' },
        request: {
          type: 'object',
          description: 'What became of something she asked for on the page. Its id is in the message that starts with "Panel click:". text is the result in one sentence',
          properties: {
            id: { type: 'string', description: 'The id in that message, e.g. h-…' },
            status: { type: 'string', enum: ['completed', 'blocked', 'needs_approval'], description: 'completed: done and checked by you. blocked: it cannot go on, and text says why. needs_approval: it waits for her answer; send it with the decision' },
          },
          required: ['id', 'status'],
        },
        replyTo: { type: 'string', description: 'The id of a question she typed on the page, e.g. "q-…": text is the answer, shown where she asked. Nothing else is posted' },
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
      'Write the test report Rachel reads on the Vibe Team page. Call it after the testers answer, and again each time a failure changes status. It replaces the whole report, so send every tester, failure and trace each time. failures are merged failure modes (the same problem from several testers is one row with seen = how many times), ranked by seen, then severity. status: "found", "fixing" (you are fixing it on a branch), "fixed" (the tester re-ran the step and it passed), "needs-you" (her decision, or the fix did not hold). traces only for a project that uses AI. Plain words, no file names in title.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'What was tested: the URL, and the branch or preview it is' },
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
              id: { type: 'string', description: 'Stable across calls, so a row keeps its place when its status changes' },
              title: { type: 'string', description: 'The problem in a few plain words' },
              seen: { type: 'number', description: 'How many times it was seen across testers' },
              testers: { type: 'array', items: { type: 'string' }, description: 'Names of the testers who met it' },
              example: { type: 'string', description: 'One concrete case: what a tester did and what happened' },
              where: { type: 'string', description: 'The page' },
              severity: { type: 'string', enum: ['high', 'medium', 'low'] },
              status: { type: 'string', enum: ['found', 'fixing', 'fixed', 'needs-you'] },
              fix: { type: 'string', description: 'What was or will be done about it, one plain sentence; empty while unknown' },
            },
            required: ['id', 'title', 'severity', 'status'],
          },
        },
        notChecked: {
          type: 'array',
          items: { type: 'string' },
          description: 'Once every tester has answered: what nobody tried, from the testers\' last lines and from what you left out. One to five short plain lines, the most important first, e.g. "Sending the contact form"',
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
      required: ['target', 'testers', 'failures', 'traces'],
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
  {
    name: 'impact',
    description:
      'Show on the map of the Structure page what a change would touch, before anybody builds it. Call it when a press on the page asks for it (give its id), or when she asks in the chat what a change would affect (give wish, her words). It is your estimate from reading the code, and the page says so: name only what the code gives you a reason for. English, by ~/dev/vibe-team/plugin/guides/writing.md: read it first, use the names in its glossary, and address the reader as "you". It replaces the estimate that is there.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'The project it is about, as the press named it. Left out: the one you work on' },
        id: { type: 'string', description: 'The id the press gave, e.g. "p1766…". Left out when she asked in the chat' },
        wish: { type: 'string', description: 'Without an id: the change, in her words' },
        changed: {
          type: 'array',
          description: 'Parts on her map that would have to change',
          items: {
            type: 'object',
            properties: {
              part: { type: 'string', description: 'Its id on the map, e.g. "server"' },
              note: { type: 'string', description: 'What is done to it, two or three words that begin with a verb, at most 24 letters: "Add sync", "Keep local copy". No metaphor' },
              why: { type: 'string', description: 'One sentence of at most 180 letters for someone who does not read code, so no file or code names: how it works after the change, and what stays. Say something the note does not: "Projects stay on your Mac. A copy of each project you select is also kept in the cloud."' },
              where: { type: 'string', description: 'The one file you read that shows this, e.g. "panel/server.py". Leave it out when you infer it: the page then says so' },
              isGone: { type: 'boolean', description: 'true when the part would be taken out' },
            },
            required: ['part', 'note', 'why'],
          },
        },
        added: {
          type: 'array',
          description: 'Parts the project does not have yet, at most 4',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'The component name, from the glossary where it has one, at most 22 letters: "Authentication", "Cloud storage"' },
              note: { type: 'string', description: 'What it does, begins with a verb, at most 28 letters: "Store synced copies"' },
              why: { type: 'string', description: 'One sentence of at most 180 letters, without file or code names: why the change needs it' },
              from: { type: 'string', description: 'The id of the part on the map that would use it' },
              place: { type: 'string', description: 'Where it would run, in a word or two: "Cloud", "Your Mac"' },
              verb: { type: 'string', description: 'The arrow to it, one word: "sync", "asks"' },
            },
            required: ['name', 'note', 'why'],
          },
        },
        unknown: {
          type: 'array',
          description: 'Parts on her map it may touch, where the code does not tell you',
          items: {
            type: 'object',
            properties: {
              part: { type: 'string', description: 'Its id on the map' },
              why: { type: 'string', description: 'One sentence: what is unknown, and what would settle it' },
            },
            required: ['part', 'why'],
          },
        },
        title: { type: 'string', description: 'The change in three to six words, begins with a verb: "Sync projects across devices"' },
        summary: { type: 'string', description: 'Two short sentences: how it is today, then what she gets. At most 220 letters' },
        after: { type: 'string', description: 'The heading of the side with the change, "With" and one or two words: "With alerts"' },
        scenarios: {
          type: 'array',
          description: 'Two or three real moments in this product, not system states or variables. At least one where the options of the question give different results, and one where the change may not be wanted',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Two or three words, at most 26 letters: "Report fails"' },
              story: { type: 'string', description: 'One sentence about a person using the product: "A visitor submits a report, but the AI check fails."' },
              today: { type: 'object', properties: SEEN, required: ['icon', 'title', 'text'], description: 'What is noticed today: "No alert"' },
              results: { type: 'array', description: 'With the change: one for every option of the question, in the same order; exactly one when there is no question', items: { type: 'object', properties: { ...SEEN, acts: { type: 'boolean', description: 'true when the change does something in this moment with this option' } }, required: ['icon', 'title', 'text', 'acts'] } },
              note: { type: 'string', description: 'What the change does not do here. One sentence, or left out' },
              want: { type: 'object', description: 'Asks what she would want in this moment. Leave it out when every option gives the same here', properties: { ask: { type: 'string', description: '"Would you want an alert here?"' }, answers: { type: 'array', description: 'Two opposite answers', items: { type: 'object', properties: { text: { type: 'string', description: '"Yes, tell me", or with the reason: "No, the app recovered"' }, fits: { type: 'array', items: { type: 'string' }, description: 'The options of the question, word for word, that give this result in this moment. Each option under one answer' } }, required: ['text', 'fits'] } } }, required: ['ask', 'answers'] },
              where: { type: 'string', description: 'The one file that shows how it is today' },
            },
            required: ['name', 'story', 'today', 'results'],
          },
        },
        flow: {
          type: 'array',
          description: 'How it would work: two or three components in order, never a person or an event, only what this change touches: "Website and server", "Error monitoring", "Your alerts"',
          items: { type: 'object', properties: { name: { type: 'string', description: 'One to three words' }, kind: { type: 'string', enum: ['same', 'changed', 'new'] }, icon: { type: 'string', enum: ICONS } }, required: ['name', 'kind', 'icon'] },
        },
        undecided: { type: 'array', items: { type: 'string' }, description: 'At most two other choices of hers that can wait until the plan: "Email or chat?"' },
        needs: {
          type: 'array',
          description: 'Two or three costs or risks that matter for the decision to build this, the most important first',
          items: { type: 'object', properties: { name: { type: 'string', description: 'At most 60 letters: "Account recovery"' }, why: { type: 'string', description: 'One sentence: the consequence without it' } }, required: ['name', 'why'] },
        },
        unsure: { type: 'string', description: 'Only for something not known that belongs to no part, or that nothing would change. One sentence' },
        question: {
          type: 'object',
          description: 'The one product decision of hers that changes the result most, if there is one',
          properties: {
            text: { type: 'string', description: 'e.g. "Which projects should sync?"' },
            advice: { type: 'string', description: 'The action, then a brief reason that fits this project, one or two short sentences: "Start with one project. It tests sync without risking the rest."' },
            source: { type: 'string', description: 'The technique the advice comes from, by its name in ~/dev/vibe-team/library/techniques.md: "Your library · Try a small piece first". Add " (draft)" when its status there is draft. Leave it out when you did not read it there or none fits' },
            options: { type: 'array', items: { type: 'string' }, description: '2 or 3 answers of one to three words, the one you recommend first' },
          },
          required: ['text', 'advice', 'options'],
        },
      },
    },
    isDeferred: false,
  },
  {
    name: 'explore',
    description:
      'Show on the Structure page a small simulation of how something in the project behaves: she changes a condition and sees what happens. Call it when a press on the page asks for it (give its id), or when she asks in the chat what happens when something changes. It is about the project as it is; for a change use impact. Every outcome comes from code you read. English, by ~/dev/vibe-team/plugin/guides/writing.md, addressed to "you".',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'The project it is about, as the press named it. Left out: the one you work on' },
        id: { type: 'string', description: 'The id the press gave, e.g. "e1766…". Left out when she asked in the chat' },
        part: { type: 'string', description: 'Without an id: the component on her map it is about, e.g. "data"' },
        question: { type: 'string', description: 'Her question, short: "Where can I open my project?"' },
        conditions: CONDITIONS,
        outcomes: OUTCOMES,
        assumes: { type: 'string', description: 'What you simplified or inferred, one sentence' },
        change: { type: 'object', description: 'A change worth previewing, when the simulation shows a weakness', properties: { label: { type: 'string', description: 'The button: "Preview cloud sync"' }, wish: { type: 'string', description: 'The change in one sentence' } }, required: ['label', 'wish'] },
      },
      required: ['question', 'conditions', 'outcomes'],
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
      "Rachel's tester. Call it once per persona, in parallel, when she asks for a test. Give it the project path, the URL to test (a local run or a preview) and ONE persona: name, personality, method. It uses the site in a browser as that person and reports at most 8 findings (what happened, where, steps, severity, kind), plus traces of AI answers when the project uses AI. It never edits, commits, signs in, submits real forms or sends anything.",
    tools: TESTER_TOOLS,
  },
]
