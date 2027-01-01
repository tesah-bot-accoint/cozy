// Everything Three.js. Reads the World, never changes it.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TileMesh, World } from '../core/world.ts';
import { STRIDE } from '../core/stones.ts';
import { WORLD_RADIUS } from '../core/constants.ts';
import { stoneMaterial } from './materials.ts';
import { OpeningLayer } from './openings.ts';
import { growth, PlantLayer } from './plants.ts';
import { RoofLayer } from './roofs.ts';

/** The meshes of one World. Worlds waiting in the pool keep theirs, hidden. */
class Layer {
  readonly group = new THREE.Group();
  readonly stones = new Map<number, THREE.Mesh>();
  /** All roofs, so that they can be lifted off together. */
  readonly attic = new THREE.Group();
  readonly roofs = new RoofLayer(this.attic);
  readonly openings = new OpeningLayer(this.group);
  readonly plants = new PlantLayer(this.group);
  constructor() { this.group.add(this.attic); }
}

const HAZE = new THREE.Color('#d8cfe0');

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 260);
  readonly controls: OrbitControls;
  private layers = new WeakMap<World, Layer>();
  private layer: Layer | null = null;
  onFrame = () => {};
  private stoneMat = stoneMaterial();
  private sun = new THREE.DirectionalLight('#ffe0bd', 3.3);
  private dirty = true;
  private off = false;
  /** Are the roofs lifted off, to see and build inside? Only the picture changes: the houses keep their roofs. */
  get lifted() { return this.off; }
  set lifted(v: boolean) { this.off = v; if (this.layer) this.layer.attic.visible = !v; this.redraw(); }

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    growth.instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scene.background = HAZE;
    this.scene.fog = new THREE.Fog(HAZE, 60, 170);
    this.scene.add(new THREE.HemisphereLight('#cfd4ff', '#8a9a72', 1.7));
    this.sun.position.set(-17, 24, 13);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(3072, 3072);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.addBoard();

    this.camera.position.set(11, 13, 19);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: null as unknown as THREE.TOUCH, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.maxPolarAngle = 1.45; this.controls.minDistance = 5; this.controls.maxDistance = 85;
    this.controls.target.set(0, 0.8, 0);
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => {
      const t = this.controls.target, r = Math.hypot(t.x, t.z);
      if (r > WORLD_RADIUS) { t.x *= WORLD_RADIUS / r; t.z *= WORLD_RADIUS / r; }
      this.fitSun(); this.dirty = true;
    });
    this.controls.update();
    this.fitSun();
    addEventListener('resize', () => this.resize());
    this.resize();
    // The graphics card can be reset, for example after sleep. Three.js sends everything again, but only when asked to draw.
    canvas.addEventListener('webglcontextrestored', () => this.redraw());
    const tick = () => { requestAnimationFrame(tick); this.onFrame(); this.frame(); };
    requestAnimationFrame(tick);
  }

  /** A round wooden board covered in felt: the scene is a toy on a table. */
  private addBoard() {
    const R = WORLD_RADIUS + 1.6;
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.5, 128), new THREE.MeshStandardMaterial({ color: '#7fa07c', roughness: 1 }));
    felt.position.y = -0.25; felt.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.8, R + 0.2, 1.6, 128), new THREE.MeshStandardMaterial({ color: '#9b7269', roughness: 0.8 }));
    rim.position.y = -0.92; rim.receiveShadow = true;
    this.scene.add(felt, rim);
  }

  private fitSun() {
    const t = this.controls.target, size = Math.min(WORLD_RADIUS + 4, Math.max(12, this.camera.position.distanceTo(t) * 0.75));
    const cam = this.sun.shadow.camera;
    const x = Math.round(t.x), z = Math.round(t.z);
    if (Math.abs(cam.right - size) > size * 0.15) { cam.left = cam.bottom = -size; cam.right = cam.top = size; cam.near = 1; cam.far = 130; cam.updateProjectionMatrix(); this.renderer.shadowMap.needsUpdate = true; }
    if (this.sun.target.position.x !== x || this.sun.target.position.z !== z) {
      this.sun.target.position.set(x, 0, z); this.sun.position.set(x - 34, 48, z + 26); this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /** Show this world, copying whatever changed to the graphics card. */
  sync(world: World) {
    let layer = this.layers.get(world);
    if (!layer) this.layers.set(world, (layer = new Layer()));
    if (layer !== this.layer) {
      if (this.layer) this.scene.remove(this.layer.group);
      this.scene.add(layer.group); this.layer = layer;
    }
    layer.attic.visible = !this.off;
    const news = world.takeNews();
    for (const t of news.tiles) this.stoneTile(layer, t, world.meshes.get(t));
    if (news.roofs) layer.roofs.show(world.roofs());
    if (news.openings) layer.openings.show(world.openings());
    if (news.meadow) layer.plants.meadow(world.meadow, world);
    else for (const t of news.plants) layer.plants.ground(t, world);
    for (const t of news.ivy) layer.plants.climb(t, world.ivy.get(t));
    this.redraw();
  }

  private stoneTile({ group, stones }: Layer, t: number, m?: TileMesh) {
    let mesh = stones.get(t);
    if (!m) { if (mesh) { mesh.geometry.dispose(); group.remove(mesh); stones.delete(t); } return; }
    const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(m.v, STRIDE);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(b, 3, 3));
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(b, 3, 6));
    g.setAttribute('face', new THREE.InterleavedBufferAttribute(b, 4, 9));
    g.setIndex(new THREE.BufferAttribute(m.i, 1));
    if (mesh) { mesh.geometry.dispose(); mesh.geometry = g; }
    else { mesh = new THREE.Mesh(g, this.stoneMat); mesh.castShadow = mesh.receiveShadow = true; stones.set(t, mesh); group.add(mesh); }
  }

  redraw() { this.dirty = true; this.renderer.shadowMap.needsUpdate = true; }

  private slow = 0;
  /** Is anything still coming up? */
  get growing() { return growth.now.value < growth.until; }
  /** Let everything that is still growing be fully grown. */
  ripen() { growth.now.value = Math.max(growth.now.value, growth.until); this.dirty = true; }
  private last = performance.now();
  private frame() {
    // Long pauses between frames do not make plants jump.
    const now = performance.now(), step = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (growth.now.value < growth.until) { growth.now.value += step; this.dirty = true; }
    if (!this.dirty) return;
    this.dirty = false;
    const t = performance.now();
    this.renderer.render(this.scene, this.camera);
    // On a machine that cannot keep up, draw fewer pixels rather than stutter.
    this.slow = performance.now() - t > 45 ? this.slow + 1 : 0;
    const ratio = this.renderer.getPixelRatio();
    if (this.slow > 5 && ratio > 1) { this.renderer.setPixelRatio(Math.max(1, ratio * 0.75)); this.resize(); this.slow = 0; }
  }

  // ---- pointer maths -------------------------------------------------------
  private ray = new THREE.Raycaster();
  rayAt(clientX: number, clientY: number): THREE.Ray {
    const r = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return this.ray.ray;
  }
  /** Straight into the screen. */
  forward(): THREE.Vector3 { return this.camera.getWorldDirection(new THREE.Vector3()); }
  /** Where the pointer meets the horizontal plane at height y. */
  onPlane(clientX: number, clientY: number, y = 0): [number, number] | null {
    const r = this.rayAt(clientX, clientY), t = (y - r.origin.y) / r.direction.y;
    return t > 0 && Number.isFinite(t) && t < 400 ? [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t] : null;
  }
  toScreen(x: number, y: number, z: number): [number, number] {
    this.camera.updateMatrixWorld();
    const v = new THREE.Vector3(x, y, z).project(this.camera), r = this.canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }
}
