# Techniques library

The consultant gives advice only from this file and the course notes (`course-path.md`, beside this file).
One technique per entry. The ones below come with Tiny PM and are advice to start from, not something you agreed to: change or delete any of them.
"approved" is used as it is; "draft" is not settled yet, and the consultant says so when it cites one.
New technique: you say "remember this", the consultant adds a draft at the bottom, and its status changes to "approved" on your yes.
This copy is yours: Tiny PM made it from library/starter/techniques.md the first time it ran, and updates never overwrite it.

Format: name / status / when to use / how / why / source.

---

## Write the acceptance criteria first
- Status: approved (comes with Tiny PM)
- When to use: before starting any new feature or page.
- How: write 3 to 5 sentences on what "done" looks like, each one checkable. Put them in the feature's issue.
- Why: without criteria the Checker has nothing to compare against, and nobody can say whether finished work is right.
- Source: a common product management practice.

## Skeleton first, features in parallel after
- Status: approved (comes with Tiny PM)
- When to use: when you want several helpers working at once.
- How: round one builds only the skeleton (the shared layout, one empty file per page). Once it is merged, each feature gets one folder, one branch and one pull request, and those can run together. Work that touches no code, like finding assets or sounds, can happen any time.
- Why: editing the same files at the same time is where code conflicts come from.
- Source: how Tiny PM itself was built.

## Connect Vercel on day one
- Status: approved (comes with Tiny PM)
- When to use: the day the project skeleton exists.
- How: connect the repository to Vercel; confirm that a merge to main goes live and every pull request gets a preview link.
- Why: connect it late and none of the earlier pull requests has a preview to look at, so problems pile up until the end.
- Source: a course on building with AI.

## Set design tokens once colours are typed by hand in many places
- Status: approved (comes with Tiny PM)
- When to use: when the look is mostly settled, or the code has more than 10 hand-typed colours.
- How: name colours, fonts, corner radii and shadows by their job (for example `--status-done`), keep them in one file, and let pages use only the names.
- Why: changing a colour later is one edit, and pages built by different helpers do not each end up with their own grey.
- Source: a course on building with AI.

## Take an example you like and work backwards to how it was made
- Status: approved (comes with Tiny PM)
- When to use: when you see an effect you like and cannot say what makes it good.
- How: give the example to a helper and have it break it down: which library, what structure, which few values decide the feel. Turn those into tokens in your project, or into a new technique here.
- Why: "make it like this" is not precise enough; the method you extract can be reused.
- Source: how Tiny PM itself was built.

## Name the library
- Status: approved (comes with Tiny PM)
- When to use: for animation, 3D, charts and other things others have already built well.
- How: write the library's name in the prompt (GSAP for scroll animation, WebGL / three.js for 3D or lighter-weight visuals). Do not let the helper hand-write it from nothing.
- Why: a mature library is steadier and less work; unnamed, the helper often writes a worse one itself.
- Source: a course on building with AI.

## Function before looks, and every view needs a reason
- Status: approved (comes with Tiny PM)
- When to use: when you want to add a new view, picture or animation.
- How: answer two questions first. Which question of mine does it answer? What do I do after seeing it? No answer, no view. Views show only real data.
- Why: a view that answers no question is not used, however good it looks.
- Source: two earlier versions of this dashboard that were not used.

## Restate before starting
- Status: approved (comes with Tiny PM)
- When to use: when you describe an idea, especially a long or new one.
- How: the helper first says in its own words what it will do and what it will not; it starts once you say that is right.
- Why: a misunderstanding found early is cheap, and you do not need another tool to translate.
- Source: how Tiny PM itself was built.

## See the look before building the page
- Status: approved (comes with Tiny PM)
- When to use: for anything where you care how it looks.
- How: collect reference pictures, make two or three directions to pick from, and write the full page only after you pick.
- Why: skip this and what gets built is "nothing like what I imagined".
- Source: a course on building with AI, and the first version of this dashboard.

