# Client D's console drawings: ours against his r7

For Dave. 8 Dec 2026 (chunk 5f).

## The short version

- **Ivaldi CAD now makes a console's shop drawing set and customer approval set**, laid out as
  Client D's Mae media console r7 set: cover, the front at 1:5, the left side at 1:5 with the
  back at 1:6, the cut list. `ivaldi shop` makes both for any console.
- **Every dimension on his sheets 2 and 3 is on ours**: the same value, in the same view, on
  the same side, at his text size (12.07 pt). On sheet 2 each sits within 4 pt of his
  (the exceptions are items 1 and 2 below). On sheet 3 ours are within 40 pt across and 25 pt up and down, because
  he placed that pair of views by hand (item 3).
- **One real gap found and fixed**: his cut list buys 10 #10 self-tapping screws for the
  backer. Ours cut the 10 holes but never bought the screws. They are now on Kyle and Tone's
  list, one a hole (case-goods-common.md: the backer is screwed on with self-tapping screws
  into the rails and dividers).
- **The differences below are proposed lines for `goldens/KNOWN-DIFFERENCES.md`.** None is in
  that file: a line goes in only with your dated OK.

## 1. Sign the golden

`goldens/drawings/Client D - Mae Media Console v3 - Shop Drawing r7.pdf`, copied unchanged
from `G:\My Drive\Gerarden Fabrication\Metadata\Shop Drawings\` on 8 Dec, never edited.
SHA-256 `1ce038004c38304863ffda58a1dc7be4ed179397621149191e5fbf5453ba0a18`.

Checked before it went in: no phone number, email, street address or web address anywhere
in it (its text, the two notes pictures, the two cut-list pictures and the cover).

To sign: open it and say "signed" with the date. Until then its README row says "awaiting
Dave's sign-off".

## 2. What matches, and the test that holds it

| Sheet | His r7 | Ours | Test |
| --- | --- | --- | --- |
| 1 | Cover picture 1649 x 940, white, no shadow, from the front-left, centred on the sheet | The same size, place, background and view (fitted to his picture's outline: 0.993 overlap; his corners within 4 px) | `drawings/test/cover.test.ts` |
| 2 | Front at 1:5 with 10 dimensions: 57, 17-1/4, 15-3/4, 55, 18, 13, 11-1/4, 4-3/4, 4-1/2, 2 | The same 10, the same values and sides; line ends within 4 pt, lines within 12 pt | `drawings/test/cases.test.ts` |
| 3 | Left side at 1:5 (20, 1-1/2, 18, 2) and back at 1:6 (12-1/4, 48-1/2, a 2" cord hole on a leader) | The same, the same scales; the side on sheet 2's floor line, the back's middle level with the side's, as his | `drawings/test/cases.test.ts` |
| 2, 3 | Title block: SCALE 1:5 on both, SHEET n/4, DRAWN, date, project | The same text within 1.5 pt of his | `drawings/test/shopset.test.ts` |
| 2, 3 | Dimension text | The same numbers at the same 12.07 pt, nothing extra | `drawings/test/shopset.test.ts` |
| 4 | Cut list | STEEL, LASER, STRAPS, WOOD, HARDWARE, PER CONSOLE | `drawings/test/shopset.test.ts` |

Never a dimension to a shelf (R78): shelf heights go in the notes with "Shelf ledgers: to
come". Tested with shelves in two bays.

## 3. Differences (proposed for KNOWN-DIFFERENCES, not logged)

| # | Where | His r7 | Ours | Proposal |
| --- | --- | --- | --- | --- |
| 1 | Sheet 2, the door's box heights (4-3/4, 4-1/2) | On a line 9 pt right of the floor-to-rail 2 | On the same line as the 2 | Accept: a drafting choice; the values and side match |
| 2 | Short dimensions (sheet 2: the 2; sheet 3: the 1-1/2 and the 2) | Arrows outside, the text past the top end of the dimension | Arrows outside, the text centred between them, as on every other dimension | Accept. Or we can teach ours his placement (an hour) |
| 3 | Sheet 3, where the two views sit | Side view 60 pt from the left of the frame, back view 24 pt from the right, almost touching their dimensions between | Equal room left, between and right: our side view sits 34 pt left of his | Accept: he dragged them; ours follow one rule |
| 4 | Sheet 3, the backer's 48-1/2 | 10 pt under the floor line | One dimension offset (26 pt) under, as every dimension under a view: 21 pt lower | Accept |
| 5 | Notes, sheets 2 and 3 | Pictures of his own notes, with rule codes and sizes: tube gauge and cuts (90/90, 45/45), face frame 1" behind the legs, mesh and walnut panel sizes, hinges, door catch, top and gussets; backer screw and cord hole places, side, floor and divider sizes, the finish, "Ships by semi with lift gate: crate it." | Real text: the template's notes split as his (frame, top, doors and drawers on sheet 2; inside, shelves, the back's scale and "Cut list on sheet 4" on sheet 3), first line the overall size and BUILD QTY as the bed sets. His sizes and cuts are on our cut list | Accept, with the finish line and the crate note as question Q2 |
| 6 | Cut list (sheet 4) | Pictures; WOOD lists each panel whole (door walnut panel 10-3/8 x 4-1/8) with its board split in the notes; HARDWARE ends "Crate: semi freight with lift gate" | Real text; WOOD lists the boards by size; no crate line | Accept the boards. The door boards (3/16 + 5 + 5 + 3/16 against his 2-11/16 + 5 + 2-11/16) are already logged with your OK ("R48a as written") |
| 7 | Cover picture | Fusion's textured render: wood grain, the mesh's diamonds, hinges and handles, black steel | Shaded colours, the mesh a plain dark panel, no hinges or handles (the cover draws solid parts only), Permalac steel dark grey | Accept for now. Hinges and handles on the cover are a short job if you want them |
| 8 | Title | "Client D - Etsy Mae Media Console 57x20x17.25 v3" | Customer - item version, from the design file | Not a drawing difference: the title is whatever the design names it |

## 4. Your decisions

**Q1. Item 2, the short dimensions' text.**
a) Accept ours, centred (recommended: the shop reads them either way).
b) Teach ours his placement, past the top end.

**Q2. Item 5, the two notes ours do not carry.**
a) Add a finish line to the console notes from the design ("Finish: steel raw, Permalac
   satin. Walnut: Jacobean Oak stain + clear"), and leave shipping off the drawing because it is
   decided job by job (recommended).
b) Add both, with shipping as a setting on the design.
c) Leave both off.

**Q3. Item 7, the cover.**
a) Accept the shaded cover (recommended: it shows the console as built).
b) Draw the hinges and handles on it too.

## 5. The customer approval set

The console's own SPECIFICATIONS and PLEASE CONFIRM are written from what it builds, in the
words and order of the shop's case-good approval sets (Client E's coffee bar, 15 Nov): the
overall size, the top, the fronts, slides and handles, shelves, sides and back, the finish;
then numbered confirms (overall size, bays left to right, the open bay's width for the
equipment, shelf heights, the finish). For Client D's they read, for example, "2 doors, each a black
walnut panel below a steel mesh panel; an 18" open bay between." A design's own
`drawing.customer` still wins. Nothing a customer should not see gets through (no rule codes,
gauges, cuts, brands, holds or money): tested.
