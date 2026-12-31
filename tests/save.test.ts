import { describe, expect, it } from 'vitest';
import { History } from '../src/app/history.ts';
import { pack, unpack } from '../src/app/save.ts';
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { fingerprint, line, mulberry, scribble } from './helpers.ts';

/** Everything there is to see, down to the last bit. */
const scene = (w: World) => JSON.stringify([fingerprint(w), w.roofs().map((r) => [[...r.surface.v], [...r.surface.i], [...r.tiles]]).sort(), w.openings(), w.plants()]);
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };

/** A history as a player would make it: walls, windows, doors, moves, removals, clearing, undoing and redoing. */
function play(seed: number, steps: number): History {
  const rnd = mulberry(seed), h = new History(emptyDoc(seed));
  for (let k = 0; k < steps; k++) {
    const d = h.doc, q = d.walls[Math.floor(rnd() * d.walls.length)], r = rnd();
    if (!q || r < 0.4) { const p = strokeToPath(scribble(rnd, 20, 70), d); if (p) h.push(addWall(d, p.pts, p.closed)); }
    else if (r < 0.55) h.push(addOpening(d, q.id, rnd() * 8, rnd() < 0.5 ? 'door' : 'window'));
    else if (r < 0.75) h.push(dragWall(d, q.id, rnd() * 8, rnd() * 3 - 1.5, rnd() * 3 - 1.5));
    else if (r < 0.8) h.push(removeWall(d, q.id));
    else if (r < 0.84 && d.openings.length) h.push(removeOpening(d, d.openings[0].id));
    else if (r < 0.86) h.push({ ...d, walls: [], openings: [] });
    else if (r < 0.96) h.undo(); else h.redo();
  }
  return h;
}

describe('save and undo', () => {
  it('reloading a save gives an identical scene', () => {
    for (const seed of [1, 2, 3, 4]) {
      const h = play(seed, 40), back = unpack(pack(h))!;
      expect(back.doc).toEqual(h.doc);
      expect(scene(build(back.doc)) === scene(build(h.doc))).toBe(true);
    }
  });
  it('a save keeps every step, so undo and redo still work after reloading', () => {
    const h = play(9, 80), back = unpack(pack(h))!;
    expect(back.steps).toEqual(h.steps); expect(back.at).toBe(h.at);
    expect(pack(back)).toBe(pack(h));
  });
  it('undoing every step returns to an empty scene, redoing every step brings it all back', () => {
    for (const seed of [5, 6]) {
      const h = play(seed, 40), w = build(h.doc);
      while (h.canRedo) h.redo();
      w.setDoc(h.doc); const full = scene(w);
      while (h.canUndo) w.setDoc(h.undo());
      expect(h.doc).toEqual(emptyDoc(seed));
      expect(w.stones()).toHaveLength(0); expect(w.roofs()).toHaveLength(0); expect(w.openings()).toHaveLength(0); expect(w.meshes.size).toBe(0);
      expect(scene(w) === scene(build(emptyDoc(seed)))).toBe(true);
      while (h.canRedo) w.setDoc(h.redo());
      expect(scene(w) === full).toBe(true);
    }
  });
  it('building on after a reload gives the same as building on without one', () => {
    const h = play(12, 30), back = unpack(pack(h))!;
    for (const x of [h, back]) { const p = strokeToPath(line(-8, 3, 8, -2), x.doc)!; x.push(addWall(x.doc, p.pts, p.closed)); }
    expect(back.doc).toEqual(h.doc);
  });
  it('a long history stays small', () => {
    const h = play(3, 400);
    expect(pack(h).length / h.steps.length).toBeLessThan(1500);
  });
  it('refuses broken or foreign files instead of guessing', () => {
    const good = pack(play(4, 25)), o = JSON.parse(good);
    const bent = (f: (q: any) => void) => { const q = JSON.parse(good); f(q); return JSON.stringify(q); };
    expect(unpack(good)).not.toBeNull();
    for (const bad of ['', '{}', 'null', '[]', '42', 'not json', good.slice(0, -20), '{"steps":[]}', bent((q) => { q.version = 99; }), bent((q) => { q.at = 1e6; }), bent((q) => { q.at = -1; }), bent((q) => { q.seed = 'x'; }), bent((q) => { q.steps = 5; }),
      bent((q) => { q.steps[0].add[0].pts[0][0] = null; }), bent((q) => { q.steps[0].add[0].pts[0] = [1e9, 0]; }), bent((q) => { q.steps[0].add[0].pts = [[0, 0]]; }), bent((q) => { q.steps[0].add[0].closed = 'yes'; }), bent((q) => { q.steps[0].next = 1; })]) expect(unpack(bad), bad.slice(0, 60)).toBeNull();
    expect(o.steps.length).toBeGreaterThan(5);
  });
});
