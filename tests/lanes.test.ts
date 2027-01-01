// Paths of stepping stones and roads of brick.
import { describe, expect, it } from 'vitest';
import { merge } from '../src/app/merge.ts';
import { History } from '../src/app/history.ts';
import { pack, unpack } from '../src/app/save.ts';
import { WORLD_RADIUS } from '../src/core/constants.ts';
import { addLane, addWall, emptyDoc, removeLane, type Doc, type LaneKind, type Pt } from '../src/core/doc.ts';
import { distSeg2 } from '../src/core/geom.ts';
import { dragLane, LANES, laneAt, strokeToLane, type PavingPiece as Piece } from '../src/core/lanes.ts';
import { World } from '../src/core/world.ts';
import { arc, line, mulberry, type P } from './helpers.ts';
import { village } from './village.ts';

const lane = (d: Doc, kind: LaneKind, s: P[]) => { const p = strokeToLane(s); return p ? addLane(d, kind, p.pts, p.closed) : d; };
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const corners = (q: Piece): Pt[] => q.kind === 'path' ? Array.from({ length: 12 }, (_, i): Pt => [q.x + q.r * Math.cos(i * 0.5236), q.z + q.r * Math.sin(i * 0.5236)])
  : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Pt => [q.x + a * q.long * Math.cos(q.turn) - b * q.wide * Math.sin(q.turn), q.z + a * q.long * Math.sin(q.turn) + b * q.wide * Math.cos(q.turn)]);
/** Do two convex outlines overlap by more than a hair? */
function overlap(a: Pt[], b: Pt[]): boolean {
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < p.length; i++) {
    const [x, z] = p[i], [u, v] = p[(i + 1) % p.length], l = Math.hypot(u - x, v - z), n = [(v - z) / l, (x - u) / l];
    if (Math.min(...q.map((c) => (c[0] - x) * n[0] + (c[1] - z) * n[1])) > -0.001) return false;
  }
  return true;
}
function clashes(all: Piece[]): number {
  const grid = new Map<string, Piece[]>();
  let n = 0;
  for (const q of all) {
    const i = Math.floor(q.x), j = Math.floor(q.z);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(o.x - q.x, o.z - q.z) < 0.6 && overlap(corners(o), corners(q))) n++;
    const k = `${i},${j}`; grid.set(k, [...(grid.get(k) ?? []), q]);
  }
  return n;
}
const far = (d: Doc, kind: LaneKind, x: number, z: number) => {
  let best = Infinity;
  for (const l of d.lanes) if (l.kind === kind) for (let i = l.closed ? 0 : 1; i < l.pts.length; i++) { const a = l.pts[(i || l.pts.length) - 1], b = l.pts[i]; best = Math.min(best, distSeg2(x, z, a[0], a[1], b[0], b[1])); }
  return Math.sqrt(best);
};
const scribble = (r: () => number): P[] => { let x = r() * 16 - 8, z = r() * 16 - 8, a = r() * 6.28, t = 0; return Array.from({ length: 60 }, (): P => { t += (r() - 0.5) * 0.2; t *= 0.9; a += t; x += Math.cos(a) * 0.15; z += Math.sin(a) * 0.15; return [x, z]; }); };
const scene = (w: World) => JSON.stringify([w.paving().map((q) => JSON.stringify(q)).sort(), w.plants().map((q) => JSON.stringify(q)).sort()]);

