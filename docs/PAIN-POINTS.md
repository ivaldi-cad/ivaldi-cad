# Pain points in other CAD, and Ivaldi's answer (the lane backlog)

14 Dec 2026. Worklist item A15 (Dave, 13 Dec: "find the pain points and fix them. Feel intuitive."). Dave's goal, 14 Dec: the next generation of CAD, models and shop drawings at lightning speed, many online projects served, the best screen to use, anything can be made, "like Fusion but better", everything people hate about SolidWorks solved, the best parts of every program taken.

How to use this page: it is evidence, not a queue. `PLAN.md` is the only file that sets the order of work (24 Dec 2026). The new screens (S1) answer it. "Look A" below means the old screen, which Dave replaced on 24 Dec 2026.

## Where this is going (Dave, 14 Dec 2026)

- **Tiers.** Ivaldi ends up as several products from one engine: different downloads for different jobs (for example a shop viewer, a headless and web service, a free personal edition, and the full program).
- **The flagship is a direct competitor to SolidWorks and Fusion.** Dave's words: Dassault and Autodesk "have been predatory towards the manufacturing sector for decades." The flagship must be good enough that a shop can leave them, and fair enough that nobody wants to leave Ivaldi.
- **So licensing and lock-in are product features, not footnotes.** They rank first in the table below (rows L1 and L2). The promise is drafted in `docs/FILES-ARE-YOURS.md`.
- Tier names, prices and the dividing lines are Dave's later call (WORKLIST I4); until then every tier follows the promise.

## 0. How sure we are

- **Read this session (14 Dec 2026):** r/cad "Biggest issues with Solidworks" (Jun 2024, a short thread); Autodesk forum "Why is Inventor so slow?" (Mar 2023, 9 posts); the CHI 2026 paper "Untangling the Timeline" (arXiv 2602.09236, 170 forum threads from seven CAD forums, 2005 to Jul 2024; only the first third was read in full, the rest comes from a summary); Onshape's blog "Top 4 things engineers dislike about file-based CAD" (Jan 2024) and its #TraditionalCADsucks forum thread (p14). **The two Onshape sources are the vendor's own and are biased**; their numbers (such as "7.1 hours lost a week") are the vendor's claim and are not used for ranking. G2's Shapr3D page gave only an AI summary, not reviews.
- **Carried from `docs/best-of-cad.md` (12 Dec):** the Fusion and FreeCAD requests (offline, bend tables, multiple flat patterns, licence changes, the 2025 FreeCAD survey of 650 people, toponaming). Their sources are in that file.
- **Not read:** SolidWorks, Onshape, Inventor and Autodesk forum pages beyond those above (the host blocks in this cloud session refused them), Plasticity, Rhino and Shapr3D user reviews. Where a row leans on those it says "product knowledge, unchecked". Vote counts could not be read anywhere. A second reviewer has not yet checked these sources (A15 asks for one): do that before quoting any row outside the company.
- Effort is Claude's estimate, not measured: S is days, M is one to two weeks, L is longer. Impact is 1 to 5 for a fab shop first, then for outside users.

## 1. What people hate, by program

| Program | What they say | Source |
| --- | --- | --- |
| SolidWorks | Crashes (one user left for Creo over them). Single threaded, so a long job locks the screen. UI lag, menus that used to open at once. Angle mates flip to the 180 degree answer and break the assembly. Core is not renewed, new things are glued on. Updates take ages and new releases need "three service packs" first. 3DEXPERIENCE is "a mess, slow" and dear. Things you cannot undo. | r/cad Jun 2024; Onshape forum thread (SolidWorks users, so partly vendor-hosted) |
| Inventor | Hangs for 10 to 30 seconds when a constraint is added or removed; newer releases feel slower than old ones; dislikes working from a server; a broken constraint ("Design Doctor red") was what made a model slow, and nobody tells you which. Vendor answered "there should not be any performance issue". | Autodesk forum Mar 2023 |
| Fusion | Cloud first: offline limited, exports routed through the cloud, a free licence capped and later features removed; one sheet metal K factor, no bend tables, one flat pattern per component. | `docs/best-of-cad.md` section 4 |
| FreeCAD | Screen hard to learn (top concern, 650 voters), toponaming breaks later steps, assembly, sheet metal only as an add-on, solver errors. | `docs/best-of-cad.md` section 4 |
| Onshape | Cloud only; version history is by whole document; no real offline. The loved side: nobody installs or updates anything, partners are never on different versions, new features arrive often, support fixes bugs fast. | Onshape forum (vendor-hosted) and the CHI paper |
| Shapr3D | Great for early single-part concepts on a tablet, weak at drawings and measuring, no motion or assembly show, limited renders, weak project organising, priced high for what it does. | G2 summary (AI generated, so low confidence) |
| Every file based CAD | Version lists fill with automatic saves (47 of 170 threads); no way to see why a change was made (17); no merging of two people's work (10); exports lose history and files cannot be diffed (19); updating linked parts by hand is slow (26). | CHI 2026 paper |

