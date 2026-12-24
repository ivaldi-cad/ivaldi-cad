# Ivaldi CAD: handoff for Claude Code (7 Dec 2026)

> The product is **Ivaldi CAD** (Dave, 8 Dec 2026), after the Sons of Ivaldi, the Norse smiths who made the gods' finest tools. It was Gerarden CAD until then; the code name `gerarden-cad` (folders, packages, repo) stays for now.

**How to start.** Open the Claude Code app in this folder (`%USERPROFILE%\Documents\codeBase\gerarden-cad`) and say:

> Read HANDOFF.md and CLAUDE.md, then do Phase 0.

Everything a session needs is in this file or in a file it names. Do not ask Dave anything this file already answers. Collect real questions in one message per phase.

---

## 1. What this is

Fusion has become too heavy for how Gerarden designs furniture: slow scripts through a bridge, API traps that cost hours (appearances reverting, base features, a drawing API with no section views and no tables), cloud saves and crashes. Ivaldi CAD replaces it for furniture.

It is a **light, browser-based, parametric furniture CAD** that:

1. builds a piece from Gerarden's own house designs and rules (tube steel, angle iron, sheet, wood, hardware),
2. lets people review it in 3D and change it through parameters,
3. produces the shop drawing set, cut lists, laser DXFs and buy lists,
4. produces photo-real customer renders in the house style,
5. is driven by Claude (the Design Agent) through a CLI and an MCP server, so Claude stops scripting Fusion,
6. and is the **foundation** that the bed configurator website (planned Q1 2027), later self-serve furniture sites and the Shop System will build on.

It is **not** a general-purpose CAD program. There is no free sketch-and-extrude modelling (Dave, decision D1). **Changed 12 Dec 2026 (Dave, DECISIONS "D1 changed"): shop-shaped drawing is in: sketch, then make it a plate, tube, angle or wood panel that the cut list, laser files and checks treat as any other part. Free surfaces stay out.** **Changed again 12 Dec 2026: the end result is a full-featured CAD program (solids, sheet metal, surfaces) on Windows, Linux, browser, tablet, phone, headless and as a web service, templates kept; see `docs/END-RESULT.md`.** Everything is a part made from stock, placed by a house template, and checked by house rules.

This is the most important project Gerarden has started on the software side. Many apps will stand on it. Favour correct, tested and plain over clever and fast.

---

## 2. Dave's decisions (7 Dec 2026), not up for re-asking

| # | Question | Dave's answer | What it means for the build |
|---|---|---|---|
| D1 | Who builds the models? | **Claude builds, people tweak.** | Templates and parameters, plus per-part overrides that the rules still check. No freeform modelling. |
| D2 | Where does it run? | **Browser, local first, hosted later.** | A Node server and a browser UI on the office PC (`npm start`). Hosting on Render behind Google sign-in comes only at deploy (section 9). |
| D3 | How are customer renders made? | **Blender for approval renders, plus a quick view in the app.** | three.js preview while designing; Blender (Cycles), run headless on the office PC, for the renders that go to customers. |
| D4 | What has to happen before it goes live? | **"It needs to test perfect on everything before we deploy."** | Nothing is hosted, and no customer job uses it as the tool of record, until every furniture type and every output passes the golden suite in section 8 and Dave signs off. Fusion stays the tool of record until then. |

---

## 3. Rules for this project

These come from how Gerarden works. They apply to code, comments, docs, commit messages, drawings and every file the app writes.

