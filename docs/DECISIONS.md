# What was decided, and why

One entry for each decision that changed direction, in the format of `plugin/guides/decisions.md`; entries before 20 December's last one are on one line: date · what · why · not: what was rejected. The reason is what Rachel said, in quotes when word for word; where none was given it says so. Entries are shown on the Memory page, so they follow `plugin/guides/writing.md`. The oldest were collected later from the notes of those days.

- 2026-12-19 · The web page is the main view · The side panel was too narrow to read comfortably · not: a panel beside the chat
- 2026-12-19 · The interface is in English · reason not given
- 2026-12-19 · The visual style is white, flat and quiet, based on attio.com · reason not given · not: the Squadra style
- 2026-12-20 · Merging requires a safe Checker verdict and completed automated checks · A chat had merged a pull request before its checks finished · not: a written rule
- 2026-12-20 · Overnight tasks run to completion, with one version per open choice · A task that stops to ask has no result in the morning · not: stopping to ask
- 2026-12-20 · Pages and actions are identical for every project type; only Structure and the Consultant adapt · reason not given
- 2026-12-20 · Now has two sections: "Needs you" and "The whole picture" · With three sections, the relationship between them was unclear · not: a third section, "What is left"
- 2026-12-20 · A goal is one row that expands to its parts · The gray group headings were not understood · not: grouping by who is working
- 2026-12-20 · The main agent defines the critical rules before a full test · "these things should be right by yourself or in another agent" · not: asking for the list
- 2026-12-20 · Claude decides which rules each chat needs · "you know more about what kind of autonomy you have and what kind of context would give you enough useful information"
- 2026-12-20 · Vibe Team replaces the vibe-coach and vibe-project skills as the single entry point · The skills overlapped with it and felt outdated · not: maintaining all three
- 2026-12-20 · Now, Structure, Git, Tests and Memory share one scrolling page, with the tabs listed on the left · Git, Tests and Review had little content as separate pages · not: a tab bar across the top on wide screens
- 2026-12-20 · Labels are truncated between words · Buttons ended mid-word, as in "Plan the blog in a new c" · not: truncating at a fixed length
- 2026-12-20 · Review becomes Memory: a timeline of decisions, lessons and completed tasks · After a week away, you need what was finished, why, what not to repeat, and a way to bring it into a new chat · not: an activity log
- 2026-12-20 · Redesigned pages stay grounded in the existing frameworks · Requested for all redesigns: use the sources in panel/why.md and library/techniques.md, and name the one behind each recommendation · not: new frameworks
- 2026-12-20 · All interface text follows one writing guide, plugin/guides/writing.md · The text sounded unnatural and oversimplified, and avoiding technical terms made the product harder to understand · not: plain words at any cost
- 2026-12-20 · Organize Memory by kind and feature, not by date
  - Decision: Memory opens on decisions with short titles, beside separate views for lessons, completed work and history. Every entry can be used in a chat.
  - Why: The timeline read like an activity log: long titles, every decision equally important, and people remember the feature they worked on, not the day.
  - Not: Rewriting old entries by hand (the format they are written in is what had to change)
  - Not: Tags or a knowledge graph
  - Scope: Memory
  - Source: conversation
  - Replaces: 2026-12-20 · Review becomes Memory
- 2026-12-20 · Give chats related decisions without being asked
  - Decision: With each request, the chat gets the past decisions it relates to, and Memory shows which ones and why. "Use this in Claude" moves to the More menu.
  - Why: The product exists to reduce the work of managing AI. Managing its memory by hand would be one more task.
  - Not: Choosing decisions by hand for each chat
  - Scope: Memory
  - Source: pull request #30
- 2026-12-20 · Suggest lessons without a review
  - Decision: The chat suggests a lesson on Now after a finished goal, a repeated test failure or a corrected mistake. You save, edit or dismiss it.
  - Why: Lessons came only from a review, so a project could have 90 decisions and no lesson.
  - Not: Saving lessons without asking
  - Scope: Memory
  - Source: pull request #30
