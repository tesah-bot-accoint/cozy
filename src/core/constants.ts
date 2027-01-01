// World units are metres.
export const WALL_THICKNESS = 0.5;
export const HALF = WALL_THICKNESS / 2;
/** Course heights, bottom to top. Shared by every wall so crossing walls always line up. */
export const COURSES = [0.42, 0.38, 0.43, 0.37, 0.41, 0.39];
export const COURSE_Y: number[] = COURSES.reduce((a, h) => [...a, a[a.length - 1] + h], [0]);
export const WALL_HEIGHT = COURSE_Y[COURSES.length];
export const STONE_LENGTH = 0.8;
/** Mortar joint. Where joints meet the hole is wider than one joint, so this stays well below the 5% limit. */
export const GAP = 0.0048;
/** Seeds of different walls never sit closer than this. */
export const MIN_SEED = 0.4;
/**
 * Half size of the box a stone can never leave, measured from its seed. Any point of a wall is at
 * most half a seed spacing (0.54, or 0.64 beside an opening) + MIN_SEED + HALF from a seed that
 * counts, so this must be >= 1.29.
 */
export const REACH = 1.3;
export const WORLD_RADIUS = 100;
/** Mesh and room tiles. */
export const TILE = 5;
/** A multiple of TILE and of the buckets for stones. */
export const GRID_HALF = 110;
