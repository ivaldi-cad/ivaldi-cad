> **History, not a plan. Do not work from this page.** `PLAN.md` is the only file that sets the order of work (Dave, 24 Dec 2026). The screen described here (look A, Workshop, the ribbon) is replaced and is not the target.

# Ivaldi CAD work list

The ordered queue of work toward the end result (`docs/END-RESULT.md`). Dave, 12 Dec 2026: "lets make sure we have a real
flushed out roadmap for the future. then we can always have something for you to be working on and developing. I shoud
not really have to prompt you to keep working." And: "we need this for our use first though."

**How to use it.** Any session with no task from Dave takes the first item marked `next` or `open` that is not `blocked`,
works it to its "done when", runs the tests for the files it changed and then the full run once, commits with the why, ticks
it here, updates `STATUS.md`, and takes the next. Items marked **Dave** need his answer or sign-off first: ask once,
batched, with a recommendation, and work on the next unblocked item meanwhile. Each step of the end result is shown to
Dave (screenshots) before the next step starts; while waiting, work the shop items and polish.

The house rules in `CLAUDE.md` hold for every item: tests before fixes, no skips, no re-blessed goldens, no invented
construction, costs on the server only, no outside accounts or installs without Dave's yes.

> **14 Dec 2026, the reset.** The order of work is the stage table in `STATUS.md` (the map). Take items only from the current stage; one item per run; a branch named `claude/<item id>-<slug>` claims it.

Status words: `done`, `next` (take this first), `open`, `blocked` (says on what), `Dave` (needs his answer).

---

> **12 Dec 2026, Dave: "Focus on the CAD program."** Take sections R (shop rule sets, Gerarden first) and D on (the sketcher, then solids, then sheet metal) before the template items in A that wait on construction answers. Customer-sheet wording and per-job details are Claude's calls in DECISIONS, not questions for Dave.

## A. Shop first (what Gerarden needs now)

