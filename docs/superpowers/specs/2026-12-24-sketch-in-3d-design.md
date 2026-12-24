# Sketch on the 3D model (PLAN step 2.9)

24 Dec 2026. The plan for step 2.9a; nothing is built yet. Dave's ask: draw on a plane or a face in the 3D view itself, size it while drawing, then pull it into a solid, in Fusion's order and habits with our own look, icons and names. Every tool is built in the engine first, then on screen and by command and Claude connector in the same step. No new outside software.

![The screen while a rectangle is drawn on the top of a solid, with picking a face and pulling the solid shown below it](2026-12-24-sketch-in-3d-screen.svg)

## 1. What the person sees and does

1. Press **Sketch**. Three pale planes show at the zero point, and the view says "Click a plane or a flat face".
2. Click one. The view turns to face it, a 1 in grid shows, and the rest of the piece goes faint.
3. A tool row floats over the view: Line, Rectangle, Circle, Arc, Slot, Size, Extrude, Finish. Click, move, click. A mark and a word say what the pointer has caught ("corner", "middle of the edge").
4. Or type. The numbers go in a box by the pointer; Tab goes to the next one, Enter places the shape. A line carries on from its last end until Enter, Escape or a click on its start.
5. Press **Extrude**. The view turns back to where it was and an arrow stands on the sketch. Pull it or type the distance, pick New part, Join or Cut, then OK.
6. Click the sketch or the extrude in the timeline to change it. Everything after it rebuilds.
7. Plates and members work the same way: click two corners, or two ends. The typed X, Y, Z boxes fill in as you click and stay the exact way.

## 2. What we have and what is missing

| Job | Have | Missing |
| --- | --- | --- |
| Pick a face | `faceAt`, `pickFace` (app `viewer.ts`), `flatFace` (geom), `sketchOnFace` (core) | Planes to click; telling a flat face from one small flat piece of a curved wall |
| Turn to it | `view` in `viewer.ts`: front, back, left, right, top, iso | Facing any picked face, bottom included, and going back after |
| Mouse to sketch | `hitAt` (`viewer.ts`), `planeFrame` (core), Three.js `Ray.intersectPlane` | Joining the three |
| Shapes and locks | `line`, `rectangle`, `circle`, `arcThrough`, `slot`, `addLock` (core `sketch-tools.ts`) | The click steps and typed sizes sit inside the side box (`draw`, `typeIt` in `sketcher.tsx`), so nothing else can use them |
| Snapping | The side box rounds to 1/16 in and takes a click on a point | Corners, middles, edges, level and plumb, and the marks |
| Solving | `solveSketch` (solver), asked through `/api/solve` | Nothing |
| Extrude | `useSolids`, `SolidDialog` (`solids.tsx`), `/api/solids` | The arrow; a direction that says Out or In |
| Undo | `undoAll` (`state.tsx`) drops every unsaved change at once | Undo and Redo one step at a time |
| Command, connector | They read a drawn design; 2.10 and 2.8e add plates, members and solid tools | A sketch by command |

## 3. How it works

**Mouse to sketch point.** The page sends a ray from the camera through the pointer to the sketch's plane, takes away the sketch's zero point, and measures across and up along its two directions. That works from any angle, with no server call.

**What snapping picks.** One engine function, `snapPoint`, is used by the mouse and by commands. It reaches 12 screen pixels (22 for a finger), or almost nothing for a command. The first kind found wins; inside a kind the nearest, then the lowest id:

1. a point of this sketch: the point is shared
2. a corner or circle centre of the model: pinned there (`fixed` lock)
3. the middle of a line or edge: `midpoint` lock on a sketch line, pinned on a model edge
4. on a line or edge: `on` lock on a sketch line, a plain place on a model edge
5. within 3 degrees of level or plumb: `horizontal` or `vertical` lock
6. the nearest 1/16 in

The first point of an empty sketch is always pinned. An extrude cannot be saved until its sketch is fully sized, so without this a typed 6 x 4 rectangle would still be refused. A lock the solver calls a repeat is taken off again. Finish offers "Hold the loose points where they are" if any are left.

