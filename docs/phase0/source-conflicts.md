# Source review, Phase 0 (7 Dec 2026)

Read-only review of `gfd-design-agent`. Paths are in that repo unless named. DS = `standards/design-standards.md`, CG = `furniture-types/case-goods-common.md`, LOG = `feedback/corrections-log.md`, OQ = `feedback/open-questions.md`. Line numbers are as of 7 Dec 2026; five citations corrected after an independent check the same day. Questions for Dave are in `PLAN.md` section 6.

## 1. Conflicts named in HANDOFF (all confirmed)

| Topic | One side | Other side | Recommendation |
|---|---|---|---|
| Shelf panel | CG:86 inside - 1/16 (CG:85 itself says 1/8 under) | R42, DS:364: 1/8 under, "was 1/16" | R42 (Brandon, 18 Nov) |
| Drawer depth | CG:44 longest Blum <= D - 5 | R53, DS:308: slide about 1/2 longer than box | R53, with the depth datum defined. They differ only on depths ending in .5 |
| Rail joints | CG:25 rails butt into legs, 90/90 | R4, DS:50: all frame joints 45 mitres | Narrow R4 to door, drawer-face, panel and angle frames. Already OQ:13 |
| Handles on mesh | CG:71 allowed if double-framed | R13, DS:235 never; legacy-rules.md:25 "No exception" while R13 records a Client Y exception | Never; one job is a one-off precedent |

## 2. Other conflicts

