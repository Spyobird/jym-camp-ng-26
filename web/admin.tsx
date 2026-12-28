import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { hhmm, mmss } from './countdown.ts';
import { shrinkPhoto } from './photo.ts';
import { whistleReminder } from './whistle.ts';
import { nameHas } from '../src/store/namelist.ts';

// hitmen: the "Who pulled them?" choices, for a player who can be entered dead. deaths: this Round's, newest first.
// returned: a Deathmatch player marked Returned, waiting for the next Rotation. Each listed death carries its Change puller choices.
// kills and bonus: a player in this Round's Kill count and its Bonus Kills part.
type Hitmen = { id: string; name: string; rotation: number }[];
// A Roster row carries its Namelist entry's photo and the claiming account, side by side with the Namelist name; portal: true for a Portal player.
type State = {
  roster: { id: string; name: string; entryId?: string; photoAt?: number | null; telegramName?: string; username?: string | null; portal?: boolean; state?: string; hitmen?: Hitmen; returned?: boolean; kills?: number; bonus?: number }[];
  deaths: (DeathRow & { id: string; hitmen: Hitmen })[];
};
type DeathRow = { playerId: string; name: string; puller: string | null; source: string; recordedAt: number };

// The Round bar's Round, absent when there is no Round. Times are epoch milliseconds; nextRotationAt is null when the clock is stopped.
type Round = { mode: string; state: string; currentRotation: number; nextRotationAt: number | null; endsAt: number; pausedAt: number | null; zones?: ZoneRow[] };
// Battle Royale: warned and closed are the Rotation numbers of the warning and the closure, null if not yet.
type ZoneRow = { name: string; closesOnRotation: number; warned: number | null; closed: number | null };
type ResultLine = { playerId: string; name: string; kills: number; position: number };
type Zone = { name: string; closesOnRotation: number };
type StartBody = { mode: string; rotationMinutes: number; timeLimitMinutes?: number; topRingSize?: number; topRingSplitAt?: number; zones?: Zone[]; arenaTriggerCount?: number; arenaName?: string };
type PanelData = State & {
  round?: Round;
  controls: string[];
  lastSettings: {
    Deathmatch?: { timeLimitMinutes: number; rotationMinutes?: number; topRingSize?: number; topRingSplitAt?: number };
    'Battle Royale'?: { zones: Zone[]; arenaTriggerCount: number; arenaName: string; rotationMinutes?: number };
  };
  lastResult?: ResultLine[] | { winner: string | null }; // Battle Royale: the winner's name, null for no winner
  namelist: Entry[];
};
// account: the claiming Telegram account, null for not joined; portal: true when that is a Portal player. flags: refused claims of this entry, until a GM dismisses them.
type Account = { telegramName: string; username: string | null };
type Entry = { id: string; name: string; photoAt: number | null; account: Account | null; portal?: true; flags: (Account & { at: number })[] };
const accountText = (a: Account) => `${a.telegramName}${a.username ? ` @${a.username}` : ''}`;
type Skipped = { row: number; name: string; reason: string };

const POLL_MS = 3000;
const POLL_WAIT_MS = 8000; // a poll with no answer by then counts as failed
const ANSWER_MS = 15_000; // an action with no answer by then has its control offered again
const UPLOAD_MS = 60_000; // a photo on a weak signal

