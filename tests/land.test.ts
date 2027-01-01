import { describe, expect, it } from 'vitest';
import { WORLD_RADIUS } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { HOME, LAND_X, LAND_Z, landAt, placeOf, REGIONS, settle, spotIn, type RegionKind } from '../src/core/land.ts';
import { natural } from '../src/core/ground.ts';
import { scenery, SIGHT, triangles } from '../src/core/scenery.ts';
import { meadow } from '../src/core/plants.ts';
import { World } from '../src/core/world.ts';
import { History } from '../src/app/history.ts';
import { merge } from '../src/app/merge.ts';
import { pack, unpack } from '../src/app/save.ts';

const grid: { x: number; z: number; h: number; kind: RegionKind | 'water' }[] = [];
for (let x = -LAND_X; x <= LAND_X; x += 16) for (let z = -LAND_Z; z <= LAND_Z; z += 16) grid.push({ x, z, ...landAt(x, z) });
const dry = grid.filter((p) => p.kind !== 'water'), of = (k: string) => grid.filter((p) => p.kind === k);
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
const KINDS = Object.keys(REGIONS) as RegionKind[];

describe('the land', () => {
  it('is always the same', () => { for (const p of grid.slice(0, 500)) expect(landAt(p.x, p.z)).toEqual({ h: p.h, kind: p.kind }); });
  it('has every kind of region, each big enough to build in, and sea all around', () => {
    expect(KINDS.length).toBeGreaterThanOrEqual(8);
    for (const k of KINDS) expect(of(k).length / dry.length, k).toBeGreaterThan(0.02);
    for (const p of grid) if (Math.abs(p.x) > LAND_X - 30 || Math.abs(p.z) > LAND_Z - 30) expect(p.kind).toBe('water');
    expect(dry.length / grid.length).toBeGreaterThan(0.4);
  });
  it('follows the rules of real country', () => {
    // Cold in the north, hot in the south.
    const z = (k: string) => mean(of(k).map((p) => p.z));
    expect(z('snow')).toBeLessThan(z('pines') - 50); expect(z('pines')).toBeLessThan(z('meadow') - 50); expect(z('meadow')).toBeLessThan(z('desert') - 50); expect(z('forest')).toBeLessThan(z('jungle') - 50);
    // The wind brings rain from the west; behind the mountains it is dry.
    const x = (k: string) => mean(of(k).map((p) => p.x));
    expect(x('jungle')).toBeLessThan(x('savanna')); expect(x('savanna')).toBeLessThan(x('desert'));
    // Mountains are the highest, beaches lie low by the water.
    for (const k of KINDS) if (k !== 'mountains') expect(mean(of(k).map((p) => p.h)), k).toBeLessThan(mean(of('mountains').map((p) => p.h)) / 2);
    for (const p of of('coast')) { let near = false; for (let a = 0; a < 16 && !near; a++) for (const r of [20, 45, 80, 120]) near ||= landAt(p.x + r * Math.cos(a / 2.546), p.z + r * Math.sin(a / 2.546)).kind === 'water'; expect(near, `${p.x}, ${p.z}`).toBe(true); }
  });
  it('never has snow lie next to the desert or the jungle', () => {
    for (const p of of('snow')) for (const [a, b] of [[32, 0], [-32, 0], [0, 32], [0, -32]]) expect(['desert', 'jungle', 'savanna']).not.toContain(landAt(p.x + a, p.z + b).kind);
  });
  it('has no cliffs that jump', () => { for (const p of grid) for (const [a, b] of [[1, 0], [0, 1]]) expect(Math.abs(landAt(p.x + a, p.z + b).h - p.h)).toBeLessThan(2.5); });
  it('finds dry ground near any point, and a spot in every region', () => {
    for (let i = 0; i < 400; i++) { const q = settle(-LAND_X * 1.1 + ((i * 97) % 440) / 200 * LAND_X, -LAND_Z * 1.1 + ((i * 61) % 440) / 200 * LAND_Z); expect(landAt(...q).kind).not.toBe('water'); expect(settle(...q)).toEqual(q); }
    for (const k of KINDS) { const q = spotIn(k); expect(landAt(...q).kind).toBe(k); expect(settle(...q)).toEqual(q); }
    expect(landAt(...HOME).kind).toBe('meadow'); expect(settle(...HOME)).toEqual(HOME);
  });
});

