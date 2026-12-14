# Client C's wet bar: the bar template against her v8

For Dave. 8 Dec 2026 (bars, prep.md). A draft: nothing here is in
`goldens/KNOWN-DIFFERENCES.md`. A line goes in only with your dated OK.

## The short version

- **Ivaldi CAD has a bar template** (`case.bar@1`), built the house way from bars.md. A
  fridge or freezer bay holds a 25 W x 35 H opening (or the client's own appliance size)
  with the face frame's rails, a 16 ga floor and a divider each side, and nothing built
  above it. The print says "HOLD 25 in OPENING". An appliance that does not fit is refused
  in plain words, with the height or width that would hold it. It is **not switched on** in
  the app or `ivaldi` yet (question 2).
- **HRPO side panels now work on every case good** (bars.md: "16 ga HRPO sides with
  straps"; R43). A case with Client C's side frame gives **exactly her v8 side panel laser
  file**: the same 23-3/8 x 30-7/8 rectangle, two of them. The R43 and R36 checks now count
  HRPO panels and catch a short sheet, a strap off its edge and a missing strap.
- **Client C's v8 is in as a golden, copied unchanged**: the geometry (66 bodies), the shop
  drawing, the saw list (40 pieces, typed and read back from the PDF) and the 7 laser files.
  Your sign-off is question 3.
- **The house way cannot build her bar.** At 36 tall the house fridge bay is 29-1/2 clear;
  her XO fridge is 34-1/4. With her fridge and freezer named, the smallest house-way bar is
  **88 W x 30 D x 40-3/4 H**. Her wall is 82.8. Her bar is built to three of her own job
  choices (the top flush at the ends, no toe, the fridge and freezer on the room floor).
  Those three are question 1.
- **Not built, on purpose:** the sink's top cut-out, the plumbing opening, the vent openings
  behind the appliances and a false face. The house docs leave each to the job (standards
  §10: "the sink cutout is TBD until the sink is chosen"). Questions 6 to 8.

## The questions (my pick first)

**Answered 10 Dec 2026 in popups (DECISIONS 2026-12-10):** my pick on every one but 6 (sinks are left out of the bar; the shop cuts the top to the sink). Her three choices are settings (`top_flush_ends`, `no_toe`, an appliance `on_floor`), and her v8 is rebuilt body for body in `packages/core/test/bar-client-c.test.ts`, its remaining differences logged on `goldens/KNOWN-DIFFERENCES.md`. The bottom depth rails are 2x1 laid flat (Dave). The bar is switched on once a bar's shop drawing set is checked (question 2).

1. **Client C's three job choices: the top flush at the ends, no toe, the appliances on the
   room floor.**
   - **a) (my pick)** Add them as three settings, off unless a job asks for them, each printed
     on the drawing as the client's choice. Then her v8 is rebuilt and checked body for body
     against her file.
   - b) Leave them out. The bar stays house-only and her v8 is a golden we check the intake
     of, never rebuild.
   - c) Add only the first two. bars.md says of open-floor fridge bays "don't copy them".
2. **Switch `case.bar@1` on in the app and `ivaldi`.**
   - **a) (my pick)** After question 1 is built and a bar's shop drawing set has been
     checked. Today the shop set and approval set are only proved on Client D's console.
   - b) Now, for trying designs, with the shop set unchecked.
3. **Sign Client C's v8 goldens** (the table in section 1). **a) (my pick)** Sign all four
   as copied. b) Sign the geometry only.
4. **The back: one backer across it (the house builder, Client D's r7) or one a bay (hers).**
   **a) (my pick)** One across, split at a back stile only when it would not fit a sheet. On
   the house-way bar above it is 79-1/2 x 35-3/4. b) One a bay, as hers.
5. **The dividers' height: 1 in up off the floor (the house builder, Client D's r7) or standing
   on the floor (hers).** **a) (my pick)** 1 in up. b) On the floor.
6. **The sink cut-out and the plumbing opening.** The house docs leave both to the job. Her
   v4 note took the cut-out from the Karran template (16-5/16 x 18-5/16, "verify against the
   template in the sink box") and placed a 12 W x 10 H plumbing opening at her plumbing.
   - **a) (my pick)** A sink setting on a bay: the sink's make and model, its cut-out size
     and centre from the maker's template, and the plumbing opening's size and place from the
     site. Until the sink is given, the print says "Sink cut-out TBD until the sink is chosen".
   - b) Leave sinks out of the template for now; the shop cuts the top to the sink.
