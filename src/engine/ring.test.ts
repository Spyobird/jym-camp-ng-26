import { describe, expect, it } from 'vitest';
import { hitmanOf, newAssignments, removeFromRing, reshuffle, targetOf, updateRecentHitmen } from './ring.ts';
import type { Ring } from './ring.ts';

// mulberry32: a small seeded rng in [0, 1).
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const targetsOf = (ring: Ring) =>
  Object.fromEntries(ring.flatMap((id) => (targetOf(ring, id) ? [[id, targetOf(ring, id)!]] : [])));
const keepers = (ring: Ring, previous: Record<string, string>) =>
  ring.filter((id) => previous[id] !== undefined && previous[id] === targetOf(ring, id));
// A cyclic order as a string, rotated to start at the smallest id.
const canonical = (ring: Ring) => {
  const i = ring.indexOf([...ring].sort()[0]);
  return [...ring.slice(i), ...ring.slice(0, i)].join(',');
};

describe('targetOf and hitmanOf', () => {
  it('give none in a ring of one or when the player is not in the ring', () => {
    expect(targetOf(['a'], 'a')).toBeUndefined();
    expect(hitmanOf(['a'], 'a')).toBeUndefined();
    expect(targetOf(['a', 'b'], 'z')).toBeUndefined();
  });
  it('make a ring of two hunt each other', () => {
    expect([targetOf(['a', 'b'], 'a'), hitmanOf(['a', 'b'], 'a')]).toEqual(['b', 'b']);
  });
});

describe('reshuffle', () => {
  it('never makes a player their own Target, sizes 1 to 50', () => {
    const rng = seeded(1);
    for (let n = 1; n <= 50; n++) {
      const players = ids(n);
      for (const previous of [{}, targetsOf(players)]) {
        const ring = reshuffle(players, previous, rng);
        expect([...ring].sort()).toEqual([...players].sort());
        for (const id of ring) expect(targetOf(ring, id)).not.toBe(id);
      }
    }
  });

  it('two players hunt each other, both keeping their previous Target', () => {
    const ring = reshuffle(['a', 'b'], { a: 'b', b: 'a' }, seeded(2));
    expect(targetOf(ring, 'a')).toBe('b');
    expect(targetOf(ring, 'b')).toBe('a');
  });

  it('three players from one three-cycle always get the reverse cycle', () => {
    const rng = seeded(3);
    for (let i = 0; i < 200; i++) {
      expect(canonical(reshuffle(['a', 'b', 'c'], { a: 'b', b: 'c', c: 'a' }, rng))).toBe('a,c,b');
    }
  });

  it('three players with no keep-free order get the fewest keeps, each such order appearing', () => {
    // a and b came from a ring of two; c just joined. Both orders keep exactly one.
    const previous = { a: 'b', b: 'a' };
    const rng = seeded(4);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const ring = reshuffle(['a', 'b', 'c'], previous, rng);
      expect(keepers(ring, previous)).toHaveLength(1);
      seen.add(canonical(ring));
    }
    expect(seen).toEqual(new Set(['a,b,c', 'a,c,b']));
  });

  it('sizes 4 to 50 with previous Targets: nobody keeps their Target', () => {
    const rng = seeded(5);
    for (let n = 4; n <= 50; n++) {
      const previous = targetsOf(reshuffle(ids(n), {}, rng));
      for (let i = 0; i < 20; i++) expect(keepers(reshuffle(ids(n), previous, rng), previous)).toEqual([]);
    }
  });

  it('places players with no previous Target freely', () => {
    // Only p0 is constrained; p1 (just joined) lands in every position relative to p0 over many draws.
    const rng = seeded(6);
    const targetsOfP1 = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const ring = reshuffle(ids(5), { p0: 'p2' }, rng);
      expect(targetOf(ring, 'p0')).not.toBe('p2');
      targetsOfP1.add(targetOf(ring, 'p1')!);
    }
    expect(targetsOfP1).toEqual(new Set(['p0', 'p2', 'p3', 'p4']));
  });
});

describe('removeFromRing', () => {
  it('ring of one: empty result, no inheritance', () => {
    expect(removeFromRing(['a'], 'a')).toEqual({ ring: [], hitmanId: undefined, inheritedTargetId: undefined });
  });
  it('ring of two: the Hitman inherits no Target', () => {
    expect(removeFromRing(['a', 'b'], 'b')).toEqual({ ring: ['a'], hitmanId: 'a', inheritedTargetId: undefined });
  });
  it('ring of three: the Hitman inherits the Target', () => {
    expect(removeFromRing(['a', 'b', 'c'], 'b')).toEqual({ ring: ['a', 'c'], hitmanId: 'a', inheritedTargetId: 'c' });
  });
  it('ring of n: the Hitman inherits the Target, wrapping round the array', () => {
    const r = removeFromRing(ids(10), 'p0');
    expect(r).toMatchObject({ hitmanId: 'p9', inheritedTargetId: 'p1' });
    expect(r.ring).toEqual(ids(10).slice(1));
  });
  it("Hal leaving makes Hal's Hitman Xan's Hitman", () => {
    const { ring } = removeFromRing(['gus', 'hal', 'xan', 'yen'], 'hal');
    expect(hitmanOf(ring, 'xan')).toBe('gus');
  });
  it('worked case: after the 5:00 Rotation, removing Ben gives Cal the Target Dee', () => {
    const afterTick = ['ana', 'eve', 'cal', 'ben', 'dee']; // Ana pulled Ben at 4:50; the tick gave Ben Hitman Cal, Target Dee.
    expect([hitmanOf(afterTick, 'ben'), targetOf(afterTick, 'ben')]).toEqual(['cal', 'dee']);
    const r = removeFromRing(afterTick, 'ben');
    expect(r).toMatchObject({ hitmanId: 'cal', inheritedTargetId: 'dee' });
    expect(targetOf(r.ring, 'ana')).toBe('eve');
  });
});

describe('newAssignments', () => {
  it('a repair gives only the inherited assignment', () => {
    const old = ['a', 'b', 'c', 'd'];
    expect(newAssignments(old, removeFromRing(old, 'b').ring, 7)).toEqual([{ hitmanId: 'a', targetId: 'c', rotation: 7 }]);
  });
  it('a tick with an empty old ring gives every assignment', () => {
    expect(newAssignments([], ['a', 'b'], 3)).toEqual([
      { hitmanId: 'a', targetId: 'b', rotation: 3 },
      { hitmanId: 'b', targetId: 'a', rotation: 3 },
    ]);
  });
});

describe('updateRecentHitmen', () => {
  it('keeps the current Rotation and the two before, dropping older ones', () => {
    let entries = [1, 2, 3, 4].map((rotation) => ({ hitmanId: `h${rotation}`, rotation }));
    entries = updateRecentHitmen(entries, 'h5', 5, 5);
    expect(entries.map((e) => e.rotation)).toEqual([3, 4, 5]);
  });
  it('records a mid-Rotation inheritance under the current Rotation', () => {
    const entries = updateRecentHitmen([{ hitmanId: 'cal', rotation: 5 }], 'gus', 5, 5);
    expect(entries).toEqual([
      { hitmanId: 'cal', rotation: 5 },
      { hitmanId: 'gus', rotation: 5 },
    ]);
  });
});
