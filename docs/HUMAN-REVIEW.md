# Human Review: the approved MVP design

Status: the owner approved this design on 2026-12-23. It is built as described here and not used by the owner yet. How it works: "Human Review" in `docs/SPEC.md`. The scope does not grow before the private beta has answered the questions at the end.

The mockup is not in git, because it holds private app pictures and this repository is public. It is on the owner's Mac, in the folder `human-review` of the panel's shots.

## What it should feel like
An agent shows you what it made and asks what you would change. It is not an approval system.

Every review answers, in this order:
1. What did I ask for? One line.
2. What is it like now? The result itself, first and largest.
3. What changed? Up to three plain sentences.
4. What would you like to change? One open text box.

## How it works
- The latest result is shown first. "Before" or "Last time" is one press away.
- A heading names what was changed and does not judge it: "Today page: new layout", not "Your Today page is calmer now".
- A picture saved when the result was handed over is always there. "Try it live" opens the real app when it runs.
- Now has a section "Ready for you to review". One item is one result. A changed result comes back in the same item.
- "Being worked on" lists unfinished work, with "See it so far" when there is something to see.
- The buttons are "Send feedback", "Looks good" and "Later". Later is never a yes. No agent has a tool for them, and Tiny PM refuses the plain ways a chat could answer instead (a command, an edit of the answers, a script in a browser). It is no lock: a program on this computer that sets out to imitate the press can.
- Feedback can point at one part of the result.
- After a change: "You said", what changed, and "Last time / Now".
- A known problem or an untested result is always visible. The original request, checks and earlier results are under Details.
- "Looks good" is a yes to the design that was shown, and to nothing else. It does not say that it works, that its facts are right or that an expert agrees. It does not merge, deploy or publish. If the design changes later, it comes back.
- After the yes, the item stands under "Design approved", not "Done", and still says what is not checked.
- If you asked to see something before it is used, only the work that uses it waits.
- If the original chat is closed, the main agent takes over with the project, the result and your words, and the page says so.
- Four things are said separately, each with its own answer: Design (only you), Does it work? (tested), Are the facts right? (compared with a source; opening the source is not enough), Expert (a person who knows the subject). None stands for another.
- In a narrow panel the text box and buttons stay at the bottom.

## What each kind of work shows
Design: before and now. Animation: play it. Feature: use it. Writing: read it in its place in the app. Bug fix: the same steps before and now.

## Found while testing on 2026-12-22
- A live preview can break while another agent changes the same folder: an app went from working to a build error within minutes. So each result needs a picture saved when it is handed over. The live app opens on a press.
- Opened from `localhost`, a preview shares saved data with the normal app. Opened from `127.0.0.1`, it had separate data in the browser tested. Other browsers are not tested.
- Tiny PM's page blocks embedded pages today. Local addresses must be allowed, and only those.

## Feedback from the owner
1. One review for each result, not each goal. Reviews can be asked for. Optional and required are different. Keep feedback with the revision. Text, pictures, links and local previews only; no new top-level page.
2. The result comes first and evidence is folded. Prefer the real experience. Feedback on one part. Buttons stay in reach. Exact words for what was checked.
3. "I don't immediately understand what I'm reviewing." It felt like an approval system. Lead with the result, use everyday words, make feedback central.
4. Call it "Ready for you to review". Show what it looks like now, so the next request can be written from there.
5. Approved as the MVP, with three changes: show the latest result first, use neutral headings, and keep the design yes apart from checks of function, facts and expert questions. Keep the saved picture and the live preview.

## What to watch for in the beta
1. When an agent says it is done, where do they go to see the result, and how long does it take?
2. Can they say in their own words what changed, without help?
3. When they want a change, where do they write it, and do they say which part they mean?
4. When it comes back, do they check that their request was done, and how?
5. Do they take "done" or "tests passed" to mean that it is good, or already in their app?
