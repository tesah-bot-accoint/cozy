// Everything Three.js. Reads the World, never changes it.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tileOf, type TileMesh, type World } from '../core/world.ts';
import { STRIDE } from '../core/stones.ts';
import { WORLD_RADIUS } from '../core/constants.ts';
import { bend } from '../core/bend.ts';
import { BOARD, Ground, REACHES, SIZE, STEP } from '../core/ground.ts';
import { lifted, onGround, setRelief } from './lift.ts';
import { stoneMaterial } from './materials.ts';
import { dark, DAY_SECONDS, glow, lightAt, MORNING, NIGHTFALL, part, START } from '../core/daytime.ts';
import { setGlow } from './evening.ts';
import { Landscape } from './land.ts';
import { placeOf, regionOf } from '../core/land.ts';
import { Sky } from './sky.ts';
import { LaneLayer } from './lanes.ts';
import { OpeningLayer } from './openings.ts';
import { growth, PlantLayer } from './plants.ts';
import { RoofLayer } from './roofs.ts';
import { pictureOf, ThingLayer } from './things.ts';
import { stroll, WalkerLayer } from './walkers.ts';
import type { Thing, ThingKind } from '../core/doc.ts';

/** The meshes of one World. Worlds waiting in the pool keep theirs, hidden. */
class Layer {
  readonly group = new THREE.Group();
  readonly stones = new Map<number, THREE.Mesh>();
  /** All roofs, so that they can be lifted off together. */
  readonly attic = new THREE.Group();
  readonly roofs = new RoofLayer(this.attic);
  readonly openings = new OpeningLayer(this.group);
  readonly plants = new PlantLayer(this.group);
  readonly lanes = new LaneLayer(this.group);
  readonly things = new ThingLayer(this.group);
  readonly walkers = new WalkerLayer(this.group);
  world: World | null = null;
  /** Tiles of stone not yet fitted to the ground, and those that were split for it. */
  readonly rough = new Set<number>();
  readonly bent = new Set<number>();
  constructor() { this.group.add(this.attic); }
}

