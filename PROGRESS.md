# Progress

Read this first, then continue from the first feature that is not DONE.

| # | Feature | Status | Rounds | Tests |
|---|---------|--------|--------|-------|
| 1 | Walls | review 1 fixed, needs review 2 | 8 | `tests/walls.test.ts`, `tests/walls.breaker.test.ts`, `tests/walls.perf.test.ts`, `e2e/walls.spec.ts` |
| 2 | Roofs | built, needs breaker review | 5 | `tests/roofs.test.ts`, `e2e/roofs.spec.ts` |
| 3 | Windows and doors | built, needs breaker review | 3 | `tests/openings.test.ts`, `tests/walls.perf.test.ts`, `e2e/openings.spec.ts` |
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

Breaker review 1 found five problems, now covered in `walls.breaker.test.ts`, `walls.perf.test.ts` and `e2e/walls.spec.ts`: Clear then Undo took 91 ms and very long walls 20-32 ms; a five-way joint had a 5.5% gap; strokes ending on a wall face landed behind it; closing a loop dropped a deliberate tail; walls drawn side by side got hooked ends.
Round 7: thinner mortar, snapping only to walls that lie ahead, loops keep tails, face hits join the wall, a pool of scenes makes Clear and Undo instant.
Round 8: speed. Own polygon union, shared mesh blocks, long edits spread over frames. The app rehearses on a hidden scene while loading, and the speed test runs the same rehearsal.

### 2. Roofs
Round 1: rooms found on a 10 cm grid, outlines traced from the walls, roofs built as rows of shrinking outlines.
Rounds 2-3: step-by-step differed from all-at-once (a room looked at walls outside its tiles; a fallback was cached under the wrong key).
Round 4: speed. Round 5: tiles poked over hips and ridges; each row now fits its trapezoid.

### 3. Windows and doors
Round 1: openings cut out of finished stone outlines. Round 2: a spot was tested before rounding and stored after it, so it could be a hair too close to a crossing; now rounded first. Round 3: clicking, door and window models.

## Next
Breaker review of walls and roofs is running, then one for windows and doors. Feature 4 is being built meanwhile.

## Open issue
With 200 sections, walls of ordinary length take up to about 15 ms per edit. A single 50-90 m wall takes 35-70 ms in total, in slices under 16 ms. That total is over the 16 ms limit.

## Choices made
- Name: Hearthdoodle. Look: a toy on a round felt board, rosy stone, plum and teal accents.
- "Average stone" in the 5% rule = average stone height, the smallest dimension, so the strictest reading.
- Wall ends and outer corners are round. That is what guarantees nothing pokes out where walls meet at odd angles.
- All walls share the same height and course heights, so crossings always line up.
- Stroke ends snap to walls within 0.6 m; a stroke that returns to its start closes into a loop.
- The board has a 38 m radius; drawing outside is clamped to its edge.
- Left mouse draws, right mouse turns the camera.
- Speed tests take the best of 3 runs per edit, so they judge our code and not a busy machine.
- Every enclosed space gets a roof; houses whose eaves would touch share one. Garden walls stay open to the sky.
- Slits narrower than about 14 cm count as closed when looking for loops.
- Added a Move tool (M): drag a side, corner or curve; joined walls follow.
- In Build mode a click low on a wall cuts a door, higher up a window; clicking an opening removes it. If the exact spot has no room, the nearest one within 1.6 m is used.
- An opening whose wall is crossed by a later wall is bricked up, and comes back when that wall goes.
- Clicks on a roof never cut the wall hidden under it.
