# Phase 5 prep: every furniture type (8 Dec 2026)

> Written so Phase 5 can start the moment Phase 4 is signed off. Nothing here changes code. Sources were read only: `gfd-design-agent` (house docs, rules, corrections log, job notes) and `G:\My Drive\Gerarden Fabrication\Metadata\` (shop drawings, `_geometry`, `_laser`, SolidWorks export). One-page picture: `docs/phase5/prep.png`.

## The result in four lines

1. **Case goods can start at once.** Fifteen released or drawn Fusion pieces are ready as goldens for consoles, bars, kitchens and built-ins, cabinets, shelving and the wall panel.
2. **Six types have no Fusion golden at all:** dressers and nightstands, desks, tables, seating, and the Sigfrid and platform beds. None of the three picks in PLAN question 7 works today (below). This is your first question.
3. **Honest size: about 19 work sessions** (range 16 to 24), not the 12 on the roadmap. Case goods common construction alone is about 4, because every box piece stands on it.
4. **11 questions for you**, at the end, in one batch. None stops the first sessions.

## What I found about the golden picks in PLAN question 7

| Candidate | Released? | Shop drawing set | Geometry file | Tube | Verdict |
|---|---|---|---|---|---|
| Client Z accent console 60x20x48 v2 | No. Sent for approval 17 Nov; the customer answered only about the bed | none | none | hollow (built by the house helper, `client-z-v2.py`) | not a golden yet |
| Client Z bedside cabinet pair 24x18x28 v2 | No, same as above | none | none | hollow, same script | not a golden yet |
| Client Z walnut slab bed v4 | No, never approved; our templates cannot build it (DECISIONS, 8 Dec) | none | none | 4x4 11 ga posts | not a golden |
| Client AD fireplace console v2 | No. **The model was deleted on 3 Dec** (wrong design language) | none | none | (gone) | not a golden |
| Newest released platform bed | **None has been released in Fusion.** Client G's king v2 waits on his yes; Etsy ship-by 12 Jan 2027 | none | none | hollow | first real candidate once released |
| Client AB desk, Client AC table and benches | Left out (solid tube); neither released, the pedestals still solid on 7 Dec | none | none | solid | not goldens |

So for dressers, desks, tables, seating and the two bed types, the only built pieces with a drawing and a geometry file are the **SolidWorks ports** (Client U nightstand, tall dresser, telework desk and coffee table; Client I bench; Standard King Sigfrid; Standard Queen bed). Their drawings are in `SW Export\SW Export\pdf\` (the Sigfrid's is in the shop-drawing library). On 7 Dec you made those reference shapes only. Question 1 asks whether they may stand in until a Fusion job of each type is released.

## Golden status by type, in Phase 5 order

| # | Type | Golden today | Drawing | Geometry file | Tube checked hollow | Notes |
|---|---|---|---|---|---|---|
| 1 | Case goods common | proved through the goldens below | | | | the shared construction every box piece uses |
| 2 | Consoles | Client Y media console 84x16x26 v2.8 | r4 | `KJ_Media_v2_latest-2026-12-07.json` | yes, by volume | off-standard: 1-1/2 legs, inset fronts, pulls on mesh (question 5) |
| 2 | Consoles | Client D Mae media console v3 | r7 | `Client_D_v3_r7.json` | built by the hollow-tube helper; file has no volumes | released 16 Nov, fit fixed 18 to 19 Nov |
| 3 | Bars | Client C wet bar 82x30x36 v8 | v8 (7 Dec) | `Client_C_Bar_v8_shop.json` | helper; no volumes | back frame flush and 2 front gussets (question 6) |
| 3 | Bars | Client Y bar 84x25x42 v2.3 | r5 | `KJ_Bar_v2_latest-2026-12-07.json` | yes, by volume | off-standard like her console |
| 4 | Kitchens | Client B base cabinet v8 r2 | v8 r2 | `client-b-base-v8r2.json` | helper; no volumes | HRPO panels at the pre-1 Dec size; drawing has known defects |
| 4 | Kitchens | Client B upper cabinet v8 r2 (QTY 2) | v8 r2 | `client-b-upper-v8r2.json` | helper; no volumes | as above |
| 4 | Kitchens | Client B island v5 | v5 | `client-b-island-v5.json` | yes, by volume | |
| 4 | Built-ins | Client E coffee bar 45x17 v1 | 14 Nov | `Client_E_-_Coffee_Bar_45x17_v1.json` | helper; no volumes | **never sent to Client E, never released**, drawn before 18 Nov fit rules (question 2) |
| 4 | Built-ins | Client E master vanity wall 77x36 v2 | 14 Nov | `Client_E_-_Master_Vanity_Wall_77x36_v2.json` | helper; no volumes | as above; 305 parts, our speed test |
| 5 | Cabinets | Client A china base v2, hutch v2, fireplace tower v3 (BUILD 2), wall display v2 | 25 Nov | `client_a_china_base`, `_hutch`, `_tower`, `_display` | helper; no volumes | released 24 Nov; glass is 1/4 wire and 1/8 antique, not 3/16 |
| 6 | Dressers and nightstands | **none in Fusion** | | SolidWorks: `sw_client_u_nightstand`, `sw_client_u_tall_dresser` | solid in the SW files | question 1 |
| 7 | Desks | **none in Fusion** | | SolidWorks: `sw_client_u_telework_desk` | solid | question 1 |
| 8 | Tables | **none in Fusion** | | SolidWorks: `sw_client_u_coffee_table` | solid | question 1 |
| 9 | Seating | **none in Fusion** | | SolidWorks: `sw_client_i_bench` (6 bodies, generic names) | solid | question 1 |
| 10 | Shelving | Client C pipe shelves, bookcase, drink rail v7 | v7 | `JH_Pipe_v7.json` | helper; no volumes | pipe fittings are bought parts (confirm, DECISIONS 7 Dec) |
| 11 | Wall panels | Client C dart board panel 32x32 v2 | none yet | `client-c-dart-panel-v2.json` | yes, by volume | model only: not sold, not built |
| 12 | Beds: Sigfrid and platform | **none in Fusion** | | SolidWorks: `sw_standard_king_sigfrid`, `sw_standard_queen_bed` | solid | the platform template exists (Phase 1); Client G's bed is the first real candidate |

"Helper; no volumes" means the job was built by the house Fusion helper (`gfb.py`), whose tube is hollow 16 ga by default, but the export carries no volumes to prove it. One re-export with volumes per file settles it (appendix A3).

Every golden's cut list still has to be typed from its drawing and saw list and signed by you once (HANDOFF 8.1). None of the fifteen has been typed yet; I will bring them one type at a time, each with the PDF page beside it.

## Each type: its house doc, its rules, its open conflicts, and the mistakes already paid for

Rule numbers are from `standards/design-standards.md` (DS). LOG = `feedback/corrections-log.md`. The standards win over a type doc; anything neither decides is a question for you.

### 1. Case goods common construction

- **House doc:** `furniture-types/case-goods-common.md` (frame math, bays, drawers, doors, sides and backs, interior, top, cut list layout).
- **Rules it lives on:** R1, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, R13, R14, R15, R16, R17, R31, R32, R33, R34, R36, R37, R38, R39, R40, R42, R43, R48, R48a, R50, R51, R52, R53, R54, R57, R58, R59, R60, R61, R62, R64, R67, R68, R72, R80, R83.
- **Open conflicts:**
  - Shelf panels 1/16 under (case-goods-common section 6) against 1/8 under (R42, Brandon 18 Nov). Question 4.
  - Drawer depth "longest Blum up to D - 5" (section 3) against R53 "slide about 1/2 longer than the box, both inside the carcass". Question 4.
  - Rails and stiles butt into the legs 90/90 (section 1, every cut list) against R4 "all steel frame joints 45". Question 4.
  - Glass: R61 says 3/16 plate; the old helper made 1/4 at angle OD - 1/4; Client A (released) used 1/4 wire and 1/8 antique. Question 4.
  - Cut list angle groups: section 8 lists 45/45 then 90/90; R64 adds 45/90. Question 3.
  - Top gusset count: R17 gives 3 + 3 on a 4 to 5 ft piece and "more" on longer ones, no rule. Question 7.
  - Short front-to-back shelf ledgers: does "inside - 2" apply, and what do they weld to (open shop question 5). Question 8.
  - Hatch hinges on a 2x1 rail: in R3's note for thin-tube pieces only. Question 9.
  - Plates not on R57's approved list: wall mounting plates, wall-hang plates, pedestal and bed plates (PLAN question 8, the clean-up you have not answered yet).
- **Mistakes already paid for (LOG):** 18 Nov Client D (Brandon's fit rules: backer laps 3/4, shelf 1/8 under, floors split per bay, dividers 1/16 under and their height, wood 5/8 under in total); 19 Nov (mesh sized like wood, gusset count); 17 Nov Client A and 14 Nov Client E (drawer-face boards vertical); 17 Nov Client Z (no tube frame on sides or drawer faces); 9 Nov Client Y (drawer faces angle only; backer outside the back frame with R0.25 corners and 3/16 holes; back drawer rails inside the backer; slide plates 1-5/8 tall); 8 Nov (straps at the top and bottom edges of every panel); 8 Nov Client V (5" boards, magnet at shelf height, floor ledger at inside - 2); 7 Nov walnut console (sides are one angle frame); 12 Nov (shelves welded, never removable); 13 Oct and 26 Oct Client X (ledgers inside - 2; cut list shows angles, straps, plate lengths, panels to the angle OD); 5 Nov (16 ga, not 14; the 12" slide plate has one hole; panels 3/4, not 7/8); 23 Nov Client B (sheet 1/2 off the floor R67, appliance door swing R68); 4 Dec (the QC script's six faults, see appendix A5); 3 Dec Client AD (a piece can pass every rule and still not be ours).

### 2. Consoles and media consoles

- **House doc:** `furniture-types/consoles-and-media.md` on top of case goods.
- **Rules:** R40 (22" centre bay), R12 and R13 (mesh hatches, no handles), R3 note (hatch on a 2x1 rail), R56 (casters), R62 (cord holes, ask), R63 (lighting, ask), R57.
- **Open conflicts:** the doc's "handle on mesh if double-framed" lines (44 to 45, 58) are dead (R13 settles it, never; Client Y is the named exception); hatch hinging (question 9); wall mounting plates are not on R57's list (one wall console); the fireplace section has items marked "confirm" and its only Fusion build was deleted (question 10).
- **LOG:** 7 Nov walnut console (open middle bay, one angle frame sides; "locker" still unanswered); 8 Nov walnut console cut list (front-to-back ledgers 8 on 10; no magnet tabs where a shelf catches); 9 Nov Client Y media (mesh top row is hatches, never drawers; inset rebuilt); 10 Nov (hinges and hatches on 2x1, black pulls, black powder coat values); 16 Nov (inset-bay slide plate length); 18 to 19 Nov Client D (fit rules, mesh, 6 gussets); 3 Dec Client AD (fireplace consoles are their own type).

### 3. Bars

- **House doc:** `furniture-types/bars.md`.
- **Rules:** R55 (seating brackets), R56, R58 (one door up to 30"), R13, R67, R68 (appliance door swing), R21 to R23 (corner bars), R26 (bolted sections).
- **Open conflicts:** Client B v4 broke the fridge-bay rule (floor and bottom rails) with Dave's OK for that job only; both Client Y pieces are thin tube and inset (question 5); Client C v8 back frame and gussets (question 6).
- **LOG:** 10 Nov Client Y bar (fridge bay: no header or filler, bottom rails and a 16 ga floor; no mid posts); 11 Nov Client C v3 (no handles on mesh, one door under 30", hinges 2.5 from the ends, HRPO sides); 8 Nov Client C v2 (slide plates 25-1/2 x 1-5/8); 8 Nov Client V; 12 Nov (no removable shelves).

### 4. Kitchens and built-ins

- **House doc:** `furniture-types/kitchens-and-built-ins.md`, standards section 10.
- **Rules:** R55, R56 (WEIBIDA casters on islands), R21 to R23, R26, R67, R68, R75 (one drawing set per piece, BUILD TWO), R42a (Client E coffee bar hutch), R61 (Client E mirror doors: glass type not stated).
- **Open conflicts:** a dishwasher bay under a 36" counter has only 33-1/2 under the top rail (raise the counter or drop the rail: per job); partial-depth drawers under 12" need a non-Blum slide (ask); Client B v8 r2 HRPO panels at angle OD - 1/4 predate R43 (1 Dec): known difference, not a template change; the Client E pieces predate Brandon's 18 Nov fit rules (question 2).
- **LOG:** 23 Nov Client B fridge bay (liners 1/2 up, door swing); 4 Dec the QC script's first run on Client B v8 r2 (3 real failures in the released model, 22 "OLD" pre-rule sizes); 30 Nov island (epoxy and tops materialled as steel: weights come from our own materials, never the export); 8 Nov Client C bookcase (R42a, three rows: the hutch shelves follow it).

### 5. Cabinets, curios and storage (not in the roadmap list; HANDOFF includes it)

- **House doc:** `furniture-types/cabinets-and-storage.md`.
- **Rules:** R52 (3 hinges over 60"), R60 (padlock tabs), R61 (glass), R43 (mesh with HRPO behind), R46 (laser HRPO door panels), R63 (lighting), R32 (wall anchors, ask), R78 (never dimension hidden shelves).
- **Open conflicts:** glass thickness (question 4); upper-cabinet mounting strips not on R57's list.
- **LOG:** 11 Nov Client A towers (a door bay needs a 16 ga floor; no back stile behind a cord hole); 17 Nov Client A drawer faces (vertical boards, 1-1/8 fillers); R78 came from the Client A hutch's wrong "44".

### 6. Dressers and nightstands

- **House doc:** `furniture-types/dressers-and-nightstands.md`.
- **Rules:** R37 (graduated drawers), R14, R39, R53, R38, R48, R48a.
- **Open conflicts:** R37 gives the Client U tall dresser as 7/7/8.5/12.5 but the print and the type doc show five drawers, 7/7/7/8.5/12.5 (open question 9 in the design agent); "tall dressers use two stacked side panels" has no height where it starts (question 11).
- **LOG:** 17 Nov Client Z console and nightstands v1 (tube-and-angle double frames on sides and drawer faces, 7/8 horizontal panels; rebuilt as v2).

### 7. Desks

- **House doc:** `furniture-types/desks.md`; pedestals follow case goods.
- **Rules:** R21 and R22 (L-desks), R45 (rivet plates), R57 (mounting plates for sit-stand sub-cabinets are not on the list: confirm per job).
- **Open conflicts:** mounting plates (as above); pedestal drawer heights differ between precedents (6.5/9.5/10.5 on one, 5.75/5.75/10.5 on another): a parameter, no default to invent.
- **LOG:** 2 Dec Client AB (R81, R82: drawer boxes carried 321 lb of phantom steel; our weights come from our part list, so it cannot happen here, but the golden's export weight cannot be trusted).

### 8. Tables

- **House doc:** `furniture-types/tables.md`, standards section 9.
- **Rules:** section 9 (pedestals are 1/4 plate welded hollow), R17, R17a, R45, R54, R79a (butcher block is a bought panel of short staggered staves), the leg-size table 1.1 (1-1/2 approved for small tables, 3x3 a precedent).
- **Open conflicts:** the doc gives sizes and a few precedents for coffee, end and sofa tables but no construction a template could follow (frame, apron, shelf frame, top fixing). Until a golden is chosen I would not write that part: it would be invented.
- **LOG:** 20 Nov (pedestals as plate shells); 21 Nov lettering (R66, R71); 25 Nov butcher block (R79a).

### 9. Seating and benches

- **House doc:** `furniture-types/seating-and-benches.md`.
- **Rules:** R1, R4 (splayed legs butt-jointed was a one-job precedent), R32, R65 (one bolt-on plate, as tall as the tube it lands on), R79a.
- **Open conflicts:** the storage bench at about 15" deep fits no Blum slide and its inset faces break R8 (ask); 2x1 legs are a precedent against R1.
- **LOG:** 21 Nov bench (the double plate and the overhanging plate, twice: R65).

### 10. Shelving and bookcases

- **House doc:** `furniture-types/shelving-and-bookcases.md`.
- **Rules:** R42 (no mesh shelves; steel behind doors), R42a (open shelves flush to the 1x1 OD, never notched), R61, R32, table 1.1 (1x1 legs approved for open shelving).
- **Open conflicts:** glass shelves 1/4 smoked (Client J) against R61's 3/16; pipe fittings: who orders them (DECISIONS 7 Dec asks to confirm they are bought parts).
- **LOG:** 8 Nov Client C bookcase (R42a went through three wrong readings before it settled; build exactly the final one); 11 Nov Client C liquor shelves (wall-hung shelves are standards and arms, never a post frame) and drink rail (the old design, no back rail).

### 11. Wall panels

- **House doc:** `furniture-types/case-goods-common.md`, "Wall-hung framed panel" (7 Dec).
- **Rules:** R34, R43, R48, R48a, R36, R67 (the floor rule must know a piece is wall-hung; our check already has the switch), R32.
- **Open conflicts:** the 11 ga keyhole hanging plates are not on R57's list.
- **LOG:** 7 Dec dart panel v1 (a bare angle border looked like a picture frame; v2 is a 2x2 tube frame around the angle frame).

### 12. Beds: Sigfrid, and a golden for the platform bed

- **House doc:** `furniture-types/beds.md`, standards section 8.
- **Rules:** section 8, R20, R48, R32, R34.
- **Open conflicts (from Phase 0):** beds.md lines 38 and 40 are out of date (standard 7 ga plates; no legs under a king spine); king footboard 19 to 22 against 21 to 22; gold washers against raw (open question 13); Sigfrid 2" feet against the platform's 6" clear.
- **LOG:** 8 Nov Client G (platform layout, one angle frame, end caps); 18 Nov Codey (standard bed plates).

## The template plan

### Order

1. **Case goods common**, written once as a shared builder that every box piece calls. Nothing is sold from it on its own.
2. **Console** (Client D first: the plainest standard console; then Client Y with the precedent options).
3. **Bar** (Client C v8, then Client Y bar).
4. **Kitchen and built-in** (Client B base, upper, island; then Client E coffee bar and the vanity wall, the largest).
5. **Cabinet** (Client A: china base and hutch, tower, display case).
6. **Dresser and nightstand.** 7. **Desk.** 8. **Table.** 9. **Bench.** 10. **Shelving.** 11. **Wall panel.** 12. **Sigfrid bed**, and the platform bed's golden.

Steps 6 to 9 and 12 start as soon as you answer question 1; until then they have rules but nothing to match.

### What each template's parameters would be (from the house docs only)

| Template | Parameters |
|---|---|
| Case goods common (shared) | Overall W, D, H. Top: butcher block species (R17 pairs it with the panel wood), slab, or by others; 1-1/2 thick, 1" overhang. Legs 2x2 (thin tube 1-1/2 or 1x1 only as the R3 precedent). Toe 2. Bays left to right, each one of: door or pair of doors, drawer stack (face heights), hatch, open, or appliance hold (W x H). Shelves per bay (count and heights: always asked, R42). Floor: steel (default) or plank. Dividers yes or "open through". Side panels and door panels: wood species, mesh, HRPO, glass. Back: open or closed backer, cord holes. Handles: stainless (default), black oxide, bar, knob, none (mesh: always none). Catches (automatic: magnet on the shelf, tab where no shelf). Locks: padlock tabs per door. Casters: none, Shepherd, WEIBIDA. Wall-hung or floor. Steel finish. Gusset count (question 7). Fronts: overlay (default) or inset (question 5). |
| Console | Case goods plus the console layouts (3-bay with a 22" centre, open centre, drawer row over doors, all drawers), hatch row, equipment bay with cord holes, casters, wall-mounted (precedent). |
| Bar | Fridge and freezer holds (25 x 35 default, floor, no header), sink bay with false face, seating side and overhang on 2x1 brackets (R55), foot rail (precedent), countertop by others. Corner (L) bars after the goldens pass. |
| Kitchen and built-in | Base run, upper (wall mounting), island (casters, seating overhang), appliance bays (fridge surround and liners 1/2 up, dishwasher), farmhouse sink bay, bolted sections. Built-ins: Client E's post-frame hutch (R42a) and vanity wall parts (mirror doors, crown, sink cutouts) as the golden shows them. |
| Cabinet | Tall doors (3 hinges over 60", mid rail), glass doors and sides, mesh with HRPO behind, locks, wall display case, tower (BUILD 2). |
| Dresser and nightstand | Drawer stack per column (graduated, R37), 1 or 2 columns, continuous-grain fronts (label the boxes), stacked side panels (question 11), handle style. |
| Desk | Pedestals (case goods), kneehole at least 28" clear, modesty panel (mesh or wood), grommets, L-return (R21, R22). Sit-stand enclosures later. |
| Table | Only once a golden is chosen: top (butcher block or slab, steel border with rivets), base (legs, pedestals in 1/4 plate, trestle), subframe. |
| Bench | Seat height, upholstered placeholder or wood seat, legs, footrest (R65), storage (ask). |
| Shelving | Post-frame bookcase (R42a: shelf W x (D - 2)), shelf count and spacing, wall-hung shelves (2x1 standards about 32" apart, 1x1 arms, gusset ears), drink rail (old design), pipe shelves (pipe and fittings as bought parts). |
| Wall panel | Size, panel wood, 2x2 tube frame, angle frame recessed 1", keyhole plates on studs at 16". |
| Sigfrid bed | Size (king, queen, cal king), drawers per side (3 default), drawer base height, headboard and footboard heights. |

### What existing code gets extended

- `packages/core/src/templates/bed-platform.ts` already builds a mitred angle frame with a 3/4 panel of 5" boards and straps at the top and bottom edges. That becomes the shared **framed panel** for side panels, back panels, drawer faces and (inside a 1x1 tube frame) doors. `templates/geom.ts` (box frames, axes) is shared as is.
- `packages/core/src/part.ts` and `stock.ts` gain mesh (hand cut, its own list section, R72), glass, butcher block as one bought panel modelled as short staves (R79a), more woods, and catalogue items (hinge X-04838, Blum slides, drawer boxes written W x D x H, handles, magnet bolt, casters, padlock and magnet tabs, the standard gusset).
- `packages/core/src/constants.ts` gains the case-goods fit numbers, each with its rule, source and date (appendix A2).
- `packages/core/src/cutlist.ts` gains the R64 sections: straps, slide plate lengths, laser parts, mesh by hand, wood with grain, hardware, drawer boxes.
- `packages/core/src/golden.ts` gains the case-goods datum and per-golden rules (handles made of three bodies, placeholder hinges, SolidWorks files with centred origins).
- `packages/geom/src/checks.ts` today answers **SKIP** for six case-goods checks (R6, R17, R31, R57, R68, mesh diamonds tall): each becomes a real check, and new ones join them (appendix A4).
- `packages/drawings` places dimensions by part role for beds (`beds.ts`); a case-goods set is added, with shelf heights in the notes, never dimensioned behind a door (R78).
- `packages/shop` laser and lists: backers with their hole pattern, split floors, dividers, shelves, tabs; standard shop parts listed with "no DXF".

### Sessions, honestly

| # | Type | Sessions |
|---|---|---|
| 1 | Case goods common (builder, checks, new part kinds, lists, drawing dimensions) | 4 |
| 2 | Consoles (2 goldens, one job's options) | 2 |
| 3 | Bars (2 goldens) | 1 |
| 4 | Kitchens and built-ins (5 goldens, the 305-part vanity wall) | 3 |
| 5 | Cabinets (4 Client A goldens, glass) | 1.5 |
| 6 | Dressers and nightstands | 1 |
| 7 | Desks | 1 |
| 8 | Tables (a new frame family, not a box) | 1.5 |
| 9 | Seating | 0.5 |
| 10 | Shelving (pipe and fittings, three shelf kinds) | 1 |
| 11 | Wall panels | 0.5 |
| 12 | Sigfrid bed and the platform golden | 1 |
| | Whole suite green, vanity wall speed re-timed | 1 |
| | **Total** | **about 19** (range 16 to 24) |

Each type's estimate includes typing its goldens' cut lists and the known-differences list for your OK. The roadmap says 12; it was written before the goldens were checked one by one. The finish line also depends on your time: about 15 cut-list sign-offs and their known-differences lists.

## Questions for you (11, my pick first)

None of these holds up the first sessions. Case goods common can start the day Phase 4 is signed off.

1. **Goldens for dressers and nightstands, desks, tables, seating, and Sigfrid and platform beds.** None of PLAN question 7's picks works: Client Z's console and nightstands were never approved or drawn, his bed was never approved, Client AD's model was deleted on 3 Dec, and no platform bed has been released in Fusion yet (Client G's waits on his yes).
   a) Use the built SolidWorks pieces as stand-ins now (Client U nightstand, tall dresser, desk and coffee table; Client I bench; Standard King Sigfrid; Standard Queen bed): every part's outer size, plus a cut list typed from their drawings, each pre-rule difference listed for your OK. A Fusion job replaces each one the day one of its type is released, the first bed released. This changes your 7 Dec answer.
   b) Keep the 7 Dec answer: these types wait for a released Fusion job, and Phase 5 cannot finish until each exists.
   c) You name others.
2. **Client E coffee bar and vanity wall.** Drawn 14 Nov, never sent to Client E or released, and drawn before Brandon's 18 Nov fit rules.
   a) Keep both as goldens (the vanity wall, 305 parts, is our biggest test); the old fit sizes go on the known-differences list.
   b) Use them as speed tests only until they are released.
3. **45/90 on case-goods cut lists (PLAN question 5).** On 8 Dec you kept 45/45, then 45/90, then 90/90 on the bed sheets.
   a) The same everywhere: within each member size, 45/45, then 45/90, then 90/90, longest first.
   b) Show me a case-goods list first.
4. **The four case-goods conflicts (PLAN question 6).**
   a) Take my picks: shelf and floor panels 1/8 under (R42); the drawer box and slide are the deepest of 12, 15, 18, 21 whose box plus 1/2 fits between the back of the face frame and the backer (on inset bays, the back of the front stile); rails and stiles butt into the legs 90/90, and R4's mitres are for door, drawer-face, panel and angle frames; glass is 3/16 by default, sized like panels (angle OD - 5/8) until Brandon says otherwise, and other glass (Client A's 1/4 wire, 1/8 antique) is a per-job choice.
   b) Go through them one by one.
5. **Client Y bar and media console.** Released goldens, but built off the standard: 1-1/2 legs, inset fronts (R8 says overlay only), black pulls on mesh (R13's named exception).
   a) Keep them; add "thin tube" and "inset fronts" as named precedent options that the checks accept only when a design names them.
   b) Drop them as goldens; consoles and bars then rest on Client D and Client C alone.
6. **Client C wet bar v8.** Its back frame is flush with the back legs (every other golden sets it 1" in, as case-goods-common says), and it has 2 top gussets on the front where R17 wants 3.
   a) The template builds the house way; both go on the known-differences list for your OK.
   b) The template copies Client C's.
7. **Top gusset count.** R17: 3 front and 3 back on a 4 to 5 ft piece, "more" on longer ones (84" pieces got 12 and 13; Client B's 144" base got 17).
   a) I draft one line for you to ask Brandon (count by top length); until he answers, each design must state its count.
   b) My rule: 3 per long rail up to 60", plus one per rail for each 16" beyond.
8. **Short front-to-back shelf ledgers.** R42's "inside between the legs - 2" is written for full-length ledgers. Built ones match it (Client V 16 on 18, Client B base 16 on 18, walnut console 8 on 10); what they weld to is an open shop question.
   a) Inside - 2 for these too, as built; Brandon says what they weld to.
   b) Ask Brandon both before I build shelves.
9. **Drop-down hatches.** R3's note says they hinge on a 2x1 rail on thin-tube pieces; the console doc still calls it open for the rest.
   a) Every hatch hinges on a 2x1 rail under it, on any piece.
   b) Ask per job.
10. **Scope.** The roadmap's Phase 5 list leaves out cabinets (4 Client A goldens) and the Sigfrid bed, which the handoff includes; fireplace consoles have no golden since Client AD's model was deleted.
    a) Add cabinets after kitchens and the Sigfrid bed at the end; fireplace consoles wait for a released fireplace job.
    b) Also build the fireplace console now from the three printed precedents, with their "confirm" items sent to Brandon.
11. **Tall dresser side panels.** The dresser doc says tall dressers use two stacked side panels, but not from what height.
    a) A yes/no choice on the design, off by default, on for tall dressers like Client U's.
    b) Automatic above a height Brandon names.

---

## Technical appendix (for the builder)

### A1. Golden files and their rules

- Geometry rows: `{name, comp, bb[x0,x1,y0,y1,z0,z1], mat?, app?, vol_in3?|vol?, path?, occ?}`, inches, Z up. Never take weight from `vol_in3` or `vol` (materials in the exports were wrong on three jobs; LOG 30 Nov, R82).
- Case-goods datum (HANDOFF 8.1): left end of the top at X = 0, front face of the top at Y = 0, floor at Z = 0. KJ and Client D files run to X -3.0 and Y -0.25; Client A to Y -0.51. Legs measured: KJ media legs Y 1 to 15, Client D 1 to 19, Client B base 1 to 23, Client A china base 1 to 24, Client E coffee bar 1 to 16, which puts the top's front near Y 0; still align each file on its own top body in X and Y, since HANDOFF records offsets in some files.
- Back frame recess, measured from the files (back leg face minus back rail face): Client D 1.0, Client B base 1.0, KJ media 1.0, Client A china base 1.0, Client E coffee bar 1.0 (its hutch rails 0.0, which is the R42a post frame), **Client C v8 0.0**.
- Body-to-part rules per golden (`golden.ts`): merge `(flange)` and `(leg)` bodies of one angle; collapse the Stainless Handle's `Body1..3` into one item; drop `(placeholder)` hinges and REF appliances; strip ` (1)` suffixes; Client B base and upper carry `path` and the kitchenette file also `occ` (one file holds several weldments: split by path, never assume one carcass per file, LOG 4 Dec).
- Superseded files to ignore: `KJ_Bar_v2_3*.json`, `KJ_Media_v2_8*.json`, `KJ_*_nov18.json`, `Client_D_v3_r5/r6`, `Client_D_-_Mae...v3.json`, `JH_Bar_v7.json`, `client-b-kitchenette-v8*.json` (superseded by base and upper), `client_a_Room_1/2`, `client_a_Wall_Display`.
- Laser goldens: `_laser\Client C v8`, `Client Y r2 (Nov 18)`, `Client D v3 r6`, `Client B v8r2`, `Client B Island v5`, `Client A v2`, `Client C v7` (the bar's v7 DXFs; the pipe shelves have no laser parts, goldens/shelving/README.md). Client D's drawing is r7 but its laser folder is r6: the r7 change was mesh and gussets (LOG 19 Nov), check which DXFs r7 replaced before comparing.
- Cut-list sources: `.md` cut lists exist for Client B base, upper, island and the four Client A pieces (machine-readable already, but still need Dave's sign-off as goldens); saw list PDFs for Client C v8, KJ bar and media, Client D v3, Client B v8 r2, Client B island, Client A whole job; Client E has only drawing sheets (pictures): type from the PDF. The `.md` lists group within a member 45/45 before 90/90 (Client B base), which matches R64.
- Drawing goldens: the Client B base and upper sheets and the Client A hutch carry known dimension faults (Client B island job note, R78: the snap picked a wrong edge). Compare object lines and title block, and treat dimension text as a known difference where the job note lists a fault.

### A2. Constants to add (each with rule, source, date; pinned as literals in tests)

Shelf and floor panel 1/8 under the depth ID and 1/4 off the sides (R42, Brandon 18 Nov); split gap 1/16 (R42); divider 1/16 under, top at the stile top, 1 up off the floor without drawers (R57); backer lap 3/4, holes 3/16 at 1/4 from the edge, at most 16 apart, R0.25 corners (R57); ledger = inside between legs - 2 (R42); overhang 1 (R31); toe 2 (R32); face frame recess 1 (R6); back frame recess 1 (case-goods-common section 1, measured); door overlap 1/4, reveal 1-3/4, gap 1/2 on a 1x1 centre and 1-1/2 on a 2x1 (R9 to R11); widest door 30 (R58); hinges 2.5 from the ends, 3 above 60 (R52); centre bay 22 (R40); top drawer 7 (6.5 to 7.5, R37); drawer box width opening - 13/32, height opening - 1, sides 5/8, bottom 1/2 set up 1/2 (R14, R53); slides 12/15/18/21 (R15); slide plate 1/8 x 1-5/8, length face-frame OD - 1/2, blanks 18/20/24/26 (R16); strap blank 58 with 0.18 holes on 1" centres (R36, already in); magnet tab 3.87 x 1.56 11 ga (R59); padlock tabs A 1.5 x 1.0 and B 1.5 x 2.0, 1/8, 3/8 hole (R60); gusset 3.72 x 1.00 11 ga, slot 1/4 x 5/8 (R17); glass 3/16 (R61, question 4); mesh sized as wood (R43). Wood 3/4 panel thickness and OD - 5/8 already exist.

### A3. Hollow-tube proof

Fill ratio (vol / box) on tube bodies: KJ bar 0.19 to 0.22, KJ media 0.22, Client B island 0.20, dart panel 0.11 (2x2 16 ga is 0.116): hollow. Files with no volume field (Client D r7, Client C v8, Client B base and upper, Client E, Client A, JH pipe) were built by scripts using `gfb.bar(..., wall=T16)`, hollow by default, but unproven. Ask the Design Agent (through Dave) for one re-export of those files with `vol_in3`, in a new unsaved Fusion window (DECISIONS 7 Dec). SolidWorks files: tube solid by design; compare outer boxes only and take weight from true sections.

### A4. Checks to write (replace the six SKIPs, then add)

Replace: R6 face frame recess 1; R17 gusset count and slot direction; R31 overhang 1 each side, measured across a multi-slab top as one top (LOG 4 Dec); R57 backer lap 3/4, holes, R0.25; R68 every door through its swing and every drawer through its travel, plus appliance doors where the design names one (sampled positions against the interference engine); mesh diamonds tall. Add: R42 shelf, floor and divider fit, ledgers inside - 2, no shelf or floor under drawers; R16 plate length; R53 box size and box plus 1/2 inside the carcass; R9, R10, R11; R58; R52 count and spacing; R3 hinges only on a 2x1; R13 no handle on mesh (unless the named precedent); R12 no mesh on drawer faces or shelves; R72 mesh in its own hand-cut section; R48a boards per panel; R36 straps at the top and bottom edges; R59 a catch per door; R37 graduated; R34 sides one angle frame, no tube frame; R67 with the existing wall-hung switch; R21 to R23 on L pieces. Each reports measured and expected; a pre-rule golden part reports OLD with the rule date, never PASS or FAIL (LOG 4 Dec fault 6).

### A5. Faults not to copy from the Fusion QC script (LOG 4 Dec)

Bodies keyed by name (duplicates overwrite: Client B lost 4 legs that way); one carcass per file assumed; a top assumed to be one body; substring name matching ("Door L" inside "Upper L Door L"); a check that silently records nothing; no notion of a retired rule. Plus the two in HANDOFF 4.3 (R43 on multi-board panels, naming labelled R63).

### A6. Chunks for case goods common (about 4 sessions)

5a carcass (legs, face, back and side frames, top, gussets) and the R6, R17, R31 checks; 5b bays, doors, hinges, catches, locks, framed panels, mesh, glass and the R9 to R13, R52, R58, R59 checks; 5c drawers (slides, plates, boxes, faces, straps) and R16, R37, R53; 5d interior (floors, dividers, shelves, ledgers, backer) and R42, R57, R67; 5e lists (R64 sections), laser parts, drawing dimensions and notes (R78), R68 travel. Property tests draw sizes from the standard-size tables in each type doc and the refusals the docs give ("drawers need D 17 or more").
