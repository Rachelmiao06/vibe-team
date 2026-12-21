# Vibe Team 面板：一页说明（草稿）

依据：`docs/PROBLEMS.md` 的五个问题。样子：`docs/DESIGN.md`。2026-12-19 和 Rachel 定下的事写在这里；标"建议"的还没有她的同意。

## 它是什么
Claude 桌面 app 里聊天旁边的一个面板，是 Rachel 在 vibe coding 时用的工具。它让她看见一个项目现在的情况，并在该开口的时候提醒她。这是一个单独的新项目，和她的几个 Atlas 项目无关。

## 两条规矩（来自 Atlas 没做成的教训）
1. **功能先到位，再有画面。** 面板只显示真实读到的东西，不显示摆出来的样子。
2. **每个画面都要有理由。** 它回答她的哪个疑问？她看完会做什么？答不上来就不做。

每做一小块，就马上在真项目上用；有帮助才做下一块。

## 画面（按做的顺序）

| # | 画面 | 回答的疑问 | 她看完做什么 | 解决问题 |
|---|---|---|---|---|
| 1 | 现状 | 线上现在什么样？哪些在做？哪些只在电脑上？ | 看预览，合并，或清理 | 2，部分 1 |
| 2 | Needs you | 有什么要我决定？ | 选一个，或说"合并" | 2、3 |
| 3 | 会不会撞 | 我现在能再开一件事吗？ | 开工，或先等 | 1 |
| 4 | 阶段清单 | 往下走之前还差什么没定？ | 定下来，或说"跳过" | 3 |
| 5 | 圈（建议） | 上面几样合成一张图：中间是线上，周围是正在做的事，离中心越近离上线越近，会撞的连红线 | 同上 | 1、2 |

不做画面的：做法库（一个文件，给顾问翻）；工作"流动"的动画（暂时没有理由）。

## 面板以外的部分（规矩，不是画面）
- **现状文件**：项目里一个文件，每个会话开始时自动读、结束时更新。
- **省 token 优先（2026-12-19）**：规则越少越好；面板自己看得到的事（进度、提交、PR）不再要求汇报。实测同一个小任务：无规则约 $0.15，旧规则约 $0.60，新规则约 $0.19，做出来一样好用（每种只跑了两遍）。
- **Coordinator**：她只跟它说话；小事自己做，只有下面几种情况才派助手。
- **顾问**：只在大的新功能开始前，或她问的时候，以及快做完时（12 月 20 日加）：说还剩什么、下一步、要不要上线。Structure 页上它像写批注一样帮她看懂图，不催事；还剩什么和要不要上线在 Now 页；都由页面自己算，不花 token；快做完时主 agent 在聊天里也说一次。说"用这个"加理由；她说 explain 才展开。
- **Checker**：没看过 builder 思路的另一个助手，只在合并前读一遍。
- **测试用户**：她说"测一下"才派；小改动一个，全面测试才五个。
- **先复述再动手**：她说"对"才开工。
- **自动检查**：写死的颜色等。

## 不做的
- 不做数据库、不做账号、不部署成网站（网站读不到她电脑上的分支）。
- 不替她合并、删除或改任何项目的东西；面板只读。动手的事由她对 Coordinator 说。
- 不显示技术日志。

## 试用项目（建议）
`~/dev/personal-site`。它现在有 3 个没合并的 PR、13 个 worktree、一百来个分支，正是问题 1 和 2 的真实例子。

## 做完的标准（第一块"现状"）
她打开面板，不问任何人就能说出：线上是哪一版；哪几件事在等她；哪些分支可以清理。并且她觉得这比现在清楚。

## 还没定
- 面板的名字。
- 圈用什么画。
- ~~Squadra 插件留不留。~~ 12 月 20 日删掉了：面板已经做了她要的部分。

## Pages (19 December)

