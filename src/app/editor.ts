// Mouse and keyboard to document edits.
import type { Ground } from '../core/ground.ts';
import { addLane, addOpening, addWall, emptyDoc, removeLane, removeOpening, removeWall, type Doc, type LaneKind, type Pt, type ThingKind } from '../core/doc.ts';
import { findRoom } from '../core/openings.ts';
import { strokeToPath } from '../core/stroke.ts';
import { dragLane, laneAt, strokeToLane } from '../core/lanes.ts';
import { addRow, addThing, ANIMALS, CHOICES, KINDS, moveThing, pickThing, removeThing, THINGS } from '../core/things.ts';
import { dragWall } from '../core/move.ts';
import { WorldPool } from '../core/pool.ts';
import { warmUp } from '../core/warmup.ts';
import { COURSE_Y, HALF, WALL_HEIGHT, WORLD_RADIUS } from '../core/constants.ts';
import type { View } from '../render/view.ts';
import { join, trace, type Sample } from './sketch.ts';
import { placeOf, REGIONS, regionOf, settle, spotIn, type RegionKind } from '../core/land.ts';
import { History } from './history.ts';

export type Tool = 'build' | 'move' | 'erase' | LaneKind | ThingKind;
/** Tools that draw on the ground, whatever stands there. */
const isLane = (t: Tool): t is LaneKind => t === 'path' || t === 'brick';
const isThing = (t: Tool): t is ThingKind => (KINDS as string[]).includes(t);
const CLICK = 5; // pixels
/** On a wall in Build mode, where a click means a door or a window: no wall this short is meant. */
const SHAKY_CLICK = 18;
const ARROWS: Record<string, [number, number]> = { arrowright: [1, 0], arrowleft: [-1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
const ROOFED = 'A roof is in the way. Lift the roofs to put things inside.';
/** Milliseconds of building per frame. Anything longer continues in the next frame. */
const SLICE = 6;

const balls = new WeakMap<object, [number, number, number, number]>();
/** Middle and radius of a ball around a roof, to pass over those that are not in the way. */
function ballAround(roof: { surface: { v: Float32Array } }): [number, number, number, number] {
  let b = balls.get(roof);
  if (!b) {
    const { v } = roof.surface, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < v.length; k++) { lo[k % 3] = Math.min(lo[k % 3], v[k]); hi[k % 3] = Math.max(hi[k % 3], v[k]); }
    balls.set(roof, (b = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.01]));
  }
  return b;
}
interface Gesture { /** Where the pointer was last. */ at?: PointerEvent; /** How far the picture went along under the pointer, on the screen: while the camera travels, the stroke goes on beyond the window. */ shift?: [number, number]; /** A roof kept something from being put down. */ roofed?: boolean; /** The scene with the thing that is moved at the last spot in sight. */ seen?: Doc; id: number; x: number; y: number; moved: boolean; base: Doc; /** Everywhere the pointer went. */ stroke: Sample[]; /** Where it went down on a wall. */ hit: Hit | null;
  /** Has the pointer left the wall it started on? */ away: boolean;
  /** The wall the pointer is in front of now, if any. */ over: Hit | null;
  grab: Pt | null; last: Pt | null; /** The road it went down on, where no wall is. */ lane: { id: number; s: number } | null; /** Or the lamp, tree and so on, with where it stood and at what height it was touched. */ thing: { id: number; x: number; z: number; y: number } | null }
export interface Hit { wall: number; s: number; x: number; y: number; z: number }

