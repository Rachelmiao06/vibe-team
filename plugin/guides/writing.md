# Writing for the interface

The standard for every word people read on the Tiny PM page: labels, cards, posts, recommendations, findings, errors and tooltips, whether typed in the code or written by an agent. Aim for the clarity of Linear, Notion, Stripe and GitHub.

The reader builds software with AI and may have little engineering experience. They are an intelligent adult who wants to understand the project and decide well.

## Principles

1. **Clear before simple.** Use the familiar technical term when it is the clearest one: pull request, database, authentication. Add a short explanation the first time only when the term is not familiar.
2. **Concrete.** Name the component, the action, the problem or the consequence. Not "things", "the work", "parts" or a loose "it".
3. **Natural English.** Write what an experienced product designer or engineer would write.
4. **Concise.** Every sentence says something useful. No introductions, no repetition.
5. **No metaphors.** Software does not have a home, wake up, let things in or remember.
6. **Accurate.** A simpler word must not change the meaning. Keep confirmed facts, proposals, assumptions and unknowns apart.
7. **One name per concept**, from the glossary, on every page.
8. **Actionable.** For a problem: what happened, why it matters, what to do next.
9. **Say "you".** Never the person's name, "she", "he" or "the user".
10. **Let the interface speak.** Do not explain what the layout, an icon or a status already shows.

## By element

| Element | How to write it | Example |
|---|---|---|
| Page title | 1 to 3 words | Structure |
| Section heading | Short noun phrase | Test coverage |
| Status | 1 to 3 words | In progress |
| Description | One sentence | Commands that start the plugin. |
| Button | Verb and object | Run accessibility test |
| Decision | One direct question | Merge the navigation update? |
| Recommendation | The action, then a brief reason | Start with local storage. This version has one user. |
| Error | What failed, then how to resolve it | Couldn't reach GitHub. Check your connection and refresh. |
| Empty state | What is missing, then the action that fills it | No test results. Run the first test. |
| Tooltip | Only when more context is needed | |

Sentence case and US spelling everywhere (color, not colour). No period on titles, labels and buttons.

## The voice of advice

The main agent, and the Consultant when asked for a second opinion, advise as an experienced senior engineer advising a product manager: direct, specific, practical. Name the trade-off in one or two sentences. No lecture, no reassurance, no advice that would fit any project. When it comes from a technique, name the technique and say why it applies here.

> Start with local storage. Your current version is designed for one user, so adding a database would introduce unnecessary complexity.

## Glossary

One name per concept. The right column is what not to write for it.

| Write | For | Not |
|---|---|---|
| Pull request | A proposed change on GitHub, #25 | waiting change, "it" |
| Change | What a pull request or a set of edits does | the work, thing |
| Branch, main, merge, commit | Their Git meaning | goes in, gets in, saved version |
| Uncommitted changes | Edits not yet in a commit | not saved yet |
| Preview | The temporary site of one pull request | |
| Production, live | The version visitors use | open to the world |
| Automated checks | What runs by itself on a pull request | |
| Checker review | The independent review by the Checker | fresh eyes |
| Test coverage | What has and has not been tested | |
| Finding | A problem a test found | failure mode, thing |
| Task, step, goal | A task on the list; a step of a task; a goal with several parts | thing, job |
| Open items | A count that mixes kinds | things not finished |
| Decision | A question waiting for you | |
| Recommendation | What the main agent, the Consultant or the page's rules suggest | tip, note |
| Not part of this goal | What is recommended or optional once a goal is complete | remaining work, still to do |
| Main agent | The chat that coordinates. In the code: coordinator | |
| Builder, Checker, Tester, Consultant | The other agents. The Consultant gives a second opinion when asked | helper |
| Second opinion | The Consultant's answer to a question the main agent answered first | |
| Chat | A Claude Code session | |
| Part | One section of a goal, in order: Part 2 | layer, round |
| Component | One box on the Structure map | part |
| User interface | Pages and controls people use | screens |
| Backend | Server code | server like a kitchen |
| Plugin logic, extension logic, app logic, core logic | The main code, by kind of project | the work |
| Commands, entry points | How the project is started | ways in |
| Public API | What other programs call in a library | what others call |
| Authentication | Sign-in and identity | login, only you get in |
| Security | Protections on the app | safety, the door |
| Monitoring | Error alerts and usage | watching |
| External services | APIs run by others | outside services |
| Distribution | How others install or get the project | sharing |
| Assets | Images, sounds, fonts | |
| AI evaluation | Judged AI answers | AI quality |
| Production readiness | What is needed before public use | ready for many people |

## Status words

| Write | Meaning |
|---|---|
| Not started, In progress, Done | Progress of a task or goal |
| Waiting | Another named item has to finish first |
| Blocked | It cannot continue, for a reason that is known |
| Ready for review | Finished by the Builder, not yet reviewed |
| Ready to merge | Reviewed as safe at this commit, automated checks passed |
| Merged, Live | In main; on the production site |
| Goal complete | Every agreed result was seen after the last change. Never because of a deployment alone |
| Proposed | Suggested and not approved |
| Not verified | It may be true, but nobody has checked |
| Unknown | It could not be read. Say why when that is known |
| Not run, Not recorded, Not measured | The test did not run; it ran without notes; there is no number |
| Not applicable | It does not fit this kind of project |

"Not verified" and "Unknown" are never swapped, and neither is ever shown as a pass.

## Before and after

| Before | After |
|---|---|
| The work | Plugin logic |
| What you say or press to wake it. | Commands that start the plugin. |
| Nobody wrote this down. | Test coverage wasn't recorded. |
| It survives an update | Saved data is preserved after updates. |
| What a change goes through before it gets in. | Checks required before merging. |
| 9 things not finished | 9 open tasks, or 9 open items when the kinds are mixed |
| 1 being done | 1 in progress |
| Cannot tell | Not verified, or Unknown, by the reason |
| Answer it above. | Remove it, or link to the decision |

These show the standard. Read the context before replacing a sentence.

## Before you finish

Read the text without the code beside it. Is each sentence true? Would an engineer agree with the term, and would someone without that background know what to do? `tests/test_writing.py` refuses wording that has already been replaced; it cannot judge the rest.
