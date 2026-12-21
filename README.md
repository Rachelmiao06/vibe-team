# Tiny PM

**Run multiple Claude Code agents without losing track of what you're building.**

One chat built the cart. Another built checkout. Both say they're done. Can anyone actually place an order?

Vibe Team is a tiny product manager for Claude Code. It brings your chats together on one page, shows where their changes overlap and lets you test the whole flow in a real browser. You can see what works, what's still untested and what needs your decision.

<!-- DEMO VIDEO: on GitHub, edit this file and drag the video in here. Then delete the line below. -->
> 🎬 **Demo video coming soon**

<!-- SCREENSHOT: save it as docs/images/screenshot.png, then replace the line below with:
![The Vibe Team page](docs/images/screenshot.png)
-->
> 🖼️ **Screenshot coming soon**

## Features

### Decide well

- 💬 **Clear before code** — Claude says your idea back in a sentence or two and starts when you say yes.
- 🧩 **Project planning** — breaks a big goal into tasks, shows which can start together and spells out how you'll know each one is done.
- 💡 **Consultant** — recommends an approach and explains the trade-offs. You can hand the next step to the main agent.

### Build safely

- 🔍 **Independent review** — a separate Checker reviews the change without seeing how it was built.
- 🧪 **Testing** — check whether you built what you agreed on and whether people can use it.
  - **Verification** — turn your plan into a checklist, edit it and run the checks.
  - **User testing** — send AI testers through your site in a real browser and see where they get stuck.
  - **Error analysis** — find problems that may share a cause, so one fix could solve several.
  - **Prevention** — once a fix passes its retest, add a check to catch the same mistake next time.
- 🚦 **Merge guard** — stops the chat from merging if checks fail or the Checker hasn't cleared the latest version.
- 🌙 **Work while you sleep** — runs up to two agreed tasks in the cloud and saves versions you can go back to.

### See everything

- ⚡ **Now** — see what needs your decision, what each agent is working on and what's next.
- 🗺️ **Structure** — see how your app works and try out an idea before you build it.
  - **Map** — see how the parts connect and what's missing.
  - **Explore** — change a condition in a simulation and see how the app responds.
  - **Preview a change** — compare what happens today with what would likely happen under your proposal.
- 🌿 **Git** — see what changed, what might conflict and what you'd undo by reverting a change.
- 📖 **Memory** — records what you chose and why, then brings it up when it matters again. You can also review completed work and save lessons for next time.

## How it works

1. **Say your idea** in Claude Code.
2. **Agree on the plan.** Vibe Team says it back, and you say yes or change it.
3. **Let Claude build.** Follow along on the page, and answer when something needs you.
4. **Look, then merge.** See what was checked and what wasn't before you decide whether to merge.

## Quick start

> **Early version.** Vibe Team is still set up for its author's Mac. Some folder locations are fixed in the code.

You need Python 3, [Claude Code](https://code.claude.com/docs) and the [GitHub CLI](https://cli.github.com). Sign in to both Claude Code and GitHub. Keep Vibe Team in `~/dev/vibe-team` and the projects you want to follow in `~/dev`.

Start the page.

```bash
python3 ~/dev/vibe-team/panel/server.py
```

In a second terminal, open Claude Code in your project with the plugin loaded.

```bash
claude --plugin-dir ~/dev/vibe-team/plugin
```

Send this message in Claude Code.

```text
Vibe coding, open the panel.
```

Open [localhost:8770](http://localhost:8770). Repeat the phrase in each chat you want to connect.

## Good to know

- **The page runs on your computer.** It has no accounts or database of its own.
- **Copied doesn't mean sent.** If the page copies a request, paste it into Claude Code and send it.
- **Previews are estimates.** Trying a change in Structure leaves your project untouched.
- **The merge guard has limits.** It covers chats where you opened Vibe Team. It can't stop a merge made on GitHub's own page, and you can overrule it.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.

## Why I built this

Building with several Claude chats at once, I kept losing track. The chats changed the same files, the project's status was spread over three places in technical words, and work began before my idea was understood.

I ask one question about every feature. **Does this help me see what needs me, or act on it?**

Read [the full story and what I borrowed](panel/why.md).

## Tests

```bash
claude plugin test plugin
```

```bash
python3 -m unittest discover tests
```

Both use sample projects. The browser tests need Chrome.
