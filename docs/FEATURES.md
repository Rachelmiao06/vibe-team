# Tiny PM features

The full list. For an overview and how to start, see the [README](../README.md).

## Guidance

- 🏗️ **Project scaffold** — a folder structure, rules and automated checks, so your project can grow without a rewrite.
- 🧭 **Stages** — shows where your project stands and what's missing before it's ready for real users.
- 💡 **Technique library** — the Consultant's advice names the technique behind it, and you can add your own.

## Dashboard

- ⚡ **Now** — decisions waiting for you, what each agent is doing and which tasks can start together.
- 🗺️ **Structure** — a map of your app, with simulations and previews of proposed changes.
- 🌿 **Git** — what changed, what conflicts and what you'd undo by reverting.
- 🧪 **Tests** — your requirements as a checklist, test findings, their likely causes and checks that stop them from coming back.
- 📖 **Memory** — decisions, lessons and completed work.

The screenshots show an invented project: an app a photographer uses to run a studio.

### Structure

| The map of your app | Preview a change before it is built |
|---|---|
| ![A map of the parts of an app and how they are connected](images/structure.png) | ![A preview compares today with nightly backups](images/preview.png) |

### Git

![Three branches; two of them change the same lines](images/git.png)

### Tests

| AI testers use your site | Findings are grouped by cause | A fix gets a check |
|---|---|---|
| ![A finding: the Pay button does not work on a phone](images/user-testing.png) | ![Two findings share one suspected cause](images/error-analysis.png) | ![A proposed check for a fixed problem](images/prevention.png) |

### Memory

![Earlier decisions shared with a new chat, and why they came up](images/memory.png)

## Safeguards

- 🚦 **Merge guard** — stops a chat from merging if checks fail or the Checker hasn't cleared the latest version.
- 🔒 **File guard** — makes an edit wait when another chat has recently changed the same file. Only your clear yes to that file lets it go ahead.
- 🌙 **Overnight work** — runs up to two agreed tasks in the cloud and never merges them. Each open choice is saved as a version you can go back to.

## Agents

| Agent | What it does |
|---|---|
| **Main agent** | Plans the work, coordinates the agents and asks for your decisions. It builds small changes itself. |
| **Consultant** | Recommends an approach, explains the trade-offs and flags unnecessary complexity. |
| **Builder** | Implements features and fixes problems. |
| **Checker** | Reviews the code before a merge, without having seen it being built. |
| **AI testers** | Use your site in a real browser and report where they get stuck. |

## Limits

- **The dashboard runs on your computer.** It has no accounts or database of its own.
- **Two features need the Claude desktop app.** AI testers and overnight work rely on its tools and haven't been tried from a terminal.
- **It uses your Claude plan.** Reviews, AI testers and previews count toward your usage.
- **Copied doesn't mean sent.** If the dashboard copies a request, paste it into Claude Code and send it.
- **Previews are estimates.** Trying a change in Structure leaves your project untouched.
- **The guards have limits.** They cover chats where you opened Tiny PM. The file guard can't see edits made by a typed command. The merge guard can't stop a merge made on GitHub's own page, and you can overrule it.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.
