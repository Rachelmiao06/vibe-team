# Setting up a new project

From nothing to a project that is online and ready for its first feature. The owner may not use a terminal: run every command yourself, say each step in one plain sentence, and give her clicks only for what only she can do. An idea that is still vague: read idea.md beside this file first.

Look first at what is done and go on from there. The website steps below are for websites; a game, a phone app or a tool gets its own usual start, then the same steps 3, 5 and 6.

## Ask once, in one message, then wait
1. Name (lowercase-with-dashes) and one sentence on what it is. For a hackathon the real product name, never the event's: the repository, the link and the domain come from it. No name yet: offer three.
2. The 3 to 6 pages it must have.
3. Alone or with a teammate? If with one: their GitHub name and who owns which pages.
4. Say what her yes covers: a folder in the projects folder, a private GitHub repository and a Vercel project.

## Steps
1. Check node, git, gh and vercel, and that she is logged in to GitHub and Vercel. Ask before installing anything. Not logged in: run `vercel login` or `gh auth login --web` yourself, in the background, and say that a page opens where she signs in or makes a free account. She types her own passwords there, and never needs a terminal.
2. Make <projects folder>/<name>, where `python3 TINY_PM/plugin/scripts/projects.py --folder` prints the projects folder. Stop if it exists and has files in it. One page that saves nothing: one index.html, nothing to install, and skip steps 5 to 8. Anything larger: start Next.js (App Router, TypeScript, Tailwind) and shadcn/ui in it.
3. Private GitHub repository with the same name; push main.
4. Connect Vercel to the repository, main as the live branch. Prove it once: one small visible change, pushed, seen live. Without this every later preview is missing.
5. Folders as in skeleton.md beside this file, only what the idea needs now. Write docs/SPEC.md (who, the one thing, pages, not included, done when) and docs/DECISIONS.md.
6. Rules: a CLAUDE.md under 60 lines with the stack and the rules from skeleton.md. `.gitignore` has `.env*` but keeps `.env.example`. Check that no key is tracked. Add the checks for every pull request (install, lint, types, build) and the pull request template. One tiny pull request proves that the checks and the preview both appear.
7. Ask once, then switch on in GitHub: delete branches after a merge, and protect main (a pull request and passing checks; one review in a team, none alone).
8. Turn the plan into issues, written as stages.md says. Show her the list; create them on her yes.
9. Switch the page to the new project and report: folder, repository, live link, what can start first.

## With a teammate
- Before they start, everything both would touch is on main: layout, navigation, colours and fonts, one empty page and folder for each feature, the packages you can foresee. One folder, one owner.
- docs/TEAM.md: who owns what, and these rules. Skeleton first, together second. One page, one branch, one pull request, merged within hours. Say it before changing a shared file. Start every branch from fresh main. Secrets go in Vercel and a private message, never in GitHub. No more big changes 30 minutes before the demo.
- Inviting someone gives them access: only on her yes. Vercel members she adds herself.
- Give her their first message to pass on: "Clone <address> into a folder of their own, install everything, run it and read docs/TEAM.md. Then start my first issue."

## A domain (hackathon and demo-day projects only)
When such a project is nearly done ("wrapping up", "ready to submit", "差不多结束了", "快做完了"), ask once: "要不要注册个域名?" Never for her own projects; unclear which it is, do not ask; not when it has a domain already; not again after a no. Look at the event's prize list too: a domain is sometimes free or a prize of its own.
She buys and pays herself (Porkbun, Namecheap, Vercel); prices change, so tell her to check the page. Then Porkbun to Vercel:
1. Vercel, Domains: add the bare domain and `www`, one redirecting to the other.
2. Porkbun, DNS Records: delete its own parking records first (the `ALIAS` on the bare domain and the `*` `CNAME`), or they clash.
3. Add exactly what Vercel shows: usually an `A` record with an empty host for the bare domain and a `CNAME` for `www`. Or point the nameservers to Vercel instead. One of the two, not both.
4. Wait until Vercel says "Valid Configuration", open the address and say what loads. Then put it in the README, the submission's link and the last frame of the video.
No domain: at least name the Vercel project after the product.
