# Course path · where is the project, what comes next

The author's path from the Maven course "AI Prototyping for Designers", from their own notes. The notes named below are not part of Tiny PM: read this file alone.
Index of every note: `1 Maps/AI web coding Map.md`. Notes live in `5 Knowledge/AI web coding/` (abbreviated `AWC/` below).
Full step-by-step with prompts: `plan for vibecoding.md` (vault root) and `AWC/00 Workflow & setup/00 The end-to-end workflow.md`.

This file is the only copy that Tiny PM reads. The page's own stages (Plan, Build, Online, Production ready) say where a project is; these phases say what to learn and do inside them: 0 is Plan, 1 to 10 are Build, 11 comes after.

Use it in two ways:
1. **Idea → roadmap:** lay her idea onto the phases below, skip the ones it does not need, say why.
2. **Where am I?:** check the signals in the repo, name the first phase that is not done, and nudge her with its "say" line.

When the owner's settings (`~/.config/tiny-pm/config.json`) name a notes folder as `"notes"`, the notes below are in it: quote the note for the phase when the owner wants the why, and read it before quoting it. Without that folder, say what this file says and nothing more; do not invent course content.

---

## Phase 0 · Plan
- **Done when:** a short brief or `SPEC.md` (scope, non-goals, must-have pages, done means).
- **Signals:** `SPEC.md` or a brief in CLAUDE.md; or none.
- **Say:** "Before code: answer my questions, then I'll write a one-page spec. Words go in a chat, files go in the agent."
- **Read:** `AWC/00 Workflow & setup/Prompting strategies and project planning for coding agents.md`

## Phase 1 · Tools (once per machine)
- **Done when:** node, npm, git, gh, vercel installed; logged in to GitHub and Vercel.
- **Signals:** `gh auth status`, `vercel whoami`.
- **Read:** `AWC/00 Workflow & setup/Local environment, Ways to interact with a coding agent, ...md`

## Phase 2 · Scaffold + GitHub + Vercel (once per project)
- **Done when:** Next.js + Tailwind + shadcn/ui; private repo; Vercel deploys from `main`; one push proven live.
- **Signals:** `package.json` has next and tailwind; `components.json` / `components/ui/` exist; git remote set; `.vercel/` exists.
- **How:** `plugin/guides/setup.md` in Tiny PM.

## Phase 2b · Rules
- **Done when:** short CLAUDE.md with the stack and "commit after every working change"; `.gitignore` has `.env*`, `node_modules/`.
- **Read:** `AWC/00 Workflow & setup/Skills, rules, connectors, and context.md`

## Phase 3 · Visual exploration (before styling anything)
- **Done when:** two or three **named** directions explored, one picked, screenshot + exported reference + the reasoning kept.
- **Signals:** a `notes/` or `design/` folder with reference images, or she says she picked a direction. Pages still look like default shadcn → not done.
- **Say:** "Now is the time to choose a look before building more. Ask for named directions, not three variants: e.g. one brutalist black-and-white, one warm editorial, one playful. Use Claude Design or Stitch; Paper later, once code exists."
- **Read:** `AWC/02 Frontend/Design & styling/Visual discovery before vibe-coding.md`, `AWC/04 Resources/Look Before You Build.md`, `AWC/01 Tools/Visual exploration and design-to-code tools.md`

## Phase 4 · Hand off the direction
- **Done when:** the chosen direction is translated into the theme, pages restyled with existing components, no exported code pasted in.
- **Say (prompt):** "Here is my chosen visual direction (screenshots + exported reference attached). First, translate its palette, typography, and radius into our theme tokens in globals.css, merge with the existing token names, don't overwrite. Then restyle the current pages to match, reusing the components in components/ui/. The reference is for layout and mood only, don't copy its code in."

## Phase 5 · Design tokens (设计变量)
- **Why:** set colours, fonts, radius once in `globals.css`; every component reads them. Change one variable, the whole app follows. Name by job (`--color-text-primary`), not by colour (`--blue-600`).
- **Done when:** custom values in `globals.css` (not the shadcn defaults); components use `bg-primary`-style classes, not hex.
- **Signals to check:**
  - `globals.css` still holds the stock shadcn neutral theme → tokens not set.
  - hex colours (`#[0-9a-fA-F]{3,6}`), `rgb(`, or arbitrary Tailwind values like `bg-[#...]` / `text-[#...]` inside `app/` or `components/` → hard-coded styles. Count them and name the worst files.
  - Two button components (an exported one next to `components/ui/button.tsx`) → duplicate primitives.
