# Tiny PM features

The full list. For an overview and how to start, see the [README](../README.md).

## Guidance

- 🏗️ **Project scaffold** — a folder structure, rules and automated checks, so your project can grow without a rewrite.
- 🧭 **Stages** — shows where your project stands and what's missing before it's ready for real users.
- 💡 **Technique library** — advice names the technique behind it, and you can add your own.

## Dashboard

- ⚡ **Now** — decisions waiting for you, the one that holds up the most first, what each agent is doing and which tasks can start.
- 🔎 **Agents** — open any agent, also a finished or stopped one: what it made, its steps, what was recorded of its work, and the way to its chat.
- 👀 **Your review** — a finished page, picture or text comes to you with what changed and how it was before. Say what to change in your own words, point at a spot, or press “Looks good”. A new version comes back to the same place. Your yes is to the design of that version only; it never merges or publishes anything.
- 🗺️ **Structure** — a map of your app in the version you are working on, with simulations and previews of proposed changes. Before there is code, it shows the structure Claude proposed with your goal.
- 🌿 **Git** — what changed, what conflicts and what you'd undo by reverting.
- 🧪 **Tests** — your requirements as a checklist, test findings, their likely causes and checks that stop them from coming back. A requirement says when it is not ready to test, and when the code changed since its last test.
- 📖 **Memory** — decisions, lessons and completed work.
- 🗂️ **One tab for each project** — a tab stays on its project, and what you press there reaches only a chat on that project.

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
| **Consultant** | Gives a second opinion when you ask for one: a recommendation, its trade-offs and what is more complex than it needs to be. |
| **Builder** | Implements features and fixes problems. |
| **Checker** | Reviews the code before a merge, without having seen it being built. |
| **AI testers** | Use your site in a real browser and report where they get stuck. |

## Limits

- **The dashboard runs on your computer.** It has no accounts or database of its own.
- **Two features need the Claude desktop app.** AI testers and overnight work rely on its tools and haven't been tried from a terminal.
- **It uses your Claude plan.** Reviews, AI testers and previews count toward your usage.
- **Copied doesn't mean sent.** If the dashboard copies a request, paste it into Claude Code and send it.
- **Previews are estimates.** Trying a change in Structure leaves your project untouched.
- **An agent's record is not complete.** It holds the latest actions Tiny PM saw, never the agent's private reasoning. A file changed by a typed command may belong to another agent, and the page says so.
- **Your answers are guarded, not locked.** Tiny PM stops an agent that tries to answer a review for you, but a program on your computer made to imitate your press could.
- **A saved copy is not the running app.** What you review is a copy made when the agent handed it over. An app that runs on your computer can also be tried live while it runs.
- **The map is read from code.** Unusual setups can be missed; what could not be read is shown as unknown.
- **The guards have limits.** They cover chats where you opened Tiny PM. The file guard can't see edits made by a typed command. The merge guard can't stop a merge made on GitHub's own page, and you can overrule it.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.