## Write the plan down first
- Status: approved (comes with Tiny PM)
- When to use: before anything bigger than a small fix.
- How: say to the helper: "Don't code yet. Ask me questions, then write the plan to a file." It starts on your OK.
- Why: a written plan can be followed by every helper; one that only lived in a chat is gone with the next helper.
- Source: the Bun rewrite case (six rules, rule 1). Different from "Restate before starting": that is a sentence or two, this is a file.

## Try a small piece first
- Status: approved (comes with Tiny PM)
- When to use: before making a batch of similar things (several pages, many files).
- How: say to the helper: "Build one page first. Stop and show me." Expand once that piece is right.
- Why: if the direction is wrong, only one small piece is wrong, not the whole batch.
- Source: same case, rule 2 (they tried 3 files before doing all 1,448).

## Have a fresh helper review it
- Status: approved (comes with Tiny PM)
- When to use: before any piece of work is called done. This is also the Checker's standing method.
- How: start a new helper that has not seen the work being done, show it only the changes, and tell it to assume they are wrong and look for ways they break.
- Why: the one who built it tends to see no problem; fresh eyes catch work that looks finished but is not.
- Source: same case, rule 3.

## Keep helpers apart
- Status: approved (comes with Tiny PM)
- When to use: when two or more helpers are changing code at the same time.
- How: each helper gets its own branch and its own working folder (worktree); they do not share one folder.
- Why: in a shared folder, one helper's git commands disrupt another's work.
- Source: same case, rule 4. Use with "Skeleton first, features in parallel after": that one sets the order, this one sets the place.

## No fake fixes
- Status: approved (comes with Tiny PM)
- When to use: always. A rule for builders, and something the Checker looks for every time.
- How: say to the helper: "Fix the cause. Don't stub a function, skip a test or hide the error." When done, it says whether the tests really ran and what was not tested.
- Why: emptying out a function so the checks pass gives all-green checks on something that is broken.
- Source: same case, rule 5.

## When the same mistake happens twice, change the rules
- Status: approved (comes with Tiny PM)
- When to use: the second time the same mistake appears.
- How: first ask: can a computer decide this? Yes: say "Make this a check, and show it failing on the old mistake." That is a test, a lint rule or a refused command. No, it needs judgment: say "Add a rule so this doesn't happen again." The rule goes in the project's CLAUDE.md, or into this library as a new technique.
- Why: fix it by hand once more and the next helper makes it again. A written rule can be ignored; a check cannot.
- Source: same case, rule 6; Lauren Tan, "All Code Is Slop (Except Mine)".

## Pick where the work runs
- Status: approved (comes with Tiny PM)
- When to use: before starting a new piece of work.
- How: a new chat when it is another project or topic, when this chat is already very long, when it is a whole feature you will steer yourself, or one each for big tasks that touch different files. A helper (subagent) when only its conclusion is needed: a check, a test as a user, reading a lot. Here, with neither, when it is a small fix or a question.
- Why: a new chat is not muddled by old content, and you can open it and talk to it. A helper keeps its reading out of this chat, but starts from nothing and still uses tokens.
- Source: how Tiny PM itself was built.

## Prove it
- Status: draft (comes with Tiny PM)
- When to use: when a big goal is built, before it goes live. Not for small fixes.
- How: you try it yourself, from a short list made out of the "Done when" lines, and give the record of what happened: words, pictures or a recording. Each problem in it is then fix now, later (it goes on the task list) or drop.
- Why: the Checker only reads the code. Only using it shows whether it is what you wanted, and the three labels let the work end.
- Source: the Sprint Review in the Scrum Guide; "Move On" in Basecamp's Shape Up.

## Learn from it
- Status: draft (comes with Tiny PM)
- When to use: after "Prove it", once the goal is live (or merged and in use, when it does not go online) and your record is there.
- How: write what worked, what went wrong and the one thing to change, from your record only, on the Memory page. Keep at most one change: a check when a computer can decide it, otherwise a written rule or a technique here. No real lesson: say so and write nothing.
- Why: a review that changes nothing is only a summary. The question is whether the same mistake would be caught by itself next time.
- Source: the "Compound" step in Every's Compound Engineering; the Sprint Retrospective in the Scrum Guide. Nobody has measured that it pays off, so look after three goals whether it helped.