- **Never contact a customer, a supplier or anyone outside the company.** Drafts go to Dave.
- **Never use an em dash.** Use a comma, a colon or a new sentence. Add a test that fails if one appears in any output (PDF text, DXF text, CSV, UI strings).
- **Inches.** Decimal inches inside the program. Fractions to the nearest 1/16 on drawings and cut lists, with the exact decimal in brackets where the value is not a sixteenth (`furniture-types/case-goods-common.md` section 8). No metric toggle in version 1.
- **Z is up** (R83). X is length (left to right, seen from the front), Y is depth (front to back, Y = 0 at the front face), Z is height, base at Z = 0. Anything imported on another axis is turned before anything else happens.
- **Costs, rates and margins never reach a browser that a customer could open.** They live server-side only, in one rates file with a date and a source on every number. Dave sees cost and margin. Customers and shop-level users never do. (Gorilla Tables shipped its whole cost basis in a public page once and needed a rewrite to fix it.)
- **Secrets never go in the repo, a commit, an issue or a chat.** Dave puts them into Render himself.
- **No outside accounts or installs without Dave:** no GitHub repo, Render service, domain, paid API or software download (Blender included) until he says yes. Ask in the phase's one batch of questions.
- **Read-only access to other Gerarden repos.** `gfd-design-agent` and `gorilla-tables` are sources. Never edit them from this project; if something there is wrong, tell Dave.
- **Gorilla Tables code may be reused** (it is Gerarden's). **Woodgrid code may not**, in either direction, ever.
- **Plain words** on every screen and in every message to Dave. He is the COO, not a programmer. Visual over prose, short, decisions as multiple choice with your recommendation first.
- **Post progress to Dave's Fleet app** with the fleet skill (project id `gerarden-cad`) at every step, with an honest ETA.
- **A fault gets a test before it gets a fix.**

---

## 4. What it must do

Each item says what "done" means. Section 8 says how it is proved.

### 4.1 The part model (the core)

Every piece is a list of parts. Every part is one of these kinds:

| Kind | Examples | Must carry |
|---|---|---|
| **Tube** | 2x2, 2x1, 1x1, 1.5x1.5, 1.5x1, 3x3, 2.5x2.5, 3x1; 16 ga (0.0598 wall) by default, 14 ga, 11 ga and 7 ga available | section, wall, true hollow geometry, cut length to the long point (LP), end cut angles (45/45, 45/90, 90/90, and any angle), features (holes, slots, windows in one wall, tapped holes) |
| **Angle** | 1x1x1/8, 1.5x1.5x1/8 | a true L section, never a box (a box overstates the steel about four times) |
| **Flat bar / strap** | 1/8 x 1-1/2 straps, 1/8 x 1, 1/8 x 1/2 | length, thickness, width, holes |
| **Sheet / plate** | 16 ga HRPO backers, floors, shelves, dividers; 11 ga gussets and slide plates; the shop's **standard 7 ga bed plates** (side rail 4-1/2 x 2, spine 4-1/2 x 1); 1/4 plate | a 2D outline with **true arcs** (corner radii, round holes, keyholes, slots), thickness, which face is out |
| **Mesh** | #9 expanded steel, modelled as a 1/8 sheet | diamond direction (always tall, long way vertical). **Hand cut, never a DXF, never on a nest, its own cut-list section** (R72) |
| **Pipe** | 3/4" black pipe and fittings (Client C pipe shelves use Bluefin fittings) | length, fittings as catalogue parts |
| **Glass** | 3/16 plate glass with polished edges (R61); the Client A job also used 1/4 wire glass and 1/8 antique glass | thickness, type, edge |
| **Wood** | 3/4 panels in 5" boards with equal fillers; 1-1/2 butcher block tops; slabs; 3x1 pine bed slats | species, thickness, board layout, grain direction (R48, R48a). **Butcher block is a bought premade panel** cut to size here: one bought line on the lists, modelled as staggered staves no longer than 16" so the render is true (R79a) |
| **Hardware and bought items** | hinge X-04838, Blum Tandem slides, Stainless Handle, drawer boxes (maple dovetail), magnets, 1/4-20 bolts (raw finish), lags, leg caps, GRK screws, glass, appliances shown for fit | catalogue entry, quantity, who orders it (R80) |

**Sections are sharp-cornered**, steel at 0.2836 lb/in3, so weights match the shop's stock table: 2x2 16 ga 1.58 lb/ft, 2x1 1.17, 1x1 0.77, 1x1x1/8 angle 0.80, 16 ga sheet 2.50 lb/sq ft (`standards/design-standards.md` section 13). Pin these numbers in tests. **Stock lengths:** 24 ft sticks with a 1/8 saw kerf, 58" strap blanks, Blum slide plate blanks 18, 20, 24 and 26 (R16, `examples/scripts/shop-drawings/README.md`).

Every part carries: a **name that states its size and length** the way the shop reads it (R50, for example `1x1x1/8 Angle - Door L Top 16.5 LP`), its stock, material and physical density, finish (raw HRPO under Permalac satin, matte black powder coat, wood species and finish), weight, the assembly it belongs to, its process (saw, laser, hand cut for mesh, wood shop, bought, bought panel for butcher block) and who orders it (Brandon: drawer boxes, slides, wood tops; Kyle or Tone: steel, R80). **Nobody is named yet for panel planks, glass and small hardware** (hinges, handles, magnets, screws, fittings): that is a Phase 0 question for Dave.

**Done when:** the part list of a design produces, with no other input, the cut list, the laser parts, the buy list, the weight and the 3D model, and they agree with each other.

### 4.2 House templates (the parametric designs)

One generator per furniture type, written from the house design and rules, never invented:

- Case goods common construction (frame math, bays, stiles, doors, drawers, sides, backs, interior, top): `furniture-types/case-goods-common.md`
- Consoles and media consoles, bars, cabinets and storage, kitchens and built-ins, dressers and nightstands, desks, tables (dining, conference, coffee, end), seating and benches, shelving and bookcases, **beds** (platform, Sigfrid storage, and the all-steel picket bed built for Codey's Airbnb), and the wall-hung framed panel.

Sources: `furniture-types/*.md`, `standards/design-standards.md` (live rules R1 to R83), `standards/legacy-rules.md` (rules that no longer apply: never build to them), `feedback/corrections-log.md` (every mistake already paid for), and the Fusion helper modules in `examples/scripts/helpers/` (`gfb.py`, `gfbcase.py`, `kjlib.py`, `kjcommon.py`, `kjhinge.py`), which hold the working construction logic. Port the logic, not the Fusion workarounds.

**Which source wins:** `standards/design-standards.md` wins over `furniture-types/*.md` (as `furniture-types/README.md` says), and `standards/legacy-rules.md` overrides anything older. Known conflicts to put to Dave in Phase 0 rather than settle yourself: shelf panel inside - 1/16 (case-goods-common) against 1/8 under (R42); drawer depth by D - 5 (case-goods-common) against box plus about 1/2 (R53); 90/90 butt joints on rails (case-goods-common, shop practice) against R4's wording. Handles on mesh doors are never allowed (R13; the case-goods line saying otherwise is legacy). List any other conflict you find the same way.

**The picket bed has no house-design doc.** Its sources are `examples/scripts/codey-airbnb-bed-v1.py` and `codey-airbnb-bed-king-v1.py` (v1), then the r2 changes in `examples/scripts/codey-beds-std-plates-nov18.py`, `examples/scripts/shop-drawings/codey_beds_saw.py` and `fusion_codey_beds_spec.py`, and the standard plate DXFs in `Shop Drawings\_laser\Codey Gerarden Beds r2\`. Write its section for `furniture-types/beds.md` as a proposal for Dave. All beds use the shop's **standard 7 ga bed plates** and kings need **no legs under the spine** (corrections log, Brandon 2026-11-18).

The shop's fit constants (wood panel = angle OD - 5/8, shelf panels 1/8 under depth and 1/4 off the sides, backer laps 3/4, dividers 1/16 under, and the rest in `examples/scripts/helpers/README.md`) live in **one** constants file, each with its rule number, its source and its date.

People change a design through the template's parameters (size, bays, doors and drawers, materials, options) and through **overrides** on single parts (move a shelf, change a rail height). Overrides are stored as named edits in the design file, shown in the UI as edits, and still go through every rule check.

**Done when:** each type rebuilds its golden jobs exactly (section 8).

### 4.3 Rule checks, built in, on every build

Port every check in `.claude/skills/gfd-design-check/scripts/fusion_model_qc.py` (R6, R17, R31, R32, R43, R57, R63, R67, R82, R83, interference, timeline health) and the by-hand QC list in the `gfd-design-check` skill, then go further, because a check that runs is worth more than a paragraph that is read:

- Interference: zero between any two parts that are not meant to touch. Touching is allowed; overlap is not. Fail when two parts overlap by more than **0.001 in3 or penetrate more than 0.002"** (mitred welds in floating point make tiny overlaps).
- **Nothing floats:** every part is connected to another (welded, bolted, screwed, resting). Build a connection graph and fail on any island.
- Stock: no part longer than its stock stick; every length to the nearest 1/16.
- Fit rules from the constants file (R34, R36, R42, R43, R57).
- Hidden features are never dimensioned on an elevation; shelf heights go in the notes (R78).
- Sheet parts 1/2 off the floor (R67), **except wall-hung pieces** (the script flagged this falsely on 7 Dec 2026; the check needs to know a piece is wall-hung).
- Grain direction on every wood part (R48, R48a); mesh diamonds tall.
- Moving parts: every door swings and every drawer pulls through its full travel without a collision (R68).
- Laser parts cuttable: minimum web, hole to edge distance, no hole overlaps, no segment shorter than the kerf, no inside radius tighter than the laser can follow.
- Z up, base at Z = 0.

Each check reports **PASS, FAIL or SKIP with the measured number and the expected number**, named by its R-number. A SKIP counts as a failure for release. Two bugs in today's Fusion script not to copy: the R43 check picks the wrong bodies on multi-board panels, and the part-naming check is labelled R63 when naming is R50 (R63 is lighting). Keep the script's "OLD" result for panels built before a size rule changed.

### 4.4 The app (browser UI, D1 and D2)

- **3D view:** orbit, pan, zoom, standard views (front, back, sides, top, iso), section planes, explode, hide or isolate an assembly, click a part to see its properties, measure between two points.
- **Parameters panel** for the template, with plain words and refusals that explain themselves ("Drawers need a deeper case: this one is 16 deep").
- **Part list** and **cut list** tabs; pointing at a line highlights the part in 3D (Dave asked for this on Gorilla Tables).
- **Checks panel** showing every rule check and its numbers.
- **Versions:** v1, v2, v8 r2 and so on, never overwritten, with a **what changed** view between any two versions (parts added, removed, resized, re-materialed) that the customer email can quote from.
- **Outputs:** one button each for the shop set, the customer approval set, laser files, renders and exports.

Light and fast: first load under 2 seconds on the office PC, a parameter change rebuilds and redraws a full case good in under 100 ms (rebuild and redraw only; the rule checks run in a background worker and finish within 2 seconds), no megabyte libraries unless they earn it (the OCCT kernel runs server-side only, see 5.2).

### 4.5 Outputs

**a. Shop drawing set (PDF).** Match the current Fusion set, which the shop is used to. Example sets are in `G:\My Drive\Gerarden Fabrication\Metadata\Shop Drawings\` and the rules in `examples/scripts/shop-drawings/README.md`:
- ASME B (11 x 17) landscape, the existing title block with its real fields: PROJECT (Gerarden Fabrication), TITLE (`Customer - Job WxDxH version - Item (shop)`), APPROVED, CHECKED, SIZE, CODE, DWG NO, REV, SHEET n/N, DRAWN (name and date), SCALE, WEIGHT. Copy the layout from a current PDF, for example `Client C - Wet Bar 82x30x36 v8 - Shop Drawing.pdf`.
- **One drawing set per piece of furniture, never per job** (R75). Quantity goes in the file name, for example `(QTY 2)`; identical builds are marked BUILD TWO.
- Sheet 1 cover with **one iso render only**. Sheet 2 front elevation with dimensions. Sheet 3 side and back. Sheet 4 the cut list as a real table. Notes blocks. Material callouts for wood, glass and anything not obvious (no labels on tube and angle).
- True vector views with hidden lines removed, dimensions in fractional inches to 1/16. **Section and detail views**, which Fusion could not do through its API.
- Dimensions come from the template (overall sizes, bay widths, openings, door and drawer sizes, overhangs, hole positions from edges, never from circle centres), with placements adjustable and saved in the design file.

**b. Customer approval set (PDF).** The shop set without cut-list sheets and with customer notes: SPECIFICATIONS on the left, PLEASE CONFIRM as numbered red items on the right, the FOR CUSTOMER APPROVAL block with signature and date lines. No rule codes, gauges, cut methods, slide brands, internal holds, costs or margins.

**c. Lists.**
- Cut list per R64: steel by member size, grouped by cut angle (all 45/45, then 45/90, then 90/90), longest first, long-point lengths; straps; slide plate lengths; laser sheet parts; wood with grain direction; hardware. Drawer boxes as `(x1) 13.59w x 18d x 6.5h`.
- Saw cut list across a whole job (several pieces, QTY), steel only, as the shop uses now (`examples/scripts/shop-drawings/saw_cutlist.py`), branded with the logo in brand blue #15B0DE, never orange (R30).
- Mesh in its own hand-cut section (R72).
- A buy list for Brandon (drawer boxes, slides, wood tops) and a steel list for Kyle and Tone (R80).

**d. Laser files.** Read `jobs/Laser Agent - ProNest 2025 Reference.md` first.
- One **inch** DXF per laser part, closed profiles, **exact arcs**: LINE, ARC and CIRCLE entities, or LWPOLYLINE with bulges (a bulge is an exact arc). Never many short segments approximating a curve (they trip alarms P00036 and P00153 on the laser). All cut geometry on layer `0`, which ProNest already maps to cut (the files Kyle nests today are like this). **No etch geometry at all** (an unmapped `ETCH` layer gets cut).
- Name and file them the way Kyle receives them now: `<part> <size> - <gauge> - QTY n.dxf`, one folder per job, plus a zip (see `Shop Drawings\_laser\Client C v8\`). Also write a `ProNest_Part_List.csv` with the Gorilla Tables columns (Part Name, File, Quantity, Material, Thickness (in), Thickness (mm), Customer, Order, Etch Layer, Width (in), Length (in)). The material name must match ProNest's Process Parameters sheet: **ask Kyle through Dave** what it is called, and whether he wants the CSV at all.
- The cuttability limits are not written down anywhere yet. Start from minimum web 0.0625 (Gorilla Tables) and 0.25 part spacing on thin sheet (ProNest reference section 9.2), and **ask Kyle in Phase 0** for minimum hole size and hole-to-edge distance per gauge.
- Read every DXF back with a separate library, and then have Kyle open one pack in ProNest (section 8).

**e. Renders (D3).**
- **Quick view** in the app: three.js with physically based materials and an environment light, good enough to judge proportion and finish while designing.
- **Approval renders** with Blender (Cycles, GPU), run headless from a script: `blender -b -P render.py -- <design.glb> <preset> <out.png>`. Scenes are **built by scripts kept in the repo** (no binary .blend as the source). Three presets, matching the house rules:
  - **Approval** (the default, what customers see today): the piece on a **transparent background** (R79).
  - **Lit** (for LED and lighting details): solid background **RGB 38/43/50**, environment about **600 lx**, "dark, but just not black" (R77).
  - **Staged** (marketing and showpiece shots): a clean room with Sherwin-Williams Iron Ore walls (SW 7069), Tricorn Black ceiling (SW 6258), high-contrast architectural light with warm accents, minimal props, **no books, no text or logos, no city views** (R27, R28, R29).
- **Framing from a fixed model-space box** (R79): a camera preset is a box, a direction and a lens, never fit-to-view, so an A/B pair of designs comes out at the same scale.
- Materials match the approved Fusion looks: **house black walnut** with the R49a colour values (chocolate brown, not red or orange), **HRPO under satin Permalac** (dark charcoal, R49b), matte black powder coat, satin gold powder coat (Codey's beds, Fusion appearance "Gerarden Gold Powder Coat - Satin", 196/156/72), mesh with tall diamonds, butcher block as staggered short staves (R79a). Wood grain runs per R48: vertical on panels, one texture placement per 5" board with the R48a offsets so the boards read as separate planks, along the length on tops. Use CC0 photographic wood textures (for example ambientCG or Poly Haven), tinted to the house values, and record each texture's source and licence.
- Camera presets: front straight on, iso left, iso right, back. 2400 px wide PNGs.
- The design PC has an **NVIDIA GTX 1650 Ti Max-Q (4 GB)**, a laptop part, so it can throttle or sleep. Pin **one Blender LTS version** (its Python API changes between versions), keep textures at 2K so the scene fits in 4 GB, and fall back to CPU rendering with the CPU denoiser, or 1600 px, if the GPU runs out of memory. Target under 3 minutes per image; measure it once Dave approves the install.
- **Done when:** Dave puts a Blender render next to the matching Fusion render (in `G:\My Drive\Gerarden Fabrication\Metadata\Design Review Renders\`) for three jobs, framed the same way, and picks the Blender one, or says what to change.

**f. Exports.** STEP (for architects, other CAD, or opening in Fusion if ever needed), GLB (the web), and the design as JSON.

**g. Weight and cost.** Weight and centre of gravity from true sections and densities, on every build. Cost and price are a **server-only** module that reads a dated rates file (start from `pricing/` and `standards/design-standards.md` section 13 in `gfd-design-agent`; Dave's pricing model is his, so ask before changing any rate). The quote gate skill still applies to anything priced that leaves.

### 4.6 The agent interface (how Claude designs)

The Design Agent must be able to do everything through a **CLI** and an **MCP server**, without the UI:

- create a design from a template and parameters; change parameters; add, change or remove an override
- list parts, read the cut list, buy list and weights
- run the checks and get the numbers
- build the shop set, the approval set, laser files, renders and exports
- show what changed between two versions
- **look up precedents**: `gcad precedents console --size 82` returns what Gerarden has already built of that type. Port `gfd-design-agent/tools/precedent.py` and keep its behaviour (search by type, `--size`, exit code 1 when nothing is found), reading `reference/precedent-index.md`, the geometry digest and the shop drawing library. Three pieces were designed wrong in one month because a precedent was not found.

Design files are **readable, diffable JSON** with a published schema. A sketch of the shape (the real schema is yours to design and document):

```json
{
  "schema": "gerarden-cad/design@1",
  "customer": "Example Customer",
  "job": "King Platform Bed",
  "item": "Bed",
  "version": "v1",
  "template": "bed.platform@1",
  "params": { "size": "king", "headboard_h": 44, "footboard_h": 22, "panel_wood": "black-walnut", "panel_grain": "chevron" },
  "overrides": [
    { "part": "Headboard Mid Rail", "set": { "z": 17 }, "why": "illustrative only" }
  ],
  "source": { "dimensions": "customer email, with its date", "precedent": "Standard King Sigfrid v3" },
  "drawing": { "dims": [], "notes": [] }
}
```

The parts, cut list and geometry are **built from** this file, never stored in it, so a design can never disagree with itself.

### 4.7 Where designs live

Default: a folder tree on the shared Drive, `G:\My Drive\Gerarden Fabrication\Designs\<Customer>\<Job>\<Item> <version>.json`, with outputs beside them (H: on Dave's home PC, so the root is a setting). Every version is a new file. Two known Drive traps: writing over an existing file name can silently leave the old file in place, so **always write a new name and read it back**; and Drive sync can lag, so never assume a file another PC wrote is already there.

The hosted version (section 9) moves storage to the server. Design the storage behind one small interface so that move is a swap, not a rewrite.

### 4.8 Old work

- Import STEP as **reference geometry**: view it, measure it, compare a new design against it. It is not editable. SolidWorks STEP files are Y-up and are turned to Z-up on import (R47).
- The 123 ported SolidWorks designs (`Metadata\SW Export\SW Export\step\`) and the Codey laptop designs are the reference library.
- The golden geometry files (section 8) are the comparison format.

---

## 5. Architecture (decided; change it only with a reason Dave can read)

### 5.1 Stack

Match the rest of Gerarden's software so one person can look after all of it: **Node, plain web technology, three.js, esbuild, Postgres when a database is needed, Render for hosting.** Gorilla Tables and the Shop System are built this way.

- **TypeScript**, strict, in an npm workspaces monorepo. TypeScript because this is a foundation other apps import, and its types are the contract between them.
- **Node 22 or later** (the office PC has Node 26), esbuild for bundles, vitest for unit tests, Playwright for the UI and visual tests.
- **UI:** Preact and three.js. No heavy framework.

### 5.2 Packages

| Package | What it holds | Runs in |
|---|---|---|
| `core` | units, stock catalogue, part model, design schema, templates, rules, constants, cut lists, buy lists, weights | browser and Node; no DOM, no kernel, no costs |
| `geom` | meshes made straight from the part model (profile extruded, ends clipped by cut planes, sheet outlines with holes triangulated); `manifold-3d` for booleans and interference | browser and Node |
| `brep` | OCCT through `replicad` / `opencascade.js` (WASM): exact solids for STEP export and hidden-line views | Node only |
| `drawings` | views, dimensions, title block, tables, notes, PDF | Node |
| `laser` | DXF writer, cuttability checks, ProNest CSV | Node |
| `render` | GLB export with materials and UVs; the Blender studio and render scripts | Node, calls Blender |
| `pricing` | rates, cost, margin, price | Node only, never bundled for a browser |
| `server` | local HTTP server for the app, file storage, output jobs | Node |
| `app` | the browser UI | browser |
| `cli`, `mcp` | the agent interface | Node |

Two geometry paths come from one part model: fast meshes for the screen and the website, exact OCCT solids for drawings and STEP. **A test proves they agree** on every golden part (volume within 0.1%, bounding box within 0.001").

### 5.3 What to reuse

From **Gorilla Tables** (`%USERPROFILE%\Documents\codeBase\gorilla-tables`, read `CLAUDE.md` there first): the DXF writer (`src/engine/core.js`; it writes R12 POLYLINE on layer 0, so adapt it to section 4.5d) and its golden hash tests (`test/golden.mjs`), the 2D loop and bulge code (`src/engine/geom.js`), the three.js viewer (`src/app/viewer3d.js`), the PDF pipeline (jspdf and svg2pdf.js in `src/app/pdfdocs.js`, which needs a page to draw in: on the server Gorilla Tables runs it in headless Chromium through Playwright, `server/pdf.js`; do the same or choose a Node-native PDF library in Phase 0), the drawings and exploded-view code (`src/engine/drawings.js`, `explode.js`), the customer/server split for prices (`rates.js` versus `rates.customer.js`), the freight estimate, and `tools/test.sh` (counts skips). Also read `jobs/Woodgrid - Pain Points From Gorilla Tables 2026-12-01.md` in `gfd-design-agent`: every trap in it applies here.

### 5.4 Options already considered

| Option | Why not |
|---|---|
| Stay on Fusion | The reason for this project. |
| FreeCAD | Scriptable and has drawings, but it is a heavy desktop program and cannot power a website. |
| OpenSCAD | No exact solids, weak drawings, no real part model. |
| Onshape | Cloud, subscription, and the designs live in someone else's system. |
| build123d (Python OCCT) | A good kernel, but Python cannot run the website's engine in a browser. **It is the fallback** for `brep` if the WASM route fails the Phase 0 spike. |

### 5.5 Licences

Allowed: MIT, BSD, Apache 2.0, ISC, and LGPL used as a separate library (OCCT). Not allowed: GPL or AGPL code linked into the product. Blender is GPL but runs as a separate program, which is fine. Keep every dependency and texture with its licence in `THIRD_PARTY.md`, and add a test that fails on a new dependency with no licence entry. The product itself is proprietary (`UNLICENSED`), owned by Ergane Group (Dave, 9 Dec 2026; DECISIONS). Gerarden Fabrication is the shop it is built first for.

---

## 6. What not to do

- Do not build freeform modelling (D1), superseded 12 Dec 2026: full-featured CAD is the end result (`docs/END-RESULT.md`).
- Do not port Fusion workarounds (base features, appearances found by name, the drawing API quirks). Port what the shop builds, not how Fusion was made to draw it.
- Do not invent a construction detail. If a template needs a decision the docs do not make, list it as a question for Dave, with your recommendation.
- Do not build to a rule in `standards/legacy-rules.md`. Some golden jobs predate rule changes (wood and mesh panels before 19 Nov 2026 and HRPO panels before 1 Dec 2026 have the old sizes); the difference goes in the known-differences file, not into the template.
- Do not re-bless a golden to make a test pass. A golden only changes with Dave's written OK and a dated reason.
- Do not put costs, rates, margins, DXF writers or the exact part geometry into anything the public website will ship (section 9).
- Do not deploy, host or point a domain at anything before D4 is met.

---

## 7. Phases

> History. `PLAN.md` is the only file that sets the order of work (24 Dec 2026).

Each phase ends with: tests green with **zero skips**, `PLAN.md` updated, a Fleet update, and one short message to Dave with screenshots and his questions in one batch.

| Phase | What | Done when |
|---|---|---|
| **0. Set up and plan** | Read the sources (section 10). `git init` here. Check the office PC (Node, GPU driver, disk). Spike `replicad` on two real goldens, the Codey king bed and the Client E master vanity wall (about 300 bodies): STEP export that opens in Fusion with part names, front, side and back hidden-line views, and one section view with hatching (replicad gives visible and hidden edges; hatching is ours to draw). Limits on the design PC: under 30 seconds and 2 GB for the vanity wall. If it fails, switch `brep` to the build123d fallback (a Python install, so it needs Dave's yes). Check every planned library's current version and licence. | `PLAN.md`, one screen for Dave: the packages, the order, the spike result, and the questions in one batch: GitHub private repo OK and its name; Blender install OK (and Python packages, if the fallback is needed); from Kyle, the ProNest material name, whether he wants the CSV, and minimum hole size and hole-to-edge per gauge; who orders panel planks, glass and small hardware; the Designs folder location; the source conflicts in section 4.2; the rates for pricing. |
| **1. Core and the first beds** | Units, stock catalogue, part model, schema, constants, cut list. The platform bed and picket bed templates. | Codey's picket king and queen (v1 r2) rebuild from parameters and match their goldens (section 8). The platform bed template is built from `furniture-types/beds.md` and checked against its precedents, but has no golden until one is released. |
| **2. Geometry, viewer, checks** | `geom`, `brep`, the 3D view, interference, connection graph, every rule check. | The three beds show in the app, every check passes with numbers, the mesh and OCCT paths agree. |
| **3. Shop outputs** | Drawing sets, approval set, cut and saw lists, buy lists, laser DXFs and CSV, STEP, GLB. The server-only `pricing` module with a dated, sourced rates file that Dave approves (labour rates live in the private rates file: ask Dave which applies where). | The bed sets sit beside the Fusion sets and match; the DXFs read back clean; cost, margin and price for the beds match Dave's numbers. |
| **4. Renders** | Quick view materials; the Blender studio and render pipeline. | Dave picks the Blender renders over the Fusion ones for the beds (section 4.5e). |
| **5. Every furniture type** | Case goods common construction first (most of the shop's work), then each type in section 4.2. | Every golden in section 8 green. |
| **6. Agent interface** | CLI, MCP server, precedent lookup, a short guide for the Design Agent. | The Design Agent builds a new piece end to end through MCP with no UI. |
| **7. Proof in the shop** | Kyle nests a laser pack in ProNest; Brandon reviews a print set against the Fusion one; one live job runs in both Fusion and Ivaldi CAD. | All three say yes, in writing, dated, in `PROOF.md`. |
| **8. Deploy (only after D4)** | Section 9. | Dave's sign-off. |

Beds go first because they are the simplest type and prove every output end to end, and the bed configurator needs them. **Nothing goes live after beds.** Deployment waits for everything (D4).

---

## 8. The test bar ("test perfect on everything", D4)

### 8.1 The golden suite

A golden is a real job the shop has built or released, with its drawing, cut list and geometry export. Each one is rebuilt **from its template and parameters**, never by copying its geometry, and compared.

Goldens that exist today. Folder `SD` = `G:\My Drive\Gerarden Fabrication\Metadata\Shop Drawings\`; geometry files are in `SD\_geometry\`, laser files in `SD\_laser\`. A geometry file is one JSON row per Fusion **body**: `name`, `comp`, `bb` as an inch box `[x0,x1,y0,y1,z0,z1]`, Z up.

| Type | Golden | Geometry | Drawing | Cut list source | Laser |
|---|---|---|---|---|---|
| Beds | Codey Airbnb picket king v1 r2 (drawings issued 17 Nov; whether built is not recorded) | `codey_king_v1r2.json` | `Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing (QTY 1).pdf` | saw list PDF text (`... Beds (2 Queen + 1 King) v1 r2 - Saw Cut List.pdf`, steel only) plus the drawing's cut list, transcribed and signed off by Dave | `_laser\Codey Gerarden Beds r2\` |
| Beds | Codey Airbnb picket queen v1 r2 | `codey_queen_v1r2.json` | `... Bed Queen 62.5x85 v1 r2 - Shop Drawing (QTY 2).pdf` | as above | as above |
| Bars | Client C wet bar v8 82x30x36 | `Client_C_Bar_v8_shop.json` | `Client C - Wet Bar 82x30x36 v8 - Shop Drawing.pdf` | `Client C - Wet Bar v8 - Saw Cut List.pdf` plus transcription | `_laser\Client C v8\` |
| Bars | Client Y bar v2.3 | `KJ_Bar_v2_latest-2026-12-07.json` (Fusion version 8, exported 7 Dec; the older `KJ_Bar_v2_3_r3.json` is superseded) | `... Bar 84x25x42 v2.3 - Shop Drawing r5.pdf` | `Client Y - Bar v2.3 - Saw Cut List.pdf` plus transcription | `_laser\Client Y r2 (Nov 18)\` |
| Media consoles | Client Y media console v2.8 | `KJ_Media_v2_latest-2026-12-07.json` (Fusion version 13, exported 7 Dec; `KJ_Media_v2_8_r3.json` is superseded) | `... Media Console 84x16x26 v2.8 - Shop Drawing r4.pdf` | saw list PDF plus transcription | as above |
| Media consoles | Client D Mae media console v3 | `Client_D_v3_r7.json` | `Client D - Mae Media Console v3 - Shop Drawing r7.pdf` | saw list PDF plus transcription | `_laser\Client D v3 r6\` |
| Kitchens | Client B base cabinet v8 r2 | `client-b-base-v8r2.json` | `Client B - BASE cabinet v8 r2 - Shop Drawing.pdf` | `Client B - BASE cabinet v8 r2 - cut list.md` | `_laser\Client B v8r2\` |
| Kitchens | Client B upper cabinet v8 r2 | `client-b-upper-v8r2.json` | `... UPPER cabinet v8 r2 (QTY 2) - Shop Drawing.pdf` | `... UPPER cabinet v8 r2 (QTY 2) - cut list.md` | as above |
| Kitchens | Client B island v5 | `client-b-island-v5.json` (140 bodies) | `Client B - Island v5 - Shop Drawing.pdf` | `Client B - Island v5 - cut list.md` | `_laser\Client B Island v5\` |
| Built-ins | Client E coffee bar v1, master vanity wall v2 | `Client_E_-_Coffee_Bar_45x17_v1.json`, `Client_E_-_Master_Vanity_Wall_77x36_v2.json` | `Client E - Coffee Bar v1 - Shop Drawings.pdf`, `Client E - Master Vanity Wall v2 - Shop Drawings.pdf` | transcription signed off by Dave | none listed |
| Cabinets | Client A china cabinet base and hutch v2, fireplace tower v3, wall display case v2 | `client_a_china_base.json`, `client_a_china_hutch.json`, `client_a_tower.json`, `client_a_display.json` (the Nov 25 files; `client_a_Room_1`, `Room_2` and `Wall_Display` are older, ignore them) | the matching `Client A - ...` PDFs | the matching `... - cut list.md` files | `_laser\Client A v2\` |
| Shelving | Client C pipe shelves, bookcase and drink rail v7 | `JH_Pipe_v7.json` | `Client C - Pipe Shelves, Bookcase, Drink Rail v7 - Shop Drawing.pdf` | transcription | `_laser\Client C v7\` |
| Wall-hung panel | Client C dart board panel v2 (not yet sold or built) | `client-c-dart-panel-v2.json` (22 bodies) | none yet | from the model | none |
| Sigfrid beds | Standard King Sigfrid bed (built, SolidWorks port) | `sw_standard_king_sigfrid.json` (71 bodies; drop `Body71`, a 76 x 80 x 10 mattress placeholder) | shop drawing library, Standard King Sigfrid v3 | transcription from the drawing library | none |
| Platform beds | Standard Queen bed (built, SolidWorks port) | `sw_standard_queen_bed.json` (39 bodies) | shop drawing library, Standard Queen | transcription | none |
| Dressers and nightstands | Client U nightstand 24x18x24 and tall dresser 36x18x55 (built) | `sw_client_u_nightstand.json`, `sw_client_u_tall_dresser.json` | shop drawing library, Client U | transcription | none |
| Tables | Client U coffee table 48x24x18 (built) | `sw_client_u_coffee_table.json` | shop drawing library, Client U | transcription | none |
| Desks | Client U narrow console telework desk 48x25x32 (built) | `sw_client_u_telework_desk.json` | shop drawing library, Client U | transcription | none |
| Seating and benches | Client I bedroom bench 60x14x18 (built) | `sw_client_i_bench.json` (6 bodies, generic names) | shop drawing library, Client I | transcription | none |

**About the SolidWorks-port goldens** (exported 7 Dec 2026, `sw_*.json`): they are built pieces, but they predate most current rules, so expect many entries in `KNOWN-DIFFERENCES.md`. Their origin is the centre of the piece, Y runs negative from the back, and several bodies have generic names (`Body1`), so their body-to-part rules are written per file. Tube is modelled solid in these files; compare outer boxes, and take weights from the true sections, not their volumes. The precedent index lists other built candidates per type (for example Client H dresser v7, Client L dining table, Client M desk, Client L storage bench) if Dave wants more than one per type. The exports carry extra fields beyond `name`, `comp` and `bb`: `mat`, `app` and `vol_in3`.

Shop drawing cut lists are pictures, and saw lists are steel only, so a golden's cut list is compared against a **machine-readable copy**: the `.md` file where one exists, otherwise a transcription of the drawing and saw list that Dave signs off once and that is then frozen. Make these in Phase 1 for the beds and in Phase 5 for the rest.

**Bodies are not parts.** Turn each geometry file into a part list before comparing, with written rules per golden: merge the flange and leg bodies of one angle (`... (flange)`, `... (leg)`), collapse hardware made of several bodies (every Stainless Handle is `Body1`, `Body2`, `Body3`) into one catalogue part, drop placeholder bodies (hinges marked `(placeholder)`), and strip copy suffixes like ` (1)`.

**Align before comparing.** Origins differ between files (some Codey bed rows start at the headboard, KJ and Client D files run to X -3.0 and Y -0.25, Client A to Y -0.51). Move each golden onto the datum Ivaldi CAD uses: case goods with the left end of the top at X = 0, the front face of the top at Y = 0, the floor at Z = 0; beds with X across the bed and Y from the headboard (0) to the foot.

### 8.2 What "match" means

For every golden, all of these, or the test fails:

- Every part matched by role after the body-to-part rules above; **the same part count**.
- Every part's bounding box within **1/64"** (0.0156).
- **The cut list identical line for line:** member, quantity, length to 1/16, cut angles, grouping and order.
- Laser part outlines within **0.005"**; hole count and positions exact.
- Total weight within **1%** of the true-section weight.
- Every rule check: **0 FAIL, 0 SKIP.**

A difference that is correct (the golden predates a rule change, or the golden was wrong) goes in `goldens/KNOWN-DIFFERENCES.md` with the part, the numbers, the reason, the rule and **Dave's OK with a date**. Nothing else may make a golden pass.

### 8.3 Coverage beyond the goldens

- **Property tests:** thousands of random valid parameter sets per template, every rule check run on each. Any FAIL is a bug in the template or a missing refusal.
- **Pinned literals:** the shop constants (5/8, 1/8, 1/4, 3/4, 1/16, 0.0598, the walnut colour values) are pinned **as numbers in the test files**, not read from the constants file. The same file cannot be both the thing under test and the thing it is checked against.
- **Version bump test:** bumping the version with no design change moves nothing in any golden.
- **Read-back:** every DXF read with a second, independent DXF library (new work: Gorilla Tables only compares hashes), every PDF read back for text (no em dashes, no cost figures in an approval set), every STEP re-imported.
- **Visual tests:** Playwright screenshots of the app and of every drawing page, reviewed by eye at each release.
- **Skips are failures.** The last line of every test run prints passed, failed and skipped, and a release refuses on any skip.

### 8.4 Proof in the shop (Phase 7)

Tests prove the program agrees with itself and with past jobs. Only the shop proves the files work. Before deploy, in writing in `PROOF.md`, dated: Kyle nests a laser pack in ProNest with no alarms; Brandon checks a drawing set and cut list against the Fusion one; Dave approves renders; and one live job is designed in both and comes out the same.

---

## 9. Deploy and what comes after (only after D4)

1. **Hosting:** Render, behind Google sign-in, like the Shop System. Shop-level users see no money (the Shop System enforces this with tests that fail on a `$`; do the same). No surprise bill: Dave approves the plan and its monthly cost first.
2. **Bed configurator website:** it imports `core` and `geom` in a **customer build**: preview geometry only (simple shapes, no joinery detail, no DXF or drawing code, no rates). Prices and files come from the server after the customer commits. A test greps every built page and fails if a DXF writer, the drawing code, the pricing code or a rate is in it. Read Gorilla Tables' and Woodgrid's handoffs on this; both learned it the hard way.
3. **Shop System link:** a design belongs to a Shop System job; released designs push their cut list, buy list and laser parts to it. Design this as an API in Phase 6 so it is ready, but do not connect it before deploy.
4. **Design Agent switch-over:** once deployed, the Design Agent's skills (`gfd-design-check`, `gfd-revision`, `gfd-approval`) are updated to use Ivaldi CAD, and R24 ("Fusion only") is changed. That is Dave's change to make in `gfd-design-agent`; write him the proposed edits.

---

## 10. Sources, in reading order

In `%USERPROFILE%\Documents\codeBase\gfd-design-agent` (add it to the session as a read-only folder):

1. `CLAUDE.md` (the hard rules), `SESSION-CLOSE.md`
2. `standards/design-standards.md` (live rules R1 to R83; section 13 is CAD, fabrication, rendering and pricing), `standards/legacy-rules.md`
3. `furniture-types/README.md`, `case-goods-common.md`, `beds.md`, then every other type file
4. `feedback/corrections-log.md` (newest first)
5. `examples/scripts/helpers/` (`README.md`, then `gfb.py`, `gfbcase.py`, `kjlib.py`, `kjcommon.py`, `kjhinge.py`) and a few recent job scripts, for example `client-c-v8-82w.py`, `client-c-dart-panel-v2.py`, `codey-airbnb-bed-king-v1.py`
6. `examples/scripts/shop-drawings/README.md`, `cutlist2.py` (it replaces `cutlist.py` for new jobs), `saw_cutlist.py`, `fusion_drawing_build.py`
7. `.claude/skills/gfd-design-check/` (the skill, `scripts/fusion_model_qc.py`, `references/fusion-modelling.md`)
8. `reference/precedent-index.md`, `reference/geometry-digest/`, `reference/shop-drawing-library/`
9. `jobs/Laser Agent - ProNest 2025 Reference.md`, `jobs/Woodgrid - Pain Points From Gorilla Tables 2026-12-01.md`, `jobs/Gerarden Shop System - Requirements 2026-11-29.md`

In `%USERPROFILE%\Documents\codeBase\gorilla-tables`: `CLAUDE.md`, `JOINERY.md`, `src/engine/`, `tools/test.sh`.

On the Drive (`G:\My Drive\Gerarden Fabrication\Metadata\`): `Shop Drawings\` (PDF sets, cut lists, `_geometry`, `_laser`), `Design Review Renders\` (the Fusion renders to beat), `SW Export\SW Export\step\`.
