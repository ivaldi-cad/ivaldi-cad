# Phase 0 plan, the detail behind PLAN.md (7 Dec 2026)

## 1. Packages

| Package | Holds | Runs in | Phase |
|---|---|---|---|
| `core` | units, stock catalogue, part model, design schema, constants, templates, rules, cut lists, buy lists, weights | browser and Node | 1 |
| `geom` | fast meshes straight from the part model; interference and connection graph (own code, no library) | browser and Node | 2 |
| `brep` | exact solids (replicad, OCCT in WASM) for STEP and hidden-line views | Node only | 2 |
| `server` | local app server, design storage behind one interface (Drive folder now, server later), output jobs run side by side | Node | 2 |
| `app` | the browser UI (Preact, three.js) | browser | 2 |
| `drawings` | views, dimensions, title block, tables, notes, PDF | Node | 3 |
| `laser` | DXF writer (exact arcs, layer 0), cuttability checks, ProNest CSV | Node | 3 |
| `pricing` | rates, cost, margin, price, one dated rates file | Node only, never bundled for a browser | 3 |
| `render` | GLB export, Blender scene and render scripts | Node, calls Blender | 4 |
| `cli`, `mcp` | the Design Agent's interface, precedent lookup | Node | 6 |

One npm workspaces repo, TypeScript strict, esbuild, vitest, Playwright. Node 22 or later (the laptop has 26).

## 2. The engine test (spike), in full

Scripts: `spike/spike.mjs` (one golden, any of: step, front, side, back, section) and `spike/parallel.mjs` (runs all five one after another, then all five at once, and writes the record to `docs/phase0/runs/`). Fusion check: `docs/phase0/fusion-import.json` and `fusion-import-king.png`. Pictures: `spike-king.png` and the king SVG views (the vanity pictures are in the private data repo: they show a job).

**What it builds.** The goldens hold only each body's box, so parts are rebuilt from boxes, never from the templates: tubes hollow at 16 ga, angles as a true L (where a golden splits an angle into flange and leg bodies, each stays flat), straps with 0.18 holes on 1" centres, every sheet with 3/16 holes about every 4" round its edge. Two modes: **named** (mitres only where the part name says so; used for the pictures) and **worst** (every tube mitred at both ends; used for timing).

**Results** (i7-10750H, 16 GB, mains power):

| Golden | Mode | Holes | Mitred ends | One after another | Side by side | Memory, side by side |
|---|---|---|---|---|---|---|
| Codey king (68 parts) | named | 16 | 8 | 2.9 s | 4.0 s | 1.1 GB |
| Codey king | worst | 16 | 86 | 3.2 s | 5.2 s | 1.1 GB |
| Client E vanity (305 parts) | named | 768 | 0 | 43.7 s | 26.4 s | 1.6 GB |
| Client E vanity | worst | 768 | 124 | 41.0 s, 39.7 s | 24.9 s, 22.2 s | 1.7 GB |

**Verdict: passes the limit (30 s, 2 GB) only side by side, with 4 to 8 s and about 0.3 GB to spare.** One after another it fails. Holes cost the time, not mitres: each hidden-line view of the vanity takes about 13 s, and every side-by-side job rebuilds all 305 solids first (about 9 s).

**What Phase 2 does about it:** build the solids once and hand them to the view jobs instead of rebuilding them in each; leave small holes out of the hidden-line pass where a drawing does not need their hidden edges; re-time on real template geometry, on battery as well as mains. If the vanity set still misses 30 s, the build123d fallback (native OCCT through Python; likely faster than WASM, not measured here) needs Dave's yes for a Python install (question 2).

**STEP into Fusion** (Fusion 2707.1.23, new unsaved window, closed after): king 68 of 68 parts matched one to one by exact name; vanity 284 of 305. The other 21 are the stainless handles, whose golden bodies repeat one name (`Body1`, `Body2`, `Body3` in each handle), so Fusion adds "(1)", "(2)". Every matched part sits within 0.0004" of its golden box. **Rule for the part model: every part name is unique within a design** (the shop's R50 names already include position, and HANDOFF 8.1 collapses a handle's bodies into one catalogue part).

**View names.** replicad names a side view by the side the camera looks toward: its "left" is the view from the right. Front and back are right. Pinned in `tests/brep-view-orientation.test.mjs`; the drawings code names views by where the viewer stands.

