# Client A's cabinets: every difference from his Fusion files, by cause

**Done, 11 Dec: Dave OK'd all four, one popup a cabinet ("OK, log them"), and all four are rebuilt.**
Every group below is logged in `goldens/KNOWN-DIFFERENCES.md` with that dated OK (DECISIONS
2026-12-11, "Client A's four cabinets: the differences"), and every line is pinned exactly, hinges and
handles included, through the cabinet template in `packages/core/test/golden-client-a-base.test.ts`,
`-hutch`, `-tower` and `-display` (they replace the old progress test). The hutch is rebuilt unlit; its
lights wait on the electrician. The tower and display prints still wait on Brandon's markup (Client A
15). The two small questions are answered too: the backer holes stay evenly spaced ("Evenly spaced"),
and the bolt-through-a-plate rule of the clash check is the house rule ("Yes, that rule"); the
two-handle lines on Client E's coffee bar and Client B's base are logged ("Yes, two on both"), and so are
the ledgers 2 short on Client B and Client E ("Yes, log them").

The rest of this page is the draft as Dave saw it.

For Dave, after the 11 Dec decisions. A draft for one popup per cabinet: nothing here is in
`goldens/KNOWN-DIFFERENCES.md` yet. A line goes in only with your dated OK.

How it was compared: each cabinet built from its settings in `packages/core/test/client-a-cabinets.ts`,
then matched body by body to his file (`goldens/cabinets/client_a_*.json`) to 1/64, his names first
mapped to ours (`clientAName`, which also maps his Body1 to Body3 handle placeholders by their boxes).
Handles and hinges are included here (the progress test sets only the hinges aside). The hutch is
built unlit on purpose (you, 11 Dec: "Electrician gives them").

**Update, 11 Dec, after the fixes.** The three faults are fixed (base 4, tower 6, hutch 7), the
names are mapped (base 11, hutch 12, tower 1 and 4, display 7), and your two popup answers are built:
"Two handles over 30" (base 12) and "2 short, as R42" for the front and back ledgers (base 8, hutch
6, tower 9, display 5). The line counts below are after all of it. The two-handle change also moves
lines pinned for Client E's coffee bar and Client B's base; those wait on your OK and are not logged here.

**Tags**

- **DECIDED**: a decision of yours or a rule you already OK'd covers it. Your popup OK logs it.
- **NEW**: follows a house rule you have not yet OK'd as a difference. None found.
- **FAULT**: ours looks wrong. To fix before anything is logged.
- **UNKNOWN**: no house rule decides it. Your call.
- **NAMES**: the same body in the same place under another name. A fix to our test's name list;
  nothing for you to OK.

## Summary

| Cabinet | His bodies | Matched (was) | Differences, lines (was) | Groups left | DECIDED | NEW | FAULT / UNKNOWN open | Fixed, mapped or decided 11 Dec |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| China base | 259 | 189 (158) | 121 (180) | 10 | 10 | 0 | 0 | 4 fixed, 11 mapped, 12 decided; 8 now 4 lines |
| China hutch | 143 | 99 (81) | 82 (116) | 10 | 10 | 0 | 0 | 7 fixed, 12 mapped; 6 now 4 lines |
| Fireplace tower | 89 | 62 (57) | 67 (77) | 9 | 9 | 0 | 0 | 6 fixed, 1 and 4 mapped; 9 now 18 lines |
| Wall display | 118 | 95 (76) | 74 (112) | 9 | 9 | 0 | 0 | 7 and 11 mapped; 5 now 6 lines |

The progress test (hinges set aside) moved with it: base 158 of 221 to 189 of 251, hutch 81 of 123
to 99 of 135 (lit, 87 to 105 of 135), tower 57 of 85 to 62 of 85, display 76 of 98 to 95 of 110.

**What needs you**

1. ~~Base, the two long drawers: one handle or two?~~ Decided 11 Dec, "Two handles over 30": a
   drawer face wider than 30 gets two handles at the quarter points of its opening; 30 or under,
   one centred. It moves pinned lines on Client E's coffee bar (his three drawers, one handle each)
   and Client B's base (three drawers): for your OK as known differences.
