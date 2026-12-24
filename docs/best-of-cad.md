# Best of CAD: what the open-source world (and a few others) do better than Fusion

> Ideas, not a queue: `PLAN.md` sets the order of work. "Look A" and "ribbon" below mean the old screen, which Dave replaced on 24 Dec 2026.

Research for Dave, 12 Dec 2026. Goal: find the features, workflows and ideas in other CAD programs that beat Fusion or that
Fusion lacks, so Ivaldi can take the best of each. Checklist it builds on: `docs/fusion-parity.md`. Target: `docs/END-RESULT.md`.

**Ideas, and code where its licence lets it become ours** (changed 13 Dec 2026, Dave: "we should be taking whatever is open source to make our build easy and fast"; it was ideas only until then). MIT, BSD, Apache and ISC code may be taken in as our own copy; LGPL only as a separate library and marked not ours yet; never GPL. Most of these programs are GPL or LGPL, so for them it is still ideas only. The library-by-library answer is the open-source sweep (WORKLIST A13, `docs/open-source.md`). See section 3.

How sure we are: each claim has a source in section 5. Where a page could not be read (the FreeCAD wiki blocked our reader,
and the Fusion ideas board refused it) the claim rests on the project's own GitHub page, release notes or a news write-up, and
it says so. "Fusion has it?" is from Autodesk's public help and forums; where unsure it says "partly" or "not sure".

---

## 1. The best ideas to take, ranked

