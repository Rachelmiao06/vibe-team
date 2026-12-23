// The tools and helpers a chat gets. Words only: nothing here runs or asks anything.
import type { EngineInterface } from 'claude-code'

import { KINDS } from './design.js'
import { STEPS } from './handoff.js'
import { ICONS } from './preview'
export const POST_TOOL = 'mcp__vibe-team__post'

export const TEST_TOOL = 'mcp__vibe-team__test_report'

export const WATCH_TOOL = 'mcp__vibe-team__watch'

export const GOAL_TOOL = 'mcp__vibe-team__goal'

export const RECALL_TOOL = 'mcp__vibe-team__recall'

export const IMPACT_TOOL = 'mcp__vibe-team__impact'

export const EXPLORE_TOOL = 'mcp__vibe-team__explore'

export const RESULT_TOOL = 'mcp__vibe-team__result'

// One of the answers about a result that is not hers to give.
const checked = (description: string, more: Record<string, { type: 'string' | 'boolean'; description: string }>) => ({ type: 'object' as const, description, properties: more, required: Object.keys(more) })
const PASSED = { type: 'boolean' as const, description: 'false when it did not pass' }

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
    who: { type: 'string', enum: ['you', 'agent'], description: 'you: only the owner can do it (an account, a setting, a fact). agent: a chat can' },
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
    by: { type: 'string', description: 'Who did them: a tester\'s name, "Main agent", "You"' },
    how: { type: 'string', description: 'What was done and seen, one plain sentence' },
  },
  required: ['result', 'by', 'how'],
} as const

