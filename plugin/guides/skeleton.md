# The skeleton · start small, grow without a rewrite

One structure for every project, from a weekend vibe-coding toy to a team product. The two ideas behind it:
1. **Every feature lives in its own folder**, so parallel sessions edit different files and rarely collide.
2. **Every outside tool sits behind one file**, so switching (another database, AI model, analytics) changes one file, not the app.

For a website. setup.md builds it; when the owner asks "is it organized?", compare the project with it.

## Folder layout (Next.js App Router + Tailwind + shadcn/ui)

```
<project>/
├─ src/
│  ├─ app/                    routes only: thin pages that assemble features
│  │  ├─ layout.tsx           shared shell (nav, footer, fonts)        SHARED
│  │  ├─ globals.css          design tokens (colours, fonts, radius)   SHARED
│  │  └─ <route>/page.tsx     one folder per page, imports from features/
│  ├─ components/
│  │  ├─ ui/                  shadcn primitives (button, card, dialog)  SHARED, change rarely
│  │  └─ shared/              your own reusable parts (Panel, SectionTitle)  SHARED
│  ├─ features/
│  │  └─ <feature>/           ONE FOLDER PER FEATURE OR SCENE  ← one session owns one folder
│  │     ├─ <Feature>.tsx     the feature's components
│  │     ├─ content.ts        its text, timings, settings as data (not buried in JSX)
│  │     └─ README.md         2 to 5 lines: what it does, which issue, owner
│  ├─ lib/                    plumbing behind one file each: the "switch points"
│  │  ├─ db.ts                data access (Supabase today, anything tomorrow)
│  │  ├─ ai.ts                AI calls (model name and provider in one place, server side)
│  │  ├─ audio.ts             sound engine, if the project has sound
│  │  └─ config.ts            feature flags and site settings read from env
│  └─ app/api/<name>/route.ts server routes for anything with a secret key
├─ public/assets/<feature>/   images, sprite frames, sounds, per feature
├─ docs/
│  ├─ SPEC.md                 what and why; for a big idea also look, assets, effects
│  ├─ DECISIONS.md            one entry per decision: a short title, then why (format: decisions.md)
│  └─ TEAM.md                 owners and the loop (team projects)
├─ .github/
│  ├─ pull_request_template.md  what changed · screenshots · closes #
│  ├─ ISSUE_TEMPLATE/         feature.md and bug.md, with "Done when:", "Touches:", "After:" (see stages.md)
│  └─ workflows/ci.yml        on every PR: install, lint, typecheck, build
├─ CLAUDE.md                  stack, folder rules, standing rules (under 60 lines)
├─ .env.example               names of every key, no values (real ones in .env.local and Vercel)
└─ .gitignore                 node_modules/, .next/, .env*, .DS_Store (but keep .env.example)
```

Start with only what the idea needs: `lib/db.ts` appears when data appears, `lib/ai.ts` when AI appears.
The layout stays the same as the project grows; folders are added, never reshuffled.

## Rules that keep it scalable (go into CLAUDE.md)

- Pages in `app/` stay thin: they assemble features, they don't hold feature logic.
- New feature → new folder in `features/`. A feature never edits another feature's folder; it imports shared parts instead.
- Colours, fonts, radius only from tokens in `globals.css`. No typed-in colours.
- Reuse `components/ui/` and `components/shared/` before creating a component; promote a part to `shared/` only when two features need it.
- Text, timings and settings live in the feature's `content.ts`, so changing copy or pacing doesn't touch logic.
- Outside services only through `lib/`. Keys only on the server (`app/api/`), never in the browser.
- Every decision that a future session might undo goes in `docs/DECISIONS.md`, with its reason.

## Shared files (the collision list)

`app/layout.tsx`, `app/globals.css`, `components/ui/*`, `components/shared/*`, `lib/*`, `package.json`, `CLAUDE.md`, `.github/*`.
A session touching one of these says so first; PRs that change them merge before the features that use them.

## Switch points (how it grows)

| Growth | What changes |
|---|---|
| Needs saved data or accounts | add `lib/db.ts` (Supabase), keys in `.env.local` + Vercel; features call `lib/db.ts` only |
| Needs an AI feature | add `lib/ai.ts` + `app/api/<name>/route.ts`; switching models = one line in `lib/ai.ts` |
| New look | change tokens in `globals.css`; features follow automatically |
| A teammate joins | `docs/TEAM.md`, owner labels, `features/` folders assigned by owner |
| Many parallel sessions | one session per `features/<name>` folder; shared files go first in round 1 |
| Turn a feature off | a flag in `lib/config.ts` |
| Reuse the look in the next project | copy `globals.css`, `components/ui`, `components/shared` into a design-system repo |

## GitHub automation · what happens by itself, what waits for the owner

| Moment | Automatic | Who triggers |
|---|---|---|
| A change works | Claude commits with a clear message | Claude (standing rule in CLAUDE.md) |
| Task finished | Claude pulls main into the branch, pushes, opens the PR from the template with screenshots and `Closes #n` | Claude, at "done" |
| PR opened or updated | CI runs lint, typecheck, build (`.github/workflows/ci.yml`) | GitHub Actions |
| PR opened or updated | Vercel builds a preview link and comments it on the PR | Vercel |
| CI fails | Claude reads the failure, fixes, pushes; the PR updates | Claude (or the app's Auto-fix if she turns it on) |
| **Merge** | **Never automatic. The owner decides after the preview.** | The owner ("merge it" or the button) |
| PR merged | issue closes (`Closes #n`); branch deleted (repo setting); Vercel deploys production | GitHub + Vercel |
| After a merge | the page shows which branches are behind or clash | Tiny PM |
| Weekly / when it feels messy | clean-up of merged branches and old worktrees | the Git page shows them, the owner approves |

Repo settings to switch on once at setup (each needs the owner's yes, since they change GitHub settings):
- Settings → General → Pull Requests → "Automatically delete head branches".
- Settings → Branches → protect `main`: require a pull request before merging, require the CI check to pass.
  (Solo: no required reviewers; team: one review.)
