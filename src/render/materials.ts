import * as THREE from 'three';
import { lifted } from './lift.ts';

/**
 * Stones are plain prisms so that they fit exactly. Their worn, rounded look is painted on:
 * near the edge of a face the normal leans outwards, and a little noise roughens the surface.
 */
export function stoneMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 face;\nvarying vec4 vFace;\nvarying vec3 vAt;\nvarying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vAt = position; vN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vFace; varying vec3 vAt; varying vec3 vN;
float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grain = n3(vAt * 9.) * .6 + n3(vAt * 31.) * .4;
diffuseColor.rgb *= .84 + .3 * grain;
float wob = (n3(vAt * 6.) - .5) * .03;
// From afar or at a flat angle a joint is thinner than a pixel. Spread it out then, or it breaks up into dots.
vec2 px = min(fwidth(vFace.xy), vec2(.3));
float side = min(vFace.x, vFace.z - vFace.x), level = min(vFace.y, vFace.w - vFace.y);
float seam = (1. - smoothstep(-.002, .035 + px.x, side + wob)) / (1. + px.x * 12.), bed = (1. - smoothstep(-.002, .035 + px.y, level + wob)) / (1. + px.y * 12.);
diffuseColor.rgb *= 1. - .5 * max(seam, bed);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (abs(vN.y) < .5) {
  float R = .085;
  float a = smoothstep(R, 0., vFace.x) - smoothstep(R, 0., vFace.z - vFace.x);
  float b = smoothstep(R, 0., vFace.y) - smoothstep(R, 0., vFace.w - vFace.y);
  vec3 N = normalize(vN), T = vec3(-N.z, 0., N.x);
  // Lean edges over a pixel at least, and leave out what is finer than one.
  float fine = 1. - smoothstep(.02, .12, max(fwidth(vAt.x), max(fwidth(vAt.y), fwidth(vAt.z))));
  vec3 bump = N + T * dFdxSign(a) + vec3(0., -b * .75, 0.) + (vec3(n3(vAt * 13.), n3(vAt * 13. + 7.), n3(vAt * 13. + 19.)) - .5) * .24 * fine;
  normal = normalize((viewMatrix * vec4(bump, 0.)).xyz);
}`)
      // u grows counter-clockwise around the stone, which is the direction (-n.z, 0, n.x).
      .replace('dFdxSign(a)', '(-a * .75)');
  };
  return lifted(m);
}
