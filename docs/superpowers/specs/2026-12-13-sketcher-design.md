# The sketcher grows up: sketches, shapes and locks (WORKLIST D2, D3, D4)

> **24 Dec 2026:** what this says about the engine stands. Where it places tools in the ribbon, tabs or panels (look A), it is replaced: the new screen is steps S1 to S5 in `PLAN.md`.

13 Dec 2026. Claude's design, approved as Claude's call under Dave's 13 Dec direction ("harder, faster, stronger, and without my input"; DECISIONS). It covers WORKLIST D2 (lines, arcs, circles, rectangles, slots, polygons, fillets in a sketch), D3 (locks and a solver that says what is loose and names locks that fight) and D4 (one size tool, sizes typed while drawing). D5 (named sizes), D6 (the timeline) and E1 (extrude) build on it and are only shaped here.

## 1. Why, and what good looks like

Today a plate is a form: width, height, a corner radius, holes, slots, notches, or a list of corners. That is quick for a square bracket and useless for anything Kyle would draw freehand: a gusset with a curved edge, a tab with a slot, a hexagon cover. END-RESULT step 3 asks for a real sketcher: draw on a plane or a face with lines, arcs and circles, lock them, size them, and see when the sketch is fully sized, because "a plate that is not fully sized is how wrong parts reach the laser" (`docs/best-of-cad.md` 1.5).