Now (Needs you, The whole picture) · Git (the live picture, branches with what is wrong on each, checks of the whole project) · Tests · Review (what is over in this project: finished tasks and her decisions). A page of its own, "Why I built this", opens from the foot of Review and has no tab: her reasons, what she borrowed (`panel/why.md`) and whether Vibe Team is worth it, because that is about the tool and not about the project on show (Rachel, 20 December). The lists of finished agents and the library count are gone: nothing to do with them. Error analysis is a part of Tests and appears only for a project with AI output. The judgement of the tool lives in panel/reviews.json under "vibe-team".
The tabs are parts of one long page, one under another (20 December). The tab bar stays at the top; a tab glides to its part, and the line under the tabs follows the part in view. The address keeps the part, so a reload lands there. Why I built this and Full structure stay pages of their own. A long answer in a card shows its first part with a fade and "Show all", never a box that scrolls inside the page.
Only the part of the page that changed is drawn again, and never while something is pressed.

## Asleep until asked (19 December)

- In every chat the plugin adds only the `/vibe-team` command: no rules, no tools, no scan. It wakes when she says "vibe coding", "open the panel" or "打开面板" (dictation slips such as "spy coding" count), not when she asks a question about vibe coding.
- A chat that wakes gets the rules, the tools and where things stand: what was done, what waits for her, which files another chat is in. All chats share one memory; her presses go to the chat she spoke in last.
- Loaded by folder (`CLAUDE_CODE_PLUGIN_DIRS` pointing at `plugin/`), not from a marketplace: a marketplace install has its own separate memory. Two copies in one chat are safe: the engine runs only the first of the same name. So never take a chat's copy away to "hand over". On for every new chat since 20 December through the `env` block of `~/.claude/settings.json`; removing that line turns it off. Edit `plugin/` directly from now on.
- An edit waits when another awake chat or helper is in the same file (45 minutes), when the project has no plan, or when a new page comes before Vercel. After she answers, the same edit goes through. Edits made through shell commands and by chats that are asleep are not seen.
- The Git page shows a picture of the live site (`scripts/shot.py`, public address only) and the Now page what is left to settle in the current stage.
- Why I built this counts parts ("3 of 4") instead of grading.
- Switching project works with or without a chat: an awake chat does it, otherwise the page's own server reads the project (`show` in `panel/server.py`, which only reads the shared memory). The page says how long it usually takes, offers the way back, and the last pick wins. The next chat starts from the project left on show.
- With no chat awake, any other press is copied with "Vibe coding, open the panel." in front, instead of claiming it was sent.
- A question the Coordinator asks at the end of a turn (`wrap_up`) becomes a decision on the page by itself, with the whole answer under it. It closes when she answers in the chat or presses a button. App permission prompts stay in the app.
- The page says whether a chat is connected (`/alive`): Working, Ready or No chat connected. A press counts as sent only after a chat has read it; otherwise it is taken back and copied, so nothing is lost or done later by surprise.
- Big goals (Rachel, 20 December: a big idea was cut into small things and then forgotten unless she kept asking "go on with layer 3"). A goal is one job in the whole picture: its parts stand inside it, each with its steps, the pull requests made for it and what it waits for. A step stays with the goal it was first written for, also when another goal or project is taken up, and a part marked done is only opened again by name. A part that was started and left, by an idle chat or a closed one, stands under "Needs you" with "Go on". It is not a block of its own, so there is one answer to "is this a task?". When nothing of it is being done, its next part stands under "Needs you" with Start. Something big she only mentions, or the consultant suggests, is kept as an idea, with Start too.
  - The chat that works on a goal is told with each of her messages where it stands, and goes on with the next part by itself; it stops only for what is hers. Another chat is not told to, so two never do the same part. An answer in three numbered parts that is not on the page brings the chat one reminder.
  - Written down with the `goal` tool and kept with the project, so a new request, a new chat or another project on show does not wipe it. A step that begins with "Part 2: ", and a pull request opened during one, go to that part by themselves. Nothing is written outside this Mac. Finished, it moves to Review.
