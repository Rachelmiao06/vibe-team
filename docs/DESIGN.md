# Vibe Team tracker: look and design tokens (draft)

Reference picked by Rachel on 2026-12-19: attio.com. Used for layout and mood only; none of its code, logo, illustrations or paid fonts are copied. Values below were read from the live page's styles and rounded. This is a draft until she says yes; when the project is scaffolded these become the theme variables in `globals.css`.

## The look in one line
White, flat, quiet. Near-black text, hairline grey borders, almost no shadow, small medium-weight type, one dark button. Colour appears only as small status marks.

## Colour tokens (named by job)

| Token | Value | Used for |
|---|---|---|
| `--background` | `#FFFFFF` | Page |
| `--surface-subtle` | `#FAFAFB` | Sidebar, table header, canvas behind cards |
| `--surface-muted` | `#F3F4F6` | Hover, selected row, chips |
| `--foreground` | `#1C1D1F` | Headings and main text |
| `--text-secondary` | `#505967` | Body text, labels |
| `--text-tertiary` | `#717A88` | Hints, timestamps |
| `--text-faint` | `#8F99A8` | Placeholders, disabled |
| `--border` | `#E6E7EA` | Card and divider lines (1px) |
| `--border-soft` | `rgba(0,0,0,0.06)` | Lines on tinted surfaces |
| `--primary` | `#23252A` | Main button |
| `--primary-foreground` | `#FFFFFF` | Text on the main button |
| `--status-progress` | `#266DF0` | In progress, links, focus ring |
| `--status-done` | `#00D17E` | Done, live |
| `--status-done-soft` | `#E0FCED` | Background of a done chip |
| `--status-needs-you` | `#9B69FF` | Waiting on Rachel |
| `--status-blocked` | `#FF5B59` | Conflict, failed check |

## Type

| Token | Value |
|---|---|
| `--font-sans` | Inter |
| `--font-display` | Inter Display (headings only) |
| `--font-mono` | JetBrains Mono (prompts, file names) |
| Base | 14px / 20px, weight 500, letter-spacing -0.01em |
| Small | 12px / 16px, weight 500 |
| Body large | 16px / 22px |
| Heading 3 | 24px / 28px, weight 500 |
| Heading 2 | 40px / 44px, weight 500, -0.01em |
| Heading 1 | 64px / 61px, weight 600, -0.02em |

All three fonts are free (Google Fonts). The reference also uses a paid serif (Tiempos) for quotes; left out.

## Shape and depth

| Token | Value | Used for |
|---|---|---|
| `--radius-sm` | 6px | Chips, small buttons |
| `--radius` | 8px | Buttons, inputs |
| `--radius-md` | 10px | Menus |
| `--radius-lg` | 12px | Cards, panels |
| `--radius-full` | 9999px | Pills, dots, avatars |
| `--shadow-card` | `0 1px 3px rgba(0,0,0,0.04), 0 0 2px rgba(28,40,64,0.18)` | Cards |
| `--shadow-raised` | `0 4px 12px -1px rgba(0,22,62,0.04), 0 1px 3px -1px rgba(0,22,62,0.18)` | Menus, the open task panel |

## Patterns worth borrowing from the reference
- A dotted-grid canvas with small white node cards joined by thin lines (its workflow view). This is the closest match to "work flowing" and to the circle view.
- A right-hand panel with a short history list: status icon, name, time.
- Small tiles: one number, one label, a tinted background only when it means something (green done, red failed).
- Pill buttons with an icon and a 14px label; one dark primary button per screen.
- A left sidebar of plain text items, 14px, with the selected row tinted.

## Not decided yet
- Icons (suggest Lucide, as in her course notes).
- Dark theme (suggest none for now).
- How the circle view is drawn (suggest React Flow; see the pre-build list).

## References Rachel added on 2026-12-19 (these override Attio where they differ)
- `reference/status-card.png`: soft white cards with a pale bezel; a header pill "project • main is going live…"; a checklist of plain sentences, each with a dashed circle and a check.
- `reference/branch-merging.png`, `reference/branch-pushing.png`: how branches are drawn. Main is a thick grey horizontal line; a branch leaves it in a soft S-curve, runs parallel above it, and curves back down when merged. Round dots mark points; a time sits under the point; a white pill names what is happening.
- She does not want the Squadra look.
