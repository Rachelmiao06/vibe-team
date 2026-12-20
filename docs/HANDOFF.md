# Vibe Team: the first handoff (2026-12-19, history only)

**Do not work from this file.** It is the research and the first proposal, written before anything was built. Vibe Team has been built since, and parts of it went another way. What it is now: `docs/SPEC.md`. What it is for: `docs/PROBLEMS.md`. Why, and what was borrowed: `panel/why.md`. Kept for the research and its sources.

## Her goal (her words, lightly ordered)
- Claude only (no Codex, no Cursor). She does not use the terminal.
- One pinned **Coordinator** session per project. It gives instructions instead of doing things. She talks ideas through with it. It tells her the best way to do things and when to refactor.
- It interrupts and proposes: "You haven't set any design token yet. This colour is hard-coded. We should not do that."
- It holds all her master frameworks (her Maven course notes, vibe-coach, vibe-project, and the spec/acceptance-criteria method below), so she avoids technical debt.
- **Subagents do the work.** **Reviewers with no builder context** check it, alongside continuous integration (CI).
- She wants to *see* it: roles, how work flows between them, the prompt each one got, and a tracker.
- She said she does not know enough yet and expects a clearer structure and more techniques from research. She learns case first, then the name, then where it shows up in her own work.

## Why this started
- Source: Latent Space article on ArtCraft/PhotoCraft (2026-11-12). The useful part was the project's public method, not the talk: behaviour specs with "Done when" checklists, a reference to compare against, a test for every bug, one change at a time, honest reporting of which checks ran. Repo: github.com/storytold/photocraft (AGENTS.md, issues 18836 and 22066). Walkthrough: dev.to/carstenbehrens/harness-engineering-by-example-artcrafts-photocraft-4kci
- Measured problem: since 2026-11-21, of 78 worktree coding sessions with 5+ code edits, only 3 loaded `vibe-coach` or `vibe-project` (main folders: 2 of 7). No project CLAUDE.md mentions either skill. `~/.claude/settings.json` has no hooks. Count script logic: scan `~/.claude/projects/-Users-mac-dev-*/*.jsonl` for Skill tool calls starting with "vibe" and Edit/Write on code files.
- Her existing skills: `~/.claude/skills/vibe-coach/` (read-only coach, modes 0-7, course path) and `~/.claude/skills/vibe-project/` (scaffold, issues, feature loop, CI = install/lint/typecheck/build only). Open proposals IG1-IG3 on vibe-project wait for her yes in `~/dev/personal-os/routines/intent-gaps.md`.

## Decided by 19 December
- Borrow Squadra's method; do not install it (github.com/dagoSte/squadra: ~1,050 stars, created 2026-09-28, one maintainer, built for Claude + Codex + Cursor windows). "Stack" (kinojms/stack) has 0 stars; skip.
- Start small: one builder, one reviewer.

## The core lesson
Reminders fail, checks don't. **Guides** steer before the work (skills, briefs, CLAUDE.md); **sensors** check after it (lint, tests, hooks, a reviewer). Claude Code's docs: a rule that keeps being missed belongs in a hook, not a longer instruction.
- Countable rules (hard-coded colour, building on main, no issue) -> automatic check.
- Judgment rules ("time to refactor") -> Coordinator, fired by countable triggers (file over N lines, third copy of the same code, a lint-disable added).

## Proposed team
| Role | Does | Kept honest by |
|---|---|---|
| Coordinator (pinned session) | Talks with her, holds frameworks, writes briefs, assigns | No Edit/Write tools; tools like `Agent(builder, reviewer), Read, Grep, Glob` |
| Builder (subagent, own worktree) | One feature | `skills: [vibe-project]` preloaded; `isolation: worktree` |
| Reviewer (subagent) | Reads the change against the brief | Fresh context, `tools: Read, Grep, Glob`, never fixes, only serious findings block |
| Automatic checks | Colours, lint, typecheck, build | Hooks on save + CI on every PR |
| Tracker | Task, owner, exact prompt, status, "Needs you" | Coordinator updates a board file; rendered as one visual page |

