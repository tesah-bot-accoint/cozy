# Progress

Read this first, then continue from the first feature that is not DONE.

| # | Feature | Status | Rounds | Tests |
|---|---------|--------|--------|-------|
| 1 | Walls | in breaker review | 6 | `tests/walls.test.ts`, `tests/walls.perf.test.ts`, `e2e/walls.spec.ts` |
| 2 | Roofs | not started | 0 | |
| 3 | Windows and doors | not started | 0 | |
| 4 | Plants | not started | 0 | |
| 5 | Save and undo | not started | 0 | |

Commands: `npm run dev`, `npm run build`, `npm test` (unit then browser). `node scripts/profile.ts` times heavy edits.

## How it works
- `src/core` is pure TypeScript with no browser or Three.js. A scene is a pure function of a `Doc`; `World.setDoc` diffs docs and rebuilds only what changed. A test checks step-by-step equals all-at-once, bit for bit.
- `src/render` shows the World with Three.js. `src/app` turns mouse and keys into new Docs.

## Log

### 1. Walls
Round 1: stones as Voronoi cells of seeds along each centreline, cut to the wall footprint (all points within half a thickness of a centreline). No overlaps or holes by construction, whatever is drawn. All geometry tests passed; slowest edit 86 ms.
Round 2: replaced Clipper intersections per stone with my own cutter: 40 ms.
Round 3: cut each strip to the cell first, union only leftovers: 17 ms. Random scribbles then showed stones 9 mm too far out.
Round 4: step-by-step differed from all-at-once in the last float bits. Cause: neighbours that do not border the final cell affected rounding. Fix: rebuild the cell from only its real neighbours.
Round 5: the 9 mm spikes came from half-plane clipping of concave strips (zero-width bridges). Fix: `cutRegion`, which splits shapes properly.
Round 6: skip unchanged stones, courses 4-6 reuse layouts of 1-3: about 9 ms. One gap appeared at wall starts: a stone could be cut off by its bounding box. Fix: first seed at the very end, REACH derived from the worst case.

## Choices made
- Name: Hearthdoodle. Look: a toy on a round felt board, rosy stone, plum and teal accents.
- "Average stone" in the 5% rule = average stone height, the smallest dimension, so the strictest reading.
- Wall ends and outer corners are round. That is what guarantees nothing pokes out where walls meet at odd angles.
- All walls share the same height and course heights, so crossings always line up.
- Stroke ends snap to walls within 0.6 m; a stroke that returns to its start closes into a loop.
- The board has a 38 m radius; drawing outside is clamped to its edge.
- Left mouse draws, right mouse turns the camera.
- Speed tests take the best of 3 runs per edit, so they judge our code and not a busy machine.