// AbortSignal.timeout, which is missing before iOS 16: without a limit, a request that never answers keeps its control disabled.
function timeout(ms: number) {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

// GM actions on /api/admin/. busy holds the paths still running: each disables its own control, so a repeat press sends nothing.
// error is the reason to show, '' on success. With no answer the action may have gone through all the same, so it says to check.
function useActions(refresh: () => void) {
  const [busy, setBusy] = useState<string[]>([]);
  async function send(path: string, body?: BodyInit, type = 'application/json', wait = ANSWER_MS) {
    setBusy((paths) => [...paths, path]);
    const res = await fetch(`/api/admin/${path}`, { method: 'POST', headers: { 'content-type': type }, body, signal: timeout(wait) }).catch(() => undefined);
    const answer = await res?.json().catch(() => undefined);
    setBusy((paths) => paths.filter((p) => p !== path));
    refresh(); // on a refusal too: the state has changed, or a 401 shows the sign-in again
    const error: string = !res || (res.ok && !answer) ? 'Connection lost. This may or may not have gone through: check before you try again.' : res.ok ? '' : (answer?.error ?? 'Something went wrong.');
    return { answer, error };
  }
  return { busy, send };
}

function Admin() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [error, setError] = useState('');
  const [state, setState] = useState<PanelData>();
  const [lost, setLost] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const newest = useRef(0); // when the newest answered poll was sent: an older one that ends later is ignored
  const [unsaved, setUnsaved] = useState<Entry[]>([]); // entries as they were when a photo save failed with their page no longer open
  const [hash, setHash] = useState(location.hash); // #desk, or #desk/<entryId>: the Registration desk page
  useEffect(() => {
    const follow = () => setHash(location.hash);
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);

  // Polls while signed in, and right after a GM action; a lapsed session drops back to the passcode form.
  async function load() {
    // no-store: Chrome queues requests for one URL behind a slow one, unless they skip its cache.
    const sent = performance.now(); // not Date.now(): a corrected laptop clock can go back
    const res = await fetch('/api/admin/state', { cache: 'no-store', signal: timeout(POLL_WAIT_MS) }).catch(() => undefined);
    const next: PanelData | undefined = res?.ok ? await res.json().catch(() => undefined) : undefined;
    if (sent < newest.current) return;
    if (res?.status === 401) return setSignedIn(false); // a 5xx blip must not ask for the passcode again
    setLost(!next);
    if (!next) return; // network blip: keep the last state, try again on the next poll
    newest.current = sent;
    setSignedIn(true);
    setState(next);
  }
  // After a GM action: the listener cache may not have the write yet, so load again a second later.
  function refresh() {
    load();
    setTimeout(load, 1000);
  }
  useEffect(() => {
    if (signedIn === false) return;
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [signedIn]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSigningIn(true);
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: new FormData(event.currentTarget).get('passcode') }),
      signal: timeout(ANSWER_MS),
    }).catch(() => undefined);
    setSigningIn(false);
    if (res?.ok) setSignedIn(true);
    else setError(!res ? 'No connection. Try again.' : res.status === 401 ? 'Wrong passcode. Try again.' : 'Something went wrong. Try again.');
  }

  const connection = lost && (
    <p className="lost connection" role="status">
      connection lost
    </p>
  );
  if (signedIn === undefined) return connection;

  if (!signedIn) {
    return (
      <form className="login" onSubmit={signIn}>
        <h1>Night Game HQ</h1>
        <label htmlFor="passcode">Passcode</label>
        <input id="passcode" name="passcode" type="password" autoFocus required />
        <button disabled={signingIn}>Enter</button>
        {error && <p role="alert">{error}</p>}
      </form>
    );
  }

  // A photo saved since, or one that did arrive, has a new photoAt and clears its line.
  const notSaved = state?.namelist.filter((e) => unsaved.some((u) => u.id === e.id && u.photoAt === e.photoAt));
  const alerts = (
    <>
      {connection}
      {notSaved?.map((e) => (
        <p key={e.id} className="notice unsaved" role="alert">
          The photo of {e.name} was not saved. <a href={`#desk/${e.id}`}>Take it again</a>
        </p>
      ))}
    </>
  );

  if (hash.startsWith('#desk'))
    return (
      <>
        {alerts}
        {state && <RegistrationDesk entries={state.namelist} entryId={hash.split('/')[1]} refresh={refresh} photoNotSaved={(e) => setUnsaved((all) => [...all, e])} />}
      </>
    );

  const reminder = whistleReminder(state?.roster.filter((p) => p.portal).length ?? 0); // the dead too: a Pause and a Broadcast go to the whole Roster

  return (
    <div className="panel">
      {alerts}
      <section className="area round-bar">
        <h2>Round bar</h2>
        {state && <RoundBar round={state.round} />}
        {state?.controls.includes('Pause') && (
          <div className="pause">
            <ConfirmControl label="Pause" path="pause" refresh={refresh} />
            {reminder && <p className="advice">{reminder}</p>}
          </div>
        )}
        {state?.controls.includes('Resume') && (
          <>
            <p className="advice">Enter the paper log at HQ before you resume.</p>
            <ConfirmControl label="Resume" path="resume" refresh={refresh} />
          </>
        )}
        {state?.controls.includes('End Round now') && (
          <ConfirmControl label="End Round now" question="End the Round now? Play stops and the Round goes to Wrap-up." path="end-round-now" refresh={refresh} />
        )}
        {state?.controls.includes('Confirm result') && (
          <ConfirmControl label="Confirm result" question="Confirm the result? It is fixed, announced and locked." path="confirm-result" refresh={refresh} />
        )}
      </section>
      <section className="area hq-desk">
        <h2>HQ desk</h2>
        {state && <HqDesk roster={state.roster} deaths={state.deaths} controls={state.controls} mode={state.round?.mode} refresh={refresh} />}
      </section>
      {state?.controls.includes('Start Round') && (
        <section className="area">
          <h2>Round setup</h2>
          <RoundSetup rosterCount={state.roster.length} last={state.lastSettings} refresh={refresh} />
        </section>
      )}
      {state?.round?.zones && (
        <section className="area">
          <h2>Zones</h2>
          <ol className="zones">
            {state.round.zones.map((z, i) => (
              <li key={i} className={z.closed !== null ? 'closed' : undefined}>
                {z.name}, closes on Rotation {z.closesOnRotation}
                {z.closed === null && z.warned !== null && <strong> (next to close: warning out)</strong>}
              </li>
            ))}
          </ol>
          {state.controls.includes('Close Zone early') && <ConfirmControl label="Close Zone early" path="close-zone-early" refresh={refresh} />}
          {state.controls.includes('Hold Zone') && <ConfirmControl label="Hold Zone" path="hold-zone" refresh={refresh} />}
          {state.controls.includes('Start Final arena') && (
            <ConfirmControl label="Start Final arena" question="Start the Final arena? The Safe period starts at the next Rotation." path="start-final-arena" refresh={refresh} />
          )}
          {state.controls.includes('Undo Start Final arena') && <ConfirmControl label="Undo Start Final arena" path="undo-start-final-arena" refresh={refresh} />}
        </section>
      )}
      <section className="area">
        <h2>Last result</h2>
        {state?.lastResult && <LastResult result={state.lastResult} />}
      </section>
      {state?.controls.includes('Broadcast') && (
        <section className="area">
          <h2>Broadcast</h2>
          <BroadcastArea rosterCount={state.roster.length} reminder={reminder} refresh={refresh} />
        </section>
      )}
      <section className="area">
        <h2>Namelist</h2>
        {state && <NamelistArea entries={state.namelist} refresh={refresh} />}
      </section>
    </div>
  );
}

