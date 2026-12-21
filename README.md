# Tiny PM

**A project management plugin for Claude Code, built for vibe coders.**

One chat built the cart. Another built checkout. Both say they're done. Can anyone actually place an order?

Tiny PM brings your chats together in a local dashboard. It helps you plan features, coordinate agents, review changes, test your app and remember decisions. You can see what's happening, what needs your attention and what to do next.

<!-- DEMO VIDEO: on GitHub, edit this file and drag the video in here. Then delete the line below. -->
> 🎬 **Demo video coming soon**

<!-- SCREENSHOT: save it as docs/images/screenshot.png, then replace the line below with:
![The Tiny PM page](docs/images/screenshot.png)
-->
> 🖼️ **Screenshot coming soon**

## How it works

**Claude Code is where you build. Tiny PM is how you manage, understand and verify what gets built.**

### 1. Describe what you want to build

Tell Claude Code your idea, just as you normally would.

> I want to build an online shop where people can save their favorite products.

Claude asks a few short questions, says the idea back to you and breaks it into smaller tasks. Building starts when you agree to the plan.

### 2. Start with a structure that can grow

For a new website, Tiny PM guides Claude through the setup: a GitHub repository, a live site on Vercel, one folder per feature, a written plan and automated checks on every change. You approve it once, and Claude runs the commands.

From there, it guides you through each stage: **Plan → Build → Online → Production ready**. At each one, it raises the decisions that are easy to miss, such as whether you need accounts or a database.

### 3. Build with a team of agents

You talk to the main agent. It brings in the others when they're needed.

| Agent | What it does |
|---|---|
| **Main agent** | Plans the work, coordinates the agents and asks for your decisions. It builds small changes itself. |
| **Consultant** | Recommends an approach, explains the trade-offs and flags unnecessary complexity. |
| **Builder** | Implements features and fixes problems. |
| **Checker** | Reviews the code before a merge, without having seen it being built. |
| **AI testers** | Use your site in a real browser and report where they get stuck. |

### 4. Follow along in your dashboard

The dashboard opens in your browser and updates as the agents work. Answer the questions waiting for you, ask your own, or request work. Claude picks it up in your connected chat.

### 5. Verify before you merge

Compare what was built with what you agreed on, and send AI testers through it. When something fails, look into the cause, have it fixed and test it again. Then decide whether to merge.

### 6. Carry decisions forward

Tiny PM records what you decided and why. When you open it in a new chat, Claude gets those decisions and asks you before reversing one.

### What's automatic, and what's up to you

| Happens on its own | When you ask | Always your decision |
|---|---|---|
| The dashboard stays up to date | Test with AI testers | Approving the plan |
| The Consultant weighs in before a large feature | Preview a change before it's built | Choosing between options |
| Two chats are kept from editing the same file at once | Look for shared causes behind problems | Merging |
| Merges are blocked until the checks and the Checker pass | Run agreed tasks overnight | Going live |

## Features

### Guidance

- 🏗️ **Project scaffold** — a folder structure, rules and automated checks, so your project can grow without a rewrite.
- 🧭 **Stages** — shows where your project stands and what's missing before it's ready for real users.
- 💡 **Technique library** — the Consultant's advice names the technique behind it, and you can add your own.

### Dashboard

- ⚡ **Now** — decisions waiting for you, what each agent is doing and which tasks can start together.
- 🗺️ **Structure** — a map of your app, with simulations and previews of proposed changes.
- 🌿 **Git** — what changed, what conflicts and what you'd undo by reverting.
- 🧪 **Tests** — your requirements as a checklist, test findings, their likely causes and checks that stop them from coming back.
- 📖 **Memory** — decisions, lessons and completed work.

### Safeguards

- 🚦 **Merge guard** — stops a chat from merging if checks fail or the Checker hasn't cleared the latest version.
- 🔒 **File guard** — makes an agent wait when another chat is already editing the same file.
- 🌙 **Overnight work** — runs up to two agreed tasks in the cloud and never merges them. Each open choice is saved as a version you can go back to.

## Quick start

> **Early version.** Built and used on one Mac so far. It isn't tested on other computers, and some messages still address the author by name. The code and folders use its first name, `vibe-team`.

You need Python 3, [Claude Code](https://code.claude.com/docs) and the [GitHub CLI](https://cli.github.com). Sign in to both Claude Code and GitHub. Keep the projects you want to follow in `~/dev`.

Download Tiny PM. The folder has to be this one.

```bash
git clone https://github.com/Rachelmiao06/vibe-team.git ~/dev/vibe-team
```

Start the dashboard.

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

- **The dashboard runs on your computer.** It has no accounts or database of its own.
- **It uses your Claude plan.** Reviews, AI testers and previews count toward your usage.
- **Copied doesn't mean sent.** If the dashboard copies a request, paste it into Claude Code and send it.
- **Previews are estimates.** Trying a change in Structure leaves your project untouched.
- **The guards have limits.** They cover chats where you opened Tiny PM. The file guard can't see edits made by a typed command. The merge guard can't stop a merge made on GitHub's own page, and you can overrule it.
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
