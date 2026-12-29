import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { hhmm, mmss, timeLeft } from './countdown.ts';
import { CODE_LIFETIME_MS } from '../src/engine/scan.ts';
import type { PlayerView } from '../src/engine/playerView.ts';

const POLL_MS = 3000;
const POST_MS = 10_000;
const NEW_MS = 60_000; // how long a message stays highlighted
const DOUBLE_TAP_MS = 500;
const CATCH_UP_MS = 10_000; // how long the live cache may take to know the key a join replaced

type Code = { caption: string; qr: string; expiresAt: number };
// A scan's answer: the texts to show, or not signed in, or neither (failed: with Try again).
type Scanned = { messages: string[] } | { token: string; botUsername: string | null } | { token: string; failed: true };
type Player = { joined: false; entryId: string; name: string; photoAt: number | null };
// What the page shows: a line of text (retry: with Try again), the signed-in player not yet joined, or the game.
// offset: server time minus this phone's time.
type Screen = { text: string; retry?: boolean } | { player: Player } | { view: PlayerView; offset: number };

// The personal link in the address bar, "<entryId>.<key>", and a scanned code's token.
const JOIN = '#join=';
const SCAN = '#scan=';
const inAddress = (prefix: string) => (location.hash.startsWith(prefix) ? location.hash.slice(prefix.length) : undefined);
const linkInAddress = () => inAddress(JOIN);
const scanInAddress = () => {
  const token = inAddress(SCAN);
  return token === undefined ? undefined : { token };
};
// Once the server has answered it. One opened since stays.
const clearAddress = (hash: string) => {
  if (location.hash === hash) history.replaceState(null, '', location.pathname);
};

// Undefined when there was no answer in time. AbortSignal.timeout is missing before iOS 16: the browser's own limit then.
const post = (path: string, body = {}) =>
  fetch(`/api/play/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout?.(POST_MS),
  }).catch(() => undefined);

// A join replaces the player's key, and its answer brings the new one. trustUntil: a 401 before then is only the live cache
// behind, or a poll sent with the old key. missed: a Yes got no answer, so a 401 may mean it did join.
type Yes = { trustUntil: number; missed: boolean };
const MISSED = 'You may be in, 47, but this phone missed the reply and is signed out. Ask the GM to show your sign-in link.';

// A 401 or 409 carries the text to show; anything else is no answer.
const refusalOf = async (res?: Response, missed = false): Promise<string | undefined> =>
  res?.status === 401 && missed ? MISSED : res?.status === 401 || res?.status === 409 ? (await res.json().catch(() => ({}))).error : undefined;

// The Portal, a phone page. Wording not in the spec or the catalogue is a draft, for the user to review.
function Play() {
  const [link, setLink] = useState(linkInAddress); // kept until the server answers it
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState(false); // the link was refused: no polling, which would replace the reason
  const [screen, setScreen] = useState<Screen>();
  const [lost, setLost] = useState(false); // the last poll failed: the last view stays, counting down
  const [sending, setSending] = useState(scanInAddress); // the scan being posted; each new object is one post
  const [scanned, setScanned] = useState<Scanned>();
  const pollNow = useRef(() => {});
  const yes = useRef<Yes>({ trustUntil: 0, missed: false });

  // A second link or a scan opened in the same tab does not reload the page. Either replaces the last scan.
  useEffect(() => {
    const follow = () => {
      const scan = scanInAddress();
      if (!scan && linkInAddress() === undefined) return;
      setScanned(undefined);
      setSending(scan);
      if (scan) return;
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
    yes.current = { trustUntil: 0, missed: false };
    const [entryId, key] = link.split('.');
    post('sign-in', { entryId, key }).then(async (res) => {
      const refusal = await refusalOf(res);
      if (stale) return;
      if (!res?.ok && !refusal) return setScreen({ text: "Your link didn't get through, 47. Check your signal.", retry: true });
      clearAddress(JOIN + link);
      setLink(undefined);
      if (!refusal) return;
      setRefused(true);
      setScreen({ text: refusal });
    });
    return () => {
      stale = true;
    };
  }, [link, attempt]);

  // Reports a scan at once. Never by itself again: only Try again does.
  useEffect(() => {
    if (!sending) return;
    let stale = false;
    const { token } = sending;
    post('scan', { token }).then(async (res) => {
      const answer = res?.ok || res?.status === 401 ? await res.json().catch(() => undefined) : undefined;
      if (stale) return;
      setSending(undefined);
      scrollTo(0, 0);
      if (res?.status === 401) setScanned({ token, botUsername: answer?.botUsername ?? null });
      else if (answer) setScanned({ messages: answer.messages });
      else return setScanned({ token, failed: true });
      clearAddress(SCAN + token);
      if (!res?.ok) return;
      setLink(undefined); // signed in after all, whatever became of a link
      setRefused(false);
      pollNow.current();
    });
    return () => {
      stale = true;
    };
  }, [sending]);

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
      const res = await fetch('/api/play/state', { signal: AbortSignal.timeout?.(POLL_MS) }).catch(() => undefined);
      const arrived = Date.now();
      const answer: Player | ({ joined: true } & PlayerView) | undefined = res?.ok ? await res.json().catch(() => undefined) : undefined;
      const refusal = await refusalOf(res, yes.current.missed);
      if (mine !== run || (res?.status === 401 && Date.now() < yes.current.trustUntil)) return;
      if (answer?.joined) yes.current.missed = false;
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
    pollNow.current = follow;
    document.addEventListener('visibilitychange', follow);
    document.addEventListener('pointerup', stayAwake); // an iPhone may refuse a lock that no tap asked for
    return () => {
      run++;
      clearInterval(timer);
      pollNow.current = () => {};
      document.removeEventListener('visibilitychange', follow);
      document.removeEventListener('pointerup', stayAwake);
      lock?.release();
    };
  }, [link, refused]);

  if (sending && !scanned) return <p role="status">Reporting your scan, 47. Hold on.</p>;
  if (scanned && 'botUsername' in scanned)
    return (
      <>
        <p role="alert">This browser isn't signed in. If they're your Target, take them to HQ.</p>
        {scanned.botUsername && (
          <a className="yes" href={`https://t.me/${scanned.botUsername}?start=${encodeURIComponent(scanned.token)}`}>
            Open in Telegram
          </a>
        )}
      </>
    );
  return (
    <>
      {scanned && 'messages' in scanned && (
        <section className="scanned" role="alert">
          {scanned.messages.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
          <button type="button" onClick={() => setScanned(undefined)}>
            Close
          </button>
        </section>
      )}
      {scanned && 'failed' in scanned && (
        <section className="scanned" role="alert">
          <p>That scan didn't get through</p>
          <button type="button" className="yes" disabled={!!sending} onClick={() => setSending({ token: scanned.token })}>
            Try again
          </button>
          <p>or take them to HQ</p>
        </section>
      )}
      {lost && !(screen && 'text' in screen) && (
        <p className="lost" role="status">
          Connection lost. This may be out of date.
        </p>
      )}
      <Shown screen={screen} lost={lost} scan={scanned ?? sending} yes={yes} tryAgain={() => setAttempt((n) => n + 1)} refuse={(text) => setScreen({ text })} />
    </>
  );
}