These come before new CAD tools whenever they are unblocked: the shop uses Ivaldi today.

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| A1 | Switch on the bar template (`case.bar@1`) in the app, the command and the connector | Client C's v8 builds from the switched-on template; a bar shop drawing set made and checked against the golden drawing; Dave looks at the set | done (12 Dec); Dave to look at the set |
| A2 | Conference table: border, spacers, rivets and screws finished | The half-built parts named in STATUS build, are on the cut and buy lists, and the conference golden still passes | Kyle (the top border section, bolt sizes and archway spacers; DECISIONS 11 Dec, proof 4) |
| A3 | Hatches and locks on case goods | Built from the house docs (ask Dave where they do not decide); a test per hatch and lock | Dave (construction) |
| A4 | Shelving template | Built from the house docs; first design signed by Dave | Dave (construction) |
| A5 | Vanity header name | The app header says "Vanity" for the vanity wall, not its template's name | done (found built 12 Dec: Dave's pick 6, `shownName` in core `catalogue.ts`, tested in core and the browser) |
| A6 | Full app QA (the qa skill), every finding fixed with a test first | A dated QA report in `docs/`; every high and medium finding fixed | report `docs/qa/2026-12-12-qa-report.md`; core and shop fixed; app Round A and Round 2 merged (12 Dec); Round B done and merged (13 Dec), its final review fixed |
| A7 | Speed limits as tests | Load size, build time and memory limits that fail the run when crossed | done (12 Dec): `tests/speed-limits.test.ts`. Size limits reworked 13 Dec (DECISIONS): first open under 600 KB compressed (356 KB today), tools load when first used; the tests switched at the Round B merge (13 Dec), splitting the page stays H0 task 1 |
| A8 | Old-job importer: released Fusion jobs in as designs | Three released jobs import and match their cut lists; the rest listed with why not | Dave (which jobs) |
| A9 | Shop drawing sets for the leg tables and the rest of the types | Each type has a set laid out; Dave signs one of each | leg tables done (12 Dec; Dave to sign one); every type with a template now has a set except the platform bed (no house drawing to follow yet) |
| A10 | Quoting in the program (server only) | A quote made from a design on the server; prices never in the browser bundle (the bundle test proves it); the quote gate's four checks run; dated, sourced rates from Dave | Dave (real rates) |
| A11 | Work from any computer (Dave, 13 Dec 2026: "I should be able to work from what ever computer i am at") | The whole test run, renders included, passes in a cloud session with nothing from Dave's laptop; release needs no PC run | Blender done (13 Dec): 4.5.10 in the cloud setup (only with this repo, 26 s on a fresh container, BLENDER set); all 25 render tests pass in the cloud, and the first run found a real fault, fixed (7fe8e44). Still to do: the design agent folder reachable from the cloud, then the Windows path tests made to run on Linux. The cloud tests that read past jobs need that folder; the knowledge skill's copy of the index has no tools/precedent.py, so it cannot stand in. Two ways: a private GitHub copy (Dave asks for it), or his desktop serving CodeBase to cloud sessions (13 Dec: DESKTOP-PA9I6HG lists CodeBase for Remote Control but does not offer it to the cloud; the usual causes are an old Claude app on that PC or cloud sessions not allowed to run commands there). Fusion stays on a Windows computer until the shop proves Ivaldi. A repo rename is done on github.com, which works from any browser |
| A12 | Ivaldi's own photo renderer replaces Blender (Dave, 13 Dec 2026: "this should be a stand alone product when complete") | Approval renders made inside Ivaldi with no other program installed; Dave picks them over today's Blender renders side by side, as he did over Fusion's in Phase 4; then Blender leaves the code, the tests and the cloud setup | built on Cycles, the renderer inside Blender (Apache 2.0, builds on its own: github.com/blender/cycles), so the quality Dave picked stays and Blender goes (Dave, 13 Dec 2026: "Blender does have great rendering"); its libraries' licences checked in the sweep (A13); after A13 |
| A13 | Open-source sweep (Dave, 13 Dec 2026: "we should be taking whatever is open source to make our build easy and fast") | For every open item from D on, the open-source library that saves the most work, its licence (MIT, BSD, Apache, ISC built in; LGPL as a separate library; never GPL), size, speed measured on our own pieces, and fit; anything that would slow us down is marked to be rebuilt faster (Dave, 13 Dec 2026: "if anything slows us down, then rebuild it faster"); and whether it can become ours (Dave, 13 Dec 2026: "This all should be ours when we are done"): permissive code taken in as our own copy, LGPL only where nothing else will do and marked not ours yet, with what replacing it would take; written to `docs/open-source.md`, read before each item is planned. The sketcher solver (D3) first: small enough to own, so our own solver unless the sweep finds a permissive one worth taking | next in the core slot, after D2 merges and before D3 is planned |
| A14 | Code a careful engineer would sign (Dave, 13 Dec 2026: "make sure our codebase is following best practices, we don't want 'ai slop code'") | A written standard (`docs/code-standards.md`); ESLint with typescript-eslint's strict type-checked rules, knip (unused files, exports and packages) and jscpd (copied code) in every test run, failing it on a new slip; the type checks tightened (unused names and parameters refused); a whole-codebase audit against the standard, each finding checked by a second reviewer, then fixed or recorded with why; the biggest files split by job (case-goods.ts 2259 lines, checks.ts 1608, drawn.ts 1088, cli index 1031, main.tsx 902); every golden and test unchanged by the clean-up | next: first in the core slot after D2 merges, before the A13 sweep; the app's code is audited inside H0, which rewrites most of it |
| A15 | Next-generation CAD: find the pain points and fix them (Dave, 13 Dec 2026: "This is going to be the next generation of CAD and tools like it. We want to also be extremely innovative. Find the pain points and fix them. Feel intuitive.") | `docs/PAIN-POINTS.md`: what people who use Fusion, SolidWorks, Onshape, Inventor, FreeCAD and the like say slows them down or loses their work (forums, issue trackers, reviews), ranked by how often and how badly, each with its sources checked by a second reviewer; Ivaldi's answer to each, new where nobody has one, judged for value to a fab shop and for being buildable; each answer placed in a worklist step; the intuitive ones feed H0's screen design, which is checked against them with screenshots | next: first in the app slot after Round B merges, then H0 builds on it |