Good means:
- Drawing a plate is drawing its outline and typing its sizes, as fast as Fusion or faster (FreeCAD 1.0's typed sizes while drawing).
- The sketch always says, in plain words, whether it is fully sized, which points are still loose, and which locks fight.
- What comes out is the same kind of plate the shop already gets: the cut list, the weight, the checks and the laser DXF take it with no change, true arcs kept.
- Nothing that builds today changes: every golden and every saved design builds byte for byte the same.

Not in this step: splines, offset, trim and project (END-RESULT lists them; they come after D6), 3D sketches, sketches on a leaning plane (D1's leaning-face refusal stays), named sizes (D5), extrude of a sketch into a solid other than a plate (E1).

Anti-goals: (the outside-solver anti-goal was dropped 13 Dec: Dave's yes on planegcs, see section 5 and DECISIONS); a sketch that silently moves a point the user did not ask to move; a sketch format that renumbers its pieces when one is deleted (a later feature that names "line 3" must still find it: the toponaming lesson, `docs/best-of-cad.md` 2.2).

## 2. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **Grow the plate form**: more corner kinds, arcs between corners, cut-outs as more lists | Smallest change; no solver. But no locks, no loose-point display, and every new shape is a new form field. A dead end for D3 to E3 | Rejected |
| B | **A sketch is its own step in the design file; a plate is made from a sketch** (Fusion, Onshape, FreeCAD) | New step kind and a solver. Matches the timeline (D6) and extrude (E1): a sketch feeds any feature. The old form-made plates stay as they are | **Chosen** |
| C | **The sketch lives inside the plate** (a plate carries its own entities) | Simpler file; but a sketch could feed only one part, and E1 (cut, join from one sketch) would have to undo it | Rejected |

Within B, the solver: **(B1) our own least-squares solver with rank analysis** (SolveSpace's method: Newton steps on the lock equations, then the Jacobian's rank says what is loose and what is redundant) against (B2) a port of an open solver (planegcs is LGPL, SolveSpace GPL: GPL code inside Ivaldi would force us to open it, `docs/best-of-cad.md` section 3; and porting is outside code all the same). **B1, Claude's call.**

## 3. The sketch in the design file

A new entry kind in the design file's `drawn` list, checked by `checkDrawn` like plates and members, refused by name for unknown keys (QA BUG-09 pattern):

```json
{
  "kind": "sketch",
  "name": "Sketch 1",
  "plane": "front",
  "at": [0, 0, 0],
  "points": { "p1": [0, 0], "p2": [6, 0], "p3": [6, 4], "p4": [0, 4], "p5": [3, 2] },
  "items": {
    "l1": { "line": ["p1", "p2"] },
    "l2": { "line": ["p2", "p3"] },
    "l3": { "line": ["p3", "p4"] },
    "l4": { "line": ["p4", "p1"] },
    "o1": { "circle": "p5", "d": 0.5 },
    "l5": { "line": ["p6", "p7"], "construction": true }
  },
  "locks": {
    "k1": { "horizontal": "l1" },
    "k2": { "vertical": "l2" },
    "k3": { "size": "l1", "value": 6 },
    "k4": { "fixed": "p1" }
  }
}
```

- **Points are shared, not copied.** Two lines that meet name the same point, so "coincident" is how the file is written, not a lock the solver has to hold. A coincident lock remains for a point lying on a line or a circle (`on`).
- **Ids are stable and unique in the sketch.** Points are p1, p2...; lines l1...; arcs a1...; circles o1...; locks k1... A point, item or lock keeps its id for life; deleting one never renumbers the others; new ids take the next free number of their letter. Later features (the plate, E1, D6) name items by id.
- **An arc** (`"a1": { "arc": ["p8", "p9", "p10"] }`) is its centre and its start and end points, counter-clockwise (the outline convention in `outlines.ts`); the solver holds both ends at the same distance from the centre.
- **A circle** is its centre and a diameter (the shop says holes by diameter, as `DrawnHole.d`).
- **Construction** items guide (a polygon's circle, a centre line for symmetry) and never become an edge.
- **Where it sits**: `plane` and `at` exactly as a plate (`DrawnPlate`): the sketch's (0, 0) is `at`, across and up as `planeFrame` says, so the face pick of D1 (`sketchOnFace`) places a sketch the same way it places a plate. A sketch on a face also takes `toward`.
- **Locks** (D3): `horizontal`, `vertical` (a line), `coincident` (two points, written only where the file cannot share the point, such as a point on another sketch's projection later), `on` (a point on a line or circle), `parallel`, `square` (perpendicular), `equal` (two lines' lengths or two circles' or arcs' sizes), `tangent` (a line and an arc, or two arcs, at their shared point), `symmetric` (two points about a line), `midpoint` (a point at a line's middle), `fixed` (a point). **Sizes are locks too**: `size` (a line's length, a circle's diameter, an arc's radius), `distance` (two points, or a point and a line), `across` and `up` (the horizontal and vertical distance between two points), `angle` (between two lines, in degrees). A size's `value` is inches (or degrees), shown as fractions to 1/16 on screen; D5 later lets it be a named size or a sum.

**Shapes are tools, not kinds.** Rectangle, polygon, slot and fillet write lines, arcs and locks and nothing else, so the solver and the file know only four item kinds:
- **Rectangle** (two corners, or centre and corner): four lines on four shared points, two horizontal and two vertical locks.
- **Polygon** (centre, a corner, sides 3 to 12): a construction circle, its sides on it (`on`), equal lengths.
- **Slot** (two centres and a width): two arcs and two lines, tangent at the four joins, the arcs equal.
- **Fillet** (a corner where two lines meet, and a radius): both lines shortened, an arc between them tangent to each, its `size` lock the radius.
- **Circle** and **arc** (centre, then a point; or three points for an arc).

## 4. From a sketch to a plate

A plate gets one new optional key, `sketch`: the name of a sketch, in place of `w`, `h`, `r`, `chamfer`, `notches` and `shape` (refused together, in plain words: "Plate 3 is made from Sketch 1, so it takes no width or height of its own; change the sketch"). Its `plane`, `at` and `toward` come from the sketch and are refused on the plate. Stock, finish, colour and assembly stay the plate's own; its holes and slots are drawn in the sketch, and its stock is a sheet or plate, not wood (section 10).

`profileOf(sketch)` (core, pure):
1. Takes the non-construction lines, arcs and circles, and joins them into closed loops through their shared points. A point where three or more edges meet, a loose end, or two loops that cross are refused, naming the items: "Sketch 1: line l5 ends at p9 and goes nowhere; join it to another line or make it construction."
2. Exactly one loop must hold all the others: it is the outline. Loops inside it are cut-outs; a circle inside it is a round hole. A loop inside a cut-out (an island) is refused: a plate is one piece of steel.
3. Returns an `Outline` (`outlines.ts`): lines and true arcs, the outer loop counter-clockwise and each hole clockwise, shifted so its box starts at (0, 0), plus that shift, which moves the plate's corner so the steel sits exactly where it was drawn.

The plate then goes down the road every outline plate takes today (`drawnOutline`, `checkOutline`, `segPoints`): weight by true area, the laser DXF with true arcs, the cut list, the thin-web and sharp-point checks (QA NEW-02 and the 20 degree needle), the 60 x 120 sheet limit. The sketch must be fully sized before "Make it a plate" is offered, and a design file whose plate names a sketch that is not fully sized is refused: a loose plate never reaches the laser.

**Nothing old changes.** A plate without `sketch` builds by today's code. No golden design has a sketch. A test builds every golden design and every sample before and after and compares the reports byte for byte.

## 5. The solver (D3)

> **Changed 13 Dec 2026 (Dave's yes on the reuse card):** the solver is planegcs (FreeCAD's, LGPL, a separate WASM library) behind our own interface in `packages/solver` (`solveSketch`), not the hand-written solver below. The behaviour below (degrees of freedom, loose points, fights, redundancy, least movement) is what the interface still promises and its tests check; the "written here, no outside code" parts do not apply. Snap and auto-locks stay core's.

`packages/core/src/solve.ts`, pure TypeScript, no outside code, safe in the browser and the worker.

- **Unknowns**: each point's x and y; each circle's diameter. Each lock is one or two equations that are zero when it holds (a horizontal line: y1 - y2; a size: the length minus the value; tangent: the distance from the arc's centre to the line minus the radius, and so on), each with its exact derivatives.
- **Solve**: damped least squares (Levenberg-Marquardt) from the points as they are. Among all solutions it moves the points as little as possible: the step is the least-norm one, and when a point is being dragged, its target is a soft pull of lower weight than any lock. Stops at 1e-10 in on every equation, or 50 steps.
- **What is loose** (the degrees of freedom): the rank of the locks' Jacobian at the answer, by a singular value decomposition written here (one-sided Jacobi; a sketch has at most a few hundred unknowns). Free motions are the null space; a point is loose when the null space moves it. The sketch says "fully sized" at zero, otherwise "3 sizes to go: p4 and p7 can still move", and draws loose points and items in their own colour (Fusion paints fully sized curves; SolveSpace shows the freedom).
- **Locks that fight**: when the equations cannot all be met, a deletion filter finds a smallest set that cannot hold together, and says it: "These locks fight: l2 is vertical (k2), and l2 is at 30 degrees to l1 (k9). Take one off." The sketch keeps its last good shape; nothing moves.
- **Locks that say the same thing twice** (redundant but consistent, such as a third horizontal on a rectangle with two vertical sides held parallel): allowed to solve, but named, and the lock just added is the one marked, so the person sees why a size box went grey (SolveSpace and FreeCAD name redundancy; Fusion refuses with a beep).
- **Snap and auto-locks while drawing** (FreeCAD 1.0): a new point within 8 screen px of an existing one shares it; a new line within 3 degrees of level or plumb gets a horizontal or vertical lock; a point within 8 px of a line's middle gets `midpoint`. Each auto-lock shows as a small mark and can be taken off like any other.

The solver runs in the build worker for a design file and on the page while drawing (a sketch of a few hundred unknowns solves in well under a frame).

## 6. On screen (D2, D3, D4)

The sketch tab gets two ways in: **Draw a plate** (today's form, kept: the quick road for a square plate) and **New sketch** (this design).

- **Where you draw.** While a sketch is open the centre shows it flat, straight on to its plane, as a 2D drawing with a grid in inches; the piece shows behind it faintly, cut at the sketch's plane, so a gusset can be drawn against the tubes it fits. Fit, zoom and pan as in the 3D view. "Finish sketch" (and Escape twice) returns to 3D.
- **The tools** sit in the ribbon's Sketch group, icon over word (look A): Line, Rectangle, Circle, Arc, Slot, Polygon, Fillet, Construction, then the locks, then Size. A tool stays on until Escape or another tool. The single-letter keys (L line, R rectangle, C circle, A arc, S slot, P polygon, F fillet, D size) obey the on/off switch from QA A11Y-04.
- **Typed sizes while drawing** (D4, FreeCAD 1.0): after the first click, boxes beside the pointer show the length and angle (a line), width and height (a rectangle), diameter (a circle). Typing a number fixes it as a size lock; Tab moves to the next box; Enter places the item.
- **One size tool** (D4): click one item or two and it offers the likely size (a line's length; a circle's diameter; two points' distance, then across, then up; two lines' angle); the D key or a second click cycles the offer; type the value.
- **Status, always on show**: "Fully sized", or "3 sizes to go" with the loose points marked; "These locks fight: ..." in the error style with role alert (QA A11Y-02); each lock listed in the right-hand panel with its words ("l1 is level") and a remove button.
- **Undo** inside a sketch: each tool action and each lock is one step (Ctrl+Z, Ctrl+Y), kept with the sketch while it is open, like today's editors (`boxes.tsx` Ed).
- **Make it a plate**: offered only on a fully sized sketch with one outer loop; asks for stock (and grain for wood), then adds the plate to the piece and selects it.
- **Keyboard and screen readers**: every tool, lock and size reachable without a mouse (a point can be picked from a list and moved by typed coordinates), focus kept in the sketch, the status line `role=status`.

## 7. Tests (each written before its code)

Core, unit:
1. Each tool writes the expected points, items and locks (rectangle 4 lines 4 locks; hexagon 6 lines on a construction circle; slot 2 arcs 2 lines with tangents; fillet trims both lines and its arc meets both tangentially to 1e-9).
2. `checkDrawn` takes a good sketch and refuses, by name: an unknown key, an item naming a missing point, an arc whose ends are not equidistant from its centre by more than 1e-6, a lock naming a missing item, a duplicate id, a value that is not a number or is negative where a size cannot be.
3. The solver: every lock kind holds after a solve from a disturbed start; a rectangle with no sizes and no fixed corner has 4 degrees of freedom, with two sizes 2, with a fixed corner 0; a fighting pair is named and nothing moves; a redundant lock is named and the solve succeeds; a dragged point moves the least it can.
4. `profileOf`: a rectangle with a circle inside gives an outline and one hole whose areas match the formula; a loose end, a crossing, a branch and an island are each refused by name; a fillet's arc reaches the DXF as a true arc.
5. Nothing old changes: every golden and sample design, before and after, byte for byte.
6. A plate made from a sketch weighs, lists and writes a laser file like a plate drawn by the form with the same shape (a 6 x 4 rectangle with a 1/2 hole against `w: 6, h: 4, holes: [...]`).

Browser:
7. Draw a rectangle with two clicks and type 6 and 4 while drawing: the status reads 2 sizes to go until a corner is fixed, then "Fully sized"; Make it a plate; the cut list shows a 6 x 4 plate.
8. Draw two locks that fight: the alert names both; Undo takes the last one off.
9. The keyboard alone draws a fully sized rectangle and makes it a plate.

## 8. How it gets built (plans, in order)

1. **Core sketch model** (D2 core): the `sketch` entry, `checkDrawn`, the tools, `profileOf`, a plate made from a sketch, the byte-for-byte guarantee. No solver yet: a sketch in a file is taken as drawn, and "fully sized" waits for plan 2.
2. **The solver** (D3 core): `solve.ts`, degrees of freedom, fights and redundancy, auto-locks; the design-file rule that a plate's sketch must be fully sized.
3. **The sketch on screen** (D2 and D3 UI): the 2D view, the tools, locks, status, undo, Make it a plate.
4. **Typed sizes and the one size tool** (D4).

Each plan is written with superpowers:writing-plans and run task by task with a reviewer each.

## 9. Calls made here (for DECISIONS)

The sketch as its own step (approach B); our own solver (D7 stays off); shared points instead of coincident locks; stable ids; shapes as tools; one outline loop per plate, no islands; a plate's sketch must be fully sized; snap radius 8 px and level or plumb within 3 degrees; the form-drawn plate kept beside the sketcher.

## 10. Settled for the build (plan 1, 13 Dec 2026)

Claude's calls under Dave's 13 Dec direction, answering the builder's questions for plan 1 (`docs/superpowers/plans/2026-12-13-sketch-core.md`). Construction is not invented: where the house docs are silent, what the code does today is kept.

1. **A plate made from a sketch takes no `holes` and no `slots`.** Its holes are circles in the sketch and its slots are drawn with the slot tool; either key is refused in plain words ("draw its holes there as circles, and take out holes"). One way to draw a hole, and no second origin to get wrong. An empty list counts as not given.
2. **Wood is refused** on a plate made from a sketch: a wood panel stays the plate form's, a plain rectangle with its grain asked (END-RESULT B6). Grain on a steel plate is refused as it is today.
3. **The limits take the profile's box**, arc bulge included: the 1/16 smallest side, the largest sheet the laser takes (either way round, not for hand-cut stock) and 1000 in from the origin (the plate's corner and its far corner). Every sketch point is within 1000 in, and a circle that becomes a hole is at least 1/16.
4. **One name space** for plates, members and sketches, compared without regard to case. A plate names its sketch exactly, and the sketch comes before it in the drawn list. Two plates may be made from one sketch.
5. **Ids and roles keep following list place** (`d1`, `drawn.1` by the step's place in the list); a sketch's place makes no part, so its number goes unused. The builder suggested numbering by parts made; overridden, because the app and the CLI map a step's list place to its role (QA NEW-06).
6. **Refusal words** that listed "plate or member" add "sketch".
7. **Ids** are a letter and a whole number: p (points), l (lines), a (arcs), o (circles), k (locks). A new id is one above the highest of its letter in use, so a deleted id never comes back below the highest. An id whose letter does not fit its kind is refused; that is how an id used twice is caught (a design file is JSON, which keeps only one of two equal keys).
8. **Locks are written and checked for shape, not solved** (plan 2 solves). A lock of one thing names it as a bare id; a lock of two or more, as a list. What each kind takes and its value are listed in plan 1, Task 3: size and distance above 0, across and up signed, angle above 0 and under 180 degrees, the rest none.
9. **The tools write full precision** and never change the sketch they are given. A fillet's new points are the tangent point on the lower-numbered line, the one on the other line, then the centre, numbered from the sketch as given; the corner point goes.
10. **profileOf** starts each loop at its lowest point (then leftmost), runs the outline counter-clockwise and each cut-out clockwise; an outline that is one circle is two half arcs from its lowest point. It refuses, in this order: loose ends, branches, edges that cross or touch, loops that enclose nothing, no loop, two outlines side by side, islands. The loop of largest area is the outline.
11. **A sketch no plate is made from may be saved half drawn.**
12. **checkDrawn takes the rule set as an argument**, Gerarden's by default (rule sets, section 5).
13. **The shop drawing set refuses a plate made from a sketch** until its plate sheet can draw one; the cut list and the laser files take it now.
14. **The per-step checkDrawn calls in the app** (the worker, the member and sketch editors) and opening a design with a sketch on screen are plan 3's.
15. **`SIZE_FIELDS`** in core (drawn.ts) lists every kind's size fields in one place, for named sizes (D5).
16. The example in section 3 names p6 and p7 in l5 without listing them; the tests read l5 as a centre line from (3, 0) to (3, 4).

## 11. Carried into plans 2 and 3 (from plan 1's final review, 13 Dec 2026)

Small things plan 1 left as they are because they only bite once the solver or the screen exists. Each gets its test first in the plan that owns it.

1. **A fillet and the locks on its lines (plan 2).** A fillet refuses a corner point held by a lock, but a lock on one of its two lines, a size on that line's length say, still states the old length after the line is shortened to its tangent point (`packages/core/src/sketch-tools.ts`, `fillet`). The solver either reads such a size as running to the old corner, as Fusion shows it, or the fillet refuses while it stands. Claude's call when plan 2 is written.
2. **Ids that never come back (plan 3).** `nextId` gives one above the highest id in use, so a deleted id below the highest never returns, but deleting the highest and drawing again reuses it. Once the screen can delete, the sketch keeps a high-water mark per letter so an id named in a lock, a refusal or a note never means two things.
3. **The island check (plan 2 or later).** `profileOf` compares every cut-out with every other (`packages/core/src/profile.ts`), which is quick for the tens of loops a plate has. A perforated panel with hundreds of holes would want a sort by bounds first; measure before changing it.
4. **Lock names in refusals (plan 3).** A refusal names a lock by its id ("lock k3"). On screen it is named the way its chip shows it (for example "the horizontal lock on line l2"), as the app already does for settings (DECISIONS, 13 Dec, "Refusals name settings as their boxes do").