// scan: the latest scan or its answer, a new object at each step.
function Shown({ screen, lost, scan, yes, tryAgain, refuse }: { screen?: Screen; lost: boolean; scan?: object; yes: RefObject<Yes>; tryAgain: () => void; refuse: (text: string) => void }) {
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
  if ('view' in screen) return <Game {...screen} lost={lost} scan={scan} refuse={refuse} />;
  return <IsThisYou key={screen.player.entryId} player={screen.player} yes={yes} refuse={refuse} />;
}

const openModal = (dialog: HTMLDialogElement | null) => dialog?.showModal?.(); // one function, so it runs once per dialog. Missing before iOS 15.4: the CSS alone fills the screen then

// The game screen (spec, Game screen), top to bottom.
function Game({ view, offset, lost, scan, refuse }: { view: PlayerView; offset: number; lost: boolean; scan?: object; refuse: (text: string) => void }) {
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState<Code & { openedAt: number }>(); // open, full screen
  const [asking, setAsking] = useState(false);
  const [noCode, setNoCode] = useState(''); // why the last tap gave none
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => setNoCode(''), [view.status]); // "Nobody is fair game" is out of date once play goes on
  useEffect(() => setCode(undefined), [scan]); // so the scan's result is seen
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
    setCode({ ...answer, openedAt: Date.now() });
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
        <dialog
          className="code"
          aria-label="Your code"
          ref={openModal}
          onClose={() => setCode(undefined)}
          onClick={() => Date.now() - code.openedAt >= DOUBLE_TAP_MS && setCode(undefined)}
        >
          <img src={code.qr} alt="QR code for your Hitman to scan" />
          <div className="burns">
            <span className="timer">{left(code.expiresAt)}</span>
            <button type="button">Close</button>
          </div>
          {lost && (
            <p className="lost" role="status">
              Connection lost
            </p>
          )}
          {messages(view.messages.filter((m) => m.at >= code.expiresAt - CODE_LIFETIME_MS))}
          <p>{code.caption}</p>
        </dialog>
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

function IsThisYou({ player, yes, refuse }: { player: Player; yes: RefObject<Yes>; refuse: (text: string) => void }) {
  const [notMe, setNotMe] = useState(false);
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState(false);
  const [brokenPhoto, setBrokenPhoto] = useState<number | null>(null); // the photoAt of one that did not load; a retake is tried

  // After a Yes that succeeds the button stays disabled until a poll says joined: the live cache may be a moment behind.
  async function join() {
    setJoining(true);
    setFailed(false);
    yes.current.trustUntil = Infinity;
    const res = await post('join');
    yes.current.trustUntil = res?.ok ? Date.now() + CATCH_UP_MS : 0;
    if (res?.ok) return;
    const refusal = await refusalOf(res, yes.current.missed);
    if (refusal) return refuse(refusal);
    yes.current.missed = true;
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
