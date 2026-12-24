# Solids, first step: extrude a sketch (WORKLIST E1)

> **24 Dec 2026:** what this says about the engine stands. Where it places tools in the ribbon, tabs or panels (look A), it is replaced: the new screen is steps S1 to S5 in `PLAN.md`.

13 Dec 2026. Claude's design under Dave's 13 Dec direction (DECISIONS). It builds on the sketcher (`docs/superpowers/specs/2026-12-13-sketcher-design.md`): a sketch's closed loops are the profile an extrude pushes. It is written ahead so the core slot never waits; it is planned only after the sketcher's core (plan 1 there) is merged, and the plan may correct it against the code as built.

## 1. Why, and what good looks like

Today every part is a shop part: a sheet or plate cut from an outline, a member cut from a stick, a wood panel, or a bought item. That covers most of Gerarden's work, but not a turned foot, a machined block, a cast bracket, a wood leg with a shaped profile, or anything Fusion users model by pushing a sketch into a solid. END-RESULT step 4 starts with extrude: new part, join, cut.

Good means: draw a closed sketch, extrude it a distance (away, toward, or both ways), as a new part or joined to or cut from a modelled part; the part shows in the 3D view, has a material and a finish, weighs right, lists on the cut list as a modelled part, exports to STEP as the exact solid, and edits later (change the sketch or the distance and it rebuilds). WORKLIST E1's "done when": STEP export opens with the right solid; mass right.

Not in this step: revolve, fillet, chamfer, combine of shop parts, hole feature (E2); sweep, loft, shell, patterns, mirror (E3); measure, section and interference on modelled solids (E4). Cutting a sheet part stays the sketch's job (its holes and cut-outs), so laser parts stay flat outlines the laser can cut.

## 2. Where the exact solid is made: the local server

| | Approach | Verdict |
|---|---|---|
| A | **OCCT on the server** (it is already there for STEP and drawings, `packages/brep`); the page asks for the modelled parts' meshes and gets triangles back | **Chosen.** No new software; the page stays light (HANDOFF: first load under 2 s, the page under its size limit); the web service and the configurator will build on the server anyway; costs and exact shop files already live there |
| B | OCCT in the page's worker, loaded when a design has a modelled part | The kernel is 22 MB of WASM; the page limit is 1.25 MB; a tablet on shop Wi-Fi would wait. Rejected for now; it can come back for an offline desktop build (H3) |
| C | A solid kernel of our own in TypeScript | Years of work to match OCCT on booleans. Rejected |

So: template parts, drawn plates and members keep being built in the page's worker as today (fast, offline from the server). A design with modelled features also sends its features to `POST /api/model`, which builds them with OCCT and answers with, per modelled part: its mesh (positions and indices, tolerance 0.01 in, angular 0.25 rad), its exact volume, its box, and its overlap and contact with every other part (section 5). The page shows a busy mark until the answer comes; the rest of the piece shows at once.

## 3. The feature in the design file

A new entry kind in `drawn`, checked by `checkDrawn` (unknown keys refused by name):

```json
{ "kind": "extrude", "name": "Foot", "sketch": "Sketch 2", "loops": "all", "distance": 2.5, "way": "away", "op": "new", "material": "steel", "finish": "black-matte" }
{ "kind": "extrude", "name": "Foot slot", "sketch": "Sketch 3", "distance": 0.5, "way": "toward", "op": "cut", "into": "Foot" }
```

- `sketch`: a sketch earlier in the list, fully sized (the sketcher's rule).
- `loops`: "all" (the outer loop less the loops inside it, as a plate takes them) or a list of loop numbers counted as the sketcher's `profileOf` numbers them.
- `distance` > 0, inches; `way`: "away" (the plate thickness's way), "toward", or "both" (half each way).
- `op`: "new" makes a part named `name`; "join" and "cut" change the modelled part named in `into`, which must come earlier. Join and cut never touch a template, drawn or bought part in E1 (section 1).
- A new part takes `material` (one the catalogue already has a dated density for: steel, or a wood species such as black walnut or white oak; another material, such as stainless or aluminium, waits until its density is added with a source, never guessed) and `finish` from the finish list. `assembly` and `color` as a plate.

## 4. The part model

A new part shape `"modelled"` in core's part model, beside sheet, panel, linear and item: its name, material, finish, assembly, colour, the feature names that make it, and, once built, its volume and box. Core does not build it (it has no kernel); `drawnParts` puts it in the parts list with what the file says, and the server fills in the geometry. The cut list lists it under "Modelled parts": name, material, finish, box size to 1/16, weight. The buy and steel lists leave it out with a line saying who makes it is not yet set (no invented process: the house docs say nothing about machined or cast parts, so the list asks rather than guesses).

## 5. Checks

The house checks that read a part's kind say N/A for a modelled part where they do not apply (stock length, laser fit). The always-run checks hold for it: base at Z = 0 or above (from its box), a material and a finish, and no overlap and nothing floating, worked out on the server from the exact solids (OCCT common volume above 0.001 in3 is an overlap; touching faces within 0.001 in are contact), and folded into the same check rows the page shows. A modelled part's checks never read SKIP: until the server answers, the badge says "checking" and Save waits.

## 6. Tests (each before its code)

1. `checkDrawn` takes the two entries above and refuses: a missing or later sketch, a sketch not fully sized, distance 0 or negative, an unknown way or op, join or cut into a part that is not modelled or comes later, a material with no density in the catalogue, an unknown key.
2. Server: a 2 x 3 rectangle extruded 1.5 is a box of volume 9 to 1e-6, box exact; steel weighs 9 x 0.2836 lb; "both" centres it on the sketch plane; a circle d 1 cut 0.5 from it removes pi/4 x 0.5.
3. STEP export of that part reads back with the same volume and box (the existing STEP read-back test pattern).
4. The page: a design with an extrude shows the part after the answer; editing the sketch's size rebuilds it; the server not answering shows the plain message from QA M19 and no stale part.
5. Checks: two extrudes that overlap FAIL "No two parts overlap" naming both; one in the air FAILs "Nothing floats"; a template piece with no modelled parts builds byte for byte as before.

## 7. Calls made here (for DECISIONS)

Exact solids on the local server, not in the page; extrude joins and cuts only modelled parts in E1; sheet parts are cut by their sketch; a modelled part's process is not guessed; mesh tolerance 0.01 in; overlap above 0.001 in3.