// Every Namelist entry, the CSV import, Add entry, Edit name and Dismiss flag. All are offered in every Round state, with no confirm tap.
function NamelistArea({ entries, refresh }: { entries: Entry[]; refresh: () => void }) {
  const [notJoinedOnly, setNotJoinedOnly] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [editError, setEditError] = useState<{ id: string; error: string }>(); // the entry whose Edit name failed
  const [notice, setNotice] = useState('');
  const [skipped, setSkipped] = useState<Skipped[]>([]);
  const { busy, send } = useActions(refresh);
  const rows = entries.filter((e) => !notJoinedOnly || !e.account).sort((a, b) => a.name.localeCompare(b.name));

  // A Namelist action; a refusal is shown to the GM. The answer's body on success, undefined on a refusal.
  async function act(path: string, body: string, type?: string) {
    const { answer, error } = await send(path, body, type);
    if (!error) return answer;
    setNotice(error);
  }

  async function importCsv(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again
    if (!file) return;
    setSkipped([]);
    const answer = await act('namelist/import', await file.text(), 'text/csv');
    if (!answer) return;
    setNotice(`Imported ${file.name}: ${answer.added} added, ${answer.skipped.length} skipped.`);
    setSkipped(answer.skipped);
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name'));
    if (!(await act('namelist', JSON.stringify({ name })))) return;
    if (new FormData(form).get('name') === name) form.reset(); // not a name typed since
    setNotice(`Added ${name.trim()}.`);
  }

  async function editName(event: FormEvent<HTMLFormElement>, e: Entry) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name'));
    setEditError(undefined);
    const { error } = await send(`namelist/${e.id}/name`, JSON.stringify({ name }));
    if (error) {
      setEditError({ id: e.id, error });
      return setNotice(`${e.name}, Edit name: ${error}`); // for a form closed since
    }
    setEditing((open) => (open === e.id ? undefined : open));
    setNotice(`Renamed ${e.name} to ${name.trim()}.`);
  }

  return (
    <>
      <label>
        Import Namelist (CSV with a name column){' '}
        <input type="file" accept=".csv,text/csv" disabled={busy.includes('namelist/import')} onChange={(e) => importCsv(e.currentTarget)} />
      </label>
      <form className="rename" onSubmit={add}>
        <input name="name" aria-label="New entry's name" placeholder="Name of a late sign-up" required />
        <button disabled={busy.includes('namelist')}>Add entry</button>
      </form>
      {notice && <p className="notice" role="status">{notice}</p>}
      {skipped.length > 0 && (
        <ul className="skipped">
          {skipped.map((s) => (
            <li key={s.row}>
              Row {s.row}
              {s.name && ` (${s.name})`}: {s.reason}
            </li>
          ))}
        </ul>
      )}
      <a href="#desk">Open the Registration desk</a>
      <label>
        <input type="checkbox" checked={notJoinedOnly} onChange={(e) => setNotJoinedOnly(e.target.checked)} /> Not joined only
      </label>
      <p className="count">
        {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
      </p>
      {rows.length > 0 && (
        <table className="roster">
          <thead>
            <tr>
              <th>Photo</th>
              <th>Name</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>
                  <EntryPhoto entry={e} />
                </td>
                <td>
                  {editing === e.id && editError?.id === e.id && <p className="notice" role="alert">{editError.error}</p>}
                  {editing === e.id ? (
                    <form className="rename" onSubmit={(event) => editName(event, e)}>
                      <input name="name" aria-label={`New name for ${e.name}`} defaultValue={e.name} autoFocus required />
                      <button disabled={busy.includes(`namelist/${e.id}/name`)}>Save</button>
                      <button type="button" onClick={() => setEditing(undefined)}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    e.name
                  )}
                </td>
                <td>
                  {e.account ? accountText(e.account) : 'not joined'}
                  {e.flags.map((f) => (
                    <p key={f.at} className="notice" role="alert">
                      Refused claim: {accountText(f)}, {hhmm(f.at)}{' '}
                      <button type="button" disabled={busy.includes(`namelist/${e.id}/flags/dismiss`)} onClick={() => act(`namelist/${e.id}/flags/dismiss`, JSON.stringify({ at: f.at }))}>
                        Dismiss flag
                      </button>
                    </p>
                  ))}
                </td>
                <td className="actions">
                  <button type="button" onClick={() => { setEditing(e.id); setEditError(undefined); }}>
                    Edit name
                  </button>
                  <button type="button" onClick={() => (location.hash = `desk/${e.id}`)}>
                    Take photo
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

// The photo's time in the URL: a retake changes it, so the browser fetches the new photo and caches each one for good.
function EntryPhoto({ entry, large }: { entry: Pick<Entry, 'id' | 'name' | 'photoAt'>; large?: boolean }) {
  if (entry.photoAt === null) return <span className="no-photo">no photo</span>;
  return <img className={large ? 'photo large' : 'photo'} loading="lazy" src={`/api/admin/namelist/${entry.id}/photo?t=${entry.photoAt}`} alt={`Photo of ${entry.name}`} />;
}

// A QR code by its route. One that does not load says why, with a Retry.
function QrCode({ route, alt }: { route: string; alt: string }) {
  const [t, setT] = useState(Date.now); // a URL new on each showing and each Retry
  const [error, setError] = useState('');
  const url = `/api/admin/${route}?t=${t}`;

  // An image cannot say why it failed: ask the route again for its reason.
  async function failed() {
    setError('The QR code did not load.');
    const res = await fetch(url).catch(() => undefined);
    const reason = res && (await res.json().catch(() => ({}))).error;
    setError((shown) => shown && (!res ? 'The QR code did not load: no connection.' : (reason ?? shown))); // unless a Retry came first
  }

  if (!error) return <img className="join-qr" src={url} onError={failed} alt={alt} />;
  return (
    <>
      <p className="notice" role="alert">{error}</p>
      <button type="button" className="take" onClick={() => { setError(''); setT(Date.now()); }}>
        Retry
      </button>
    </>
  );
}

// The Registration desk, a phone page: find an entry (or add one), then take, check and save its photo. A retake replaces it.
// photoNotSaved: a save that failed after the GM left the entry's page.
function RegistrationDesk({ entries, entryId, refresh, photoNotSaved }: { entries: Entry[]; entryId?: string; refresh: () => void; photoNotSaved: (e: Entry) => void }) {
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [addNotice, setAddNotice] = useState(''); // Add entry's, on the search page only
  const [shrunk, setShrunk] = useState<Blob>(); // the picked picture, shrunk, until saved
  const [showJoinLink, setShowJoinLink] = useState(false);
  const [portalQr, setPortalQr] = useState(false); // the personal link's QR code is shown
  const { busy, send } = useActions(refresh);
  const preview = useMemo(() => shrunk && URL.createObjectURL(shrunk), [shrunk]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const entry = entries.find((e) => e.id === entryId);
  useEffect(() => {
    setShrunk(undefined);
    setNotice('');
    setShowJoinLink(entry?.photoAt === null); // an entry with no photo shows its join link straight away
  }, [entryId]);
  // A join, or an Ask again, puts the personal link away: Ask again has cancelled it.
  const joined = !!entry?.account;
  useEffect(() => setPortalQr(false), [entryId, joined]);
  const matches = entries.filter((e) => nameHas(e.name, search)).sort((a, b) => a.name.localeCompare(b.name));

  function showPortalQr() {
    setNotice('');
    setPortalQr(true);
  }

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // the same picture can be picked again
    if (!file) return;
    setNotice('');
    const opened = location.hash; // names the entry: a picture ready after the GM left it is dropped
    try {
      const photo = await shrinkPhoto(file);
      if (location.hash === opened) setShrunk(photo);
    } catch {
      if (location.hash === opened) setNotice('Could not read that picture. Try another.');
    }
  }

  async function save(e: Entry) {
    const opened = location.hash; // names the entry
    const { error } = await send(`namelist/${e.id}/photo`, shrunk!, 'image/jpeg', UPLOAD_MS);
    if (location.hash !== opened) return error ? photoNotSaved(e) : undefined;
    if (error) return setNotice(`Photo of ${e.name}: ${error}`);
    setShrunk((now) => (now === shrunk ? undefined : now)); // a newer picture stays, unsaved
    setNotice(`Photo of ${e.name} saved.`);
    setShowJoinLink(true);
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const typed = String(new FormData(form).get('name'));
    const name = typed.trim();
    setAddNotice('');
    const { error } = await send('namelist', JSON.stringify({ name }));
    if (error) return setAddNotice(`Add entry, ${name}: ${error}`);
    if (new FormData(form).get('name') === typed) form.reset(); // not a name typed since, nor a search
    setSearch((now) => (now === search ? name : now)); // the new entry shows below once the panel refreshes
    setAddNotice(`Added ${name}.`);
  }

  return (
    <div className="desk">
      <a href={entry ? '#desk' : '#'}>{entry ? 'Back to the search' : 'Back to the panel'}</a>
      <h2>Registration desk</h2>
      {entry ? (
        <section className="area">
          <h3>{entry.name}</h3>
          {!entry.account && <p className="count">not joined</p>}
          {preview ? <img className="photo large" src={preview} alt={`New photo of ${entry.name}`} /> : <EntryPhoto entry={entry} large />}
          <label className="take">
            {entry.photoAt === null ? 'Take photo' : 'Retake photo'}
            <input type="file" accept="image/*" onChange={(e) => pick(e.currentTarget)} />
          </label>
          {shrunk && (
            <button type="button" className="save" disabled={busy.includes(`namelist/${entry.id}/photo`)} onClick={() => save(entry)}>
              {busy.includes(`namelist/${entry.id}/photo`) ? 'Saving…' : 'Save photo'}
            </button>
          )}
          {notice && <p className="notice" role="status">{notice}</p>}
          {/* The join link, until the claim lands (the panel's polling); then, or for an entry already claimed, the holder. */}
          {entry.account && <p className="joined">{entry.portal ? 'Joined on the Portal' : `Joined as ${accountText(entry.account)}`}</p>}
          {portalQr ? (
            <>
              <QrCode key={`portal ${entry.id}`} route={`namelist/${entry.id}/portal-qr`} alt={`Portal link for ${entry.name}: scan with the phone camera`} />
              <button type="button" className="take" onClick={() => setPortalQr(false)}>
                {entry.portal ? 'Hide sign-in link' : 'Back to the Telegram link'}
              </button>
            </>
          ) : entry.portal ? (
            <button type="button" className="take" onClick={showPortalQr}>
              Show sign-in link
            </button>
          ) : entry.account ? null : showJoinLink ? (
            <>
              <QrCode key={`join ${entry.id}`} route={`namelist/${entry.id}/join-qr`} alt={`Join link for ${entry.name}: scan with the phone camera`} />
              <button type="button" className="take" onClick={showPortalQr}>
                No Telegram?
              </button>
            </>
          ) : (
            <button type="button" className="take" onClick={() => setShowJoinLink(true)}>
              Show join link
            </button>
          )}
        </section>
      ) : (
        <section className="area">
          <input className="search" type="search" placeholder="Search the Namelist" aria-label="Search the Namelist" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          <form className="rename" onSubmit={add}>
            <input name="name" aria-label="New entry's name" placeholder="Not on the Namelist? Their name" required />
            <button disabled={busy.includes('namelist')}>Add entry</button>
          </form>
          {addNotice && <p className="notice" role="status">{addNotice}</p>}
          <ul className="matches">
            {matches.map((e) => (
              <li key={e.id}>
                <a href={`#desk/${e.id}`}>
                  <EntryPhoto entry={e} />
                  <span>{e.name}</span>
                  <span className="count">{e.account ? 'joined' : 'not joined'}</span>
                </a>
              </li>
            ))}
          </ul>
          {!matches.length && <p className="empty">{entries.length ? 'No name matches.' : 'The Namelist is empty.'}</p>}
        </section>
      )}
    </div>
  );
}

type Player = State['roster'][number];

// How a death was recorded, e.g. "scanned by Ana L, 21:42".
const how = (d: DeathRow) =>
  `${d.source === 'scan' ? `scanned by ${d.puller}` : d.source === 'HQ' ? `entered at HQ, ${d.puller ? `pulled by ${d.puller}` : 'no Kill'}` : 'arena death'}, ${hhmm(d.recordedAt)}`;

function HqDesk({ roster, deaths, controls, mode, refresh }: State & { controls: string[]; mode?: string; refresh: () => void }) {
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState<string>();
  const [entering, setEntering] = useState<string>(); // the player whose death is being entered
  const [changing, setChanging] = useState<string>(); // the death whose puller is being changed
  const [notice, setNotice] = useState('');
  const { busy, send } = useActions(refresh);
  const rows = roster
    .filter((p) => nameHas(p.name, search))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Failures stay until the GM closes them, apart from the successes. what: the player and the action.
  const [failures, setFailures] = useState<string[]>([]);
  const fail = (what: string, reason: string) => setFailures((all) => [...all.filter((f) => f !== `${what}: ${reason}`), `${what}: ${reason}`]);

  // A desk action; a refusal is shown to the GM. The reason it failed, '' on success.
  async function act(what: string, path: string, body = {}): Promise<string> {
    const { answer, error } = await send(path, JSON.stringify(body));
    // A death already recorded comes back with its record: "Already dead: scanned by Ana L, 21:42."
    const reason = error && answer?.death ? `${error}: ${how(answer.death)}.` : error;
    if (reason) fail(what, reason);
    return reason;
  }

  // A failed save keeps its form open. A success closes only its own: the GM may have opened another since.
  async function enterDeath(p: Player, pullerId: string | null) {
    const error = await act(`${p.name}, Enter death`, `players/${p.id}/death`, { pullerId });
    if (error) return error;
    setEntering((open) => (open === p.id ? undefined : open));
    setNotice(`${p.name} entered dead.`);
  }

  async function changePuller(d: State['deaths'][number], pullerId: string | null) {
    const error = await act(`${d.name}, Change puller`, `deaths/${d.id}/puller`, { pullerId });
    if (error) return error;
    setChanging((open) => (open === d.id ? undefined : open));
    setNotice(`Changed the puller of ${d.name}.`);
  }

  async function awardBonus(event: FormEvent<HTMLFormElement>, p: Player) {
    event.preventDefault();
    const form = event.currentTarget;
    const amount = Number(new FormData(form).get('amount'));
    if (await act(`${p.name}, Bonus Kill ${amount}`, `players/${p.id}/bonus-kill`, { amount })) return;
    if (Number(new FormData(form).get('amount')) === amount) form.reset(); // not an amount typed since
    setNotice(amount > 0 ? `${p.name}: ${amount} Bonus ${amount === 1 ? 'Kill' : 'Kills'} given.` : `${p.name}: ${-amount} taken back.`);
  }

  // Edit name on the player's Namelist entry.
  async function rename(event: FormEvent<HTMLFormElement>, p: Player) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name'));
    if (await act(`${p.name}, Edit name`, `namelist/${p.entryId}/name`, { name })) return;
    setRenaming((open) => (open === p.id ? undefined : open));
    setNotice(`Renamed ${p.name} to ${name.trim()}.`);
  }

  return (
    <>
      <input
        className="search"
        type="search"
        placeholder="Search names"
        aria-label="Search names"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <p className="count">
        {search ? `${rows.length} of ${roster.length}` : roster.length} {roster.length === 1 ? 'player' : 'players'} on the Roster
      </p>
      {notice && <p className="notice" role="status">{notice}</p>}
      {rows.length > 0 ? (
        <table className="roster">
          <thead>
            <tr>
              <th>Photo</th>
              <th>Name</th>
              <th>Account</th>
              <th>State</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const death = p.state === 'dead' ? deaths.find((d) => d.playerId === p.id) : undefined;
              const failed = (action: string, reason: string) => fail(`${p.name}, ${action}`, reason);
              return (
                <Fragment key={p.id}>
                  <tr>
                    <td>{p.entryId ? <EntryPhoto entry={{ id: p.entryId, name: p.name, photoAt: p.photoAt ?? null }} /> : <span className="no-photo">no photo</span>}</td>
                    <td>
                      {renaming === p.id ? (
                        <form className="rename" onSubmit={(e) => rename(e, p)}>
                          <input name="name" aria-label={`New name for ${p.name}`} defaultValue={p.name} autoFocus required />
                          <button disabled={busy.includes(`namelist/${p.entryId}/name`)}>Save</button>
                          <button type="button" onClick={() => setRenaming(undefined)}>
                            Cancel
                          </button>
                        </form>
                      ) : (
                        p.name
                      )}
                    </td>
                    <td>{p.telegramName !== undefined && accountText({ telegramName: p.telegramName, username: p.username ?? null })}</td>
                    <td>
                      {p.state === 'dead' && mode === 'Battle Royale' ? 'NPC' : p.state}
                      {p.returned && ' (Returned)'}
                      {death && `: ${how(death)}`}
                      {p.kills !== undefined && ` · ${p.kills} ${p.kills === 1 ? 'Kill' : 'Kills'}${p.bonus ? `, ${p.bonus} bonus` : ''}`}
                    </td>
                    <td className="actions">
                      {controls.includes('HQ entry') && p.state === 'alive' && (
                        <button type="button" onClick={() => setEntering(p.id)}>
                          Enter death
                        </button>
                      )}
                      {controls.includes('Arena death') && (p.state === 'alive' || p.state === 'waiting') && (
                        <button type="button" disabled={busy.includes(`players/${p.id}/arena-death`)} onClick={async () => (await act(`${p.name}, Arena death`, `players/${p.id}/arena-death`)) || setNotice(`${p.name} is down in the arena.`)}>
                          Arena death
                        </button>
                      )}
                      {p.state === 'dead' && controls.includes('Returned') && <ConfirmControl label="Returned" path={`players/${p.id}/returned`} refresh={refresh} failed={failed} />}
                      {p.state === 'dead' && controls.includes('Revive') && <ConfirmControl label="Revive" question={`Revive ${p.name}? This deletes the death and its Kill.`} path={`players/${p.id}/revive`} refresh={refresh} failed={failed} />}
                      {p.returned && controls.includes('Undo Returned') && (
                        <ConfirmControl label="Undo Returned" question={`Undo Returned for ${p.name}?`} path={`players/${p.id}/undo-returned`} refresh={refresh} failed={failed} />
                      )}
                      {controls.includes('Bonus Kill') && p.kills !== undefined && (
                        <form className="rename" onSubmit={(e) => awardBonus(e, p)}>
                          <input name="amount" type="number" min={-10} max={10} step={1} required aria-label={`Bonus Kills for ${p.name}`} title="−10 to 10; a minus amount takes back" placeholder="Bonus" />
                          <button disabled={busy.includes(`players/${p.id}/bonus-kill`)}>Save</button>
                        </form>
                      )}
                      {p.entryId && (
                        <button type="button" onClick={() => setRenaming(p.id)}>
                          Edit name
                        </button>
                      )}
                      <ConfirmControl
                        label="Ask again"
                        question={p.portal ? `Cancel ${p.name}'s Portal link? They will need to scan a new one.` : `Unlink ${p.name}'s Telegram account and ask it for its name again?`}
                        path={`players/${p.id}/ask-again`}
                        refresh={refresh}
                        failed={failed}
                      />
                      <ConfirmControl label="Remove" question={`Remove ${p.name} from the Roster?`} path={`players/${p.id}/remove`} refresh={refresh} failed={failed} />
                    </td>
                  </tr>
                  {entering === p.id && (
                    <tr>
                      <td colSpan={5}>
                        <WhoPulled player={p} roster={roster} busy={busy.includes(`players/${p.id}/death`)} save={(pullerId) => enterDeath(p, pullerId)} cancel={() => setEntering(undefined)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="empty">{roster.length ? 'No name matches.' : 'Nobody has joined yet.'}</p>
      )}
      {deaths.length > 0 && (
        <>
          <h3>Deaths this Round</h3>
          <table className="roster">
            <thead>
              <tr>
                <th>Dead</th>
                <th>Puller</th>
                <th>Time</th>
                <th>Source</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {deaths.map((d) => (
                <Fragment key={d.id}>
                  <tr>
                    <td>{d.name}</td>
                    <td>{d.puller ?? 'no Kill'}</td>
                    <td>{hhmm(d.recordedAt)}</td>
                    <td>{d.source}</td>
                    <td className="actions">
                      {controls.includes('Change puller') && d.source !== 'arena' && (
                        <button type="button" onClick={() => setChanging(d.id)}>
                          Change puller
                        </button>
                      )}
                    </td>
                  </tr>
                  {changing === d.id && (
                    <tr>
                      <td colSpan={5}>
                        <WhoPulled
                          player={{ id: d.playerId, name: d.name, hitmen: d.hitmen }}
                          roster={roster}
                          action="Save puller"
                          busy={busy.includes(`deaths/${d.id}/puller`)}
                          save={(pullerId) => changePuller(d, pullerId)}
                          cancel={() => setChanging(undefined)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </>
      )}
      {failures.length > 0 && (
        <ul className="failures" role="alert">
          {failures.map((f) => (
            <li key={f}>
              {f}{' '}
              <button type="button" onClick={() => setFailures((all) => all.filter((x) => x !== f))}>
                Close
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// "Who pulled them?" (HQ entry and Change puller): nothing is preselected. A recent Hitman (with their Rotation), someone else off the Roster, or no Kill.
function WhoPulled({
  player,
  roster,
  action = 'Save death',
  busy,
  save,
  cancel,
}: {
  player: Player;
  roster: Player[];
  action?: string;
  busy: boolean;
  save: (pullerId: string | null) => Promise<string | undefined>; // the reason it failed
  cancel: () => void;
}) {
  const [pick, setPick] = useState<string | null>(); // undefined until the GM picks; null is "no Kill"
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string>();
  const others = search ? roster.filter((p) => p.id !== player.id && nameHas(p.name, search)) : [];
  const option = (value: string | null, label: string, key: string) => (
    <label key={key}>
      <input type="radio" name="puller" checked={pick === value} disabled={busy} onChange={() => setPick(value)} /> {label}
    </label>
  );

  return (
    <form className="who-pulled" onSubmit={async (e) => { e.preventDefault(); setError(undefined); if (pick !== undefined) setError(await save(pick)); }}>
      <p>Who pulled {player.name}?</p>
      {player.hitmen?.map((h) => option(h.id, `${h.name} (Rotation ${h.rotation})`, `${h.id}-${h.rotation}`))}
      {option(null, 'No Kill', 'none')}
      <input type="search" placeholder="Someone else: search names" aria-label="Someone else: search names" value={search} disabled={busy} onChange={(e) => { setSearch(e.target.value); setPick(undefined); }} />
      {others.map((p) => option(p.id, p.name, `other-${p.id}`))}
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy || pick === undefined}>{action}</button>
        <button type="button" onClick={cancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// shortcut: counts down on this laptop's clock; a laptop clock that is off shows the countdown off by as much.
function RoundBar({ round }: { round?: Round }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!round) return <p className="bar-empty">No Round</p>;
  return (
    <dl className="bar">
      <div>
        <dt>Mode</dt>
        <dd>{round.mode}</dd>
      </div>
      <div>
        <dt>State</dt>
        <dd>{round.state}</dd>
      </div>
      <div>
        <dt>Rotation</dt>
        <dd>{round.currentRotation}</dd>
      </div>
      <div>
        <dt>Next Rotation</dt>
        <dd>{round.nextRotationAt === null ? 'clock stopped' : mmss(round.nextRotationAt - now)}</dd>
      </div>
      {round.mode === 'Deathmatch' && (
        <div>
          <dt>Time left</dt>
          <dd>{round.state === 'Wrap-up' ? 'clock stopped' : mmss(round.endsAt - (round.pausedAt ?? now))}</dd>
        </div>
      )}
    </dl>
  );
}

// The setup form for either mode, prefilled from the last Round of that mode. The confirm step shows the mode and the Roster count.
function RoundSetup({ rosterCount, last, refresh }: { rosterCount: number; last: PanelData['lastSettings']; refresh: () => void }) {
  const [mode, setMode] = useState('Deathmatch');
  const [zones, setZones] = useState<Zone[]>(last['Battle Royale']?.zones ?? [{ name: '', closesOnRotation: 1 }]);
  const [confirming, setConfirming] = useState<StartBody>(); // the settings awaiting the confirm tap
  const [notice, setNotice] = useState('');
  const setZone = (i: number, zone: Partial<Zone>) => setZones(zones.map((z, j) => (j === i ? { ...z, ...zone } : z)));
  const br = mode === 'Battle Royale';
  const locked = confirming !== undefined; // what is confirmed is what starts
  const { busy, send } = useActions(refresh);

  async function start() {
    const { error } = await send('start-round', JSON.stringify(confirming));
    setConfirming(undefined);
    setNotice(error);
  }

  return (
    <form
      className="setup"
      onSubmit={(e) => {
        e.preventDefault();
        setNotice('');
        const form = new FormData(e.currentTarget);
        const rotationMinutes = Number(form.get('rotationMinutes'));
        setConfirming(
          br
            ? { mode, rotationMinutes, zones, arenaTriggerCount: Number(form.get('arenaTriggerCount')), arenaName: String(form.get('arenaName')) }
            : { mode, rotationMinutes, timeLimitMinutes: Number(form.get('timeLimit')), topRingSize: Number(form.get('topRingSize')), topRingSplitAt: Number(form.get('topRingSplitAt')) },
        );
      }}
    >
      <label>
        Mode
        <select name="mode" value={mode} disabled={locked} onChange={(e) => setMode(e.target.value)}>
          <option>Deathmatch</option>
          <option>Battle Royale</option>
        </select>
      </label>
      <label>
        Rotation length (minutes)
        {/* key: each mode remembers its own length, so the prefill follows the mode. Five when that mode has none. */}
        <input key={mode} name="rotationMinutes" disabled={locked} type="number" min={1} max={15} step={1} defaultValue={last[br ? 'Battle Royale' : 'Deathmatch']?.rotationMinutes ?? 5} required />
      </label>
      {br ? (
        <>
          <fieldset disabled={locked}>
            <legend>Zones, in closing order</legend>
            {zones.map((z, i) => (
              <div key={i} className="zone">
                <input aria-label={`Zone ${i + 1} name`} placeholder="Zone name" value={z.name} onChange={(e) => setZone(i, { name: e.target.value })} required />
                <label>
                  closes on Rotation
                  <input type="number" min={1} step={1} value={z.closesOnRotation} onChange={(e) => setZone(i, { closesOnRotation: Number(e.target.value) })} required />
                </label>
                <button type="button" onClick={() => setZones(zones.filter((_, j) => j !== i))}>
                  Remove Zone
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setZones([...zones, { name: '', closesOnRotation: zones.at(-1)?.closesOnRotation ?? 1 }])}>
              Add Zone
            </button>
          </fieldset>
          <label>
            Living count that triggers the Final arena
            <input key={mode} name="arenaTriggerCount" disabled={locked} type="number" min={2} step={1} defaultValue={last['Battle Royale']?.arenaTriggerCount} required />
          </label>
          <label>
            Final arena name
            <input key={mode} name="arenaName" disabled={locked} defaultValue={last['Battle Royale']?.arenaName} required />
          </label>
        </>
      ) : (
        <>
          <label>
            Time limit (minutes)
            <input name="timeLimit" disabled={locked} type="number" min={1} step={1} defaultValue={last.Deathmatch?.timeLimitMinutes} required />
          </label>
          <label>
            Top ring size (0 is off)
            <input name="topRingSize" disabled={locked} type="number" min={0} step={1} defaultValue={last.Deathmatch?.topRingSize ?? 10} required />
          </label>
          <label>
            Split the Top ring off from (players in the ring)
            <input name="topRingSplitAt" disabled={locked} type="number" min={0} step={1} defaultValue={last.Deathmatch?.topRingSplitAt ?? 20} required />
          </label>
        </>
      )}
      {confirming === undefined ? (
        <button>Start Round</button>
      ) : (
        <div className="confirm">
          <p>
            Start a {confirming.mode} Round{confirming.timeLimitMinutes === undefined ? '' : ` of ${confirming.timeLimitMinutes} minutes`}, {confirming.rotationMinutes}-minute Rotations, with{' '}
            {rosterCount}{' '}
            {rosterCount === 1 ? 'player' : 'players'} on the Roster?
          </p>
          <button type="button" onClick={start} disabled={busy.length > 0}>
            Confirm Start
          </button>
          <button type="button" onClick={() => setConfirming(undefined)} disabled={busy.length > 0}>
            Cancel
          </button>
        </div>
      )}
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}

// A text box and Send, with a confirm tap showing the Roster count; the answer says how many players it went to.
function BroadcastArea({ rosterCount, reminder, refresh }: { rosterCount: number; reminder: string; refresh: () => void }) {
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState('');
  const { busy, send } = useActions(refresh);
  const sending = busy.length > 0;

  async function sendBroadcast() {
    const { answer, error } = await send('broadcast', JSON.stringify({ text }));
    setConfirming(false);
    if (!error) setText((now) => (now === text ? '' : now)); // not a message typed since
    setNotice(error || `Sent to ${answer.sent} ${answer.sent === 1 ? 'player' : 'players'}.`);
  }

  return (
    <form className="setup" onSubmit={(e) => { e.preventDefault(); setNotice(''); setConfirming(true); }}>
      <label>
        Message to every player
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={4} required />
      </label>
      {confirming ? (
        <div className="confirm">
          <p>Send to {rosterCount} {rosterCount === 1 ? 'player' : 'players'}?</p>
          {reminder && <p>{reminder}</p>}
          <button type="button" onClick={sendBroadcast} disabled={sending}>
            Confirm Send
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={sending}>
            Cancel
          </button>
        </div>
      ) : (
        <button>Send</button>
      )}
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}

// A Round control, with one confirm tap when it has a question; a refusal (such as another GM's earlier press) is shown with the current state.
// failed: a player's row passes its failures to the desk's list instead, since a search can take the row away.
function ConfirmControl({ label, question, path, refresh, failed }: { label: string; question?: string; path: string; refresh: () => void; failed?: (label: string, reason: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState('');
  const { busy, send } = useActions(refresh);

  async function press() {
    const { error } = await send(path);
    setConfirming(false);
    if (error && failed) failed(label, error);
    else setNotice(error);
  }

  return (
    <div className="control">
      {confirming ? (
        <div className="confirm">
          <p>{question}</p>
          <button type="button" onClick={press} disabled={busy.length > 0}>
            Confirm {label}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy.length > 0}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy.length > 0} onClick={() => { setNotice(''); if (question) setConfirming(true); else press(); }}>
          {label}
        </button>
      )}
      {notice && <p role="alert">{notice}</p>}
    </div>
  );
}

function LastResult({ result }: { result: NonNullable<PanelData['lastResult']> }) {
  if (!Array.isArray(result)) return <p>{result.winner === null ? 'Called early, no winner.' : `Last one standing: ${result.winner}`}</p>;
  if (!result.length) return <p className="empty">Nobody played.</p>;
  return (
    <table className="roster">
      <thead>
        <tr>
          <th>Place</th>
          <th>Name</th>
          <th>Kills</th>
        </tr>
      </thead>
      <tbody>
        {result.map((l) => (
          <tr key={l.playerId}>
            <td>{l.position}</td>
            <td>{l.name}</td>
            <td>{l.kills}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

createRoot(document.getElementById('root')!).render(<Admin />);
