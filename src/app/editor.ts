// Mouse and keyboard to document edits.
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc, type Pt } from '../core/doc.ts';
import { findRoom } from '../core/openings.ts';
import { strokeToPath } from '../core/stroke.ts';
import { dragWall } from '../core/move.ts';
import { WorldPool } from '../core/pool.ts';
import { warmUp } from '../core/warmup.ts';
import { COURSE_Y, HALF, WALL_HEIGHT } from '../core/constants.ts';
import type { View } from '../render/view.ts';
import { join, trace, type Sample } from './sketch.ts';
import { History } from './history.ts';

export type Tool = 'build' | 'move' | 'erase';
const CLICK = 5; // pixels
/** On a wall in Build mode, where a click means a door or a window: no wall this short is meant. */
const SHAKY_CLICK = 18;
/** Milliseconds of building per frame. Anything longer continues in the next frame. */
const SLICE = 6;

interface Gesture { id: number; x: number; y: number; moved: boolean; base: Doc; /** Everywhere the pointer went. */ stroke: Sample[]; /** Where it went down on a wall. */ hit: Hit | null;
  /** Has the pointer left the wall it started on? */ away: boolean;
  /** The wall the pointer is in front of now, if any. */ over: Hit | null;
  grab: Pt | null; last: Pt | null }
export interface Hit { wall: number; s: number; x: number; y: number; z: number }

export class Editor {
  private pool = new WorldPool();
  private unfinished = false;
  private rehearsal: Generator<void> | null = warmUp();
  history: History;
  tool: Tool = 'build';
  /** Milliseconds of code in the last edit, and the longest it held the page in one go. */
  lastEditMs = 0;
  longestSliceMs = 0;
  onChange = () => {};
  /** Something the player should know, such as why a click did nothing. */
  onNote = (_: string) => {};
  private g: Gesture | null = null;
  private pending: PointerEvent | null = null;

  readonly view: View;

