import type { Firestore, QuerySnapshot } from '@google-cloud/firestore';

// namelist/{entryId}, a Firestore auto-ID (spec, Proposed data model). claimedBy is the claiming player's ID: a Telegram user's, or web-<entryId>.
export type Entry = {
  name: string;
  nameKey: string;
  claimedBy: string | null;
  photoAt: number | null;
  photoFileId: string | null;
  claimFlags: ClaimFlag[];
  portalKey?: string | null; // the secret in the entry's personal link; missing means none
};
// A refused claim of an already claimed entry, shown on its row until a GM dismisses it.
export type ClaimFlag = { at: number; telegramName: string; username: string | null };

export type NameCheck = { result: 'empty' } | { result: 'tooLong' } | { result: 'taken'; holder: string } | { result: 'accepted'; name: string; nameKey: string };
export type Skipped = { row: number; name: string; reason: string };
export type ImportPlan = { refusal: string } | { added: string[]; skipped: Skipped[] };

export type Namelist = {
  importCsv(text: string): Promise<ImportPlan>;
  add(typed: string): Promise<NameCheck>;
  // 'unknown' when no entry has that id.
  editName(entryId: string, typed: string): Promise<NameCheck | { result: 'unknown' }>;
  // Removes the flag made at `at`; false when no entry has that id.
  dismissFlag(entryId: string, at: number): Promise<boolean>;
  // The entry's portalKey: newKey, stored, if it has none. 'held' when a Telegram account holds the entry.
  portalKey(entryId: string, newKey: string): Promise<{ result: 'unknown' } | { result: 'held' } | { result: 'key'; key: string }>;
};

export const MAX_NAME = 60;
export const MAX_ROWS = 400; // Firestore allows 500 writes in one transaction; camp is about 50

// NFC: an accent typed composed or decomposed is one name. Keys stored before this rule may be decomposed: compose them before comparing.
export const nameKey = (name: string) => name.replace(/\s/g, '').toLowerCase().normalize('NFC');
export const newEntry = (name: string): Entry => ({ name, nameKey: nameKey(name), claimedBy: null, photoAt: null, photoFileId: null, claimFlags: [] });

export const portalPlayerId = (entryId: string) => `web-${entryId}`;
export const heldOnTelegram = (entryId: string, entry: Pick<Entry, 'claimedBy'>) => !!entry.claimedBy && entry.claimedBy !== portalPlayerId(entryId);

// The name rule for Import, Add entry and Edit name: trimmed, not empty, at most 60 characters, no other entry's nameKey.
// ownId: the entry being edited, which may keep its own name in a new case or spacing.
export function checkEntryName(typed: string, entries: Record<string, Pick<Entry, 'name' | 'nameKey'>>, ownId?: string): NameCheck {
  const name = typed.trim();
  if (!name) return { result: 'empty' };
  if ([...name].length > MAX_NAME) return { result: 'tooLong' };
  const key = nameKey(name);
  const holder = Object.entries(entries).find(([id, e]) => id !== ownId && e.nameKey.normalize('NFC') === key)?.[1];
  return holder ? { result: 'taken', holder: holder.name } : { result: 'accepted', name, nameKey: key };
}

// RFC 4180 records: quoted fields may hold commas, line breaks and doubled quotes; CRLF or LF; a leading BOM is dropped.
// Undefined: a quote was never closed, which would swallow every later row into one field.
export function parseCsv(text: string): string[][] | undefined {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
    } else field += c;
  }
  if (quoted) return undefined;
  if (field || row.length) rows.push([...row, field]); // no final line break
  return rows;
}

// Which rows of a CSV import add an entry; the rest are skipped with their row number (the header is row 1) and reason.
export function planImport(text: string, entries: Record<string, Pick<Entry, 'name' | 'nameKey'>>): ImportPlan {
  // Excel's plain "CSV (Comma delimited)" is not UTF-8: its accented names arrive garbled, and there is no delete control.
  if (text.includes('\uFFFD')) return { refusal: 'The file is not UTF-8. Save it as "CSV UTF-8" and import again. Nothing was imported.' };
  const parsed = parseCsv(text);
  if (!parsed) return { refusal: 'The file has a quote that is never closed. Nothing was imported.' };
  const [header = [], ...rows] = parsed;
  const column = header.findIndex((h) => h.trim().toLowerCase() === 'name');
  if (column < 0) return { refusal: 'The file has no name column. Nothing was imported.' };
  const added: string[] = [];
  const skipped: Skipped[] = [];
  const earlier = new Map<string, number>(); // nameKey -> the row that added it
  rows.forEach((cells, i) => {
    const row = i + 2;
    const name = (cells[column] ?? '').trim();
    const check = checkEntryName(name, entries);
    if (check.result === 'empty') skipped.push({ row, name, reason: 'empty' });
    else if (check.result === 'tooLong') skipped.push({ row, name, reason: `over ${MAX_NAME} characters` });
    else if (check.result === 'taken') skipped.push({ row, name, reason: `already on the Namelist as ${check.holder}` });
    else if (earlier.has(check.nameKey)) skipped.push({ row, name, reason: `same name as row ${earlier.get(check.nameKey)}` });
    else {
      earlier.set(check.nameKey, row);
      added.push(check.name);
    }
  });
  // Counted after planning, so an export's trailing blank rows do not count.
  if (added.length > MAX_ROWS) return { refusal: `The file adds ${added.length} names; import at most ${MAX_ROWS} at a time. Nothing was imported.` };
  return { added, skipped };
}

// A name for searching: accents, case and letter-like apostrophes (ʻ ʼ) and the emoji variation mark dropped, any other punctuation or symbol as "-", runs of spaces as one.
// shortcut: letters with a stroke or of their own (ø, đ, ł) stay as they are, map them if the Namelist ever has them.
const fold = (text: string) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f\u02bb\u02bc\ufe0f]/g, '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, '-').replace(/\s+/g, ' ');

