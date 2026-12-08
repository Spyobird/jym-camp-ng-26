import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { mmss, timeLeft } from './countdown.ts';
import type { BoardView } from '../src/engine/board.ts';

const POLL_MS = 3000;

// Clock-first layout (spec, TV board: Layout regions).
function Board() {
  const [view, setView] = useState<BoardView>();
  const [offset, setOffset] = useState(0); // server time minus this laptop's time
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    // A failed fetch keeps the last view counting down and shows "connection lost"; the next good one clears it.
    async function load() {
      try {
        const res = await fetch('/api/board', { signal: AbortSignal.timeout(POLL_MS) });
        const arrived = Date.now();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const next: BoardView = await res.json();
        setOffset(next.serverTime - arrived);
        setView(next);
        setLost(false);
      } catch {
        setLost(true);
      }
    }
    load();
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  const left = (endsAt: number) => mmss(timeLeft(endsAt, now, offset));
  const roundLeft = view?.roundEndsAt != null ? left(view.roundEndsAt) : view?.roundTimeLeft != null ? mmss(view.roundTimeLeft) : null;

  return (
    <div className="board">
      <header className="top-strip">
        <span className="mode">{view?.mode ?? 'Night Game'}</span>
        {view?.zones && (
          <ul className="zone-list">
            {view.zones.map((z, i) => (
              <li key={i} className={z.closed ? 'closed' : z.next ? 'next' : undefined}>
                {z.name}
              </li>
            ))}
          </ul>
        )}
        {lost && (
          <span className="lost" role="status">
            connection lost
          </span>
        )}
      </header>
      <main className="main-area">
        <div className="announcement">{view?.announcement && <p>{view.announcement}</p>}</div>
        <div className={view?.timerEndsAt != null ? 'timer' : 'timer stopped'}>{view?.timerEndsAt != null ? left(view.timerEndsAt) : '--:--'}</div>
        <div className="caption">{view?.caption ?? 'clock stopped'}</div>
      </main>
      <aside className="side-column">
        {roundLeft && (
          <div className="round-left">
            <span className="big">{roundLeft}</span> left in the Round
          </div>
        )}
        {view?.countAlive && (
          <div className="round-left">
            <span className="big">{view.countAlive}</span>
          </div>
        )}
        <h2>
          Top Kills {view?.final && <span className="final">final</span>}
        </h2>
        {view?.topKills.length ? (
          <ol className="kills">
            {view.topKills.map((k, i) => (
              <li key={i}>
                <span>{k.name}</span>
                <span>{k.kills}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="no-kills">No Kills yet</p>
        )}
      </aside>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Board />);
