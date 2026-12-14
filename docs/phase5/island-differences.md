# Client B's island v5: every difference from his Fusion file, by cause

For Dave, 10 Dec 2026. A draft for one popup: nothing here is in `goldens/KNOWN-DIFFERENCES.md`.
A line goes in only with your dated OK.

How it was compared: the island built on the case builder from its settings (`CLIENT_B_ISLAND` in
`packages/core/test/client-b-kitchen.ts`), then matched body by body to his file
(`goldens/kitchens/client-b-island-v5.json`) to 1/64. His names are first mapped to ours
(`client-b-island-rename.ts`): his stiles 1 to 4, his "End" panels (our sides), his back panels
numbered from behind, and his Body1 to Body4 handles and casters by where they sit. The golden file
is not changed. The progress test is `packages/core/test/golden-client-b-island.test.ts`.

**Two new settings built for it** (both decided 10 Dec, each with its own tests and checks):

- **Casters** (Client B kitchen 9, R56): `"casters": "weibida"`. A 1/4 x 3 x 3 mount plate on each
  leg's foot, as his laser file (a plain square), and a WEIBIDA locking plate caster under it. No
  toe: the legs and bottom rails start 4.205 up, on the plates, exactly where his do. A new R56 check
  fails if a leg has no plate, a plate is not 1/4, or a caster is missing or short of the floor.
- **A framed back** (Client B kitchen 8): `"back": "framed"`. In each back opening a panel like the
  sides (HRPO, mesh or wood) in an angle frame on two straps, no backer.

**Tags**: **DECIDED** a decision or rule of yours covers it; **NEW** a house pick you have not OK'd;
**FAULT** ours looks wrong; **UNKNOWN** no rule decides it.

## Summary

| His bodies | Matched | Differences (lines) | Groups | DECIDED | NEW | FAULT / UNKNOWN |
| --- | --- | --- | --- | --- | --- | --- |
| 140 | 74 | 127 | 10 | 9 | 1 | 0 |

Without his river top (3 bodies, waiting on Client B kitchen 10): **74 of 137** cabinet bodies match.
Matched: the 4 legs and 4 caster plates, the whole front, back and side frames, the side, back and
door angle frames, the door tubes, his two outer handles, and two gussets on each rail.

## What needs you

**Answered 11 Dec 2026 in popups (DECISIONS, "Island 1 to 4"): 1 a, 2 a (the question for Kyle is drafted in `island-kyle-questions.md`), 3 a, and 4 "OK, log them". The island counts as rebuilt.**

1. **The caster's height.** Pick: **a) (my pick)** use his "Casters Rev1" height, 3.955 floor to
   plate, until Kyle measures a WEIBIDA; b) wait for Kyle before the island goes anywhere. R56 names
   the WEIBIDA but not its mounted height, and it sets every height on the island.
2. **How the caster fastens to the plate.** His plate is a plain 3 x 3 square with no holes. Pick:
   **a) (my pick)** build it as his (no holes) and ask Kyle whether the caster is welded or bolted
   on; b) add a bolt pattern once Kyle gives the WEIBIDA's.
3. **The middle door's hinge side** (group 7). One door on the 22 bay (pairs only over 30). Pick:
   **a) (my pick)** hinged left, as his base's single door; b) hinged right.
4. **The OK for the ten groups below**, to log them on `goldens/KNOWN-DIFFERENCES.md`.

## The groups (127 lines; each line in exactly one group)

**1. Straps on every HRPO panel. DECIDED** (R36; Client B kitchen 8, "R43 size with R36 straps").
16 lines, all ours extra: top and bottom straps on Side L and R (23.625), Back L and R (17.625),
Back C (21.625), Door L and R (16.125) and Door C (20.125). His island has none.

**2. Panels at R43's size. DECIDED** (Client B kitchen 8). 7 lines, each 3/16 off on every edge: our
panels are angle OD - 5/8, his OD - 1/4. Side L and R 23-3/8 x 26.67 (his 23-3/4 x 27.045), Back L
and R 17-3/8 x 26.67 (his 17-3/4), Back C 21-3/8 (his 21-3/4), Door L and R 15-7/8 x 25.17 (his
16-1/4 x 25.545).

**3. Top gussets, R17's count. DECIDED** (Client B kitchen 7). 2 lines: a third gusset in the middle
of the front and back rails (x 36). His two at x 14 and 58 match ours.

**4. Dividers 1 up off the floor. DECIDED** (R57; Client C bar 5, 10 Dec; Client E, 9 Dec). 2 lines:
Divider L and R start 1 above the floor and stop 1/16 short of the back frame; his stand on his
floor, 24 deep.

**5. Floor and shelves by R42. DECIDED** (R42, 8 Dec; Client A 12, "Keep R42"). 7 lines: one floor
a bay (L 20-23/32, C 23-15/16, R 20-23/32, each 23-7/8 deep) for his one 66 x 24 floor; the three
shelves 1/8 under the depth ID, 1/4 off a side and to the divider (his start 1/8 back from the
front frame and stop 1/8 off a side or a divider). Each is 1/8 off his somewhere.

**6. Shelf ledgers. DECIDED** (R42 "2 short", 11 Dec; front and back ledgers on every shelf, 11 Dec).
12 lines: the 6 end ledgers are 22 long, 1 short at each end (his 23, 1/2 short); 6 more along each
shelf's front and back, which he does not have.

**7. One door on the 22 bay, not a pair. DECIDED** (Client B kitchen 4: pairs only over 30). 28 lines:
his pair of 11s (inner stiles, rails, angles, two panels 8-3/4 wide and their two handles) for our
one 22-1/2 door (its rails, angles, one panel 19-7/8 wide and one handle). The door's outer stiles
are his. Its hinge side is question 3.

**8. The house hinge and catch. DECIDED** (as his base and upper; the Client C bar's logged hinges and
catch, 10 Dec). 29 lines: three-piece bullet hinges top and bottom on each of our 3 doors and a
magnet catch on each; his are placeholder X-04838 barrels, two a door, on his 4 doors.

**9. The river top waits. DECIDED** (Client B kitchen 10: a river top option after the cabinet parts).
4 lines: his back slab, front slab and teal river for our one 72 x 30 walnut butcher block. His
river edges are curves, not in the file's boxes, so it waits for the option.

**10. The casters. NEW** (R56 and Client B kitchen 9 decide the caster; its height is question 1).
20 lines: his "Casters Rev1" is four bodies a corner (16 lines missing); ours is one WEIBIDA
envelope a corner, plate to floor (4 lines extra). Same footprint and the same 3.955 height.

**Check:** 16 + 7 + 2 + 2 + 7 + 12 + 28 + 29 + 4 + 20 = **127** lines, as the progress test pins;
74 matched + 66 of his not matched = 140.