/** Steps along a square of ground, and how high or low the ground may lie. */
const PART = 40, HIGH = 12;
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 800);
  readonly controls: OrbitControls;
  private layers = new WeakMap<World, Layer>();
  private layer: Layer | null = null;
  onFrame = () => {};
  /** Is someone drawing or dragging? */
  steady = () => false;
  private stoneMat = stoneMaterial();
  private sun = new THREE.DirectionalLight('#ffe0bd', 3.3);
  private sky = new THREE.HemisphereLight('#cfd4ff', '#8a9a72', 1.7);
  private dirty = true;
  private clock = START;
  /** Where the clock is hurrying to after the Evening button, if it is. */
  private goal: number | null = null;
  /** Does time go by on its own? Not for those who asked their computer for less motion. */
  running = false;
  onClock = () => {};
  /** The time of day, from 0 to 1. Only the picture changes: nothing to save or undo. */
  get time() { return this.clock; }
  set time(t: number) { this.goal = null; this.clock = ((t % 1) + 1) % 1; this.shine(); this.onClock(); }
  /** Is it dark, with lamps and windows lit, or soon going to be? */
  get evening() { return dark(this.goal ?? this.clock); }
  set evening(on: boolean) { if (on === this.evening) return; const to = on ? NIGHTFALL : MORNING; if (stroll.still) this.time = to; else { this.goal = to; this.onClock(); } }
  /** While someone has hold of the sun, it stays where they have it. */
  grabbed = false;
  get hurrying() { return this.goal !== null; }
  /** Stay at this moment, also on the way to the evening. */
  rest() { if (this.goal !== null) this.time = this.clock; }
  private backdrop = new Sky();
  private from = new THREE.Vector3();
  private lit = -1;
  /** Light the scene as it is at this time. */
  private shine() {
    const l = lightAt(this.clock), [p, u] = part(this.clock), c = (to: THREE.Color, v: [number, number, number]) => to.setRGB(...v, THREE.SRGBColorSpace);
    c(this.scene.background as THREE.Color, l.haze); this.scene.fog!.color.copy(this.scene.background as THREE.Color);
    c(this.sun.color, l.sun); this.sun.intensity = l.sunlight; c(this.sky.color, l.sky); this.sky.intensity = l.skylight;
    this.from.set(...l.from); this.sun.position.copy(this.sun.target.position).addScaledVector(this.from, 64.3);
    this.backdrop.show(l, p === 'night' ? 1 : p === 'sunset' ? Math.max(0, (u - 0.74) / 0.26) : p === 'sunrise' ? Math.max(0, 1 - u / 0.24) : 0);
    setGlow((g) => glow(g, this.clock)); this.lit = this.clock; this.redraw();
  }
  private told = 0;
  private pass(seconds: number, now: number) {
    if (this.grabbed) return;
    if (this.goal !== null) {
      // Evening and day come in a few seconds, always forwards, like the real ones.
      const left = (((this.goal - this.clock) % 1) + 1) % 1, by = Math.max(0.0015, left * 2.2 * seconds, 0.12 * seconds);
      if (left <= by) { this.time = this.goal; return; }
      this.clock = (this.clock + by) % 1;
    } else if (this.running) this.clock = (this.clock + seconds / DAY_SECONDS) % 1; else return;
    // By day and at night the light stands still: nothing to draw.
    const still = (t: number) => { const [p] = part(t); return p === 'day' || p === 'night' ? p : ''; };
    if (this.goal !== null || now - this.told > 100) {
      this.told = now;
      if (!still(this.clock) || still(this.clock) !== still(this.lit)) this.shine();
      this.onClock();
    }
  }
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
    growth.instant = stroll.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.running = !stroll.still;
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog('#d8cfe0', 110, 480);
    this.scene.add(this.backdrop.mesh);
    this.scene.add(this.sky);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(3072, 3072);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.addBoard();

    this.camera.position.set(11, 13, 19);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: null as unknown as THREE.TOUCH, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.maxPolarAngle = 1.45; this.controls.minDistance = 5; this.controls.maxDistance = 130;
    this.controls.target.set(0, 0.8, 0);
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => {
      const t = this.controls.target, r = Math.hypot(t.x, t.z);
      if (r > WORLD_RADIUS) { t.x *= WORLD_RADIUS / r; t.z *= WORLD_RADIUS / r; }
      // Whoever turns or zooms in the middle of a drag goes on from what they see.
      this.eye = null; this.pushed = 0;
      this.follow();
      this.land.look(this.camera.position.distanceTo(t)); this.fitSun(); this.dirty = true;
    });
    this.controls.update();
    this.shine();
    this.fitSun();
    addEventListener('resize', () => this.resize());
    this.resize();
    // The graphics card can be reset, for example after sleep. Three.js sends everything again, but only when asked to draw.
    canvas.addEventListener('webglcontextrestored', () => this.redraw());
    const tick = () => { requestAnimationFrame(tick); this.onFrame(); this.frame(); };
    requestAnimationFrame(tick);
  }

  /** Hills and hollows, level under the houses. */
  readonly ground = new Ground();
  private felt = lifted(new THREE.MeshStandardMaterial({ color: '#7fa07c', roughness: 1, alphaTest: 0.5 }), 'ground');
  readonly land = new Landscape(this.felt);
  /** The round green the village stands on, with the land around it. */
  private addBoard() {
    const R = BOARD;
    // One square for each spot of the height map, split the same way; what lies outside the circle is left out.
    const n = Math.ceil(R / STEP) * 2, at: number[] = [], lie = (i: number) => (i - n / 2) * STEP, parts = new Map<number, number[]>(), before = this.felt.onBeforeCompile;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) at.push(lie(i), 0, lie(j));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(lie(i + 0.5), lie(j + 0.5)) < R + STEP) {
      const k = j * (n + 1) + i, p = Math.floor(j / PART) * 1000 + Math.floor(i / PART); let tri = parts.get(p); if (!tri) parts.set(p, (tri = []));
      tri.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
    }
    const lies = new THREE.Float32BufferAttribute(at, 3), up = new THREE.Float32BufferAttribute(at.map((_, i) => +(i % 3 === 1)), 3);
    this.felt.onBeforeCompile = (s, r) => {
      before.call(this.felt, s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLie;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLie = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLie;').replace('#include <alphatest_fragment>', `if (length(vLie) > ${R.toFixed(2)}) discard;`);
    };
    // In squares, so that those out of sight need no drawing.
    for (const [p, tri] of parts) {
      const shape = new THREE.BufferGeometry().setAttribute('position', lies).setAttribute('normal', up).setIndex(tri), half = (PART * STEP) / 2;
      // Hills are raised only while drawing, so there is room for them.
      shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(lie((p % 1000) * PART) + half, 0, lie(Math.floor(p / 1000) * PART) + half), half * 1.5 + HIGH);
      const felt = onGround(new THREE.Mesh(shape, this.felt)); felt.receiveShadow = true; felt.frustumCulled = true; this.scene.add(felt);
    }
    // Its edge is a grassy bank, down to the land outside.
    const green = lifted(new THREE.MeshStandardMaterial({ roughness: 1 }), 'ground'); green.color = this.felt.color;
    const bank = onGround(new THREE.Mesh(new THREE.CylinderGeometry(R - 0.02, R + 1.2, 4, 540, 1, true).translate(0, -2.01, 0), green)); bank.receiveShadow = true;
    this.scene.add(bank, this.land.group);
  }

  /** The camera rides over the hills, and stays above them. */
  private rise = 0;
  /** How far the ground holds the camera up. Taken back when the ground goes down, unless someone turned the camera meanwhile. */
  private pushed = 0;
  private follow() {
    const t = this.controls.target, c = this.camera.position, by = this.ground.at(t.x, t.z) - this.rise;
    this.rise += by; t.y += by; c.y += by - this.pushed;
    this.pushed = Math.max(0, this.floor() - c.y); c.y += this.pushed;
  }
  /** As low as the camera may be where it stands. */
  private floor(): number {
    const c = this.camera.position, r = Math.hypot(c.x, c.z);
    return Math.max(r < BOARD ? this.ground.at(c.x, c.z) + 0.6 : -1e9, r > WORLD_RADIUS ? this.land.height(c.x, c.z) + 0.8 : -1e9);
  }
  private fitSun() {
    const t = this.controls.target, size = Math.min(60, Math.max(12, this.camera.position.distanceTo(t) * 0.75));
    const cam = this.sun.shadow.camera;
    const x = Math.round(t.x), z = Math.round(t.z);
    if (Math.abs(cam.right - size) > size * 0.15) { cam.left = cam.bottom = -size; cam.right = cam.top = size; cam.near = 1; cam.far = 150; cam.updateProjectionMatrix(); this.renderer.shadowMap.needsUpdate = true; }
    if (this.sun.target.position.x !== x || this.sun.target.position.z !== z) {
      this.sun.target.position.set(x, 0, z); this.sun.position.copy(this.sun.target.position).addScaledVector(this.from, 64.3); this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.eye) { this.eye.aspect = w / h; this.eye.updateProjectionMatrix(); }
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
    this.land.show(placeOf(world.doc), regionOf(world.doc));
    const news = world.takeNews();
    for (const t of news.tiles) { this.stoneTile(layer, t, world.meshes.get(t)); layer.rough.add(t); }
    layer.world = world;
    if (this.ground.show(placeOf(world.doc), world.roofs())) { setRelief(this.ground); this.land.edge(this.ground); this.uneven(layer); this.settle(); }
    if (news.roofs) layer.roofs.show(world.roofs());
    // Walls also hold back the light of lamps.
    if (news.things || (news.tiles.size && world.things().some((t) => t.kind === 'lamp'))) layer.things.show(world);
    // A new wall changes walks as well.
    if (news.things || news.tiles.size) layer.walkers.show(world);
    if (news.lanes.size) layer.lanes.show(world, news.lanes);
    if (news.openings) layer.openings.show(world.openings());
    if (news.meadow) layer.plants.meadow(world.meadow, world);
    else for (const t of news.plants) layer.plants.ground(t, world);
    for (const t of news.ivy) layer.plants.climb(t, world.ivy.get(t));
    this.redraw();
  }

  /** The camera follows the ground once nobody is drawing any more and everything is built: else the picture would move away under the pointer. */
  settle() {
    const c = this.camera.position;
    if (!this.steady()) { if (this.eye) { c.copy(this.eye.position); this.eye = null; } this.follow(); this.camera.lookAt(this.controls.target); this.dirty = true; return; }
    // Only ground that rises over the camera lifts it, and the pointer goes on aiming from where the camera stood.
    const y = Math.max(this.eye?.position.y ?? c.y, this.floor()); if (y === c.y) return;
    this.camera.updateMatrixWorld(); this.eye ??= this.camera.clone(); c.y = y; this.camera.lookAt(this.controls.target); this.dirty = true;
  }
  /** Where the camera stood when it was lifted in the middle of a drag. */
  private eye: THREE.PerspectiveCamera | null = null;
  private was = new Float32Array(SIZE * SIZE);
  /** Which tiles have stones on ground that changed? */
  private uneven(layer: Layer) {
    const { h } = this.ground, w = this.was;
    for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) if (h[k] !== w[k]) {
      w[k] = h[k]; const x = i * STEP - REACHES, z = j * STEP - REACHES;
      for (const a of [-1.5, 1.5]) for (const b of [-1.5, 1.5]) layer.rough.add(tileOf(x + a, z + b));
    }
  }
  /** Make stones follow the ground where it bends, a few tiles at a time. */
  private smooth(ms: number) {
    const l = this.layer; if (!l?.rough.size || !l.world || this.steady()) return;
    const t0 = performance.now(), at = (x: number, z: number) => this.ground.at(x, z);
    for (const t of l.rough) {
      if (performance.now() - t0 > ms) break;
      l.rough.delete(t);
      const m = l.world.meshes.get(t); if (!m) continue;
      const b = bend(m.v, m.i, STRIDE, at), now = b ?? m;
      if (!b && !l.bent.has(t)) continue;
      if (b) l.bent.add(t); else l.bent.delete(t);
      this.stoneTile(l, t, now as TileMesh); this.redraw();
    }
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
    else { mesh = new THREE.Mesh(g, this.stoneMat); mesh.castShadow = mesh.receiveShadow = true; onGround(mesh); stones.set(t, mesh); group.add(mesh); }
  }

  /** Where a thing is right now: animals and people may be out for a walk. */
  where(t: Thing): { x: number; z: number } { return this.layer?.walkers.where(t) ?? t; }

  /** Look out over the land: someone who looks down steeply would hardly see where the village is now. */
  lookOut() {
    const t = this.controls.target, d = this.camera.position.clone().sub(t), far = d.length(), up = 0.24 * far;
    if (d.y <= up) return;
    const flat = Math.hypot(d.x, d.z) || 1, k = Math.sqrt(far * far - up * up) / flat;
    this.camera.position.set(t.x + d.x * k, t.y + up, t.z + (Math.hypot(d.x, d.z) ? d.z * k : far)); this.controls.update();
  }
  /** Draw small pictures of things, one for each canvas. False if the graphics card did not draw. */
  portraits(list: { kind: ThingKind; form: number; canvas: HTMLCanvasElement }[]): boolean {
    const r = this.renderer, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 60), light = new THREE.DirectionalLight('#fff0dc', 3.2), box = new THREE.Box3(), mid = new THREE.Vector3(), full = new THREE.Vector2(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    r.getSize(full); const px = Math.min(96, full.x, full.y), s = px * r.getPixelRatio(), shadows = r.shadowMap.needsUpdate;
    light.position.set(-3, 5, 4); scene.add(light, new THREE.HemisphereLight('#eef0ff', '#b9a890', 2.2)); scene.background = new THREE.Color('#efe7e2');
    r.shadowMap.needsUpdate = false; r.setViewport(0, 0, px, px); r.setScissor(0, 0, px, px); r.setScissorTest(true);
    for (const { kind, form, canvas } of list) {
      const { shape, size } = pictureOf(kind, form), m = new THREE.Mesh(shape, mat); m.rotation.y = kind === 'tree' || kind === 'bush' || kind === 'flowers' ? 0.4 : 0.6; scene.add(m);
      shape.computeBoundingBox(); box.copy(shape.boundingBox!); box.getCenter(mid); const far = (box.getSize(new THREE.Vector3()).length() / size) * 2.1;
      // A child is shown next to the size of a grown-up.
      if (size < 1) mid.y *= 1.25;
      cam.position.set(mid.x, mid.y + far * 0.22, mid.z + far); cam.lookAt(mid); r.render(scene, cam); scene.remove(m);
      const c = canvas.getContext('2d')!; c.drawImage(r.domElement, 0, r.domElement.height - s, s, s, 0, 0, canvas.width, canvas.height);
    }
    // Put the village back before anyone sees.
    r.setScissorTest(false); r.setViewport(0, 0, full.x, full.y); r.shadowMap.needsUpdate = shadows; mat.dispose(); r.render(this.scene, this.camera);
    return !r.getContext().isContextLost();
  }
  redraw() { this.dirty = true; this.renderer.shadowMap.needsUpdate = true; }

  private slow = 0;
  /** Is anything still coming up? */
  get growing() { return growth.now.value < growth.until; }
  /** Let everything that is still growing be fully grown. */
  ripen() { growth.now.value = Math.max(growth.now.value, growth.until); this.dirty = true; }
  private last = performance.now();
  private stepped = 0;
  /** Where the arrow keys lead: to the right, and ahead. */
  readonly going = { right: 0, ahead: 0 };
  private wander(seconds: number) {
    const { right, ahead } = this.going;
    if (!right && !ahead) return;
    const t = this.controls.target, c = this.camera.position, l = Math.hypot(t.x - c.x, t.z - c.z) || 1, fx = (t.x - c.x) / l, fz = (t.z - c.z) / l, far = Math.max(8, c.distanceTo(t)) * 0.9 * seconds / Math.hypot(right, ahead);
    // No further than the edge, and the camera keeps its distance.
    let x = t.x + (fx * ahead - fz * right) * far, z = t.z + (fz * ahead + fx * right) * far; const r = Math.hypot(x, z), k = r > WORLD_RADIUS ? WORLD_RADIUS / r : 1; x *= k; z *= k;
    c.x += x - t.x; c.z += z - t.z; t.x = x; t.z = z;
    this.controls.update();
  }
  private frame() {
    // Long pauses between frames do not make plants jump.
    const now = performance.now(), gone = (now - this.last) / 1000, step = Math.min(0.05, gone);
    this.last = now;
    this.pass(Math.min(0.25, gone), now);
    if (growth.now.value < growth.until) { growth.now.value += step; this.dirty = true; }
    if (this.layer?.walkers.moving) { stroll.now += step; if (now - this.stepped > 30) { this.stepped = now; this.layer.walkers.step(); this.dirty = true; } }
    this.wander(step);
    this.smooth(8);
    if (!this.dirty) return;
    this.dirty = false;
    this.layer?.plants.look(this.camera.position.x, this.camera.position.z);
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
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.eye ?? this.camera);
    return this.ray.ray;
  }
  /** Straight into the screen. */
  forward(): THREE.Vector3 { return (this.eye ?? this.camera).getWorldDirection(new THREE.Vector3()); }
  /** Where the pointer meets what is y above the ground. */
  onPlane(clientX: number, clientY: number, y = 0, ground = this.ground): [number, number] | null {
    const r = this.rayAt(clientX, clientY), t = ground.meet([r.origin.x, r.origin.y, r.origin.z], [r.direction.x, r.direction.y, r.direction.z], y);
    return t !== null && t > 0 && t < 400 ? [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t] : null;
  }
  /** Where a spot y above the ground shows. */
  toScreen(x: number, y: number, z: number): [number, number] {
    this.camera.updateMatrixWorld();
    const v = new THREE.Vector3(x, y + this.ground.at(x, z), z).project(this.camera), r = this.canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }
}
