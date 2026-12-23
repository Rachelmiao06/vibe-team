# Tiny PM

**A project management plugin for Claude Code, built for vibe coders.**

Claude can write your code. But who's keeping track of what to build, how everything fits together, and whether it actually works?

Tiny PM brings planning, development, testing and project memory into one local dashboard. It guides you from your first idea to a working product, whether you're building with one Claude chat or several agents at once.

https://github.com/user-attachments/assets/f65b33e3-caea-4dc9-8b8e-db412e50f1b7

![The Now page of Tiny PM: a decision waiting for you, what each agent is doing, and the Consultant’s advice](docs/images/now.png)

*The screenshots show an invented project: an app a photographer uses to run a studio.*

## How it works

**Claude Code is where you build. Tiny PM is how you manage, understand and verify what gets built.**

1. **Describe your idea** in Claude Code, just as you normally would. Claude asks only what would change the plan, then proposes a goal, its parts and a simple structure. One yes covers all three. Claude is told to wait for it, and for most kinds of project an edit before a plan is also stopped.
2. **Set up your project.** For a new website, Claude helps you set up version control, deployment, automated checks and a folder structure that keeps features separate. Tiny PM guides you through each stage, from planning to production readiness.
3. **Build with a team of agents.** You talk to the main agent, which also answers your questions. Builders write the code, the Checker reviews it, and AI testers try your site in a real browser. When you want an independent view, the Consultant gives a second opinion.
4. **Follow along in your dashboard.** See the progress, look at each result, say in your own words what to change, and answer the questions waiting for you.
5. **Verify before you merge.** Compare what was built with what you agreed on, and have problems fixed and tested again. A test result counts only while the code it covers stays the same.
6. **Carry decisions forward.** Tiny PM records what you decided and why. Open it in a new chat, and Claude picks up from there.

### What's automatic, and what's up to you

| Happens on its own | When you ask | Your decision |
|---|---|---|
| The dashboard stays up to date | Test with AI testers | Approving the plan |
| An edit waits when another chat is working in the same file | Preview a change before it's built | Choosing between options |
| A merge waits until the checks and the Checker pass | Look for shared causes behind problems | Merging |
| Advice answers your question first and adds only what the project needs now | Run agreed tasks overnight | Going live |

The two waiting rules are enforced by code. How advice is given, and asking you before a merge, are instructions Claude follows, so it can occasionally miss one. Under an answer, you can ask the Consultant for a second opinion. Each answer says who gave it: the main agent, or the Consultant when it really answered.

## Quick start

> **Early beta.** Built on macOS and used by its author first. The code and folders still use its first name, `vibe-team`.

### What you need

| | |
|---|---|
| **Computer** | macOS. On Linux the installation and the dashboard are tested automatically, but nobody uses it there daily yet. Windows is not supported. |
| **Claude Code** | Signed in. Tested with version 2.1.335. |
| **Python** | 3.9 or newer, as `python3`. macOS includes it with the Command Line Tools. Nothing to install with `pip`. |
| **Git and the GitHub CLI** | `git`, and `gh` signed in with `gh auth login`. Your projects are Git repositories on GitHub. |
| **Google Chrome** (optional) | For before and after pictures of a change. Everything else works without it. |

### Install

1. Download Tiny PM. Any folder works; this guide uses `~/tiny-pm`.

   ```bash
   git clone https://github.com/Rachelmiao06/vibe-team.git ~/tiny-pm
   ```

2. Start the dashboard. Leave this terminal open.

   ```bash
   python3 ~/tiny-pm/panel/server.py
   ```

3. Tiny PM lists the Git projects directly inside `~/dev`, such as `~/dev/my-shop`. If you keep yours somewhere else, say so once, in a second terminal. Skip this step if you use `~/dev`.

   ```bash
   mkdir -p ~/.config/tiny-pm && echo '{"projects": "~/code"}' > ~/.config/tiny-pm/config.json
   ```

4. In the second terminal, go to one of your projects and open Claude Code with the plugin. Put your own project's folder in place of `~/dev/my-shop`.

   ```bash
   cd ~/dev/my-shop && claude --plugin-dir ~/tiny-pm/plugin
   ```

5. Type `/tiny-pm` in Claude Code, then open [localhost:8770](http://localhost:8770) in your browser. Type `/tiny-pm` in each other chat you want to connect. Each browser tab keeps the project you chose in it, so you can have two projects open side by side.

Tiny PM is only in the chats you start with `--plugin-dir`. Nothing is added to your other Claude Code chats. A chat that has the plugin opens Tiny PM when you type `/tiny-pm` or ask for it in words, such as "open the panel" or "start vibe coding". Before that, Claude gets a short note only when you mention Tiny PM, or when the project already has an agreed goal; in such a project, the chat also joins the dashboard when it publishes a change.

### What is yours

Your decisions, lessons, test results and settings stay on your computer: in `~/.claude`, in the `panel` folder and in `~/.config/tiny-pm`. Tiny PM makes your own techniques library (`library/techniques.md`) from the starter the first time it runs. `git pull` updates Tiny PM without touching any of them.

To update, run `git -C ~/tiny-pm pull`, then restart the dashboard.

## What's in the dashboard

- ⚡ **Now** — what needs your decision, results to look at and give feedback on, and each agent at work. Open one to see what it made and what it did.
- 🗺️ **Structure** — the structure Claude plans before there is code, then a map of what was really built. Simulate scenarios and preview changes.
- 🌿 **Git** — what changed, what conflicts and what you can undo.
- 🧪 **Tests** — verify requirements, run AI usability tests, investigate failures and prevent recurring problems.
- 📖 **Memory** — your decisions, lessons and completed work.

| Explore how your app works | Verify what was agreed |
|---|---|
| ![Structure: a simulation shows that data is lost without a backup](docs/images/explore.png) | ![Tests: requirements that passed, failed or were not tested](docs/images/verification.png) |

[See all features](docs/FEATURES.md)

## Good to know

- **Two features need the Claude desktop app.** AI testers and overnight work rely on its tools and haven't been tried from a terminal.
- **It uses your Claude plan.** Reviews, AI testers and previews count toward your usage.
- **Copied doesn't mean sent.** If the dashboard copies a request, paste it into Claude Code and send it.
- **The guards have limits.** They only cover chats where you opened Tiny PM, and you can overrule them. They can't see a file changed by a typed command, or a merge made on GitHub's own page.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.

## Why I built this

Building with several Claude chats at once, I kept losing track. So every feature has to answer one question: **does this help me see what needs me, or act on it?**

Read [the full story and what I borrowed](panel/why.md), or [how to run the tests](CONTRIBUTING.md).