## Borrowed from Squadra (portable without its CLI)
1. Task contract before work: expected behaviour, owned files, proof command, "done when"; plus a plain-words brief (why, for whom, finished when).
2. Builder restates scope before starting (light version of their ACK).
3. One writer per file/branch.
4. Triage: light route for small reversible changes, full route for risky ones.
5. Author never reviews; reviewer never fixes; verdicts: accepted / changes-required / blocked.
6. Only grave findings block (harm to security, data, permissions, safe operation); others fixed now or deferred with owner + acceptance check.
7. Budgets fixed up front (e.g. 1 build + 2 fixes, 2 reviews); only her words extend them.
8. Questions to her are recorded with 2+ options, a recommendation, and the exact sentence to answer with ("Needs you").
9. Every update ends with a board table (In progress / To do / Done) and "You now: ...".
10. Lessons file with triggers, shown at task start; human-approved only.
11. Proof tied to a commit hash; re-run if the code changed after.
Not portable / overkill: hash-chained registry, live dashboard, cross-model review, lanes, census/ping, forecasts.
Caveats: their coordinator-doesn't-code rule is honour-system; their proofs assume a test command (her apps often have none: use build + lint + a browser check); `scripts/` was not read, so "the CLI refuses" claims are the docs' word.

## Claude Code mechanisms (from code.claude.com/docs, read 2026-12-19 by a research agent; spot-check before relying)
- Subagents: `.claude/agents/*.md`; fields `tools`, `disallowedTools`, `model`, `skills`, `hooks`, `isolation: worktree`, `maxTurns`. A subagent does not see the main conversation. No read-only flag: restrict tools; Bash can still change files.
- Delegate-only main session: a custom agent as the main session (`"agent": "<name>"` in `.claude/settings.json`, or typing `@` in a new Desktop session and picking a user-level subagent).
- Skills: listing budget ~1% of context; least-used descriptions are dropped when it overflows (she has dozens of skills: a likely cause of 3/78, unverified; check with `/doctor`). Reliable loading: `skills:` in the subagent, SessionStart/UserPromptSubmit hook reminder, `paths:` globs, `skillOverrides: "name-only"` on low-priority skills.
- Hooks: SessionStart/UserPromptSubmit can inject context; PostToolUse with matcher `Edit|Write` can grep the edited file (hex colours `#[0-9a-fA-F]{3,8}`) and feed a warning back (exit 2); Stop can block finishing (check `stop_hook_active`).
- Agent teams and agent view: terminal only, experimental. Not available in Desktop.
- Lint: `eslint-plugin-tailwindcss` rule `no-arbitrary-value` (off by default; plugin v4 needs Tailwind 4). Unopened by the agent: jscpd, ESLint boundary rules, `max-lines`.
- Reviewer: give diff + brief/acceptance criteria + running preview; withhold builder reasoning; scope to correctness, skip style (reviewers over-flag). `/code-review` at low effort gives fewer false positives.
- Cost: multi-agent uses several times the tokens of one session; one session + one read-only reviewer beats a team for sequential work.
- Sources: code.claude.com/docs/en/{sub-agents,skills,hooks,desktop,agent-teams,agent-view,best-practices,memory,costs}; anthropic.com/engineering/harness-design-long-running-apps; anthropic.com/engineering/multi-agent-research-system; martinfowler.com/articles/harness-engineering.html; addyosmani.com/blog/code-agent-orchestra/; simonwillison.net/2025/Oct/5/parallel-coding-agents/

## Three stages (the proposal of 19 December, not the plan now)
1. Checks first on one pilot project (suggested `~/dev/personal-site`; she may pick another): colour check hook + lint rule, SessionStart reminder to load the vibe skills, `reviewer.md` subagent run before every PR. Then recount skill loading.
2. Coordinator agent (no edit tools) + builder subagent + `docs/BOARD.md` and a visual tracker page.
3. Only if needed: reviewer that drives the Vercel preview in a browser; weekly debt scan; parallel builders.

## Not verified on 19 December
- Whether Desktop honours a no-edit Coordinator as the pinned main session (fallback: written rule + PreToolUse hook that denies its edits).
- Why skills did not load (listing budget is a guess).
- The research agents' claims beyond the pages listed; Squadra's code.

## How to work with her
Plain English; she writes Chinese -> answer Chinese. No terminal steps for her. Case -> name -> her own work. Pure white, flat UI for anything visual. Claude drafts, she decides: no installs, no changes to `~/.claude` skills/settings or to any project until she says yes to that step. Corrections go to `~/dev/personal-os/log/corrections.md`.
