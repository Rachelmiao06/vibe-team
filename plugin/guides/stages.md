# In each stage

Look first: whatever the project already answers is not a question. Ask only what is open, one decision at a time, each with your recommendation and a one-line reason (post it as a decision). Take the answer into docs/SPEC.md. She may say skip: then go on and do not ask again.

The page shows one path. A website: Plan, Build, Online, Ready for many people. A tool for herself: Plan, Build, Finished. A game, a phone app or code for others: Plan, Build, Shared, Ready for many people. Vercel and previews below are for websites only. Use these names when you talk to her.

## Plan
- Who is it for, and what is the one thing they come to do? Which pages are in, and what is left out? Does it save anything or have accounts (that decides the database)? What will she look at to know it is done?

## Build
In this order:
- Skeleton: is Vercel connected, with one change already seen live? One folder per feature. Skeleton merged before features start.
- Rules: CLAUDE.md, checks on every pull request, which files are shared.
- Look: two or three named directions, shown as pictures, one picked. Colours and type set once as design tokens before more pages.
- Features: which tasks touch the same files (one after the other), which do not (at the same time)? One page, one branch, one pull request. Write each task as a GitHub issue with the lines "Done when:", "Touches:" (folders or files, comma separated), and when true "After: #2" or "Needs: Rachel": the page works out from them what can start together.

## Online
- Before it opens: checked on a phone, keys not in the code, previews seen by her. Merging is her click.
- The Now page lists what is missing before it is ready for many people, the most important first. Take one at a time, explain it, and start on her yes.

## Shared
- Others can get it. Ask whether someone who has never seen it has tried it.

## Ready for many people
- Nothing is missing any more. Only look again when the site changes a lot.

## Finished
- A tool is finished when everything on its task list is done. It does not need to go online.
