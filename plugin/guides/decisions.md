# The decision log

`docs/DECISIONS.md` in the project holds what was decided and why. The Memory page shows its entries as they stand in main, and every chat gets the active ones when Vibe Team opens. Wording follows writing.md beside this file.

## One entry

```
- 2026-12-20 · Send reports through Boston 311
  - Decision: The report button opens the matching Boston 311 form with the description filled in (`ReportButton.tsx`).
  - Why: Reports reach the department that handles them.
  - Not: Our own reporting form (more control, more maintenance)
  - Not: A link to the 311 home page (simpler, more steps)
  - Scope: Reporting
  - Source: pull request #27
```

- **Title**, after the date: what was chosen, as an action, in at most 8 words. No file names, parameters or versions. It is read alone, months later: "Restart onboarding on each new visit", not "The coach intro starts over".
- **Decision**: one sentence. Technical details belong here.
- **Why**: only the reason you were given. None: `Why: reason not given`. Never make one up.
- **Not**: one line for each alternative that was really considered, with its trade-off in brackets when it was named. None: leave the line out.
- **Scope**: the feature or component it applies to, one name. Use the name an earlier entry or the Structure page already has.
- **Source**: `pull request #27`, `task #12` or `conversation`.
- **Key: yes**: only when the owner says that this decision is key. It is never your own judgment.

Leave out a line you have no answer for. An older entry on one line (date · what · why · not: what was rejected) stays valid; do not rewrite it unasked.

## When a decision changes

Add a new entry and keep the old one as it is. The new one names it, by the old entry's date and first words:

```
  - Replaces: 2026-11-21 · Build our own reporting form
```

A decision that ended and was replaced by nothing gets one line under it: `  - Status: no longer applies`. An entry without either is active.

## Requests from the Memory page

Each button asks for one change. Show the entry as it would stand in the file, in the chat, and save it only on a yes. Then commit it like any other change to the project; it shows on the page once it is in main.

- **Suggest titles**: give a table with the original text, a short title and a scope for each entry. Save only the approved rows. The title goes after the date, and the whole old text after the date goes under it, unchanged: `  - Original: ...`. Never propose a missing reason.
- **Ask why**: ask for the reason in one question and record the answer. If there is no answer, change nothing.
- **Mark as key**: add or remove `Key: yes`.