| # | Idea | What it does | Why it helps a furniture fab shop | Step |
| --- | --- | --- | --- | --- |
| 1 | **Bend table per material and thickness** (FreeCAD SheetMetal, Onshape) | The bend maths comes from a table: material, thickness and inside radius give the K factor, bend allowance or bend deduction. Onshape lets each bend use K factor, allowance or deduction, editable per bend. | Kyle's real press-brake numbers go in once and every flat pattern comes out right. Fusion takes one K factor per rule and no bend deductions, so shops "calculate backwards" to fake it. | 5 |
| 2 | **Folded, flat and bend table side by side, all live** (Onshape) | Change the part and the flat pattern and a list of every bend (angle, radius, method) update at the same moment. Bends and rips can be swapped from the table. | Kyle and Brandon see what the laser will cut while the part is still being drawn. No separate "make flat pattern" step to forget. | 5 |
| 3 | **Bend lines, angle and direction written on the flat** (FreeCAD SheetMetal) | The unfolded sketch carries bend lines in their own colour and bend angle labels; export to DXF or SVG. | The laser DXF already tells the brake operator where, which way and how far to bend. Fewer wrong-way bends. | 5 |
| 4 | **Type sizes while you draw** (FreeCAD 1.0 "on-view parameters") | Boxes appear next to the cursor; type 24 for the length as you draw the line, no separate dimension step. | Drawing a plate is typing its sizes. Faster than Fusion's draw-then-dimension for simple shop parts. | 1 |
| 5 | **Show what is still loose** (SolveSpace, Dune 3D) | The sketch shows which points can still move (degrees of freedom); drag a loose point to see what it is free to do; conflicting locks are named. | A plate that is "not fully sized" is how wrong parts reach the laser. Make it obvious. | 3 |
| 6 | **Maths in every size box** (SolveSpace, FreeCAD, Onshape) | Type `72 - 2*1.5` or `width/2` in any size field. | House rules are arithmetic (rail height minus tube). Names and formulas in every box keep design intent. | 1 |
| 7 | **One "Size" tool that guesses** (FreeCAD 1.0) | One dimension tool; it offers length, radius or angle from what you clicked, and a key cycles the choices. | Fewer buttons for Dave and the shop; quicker sizing. | 1, 3 |
| 8 | **Spreadsheet and configuration tables** (FreeCAD Spreadsheet, Onshape configurations, Variable Studio) | A table of named sizes drives the model; rows are versions (queen, king, cal king). | This is our templates, made open: a bed family as one model with a size table. Fits "open up a template". | 3, 8 |
| 9 | **Parts defined in code, with selectors** (build123d, CadQuery, OpenSCAD) | A part is a short script; "all vertical edges" picks edges without clicking. | The `ivaldi` command, the Claude connector and the configurator websites all need a model built with no screen. | 7, 8 |
| 10 | **Custom features you write once** (Onshape FeatureScript) | A shop writes its own feature (a tab-and-slot joint, a gusset) and it sits in the toolbar like a built-in. | Our house joints (tab-and-slot, plugs, gussets) become one-click features that still check against the house rules. | 4, 8 |
| 11 | **Many flat patterns in one part, and nesting** (Onshape, Creo; top Fusion ask) | Every sheet body in a design gets its flat pattern; they can be laid out together. | A bed frame has many laser parts. One click should give all of them, not one per component. | 5 |
| 12 | **Bill of materials and exploded view that reopen and update** (FreeCAD Assembly, by Ondsel) | The BOM and the exploded view are features: edit the design and both update; drop the exploded view on a drawing. | Assembly sheets for the shop and the customer stay right after a change. | 4 |
| 13 | **Broken view for long parts** (FreeCAD TechDraw 1.0) | A drawing view of a long tube with the middle cut out, true size dimension kept. | 80-inch rails read at a useful scale on a tabloid sheet. | 2 |
| 14 | **Press spacebar, type the tool** (Dune 3D; Blender's search) | A search box finds any command by name. | Nobody hunts through ribbons; new users find tools fast. Helps the tablet too. | 1 |
| 15 | **Your files, on your computer, working offline, in an open format** (FreeCAD, SolveSpace, all code CAD) | No cloud needed to open, save or export; no 2-week check-in. | Fusion's biggest complaint (section 4). A selling point for stage 8, and safer for our own jobs. | 7, 8 |

---

## 2. Feature tables by area

"Fusion has it?" means Fusion's design and sheet metal workspaces today, as far as Autodesk's public help and forums show.

### 2.1 Sketching

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| On-view parameters: type length, angle, position while drawing | FreeCAD 1.0 Sketcher | partly (Fusion shows typed boxes for some tools) | Drawing a plate becomes typing its sizes | 1 |
| One Dimension tool that offers the likely size, key cycles choices | FreeCAD 1.0 | partly (one Sketch Dimension tool, no cycling key) | Fewer tools to learn | 1, 3 |
| Automatic horizontal, vertical and midpoint locks while drawing | FreeCAD 1.0 | yes | Matches expectations; we must have it | 3 |
| Degrees-of-freedom display: loose points shown, drag to see freedom | SolveSpace, Dune 3D | partly (Fusion colours fully sized curves black) | Catches under-sized parts before the laser | 3 |
| Conflicting or redundant locks named, not just "failed" | SolveSpace, FreeCAD | partly | Plain-words error, Dave's rule | 3 |
| Arithmetic and names in every size box | SolveSpace, FreeCAD expressions | yes (parameters and expressions) | Design intent stays | 1 |
| Sketch, move, rotate, scale, offset and array tools inside the sketch | FreeCAD 1.0 | yes | Parity | 3 |
| 3D locks across sketches (sketch lines tied to other parts in 3D) | Dune 3D, SolveSpace | partly (project, 3D sketch) | Brackets placed relative to tubes | 3 |
| One solver used everywhere (sketch, assembly, linkages) | SolveSpace | no (separate systems) | One engine to test; drawer travel and hinge swing use the same maths | 3, 4 |
| Constraint sketch inside a mesh modeller | CAD Sketcher (Blender) | n/a | Shows a precise sketcher can live inside an artist tool: our look and render side | 6 |

### 2.2 Solids

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Stable names for faces and edges so edits do not break later features ("toponaming") | FreeCAD 1.0 fix; Onshape and Fusion do it well | yes | Must have from day one: a moved hole must not break the fillet after it | 3, 4 |
| Transparent preview and drag handles on fillet and chamfer | FreeCAD 1.1 | yes | Parity, easy to use on a tablet | 4 |
| "Up to shape" extrude, offset patterns | FreeCAD 1.0 | yes | Parity | 4 |
| Push-pull direct edit with sizes, no history needed | Plasticity (closed), Fusion direct mode | yes | For imported STEP from suppliers with no history | 4 |
| Smooth (G2) blends between odd shapes | Plasticity xNURBS (closed) | partly | Curved headboards and wood edges look right | 6 |
| Boolean solids from primitives, written as a tree (CSG) | BRL-CAD, OpenSCAD | yes (combine) | Clean, testable way to build hardware cut-outs in code | 4, 7 |

### 2.3 Sheet metal

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Bend table: inside radius over thickness gives K factor, per material; ANSI or DIN K | FreeCAD SheetMetal (material definition sheet, in the file or an outside CSV library) | no (one K factor per rule; Autodesk says bend tables are edited in Inventor) | Kyle's real numbers per gauge, shared by every part | 5 |
| Per-bend method: K factor, bend allowance or bend deduction | Onshape | no (Autodesk forum: bend deductions not available) | Shops that measure deductions can enter them straight | 5 |
| "Engineering mode": refuse to unfold without a stated K factor | FreeCAD SheetMetal | no (default 0.44 used silently) | No silent defaults: fits "do not invent construction" | 5 |
| Folded, flat and table views live together | Onshape | partly (flat pattern is a separate step) | See the laser part while drawing | 5 |
| Bend table on the drawing | Fusion Drawing (has it), Inventor | yes | Parity: list of bends with angle and direction on the shop drawing | 5 |
| Bend lines in their own colour and bend angle labels in the flat | FreeCAD SheetMetal | partly (bend lines, no angle labels in DXF) | Brake operator reads the DXF | 5 |
| Inside or outside bend angle choice on the flat pattern | Inventor; asked for in Fusion forum | no | Brake operators think in one or the other; pick the shop's | 5 |
| Bend relief: rectangle, obround, tear, with width and depth scale | Onshape, FreeCAD | yes (round, straight, tear) | Parity | 5 |
| Corner relief: square, round (sized or scaled), closed, simple, weld | Onshape, FreeCAD SheetMetal (weld corner) | yes (incl. laser weld) | Parity; weld corners matter for welded boxes | 5 |
| Hem | FreeCAD SheetMetal, Onshape | yes | Parity | 5 |
| Forming tool and punch (louvres, dimples, embosses from a library) | FreeCAD SheetMetal (forming tool, punch), Onshape (Form) | no (not in Fusion sheet metal as far as we found) | Stiffening ribs and countersinks in sheet without hand-drawing them | 5 |
| Wrapped cut-out (draw on flat, wraps around bends) | FreeCAD SheetMetal | no | Slots that cross a bend, for tab-and-slot | 5 |
| Convert any solid or STEP into sheet metal | FreeCAD, Onshape (Convert, with clearance), Fusion | yes | Supplier STEP files become laser parts | 5 |
| Rips chosen by edge, minimum gap setting | Onshape | yes | Parity | 5 |
| Many sheet parts, each with its flat, in one design; flats laid out for nesting | Onshape, Creo flat pattern manager | no (one flat pattern per component; long-asked for) | One click gives every laser part in a bed | 5 |
| Rolled walls and cones unfolded | Onshape (tangent joints, conical convert) | partly | Curved sheet faces on furniture | 5, 6 |
| Unattended unfold (batch, from the command line) | FreeCAD SheetMetal | no | Headless laser files for the configurator site | 5, 7 |

### 2.4 Assemblies

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Ground one part, add joints, set limits, drag to test motion | FreeCAD 1.0 Assembly (written by Ondsel) | yes | Parity: doors, drawers, lift-up beds | 4 |
| Parametric BOM that reopens and updates | FreeCAD Assembly | partly (BOM in drawings) | Cut list and parts list never drift from the model | 4 |
| Parametric exploded view, placeable on a drawing | FreeCAD Assembly | yes (animation workspace) | Assembly sheets for shop and customers | 4 |
| Assembly animation | FreeCAD 1.1 | yes | Approval sets for customers | 4 |
| Linkage simulation with traced path exported to a spreadsheet | SolveSpace | partly (motion study) | Check a lift mechanism's path; our R68 travel check grows from it | 4 |

### 2.5 Drawings

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Broken view for long objects | FreeCAD TechDraw 1.0 | yes (break view) | Long tubes at readable scale | 2 |
| Views and dimensions snap to align with each other | FreeCAD TechDraw 1.0 | partly | Clean sheets fast | 2, 3 |
| One Insert View tool, one combined Dimension tool | FreeCAD TechDraw 1.0 | partly | Fewer tools | 2 |
| Arc length dimensions | FreeCAD TechDraw 1.0 | yes | Curved trims, bent radius parts | 5 |
| Schedules (door, part lists) kept as tables linked to the model and placed on sheets | Bonsai (Blender BIM) | partly (tables) | Hardware schedules for a cabinet wall | 4 |
| Drawings as portable files that travel with the job | Bonsai | no (cloud documents) | Shop files on the tablet without a login | 7 |

### 2.6 Parameters and spreadsheets

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Spreadsheet in the file; cells named and used in any size | FreeCAD Spreadsheet | partly (parameter table, no spreadsheet) | Dave can read and change a piece's sizes in a grid | 3 |
| Configurations: one model, many sizes as rows | Onshape configurations, FreeCAD spreadsheet tricks | partly (configurations added recently, paid tiers; not sure of the current state) | Our template families, opened up | 3, 8 |
| Shared variables used by several parts (Variable Studio) | Onshape | no | Stock sizes and shop rules set in one place | 3 |
| Material table outside the model, shared by all files (CSV library) | FreeCAD SheetMetal | no | One bend table for the shop, versioned and dated | 5 |

### 2.7 Code and automation

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Whole part as a short script; version it in git; diff two versions | OpenSCAD, CadQuery, build123d | partly (Python API, models live in the cloud) | "What changed" between versions, reviewable | 7, 8 |
| Two coding styles: step-by-step "builder" and stateless "algebra" | build123d | no | A clean model for our own `ivaldi` scripting | 7 |
| Selectors: pick "edges parallel to Z" instead of clicking | CadQuery, build123d | no | Scripts that survive changes; templates that fillet the right edges | 4, 7 |
| Custom features that sit in the toolbar | Onshape FeatureScript | partly (add-ins) | House joints as one-click features | 4, 8 |
| Headless build: no screen, same engine, files out | CadQuery, build123d, OpenSCAD, FreeCAD command line | no | Configurator websites and the Claude connector | 7 |
| Same engine as us (OpenCascade) | FreeCAD, CadQuery, build123d, Dune 3D | n/a | Proof our engine choice can do all of this | all |

### 2.8 File exchange

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Open and save local files, no cloud translation | FreeCAD, SolveSpace, LibreCAD, QCAD | no (cloud first; forum reports of slow cloud export) | Exports in seconds, offline in the shop | 7 |
| Native file is an open, readable format | FreeCAD (zip of XML), OpenSCAD and CadQuery (text) | no (f3d is closed) | No lock-in; a selling point | 8 |
| DXF as a first-class format: layers, blocks, import and export | LibreCAD, QCAD | partly | Laser files and old 2D jobs | 1, 3 |
| STEP import and export | all OpenCascade tools, SolveSpace | yes | Parity | 4 |
| IFC (building data) read and edit directly | FreeCAD BIM, Bonsai | no | Wall panels and built-ins for architects later | 8 |
| DXF, SVG, PDF, STL, 3MF from one model | SolveSpace, CadQuery | yes | Parity | all |

### 2.9 UX (how it feels)

| Feature | Where it comes from | Fusion has it? | Why it matters | Step |
| --- | --- | --- | --- | --- |
| Spacebar menu, type any tool | Dune 3D (from Horizon EDA), Blender F3 search | yes (S key search) | Fast and tablet-friendly | 1 |
| Clarify Selection: pick from a list when parts overlap | FreeCAD 1.1 | yes (pick list on long press) | Picking a tube behind a panel | 1 |
| Non-destructive stack, everything editable later | Blender modifiers, CAD Sketcher | yes (timeline) | Parity | 3 |
| Exact values in a side panel for any selected thing | Blender N panel | partly | Right panel in look A | 1 |
| Works fully offline with no check-in | FreeCAD, SolveSpace | no (2 weeks offline then must sign in) | Shop internet goes down; laptop in the field | 7 |

---

## 3. Licences, and what they mean for us

Short version: **ideas from all of them; code only where the licence lets it become ours** (Dave, 13 Dec 2026; the table was written 12 Dec under the old rule, ideas only, and its right-hand column is read with this line). Ideas, features and workflows are not covered by copyright. Code is: MIT, BSD, Apache and ISC code may be taken in as our own copy, credited in THIRD_PARTY.md; LGPL only as a separate library; GPL never, since it would force all of Ivaldi open. Icons, names and screen layouts we make our own (PLAN, "UI direction").

| Program | Licence | What it means for us |
| --- | --- | --- |
| FreeCAD | LGPL-2.0-or-later | Ideas only. LGPL lets a library be linked, but we are not using FreeCAD code. |
| FreeCAD SheetMetal workbench | LGPL-2.1 (was GPL-3, relicensed Jan 2024) | Ideas only. Its maths for K factor tables is textbook; we write our own from Kyle's numbers. |
| FreeCAD Assembly and Ondsel solver | Part of FreeCAD, LGPL (Ondsel the company closed in late 2024; its code went to the FreeCAD project) | Ideas only. |
| Blender | GPL (2 or later) | Ideas only. GPL code inside Ivaldi would force us to open all of Ivaldi. |
| CAD Sketcher (Blender add-on) | GPL-3 | Ideas only. |
| Bonsai (formerly BlenderBIM) | GPL-3.0-or-later (per IfcOpenShell repo; not checked on an official Bonsai page) | Ideas only. |
| SolveSpace | GPL-3.0-or-later; a paid commercial licence is offered by the authors | Ideas only. If we ever wanted its solver, that is a paid licence and Dave's yes. |
| Dune 3D | GPL-3.0 (and uses the SolveSpace solver) | Ideas only. |
| OpenSCAD | GPL-2.0-or-later | Ideas only. |
| CadQuery | Apache-2.0 | Code may be taken in as our own copy, credited (since 13 Dec); the A13 sweep says whether any is worth it. |
| build123d | Apache-2.0 (derived from parts of CadQuery) | Same as CadQuery. Note: the shop's text-to-cad plugin already writes build123d; that is a tool we use, not code in Ivaldi. |
| LibreCAD | GPL-2.0-only | Ideas only. |
| QCAD | Community Edition GPL-3 with plugin exceptions; Professional is closed and paid | Ideas only. |
| BRL-CAD | Mostly LGPL-2.1; documents and data BSD or public domain | Ideas only. |
| OpenCascade (our engine) | LGPL-2.1 with an exception | Already in the project for STEP; we link it as a library and keep any changes to it public. Unchanged by this report. |
| Onshape | Closed, paid service (PTC) | Ideas only, named as ideas. |
| Plasticity | Closed, paid; sold as a one-time licence (Indie tier about $149, one third-party source) | Ideas only. |
| Fusion | Closed, subscription | Parity checklist only (fusion-parity.md). |

---

## 4. What people are begging for

Vote counts: Autodesk moved its ideas board (IdeaStation) to a "Feedback Hub" and our reader was refused by the Autodesk forum,
so vote and kudos counts could not be read. Where no count is shown, none could be checked.

### 4.1 In Fusion

| The request | Where it is asked | Votes or replies | Could Ivaldi offer it? |
| --- | --- | --- | --- |
| Real offline work and local files (Fusion allows up to 2 weeks offline, then must sign in; offline users report they cannot open, save or export) | Autodesk forum "What's your experience working in the cloud vs Offline Mode?"; IdeaStation "Real offline mode"; Autodesk's own offline-mode blog | not readable | **Yes.** Desktop app with local files is step 7. Strong selling point. |
| Exports not routed through the cloud (a user reports 6 minutes for an STL) | Same Autodesk forum thread | not readable | **Yes.** Files are built locally by our engine. |
| More than one sheet metal flat pattern in a component | Fusion IdeaStation (archived) "Multiple sheet metal flat patterns in a single component" | not readable (403) | **Yes**, step 5 (idea 11). |
| Bend deductions and bend tables, not just one K factor | Autodesk forum "Bend allowances and deductions"; "Sheet Metal K Factor user modification" preview thread | not readable | **Yes**, step 5 (idea 1). |
| Inside or outside bend angle on the flat pattern, like Inventor | Autodesk forum "Flat pattern bend angle" | not readable | **Yes**, a setting in the shop's sheet metal rule. |
| Combine sheet metal bodies and still get a flat pattern | Autodesk forum "How to combine sheet metal bodies" | not readable | Probably, step 5; needs design work. |
| Keep the free personal licence useful (10 editable documents cap since Jan 2021; STEP export was to be removed and was restored after backlash) | Autodesk forum "Please Autodesk don't limit the personal licenses"; Hackaday write-up; Autodesk's Sept 2020 update | Hackaday thread with long comment pages | **Partly.** Our customers are shops, but a fair free viewer and no document cap is cheap goodwill (stage 8 decision for Dave). |
| Keep features that were removed (local simulation removed from all versions in 2022) | Hackaday "Local simulation feature to be removed" | comments on the article | **Yes** in spirit: a promise that bought features are not taken away. |
| Holes and threads, a timeline pause (historic top ideas, 2016) | Autodesk IdeaStation update blog, June 2016 | top-voted at the time | Already planned: holes with shop sizes (step 4), timeline roll back (step 3). |

### 4.2 In FreeCAD

| The request | Where it is asked | Votes or replies | Could Ivaldi offer it? |
| --- | --- | --- | --- |
| Better UI and ease of use (top concern) | FreeCAD user survey, published by Ondsel Mar 2025 | 650 people answered; 75% would pay for fixes | **Yes:** look A, plain words, typed sizes. Our main edge over FreeCAD. |
| Assembly (second concern) | Same survey | same | Step 4. |
| Toponaming fix (edits that break later features) | Same survey; tracker issue 922 "Topological Naming" | survey: about equal to sheet metal; tracker activity score 56 | Must have, steps 3 and 4. |
| Sheet metal in the main program (it is still an add-on) | Same survey; FreeCAD wiki says SheetMetal is external | survey: about equal to toponaming | **Yes**, built in at step 5. |
| Sketcher gaps: offset, circular pattern, rectangular array, fewer solver errors | FreeCAD Developers Handbook roadmap | n/a | Step 3. |
| TechDraw (drawings) for professionals | Same survey | professionals rank it near toponaming | We already make shop drawings; keep them strong. |
| A voted feature-request list at all | r/FreeCAD "Is there a voted community feature request" | Reddit thread; about 1,700 open GitHub issues claimed there (informal) | **Yes:** a simple public request list with votes, when we sell (stage 8). |

### 4.3 What people say about pricing

| What | Source | What it means for us |
| --- | --- | --- |
| Autodesk stopped selling perpetual (buy once) licences for new customers in 2016 | ENR; Engineering.com; Digital Engineering | Many shops still resent it. |
| Users said subscriptions cost more over time; some companies moved to SolidWorks because of it | Autodesk forum "Why are you removing the perpetual license model?"; AEC Magazine "The subscription yoke" | A buy-once desktop licence with optional paid updates is a real selling point. |
| Fusion price rises: US$495 to US$545 a year (date of article not shown); about US$680 a year checked Aug 2026 | Fabbaloo; StackSheriff (third party, not checked on Autodesk's site) | Room to undercut for small shops. |
| Plasticity sells a one-time licence (Indie about US$149) and is often named as the escape from subscriptions | StackSheriff | Shows buy-once still sells in CAD. |
| Onshape seen as the nearest replacement, but price is the common complaint | Lemmy and Onshape forum threads via search | Cloud-only is not the only answer people want. |
| FreeCAD users would pay for improvements (over 75%) | Ondsel survey 2025 | People pay for polish even when the base is free. |
| Lock-in: fear of not opening old files after leaving | Autodesk perpetual-licence forum | Promise: your files are yours, open format, readable without a subscription. |

Pricing is Dave's call at stage 8; these are inputs, not a recommendation of a price.

---

## 5. Sources

Program pages and docs
- FreeCAD SheetMetal workbench, GitHub: https://github.com/shaise/FreeCAD_SheetMetal
- FreeCAD SheetMetal wiki (blocked to our reader; titles only): https://wiki.freecad.org/SheetMetal_Workbench , https://wiki.freecad.org/SheetMetal_Unfold
- FreeCAD SheetMetal tutorial: https://blog.freecad.org/2025/07/11/tutorial-getting-started-with-the-sheetmetal-workbench/
- FreeCAD 1.0 overview: https://librearts.org/2024/11/freecad-1-0/
- FreeCAD on-view parameters: https://blog.freecad.org/2024/10/20/tutorial-on-view-parameters/
- FreeCAD 1.1 release: https://freecad.github.io/Website/news/freecad-version-1-1-released/
- FreeCAD roadmap: https://freecad.github.io/DevelopersHandbook/roadmap
- FreeCAD tracker: https://tracker.freecad.org/summary_page.php
- FreeCAD licence (Wikipedia): https://en.wikipedia.org/wiki/FreeCAD
- Ondsel survey: https://www.ondsel.com/blog/freecad-user-survey-results-part-3
- Ondsel closing: https://hackaday.com/2024/11/12/the-end-of-ondsel-and-reflecting-on-the-commercial-prospects-for-freecad , https://blog.freecad.org/2025/02/14/the-ondsel-onwards-fund/
- SolveSpace features: https://solvespace.com/features.pl ; licence: https://en.wikipedia.org/wiki/SolveSpace
- Dune 3D: https://github.com/dune3d/dune3d ; https://hackaday.com/2024/05/05/dune-3d-open-source-3d-parametric-modeler-from-the-maker-of-horizon-eda
- CAD Sketcher: https://github.com/hlorus/CAD_Sketcher ; https://hlorus.github.io/CAD_Sketcher
- Bonsai: https://wiki.osarch.org/bonsai/ ; https://extensions.blender.org/add-ons/bonsai/
- CadQuery: https://github.com/CadQuery/cadquery
- build123d: https://github.com/gumyr/build123d ; https://build123d.readthedocs.io/en/latest/key_concepts_builder.html
- OpenSCAD licence: https://en.wikipedia.org/wiki/OpenSCAD
- BRL-CAD licence: https://brlcad.org/wiki/FAQ
- QCAD licence: https://qcad.org/en/license ; LibreCAD: https://en.wikipedia.org/wiki/LibreCAD
- Onshape sheet metal: https://cad.onshape.com/help/Content/sheetmetal.htm ; table and flat view: https://cad.onshape.com/help/Content/PartStudio/sheet_metal_table.htm
- Onshape FeatureScript and flat patterns (forum): https://forum.onshape.com/discussion/24903/sheet-metal-models-and-featurescript
- Plasticity (repost of product page): https://hackernews-dynamic.seasondane.workers.dev/news/48171841
- Creo flat pattern manager: https://support.ptc.com/help/creo/creo_pma/r11.0/usascii/whats_new_pma/smt_unbending_and_flat_pattern.html

Fusion
- Sheet metal rules: https://help.autodesk.com/cloudhelp/ENU/Fusion-Sheet-Metal/files/SM-RULES-REF.htm
- Bend table on drawings: https://help.autodesk.com/cloudhelp/ENU/Fusion-Drawing/files/DWG-CREATE-BEND-TABLE.htm
- Bend deductions not available: https://forums.autodesk.com/t5/fusion-design-validate-document/bend-allowances-and-deductions/m-p/9841148
- K factor thread: https://forums.autodesk.com/t5/fusion-360-preview-functionality/sheet-metal-k-factor-user-modification/m-p/6864342
- Multiple flat patterns idea: https://forums.autodesk.com/t5/fusion-360-ideastation-archived/multiple-sheet-metal-flat-patterns-in-a-single-component/idc-p/9162968
- Flat pattern bend angle: https://forums.autodesk.com/t5/fusion-design-validate-document/flat-pattern-bend-angle/m-p/13669636
- Combining sheet metal bodies: https://forums.autodesk.com/t5/fusion-support/how-to-combine-sheet-metal-bodies-and-still-be-able-to-use-flat/m-p/12901106
- Offline mode: https://www.autodesk.com/products/fusion-360/blog/fusion-forecast-offline-mode ; https://forums.autodesk.com/t5/fusion-360-feedback-hub/closed-what-s-your-experience-working-in-the-cloud-vs-offline/m-p/9780129 ; https://forums.autodesk.com/t5/fusion-360-ideastation-archived/real-offline-mode/idi-p/8008047
- Personal licence changes: https://autodesk.com/support/technical/article/Fusion-360-Free-License-Changes ; https://www.autodesk.com/products/fusion-360/blog/changes-to-fusion-360-for-personal-use/ ; https://forums.autodesk.com/t5/fusion-support-forum/please-autodesk-don-t-limit-the-personal-licenses/td-p/9750422 ; https://hackaday.com/2020/09/16/autodesk-announces-major-changes-to-fusion-360-personal-use-license-terms/
- Local simulation removed: https://hackaday.com/2022/08/12/local-simulation-feature-to-be-removed-from-all-autodesk-fusion-360-versions
- IdeaStation history: https://autodesk.com/products/fusion-360/blog/ideastation-update-2 ; Feedback Hub: https://forums.autodesk.com/t5/fusion-360-feedback-hub/bd-p/6069

Pricing
- https://www.enr.com/articles/39971-autodesk-ends-perpetual-licenses-introduces-industry-software-subscription-packages
- https://www.engineering.com/?p=13457
- https://forums.autodesk.com/t5/perpetual-license-changes-read/why-are-you-removing-the-perpetual-license-model/m-p/5697968
- https://aecmag.com/cad/the-subscription-yoke/
- https://www.fabbaloo.com/news/autodesk-to-raise-fusion-360-pricing
- https://stacksheriff.com/3d-printing/fusion-360-alternatives/
- r/FreeCAD voted requests thread (mirror): https://lr.eu.psf.lt/r/FreeCAD/comments/1dmhbbt/is_there_a_voted_community_feature_request

What could not be checked: Fusion vote counts (Autodesk forum refused our reader); the FreeCAD wiki pages (bot block); whether Fusion's
configurations and forming tools have changed in recent releases; Blender's exact licence page was not opened (GPL 2 or later is from memory).
