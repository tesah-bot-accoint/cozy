// Problems found in the thirty-fourth review.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WALL_HEIGHT } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Pt } from '../src/core/doc.ts';
import { hash } from '../src/core/rng.ts';
import { addThing, moveThing, removeThing, shapeOf, THINGS, WALKERS } from '../src/core/things.ts';
import { reroute, strolling, type Stroll } from '../src/core/walkers.ts';
import { World } from '../src/core/world.ts';
import { SHAPES } from '../src/render/greens.ts';
import { inRing, mulberry } from './helpers.ts';

describe('whole app, thirty-fourth review', () => {
  it('nobody walks through another one, also when more are put in their way', () => {
    const r = mulberry(14), bad: string[] = [];
    for (let k = 0; k < 60; k++) {
      let d = emptyDoc(k + 1), now = 0;
      for (let i = 0; i < 7; i++) d = addThing(d, WALKERS[(i + k) % 6], r() * 9 - 4.5, r() * 9 - 4.5);
      const w = new World(); w.setDoc(d);
      let all = new Map(w.things().map((t): [number, { t: typeof t; s: Stroll }] => [t.id, { t, s: { route: w.route(t), since: 0, back: null } }]));
      for (let n = 0; n < 12; n++) {
        now += r() * 6;
        // Every other time right in the way of someone who is out.
        const some = [...all.values()][Math.floor(r() * all.size)], p = strolling(some.t, some.s, now), f = r(), kind = WALKERS[Math.floor(r() * 6)];
        const [x, z] = n % 2 ? [p.x + (some.t.x - p.x) * f, p.z + (some.t.z - p.z) * f] : [r() * 9 - 4.5, r() * 9 - 4.5];
        d = n % 4 === 3 ? moveThing(d, d.things[Math.floor(r() * d.things.length)].id, x, z) : n % 4 === 2 && d.things.length > 5 ? removeThing(d, d.things[0].id) : addThing(d, kind, x, z);
        w.setDoc(d);
        all = new Map(w.things().map((t) => { const was = all.get(t.id), same = was && was.t.x === t.x && was.t.z === t.z; return [t.id, { t, s: same ? reroute(t, was.s, w.route(t), now, w.clearHome(t, strolling(t, was.s, now))) : { route: w.route(t), since: now, back: null } }]; }));
        // Whoever has to make way is gone within a blink.
        for (let s = 0.3; s < 7; s += 0.1) {
          const at = [...all.values()].map(({ t, s: q }) => ({ t, ...strolling(t, q, now + s) }));
          at.forEach((a, i) => at.slice(0, i).forEach((b) => { if (a.size > 0.05 && b.size > 0.05 && Math.hypot(a.x - b.x, a.z - b.z) < 0.9 * (THINGS[a.t.kind].r + THINGS[b.t.kind].r)) bad.push(`${k}.${n} ${a.t.kind} ${b.t.kind} at ${s.toFixed(1)}`); }));
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
  it('no tree reaches through the eaves of a house, and there is still a tree to see', () => {
    const r = mulberry(3), bad: string[] = [], m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (let k = 0; k < 40; k++) {
      const a = 2 + r() * 3, b = 2 + r() * 2, c = r() * 2 - 1, H: Pt[] = k % 2 ? [[-a, -b], [a, -b], [a, b], [-a, b]] : [[-a, -b], [a, -b], [a, c], [0, c], [0, b + 2], [-a, b + 2]];
      let d = addWall(emptyDoc(k + 1), H, true);
      for (let i = 0; i < 14; i++) { const side = Math.floor(r() * 4), u = (r() * 2 - 1) * 6; d = addThing(d, 'tree', ...([[u, -b - 1.5], [a + 1.5, u], [u, b + 1.5], [-a - 1.5, u]] as Pt[])[side]); }
      const w = new World(); w.setDoc(d);
      for (const t of w.things()) {
        const { size, indoors } = w.stature(t); if (indoors) continue;
        expect(size).toBeGreaterThan(0.5);
        const p = SHAPES.tree[shapeOf(t)].getAttribute('position'); m.makeRotationY(hash(t.id, 91) * 6.283);
        let over = 0;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m).multiplyScalar(size); if (v.y > WALL_HEIGHT - 0.12) for (const f of w.roofs()) if (inRing(f.outline, v.x + t.x, v.z + t.z)) over++; }
        if (over) bad.push(`${k}: ${over} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} size ${size.toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
