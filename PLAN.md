# Ivaldi CAD: the plan (Phase 0, 7 Dec 2026)

> The product is **Ivaldi CAD** (Dave, 8 Dec 2026), after the Sons of Ivaldi, the Norse smiths who made the gods' finest tools. It was Gerarden CAD until then; the code name `gerarden-cad` (folders, packages, repo) stays for now.

**Result: the plan holds, but the 3D engine passed its speed test only narrowly.**

| Test | Limit | Result |
|---|---|---|
| Client E vanity wall (305 parts, 768 holes): STEP file, front, side, back, hatched section | 30 s, 2 GB | **Pass side by side: 22 to 26 s, 1.7 GB.** Fail one after another: 40 to 44 s |
| Codey king bed (68 parts), the same | | 3 to 5 s |
| STEP files opened in Fusion, every part checked | right name, right size | King 68 of 68, vanity 284 of 305 (the 21 others are handle pieces sharing one name); all within 0.0004" |
| PDF on 11 x 17 | works | 2.6 s a sheet, lines stay sharp |
| Blender 4.5 LTS | installed, locked | Uses the laptop's GPU |

Pictures: `docs/phase0/spike-king.png`, `spike-vanity.png` (private data repo, it shows a job), `fusion-import-king.png`. Detail: `docs/phase0/plan-detail.md`.

**What happens next:** Phase 1 builds the part model and Codey's picket king and queen to match their goldens. Phase 2 makes the engine faster (build each part once, not five times) and re-times it on real parts, on battery too. Then drawings and laser files, renders, every other furniture type, the Claude interface, and shop proof. Nothing goes live until every golden passes and you sign off.

**Already decided:** see `DECISIONS.md` (every answer you have given, dated).

## Phase 3k: capture data now (added 8 Dec 2026, Dave's yes)

**Builds:** a job record ("journal") for each job, kept by the local server package. It keeps every design version, every change, shop corrections (Brandon, Kyle), customer changes, approvals and check results, each with who and why. `node tools/record.ts` adds an entry by hand; `tools/shop-files.ts` records each design it is given, its check results and every file it makes. Never any cost, rate or margin; it stays on this computer and the company Google Drive only. The golden jobs and this record become the exam and the training data for our own AI model later.

**Done when:** a test job run through `tools/shop-files.ts` leaves a record that lists each design, its checks and its files; a change and a shop correction added with `tools/record.ts` show who and why; a test proves no cost, rate or margin can get into the record; every test passes with none skipped.

**Where it lives (decided 8 Dec, a):** this PC's data folder, copied to the company Google Drive after every entry (`G:\My Drive\Gerarden Fabrication\Metadata\Ivaldi CAD\Job record`), moved into the database when we deploy (Phase 8). If the Drive cannot be reached the entry is still kept here and `node tools/record.ts backup` catches the Drive up. Test runs never write to the Drive.

**Found for you to fix in the design-agent files** (I can only read them): the design-check reference gives 2x2 tube the 2x1 section area (0.3445; it should be 0.4641). `beds.md` still shows the old rail plate and legs under a king spine.

## UI direction: Fusion-familiar (added 11 Dec 2026, Dave's pick)

The app's human-facing screens follow the layout ideas of Fusion, the CAD tool the shop already uses, so it feels
familiar from the first minute (DECISIONS 2026-12-11, "UI direction"). Layout ideas only. The UI itself is ours
(Dave, 11 Dec: "we still want our UI to be ours though, with our Ivaldi branding"): the Ivaldi mark, blue and type
from `docs/brand/brand-sheet.html`, our own icons and plain words; nothing of Autodesk's look, icons or names is copied.
Each step's screenshots are checked against the brand sheet before Dave sees them.

How it applies to the app (HANDOFF 4.4 still says what the app must do; this says how it is laid out):

| Fusion | Ivaldi CAD |
| --- | --- |
| Toolbar across the top, grouped by tab (Solid, Inspect, ...) | Toolbar tabs: **Design** (parameters, overrides), **Inspect** (measure, section, checks, interference), **Shop** (shop set, approval set, laser, saw list, exports), **Render** |
| Browser tree on the left (components, bodies, eye icons) | Browser tree: the design, its assemblies (headboard, frame, bays...), then parts, each with show, hide and isolate |
| Timeline along the bottom | Timeline: the template build, then each override as a step, and the design's versions (v1, v2, ...); click a step or a version to see it, compare any two ("what changed") |
| ViewCube top right, navigation bar bottom centre | A view cube for the standard views; orbit, pan, zoom, fit and the display styles (dark, X-ray) in a bar at the bottom |
| Right-click marking menu | Right-click a part: isolate, hide, properties, measure from here |
| Change Parameters dialog, properties | A parameters panel with plain-words limits and refusals inline; a part's properties beside it |

