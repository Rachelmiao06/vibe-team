# Vibe Team panel: every function, section by section

This can be handed to another tool to draw. It says what is on the page, what each part is for, and the exact words. The drawn version is `mockup/index.html`; Rachel's reference pictures are in `docs/reference/`. All product text is in English.

## What it is
A web page that sits beside Rachel's Claude chat while she vibe-codes. She is not an engineer; the page shows her where one project stands. It is read-only: a button never does the thing, it only puts a sentence in her message box, and nothing happens until she presses send.

It uses the width of the window. On a wide window: a strip across the top, the Coordinator on the left, everything else on the right. In a narrow window the same five sections stack in this order.

## 1 · Top strip: what is live, and which step of the plan
- A long white pill: a green dot, grey text "personal-site • main", black text "is live · Dec 17".
- A row of five steps, each a dashed circle with a label: Idea, Look, Skeleton (green, checked, done); Pages (accent, a dot inside, she is here); Launch (grey, empty, not yet).
- One small grey line: "Step 4 of 5 · 3 of the 5 planned pages are done". Marked "sample".
- Answers: which version is live? Where am I in the plan?

## 2 · Coordinator messages (the main area, the largest)
The Coordinator is the only helper that talks to her. Two kinds of message:

**Report**: a small white bubble under a small grey line "Coordinator · just now".
- Sample: "The Projects page is done. The Checker read it and it passed. The preview is ready to look at."

**Needs your decision**: a white floating card under a small grey line "Coordinator · needs your decision". Inside, top to bottom:
1. The question (larger black text)
2. One line of context (grey)
3. A hairline, then the consultant's advice: an accent dashed circle, the verdict in medium weight, the reason in grey
4. Choice buttons: the advised one is black with white text, the others white; "Explain" is a quiet grey text button on the right
5. After a click the button turns to a green outline and one small line appears: "Put in your message box. Nothing happens until you press send."

Sample card one:
- Question: "Show projects as cards or as a list?"
- Context: "Builder A can do either. Cards need 3 cover images."
- Consultant: "Use cards. Your references are all cards, and with only 3 projects on the home page a list would look empty."
- Buttons: Cards (main), List, Explain

Sample card two:
- Question: "Is #27 ready to merge?"
- Context: "It conflicts with what is live and has to be updated first. I will ask you to look at the preview after that."
- Consultant: "Update it first. #27 and #26 both changed DECISIONS.md. Merge #27 first, then let #26 catch up."
- Buttons: Update #27 first (main), Leave it for now

Last, a small "typing" bubble: three grey dots breathing slowly.

Answers: what just got done? What do I have to decide?

## 3 · Advice and reminders
Things the consultant and the Checker want her to notice. No box; one note per row, separated by space. Each note: a dashed circle in the speaker's colour, a small line "who · advice / heads-up", one sentence.
- Consultant · advice: "Time to set up design tokens: 14 colours are typed in by hand already."
- Checker · heads-up: "2 colours on the About page skip the tokens. Builder A is fixing them."
- Consultant · advice: "You already took apart a scrolling timeline last time. It used GSAP; reuse it."

Rule: a note fades in once and stays. It does not fly in and does not disappear on its own.

## 4 · Working now
Who is doing what right now. No box; one helper per row: a colour dot, the name, one grey line of what it is doing. Each helper keeps one colour.
- Builder A (blue): "Building the About page timeline" / "Editing features/about/Timeline.tsx" / "Checking the layout at phone width"
- Builder B (teal): "Looking for 3 ambient sounds" / "Comparing two free sound libraries" / "Saving the picks to public/assets/sound"
- Checker (amber): "Reading the Projects page changes" / "Going through the done-means list" / "Looking for hand-typed colours"

The line changes to the next one about every nine seconds, by fading out and in.

Under the Checker, a row of check results, each with a small dashed circle: lint (green check), build (green check), 2 hand-typed colours (red cross), phone screenshot (amber empty circle, still running).

## 5 · GitHub · Vercel (real data from personal-site)
A branch graph, drawn like the reference pictures:
- One grey horizontal line is main; its left end fades out.
- Each branch leaves main in a soft S-curve, then runs parallel to it to the right and ends in a round dot.
- A merged branch is a small arch: it leaves main and curves back.
- The right end of main is the live point: a soft pale halo, a green core, the date "Dec 17" under it, and below that a white floating pill with a small pointer: "● #47 headline-trim is live".

What is in the graph, top to bottom:
| Name | State | Drawn as |
|---|---|---|
| letter-to-everyone | local only | grey line, grey dot |
| pm-ai-generalist-resear… | local only | grey line, grey dot |
| structural-change-mento… | local only | grey line, grey dot |
| #2 Explore F (Bluep… | draft | pale accent line, hollow dot |
| #26 Add Databuddy an… | conflict | accent line, red dot, red label |
| #27 Tabs at the top,… | conflict | accent line, red dot, red label |
| #44, #45, #46, #47 | merged | four pale accent arches on main |

Three rows under the graph:
- Live: #47 headline-trim · Dec 17 → Open site
- Preview: #27 and #26 each have one → See previews
- Laptop: main is 312 steps behind GitHub → Update

Answers: which version is live? What is waiting for me? What exists only on my laptop?

## The look (floating: a clean background, a few things lifted off it)
Rachel's words: "比较 premium", the background "很干净", "有一种悬浮的感觉". References: her three pictures in `docs/reference/` (these win), the Visual Explorer animated git graph, attio.com.
- One very pale grey background (#F7F7F8). Most content sits straight on it, unboxed.
- Only what needs her is white and floats: the top pill, report bubbles, decision cards, buttons, the pill in the branch graph. No borders; a very soft shadow lifts them. Decision card radius 24px.
- Advice, Working now, the graph and its three rows have no box; space separates them. Very few hairlines (#E9E9EC).
- Type: Inter, 15px, regular weight, slightly tight tracking. Question 18px. Small text 13px grey. Generous space.
- One accent colour: indigo (#6563D6). Green (#3F9A52) only for done and live. Red (#C8473D) only for conflicts and failures. One colour per helper, used only on small dots and circles: consultant indigo, Checker amber (#B7791F), Builder A blue (#3A7BD5), Builder B teal (#2E9C8C).
- Every mark is a dashed circle: check, dot inside, empty, cross.
- The live point has a soft pale halo around it.
- Sample content is marked "sample"; the branch section is marked "real data".

## Motion (calm)
- Things appear by fading in slowly (about 0.9s). No sliding, bouncing or flying.
- Branch lines draw once when the page opens (about 1.6s), then stay still.
- The only things that keep moving are small and slow, a 3.6s fade down and back: the green live dot, the helper dots, the three typing dots.
- When the system asks for reduced motion, nothing moves.
