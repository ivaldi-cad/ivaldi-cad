# Sheet metal, first step: flanges, bends and the flat pattern (WORKLIST F2, F3)

13 Dec 2026. Claude's design, approved as Claude's call under Dave's 13 Dec direction ("harder, faster, stronger, and without my input"; DECISIONS, "Sheet metal is built before Kyle's bend table arrives"). It covers the first tools of WORKLIST F2 (edge flange, bend relief, corner relief) and F3 (the flat pattern, live beside the folded part). Hems, jogs, contour and lofted flanges, rips and unfold-refold come later in F2. Bend lines on the laser DXF are drawn here, but F4 (Kyle reads one and says it is right) waits on F1.

## 1. Why, and what good looks like

Gerarden is a laser and brake shop: a tray, a bracket with a lip, a drawer box, a cover with returns are all one sheet cut flat and bent. Today the program draws only flat plates, so any bent part is drawn in Fusion. Sheet metal is END-RESULT step 5 and the tools are listed in `docs/fusion-parity.md` ("Sheet metal").

Good looks like:
- Pick a straight edge of a plate, choose Flange, say how tall and at what angle, and see the bent part in 3D and its flat pattern beside it, both changing as the height is typed.
- The flat size is right to the shop's bend table: the same numbers a brake operator works from, never a guess.
- Two flanges that meet at a corner get a corner relief; a flange shorter than its edge gets bend reliefs, so the part bends without tearing.
- The laser DXF holds the flat outline, its holes, and the bend lines on their own layer with each bend's angle and direction.
- For Gerarden, until Kyle's bend table is in, a flange is refused in plain words. It is built and tested against the made-up RS4 test shop's table, so the engine is proven before the real numbers arrive.

## 2. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | **The folded part and its flat pattern worked out in core, from the plate and the bend table** (arithmetic on flat pieces and bend zones) | Runs in the browser, live while typing; exact for flanges on straight edges; core already holds outlines, the DXF writer and the checks | **Chosen** |
| B | A full sheet metal solid on the server with OCCT, unfolded by the kernel | replicad has no unfold; writing one on B-rep is large work and slower to answer | Not chosen; the exact solid for interference comes from E1's server path later |
| C | Draw the flat pattern by hand with bend lines, no folded model | Quick, but the 3D is wrong, nothing checks the fit, and the flat size is the person's arithmetic | Not chosen |

## 3. The bend table

The bend row is already defined in the rule set design (`docs/rule-sets.md` section 13, D-12): `{ "material", "t", "inside_r", "deduction" or "k", "tool", "min_flange" }`, one per material and thickness, under the set's `tables.bends`. This step uses it as written and adds two optional fields: `max_length` (the longest bend the brake takes) and `relief` (the width of a bend relief; the thickness when absent, the usual practice). `deduction` is for a 90 degree bend; for any other angle the engine works out the K factor from it (section 4) and says it did.