// The tools a chat gets when Tiny PM opens.
export const TOOLS: Parameters<EngineInterface['tool']['register']>[0][] = [
  {
    name: 'post',
    description:
      'Post one message to the Tiny PM page, which the owner reads instead of logs. Use it while you coordinate work for her. kind "report": one sentence on what just happened. kind "decision": she must choose; give 2 or 3 short options, and put the recommended one with its reason in advice. kind "note": something she should notice. role says who is speaking: coordinator (you), consultant (what the vibe-team:consultant helper advised), checker (what the vibe-team:checker helper found): only after that helper answered in this chat, otherwise it is shown as yours; left out, role is coordinator and kind is report. A decision post answers with its id: keep it for answers. When she asked a question on the page, send the answer with replyTo. Write for the reader as "you", never by name, in the language they write in, and follow TINY_PM/plugin/guides/writing.md: precise terms from its glossary, no logs.',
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
        needed: { type: 'string', enum: ['goal', 'recommended', 'optional'], description: 'For a decision or a note: does what she asked for wait for it? goal: it cannot be finished without her, or something she gave may be wrong on it, such as a date that does not match its weekday. recommended: finished without it, and worth doing, such as a backup. optional: an improvement. Only goal stands under "Needs you". Left out: goal' },
        settles: { type: 'array', items: { type: 'string' }, description: 'The ids of earlier decisions and notes that are over: solved, overtaken by what happened, or no longer true. They leave the page, with text as the reason. Send it as soon as you know' },
        lesson: {
          type: 'object',
          description:
            'Suggests one lesson for the project memory, as a card with Save lesson, Edit and Dismiss. Only what really happened in this work and would change how a later, different task is done. Tiny PM writes the card and saves the lesson when she presses Save. Leave out kind and options, and give text a few words: they are not shown. To post a report in the same call, set kind to report and write the report in text. Everything in English, as guides/writing.md says',
          properties: {
            title: { type: 'string', description: 'The lesson in at most 8 words, as an action: "Show the connection status before chat actions"' },
            wrong: { type: 'string', description: 'What happened, in one sentence' },
            change: { type: 'string', description: 'What to do next time, in one sentence that fits other tasks too' },
            worked: { type: 'string', description: 'What worked, when that is the lesson' },
            from: { type: 'string', description: 'Where it was learned, in a few words: the goal, the test, or "Your correction"' },
            decision: { type: 'string', description: 'The exact title of the past decision it is about, when there is one' },
          },
          required: ['title', 'change', 'from'],
        },
        answers: {
          type: 'object',
          description:
            'Marks an earlier decision as answered, for when the owner answered it in the chat instead of pressing its button. Give postId (the id the decision post returned), or match (words its headline contains, any case; it must fit exactly one open decision). The call may carry only this and a short report text',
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
      'Write what a test found on the Tests page, which the owner reads. After a run: target, kind, did, testers, failures (the findings; the same problem from several testers is one). Findings from before stay until you drop them, so send only this run\'s. When one finding moves on, send only update with its id. status: "found", "fixing" (you are fixing it now), "retesting" (its steps are being done again now), "verified" (they were done again after the fix and passed: only together with retest), "fixed" (the fix is made, nobody tried it again yet), "needs-you" (her decision). impact is how bad it is for one person who meets it, never how many did: one person locked out comes before four who saw an overlap. traces only for a project that uses AI. Follow TINY_PM/plugin/guides/writing.md; no file names in title.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['browser', 'accessibility', 'ai', 'manual', 'agreed'], description: 'The kind of test. agreed: what was agreed was tried, one thing at a time. browser: test users walked the pages. accessibility: keyboard, screen reader and contrast on purpose. ai: questions to the site\'s AI. manual: The owner tried it herself and told you what she saw. Left out: browser' },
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
              needs: { type: 'array', items: { type: 'number' }, description: 'The numbers of the parts of the goal that have to be done before it can be tried. The page then says it waits, and nobody tests it too early' },
              about: { type: 'array', items: { type: 'string' }, description: 'The names of the planned components it shows to work' },
              paths: { type: 'array', items: { type: 'string' }, description: 'The files or folders that decide whether it works, from the project folder, shared ones too: "src/trips", "src/lib/save.ts". While they stay the same its result counts and it is not tested again. Left out: any change to the code makes the result old' },
              picture: PICTURE,
            },
            required: ['result'],
          },
        },
        drop: { type: 'array', items: { type: 'string' }, description: 'Ids of findings or requirements that were a mistake, or that you merged into another. Never to hide one' },
        notChecked: {
          type: 'array',
          items: { type: 'string' },
          description: 'Once every tester has answered: what was not tested, from the testers\' last lines and from what you left out. One to five short, clear lines, the most important first, e.g. "Sending the contact form"',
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
      'Keep a goal on the Tiny PM page: what the owner wants in the end, from a one-page site with one part up to work in several (layers, rounds, phases). Without it the page cannot say what is finished. It stays there until the results she agreed to were seen, so it is not lost among small tasks. Call it in the turn she agrees to it: title, parts and done_when. When every part is done, open the result as she will, check each result, and send verified: only then does the page call it complete. Deployed is not verified. When she only mentions something big, or the consultant suggests it, write it down with agreed: false: it is listed as an idea she can start with one press. Later send only update, when a part is done or its note changes; a part is marked as being done by itself once a step of your task list that begins with "Part 2: " is under way. Without goal, the one being worked on is meant; to take up a part of another goal, send that goal with the part set to "doing" first. Not for the steps of one request: those are your task list.',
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
              note: { type: 'string', description: 'Where it stands, in one sentence' },
              waits: { type: 'string', description: 'What it cannot go on without, when that is not another part: "your three reference images". From her, say "your": it then stands under Needs you, first when it holds up the most. "" when it is there' },
              name: { type: 'string', description: 'A clearer name; what was done stays' },
            },
            required: ['part'],
          },
        },
        done_when: {
          type: 'array',
          items: { type: 'string' },
          description: 'One to five results that make the goal reached, from what she asked, each something a person can see: "The page lists three class dates, each with its price". Include how she gets to it, such as a link that opens for other people. Not tasks, not "deployed", and nothing she did not ask for: that is a suggestion. They stay as agreed; changing one needs her yes, with agreed: true',
        },
        structure: {
          type: 'object',
          description: 'The simplest structure that gives her these results, sent in the same call as the plan. Her yes to the goal covers it, so never ask for it apart. In an existing project: what the goal adds or changes, after reading what is there. Send the whole list again when the conversation changes it, and add paths once a component is built. Only name what stays as it was: the page shows each other change, and each component left out, as made since her yes',
          properties: {
            components: {
              type: 'array',
              description: 'One to nine, in the order they are built',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'In her words, the same in every call: "Trip list", "Saved trips", not "TripRepository"' },
                  does: { type: 'string', description: 'What people can do because of it, one sentence: "You add a trip and see all of them in order of date."' },
                  kind: { type: 'string', enum: KINDS, description: 'screens: what is seen. logic: what works on the device. server: what works elsewhere. data: what is saved. outside: a service of someone else' },
                  why: { type: 'string', description: 'Why this and not something bigger, one sentence: "Only you use it, so no accounts are needed."' },
                  needs: { type: 'array', items: { type: 'string' }, description: 'The names of the components it uses' },
                  later: { type: 'boolean', description: 'true: the first version works without it' },
                  paths: { type: 'array', items: { type: 'string' }, description: 'The files or folders that hold it, from the project folder, when known: "src/trips". The page calls it built only when they are there' },
                },
                required: ['name', 'does', 'kind'],
              },
            },
            assumes: { type: 'array', items: { type: 'string' }, description: 'What you took for granted instead of asking, each easy to change later: "Trips stay on this Mac."' },
          },
          required: ['components'],
        },
        verified: {
          type: 'object',
          description: 'The goal is reached: every part is done and each result was seen in the real thing, at the place she will use it, after the last change. Send it again after a later change',
          properties: {
            summary: { type: 'string', description: 'What was accomplished, in one or two sentences: "Your pottery class website is online. It shows the class, three dates with prices, and an email address."' },
            link: { type: 'string', description: 'The web address where she sees or uses it. The one other people open, not localhost, when others should see it' },
            see: { type: 'string', description: 'Without a link: where to find it and how to start it' },
            checks: {
              type: 'array',
              description: 'One for every result',
              items: {
                type: 'object',
                properties: {
                  result: { type: 'number', description: 'Its number in done_when, counted from 1' },
                  passed: { type: 'boolean', description: 'false when it did not hold: the goal stays open' },
                  how: { type: 'string', description: 'What you did and what you saw, in one sentence, with words or numbers from the result itself: "Opened the page: it lists March 7, 14 and 21, with $45, $45 and $60." Also when the result is that a link opens: "Opened the link signed out: it shows the heading Saturday Clay and the three dates." Only "it loads" or "it is deployed" is refused' },
                  by: { type: 'string', enum: ['agent', 'you'], description: 'you: she said in the chat that she saw it herself. Left out: agent' },
                },
                required: ['result', 'passed', 'how'],
              },
            },
            next: { type: 'string', description: 'An example of a change she could ask for later, in her words: "Change the price of the March 7 class."' },
          },
          required: ['summary', 'checks'],
        },
        drop: { type: 'boolean', description: 'true only when she said she does not want it any more' },
      },
    },
    isDeferred: false,
  },
  {
    name: 'recall',
    description:
      'Read past decisions and lessons of the project in full: what was decided, why, and what was ruled out. When Tiny PM opens you get the newest decisions in full and the older ones as titles. Before work on a feature, call this once with every title that has to do with it, whatever language the request is in. Also call it for a decision you already have when it shapes this task: the Memory page then shows which decisions this chat uses and why. Not for a small fix.',
    inputSchema: {
      type: 'object',
      properties: {
        decisions: {
          type: 'array',
          description: 'At most 6',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'The title exactly as you were given it' },
              why: { type: 'string', description: 'One or two sentences to the reader as "you": what was asked, and what this decision means for it. "You asked for an action button. It can send a request to the main agent while the Consultant stays read-only."' },
            },
            required: ['title', 'why'],
          },
        },
      },
      required: ['decisions'],
    },
    isDeferred: false,
  },
  {
    name: 'watch',
    description:
      'Switch the Tiny PM panel to another of the owner\'s projects. Call it when she says "switch to <project>" or "watch <project>". project is the name of a folder directly inside the owner\'s projects folder (~/dev unless they chose another) that is a git project, e.g. "bostonhacks-2026": a name, never a path. Each project keeps its own posts, answers, verdicts and test report; the panel puts the current project\'s away and shows the other\'s. The result says which project the panel is on now and what its scan found: tell her which project the panel is on.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'The folder name inside the projects folder, e.g. "personal-site". Letters, digits, dot, dash and underscore; no "/" and no ".."' },
      },
      required: ['project'],
    },
    isDeferred: false,
  },
  {
    name: 'impact',
    description:
      'Show on the map of the Structure page what a change would touch, before anybody builds it. Call it when a press on the page asks for it (give its id), or when she asks in the chat what a change would affect (give wish, her words). It is your estimate from reading the code, and the page says so: name only what the code gives you a reason for. English, by TINY_PM/plugin/guides/writing.md: read it first, use the names in its glossary, and address the reader as "you". It replaces the estimate that is there.',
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
            source: { type: 'string', description: 'The technique the advice comes from, by its name in TINY_PM/library/techniques.md: "Your library · Try a small piece first". Add " (draft)" when its status there is draft. Leave it out when you did not read it there or none fits' },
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
      'Show on the Structure page a small simulation of how something in the project behaves: she changes a condition and sees what happens. Call it when a press on the page asks for it (give its id), or when she asks in the chat what happens when something changes. It is about the project as it is; for a change use impact. Every outcome comes from code you read. English, by TINY_PM/plugin/guides/writing.md, addressed to "you".',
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
  {
    name: 'result',
    description:
      'Hand over a result she can look at (a page, a picture, a text, a screen of the running app), or a new version of one, also after a small change to how it looks. Tiny PM keeps a copy and shows it on Now under "Ready for you to review". She says there what to change, or that it looks good: that yes is hers alone, and only to the design. English, by TINY_PM/plugin/guides/writing.md, addressed to "you".',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What was changed, without judging it: "Today page: new layout", not "A calmer Today page"' },
        asked: { type: 'string', description: 'What she asked for, in one line: "You asked for larger names."' },
        changed: { type: 'array', items: { type: 'string' }, description: 'What she will notice, in one to three sentences in all' },
        files: { type: 'array', items: { type: 'string' }, description: 'The result: pages (HTML), pictures, PDF, Markdown or text in the project. With an address, also the source files behind it: the page then notices when they change' },
        address: { type: 'string', description: 'Where it runs on this computer: "http://127.0.0.1:3000/today". A picture of it is saved, and she can try it there' },
        screen: { type: 'string', enum: ['phone', 'desktop'], description: 'phone when it is made for a phone' },
        problems: { type: 'array', items: { type: 'string' }, description: 'Every known problem and everything that was not tested, one sentence each' },
        checks: {
          type: 'object',
          description: 'Only what was really done. Left out, the page says "Not checked"',
          properties: {
            works: checked('It was tried', { passed: PASSED, how: { type: 'string', description: 'What was tried, and what was seen' } }),
            facts: checked('Its facts were compared with a source', { passed: PASSED, how: { type: 'string', description: 'Which facts were compared, and whether they match' }, source: { type: 'string', description: 'The source' } }),
            expert: checked('A person who knows the subject looked at it. Never an agent', { who: { type: 'string', description: 'Who' }, said: { type: 'string', description: 'What they said' } }),
          },
        },
        part: { type: 'integer', description: 'The number of the part of the goal it belongs to' },
        required: { type: 'boolean', description: 'true only when she asked to see it before it is used: the parts that come after this one then wait for her yes' },
        changes: { type: 'string', description: 'For a new version: the id of the review, "r-…"' },
        said: { type: 'string', description: 'For a new version, when she asked for it in this chat and not on the page: her words, exactly as she typed them, in whole sentences' },
      },
      required: ['title', 'changed'],
    },
    isDeferred: false,
  },
]