// The typed text as a pattern for a folded name: a typed space needs a space or punctuation there, typed punctuation may be
// missing, and punctuation inside the name's words is skipped ("obrien" finds "o-brien"). Only letters and digits reach the RegExp.
const pattern = (typed: string) =>
  fold(typed)
    .replace(/^[- ]+|[- ]+$/g, '')
    .replace(/[- ]+|.(?=[^- ])/gu, (part) => (part.includes(' ') ? '[- ]+' : part.startsWith('-') ? '[- ]*' : `${part}-*`));

// The admin panel's name searches: any part of the name.
export const nameHas = (name: string, typed: string) => new RegExp(pattern(typed), 'u').test(fold(name));

// The bot's name search (spec, Join flow, Name search): an entry matches when the typed text starts at the start of any of
// its words. Under 3 letters (2 in a script without upper and lower case, such as Chinese) only an entry's whole name
// matches, and any other text gets tooMany, so a stray letter flags nothing. claimed: the claimed entries whose whole name
// was typed (an entry spelled exactly as typed, claimed or not, is then the only answer), or the claimed matches when no unclaimed one matches.
export const MIN_SEARCH = 3;
export const MAX_CHOICES = 8;
export type SearchAnswer =
  | { result: 'one'; id: string }
  | { result: 'several'; ids: string[] }
  | { result: 'tooMany' }
  | { result: 'claimed'; ids: string[] }
  | { result: 'none' };

export function searchNamelist(typed: string, entries: Record<string, Pick<Entry, 'name' | 'claimedBy'>>): SearchAnswer {
  const q = pattern(typed);
  const whole = new RegExp(`^[- ]*${q}[- ]*$`, 'u');
  const start = new RegExp(`(^|[- ])${q}`, 'u');
  const letters = (kind: RegExp) => typed.normalize('NFKC').match(kind)?.length ?? 0;
  const short = letters(/[\p{L}\p{N}]/gu) < MIN_SEARCH && letters(/\p{Lo}/gu) < 2;
  const matches = Object.entries(entries)
    .filter(([, e]) => (short ? whole : start).test(fold(e.name)))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name));
  if (short && !matches.length) return { result: 'tooMany' };
  const wholes = matches.filter(([, e]) => whole.test(fold(e.name)));
  const taken = wholes.filter(([, e]) => e.claimedBy).map(([id]) => id);
  if (taken.length) {
    const exact = wholes.find(([, e]) => nameKey(e.name) === nameKey(typed));
    if (exact && !exact[1].claimedBy) return { result: 'one', id: exact[0] };
    return { result: 'claimed', ids: exact ? [exact[0]] : taken };
  }
  const open = matches.filter(([, e]) => !e.claimedBy).map(([id]) => id);
  if (open.length === 1) return { result: 'one', id: open[0] };
  if (open.length > MAX_CHOICES) return { result: 'tooMany' };
  if (open.length) return { result: 'several', ids: open };
  // A common surname late on must not flag half the Namelist: past MAX_CHOICES claimed matches, nothing is flagged.
  return matches.length ? { result: 'claimed', ids: matches.length > MAX_CHOICES ? [] : matches.map(([id]) => id) } : { result: 'none' };
}

const byId = (s: QuerySnapshot) => Object.fromEntries(s.docs.map((d) => [d.id, d.data() as Entry]));

// Each control is one transaction that reads every entry its name rule needs, so two GMs at once cannot add the same name twice.
export function namelistStore(db: Firestore): Namelist {
  const namelist = db.collection('namelist');
  return {
    importCsv: (text) =>
      db.runTransaction(async (t) => {
        const plan = planImport(text, byId(await t.get(namelist)));
        if ('added' in plan) for (const name of plan.added) t.create(namelist.doc(), newEntry(name));
        return plan;
      }),

    add: (typed) =>
      db.runTransaction(async (t) => {
        const check = checkEntryName(typed, byId(await t.get(namelist)));
        if (check.result === 'accepted') t.create(namelist.doc(), newEntry(check.name));
        return check;
      }),

    editName: (entryId, typed) =>
      db.runTransaction(async (t) => {
        const ref = namelist.doc(entryId);
        const entry = await t.get(ref);
        const holders = await t.get(namelist);
        if (!entry.exists) return { result: 'unknown' as const };
        const check = checkEntryName(typed, byId(holders), entryId);
        if (check.result !== 'accepted') return check;
        t.update(ref, { name: check.name, nameKey: check.nameKey });
        // The claiming player's copy of the name, so a command's transaction never reads the Namelist.
        const claimedBy = (entry.data() as Entry).claimedBy;
        if (claimedBy) t.update(db.doc(`players/${claimedBy}`), { name: check.name });
        return check;
      }),

    dismissFlag: (entryId, at) =>
      db.runTransaction(async (t) => {
        const ref = namelist.doc(entryId);
        const entry = (await t.get(ref)).data() as Entry | undefined;
        if (!entry) return false;
        t.update(ref, { claimFlags: entry.claimFlags.filter((f) => f.at !== at) });
        return true;
      }),

    portalKey: (entryId, newKey) =>
      db.runTransaction(async (t) => {
        const ref = namelist.doc(entryId);
        const entry = (await t.get(ref)).data() as Entry | undefined;
        if (!entry) return { result: 'unknown' as const };
        if (heldOnTelegram(entryId, entry)) return { result: 'held' as const };
        if (!entry.portalKey) t.update(ref, { portalKey: newKey });
        return { result: 'key' as const, key: entry.portalKey || newKey };
      }),
  };
}