**Section hatching.** OCCT returns the cut outline as loose edges; the spike chains them into closed loops so tube hollows stay clear, and fills cut faces grey under the hatch so thin walls still read.

**STEP read-back (HANDOFF 8.3).** This OCCT build reads STEP geometry (`importSTEP`) but not the part names (no XCAF reader). Route: part names parsed from the STEP text, geometry through `importSTEP`, compared to the part model. The Fusion check above is the manual version of the same test.

## 3. PDF route

Tested in Phase 0: headless Chromium (Edge on this PC, the same engine Playwright drives) printing the vanity front and section to an 11x17 landscape PDF: **2.6 s, one page 1224 x 792 pt, lines stay vector.** One catch: Chromium turned the SVG hatch pattern into 258 small raster tiles. So `drawings` draws hatching as clipped vector lines, never an SVG pattern, whichever PDF route is used.

Not tested: pdfkit (Node only, no browser), because installing it needs Dave's OK (question 3). Gorilla Tables' pipeline (`src/app/pdfdocs.js`, `server/pdf.js`) is letter-size customer documents, not 11x17 shop sets; it strips non-ASCII (`asc()`, :19-21), uses `jspdf-autotable` for tables, and measured about 650 MB and 4.5 s per Chromium render, one browser at a time (`server/pdf.js`:9-13). **Recommendation: pdfkit for the drawing sets** (no browser to manage on the server, fractions and the inch mark print as text, tables drawn directly), Chromium kept for anything that is already HTML. Confirmed by a side-by-side test once pdfkit is allowed.

## 4. Libraries checked (7 Dec 2026)

