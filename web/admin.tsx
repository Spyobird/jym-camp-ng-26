import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';

type State = { roster: { id: string; name: string }[] };

const POLL_MS = 3000;

function Admin() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [error, setError] = useState('');
  const [state, setState] = useState<State>();

  // Polls while signed in; a lapsed session drops back to the passcode form.
  useEffect(() => {
    if (signedIn === false) return;
    const load = async () => {
      const res = await fetch('/api/admin/state').catch(() => undefined);
      if (!res) return; // network blip: keep the last state, try again on the next poll
      setSignedIn(res.ok);
      if (res.ok) setState(await res.json());
    };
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
        {state && <HqDesk roster={state.roster} />}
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

function HqDesk({ roster }: State) {
  const [search, setSearch] = useState('');
  const rows = roster
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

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
      {rows.length > 0 ? (
        <table className="roster">
          <thead>
            <tr>
              <th>Name</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td />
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