Steps, each shown to Dave before the next (screenshots, his OK). OK'd 11 Dec; they start once the leg tables are signed:
1. The layout shell: toolbar, browser tree, timeline strip, view cube; today's tools moved into it, nothing lost.
2. Open and change a design in the app (QA H9): open any design file, the parameters panel, save as the next version.
3. The timeline: overrides and versions as steps, and "what changed" between two.
4. Shop and render buttons, accessibility (QA H10), and a first session with Kyle or Brandon using it, run by Dave.

## The finished look and drawing from scratch (added 12 Dec 2026, Dave's picks; the full target is `docs/END-RESULT.md`)

**Look: A, Workshop** (`docs/ui-options/a-workshop.png`). The app moves to it step by step, nothing lost on the way: the dark
graphite chrome with the ribbon (Design, Inspect, Shop, Present, icon over word), the parts tree with the checks under it on
the left, Settings, Cut list, Checks and Notes as tabs on the right, the view cube top right and the view bar at the bottom of
the view, and the versions as a line of steps along the bottom with "What changed". A light look stays one click away.

**Drawing: shop-shaped** (DECISIONS 2026-12-12, "D1 changed"). Each step shown to Dave before the next:
1. Draw a plate: pick Front, Top or Side, draw a closed outline with holes and slots, type sizes in fractions, give it a sheet
   (11 ga, 16 ga) or board (3/4 walnut); it is a part: laser DXF or wood list, weight, drawings, collision checks.
2. Draw a member: a line and a profile (2x2, 2x1, 1x1, 1x1x1/8 angle); the saw list with length and end cuts.
3. Sketch on a part's face, snap to its edges and centres, locks (horizontal, equal, centred, a set distance).
Drawn parts are saved in the design file as steps replayed after the template, as overrides are, so a template change rebuilds them.

## Your questions (8, my pick first)

None of these hold up Phase 1. The phase that needs each is in brackets.

**Answered (DECISIONS):** 2 (yes to both, 8 Dec), 3 (placeholders, 8 Dec), 4 (fill SCALE and WEIGHT, 8 Dec), 5 (three groups everywhere, 8 Dec), 6 (my picks, 8 Dec). **Still open:** 1, 7, 8.

1. **[Phase 2] If the engine still misses 30 seconds on real parts,** a) install Python and the build123d engine to compare (free, MIT), b) accept the side-by-side time as the limit.
2. **[Phase 2 and 3] Two more free installs:** pdfkit (makes the drawing PDFs, MIT) and Playwright's own copy of Chromium (for app and drawing tests, Apache). a) Yes to both. b) pdfkit only.
3. **[Phase 3] Pricing rates.** The cost and sell labour rates are placeholders in the Shop System, and labour hours, the walnut panel price and the Blum slide cost are still owed. a) You give me the real numbers when you can; until then the rates file holds placeholders that every price marks "PLACEHOLDER". b) Use the placeholders as real for now.
4. **[Phase 3] Title block.** SCALE, WEIGHT, DWG NO and REV are blank on today's drawings. a) Fill SCALE and WEIGHT (the program knows both); leave the rest blank. b) Keep them all blank.
5. **[Phase 3] 45/90 cuts on the cut list.** The rules want three groups (45/45, then 45/90, then 90/90), but today's cut list script has no 45/90 group. a) Three groups as the rules say. b) Show me how they have been listed.
6. **[Phase 5] Case-goods conflicts in the house docs.** a) Take my picks: shelf panels 1/8 under (R42, Brandon 18 Nov); drawer slides about 1/2 longer than the box (R53), measured from inside the face frame; rails butt into legs at 90/90 and R4's mitres cover door, drawer-face, panel and angle frames; glass 3/16, sized like panels until Brandon says otherwise. b) Go through them one by one.
7. **[Phase 5] Which released Fusion jobs become the goldens** for tables, desks, dressers and nightstands, seating, consoles, platform and Sigfrid beds? Leave out the Client AB and Client AC models (their tube is modelled solid). a) Client Z bedroom set, Client AD console v2, and the newest released platform bed, each checked for hollow tube before it counts, with you naming the table, desk and bench. b) Name them all.
8. **[Any time] Rule clean-up in the design-agent files.** a) I write the exact edits for you to make: the 2x2 tube area; beds.md plates and king legs; add the bed, pedestal and wall-hang plates to R57's approved list; the 45/90 group in case-goods-common; the inset-bay note in R16; answered items out of open-questions.md. b) Not now.

The laser questions for Kyle are drafted for you to send: `docs/phase0/kyle-questions-draft.md`.