| Library | Version | Licence | Use |
|---|---|---|---|
| replicad | 1.2.1 | MIT | exact solids |
| replicad-opencascadejs | 1.2.1 | LGPL-2.1, separate WASM library (allowed) | OCCT kernel |
| manifold-3d | 3.5.5 | Apache-2.0 | booleans, interference (dropped 8 Dec 2026: brings 70 packages; our own convex clipping instead, see STATUS Phase 2) |
| three | 0.187.0 | MIT | 3D view, GLB |
| preact | 11.3.0 | MIT | UI |
| esbuild | 0.28.2 | MIT | bundles |
| typescript | 7.0.2 | Apache-2.0 | language |
| vitest | 5.1.2 | MIT | unit tests |
| @playwright/test | 1.65.2 | Apache-2.0 | UI tests (downloads its own Chromium: needs Dave's OK) |
| pdfkit | 0.21.0 | MIT | drawing-set PDFs (recommended) |
| jspdf, svg2pdf.js, jspdf-autotable | 4.2.1, 2.9.0, latest | MIT | the Gorilla Tables route, if chosen |
| dxf-parser | 1.1.2 | MIT | independent DXF read-back in tests |
| earcut | 3.2.4 | ISC | triangulating sheet outlines |
| fast-check | 4.11.0 | MIT | property tests |
| @modelcontextprotocol/sdk | 1.32.2 | MIT | MCP server |
| Blender | 4.5.10 LTS | GPL, separate program (allowed) | approval renders |

Installed so far: replicad and what it pulls in (`THIRD_PARTY.md`). Blender: installed and pinned. A default-scene test frame (2400x1600, 64 samples) rendered in 26 s on the GPU: an install check only, not the 3-minute target, which is measured on a real scene in Phase 4.

## 5. Sources read, and what each changes

Full conflict list with file and line: `docs/phase0/source-conflicts.md`.

| Source | What the build carries from it |
|---|---|
| design-standards, legacy-rules, furniture-types/* | Rules R1 to R83 as checks with numbers; conflicts to Dave (PLAN questions) |
| corrections-log | Beds: standard 7 ga plates, no king spine legs (Brandon, 18 Nov), over beds.md |
| helpers (gfb, gfbcase, kjlib, kjcommon, kjhinge) | Port the construction logic, not the lines that break live rules (panels OD - 1/4, glass 1/4, 4" slide plates, handles on mesh, always 2 hinges, the rejected bed layout) |
| client-c-v8-82w.py | The v8 golden was made by slicing v7, not from parameters: the template must reach sink bay 25, fridge and freezer bays 24.5 directly, plus the backer's 12x10 plumbing opening at x 30 to 42 |
| client-c-dart-panel-v2.py | The keyhole wall mount (two 11 ga 2x2 plates, 3/4 head hole, 3/8 slot, over a 1 x 1-5/8 window, studs 16 o.c.) lives only here. The dart board is a reference body: the part model needs a "reference, not a part" flag kept out of cut lists and weight |
| fusion_model_qc.py | Port every check, minus its bugs (naming as R63, R43 on the first board only, R82 blind to reverted materials, lowest-leg-only floor check, no wall-hung R67, 0.0005 interference) |
| gfd-design-check SKILL and fusion-modelling.md | The by-hand QC list is the rule-check backlog. **fusion-modelling.md:16 gives 2x2 16 ga tube as 0.3445 sq in; that is the 2x1 figure. 2x2 is 0.4641 (1.58 lb/ft, matching the stock table).** Tests pin 0.4641. Dave to fix the reference (gfd-design-agent is read-only here) |
| cutlist2.py | Member order: tube by section size largest first, then angle, then flat bar widest first; within a member 45/45 then 90/90, longest first, equal lengths merged "use xN". It has **no 45/90 group** although R64 and HANDOFF want one (question 6) |
| saw_cutlist.py | Letter portrait; columns check box, QTY, LENGTH, CUT, WHERE IT GOES; one table per member; STOCK TO PULL plan from 288" sticks, 1/8 kerf, longest first, 58" strap blanks; header with SAW (Dennis), DATE, CUT BY / DONE; brand blue |
| fusion_drawing_build.py | ASME B, fractions to 1/16. Two checks to port as tests: every placed dimension equals the model value (it refused a 0.03 miss), and no view is mirrored |
| Client C v8 shop drawing PDF | 17 x 11, 4 sheets. Title block bottom right: PROJECT, TITLE, APPROVED, CHECKED, DRAWN (name, date), SIZE (B), CODE, DWG NO, REV, SCALE, WEIGHT, SHEET n/N; APPROVED, CHECKED, CODE, DWG NO, REV, SCALE and WEIGHT are blank today. Sheet 1 one raster iso. Sheet 4 cut list as pictures (so goldens use transcriptions): STEEL (Qty, Member, Length, Cut, Where), LASER PARTS (Qty, Gauge, Size, Use; nominal [actual]), WOOD, MESH (hand cut), HARDWARE. **Red rows mark what changed since the last version**, so the version diff drives red rows |
| precedent.py, precedent-index, geometry-digest, shop-drawing-library | Keep the search (type words, `--size`, `--all`, top 12, scoring). The port returns exit 2 when the index is missing (the original uses 1 for both). The digest is SolidWorks axes, Y up: turn to Z up before comparing |
| Woodgrid pain points | Every gate prints passed, failed, skipped and exits non-zero on a skip (done); golden keys exclude version and date, no re-bless flag; pin shop literals and hole contracts in tests; read-back is not "opens in ProNest" (Phase 7 gate); write down every verbal shop answer with a date; every rate dated and sourced, the test run prints its age; costs server-only from day one; test the build customers actually get; prove the deployed build is the new one; no hard-coded paths |
| Gerarden Shop System requirements | Every cut and buy line carries a **work centre** (Laser, Saw, Fab and weld, Finish, Wood, Assembly and hardware, outside: 3Phaze, wood tops) and a **vendor**; the traveler needs a materials checklist; RazorGage CSV format still unknown (Kyle and Dennis); labour rates are stand-ins until real rates are set |
| Gorilla Tables JOINERY.md, tools/test.sh, test/golden.mjs | Hardware lists counted from the hardware drawn; every rule check gets deliberate-fault tests (Gorilla Tables has 18); test.sh exits 0 with skips and pip-installs packages, golden.mjs hashes exact DXF text, includes the kit price and has a one-flag re-bless: none of that is copied |
| gfd-design-agent CLAUDE.md, SESSION-CLOSE.md | Weight from true sections, never from a model's volume (solid-stock tube passes every check and is wrong); every dimension needs a written source, so `source.dimensions` is required in the design schema; a separate reviewer checks, never the designer; turn prose rules into checks that run |
| Design Review Renders folder | Fusion renders to beat exist for Codey bed, Client Y (to v28), Client E vanity v2 and others. Suggested three for the Blender test: those three |

## 6. Risks

- Engine speed: thin margin (section 2).
- The bed golden's saw list cannot be regenerated (`codey_beds_saw.py` imports a missing module): the saw-list PDF and a signed-off transcription are the source.
- Goldens with known solid-stock tube (Client AB, Client AC pedestals) cannot be goldens until re-modelled.
