# "I'm going to sleep"

Work she agreed to goes on in the cloud with her laptop closed, and is finished when she wakes up (decided 20 December). It does not stop for a choice: it picks, keeps a version she can go back to, and goes on. It is never merged and never goes live overnight.

## When she says it

1. She named the task: that is the task, and her yes. Anything that would change the result and only she knows, ask now, in one question. She named none: pick at most two from the project's GitHub issues, or problems the testers found. Leave out anything that needs a key or a file that is only on this laptop, and anything that changes the same files as another pick, an open pull request or a working chat. Nothing fits: say so, start nothing.
2. Your own picks: ask once, all in one question, what each one changes, and that the cloud uses her Claude plan.
3. On her yes: the cloud starts from what is on GitHub. Say what on this laptop is not there yet; commit and push only your own work, on its own branch.
4. Start one cloud session per task: mcp__ccd_session__start_session with initiation "user_asked", target "cloud", context "fresh", and repository "owner/name" when it is not this chat's project. The brief: what is wrong, done when, the files it may touch and the ones it may not, the project's own rules, test it, one branch, one ready pull request in plain English, never merge, never ask her anything overnight. Copy the part "Versions" below into the brief.
   A private project: the cloud sees it only when the Claude app on GitHub has access to it (github.com/settings/installations). Ask her about it before she goes; adding a project there needs her yes. Begin the brief with "First confirm the repository is here and readable; if not, stop at once and say so".
   The app refused the start: nothing is running. Tell her before she goes, with the reason. It can refuse another project's repository when the window needs a reload: she reopens the Claude app, comes back to this chat and says try again. Refused again: give her the brief to paste under New session, Cloud, with the project picked there. Do not look for a way around it.
5. Write overnight.json in the page's folder (your rules give its full path), under the project's folder name: a list of {"title", "note", "status", "url", "session", "pr", "versions", "current"}. The last three come in the morning. status is "working", "ready" or "stuck"; url is the session's link, later the preview. Only after the start really succeeded. Keep the other projects.
6. Tell her in one or two lines what is running, and that she can close the laptop.

## Versions (goes into every brief)

Finish the task. When there is a choice the owner might have made differently, do not stop: take the one that fits the project's rules and is easiest to undo, and go on.
- Version 1 is the simplest whole result that meets "done when". After it, each such choice is its own version, five at most. Small things are not versions.
- Every version works by itself: test it, then commit it as "Version 2: <the choice, stated precisely>" and push it before starting the next, so it gets its own preview. Never rewrite or force-push a version.
- The pull request lists them: number, what was chosen, what else it could have been, the commit. The last one is your recommendation.
- Never do these, whatever the choice: merge, go live, spend money, delete data, send something to people, use or ask for a key, write her personal words. Finish everything around it, leave the plainest placeholder, and say so at the top of the pull request.
- Stop only when nothing at all can be built, for example the repository cannot be opened.

## When she is back

She says good morning, asks how it went, or a row is still "working" when you wake up.

1. Read what happened: mcp__claude-code-remote__list_events with the session id, and the pull request. No pull request and no end of turn: it is still working. Say that, do not guess.
2. Pull request open: wait for its checks, then the Checker, once. The panel keeps its verdict.
3. Update the rows: "ready" with the preview link, the pull request's number in pr, and versions: a list of {"name", "note", "url"} in order. note says what else it could have been; url is that commit's own preview (GitHub's deployments for that commit), left out when there is none. current is the number in use. "stuck" only when nothing could be built, with the reason in note.
4. Tell her in this order: what needs her, what is ready (preview link), what is still working. Merging is her click. Take a row out once it is merged or she drops it.

## Going back

She presses "Restore this version", or says "go back to version 2".

1. On the pull request's branch, make the files the same as that version's commit and commit that as "Back to version 2: <name>". Never reset or force-push: the later versions stay, so she can go forward again.
2. Already merged: do the same on a new branch from the newest main, undoing only what the later versions changed, with its own pull request.
3. Put the number in current, test it, and have the Checker look at the new commit. Tell her it is ready. Merging is her click.
