import type { Firestore, QuerySnapshot } from '@google-cloud/firestore';
import type { Config, Death, Game, Participant, Round } from '../engine/round.ts';
import type { Player } from './players.ts';
import type { Entry } from './namelist.ts';
import type { PortalMessage } from './portalMessages.ts';

// The in-memory copy the admin panel and the board are served from (spec, Live updates).
// round is the current Round, which between Rounds is the last one, Ended. names and players hold every player, on the Roster or not.
export type LiveState = Game & {
  roundId?: string;
  names: Record<string, string>;
  players: Record<string, Player>;
  deaths: Record<string, Death>;
  namelist: Record<string, Entry>;
  portalMessages: Record<string, { messages: PortalMessage[] }>; // by player ID
};
// ready: resolves once players and namelist have loaded (or failed to), so a bot reply at boot is not judged against an empty cache.
export type Live = { state(): LiveState; ready?: Promise<unknown> };

const byId = <T>(s: QuerySnapshot) => Object.fromEntries(s.docs.map((d) => [d.id, d.data() as T]));

// Firestore listeners on config/current, the current Round, its participants and deaths, players, namelist and portalMessages.
// They follow currentRoundId to a new Round. Writes still go through runCommand; the listeners bring them back.
// Empty until the first snapshots arrive, a moment after boot.
export function liveCache(db: Firestore): Live {
  let state: LiveState = { participants: {}, roster: [], names: {}, players: {}, deaths: {}, namelist: {}, portalMessages: {} };
  let stopRound = () => {};

  db.doc('config/current').onSnapshot((s) => {
    const config = s.data() as Config | undefined;
    const roundId = config?.currentRoundId ?? config?.lastRoundId; // between Rounds, the last Ended one
    if (roundId === state.roundId) {
      state = { ...state, config };
      return;
    }
    stopRound();
    state = { ...state, config, roundId, round: undefined, participants: {}, deaths: {} };
    stopRound = () => {};
    if (!roundId) return;
    const stops = [
      db.doc(`rounds/${roundId}`).onSnapshot((s) => (state = { ...state, round: s.data() as Round | undefined }), console.error),
      db.collection(`rounds/${roundId}/participants`).onSnapshot((s) => (state = { ...state, participants: byId<Participant>(s) }), console.error),
      db.collection(`rounds/${roundId}/deaths`).onSnapshot((s) => (state = { ...state, deaths: byId<Death>(s) }), console.error),
    ];
    stopRound = () => stops.forEach((stop) => stop());
  }, console.error);

  const playersLoaded = Promise.withResolvers<void>();
  const namelistLoaded = Promise.withResolvers<void>();
  const failed = (done: () => void) => (err: Error) => (console.error(err), done()); // a failed listener must not hang the bot

  db.collection('players').onSnapshot((s) => {
    const players = byId<Player>(s);
    state = {
      ...state,
      players,
      names: Object.fromEntries(Object.entries(players).flatMap(([id, p]) => (p.name ? [[id, p.name]] : []))),
      roster: Object.entries(players).flatMap(([id, p]) => (p.onRoster ? [{ id, name: p.name, chatId: p.chatId, entryId: p.entryId ?? undefined }] : [])),
    };
    playersLoaded.resolve();
  }, failed(playersLoaded.resolve));

  db.collection('namelist').onSnapshot((s) => ((state = { ...state, namelist: byId<Entry>(s) }), namelistLoaded.resolve()), failed(namelistLoaded.resolve));

  db.collection('portalMessages').onSnapshot((s) => (state = { ...state, portalMessages: byId<{ messages: PortalMessage[] }>(s) }), console.error);

  return { state: () => state, ready: Promise.all([playersLoaded.promise, namelistLoaded.promise]) };
}