7. **Openings behind the fridge and freezer.** bars.md puts "open or closed back
   (ventilation behind the fridge)" on the ask-per-job list. Her v8 backers each have a
   14 x 14 opening; her v4 left those bays open at the back for her outlets.
   **a) (my pick)** A per-bay back opening the job fills in (size and place, from the outlet
   and the appliance's install sheet); none unless given. b) Always a 14 x 14 opening behind
   an appliance bay with a closed back.
8. **The false face at the sink.** Standards §10: "Put a false face in front of the sink."
   Her bar, as you QC'd it at v3, has one mesh door over the sink bay instead, and the house
   docs do not say how a false face is built.
   **a) (my pick)** A door over the sink bay meets §10 on a bar; a false face is built only
   when you define it. b) Tell me how it is built (what it is made of, and how tall).
9. **The bar family's 40-1/2 height against the 35 hold.** bars.md's table gives the
   40-1/2 fridge bar a 34 opening; its rule (yours, 10 Nov) holds 35. On the house frame a
   40-1/2 bar is 34 clear, so it is refused unless the fridge is named.
   **a) (my pick)** Keep 35: an unnamed fridge needs a 41-1/2 bar, and a named one fits
   whatever its own height allows. b) The hold is 34 at the family's 40-1/2.
10. **Laser file names.** Hers give the size as drawn (short side first on the side
    panels, dividers and backers) and say "16ga HRPO". Ours give the long side first and
    say "16ga", as Client D's r6 files do. ProNest nests them either way round.
    **a) (my pick)** Keep the house names. b) Match hers.

## 1. Sign the goldens