describe('the scenery around the board', () => {
  const spots: Pt[] = [HOME, ...KINDS.map(spotIn), ...Array.from({ length: 12 }, (_, i): Pt => settle(((i * 517) % 2000) - 1000, ((i * 331) % 1300) - 650))];
  it('is the land of the map, seen from that place', () => {
    for (const p of spots) { const s = scenery(p), far = []; for (let i = 0; i < s.ground.x.length; i++) { const r = Math.hypot(s.ground.x[i], s.ground.z[i]); if (r > 260) far.push(Math.abs(s.ground.y[i] + s.level - landAt(p[0] + s.ground.x[i], p[1] + s.ground.z[i]).h)); } expect(far.length).toBeGreaterThan(500); expect(Math.max(...far)).toBeLessThan(1e-3); }
  });
  it('leaves the board free, and never comes between it and someone looking on', () => {
    for (const p of spots) {
      const s = scenery(p), board = natural(p); let top = 0;
      for (let a = 0; a < 6.28; a += 0.02) for (let r = 0; r <= WORLD_RADIUS + 2; r += 0.5) top = Math.max(top, board(r * Math.cos(a), r * Math.sin(a)));
      for (let i = 0; i < s.ground.x.length; i++) { const r = Math.hypot(s.ground.x[i], s.ground.z[i]); if (r < WORLD_RADIUS + 2) expect(s.ground.y[i]).toBeLessThan(board(s.ground.x[i], s.ground.z[i])); else if (r < WORLD_RADIUS + 86) expect(s.ground.y[i]).toBeLessThan(top + 0.09 * (r - WORLD_RADIUS)); }
      for (const t of s.growth) expect(Math.hypot(t.x, t.z)).toBeGreaterThan(WORLD_RADIUS + 8);
      expect(s.water).toBeLessThan(-0.5);
    }
  });
  it('fills the view: something to see on every side, and nothing grows in water', () => {
    for (const p of spots) {
      const s = scenery(p), R = Math.max(...s.ground.x); expect(R).toBeGreaterThan(SIGHT - 1);
      for (const t of s.growth) { expect(t.y).toBeGreaterThan(s.water); expect(Number.isFinite(t.y + t.size + t.turn)).toBe(true); }
    }
    for (const [k, grows] of [['forest', 'leafy'], ['pines', 'fir'], ['snow', 'fir'], ['jungle', 'palm'], ['desert', 'cactus'], ['savanna', 'acacia'], ['mountains', 'rock']] as const) {
      const n = scenery(spotIn(k)).growth.filter((t) => t.kind === grows).length; expect(n, k).toBeGreaterThan(20);
    }
  });
  // Found in the forty-second review.
  it('everything that grows stands on the ground as it is drawn', () => {
    for (const p of [[187, 382], [92, 557], [-218, -112], [192, -426], HOME] as Pt[]) {
      const { ground: { x, y, z }, growth } = scenery(p), tri = triangles(); let seen = 0;
      for (const t of growth.filter((_, i) => i % 4 === 0)) for (let k = 0; k < tri.length; k += 3) {
        const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]], d = (z[b] - z[c]) * (x[a] - x[c]) + (x[c] - x[b]) * (z[a] - z[c]), u = ((z[b] - z[c]) * (t.x - x[c]) + (x[c] - x[b]) * (t.z - z[c])) / d, v = ((z[c] - z[a]) * (t.x - x[c]) + (x[a] - x[c]) * (t.z - z[c])) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const over = t.y - (u * y[a] + v * y[b] + (1 - u - v) * y[c]); expect(over).toBeLessThan(0.02); expect(over).toBeGreaterThan(-0.3); seen++; break;
      }
      expect(seen).toBeGreaterThan(growth.length / 5);
    }
  });
  it('a river beside the village on the map is there in the view', () => {
    let wet = 0, shown = 0;
    for (const at of [[-560, -35], [-700, -10], [420, 90], [700, 50], [1015, -21], [-150, 480]]) {
      const p = settle(at[0], at[1]), { ground: { x, y, z }, water } = scenery(p);
      for (let i = 0; i < x.length; i++) { const r = Math.hypot(x[i], z[i]); if (r > 64 && r < 130 && landAt(p[0] + x[i], p[1] + z[i]).h < -0.8) { wet++; if (y[i] < water) shown++; } }
    }
    expect(wet).toBeGreaterThan(100); expect(shown / wet).toBeGreaterThan(0.9);
  });
  it('is the same every time, and quick', () => {
    const a = JSON.stringify(scenery(spotIn('pines'))); const t = performance.now(); scenery([HOME[0] + 1, HOME[1]]); expect(performance.now() - t).toBeLessThan(250); expect(JSON.stringify(scenery(spotIn('pines')))).toBe(a);
  });
});

