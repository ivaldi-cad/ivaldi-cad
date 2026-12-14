# Client A cabinets: how far the case builder is (survey, 10 Dec 2026)

Read only. Nothing in the repo was changed. Scripts used: this folder's dump.mjs (golden by name), kinds.mjs (counts by kind),
cmp.mts (build an approximation with caseGoods.build and run compareToGolden at 1/64), proj.mts (the base with its lower opening
at 4 to 27, to estimate what a drawer row unlocks).

## How the comparison was run

- Golden: goldenParts(json, rules) with the file's own rules (hutch moved -2, -2, -37.5).
- Naming only, mapped before comparing (as bar-client-c.test.ts does): "Ebony Oak Plank" to "Walnut Plank" (the builder has walnut
  only), "Base/Hutch/Tower L/Display Door|Side" to "Door|Side", "2x1 Front Stile" and "Hinge Stile" and "Pair Center" to the
  house "2x1 Stile N", "Drawer Center Bottom/Top" to "Drawer Bottom/Top", the butcher block top to "Black Walnut Butcher Block Top
  WxD", glass names to "Glass 3/16 Plate - Door N", "Corner Post" to "Leg".
- Hardware is counted, not compared (the rules say so for handles): the golden's Body1 to Body3 handle bodies and X-04838 hinge
  placeholders against our Stainless Handle and 80 mm bullet hinge bodies (the house hinge, logged on Client C's bar).
- Shelf heights were given as his ledger top + 16 ga (0.0598), since the builder takes a shelf's top.

## Results today

| Cabinet | Size | Bodies | Template tried | Matched (hardware out) | Hardware bodies (his / ours) |
| --- | --- | --- | --- | --- | --- |
| China base | 96 x 25 x 37-1/2 | 259 | case builder (console) | 61 / 221 | 38 / 42 |
| China hutch | 92 x 23 x 48 (stands on the base) | 143 | case builder, no_toe | 69 / 123 | 20 / 36 |
| Fireplace tower (x2) | 42 x 24 x 96 | 89 | case builder, one bay, pair | 31 / 85 | 4 / 18 |
| Wall display | 84 x 12 x 36 (hangs 60 to 96) | 118 | case builder, kitchen "upper" | 59 / 98 | 20 / 36 |

Projection: with a drawer row built, the base gains about 49 more (stiles 8, door frames 24, door planks 16, one drawer angle):
about 110 / 221, then the drawer row's own parts (2 long drawers, their rails and centre stile, about 50 bodies) on top.

## Parts by kind (from the golden files)

| Kind | Base | Hutch | Tower | Display |
| --- | --- | --- | --- | --- |
| Legs / posts | 4 | 4 | 4 | 4 |
| Leg plates / end caps | 0 | 4 | 0 | 4 |
| Tie bolts, heads, pins | 0 | 6 | 0 | 0 |
| Frame rails | 12 (incl. 4 drawer rails) | 8 | 10 (incl. 2 mid rails) | 8 |
| Stiles | 14 (incl. 2 drawer centre) | 10 | 6 (back split at the mid rail) | 6 |
| 1x1 shelf rails | 0 | 0 | 8 | 0 |
| Side panel angles / straps / planks | 8 / 4 / 10 | 8 / 4 / 10 | 8 / 4 / 10 | 8 / 4 / 6 |
| Doors | 4 wood (32 frame, 8 straps, 16 planks) | 4 wire glass (32 frame, 8 glass+wire) | 2 mesh pair, no centre member (16 frame, 2 mesh) | 4 antique glass (32 frame, 4 glass) |
| Drawers | 4 (2 long over the doors, 2 in a centre stack): 16 angles, 8 straps, 28 planks, 28 box/slide bodies | 0 | 0 | 0 |
| Hinges / magnets+tabs | 8 / 8 | 8 / 8 | 4 / 3 (one shared 2-1/2 x 1-1/4 tab) | 8 / 8 |
| Floor | 16 ga 90x19, one piece | 16 ga 86x17 | 16 ga 36x18 | Ebony Oak 3/4 plank on ledgers |
| Dividers | 2 (beside the drawer stack only) | 0 | 0 | 0 |
| Shelves / ledgers | 2 steel / 4 | 2 steel / 4 | 5 wood / 2 | 2 wood / 6 (incl. floor) |
| Gussets front/back | 3/3 | 3/3 | 2/2 | 3/0 |
| Backer | v2 89-7/8 x 33-7/8 (27 holes) | v2 85-7/8 x 46-3/8 | 35-7/8 x 92-3/8, 7 cord holes, 15x5 slot | 77-7/8 x 34-3/8 |
| Top | Ebony Oak butcher block, 4 holes for the hutch | same, 92x23 | same, 42x24 | same, 84x12, flush at back |
| Lights | 0 | 3 runs of 84: channel + strip (6 bodies) | 0 | 0 |
| Handle bodies | 30 (10 handles) | 12 | 0 (mesh, R13) | 12 |

## Every golden body not matched, by cause

### China base (160 unmatched)
- Missing feature, drawer row (Client A 3, decided): drawer rails under the row front/back (5..91, z 27..29), drawer centre stiles
  (47..49, z 29..35), 2 long drawers (faces 4.75..47.25 and 48.75..91.25, z 28.75..35.25: 8 angles, 4 straps, 20 planks, 4 slide
  plates, 10 box bodies, 2 drawer straps). Because the builder runs every bay to z 35, the 4 doors (tube/angle tops and sides, 16
  planks, 8 straps), 8 bay stiles (his 23 long, z 4..27) and the centre stack's top drawer are all off too.
- Missing feature, per-stile dividers (Client A 4, decided): his 2 dividers only beside the stack (x 36, x 60), so bays 1+2 and 4+5
  share one shelf each (16ga Shelf Door Bay L 3.25..35.72, R 60.28..92.75). Ours: 4 dividers, 4 floors, 4 shelves.
- Missing feature, holes in the top for a standing hutch (Client A 5): "2 x 3/8 tie-bolt holes front, 2 x 3/8 pin holes back".
- Missing feature, Ebony-stained red oak (Client A 14): every plank and the top are named Ebony Oak.
- House rule, decided, to be logged in KNOWN-DIFFERENCES: straps follow the panels (3/16 off, 12 straps; DECISIONS 2026-12-09);
  R17 gussets 4 a rail at 90 (his 3); R42 floor split and 1/8 under, shelves 1/8 under (Client A 12); shelf ledgers front to back at
  the ends (DECISIONS 2026-12-10) where his run along the front and back; dividers 1 up (R57, Client C 5) where his stand on the floor;
  R59 catch on the steel shelf behind the door (ours) where his catch on 4 stile tabs; backer r3 87-1/2 x 32-1/2 (26 holes) matches
  Brandon's r3 DXF (Client A 2; the 27th hole logged with question 1); the centre stack's 2x1 rail where ours is a 1x1 drawer rail
  (logged with question 1).
- Naming only: stiles, drawer labels, dividers, floors, ledgers, the top (mapped in the script).

### China hutch (54 unmatched)
- Missing feature, standing hutch (Client A 5, decided): 4 leg bottom plates 2x2 x 1/8 (front two tapped 5/16-18), legs 1/8 short
  (46.375, z 0.125..46.5), 2 hex bolts 5/16-18 x 1.75 with heads and washers up through the base top, 2 locating pins 3/8 x 3/4
  welded under the back plates (14 bodies).
- Missing feature, lights (Client A 11, decided, per R63): channel 1/2 x 5/16 and 24 V strip under each shelf front and under the
  top, 84 long (6 bodies); plus a driver, switch and 1/2 grommeted wire holes his file does not draw.
- House rule, decided: glass 3/16 plate at angle OD - 5/8 (R61, Client A 10) where his is 1/4 wire glass at OD - 1/4 (4 glass, 4
  wire bodies); R59 catch on the shelf (4 magnets, 4 tabs); R17 gussets (6); straps (4); R42 floor and shelves 1/8 under (3);
  ledgers front to back (4); backer: ours 83-1/2 x 45 is Brandon's r3, his file is v2.
- Already right: no toe (no_toe), 4 bays of 19, open through, 2 shelves, glass door boxes, top 1 over all round.

### Fireplace tower (54 unmatched)
- Missing feature, stacked case (Client A 7, decided): 1x1 mid rail front and back at z 30..31, the door bay below (stiles z 4..30,
  doors z 3.75..30.25), open above with no front stiles, back stiles split at the mid rail (4 parts). Our doors run to z 93.5, so 16
  door-frame members and 2 mesh sheets are off.
- Missing feature, door pair with no centre member and a 1/8 x 1 flange (Client A 8, decided): ours adds a 1x1 centre tube and
  narrows each door; his doors are 16-3/16 wide meeting 1/8 apart. His catch is one 2-1/2 x 1-1/4 tab under the mid rail for both.
- Missing feature, wood shelves on ledgers (Client A 9, decided): 5 Ebony Oak 3/4 shelves (door bay 35.5 x 17-15/16 on ledgers;
  open bays 36 x 18 on 1x1 front and back rails at z 30, 41.75, 67.75, 80.25). His 8 shelf rails become logged differences.
- Missing feature, cord holes and slots by position (Client A 15, decided): backer "7 x 2in cord holes, 15x5 cable slot behind the
  receiver" (positions are in goldens/laser/client-a-v2/tower).
- House rule, decided: R17 gussets 3 a rail at 36 (his 2); straps (4); R42 floor 1/8 under; backer Brandon's formula (ours 33-1/2
  x 91, his 35-7/8 x 92-3/8).

