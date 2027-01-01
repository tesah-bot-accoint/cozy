// Lifts whatever is drawn by the height of the ground below it. See core/ground.ts.
import * as THREE from 'three';
import { REACHES, SIZE, STEP, type Ground } from '../core/ground.ts';

const map = new THREE.DataTexture(new Float32Array(SIZE * SIZE), SIZE, SIZE, THREE.RedFormat, THREE.FloatType);
map.needsUpdate = true;
const relief = { value: map };
export function setRelief(g: Ground) { (map.image.data as Float32Array).set(g.h); map.needsUpdate = true; }

const HEAD = `
uniform sampler2D uRelief;
float reliefAt(vec2 p) {
  vec2 q = clamp((p + ${REACHES.toFixed(1)}) / ${STEP.toFixed(2)}, 0., ${(SIZE - 1.001).toFixed(3)}), c = floor(q), f = q - c; ivec2 i = ivec2(c);
  float a = texelFetch(uRelief, i + ivec2(1, 0), 0).r, b = texelFetch(uRelief, i + ivec2(0, 1), 0).r;
  if (f.x + f.y <= 1.) { float o = texelFetch(uRelief, i, 0).r; return o + (a - o) * f.x + (b - o) * f.y; }
  float e = texelFetch(uRelief, i + ivec2(1, 1), 0).r; return e + (b - e) * (1. - f.x) + (a - e) * (1. - f.y);
}`;
/** `each`: every point by the ground right below it, so that walls and roads follow the slope. `whole`: things keep their shape and are lifted by the ground at their foot. */
type How = 'each' | 'whole' | 'ground';
const foot = (how: How, at: string) => (how === 'whole' ? '(modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz' : at);

export function lifted<M extends THREE.Material>(m: M, how: How = 'each'): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
  m.customProgramCacheKey = () => `${key} lifted ${how}`;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uRelief = relief;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${HEAD}`)
      .replace('#include <project_vertex>', `vec4 mvPosition = vec4(transformed, 1.);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelMatrix * mvPosition; mvPosition.y += reliefAt(${foot(how, 'mvPosition.xz')});
mvPosition = viewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
worldPosition.y += reliefAt(${foot(how, 'worldPosition.xz')});
#endif`);
    // The ground itself and what lies flat on it is lit as it slopes.
    if (how === 'ground') s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `vec2 spotAt = (modelMatrix * vec4(position, 1.)).xz;
vec3 objectNormal = normalize(vec3(reliefAt(spotAt - vec2(.5, 0.)) - reliefAt(spotAt + vec2(.5, 0.)), 1., reliefAt(spotAt - vec2(0., .5)) - reliefAt(spotAt + vec2(0., .5))));`);
  };
  return m;
}
const depth = { each: lifted(new THREE.MeshDepthMaterial()), whole: lifted(new THREE.MeshDepthMaterial(), 'whole') };
/** Shadows are lifted as well, and nothing is left out of the picture for where it would be on flat ground. */
export function onGround<O extends THREE.Object3D>(o: O, how: 'each' | 'whole' = 'each'): O { o.frustumCulled = false; if (o.castShadow) o.customDepthMaterial = depth[how]; return o; }
