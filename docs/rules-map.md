# Rules map (RS1)

13 Dec 2026. Every number, list, word and check in Ivaldi CAD that is Gerarden's own, where it lives in the code, and which house rule it comes from. Each line was checked by hand against the code on `main-075xgj` at commit 070426e (the research pass before it had file and line slips; they are corrected here and listed at the end). It feeds RS2, the rule set design in `docs/rule-sets.md`. Revised the same day after a review (findings D-1 to D-26, `docs/rule-sets.md` section 14): each finding was checked against the code, and the additions are marked with the finding they answer.

## For Dave

**What came out**

- **141 of Gerarden's numbers already sit in one table** (the shop table, `packages/core/src/constants.ts`), each with a source and a date. 105 name a house rule code; 17 name a document or a job instead ("drawn", "bars: enclosure", "Client C v7 job note"); 19 name none (the 14, 11 and 7 ga wall thicknesses, the laser sheet, five wood weights, Brandon's seven bed plate sizes, the bed slat gap and the back frame recess).
- **37 rule codes are checked on every build**, by 51 checks: R3 to R83, the case-goods rules CG 1, CG 3 and the wall panel, the leg-table span LT 2, and HANDOFF 4.3 (nothing overlaps, nothing floats, mesh diamonds tall). One code often covers several checks (R32 is both "legs to the floor" and "the toe"), so the program names each check by its own id (section 5.0).
- **About 100 more numbers, lists and words are written straight into the program**, outside the table: the stock list, the laser and saw files, the templates and the checks (several lines of this map cover many places in the code).
- **Which stock each part is made of is written in the templates**: floors 16 ga, gussets 11 ga, frames 1x1x1/8 angle, stiles 2x1 tube, about 185 places (96 in case goods alone). Section 5.13 lists them by part.
- **Numbers are also written out in help and refusal text**: "24 ft stick" in 21 places, "30" in the door refusal, "1/16" in the laser refusals (section 5.12).
- **About 40 of the table's numbers are written again somewhere else**: 14 typed as a number or inside a stock id (the table says a panel is 5/8 under its angle frame, and the check that tests it types 0.625 again), the rest spelled out in a rule's name, message, refusal or help ("Top overhang 1 each side"). Change the table and those would not follow.
- **Some numbers have never been given to us.** They are marked *waiting*: Kyle's laser limits (thinnest web and smallest hole for each gauge, hole to edge, sharpest point), the ProNest material name, the bend table for sheet metal, the press brake's length, the thickest plate the laser cuts, the sheet sizes the shop buys, and the caster height.
- **Hole clearance at bends (3.1g) is waiting on the shop.** There is no shop rule yet for how close a hole can be to a bend. The current minimum only keeps the cut outside the bend and its relief with the laser's 1/16 in web. The question is with the shop.
- **One conflict for Kyle.** The saw list plans 1x1 tube and 1x1x1/8 angle on 24 ft sticks; the supplier invoices on the pricing side list them as 20 ft sticks. If 20 ft is right, the saw list's stick count for those two is wrong today (section 2, F-10). Nothing changes until he says.

**At a glance**

| Area | In the shop table | Written into the code | Waiting on |
|---|---|---|---|
| Stock and weights | 19 | the stock list: tube sizes, straps, plates, channel, woods, bought parts and who orders them | Brandon: slab supplier |
| Saw | 3 | stick plan, saw list wording, 20 ft channel | Kyle: 20 or 24 ft for 1x1 tube and angle |
| Laser and plates | 9 | thinnest web, sharpest point, exporter, file names, the shop's plate outlines | Kyle: limits per gauge, ProNest material, thickest plate |
| Sheet metal | 1 | flat length of a rolled wrap | Kyle: bend table (WORKLIST F1), brake length |
| House construction | 109 | rule names, check messages, template sizes, member stock, refusals | Dave: door swing past 90 |
| Drawings and customer words | none | the word filter, finish words, "Gerarden Fabrication" (the drawing frame and layout are product look, not the shop's) | none |
| Render | none | framing boxes, lit and staged colours, Fusion appearance names | Dave: R79 framing margins |
| Units and tolerances | none | all of it (most is ordinary CAD, not Gerarden) | none |
| People, files, prices | none | who orders what, file names, Drive and precedents folders (computer settings); prices stay server-only | none |

**What it means.** Before another shop can load its own rules (RS2 to RS4), the written-in ones move into Gerarden's rule set a few at a time, with every golden green after each step. The plan is `docs/rule-sets.md`. **Nothing to decide in this file**; the questions are at the end of `docs/rule-sets.md` (the stick conflict is question 3 there).

---

## For developers

### Key

- **Id**: `C-KEY` an entry of the shop table `C`; `IN-...` a number written in the code; `T-...` a list or table in the code; `CK-...` a check; `X-...` something the house wants that is not in the code yet.
- **Whose**: **G** Gerarden's own (another shop would set it differently: a house rule, a machine, a person, a word). **S** supplier or material fact (true for anyone buying the same stock; still belongs in a shop's set, since a shop picks what it stocks). **CAD** ordinary CAD that stays in the engine, including for now the drawing frame and layout (product look; only words that name the shop move, D-21). **Template** how a piece is built (which members, how they join): Gerarden's templates, code, not a set (D-2).
- **Today**: **C** in the shop table; **C + typed** in the table and also typed again elsewhere (where is named); **typed** written in the code only; **text** a number inside a name or message; **derived** worked out from table entries; **waiting** the house has not given it.
- File paths are from the repo root; `constants.ts` is `packages/core/src/constants.ts`, `checks.ts` is `packages/geom/src/checks.ts`, `case-goods.ts` is `packages/core/src/templates/case-goods.ts`.
- Dates are the table's dates (YYYY-MM-DD). "No rule" means the table's `rule` field is empty.

---

### 1. Stock and weights

