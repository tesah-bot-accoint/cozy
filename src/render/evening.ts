import * as THREE from 'three';
import { GROUPS } from '../core/daytime.ts';
import { hash } from '../core/rng.ts';

/** How brightly each group of lamps and windows glows, from 0 (day) to 1 (night). */
const level = new Array<number>(GROUPS).fill(0);
const glowing: { m: THREE.MeshStandardMaterial; group: number; day: number; night: number }[] = [];
const shines: { m: THREE.MeshBasicMaterial | THREE.PointsMaterial; group: number; full: THREE.Color }[] = [];
const lights = new Map<THREE.Object3D, number>();

/** The group of a lamp or window, by its id. */
export const groupOf = (id: number): number => Math.floor(hash(id, 93) * GROUPS);
/** One of something for every group. */
export const eachGroup = <T>(make: (group: number) => T): T[] => Array.from({ length: GROUPS }, (_, g) => make(g));
/** Glass that is lit from within: faintly by day, brightly in the evening. */
export const lampGlass = (color: string, glow: string, day: number, night: number): THREE.MeshStandardMaterial[] => eachGroup((group) => {
  const m = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: day, roughness: 0.25 });
  glowing.push({ m, group, day, night });
  return m;
});
/** Light added to what is behind it, as strong as its group glows. */
export const shine = <M extends THREE.MeshBasicMaterial | THREE.PointsMaterial>(make: () => M): M[] => eachGroup((group) => { const m = make(); shines.push({ m, group, full: m.color.clone() }); m.color.multiplyScalar(level[group]); return m; });
/** Something that is there only while its group glows, such as a pool of light. */
export function nightOnly<T extends THREE.Object3D>(o: T, group: number): T { o.visible = level[group] > 0; lights.set(o, group); return o; }
export function forget(o: THREE.Object3D) { lights.delete(o); }
export function setGlow(of: (group: number) => number) {
  for (let g = 0; g < GROUPS; g++) level[g] = of(g);
  for (const { m, group, day, night } of glowing) m.emissiveIntensity = day + (night - day) * level[group];
  for (const { m, group, full } of shines) m.color.copy(full).multiplyScalar(level[group]);
  for (const [o, group] of lights) o.visible = level[group] > 0;
}

/** A soft round spot, bright in the middle. */
export function spotTexture(): THREE.Texture {
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const r = Math.min(1, Math.hypot((i % N) + 0.5 - N / 2, Math.floor(i / N) + 0.5 - N / 2) / (N / 2)), v = (1 - r) ** 2 * (1 + 2 * r);
    data.fill(Math.round(255 * v), i * 4, i * 4 + 3); data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