**Typed size to lock.** A typed size wins over a snap. A line, each side of a rectangle and a slot's length get a `size` lock; a circle's is its diameter. An arc's radius and half a slot's width are a `distance` lock from the centre to the edge, because `size` on an arc is read two ways today (see Risks). If the solver refuses, nothing is placed and its words show by the pointer.

**One sketch, one undo list.** The 3D view and the side box read the same sketch in the design's `drawn` list and write it through the same function. A shape shows only in the 3D view until it is placed; then the shape, its locks and the solver's answer are written as one change. `updateEdits` in `state.tsx` is already the one door for drawn parts, settings and named sizes, so the undo list is kept there. A drag is one step. Ctrl+Z and Ctrl+Y work it, except in a text box.

**Faces of solids.** Today the server sends only triangles. `/api/solids` must also send, for each solid, which triangles make each face and whether that face is flat, and each edge's exact ends (with centre and radius if it is round). Replicad, already installed, has all of it. The triangles alone will not do: they are rounded, and they cut circles into short lines. Plates and members get theirs from the part itself, on the page. A curved or leaning face is refused in plain words.

**By command.** `ivaldi sketch <design> --on "Extrude 1 top" --shape "rectangle 0,0 size 3,4"` saves the next version; the connector gets `ivaldi_sketch`. If 2.8e needs a small sketch command first, these steps extend that one.

## 4. The small pull requests, in order

"Both ways" means one test makes the part on screen, by command and by connector, and compares sketch, weight and cut list. A sketch weighs nothing, so these tests extrude it 1 in, with today's Extrude box until 2.9d.

| Step | Engine | Command half | Screen | Test that proves it | Size | Needs |
| --- | --- | --- | --- | --- | --- | --- |
| **2.9b1** Faces and edges | New `brep/src/faces.ts`, `server/src/solids.ts` | `ivaldi sketch --on`, `ivaldi_sketch` | None | A drilled block has 6 flat faces, 1 curved and the exact hole centre. Command and connector start the same sketch on its top | medium | 2.8 |
| **2.9b2** Pick and turn | `outWay` (core): which way is out | From 2.9b1 | `viewer.ts`, `state.tsx`, `tools.tsx`, `view.tsx` | Pick a plane, then a solid's face: the view faces each, and the sketch starts where the command's does | medium | 2.9b1 |
| **2.9c1** Undo, Redo | None | None: each command already saves a new version beside the old one | `state.tsx`, `side.tsx`, `topbar.tsx` | A sketch, a plate and a setting changed, undone and redone in order | medium | 1.2 |
| **2.9c2** Snap and place | New `core/src/sketch-draw.ts` (`snapPoint`, `placeShape`), `geom/src/snaps.ts` | None yet | `sketcher.tsx` uses it, looks the same | One test per snap rule; side box tests pass unchanged | medium | nothing |
| **2.9c3** Line, rectangle | From 2.9c2 | `--shape` line, rectangle | New `panels/sketch-view.tsx`, `viewer.ts`, `style.css` | Both ways, one per shape; a corner, a middle and a level line are caught; same as the side box plus its snap locks | medium | 2.9b2, 2.9c1, 2.9c2 |
| **2.9c4** Size by the pointer | From 2.9c2 | `size` in `--shape` | `sketch-view.tsx` | Type 3, Tab, 4, Enter: "Fully sized", both ways | small | 2.9c3 |
| **2.9c5** Circle, arc, slot | From 2.9c2 | `--shape` circle, arc, slot | `sketch-view.tsx` | Both ways, one per shape, snapped and typed; same as the side box | medium | 2.9c4 |
| **2.9c6** Edit from the timeline | None | `ivaldi sketch` changes a size, takes a shape out | `timeline.tsx`, `state.tsx` | Change 3 to 5 both ways: the solid and all after it rebuild the same | medium | 2.9c5, 2.1 |
| **2.9c7** Keys, touch, small window | None | None: no new part | `viewer.ts`, `sketch-view.tsx`, `style.css` | A sized rectangle by keys only, by touch only, and at 683 x 728 | medium | 2.9c5 |
| **2.9d** Extrude arrow | From 2.9b2 | `ivaldi extrude` (2.8e) takes out or in | `viewer.ts`, `solids.tsx` | Pull 2 in, type 2, command 2: same volume, weight and cut list, on a top and a left face | medium | 2.9c3, 2.8e |
| **2.9e1** Members by clicks | From 2.9c2 | From 2.10 | `viewer.ts`, `member.tsx`, `state.tsx` | Clicked, typed and command: same ends, weight and cut list | medium | 2.9b2, 2.9c2, 2.10 |
| **2.9e2** Plates by clicks | From 2.9c2 | From 2.10 | `viewer.ts`, `sketch.tsx`, `state.tsx` | Clicked, typed and command: same plate, weight and cut list | small | 2.9e1 |

