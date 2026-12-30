// Mouse and keyboard to document edits.
import { addWall, emptyDoc, removeWall, type Doc, type Pt } from '../core/doc.ts';
import { strokeToPath } from '../core/stroke.ts';
import { dragWall } from '../core/move.ts';
import { WorldPool } from '../core/pool.ts';
import { warmUp } from '../core/warmup.ts';
import { HALF, WALL_HEIGHT } from '../core/constants.ts';
import type { View } from '../render/view.ts';
import { History } from './history.ts';

export type Tool = 'build' | 'move' | 'erase';
const CLICK = 5; // pixels
/** Milliseconds of building per frame. Anything longer continues in the next frame. */
const SLICE = 6;

interface Gesture { id: number; x: number; y: number; moved: boolean; base: Doc; stroke: Pt[]; /** Where it went down on a wall. */ hit: Hit | null;
  /** Has the pointer left the wall it started on? */ away: boolean;
  /** Now in front of a wall: where, and how long the stroke was before that. */ over: { at: Hit; length: number } | null;
  grab: Pt | null; last: Pt | null }
export interface Hit { wall: number; s: number; x: number; y: number; z: number }

export class Editor {
  private pool = new WorldPool();
  private unfinished = false;
  private rehearsal: Generator<void> | null = warmUp();
  readonly history: History;
  tool: Tool = 'build';
  /** Milliseconds of code in the last edit, and the longest it held the page in one go. */
  lastEditMs = 0;
  longestSliceMs = 0;
  onChange = () => {};
  private g: Gesture | null = null;
  private pending: PointerEvent | null = null;

  constructor(readonly view: View, seed: number) {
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
  undo() { this.cancel(); this.show(this.history.undo()); this.onChange(); }
  redo() { this.cancel(); this.show(this.history.redo()); this.onChange(); }
  clear() { this.cancel(); if (this.doc.walls.length) this.commit({ ...this.doc, walls: [] }); }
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

  private down(e: PointerEvent) {
    if (this.g) { this.cancel(); return; } // a second finger means "move the camera"
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary)) return;
    const hit = this.pick(e.clientX, e.clientY), p = this.view.onPlane(e.clientX, e.clientY);
    this.view.canvas.setPointerCapture(e.pointerId);
    this.g = {
      id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, base: this.doc, hit, away: !hit, over: null,
      stroke: hit ? [[hit.x, hit.z]] : p ? [p] : [], grab: hit && this.view.onPlane(e.clientX, e.clientY, hit.y), last: null,
    };
  }

  private move(e: PointerEvent) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < CLICK) return;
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

  /**
   * Add the pointer's position to the stroke. The pointer is on the ground, except in front of a
   * wall: there the ground it points at is hidden behind that wall. If the stroke ends there it
   * joins the wall; if it moves on, it was only passing by.
   */
  private sketch(g: Gesture, e: PointerEvent) {
    const at = this.pick(e.clientX, e.clientY, g.base.nextId);
    if (!g.away) { if (at && at.wall === g.hit!.wall) { g.over = { at, length: 1 }; return; } g.away = true; }
    if (!at) g.over = null; else if (g.over) g.over.at = at; else g.over = { at, length: g.stroke.length };
    const p = this.view.onPlane(e.clientX, e.clientY), l = g.stroke[g.stroke.length - 1];
    if (p && (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.03)) g.stroke.push(p);
  }

  /** The doc as it would be if the gesture ended now. */
  private result(g: Gesture): Doc {
    if (this.tool === 'move') return g.hit && g.grab && g.last ? dragWall(g.base, g.hit.wall, g.hit.s, g.last[0] - g.grab[0], g.last[1] - g.grab[1]) : g.base;
    const stroke = g.over ? [...g.stroke.slice(0, g.over.length), [g.over.at.x, g.over.at.z] as Pt] : g.stroke;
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
    if (this.tool === 'erase') { if (g.hit) this.commit(removeWall(g.base, g.hit.wall)); }
    else if (g.moved) this.commit(this.result(g), t);
  }

  cancel() {
    if (!this.g) return;
    this.g = null; this.pending = null;
    this.show(this.doc);
  }

  private key(e: KeyboardEvent) {
    const k = e.key.toLowerCase();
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
  }
}
