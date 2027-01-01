// The map of the whole land. A click moves the village there.
import type { Pt } from '../core/doc.ts';
import { heightAt, LAND_X, LAND_Z, landAt, REGIONS, type RegionKind } from '../core/land.ts';
import { colorAt } from '../core/scenery.ts';
import { hash } from '../core/rng.ts';

const W = 720, H = 480, SCALE = (2 * LAND_X) / W;
const SEA = [[166, 205, 222], [140, 187, 212]];

/** Paint the map, a few rows at a time. */
function* paint(c: CanvasRenderingContext2D): Generator<void> {
  const small = document.createElement('canvas'), q = small.getContext('2d')!; small.width = W / 2; small.height = H / 2;
  const row = q.createImageData(W / 2, 1), at = (i: number) => i * SCALE - LAND_X;
  // Every second point is worked out. That is fine enough for a map, and four times as quick.
  let next = new Float32Array(W + 1), now = new Float32Array(W + 1);
  const fill = (to: Float32Array, j: number) => { for (let i = 0; i <= W; i += 2) { to[i] = heightAt(at(i), j * SCALE - LAND_Z); if (i) to[i - 1] = (to[i] + to[i - 2]) / 2; } };
  fill(now, 0);
  for (let j = 0; j < H; j += 2) {
    fill(next, j + 2);
    for (let i = 0; i < W; i += 2) {
      const h = now[i], e = (now[Math.min(W, i + 2)] - h) / (2 * SCALE), s = (next[i] - h) / (2 * SCALE);
      let r, g, b;
      if (h <= 0) { const t = Math.min(1, -h / 10); [r, g, b] = SEA[0].map((v, k) => v + (SEA[1][k] - v) * t); }
      else { const light = 1 + Math.max(-0.28, Math.min(0.24, (e + s) * 0.42)); [r, g, b] = colorAt(at(i), j * SCALE - LAND_Z, Math.hypot(e, s)).map((v) => v * 255 * light); }
      const o = i * 2; row.data[o] = r; row.data[o + 1] = g; row.data[o + 2] = b; row.data[o + 3] = 255;
    }
    q.putImageData(row, 0, j / 2); c.drawImage(small, 0, j / 2, W / 2, 1, 0, j, W, 2);
    [now, next] = [next, now];
    yield;
  }
  c.imageSmoothingQuality = 'high'; c.drawImage(small, 0, 0, W, H);
  // Little drawings say what grows where.
  const cell = 21;
  for (let j = 0; j < H / cell; j++) {
    for (let i = 0; i < W / cell; i++) {
      const x = (i + 0.2 + 0.6 * hash(i, j, 900)) * cell, y = (j + 0.2 + 0.6 * hash(i, j, 901)) * cell, { kind, h } = landAt(x * SCALE - LAND_X, y * SCALE - LAND_Z);
      if (kind !== 'water' && h > 1.5) sign(c, kind, x, y, hash(i, j, 902));
    }
    yield;
  }
}
function sign(c: CanvasRenderingContext2D, kind: RegionKind, x: number, y: number, u: number) {
  const poly = (color: string, ...p: number[]) => { c.fillStyle = color; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(x + p[i], y + p[i + 1]); c.fill(); };
  const dot = (color: string, a: number, b: number, r: number, flat = 1) => { c.fillStyle = color; c.beginPath(); c.ellipse(x + a, y + b, r, r * flat, 0, 0, 7); c.fill(); };
  const line = (color: string, w: number, ...p: number[]) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(x + p[i], y + p[i + 1]); c.stroke(); };
  if (kind === 'mountains') { const s = 0.8 + 0.5 * u; poly('#7b757c', -9 * s, 6, 0, -9 * s, 9 * s, 6); poly('#a39ca0', -9 * s, 6, 0, -9 * s, -1, 6); poly('#f4f5f9', -3.4 * s, -3.2 * s, 0, -9 * s, 3.4 * s, -3.2 * s, 1, -1.6 * s, -1, -3 * s); }
  else if (kind === 'pines' || (kind === 'snow' && u < 0.45)) { const a = kind === 'snow' ? '#7f9aa6' : '#375f54'; line('#6b4f42', 1.4, 0, 3, 0, 6); poly(a, -4.6, 3.5, 0, -8, 4.6, 3.5); if (kind === 'snow') poly('#fff', -2, -3, 0, -8, 2, -3); }
  else if (kind === 'forest' || (kind === 'meadow' && u < 0.22)) { line('#6b4f42', 1.6, 0, 1, 0, 6); dot('#466f45', 0, -2, 4.8); dot('#5d8a55', -1, -3, 3); }
  else if (kind === 'meadow' && u > 0.75) { dot('#f6e7d8', 0, 0, 1.4); dot('#e98a7b', 4, 2, 1.4); dot('#f2bd5c', -3, 3, 1.4); }
  else if (kind === 'jungle') { line('#6f5340', 1.5, 0, 6, 1.5, -2); for (const a of [-2.9, -2.1, -1.1, -0.2, 0.6, 2.5]) line('#2c6336', 1.8, 1.5, -2, 1.5 + 5.5 * Math.cos(a), -2 + 4.6 * Math.sin(a)); }
  else if (kind === 'savanna' && u < 0.55) { line('#6f5340', 1.3, 0, 5, 0, -1); dot('#7d8a3f', 0, -2, 5.5, 0.38); }
  else if (kind === 'desert') { if (u < 0.3) { line('#4c8058', 2.2, 0, 5, 0, -5); line('#4c8058', 1.6, 0, 1, 3.4, 1, 3.4, -2.5); line('#4c8058', 1.6, 0, 2.5, -3.2, 2.5, -3.2, -0.5); } else if (u < 0.75) line('#c2935a', 1.2, -6, 2, -2, -0.5, 1, 0.5, 5, 2); }
  else if (kind === 'coast' && u < 0.2) dot('#c9b078', 0, 0, 1.6, 0.6);
}