- The task list stays open while there is work on it. What she asks or presses while the Coordinator is busy is listed under it as "asked" until the list is written again.
- Without GitHub, the last known pull requests and tasks are shown with their time (`panel/last/`), never an empty list.
- A merge is offered only when the Checker said safe and the checks passed (or the project has none, and then it says so). Failed checks ask to fix them; running ones only say so, and the page looks again every 45 seconds until they finish.
- The small panel beside the chat is gone. The page is the only view.
- With no chat connected, the server itself reads the project on show again, at most once a minute and only while the page is being looked at (20 December). Before, only a chat did, and the page asked Rachel for hours to review changes that were already merged. A card about a pull request goes when that pull request changed; what a chat wrote stays, except the sentences it had worked out from the old reading.
- With a chat awake, an open page asks it to read the project again when the last reading is more than 5 minutes old. A reading more than 10 minutes old is said at the top: "Last read at 9:42 AM".
- Several chats at once (20 December): each open chat writes what it is doing (its steps, helpers, project and goal) to the shared store and renews it every 10 seconds; the page shows all of them. Before, the chat that wrote last hid the others, and the page said "nobody is on it now" about work that was going on. A chat that closes without a word is gone after 45 seconds. Work stays with the project it was started for when she puts another one on show. All a chat reports (steps, parts of a goal, posts, questions, a test report) is saved with the project it works on, never with the one that happens to be on show. The chat is told once that the page shows another project; it moves only when it says so with the watch tool, also when its list is finished. A press goes along with the project her page showed; when another one came on show in between, nothing is done, she is told, and the button can be pressed again. What it posts meanwhile is not on the page, and it is told so. Left open: a chat that ignores that sentence after a press keeps the work under its old project, and a chat reopened after the app restarted starts with the project on show. Before a chat saves, it first takes over what others saved meanwhile. A gap of a moment is left: two chats that save within the same second can still lose one of the two.
- Still open: a chat where Vibe Team was not opened, and a file changed by a typed command, are not seen by the guard that keeps two chats out of one file.
- The Now page has two blocks (Rachel, 20 December). Needs you: every decision, result or task that waits for her. The whole picture: everything that is not finished, each thing once, with who is on it. Needs you is what she does, the whole picture is all there is; three blocks (with "What is left" and "Who is doing what") made her ask how they relate. What waits for her is in the picture too, as one short line without its button, so the picture is never missing something. Tasks are the project's GitHub issues. Steps the chat is on sit under their task (a step that begins "Task 3: "). Issues say "Done when:", "Touches:" (files or folders), "After: #2" and "Needs: Rachel"; from those the page sorts them into working on now, can start together, needs you, later (with the reason) and done. A project without issues shows the chat's own list.
- The Structure page is one map of the app (Rachel, 20 December): its parts, how they connect, and how mature each one is.. `plugin/scripts/structure.py` reads GitHub's main and lists a part (login, payments, email, file storage, AI and so on) only when the project really uses it; what code cannot show says "Cannot tell". "Full structure" adds the parts this app does not use, dashed, with when one would need them. Levels: Not started, Demo, Real users; Grown is never given, because code cannot show it. The part an agent works on is purple and breathes. The parts come from Karpathy's list, the drawing from Simon Brown's C4, what mature means from the Vercel, Supabase and Google launch checklists, AI quality from Hamel Husain; the level names are ours.
- "I'm going to sleep": the Coordinator asks once, then starts at most two agreed tasks as cloud sessions, one branch and one pull request each, never merged. They show as Cloud agents on the Now page, and under Needs you when ready or stuck (`panel/overnight.json`, not saved to GitHub). The cloud finishes the task and does not stop for a choice (Rachel, 20 December): each choice is its own version, listed under the result on Now with Look and "Go back to this". Going back keeps the later versions. In the morning it reads the results, has the Checker look, and says what needs her. Steps: `plugin/guides/sleep.md`.
- The merge guard (Rachel, 20 December): in a chat where Vibe Team is awake, a merge typed as a command follows the same rules as the Merge button. It is refused while checks are failing or running, or until the Checker has said "safe" about the newest version, and it is tied to that version. Only Rachel typing "merge 12 anyway" as her whole message opens it, for that version. It also refuses a merge through the Terminal panel, a watcher or auto-merge. The code refuses, not an instruction, because a chat merged before its checks had finished. It stops a chat that forgets, not one that tries to get around it: it does not see a merge inside a script file that already exists, `git merge` and then `git push` to main, GitHub's own page or the app's own Merge button, or a chat where Vibe Team is asleep.
- The Checker's verdict is read from the Checker's own report, with the commit it read. A chat cannot type one, and a verdict stops counting when anything newer is pushed. It proves that a Checker ran and what it answered, not that the answer is right.
- When she corrects the same thing twice, the chat offers to make it a check. The chat has to notice the repeat, so some are missed; a review also looks at the repeated mistakes her intent-gap scan found.
- Reasons are kept, not only choices (Rachel, 20 December). When she answers a card that changes direction, the chat adds one line to that project's `docs/DECISIONS.md`: date, what, why, what was rejected. Cards made by rules (merge, checks, update) are left out. The chat asks her before reversing a line. It gets the lines themselves when Vibe Team opens: told only where the file is, it reversed one in 3 of 4 tries with real Claude. This is an instruction, not a lock. To judge it around 3 January: did a chat reverse something already decided, or ask her the same thing twice? If that did not drop, take it out. Tested on made-up projects: the old rules wrote nothing down (0 of 4), the new ones did every time, with her reason or "reason not given".
- The Review page links to that file under "What you decided" (Rachel, 20 December): it opens the project's `docs/DECISIONS.md` on GitHub. It shows what main holds, so a line from unmerged work is not counted yet. Not on the Now page: it waits for nothing.
- The Structure page has one purpose (Rachel, 20 December): help her understand the project and see where she is in it. From top to bottom: the big stages with "You are here" and one sentence; then one line that names the next thing and links to Now (she found the page without it "no clear to do"); how to read the drawing, in three lines; the map, coloured by how far each part is (green ready, white works, dashed not there yet, purple being built now); and the Consultant's notes, one roomy row per number on the map: what the part is and why it matters on the left, what it has and does not have yet on the right, one per line. A click on a part lights its lines and its note. The small path at the top rests here, because the page shows it larger.
- One question, one answer (20 December). Three things that were said in two places are now said in one:
  - Where am I: one path, worked out in `plugin/scripts/scan.py` (`stages`) and only read by the page and the chat. A website: Plan, Build, Online, Ready for many people; a tool for herself: Plan, Build, Finished. The first stage that is not done is where she is; a site people can open is at Online until every part is ready, also when a file such as the plan is missing. It replaces the six steps (Plan, Skeleton, Rules, Look, Build, Go live); their questions are now asked under Build. If the project could not be read, or GitHub cannot say whether the site is open, no path is shown rather than a wrong one. What code cannot show (a backup that was tried, say) is asked on Now, under "Before many people use it".
  - What do I do next: every to-do is on Now. For a website that is online, the whole picture also lists what would make it ready for many people, the most important first: three, and the rest behind "more". "Start" names one thing, and the chat explains and waits for her yes. Structure names only the first open thing on Now, from the same list.
  - What is wrong with a pull request: on Git, said once, on its branch card; the drawing marks the branch. Every open pull request is shown, also beyond six. "Checks" keeps only what is about the whole project, such as hand-typed colours.
