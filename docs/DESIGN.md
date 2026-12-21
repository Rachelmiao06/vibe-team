# Tiny PM: the look

Reference picked by Rachel on 2026-12-19: attio.com. Used for layout and mood only; none of its code, logo, illustrations or paid fonts are copied. Where this file and the page differ, the page is right.

## The look in one line
White, flat, quiet. Near-black text, hairline grey borders, almost no shadow, small medium-weight type, one dark button. Colour appears only as small status marks.

## Colours, shapes, shadows and spacing

They are in one place: the `:root` block of `panel/index.html`, named by job. The sizes are not repeated here, because the copies that were here had gone out of date.

## Type

One font, Inter (free, from Google Fonts). The text size is set on `body` in `panel/index.html`; headings and small text are set just below it.

## Patterns worth borrowing from the reference
- A dotted-grid canvas with small white node cards joined by thin lines (its workflow view). This is the closest match to "work flowing" and to the circle view.
- A right-hand panel with a short history list: status icon, name, time.
- Small tiles: one number, one label, a tinted background only when it means something (green done, red failed).
- Pill buttons with an icon and a 14px label; one dark primary button per screen.
- A left sidebar of plain text items, 14px, with the selected row tinted.

## How it is drawn
- The icons are `<symbol>`s in `panel/index.html`; the branch drawing and the map are made in `panel/app.js`. No drawing library.
- One light theme, no dark one.
- Motion is short and eases out: the mark in the navigation glides, rows slide open, parts rise once as they come into view. After a click, the old content turns into the new one, and the blocks below slide to their place: nothing disappears before its replacement is there. All of it stops when the computer asks for less motion.
- Small grey words use `--ink-soft`, which stays readable on the canvas; `--ink-faint` is for marks only, not words.
- The token values are Rachel's: a new part uses the ones that exist, and a value changes only when she asks (20 December).

## References Rachel added on 2026-12-19 (these override Attio where they differ)
- `reference/status-card.png`: soft white cards with a pale bezel; a header pill "project • main is going live…"; a checklist of plain sentences, each with a dashed circle and a check.
- `reference/branch-merging.png`, `reference/branch-pushing.png`: how branches are drawn. Main is a thick grey horizontal line; a branch leaves it in a soft S-curve, runs parallel above it, and curves back down when merged. Round dots mark points; a time sits under the point; a white pill names what is happening.
- She does not want the Squadra look.
