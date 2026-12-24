# Sketch on the 3D model: what holds for any screen (PLAN step 2.9)

**Waits for the new screen (steps S1 to S5 in PLAN.md). Nothing here is built before Dave picks one of the three designs.** 24 Dec 2026.

This page is an input to that screen. It covers what must happen under it, not how it looks or where anything sits: Ivaldi Designer decides that. The order of work is Fusion's: pick a plane or face, draw, size, extrude, change it later. No new outside software.

## 1. What we have and what is missing

| Job | Have | Missing |
| --- | --- | --- |
| Pick a face | `faceAt`, `pickFace` (`viewer.ts`), `flatFace` (geom), `sketchOnFace` (core) | Planes to pick; telling a flat face from one small flat piece of a curved wall |
| Turn to it | `view` (`viewer.ts`): five straight views and iso | Facing any picked face, bottom included, and going back after |
| Mouse to sketch | `hitAt` (`viewer.ts`), `planeFrame` (core), Three.js `Ray.intersectPlane` | Joining the three |
| Shapes, locks | `line`, `rectangle`, `circle`, `arcThrough`, `slot`, `addLock` (core `sketch-tools.ts`) | The click steps and typed sizes sit inside `sketcher.tsx` (`draw`, `typeIt`), where nothing else can use them |
| Snapping | Rounds to 1/16 in; a click on a point shares it | Corners, middles, edges, level and plumb |
| Solving | `solveSketch` (solver), through `/api/solve` | Nothing |
| Extrude | `useSolids` (`solids.tsx`), `/api/solids` | Dragging |
| Undo | `undoAll` (`state.tsx`) drops every unsaved change at once | One step at a time, and Redo |
| Command, connector | They read a drawn design; 2.10 and 2.8e add plates, members and solid tools | A sketch |

## 2. How it works

**Mouse to sketch point.** A ray from the camera through the pointer meets the sketch's plane. Take away the sketch's zero point and measure across and up along its two directions. This works from any angle, with no server call.

**Planes and faces.** A person can pick the front, top or side plane, or any flat face square to the room. The view faces it from outside the part. Which side is out is saved in the sketch's `toward` key, which the file already has. Curved and leaning faces are refused in plain words. If the solid changes later, the sketch stays where it was drawn; following the face is a later step.

**What the server must send.** Today `/api/solids` sends only triangles, which are rounded and cut circles into short lines. For each solid it must also send which triangles make each face, whether that face is flat, and each edge's exact ends, with its centre and axis if it is round (not its radius, which cannot tell which way an arc runs). Replicad, already installed, has all of it. Plates and members get theirs from the part itself, on the page.

**What snapping picks.** One engine function, used by the mouse and by commands. It reaches 12 screen pixels (22 for a finger), or almost nothing for a command. The first kind found wins; inside a kind the nearest, then the lowest id:

1. a point of this sketch: shared
2. a corner or circle centre of the model: pinned (`fixed` lock)
3. the middle of a line or edge: `midpoint` lock on a sketch line, pinned on a model edge
4. on a line or edge: `on` lock on a sketch line, a plain place on a model edge
5. within 3 degrees of level or plumb: `horizontal` or `vertical` lock
6. the nearest 1/16 in

The first point of an empty sketch is always pinned. An extrude cannot be saved until its sketch is fully sized, so without this a typed 6 x 4 rectangle would be refused. A lock the solver calls a repeat is taken off again.

**Typed size to lock.** A typed size wins over a snap. A line, each side of a rectangle and a slot's length get a `size` lock; a circle's is its diameter. An arc's radius and half a slot's width get a `distance` lock from the centre to the edge, because `size` on an arc is read two ways today (section 4). If the solver refuses, nothing is placed and its words are shown.

**Extrude by drag.** The drag and the typed box hold one number, in steps of 1/16 in when dragged. The page draws the shape itself during the drag and asks the server when it stops. The pull goes out of the face, or toward the viewer on a plane; the engine turns that into the file's `way`. Out makes a new part, as today. Pulling into a solid switches to Cut, and the person can change either.

**One sketch, one undo list.** A sketch lives only in the design's `drawn` list, and every way in writes it through one function. A half-drawn shape is never written: the shape, its locks and the solver's answer go in as one change. `updateEdits` in `state.tsx` is already the one door for drawn parts, settings and named sizes, so the undo list belongs there. A drag is one step. Undo goes back to the last save, or to the design's opening.