- Proof on the merge card (Rachel, 20 December), so she judges a change by looking, not by reading code: a before and an after picture, what was tried and what was not checked. A chat takes them with `plugin/scripts/proof.py` (kept in `panel/shots/proof/`, not saved to GitHub). The card says when the pictures show an older version, when there are none, and why one is missing; a login page is never shown as proof. The script refuses when it cannot tell which version the picture would show. The two texts are the chat's own words, not checked by anyone, and the pictures block nothing: merging stays her decision. The card also links to the preview, at the page the pictures show, and without pictures it says that the Checker only reads the code (20 December): "safe" there never meant that somebody had opened the page, and the card said a preview was ready without a way to open it. No link while checks run or have failed, because the preview may still be the version before.
- The Tests page says what nobody tried (Rachel, 20 December), under the test users, with the same words as the merge card: "Not checked". A test user that could not open the site says "could not test" and is not counted; before, it looked like one that found 0 problems. When a finished report leaves it out, the page says so and the chat is asked for it. The lines are the chat's own words, not checked by anyone.
- A name on the page is the same name as on GitHub and says what is done to what, so it is clear without the chat (Rachel, 20 December, about "The cleanup" and "A solid base"). The chat is told so; the computer cannot judge it.
- The whole picture is one list without group titles: a circle in front of each row says how far it is, with the same signs as the stages at the top (empty, half, amber for her, ticked, dashed for an idea), and its end says who is on it. One thin line between rows, no boxes. A big goal is one row that opens to its parts. Rachel could not tell what the grey titles meant. It lists (20 December): what is being done and by whom, the big goals, what waits for her, changes that are built but not merged, then tasks nobody has started, then, for a website with no public address, the suggestion to put it on Vercel (the chat asks first), and for one that is online, what would make it better. All of it is worked out from the scan.
- The message that opens Vibe Team cannot use the helpers yet: the app shows them to the chat from the next message on (seen live, 20 December). The chat is told, and says so. Registering them in every chat would avoid it, but then a chat would no longer start with the command alone.
- Any kind of project, not only websites (Rachel, 20 December). Her rule: what the pages and buttons do is the same for every project; only Structure and the Consultant differ, by what the project is for.
  - `plugin/scripts/kinds.py` names the kind from a sign that belongs to it, without a model: a game (Pygame, Phaser, Godot, Unity and others), a phone app (Expo, Flutter, Android, Xcode for iPhone), a browser extension, a Claude Code plugin, a tool, a library, a website. Without a sign the page says "Cannot tell what kind of project this is" and draws a general map. An `index.html` deep in a folder no longer makes a project a website.
  - The map keeps one shape with the words of the kind: a game has Controls, Game rules, Art and sound, Saved progress, Sharing. Safety, Watching and "Full structure" are a website's only.
  - Stages: a game, a phone app and a library are made for others, so theirs are Plan, Build, Shared, Ready for many people. A tool, an extension or a plugin ends at Finished, until a version of it is released: a version number on GitHub (`v1.2`) or a GitHub release, never another tag, which may be a private marker. Whether an app is in a store is read from a store link in its README; without one the page says it cannot tell. The "no plan yet, so no code" stop holds for these too, not only for websites.
  - The same list of to-dos on Now, for a project that is not a website: write down how to start it, tests, a version others can get. A folder of writing gets no such list. Vercel is suggested for websites only. Websites read and look exactly as before: compared on 12 of hers.
