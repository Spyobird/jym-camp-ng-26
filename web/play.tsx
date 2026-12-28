import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const POLL_MS = 3000;
const POST_MS = 10_000;

type Player = { joined: boolean; entryId: string; name: string; photoAt: number | null };
// What the page shows: a line of text (retry: with Try again), or the signed-in player.
type Screen = { text: string; retry?: boolean } | { player: Player };

// The personal link in the address bar, "<entryId>.<key>".
const JOIN = '#join=';
const linkInAddress = () => (location.hash.startsWith(JOIN) ? location.hash.slice(JOIN.length) : undefined);

// Undefined when there was no answer in time.
const post = (path: string, body = {}) =>
  fetch(`/api/play/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(POST_MS),
  }).catch(() => undefined);

// A 401 or 409 carries the text to show; anything else is no answer.
const refusalOf = async (res?: Response): Promise<string | undefined> =>
  res?.status === 401 || res?.status === 409 ? (await res.json().catch(() => ({}))).error : undefined;

// The Portal, a phone page. Wording not in the spec or the catalogue is a draft, for the user to review.
function Play() {
  const [link, setLink] = useState(linkInAddress); // kept until the server answers it
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState(false); // the link was refused: no polling, which would replace the reason
  const [screen, setScreen] = useState<Screen>();

  // A second link opened in the same tab does not reload the page.
  useEffect(() => {
    const follow = () => {
      if (linkInAddress() === undefined) return;
      setLink(linkInAddress());
      setAttempt((n) => n + 1);
    };
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);

  // Signs in with the link. Never claims: only the Yes button does.
  useEffect(() => {
    if (link === undefined) return;
    let stale = false;
    setScreen(undefined);
    setRefused(false);
    const [entryId, key] = link.split('.');
    post('sign-in', { entryId, key }).then(async (res) => {
      const refusal = await refusalOf(res);
      if (stale) return;
      if (!res?.ok && !refusal) return setScreen({ text: "Your link didn't get through, 47. Check your signal.", retry: true });
      history.replaceState(null, '', location.pathname);
      setLink(undefined);
      if (!refusal) return;
      setRefused(true);
      setScreen({ text: refusal });
    });
    return () => {
      stale = true;
    };
  }, [link, attempt]);

  // Polls while the page is visible, and at once when it becomes visible. A hidden page would keep the service awake.
  useEffect(() => {
    if (link !== undefined || refused) return;
    let run = 0; // an answer from before the page was hidden is dropped
    let timer: ReturnType<typeof setInterval>;
    async function load() {
      const mine = run;
      const res = await fetch('/api/play/state', { signal: AbortSignal.timeout(POLL_MS) }).catch(() => undefined);
      const player: Player | undefined = res?.ok ? await res.json().catch(() => undefined) : undefined;
      const refusal = await refusalOf(res);
      if (mine !== run) return;
      if (player) setScreen({ player });
      else if (refusal) setScreen({ text: refusal });
    }
    function follow() {
      run++;
      clearInterval(timer);
      if (document.hidden) return;
      load();
      timer = setInterval(load, POLL_MS);
    }
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      run++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', follow);
    };
  }, [link, refused]);

  if (!screen) return <p role="status">One moment, 47.</p>;
  if ('text' in screen)
    return (
      <>
        <p role="alert">{screen.text}</p>
        {screen.retry && (
          <button type="button" className="yes" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        )}
      </>
    );
  const { player } = screen;
  if (!player.joined) return <IsThisYou key={player.entryId} player={player} refuse={(text) => setScreen({ text })} />;
  return (
    <>
      <h1>{player.name}</h1>
      <p>You're in, 47. Keep this page open.</p>
    </>
  );
}

function IsThisYou({ player, refuse }: { player: Player; refuse: (text: string) => void }) {
  const [notMe, setNotMe] = useState(false);
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState(false);
  const [brokenPhoto, setBrokenPhoto] = useState<number | null>(null); // the photoAt of one that did not load; a retake is tried

  // After a Yes that succeeds the button stays disabled until a poll says joined: the live cache may be a moment behind.
  async function join() {
    setJoining(true);
    setFailed(false);
    const res = await post('join');
    if (res?.ok) return;
    const refusal = await refusalOf(res);
    if (refusal) return refuse(refusal);
    setJoining(false);
    setFailed(true);
  }

  if (notMe)
    return (
      <>
        <p role="status">Wrong file, then. Show this screen to the GM, 47.</p>
        <button type="button" onClick={() => setNotMe(false)}>
          Go back
        </button>
      </>
    );
  return (
    <>
      <p>Is this you?</p>
      <h1>{player.name}</h1>
      {player.photoAt === brokenPhoto || player.photoAt === null ? (
        <div className="no-photo">no photo</div>
      ) : (
        <img className="photo large" src={`/api/play/photo/${player.entryId}?t=${player.photoAt}`} onError={() => setBrokenPhoto(player.photoAt)} alt={`Photo of ${player.name}`} />
      )}
      {failed && <p role="alert">That didn't get through, 47. Try again.</p>}
      <button type="button" className="yes" disabled={joining} onClick={join}>
        Yes, that's me
      </button>
      <button type="button" disabled={joining} onClick={() => setNotMe(true)}>
        This isn't me
      </button>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Play />);
