# Building Tiny PM

Tiny PM is the name people see. The folder, the plugin's id, its tools and its saved data keep the first name, `vibe-team`: renaming those would lose what is saved.

A page that shows Rachel what needs them and lets them act on it. Rachel is a product manager who does not read code: write clearly and precisely, in the language they write in, and use the technical term when it is the clearest one.

Only what judgment must decide is written here. What a test or a refused command decides is not.

## What Rachel wants

- Ask of every feature: "Does this help me see what needs me, or act on it?" If not, leave it out. Put it into a place that exists before adding a block, and say each fact once.
- Function first, then looks. Show only what was really read; when it cannot be known, say so.
- Never take away something they use until its replacement works in the same place. Say what they lose where they will read it, not in the details.
- The look is white, flat, quiet and wide (`docs/DESIGN.md`). Few frames, but a task must still look like a task. Look at a picture of the page before calling it done.
- Words on the page are English and follow `plugin/guides/writing.md` (the standard and the glossary). A title must make sense to someone who was not in the chat.
- When a mistake comes back, build a check. Write a rule only when no computer could decide it, and take one out when a check replaces it.

## What the code does not tell you

- The page Rachel uses runs from `~/dev/vibe-team`, so a change in a worktree is not on it until it is merged and pulled there. `panel/server.py` must then be restarted. Chats already open keep the old plugin.
- Tests: `claude plugin test plugin` first and alone (one of them measures speed), then `python3 -m unittest discover tests`. After a change to `plugin/hooks/rules.ts` or `plugin/helpers/`, also `python3 tests/behaviour.py --only <name>`: it asks Claude for real and uses Rachel's plan.
- What was decided and why: `docs/DECISIONS.md`. How it works now: `docs/SPEC.md`.
