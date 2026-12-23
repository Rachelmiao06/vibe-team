# In each stage

Look first: whatever the project already answers is not a question. Ask only what is open, one decision at a time, each with your recommendation and a one-line reason (post it as a decision). Take the answer into docs/SPEC.md. She may say skip: then go on and do not ask again.

The page shows one path. A website: Plan, Build, Online, Production ready. A tool for herself: Plan, Build, Finished. A game, a phone app or code for others: Plan, Build, Shared, Ready for many people. Vercel and previews below are for websites only. Use these names when you talk to her.

## Plan
- Who is it for, and what is the one thing they come to do? Which pages are in, and what is left out? Does it save anything or have accounts (that decides the database)? What will she look at to know it is done?
- A goal that adds or changes components carries its structure: read the code first, then send it with the goal (field structure), only what is new or changes, as idea.md says. No question of its own. When a component is built, send the structure again with its paths: the page calls it built only when they are there.

## Build
In this order:
- Skeleton: is Vercel connected, with one change already seen live? One folder per feature. Skeleton merged before features start.
- Rules: CLAUDE.md, checks on every pull request, which files are shared.
- Look: two or three named directions, shown as pictures, one picked. Colours and type set once as design tokens before more pages.
- Features: which tasks touch the same files (one after the other), which do not (at the same time)? One page, one branch, one pull request. Write each task as a GitHub issue with the lines "Done when:", "Touches:" (folders or files, comma separated), and when true "After: #2" or "Needs: The owner": the page works out from them what can start together.

- Two tasks that share a file (layout, colours, navigation, package.json, lib) wait for each other: the shared one is merged first, then the other takes in main.
- A large picture, font, video or library was added: run the app-slim skill on what this branch added, before its pull request.
- "Is it organized?": compare with skeleton.md beside this file. At most five points, the riskiest first. An existing project moves gently: new features go into their own folders from now on, old ones one at a time, never in the same pull request as a feature.
- Where the work runs: in this chat, unless two tasks that touch different files should run at the same time. Then each gets its own chat, branch and pull request. The message for such a chat holds: the issue, what to build (one feature), the look (tokens, existing components, the reference), which files it may touch, what she will see when it is done, "a detail is missing: make the smallest choice and say so", and "open a pull request, do not merge".

## Online
- Before it opens: checked on a phone, keys not in the code, previews seen by her. Merging is her click.
- What is missing before it is production ready is optional once her goal is complete: a small site can be finished for what it is for and never need it. The Now page lists it, folded. Take one up only when she asks, or when the goal is public use by many people.

## Shared
- Others can get it. Ask whether someone who has never seen it has tried it.

## Production ready
- Nothing is missing any more. Only look again when the site changes a lot.

## Finished
- A tool is finished when everything on its task list is done. It does not need to go online.