2. ~~Three faults to fix first.~~ Fixed 11 Dec, each with a test first: holes along every back mid
   rail and up its centre stile (base 27, tower 20, as Brandon's r3 and his file), and the tie bolts
   run on through the plate to z 1/8.
3. ~~Ledger length.~~ Decided 11 Dec, "2 short, as R42": front and back ledgers stop 1 short at each
   end. The ends are unchanged. The Client B and Client E ledger lines OK'd on 11 Dec change length only.
4. **Still a small question, backer holes on the members.** Brandon's r3 lines the top and bottom
   rows up on the back stiles and puts the middle row on the shelf's height; ours spaces them evenly
   (every 14-1/2) at the same count. My pick: keep them even (R57 says spacing, not members), unless
   Brandon wants them on the members.

---

## China base (96 x 25 x 37-1/2)

**1. Straps follow the panels. 19 lines. DECIDED.** The door (8), drawer face (7) and side (4)
straps sit 3/16 off his, each flush with its panel's edge (Door 1's bottom strap: his z 4-7/8 to
6-3/8, ours 3/16 higher). Length, X and Y the same. Rule: R36 (you, 8 Nov: "flush with the panel
edge"); DECISIONS 2026-12-09, straps follow the OK'd panels; logged on Client D, Client E, Client C and Client B.
(The top stack drawer's bottom strap is in group 2.)

**2. The centre stack's top drawer is 1 taller. 37 lines (was 40). DECIDED.** His stack has a 2x1 rail
between its two drawers (z 16 to 18); ours is the house 1x1 (z 16 to 17). So our top drawer's face
is 10-1/2 tall (z 16-3/4 to 27-1/4) for his 9-1/2, and everything on that drawer moves with it:

- the rails: his 2x1 front and back (2), our 1x1 front and back (2);
- the face: bottom angle 1 lower, side angles 10-1/2 for his 9-1/2 (5); six boards 9-7/8 tall for
  his 8-7/8 (12); the bottom strap 13/16 lower, 1 down and 3/16 up by R36 (1);
- the box: front, back and sides 9 tall for his 8 (8), its bottom, its strap and both slide plates
  1 lower (4);
- the handle, 1/2 lower, centred on the taller face (3 lines: his 3 bodies, now mapped by name, sit
  1/2 off ours).

Decision: DECISIONS 2026-12-08, "Rail between drawer rows: a) 1x1, as R16 and Client E". It was row 16
of cabinet-differences.md. The two face heights (12-1/2 and 10-1/2) are this job's setting.

**3. Top gussets. 8 lines. DECIDED.** His 3 a rail (at 12, 48, 84); ours 4 a rail spaced evenly
(14-1/4, 36-3/4, 59-1/4, 81-3/4): R17 on the 90 rail is 3, plus one for the full 16 beyond 60.
Decision: Client A 13 (10 Dec), "Keep R17; his counts logged".

**4. Backer. 2 lines. FAULT fixed 11 Dec; the 2 lines left are the size, DECIDED.** The size is
decided: his file still holds the v2 backer 89-7/8 x 33-7/8; ours is Brandon's r3 87-1/2 x 32-1/2
(Client A 2, "the r3 DXFs are the record"). The screw holes were 26 for Brandon's 27: the builder never
put holes along a back mid rail, as R57 says ("plus any back mid rail"). Fixed with a test first
(`case-client-a-fixes.test.ts`): a row of 7 along the drawer row's back rail (z 28) and holes up its
back centre stile (x 48), 27 in all, as Brandon's r3. `golden-cabinet.test.ts` now pins 27 for this
job (its old 26 was our own count, written before the drawer row existed; a plain case with no drawer
row keeps 26). Still open, a small one: Brandon's rows line up on the members (the back stiles, the
shelf's height); ours are evenly spaced at the same count. See "What needs you", 4.

**5. Floor. 3 lines. DECIDED.** His one 90 x 19, the full inside; ours two, 32.47 x 18-7/8, one each
side of the drawer stack, 1/4 off the sides and dividers, 1/8 under the depth, none under the
drawers. Rule: R42 (Brandon, 18 Nov). Decision: Client A 12 (10 Dec), "Keep R42; Client A's logged".

**6. Dividers. 4 lines. DECIDED.** Same place and depth (18-15/16). His stand on the floor (z 4 to
27); ours stand 1 up (z 5 to 27). Decision: DECISIONS 2026-12-08, "Divider beside a drawer bay: build
it like the others for now ... 1 in up off the floor"; logged on Client E (9 Dec) and Client B (11 Dec).

**7. Shelves. 4 lines. DECIDED.** Same length and height; his 18-15/16 deep (1/16 under), ours
18-7/8 (1/8 under). R42; Client A 12.

**8. Shelf ledgers. 4 lines (was 12). DECIDED.** His 4: front and back under each door-bay shelf, 30.97
long (2 short of the 32.97 between side and divider). Ours the same 4 since your "2 short, as R42"
(11 Dec), now matched under his bay names, plus a 17 ledger under each end (the 4 lines left). Decisions:
10 Dec "Copy earlier builds" (the end ledgers), 11 Dec "Add front and back ledgers" and "2 short, as R42".

**9. Hinges. 32 lines. DECIDED.** His 8 X-04838 placeholder barrels; ours 8 weld-on 80 mm bullet
hinges, 3 bodies each (24). R52; DECISIONS 2026-12-08; logged on Client C and Client B.

**10. Door catches. 8 lines. DECIDED.** His 4 magnet tabs on the stiles, the magnets closing on them
(z 15-1/4 to 15-3/4); ours no tabs, each magnet reaching back to the steel shelf's front edge (7/8
deeper). R59: "If a steel shelf sits behind the door, the magnet catches on the shelf." Logged on
Client E (10 Dec).

**11. Handles, names only. 0 lines (was 30). NAMES, mapped 11 Dec.** His door handles (4) and the
stack drawers' handles are unnamed bodies (Body1, Body2, Body3: the two posts and the bar); the test's
`clientAName` now names each by its box as our Stainless Handle, and all match but the top stack
drawer's 3 (group 2).

**12. The two long drawers' handles. 0 lines (was 18). UNKNOWN, decided 11 Dec: "Two handles over 30".**
His 2 handles on each 42-1/2 drawer (centres at x 15-1/2 and 36-1/2, and 59-1/2 and 80-1/2); ours
now the same: a drawer face wider than 30 gets two handles at the quarter points of its opening, 30 or
under one centred (R38's check holds both). His 12 bodies, our 12, all matched.

Check: 121 lines in the dump after the fixes (180 before), 121 placed.

---

## China hutch (92 x 23 x 48, standing on the base)

**1. Straps follow the panels. 4 lines. DECIDED.** The side panel straps, 3/16 off his. R36; as base
group 1.

**2. Top gussets. 8 lines. DECIDED.** His 3 a rail (18, 46, 74); ours 4 on the 86 rail (13-3/4,
35-1/4, 56-3/4, 78-1/4). R17; Client A 13.

**3. Backer. 2 lines. DECIDED.** Ours 83-1/2 x 45 with 24 holes is Brandon's r3 in size and count;
his file holds the v2 85-7/8 x 46-3/8. Client A 2. Note: the r3's two middle rows sit at 16 and 31
(the shelf ledgers); ours at thirds (16-1/3, 31-1/6). The compare does not see hole places. (The
hutch has no back mid rail, so the 11 Dec fix leaves it at 24.)

**4. Floor. 2 lines. DECIDED.** His 86 x 17, the full inside; ours 85-1/2 x 16-7/8. R42; Client A 12.

**5. Shelves. 4 lines. DECIDED.** His 16-15/16 deep, ours 16-7/8. R42; Client A 12.

**6. Shelf ledgers. 4 lines (was 12). DECIDED.** His 4, front and back, 84 long (2 short of the 86
inside); ours the same since "2 short, as R42" (11 Dec), matched under his shelf heights' names, plus a
15 under each end (the 4 lines left). As base group 8.

**7. Tie bolts. 0 lines (was 2). FAULT fixed 11 Dec.** His two 5/16-18 bolts run from under the base
top up through the tapped leg plate (z -1-1/2 to +1/8); ours stopped at z 0. Fixed with a test first:
ours now run to z 1/8, as his. The overlap check (4.3) excuses a bolt only where it stands square in a
hole of a plate, no wider than the hole, through the plate's thickness; moved off the hole, it still
fails (`standing-checks.test.ts`).

**8. Lights. 6 lines. DECIDED.** His 3 aluminium channels and 3 LED strips, 84 long, under the two
shelf fronts and the top. Ours unlit: you, 11 Dec, "Electrician gives them". Lit with a driver and
switch place, all 6 match (the progress test, 105 of 135).

**9. Glass. 12 lines. DECIDED.** His 1/4 wire glass 17-1/4 x 41-3/4 (angle OD - 1/4), with a diamond
wire body in each (4 glass, 4 wire); ours 3/16 plate 16-7/8 x 41-3/8 (OD - 5/8), taped and glued (4).
R61; Client A 10 (10 Dec), "3/16 plate default, other glass per job, OD - 5/8". Still open: the builder
offers 3/16 plate only (the per-job glass is not built), and Brandon is to say what Client A's was cut
to.

**10. Hinges. 32 lines. DECIDED.** His 8 placeholders; ours 8 bullet hinges (24 bodies). As base
group 9.

**11. Door catches. 8 lines. DECIDED.** His tabs at mid-height (z 23 to 24-1/2); ours on the lower
shelf's front edge (z 16.28), no tabs: 7.22 off. R59; as base group 10.

**12. Handles, names only. 0 lines (was 24). NAMES, mapped 11 Dec.** His Body1 to Body3 on each door,
named by their boxes in the test's `clientAName`; all 12 bodies match.

Check: 82 lines in the dump after the fixes (116 before), 82 placed.

---

## Fireplace tower (42 x 24 x 96)

**1. Mesh, names only. 0 lines (was 4). NAMES, mapped 11 Dec.** His "#9 Expanded Mesh - Door L
13.5625x23.875" is our "#9 Expanded Mesh 1/8 - Door L 13.5625x23.875" (and R): same size and place,
his 0.12 thick, ours 1/8.

**2. The flange. 1 line. DECIDED.** Ours adds the 1/8 x 1 flange on the left door, 25 long (z 4-1/4 to
29-1/4); his file has none. Client A 8 (10 Dec); 11 Dec "Stop the flange short", "Lap a full 1/2".

**3. Straps follow the panels. 4 lines. DECIDED.** The side panel straps, 3/16 off his. R36.

**4. The shared magnet tab, names only. 0 lines (was 2). NAMES, mapped 11 Dec.** His "... under Mid
Rail (both doors) - Tower L", ours "... under the Rail (both doors) - Door L and R": the same box.

**5. Top gussets. 6 lines. DECIDED.** His 2 a rail (12, 30); ours 3 on the 36 rail (9, 21, 33). R17;
Client A 13.

**6. Backer. 2 lines. FAULT fixed 11 Dec; the 2 lines left are the size, DECIDED.** The size is
decided: ours 33-1/2 x 91 by Brandon's formula (his v2 35-7/8 x 92-3/8). The 7 cord holes and the 15 x
5 slot are where his are (Client A 15). The screw holes were 18 for his 20; ours now has his row across
the back mid rail (z 30-1/2), 20, as his. Same cause and fix as base group 4.

**7. Floor. 2 lines. DECIDED.** His 36 x 18; ours 35-1/2 x 17-7/8. R42; Client A 12.

**8. His shelf rails. 8 lines. DECIDED.** His four open shelves sit on 1x1 rails front and back (z 30,
41-3/4, 67-3/4, 80-1/4); ours sit on angle ledgers. Client A 9 (10 Dec): "wood a per-job choice on
angle ledgers sized by R42; his rails logged".

**9. Shelf ledgers. 18 lines (was 22). DECIDED.** His 2, front and back under the door-bay shelf, 34
long (2 short of 36); ours the same 2 since "2 short, as R42" (11 Dec), now matched, and 18 more: four
under each open shelf (front and back 34, ends 16) and the 2 ends under the door-bay shelf. Client A 9;
10 and 11 Dec ledger decisions.

**10. Wood shelves. 10 lines. DECIDED.** His four open shelves 36 x 18 (the whole frame, on the rails)
and the door-bay shelf 35-1/2 x 17-15/16; ours all five 35-1/2 x 17-11/16: 1/4 off each side and
5/16 under the depth, R42's middle wood shelf. Client A 9.

**11. Hinges. 16 lines. DECIDED.** His 4 placeholders; ours 4 bullet hinges (12 bodies). No handles on
either (mesh, R13).

Check: 67 lines in the dump after the fixes (77 before), 67 placed.

---

## Wall display (84 x 12 x 36, hung)

**1. Straps follow the panels. 4 lines. DECIDED.** The side panel straps, 3/16 off his. R36.

**2. How it hangs. 6 lines. DECIDED.** His 2x1 back top rail (y 10 to 11), lagged to the studs; ours
a 2x2 rail flush with the back legs' backs (y 10 to 12), two 11 ga keyhole plates on it (x 33 to 35
and 49 to 51) and two 11 ga pads on the back legs' feet. Decisions: 10 Dec "Hanging wall cases
(kitchen 11, Client A 6)", keyhole plates, "Client A's 2x1 back rail is a logged difference"; "Where an
upper's 2x2 back top rail sits"; logged on Client B's upper (11 Dec).

**3. Top gussets. 8 lines. DECIDED.** Front: his 3 (14, 42, 70), ours 4 on the 78 rail. Back: his
none, ours 4 on the hanging rail. R17; Client A 13; 11 Dec "R17 count on both rails ... Client A's
display back without them is a logged difference".

**4. Backer. 2 lines. DECIDED.** Ours 75-1/2 x 31-1/4 (17 holes, up the five back stiles), stopping
under the hanging rail (z 1-1/4 to 32-1/2); his 77-7/8 x 34-3/8 (14 holes) to the top. R57; 10 Dec
"Hanging an upper" (the backer stops under the rail); logged on Client B's upper.

**5. Ledgers under the floor and shelves. 6 lines (was 18). DECIDED.** His 6, front and back under the
plank floor and both shelves, 76 long (2 short of 78); ours the same 6 since "2 short, as R42" (11 Dec),
now matched, plus a 5 under each end (the 6 lines left). 11 Dec "A 3/4 plank floor ... on four angle
ledgers" and the ledger decisions.

**6. Back stiles. 4 lines. DECIDED.** His one centre back stile; ours also one at each end (L, R) and
one behind each of front stiles 2 and 4: the back frame is the front's members. CG 1; DECISIONS
2026-12-09; logged on Client E, Client C and Client B.

**7. The centre back stile, names only. 0 lines (was 2). NAMES, mapped 11 Dec.** His "2x1 Back Center
Stile 30.5" is our "2x1 Back Stile 3 30.5", the same box.

**8. Wood shelves. 4 lines. DECIDED.** His 77-1/2 x 6-15/16 (1/16 under); ours 77-1/2 x 6-11/16
(5/16 under, R42's middle wood shelf). Client A 9. (The plank floor matches his.)

**9. Glass. 8 lines. DECIDED.** His 1/8 glass 15-1/4 x 29-3/4 (angle OD - 1/4); ours 3/16 plate
14-7/8 x 29-3/8. R61; Client A 10. Same open points as hutch group 9.

**10. Hinges. 32 lines. DECIDED.** His 8 placeholders; ours 8 bullet hinges (24 bodies).

**11. Handles, names only. 0 lines (was 24). NAMES, mapped 11 Dec.** His Body1 to Body3, named by their
boxes in the test's `clientAName`; all 12 bodies match. (The catches match his: no steel shelf behind
these doors.)

Check: 74 lines in the dump after the fixes (112 before), 74 placed.

---

## What could not be checked

- Hole places on the backers are not part of the body compare; they were read from Brandon's r3 DXFs
  and his tower and display DXFs by hand (a scratch script), not by a test.
- The first dump was made by the main session. The 11 Dec counts come from one build of the four
  settings after the fixes, and the tests named in the commit were run (the full suite was not, on
  this laptop's rule).
- The two long-drawer handle precedent is in the knowledge base changelog, not in R38.