### Wall display (39 unmatched)
- Missing feature, a wall-hung case that is not a kitchen upper: today "hang" comes only with kitchen "upper", which also moves the
  handles to the door's bottom (R38 kitchens); the display's handles are mid-height. Needs a separate setting.
- Missing feature, R32 end caps under hung posts: 4 caps 2x2 x 1/8, posts 1/8 short (34.375, z 0.125..34.5). Our upper's legs run
  to z 0 with no cap (check Client B's upper too).
- Missing feature, 3/4 plank floor (R42 "3/4 plank only if the client asks"; builder refuses "floor": "plank") and wood shelves on
  ledgers (Client A 9): Floor, Shelf 1, Shelf 2, each 77.5 x 6-15/16, on 6 ledgers.
- House rule, decided: keyhole plates on a 2x2 back top rail (DECISIONS 2026-12-10) where his is a 2x1 rail lagged to studs; back
  stiles on every back frame (2026-12-09) where his has only a centre back stile; glass R61 (4); R59 catch (8); R17 gussets; straps
  (4); backer stops under the hanging rail.

## Missing features, all four, in build order

1. Pinned tests first: client-a-base/hutch/tower/display tests with the naming map above and today's counts (61, 69, 31, 59),
   every mismatch listed and tagged, so each chunk below moves a pinned number.
2. Woods: red oak with an Ebony stain (and the others Dave named: Jacobean-stained oak, white oak, red oak, maple) in stock.ts
   with sourced densities, panel and top pairs, the shop's "Ebony Oak" body names. Touches all four.
3. Wall hung without kitchen: split "hang" from "kitchen"; R32 end caps on hung posts. Display frame.
4. Plank floor and wood shelves on ledgers, sized by R42 (bottom 1/16, middle 5/16 under the depth). Display, tower.
5. Standing hutch: leg plates (front tapped), legs 1/8 short, pins, tie bolts; a base-top setting for the 4 holes at the hutch's leg
   centres (his: hutch 4 narrower and 2 shallower, centred, flush at the back). Hutch +14.
6. Per-stile dividers, with floors and shelves per compartment. Base.
7. Drawer row over the doors: 2x1 rail under the row, 2x1 stile between drawers, bay stiles stop under the rail, dividers up to the
   rail. Base, about +90 with its own parts.
8. Stacked case: mid rail, door bay below, open above, back stiles split. Tower.
9. Pair without a centre member, with the flange (after the catch question). Tower.
10. Cord holes and slots by position on the backer. Tower.
11. Lights per R63. Hutch.
12. A cabinet template (like console.ts) so the four are design files with customer notes and shop sets; then one popup per
    cabinet to log the house-rule differences in KNOWN-DIFFERENCES (as Client C's bar), and the four count as rebuilt.

## Questions only Dave can answer (my pick first)

1. Shelf ledgers on long shelves. R42's own example (Client X, 84 between the legs, ledger 82) reads as ledgers along the length,
   and every Client A shelf has them along the front and back. The 10 Dec pick runs them front to back at the ends only, which
   leaves the hutch's 85-1/2 steel shelf and the display's 77-1/2 wood shelves held only at their ends.
   a) (pick) Along the front and back, 2 under between the legs, as R42 and Client A; ask Brandon to confirm at his markup.
   b) Ends only, as picked on 10 Dec.
   c) Ends, plus front and back once a shelf is longer than a length Brandon sets.
