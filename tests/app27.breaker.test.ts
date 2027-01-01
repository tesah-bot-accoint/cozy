// Problems found in the thirty-third review.
import { describe, expect, it } from 'vitest';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { addThing, FIGURE, GREENS, shapeOf, spread, WALKERS } from '../src/core/things.ts';
import { PACE, pose, reroute, strolling, type Stroll } from '../src/core/walkers.ts';
import { World } from '../src/core/world.ts';
import { MODELS } from '../src/render/figures.ts';
import { SHAPES } from '../src/render/greens.ts';
import { distToWalls, mulberry } from './helpers.ts';
import { village } from './village.ts';

const HOUSE: Pt[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };

describe('whole app, thirty-third review', () => {
  it('everything can be drawn while an edit is still being worked out', () => {
    let d = village();
    for (const kind of [...GREENS, ...WALKERS]) d = addThing(d, kind, 0, 20 - d.things.length);
    d = addThing(addWall(d, [[25, 20], [30, 20], [30, 25], [25, 25]], true), 'tree', 27.5, 22.5);
    const w = new World(); w.begin(d);
    let done = false, steps = 0;
    while (!done) { done = w.run(0.01); steps++; for (const t of w.things()) { expect(w.stature(t).size).toBeGreaterThan(0); expect(w.route(t)).toBeDefined(); } }
    expect(steps).toBeGreaterThan(5);
    const all = build(d);
    for (const t of w.things()) { expect(w.stature(t)).toEqual(all.stature(t)); if (WALKERS.includes(t.kind)) expect(w.route(t)).toEqual(all.route(t)); }
  });
  it('no figure is longer than the room it is given, and no tree wider', () => {
    for (const kind of WALKERS) for (const g of MODELS[kind]) { const p = g.getAttribute('position'); let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); expect(r * 1.08, kind).toBeLessThanOrEqual(FIGURE[kind]!); }
    // At the height of a person.
    for (const kind of GREENS) (SHAPES as any)[kind].forEach((g: any, shape: number) => { const p = g.getAttribute('position'); let r = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) < 1.25) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); expect(r, `${kind} ${shape}`).toBeLessThanOrEqual(spread(kind, shape)); });
  });
  it('nobody out for a walk has its nose in a wall or goes through a tree', () => {
    const r = mulberry(21);
    let walks = 0;
    for (let k = 0; k < 40; k++) {
      let d = addWall(emptyDoc(k + 1), HOUSE, true);
      const a = r() * 6.28, x = r() * 12 - 6, z = r() * 12 - 6; d = addWall(d, [[x, z], [x + 4 * Math.cos(a), z + 4 * Math.sin(a)]], false);
      for (let i = 0; i < 6; i++) d = addThing(d, GREENS[i % 2], r() * 14 - 7, r() * 14 - 7);
      for (let i = 0; i < 6; i++) d = addThing(d, WALKERS[(i + k) % 6], r() * 14 - 7, r() * 14 - 7);
      const w = build(d), greens = w.things().filter((t) => GREENS.includes(t.kind));
      for (const t of w.things()) {
        if (!WALKERS.includes(t.kind)) continue;
        const route = w.route(t), long = FIGURE[t.kind]!;
        if (!route.spots.length) continue;
        walks++;
        let wall = Infinity; const near = greens.map(() => Infinity);
        for (let s = 0; s < 90; s += 0.25) { const p = pose(t, route, s); wall = Math.min(wall, distToWalls(d, p.x, p.z)); greens.forEach((g, i) => { near[i] = Math.min(near[i], Math.hypot(g.x - p.x, g.z - p.z)); }); }
        expect(wall, `${k} ${t.kind}`).toBeGreaterThan(HALF + long - 0.01);
        // One that lives right beside a bush may stay there, but comes no closer.
        greens.forEach((g, i) => expect(near[i], `${k} ${t.kind} ${g.kind}`).toBeGreaterThan(Math.min(Math.hypot(g.x - t.x, g.z - t.z), spread(g.kind, shapeOf(g)) * w.stature(g).size + 0.25) - 0.01));
      }
    }
    expect(walks).toBeGreaterThan(100);
  });
  it('one without room to walk stands along the wall, not with its nose in it', () => {
    const d = addThing(addWall(emptyDoc(3), [[-4, 0], [4, 0]], false), 'dog', 0, HALF + 0.3), e = addWall(addThing(emptyDoc(3), 'dog', 0, 0), [[-4, -HALF - 0.3], [4, -HALF - 0.3]], false);
    for (const q of [d, e]) { const w = build(q), t = w.things()[0], r = w.route(t); if (!r.spots.length) expect(Math.abs(Math.cos(pose(t, r, 0).turn))).toBeLessThan(0.1); }
    expect(build(e).route(build(e).things()[0]).spots).toEqual([]);
  });
  it('when the walk of someone who is out changes, they go home at their own pace and never through a wall', () => {
    const r = mulberry(8);
    let strolls = 0, puffs = 0;
    for (let k = 0; k < 120; k++) {
      const kind = WALKERS[k % WALKERS.length], d = addThing(emptyDoc(k + 1), kind, 0, 0), w = build(d), t = w.things()[0];
      let s: Stroll = { route: w.route(t), since: 0, back: null }, now = 0;
      while (Math.hypot(strolling(t, s, now).x, strolling(t, s, now).z) < 1.2) now += 0.1;
      // A wall is drawn bit by bit, somewhere near or right across the way home.
      const p = strolling(t, s, now), f = 0.3 + 0.4 * r(), l = Math.hypot(p.x, p.z), across = k % 2 === 0, cx = across ? p.x * f : r() * 6 - 3, cz = across ? p.z * f : r() * 6 - 3, ux = -p.z / l, uz = p.x / l;
      let walls = d, last = { ...p, size: 1 };
      for (let i = 1; i <= 400; i++) {
        now += 1 / 30;
        if (i <= 12) { walls = addWall(d, [[cx - ux * 2, cz - uz * 2], [cx - ux * 2 + (ux * 4 * i) / 12, cz - uz * 2 + (uz * 4 * i) / 12]], false); w.setDoc(walls); if (!w.things().length) break; s = reroute(t, s, w.route(t), now, w.clearHome(t, strolling(t, s, now))); }
        const q = strolling(t, s, now), step = Math.hypot(q.x - last.x, q.z - last.z);
        if (step > 0.5) { puffs++; expect(last.size).toBeLessThan(0.25); expect(q.size).toBeLessThan(0.25); }
        else { expect(step, `${k} at ${i}`).toBeLessThan((PACE[kind] * 1.7) / 30 + 1e-6); expect(Math.abs(Math.sin((q.turn - last.turn) / 2))).toBeLessThan(0.35); }
        last = q;
      }
      if (last.size === 1) strolls++;
    }
    expect(strolls).toBeGreaterThan(80); expect(puffs).toBeGreaterThan(20);
  });
});