- **Say:** "Now it's time to set your design tokens, so colours aren't hard-coded in N places. Pick values in TweakCN (or from Figma variables), then paste them with the prompt below. After that, replace the hard-coded colours with the tokens."
- **Prompts:** "Apply this TweakCN theme to our globals.css and Tailwind config. Match our existing token names, and tell me if anything conflicts." · "Do not hard-code any style values. Use existing theme variables from the project. If the project doesn't have a proper theme yet, create one first based on the reference, then reference variables everywhere." · "Before writing any new component, check if a matching component already exists in /components/ui/ or elsewhere in the project. Reuse what exists."
- **DESIGN.md:** fat file only when no design system exists yet; thin file pointing at real code once it does. A rule in a file is influence, not enforcement.
- **Read:** `AWC/02 Frontend/Design & styling/Styling in layers — tokens, primitives, components, and design systems.md`, `.../Styling workflows and prompts.md`, `.../DESIGN.md — a portable snapshot, not the whole system.md`, `.../Tailwind.md`, `.../shadcn-ui.md`

## Phase 6 · Build in slices
- **Done when:** each page or component built one at a time, checked at localhost (desktop + mobile screenshots), committed. In a team: one slice = one branch = one PR.
- **Say (prompt):** "Review the current page structure and identify what is missing for a usable MVP. Return a prioritized build plan. Do not edit files." then "Implement step 1 from the approved plan only. Show me the changed files before moving to step 2."
- **Refactor nudge:** "Look through this project for repeated code that should be a shared component. Tell me what you find before changing anything."

## Phase 7 · Save and publish (runs through every phase)
- Commit each working slice; push when you want a backup or a review; merge only through a checked PR. Merging is the owner's click.
- **Read:** `AWC/00 Workflow & setup/Version control & collaboration with Claude Code.md`

## Phase 8 · Real data (only if the idea needs saving or accounts)
- **Signals:** `@supabase/*` in package.json; `.env.local` with Supabase keys.
- **Read:** `AWC/03 Backend & AI features/Web app architecture for coding agents.md`, `.../Supabase.md`; steps 7a to 7f in `plan for vibecoding.md`.

## Phase 9 · AI features (only if the idea needs them)
- **Read:** `AWC/03 Backend & AI features/Prototyping AI features with a coding agent.md`, `Personalisation and user context.md`, `Creating voice interfaces.md`; steps 8a to 8h in `plan for vibecoding.md`. Keys stay in a backend route, never in the browser.

## Phase 10 · Make it feel alive (creative moves, after the plain version works)
- **Rule:** the first output is the new wireframe. Add one move at a time: 1 AI assets + motion, 2 libraries, 3 3D, 4 cinematic scroll.
- **Name the library, don't describe the effect and hope.** Quick lookup (from `What each library is good at.md`):
  springy UI → Motion · sequences / intros → GSAP · scroll-tied animation → GSAP + ScrollTrigger · smooth scroll → Lenis (with GSAP) ·
  3D scene → Three.js / React Three Fiber (+ postprocessing for a soft lit look) · text around moving objects → Pretext ·
  webcam hands/face/body or cut-out → MediaPipe · falling, colliding, throwing → Matter.js (2D) · mouse shimmer → OGL ·
  maps → Leaflet (quick) / Mapbox (designed) · millions of points → deck.gl · sound → Tone.js · rich text → Tiptap ·
  node editor → React Flow · charts → D3.js
- **Mistakes to flag:** library newer than Claude's training without the `npm i` line or GitHub link; physics for no reason; Claude building a 3D model itself (find or generate one); heavy effects with no reduced-motion fallback.
- **Signals:** `gsap`, `lenis`, `three`, `@react-three/fiber`, `motion`, `matter-js` in package.json.
- **Read:** `AWC/02 Frontend/Creative & motion/Creative vibe coding — the new wireframe.md`, `Move 1` to `Move 4`, `Creative libraries catalog.md`, `What each library is good at.md`

## Phase 11 · As it grows
- Rules that apply to some files → `.claude/rules/`; repeated procedures → a skill (ask first, often no); save good components into a design-system repo; run `/context` when the agent acts strangely.
