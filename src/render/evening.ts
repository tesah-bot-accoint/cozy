import * as THREE from 'three';

/** How dark it is, from 0 (day) to 1 (evening). Shared by everything that glows. */
const glowing: { m: THREE.MeshStandardMaterial; day: number; night: number }[] = [];
const lights: THREE.Object3D[] = [];
let dark = false;

/** Glass that is lit from within: faintly by day, brightly in the evening. */
export function lampGlass(color: string, glow: string, day: number, night: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: day, roughness: 0.25 });
  glowing.push({ m, day, night });
  return m;
}
/** Something that is there in the evening only, such as a pool of light. */
export function nightOnly<T extends THREE.Object3D>(o: T): T { o.visible = dark; lights.push(o); return o; }
export function forget(o: THREE.Object3D) { const i = lights.indexOf(o); if (i >= 0) lights.splice(i, 1); }
export function setEvening(on: boolean) {
  dark = on;
  for (const { m, day, night } of glowing) m.emissiveIntensity = on ? night : day;
  for (const o of lights) o.visible = on;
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
