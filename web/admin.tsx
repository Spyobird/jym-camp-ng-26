import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { mmss } from './countdown.ts';

type State = { roster: { id: string; name: string; state?: string }[] };

// The Round bar's Round, absent when there is no Round. Times are epoch milliseconds; nextRotationAt is null when the clock is stopped.
type Round = { mode: string; state: string; currentRotation: number; nextRotationAt: number | null; endsAt: number };
type ResultLine = { playerId: string; name: string; kills: number; position: number };
type PanelData = State & {
  round?: Round;
  controls: string[];
  lastSettings: { Deathmatch?: { timeLimitMinutes: number } };
  lastResult?: ResultLine[];
};

const POLL_MS = 3000;

function Admin() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [error, setError] = useState('');
  const [state, setState] = useState<PanelData>();

  // Polls while signed in, and right after a GM action; a lapsed session drops back to the passcode form.
  async function load() {
    const res = await fetch('/api/admin/state').catch(() => undefined);
    if (!res) return; // network blip: keep the last state, try again on the next poll
    if (res.status === 401) return setSignedIn(false); // a 5xx blip must not ask for the passcode again
    if (!res.ok) return;
    setSignedIn(true);
    setState(await res.json());
  }
  useEffect(() => {
    if (signedIn === false) return;
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [signedIn]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: new FormData(event.currentTarget).get('passcode') }),
    });
    if (res.ok) setSignedIn(true);
    else setError('Wrong passcode. Try again.');
  }

  if (signedIn === undefined) return null;

  if (!signedIn) {
    return (
      <form className="login" onSubmit={signIn}>
        <h1>Night Game HQ</h1>
        <label htmlFor="passcode">Passcode</label>
        <input id="passcode" name="passcode" type="password" autoFocus required />
        <button>Enter</button>
        {error && <p role="alert">{error}</p>}
      </form>
    );
  }

  return (
    <div className="panel">
      <section className="area round-bar">
        <h2>Round bar</h2>
        {state && <RoundBar round={state.round} />}
        {state?.controls.includes('End Round now') && (
          <ConfirmControl label="End Round now" question="End the Round now? Play stops and the Round goes to Wrap-up." path="end-round-now" refresh={load} />
        )}
        {state?.controls.includes('Confirm result') && (
          <ConfirmControl label="Confirm result" question="Confirm the result? The ranking is fixed, announced and locked." path="confirm-result" refresh={load} />
        )}
      </section>
      <section className="area hq-desk">
        <h2>HQ desk</h2>
        {state && <HqDesk roster={state.roster} refresh={load} />}
      </section>
      {state?.controls.includes('Start Round') && (
        <section className="area">
          <h2>Round setup</h2>
          <RoundSetup rosterCount={state.roster.length} lastTimeLimit={state.lastSettings.Deathmatch?.timeLimitMinutes} refresh={load} />
        </section>
      )}
      <section className="area">
        <h2>Zones</h2>
      </section>
      <section className="area">
        <h2>Last result</h2>
        {state?.lastResult && <LastResult result={state.lastResult} />}
      </section>
    </div>
  );
}

type Player = State['roster'][number];

function HqDesk({ roster, refresh }: State & { refresh: () => void }) {
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState<string>();
  const [notice, setNotice] = useState('');
  const rows = roster
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  // A Roster action; a refusal is shown to the GM. True on success.
  async function act(path: string, body = {}) {
    const res = await fetch(`/api/admin/players/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => undefined);
    refresh();
    if (!res?.ok) setNotice(res ? ((await res.json().catch(() => ({}))).error ?? 'Something went wrong.') : 'No connection. Try again.');
    return !!res?.ok;
  }

  async function rename(event: FormEvent<HTMLFormElement>, p: Player) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name'));
    if (!(await act(`${p.id}/rename`, { name }))) return;
    setRenaming(undefined);
    setNotice(`Renamed ${p.name} to ${name.trim()}.`);
  }

  async function askAgain(p: Player) {
    if (await act(`${p.id}/ask-again`)) setNotice(`Asked ${p.name} for their name again.`);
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
              <th>Name</th>
              <th>State</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  {renaming === p.id ? (
                    <form className="rename" onSubmit={(e) => rename(e, p)}>
                      <input name="name" aria-label={`New name for ${p.name}`} defaultValue={p.name} autoFocus required />
                      <button>Save</button>
                      <button type="button" onClick={() => setRenaming(undefined)}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    p.name
                  )}
                </td>
                <td>{p.state}</td>
                <td className="actions">
                  <button type="button" onClick={() => setRenaming(p.id)}>
                    Rename
                  </button>
                  <button type="button" onClick={() => askAgain(p)}>
                    Ask again
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">{roster.length ? 'No name matches.' : 'Nobody has joined yet.'}</p>
      )}
    </>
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
          <dd>{mmss(round.endsAt - now)}</dd>
        </div>
      )}
    </dl>
  );
}

// Battle Royale is hidden until its own ticket. The confirm step shows the mode and the Roster count.
function RoundSetup({ rosterCount, lastTimeLimit, refresh }: { rosterCount: number; lastTimeLimit?: number; refresh: () => void }) {
  const [confirming, setConfirming] = useState<number>(); // the time limit awaiting the confirm tap
  const [notice, setNotice] = useState('');

  async function start() {
    const res = await fetch('/api/admin/start-round', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ timeLimitMinutes: confirming }),
    }).catch(() => undefined);
    setConfirming(undefined);
    refresh();
    if (!res?.ok) setNotice(res ? ((await res.json().catch(() => ({}))).error ?? 'Something went wrong.') : 'No connection. Try again.');
  }

  return (
    <form
      className="setup"
      onSubmit={(e) => {
        e.preventDefault();
        setNotice('');
        setConfirming(Number(new FormData(e.currentTarget).get('timeLimit')));
      }}
    >
      <label>
        Mode
        <select name="mode">
          <option>Deathmatch</option>
        </select>
      </label>
      <label>
        Time limit (minutes)
        <input name="timeLimit" type="number" min={1} step={1} defaultValue={lastTimeLimit} required />
      </label>
      {confirming === undefined ? (
        <button>Start Round</button>
      ) : (
        <div className="confirm">
          <p>
            Start a Deathmatch Round of {confirming} minutes with {rosterCount} {rosterCount === 1 ? 'player' : 'players'} on the Roster?
          </p>
          <button type="button" onClick={start}>
            Confirm Start
          </button>
          <button type="button" onClick={() => setConfirming(undefined)}>
            Cancel
          </button>
        </div>
      )}
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}

// A Round control with one confirm tap; a refusal (such as another GM's earlier press) is shown with the current state.
function ConfirmControl({ label, question, path, refresh }: { label: string; question: string; path: string; refresh: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState('');

  async function press() {
    const res = await fetch(`/api/admin/${path}`, { method: 'POST' }).catch(() => undefined);
    setConfirming(false);
    refresh();
    setNotice(res?.ok ? '' : res ? ((await res.json().catch(() => ({}))).error ?? 'Something went wrong.') : 'No connection. Try again.');
  }

  return (
    <div className="control">
      {confirming ? (
        <div className="confirm">
          <p>{question}</p>
          <button type="button" onClick={press}>
            Confirm {label}
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => { setNotice(''); setConfirming(true); }}>
          {label}
        </button>
      )}
      {notice && <p role="alert">{notice}</p>}
    </div>
  );
}

function LastResult({ result }: { result: ResultLine[] }) {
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