2. The tower pair's catch and the flange. Dave's flange runs the opening less 1/2, 1/4 clear top and bottom, at the meeting edge;
   his two magnets sit either side of that edge in the top 1/2 of the opening (z 29.5 to 30, on the doors' backs), so the
   flange's top 1/4 (to z 29.75, x 20.44 to 21.44) runs into both.
   a) (pick) Keep his shared 2-1/2 x 1-1/4 tab and magnets; the flange stops 3/4 under the opening top, clear of them.
   b) Move both catches to the bottom rail; the flange as specified.
   c) Ask Brandon how the Client A towers were caught.
   Also: which door carries the flange by default? (pick) the left, so the right door opens first; per job.
3. Gussets on a hung case's back rail. Client A 13 says the display's back has none because the wall rail is there; the builder's
   kitchen upper puts R17's count on its 2x2 hanging rail.
   a) (pick) R17 on both rails, one house way with the kitchen upper.
   b) None on the back rail of any hung case.
4. Lights parts (R63 names a 24 V Class 2 driver and a switch, no model, no place).
   a) (pick) Generic bought items for the electrician (driver sized by the strip's watts, switch), placed per job, 1/2 grommeted holes
      where the wire crosses steel.
   b) Name the driver, switch and channel now.
5. Tops for the new woods (R17 pairs each panel wood with a slab and a butcher block).
   a) (pick) Butcher block for the oaks and maple, slab for walnut only, until Brandon names a slab supplier.
   b) Slab and block for every wood.

## What could not be checked

- The shop drawings (PDF) and laser DXFs were not opened; cord hole and slot positions must come from the tower DXF.
- The base drawer-row count is a projection (the base rebuilt at H 29-1/2 to put its opening at 4 to 27), not a build.
- Match counts are for my approximations of his settings (shelf heights, hinge sides); a pinned test should fix them.
- No test suite was run (read only; the full suite was running).
