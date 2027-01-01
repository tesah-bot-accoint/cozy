import * as THREE from 'three';
import type { Light } from '../core/daytime.ts';

const vertex = 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const fragment = `varying vec3 dir; uniform vec3 haze, top, sun, from; uniform float warm, night;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(dir); float up = max(d.y, 0.0), c = dot(d, from);
  vec3 col = mix(haze, top, pow(smoothstep(0.0, 0.75, up), 0.8));
  // A glow around the low sun, and its disc.
  col = mix(col, sun, warm * (0.55 * pow(max(c, 0.0), 14.0) + 0.25 * pow(max(c, 0.0), 3.0) * (1.0 - up)));
  col = mix(col, vec3(1.0, 0.93, 0.78), warm * smoothstep(0.9975, 0.9985, c));
  // A moon and a few stars.
  vec3 q = d * 42.0, cell = floor(q); float s = hash(cell), star = step(0.985, s) * smoothstep(0.16, 0.05, length(fract(q) - 0.5));
  col += night * star * smoothstep(0.03, 0.25, up) * 0.55;
  col = mix(col, vec3(0.96, 0.94, 0.86), night * smoothstep(0.9982, 0.9988, c));
  gl_FragColor = vec4(col, 1.0);
}`;

/** The sky around the board, always as far away as can be seen. */
export class Sky {
  private u = { haze: { value: new THREE.Color() }, top: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, from: { value: new THREE.Vector3(0, 1, 0) }, warm: { value: 0 }, night: { value: 0 } };
  readonly mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false }));
  constructor() {
    this.mesh.renderOrder = -10; this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (_r, _s, camera) => { this.mesh.position.copy(camera.position); this.mesh.updateMatrixWorld(); this.mesh.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, this.mesh.matrixWorld); };
  }
  show(l: Light, night: number) {
    // These colours go to the screen as they are.
    this.u.haze.value.setRGB(...l.haze, THREE.LinearSRGBColorSpace); this.u.top.value.setRGB(...l.top, THREE.LinearSRGBColorSpace); this.u.sun.value.setRGB(...l.sun, THREE.LinearSRGBColorSpace);
    this.u.from.value.set(...l.from); this.u.night.value = night; this.u.warm.value = (1 - night) * Math.min(1, l.sunlight / 2) * Math.max(0, Math.min(1, (0.72 - l.from[1]) / 0.3));
  }
}