## 2. The backlog: ranked by impact against effort

Rank = impact first, then the smaller effort; licensing and lock-in (L1, L2) come first by Dave's direction (14 Dec 2026). "V1" is whether it sits on the v1 line in `docs/V1.md`. "Step" is the worklist item that owns it, so a lane knows where to put the work. Items already done are kept so the list stays whole.

| # | Pain point (who suffers) | Ivaldi's answer | Impact | Effort | V1 | Step | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | **Predatory licensing** (Fusion: personal cap, STEP export pulled then restored, simulation removed; SolidWorks: yearly fees and costly floating-licence upgrades, a 3DEXPERIENCE push; Dave: "predatory towards the manufacturing sector") | A fair licence in plain words: features bought are never removed or moved behind a payment; no forced move to a cloud platform; a perpetual option beside any subscription; a price a small shop can pay. Written down before the first sale | 5 | S | Y (the promise); N (the pricing) | I4, `docs/FILES-ARE-YOURS.md` | draft promise in PR 27; pricing is Dave's |
| L2 | **Lock-in**: files only the vendor's program opens, history lost on export, partners forced onto one version | Open text file; STEP, DXF, PDF, CSV, GLB and STL leave and come in without loss; every old file opens; no account to open your own work; a stated way to leave with everything | 5 | S | Y | I3, V1 item 9 | formats true now (STL in PR 28); old files test in PR 21 |
| 1 | **A broken step is silent or cryptic**: Inventor's hidden bad constraint, SolidWorks rebuild errors, FreeCAD toponaming | Every step says in plain words whether it built, why not, and what waits on it; the checks list shows it; shop files refuse a broken step. No step ever fails quietly | 5 | S | Y | D6 | core and checks rows done 14 Dec; the timeline screen is open |
| 2 | **Lost work and crashes** (SolidWorks, Inventor, any file CAD) | The design is one small text file written on every edit, with a journal; the app reopens exactly where it was; a crash costs seconds. Test: kill the app mid edit, reopen, nothing lost | 5 | S | Y | H0 plus a new test | open: add the crash test and autosave to the A7 limits |
| 3 | **Edits to an early step break later ones** (FreeCAD toponaming, SolidWorks) | Later steps point at roles and named parts, not at fragile face numbers; a roll back marker; selectors by meaning ("all vertical edges"), not by click | 5 | M | Y for roles and templates; N for E5 selectors and modelled parts (after v1, `docs/V1.md` 1a) | D6, E5 | roles done in templates and drawn steps; selectors and the marker open |
| 4 | **"What is still loose?"** An unsized sketch or fighting locks, found late (Inventor, FreeCAD) | Loose points shown and counted; the locks that fight are named; "plate must be fully sized" is a house rule. SolveSpace's idea | 5 | M | Y | D3, D4 | solver (planegcs) in, not on the screen yet |
| 5 | **Slow screen, slow rebuild** (SolidWorks lag, Inventor hangs) | Limits that fail the test run: open under 600 KB, build time and memory caps; solids made once and cached; heavy work off the screen thread so the app never locks (SolidWorks is single threaded). Check the solids already run in a worker | 5 | M | Y | A7, H0 | limits and cache done; move solids to a worker is open |
| 6 | **Undo that cannot undo** and fear of backing into a corner (SolidWorks) | The timeline is the undo: every step reversible, roll back and forward, edit step 3 and see step 9 rebuild. No "cannot undo" menu items | 5 | M | Y | D6 | core done; screen open |
| 7 | **Cloud first, offline, slow cloud exports** (see also L1 and L2) (Fusion; vendor claim for Onshape) | Local files in an open format; works offline in the Windows .exe; nothing needs an account to open, save or export; a written promise that bought features are not removed | 5 | S | Y | V1 item 9, H3 | .exe and Pages preview open; write the promise in `docs/` |
| 8 | **Sheet metal is thin**: one K factor, no bend table, one flat per part (Fusion, FreeCAD) | Bend table per material and thickness; flat pattern live beside the folded part; every flat of a design at once; bend lines and direction on the laser DXF | 5 | L | Y | F1 to F5 | blocked on Kyle's numbers (F1); say so to Dave once, not each day |
| 9 | **The drawing is a second job** (Shapr3D, FreeCAD TechDraw) | Shop drawing set, cut list, saw list and laser DXF come from the model, fractions to 1/16. Next: a broken view for long members, more types | 5 | M | Y | A9, B5 | done for every type but the platform bed |
| 10 | **Hard to learn, too many buttons** (FreeCAD top complaint) | The new screen (S1): tools appear when needed, one size tool that guesses, type sizes while drawing, a search box for any command (press the spacebar), keyboard reaches everything, plain words | 5 | L | Y | H0, D4 | in progress |
| 11 | **Version history is clutter with no reason attached** (CHI paper: 47 and 17 threads) | The history is the timeline, not save snapshots; a named version takes a short note ("why"); the design file is text so two versions can be compared line by line and by geometry | 4 | M | Y for the text file and diff; N for named versions | D6, I2 | open |
| 12 | **Version and update mismatch with partners** (SolidWorks service packs; Onshape's loved point) | Browser and Pages preview mean no install; the design file is versioned and old files migrate forward with a test per old version | 4 | S | Y | V1 item 9, core schema | open: add the "every old file still opens" test |
| 13 | **Rules live in people's heads**: wrong parts reach the laser | The house rule set checks every design live with sources and dates; a second shop loads its own. Nobody else has this | 5 | done | Y | RS1, RS2 | RS2 done; RS1 waits on Dave |
| 14 | **Machines cannot drive CAD** (scripting is bolt-on, closed) | Every action is a command and a connector tool; parts as code with selectors; the design record is training data later | 4 | M | Y for roles and templates; N for E5 selectors and modelled parts (after v1, `docs/V1.md` 1a) | E5 | open |
| 15 | **Import is a gamble** (formats, healing) | STEP in done; DXF in; a plain report of what came in and what did not | 3 | S | Y for STEP | I3 | STEP half done |
| 16 | **Assembly mates flip and break** (SolidWorks) | Joints made from named faces and house rules, with a plain message when one cannot hold; a joint never silently picks the other solution | 4 | L | N | after v1 (assemblies) | parked |
| 17 | **Renders are weak or need other software** (Shapr3D; our Blender dependency) | In-app path tracer; Dave picks side by side | 3 | L | N | A12 | after v1 |
| 18 | **Collaboration means emailing copies** (every file CAD) | A shared link opens the same design; later live editing and merging two people's changes (the file is text, so merging is possible) | 4 | L | N | H4, I1 | after v1 |
| 19 | **Many projects at once, one engine** (Dave's goal: serve the bed configurator and later sites) | Headless build, check and export behind an API; costs and rates stay server only | 5 | L | N | H4 | needs Dave on hosting; security fixes 1 and 2 first |
| 20 | **Price against scope** (Shapr3D, 3DEXPERIENCE) | Pricing workshop near launch; keep the shop tools free of per-feature unlocks | 3 | S | N | I4 | Dave, late |
| 21 | **Tablet and phone are afterthoughts** (SolidWorks, Inventor); Shapr3D is loved for touch | Tablet shop view and phone viewer first, then touch sketching | 3 | M | N | H1, H2 | after v1 |

## 3. Best loved features to take (beyond `docs/best-of-cad.md`)

| Loved in | Feature | Ivaldi version | Placed |
| --- | --- | --- | --- |
| Fusion | The timeline: edit an early step, the rest rebuilds | Same, plus plain-words failures and roll back marker (row 1, 6) | D6 |
| Onshape | Nothing to install or update; partners always match; fast bug fixes | Pages preview and a `.exe` that updates itself with the file migration test (row 12) | V1 item 9 |
| SolidWorks | The interface people know; the intersect tool | Keep the tool names familiar in the new screen; intersect is in E2 combine | H0, E2 |
| Shapr3D (summary only) | Fast concept shaping by touch | Tablet view first, touch sketch after v1 (row 21) | H1 |
| SolveSpace, FreeCAD 1.0 | Loose points shown, maths in size boxes, typed sizes while drawing | Rows 4 and 10 | D3 to D5 |
| Plasticity, Rhino (product knowledge, unchecked) | Very quick direct editing of shapes; commands you type | Push and pull of faces after E2; the command search box (row 10) | E-step add later; H0 |

Nothing here is copied from a GPL program. Ideas only, and code only where `CLAUDE.md` and `docs/V1.md` allow.

## 4. The first ten tasks as seen on 14 Dec 2026 (history, not the order of work)

1. Crash and autosave test, then the fix if it fails (row 2). Plain files, no Dave.
2. Every old design file still opens (row 12). A test per file version.
3. Solids in a worker so the screen never locks; add the limit to A7 (row 5).
4. Timeline screen with roll back marker and "why it broke" lines (rows 1, 3, 6; D6).
5. Sketch on screen on the planegcs solver: loose points and fighting locks named (row 4; D3).
6. Named sizes and typed sizes in every size box (rows 4, 10; D4, D5).
7. Command search box (spacebar) and keyboard reach (row 10; H0).
8. Design file diff: a plain list of what changed between two files (row 11).
9. Write "files are yours": offline, open format, no features removed (row 7).
10. Windows .exe and Pages preview checks (rows 7, 12; V1 item 9).

Blocked on Dave or Kyle: sheet metal (F1, Kyle's bend numbers), hosting (H4), pricing (I4).

## 5. What was not checked

No vote counts, no review sites beyond one AI summary, no Plasticity or Rhino sources. The rank is judgement, not data. The effort sizes are estimates.