- **Gerarden's set**: no rows (`status: "waiting"`). A flange on a Gerarden part is refused: `Plate 3 has a flange, and Gerarden's bend table is not in yet (Kyle's inside radius and bend deduction per gauge, WORKLIST F1), so its flat size would be a guess. Nothing is built on a guess.`
- **The RS4 test shop**: rows for 16 ga, 14 ga and 11 ga steel, every number marked "made up for the RS4 test shop", none a Gerarden number.
- **A sheet stock with no row in the active set** is refused the same way, naming the stock.

## 4. The arithmetic (standard, written once in core)

For a bend of angle A (degrees from flat; 90 is square), inside radius R and thickness T from the row:
- bend allowance BA = A x pi / 180 x (R + K x T);
- outside setback OSSB = (R + T) x tan(A / 2);
- bend deduction BD = 2 x OSSB - BA;
- from a row's 90 degree `deduction`: BA90 = 2 x (R + T) - deduction, and K = (BA90 / (pi / 2) - R) / T. A K outside 0 to 0.5 is refused: the row is wrong, and the refusal says so and names the row.

**Sizes are outside sizes.** A plate's outline is the outside of the part, and a flange's height is measured to its outside face from the outside face of the plate (outer mould line), because that is how a tray is ordered ("12 x 6, 2 in sides"). So a flange of height H on an edge takes OSSB off the plate's flat at that edge and adds BA plus (H - OSSB) beyond it: the flat grows by H - BD. A 90 degree flange's height must be at least the row's `min_flange` (refused by name otherwise), and its bend no longer than `max_length` when the row gives one.

## 5. The flange in the design file

A new kind in the design file's `drawn` list, checked by `checkDrawn` (unknown keys refused by name), in the timeline after the plate it bends:

```json
{ "kind": "flange", "name": "Front lip", "plate": "Tray", "edge": "bottom", "height": 2, "angle": 90, "way": "up" }
{ "kind": "flange", "name": "Side", "plate": "Cover", "edge": "l3", "height": 1.5, "angle": 90, "way": "down", "from": 1, "to": 1 }
```

- `plate`: a plate earlier in the list, of sheet stock with a bend row. `edge`: a form plate's `bottom`, `right`, `top` or `left`, or a sketch plate's line id (D2); arcs are refused ("a flange goes on a straight edge").
- `height` > 0 (outside, section 4); `angle` from 1 to 135 in this step (a hem, 180, comes later); `way`: "up" bends toward the side the plate's thickness grows to (`planeFrame`), "down" the other way. All three are size boxes for D5's named sizes.
- `from` and `to` (optional, default 0): how far the flange stops short of each end of the edge, for a partial flange. Either above 0 gets bend reliefs (section 6).
- A flange's edge may hold one flange only; a second on the same edge is refused naming the first. A flange on a flange comes later (contour flange).

## 6. Reliefs and corners

- **Bend relief**: where a flange stops short of its edge's end, the flat gets a straight slot at that end of the bend, `relief` wide, reaching R + T plus one relief width past the bend line, so the bend does not tear the plate.
- **Corner relief**: where flanges on two edges meet at a corner, each flange stops at the other's inside face less a gap of one thickness, and the flat gets a round relief at the corner of diameter 2 x (R + T), centred where the two bend zones cross. That is the "open corner, round relief" of Fusion's defaults. The other corner kinds (square, tear, closed, mitred) come later, each with its test.
- Reliefs are drawn in the flat only; the folded part shows the gap.

## 7. The part, the screen and the outputs

- **The part**: the plate stays one part. Core builds it as its pieces (the base, each bend zone as a bent strip, each flange) for the 3D view and the overlap checks, and its flat pattern as one outline with holes and bend lines. The cut list lists it once, as today's plates are listed, with its flat size and "bent" beside it; weight is from the flat area.
- **On screen**: Flange is a tool on the Design tab (a Sheet group, with H0's icon). Pick an edge of a plate in the 3D view or in the plate's sketch, type the height, angle and way, see the fold live. A "Flat" button beside the part shows its flat pattern in a panel with the bend lines dashed and each bend's angle and up or down written on it.
- **Laser DXF**: the flat outline and holes on the cut layer as today; bend lines on their own layer, BEND, each with a text "UP 90" or "DOWN 90" beside it. The nesting CSV lists the flat size. F4's check by Kyle waits on F1.
- **Drawings**: the part's sheet shows the folded views as today and a flat pattern view with the bend lines and the flat size.
- **Checks**: the laser sheet fit uses the flat size; the brake length check uses `max_length`; the usual checks (base at Z = 0, nothing floating, no overlap) run on the folded pieces.

## 8. Tests (each written before its code)

1. The arithmetic: BA, OSSB and BD for 90, 45 and 135 degrees against hand-worked values; K from a 90 degree deduction; a K outside 0 to 0.5 refused naming the row.
2. A flat for a 12 x 6 tray with four 2 in sides under the test shop's 16 ga row: each side's flat length is H - BD past the plate, worked out by hand in the test; the corner reliefs sit where the bend zones cross.
3. A partial flange gets two bend reliefs of the row's width and depth; a full one gets none.
4. Refusals in plain words: a Gerarden flange (no bend table, naming F1 and Kyle); a stock with no row; a height under `min_flange`; a bend over `max_length`; an arc edge; a second flange on an edge; an angle of 0 or over 135.
5. The DXF: the bend lines are on the BEND layer with their texts; the cut outline is closed and its area matches the flat.
6. Under the test shop set the folded part's box and weight match the hand figures; the same design under Gerarden's set is refused, so no Gerarden output can come from made-up numbers.
7. The app (browser, one at a time, the server started with the test shop set by a test-only start option): pick an edge, type a height, the fold and the flat change; the bend line shows UP or DOWN.

## 9. How it gets built (plans, in order)

1. **Core**: the bend row in the rule set loader and the test shop's rows; the arithmetic; the `flange` kind; reliefs and corners; the folded pieces and the flat pattern; cut list, weight and checks.
2. **Shop outputs**: the DXF BEND layer, the nesting CSV flat size, the drawings' flat view.
3. **App**: the Flange tool, edge pick, live fold, the Flat panel.

Plan 1 goes in the core slot after extrude (E1): Gerarden is a laser and brake shop, so sheet metal is worth more to it than revolve, loft or sweep (E2, E3), which follow it. Plans 2 and 3 follow in their slots.

## 10. Calls made here (for DECISIONS)

- The fold and the flat pattern are worked out in core from the plate and the bend table, not unfolded by a kernel.
- Sizes are outside sizes: the plate outline and a flange's height measure to the outside faces.
- A row may give a 90 degree deduction or a K factor; the other is worked out and said.
- Bend relief width defaults to the thickness; the corner default is open with a round relief; other corner kinds later.
- Gerarden flanges are refused until Kyle's table is in; the engine is proven on the test shop's made-up rows.
- Sheet metal comes before revolve, loft and sweep in the core slot.