- How a big goal ends (Rachel, 20 December): not a card or a flow, only advice from the consultant in the chat, one suggestion at a time. "Prove it" before it goes live: she tries it herself and gives the record. "Learn from it" once it is live, or merged and in use when it does not go online: from that record, on her yes, it shows under "What you learned" on Review (`panel/lessons.json`, not saved to GitHub). This is an instruction, not a lock, so a chat may forget it. Steps: `plugin/guides/finish.md`.
- One entrance (Rachel, 20 December). The vibe-coach and vibe-project skills overlapped with Vibe Team and disagreed with it: other stages, and every feature in a new chat. What was valuable is now in guides a chat reads only when it comes up: `idea.md` (talk an idea through, the look, drawings), `setup.md` (a new project, a teammate, a hackathon domain), `skeleton.md` (folders), and `library/course-path.md` (her course notes, which the Consultant reads). Left out because the page does it: status, what next, what can run together, prompts to paste. The two skills are still there until one real new project has been set up this way; then they can go, with the mentions of them in other skills and in her global rules.

## Tests (20 December)

- On every push GitHub runs `claude plugin test plugin` (how a chat behaves) and `python3 -m unittest discover tests` (the project reader, the server, the page in a real browser). Both use a made-up project and touch nothing real.
- `python3 tests/behaviour.py --compare` asks the real consultant, Coordinator and Checker, and plain Claude beside them. It uses her Claude plan (about $2.20 for a full run with two tries each), so it is run by hand, after a change to their instructions.
