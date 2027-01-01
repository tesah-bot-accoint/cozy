import * as THREE from 'three';
import { hash } from '../core/rng.ts';
import { groupOf, lampGlass } from './evening.ts';
import { lifted, onGround } from './lift.ts';
import type { Opening } from '../core/openings.ts';

type Box = [x: number, y: number, z: number, w: number, h: number, d: number, color: string];
/** Boxes with their colours baked in, merged into one geometry. x runs along the wall, y up. */
function boxes(list: Box[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color();
  for (const [x, y, z, w, h, d, color] of list) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.getAttribute('position'), n = g.getAttribute('normal');
    c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const BEAM = '#6b4a45', F = 0.08;
function frame(w: number, h: number, sill: boolean): Box[] {
  const list: Box[] = [[-w / 2 + F / 2, h / 2, 0, F, h, 0.3, BEAM], [w / 2 - F / 2, h / 2, 0, F, h, 0.3, BEAM], [0, h - F / 2, 0, w - 2 * F, F, 0.3, BEAM]];
  if (sill) list.push([0, F / 2, 0, w - 2 * F, F, 0.36, '#80594f']);
  return list;
}
const DOORS = ['#3f7a72', '#b4604f', '#c08a3e', '#56689a'];
function door(w: number, h: number, paint: string): Box[] {
  const list = frame(w, h, false), n = 5, iw = w - 2 * F, ih = h - F, light = new THREE.Color(paint).offsetHSL(0, 0, 0.035).getStyle();
  for (let i = 0; i < n; i++) list.push([-iw / 2 + (iw * (i + 0.5)) / n, ih / 2, 0, iw / n - 0.014, ih - 0.02, 0.08, i % 2 ? paint : light]);
  list.push([0, ih / 2, 0, iw, ih, 0.05, '#2f2b3a']);
  for (const y of [0.28, 0.76]) list.push([0, ih * y, 0, iw - 0.04, 0.09, 0.12, '#4b3638']);
  for (const s of [-1, 1]) list.push([iw / 2 - 0.13, ih * 0.5, s * 0.075, 0.06, 0.06, 0.07, '#e8c06a']);
  return list;
}
function windowBars(w: number, h: number): Box[] {
  const list = frame(w, h, true), iw = w - 2 * F, ih = h - 2 * F;
  list.push([0, h / 2, 0, 0.045, ih, 0.09, '#f0e2cc'], [0, h / 2, 0, iw, 0.045, 0.086, '#f0e2cc']);
  return list;
}

const wood = lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
const glass = lampGlass('#ffcf85', '#ff9d45', 0.55, 1.7).map((m) => lifted(m));
const cache = new Map<string, THREE.BufferGeometry>();
const shared = (key: string, make: () => THREE.BufferGeometry) => { let g = cache.get(key); if (!g) cache.set(key, (g = make())); return g; };

export class OpeningLayer {
  private shown = new Map<Opening, THREE.Group>();
  constructor(private parent: THREE.Group) {}

  show(list: readonly Opening[]) {
    const now = new Set(list);
    for (const [o, g] of this.shown) if (!now.has(o)) { this.parent.remove(g); this.shown.delete(o); }
    for (const o of list) if (!this.shown.has(o)) { const g = make(o); this.shown.set(o, g); this.parent.add(g); }
  }
}

function make(o: Opening): THREE.Group {
  // A little larger than the hole: the edge is hidden in the stone, and no light gets in beside it.
  const g = new THREE.Group(), w = o.width + 0.02, h = o.y1 - o.y0 + 0.02, paint = Math.floor(hash(o.id, 71) * DOORS.length);
  const body = new THREE.Mesh(shared(o.kind + paint, () => boxes(o.kind === 'door' ? door(w, h, DOORS[paint]) : windowBars(w, h))), wood);
  g.add(body);
  if (o.kind === 'window') { const pane = new THREE.Mesh(shared('pane', () => new THREE.BoxGeometry(w - 2 * F, h - 2 * F, 0.03)), glass[groupOf(o.id)]); pane.position.y = h / 2; onGround(pane); g.add(pane); }
  body.castShadow = body.receiveShadow = true; onGround(body);
  g.position.set(o.x, o.y0 - 0.01, o.z);
  g.rotation.y = Math.atan2(-o.tz, o.tx);
  return g;
}
