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

You keep talking to Claude Code as usual. Tiny PM adds a dashboard in your browser, where you follow the work and make decisions. For example, to add a cart to your shop:

1. **Say what you want.** Type "Add a cart to my shop" in Claude Code. Claude tells you what it plans to build and how you'll know it's done. It starts when you say yes.
2. **Watch it get built.** The dashboard shows each task, which agent is on it and what comes next. Before a large feature, the **Consultant** recommends an approach.
3. **Answer questions.** When Claude needs a decision, it appears under **Needs you**: "Keep the cart after the customer leaves?" Pick an option, and Claude continues.
4. **Get it checked.** The **Checker**, a separate agent that didn't build the cart, reviews the code. Ask for a test, and **AI testers** try to place an order in a real browser.
5. **Decide whether to merge.** The dashboard shows what passed, what failed and what nobody tested. Merging adds the cart to the main version of your project, and that's always your call.

## Features

### Decide well

- 💬 **Clear before code** — Claude says your idea back in a sentence or two and starts when you say yes.
- 🧩 **Project planning** — breaks a big goal into tasks, shows which can start together and spells out how you'll know each one is done.
- 💡 **Consultant** — recommends an approach and explains the trade-offs. You can hand the next step to the main agent, the chat you talk to.

### Build safely

- 🔍 **Independent review** — a separate Checker reviews the change without seeing how it was built.
- 🧪 **Testing** — checks your app against the plan, sends AI testers through it in a real browser, groups problems that may share a cause and helps stop fixed ones from coming back.
- 🚦 **Merge guard** — stops the chat from merging if checks fail or the Checker hasn't cleared the latest version.
- 🌙 **Work while you sleep** — runs up to two agreed tasks in the cloud and saves versions you can go back to.

### See everything

- ⚡ **Now** — see what needs your decision, what each agent is working on and what's next.
- 🗺️ **Structure** — maps how the parts of your app connect, and lets you simulate a condition or preview a change before you build it.
- 🌿 **Git** — see what changed, what might conflict and what you'd undo by reverting a change.
- 📖 **Memory** — records what you chose and why, then brings it up when it matters again. You can also review completed work and save lessons for next time.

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
- **The merge guard has limits.** It covers chats where you opened Tiny PM. It can't stop a merge made on GitHub's own page, and you can overrule it.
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
