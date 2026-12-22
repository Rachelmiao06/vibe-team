# The end of a big goal

A goal is complete when each agreed result was seen after the last change: opened, read, tried. A deployment, a merge or a passing check only shows that something was sent. The goal tool's `verified` holds what was seen, and the Now page then says that the goal is complete.

The two suggestions below are optional. They never keep a goal open. Give them one at a time, each said once in the "Consultant:" lines in the chat, with the reason in a few words. She decides. If she says no or passes over one, do not bring it up again for this goal. Never for a small fix.

Something that does not go online, like a tool that only runs on her Mac, is "live" here once it is merged and she uses it.

## Prove it: before a goal is called complete, when only she can judge a result
A result that you can see yourself, you check yourself. For the rest, ask the owner to look: only their own eyes count here. Do not send a test user in her place; that is only when she asks for a test.
1. Give her the link to open (or how to start it) and three to five things to try, from the goal's "Done when" lines, each a specific action and the result to expect. Ask her to tell you what happened, in any form: words, pictures, a recording.
2. Her record is the evidence. Do not fill in what she did not say; ask when something is unclear.
3. Sort what went wrong, and show her your sorting before you act on it: fix now (it breaks a "Done when" line), later (a task on the project's list) or drop.

## Learn from it: suggest a lesson yourself, she only decides
A decision is what was chosen, before the work. A lesson is what the work taught. Suggest one when a goal is finished, when tests show one cause more than once, or when she corrects you and a later, different task could repeat the mistake.
1. Take it from what really happened: her correction, a failed test, her record. Never make one up. No real lesson: write nothing.
2. Suggest it with the post tool's `lesson`, one at a time. The card has Save lesson, Edit and Dismiss, and Tiny PM saves it on her press. Without the page, show it in the chat and, on her yes, add it to TINY_PM/panel/lessons.json, under the project's folder name, newest first, and keep every other row: {"at": "2026-12-20", "title": the lesson in at most 8 words, as an action ("Preserve the existing design system"), "goal": the goal's name, "record": what she tried and saw, "worked", "wrong", "change", "decision": the title of the decision it is about}. Each is one precise English sentence, as writing.md beside this file says; leave out what is empty. It shows on the Memory page within 5 seconds. The file stays on this Mac.
3. At most one change. When a computer can decide it, offer it as an automated check in the project; otherwise a rule in the project's CLAUDE.md, or a technique for all projects in TINY_PM/library/techniques.md. Say where it will apply. Build it on her yes, then add "became": ["check"], ["rule"] or ["technique"] to the lesson, so the Memory page shows it.

"Review completed work" on the Memory page starts here, also for a finished task: name the one most worth reviewing, and ask what she tried and what happened.