describe('paths and brick roads', () => {
  it('a stroke, straight or curved, becomes a road that follows it and has no holes', () => {
    for (const kind of ['path', 'brick'] as const) for (const s of [line(-5, 0, 5, 2), arc(0, 0, 4, 0, 4.5), line(0, -6, 0, 6)]) {
      const d = lane(emptyDoc(7), kind, s), all = build(d).paving();
      expect(d.lanes).toHaveLength(1);
      expect(all.length).toBeGreaterThan(30);
      // Wherever you step on the middle of the road, there is a stone or brick at your feet.
      for (const [x, z] of s) expect(Math.min(...all.map((q) => Math.hypot(q.x - x, q.z - z))), `${kind} ${x} ${z}`).toBeLessThan(kind === 'brick' ? 0.3 : 0.45);
      if (kind === 'brick') {
        // Bricks cover the ground but for the joints.
        const r = mulberry(3); let bare = 0;
        for (let i = 0; i < 1500; i++) { const [x, z] = s[Math.floor(r() * s.length)], X = x + (r() - 0.5) * 0.7, Z = z + (r() - 0.5) * 0.7; if (!all.some((q) => { if (q.kind !== 'brick') return false; const u = Math.abs((X - q.x) * Math.cos(q.turn) + (Z - q.z) * Math.sin(q.turn)), v = Math.abs((Z - q.z) * Math.cos(q.turn) - (X - q.x) * Math.sin(q.turn)); return u < q.long && v < q.wide; })) bare++; }
        expect(bare / 1500).toBeLessThan(0.2);
      }
    }
  });
  it('no two bricks or stones overlap, however roads cross', () => {
    const r = mulberry(5);
    for (let k = 0; k < 12; k++) {
      let d = emptyDoc(k + 1);
      for (let i = 0; i < 6; i++) d = lane(d, r() < 0.5 ? 'path' : 'brick', scribble(r));
      const all = build(d).paving();
      expect(all.length).toBeGreaterThan(100);
      expect(clashes(all), `scene ${k}`).toBe(0);
      for (const q of all) expect(far(d, q.kind, q.x, q.z)).toBeLessThanOrEqual(LANES[q.kind].half + 1e-6);
    }
  });
  it('a crossing looks the same whichever road came first', () => {
    const a = line(-5, 0, 5, 0), b = line(0, -5, 1, 5);
    for (const [p, q] of [['brick', 'brick'], ['path', 'path'], ['brick', 'path']] as const)
      expect(scene(build(lane(lane(emptyDoc(7), p, a), q, b)))).toBe(scene(build(lane(lane(emptyDoc(7), q, b), p, a))));
  });
  it('no grass or flower grows on a road, and it comes back when the road goes', () => {
    const r = mulberry(8), w = new World();
    for (let k = 0; k < 10; k++) {
      const d = lane(lane(emptyDoc(k + 1), 'path', scribble(r)), 'brick', scribble(r));
      w.setDoc(emptyDoc(k + 1)); const before = scene(w), n = w.plants().length;
      w.setDoc(d);
      expect(w.plants().length).toBeLessThan(n);
      for (const q of w.plants()) for (const kind of ['path', 'brick'] as const) expect(far(d, kind, q.x, q.z)).toBeGreaterThan(LANES[kind].half + q.r);
      w.setDoc({ ...d, lanes: [] }); expect(scene(w)).toBe(before);
    }
  });
  it('roads leave walls, roofs and openings alone', () => {
    let d = addWall(emptyDoc(7), [[-3, -3], [3, -3], [3, 3], [-3, 3]], true);
    const key = (w: World) => JSON.stringify([w.stones(), w.roofs().map((q) => [q.outline, [...q.tiles]])]), before = key(build(d));
    d = lane(d, 'brick', line(0, -7, 0, 7));
    const w = build(d); expect(key(w)).toBe(before);
    // It also runs through the house, as a floor.
    expect(w.paving().some((q) => w.enclosed(q.x, q.z))).toBe(true);
  });
  it('the same seed gives the same road, and step by step equals all at once', () => {
    const r = mulberry(11), w = new World();
    let d = emptyDoc(4);
    for (let k = 0; k < 60; k++) {
      const u = r(), ids = d.lanes.map((l) => l.id), id = ids[Math.floor(r() * ids.length)];
      d = u < 0.5 || !ids.length ? lane(d, r() < 0.5 ? 'path' : 'brick', scribble(r)) : u < 0.65 ? removeLane(d, id) : u < 0.85 ? dragLane(d, id, r() * 5, r() * 4 - 2, r() * 4 - 2) : addWall(d, [[r() * 9, r() * 9], [-r() * 9, r() * 9]], false);
      w.setDoc(d);
      if (k % 4 === 3) expect(scene(w) === scene(build(d)), `step ${k}`).toBe(true);
    }
    expect(scene(build(d)) === scene(build({ ...d, seed: 5 }))).toBe(false);
  });
  it('stays on the board, and a stroke too short to mean anything makes none', () => {
    const d = lane(emptyDoc(7), 'brick', line(20, 0, 60, 0));
    for (const [x, z] of d.lanes[0].pts) expect(Math.hypot(x, z)).toBeLessThanOrEqual(WORLD_RADIUS - LANES.brick.half);
    expect(strokeToLane(line(0, 0, 0.1, 0))).toBeNull();
    for (const [x, z] of [[9, 0], [50, 50], [-90, 3]]) for (const s of [0, 5, 100]) { const e = dragLane(d, 1, s, x, z); for (const [p, q] of e.lanes[0].pts) expect(Math.hypot(p, q)).toBeLessThanOrEqual(WORLD_RADIUS); }
  });
  it('can be found under the pointer, moved as a whole, pulled by an end, and taken away', () => {
    const d = lane(lane(emptyDoc(7), 'path', line(-5, 0, 5, 0)), 'brick', line(0, 4, 8, 4));
    expect(laneAt(d, 1, 0.3)?.lane.id).toBe(1); expect(laneAt(d, 1, 4.6)?.lane.id).toBe(2); expect(laneAt(d, 1, 2)).toBeNull();
    const m = dragLane(d, 1, 5, 1, 2).lanes[0].pts;
    expect(m[0]).toEqual([-4, 2]); expect(m[m.length - 1]).toEqual([6, 2]);
    const e = dragLane(d, 1, 0.1, 1, 2).lanes[0].pts;
    expect(e[0]).toEqual([-4, 2]); expect(e[e.length - 1]).toEqual([5, 0]);
    expect(removeLane(d, 1).lanes.map((l) => l.id)).toEqual([2]);
  });
  it('is saved, undone and merged like walls; saves from before roads still open', () => {
    const r = mulberry(21), h = new History(emptyDoc(7));
    for (let k = 0; k < 8; k++) h.push(lane(h.doc, k % 2 ? 'path' : 'brick', scribble(r)));
    h.push(removeLane(h.doc, 3)); h.push(dragLane(h.doc, 2, 4, 1, 1));
    const g = unpack(pack(h))!;
    expect(g.steps).toEqual(h.steps); expect(scene(build(g.doc))).toBe(scene(build(h.doc)));
    while (h.canUndo) h.undo();
    expect(h.doc).toEqual(emptyDoc(7));
    expect(unpack('{"app":"hearthdoodle","version":1,"seed":7,"at":1,"steps":[{"next":2,"add":[{"id":1,"pts":[[0,0],[3,0]],"closed":false}]}]}')!.doc.lanes).toEqual([]);
    expect(unpack(pack(g).replace('"brick"', '"lava"'))).toBeNull();
    const base = lane(emptyDoc(7), 'path', line(0, 0, 5, 0)), mine = lane(base, 'brick', line(0, 3, 5, 3)), theirs = removeLane(lane(base, 'path', line(0, 6, 5, 6)), 1);
    expect(merge(base, mine, theirs).lanes.map((l) => l.kind)).toEqual(['path', 'brick']);
    expect(merge(base, base, theirs)).toBe(theirs);
  });
  it('among 200 walls and 20 roads, drawing, moving or erasing a road takes under 16 ms', () => {
    const r = mulberry(2);
    let d = village();
    for (let k = 0; k < 20; k++) d = lane(d, k % 2 ? 'path' : 'brick', scribble(r));
    const w = build(d), slow: string[] = [];
    for (let k = 0; k < 12; k++) {
      const s = scribble(r), id = d.lanes[k].id;
      for (const [name, e] of [['draw', lane(d, 'brick', s)], ['move', dragLane(d, id, 4, 1, 0.5)], ['erase', removeLane(d, id)]] as const) {
        let best = Infinity;
        for (let i = 0; i < 5; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); }
        if (best >= 16) slow.push(`${name} ${k}: ${best.toFixed(1)}`);
      }
    }
    expect(slow).toEqual([]);
  });
});
