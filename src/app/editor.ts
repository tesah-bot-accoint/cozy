// Mouse and keyboard to document edits.
import { addWall, emptyDoc, removeWall, type Doc, type Pt } from '../core/doc.ts';
import { strokeToPath } from '../core/stroke.ts';
import { World } from '../core/world.ts';
import { HALF, WALL_HEIGHT } from '../core/constants.ts';
import type { View } from '../render/view.ts';
import { History } from './history.ts';

export type Tool = 'build' | 'erase';
const CLICK = 5; // pixels

interface Gesture { id: number; x: number; y: number; moved: boolean; base: Doc; plane: number; stroke: Pt[]; hit: Hit | null }
export interface Hit { wall: number; s: number; x: number; y: number; z: number }

export class Editor {
  readonly world = new World();
  readonly history: History;
  tool: Tool = 'build';
  /** Milliseconds of code the last edit took, and the slowest so far. */
  lastEditMs = 0;
  slowestEditMs = 0;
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

  /** Show a doc without recording it. */
  private show(doc: Doc) {
    const t = performance.now();
    const tiles = this.world.setDoc(doc);
    this.view.sync(this.world, tiles);
    this.lastEditMs = performance.now() - t;
    this.slowestEditMs = Math.max(this.slowestEditMs, this.lastEditMs);
  }
  commit(doc: Doc) { this.history.push(doc); this.show(this.doc); this.onChange(); }
  undo() { this.cancel(); this.show(this.history.undo()); this.onChange(); }
  redo() { this.cancel(); this.show(this.history.redo()); this.onChange(); }
  clear() { this.cancel(); if (this.doc.walls.length) this.commit({ ...this.doc, walls: [] }); }
  setTool(t: Tool) { this.cancel(); this.tool = t; this.onChange(); }

  /** First point where the pointer's ray enters a wall. */
  pick(clientX: number, clientY: number): Hit | null {
    const r = this.view.rayAt(clientX, clientY), { origin: o, direction: d } = r;
    if (d.y >= -1e-4 && o.y > WALL_HEIGHT) return null;
    let t = Math.max(0, (WALL_HEIGHT - o.y) / d.y);
    const flat = Math.hypot(d.x, d.z), end = Math.min(300, d.y < 0 ? -o.y / d.y : 300);
    while (t < end) {
      const x = o.x + d.x * t, z = o.z + d.z * t, n = this.world.nearestWall(x, z, 2);
      const gap = (n ? n.d : 2) - HALF;
      if (gap < 0.004) return { wall: n!.wall.id, s: n!.s, x, y: o.y + d.y * t, z };
      t += flat > 1e-6 ? Math.max(0.004, gap / flat) : end;
    }
    return null;
  }

  private down(e: PointerEvent) {
    if (this.g) { this.cancel(); return; } // a second finger means "move the camera"
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary)) return;
    const hit = this.pick(e.clientX, e.clientY);
    // A stroke that starts on a wall is drawn at the height where it started, so it does not jump.
    const plane = hit ? hit.y : 0, p = hit ? ([hit.x, hit.z] as Pt) : this.view.onPlane(e.clientX, e.clientY);
    this.view.canvas.setPointerCapture(e.pointerId);
    this.g = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, base: this.doc, plane, stroke: p ? [p] : [], hit };
  }

  private move(e: PointerEvent) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < CLICK) return;
    g.moved = true;
    if (this.tool !== 'build') return;
    for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const p = this.view.onPlane(q.clientX, q.clientY, g.plane), l = g.stroke[g.stroke.length - 1];
      if (p && (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.03)) g.stroke.push(p);
    }
    // At most one rebuild per frame, however fast the mouse reports.
    if (!this.pending) requestAnimationFrame(() => { const live = this.pending && this.g === g; this.pending = null; if (live) this.show(this.drawn(g)); });
    this.pending = e;
  }

  private drawn(g: Gesture): Doc {
    const p = strokeToPath(g.stroke, g.base);
    return p ? addWall(g.base, p.pts, p.closed) : g.base;
  }

  private up(e: PointerEvent) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    this.move(e);
    this.g = null; this.pending = null;
    if (this.view.canvas.hasPointerCapture(e.pointerId)) this.view.canvas.releasePointerCapture(e.pointerId);
    if (this.tool === 'build') { if (g.moved) this.commit(this.drawn(g)); }
    else if (g.hit) this.commit(removeWall(g.base, g.hit.wall));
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
    if (k === '3' || k === 'e') this.setTool('erase');
  }
}
