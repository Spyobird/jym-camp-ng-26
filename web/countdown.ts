// Times are epoch milliseconds. offset = server time minus this browser's time when the response arrived,
// so browserNow + offset is the server's now even on a laptop whose clock is wrong.
export const timeLeft = (endsAt: number, browserNow: number, offset: number) => endsAt - (browserNow + offset);

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