**By command.** `ivaldi sketch <design> --on "Extrude 1 top" --shape "rectangle 0,0 size 3,4"` saves the next version, and the connector gets `ivaldi_sketch`. If 2.8e needs a small sketch command first, this extends it.

## 3. The small pull requests, in order, once Dave has picked

A tool is done only when one test makes the same part on screen, by command and by connector, with the same weight and cut list. A sketch weighs nothing, so its test extrudes it.

**Engine parts, no screen needed**

| | Work and files | Test that proves it | Size | Needs |
| --- | --- | --- | --- | --- |
| 1 | **Point, snap and place.** New `core/src/sketch-draw.ts` and `geom/src/snaps.ts` | One per snap rule and per shape; 2,000 corners in under 5 ms | medium | nothing |
| 2 | **Faces and edges of solids.** New `brep/src/faces.ts`; `server/src/solids.ts` | A drilled block has 6 flat faces, 1 curved and the exact hole centre | medium | 2.8 |
| 3 | **Sketch by command and connector:** start on a plane or face, five shapes, sizes, change, take out. `cli/src/index.ts`, `guide.ts`, `mcp/src/tools.ts` | Each shape by command and by connector: same sketch, and the same weight and cut list once extruded | medium | 1, 2, 2.8e, 2.10 |

**Parts that need the new screen.** Its own files are named when it exists; `viewer.ts` and `state.tsx` are today's.

| | Work and files | Command half | Test that proves it | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| 4 | **Undo and Redo.** `state.tsx` | None: each command already saves a new version beside the old one | A sketch, a plate and a setting undone and redone in order | medium | new screen |
| 5 | **Pick and turn.** `viewer.ts`, `state.tsx` | From 3 | A plane, then a solid's face: the view faces each; same sketch start as the command | medium | 2 |
| 6 | **Line and rectangle by mouse.** `viewer.ts` | From 3 | Both ways, one per shape; a corner, a middle and a level line are caught | medium | 1, 3, 4, 5 |
| 7 | **Size typed while drawing** | From 3 | Type 3 and 4: "Fully sized", both ways | small | 6 |
| 8 | **Circle, arc and slot** | From 3 | Both ways, one per shape, snapped and typed | medium | 7 |
| 9 | **Open a sketch again and change it.** `state.tsx` | From 3 | Change 3 to 5 both ways: all that follows rebuilds the same | medium | 8, 2.1 |
| 10 | **Keyboard and touch.** `viewer.ts` | None: no new part | A sized rectangle by keys only, and by touch only | medium | 8 |
| 11 | **Extrude by drag.** `viewer.ts`, `solids.tsx` | From 2.8e | Pull 2 in, type 2, command 2: same volume, on a top and a left face | medium | 6, 2.8e |
| 12 | **Members by two clicks,** typed X, Y, Z kept. `viewer.ts` | From 2.10 | Clicked, typed and command: same ends | medium | 5, 1, 2.10 |
| 13 | **Plates by two clicks,** typed X, Y, Z kept. `viewer.ts` | From 2.10 | Clicked, typed and command: same plate | small | 12 |

**Not at the same time as 2.8 or 2.10:** 2 and 11 (solids files), 3 (commands and connector), and 4, 5 and 9 (`state.tsx`). Number 1 shares no file with them. None of these touch `topbar.tsx` or `model.ts` as they are today.

## 4. Risks

- **A big model.** Corners and edges are gathered once, when the sketch opens, and only those on its plane. The solver runs when a shape is placed, not as the mouse moves. It tests every point in turn, so hundreds of points will answer slowly; an answer for an older sketch is dropped.
- **Keyboard only.** While a tool is on, the arrow keys move a cross by 1/16 in (1 in with Shift) and Enter clicks. Every catch is also said in words, for a screen reader.
- **Touch.** A finger hides the point, so what it caught must show clear of it. One finger draws, two pan and zoom.
- **Designs saved before.** The file format does not change. Old sketches gain no locks and build the same (a test compares every sample before and after). One with no `toward` is seen from the front, top or right.
- **No server.** The web preview has none, so solids and sketch solving stay off there, as now.
- **Found while reading, not run.** The sketch fillet writes an arc's `size` as a radius (`sketch-tools.ts:220`), but the solver reads it as a diameter (`solver/src/index.ts:127`). It needs its own small fix, test first.