export class LandMap {
  readonly box = document.createElement('dialog');
  private canvas = document.createElement('canvas');
  private pin = document.createElement('div');
  private label = document.createElement('p');
  private buttons = new Map<RegionKind, HTMLButtonElement>();
  private job: Generator<void> | null = null;
  constructor(go: (to: Pt | RegionKind) => void) {
    const { box, canvas, pin, label } = this, sheet = document.createElement('div'), frame = document.createElement('div'), list = document.createElement('div'), head = document.createElement('div');
    box.id = 'map'; box.setAttribute('aria-label', 'Map of the land'); sheet.className = 'sheet'; frame.className = 'frame'; list.className = 'regions'; head.className = 'head'; pin.className = 'pin'; pin.title = 'Your village';
    canvas.width = W; canvas.height = H; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The land: cold in the north, warm in the south, mountains in the middle');
    const close = document.createElement('button'); close.id = 'map-close'; close.type = 'button'; close.textContent = 'Close'; close.addEventListener('click', () => box.close());
    head.append(label, close); frame.append(canvas, pin); sheet.append(head, frame, list); box.append(sheet); document.body.append(box);
    for (const [kind, r] of Object.entries(REGIONS) as [RegionKind, (typeof REGIONS)[RegionKind]][]) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.region = kind; b.textContent = r.name; b.style.setProperty('--ground', r.ground);
      b.addEventListener('click', () => { box.close(); go(kind); }); list.append(b); this.buttons.set(kind, b);
    }
    const spot = (e: MouseEvent): Pt => { const b = canvas.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * 2 * LAND_X - LAND_X, ((e.clientY - b.top) / b.height) * 2 * LAND_Z - LAND_Z]; };
    canvas.addEventListener('click', (e) => { const to = spot(e); box.close(); go(to); });
    canvas.addEventListener('pointermove', (e) => { const k = landAt(...spot(e)).kind; this.say(k === 'water' ? 'Water' : REGIONS[k].name); });
    canvas.addEventListener('pointerleave', () => this.say());
    // A press beside the sheet closes it.
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private say(what = '') { this.label.textContent = what || 'Where should your village stand?'; }
  get open() { return this.box.open; }
  /** Show where the village is. */
  mark([x, z]: Pt, region: RegionKind) {
    this.pin.style.left = `${((x + LAND_X) / (2 * LAND_X)) * 100}%`; this.pin.style.top = `${((z + LAND_Z) / (2 * LAND_Z)) * 100}%`;
    for (const [k, b] of this.buttons) b.setAttribute('aria-pressed', String(k === region));
  }
  show([x, z]: Pt, region: RegionKind) {
    if (this.box.open) return;
    this.mark([x, z], region);
    this.say(); this.box.showModal(); this.buttons.get(region)!.focus({ preventScroll: true });
    if (this.canvas.dataset.done) return;
    this.job ??= paint(this.canvas.getContext('2d')!);
    const go = () => {
      if (!this.box.open) return;
      const end = performance.now() + 14;
      while (performance.now() < end) if (this.job!.next().done) { this.canvas.dataset.done = 'true'; return; }
      requestAnimationFrame(go);
    };
    go();
  }
}