- consoles-and-media.md:44-45, :58 repeat the double-frame handle wording; :58 calls hatch hinging open, R3 note DS:49 settles it. Standards win.
- OQ:15 "angle OD - 5/8 per side" against R43 DS:378 ("5/16 per side", so 5/8 total) and LOG:104. OQ:5, :6, :11 already answered (R17 DS:334, R34, R3).
- beds.md:38 rail plate 2x5x1/4, holes 0.281 against the standard 7 ga 2x4.5 plate with 5/16 holes (LOG:90; `examples/scripts/codey-beds-std-plates-nov18.py`:7). LOG wins.
- beds.md:40 king adds 2x2 legs under the spine against LOG:90 "kings don't need legs". LOG wins.
- beds.md:9 king footboard 19 to 22 against DS:458 21 to 22.
- beds.md:21 gold washers against R26 DS:588 raw. Already OQ:18.
- beds.md:22 Sigfrid 2" feet against platform 6" clear at beds.md:26: confirm which bed each applies to.
- `helpers/gfbcase.py`:361-378 `bed()` builds the layout Dave rejected on 8 Nov (LOG:52): rail_top 14, 3 centre legs, 2x2 spine, tube plus angle double frames (:337). Do not port.
- `helpers/gfb.py`:175-176 HRPO panels at OD - 1/4 against R43 DS:378 OD - 5/8 (1 Dec).
- `helpers/gfb.py`:182-184 glass 1/4 at OD - 1/4 against R61 DS:400 3/16.
- `helpers/gfbcase.py`:66-67 side panels as tube plus angle double frames against R34 DS:217 angle only.
- `helpers/gfbcase.py`:210, `kjlib.py`:136 slide plate min(4.0, opening) against R16 DS:292 1.625 (`kjcommon.py`:73 is right).
- `helpers/gfbcase.py`:227 drawer bottom at the foot of the sides against R14 DS:281 set up 1/2 (`kjlib.py`:149 is right).
- `helpers/gfbcase.py`:126-129, :143-144 handle on every bay door, mesh included, against R13.
- `helpers/gfbcase.py`:130 always 2 hinges against R52 DS:259 (3 above 60").
- Drawer strap length computed three ways (`gfbcase.py`:229, `kjlib.py`:151, `kjcommon.py`:83); R36 DS:242 "angle OD - 3/8" is ambiguous for a drawer strap.
- 18" Blum blank corner radius: R16 DS:299 R0.18 against `team/profiles.md`:77 (Tone: 0.125). Ask Kyle.
- R51 DS:45 calls the R57 parts the only approved plate exceptions, but R57 (DS:379-396) leaves out the 7 ga bed plates, the pedestal plate (DS:473), R65 plates (DS:403), 11 ga wall-hang plates (CG:110) and mounting plates (OQ:17).
- Cut-angle groups: CG:95 and `examples/scripts/shop-drawings/README.md`:12 list 45/45 then 90/90; R64 DS:546 adds 45/90. R64 wins.
- `shop-drawings/README.md`:77 Blum blanks 24" only; R16 DS:297-300 lists 18/20/24/26. R16 wins.
- Inset-bay note asked for in R16 (LOG:68) lives only in `shop-drawings/README.md`:80.
- Old R42a variants at LOG:30, :31, :33 superseded by DS:374 but missing from legacy-rules.md.
- A stray piece of R68 text sits at DS:208 under R71.
- For the record only: seating-and-benches.md:16 splayed legs butt-jointed (R4); kitchens-and-built-ins.md:39 a fridge bay outside bars.md.

## 3. Steel data

- Stock table DS:606-612: 2x2 1.58, 2x1 1.17, 1x1 0.77, 1x1x1/8 angle 0.80 lb/ft, 16 ga sheet 2.50 lb/sq ft. Matches HANDOFF. The same lines carry $/ft costs, which stay server-only.
- Density 0.2836 lb/in3 appears only in code (`gfbcase.py`:241). At that density 16 ga (0.0598) sheet is 2.44 lb/sq ft, not 2.50. Tube and angle agree within 0.01.
- Gauges: 16 ga 0.0598 (DS:32), 11 ga 0.1196 (`kjcommon.py`:7), 7 ga 0.1793 (`codey-beds-std-plates-nov18.py`:21).
- Saw: 24 ft sticks, 1/8 kerf (`shop-drawings/saw_cutlist.py`:16). Laser kerf 0.007 (`jobs/Laser Agent - ProNest Setup As Found.md`:110).

## 4. Laser

- ProNest material "MS", class "O2 Assist" (As Found:78); Gorilla Tables writes "Mild steel HRPO" (Reference:338).
- Thickness rows 0.060, 0.112, 0.125, 0.175; ProNest takes the closest row without going over (As Found:90), so a file saying 0.0598 could pick the 0.048 row (inference, to confirm with Kyle).
- Spacing 0.125 part to part, 0.25 to plate edge (As Found:116-118); shop advice 0.25 on thin sheet (Reference:239, 351).
- Small-hole rows to about 1/2" and about 0.1" (As Found:87-88, 99); 0.03 corner radius added on 1/8 (:140); tabs (:145-146); common-line 2" minimum (:153).
- Layers: CUT, 0 and 1 cut; ETCH maps to scribe (As Found:131-132), against Reference:1 and HANDOFF 4.5d.
- No written minimum hole, hole-to-edge or minimum web in the house docs. Gorilla Tables has two different web numbers: `WEB_MIN = 0.06` (`src/engine/core.js`:21) and a default `minWeb` of 0.0625 in its cut check (`server/engine.js`:245, `src/app/outputs.js`:302). Which one Kyle trusts goes in the Kyle questions.

## 5. Who orders

R80 DS:585: Brandon drawer boxes, slides, wood tops; Kyle or Tone steel. `team/profiles.md`:74 describes Tone ordering wood and the Home Depot list (a role, not a rule). Glass, hinges (supplier Packer Fastener, DS:258), handles, magnets, casters, screws: no one named.

## 6. QC script (`.claude/skills/gfd-design-check/scripts/fusion_model_qc.py`)

Naming labelled R63 at :9, :87, :89, :93, :98 (naming is R50, DS:540-543; R63 is lighting, DS:402; R72 DS:399 also cites R63 for naming). R43 measures panel[0] only (:251-255). R82 only checks a material exists (:55, :100). Legs to floor uses the lowest leg only (:189). R83 checks base z, not the up axis (:75-83). R67 has no wall-hung exception (:220-225). R17 uses width/15 against the document width (:320-321). R57 needs bodies named "Back ... Stile" and checks only side laps (:286, :304). Interference 0.0005 in3, no penetration test (:342). R31 tops must be named Walnut, Butcher or Slab (:106); legs exclude "Post" (:105), so bed checks skip.

## 7. Picket bed, open

Built or not: not recorded. Mattress assumed 60x80, thickness never given, footboard 24 against house 21 to 22. 12" under the bed against the platform's 6. King spine legs: Dave said 3, Brandon and r2 say none. Tapped holes at 11/15 in v1, plate at +/-1.75 in r2. Pickets butt into rails; spacing from a fixed count (12 or 16). Gold powder coat not in the standards. Slat ledger modelled as two boxes. `shop-drawings/codey_beds_saw.py`:2-5 imports a missing `beds_assets`, so the saw list cannot be regenerated from the script: the saw list PDF is the source.
