# Fix: names the search misses

Type: task
Status: resolved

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

- [x] A test for every example above, and that today's passing cases still pass.
- [x] CHANGELOG line under Unreleased.
- [x] `npm run build` and the repo's tests pass.

## Comments

- 2026-12-29, built:
  - `src/store/namelist.ts`: `searchNamelist` turns the typed text into a pattern over the folded name (`fold`, `pattern`). Spaces stay significant, so "Li An" is not offered Lian; punctuation is optional on both sides. Under 3 letters or digits (2 in a script without upper and lower case) only a whole name matches. The count no longer includes spaces and punctuation, so "s/o" or "J T" gets Too many matches.
  - A claimed whole name is Already claimed and flags only that entry. When one is claimed, an entry spelled exactly as typed (`nameKey`) wins: Is this you? if unclaimed, Already claimed for it alone if claimed. So Jose can join by name when José is claimed. When none is claimed, every match is offered as before: "John Lim" offers John Lim and John Lim B.
  - `nameHas` is the admin panel's comparison, used by the registration desk, the HQ desk and "Who pulled them?" in `web/admin.tsx`. The file imports Firestore as types only, so none of it reaches the page.
  - `nameKey` composes accents (NFC); stored keys are composed when compared. Add entry and Edit name read the whole Namelist, as Import does, because a query on `nameKey` would miss a key stored decomposed. No migration.
  - Not covered: letters that are not an accent on a plain one (ø, đ, ł) must be typed as written.
  - Tests in `src/store/namelist.test.ts`. The admin page's searches were built and type-checked, not tried in a browser.
