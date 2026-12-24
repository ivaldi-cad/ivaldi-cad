# Client C's pipe shelves: the golden, and where it leaves the house

For Dave. 8 Dec 2026 (shelving, prep.md order 10). This is a draft: nothing here is in
`goldens/KNOWN-DIFFERENCES.md`. A line goes in only with your dated OK.

## The short version

- **Client C's pipe shelves, bookcase and drink rail v7 are in as a golden, copied unchanged.** The
  geometry (169 bodies) and the 3-sheet shop drawing were checked byte for byte against the Drive.
  Your sign-off is question 1.
- **It is all bought pipe.** 3/4 black iron pipe and fittings, threaded snug, no weld, flanges
  screwed to the wood and the wall. There is no steel tube, plate or laser part in it.
- **The model is the order list.** Every fitting and nipple is its own body with its part
  number, and the counts match the drawing's order list line for line: 75 flanges, 15 elbows,
  7 tees, 57 stock nipples and 6 nipples cut and threaded at the local supply house.
- **Measured and holding:**
  - every shelf sits on a flange at each post, with a flange on top, and no pipe goes through the wood;
  - posts and uprights stand 2" in from the shelf ends;
  - every nipple is a length the supplier stocks, or is named cut and threaded;
  - the pieces sit where the drawing's notes put them.
- **Nothing is built yet.** The house shelving doc builds shelving from steel tube (posts and
  rails, wall standards and arms, a drink rail on brackets). It says nothing about pipe. So how
  to build pipe shelving is question 2, and I have not invented it.
- **One small modelling note.** The four 11-7/8 liquor risers are modelled 11.87 long (0.005
  short, under 1/64). The shelves are still 16-1/2 apart. Nothing to fix.

## The questions (my pick first)

1. **Sign the golden.** This is the pipe set as released with Client C's bar on 19 Nov.
   - **a) (my pick)** Sign it as copied.
   - b) Wait until the shelves are installed, in case the installer changes anything.
2. **Pipe shelving as a house template.** The pipe was Client C's own spec ("3/4 black pipe with
   floor flanges instead of square tube", v5). The house doc builds shelving from tube: a 1x1 post
   frame for bookcases (R42a), 2x1 wall standards with 1x1 arms for wall shelves, and a drink rail
   on 2x1 brackets.
   - **a) (my pick)** Add pipe shelving as a template, built the way Client C's job settled it:
     - 3/4 black iron, Bluefin from SupplyHouse;
     - every shelf between a flange below and a flange above, never pipe through the wood;
     - stocked nipple lengths only (close, 2 to 12 by 1, 14, 16, 18, 24, 30, 36, 48, 60, 72),
       and any other length cut and threaded at the local supply house and named so;
     - flanges screwed to the wood (#10 x 3/4 pan head, 4 a flange);
     - the installer screws the wall and ceiling flanges into studs and beams.

     The house tube shelving stays the default.
   - b) Keep pipe a one-off. Build only the house tube shelving.
3. **Who orders the pipe and fittings.** Your 7 Dec answer was that Brandon orders bought parts
   (fittings included), with pipe fittings to be confirmed when this template is built. Client C's
   v7 order list says "order list to Kyle", and it was drawn on 19 Nov, before that answer. All
   the pipe here is nipples (bought, some cut and threaded locally), so it is all fittings.
   - **a) (my pick)** Brandon orders pipe and fittings, as your 7 Dec answer says. Kyle's v7
     order stands as it was.
   - b) Kyle orders pipe and fittings, as v7 did.
4. **Shelf thickness and wood.** The bookcase shelves and the drink rail are 1-3/4 butcher block
   (Client C's drawings); the liquor shelves are 1-1/2. The house shelving doc says open shelves are
   1-1/2 butcher block. Your 8 Dec answer made a solid slab the standard top for case goods, and
   it did not say whether shelves follow.
   - **a) (my pick)** Shelves stay 1-1/2 butcher block, as the shelving doc says. Thickness is a
     per-job setting, so Client C's 1-3/4 is named on her job.
   - b) Shelves follow the tops: a solid slab of the panel wood by default, butcher block by name.
5. **The drink rail.** The house drink rail (your 11 Nov "old design") is a walnut rail on 2x1
   brackets with 1/4 wall plates, no back rail, and brackets on 16" centres so they hit studs.
   Client C's is pipe braces at 21" centres (x 185, 206, 227) with a pipe gallery on the back and
   both sides. Your v6 note was that the installer finds the studs.
   - **a) (my pick)** The house drink rail stays as the shelving doc says. A pipe drink rail,
     with or without a gallery, is part of the pipe template, and its braces go where the
     installer's studs are.
   - b) Pipe drink rails also keep the 16" centres.
6. **The house tube shelving: build it now from the doc, or wait for a golden?** The shelving doc
   decides the tube way (the 1x1 post frame for bookcases, R42a; 2x1 wall standards with 1x1 arms
   and gusset ears; the drink rail on 2x1 brackets at 16" centres), and names built pieces (three bookcases,
   one set of floating shelves and the showroom bookcase). None of them is in the shop's geometry exports, so there is nothing
   to test a template against, and nothing deploys until every golden passes.
   - **a) (my pick)** Wait for a golden. Export one built tube piece to `_geometry` (the Client T
     bookcase v2 or Client C bookcase v3, which has the post frame, the wall standards and the
     drink rail in one job), and I build the template against it the same day.
   - b) Build it from the doc alone now, tested against the doc's numbers, and check it against a
     golden when one is exported. Faster, but the first real check comes later.

## What is not checked

- The weight. Bought parts carry no weight yet, and the export has no materials.
- How the flanges are screwed to the wood and the wall (the drawing names the screws, the model
  has none).
- The overlap check. Pipe threads into the fittings, so the boxes overlap by design (about 1/2
  at each end).
