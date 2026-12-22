# Tiny PM

**A project management plugin for Claude Code, built for vibe coders.**

Claude can write your code. But who's keeping track of what to build, how everything fits together, and whether it actually works?

Tiny PM brings planning, development, testing and project memory into one local dashboard. It guides you from your first idea to a working product, whether you're building with one Claude chat or several agents at once.

https://github.com/user-attachments/assets/f65b33e3-caea-4dc9-8b8e-db412e50f1b7

![The Now page of Tiny PM: a decision waiting for you, what each agent is doing, and the Consultant’s advice](docs/images/now.png)

*The screenshots show an invented project: an app a photographer uses to run a studio.*

## How it works

**Claude Code is where you build. Tiny PM is how you manage, understand and verify what gets built.**

1. **Describe your idea** in Claude Code, just as you normally would. Claude asks a few short questions and breaks it into tasks. Building starts when you agree to the plan.
2. **Set up your project.** For a new website, Claude helps you set up version control, deployment, automated checks and a folder structure that keeps features separate. Tiny PM guides you through each stage, from planning to production readiness.
3. **Build with a team of agents.** You talk to the main agent, which also answers your questions. Builders write the code, the Checker reviews it, and AI testers try your site in a real browser. When you want an independent view, the Consultant gives a second opinion.
4. **Follow along in your dashboard.** See the progress, answer the questions waiting for you and request work.
5. **Verify before you merge.** Compare what was built with what you agreed on, and have problems fixed and tested again.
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

> **Early version.** Built and used on one Mac so far. It isn't tested on other computers, and some messages still address the author by name. The code and folders use its first name, `vibe-team`.

You need Python 3, [Claude Code](https://code.claude.com/docs) and the [GitHub CLI](https://cli.github.com). Sign in to both Claude Code and GitHub. Each project you want to follow has to be a Git repository directly inside `~/dev`, such as `~/dev/my-shop`.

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

Type this command in Claude Code.

```text
/tiny-pm
```

Open [localhost:8770](http://localhost:8770). Type `/tiny-pm` in each chat you want to connect.

## What's in the dashboard

- ⚡ **Now** — what needs your decision and what each agent is doing.
- 🗺️ **Structure** — explore how your app works, simulate different scenarios and preview the impact of proposed changes.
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
