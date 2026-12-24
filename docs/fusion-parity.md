# Fusion parity: every design and sheet metal tool, and where Ivaldi stands

Dave, 12 Dec 2026: "we want all the cad and sheet metal features that fusion has" (DECISIONS 2026-12-12, "Fusion parity").
This is the checklist for that. The tool lists come from Autodesk's public Fusion help (Design workspace: Sketch, Solid,
Surface, Sheet Metal, Construct, Assemble, Inspect, Insert), read 12 Dec 2026; sources at the bottom. Only what each tool
does is taken from it: Ivaldi's names, icons and look are our own (PLAN, "UI direction").

Status: **have** = Ivaldi does it today; **in core** = built and tested in the engine, not on screen yet; **step N** = the build step in `docs/END-RESULT.md` that brings it. Brought up to date 13 Dec 2026 (WORKLIST B, C, D1, D2, R).

## Sketch

| Tool | Status |
| --- | --- |
| Line, rectangle (2-point, 3-point, centre), circle (centre, 2-point, 3-point, tangent), arc (3-point, centre, tangent), polygon, ellipse, slot (5 kinds), spline (fit point, control point), conic, point, text | have on plates: a rectangle, a free outline of lines and true arcs, round holes and slots (B1, B2, B9); in core (D2, 13 Dec): line, circle, arc (centre and 3-point), rectangle (2-point and centre), polygon, slot, on screen in step 3; step 3: ellipse, spline, conic, point, text, the tangent forms |
| Fillet, chamfer, trim, extend, break, offset, mirror, rectangular and circular pattern, scale, construction lines | have on plates: rounded and chamfered corners, square notches (B9), a row, a grid and a bolt circle of holes (B8); in core: sketch fillet (D2); step 3: the rest |
| Project and include edges, intersect, project to surface, intersection curve | step 3 |
| Sizes (dimensions), typed in inches and fractions | have (fractions and sums in every size box, B2) |
| Locks: coincident, collinear, concentric, midpoint, fix, parallel, perpendicular, horizontal, vertical, tangent, smooth, equal, symmetric | step 3 (D3): a sketch solver of our own, or a permissive one taken in as our own copy if the open-source sweep (A13) finds one worth it; an outside library we only depend on still needs Dave's yes (D7). The lock kinds are in the sketch format already (D2) |
| Sketch on a plane or any flat face; 3D sketch | have: the room's planes, and any flat face square to the room (D1, 13 Dec); step 3: leaning faces, 3D sketch |
| Import DXF and SVG into a sketch | step 3 |

## Solid: create

| Tool | Status |
| --- | --- |
| Extrude (with taper and thin walls), revolve, sweep (with guide rail), loft (with rails), rib, web, emboss | step 4 |
| Hole (simple, counterbore, countersink, tapped), thread (cosmetic and modelled) | step 4 |
| Box, cylinder, sphere, torus, coil, pipe | step 4 |
| Rectangular, circular and on-a-path patterns; mirror | step 4 |
| Thicken, boundary fill | step 6 (with surfaces) |
| Every create tool can join, cut, intersect, or make a new body or part | step 4 |
| **Ivaldi extra:** plate (outline + stock), member (line + tube or angle profile) | have: plates (B, 12 Dec); members with square or 45 ends, snapped ends and frames from a rectangle, on the saw list (C1 to C4, 12 Dec) |
| **Ivaldi extra:** house templates (beds, consoles, cabinets, tables, bars, wall panels) | have |

## Solid: modify

| Tool | Status |
| --- | --- |
| Press pull, fillet (incl. full round), chamfer, shell, draft, scale | step 4 |
| Combine (join, cut, intersect) | done 24 Dec 2026 for two parts; the tool is always used up (keep tools is not offered yet) |
| Offset face, replace face, split face, split body, silhouette split | step 4 |
| Move and copy, align, delete, remove features, remove faces | step 4 |
| Physical material, appearance, materials library | have in part (stock, finishes, looks); full library step 4 |
| Change parameters (named, linked sizes) | have for templates; for drawn parts step 3 (D5, design written 13 Dec) |
| Compute all, edit any feature from the timeline, roll back | step 3 (D6, design written 13 Dec) |

## Surface

| Tool | Status |
| --- | --- |
| Extrude, revolve, sweep, loft, ruled, patch, offset | step 6 |
| Trim, untrim, extend, stitch, unstitch, reverse normal | step 6 |
| Free-form (sculpted) shapes | step 6 |

