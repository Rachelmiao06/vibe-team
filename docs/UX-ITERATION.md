# UX iteration from real use: the checklist

Eight areas of feedback from building another product with Tiny PM. One list, so that nothing is lost. All of it was approved for building on 23 December 2026, merges included, once the automated checks and an independent Checker pass on the exact commit.

What each word means here:
- **Designed**: what it should do is decided (`docs/DECISIONS.md`, `docs/HUMAN-REVIEW.md`).
- **Implemented**: it works on the page or in the chat.
- **Tested**: automated tests hold it. "Real chat" means that a real Claude chat also used it.
- **Merged**: the pull request that brings it to main.
- It is **live** in the dashboard in use once main is pulled there and the page's server is restarted. A chat that was already open keeps the older plugin.

| Area | Designed | Implemented | Tested | Merged with |
| --- | --- | --- | --- | --- |
| 1 Actionable Now | yes | yes | yes | #52 |
| 2 Agent inspection | yes | yes | yes | #55 |
| 3 First use and finding the page again | yes | yes | yes | #55 |
| 4 One project in each tab | yes | yes | yes | #55 |
| 5 Structure of the working version | yes | yes | yes | #56 |
| 6 Structure proposed with the goal | yes | yes | yes, also in a real chat | #57 |
| 7 Human Review | yes | yes | yes, also in a real chat | #58 |
| 8 Continuous verification | yes | yes | yes | #57 |
| Plan skip and small reliability fixes | yes | yes | yes | #53, #54 |

## What each area covers, and what it does not

**1 Actionable Now.** The same work stands once. Decisions, blockers, active work and suggestions are told apart, and what blocks the most work comes first. Agents have their real names. A waiting task says what it waits for and cannot be started. Results open from the page.
- Not covered: a card is tied to a goal only when the chat was on one when it asked.

**2 Agent inspection.** Every agent opens, also a finished or stopped one: what it made, how it stands, what it reported, its steps, recent actions, changed files and the way to its chat.
- Not covered: recent actions are the latest ones, not all. A file written by a script that an agent started is listed as "another agent may have made it".

**3 First use and finding the page again.** The page explains how Claude Code and Tiny PM work together until something was asked for. It opens in any browser on this computer, its address can be copied, and a chat names it only at first use, with a decision and with a result.

**4 One project in each tab.** A tab keeps its project. A chat on another project never changes it, and a press goes only to a chat on the project in that tab.
- Not covered: before a project folder exists there is no page for it; the chat shows the plan.

**5 Structure of the working version.** The map says which version it shows and what is not on main yet. Single-page apps, installable apps, browser extensions and functions without a page are read from code.
- Not covered: versions that are only on GitHub, uncommitted files (counted, not read), and a main branch with another name than main or master.

**6 Structure proposed with the goal.** At most nine components come with the goal. One yes covers both, and later additions are shown as added. "In the code" and "Verified" are said only with proof.

**7 Human Review.** A result comes first, with what changed and how it was before. Feedback in everyday words, also at a spot, goes to the chat that made it, and the new version comes back to the same place. "Looks good" is a yes to that version's design and to nothing else.
- Not covered: a result given only as an address has no "Before", and later changes to it cannot be noticed.

**8 Continuous verification.** A requirement says whether it is ready to test, whether its result still counts, and which files changed since. Tests, the Checker's review and the owner's own review stand apart.
- Not covered: whether an older result still counts is unknown without Git, or when it was made before this change.