describe('a village in a region', () => {
  const built = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
  const at = (k: RegionKind) => ({ ...emptyDoc(7), place: spotIn(k) });
  it('starts at home, in the meadows, just as before', () => { expect(placeOf(emptyDoc(7))).toEqual(HOME); expect(meadow(7)).toBe(meadow(7, 'meadow')); });
  it('has little grass in the desert and the snow, and much in the meadows', () => {
    const n = (k: RegionKind) => meadow(7, k).grass.x.length;
    expect(n('desert')).toBeLessThan(n('meadow') / 5); expect(n('snow')).toBeLessThan(n('meadow') / 3); expect(n('desert')).toBeGreaterThan(0);
    const w = built(emptyDoc(7)); w.setDoc(at('desert')); const fresh = built(at('desert'));
    expect(w.plants()).toEqual(fresh.plants()); w.setDoc(emptyDoc(7)); expect(w.plants()).toEqual(built(emptyDoc(7)).plants());
  });
  it('keeps every wall when it moves', () => {
    const d = addWall(emptyDoc(7), [[0, 0], [6, 0]], false), a = built(d), b = built({ ...d, place: spotIn('snow') });
    expect(b.stones()).toEqual(a.stones());
  });
  it('is kept in a save, step by step; old saves are at home', () => {
    const h = new History(emptyDoc(7)); h.push(at('desert')); h.push(addWall(h.doc, [[0, 0], [5, 0]], false)); h.push({ ...h.doc, place: spotIn('jungle') });
    const g = unpack(pack(h))!; expect(g.steps).toEqual(h.steps); expect(pack(g)).toBe(pack(h));
    const back = new History(emptyDoc(7)); back.push(at('snow')); back.push({ ...back.doc, place: undefined }); expect(unpack(pack(back))!.steps.map(placeOf)).toEqual([HOME, spotIn('snow'), HOME]);
    expect(pack(new History(emptyDoc(7)))).not.toContain('place');
  });
  it('refuses a save with a place in the sea or off the map', () => {
    for (const p of [[LAND_X, LAND_Z], [1e9, 0], [0], 'x', [null, 2]]) expect(unpack(JSON.stringify({ app: 'hearthdoodle', version: 1, seed: 7, at: 1, steps: [{ next: 1, place: p }] }))).toBeNull();
  });
  it('merges: the window that moved decides', () => {
    const base = emptyDoc(7), moved = at('snow'), built = addWall(base, [[0, 0], [5, 0]], false);
    for (const m of [merge(base, moved, built), merge(base, built, moved)]) { expect(placeOf(m)).toEqual(spotIn('snow')); expect(m.walls).toHaveLength(1); }
  });
});