**In the shop table**

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-STEEL_DENSITY | Steel weight | 0.2836 lb/in3 | constants.ts:18 | Std 13; gfd-quote-gate, HANDOFF 4.1; 2026-12-07 | S | C |
| C-WALL_16GA | 16 ga wall | 0.0598 | constants.ts:19 | R1, R2; R50, HANDOFF 4.1; 2026-12-07 | S | C |
| C-WALL_14GA | 14 ga wall | 0.0747 | constants.ts:20 | no rule; Gorilla Tables plan; 2026-11-05 | S | C |
| C-WALL_11GA | 11 ga wall | 0.1196 | constants.ts:21 | no rule; Gorilla Tables plan; 2026-11-05 | S | C |
| C-WALL_7GA | 7 ga wall | 0.1793 | constants.ts:22 | no rule; Brandon's bed plates file; 2026-11-18 | S | C |
| C-ANGLE_T | Angle wall | 0.125 | constants.ts:23 | R50; 2026-11-04 | S | C |
| C-STRAP_W | Strap width | 1.5 | constants.ts:46 | R36; 2026-11-09 | G | C + typed (stock.ts:78) |
| C-PANEL_T | Wood panel thickness | 0.75 | constants.ts:47 | R36; 2026-11-05 | G | C + typed (stock.ts:99) |
| C-BOARD_W | Panel board width | 5 | constants.ts:48 | R48a; 2026-11-08 | G | C + typed (stock.ts:99, checks.ts:241) |
| C-PINE_DENSITY | Pine weight (estimate: species not recorded) | 0.0142 lb/in3 | constants.ts:31 | no rule; USDA Wood Handbook; 2026-12-08 | S | C |
| C-WALNUT_DENSITY | Black walnut weight (estimate) | 0.0223 lb/in3 | constants.ts:35 | no rule; USDA Wood Handbook, Dave; 2026-12-11 | S | C |
| C-RED_OAK_DENSITY | Red oak weight (estimate) | 0.0255 lb/in3 | constants.ts:39 | no rule; USDA Wood Handbook; 2026-12-10 | S | C |
| C-WHITE_OAK_DENSITY | White oak weight (estimate) | 0.0275 lb/in3 | constants.ts:41 | no rule; USDA Wood Handbook; 2026-12-10 | S | C |
| C-MAPLE_DENSITY | Maple weight (estimate) | 0.0255 lb/in3 | constants.ts:42 | no rule; USDA Wood Handbook; 2026-12-10 | S | C |
| C-MESH_T | Mesh modelled as a sheet | 0.125 | constants.ts:114 | R49b; 2026-11-08 | G | C |
| C-MESH_LB_SQFT | #9 mesh weight | 0.86 lb/sq ft | constants.ts:122 | R57; trade catalogue, Dave "Use what we have"; 2026-12-08 | S | C |
| C-GLASS_T | Glass | 0.1875 | constants.ts:115 | R61; 2026-12-08 | G | C |
| C-MIRROR_T | Mirror (one job's choice, kept) | 0.25 | constants.ts:116 | R61; Client E vanity, KNOWN-DIFFERENCES; 2026-12-08 | G | C |
| C-BUTCHER_STAVE_W | Butcher block stave width | 1.5 | constants.ts:70 | R79a; 2026-11-25 | S | C |

**Written into the code**

| Id | What | Value | Where | Rule, source | Whose | Today |
|---|---|---|---|---|---|---|
| T-GAUGE_T | Gauge to wall thickness | from the table | packages/core/src/stock.ts:6-12 | | S | derived |
| T-TUBE_SIZES | Tube sizes stocked | 2x2, 2x1, 1x1, 1.5x1.5, 1.5x1, 3x3, 2.5x2.5, 3x1, each in 16, 14, 11, 7 ga | stock.ts:73-75 | HANDOFF 4.1; no date | G | typed |
| IN-STOCK-ANGLES | Angles stocked | 1x1x1/8, 1.5x1.5x1/8 | stock.ts:76-77 | R50 (wall from C-ANGLE_T); sizes undated | G | typed |
| IN-STOCK-STRAPS | Straps stocked | 1/8 x 1-1/2, 1/8 x 1, 1/8 x 1/2 (thickness 0.125 typed) | stock.ts:78, 79, 83 | R36 for 1-1/2; the others unsourced | G | typed (1-1/2 repeats C-STRAP_W) |
| IN-STOCK-CHANNEL | Channel and its stick | 2x1x1/8, bought on 240 sticks, 1.590 lb/ft | stock.ts:80-82 | DECISIONS 2026-12-09; supplier named in the server-side notes; no date, not in the table | S | typed |
| IN-STOCK-SLIDE_PLATE | Slide plate stock | 1/8 x 1-5/8 | stock.ts:84-85 | R16 | G | typed (repeats C-SLIDE_PLATE_T, _H) |
| IN-STOCK-SHEETS | Sheet gauges | 16, 14, 11, 7 ga | stock.ts:86 | | S | derived |
| IN-STOCK-MESH | #9 expanded mesh, hand cut | from the table | stock.ts:87-88 | R49b, R72 | G | derived |
| IN-STOCK-PLATES | Plates stocked | 1/8, 1/4, 3/16 | stock.ts:89-96 | R32 end caps; conference models read 2026-12-09; 3/16 against the part sheet's 1/4 is an open question for Dave (stock.ts:94-95) | G | typed |
| IN-STOCK-PINE | Pine furring strip | 3 x 1 | stock.ts:97 | bed slats | G | typed |
| IN-STOCK-WALNUT | Walnut panel boards | 5 wide, 3/4 thick | stock.ts:98-99 | R36, R48a | G | typed (repeats C-BOARD_W, C-PANEL_T) |
| IN-STOCK-SLAB | Walnut slab top | 1-1/2 | stock.ts:100-102 | DECISIONS 2026-12-08 | G | derived (C-TOP_T) |
| T-WOODS | Other woods offered | Ebony oak, Jacobean oak (stains on red oak), white oak, red oak, maple | stock.ts:46-54 | DECISIONS 2026-12-10, 2026-12-11 | G | typed |
| T-THICK_TOPS | Butcher block thicknesses beyond 1-1/2 | 2, 3 | stock.ts:70 | R17 | G | typed |
| T-TOPS_FOR_PANEL | Which top goes with which panel wood | | stock.ts:167-179 | DECISIONS 2026-12-11 | G | typed |
| IN-STOCK-SLAB_REFUSAL | Slab tops in walnut only | until Brandon names a slab supplier | stock.ts:184 | DECISIONS 2026-12-11 | G | typed (waiting on Brandon) |
| T-BOUGHT | Bought parts and who orders each: Blum Tandem slides 12/15/18/21, 80 mm weld-on hinge, magnet bolt, stainless handle, WEIBIDA 3 in caster, GRK and #10 screws, bolts, pins, leg plugs, glass, mirror, drawer box, LED run, driver, switch, grommet, the client's sink | | stock.ts:115-158 | R80; DECISIONS 2026-12-07 Q1 | G | typed |
| T-ORDERER | Who orders | "Kyle or Tone", "Brandon", "Client", "Electrician", as a TypeScript type union holding staff names (D-20), and written again as `orderedBy` literals in the templates: bed-picket.ts:143, 262; bed-platform.ts:150, 217, 327; case-goods.ts:278, 1247, 2121; table-conference.ts:151, 331; table-leg.ts:225, 266, 323; wall-panel.ts:89, 129; drawn.ts:306, 772 | stock.ts:19 | DECISIONS 2026-12-07, 2026-12-11 | G | typed; becomes role keys (`steel`, `bought`) |
| X-STOCK-MATERIAL | A stock's material | steel stock has none: one STEEL_DENSITY serves every steel stock, and "Mild steel HRPO" is written in laser.ts:17; wood has its species (D-12) | stock.ts:21-38 | | S | not in the code |
| X-SHEET-BOUGHT | The sheet sizes the shop buys | only the laser bed is modelled (C-LASER_SHEET_*) (D-12) | not in the code | | G | **waiting on Kyle** |

### 2. Saw

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-SAW_KERF | Saw kerf | 0.125 | constants.ts:24 | R16; HANDOFF 4.1; 2026-12-07 | G | C (read by lists.ts:24) |
| C-STICK_LENGTH | Steel stick | 288 (24 ft) | constants.ts:25 | R16; HANDOFF 4.1; 2026-12-07 | G | C |
| C-STRAP_BLANK | Strap blank | 58 | constants.ts:26 | R36; strap DXF; 2026-11-05 | G | C |
| IN-STOCK-CHANNEL | Channel stick | 240 (20 ft) | stock.ts:82 | see section 1 | S | typed |
| IN-STOCK-STICKLENGTH | Which stick each stock is cut from | straps on the blank, channel on its own, the rest on 24 ft | stock.ts:250-255 | R16, R36 | G | derived; **conflict (F-10)**: the supplier invoices cited as sources in packages/pricing/rates.json (keys "steel tube 1x1 16ga", "steel angle 1x1x1/8") list those two as 20 ft sticks, while the plan cuts them from 24 ft (HANDOFF 4.1). For Dave or Kyle; no value changes until the house answers |
| IN-CUT-PLAN | Stick plan | first fit, longest first (as the shop's saw_cutlist.py) | packages/core/src/cutlist.ts:58 | R16 | G | typed |
| T-CUT_ORDER | Order of members on the saw list | | cutlist.ts:28, 31 | | G | typed |
| IN-CUT-DRAWER_BOX | Drawer box sizes to two decimals | | cutlist.ts:132 | R53 | G | typed |
| IN-SAW-TEXT | Saw list heading | "24' sticks unless noted, 1/8" kerf, longest cuts first" | packages/shop/src/sawhtml.ts:64, packages/shop/src/sawpdf.ts:173 | restates C-STICK_LENGTH and C-SAW_KERF | G | text (section 5.12) |
| IN-CK-R16-TEXT | R16 expected text | "(24 ft)", "channel within its 20 ft stick" | checks.ts:157 | restates C-STICK_LENGTH and the channel stick | G | text |
| IN-CG-STICK | Case length limit | legs cut whole from a 24 ft stick; side rails the depth less 6 | case-goods.ts:223-226, 1077 | R16 | G | text and typed |
| IN-DRAWN-ENDS | Member end cuts offered | square, or 45 with its long point on a face | packages/core/src/drawn.ts:646-651 | WORKLIST C2 | CAD for now (a shop's saw angles could become a rule) | typed |

### 3. Laser and plates

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-LASER_SHEET_W | Largest sheet, width | 60 | constants.ts:28 | no rule; DECISIONS 2026-12-12 (Mitsubishi ML3015, 5 x 10 ft bed); 2026-12-12 | G | C |
| C-LASER_SHEET_L | Largest sheet, length | 120 | constants.ts:29 | as above | G | C |
| IN-DRAWN-SHEETFIT | Drawn sheet part must fit the laser sheet (hand cut mesh and wood exempt) | | drawn.ts:170-172 | | G | derived; **a refusal when the design loads, not a check** (D-7); **template sheet parts are not checked** (finding F-6) |
| IN-DXF-MIN_WEB | Thinnest web the laser leaves | 0.0625, one value for every gauge | packages/shop/src/dxf.ts:457 (source in the comment at 344-345: Gorilla Tables, until Kyle gives his per gauge, HANDOFF 4.5d) | no date | G | typed, **waiting on Kyle** |
| IN-DXF-SHARPEST_POINT | Sharpest point the laser cuts | 20 degrees | dxf.ts:289 (doc 283-288); also sets FACING (dxf.ts:294), which decides what counts as a web, so it is an argument to the web measure, not only a limit (D-7) | Claude's call 2026-12-12, for Kyle and Dave to set; in the code since 2026-12-12 | G | typed, **waiting on Kyle** |
| IN-DXF-REFUSAL_TEXT | The web and point refusals write the limit out | "leave at least 1/16\" of steel there", "a 1/16\" radius is enough" | dxf.ts:418, 449 | restates IN-DXF-MIN_WEB | G | text |
| IN-LASER-WEB_REFUSAL | A part thinner than the web is refused | | packages/shop/src/laser.ts:58 | | CAD (the limit is G) | derived; **a refusal only when laser files are written, never run by `ivaldi check`** (D-7) |
| IN-DXF-DIALECT | DXF form ProNest takes | R12 (AC1009), $INSUNITS 1, layer 0, lines and arcs only, no polylines (ProNest alarms P00036, P00153) | dxf.ts:1-9 | | CAD exporter; the shop's choice of exporter (`pronest-r12`) is G (D-22) | typed |
| IN-DXF-TINY | Smallest segment written | 1e-6 | dxf.ts:32 | | CAD | typed |
| IN-LASER-PRONEST_MATERIAL | ProNest material name | "Mild steel HRPO" | laser.ts:17 | not confirmed by Kyle | G | typed, **waiting on Kyle** |
| IN-LASER-FILENAME | Laser file name | `<part> <size> - <gauge> - QTY n.dxf`, size to 1/32 | laser.ts:30, 71 | the shop's files | G | typed |
| IN-LASER-CSV | ProNest import columns | Part Name, File, Quantity, Material, Thickness (in), Thickness (mm), Customer, Order, Etch Layer, Width (in), Length (in) | laser.ts:80 | | CAD exporter (part of `pronest-r12`); the choice is G (D-22) | typed |
| C-BED_PLATE_SIDE_W | Bed side plate width | 2 | constants.ts:50 | no rule; Brandon's standard bed plates (Nov 17); 2026-11-18 | G | C |
| C-BED_PLATE_SIDE_H | Bed side plate height | 4.5 | constants.ts:51 | as above | G | C |
| C-BED_PLATE_SPINE_W | Bed spine plate width | 4.5 | constants.ts:52 | as above | G | C |
| C-BED_PLATE_SPINE_H | Bed spine plate height | 1 | constants.ts:53 | as above | G | C |
| C-BED_PLATE_CORNER_R | Bed plate corner radius | 0.25 | constants.ts:54 | as above | G | C |
| C-BED_PLATE_HOLE_D | Bed plate holes | 0.3125 | constants.ts:55 | as above | G | C |
| C-BED_PLATE_NOTCH_R | Bed plate relief notch radius | 0.0625 | constants.ts:56 | as above | G | C |
| T-GUSSET_OUTLINE | The shop's top gusset | 11 ga, 4 x 1 trapezoid, R0.10 and R0.50 corners, scallop, 1/4 x 5/8 slot; file size "3.72 x 1" | packages/core/src/outlines.ts:93-150 | R17 | G | typed |
| IN-PLATES_PER_SHEET | Plates per drawing sheet | 3 | packages/drawings/src/plates.ts:13 | | CAD (drawing layout, D-21) | typed |
| X-LASER-CUTTABILITY | Smallest hole, hole to edge, no segment shorter than the kerf, inside radius, each per gauge | | not in the code (checks.ts:7-8 says so) | HANDOFF 4.3 | G | **waiting on Kyle** |
| X-LASER-THICKEST | Thickest plate the laser cuts, per material | | not in the code | (D-12) | G | **waiting on Kyle** |

### 4. Sheet metal

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-SHEET_OFF_FLOOR | Sheet parts start off the floor | 0.5 | constants.ts:30 | R67; Dave; 2026-11-23 | G | C + text (checks.ts:167-172 name "Sheet parts 1/2 off the floor") |
| T-GAUGE_T | Gauge thickness | see section 1 | stock.ts:6-12 | | S | derived |
| IN-BAND-FLAT | Flat length of a rolled or bent wrap | the band's mid line (area over thickness: half the thickness in, no bend allowance) | packages/core/src/band.ts:1-5; part.ts:100-104 | DECISIONS 2026-12-09 (conference side wraps) | G once the bend table exists | typed |
| IN-CONF-PLATES | Conference plate thicknesses | 1/4 faces, feet and tops; 1/8 wraps; 3/16 bracket | packages/core/src/templates/table-conference.ts:78-79 | conference models | G | typed (repeats the stock list) |
| X-BEND-TABLE | Inside radius and bend allowance per material and thickness | row shape defined in `docs/rule-sets.md` section 13: material, thickness, inside radius, deduction or K, tool, minimum flange | not in the code | WORKLIST F1 | G | **waiting on Kyle** |
| X-BRAKE | Press brake length (the longest bend) | | not in the code | (D-12) | G | **waiting on Kyle** |
| X-SHEET-FEATURES | Minimum flange, relief, hem, jog, corner treatment | | not in the code | WORKLIST F2 (blocked by F1) | G | waiting |

### 5. House construction rules and checks

#### 5.0 Engine checks and the shop's codes (D-1)

Each check the engine runs, with the id a set will name it by (proposed here; RS3 step 2 fixes them) and the code Gerarden's set gives it today. A code may cover several checks; a check id is unique. **Always** marks the checks every set runs (`docs/rule-sets.md` section 5). Lines are in checks.ts; a second line range is where the name is also written for the N/A case.

| Check id | Code | Name today | Where | Always |
|---|---|---|---|---|
| base.z0 | R83 | Z up, base at Z = 0 | 56, 78 | yes |
| legs.floor | R32 | Legs to the floor | 88-100 | |
| parts.named | R50 | Every part named with its size and length | 127 | |
| parts.finish | R82 | Every part has a material and finish | 133 | yes |
| stock.length | R16 | No part longer than its stock | 156 | yes |
| cutlist.sixteenths | R64 | Cut list lengths to 1/16 (rounding from the model) | 160 | |
| sheet.off_floor | R67 | Sheet parts 1/2 off the floor | 167-172 | |
| panel.grain | R48 | Grain on every wood panel | 190-194 | |
| panel.fit | R43 | Panel = angle OD - 5/8; straps = OD - 3/8, two per panel (R36); "Panel = angle OD - 5/8" when N/A | 214, 253 | |
| panel.straps_flush | R36 | Straps flush with the panel's top and bottom edges | 231-233, 254 | |
| panel.boards | R48a | Panel boards: full 5" boards centred, equal fillers | 249-255 | |
| parts.overlap | 4.3 | No two parts overlap | 261 | yes |
| parts.float | 4.3 | Nothing floats | 271 | yes |
| wall.angle_frame | R34 | Wall panel: one angle frame fills the opening, its flange 1 behind the face (R34) | 421, 424-431 | |
| wall.keyholes | CG wall | Wall panel: Keyhole plates on studs 16 o.c. on the top tube, a pad under each | 422, 437-449 | |
| carcass.face_recess | R6 | Face frame recessed 1 behind the legs | 484-489 | |
| carcass.back_recess | CG 1 | Back frame recessed 1 in from the back legs | 493-501 | |
| carcass.toe | R32 | Toe 2: bottom face-frame rail 2 off the floor | 512-516 | |
| top.overhang | R31 | Top overhang 1 each side | 524-534 | |
| top.gussets | R17 | Top gussets | 556-607 | |
| legtable.overhang | R31 | Top overhang 1 each side (the same name as the case's) | 631, 643 | |
| legtable.span | LT 2 | Open spans along the frame 60 or under | 631, 655 | |
| legtable.gussets | R17 | Top gussets (the same name as the case's) | 631, 661-690 | |
| legtable.shelf_fit | R42 | Lower shelf fits between the legs, never notched | 705-730 | |
| legtable.ledgers | R42 | Lower shelf ledgers | 705, 746 | |
| interior.floor | R42 | Floor and dividers fit the case | 310, 315, 773-830 | |
| interior.shelves | R42 | Shelves fit the case | 316, 840-913 | |
| interior.ledgers | R42 | Shelf ledgers | 317, 840-952 | |
| wallunit.ledgers | R42 | Wall unit shelf ledgers | 879 | |
| back.backer | R57 | Backer laps 3/4 | 312, 318, 958-1006 | |
| travel.clear | R68 | Doors and drawers clear their travel | 322, 1057-1097 | |
| drawer.overlap | R9 | Drawer faces overlap their opening 1/4 on every side | 302, 1190 | |
| drawer.slide_plates | R16 | Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails | 302, 1211 | |
| drawer.boxes | R53 | Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass | 303, 1242 | |
| drawer.graduated | R37 | Drawer faces graduated, the top 6-1/2 to 7-1/2 | 303, 1265 | |
| drawer.handles | R38 | Drawer handles centred on the face at mid-height, horizontal | 304, 1291-1292 | |
| drawer.strap | CG 3 | A 1-1/2 strap under every drawer box | 304, 1305 | |
| door.full_overlay | R8 | Doors flush with the legs (full overlay) | 292, 1389, 1394-1399 | |
| door.overlap | R9 | Doors overlap their opening 1/4 on every side | 292, 1389, 1458 | |
| door.reveal | R10 | Reveal 1-3/4 from the leg to the door edge | 293, 1462 | |
| door.max_width | R58 | No single door wider than 30 | 293, 1390, 1467 | |
| door.hinges | R52 | Hinges: 2 a door (3 over 60), 2-1/2 from the ends | 293, 1390, 1479 | |
| door.hinge_stile | R3 | Hinges only on a 2x1 stile | 294, 1493 | |
| door.catch | R59 | A catch on every door | 294, 1519 | |
| door.mesh_no_handle | R13 | No handle on a mesh door | 294, 1391, 1558 | |
| door.handle | R38 | Handle on the latch tube at mid-height, vertical | 295, 1391, 1549 | |
| side.angle_frame | R34 | Side panels: one angle frame, 1 in from the legs | 296, 1590 | |
| mesh.where | R12 | No mesh on drawer faces or shelves | 296, 1599 | |
| mesh.diamonds | 4.3 | Mesh diamonds tall | 296, 1602 | |
| casters.locking | R56 | Casters: locking on all four, on 1/4 mount plates | 369 | |
| lights.runs | R63 | Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet | 406 | |

51 checks under 37 codes. Codes on more than one check: R32 (2), R16 (2), R31 (2), R17 (2), R34 (2), R9 (2), R38 (2), R42 (6), 4.3 (3). `SCRATCH_NA` (checks.ts:62-63) keys "R31 Top overhang 1 each side" and "R17 Top gussets", which are also the leg table's code and name; it is keyed by check id from RS3 step 2.

#### 5.1 Carcass, legs, top, gussets

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-LEG | Legs and skeleton tube | 2 (2x2, 16 ga) | constants.ts:59 | R1; 2026-11-04 | G | C + typed (case-goods.ts:298-307, 434 and many more write 2 for a leg) |
| C-TOP_T | Top thickness | 1.5 | constants.ts:60 | R17; 2026-11-04 | G | C |
| C-TOP_EDGE_EASE | Top edge eased | 0.125 | constants.ts:61 | R17; DECISIONS 2026-12-08; 2026-12-08 | G | C |
| C-TOP_OVERHANG | Top past the legs, every side | 1 | constants.ts:62 | R31; 2026-11-04 | G | C + text (check name, checks.ts:524) |
| C-TOE | Bottom face-frame rail off the floor | 2 | constants.ts:63 | R32; 2026-11-04 | G | C + text (checks.ts:512) |
| C-FACE_RECESS | Face frame behind the legs | 1 | constants.ts:64 | R6; 2026-11-04 | G | C + text (checks.ts:484) |
| C-BACK_RECESS | Back frame in from the back legs | 1 | constants.ts:65 | **no rule in the table**; the check calls it CG 1; case-goods-common section 1, DECISIONS 2026-12-08; 2026-12-08 | G | C + text (checks.ts:493) |
| C-GUSSET_PER_RAIL | Gussets on a long rail up to the base width | 3 | constants.ts:66 | R17; DECISIONS 2026-12-08; 2026-12-08 | G | C + text (checks.ts:609, case-goods.ts:254) |
| C-GUSSET_BASE_W | Rail length for the base count | 60 | constants.ts:67 | R17; 2026-12-08 | G | C + text |
| C-GUSSET_STEP_W | One more gusset per this much rail | 16 | constants.ts:68 | R17; 2026-12-08 | G | C + text |
| C-GUSSET_SCREWS | GRK screws per gusset | 2 | constants.ts:69 | R17; Brandon; 2026-11-18 | G | C |
| C-STILE_W | End and bay stiles | 2 (2x1, the 2 forward) | constants.ts:72 | R33; 2026-11-04 | G | C + typed (checks.ts:1490 "tube 2x1") |
| C-SIDE_RECESS | Side angle frame in from the legs | 1 | constants.ts:85 | R34; 2026-11-07 | G | C + text (checks.ts:1590) |
| C-SIDE_MID_RAIL | Tall dresser side mid rail | 2 | constants.ts:86 | dressers-and-nightstands.md; Dave pick 5, provisional; 2026-12-09 | G | C |
| C-HANG_RAIL | Kitchen upper back top rail | 2 | constants.ts:108 | "hanging"; Dave; 2026-12-10 | G | C |
| C-WALL_SIDE_RAIL_UP | Wall unit bottom side rails off the floor | 2 | constants.ts:118 | "drawn"; Client E vanity wall v2; 2026-12-08 | G | C |
| C-CROWN_H | Wall unit crown fascia | 3 | constants.ts:119 | "drawn"; 2026-12-09 | G | C |
| C-CROWN_FASCIA_IN | Fascia in from the top's ends | 0.25 | constants.ts:120 | "drawn"; 2026-12-09 | G | C |
| C-CROWN_CAP_OVER | Cap past the fascias | 0.75 | constants.ts:121 | "drawn"; 2026-12-09 | G | C |
| IN-CG-FRAME | Frame arithmetic | bottom rail at toe + 2, top rail at height - 1, back top at height - 1 or the hang rail | case-goods.ts:130-139 | R32, R6, CG 1 | G | typed |
| IN-CG-REFUSALS | Smallest case | at least 7-1/2 tall, 11 wide, 8 deep | case-goods.ts:219, 221, 222 | | G | typed |
| IN-CG-GUSSETS | Gusset spacing on a rail | equal pitch, half a pitch from the ends | case-goods.ts:232-254 | R17 | G | typed |
| IN-CG-LEGCAPS | Leg caps and standing plates | 1/8 x 2 x 2, tapped 5/16-18 (0.257 drill) | case-goods.ts:298-307 | R32 | G | typed |
| IN-CG-STANDING | A hutch standing on a base | tie bolt 5/16-18 x 1.75 with washer up through the base's top into the front plates, locating pin 3/8 x 3/4 welded under the back ones, a 3/8 hole for the pin, bolt and head sizes for the model (D-20) | case-goods.ts:432-446 | DECISIONS 2026-12-10 | G | typed |
| IN-CG-PLUGS | Leg plugs | 4 | case-goods.ts:411 | R32 | G | typed |
| IN-CG-NOTES | Shop notes | stands 1/8 off the wall; 3/8 lags; pins 3/8 x 3/4 | case-goods.ts:462-465 | Dave 2026-12-10 | G | text |
| IN-CG-WALLUNIT | Wall unit | more than 4 deep (2x2 posts), openings start 2 up on the counter rails, wood shelves 1-1/2 up and 1 under, inside the width less 6 | case-goods.ts:864, 865, 896, 902 | | G | typed |
| IN-CG-HUTCH | Hutch | at least 4 deep; shelves the depth less 2 | case-goods.ts:952 | R42a | G | typed |
| IN-CG-TEXTLIMITS | Lengths of client text | 80 (a sink's "about"), 60 (a cord slot's "about") | case-goods.ts:928, 1156 | | CAD | typed |
| T-CG-FINISHES | Finishes a case offers | raw-permalac, black-matte, gold-satin | case-goods.ts:50 | | G | typed |
| T-DEFAULTS | Template default choices (D-20) | case goods: finish raw-permalac, panel walnut 3/4, side panels wood, floor steel (case-goods.ts:158); wall panel: raw-permalac, walnut 3/4 (wall-panel.ts:29); platform bed: panel walnut 3/4 (bed-platform.ts:71); leg table: 2x2 legs, walnut butcher block 1.5, raw-permalac (table-leg.ts:79); conference: walnut slab 1.5 (table-conference.ts:68) | as listed | | G | typed |
| IN-R4 | Frames are mitred 45/45 (R4) | | case-goods.ts:1310; table-leg.ts:250-251; wall-panel.ts:116 (D-20) | R4 | Template | typed |
| T-CG-PANEL_WOODS | Panel woods a case offers | from T-TOPS_FOR_PANEL | case-goods.ts:55 | | G | derived |
| CK-R83 | Z up, base at Z = 0 | | checks.ts:56, 78 | R83 | CAD | engine check |
| CK-R32-LEGS | Legs to the floor (end caps, plugs, plates, casters) | 0.0005 | checks.ts:88-100 (tolerance typed at 93) | R32 | G | engine check |
| CK-R50 | Every part named with its size and length | names within 1/32; a mitred member's name must hold "LP" or "miter" (D-20) | checks.ts:121, 124, 127; same test in drawn.ts:285 | R50 | G | typed |
| CK-R82 | Every part has a material and finish | | checks.ts:133 | R82 | CAD | engine check |
| CK-R16 | No part longer than its stock | blank + 1e-9 | checks.ts:148-157 | R16 | G | C + text |
| CK-R64 | Cut list lengths to 1/16 | rounding at most 1/32 | checks.ts:160 | R64 | G | typed |
| CK-R67 | Sheet parts 1/2 off the floor | | checks.ts:167-172 | R67 | G | C + text |
| CK-4.3-OVERLAP | No two parts overlap | 0.001 in3, 0.002 in | checks.ts:261; packages/geom/src/interference.ts:18-20 | HANDOFF 4.3 | CAD | typed |
| CK-4.3-FLOATS | Nothing floats | touch within 0.002 | checks.ts:268, 271 | HANDOFF 4.3 | CAD | typed |
| CK-R6 | Face frame recessed 1 behind the legs | | checks.ts:484-489 | R6 | G | C + text |
| CK-CG1 | Back frame recessed 1 in from the back legs | | checks.ts:493-501 | CG 1 | G | C + text |
| CK-R32-TOE | Toe 2 | | checks.ts:512-516 | R32 | G | C + text |
| CK-R31 | Top overhang 1 each side | | checks.ts:524-534 | R31 | G | C + text |
| CK-R17 | Top gussets: count from the table, 11 ga outline | count formula from C | checks.ts:556-609 (formula 562; stock and outline ids typed at 573; text 609) | R17 | G | derived + typed + text |
| T-SCRATCH_NA | Furniture rules that do not apply to a design from scratch | keyed on "rule name" strings that hold numbers ("R6 Face frame recessed 1 behind the legs", "R32 Toe 2: ...", "R31 Top overhang 1 each side") | checks.ts:62-63 | DECISIONS 2026-12-12 | CAD (the keys are G) | text (finding F-2) |

#### 5.2 Fronts, doors and hardware

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-DOOR_OVERLAP | Doors and drawer faces over their opening | 0.25 | constants.ts:73 | R9; 2026-11-04 | G | C + typed (checks.ts:779 +0.25) + text (checks.ts:1458, 1461 "0.250 on every side") |
| C-DOOR_REVEAL | Reveal from the outer leg | 1.75 | constants.ts:74 | R10; 2026-11-04 | G | C + text (checks.ts:1462) |
| C-DOOR_MAX_W | Widest single door | 30 | constants.ts:75 | R58; 2026-11-05 | G | C + text (checks.ts:1467) |
| C-DOOR_CENTRE_TUBE | Pair of doors meets on a 1x1 tube | 1 | constants.ts:76 | R58; Dave, kitchen question 4; 2026-12-10 | G | C |
| C-DOOR_PAIR_GAP | Pair with no centre member | 0.125 | constants.ts:77 | R58; DECISIONS 2026-12-10; 2026-12-10 | G | C |
| C-PAIR_FLANGE_W | Pair flange width | 1 | constants.ts:78 | R58; 2026-12-10 | G | C |
| C-PAIR_FLANGE_LAP | Flange laps the other door | 0.5 | constants.ts:79 | R58; 2026-12-11 | G | C |
| C-PAIR_FLANGE_BOTTOM | Flange clear of the opening bottom | 0.25 | constants.ts:80 | R58; 2026-12-10 | G | C + text (checks.ts:1443) |
| C-PAIR_FLANGE_TOP | Flange stops under the opening top | 0.75 | constants.ts:81 | R58; 2026-12-11 | G | C + text (checks.ts:1443) |
| C-PAIR_TAB_W | Shared magnet tab width | 2.5 | constants.ts:82 | R59; 2026-12-11 | G | C |
| C-PAIR_TAB_H | Shared magnet tab height | 1.25 | constants.ts:83 | R59; 2026-12-11 | G | C |
| C-DOOR_FRAME | Door tube frame | 1 (1x1) | constants.ts:84 | R36; 2026-11-04 | G | C |
| C-SHELF_CATCH_MIN_BAY | Narrowest bay that can catch on a shelf | 10.875 | constants.ts:87 | R68; 2026-12-10 | G | C |
| C-HINGE_FROM_END | Hinges from the door ends | 2.5 | constants.ts:90 | R52; Dave; 2026-11-05 | G | C + text (checks.ts:1479) |
| C-HINGE_THIRD_OVER | Third hinge over | 60 | constants.ts:91 | R52; 2026-11-05 | G | C + text (checks.ts:1479) |
| C-HINGE_L | Weld-on bullet hinge, 80 mm | 3.15 | constants.ts:92 | R52; 2026-11-12 | S | C |
| C-HINGE_BARREL | Hinge barrel | 0.51 | constants.ts:93 | R52; 2026-11-12 | S | C |
| C-HINGE_RIDGE | Hinge ridge | 0.61 | constants.ts:94 | R52; 2026-11-12 | S | C |
| C-HINGE_BUSHING | Hinge bushing | 0.06 | constants.ts:95 | R52; Client D v3 r7; 2026-11-19 | S | C |
| C-HINGE_PIN_UP | Hinge pin above the joint | 1 | constants.ts:96 | R52; 2026-11-19 | S | C |
| C-MAGNET_D | Catch magnet | 0.5 | constants.ts:97 | R59; 2026-11-05 | S | C |
| C-MAGNET_T | Magnet thickness | 0.125 | constants.ts:98 | R59; 2026-11-13 | S | C |
| C-MAGNET_TAB_W | Magnet tab (11 ga) | 1.25 | constants.ts:99 | R59; Dave "Use what we have"; 2026-12-08 | G | C |
| C-MAGNET_TAB_H | Magnet tab | 1.5 | constants.ts:100 | R59; 2026-12-08 | G | C |
| C-HANDLE_BAR_L | Stainless handle bar | 6 | constants.ts:101 | R38; 2026-11-10 | S | C |
| C-HANDLE_POST_CTRS | Handle post centres | 4 | constants.ts:102 | R38; 2026-11-10 | S | C |
| C-HANDLE_D | Handle bar and posts | 0.5 | constants.ts:103 | R38; 2026-11-19 | S | C |
| C-HANDLE_POST_H | Posts off the face | 1.25 | constants.ts:104 | R38; 2026-11-19 | S | C |
| C-HANDLE_BAR_UP | Bar off the face | 1.01 | constants.ts:105 | R38; 2026-11-19 | S | C |
| C-HANDLE_KITCHEN_END | Kitchen handle from the door end | 1.75 | constants.ts:106 | R38; Dave "His way for kitchens"; 2026-12-10 | G | C |
| C-DRAWER_TWO_HANDLES_OVER | Two handles on a drawer face over | 30 | constants.ts:107 | R38; DECISIONS 2026-12-11; 2026-12-11 | G | C |
| C-PANEL_UNDER | Panel less than the angle frame | 0.625 | constants.ts:44 | R34, R43; Brandon; 2026-11-18 | G | C + typed (checks.ts:207) + text (checks.ts:214, 253) |
| C-STRAP_UNDER | Strap less than the angle frame | 0.375 | constants.ts:45 | R64, R36; 2026-11-08 | G | C + typed (checks.ts:212) + text (checks.ts:214) |
| IN-CK-PANEL_FIT | Panel and strap fit tolerance | 1/64 | checks.ts:209, 212 | R43 | G | typed |
| CK-R43, CK-R36, CK-R48, CK-R48a | Panels, straps flush, grain, full 5 boards | | checks.ts:190-255 | R43, R36, R48, R48a | G | C + typed + text |
| CK-R8, R9, R10, R58, R52, R3, R59, R13, R38, R34, R12, 4.3 mesh | Fronts and sides | | names at checks.ts:292-297; checks frontChecks 1371-1602 | as named | G | text (names restate the table's numbers) |
| IN-CK-R3-STOCK | A hinge sits on a 2x1 stile | stock id prefix "tube 2x1" | checks.ts:1490 | R3 | G | typed |

#### 5.3 Drawers

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-DRAWER_ROW_RAIL_H | Drawer row rail | 2 (2x1) | constants.ts:148 | R33; DECISIONS 2026-12-10; 2026-12-11 | G | C |
| C-DRAWER_RAIL_H | Slide plate rails | 1 (1x1) | constants.ts:149 | R16, R33; 2026-12-08 | G | C |
| C-SLIDE_PLATE_T | Slide plate thickness | 0.125 | constants.ts:150 | R16; 2026-11-05 | G | C + typed (stock.ts:85; checks.ts:40, 1203 and drawn.ts:656 as the stock id) + text |
| C-SLIDE_PLATE_H | Slide plate height | 1.625 | constants.ts:151 | R16; 2026-11-05 | G | C + typed (as above) |
| C-SLIDE_PLATE_SHORT | Plate shorter than the face-frame depth | 0.5 | constants.ts:152 | R16; 2026-11-05 | G | C + text (checks.ts:302) |
| C-SLIDE_BLANK_12 | Blum 12 in mount blank | 18 | constants.ts:154 | R16 table; 2026-11-05 | S | C |
| C-SLIDE_BLANK_15 | Blum 15 in mount blank | 20 | constants.ts:155 | R16 table; 2026-11-05 | S | C |
| C-SLIDE_BLANK_18 | Blum 18 in mount blank | 24 | constants.ts:156 | R16 table; 2026-11-05 | S | C |
| C-SLIDE_BLANK_21 | Blum 21 in mount blank | 26 | constants.ts:157 | R16 table; 2026-11-05 | S | C |
| T-SLIDE_BLANKS | Slide length to blank | from the four above | constants.ts:188 | R16 | S | derived |
| C-BOX_W_UNDER | Box width less than the plate opening | 0.40625 | constants.ts:158 | R53; 2026-11-05 | S | C + text (checks.ts:303) |
| C-BOX_H_UNDER | Box height less than the opening | 1 | constants.ts:159 | R53; 2026-11-05 | S | C + text |
| C-BOX_UP | Box above its rail | 0.5 | constants.ts:160 | R53; Client E coffee bar; 2026-11-14 | G | C (checks.ts:1253's + 0.5 is not this: it is slack for "this column sits under the drawer row", D-10) |
| C-BOX_SIDE_T | Box sides | 0.625 | constants.ts:161 | R53; 2026-11-05 | S | C |
| C-BOX_BOTTOM_T | Box bottom | 0.5 | constants.ts:162 | R14, R53; 2026-11-05 | S | C |
| C-BOX_BOTTOM_UP | Bottom set up | 0.5 | constants.ts:163 | R14 (Blum standard); 2026-11-05 | S | C |
| C-SLIDE_OVER_BOX | Slide longer than the box | 0.5 | constants.ts:164 | R53; Brandon; 2026-12-02 | S | C |
| C-DRAWER_TOP_MIN | Top drawer at least | 6.5 | constants.ts:165 | R37; 2026-11-04 | G | C + text (checks.ts:303) |
| C-DRAWER_TOP_MAX | Top drawer at most | 7.5 | constants.ts:166 | R37; 2026-11-04 | G | C + text |
| T-BOX_DEPTHS | Slide lengths offered | 12, 15, 18, 21 | case-goods.ts:1047; again as `DEPTHS` at checks.ts:1218 | R16 (the keys of T-SLIDE_BLANKS) | S | typed twice |
| IN-CG-DRAWER_LIMITS | Largest drawer from a reference frame | | case-goods.ts:1059-1072, 1082 | R16, R9 | G | derived |
| CK-R9-DRAWERS, CK-R16-PLATES, CK-R53, CK-R37, CK-R38-DRAWERS, CK-CG3 | Drawer checks | names restate 1/4, 1/8 x 1-5/8, -1/2, 13/32, 6-1/2 to 7-1/2, 1-1/2 strap | checks.ts:301-304 (DRAWER_RULES), drawerChecks 1159-1305 | as named | G | text |
| IN-CK-CG3-STOCK | Strap under every drawer box | stock id "strap 1/8x1.5" | checks.ts:1301 | CG 3 | G | typed (repeats C-STRAP_W) |
| IN-CK-R16-BLANK | Slide plate within its blank | blank + 1e-9 | checks.ts:148 | R16 | G | derived |

#### 5.4 Interior: floors, dividers, shelves, ledgers, backers, cord holes

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-LEDGER_UNDER | Shelf ledger less than the inside | 2 | constants.ts:88 | R42; 2026-12-10 | G | C + typed (checks.ts:740 as +1 each end; 860, 871, 927, 940 as a 2 window) |
| C-LEDGER_LONG_SHORT | Long ledgers shorter than between the legs | 2 | constants.ts:89 | R42; 2026-12-11 | G | C + typed (as above) |
| C-PLANK_FLOOR_UNDER | Bottom shelf planks under the depth | 0.0625 | constants.ts:124 | R42; 2026-12-11 | G | C |
| C-PLANK_SHELF_UNDER | Middle shelf planks under the depth | 0.3125 | constants.ts:125 | R42; 2026-12-11 | G | C |
| C-FLOOR_DEPTH_UNDER | Floor and shelf panels under the depth | 0.125 | constants.ts:126 | R42, R57; Brandon; 2026-11-18 | G | C |
| C-FLOOR_END_PLAY | Play at each end | 0.25 | constants.ts:127 | R42; Brandon; 2026-11-18 | G | C + text (checks.ts:1131, 1133 "wanted 0.250") |
| C-FLOOR_SPLIT_GAP | Gap between floor panels at a divider | 0.0625 | constants.ts:128 | R42; 2026-11-18 | G | C |
| C-DIVIDER_DEPTH_UNDER | Dividers under the depth | 0.0625 | constants.ts:129 | R57; 2026-11-18 | G | C |
| C-DIVIDER_UP | Divider off the floor with no drawers beside | 1 | constants.ts:130 | R57; 2026-11-18 | G | C |
| C-BACKER_LAP | Backer laps the back frame | 0.75 | constants.ts:131 | R57; 2026-11-18 | G | C + text (check name "Backer laps 3/4", checks.ts:312; expected text 1008) |
| C-BACKER_R | Backer corners | 0.25 | constants.ts:132 | R57; 2026-11-18 | G | C + text (checks.ts:1008) |
| C-BACKER_HOLE_D | Backer screw holes | 0.1875 | constants.ts:133 | R57; 2026-11-18 | G | C + text |
| C-BACKER_HOLE_EDGE | Holes in from the edge | 0.25 | constants.ts:134 | R57; 2026-11-18 | G | C + text |
| C-BACKER_HOLE_MAX | Holes at most apart | 16 | constants.ts:135 | R57; 2026-11-18 | G | C + text |
| IN-CK-R57-STOCK | Backer is 16 ga | stock id "sheet 16ga" | checks.ts:980 | R57 | G | typed |
| C-CORD_HOLE_D | Cord hole | 2 | constants.ts:136 | R62 (ask per job); 2026-11-18 | G | C |
| C-CORD_HOLE_UP | Cord hole above the floor (the house gives none; Client D's as built) | 1.5 | constants.ts:137 | R62; 2026-11-18 | G | C |
| C-CABLE_SLOT_R | Cable slot corners | 0.5 | constants.ts:139 | R62; Client A tower laser file; 2026-12-10 | G | C |
| CK-R42, CK-R57 | Floor and dividers fit, shelves fit, ledgers, backer | | checks.ts:310-318 and interiorChecks 761-1006, backerCuts 1021 | R42, R57 | G | C + typed + text |
| IN-CK-ENCLOSURE_TEXT | Divider beside an enclosure 1/2 off the floor | | checks.ts:829 | R67 | G | text |

#### 5.5 Lights, casters, cords

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-CASTER_H | Caster, floor to plate (note: from one job's model) | 3.955 | constants.ts:111 | R56; Client B island v5; 2026-12-10 | S | C, **height to confirm** |
| C-CASTER_PLATE | Caster mount plate side | 3 (3 x 3) | constants.ts:113 | R56; 2026-12-10 | G | C |
| IN-CASTER_PLATE_T | Caster mount plate thickness | 1/4 | checks.ts:361 (compares the plate's stock to 0.25); case-goods.ts:128, 415, 422 (stock "plate 1/4") | R56, R57 (the note at case-goods.ts:413-414) | G | typed, no table entry; becomes CASTER_PLATE_T in RS3 step 1 (D-10) |
| T-LOCKING_CASTERS | Casters that lock | "caster weibida 3" | checks.ts:331 | R56 | S | typed |
| IN-CG-CASTERS | Caster lift and plates | | case-goods.ts:128, 415-428 | R56 | G | derived |
| C-LED_CHANNEL_W | LED channel width | 0.5 | constants.ts:142 | R63; 2026-12-11 | S | C |
| C-LED_CHANNEL_H | LED channel depth | 0.3125 | constants.ts:143 | R63; 2026-12-11 | S | C |
| C-LED_STRIP_W | LED strip width | 0.375 | constants.ts:144 | R63; 2026-12-11 | S | C |
| C-LED_STRIP_T | LED strip thickness | 0.0625 | constants.ts:145 | R63; 2026-12-11 | S | C |
| C-GROMMET_HOLE_D | Grommeted wire hole | 0.5 | constants.ts:146 | R63; Dave; 2026-12-11 | G | C + typed (checks.ts:399) |
| CK-R56 | Casters locking on all four | | checks.ts:354-369 | R56 | G | typed |
| CK-R63 | Lights: a strip in a channel on every run | | checks.ts:381-406 | R63 | G | typed |
| IN-LIGHTS-DRIVER | One 24 V Class 2 driver per lit piece (D-20) | | case-goods.ts:2184-2185; checks.ts:393 | R63; Dave 2026-12-11 | G | typed and text |

#### 5.6 Bars and appliances

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-APPLIANCE_HOLD_W | Clear opening held for a fridge | 25 | constants.ts:171 | bars.md; Dave; 2026-11-10 | G | C |
| C-APPLIANCE_HOLD_H | Clear opening height | 35 | constants.ts:172 | bars.md; 2026-11-10 | G | C |
| C-ENCLOSURE_INSET | Enclosure surround into the opening | 0.125 | constants.ts:173 | "bars: enclosure"; Dave "His bay as built"; 2026-12-10 | G | C |
| C-ENCLOSURE_HEADER | Enclosure header flat | 0.5 | constants.ts:174 | as above; 2026-12-10 | G | C |
| C-VENT_SLOT_W | Vent slot | 6 | constants.ts:175 | as above; 2026-12-10 | G | C |
| C-VENT_SLOT_H | Vent slot height | 0.5 | constants.ts:176 | as above | G | C |
| C-VENT_COL_GAP | Vent columns apart | 1.5 | constants.ts:177 | as above | G | C |
| C-VENT_ROWS | Vent rows at top and bottom | 4 | constants.ts:178 | as above | G | C |
| C-VENT_ROW_PITCH | Vent rows apart | 1.25 | constants.ts:179 | as above | G | C |
| C-VENT_EDGE | First row in from the edge | 1.5 | constants.ts:180 | as above | G | C |
| C-ON_FLOOR_GUSSET_Y | Gusset back from the top front over a floor appliance | 8 | constants.ts:181 | "Client C v7 job note"; 2026-12-10 | G | C |
| IN-BAR-DIVIDERS | A bar needs its dividers; "16 vent slots" | | packages/core/src/templates/bar.ts:78 and its notes | bars.md | G | typed and text |

#### 5.7 Door swing and drawer travel

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-DOOR_SWING | Every door checked out to | 90 degrees | constants.ts:167 | R68; Dave to confirm if a door must open further; 2026-12-08 | G | C, **to confirm** |
| C-SWING_STEP | Door tried every | 5 degrees | constants.ts:168 | R68 (prep.md); 2026-12-08 | CAD | C |
| C-TRAVEL_STEP | Drawer tried every | 0.5 | constants.ts:169 | R68; 2026-12-08 | CAD | C |
| CK-R68 | Doors and drawers clear their travel | | checks.ts:322, travelCheck 1056-1097 | R68 | G | engine check |

#### 5.8 Beds

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| C-BED_SLAT_END_GAP | Slat less than between the rails | 0.125 | constants.ts:57 | no rule; Codey's bed file; 2026-11-14 | G | C |
| T-BED-SIZES | Bed frame sizes | queen 62-1/2 x 85, king 80 x 85, California king 76 x 89 | packages/core/src/templates/bed-picket.ts:22-26 | Codey's beds | G | typed |
| T-BED-FINISHES | Bed finishes | | bed-picket.ts:29 | | G | typed |
| IN-BED-PICKET | Picket bed numbers | picket gap target 3.5, frame 2, picket 1, lowest rail, defaults head 44, foot 22, rail 12, slats 15, slats 3 wide, holes, bolts 4 x 4 + 2 x 2 | bed-picket.ts:41-43, 49, 74-78, 140-141, 182, 192, 259, 278 | Codey's beds | G | typed |
| IN-BED-PLATFORM | Platform bed numbers | grains, frame, inset, cap height, reveal, recess, defaults rail 6, head mid 16 | packages/core/src/templates/bed-platform.ts:26, 42-46, 65-70 | | G | typed |

#### 5.9 Tables

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| IN-LEGTABLE | Leg table numbers | top thicknesses, kind defaults, lower shelf 1.5 up, stretcher 6 up, open span 60, gusset pitch 24, 1.5 leg option | packages/core/src/templates/table-leg.ts:42, 45-53, 139 | DECISIONS 2026-12-11 | G | typed |
| IN-LEGTABLE-FRAME | Leg table frame sizes (D-20) | top frame 2x1 on edge (2 tall, 1 wide), low frame 2x1 flat (1 high), stretcher and legs 2x2; all 1.5x1.5 on a table with 1.5 legs | table-leg.ts:139-149 (143, 146) | DECISIONS 2026-12-11 | G | typed |
| IN-LEGTABLE-MISC | Leg table: 4 shelf screws; top thicknesses offered TOP_TS (1-1/2, 2, 3); the length help "at most 290" written as a number (D-9, D-20) | | table-leg.ts:366, 41, 65 | R17, Leg tables 5 | G | typed and text |
| CK-LT2 | Open spans along the frame 60 or under | 60 typed again | checks.ts:631, 654-655 | LT 2 | G | typed (repeats table-leg.ts:52) |
| CK-R17-LEGTABLE | Leg table gussets | 2 on a short rail, one per 24 on a sofa table, else 3; 11 ga outline | checks.ts:661-690 (671-672, 677) | R17 | G | typed (24 repeats table-leg.ts:53) |
| CK-R31-LEGTABLE, CK-R42-LEGTABLE | Leg table overhang, lower shelf fit and ledgers | | checks.ts:623-746 | R31, R42 | G | C + text |
| IN-CONFERENCE | Conference table numbers | sizes, top 42, subframe 26, border 1.5, mounting plate 4 x 1/4, slot 1-1/4 x 3/4, archway gaps and heights from the NMFR model, 14 ft refused, subframe at least 18, bolt counts | packages/core/src/templates/table-conference.ts:40-44, 67-85, 100, 174, 290, 346-349 | Codey's standard print; DECISIONS 2026-12-09 | G | typed |
| IN-CONSOLE | Console fallbacks | 0.75, 1.5; "1" overhang" text | packages/core/src/templates/console.ts:41-42, 64 | | G | typed and text |

#### 5.10 Wall panel and hanging

| Id | What | Value | Where | Rule, source, date | Whose | Today |
|---|---|---|---|---|---|---|
| IN-WALL-PANEL | Wall panel | tube 2, recess 1, size limits | packages/core/src/templates/wall-panel.ts:32, 34, 40-50, refusals 55-75 | case-goods-common, Dave 2026-12-07 | G | typed (2 repeats C-LEG; 1 repeats C-SIDE_RECESS) |
| IN-KEYHOLE | Keyhole plates | studs 16 o.c., 2 plates, plate 2, head 0.75 at 0.75, slot 0.375 to 1.5 | packages/core/src/templates/keyhole.ts:7-12 | an earlier console, dart panel | G | typed |
| IN-CG-HANGING | Hanging rail and pads | 16 apart on studs, two 11 ga pads | case-goods.ts:340-353 | C-HANG_RAIL | G | typed |
| CK-WALL | Angle frame 1 behind the face; keyhole plates 16 o.c. with pads | T = 2, recess 1, corner 2, 16 o.c., at least 2 plates | checks.ts:417-449 (427, 430, 445, 448), names 421-422 | R34, CG wall | G | typed (repeats the template) |

#### 5.11 Per-job waivers

| Id | What | Where | Whose | Today |
|---|---|---|---|---|
| T-CHOICES | The client's choices that leave a house rule: top_flush_ends, no_toe, hang, standing, casters, back_framed, lights, on_floor:n, enclosure:n, cord_hole_d:x, kind:x | packages/core/src/build.ts:68-116 (intentOf); read by checks.ts `Subject.choices` | G (which rules a client may waive is the shop's) | typed |

### 5.12 Numbers written out in text (D-9)

Help, refusal, check and heading text that states a table number in words, so a set with another number would still print Gerarden's. Outside comments; the scanner's third count (`docs/rule-sets.md` section 12) watches for more. RS3 step 2 builds each from the set through a formatter.

| Text | Restates | Where |
|---|---|---|
| "24 ft" or "24'" stick (21 places) | C-STICK_LENGTH | wall-panel.ts:51, 69; bed-platform.ts:54, 55, 127; bed-picket.ts:63, 64, 127; table-leg.ts:65, 67, 170, 171; case-goods.ts:226, 868, 960, 1074, 1075, 1077; checks.ts:157; sawpdf.ts:173; sawhtml.ts:64 |
| "at most 290" (the leg table's length help) | C-STICK_LENGTH + 2 overhangs | table-leg.ts:65 |
| "3 up to a 60\" rail, plus one for each 16\" beyond" | C-GUSSET_PER_RAIL, _BASE_W, _STEP_W | case-goods.ts:254 |
| "the widest single door is 30\"" | C-DOOR_MAX_W | case-goods.ts:1012 |
| "two hinges 2-1/2\" from its ends" | C-HINGE_FROM_END | case-goods.ts:1015 |
| "a 3/16 screw hole" | C-BACKER_HOLE_D | case-goods.ts:1133, 1877 |
| "at least 8\"", "at least 7-1/2\"" | the smallest case (IN-CG-REFUSALS) | case-goods.ts:1075, 1077 |
| "1-1/2, 2 or 3 (R17)" | C-TOP_T, T-THICK_TOPS | table-leg.ts:116 |
| "Straps (58 blanks)" | C-STRAP_BLANK | packages/app/src/main.tsx:863 |
| "1/16\" of steel", "a 1/16\" radius" | IN-DXF-MIN_WEB | dxf.ts:418, 449 |
| "1/8\" kerf" | C-SAW_KERF | sawpdf.ts:173; sawhtml.ts:64 |
| Check names and expected texts ("Top overhang 1 each side", "0.250 on every side", "6-1/2 to 7-1/2", "13/32") | the table | section 5.0; F-2 |
| "Hinges: 2 a door (3 over 60)": the counts 2 and 3 are not in the table | C-HINGE_THIRD_OVER, and two counts typed in the check | checks.ts:293, 1479 |
| CLI template help ("about 3-1/2 apart", "eased 1/8", "no 2\" toe") | the table | IN-CLI-HELP |

### 5.13 Member stock by role (D-2)

Which stock each member is made of, as the templates write it today. In a set this is the `members` map (`docs/rule-sets.md` section 3): a shop can say "floors are 14 ga" without code. Which members exist and how they join stays template code. Where a template's geometry still builds a member to a fixed size (a leg is 2 square, C-LEG typed in its arithmetic), the template declares that size and accepts only stock of it until RS3 step 7 reads the size from the stock. About 185 stock-id strings in all (96 in case goods, 38 different ids, bought parts included).

**Case goods** (case-goods.ts)

| Member (role) | Stock today | Where | Rule |
|---|---|---|---|
| Legs; side bottom rails; tall dresser side mid rail; hanging back top rail; wall unit posts | tube 2x2 16ga | 299, 336, 1708, 316, 1993 | R1; C-SIDE_MID_RAIL; C-HANG_RAIL |
| Front and back top rails; mid rail over a door bay; door frames; door centre tube; drawer rails; hutch frame | tube 1x1 16ga | 317, 329, 1404, 1515, 1608, 1948 | R33, R36, R58 |
| Bottom rails; end, bay and open stiles; side top rails; drawer-row rail and stiles; wall unit stiles | tube 2x1 16ga | 318, 322, 326, 335, 1282, 1625, 1629, 2017 | R33 |
| Angle frames (door boxes, drawer faces, side, back and wall-unit side panels); shelf ledgers | angle 1x1x1/8 | 1412, 1548, 1716, 1729, 2030; 1764-1776, 2060-2072 | R34, R42, R4 |
| Floors, shelves, dividers, backer, steel panels | sheet 16ga | 862, 982, 1293, 1359, 1739 | R42, R57 |
| Top gussets; keyhole plates and spacer pads; magnet tabs and the pair's shared tab | sheet 11ga | 382-394, 1665; 345-353; 1255, 1457, 1508 | R17; case-goods-common; R59 |
| End caps; standing leg plates; pair door flange | plate 1/8 | 295-304; 1495-1500 | R32, R58 |
| Caster mount plates | plate 1/4 | 128, 415-422 | R56, R57 |
| Panel and drawer-face straps; the strap under each drawer box | strap 1/8x1.5 | 1254, 1379; 1573 | R36; CG 3 |
| Slide plates | slide plate 1/8x1-5/8 | 1542 | R16 |
| Mesh panels | mesh #9 1/8 | 1347 | R49b, R72 |
| Backer screws, one a hole | screw #10 self-tapping | 1923 | R57 |
| Top screws through the gussets | screw GRK 1-1/4 T15 | 448 | R17 |
| Standing hutch: tie bolt, locating pin | bolt 5/16-18x1.75 + washer; pin 3/8x3/4 | 436-445 | DECISIONS 2026-12-10 |
| Leg plugs | leg plug 2x2 | 411 | R32 |
| Bought: hinge, catch, handle, caster, drawer box, LED run, driver, switch, grommet | hinge 80mm; magnet bolt; handle stainless; caster weibida 3; drawer box; led run 24v; led driver 24v; led switch; grommet 1/2 | 1429; 1448; 1470, 1586; 416; 1535; 2169; 2184; 2184; 2191 | R52, R59, R38, R56, R53, R63 |

**Other templates**

| Template | Member (role) | Stock today | Where | Rule |
|---|---|---|---|---|
| Leg table (table-leg.ts) | Top frame; low frame; stretcher and legs | tube 2x1 16ga; tube 2x1 16ga; tube 2x2 16ga (all tube 1.5x1.5 16ga on 1.5 legs) | 142, 145, 148, 149 | R1, Leg tables 2 and 4 |
| | End caps; top gussets; lower shelf; shelf ledgers | plate 1/8; sheet 11ga; sheet 16ga; angle 1x1x1/8 | 156, 244; 161, 276; 162, 311; 163, 337, 341 | R32, R17, R42 |
| | Screws; leg plugs | screw GRK 1-1/4 T15; leg plug 2x2 or 1.5x1.5 | 364, 366; 367 | R17, Leg tables 5, R32 |
| Wall panel (wall-panel.ts) | Frame; angle frame; straps; keyhole plates and pads | tube 2x2 16ga; angle 1x1x1/8; strap 1/8x1.5; sheet 11ga | 116; 120; 92, 142; 93, 153, 159 | case-goods-common; R34; R36 |
| Picket bed (bed-picket.ts) | Posts, top rails, side rails; pickets; spine | tube 2x2 16ga; tube 1x1 16ga; tube 2x1 16ga | 179, 187, 218; 196; 243 | Codey's beds |
| | Bed plates; slat ledgers; slats; bolts; leg plugs | sheet 7ga; angle 1x1x1/8; pine 3x1; bolt 1/4-20x3/4 + lock washer (20); leg plug 2x2 | 206; 234; 262; 278; 279 | Brandon's bed plates |
| Platform bed (bed-platform.ts) | Legs and rails; caps and spine; end caps | tube 2x2 16ga; tube 2x1 16ga; plate 1/8 | 248, 264; 256, 310; 115, 259 | |
| | Panel frame; straps; bed plates; slat ledgers; slats; bolts; leg plugs | angle 1x1x1/8; strap 1/8x1.5; sheet 7ga; angle 1x1x1/8; pine 3x1; bolt 1/4-20x3/4 + lock washer; leg plug 2x2 | 205; 227; 293, 314; 303; 327; 343; 344 | Brandon's bed plates |
| Conference (table-conference.ts) | Pedestal faces, foot and top plates, outer plate, archways, mounting plates | plate 1/4 | 217, 225, 250, 268, 301 | conference models |
| | Side wraps; bracket base and arms; subframe; stringers and crosses; bolts | plate 1/8; plate 3/16; channel 2x1x1/8; tube 2x1 16ga; bolt archway, bolt pedestal bracket, bolt subframe | 231; 238, 245; 284; 311, 320; 346-348 | conference models; DECISIONS 2026-12-09 |
| Bar (bar.ts) | Enclosure back panel; surround; surround header | sheet 16ga; angle 1x1x1/8; strap 1/8x1/2 | 150; 151, 208, 210; 152, 212 | bars: enclosure |
| Console (console.ts) | Glass or mirror panel | glass panel; mirror panel | 44 | R61 |
| Drawn parts (drawn.ts) | Member defaults; the slide plate id; the refusal's examples | tube 1x1 16ga, strap 1/8x1.5; slide plate 1/8x1-5/8; sheet 11ga, plate 1/4, walnut 3/4 | 697, 699, 789; 656; 153 | |

**Hole patterns written twice.** The bed plates' holes, plus or minus 1/2 across and plus or minus 1-3/4 along, with the posts' tapped holes at 1/2 and 1-1/2 in: bed-picket.ts:182, 214, 249 and bed-platform.ts:250, 285, 316 (Brandon's bed plates). One table entry in RS3 step 7.

**Gerarden's part library** (template code; their sizes come from the shop's files):

| Id | What | Where | Source | Whose |
|---|---|---|---|---|
| T-GUSSET_OUTLINE | The top gusset | outlines.ts:93-150 | R17 | Template |
| T-CONF-OUTLINES | Conference archways (10 ft and 8 ft), pedestal face, bracket base and arm with their places, outer plate and its place, foot hex | outlines-conference.ts:12, 137, 252, 283, 320, 323, 350, 353, 389, 392 | the Fusion conference models (Archway v2, Base v4) | Template |
| T-BAR-VENTED-BACK | The bar enclosure's vented back panel, built from C-VENT_*; its source text names a job | bar.ts:222-235 | bars: enclosure | Template (numbers from the table) |

### 6. Drawings and customer words

| Id | What | Value | Where | Rule, source | Whose | Today |
|---|---|---|---|---|---|---|
| T-CUSTOMER_FILTER | Words a customer never reads | rule codes, gauges, cut and join methods, brands (Blum, Permalac), holds, money, the shop's people (Kyle, Brandon, Tone, Milligan, Jubert), phones, emails, file paths (My Drive) | packages/drawings/src/approval.ts:101-117, used by shopOnly 123 | HANDOFF 4.5b; QA 2026-12-09 M5 | G (the names and brands) and CAD (the idea) | typed; the code pattern catches only R and 1 to 3 digits, so CG 1, CG 3, CG wall, LT 2 and "Leg tables 3" get through (F-14, D-18) |
| T-STEEL_WORDS | Stock in customer words | "steel plate", "flat steel bar" and so on | approval.ts:139-142 | HANDOFF 4.5b | G | typed |
| T-FINISH_WORDS | Finishes in customer words | "Gerarden gold powder coat, satin", ...; the `Finish` type union (part.ts:21) holds the shop's finish words as a TypeScript type (D-20) | packages/core/src/part.ts:21, 28-36 | Codey's bed notes; Client E approval sets | G | typed; becomes set-keyed strings |
| T-STEEL_FINISHES | Finishes a steel part may take; pine raw or stained | | drawn.ts:724, 734 | | G | typed |
| IN-APPROVAL-TEXT | Approval set headings | SPECIFICATIONS, PLEASE CONFIRM, FOR CUSTOMER APPROVAL | approval.ts:73-87 | Fusion approval sets | G | text |
| IN-PROJECT-NAME | Title block project | "Gerarden Fabrication" | approval.ts:225, packages/drawings/src/shopset.ts:110 | | G | typed |
| IN-SHEET | Drawing sheet, frame, title block | tabloid 1224 x 792 pt; frame and title block from the Fusion sheet | packages/drawings/src/sheet.ts:12, 14, 16 | Fusion drawings | CAD (product look for now, D-21) | typed |
| IN-VIEWS | Line weights and scales | object 1.44 pt, thin 0.72 pt; 1:1 to 1:48 | packages/drawings/src/views.ts:81, 96 | Fusion drawing PDFs | CAD (product look for now, D-21) | typed |
| IN-SAW-BRAND | Saw list logo and author | "Gerarden Fabrication" | sawhtml.ts:59, sawpdf.ts:117 | | G | typed |
| IN-R78 | Drawing rule R78 | | packages/drawings/src/cases.ts:17 | R78 | G | comment |
| IN-CLI-HELP | Template help restates numbers | "about 3-1/2 apart", "1-1/2 ... eased 1/8", "no 2" toe" | packages/cli/src/templates.ts:44-98 | | G | text |
| IN-SOURCES-IN-BUNDLE | Table sources name customers (Client B, Client A, Client C, Client D); the table is in core, so the names reach the app bundle | | constants.ts | | G | finding F-8 |
| IN-NAMES-IN-STRINGS | Engine strings (not comments) name customers in job references: bar.ts 30, case-goods.ts 27, checks.ts 5, outlines.ts 4, table-conference.ts 1, all bundled; server.ts 5 and the CLI's templates.ts 29, not bundled (counted with comments stripped by esbuild, D-3) | | as listed | | G | finding F-8 |

### 6a. Render (D-19)

| Id | What | Value | Where | Rule, source | Whose | Today |
|---|---|---|---|---|---|---|
| IN-R79-FRAMING | Framing box per kind of piece | bed, console 72 x 30 x 36, other case goods 90 x 36 x 42; margins 3 each side, 4 over the top | packages/render/src/framing.ts:124-135 | R79; **waiting on Dave's OK** (framing.ts:124) | G | typed |
| IN-R77-LIT | Lit background and light | RGB 38/43/50, about 600 lx | packages/render/src/blender.ts:29-33 | R77 | G | typed |
| IN-R27-STAGED | Staged room colours | walls SW 7069 #434341, ceiling SW 6258 #2F2F30, no props | blender.ts:35-41 | R27 to R29 | G | typed |
| IN-FUSION-APPEARANCES | Fusion appearance names read as house looks | "Gerarden Black Walnut - Clear Satin", "Gerarden HRPO - Permalac Satin" | packages/render/src/fusion.ts:37-38 | R5, R38 | G | typed |

The render package runs on the shop's computer only (Blender), never in a browser. It moves with the later item (`docs/rule-sets.md` section 10).

### 7. Units and tolerances

| Id | What | Value | Where | Whose | Today |
|---|---|---|---|---|---|
| IN-UNITS | Inches inside, sixteenths on drawings; near-zero, sixteenth test, four decimals, read to 1/32 | 1e-6, 16e-4, 1e4, 1/32 | packages/core/src/units.ts:6, 10, 15, 37, 54 | CAD (inches only is G for now; a unit setting is a later product choice) | typed |
| IN-DRAWN-LIMITS | Smallest and farthest a drawn part may be | 1/16, 1000 | drawn.ts:104-108 (the lead's call 2026-12-12; no shop minimum set, WORKLIST B8) | CAD stand-ins | typed |
| IN-DRAWN-MEMBER | Member at least 1/16; mitre allowance 1/16; turns 0, 90, 180, 270 | | drawn.ts:706, 714, 716, 936 | CAD | typed |
| IN-DRAWN-RECTFRAME | Frame at least two profiles + 1/16 | | drawn.ts:791 | CAD | typed |
| IN-DRAWN-HOLES | Hole pattern rounding | 1e4 | drawn.ts:314 | CAD | typed |
| IN-CK-TOL | Check tolerance | 0.0005 | checks.ts:93, 460 | CAD | typed |
| IN-INTERFERENCE | Overlap and touch | 0.001 in3, 0.002, 0.002 | interference.ts:18-20 | CAD | typed |
| IN-BOLT-CLEARANCE | A bolt in a hole may be up to 1/16 smaller | h.d + 0.0625 | interference.ts:86 | G (a shop's clearance) | typed |
| IN-GOLDEN | Golden match | 1/64 box; 0.005 for a two-place figure; weight 1%; laser 0.005 (HANDOFF 8.2) | packages/core/src/golden.ts:53, tests/client-e-goldens.test.mjs:17-18 and the golden tests | G (Gerarden's goldens) | typed in tests |

### 8. People, files, records and the app

| Id | What | Where | Whose | Today |
|---|---|---|---|---|
| IN-ORDER-LISTS | Order lists split for Kyle and Tone, Brandon, the electrician | packages/shop/src/lists.ts:114-130 | G | typed |
| IN-SHOP-FILES | File names "Steel list (Kyle and Tone)", "Buy list (Brandon)" | tools/shop-files.ts:121-122 | G | typed |
| IN-DRAWN-DEFAULTS | A drawn part's defaults: assembly "Drawn"; wood "stain per job", "wood shop", ordered by Brandon; steel raw, laser or hand cut, ordered by Kyle or Tone | drawn.ts:294-306, 771-772 | G | typed |
| IN-DRIVE_BACKUP | Job record copy on the company Drive | packages/server/src/journal.ts:60 | G (a computer setting, not a set) | typed |
| IN-PRECEDENTS_PATH | The design agent folder for precedents (DEFAULT_AGENT, a path on the shop's laptop; IVALDI_PRECEDENTS overrides it) (D-19) | packages/cli/src/precedents.ts:16-23 | G (a computer setting, not a set) | typed |
| IN-SCHEMA | Design file schema "gerarden-cad/design@1" | packages/core/src/design.ts:6 | CAD (the product's old code name) | typed |
| IN-SAMPLES | Sample designs (Gerarden's jobs) | packages/server/src/server.ts:21-80 | G | typed |
| T-CATALOGUE | Furniture the program offers, leg kinds | packages/core/src/catalogue.ts:13-47 | G | typed |
| T-LOOKS | Colours: Gerarden gold, black matte, woods, bought parts | packages/geom/src/look.ts:7, 41-57; packages/geom/src/bought.ts:15-21 | G | typed |
| IN-APP-DEFAULTS | New part defaults: plate "sheet 11ga" 4 x 4 R0.25, hole 0.375, slot 1.5 x 0.375, member "tube 1x1 16ga" 24 long | packages/app/src/sketch.tsx:34, 225, 258, 272; packages/app/src/member.tsx:27, 32 | G | typed |

### 9. Prices (keys only; values stay on the server)

`packages/pricing/rates.json`, read by `loadRates()` in `packages/pricing/src/index.ts`, which refuses a rate without a value, unit, YYYY-MM-DD date and a source of more than ten characters, and marks placeholders. `packages/pricing/test/pricing.test.ts` proves nothing outside pricing and the shop tools imports it, and `packages/server/test/server.test.ts` proves the browser bundle holds no costs. Keys: steel tube 2x2, 2x1, 1x1, 3x1 16 ga per foot; steel angle 1x1x1/8; steel sheet 7 ga per pound; laser scrap; pine 3x1; walnut 3/4; bolt; labour cost and sell; hours for picket and platform beds; materials markup. Already where RS2 wants them: they do not move into a rule set.

---

## Findings

- **F-1 Numbers typed twice.** The table value typed again, so a change to one would not follow: PANEL_UNDER (checks.ts:207), STRAP_UNDER (checks.ts:212), BOARD_W (checks.ts:241, stock.ts:99), PANEL_T and STRAP_W (stock.ts:78, 99), SLIDE_PLATE_T and _H (stock.ts:85, checks.ts:40, 1203, drawn.ts:656), DOOR_OVERLAP (checks.ts:779), LEDGER_UNDER and LEDGER_LONG_SHORT (checks.ts:740, 860, 871, 927, 940), GROMMET_HOLE_D (checks.ts:399), STILE_W (checks.ts:1490), LEG and SIDE_RECESS (wall-panel.ts:32, 34; checks.ts:427, 430, 445), the slide lengths (case-goods.ts:1047, checks.ts:1218), the leg-table span and pitch (checks.ts:654, 672 against table-leg.ts:52-53), the keyhole spacing (checks.ts:448 against keyhole.ts); the numbers in words are section 5.12. **Corrected (D-10):** checks.ts:1253's + 0.5 is not BOX_UP but slack for "this column sits under the drawer row", so it gets a name of its own in the engine; checks.ts:361's 0.25 is the caster plate's thickness, which has no table entry (CASTER_PLATE is the 3 in side), so CASTER_PLATE_T joins the table (IN-CASTER_PLATE_T). Replacing either with BOX_UP or CASTER_PLATE would change behaviour when those numbers change; in RS3 step 1 each replacement says why it is the same quantity.
- **F-2 Rule names and messages restate numbers.** About 30 check names and expected texts write the number out ("Top overhang 1 each side", "Backer laps 3/4", "wanted 0.250"), and `SCRATCH_NA` (checks.ts:62-63) finds rules by those names. Another shop's numbers would print Gerarden's words, and a changed number would break the key. They write numbers several ways (fractions, three places, inches with the mark, counts not in the table such as R52's "2 a door (3 over 60)"), so a set's names carry formatted places (`docs/rule-sets.md` section 3; D-8).
- **F-3 Stock ids as words in checks.** "sheet 11ga" (checks.ts:573, 677), "sheet 16ga" (980), "strap 1/8x1.5" (1301), "tube 2x1" (1490), "slide plate 1/8x1-5/8" (40, 1203), plate 1/4 (361). The templates write many more (section 5.13, F-13).
- **F-4 The table's `rule` field is mixed.** 105 hold a rule code; 17 hold a document or job (SIDE_MID_RAIL "dressers-and-nightstands.md", HANG_RAIL "hanging", four "drawn", two "bars.md", eight "bars: enclosure", ON_FLOOR_GUSSET_Y "Client C v7 job note"); 19 are empty (D-17). In the set the field holds a code or nothing, and the document or job moves into the server-only source.
- **F-5 Undated or unconfirmed.** MIN_WEB (sourced, undated, one value for all gauges), SHARPEST_POINT (Claude's call), the channel stick (sourced in a comment, undated, not in the table), PRONEST_MATERIAL (Kyle has not confirmed), the 3/16 against 1/4 bracket plate (stock.ts:94-95), CASTER_H (one job's model), CORD_HOLE_UP (the house gives none), DOOR_SWING (Dave to confirm), the five wood weights (estimates).
- **F-6 Wanted checks not there.** Laser cuttability per gauge (X-LASER-CUTTABILITY); sheet parts made by a template are never checked against the laser sheet (only drawn parts are, drawn.ts:170-172, and as a refusal on load, not a check); no bend table (X-BEND-TABLE). Adding the template sheet check is new behaviour: its own WORKLIST item, with Dave's OK if a golden design fails it (D-7).
- **F-7 Stale comment.** packages/shop/src/lists.ts:58-59 says the slide blank lengths are not in the house docs; they are (C-SLIDE_BLANK_*, from the R16 table).
- **F-8 Customer names reach the app bundle.** The table's sources name customers, and the table is in core, which the app bundles (a build of 12 Dec holds "Client B" twice). Not money, and the app is the shop's own, but a public page built on core (the bed configurator) would carry them. RS2 takes the sources out of the bundle (two files, `docs/rule-sets.md` section 3). **Wider than the table (D-3):** engine strings that are not comments name customers too: bar.ts 30 times, case-goods.ts 27, checks.ts 5, outlines.ts 4, table-conference.ts 1 (IN-NAMES-IN-STRINGS). Moving those out is its own item before any public build; until then the shop's own app carries them, as now.
- **F-9 One code, several checks (D-1).** R32, R16, R31, R17, R34, R9, R38 each cover two engine checks, R42 six, 4.3 three (section 5.0). A set keyed by code would refuse Gerarden's own rules as duplicates, so a set keys its rules by check id and the code may repeat.
- **F-10 Stick lengths conflict (D-11).** The plan cuts every tube and angle from 24 ft sticks (stock.ts:250-255, HANDOFF 4.1); the supplier invoices cited in packages/pricing/rates.json list 1x1 16 ga tube and 1x1x1/8 angle as 20 ft sticks. If those are the sticks the shop buys, the saw list's stick count for them is wrong today. For Dave or Kyle; nothing changes until the house answers. A set states `stick` on every linear stock.
- **F-11 The laser limits are refusals, not checks (D-7).** The laser sheet refuses a drawn part when the design loads; the thinnest web and the sharpest point refuse only when laser files are written, never in `ivaldi check`. SHARPEST_POINT also sets FACING (dxf.ts:294), and the refusal texts say 1/16 outright (dxf.ts:418, 449).
- **F-12 Numbers written out in text (D-9).** "24 ft" in 21 places, and the others in section 5.12; many are help and refusal text the app and CLI show. A set with 20 ft sticks would still print 24 ft.
- **F-13 Member stock in the templates (D-2).** About 185 stock-id strings in the templates (96 in case goods), the bed plate hole pattern typed in both bed templates, and the shop's plate outlines (section 5.13). A shop could not say "floors are 14 ga" without a code change; the set's `members` map answers it.
- **F-14 Rule codes in the customer filter (D-18).** The filter catches R and 1 to 3 digits only (approval.ts:107-117), so CG 1, CG 3, CG wall, LT 2 and "Leg tables 3" reach a customer today; another shop's codes would too. The set's codes join the filter.

## Corrections to the research pass

| Research said | The code says |
|---|---|
| T-CG-FINISHES at case-goods.ts:47 | case-goods.ts:50 |
| IN-DXF-MIN_WEB has no source | it has one in the comment at dxf.ts:344-345 (Gorilla Tables, until Kyle, HANDOFF 4.5d); it has no date and is one value, not per gauge |
| IN-STOCK-CHANNEL has no source | sourced in the comment at stock.ts:80-81; not in the table and undated |
| IN-DRAWN-DEFAULTS at drawn.ts:769-770 | drawn.ts:294-306 and 771-772 |
| T-STEEL_FINISHES at drawn.ts:732 | drawn.ts:724 and 734 |
| IN-DRAWN-RECTFRAME at drawn.ts:790 | drawn.ts:791 |
| IN-DRAWN-MEMBER lines | drawn.ts:706, 714, 716 and 936 |
| IN-BED-SIZES at bed-picket.ts:21-25 | bed-picket.ts:22-26 |
| IN-BED-PICKET lines | constants 41-43, defaults 74-78 |
| IN-LEGTABLE lines | table-leg.ts:45-53 and 139 |
| IN-CONFERENCE lines | table-conference.ts:40-44, 67-85, 100, 174, 290, 346-349 |
| T-CUSTOMER_FILTER lines | approval.ts:107-117, used at 123 |
| C-BACK_RECESS rule R6 | the table's rule field is empty; the check names it CG 1 |
| C-DRAWER_ROW_RAIL_H dated 2026-12-10 | 2026-12-11 (the decision it cites is 2026-12-10) |
| Not listed | angle 1.5x1.5x1/8 (stock.ts:77); straps 1/8 x 1 and 1/8 x 1/2 (79, 83); pine 3x1 (97); the slide plate stock id in checks.ts:40, 1203 and drawn.ts:656; R16's "24 ft" and "20 ft" text (checks.ts:157); SCRATCH_NA keyed on names (62-63); the stick plan method (cutlist.ts:58); end cuts square or 45 only (drawn.ts:646-651); the saw list wording and brand (sawhtml.ts:59, 64; sawpdf.ts:117, 173); shop file names (tools/shop-files.ts:121-122); the app's new-part defaults; the CLI help numbers; the DXF dialect as a shop item; template sheet parts not checked against the laser sheet; the bolt clearance (interference.ts:86); the wrap flat length (band.ts) |
