import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';

function Admin() {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/state').then((res) => setSignedIn(res.ok));
  }, []);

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

createRoot(document.getElementById('root')!).render(<Admin />);