**Never at the same time as 2.8 or 2.10**, because they share files:

- `topbar.tsx`: 2.9c1. `model.ts`: none.
- `state.tsx`: 2.9b2, 2.9c1, 2.9c6, 2.9e1, 2.9e2.
- Solids (`solids.ts`, `solids.tsx`): 2.9b1, 2.9d.
- Commands and connector (`cli/src/index.ts`, `guide.ts`, `mcp/src/tools.ts`): 2.9b1, 2.9c3 to 2.9c6, 2.9d.

**2.9c2 shares none of them, so it can be built beside 2.8.** Open pull requests 110 and 114 change `state.tsx`, `solids.tsx` and `timeline.tsx`, so they land first. The rest of 2.9 runs one at a time.

## 5. Risks

- **Keyboard only.** With a drawing tool on, the arrow keys move a cross by 1/16 in (1 in with Shift) instead of turning the view, and Enter clicks. Every catch is read out in the status line.
- **Touch.** A finger hides the point, so the mark and its word sit above it. One finger draws, two pan and zoom.
- **Small screens.** Under 761 px the parts tree is hidden and the side panel sits below. The tool row scrolls sideways and the size box stays inside the view.
- **A big model.** Corners and edges are gathered once, when the sketch opens, and only those on its plane. 2.9c2 gets a limit test: 2,000 corners in under 5 ms. The solver runs when a shape is placed, not as the mouse moves. It tests every point in turn, so hundreds of points will answer slowly; an answer for an older sketch is dropped.
- **Designs saved before.** The file format does not change. Old sketches gain no locks, build the same (a test compares every sample before and after) and are seen from the front, top or right, as the side box shows them.
- **Found while reading, not run.** The sketch fillet writes an arc's `size` as a radius (`sketch-tools.ts:220`), but the solver reads it as a diameter (`solver/src/index.ts:127`). This plan does not depend on it; it needs its own small fix, test first.
- **The web preview** has no server, so solids and sketch solving stay off there, as now.

## 6. Choices made

| Choice | Pick |
| --- | --- |
| Where the tools sit | A row over the 3D view, only while sketching. The ribbon is full. |
| Which side you look from | Outside the part. On a back, left or bottom face the side box shows the mirror view of the same sketch. A new sketch saves which side is out in the `toward` key it already has. |
| The camera | Keep today's. Straight on, the sketch is not distorted. |
| Dragging with a tool on | Draws. Right-drag pans, the wheel zooms, the view cube turns. |
| Extrude direction | Out of the face, or toward you on a plane. The box says Out, In or Both; the file keeps its words. |
| Out or in on a solid | Out makes a new part, as today. Pulling into a solid switches to Cut. Either can be changed. |
| If the solid changes later | The sketch stays where it was drawn. Following the face is a later step, on the work list. |
| Leaning faces | Refused in words, as today. |
| New letter keys | None. L, R and F already turn the view; Ctrl+K finds every tool. |
| How far Undo goes | Back to the last save or the design's opening. "Undo changes" stays and empties the list. |
| Where the solver runs | On the server, as now. |
| When the side box goes | Not in 2.9. Its removal is its own step, after three real parts are drawn without it. |
