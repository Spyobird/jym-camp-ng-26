import { createRoot } from 'react-dom/client';

// Clock-first layout (spec, TV board: Layout regions). Empty until the board ticket fills it.
function Board() {
  return (
    <div className="board">
      <header className="top-strip" />
      <main className="main-area">
        <div className="announcement" />
        <div className="timer">--:--</div>
        <div className="caption" />
      </main>
      <aside className="side-column">
        <h2>Top Kills</h2>
      </aside>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Board />);
