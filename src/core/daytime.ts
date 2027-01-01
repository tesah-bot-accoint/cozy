// The light of a whole day, as a pure function of the time. No browser, no Three.js.
type RGB = [number, number, number];
/** A day in real seconds. */
export const DAY_SECONDS = 600;
/** Times run from 0 to 1, beginning with the sunrise. */
export const PARTS = { sunrise: [0, 0.15], day: [0.15, 0.65], sunset: [0.65, 0.8], night: [0.8, 1] } as const;
/** The toy opens by day, three minutes before sunset. */
export const START = 0.35;
/** Where the Evening button goes, and where it comes back to. */
export const NIGHTFALL = 0.82, MORNING = 0.16;

export interface Light {
  /** Colour at the horizon (also far away on the board) and overhead. */
  haze: RGB; top: RGB;
  /** The sun, or the moon at night. */
  sun: RGB; sunlight: number;
  /** Light from everywhere. */
  sky: RGB; skylight: number;
  /** Where the sun or moon stands, seen from the board. Length 1. */
  from: RGB;
}
const rgb = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
const look = (haze: string, top: string, sun: string, sunlight: number, sky: string, skylight: number) => ({ haze: rgb(haze), top: rgb(top), sun: rgb(sun), sunlight, sky: rgb(sky), skylight });
type Look = ReturnType<typeof look>;
const DAY = look('#d8cfe0', '#a9b9e6', '#ffe0bd', 3.3, '#cfd4ff', 1.7);
const NIGHT = look('#4b4a78', '#23244c', '#b9b4ee', 0.9, '#b3a9d6', 0.95);
/** Moments of the sunset and of the sunrise, each from 0 to 1. The sun is gone where it gives no light. */
const DOWN = 0.74, UP = 0.24;
const SUNSET: [number, Look][] = [
  [0, DAY],
  [0.32, look('#f3d2ae', '#a8a6d2', '#ffc27d', 3.5, '#ecd2d6', 1.9)],
  [0.55, look('#f2a06f', '#8a7bb4', '#ff9450', 3.6, '#ecbcb8', 2.1)],
  [DOWN, look('#c56f8b', '#54508e', '#ff6a4a', 0, '#c39ac8', 1.85)],
  [1, NIGHT],
];
const SUNRISE: [number, Look][] = [
  [0, NIGHT],
  [UP, look('#8f6f9f', '#3f4480', '#ff8f7a', 0, '#c9a6cf', 1.75)],
  [0.45, look('#f0a9a8', '#7f86c0', '#ffa888', 3, '#ecc4cc', 1.95)],
  [0.7, look('#f7d3a8', '#9fa9d8', '#ffcb85', 3.5, '#eed8d8', 1.85)],
  [1, DAY],
];
const ease = (t: number) => t * t * (3 - 2 * t), clamp = (t: number) => Math.max(0, Math.min(1, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function along(keys: [number, Look][], u: number): Look {
  let i = 1; while (i < keys.length - 1 && u > keys[i][0]) i++;
  const [s, a] = keys[i - 1], [e, b] = keys[i], t = ease(clamp((u - s) / (e - s)));
  return { haze: mix3(a.haze, b.haze, t), top: mix3(a.top, b.top, t), sun: mix3(a.sun, b.sun, t), sunlight: mix(a.sunlight, b.sunlight, t), sky: mix3(a.sky, b.sky, t), skylight: mix(a.skylight, b.skylight, t) };
}

const D = Math.PI / 180;
/** By day the sun stands still, so that the light to build by is steady; the moon stands in the same place. */
const HIGH = [Math.asin(48 / Math.hypot(34, 48, 26)), Math.atan2(26, -34)], WEST = [5 * D, 196 * D], EAST = [5 * D, 22 * D];
const aim = ([h, a]: number[]): RGB => [Math.cos(h) * Math.cos(a), Math.sin(h), Math.cos(h) * Math.sin(a)];
const between = (a: number[], b: number[], t: number) => aim([mix(a[0], b[0], t), mix(a[1], b[1], t)]);

/** Which part of the day, and how far into it. */
export function part(time: number): [keyof typeof PARTS, number] {
  const t = ((time % 1) + 1) % 1;
  for (const k of ['sunrise', 'day', 'sunset', 'night'] as const) if (t < PARTS[k][1]) return [k, (t - PARTS[k][0]) / (PARTS[k][1] - PARTS[k][0])];
  return ['night', 1];
}
export function lightAt(time: number): Light {
  const [p, u] = part(time);
  if (p === 'day') return { ...DAY, from: aim(HIGH) };
  if (p === 'night') return { ...NIGHT, from: aim(HIGH) };
  if (p === 'sunset') return { ...along(SUNSET, u), from: u < DOWN ? between(HIGH, WEST, ease(u / DOWN)) : aim(HIGH) };
  return { ...along(SUNRISE, u), from: u > UP ? between(EAST, HIGH, ease((u - UP) / (1 - UP))) : aim(HIGH) };
}

/** Lamps and windows are lit in groups, one after the other. */
export const GROUPS = 6;
/** How brightly a group glows, from 0 to 1. */
export function glow(group: number, time: number): number {
  const [p, u] = part(time);
  if (p === 'day') return 0;
  if (p === 'night') return 1;
  return p === 'sunset' ? ease(clamp((u - 0.45 - group * 0.06) / 0.07)) : 1 - ease(clamp((u - 0.2 - group * 0.06) / 0.07));
}
export function dark(time: number): boolean {
  let n = 0;
  for (let g = 0; g < GROUPS; g++) n += glow(g, time);
  return n > GROUPS / 2;
}