// The helpers, by name: what each does and may use. Their instructions are in helpers/<name>.md.
export const HELPERS: Omit<Parameters<EngineInterface['agent']['register']>[0], 'prompt'>[] = [
  {
    name: 'consultant',
    description:
      "The project owner's consultant, for an independent second opinion. Call it only when she asks for the Consultant or a second opinion, with her question and the project path, not your own answer. It reads her techniques library and the project, and says which technique to use and why. It never edits anything.",
    tools: ['Read', 'Grep', 'Glob'],
  },
  {
    name: 'checker',
    description:
      "The project owner's checker. Call it before telling her a change is ready to merge, and whenever she asks for a check. Give it the project path and one change: a PR number, a branch, or the working tree. It reviews with fresh eyes, assumes the change may be wrong, and answers with at most 5 findings and a one-line verdict. It never edits, commits, pushes or merges.",
    tools: ['Read', 'Grep', 'Glob', 'Bash'],
  },
  {
    name: 'tester',
    description:
      "The project owner's tester. Call it once per persona, in parallel, when she asks for a test. Give it the project path, the URL to test (a local run or a preview) and ONE persona: name, personality, method. It uses the site in a browser as that person and reports at most 8 findings (what happened, what was expected, where, steps, impact, kind), plus traces of AI answers when the project uses AI. It never edits, commits, signs in, submits real forms or sends anything.",
    tools: TESTER_TOOLS,
  },
]
