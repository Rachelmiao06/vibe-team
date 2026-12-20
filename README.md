# Tiny PM

**A tiny product manager for Claude Code.**

Tiny PM turns your idea into a plan, keeps track of decisions and has changes checked before they ship. Claude does the building. You see what's happening in plain English and make the final call.

<!-- DEMO VIDEO: on GitHub, edit this file and drag the video in here. Then delete the line below. -->
> 🎬 **Demo video coming soon**

<!-- SCREENSHOT: save it as docs/images/screenshot.png, then replace the line below with:
![The Tiny PM page](docs/images/screenshot.png)
-->
> 🖼️ **Screenshot coming soon**

## Features

**Decide well**

- 💬 **Clear before code**: says a new idea back in a sentence or two, and starts when you say yes.
- ✅ **A real "done"**: tells you what you can look at to know the work is finished.
- 🧩 **Big goals, small parts**: splits the work up, and shows what can start together and what has to wait.
- 📓 **Decision log**: writes down what you chose, why, and what you turned down.

**Build safely**

- 💡 **Consultant**: suggests an approach before a big feature, with the reason.
- 🔍 **Checker**: reviews a change with fresh eyes, without having seen it being built.
- 🧪 **Test users**: use your site in a real browser as different people, and report where they get stuck.
- 🚦 **Merge guard**: stops the chat from merging while checks are failing or the Checker hasn't said it's safe.

**See everything**

- 🙋 **Needs you**: every decision that is waiting for you, in one place, with a recommendation.
- 🗺️ **A map of your app**: its parts, how they connect and how ready each one is.
- 📍 **You are here**: the stage your project is in, from Plan to Ready for many people.
- 🌙 **Work while you sleep**: finishes up to two agreed tasks in the cloud, and keeps each big choice as a version you can go back to.

## How it works

1. **Say your idea** in Claude Code.
2. **Agree on the plan.** Tiny PM says it back, and you say yes or change it.
3. **Let Claude build.** Follow along on the page, and answer when something needs you.
4. **Look, then merge.** See what was checked and what wasn't. Merging is always your decision.

## Quick start

> **Early version.** Tiny PM is still set up for its author's Mac: some folder locations are written into the code, so it won't run on another computer yet. It also still uses its first name, `vibe-team`, inside the code.

You need [Claude Code](https://code.claude.com/docs), Python 3, and the [GitHub CLI](https://cli.github.com), signed in. The projects you want to follow go in `~/dev`.

Start the page:

```bash
python3 ~/dev/vibe-team/panel/server.py
```

In a second terminal, open Claude Code in your project with the plugin loaded:

```bash
claude --plugin-dir ~/dev/vibe-team/plugin
```

Then say:

```text
Vibe coding, open the panel.
```

The page is at [localhost:8770](http://localhost:8770). Until you ask for it, the plugin stays asleep and only adds its `/vibe-team` command.

## Good to know

- **The page only runs on your computer.** It is not a website, and it has no accounts and no database.
- **The merge guard has limits.** It covers chats where Tiny PM is awake. It can't stop a merge made on GitHub's own page, and you can overrule it.
- **"Safe" means the code was read.** The Checker doesn't open your app, so look at the preview before you merge.

## Why I built this

Building with several Claude chats at once, I kept losing track. The chats changed the same files, the project's status was spread over three places in technical words, and work began before my idea was understood.

So every feature has to pass one test: **does this help me see what needs me, or act on it?**

Read [the full story and what I borrowed](panel/why.md).

## Tests

```bash
claude plugin test plugin
```

```bash
python3 -m unittest discover tests
```

Both use a made-up project and touch nothing real.
