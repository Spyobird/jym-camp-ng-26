import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';

type State = { roster: { id: string; name: string }[] };

const POLL_MS = 3000;

function Admin() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [error, setError] = useState('');
  const [state, setState] = useState<State>();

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
      </section>
      <section className="area hq-desk">
        <h2>HQ desk</h2>
        {state && <HqDesk roster={state.roster} refresh={load} />}
      </section>
      <section className="area">
        <h2>Round setup</h2>
      </section>
      <section className="area">
        <h2>Zones</h2>
      </section>
      <section className="area">
        <h2>Last result</h2>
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
                <td />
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

createRoot(document.getElementById('root')!).render(<Admin />);
