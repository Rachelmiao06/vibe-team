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

1. **Describe your idea** in Claude Code, just as you normally would. Claude asks a few short questions and breaks it into tasks. Building starts when you agree to the plan.
2. **Start with a structure that can grow.** For a new website, Claude sets up GitHub, Vercel, one folder per feature and automated checks. Tiny PM then guides you through each stage: Plan → Build → Online → Production ready.
3. **Build with a team of agents.** You talk to the main agent. The Consultant advises, Builders write the code, the Checker reviews it, and AI testers try your site in a real browser.
4. **Follow along in your dashboard.** See the progress, answer the questions waiting for you and request work.
5. **Verify before you merge.** Compare what was built with what you agreed on, and have problems fixed and tested again.
6. **Carry decisions forward.** Tiny PM records what you decided and why. Open it in a new chat, and Claude picks up from there.

### What's automatic, and what's up to you

| Happens on its own | When you ask | Always your decision |
|---|---|---|
| The dashboard stays up to date | Test with AI testers | Approving the plan |
| The Consultant weighs in before a large feature | Preview a change before it's built | Choosing between options |
| Two chats are kept from editing the same file at once | Look for shared causes behind problems | Merging |
| Merges are blocked until the checks and the Checker pass | Run agreed tasks overnight | Going live |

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

## What's in the dashboard

- ⚡ **Now** — what needs your decision and what each agent is doing.
- 🗺️ **Structure** — a map of your app, where you can preview a change before it's built.
- 🌿 **Git** — what changed, what conflicts and what you can undo.
- 🧪 **Tests** — what works, what broke and what nobody has tested.
- 📖 **Memory** — your decisions, lessons and completed work.

[See all features](docs/FEATURES.md)

## Good to know

- **It uses your Claude plan.** Reviews, AI testers and previews count toward your usage.
- **Copied doesn't mean sent.** If the dashboard copies a request, paste it into Claude Code and send it.
- **The guards have limits.** They only cover chats where you opened Tiny PM, and can't stop a merge made on GitHub's own page.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.

## Why I built this

Building with several Claude chats at once, I kept losing track. So every feature has to answer one question: **does this help me see what needs me, or act on it?**

Read [the full story and what I borrowed](panel/why.md), or [how to run the tests](CONTRIBUTING.md).