Copied unchanged on 8 Dec 2026 from `G:\My Drive\Gerarden Fabrication\Metadata\Shop Drawings\`
(the geometry from its `_geometry` folder, the DXFs from `laser › Client C v8`). Never
edited. Checked before they went in: no phone number, email or street address in any of them.

| Golden | What it is | SHA-256 |
| --- | --- | --- |
| `goldens/bars/Client_C_Bar_v8_shop.json` | 66 bodies, one row each (name, component, inch box) | `0b732b8dda201cb4db49433a143c279a3343a9a4d6aad75c3b2bcfe0f4c0ce48` |
| `goldens/drawings/Client C - Wet Bar 82x30x36 v8 - Shop Drawing.pdf` | 4 sheets | `017e358500597131d9ff26ba4347da45916291114e8a9da992b882293762a007` |
| `goldens/shop/Client C - Wet Bar v8 - Saw Cut List.pdf` | 5 members, 40 pieces | `f9dd7f4a7893659fc7e64aa69e39ef81343401ba6c8d486bfb2553f712ff19cd` |
| `goldens/laser/client-c-v8/` | 7 DXFs (their hashes are in `goldens/laser/README.md`) | |

`packages/core/test/golden-bar.test.ts` holds the hashes, the datum (top X 0 to 82, Y 0 to
30, floor Z 0), every body named by the part of the template that builds it (24 carcass, 36
bays, doors, panels and hardware, 6 interior), the saw list row for row, and every
difference below, measured from her file.

## 2. What the bar template builds, and the test that holds it

| What | House rule | Test |
| --- | --- | --- |
| Fridge or freezer bay: front top and bottom rails run through, 16 ga floor, a divider behind each stile, no header, false front or filler | bars.md (Dave 2026-11-10, 2026-11-11) | `core/test/bar.test.ts` |
| "HOLD 25 in OPENING" and the clear height on the print; the vent note | bars.md | same |
| Hold 25 W x 35 H unless the client gives the appliance; refused, with the size that would hold it, when it does not fit | bars.md | same (6 refusals, word for word) |
| An appliance bay takes no door, drawers or shelves, and needs the dividers | bars.md | same |
| No appliance on the cut list or the hardware list (the client's) | bars.md | same |
| The approval notes name each hold and ask for the make and model | bars.md, "Ask per job" | same |
| One door up to 30 over the sink bay | R58 | the case builder, as on Client D's console |
| HRPO side panels: angle OD - 5/8, two straps flush with its edges, a laser part | R43, R36, bars.md | `core/test/bar.test.ts`, `geom/test/front-checks.test.ts`, `shop/test/laser.test.ts` (her side panel file) |

The house-way bar at her appliance sizes (question 1's comparison): 88 x 30 x 40-3/4, bays
24-1/2 fridge, 25 door, 24-1/2 freezer; 65 parts; the fridge and freezer each "HOLD 24-1/2 in
OPENING, 34-1/4 clear".

## 3. Where her v8 leaves the house

Measured from her file; each one pinned in `golden-bar.test.ts`.

| # | What | Hers | House | Where it stands |
| --- | --- | --- | --- | --- |
| 1 | Back frame | Flush with the back of the back legs | 1 in in (case-goods-common section 1, R6) | Decided by you 8 Dec: house way |
| 2 | Gussets on the sink bay's 25 in front top rail | 2 | 3 a rail up to 60 in (R17) | Decided by you 8 Dec: house way |
| 3 | Gussets on the 78 in back top rail | 5 | 4 (3 up to 60, one more each full 16 beyond) | Follows from item 2's count |
| 4 | Top at the ends | Flush (legs at X 0 and 82) | 1 in overhang all round (R31) | Question 1 |
| 5 | Toe | Every bottom rail on the floor; stiles to the floor | 2 in (R32) | Question 1 |
| 6 | Fridge and freezer bays | No front rails, no floor; the appliances on the room floor | Rails through, 16 ga floor; "never on the room floor" (bars.md) | Question 1 |
| 7 | Gussets on the side and depth rails (4, 6-1/8 to 9-7/8 back) | Hold the top's front where there is no front rail | Not needed: the front rail runs through | Follows from item 6 |
| 8 | Depth rails (4, 2x1, top and bottom at each sink-bay stile) | Tie the front stiles back | Not needed: the front rails tie them | Follows from item 6 |
| 9 | Appliance bay width | 24-1/2 | 25, unless the appliance is given; hers are (XO 24 W, Summit 23-5/8 W, v4 note), so 24-1/2 is allowed | Not a difference once named |
| 10 | Backers | 3, one a bay | 1 across the back | Question 4 |
| 11 | Dividers | Standing on the sink floor | 1 in up off the floor | Question 5 |
| 12 | Plumbing opening, sink backer | 12 W x 10 H | Not in the house docs | Question 6 |
| 13 | Openings in the fridge and freezer backers | 14 x 14 each | Not in the house docs (ask per job) | Question 7 |
| 14 | False face at the sink | None; one mesh door | Standards §10 | Question 8 |
| 15 | Magnet tab | 11 ga, named 1.5 x 1.56 | Client D's 1-1/4 x 1-1/2 (DECISIONS 2026-12-08) | Decided: house way |
| 16 | Laser file names | Short side first, "16ga HRPO" | Long side first, "16ga" | Question 10 |

Not a difference: her HRPO side panels (23-3/8 x 30-7/8 in a 24 x 31-1/2 frame, Brandon's
1 Dec fit rule) are exactly what Ivaldi makes for that frame. One mesh door over the sink bay,
25-1/2 wide, is R58.

## 4. Proposed lines for `goldens/KNOWN-DIFFERENCES.md`

Only for what is already decided. The rest wait on the answers above.

| Golden | Ours | Fusion / shop | Why ours differs | Dave's OK |
| --- | --- | --- | --- | --- |
| Client C wet bar v8 (`goldens/bars/Client_C_Bar_v8_shop.json`), back frame: back top and bottom rails, back stiles | 1 in in from the back of the back legs | Flush with the back legs | Case-goods-common section 1 and R6; the template builds the house way (DECISIONS 2026-12-08) | |
| same, gussets on the 25 in sink bay front top rail | 3 | 2 | R17: 3 a rail up to 60 in (Brandon 2026-11-18; Dave 2026-12-08) | |
| same, gussets on the 78 in back top rail | 4 | 5 | R17's count: 3 up to 60 in, one more each full 16 in beyond | |
| same, magnet tab on the back of the fridge-sink stile | 11 ga, 1-1/4 x 1-1/2 | 11 ga, 1.5 x 1.56 | Client D's tab is the standard (DECISIONS 2026-12-08, "Use what we have") | |

## What could not be checked

- A bar's shop drawing set, approval set and renders: the template is not switched on
  (question 2), and renders wait for the graphics card.
- Her v8 body for body: not until question 1 is answered and built.
- Her sink's real cut-out: the sink is at the shop (D28); the Karran figure is from her v4
  note, which says to check it against the template in the box.
