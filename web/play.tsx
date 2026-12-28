import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { hhmm, mmss, timeLeft } from './countdown.ts';
import { CODE_LIFETIME_MS } from '../src/engine/scan.ts';
import type { PlayerView } from '../src/engine/playerView.ts';

const POLL_MS = 3000;
const POST_MS = 10_000;
const NEW_MS = 60_000; // how long a message stays highlighted

type Code = { caption: string; qr: string; expiresAt: number };
type Player = { joined: false; entryId: string; name: string; photoAt: number | null };
// What the page shows: a line of text (retry: with Try again), the signed-in player not yet joined, or the game.
// offset: server time minus this phone's time.
type Screen = { text: string; retry?: boolean } | { player: Player } | { view: PlayerView; offset: number };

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
  const [lost, setLost] = useState(false); // the last poll failed: the last view stays, counting down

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
    setLost(false);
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
    let lock: WakeLockSentinel | undefined;
    // The browser drops the lock when the page is hidden. Missing on plain HTTP.
    async function stayAwake() {
      if (lock && !lock.released) return;
      lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    }
    async function load() {
      const mine = run;
      const res = await fetch('/api/play/state', { signal: AbortSignal.timeout(POLL_MS) }).catch(() => undefined);
      const arrived = Date.now();
      const answer: Player | ({ joined: true } & PlayerView) | undefined = res?.ok ? await res.json().catch(() => undefined) : undefined;
      const refusal = await refusalOf(res);
      if (mine !== run) return;
      setLost(!answer && !refusal);
      if (answer) setScreen(answer.joined ? { view: answer, offset: answer.serverTime - arrived } : { player: answer });
      else if (refusal) setScreen({ text: refusal });
    }
    function follow() {
      run++;
      clearInterval(timer);
      if (document.hidden) return;
      stayAwake();
      load();
      timer = setInterval(load, POLL_MS);
    }
    follow();
    document.addEventListener('visibilitychange', follow);
    document.addEventListener('pointerup', stayAwake); // an iPhone may refuse a lock that no tap asked for
    return () => {
      run++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', follow);
      document.removeEventListener('pointerup', stayAwake);
      lock?.release();
    };
  }, [link, refused]);

  return (
    <>
      {lost && !(screen && 'text' in screen) && (
        <p className="lost" role="status">
          Connection lost. This may be out of date.
        </p>
      )}
      <Shown screen={screen} tryAgain={() => setAttempt((n) => n + 1)} refuse={(text) => setScreen({ text })} />
    </>
  );
}

function Shown({ screen, tryAgain, refuse }: { screen?: Screen; tryAgain: () => void; refuse: (text: string) => void }) {
  if (!screen) return <p role="status">One moment, 47.</p>;
  if ('text' in screen)
    return (
      <>
        <p role="alert">{screen.text}</p>
        {screen.retry && (
          <button type="button" className="yes" onClick={tryAgain}>
            Try again
          </button>
        )}
      </>
    );
  if ('view' in screen) return <Game {...screen} refuse={refuse} />;
  return <IsThisYou key={screen.player.entryId} player={screen.player} refuse={refuse} />;
}

// The game screen (spec, Game screen), top to bottom.
function Game({ view, offset, refuse }: { view: PlayerView; offset: number; refuse: (text: string) => void }) {
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState<Code>(); // open, full screen
  const [asking, setAsking] = useState(false);
  const [noCode, setNoCode] = useState(''); // why the last tap gave none
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => setNoCode(''), [view.status]); // "Nobody is fair game" is out of date once play goes on
  const codeOver = !!code && (view.dead || timeLeft(code.expiresAt, now, offset) <= 0);
  useEffect(() => {
    if (codeOver) setCode(undefined);
  }, [codeOver]);

  async function showMyCode() {
    setAsking(true);
    setNoCode('');
    const res = await post('code');
    const answer: Code | { refusal: string } | undefined = res?.ok ? await res.json().catch(() => undefined) : undefined;
    const signedOut = await refusalOf(res);
    setAsking(false);
    if (signedOut) return refuse(signedOut);
    if (!answer) return setNoCode('No connection. Try again.');
    if ('refusal' in answer) return setNoCode(answer.refusal);
    setNow(Date.now());
    setCode(answer);
  }

  const left = (endsAt: number) => mmss(timeLeft(endsAt, now, offset));
  const roundLeft = view.roundEndsAt != null ? left(view.roundEndsAt) : view.roundTimeLeft != null ? mmss(view.roundTimeLeft) : null;
  const { target } = view;
  const messages = (shown: PlayerView['messages']) => (
    <ol className="messages">
      {shown.map((m, i) => (
        <li key={i} className={timeLeft(m.at + NEW_MS, now, offset) > 0 ? 'new' : undefined}>
          <time>{hhmm(m.at)}</time>
          <p>{m.text}</p>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      <header>
        <p className="who">{view.name}</p>
        <h1>{view.status}</h1>
      </header>
      <div>
        <div className={view.timerEndsAt != null ? 'timer' : 'timer stopped'}>{view.timerEndsAt != null ? left(view.timerEndsAt) : '--:--'}</div>
        <p className="caption">{view.caption}</p>
        {roundLeft && <p className="caption">{roundLeft} left in the Round</p>}
      </div>
      {view.announcement && <p className="said">{view.announcement}</p>}
      {target && (
        <section>
          <h2>Target</h2>
          <p className="target">{target.name}</p>
          <TargetPhoto key={target.entryId} target={target} polledAt={view.serverTime} />
        </section>
      )}
      {view.inPlay && !target && <p className="target">No Target until the next Rotation</p>}
      {view.kills !== null && <p>Kills: {view.kills}</p>}
      {view.messages.length > 0 && (
        <section>
          <h2>Messages</h2>
          {messages(view.messages)}
        </section>
      )}
      <div className="show-code">
        {noCode && <p role="alert">{noCode}</p>}
        <button type="button" className="yes" disabled={asking} onClick={showMyCode}>
          Show my code
        </button>
      </div>
      {code && !codeOver && (
        <div className="code" role="dialog" aria-modal="true" aria-label="Your code" onClick={() => setCode(undefined)}>
          <img src={code.qr} alt="QR code for your Hitman to scan" />
          <div className="burns">
            <span className="timer">{left(code.expiresAt)}</span>
            <button type="button" autoFocus>
              Close
            </button>
          </div>
          {messages(view.messages.filter((m) => m.at >= code.expiresAt - CODE_LIFETIME_MS))}
          <p>{code.caption}</p>
        </div>
      )}
    </>
  );
}

// Keyed by entry, so a photo goes with its Target. One that did not load is asked for again after the next good poll.
function TargetPhoto({ target, polledAt }: { target: NonNullable<PlayerView['target']>; polledAt: number }) {
  const [failedAt, setFailedAt] = useState<number>();
  if (target.photoAt === null || failedAt === polledAt) return <div className="no-photo">no photo</div>;
  return <img className="photo" src={`/api/play/photo/${target.entryId}?t=${target.photoAt}`} onError={() => setFailedAt(polledAt)} alt={`Photo of ${target.name}`} />;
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
