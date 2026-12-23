# UX iteration from real use: the checklist

Rachel's feedback from building another product with Tiny PM, approved for building on 2026-12-22. One list, so that nothing is lost. An item is ticked only when it works on the page and a test holds it. Each phase is its own pull request and is merged only on Rachel's yes.

Status: `[x]` built and tested on the phase's branch · `[~]` partly, with what is missing · `[ ]` not started.

## Phase 1: a Now page to act on
- [x] The same work stands once
- [x] No contradictory statuses
- [x] Decisions, blockers, active work, upcoming tasks and optional suggestions are told apart
- [x] What blocks the most work comes first
- [x] Agents have their real names and roles
- [x] A waiting task says why and what it depends on
- [x] No Start while something it depends on is open
- [x] Every button says what it does
- [~] A press reaches the chat it belongs to (goals and the project on show; a card is tied to a goal only when the chat was on one when it asked)
- [x] An agent stopped on purpose is not a failure
- [x] A backup recommendation names the branches and uncommitted work
- [x] The Build checklist follows the goal, with "For later" folded
- [x] Results and working previews open from the page when their address is saved (asked for before the beta)

## Phase 2: agents to look into
- [ ] Every agent opens, also completed and stopped ones, in a slide-over panel
- [ ] Name, role, objective, status and elapsed time
- [ ] Recent observable actions
- [ ] Files created or modified by that agent, also those written through commands
- [ ] Deliverables and previews first (three visual directions are seen in the panel)
- [ ] Dependencies, blockers, results and outstanding issues
- [ ] The way to the chat it came from
- [ ] Recorded activity is told apart from complete activity; no private reasoning, no invented progress

## Phase 3: a dashboard that stays
- [ ] Another chat never switches the project on show
- [ ] Independent projects in different browser tabs
- [ ] Project, view and position are kept
- [ ] Every action is bound to its project, goal and chat
- [ ] An independent browser dashboard; the side panel stays as an option
- [ ] Links from Claude at the moments that matter, without repeating
- [ ] The way back to an existing chat, also from a helper to its parent chat

## Phase 4: a Structure that understands the product
- [ ] Current work, main and other branches are told apart
- [ ] The working version is on show when it can be told, and the page says which version it is
- [ ] Single-page apps, PWAs, browser extensions and logic-heavy apps
- [ ] Functions beyond web pages
- [ ] A failed reading says why and what to do

## Phase 5: Structure from planning
- [ ] The main agent interviews naturally: goal, audience, constraints; only questions that change the solution
- [ ] It proposes the simplest structure by itself, with reversible assumptions
- [ ] Components in terms of what people can do, how they connect, why, and what can wait
- [ ] Structure is filled before there is code, and changed by ordinary conversation
- [ ] The existing plan approval covers it: no extra step
- [ ] Suggested, Approved, Implemented and Unverified are told apart
- [ ] Kept up to date while building; an existing project is read first
- [ ] Preview change stays and works with it