const CHOSEN = 'hearthdoodle:chosen';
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
    this.view = view; view.steady = () => this.busy || this.unfinished; this.recall();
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
    addEventListener('keyup', (e) => this.rest(e.key.toLowerCase())); addEventListener('blur', () => this.rest());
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
    this.view.settle();
    this.lastEditMs = performance.now() - since;
    this.longestSliceMs = Math.max(this.longestSliceMs, this.lastEditMs);
  }
  /** Called every frame: carry on with whatever is left of the last edit. */
  tick() {
    if (this.held.size && this.g?.at) this.move(this.g.at, true);
    if (this.unfinished) {
      const t = performance.now();
      this.unfinished = !this.world.run(SLICE);
      this.view.sync(this.world); this.view.settle();
      const ms = performance.now() - t;
      this.lastEditMs += ms; this.longestSliceMs = Math.max(this.longestSliceMs, ms);
    } else if (this.rehearsal && !this.busy) {
      if (this.rehearsal.next().done) this.rehearsal = null;
    }
  }
  /** Finish everything now. */
  finish() { this.world.run(); this.unfinished = false; this.view.sync(this.world); this.view.settle(); }
  commit(doc: Doc, since?: number) { this.history.push(doc); this.show(this.doc, since); this.onChange(); }
  /** Take over a whole history, such as one from a save. */
  load(h: History) { this.cancel(); this.history = h; this.show(this.doc); this.onChange(); }
  /** Take over a newer history from another tab. A drag that is under way goes on, on the newer scene. */
  follow(h: History) {
    const g = this.g, same = (d: Doc) => JSON.stringify(d.walls.find((w) => w.id === g!.hit?.wall));
    if (g && g.hit && same(g.base) !== same(h.doc)) this.cancel();
    const road = (d: Doc) => d.lanes.find((l) => l.id === g!.lane?.id);
    if (this.g?.lane && JSON.stringify(road(this.g.base)) !== JSON.stringify(road(h.doc))) this.cancel();
    const thing = (d: Doc) => JSON.stringify(d.things.find((t) => t.id === this.g?.thing?.id));
    if (this.g?.thing && thing(this.g.base) !== thing(h.doc)) this.cancel();
    this.history = h;
    if (this.g) this.g.base = this.doc;
    this.show(this.g?.moved ? this.result(this.g) : this.doc); this.onChange();
  }
  /** Start over with an empty board. */
  reset() { this.pool = new WorldPool(); this.load(new History(emptyDoc(this.history.steps[0].seed))); }
  /** While dragging, undo and redo only let go. */
  undo() { if (this.busy) { this.cancel(); return; } this.show(this.history.undo()); this.onChange(); }
  redo() { if (this.busy) { this.cancel(); return; } this.show(this.history.redo()); this.onChange(); }
  get empty() { return !this.doc.walls.length && !this.doc.lanes.length && !this.doc.things.length; }
  clear() { this.cancel(); if (!this.empty) this.commit({ ...this.doc, walls: [], openings: [], lanes: [], things: [] }); }
  /** Take all roofs off to see and build inside, or put them back. Not an edit: there is nothing to save or undo. */
  liftRoofs(off = !this.view.lifted) { this.cancel(); this.view.lifted = off; this.onChange(); }
  /** Hurry on to the evening or to the next day. Not an edit either. */
  setEvening(on = !this.view.evening) { this.view.evening = on; this.onChange(); }
  toggleTips = () => {};
  showMap = () => {};
  openMap() { this.cancel(); this.rest(); this.showMap(); }
  /** Move the village to another place in the land, with all there is in it. */
  goTo(to: Pt | RegionKind) {
    const place = typeof to === 'string' ? spotIn(to) : settle(...to), [x, z] = placeOf(this.doc), there = REGIONS[regionOf({ ...this.doc, place })].where;
    // Choosing the region where it stands already changes nothing.
    if (typeof to === 'string' ? regionOf(this.doc) === to : x === place[0] && z === place[1]) { this.onNote(`Your village is ${there} already.`); return; }
    this.commit({ ...this.doc, place }); this.view.lookOut(); this.onNote(`Your village is now ${there}.`);
  }
  /** Let time go by, or hold it. */
  runClock(on = !this.view.running && !this.view.hurrying) { this.view.running = on; if (!on) this.view.rest(); this.view.onClock(); }
  /** The animal to put down next; asked again while it is in hand, another one. */
  /** Which one of each kind is set down. It changes only when someone chooses another. */
  readonly forms = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<ThingKind, number>;
  choose(kind: ThingKind, form: number) {
    this.forms[kind] = form; if ((ANIMALS as string[]).includes(kind)) this.animal = kind;
    // Another tab may have chosen other things in the meantime.
    let kept: { forms?: object; animal?: string } = {}; try { kept = JSON.parse(localStorage.getItem(CHOSEN) ?? '{}') ?? {}; } catch { /* Start anew. */ }
    try { localStorage.setItem(CHOSEN, JSON.stringify({ forms: { ...kept.forms, [kind]: form }, animal: (ANIMALS as string[]).includes(kind) ? kind : kept.animal })); } catch { /* Not kept. */ }
    this.setTool(kind);
  }
  /** What was chosen last time. */
  private recall() {
    try {
      const { forms, animal } = JSON.parse(localStorage.getItem(CHOSEN) ?? '{}');
      for (const k of KINDS) { const f = forms?.[k]; if (Number.isInteger(f) && f >= 0 && f < CHOICES[k]) this.forms[k] = f; }
      if ((ANIMALS as string[]).includes(animal)) this.animal = animal;
    } catch { /* The first of each, then. */ }
  }
  /** Take up a tool that has pictures to choose from, and show them. */
  onPick = (_: string, kind?: ThingKind) => { if (kind) this.setTool(kind); else this.setAnimal(); };
  setAnimal() { this.setTool(this.animal); }
  private form(kind: ThingKind) { return CHOICES[kind] > 1 ? this.forms[kind] : undefined; }
  private animal: ThingKind = ANIMALS[0];
  setTool(t: Tool) { this.cancel(); this.tool = t; this.onChange(); }

  /** First point where the pointer's ray enters a wall. */
  pick(clientX: number, clientY: number, skip = -1): Hit | null {
    const r = this.view.rayAt(clientX, clientY), { origin: o, direction: d } = r;
    // Down to where a wall could be, and on until the ground is met.
    const from: [number, number, number] = [o.x, o.y, o.z], to: [number, number, number] = [d.x, d.y, d.z], top = this.ground.meet(from, to, WALL_HEIGHT);
    if (top === null) return null;
    let t = top;
    const flat = Math.hypot(d.x, d.z), end = Math.min(300, this.ground.meet(from, to) ?? 300), up = (t: number) => o.y + d.y * t - this.ground.at(o.x + d.x * t, o.z + d.z * t);
    while (t < end) {
      const x = o.x + d.x * t, z = o.z + d.z * t, n = this.world.nearestWall(x, z, 2, skip);
      const gap = (n ? n.d : 2) - HALF;
      if (gap < 0.004 && up(t) <= WALL_HEIGHT) return { wall: n!.wall.id, s: n!.s, x, y: up(t), z };
      t += flat > 1e-6 ? Math.max(0.004, gap / flat) : end;
    }
    return null;
  }

  /** Is there roof between the eye and this distance along the pointer's ray? */
  private behindRoof(clientX: number, clientY: number, hit: Hit): boolean {
    const { origin, direction } = this.view.rayAt(clientX, clientY);
    return this.roofBetween(origin, direction, hit);
  }
  /** Is this spot out of sight under or behind a roof? */
  private hidden(x: number, y: number, z: number): boolean {
    const o = this.view.camera.position, d = { x: x - o.x, y: y + this.ground.at(x, z) - o.y, z: z - o.z }, l = Math.hypot(d.x, d.y, d.z);
    return !this.view.lifted && (this.world.enclosed(x, z) || this.roofBetween(o, { x: d.x / l, y: d.y / l, z: d.z / l }, { x, y, z }));
  }
  /** Where there is no room a thing steps aside. Would it be out of sight under or behind a roof there? */
  private lost(doc: Doc, id: number): boolean {
    const t = doc.things.find((q) => q.id === id);
    return !!t && this.hidden(t.x, 0, t.z) && this.hidden(t.x, THINGS[t.kind].h * 0.8, t.z);
  }
  private roofBetween(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, hit: { x: number; y: number; z: number }): boolean {
    if (this.view.lifted) return false;
    const ground = this.ground, far = Math.hypot(hit.x - o.x, hit.y + ground.at(hit.x, hit.z) - o.y, hit.z - o.z) - 0.05, eye = o;
    for (const roof of this.world.roofs()) {
      // The ground under a house is level, so its roof is lifted as a whole.
      const { v, i } = roof.surface, [cx, cy, cz, r] = ballAround(roof), o = { x: eye.x, y: eye.y - ground.at(roof.outline[0], roof.outline[1]), z: eye.z }, along = (cx - o.x) * d.x + (cy - o.y) * d.y + (cz - o.z) * d.z;
      if ((cx - o.x) ** 2 + (cy - o.y) ** 2 + (cz - o.z) ** 2 - along * along > r * r) continue;
      for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
      const ex = v[b] - v[a], ey = v[b + 1] - v[a + 1], ez = v[b + 2] - v[a + 2], fx = v[c] - v[a], fy = v[c + 1] - v[a + 1], fz = v[c + 2] - v[a + 2];
      const px = d.y * fz - d.z * fy, py = d.z * fx - d.x * fz, pz = d.x * fy - d.y * fx, det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-9) continue;
      const tx = o.x - v[a], ty = o.y - v[a + 1], tz = o.z - v[a + 2], u = (tx * px + ty * py + tz * pz) / det;
      const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, w = (d.x * qx + d.y * qy + d.z * qz) / det, t = (fx * qx + fy * qy + fz * qz) / det;
      if (u >= 0 && w >= 0 && u + w <= 1 && t > 0 && t < far) return true;
      }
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
    const thing = this.tool === 'build' || isLane(this.tool) ? null : this.pickThing(e);
    const seen = isLane(this.tool) || isThing(this.tool) || thing ? null : this.pick(e.clientX, e.clientY), hit = seen && this.tool !== 'build' && this.behindRoof(e.clientX, e.clientY, seen) ? null : seen, start = this.sample(e);
    const lane = !seen && !thing && (this.tool === 'move' || this.tool === 'erase') ? this.pickLane(e) : null;
    this.view.canvas.setPointerCapture(e.pointerId); this.aim = this.view.ground.still(); start.land = this.aim;
    this.g = {
      id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, base: this.doc, hit, away: !hit, over: null,
      stroke: [start], grab: thing ? this.view.onPlane(e.clientX, e.clientY, thing.y, this.ground) : hit ? this.view.onPlane(e.clientX, e.clientY, hit.y, this.ground) : lane && this.view.onPlane(e.clientX, e.clientY, 0, this.ground), last: null, lane, thing,
    };
  }

  /** The lamp, tree and so on in front of the pointer, unless a wall or a roof hides it. */
  private pickThing(e: { clientX: number; clientY: number }) {
    const { origin: o, direction: d } = this.view.rayAt(e.clientX, e.clientY), q = pickThing(this.doc, [o.x, o.y, o.z], [d.x, d.y, d.z], (t) => { const w = this.view.where(t); return { x: w.x, z: w.z, y: this.ground.at(w.x, w.z) }; });
    if (!q) return null;
    // A hill may be in front of it.
    const hill = this.ground.meet([o.x, o.y, o.z], [d.x, d.y, d.z]); if (hill !== null && hill < q.t - 0.7) return null;
    const now = this.view.where(q.thing);
    const at = { wall: 0, s: 0, x: now.x, y: o.y + d.y * q.t - this.ground.at(now.x, now.z), z: now.z }, wall = this.pick(e.clientX, e.clientY);
    if (wall && Math.hypot(wall.x - o.x, wall.z - o.z) < q.t * Math.hypot(d.x, d.z) || this.behindRoof(e.clientX, e.clientY, at)) return null;
    return { id: q.thing.id, x: now.x, z: now.z, y: at.y };
  }
  /** Put down a lamp, tree and so on, or take away the one that is there. */
  private place(g: Gesture, kind: ThingKind, e: PointerEvent) {
    const t = performance.now(), there = g.thing && this.doc.things.find((q) => q.id === g.thing!.id);
    if (there?.kind === kind) { this.commit(removeThing(this.doc, there.id), t); return; }
    // Clicked on a wall: in front of that, not on the ground behind.
    const wall = this.pick(e.clientX, e.clientY), { direction: d } = this.view.rayAt(e.clientX, e.clientY), flat = Math.hypot(d.x, d.z) || 1;
    const p: Pt | null = wall ? [wall.x - (d.x / flat) * 0.25, wall.z - (d.z / flat) * 0.25] : this.view.onPlane(e.clientX, e.clientY, 0, this.ground);
    if (!p || Math.hypot(...p) > WORLD_RADIUS + 1.6) { this.onNote('That is off the board.'); return; }
    if (this.behindRoof(e.clientX, e.clientY, { wall: 0, s: 0, x: p[0], y: wall?.y ?? 0, z: p[1] })) { this.onNote(ROOFED); return; }
    const next = addThing(this.doc, kind, p[0], p[1], this.form(kind));
    if (next !== this.doc && this.lost(next, next.things[next.things.length - 1].id)) this.onNote(ROOFED);
    else if (next === this.doc) this.onNote(`There is no room for ${kind === 'flowers' ? kind : `a ${kind}`} here.`); else this.commit(next, t);
  }

  /** The road in front of the pointer, unless a roof hides it. */
  private pickLane(e: PointerEvent) {
    const p = this.view.onPlane(e.clientX, e.clientY, 0, this.ground), q = p && laneAt(this.doc, p[0], p[1]);
    return q && !this.behindRoof(e.clientX, e.clientY, { wall: 0, s: 0, x: p[0], y: 0, z: p[1] }) ? { id: q.lane.id, s: q.s } : null;
  }

  /** The ground as the pointer feels it. It stays as it was while someone draws, whatever is levelled meanwhile. */
  private aim: Ground | null = null;
  private get ground(): Ground { return this.aim ?? this.view.ground; }
  private move(e: PointerEvent, still = false) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < (isThing(this.tool) || (this.tool === 'build' && g.hit) ? SHAKY_CLICK : CLICK)) return;
    g.moved = true; g.at = e;
    if (this.tool === 'build' || isLane(this.tool) || isThing(this.tool)) {
      const list = still ? [] : e.getCoalescedEvents?.() ?? [];
      for (const q of list.length ? list : [e]) this.sketch(g, q);
    } else if (this.tool === 'move' && (g.hit || g.lane || g.thing)) g.last = this.view.onPlane(e.clientX, e.clientY, g.thing?.y ?? g.hit?.y ?? 0, this.ground);
    else return;
    // At most one rebuild per frame, however fast the mouse reports.
    if (!this.pending) requestAnimationFrame(() => { const live = this.pending && this.g === g, t = performance.now(); this.pending = null; if (live) this.show(this.result(g), t); });
    this.pending = e;
  }

  private sample(e: PointerEvent): Sample {
    const { origin: o, direction: d } = this.view.rayAt(e.clientX, e.clientY), f = this.view.forward();
    return { sx: e.clientX, sy: e.clientY, o: [o.x, o.y, o.z], d: [d.x, d.y, d.z], ahead: d.dot(f), land: this.ground };
  }

  /** Add the pointer's position to the stroke. If the stroke ends in front of a wall it joins that wall; if it moves on, it was only passing by. */
  private sketch(g: Gesture, e: PointerEvent) {
    g.over = isLane(this.tool) || isThing(this.tool) ? null : this.pick(e.clientX, e.clientY, g.base.nextId);
    if (!g.away) { if (g.over && g.over.wall === g.hit!.wall) return; g.away = true; }
    const l = g.stroke[g.stroke.length - 1];
    const s = this.sample(e);
    // The pointer also gets on when it is still and the arrow keys lead the camera on. Then what it was over last lies elsewhere in the window. That the camera goes up and down with the hills does not count: no hand did that.
    if (l.o.some((v, i) => Math.abs(v - s.o[i]) > 1e-6)) {
      const p = this.ground.meet(l.o, l.d); g.shift ??= [0, 0];
      if (p !== null) { const x = l.o[0] + l.d[0] * p, z = l.o[2] + l.d[2] * p, [u, v] = this.view.toScreen(x, this.ground.at(x, z) - this.view.ground.at(x, z) + s.o[1] - l.o[1], z); g.shift = [l.sx - u, l.sy - v]; }
    }
    if (g.shift) { s.sx += g.shift[0]; s.sy += g.shift[1]; }
    if (Math.hypot(l.sx - s.sx, l.sy - s.sy) > (g.shift ? 0.5 : 0)) g.stroke.push(s);
  }

  /** The doc as it would be if the gesture ended now. */
  private result(g: Gesture): Doc {
    g.roofed = false;
    if (isLane(this.tool)) { const p = strokeToLane(trace(g.stroke, 0, 0)); if (p && p.pts.every(([x, z]) => this.hidden(x, 0, z))) { g.roofed = true; return g.base; } return p ? addLane(g.base, this.tool, p.pts, p.closed) : g.base; }
    if (isThing(this.tool)) return addRow(g.base, this.tool, trace(g.stroke, 0, 0), (x, z) => { const no = this.hidden(x, 0, z); g.roofed ||= no; return !no; }, this.form(this.tool));
    if (this.tool === 'move' && g.thing) {
      if (!g.grab || !g.last) return g.base;
      // Not under or behind a roof, where it would be lost: it waits at the last spot in sight.
      const x = g.thing.x + g.last[0] - g.grab[0], z = g.thing.z + g.last[1] - g.grab[1];
      if (this.hidden(x, g.thing.y, z)) { g.roofed = true; return g.seen ?? g.base; }
      const next = moveThing(g.base, g.thing.id, x, z);
      if (this.lost(next, g.thing.id)) { g.roofed = true; return g.seen ?? g.base; }
      return next === g.base ? g.seen ?? next : (g.seen = next);
    }
    if (this.tool === 'move' && g.lane) {
      if (!g.grab || !g.last) return g.base;
      const next = dragLane(g.base, g.lane.id, g.lane.s, g.last[0] - g.grab[0], g.last[1] - g.grab[1]);
      if (next.lanes.find((l) => l.id === g.lane!.id)?.pts.every(([x, z]) => this.hidden(x, 0, z))) { g.roofed = true; return g.seen ?? g.base; }
      return (g.seen = next);
    }
    if (this.tool === 'move') return g.hit && g.grab && g.last ? dragWall(g.base, g.hit.wall, g.hit.s, g.last[0] - g.grab[0], g.last[1] - g.grab[1]) : g.base;
    // Still on the wall it started on: along that wall.
    const stroke: Pt[] = !g.away && g.over ? [[g.hit!.x, g.hit!.z], [g.over.x, g.over.z]] : join(trace(g.stroke, g.hit?.y ?? 0, g.over?.y ?? 0), g.stroke, g.base, [!g.hit, !g.over]);
    const p = strokeToPath(stroke, g.base);
    return p ? addWall(g.base, p.pts, p.closed) : g.base;
  }

  private up(e: PointerEvent) { if (this.g?.id === e.pointerId) try { this.letGo(this.g, e); } finally { this.aim = null; this.view.settle(); } }
  private letGo(g: Gesture, e: PointerEvent) {
    this.move(e);
    const t = performance.now();
    this.g = null; this.pending = null;
    if (this.view.canvas.hasPointerCapture(e.pointerId)) this.view.canvas.releasePointerCapture(e.pointerId);
    if (this.tool === 'erase') { if (g.thing) { // Someone pressed may have walked on by now.
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < SHAKY_CLICK || this.pickThing(e)?.id === g.thing.id) this.commit(removeThing(g.base, g.thing.id)); } else if (g.hit && (!g.moved || this.pick(e.clientX, e.clientY)?.wall === g.hit.wall)) this.commit(removeWall(g.base, g.hit.wall)); else if (g.lane && !this.pick(e.clientX, e.clientY) && this.pickLane(e)?.id === g.lane.id) this.commit(removeLane(g.base, g.lane.id)); }
    else if (g.moved) { const next = this.result(g); if (next === g.base) this.show(next); else this.commit(next, t); if (g.roofed) this.onNote(ROOFED); }
    else if (isThing(this.tool)) this.place(g, this.tool, e);
    else if (this.tool === 'build' && g.hit && !this.behindRoof(g.x, g.y, g.hit)) this.click(g.hit);
  }

  cancel() {
    if (!this.g) return;
    this.g = null; this.pending = null; this.aim = null;
    this.show(this.doc);
  }

  /** Arrow keys held down lead the camera over the land. */
  private held = new Set<string>();
  private head() { const g = this.view.going; g.right = g.ahead = 0; for (const k of this.held) { g.right += ARROWS[k][0]; g.ahead += ARROWS[k][1]; } }
  private rest(k?: string) { if (k) this.held.delete(k); else this.held.clear(); this.head(); }

  private key(e: KeyboardEvent) {
    // The map has the keyboard to itself.
    if (document.querySelector('dialog[open]')) return;
    // Keyboards without Latin letters: go by where the key is.
    const k = /^[^\0-\x7f]$/.test(e.key) && e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
    // A Mac does not tell when other keys are let go while this one is down.
    if (k === 'meta') this.rest();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
      if (k === 'y') { e.preventDefault(); this.redo(); }
      return;
    }
    if (e.altKey) return;
    if (k in ARROWS && !e.defaultPrevented) { e.preventDefault(); this.held.add(k); this.head(); return; }
    if (k === 'escape') this.cancel();
    if (k === '1' || k === 'b') this.setTool('build');
    if (k === '2' || k === 'm') this.setTool('move');
    if (k === '3' || k === 'e') this.setTool('erase');
    if (k === '4' || k === 'p') this.setTool('path');
    if (k === '5' || k === 'n') this.setTool('brick');
    if (k === '6' || k === 'l') this.setTool('lamp');
    if ((k === '7' || k === 't') && !e.repeat) this.onPick('tree', 'tree');
    if ((k === '8' || k === 'u') && !e.repeat) this.onPick('bush', 'bush');
    if ((k === '9' || k === 'f') && !e.repeat) this.onPick('flowers', 'flowers');
    if ((k === '0' || k === 'a') && !e.repeat) this.onPick('animal');
    if (k === 'h' && !e.repeat) this.onPick('person', 'person');
    if (k === 'v' && !e.repeat) this.setEvening();
    if (k === 'r' && !e.repeat) this.liftRoofs();
    if (k === 'i' && !e.repeat) this.toggleTips();
    if (k === 'g' && !e.repeat) { e.preventDefault(); this.openMap(); }
    if (k === 'c' && !e.repeat) this.runClock();
  }
}
