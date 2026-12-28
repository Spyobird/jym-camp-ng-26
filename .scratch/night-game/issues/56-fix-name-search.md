# Fix: names the search misses

Type: task
Status: open

## Goal

A camper who types their own name the way they say it finds themselves, and never gets offered someone else's entry because their own is taken. From the 2026-12-29 review; reproduce each case as a failing test before fixing it.

## Scope

1. **Search** (`searchNamelist`, `src/store/namelist.ts`): compare names with accents, case and punctuation ignored, curly and straight apostrophes alike. An entry matches when the typed text starts at the start of any of its words and runs on from there. So "Wei Ming" finds Tan Wei Ming, "Tan Wei Ming" finds "Tan, Wei Ming", "Jose" finds José, "O’Brien" finds O'Brien, "Beth" finds "Elizabeth (Beth)".
2. **Short names**: the 3-character minimum does not apply to text in scripts that do not use letters like ours, such as 李明, which finds "李明 Li Ming". One Chinese character alone still gets Too many matches unless it is a whole name.
3. **A taken name** (`searchNamelist`): when the typed text is the whole name of a claimed entry, answer Already claimed and flag it, whatever unclaimed entries also match. So John Lim, whose entry is taken, is sent to HQ and not offered John Lim B.
4. **Desk search** (`web/admin.tsx`): the same comparison, any part of the name, spaces at the ends ignored, so a GM finds José by typing "jose" and does not add him twice.
5. **Import and Add entry**: the same name written with composed or decomposed accents is one name. Names that differ by accent stay different. Existing entries' stored `nameKey` must stay valid: no migration.

Everything else about the search stays: up to 8 choices, no flags past 8 claimed matches, stray letters flag nobody. Update the spec's Name search rule and its Open question.

## Not in scope

- Spelling mistakes, nicknames not in the entry, name order other than as written.
- Whether "Is this you?" shows a photo: that is in [decisions-needed.md](../decisions-needed.md).

## Acceptance

- [ ] A test for every example above, and that today's passing cases still pass.
- [ ] CHANGELOG line under Unreleased.
- [ ] `npm run build` and the repo's tests pass.
