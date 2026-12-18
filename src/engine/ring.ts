// The ring of players In ring: each player's Target is the next id (cyclic), their Hitman the previous one.
export type Ring = readonly string[];

export type Assignment = { hitmanId: string; targetId: string; rotation: number };

export type RecentHitman = { hitmanId: string; rotation: number };

export function targetOf(ring: Ring, playerId: string): string | undefined {
  const i = ring.indexOf(playerId);
  return i === -1 || ring.length < 2 ? undefined : ring[(i + 1) % ring.length];
}

export function hitmanOf(ring: Ring, playerId: string): string | undefined {
  const i = ring.indexOf(playerId);
  return i === -1 || ring.length < 2 ? undefined : ring[(i - 1 + ring.length) % ring.length];
}

function keeps(ring: Ring, previousTargets: Readonly<Record<string, string>>): number {
  return ring.filter((id) => previousTargets[id] !== undefined && previousTargets[id] === targetOf(ring, id)).length;
}

function shuffle(players: Ring, rng: () => number): string[] {
  const ring = [...players];
  for (let i = ring.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ring[i], ring[j]] = [ring[j], ring[i]];
  }
  return ring;
}

const MAX_DRAWS = 10_000;

// previousTargets maps a player to the Target they held just before the tick; players absent from it are unconstrained.
export function reshuffle(players: Ring, previousTargets: Readonly<Record<string, string>>, rng: () => number): string[] {
  if (players.length <= 3) {
    // Every cyclic order of up to three players; pick uniformly among those with the fewest keeps.
    const [a, b, c] = players;
    const orders = players.length === 3 ? [[a, b, c], [a, c, b]] : [[...players]];
    const fewest = Math.min(...orders.map((o) => keeps(o, previousTargets)));
    const best = orders.filter((o) => keeps(o, previousTargets) === fewest);
    return best[Math.floor(rng() * best.length)];
  }
  // A uniform permutation read as a cycle is a uniform cyclic order; rejection keeps it uniform among zero-keep orders.
  for (let draw = 0; draw < MAX_DRAWS; draw++) {
    const ring = shuffle(players, rng);
    if (keeps(ring, previousTargets) === 0) return ring;
  }
  // Unreachable for previous Targets taken from the ring's loops: with 4+ players each forbids one successor and one predecessor, so a zero-keep order exists.
  throw new Error(`reshuffle: no zero-keep order found in ${MAX_DRAWS} draws`);
}

// The loop a player is in. A Deathmatch Round with the Top ring split holds it as the first topCount ids of round.ring, the
// rest loop after it; with no topCount the ring is one loop. A player not in the ring gets the rest loop, where they have no Target.
export function loopOf({ ring, topCount = 0 }: { ring: Ring; topCount?: number }, playerId: string): Ring {
  const i = ring.indexOf(playerId);
  return i !== -1 && i < topCount ? ring.slice(0, topCount) : ring.slice(topCount);
}

// The Rotation's draw. With topRingSize above 0 and at least splitAt players, the topRingSize players with the most Kills (ties
// drawn at random) form the Top ring and the rest a second loop, each reshuffled on its own; otherwise one loop, topCount 0.
export function drawRing(
  players: Ring,
  kills: (playerId: string) => number,
  { topRingSize = 0, topRingSplitAt = 0 }: { topRingSize?: number; topRingSplitAt?: number },
  previousTargets: Readonly<Record<string, string>>,
  rng: () => number,
): { ring: string[]; topCount: number } {
  if (topRingSize === 0 || players.length < topRingSplitAt) return { ring: reshuffle(players, previousTargets, rng), topCount: 0 };
  const ranked = shuffle(players, rng).sort((a, b) => kills(b) - kills(a)); // sort is stable: the shuffle breaks ties
  const top = reshuffle(ranked.slice(0, topRingSize), previousTargets, rng);
  return { ring: [...top, ...reshuffle(ranked.slice(topRingSize), previousTargets, rng)], topCount: top.length };
}

export function removeFromRing(
  ring: Ring,
  playerId: string,
): { ring: string[]; hitmanId: string | undefined; inheritedTargetId: string | undefined } {
  const hitmanId = hitmanOf(ring, playerId);
  const next = ring.filter((id) => id !== playerId);
  return { ring: next, hitmanId, inheritedTargetId: hitmanId === undefined ? undefined : targetOf(next, hitmanId) };
}

// The assignments in newRing that were not in oldRing. At a Rotation tick pass [] as oldRing, so every assignment,
// kept ones included, is recorded under the new Rotation.
export function newAssignments(oldRing: Ring, newRing: Ring, rotation: number): Assignment[] {
  return newRing
    .filter((id) => targetOf(newRing, id) !== undefined && targetOf(newRing, id) !== targetOf(oldRing, id))
    .map((hitmanId) => ({ hitmanId, targetId: targetOf(newRing, hitmanId)!, rotation }));
}

// Entries are kept on the Target's participant record, for the HQ entry choices.
export function updateRecentHitmen(
  entries: readonly RecentHitman[],
  hitmanId: string,
  rotation: number,
  currentRotation: number,
): RecentHitman[] {
  const known = entries.some((e) => e.hitmanId === hitmanId && e.rotation === rotation);
  return [...entries, ...(known ? [] : [{ hitmanId, rotation }])].filter((e) => e.rotation >= currentRotation - 2);
}
