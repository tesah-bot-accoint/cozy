import * as THREE from 'three';
import { hash } from '../core/rng.ts';
import { facets, parts, type Part } from './shapes.ts';

/** A lump of leaves: a ball with dents, lit from above by lighter tops. */
function lump(r: number, flat: number, salt: number, low: string, high: string, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i), k = r * (0.88 + 0.24 * hash(Math.round(v.x * 50), Math.round(v.y * 50), Math.round(v.z * 50), salt));
    p.setXYZ(i, v.x * k, v.y * k * flat, v.z * k);
  }
  const f = facets(g), q = f.getAttribute('position'), n = q.count, col = new Float32Array(n * 3), a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  for (let i = 0; i < n; i++) { const face = Math.floor(i / 3), t = Math.min(1, Math.max(0, 0.5 + q.getY(i) / (2 * r * flat))) * 0.8 + 0.2 * hash(face, salt); c.copy(a).lerp(b, t).toArray(col, i * 3); }
  f.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return f.translate(x, y, z);
}
function join(...list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) out.setAttribute(k, new THREE.Float32BufferAttribute(list.flatMap((g) => [...g.getAttribute(k).array]), 3));
  return out;
}
const tube = (top: number, foot: number, h: number, n = 7) => facets(new THREE.CylinderGeometry(top, foot, h, n));
const dot = (r: number) => facets(new THREE.IcosahedronGeometry(r, 0));
const BARK = '#7c5a49';
const trunk = (h: number): Part[] => [[tube(0.1, 0.17, h), BARK, 0, h / 2], [tube(0.05, 0.07, 0.6, 5), BARK, 0.18, h * 0.85, 0, [0, 0, -0.7]], [tube(0.05, 0.07, 0.6, 5), BARK, -0.17, h * 0.9, 0.05, [0.3, 0, 0.7]]];
/** Spots all over a ball, for apples and blossom. */
const around = (n: number, r: number, y: number, flat: number, make: () => THREE.BufferGeometry, color: string): Part[] => Array.from({ length: n }, (_, i): Part => { const v = 1 - (2 * (i + 0.5)) / n, a = i * 2.4, s = Math.sqrt(1 - v * v); return [make(), color, Math.cos(a) * s * r, y + v * r * flat, Math.sin(a) * s * r]; });
const crown = (low: string, high: string, salt: number) => [lump(0.82, 0.85, salt, low, high, 0, 2.25, 0), lump(0.55, 0.85, salt + 1, low, high, 0.42, 1.85, 0.25), lump(0.55, 0.85, salt + 2, low, high, -0.4, 1.95, -0.25), lump(0.48, 0.85, salt + 3, low, high, 0.05, 2.9, 0.05)];

const TREES = [
  join(parts(trunk(1.7)), ...crown('#4f7f55', '#8fb56a', 1)),
  join(parts([...trunk(1.7), ...around(16, 0.86, 2.2, 0.85, () => dot(0.075), '#c9503f')]), ...crown('#5a8a50', '#a3bf66', 11)),
  join(parts([...trunk(1.7), ...around(34, 0.84, 2.3, 0.9, () => dot(0.07), '#fdf0f2')]), ...crown('#c77f97', '#f3c3cf', 21)),
  // A fir: tiers of needles, each a little turned.
  parts([[tube(0.09, 0.15, 0.7), BARK, 0, 0.35], ...[[0.98, 1.1, 1.0, '#3e6b5c'], [0.8, 1.0, 1.65, '#487a63'], [0.6, 0.9, 2.3, '#55896a'], [0.38, 0.8, 2.95, '#649972']].map(([r, h, y, c], i): Part => [facets(new THREE.ConeGeometry(r as number, h as number, 9)), c as string, 0, y as number, 0, [0, i * 0.5, 0]])]),
];
const BUSHES = [['#4b7d5a', '#86ae6c', '#d95f5a'], ['#5a7f4c', '#a9bd62', '#f4e3ea'], ['#4a7668', '#7fae8a', '#7a70c4']].map(([low, high, spots], i) =>
  join(lump(0.4, 0.95, 31 + i, low, high, 0, 0.42, 0), lump(0.29, 0.9, 41 + i, low, high, 0.24, 0.27, 0.13), lump(0.29, 0.9, 51 + i, low, high, -0.23, 0.28, -0.12), parts(around(18, 0.42, 0.44, 0.95, () => dot(0.035), spots).filter((p) => p[3]! > 0.3))));
const BEDS = [['#e2705f', '#f2b352'], ['#f0a8bf', '#fff1e2'], ['#8f7fd0', '#f4d267']].map((petals, k) => {
  const list: Part[] = [];
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, r = 0.4 * Math.sqrt((i + 0.4) / 15), h = 0.24 + 0.14 * hash(i, k, 61), x = Math.cos(a) * r, z = Math.sin(a) * r;
    list.push([tube(0.008, 0.01, h, 4), '#5f8a5b', x, h / 2, z], [facets(new THREE.CylinderGeometry(0.058, 0.03, 0.09, 6)), petals[i % 2], x, h + 0.03, z], [dot(0.028), '#f7d98a', x, h + 0.06, z], [facets(new THREE.ConeGeometry(0.03, 0.17, 4)), '#6f9c5c', x + 0.04, 0.08, z + 0.02, [0, a, -0.35]]);
  }
  return join(lump(0.45, 0.13, 71 + k, '#6f5646', '#8a6b55', 0, 0.01, 0), parts(list));
});
export const SHAPES: Record<'tree' | 'bush' | 'flowers', THREE.BufferGeometry[]> = { tree: TREES, bush: BUSHES, flowers: BEDS };

/** Stands under whatever grows indoors. The plant comes out of it at this height. */
export const POT_H = 0.27;
export const pot = parts([[tube(0.21, 0.15, 0.25, 12), '#c27a58', 0, 0.125], [tube(0.235, 0.235, 0.06, 12), '#d08a66', 0, 0.245], [tube(0.19, 0.19, 0.01, 12), '#5c4639', 0, 0.278]]);
