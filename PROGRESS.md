# Progress

Read this first, then continue from the first feature that is not DONE.

| # | Feature | Status | Rounds | Tests |
|---|---------|--------|--------|-------|
| 1 | Walls | BLOCKED on speed only (see Open issue); nothing else found in review 31 | over 10 | `tests/walls.test.ts`, `tests/walls.breaker.test.ts`, `tests/walls.perf.test.ts`, `e2e/walls.spec.ts` |
| 2 | Roofs | DONE (review 37 found nothing in normal play; known limit: brick-sized pockets between tangled walls) | 20 | `tests/roofs.test.ts`, `tests/roofs.breaker.test.ts`, `e2e/roofs.spec.ts` |
| 3 | Windows and doors | DONE (nothing found in review 31) | 6 | `tests/openings.test.ts`, `tests/walls.perf.test.ts`, `e2e/openings.spec.ts` |
| 4 | Plants | DONE (nothing found in reviews 12 to 31) | 3 | `tests/plants.test.ts`, `e2e/plants.spec.ts` |
| 5 | Save and undo | DONE (review 27 found a roof that differed after reloading, fixed; nothing found in reviews 28 to 31) | 6 | `tests/save.test.ts`, `tests/merge.test.ts`, `e2e/save.spec.ts` |
| 6 | Lift roofs (asked for by the user) | DONE (review 37 found nothing in normal play) | 2 | `e2e/lift.spec.ts` |
| 7 | Paths and brick roads (asked for) | DONE (review 37 found nothing in normal play) | 5 | `tests/lanes.test.ts`, `e2e/lanes.spec.ts` |
| 8 | Lamps and evening (asked for) | DONE (review 37 found nothing in normal play) | 6 | `tests/things.test.ts`, `e2e/things.spec.ts` |
| 9 | More vegetation: trees, bushes, flower beds (asked for) | DONE (review 37 found nothing in normal play) | 6 | `tests/greens.test.ts`, `tests/things.test.ts`, `e2e/greens.spec.ts` |
| 10 | Animals (asked for) | DONE (review 37 found nothing in normal play) | 6 | `tests/walkers.test.ts`, `tests/things.test.ts`, `e2e/walkers.spec.ts` |
| 11 | People (asked for) | DONE (review 37 found nothing in normal play) | 6 | the same as 10 |
| 12 | Sunrise and sunset (asked for) | DONE | 6 | `tests/daytime.test.ts`, `e2e/daytime.spec.ts` |
| 13 | Landscapes and map (asked for) | DONE | 3 | `tests/land.test.ts`, `e2e/land.spec.ts` |
| 14 | Choosing from pictures, and Tips on and off (asked for) | DONE | 4 | `tests/choices.test.ts`, `e2e/choices.spec.ts` |
| 15 | Hills and hollows to build on (asked for) | DONE (review 50 found one rare thing, fixed) | 6 | `tests/ground.test.ts`, `tests/bend.test.ts`, `e2e/hills.spec.ts`, `e2e/breaker46.spec.ts`, `e2e/breaker47.spec.ts`, `e2e/breaker49.spec.ts` |
| 16 | A much larger area to build in (asked for) | built, in review 51 | 2 | `tests/area.test.ts`, `e2e/area.spec.ts` |
| 17 | Second storeys, and more (asked for) | planned | 0 | |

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

Breaker review found six real problems, now in `roofs.breaker.test.ts`: some overlapping loops left a room bare; moving a wall that crosses its neighbours, or one that a tail or an annex leans on, opened the house; needle-sharp corners were not covered; tightly packed villages went over 16 ms; tiles spiked on dart shapes.
Round 6: rooms that cannot be traced nearby are looked at again with more walls; outlines grow to the wall's centreline, then to its far side; the Move tool carries along walls that cross and stop soon after, and walls leaning on those.
Round 7: speed. Buildings no longer share a roof just because eaves come close (the eaves meet halfway). Buildings of more than 6 rooms get one roof part per room. Unchanged shapes are reused.
Round 8: tiles on a side that runs out part of the way up a row are shorter instead of stretched.

### 3. Windows and doors
Round 1: openings cut out of finished stone outlines. Round 2: a spot was tested before rounding and stored after it, so it could be a hair too close to a crossing; now rounded first. Round 3: clicking, door and window models.

### 4. Plants
Round 1: fixed spots per seed, walls and doors only decide which are up; ivy climbs from roots along each wall. All engine tests passed at once, but edits went over 16 ms.
Round 2: speed. Ivy is worked out again per plant, not per tile. Alternate courses share a layout (2 instead of 3); this first broke the walls because upper courses copied copies, caught by the tests. Tests now run as plain modules, as in a browser: the default test runner wraps calls between files, which made timings about 12% worse than in the app.
Round 3: flowers were white and ivy invisible because three.js reused the grass shader for them. Each now has its own cache key.
A new browser test of mine was wrong (it assumed ivy was still growing after the drawing ended). It now checks that ivy is there.

### 5. Save and undo
Round 1: a save holds every step as a difference. The browser keeps the scene by itself; Save and Open use files.

### Whole-app review (third review)
Found five problems, now in `app.breaker.test.ts` and `e2e/save.spec.ts`: undo or Escape in the middle of a drag could crash the engine and leave a stale scene (replaced stones were queued for building again); a door also cut the wall next door if that stood closer than 0.7 m; a save with a zero-length wall stopped the app from starting; with 280 openings some edits took over 16 ms; a bricked-up door could come back and push out a newer window.
All fixed. Undo during a drag now only lets go of the drag. A new opening replaces a bricked-up one in the same place.

### Whole-app review (fourth review)
Found five more, now in `app2.breaker.test.ts` with random sweeps: about 1 in 1500 slanted houses got no roof (the spot used to look up a room lay right on its edge; now the deepest spot is used); an opening beside a slanting junction tore a hole in the other wall (the part of a shared stone behind the hole was dropped); a door near a corner vanished when another side moved (it now moves over to the nearest place with room); an annex came loose after several moves; a dividing wall that sticks out on both sides opened the room when slid lengthwise.

### Whole-app review (fifth review)
Walls, plants, saving and undo survived. Four problems, now in `app3.breaker.test.ts` with random sweeps: a side that stopped a little short of a wall was not carried along when that wall moved, so the roof vanished (an end that points at a wall and touches its body now counts as joined, and keeps its small distance); circles of 17-19 m went slightly over 16 ms; tiles stuck up out of L-shaped roofs (a wing can reach its ridge part of the way up a row: rows now stop there, and tiles never pass the slope from the other side); a second door could delete the first when both landed exactly at the minimum distance (rounding). A bricked-up door can no longer come back at the cost of an open one when a wall moves.
Speed: simple outlines are offset by moving their corners, walls beside a room are looked up once, rooms include wall pieces hidden in sharp nooks at once instead of searching wider, curves keep fewer points. The coarser curves exposed a real bug: in a round tower a stone could stay in the doorway, because the cut ignored how far the wall bends at the door's edges. Fixed, with a sweep over 24 tower sizes.

