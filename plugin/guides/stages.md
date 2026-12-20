# Before each step

Look first: whatever the project already answers is not a question. Ask only what is open, one decision at a time, each with your recommendation and a one-line reason (post it as a decision). Take the answer into docs/SPEC.md. She may say skip: then go on and do not ask again.

- Plan: who is it for, and what is the one thing they come to do? Which pages are in, and what is left out? Does it save anything or have accounts (that decides the database)? What will she look at to know it is done?
- Skeleton: is Vercel connected, with one change already seen live? One folder per feature. Skeleton merged before features start.
- Rules: CLAUDE.md, checks on every pull request, which files are shared.
- Look: two or three named directions, shown as pictures, one picked. Colours and type set once as design tokens before more pages.
- Build: which tasks touch the same files (one after the other), which do not (at the same time)? One page, one branch, one pull request. Write each task as a GitHub issue with the lines "Done when:", "Touches:" (folders or files, comma separated), and when true "After: #2" or "Needs: Rachel": the page works out from them what can start together.
- Go live: checked on a phone, keys not in the code, previews seen by her. Merging is her click.