  constructor(view: View, seed: number) {
    this.view = view;
    this.history = new History(emptyDoc(seed));
    this.show(this.history.doc);
    const c = view.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', () => this.cancel());
    c.addEventListener('lostpointercapture', (e) => { if (this.g?.id === e.pointerId) this.cancel(); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.cancel());
    addEventListener('keydown', (e) => this.key(e));
  }

  get doc() { return this.history.doc; }
  get busy() { return !!this.g; }

  /** The scene on show. */
  get world() { return this.pool.world; }

  /** Show a doc without recording it. */
  private show(doc: Doc, since = performance.now()) {
    this.pool.show(doc);
    this.unfinished = !this.world.run(SLICE);
    if (!this.unfinished || this.busy) this.view.sync(this.world);
    this.lastEditMs = performance.now() - since;
    this.longestSliceMs = Math.max(this.longestSliceMs, this.lastEditMs);
  }
  /** Called every frame: carry on with whatever is left of the last edit. */
  tick() {
    if (this.unfinished) {
      const t = performance.now();
      this.unfinished = !this.world.run(SLICE);
      this.view.sync(this.world);
      const ms = performance.now() - t;
      this.lastEditMs += ms; this.longestSliceMs = Math.max(this.longestSliceMs, ms);
    } else if (this.rehearsal && !this.busy) {
      if (this.rehearsal.next().done) this.rehearsal = null;
    }
  }
  /** Finish everything now. */
  finish() { this.world.run(); this.unfinished = false; this.view.sync(this.world); }
  commit(doc: Doc, since?: number) { this.history.push(doc); this.show(this.doc, since); this.onChange(); }
  /** Take over a whole history, such as one from a save. */
  load(h: History) { this.cancel(); this.history = h; this.show(this.doc); this.onChange(); }
  /** Take over a newer history from another tab. A drag that is under way goes on, on the newer scene. */
  follow(h: History) {
    const g = this.g, same = (d: Doc) => JSON.stringify(d.walls.find((w) => w.id === g!.hit?.wall));
    if (g && g.hit && same(g.base) !== same(h.doc)) this.cancel();
    this.history = h;
    if (this.g) this.g.base = this.doc;
    this.show(this.g?.moved ? this.result(this.g) : this.doc); this.onChange();
  }
  /** Start over with an empty board. */
  reset() { this.pool = new WorldPool(); this.load(new History(emptyDoc(this.history.steps[0].seed))); }
  /** While dragging, undo and redo only let go. */
  undo() { if (this.busy) { this.cancel(); return; } this.show(this.history.undo()); this.onChange(); }
  redo() { if (this.busy) { this.cancel(); return; } this.show(this.history.redo()); this.onChange(); }
  clear() { this.cancel(); if (this.doc.walls.length) this.commit({ ...this.doc, walls: [], openings: [] }); }
  /** Take all roofs off to see and build inside, or put them back. Not an edit: there is nothing to save or undo. */
  liftRoofs(off = !this.view.lifted) { this.cancel(); this.view.lifted = off; this.onChange(); }
  setTool(t: Tool) { this.cancel(); this.tool = t; this.onChange(); }

  /** First point where the pointer's ray enters a wall. */
  pick(clientX: number, clientY: number, skip = -1): Hit | null {
    const r = this.view.rayAt(clientX, clientY), { origin: o, direction: d } = r;
    if (d.y >= -1e-4 && o.y > WALL_HEIGHT) return null;
    let t = Math.max(0, (WALL_HEIGHT - o.y) / d.y);
    const flat = Math.hypot(d.x, d.z), end = Math.min(300, d.y < 0 ? -o.y / d.y : 300);
    while (t < end) {
      const x = o.x + d.x * t, z = o.z + d.z * t, n = this.world.nearestWall(x, z, 2, skip);
      const gap = (n ? n.d : 2) - HALF;
      if (gap < 0.004) return { wall: n!.wall.id, s: n!.s, x, y: o.y + d.y * t, z };
      t += flat > 1e-6 ? Math.max(0.004, gap / flat) : end;
    }
    return null;
  }

  /** Is there roof between the eye and this distance along the pointer's ray? */
  private behindRoof(clientX: number, clientY: number, hit: Hit): boolean {
    if (this.view.lifted) return false;
    const { origin: o, direction: d } = this.view.rayAt(clientX, clientY), far = Math.hypot(hit.x - o.x, hit.y - o.y, hit.z - o.z) - 0.05;
    for (const { surface: { v, i } } of this.world.roofs()) for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
      const ex = v[b] - v[a], ey = v[b + 1] - v[a + 1], ez = v[b + 2] - v[a + 2], fx = v[c] - v[a], fy = v[c + 1] - v[a + 1], fz = v[c + 2] - v[a + 2];
      const px = d.y * fz - d.z * fy, py = d.z * fx - d.x * fz, pz = d.x * fy - d.y * fx, det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-9) continue;
      const tx = o.x - v[a], ty = o.y - v[a + 1], tz = o.z - v[a + 2], u = (tx * px + ty * py + tz * pz) / det;
      const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, w = (d.x * qx + d.y * qy + d.z * qz) / det, t = (fx * qx + fy * qy + fz * qz) / det;
      if (u >= 0 && w >= 0 && u + w <= 1 && t > 0 && t < far) return true;
    }
    return false;
  }

  /** A click on a wall: cut a door (low) or window (higher), or take out the one that is there. */
  private click(hit: Hit) {
    const t = performance.now(), doc = this.doc;
    const there = this.world.openings().find((o) => o.wall === hit.wall && hit.y > o.y0 && hit.y < o.y1 && Math.abs((hit.x - o.x) * o.tx + (hit.z - o.z) * o.tz) < o.width / 2 && Math.abs((hit.z - o.z) * o.tx - (hit.x - o.x) * o.tz) < 2 * HALF);
    if (there) { this.commit(removeOpening(doc, there.id), t); return; }
    const kind = hit.y < COURSE_Y[2] ? 'door' : 'window';
    // Near a corner an opening lands beside the click. Clicking there again means that one, not another. The newest first: there may be one on either side.
    for (const o of [...this.world.openings()].sort((p, q) => q.id - p.id)) if (o.wall === hit.wall && o.kind === kind && Math.hypot(o.x - hit.x, o.z - hit.z) < 2) {
      const without = removeOpening(doc, o.id), again = findRoom(without, hit.wall, hit.s, kind);
      if (again && Math.abs(again.s - o.s) < 0.02) { this.commit(without, t); return; }
    }
    const next = addOpening(doc, hit.wall, hit.s, kind);
    if (next === doc) this.onNote(`There is no room for a ${kind} here.`); else this.commit(next, t);
  }

  private down(e: PointerEvent) {
    if (this.g) { this.cancel(); return; } // a second finger means "move the camera"
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary)) return;
    // What a roof hides can be neither moved nor erased. Drawing may still start there.
    const seen = this.pick(e.clientX, e.clientY), hit = seen && this.tool !== 'build' && this.behindRoof(e.clientX, e.clientY, seen) ? null : seen, start = this.sample(e);
    this.view.canvas.setPointerCapture(e.pointerId);
    this.g = {
      id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, base: this.doc, hit, away: !hit, over: null,
      stroke: [start], grab: hit && this.view.onPlane(e.clientX, e.clientY, hit.y), last: null,
    };
  }

  private move(e: PointerEvent) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < (this.tool === 'build' && g.hit ? SHAKY_CLICK : CLICK)) return;
    g.moved = true;
    if (this.tool === 'build') {
      const list = e.getCoalescedEvents?.() ?? [];
      for (const q of list.length ? list : [e]) this.sketch(g, q);
    } else if (this.tool === 'move' && g.hit) g.last = this.view.onPlane(e.clientX, e.clientY, g.hit.y);
    else return;
    // At most one rebuild per frame, however fast the mouse reports.
    if (!this.pending) requestAnimationFrame(() => { const live = this.pending && this.g === g, t = performance.now(); this.pending = null; if (live) this.show(this.result(g), t); });
    this.pending = e;
  }

  private sample(e: PointerEvent): Sample {
    const { origin: o, direction: d } = this.view.rayAt(e.clientX, e.clientY), f = this.view.forward();
    return { sx: e.clientX, sy: e.clientY, o: [o.x, o.y, o.z], d: [d.x, d.y, d.z], ahead: d.dot(f) };
  }

  /** Add the pointer's position to the stroke. If the stroke ends in front of a wall it joins that wall; if it moves on, it was only passing by. */
  private sketch(g: Gesture, e: PointerEvent) {
    g.over = this.pick(e.clientX, e.clientY, g.base.nextId);
    if (!g.away) { if (g.over && g.over.wall === g.hit!.wall) return; g.away = true; }
    const l = g.stroke[g.stroke.length - 1];
    if (l.sx !== e.clientX || l.sy !== e.clientY) g.stroke.push(this.sample(e));
  }

  /** The doc as it would be if the gesture ended now. */
  private result(g: Gesture): Doc {
    if (this.tool === 'move') return g.hit && g.grab && g.last ? dragWall(g.base, g.hit.wall, g.hit.s, g.last[0] - g.grab[0], g.last[1] - g.grab[1]) : g.base;
    // Still on the wall it started on: along that wall.
    const stroke: Pt[] = !g.away && g.over ? [[g.hit!.x, g.hit!.z], [g.over.x, g.over.z]] : join(trace(g.stroke, g.hit?.y ?? 0, g.over?.y ?? 0), g.stroke, g.base, [!g.hit, !g.over]);
    const p = strokeToPath(stroke, g.base);
    return p ? addWall(g.base, p.pts, p.closed) : g.base;
  }

  private up(e: PointerEvent) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    this.move(e);
    const t = performance.now();
    this.g = null; this.pending = null;
    if (this.view.canvas.hasPointerCapture(e.pointerId)) this.view.canvas.releasePointerCapture(e.pointerId);
    if (this.tool === 'erase') { if (g.hit && (!g.moved || this.pick(e.clientX, e.clientY)?.wall === g.hit.wall)) this.commit(removeWall(g.base, g.hit.wall)); }
    else if (g.moved) this.commit(this.result(g), t);
    else if (this.tool === 'build' && g.hit && !this.behindRoof(g.x, g.y, g.hit)) this.click(g.hit);
  }

  cancel() {
    if (!this.g) return;
    this.g = null; this.pending = null;
    this.show(this.doc);
  }

  private key(e: KeyboardEvent) {
    // Keyboards without Latin letters: go by where the key is.
    const k = /^[^\0-\x7f]$/.test(e.key) && e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
      if (k === 'y') { e.preventDefault(); this.redo(); }
      return;
    }
    if (e.altKey) return;
    if (k === 'escape') this.cancel();
    if (k === '1' || k === 'b') this.setTool('build');
    if (k === '2' || k === 'm') this.setTool('move');
    if (k === '3' || k === 'e') this.setTool('erase');
    if (k === 'r' && !e.repeat) this.liftRoofs();
  }
}