## B. End result, step 1: draw a plate (finish it)

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| B1 | Drawn plates in the design file, the cut list, the weight, the laser files, the checks, the save | Tests in core, shop, geom, server and the browser | done (12 Dec) |
| B2 | The ribbon's Sketch group, the sketch panel with typed fractions and sums, the live sketch with its sizes, "Make it a part", the timeline step | Browser test draws, refuses, makes and saves a plate | done (12 Dec) |
| B3 | Show Dave step 1 (screenshots in `docs/showcase/`) | Dave has seen it; his notes are in DECISIONS | Dave |
| B4 | Pick a plate in the 3D view and edit it from there (right-click "Edit sketch") | Browser test | done (12 Dec) |
| B5 | Drawn plates on the shop drawing set: a detail view of each with its sizes | A drawn plate shows on the set with its outline, holes and slots dimensioned | done (12 Dec): a sheet after the cut list, each plate flat as the laser cuts it |
| B6 | Wood plates (a panel of 3/4 walnut and the like) drawn the same way, out to the wood list | Wood stock offered; wood list line; grain asked | done (12 Dec): every wood's 3/4 panel and butcher block in the Material list; the grain asked; on the wood list, the plate sheet and the STEP; a plain rectangle for now |
| B7 | A design that is only drawn parts (no template): "New, from scratch" | A blank design saves, builds, checks and exports | done 12 Dec |
| B8 | Holes by size names the shop uses (1/4-20 tapped, 3/8 clearance) and hole patterns (a row, a grid, a bolt circle) | Tests; the laser file is right | patterns done (12 Dec: a row across or up, a grid, a bolt circle, from hole 1); named sizes wait on Kyle (what the laser cuts for a tapped or clearance hole) |
| B9 | Outline shapes beyond the rectangle: notches, chamfered corners, a free polygon of lines and arcs | Laser file and thin-web check right for each | done (12 Dec): chamfers, square notches, and a free outline drawn corner by corner, any corner rounded with a true arc |

## C. Step 2: draw a member

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| C1 | A member drawn as a line between two points with a profile (tube, angle, channel, strap from the stock list) | It is a linear part on the saw list, in the weight, in the checks | done (12 Dec): "Draw a member" on the ribbon, a Members tab; from and to typed, the length shown, turned a quarter at a time; saved with the plates; on the saw list, the weight, the checks and the STEP |
| C2 | End cuts: square, 45 mitre, and the long-point side picked | Saw list shows the cut code and long-point length to 1/16 | done (12 Dec): each end square or 45 with its long point on the top, bottom, left or right; "From end" and "To end" in the Members tab; 45/45, 45/90 and the LP length on the saw list |
| C3 | Snap a member's end to another member's end or face | Browser test | done 12 Dec |
| C4 | Frames from a sketch: draw a rectangle and get four mitred members | Test against a template-built frame of the same size | done (12 Dec): "Draw a frame" in the Members tab; a 25-1/2 x 36 rectangle gives the bar's door frame member for member (place, length, ends, weight) |

## R. Shop rule sets (Dave, 12 Dec 2026)

