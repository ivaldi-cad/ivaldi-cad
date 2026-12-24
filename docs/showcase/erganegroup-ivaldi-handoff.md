# Ivaldi CAD on erganegroup.com: handoff for the showcase page

> **24 Dec 2026:** the screen and mock-ups named here (look A, the ribbon) are replaced and are not where Ivaldi is heading. Do not use `a-ribbon.png` as the target. New pictures come once Dave picks a screen.

For whoever builds or updates the Ivaldi CAD page on erganegroup.com. Written 12 Dec 2026, brought up to date 13 Dec 2026, from the project's own records
(`docs/END-RESULT.md`, `docs/roadmap.html`, `docs/best-of-cad.md`, `STATUS.md`, `DECISIONS.md`). Dave Williams (COO)
approves the page before it goes live.

## Read first: what must never appear on the page

- **No customer names**, job names or addresses. Every real job in the project is a customer's. Use only the pictures
  listed below as safe.
- **No prices, costs, rates or margins**, and no pricing plan. Pricing is not decided (Dave, 12 Dec: "we can workshop
  pricing models when we get closer to launch").
- **No staff names beyond Ergane Group itself**, no shop addresses, no internal file paths, no supplier names.
- **No promise of a date or of availability.** Ivaldi is in use inside Gerarden Fabrication only. Fusion is still the
  tool of record for released work until every check passes and Dave signs off.
- **The name:** a free trademark search found no live "Ivaldi" mark on software, but a lawyer's clearance is worth having
  before customers see the name (`docs/phase8/trademark-search.md`). Dave decides whether the page goes up before that.
- **No em dashes** anywhere in the page copy (house style).
- No Autodesk or Fusion logos, screenshots or icons. Naming Fusion in plain text as the tool we are replacing is fine if
  Dave agrees.

## The one-liner

**Ivaldi CAD: light, fast, parametric CAD built by fabricators, for fabricators.** Start from a proven design or draw from
scratch; get shop drawings, cut lists and laser files that are right the first time.

Shorter, for a card: *CAD that knows how the shop builds.*

## What it is (page copy, ready to use)

Ivaldi CAD is a browser-based CAD program built inside a working steel and wood furniture shop. It started as the
replacement for the general-purpose CAD we used for furniture, and it is growing into a full CAD program for design and
sheet metal.

- **Templates that know the craft.** Beds, consoles, cabinets, tables and more come as proven templates. Change a size
  and every part, joint, drawing and cut list follows.
- **Draw from scratch too.** Sketch a plate on the front, top or side or on the face of another part, add holes, slots
  and rows of holes, type sizes in inches or fractions, and it becomes a real part: on the cut list, in the weight, and in
  the laser file. Draw a steel member as a line with a tube or angle profile, mitred ends and all, and it goes on the saw
  list; draw a rectangle and get the four mitred members of a frame.
- **The shop's rules, checked on every change.** Every build is checked against the house rules, with the numbers shown:
  nothing floats, nothing collides, every part is named with its size.
- **Your shop's rules, not ours.** The rules load as a set of pass or fail checks, each with its numbers and where they
  came from. Gerarden Fabrication's set is the first; another shop's set loads the same way.
- **Shop files out, ready to use.** Shop drawing sets, saw lists to the 1/16, laser DXF files with the part list for the
  nesting software, STEP and 3D files, and photo-like renders.
- **Fast.** A piece rebuilds in milliseconds while you type. The app loads in under a megabyte.
- **Every version kept, with who and why.** Compare any two versions and see exactly what changed.
- **Built for AI.** It can be driven in plain words through a Claude connector today, and the design record is being kept
  so one day our own model can run it.

## Where it is today (honest status, 13 Dec 2026)

| Area | Status |
| --- | --- |
| Furniture templates (beds, consoles and case goods, cabinets, conference and leg tables) | In use in the shop; every reference job matches |
| Shop outputs (drawings, cut and saw lists, laser files, STEP, renders) | Built and proven against our previous CAD's output |
| Rule checks on every build | Built |
| Draw a plate from scratch (the first free-modelling tool) | Built 12 Dec 2026, step 1 of the end result |
| Draw a steel member, with mitred ends, snapped ends and frames | Built 12 Dec 2026, step 2 |
| Sketch on the face of a part; the sketcher's lines, arcs, circles, polygons, slots and fillets | Sketch on a face built 13 Dec 2026; the new sketch tools are built in the engine and come to the screen next (step 3) |
| Shop rules as a loadable set | Built 13 Dec 2026 |
| Locks and constraints, solids, sheet metal, surfaces | On the roadmap (below) |
| Desktop, tablet, phone and web service versions | On the roadmap |
| Available to other shops | Not yet; Gerarden Fabrication first |

Suggested page wording: *"In daily development at Gerarden Fabrication. Not yet available outside the shop."*

## Where it is heading (the roadmap)

### The end result

A **full-featured CAD program for design and sheet metal**: every design and sheet metal tool a professional CAD program
has, plus surfaces, with the furniture templates kept alongside. It runs on **Windows, Linux, in the browser, on a tablet
and on a phone**, headless (no screen) for automation, and **as a web service** that websites and other programs call.
Machine toolpaths (CAM) come one day, after the CAD. Quoting is done inside the program.

### The order of work (each step shown and signed off before the next)

1. **Draw a plate:** outline, holes and slots, out to the laser. *Built.*
2. **Draw a member:** a line and a profile (tube, angle, channel), out to the saw list. *Built.*
3. **The sketcher grows up:** sketch on any face of a part, locks and constraints, typed sizes, a feature timeline. *Started.*
4. **Solids:** extrude, revolve, fillet, chamfer, combine, then sweep, loft, shell, pattern and mirror.
5. **Sheet metal:** flanges, bends, bend tables per material, flat patterns with bend lines on the laser file.
6. **Surfaces.**
7. **Every screen:** the desktop app (Windows, Linux), the tablet shop view, the phone viewer and the web service.
8. **Ready for others:** accounts, help, importing from other CAD programs.

### Going to market, inside out (four stages)

1. **Internal tool:** Gerarden Fabrication's own design office and shop. *We are here.*
2. **Our online resources:** the engine behind our own websites, starting with a bed configurator: configure on the page,
   the files are made on our server.
3. **Consumer product:** customers and designers design for themselves inside the rules.
4. **Platform:** other product lines and shops build on it through templates and an API.

### The best of the CAD world

We studied the open-source CAD programs (FreeCAD, Blender, SolveSpace, OpenSCAD, CadQuery and build123d, LibreCAD,
Dune 3D and others) and the features users of all CAD programs have long asked for. We take the best ideas, and
open-source code where its licence lets it become our own, credited. Highlights that suit page copy:

- **Bend tables per material and thickness**, with the folded part, flat pattern and bend table on screen together.
- **Bend lines and bend angles on the laser file**, so the press brake operator never guesses.
- **Type sizes as you draw**, with sums allowed in any size box ("12 - 1/2").
- **Works offline, from local files, in an open file format.** Your designs are yours.
- **Parts as code** for automation, websites and AI.

Full list with sources: `docs/best-of-cad.md` (internal; quote ideas from it, not its sources page).

## Pictures that are safe to use

All from this repository, with no customer data:

| File | What it shows | Use |
| --- | --- | --- |
| `docs/showcase/draw-a-plate-sketch.png` | The real app: drawing a plate on the house coffee table template, the sketch to scale with its sizes | Hero or feature image ("Draw from scratch") |
| `docs/showcase/draw-a-plate-part.png` | The real app: the plate made a part, on the timeline | Feature image |
| `docs/history/ui-options/end/a-ribbon.png` | Design mock-up: the target layout (ribbon) | "Where it is heading"; label it a design mock-up |
| `docs/history/ui-options/end/b-ask.png` | Design mock-up: drawing by asking in plain words | AI section; label it a mock-up |
| `docs/history/ui-options/end/c-at-hand.png` | Design mock-up: tools at hand around the cursor | Optional; label it a mock-up |
| `docs/brand/` | The Ivaldi CAD marks ("by Ergane Group") | Logo |

**Do not use:** `docs/history/ui-options/a-workshop.png`, `b-studio.png`, `c-shopfloor.png` or `console.png` (they show a real
customer's job), anything under `goldens/`, any drawing set, render or laser file from a real job.

## Checklist before the page goes live (Dave)

- [ ] Dave has read the copy and approved it.
- [ ] No customer names, prices or staff names anywhere (text, picture, file name, alt text).
- [ ] Status wording says "in development at Gerarden Fabrication", no dates promised.
- [ ] Mock-ups labelled as mock-ups.
- [ ] Decision on the name: page up now, or after the lawyer's clearance.
- [ ] No em dashes.