### Whole-app review (sixth review)
Walls, moving, openings, plants, saving and undo survived. Three roof problems, now in `app4.breaker.test.ts`: loops under about 1 m across often got no roof (the 10 cm grid missed them; narrow closed walls are now also traced one by one); roofs with slanted inner corners had level shelves (triangles between two rows are now turned so they connect both rows, and a row that splits in two is halved); large patches beside sharp inner corners had no tiles (tiles at a valley now go straight up and disappear under the other slope). The new tests compare every roof with the ideal shape (within 25 cm) and look for untiled patches.

### Whole-app review (seventh review)
Walls, openings, plants, saving, undo and touch survived. Three roof problems, now in `app5.breaker.test.ts`: where two walls met at a shallow angle the roof shot out up to 18 m past the house (about 5% of random overlapping houses; roofs are now cut back to the walls they stand on); a narrow loop lost its whole roof when one spot of it lay under another room (now judged by spots all over it); a tiny square of four separate walls got no roof (small gaps the grid cannot measure are now looked at closely). While fixing, the older tests caught a needle-sharp corner losing its cover and a slow step for long closed scribbles; both fixed.
Speed: plain rows of a roof are built without a triangulation library, ivy regrows only near ground that really changed.

### Whole-app review (eighth review)
Walls, openings, plants, saving and undo survived. Two roof problems, now in `app6.breaker.test.ts`: narrow arms, wedges and slots between walls (4 to 14 cm of free floor) stayed bare; loose sheets hung between joined houses (about 1% of random pairs; caused by the seventh round's shortcut for plain rows, which joined corners by number even when the outline came from the general library).
Fixes: ground that walls and known rooms close in but no roof covers is now looked for directly and traced exactly; plain rows are only used when every corner was moved by hand, and an outline that crosses itself is refused.
Found on the way: a side a few millimetres long could leave a whole row without tiles (7.6 m2 in one case); one step in a very big room took 14 ms (now three steps); with less luck than usual the speed tests went over 16 ms.
Speed: sides that run out are now handled by hand too (checked against the library in `clip.test.ts`), stones are 0.80 m long on average instead of 0.74. Tried and dropped: a longer rehearsal at start (no gain), taller roof rows (left patches without tiles).

### Whole-app review (ninth review)
Windows and doors, touch, saving and undo survived. Now in `app7.breaker.test.ts`:
- Places that look closed on the grid but are not made every later edit slow (a far wall 0.6 -> 12 ms with three of them, up to 250 ms in crowded boards), because the failed search was repeated each time and looked at the whole board. It now looks nearby only and is remembered.
- A yard with a gateway of 0.9 to 1.2 m between wall middles was roofed over, with grass underneath: the eaves met across the gateway. Eaves now shrink there so the yard stays open.
- A rare tongue of roof over open ground (the seventh round's cut-back only looked at corners, not along the sides).
- Bare strips and a bare spot beside the valley on some L- and T-roofs: tiles took the slope round an inner corner for an obstacle, and one estimate of the ridge height was too low. Random roofs with a bare patch over 0.25 m2: 41 of 900 before, 0 after.

### Whole-app review (tenth review)
Windows and doors, saving, undo and moving survived. Now in `app8.breaker.test.ts`:
- The ninth round's memory for places that look closed worked in groups that chained across the board: up to 1 s for a small edit between 50 little yards. New approach: every such place is looked at by itself, in a window that grows until the ground is closed in or leads outside, and again only when a wall touches that ground. Worst board now about 9 ms.
- A narrow arm lost its roof near a yard with a slit (the search remembered its whole window as open, holes included).
- A yard was roofed over when a second house overlapped beside its gateway: sharp roof corners reached across. Roofs are cut back to the walls there.

### Whole-app review (eleventh review)
Moving, windows and doors, saving, undo and touch survived. Now in `app9.breaker.test.ts`:
- Small edits took 21-65 ms on boards where a wall leaves a slit of 12-24 cm: the third time that ground which "looks closed but is not" was slow. Two attempts:
  1. Trace such ground with thicker walls so that it always closes. Dropped: it roofed slits that are open, left narrow waists bare and broke three older tests.
  2. Kept: the 10 cm grid now marks the cells it is not sure of. Any way it misses must run through those, so only these few spots are looked at exactly. If one leads outdoors the ground is an open yard, if it leads to another area both are one room. This replaced the search for "lost" places. Worst small edit on random boards of 199 walls: 64 ms before, about 11 ms now.
- The same loops had neither a roof nor plants. A loop with a slit is now an open yard with grass.
- A yard was roofed over if its house belonged to a building of more than six rooms (parts of a big roof overlap by 3 cm, which closed the gateway).
- Found on the way: a fallback compared how many walls there were instead of which; a way in only 17 cm wide was still roofed over.

### Whole-app review (twelfth review)
Stones, coverage, openings, plants, saving, undo, touch and step-by-step building survived. Now in `app10.breaker.test.ts`:
- Pulling one of several parallel walls closer than 0.63 m dragged all of them. Now a wall end only counts as joined if it points at the other wall. Fixed.
- A bare triangle of roof of 3 m2 hung over open ground at one inner corner: earcut fills a wrong area once in thousands of shapes. The area gives it away, and the shape is then turned a little and filled again. Fixed.
- Rows of houses 0.5-0.65 m apart took 22-30 ms per small edit. Now 10-15 ms. Fixed.
- 200 loose walls tangled in 32 x 32 m: small edits took up to 49 ms, now up to 28 ms. NOT fixed, see Open issue. Its test fails and stays as it is.
  Tried: remember rooms that no changed wall is close to; remember each spot looked at in a slit; keep a scan if the rooms near it look the same; no second trace of a room's outline; split big roofs per room at 1, 3 or 6 rooms (no difference, so the last one was dropped).
- Pitfall: copies of a room shared one variable for the extra walls, so building step by step differed from building at once. Each copy now works out its own.

### Whole-app review (thirteenth review)
Windows and doors, plants: nothing found. Now in `app11.breaker.test.ts` (scenes in `tests/data/gaps.json`):
- Reloading could give a tiny house another roof (18 of 40,000 random cases). When the grid sees no wall beside a tiny room, the room was remembered without noting which walls were used, so an old outline came back. Fixed.
- Where several joints meet, a gap in the wall face reached 6.9% of the average stone height. Joints are now 5.5 mm instead of 9.5 mm. The reviewer's own check, set to the strict 5%, finds nothing in 1,060 random scenes. Fixed.
- At bends under a quarter of a degree stones stood up to 4.3 mm out of the wall. Fixed.
- Pulling one wall in a grid of streets moved 187 of 200 walls, up to 12 m away. Walls that only cross a moved wall now give way a little, so the pull fades out: 14 walls. Fixed.
- That brought out an older fault: a door that had to slide looked for room around doors that had only just come back. Those now wait. Fixed.
- Speed on more kinds of dense boards: see Open issue.

### Whole-app review (fourteenth review)
Windows and doors, plants: nothing found. Now in `app12.breaker.test.ts` (scenes in `tests/data/gaps2.json`):
- A triangle's corner pulled exactly onto another corner made the whole save unreadable. Such a pull is now refused. Fixed.
- Found on the way, and likelier: a small ring drawn a little more than once round could end exactly on its first point, with the same result (3 of 20,000 rings). Fixed in the stroke.
- Gaps of up to 5.3% in 5 of 5,000 scenes. The real cause, also of the 6.9% before: pieces of stone under 0.2 cm2 were thrown away where walls cross. Now only those under 0.02 cm2 are. The widest gap in those scenes halved, to about 2.8%. Fixed.
- A loop with only a 3 cm crack of floor inside had no roof. Fixed.
- `circles drawn anywhere in a village` takes 13-15.5 ms here and went over 16 ms in 1 of 4 runs. Compared in turns with the version before, the speed is the same.

### Whole-app review (fifteenth review)
Stones, windows and doors, plants, saving and undo: nothing found. Now in `app13.breaker.test.ts`:
- A wall 0.36-0.6 m beside a house's outer wall left that outer wall without roof, and so did narrow arms of an L. Roofs grow outward from the floor, and between walls that close there is none. Now such strips are looked for (walls counted as mere lines) and get a roof if they touch a room, or if they have any floor at all. That also gives a roof to loops with less than 2 cm of floor. Fixed.
- Pinholes of about 2 cm2 between the parts of roofs over more than six rooms: the parts overlapped by 3 cm, but outlines are simplified by up to 3.5 cm. Now 6 cm. Fixed.
- Speed on packed boards: see Open issue.

### Whole-app review (sixteenth review)
Stones, windows and doors, plants, saving and undo: nothing found. Now in `app14.breaker.test.ts` and `e2e/openings.spec.ts`:
- A house corner cut off by a slanting wall could stay without roof (up to 0.24 m2, 42 of 1,200 random cuts). The search for floorless strips only looked where another wall was within 0.66 m, and a triangle's corner can be further away. Now it looks up to 1.2 m across, but only where no floor lies between. Fixed.
- Closed floors under about 0.03 m2 could stay without roof. The smallest pocket looked for is now 5 cm2 (was 100), walls count as 4 mm thicker there (was 10) and their round ends are drawn to 2 mm (was 20). Fixed.
- Found while checking: the wider search could list the same strip twice, and then which roof part got which outline depended on the order of the edits (9 of 600 random scenes differed step by step). Doubles are dropped; the test builds 120 scenes both ways. Fixed.
- The wider search first took 22 ms with rows of walls 0.5 m apart. Strips are now looked up per tile: 6 ms.
- Erase and Move worked through a roof on the wall hidden behind it. Fixed. The first version of the browser test passed without the fix, because its click met no wall; it now uses the reviewer's spot and was seen to fail first.
- I wanted to raise the smallest floor the new test looks at from 40 to 50 cm2, to pass one last scene. That would have weakened a test, so it stays at 40 and the code was changed.
- `bare`, `box` and `build` moved unchanged from `app13.breaker.test.ts` to `tests/bare.ts`, to share them.
- Speed: same as the version before, compared in turns. More boards over the line are in Open issue.

### Whole-app review (seventeenth review)
Stones, windows and doors, plants, saving and undo: nothing found. Now in `app15.breaker.test.ts`:
- A loop drawn 0.36-0.57 m inside another left the outer wall bare all round. The floorless strip between them is a ring with the room in its hole, but only its outer rim was checked for a room beside it. Fixed. Walls also count as thinner lines there (1.5 cm, was 3), for loops 0.35 m apart.
- A slot of floor 1-4 cm wide between a house and another wall was taken for part of the house, because the house's outline reaches over it, and the other wall stayed bare (8 of 1,250 random scenes). Fixed at the second attempt: the first looked at every such slot, which broke up the roofs of loops 0.5 m apart and took 100-200 ms with rows of houses. Now only walls that are still bare at the end are looked at.
- Rows of walls 0.6 m apart then took 28 ms; the answers for unchanged spots are now remembered: 9 ms. Other speeds are as before, compared in turns.
- Known limit: 0.02 m2 of wall top bare beside 0.01 m2 of floor in 1 of 850 random scenes.

### Whole-app review (eighteenth review)
Stones, roofs, windows and doors, plants, undo: nothing found (2,260 random scenes, 500 houses with 1,482 pulls). Now in `e2e/save.spec.ts` and `e2e/walls.spec.ts`, both seen to fail first:
- Two tabs on the same scene overwrote each other: the last one to save won and the other's walls were gone. A tab now takes over a newer scene as soon as another tab keeps one. Fixed.
- Dragging from the gap between two tool buttons selected their labels. Fixed.
- Speed: the same kinds of boards over the line as before, see Open issue. New: on 200 heavily overlapping strokes a circle of 20 m radius held the page for 57 ms in one go, a 40 x 24 m house for 37 ms.

### Whole-app review (nineteenth review)
Stones, roofs, windows and doors, plants: nothing found. Now in `e2e/save.spec.ts`, each new test seen to fail first:
- Opening a file on a board that was just cleared or undone threw away the old scene without asking. It now asks whenever there is something to undo or redo. Fixed.
- With two windows side by side, a wall being drawn vanished if an edit arrived from the other window, and of two walls drawn at the same moment one was lost. A drag now goes on, on the newer scene; walls the other window does not know yet are added to it; the scene is kept 20 ms after an edit instead of 300 (300 only if keeping it takes long). Fixed.
- A history of over 5 million characters (thousands of moves) no longer fits in the browser, and from then on nothing was kept. Now its oldest steps are dropped, with a note; undoing the rest still ends at the empty board. Fixed.
- Speed: a straight wall over 25 m long across 200 walls takes 18-25 ms, see Open issue 2.

### Whole-app review (twentieth review)
Stones, roofs, windows and doors, plants: nothing found. Now in `tests/merge.test.ts`, `e2e/save.spec.ts` and `e2e/walls.spec.ts`, seen to fail first:
- Two tabs changed within about 40 ms of each other could stay different (an outdated message was believed), and a door, move or removal could be lost (only new walls were put together). Tabs now look at what is kept at that moment, and every kind of change is put together. 24 of 24 tries with two tabs are right. Fixed.
- After a reset of the graphics card the board stayed blank until the next edit or turn. Fixed.
- An opened scene without walls but with another seed was forgotten on reload. Fixed.
- Known limit: three tabs changed within about 10 ms of each other can still lose a wall. The browser gives tabs no safe way to take turns with this kind of storage, and one person cannot do it.
- Speed: see Open issue 2 and 6.

### Whole-app review (twenty-first review)
Stones, roofs, windows and doors, plants, reloading and files: nothing found. Now in `tests/app16.breaker.test.ts`, `e2e/walls.spec.ts` and `e2e/save.spec.ts`, seen to fail first:
- A pull that moved nothing (a wall end already at the rim, say) still counted as a step and wiped out redo. Fixed.
- Erase took a wall down even if the mouse was dragged off it before letting go. Fixed.
- Ctrl+Z and the letter shortcuts did nothing on keyboards without Latin letters. Fixed.
- With storage switched off, the message said there was no room. Fixed.
- Two tabs changed within about 1 ms of each other can still lose a wall (2 of 11 tries by script, none of 55 from 10 ms on). Known limit, same cause as with three tabs.

### Whole-app review (twenty-second review)
Stones, windows and doors, plants, saving and undo: nothing found. Now in `tests/app17.breaker.test.ts` (1,001 uneven houses), seen to fail first:
- Dark blades stuck out through the tiles of houses with uneven walls, up to 0.4 m, in about half of all shaky hand-drawn houses. The strips between two rows were filled with triangles that could join corners metres apart, straight across a bend. Two attempts: turning single pairs of triangles towards the slope left about 80 of 200 very shaky houses wrong, because no single turn helped there. Kept: first make all triangles compact (Delaunay), then turn them towards the slope. The worst of the two looked at closely went from 0.28 to 0.015 m. This also replaces the sixth review's repair for flat shelves. Fixed, same speed.
- Why it was missed for so long: the older height test allows 25 cm and used mostly straight walls, and my screenshots showed straight or round houses.
- Speed: a long wall or big ring across 100 round houses with cross walls takes 22-105 ms in total, never over 15 ms in one go. See Open issue.

### Whole-app review (twenty-third review)
Windows and doors, plants, saving and undo: nothing found. Now in `tests/app18.breaker.test.ts` and `e2e/roofs.spec.ts`, seen to fail first:
- A loop whose end missed its start by 0.6-0.64 m got a roof but kept a slit of 10-14 cm in its wall (4 of 1,000 very sloppy loops). The search for rooms took that for shut, but the stroke did not join. Ends now join up to 0.66 m. Fixed.
- Specks of sunlight on the wall under the eaves: the sheet under the tiles threw no shadow from its back. Fixed. My first test for it passed without the fix (it looked at a plain square house, which does not leak); it stays, and a second one uses the reviewer's sloppy house.
- Found on the way, because the new snapping changed the random scenes: rounding could leave a "minus zero" in a wall, which a save turns into zero. Nothing to see, but not identical. Fixed where numbers are rounded.
- Not fixed, known limit: bare patches of a few tenths of a metre in tight valleys of complicated roofs. The roof below them is whole.
- Not fixed, known limit: two different walls that pass each other 10-14 cm apart still count as shut (1 found in some 1,500 scenes).
- Speed: moving a long wall that many cross, see Open issue 3.

### Whole-app review (twenty-fourth review)
Stones, roofs, openings, plants, saving and undo: nothing found (2,267 random scenes, 1,500 sloppy loops, 60 mouse sessions). Now in `e2e/openings.spec.ts`, seen to fail first:
- A click on a wall that slipped by 6-16 pixels did nothing and said nothing. In Build mode a press on a wall now counts as a click up to 18 pixels. Fixed.
- Speed: moving walls in tightly connected boards, see Open issue 3 (200 walls of 6 m that cross every 3 m: 11 of 24 moves over 16 ms, up to 39 ms).
- The main speed test ("with 200 wall sections every edit takes under 16 ms") missed by 0.1-3 ms in 12 of 16 runs, taken in turns with the versions of reviews 17, 21, 22 and 23: all the same, so the machine was slow and no change did it. But it shows how little room there is.
- The roof fix of round 22 now needs one pass instead of two: the worst bump in 600 shaky houses went from 6 to 3 cm.

### Whole-app review (twenty-fifth review)
Stones, plants, saving and undo: nothing found (1,430 sloppy scenes). Now in `tests/app19.breaker.test.ts` and `e2e/openings.spec.ts`, seen to fail first:
- A loop drawn in one stroke whose end runs past its own beginning (a P, or a square with crossing ends) came open when a side was pulled, and the roof went (up to 95 of 100 with a pull of 1.5 m). Walls crossing other walls were held together, a wall crossing itself was not. Now its end stays across, straight, with as much sticking out as before. None of 4,200 P shapes and squares and none of 4,800 random pulls open now. Fixed.
  My first two versions were wrong: one put the pulled wall's own end back, the other made the end jump by 1.5 m when a side slid far along itself. Found by a test and by pulling in steps of 2 cm. Still possible in tiny tangled scribbles: 4 jumps in 101,475 steps.
- Near a corner a door lands beside the click. A second click on the same spot then cut another door instead of taking the first away (1 click in 6 at random spots). Fixed.
- Hairlines of light beside doors and windows: frames were 12 mm smaller than their holes. Now they reach 1 cm into the stone. Fixed.
- Not fixed, cosmetic: jumbled tiles where many rooms overlap or on narrow star points; vertical joints look dotted at flat angles on screens with 1x pixels.
- Speed: moving walls in big connected buildings, see Open issue 3.

### Whole-app review (twenty-sixth review)
Stones, openings, plants, saving and undo: nothing found. Now in `tests/app20.breaker.test.ts` and `e2e/walls.spec.ts`, seen to fail first (11 of 20 house closings, 7 of 7 other drags):
- A wall drawn from the face or top of another wall came out bent, up to 3.9 m off, and often left the house open. The first point was where the pointer touches the wall, the rest was the ground far behind it. Now (`src/app/sketch.ts`) a stroke is held at the height where it starts and ends on a wall, and comes down to the ground on its way to the first corner. Fixed.
- Rare: a bare panel across the notch between two wings. Simplifying the outline by up to 3.5 cm made it cross itself beside a narrow notch. Now it is simplified less there. None of 17,930 roofs of random overlapping shapes is off. Fixed. The random test in `app20` passed before the fix too: only the two saved scenes caught it.
- Not fixed, cosmetic and rare: bare patches of 0.1 to 0.2 m2 near ridges where shapes overlap (about 1 roof in 1,000); once, a loose scrap of roof of 0.07 m2 at a free wall end.
- Speed: moving walls in very dense towns, see Open issue 3. The main 200-wall test missed once (16.1 ms) in a full run, then passed 6 of 6, as did the version before.

### Whole-app review (twenty-seventh review)
Stones, openings and plants: nothing found. Now in `tests/app21.breaker.test.ts`, seen to fail first:
- Moving a garden wall that starts where a house wall ends, on the other side of a third wall, pulled the house wall off it (161 of 409 hand-drawn tries), and the roof could go (48 of 409). Now an end that stands against a third wall stays with that one: 0 of 409. Fixed.
- A roof could differ between a scene built live and the same scene reloaded (1 in some 1,400 drawings): a corner 0.02 mm off, which grew to 10 cm in a big building. Slivers between walls were worked out together with all rooms nearby, and even far corners nudge how the near ones round. Now only what touches a sliver counts, and walls are always taken in the same order. My first guess, the order alone, was wrong. 1,134 random edits equal a fresh build. Fixed.
- Speed in crowded scenes (200 walls within 14 m: up to 51.5 ms; moving the edge of a grid of 20 crossing walls: 58 ms), see Open issue.
- Left as they are: a stroke let go 5 to 10 px above a wall's top edge, seen from low down, goes on to the ground far behind it (2 of 1,230); mottled stones where the sun grazes them.

### Whole-app review (twenty-eighth review)
Stones, plants, saving and undo: nothing found (about 1,870 random scenes). Now in `tests/app22.breaker.test.ts` and `e2e/openings.spec.ts`, seen to fail first:
- The roof stopped up to 1.3 m short of a very sharp corner (under about 24 degrees) whose sides bend a little. Near the tip there is only wall and no floor, and the outline went by the floor. Now narrow ends are traced along the walls themselves, also where a house closes off a V. It took five tries: such rooms are found in three different ways. 1,517 live edits equal a fresh build. Fixed.
- Between two doors, a second click on the same spot took away the older door instead of the one the first click made. Fixed.
- Speed: small moves among 200 walls of 2 to 6 m that cross a lot take up to 21.8 ms, see Open issue.
- My own slip: while adding a browser test I cut the file short, and put it back from git before going on.

### Whole-app review (twenty-ninth review)
Stones, windows and doors, plants, saving and undo: nothing found (800 random scenes, some 5,000 strokes in the browser). Now in `tests/app23.breaker.test.ts`, seen to fail first:
- A shallow lean-to (under about 25 degrees) stayed behind when the house wall it stands against moved, and lost its roof. Such an end stops on the face of the wall, and Move only counted steeper ones as joined. Now an end on the face counts at any angle. Fixed.
- Where a wall passes a round tower with a slit of 10-13 cm and runs on, the roof ran on along the free wall, up to 5 m. The floor ends in a very sharp corner there, and the outline was drawn out to its point. Now a long point is cut short unless two walls meet there. Fixed.
- Found by my own checks: a roof at a sharp corner could differ after reloading (1 of about 1,000 edits), as it depended on how far had been looked. Fixed.
- Tried first and dropped: cutting all sharp corners and finding the real ones again from the walls. Right, but 1-3 ms slower per edit, which broke the 200-wall speed test.
- Left: a sliver of wall top, 0.035 m2, stays bare where an inner wall crosses an outer one right at a corner and another roof stands close by (1 of 800 random scenes).

### Whole-app review (thirtieth review)
Roofs, plants, saving and undo: nothing found (1,246 random sessions through the editor). Now in `tests/app24.breaker.test.ts`, seen to fail first:
- A wall under about 1.5 m between two others, such as two houses, let go of the one when the other was moved (about half of 120 tries per length). All of it beyond the moved wall was taken for a stub sticking out. Now an end that stands on a third wall stays there. 0 of 600 tear. Fixed.
- In round walls of about 1.5 m radius a splinter of stone stood up to 5 cm into windows and doors. The wall stands askew at the edges of the hole there, and its inner face lay further back than was cut. Fixed: 0 of 800 openings. My older test looked at points 3 cm apart and missed it; the new one measures the area.
- Left: four separate strokes from a low camera with 7 px of aiming error fail to close a box in 41 of 230 tries (6 of 240 from the usual camera). The gaps are 0.7-1.4 m on the ground, more than the 0.66 m within which ends join.
- Inner walls under a roof can be drawn, but not seen, moved or erased until the roof is opened. Lifting roofs is not in the brief; asked.
- Speed: long lines across 200 huts take 18.9 ms at worst, tangles of 200 long arcs 57-125 ms, see Open issue.

### Whole-app review (thirty-first review)
Walls, moving, doors, windows, plants and saving held up. One problem: where a corner sticks out 0.3 to 0.8 m, which happens in a third of houses drawn in four loose strokes, the roof made a tiny wing of its own, smaller than its tiles, and these stood up crumpled. Now in `app25.breaker.test.ts`.
Round 32: tried only shortening tiles more; that left bare patches, or moved the trouble. What works: the eaves lead out to such a corner in a slant line, and tiles at the end of a slope are fitted to the finished roof: laid over the ridge, cut lengthwise, or shortened. On 400 houses that no test uses, untidy roofs went from 137 to 2. Costs 0.05 ms per roof.

### Whole-app review (thirty-second review: lift roofs, roads, lamps, evening)
No crash and nothing lost. Found, each now in `tests/app26.breaker.test.ts` or `e2e/breaker32.spec.ts`:
- Brick roads turned into a brown strip from afar. Cause: `polygonOffset` on the ground under them, which grows with the slant. Taken out; the ground lies a few millimetres up instead.
- A click with a shaky hand added a second lamp instead of taking one away: these tools now allow the same 18 pixels as Build.
- With the roofs on, a row, a moved lamp or a path could end up unseen under or behind a roof. Now nothing is put there, and a note says why.
- Rows dragged past the edge of the board piled up there, and roads got a hook along it. Both stop at the edge. A row drawn twice stays one row.
- Hints were squeezed on phones (wider now), and lamp light went through walls (it stops at them now).
- On crooked houses some tiles stood up beside ridges. Cause: only tiles cut short by a ridge were checked, and only against later rows. Now all near a ridge are, against the whole roof: 92 tiles down to 14 in 300 houses, and those 14 by less than a centimetre over the limit.
Tried for the last one: a stricter limit (0.11 instead of 0.14 m). It left a bare patch on a house in review 31's test, so back to 0.14.
Checking all those tiles first cost 1.3 ms per edit (each looked through the whole roof). The roof is now sorted into squares of a metre and a look-up stops early: as fast as before, measured side by side.
The bar on the left grew and covered where strokes began in my own lamp and road tests; those strokes or the camera moved, the checks are the same.
One of my tests took over 20 seconds per kind of thing because it checked every blade of grass by itself; it now checks the smallest distance once.

### Whole-app review (thirty-third review: greenery, animals, people)
Found, each now in `tests/app27.breaker.test.ts`, `e2e/breaker33.spec.ts` or `e2e/phone.spec.ts`:
- Serious: after a reload, doors, windows and sometimes grass were not drawn if the scene had a tree, bush or flowers. Cause: the picture is brought up to date while an edit is still being worked out, and the sizes of trees were not known yet, which stopped the drawing half way. Sizes are now worked out when asked for. My tests had compared scenes, not what is drawn; the new one counts what is on the screen after a real reload, and fails without the fix.
- When a walk changed, whoever was out slid to the new one, through walls, at up to 13 m/s. Now they turn and walk home at their own pace. If the way is blocked they vanish in a blink and turn up at home.
- Noses of dogs, cats and hens went into walls. Everyone now has the room that their figure needs (measured from the models), and one without room to walk stands along the wall.
- They walked through the low branches of firs. They go around now.
- On the smallest phones the hint covered the Person button: two columns there.
Left as they are, see Choices: a road drawn over things, putting people on a road, a wall over someone's home.

### Whole-app review (thirty-fourth review)
The engine, saves, undo, two tabs and drawing after a reload all held up. Found, each now in `tests/app28.breaker.test.ts` or `e2e/breaker34.spec.ts`:
- On touch screens a swipe that began on a button panel went back a page, and a pinch there zoomed the page. Touch gestures of the browser are now off everywhere, not only on the board.
- Someone on the way home walked through a newcomer who was put in between. Now the way home must lie on their own side as well; if not, they vanish and turn up at home.
- Erase missed someone who walked on while the button was held. It now takes whoever was pressed.
- Trees close to a house reached through its eaves. They are smaller there.

### Whole-app review (thirty-fifth review)
Random drawings kept to all limits for stones, gaps, openings, roofs, plants, saves and undo. Found, now in `tests/app29.breaker.test.ts` and `e2e/breaker35.spec.ts`:
- A thing with no room where you click steps aside, and could step through the wall into the house, out of sight. It stays on its side of every wall now, or a note says there is no room.
  In `e2e/greens.spec.ts` one click hit the top of the front wall, and the bush used to slip in behind it. It now clicks on floor that can be seen; the checks are the same.
- A path could be slid under a roof, where drawing one is refused. It waits at the last spot in sight now.

### Whole-app review (thirty-sixth review)
Found, now in `tests/app30.breaker.test.ts` and `e2e/breaker36.spec.ts`:
- A thing let go on the wall of a closed house could step aside into it. The roof check now looks at the spot where a thing ends up, not only at the spot aimed at, for clicks and for Move.
- A click on the sky put a thing on the far rim, often out of sight. It now does nothing but say "That is off the board."
- One shut into a corner could stand with its nose in the second wall. It looks the way that leaves the most room.

### Whole-app review (thirty-seventh review)
No fault in normal play: about 4,700 random drawings kept to every limit, and saves, two tabs, full storage and 12,000-step histories held up. Two small flaws:
- On small phones held sideways the hint covered the edge of the left panel. Fixed, tested in `e2e/phone.spec.ts`. The hint on touch screens now speaks of two fingers, not of a right mouse button.
- Known limit: in about 1% of tangled random scenes a pocket between walls of up to 0.008 m2 (12 by 21 cm) has no roof. It is the size of one brick and seen only from above. Left as it is, because the loops the brief names are all covered and changes to the roof search put those at risk.

### Fresh copy check (after review 37)
A new clone installed and built. All tests ran twice on a machine in its slow state (about half its usual speed). Browser: 70 of 71 both times. Unit: 317 and 316 of 321. Failing both times: small edits between 200 loose walls (38 to 42 ms), circles in a village (16.2 and 17.3), ordinary edits with 200 sections (16.7 and 17.7), and the two tests whose expectations look wrong (the shallow lean-to, the wall drawn in one window). Failing once: 200 walls with hundreds of openings (18.3). So the "all tests pass twice" condition is NOT met.

### 7 to 11. Roads, lamps, greenery, animals, people
Round 1 of each, tests first and seen to fail.
Roads: bricks and stones lie on fixed patterns across the board, and a road only decides which are there. So roads that cross or overlap can never have bricks on top of each other.
Lamps, trees and so on are one list of things in the scene, with one set of tests that runs for every kind. Lamp light is painted on, since real lights would be slow.
Greenery: `World` works out a size for each, so that no crown touches a wall, and puts it in a pot when it has a roof over it.
Animals and people: a walk is a pure function of the scene and the time. Each walks in straight lines from home to a few places and back, and stays on its own side of the line half way to its neighbours, so nobody can meet or walk through a wall.
Three positions in my own new browser tests were wrong (clicks that landed on a button or behind a roof); moved before the tests first passed.
The longer bar lay over the top buttons on a low sideways phone: two columns there, and a new test for five screen sizes (`e2e/phone.spec.ts`).

### Known gaps closed
The Lift roofs button takes all roofs off for a look and for building inside. From a low camera, ends that look joined now are joined (`low-camera.test.ts`). Joints no longer break into dots and stones no longer look mottled from afar.
Lift roofs first stood in the bottom bar; that covered ground to build on and a wall test failed, so it moved to the top bar.

Review 47 of the hills: a garden wall near a house in the mountains could freeze the page for 20 to 80 s, and again on every reload. Fitting stones to the ground split only bent sides, which can make ever thinner slivers along a straight side, without end. Tried: always the longest side (ends, but too many triangles), then a bent side if it is almost the longest (still endless in some villages). Now a bent side for the first six generations and the longest side after that, which always ends. 916 random villages: none endless, about 30 ms for a whole village. Also: after undo the land outside the board could be half a millimetre off; it now compares the heights themselves.

Review 48 of the hills: (1) ground that rises while a house is dragged could swallow a low camera. It is lifted now, while the pointer goes on aiming from where it stood. (2) Stones overlapped by up to 2.4 mm where the ground bends: each could stray 5 mm, more than half a joint. A tighter limit needed too many triangles, so splitting in halves is gone: faces are cut along the lines of the height grid, which fits exactly and always ends. 198,000 places measured: none overlap. (3) Animals stand upright on steep slopes, so their feet do not all touch the ground. Left like that on purpose: tilting them looks odd as they turn. `daytime.spec.ts:60` failed once while a reviewer used the same machine: it looks for the sunset every 0.1 s and missed it.

Review 49 of the hills: the cutting of stones held everywhere. Calling off a drag that had lifted the camera often left it 2.7 m too high: the view settled before the old house, and so the old ground, was built again. It now settles only once everything is built. Also: zooming while the camera is lifted was lost on release, and a window resized meanwhile put the pointer off.

Review 50 of the hills: 500 drags ended in every way left the camera and pointer right, and every stone fitted. One rare thing: undoing a finished edit left a low camera up where the ground had pushed it. The push is remembered now and taken back. Fixed with a test, all tests run again.

### 16. A much larger area
Round 1: 100 m each way instead of 38, and the arrow keys travel over it. Old meadows grow exactly as before (60,940 plants compared). Choice: rivers and the sea begin at the edge of the land, as one can build everywhere inside. Trying water inside broke the rule that all building land is dry.
Round 2: the older browser tests with moving people were too slow: the ground and grass took twice as many triangles. The ground is drawn in squares now, and those out of sight are skipped; grass ends at 58 m. A frame takes as long as on the small board.
Review 51: the land ended in the air above deep country in 219 of 744 places, with sky showing below. Cause: its bank was always 4 m deep. Tried first: letting river beds begin further out, which hid rivers that should be seen (an older test caught it). Now the rim goes down to whatever lies outside, grass at the top and rock below. Also fixed: a wall being drawn stood still while the arrow keys travelled, unless the mouse moved too; dragging the picture against the edge zoomed and tilted it; a far hillside could fill the view from right outside; arrow keys kept travelling behind the map; the thin line between land and rim.
Accepted: hills of old villages differ by up to 0.75 m from the small board's, because mountainsides have to be gentler over a larger area. What is built and what grows is the same.

## Tests made for the small board (left for you)
Three older tests have the size of the small board in their numbers and fail on the larger one:
- `tests/walls.test.ts`, "ignores strokes too small to be a wall...": a stroke of 5 km must end within 50 m of the middle. The edge is at 100 m now.
- `tests/app16.breaker.test.ts`, "a pull that moves nothing is no change": its wall at 38 m stood on the edge and could not be pulled further. Now there is land behind it.
- `e2e/breaker36.spec.ts`, "a click on the sky...": where it clicks there is land now.
The same checks at the new edge are in `tests/area.test.ts` and `e2e/area.spec.ts`, and pass. `e2e/breaker46.spec.ts`, from the hills, is about the edge: its positions moved out with it, its limits are as they were.

## Tests that were wrong (corrected because you asked)
`tests/app23.breaker.test.ts`, "a shallow lean-to comes along when the house wall it stands against moves" wanted exactly two rooms every time. Pushed 0.8 m out, the house wall pinches a shallow lean-to into pockets or passes over it, and the flattest ones have slivers at their ends from the start. It still wants exactly two rooms wherever there is room, and now also that the ground in between is indoors. With the old fault put back it fails.

`e2e/save.spec.ts`, "a wall being drawn in one window survives an edit that arrives from another" counted the wall being drawn before the mouse let go. It counts one less while the mouse is down; the counts after that are as they were. With the drag cancelled by what arrives it fails.

## Next
Review 32, then features 7 to 11 one at a time, then the fresh-copy check twice in a row.

## Open issue
BLOCKED: "with 200 wall sections, an edit takes under 16 ms of code time" holds for ordinary edits on ordinary boards, not for all edits:
1. Small edits among 200 loose, tangled walls: 9 to 23 of 60 tried take 16-37 ms. With 6 m walls spread over the whole board 3 to 7 of 60 do, up to 37 ms. A ring 5 m wide or a 5 m line there: 29-37 ms. They change one room of 90-290 m2 with 60-100 corners, whose outline and roof are then made anew. The time is spread over many stages, so no single fix is left; it would take a roof that is updated piece by piece.
2. Very large single edits, from roughly 20 m of round wall or 30 m of straight wall drawn in one go: 30-66 ms in total.
3. Moving a wall that many others are joined to: about 28 ms in a grid of streets (180 ms before the pull faded out), up to 95 ms for an outer wall of 11 x 11 long walls 3 m apart (29 ms with 6 x 6), up to 140 ms among 200 walls tangled in 24 x 24 m.
4. 200 overlapping circles: 20-65 ms for erasing, moving or drawing. 200 small round towers: 21-37 ms for a long wall or a big ring across them.
The app spreads the work over frames in slices of about 5 ms. In cases 1 and 2 the longest single step measured is 4.5 ms; in case 3 one slice took up to 20 ms, which can drop a frame.
On 200 heavily overlapping strokes one slice of a very large loop took up to 57 ms.
5. The heaviest edits in the ordinary test villages (a circle 6 m wide drawn through 200 walls) take 13-15 ms at best, 16-20 ms when the test machine is slow. So the tests in `walls.perf`, `app3`, `app5` and `app10` can each miss the line on a slow run. The one for tightly packed villages (`roofs.breaker`) mostly does: 16.4-17.1 ms in 5 of 6 runs in round 21, once 20.6, the same with the version before. The time is spread over some thirty steps of less than 1 ms each.
6. A 20-second looping scribble kept inside 6 x 6 m (one wall of 356 m, some 366 tiny roofs) takes about 10 s of code time, a wall across it then about 4 s and one 7 m away about 1 s. One slice took up to 167 ms. The same scribble spread over 24 x 20 m takes 0.4 s, and walls near or far then 2-10 ms.
Timings on the test machine vary by up to 2x from moment to moment, so other speed tests can fail there now and then.

### 12. Sunrise and sunset
Looked at other games first: days of 14 to 30 minutes, sunsets from under a minute, and in building toys a time the player chooses. Round 1: the light of a day as a pure function of the time, a sky, a slider and a button to hold the clock. Round 2: the board was too dark at sunset, the slider's colours were off by half a knob, and the sun never came into view. Fixed. In `e2e/greens.spec.ts` one tree was planted where the slider now is; that click moved, the checks are the same.
Review 38 found three faults, all in the controls, now tested in `e2e/daytime.spec.ts`: the slider lost the keyboard after every key, it fell back by one on a third of its values, and the hold button did not stop the clock while Evening hurried. Light, shadows, lamps, saves and undo held up, and a day measured 600 seconds.
Review 39 played a whole day and found one small fault: taking hold of the sun while Evening hurried did not stop it. Now the sun stays where it is held. Late dusk was also a little darker than night; it is brighter now.
Review 40 found that this fix had let any button or finger take and release the sun: a right-click left the clock stuck, because its menu swallows the release, and a second finger let go for the first. Only the press that took hold counts now, and the slider has no menu. Checked with real mouse events as well. The hold button also says what it does during a hurry.
Review 41 found one small fault: with the right button down first, the left one did not hold the sun. Fixed and tested.

### 13. Landscapes and map

Asked for: the background filled in by itself, landscapes like in real life, different in each region, and a map of it all.
Round 1: one made-up land (`src/core/land.ts`), what is seen of it from the village (`src/core/scenery.ts`, `src/render/land.ts`) and the map (`src/app/map.ts`). Found by the tests: beaches far from any water; every click on the map went to the south-east, because the map was measured after it had closed. Both fixed.

Choices: the land is invented, and the same for every seed, but follows real rules (cold north and heights, rain from the west, dry behind the mountains). The map and the view are the same land. One village at a time, which moves with all that is in it; moving can be undone and is saved. Old scenes stand in the meadows, where new ones start. Land near the board stays low, and trees draw back in front of it, so that nothing hides the village.

Review 42 found rocks and bushes floating over hillsides (up to 7 m), because they stood on the exact ground while coarse triangles were drawn: they now stand on what is drawn. A river beside the village on the map began only 80 m away in the view: it now begins near the board. A map left open did not follow when another window moved the village: now it does. A test for each. Left as it is: the first move to a new place holds the page for about a tenth of a second.

### 14. Choosing from pictures, and Tips

Asked for: trees, animals and all of that must not change by themselves, and the explanations can be turned off.
Until now chance chose which tree, flower bed, coat or person came, each press of Animal brought another animal, and planted trees changed with the region. Now Tree, Bush, Flowers, Animal and Person show pictures, and the chosen one comes every time. It is saved with the scene (`form`). Older scenes have no `form` and look as they did in the meadows.
Tips (key I) turns the explanations off and on, and is remembered. Why something did not work is still said then, for four seconds.

The first full run found three faults of layout on narrow screens: the top bar too wide at 640 pixels, pictures over the tool buttons, pictures over the explanation. Fixed.
Also reported from play: a second `npm run dev` ended in red errors. Now it opens the game that is running (`scripts/dev.mjs`, `tests/dev.test.ts`).

Review 43 found: the choice was forgotten after a reload; the pictures could hardly be reached by keyboard, and the keys T, U, F, A and H did not show them; turning Tips on with the pictures open could put the explanation over them; pictures first opened during a reset of the graphics card stayed blank; small things in `dev.mjs`. All fixed, with tests (`dev.mjs` on Windows only by reading). The old test of greens found that the panel hid much of the board: now it is tall and narrow.

Review 44 found: Tab did nothing in the map if the pictures had been open; a choice in one window wiped the one from another; Enter held down opened the pictures again; grown-ups and children not side by side in some windows. All fixed, with tests. Left as it is: in a window of 300 by 500 the animals cover part of the buttons.

Review 45 found one more thing: the kind of animal was still forgotten when another window chose something. Fixed, with a test.
Results: browser 121 of 122, unit 310 of 311 (the two known wrong tests), speed 40 of 43 (three just as slow on `main`: 17 to 18 ms, and one kind of edit among loose walls 43 ms).

Tests changed because the request replaced what they asked for, for you to look at:
- `tests/region-trees.test.ts` asked that planted trees change with the region. Replaced by `tests/choices.test.ts`, which asks the opposite and keeps the check that no tree takes too much room.
- `e2e/walkers.spec.ts`, first test: each press of Animal had to bring another animal. It now chooses the same five from the pictures. Its other checks are unchanged.

### 15 to 17. Hills, larger area, storeys: the plan

Asked for: "I'm limited to one area when I need to be able to interact with the app, I cannot do second stories on building and there is not various land elevation".

- Area: the board of 38 m becomes far larger (`WORLD_RADIUS`, the tile grid, plants, camera, shadows). Edits must stay as quick, so only tiles near an edit may be looked at.
- Hills: walls, roofs and roads are still worked out on flat ground, and everything is then lifted by the height of the ground below it, in the shaders, from one height map. Lifting straight up opens no gap between stones and makes none overlap, so all rules proved on flat ground still hold. Ground under a house is levelled, with a slope around it. The pointer must find the lifted ground.
- Storeys: a wall gets a number of storeys. Each storey is a flat scene of its own, set on the one below, with its own doors and windows; only the topmost has a roof. A click with a new tool gives the whole house one more.
- Scenes saved before must open, with everything where it was. They stand on hills now as well.
- Each feature gets its own pull request, as asked. Hills come first: on a larger flat board, rivers and mountainsides would vanish under it.

### 15. Hills

`src/core/ground.ts` has the heights (every half metre, flat triangles between), `src/render/lift.ts` lifts everything drawn. Nothing in stones, roofs, rooms, doors or plants had to change.
Round 1 found: the ground levelled itself in the middle of a drag and moved away under the pointer, so now it settles when the mouse lets go; a straight drag over a hill gave a bowed wall, so now a long stretch that is straight on the screen is straight on the ground.
The raised ground also pushed the starting points of two older tests (`save.spec.ts:110`, `breaker32.spec.ts:20`) off the window and under the buttons. The tests are as they were: the middle of every place is now a gentle green, with the hills rising around it.
Review 46 found eight problems, all fixed (`e2e/breaker46.spec.ts`, `tests/bend.test.ts`):
- Near the edge of the board clicks were refused and the camera could go into the ground. The board's ground now ends where it is drawn, the camera knows the land outside, and the rim is a grassy bank.
- A house near the edge tore a gap to the land outside. That land now goes along with it.
- Long stones came apart where the ground bends. They are split there until they follow it to 5 mm (`src/core/bend.ts`).
- Things behind a hill could be clicked through it. Small things hung in the air on steep banks.
- Houses were not level during a drag, or after a press while the scene was being built. Now the ground is always right, and the pointer keeps the ground it began on.
Choices: mountainsides are made gentler, to build on. Houses less than about three metres apart share one level. The camera rides over the hills.
Test changed because the request replaced what it asked for: in `tests/land.test.ts`, 'leaves the board free' took the board for flat. It now compares with the hills.

## Choices made
- A day lasts ten minutes: sunrise 1.5, day 5, sunset 1.5, night 2. It begins three minutes before sunset, goes by on its own, and can be held. By day and at night the light stands still, which is steady to build by and costs nothing to draw.
- Time stands still for those who asked their computer for less motion. Time of day is not saved and not undone.
- Lamps and windows come on in six groups, one after the other.
- Name: Hearthdoodle. Look: a toy on a round felt board, rosy stone, plum and teal accents.
- "Average stone" in the 5% rule = average stone height, the smallest dimension, so the strictest reading.
- Wall ends and outer corners are round. That is what guarantees nothing pokes out where walls meet at odd angles.
- All walls share the same height and course heights, so crossings always line up.
- Stroke ends snap to walls within 0.66 m; a stroke that returns to its start closes into a loop.
- The board has a 38 m radius; drawing outside is clamped to its edge.
- Left mouse draws, right mouse turns the camera.
- Speed tests take the best of 3 to 15 runs per edit, so they judge our code and not a busy machine.
- Every enclosed space gets a roof; houses whose eaves would touch share one. Garden walls stay open to the sky.
- Slits narrower than about 14 cm count as closed when looking for loops.
- Added a Move tool (M): drag a side, corner or curve; joined walls follow.
- In Build mode a click low on a wall cuts a door, higher up a window; clicking an opening removes it. If the exact spot has no room, the nearest one within 1.6 m is used.
- An opening whose wall is crossed by a later wall is bricked up, and comes back when that wall goes.
- Clicks on a roof never cut, move or erase the wall hidden under it.
- Same seed, same plants: grass and flowers never move, they only make way. `?seed=5` in the address picks another meadow; each seed keeps its own scene.
- Moving a wall: another wall that crosses it and ends within 1.5 m counts as joined and comes along.
- In the sharpest roof folds a smooth spot of up to 0.25 square metres may stay without tiles (tested on 500 random L- and T-shapes). The roof below it is whole.
- A loop whose walls touch all along, with no floor at all, is a thick wall and gets no roof.
- Known limit: where a stub of wall cuts off a tiny pocket inside a pointed corner, up to 0.07 m2 of wall top beside it can stay without roof (1 of about 1,100 random scenes).
- Curves may be 1.5 cm off the drawn line, so that they need fewer points.
- When a wall moves, a door or window that no longer fits slides to the nearest place with room.
- Opening a file asks first if there is something on the board. A kept scene that cannot be read is put aside, not deleted.
- Tabs that show the same scene follow each other: what is drawn in one appears in the others.
- If the same wall is changed in two tabs at the same moment, one of the two changes wins; if one tab erases it, it stays gone.
- Clicking the spot near a corner that made a door or window takes that one away again, even if it stands beside the click.
- A stroke from or to a wall counts as drawn at the height where the pointer touches that wall; between corners it is on the ground.
- Inner walls divide a house into rooms. Lift roofs shows them once the house is closed.
- A wall end that stands against one wall and happens to touch the end of another belongs to the first.
- Lifted roofs are only a way of looking: not saved, not undone, and back after a reload.
- Ends join by how close they look on the screen (16 pixels), up to 2.5 m apart.
- A corner that sticks out less than 0.85 m gets slanted eaves in place of its own little roof wing.
- New features go in this order: paths and brick roads, lamps, trees and bushes, animals, people.
- Where roads cross, brick wins over stepping stones. A road through a house is its floor; grass does not grow on roads.
- Moving a road by its end stretches it, anywhere else slides it. Clear takes everything.
- The new tools stand in a bar on the left. Clicking a thing with its own tool takes it away again.
- Evening hurries the clock on, to nightfall or to the next morning. Like Lift roofs it is only a way of looking.
- A wall, road or anything else may be built over a thing: that thing gives way and comes back when there is room again.
- Trees and bushes do not grow through roofs: indoors they are small, in a pot. Next to a wall they stay small.
- Animal shows pictures of all the animals. What was chosen stays chosen until another is.
- Animals and people stay within 3.4 m of where they were put and never open doors. What they do is not saved, only where they live. They stand still for those who asked their computer for less motion.
- With the roofs on, nothing can be put under or behind them. A moved thing waits at the last spot in sight.
- A tree, lamp or flower bed that a road is drawn over stays, standing in the road; nothing is taken away. New things step aside from roads, people and animals too, but they do walk across them.
- A wall drawn over the home of an animal or a person takes its place, as with all things; it comes back when the wall goes.