## Sheet metal

| Tool | Status |
| --- | --- |
| Rules: thickness, bend radius, K factor, minimum gap, bend relief (round, straight, tear; width, depth, remnant), 2-bend corner relief (round, square, tear, trim to bend, linear, arc and laser weld; size, placement), 3-bend corner relief | step 5 (the shop's numbers from Kyle) |
| Base flange (flat sheet from a closed outline) | have (a drawn plate is this, unbent) |
| Edge flange (angle, height, where measured, bend position, mitred corners, partial width) | step 5 |
| Contour flange (open outline, several bends at once) | step 5 |
| Lofted flange (brake formed or die formed) | step 5 |
| Hem: flat, open, rolled, teardrop, rope, double | step 5 |
| Bend (on a sketch line), fold | step 5 |
| Rip (face, edge, between points), corner closure (gap or overlap), join by bend | step 5 |
| Sheet metal fillet and chamfer (on thickness edges) | step 5 |
| Unfold and refold (add holes while flat) | step 5 |
| Flat pattern with bend lines, bend zones and centre lines; drawings of it; DXF to the laser | step 5 (laser DXF itself: have) |
| Convert a solid to sheet metal | step 5 |
| Per-feature overrides of the rule (bend radius, relief, corners) | step 5 |

## Construct

| Tool | Status |
| --- | --- |
| Planes: offset, at an angle, tangent, midplane, through two edges, through three points, tangent to a face at a point, along a path | step 3 |
| Axes: through a cylinder, cone or torus; perpendicular at a point; through two planes; through two points; along an edge; perpendicular to a face | step 3 |
| Points: at a vertex, two edges, three planes, centre of a circle or sphere, edge and plane, along a path | step 3 |

## Assemble

| Tool | Status |
| --- | --- |
| Components (parts and sub-assemblies) | have in part (the parts tree groups); full components step 4 |
| Joints, as-built joints, joint origins, rigid groups, drive joints, motion links, contact sets, motion study | step 4 (doors and drawers that swing and slide: Ivaldi checks their travel today, R68) |

## Inspect

| Tool | Status |
| --- | --- |
| Measure, section, interference (collisions), centre of mass, component colours | have (centre of mass: step 4) |
| Curvature comb, zebra, draft, curvature map, accessibility, minimum radius | step 6 |
| **Ivaldi extra:** house rule checks on every change, weight, cut list | have |
| **Ivaldi extra:** a shop's rules load as a pass or fail set, each with its numbers, source and date; Gerarden's is the default (RS2, 13 Dec) | have (the engine reads more of its rules from the set step by step, RS3) |

## Insert

| Tool | Status |
| --- | --- |
| Insert DXF, SVG, a canvas (photo to trace), a decal, a mesh | step 3 (DXF, SVG, canvas), step 6 (mesh, decal) |
| Bought parts from a catalogue | have in part (hinges, magnets, handles, plugs); a full catalogue later |
| Open and save STEP | have (save); open step 4 |

## Left out on purpose

- Fusion's plastic-part tools (boss, snap fit, lip, rest): a paid Fusion extension for moulded plastic, not our work.
- CAM, simulation and generative design: other Fusion workspaces, not the design and sheet metal tools Dave asked for. CAM comes one day, after the CAD steps; stress checks after sheet metal (END-RESULT, Dave 12 Dec).

## Sources (Autodesk Fusion help, read 12 Dec 2026)

- Edit In Place reference (the full tool list by panel): https://help.autodesk.com/view/NINVFUS/ENU/?guid=ASM-EDIT-IN-PLACE-SUPPORTED-COMMANDS
- Solids from sketches: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SLD-CREATE-SOLID-FROM-SKETCH
- Modify tools for solid bodies: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SLD-MODIFY-SOLID-BODY
- Sheet metal flanges: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SM-FLANGES
- Sheet metal rule reference: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SM-RULES-REF
- Sheet metal flat patterns: https://help.autodesk.com/view/NINVFUS/ENU/?guid=GUID-121F6E58-0459-4552-85EF-319F44324AE6
- Sheet metal rip: https://help.autodesk.com/view/NINVFUS/ENU/?guid=SM-RIP-COMMAND
- Sheet Metal Features (API, the full sheet metal feature set): https://help.autodesk.com/view/NINVFUS/ENU/?guid=GUID-2F399638-0156-4F57-8935-BCC4B208AF54