Dave: "Remember a flushed out CAD and Sheet metal program is our goal here. We just want our other features too. The rules for the shop should get loaded like a set of pass fail rules. But should be built in a way that is a different shop wanted to use this software or a dev wanted to, they could load their own rules into it. Right now making everything work for the Gerarden Fabrication stuff is top priority, and we can test other rule sets for fake test user shops later."

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| RS1 | Map every shop-specific number and check in the engine (constants, house checks, laser and saw limits, the word filter, the templates' construction rules) | A dated list in `docs/` of each, where it lives and which rule it is | done 13 Dec 2026: `docs/rules-map.md` (merge ac6971d) |
| RS2 | A rule set format and loader: each rule an id, plain-words name, pass or fail with a reason, its numbers with source and date; a shop picks its set | Gerarden's set is the default and every golden still passes unchanged | done 13 Dec 2026: the loader and Gerarden's set (merge 56fc1ff), its review follow-ups and two merge faults fixed test first (8c24cd4); full run 1189 tests, 1158 passed, 31 failed (all PC-only), 0 skipped, every golden unchanged |
| RS3 | The engine reads Gerarden's rules from the set, not from constants spread through the code (step by step, goldens green at each step) | No shop number left hard-coded outside the set; a test proves it | step 1 under way: merged 14 Dec 2026 (PR 33): the scanner `tests/rules-hardcoded.test.mjs` pins the counts, and the typed copies of PANEL_UNDER, STRAP_UNDER, BOARD_W, GROMMET_HOLE_D, STRAP_W, PANEL_T and SLIDE_PLATE_T and _H read the set; CASTER_PLATE_T joins the set and the caster check reads it (in review 14 Dec 2026, branch `claude/RS3-caster-plate-t`). Left for step 1: the 1/2 drawer-row slack gets its own name, the keyhole, leg-table and slide-length copies |
| RS4 | A fake test shop with its own set (other laser size, other bend table), loaded from a file | The same design passes for one shop and fails for the other, each saying why | later (after Gerarden's set is done) |

## D. Step 3: the sketcher grows up

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| D1 | Sketch on any flat face of a part (pick the face) | The plate sits on that face without typed coordinates | done 13 Dec 2026: Pick a face in the sketch panel, faces square to the room; reviewed, 9 review faults fixed test first (merge 1d45786). A leaning face is refused in plain words; it waits for sketches on any plane |
| D2 | Lines, arcs, circles, rectangles, slots, polygons, fillets in a sketch | Each a test | core in (plan 1, 13 Dec 2026); on screen: Line and Rectangle done 15 Dec 2026 (two clicks, on a point or snapped to 1/16 in); circle, arc, slot, polygon, fillet next |
| D3 | Locks (constraints): horizontal, vertical, equal, parallel, square, coincident, tangent, symmetric, fixed; sizes as locks | A solver; the sketch says which points are still loose and names locks that fight (SolveSpace and Dune 3D ideas, `docs/best-of-cad.md`) | solver done (PR 17); on screen 14 Dec 2026: locks listed in words, add and remove, fights named in an alert (picking ids on the drawing waits for the drawing tools) |
| D4 | One size tool that guesses the size you want; type sizes while drawing (FreeCAD 1.0 ideas) | Browser test | Size tool on screen 14 Dec 2026 (click a line, circle or two points; it offers the size; Enter locks it, and the drawing moves to meet it); typing sizes while drawing waits for D2 on screen (the drawing tools); everything else in D4 is done |
| D5 | Named sizes (parameters) and a table of them, usable in any size box | A changed named size rebuilds every feature that uses it | core done 14 Dec 2026 (`packages/core/src/sizes.ts`: formula reader, named sizes, rename, delete, plates and members; template settings as formulas and the Sizes table on screen (add, rename, delete, edit, saved with the version) done 14 Dec 2026, `packages/app/src/sizes.tsx`; sketch locks and extrude distance as formulas wait for the sketcher lane, the crash-rescue copy holds sizes too). Design: `docs/superpowers/specs/2026-12-13-sizes-timeline-design.md` |
| D6 | The feature timeline: every step listed, roll back, edit an early step, reorder | Editing an early sketch rebuilds the rest; a broken later step says why in plain words | core step list done 14 Dec 2026 (`packages/core/src/steps.ts`: broken, off, waits, `canMove`); check rows done 14 Dec 2026 (a broken or waiting step FAILs and a turned-off one is N/A, on the screen's Checks tab and in `ivaldi check`; shop files refuse a broken step by name); roll-back marker on screen (PR 15); on screen 24 Dec 2026: move a step earlier or later, turn it off or on, and add a step at the marker, all kept through Save and reopen (Combine is still added at the end only, its button is off while rolled back). Design ready (same file as D5) |
| D7 | Outside sketch-solver library | Only with Dave's yes (outside software) | Dave |

## E. Step 4: solids

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| E1 | Extrude a sketch (new part, join, cut) | STEP export opens with the right solid; mass right | done in `packages/brep/src/features.ts`, 14 Dec 2026 (replicad's own operations, a test per feature) |
| E2 | Revolve, fillet, chamfer, combine (join, cut, intersect), hole feature | A test per feature | done in `packages/brep/src/features.ts`, 14 Dec 2026 (replicad's own operations, a test per feature) |
| E3 | Sweep, loft, shell, pattern (row, circle, along a path), mirror | A test per feature | done in `packages/brep/src/features.ts`, 14 Dec 2026 (replicad's own operations, a test per feature) |
| E4 | Measure, section, interference on modelled solids | Same checks as template parts | engine done in `packages/brep/src/measure.ts`, 14 Dec 2026 (volume, area, box, centre; a section's area and box on any plane; overlap volume and box; a test each against a hand-worked number). On screen (14 Dec 2026): the steps panel shows the part's volume, area and box and a cut face at a height (server `/api/timeline` returns `measure` and `section`). Interference between two parts on screen, and the template checks using these, are open |
| E5 | Parts written as code with selectors ("all vertical edges"), for the command line and the connector (build123d and CadQuery ideas) | The connector builds a modelled part from words | engine done: `partFromWords` in `packages/brep/src/words.ts` (box, cylinder, hole, fillet, chamfer, shell as sentences), 14 Dec 2026. The command and connector tool that call it, and richer selectors, are open |

## F. Step 5: sheet metal

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| F1 | The shop's bend rules: inside radius and allowance per material and thickness | A bend table in the rule set: standard published K-factor and bend allowance per material and thickness (inches), each dated and sourced, every value editable by the shop; an optional "calibrate from a test bend" note for when the shop bends a test part and types the measured flat | next (14 Dec 2026, Dave: Kyle has no bend table, so Claude starts from published defaults; not blocked) |
| F2 | Flange, bend, hem, jog, relief and corner treatments | A test per feature against the bend table | open, design ready (`docs/superpowers/specs/2026-12-13-sheet-metal-design.md`, core after E1): the engine is built and tested against the made-up RS4 test shop table; Gerarden sheet metal parts are refused in plain words until Kyle's table (F1) is in (Claude's call, 13 Dec 2026) |
| F3 | Flat pattern, live beside the folded part and the bend table (Onshape idea) | The flat size matches a part the shop has bent | open with F2 on the test table; the check against a bent part waits for F1 |
| F4 | Bend lines, bend angles and up or down on the laser DXF (FreeCAD SheetMetal idea) | Kyle reads one and says it is right | open (after F1) |
| F5 | Every flat pattern of a design laid out for nesting | ProNest takes it | open (after F1) |

## G. Step 6: surfaces

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| G1 | Surface extrude, patch, loft, trim, stitch, thicken | A test per feature; STEP opens | open |

## H. Step 7: every screen

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| H0 | The screen looks and works first-rate (Dave, 13 Dec 2026: "make the UI awesome too!"): look A from `docs/END-RESULT.md` (ribbon with icon over word, view cube and view bar, parts tree with checks, right-hand tabs, the timeline), one design language in light and dark, clear hierarchy, calm spacing, icons, feedback on every action | A design pass from screenshots of every screen in light and dark at 1400 x 900 and 683 x 728, a written design checklist, each change with a browser test, before and after screenshots in `docs/ui/` | next (in the app slot, after app QA Round B) |
| H1 | Tablet shop view: a job's drawings, cut lists and 3D, big touch targets, works offline | Kyle or Brandon uses it on the floor | open (can start early) |
| H2 | Phone viewer: look at a piece and its cut list | Browser test at phone size | open |
| H3 | Desktop app for Windows and Linux (a wrapper around the same app) | Needs Dave's yes (outside software) | Dave |
| H4 | Headless and the web service: build, check and export over an API, for the bed configurator | The configurator's calls answered; no cost leaks | Dave (hosting) |
| H5 | Security fixes 1, 2 and 6 from `docs/security-review-2026-12-12.md` (sign-in, host checks, queue limits) | Before anything is hosted | fix 6 done (13 Dec): one shop and one render at a time, the server answers while shop files are made; fixes 1 and 2 wait on Dave (a host and a sign-in service), before H4 |
| H6 | Whole-room builder on the furniture site (Dave, 14 Dec 2026): pick a starting card per piece (bed, media center, end tables, cabinets and the rest we offer), change it inside the house rules, put the whole room in one cart; pieces in a room share wood, steel and finish | Two pieces in one cart build, check and price through H4; a change outside the rules is refused and points the customer to a custom quote | after H4 and the bed site |

## I. Step 8: ready for others (only after Gerarden's own use is proven)

| # | Item | Done when | Status |
| --- | --- | --- | --- |
| I1 | Accounts, roles, each customer's designs private | Security review passes for hosting | open (late) |
| I2 | Help, short guides, a feedback button that attaches the design | | open (late) |
| I3 | Import from other CAD (STEP in, DXF in) | A STEP part comes in as a solid | STEP half done (`stepIn`, brep); DXF half done (`dxfIn`, brep: lines, arcs, circles, bulge polylines) |
| I4 | Pricing models workshopped with Dave (pay once with updates; usage plans for developers) | Dave decides near launch | Dave (later) |
| I5 | Trademark clearance before customers see the name | Dave's call | Dave |

## J. Later

- CAM (machine toolpaths), after the CAD steps (Dave, 12 Dec).
- Stress checks, after sheet metal.
- Mac, when we sell.
- Our own AI model, trained on the design record (roadmap stage 3 to 4).

## Always, alongside

- Keep `docs/roadmap.html` and the PDF current when a phase or decision changes (the PDF is rebuilt on Dave's PC).
- Keep `docs/fusion-parity.md` ticked as tools land, and `docs/best-of-cad.md` ideas placed in the steps above.
- Keep the erganegroup.com handoff (`docs/showcase/erganegroup-ivaldi-handoff.md`) current with each step.
