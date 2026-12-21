# Why I built this

## The problem I had

Building with several Claude chats at once, I kept losing track. The chats changed the same files and their work clashed. Branches, GitHub and Vercel were in three places, all in technical words. I found out at the very end that Vercel was never connected. Good methods stayed behind in old chats. And work began before my idea was understood, so I asked ChatGPT to translate.

## The idea

One page that shows what needs me and lets me act on it. The work itself stays in the chat.

The test for every feature: **"Does this help me see what needs me, or act on it?"** If not, it is an extra.

## What I borrowed

| What I saw | What I took | Where it shows up |
|---|---|---|
| **Hamel Husain**, error analysis: read real AI answers, group the mistakes, count them | Look at real mistakes before deciding what to fix | Tests: failure modes and judged answers. Structure: the "AI quality" part |
| **Andrej Karpathy**, his list of the parts a real app needs | Know what an app is made of, beyond its screens | Structure: the parts on the map |
| **Simon Brown**, C4: draw software as boxes and the links between them | One simple map instead of reading code | Structure: how the map is drawn |
| **Vercel, Supabase and Google** launch checklists | "It works" and "ready for many people" are different things | Structure: how far along each part is |
| **PhotoCraft**, an app whose way of working is public: every task says when it is done | Write "Done when" before starting | Tasks on the Now page. Memory: each completed task keeps its "Done when" |
| **Squadra**, a tool for running a team of AI agents | Whoever builds it never reviews it; questions for me come with options and a recommendation | The Checker, and the cards under "Needs you" |
| **The Bun rewrite**, six rules for working with AI agents | Plan first and write it down, try a small piece, use a fresh reviewer, no fake fixes | The techniques library, the Checker. Memory: decisions are kept in a file with their reasons, and any chat can use them |
| **Lauren Tan**, "All Code Is Slop (Except Mine)" | When a mistake happens twice, make it an automatic check | The offer to "make this a check". Memory: an approved lesson becomes a project rule, a technique or an automated check |
| **Tenex**, Alex Lieberman and CJ Hess on Latent Space: agents record each decision, and plan, reasons and code stay together | Record the why: the reason and what was ruled out, written by the agent as it works | Memory: the decision log in each project. Finding related decisions for a request and warning about conflicts are my own additions |
| **My vibe-coding course** | Connect Vercel on day one; set colours once, in one place | The checklist for each stage |
| **Attio**, its website | White, flat and quiet | The look of every page |

## Why Memory works by itself

**Your agents should remember why you built it this way, even when you start a new conversation.** Code shows what was built, not why, or what was ruled out. So the chat records decisions as it works and gets the related ones with each request. You look at Memory to check or correct it, not to keep it up to date.

- **Decisions: don't make me explain myself twice.** What we chose and why, recorded before the work.
- **Lessons: don't make the same mistake twice.** What the work taught, suggested by Claude and saved when you agree. A lesson can become a rule or an automated check.

## What I learned on the way

- **Function first, then looks.** My two earlier panels failed because they looked like something before they did something.
- **Reminders fail, checks don't.** A chat can forget a written rule. It cannot skip a check that refuses.
- **More rules cost more.** On one small task, the first set of rules cost four times as much as plain Claude, and the result was just as good.

## Not certain

- Links to the original articles by Karpathy, Husain and Brown were not written down, so they are missing here.
- Whether it really reduces clashes between chats has only been seen on a few tasks.
