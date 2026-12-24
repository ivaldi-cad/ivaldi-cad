# Ivaldi CAD: the roadmap

> The product is **Ivaldi CAD** (Dave, 8 Dec 2026), after the Sons of Ivaldi, the Norse smiths who made the gods' finest tools. The code name `gerarden-cad` stays in package names.

Updated 24 Dec 2026. **This page sets the order of work to finished software.** The picture is `docs/roadmap.html`. `docs/END-RESULT.md` is the full target, `docs/V1.md` the version 1 scope. `docs/V1-PLAN.md`, `STATUS.md` and `docs/WORKLIST.md` keep the detail and history; where their order or dates differ, this page wins.

## What done means

**Finished:** a shop designs any furniture or sheet metal part in Ivaldi, checks it against its own rules, and sends it to the floor with no other CAD program.

- **One engine, four products:** the desktop flagship, the light browser version, headless, and the furniture websites built on headless. Each has its own section below.
- **House strengths:** furniture templates, live rule checks in plain words, and drawings, cut lists, laser files, STEP, GLB, renders and quotes straight from the model.
- **Ready for others:** accounts, private designs, help, and each shop's own rule set.

**Left out on purpose:** plastic part tools, electronics, animation, generative design, and copying Fusion's look. Mac waits until we sell. **After finished:** machine toolpaths (CAM), stress checks and our own AI model.

## One engine, four products (Dave, 24 Dec 2026)

Everything runs on the same engine, so every product makes the same part with the same weight and cut list. Headless grows alongside the desktop, not after version 1. The order of work stays one list: the milestones below. These sections only say which steps belong to which product.

**Rule for every new tool, from 24 Dec 2026:** built in the engine first, then on screen and by command and Claude connector in the same step. It is not done until a test makes the same part both ways and gets the same weight and cut list.

### Desktop: the flagship

Installs on the computer, works offline, and is better than Fusion and SolidWorks for furniture and sheet metal. It works in Fusion's order and habits: sketch on a face, size it, extrude, edit from the timeline. The look, icons and names are ours.

- **Works today:** templates, plates, members, locks and sizes, the timeline, extrude, revolve and hole, house checks, drawings, laser files, STEP and renders, from the double-click launcher.
- **Steps:** 2.1 to 2.9, 3.1 to 3.3, 4.1 to 4.5, 5.1 to 5.8, 6.1 to 6.4, 7.1, 7.2, 8.1.
- **Finish line:** every tool on `docs/fusion-parity.md` is on screen with a test, and on five real kinds of shop part Ivaldi takes no more clicks and no more minutes than Fusion to finished shop files (step 4.5).

### Browser: the light version

Opens in any browser with nothing to install. Heavy solid work goes to a server.

- **Works today:** https://ivaldi-cad.github.io/ivaldi-cad/ opens templates, plates, members and checks. Solids, shop files and approval renders are off there, because they need a server.
- **Steps:** it gets each new light tool from milestones 2 and 3 as it lands, then 8.2, 8.3, 8.4, 8.8.
- **Finish line:** a person designs from a template, plates, members and bends, sees every check, and gets the same shop files as the desktop, on a computer, a tablet or a phone.

### Headless: the engine with no screen

Commands, the Claude connector and an endpoint, so a person, an AI or a website sends instructions and gets a design back fast.

- **Works today:** 15 commands, and a connector over them, make, change, check, price and list template designs, and make their shop files. They cannot draw a plate, a member or a solid. A king picket bed takes about 0.3 seconds a command on Dave's desktop and 0.5 to 0.75 on our server, nearly all of it start-up: once loaded, the engine builds, checks and lists that bed in about 16 thousandths of a second on our server, which is what the endpoint will give.
- **Steps:** 2.10, the command half of 2.8b to 2.8e, 2.11, 2.12, the command half of every later tool, 5.6, 8.4.
- **Finish line:** anything the desktop can make can be made by command, connector or endpoint, with the same weight, cut list and files, inside a tested time limit.

### Websites: built on headless

First the bed configurator, then the whole room builder.

- **Works today:** nothing on the engine yet. The bed site does not use it.
- **Steps:** 2.12, 8.4, 8.5, 8.6, 8.7.
- **Finish line:** a customer sets up a bed or a room, sees it and a price, and the server makes the shop files, with no cost shown in the browser.

## Where it stands (checked 23 Dec 2026, main at be86cf6; solids, install and tests again 24 Dec at 2f9faf1)

| Area | Working | Missing |
| --- | --- | --- |
| Templates and checks | Beds, tables, case goods, consoles, bars, wall panels. The live king bed builds with every check passing | Shelving, hatches, locks |
| Drawing | Plates, members, frames; line, rectangle, circle, arc and slot; locks and named sizes | Polygon on screen (engine has it), spline, trim, offset; drawing in the 3D view itself (today in a side box) |
| Solids | Extrude, revolve, hole. Fillet, chamfer and shell on rectangular boxes only; Join on two overlapping boxes only | Those four on other shapes; cut and intersect in Combine; patterns beyond holes; sweep and loft on screen. **A solid is not a real part yet:** it is missing from the parts tree, part count, weight, cut list, checks and shop files, it is always steel, and the top bar still says every check passes |
| Timeline | Edit a step, roll back, plain words for a broken step | Move, turn off, add at the marker |
| Sheet metal | Flange engine, reliefs, flat view, laser bend lines, test bend card | Adding a flange or editing the bend table on screen; a real test bend |
| Shop files | Drawings, cut and saw lists, laser DXF, STEP, GLB, renders | Platform bed set |
| Install | Double-click launcher; one Windows installer in pull request 113, in place of 97 and 98 | Not merged yet; shop files do not work in the installed app |
| Live preview | https://ivaldi-cad.github.io/ivaldi-cad/ opens with no page errors | Shop files and approval renders are off there (they need the local server) |
| Tests | Main is green on GitHub, all 12 jobs, on 150eb72 and 5b304ab | Nothing known |

The last private golden sweep (15 Dec) had no confirmed golden miss, but two end-to-end tests could not run without Blender. It was not run again today.

## Milestones to done

Sizes are rough: small is one change, medium a few, large many. Steps run in the order the rows are listed, top to bottom, unless they show no shared dependency. A step keeps its number when it moves, so 2.8 to 2.12 come before 2.3. At most two building jobs and one light one (reading and planning) at once, never on the same files.

### 1. Steady main and finished branches

Main and the save and shop work pass every test, so every later job can land.

**Proof:** All 12 GitHub test jobs green on main twice in a row, with no skips beyond the allowed one.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 1.1 | Fix the slow start that fails the browser tests | small | nothing | **Landed 24 Dec with pull request 108.** The five tests that fail on GitHub pass there; steel looks the same before and after. |
| 1.2 | Land save, reopen and shop workflows (pull request 108) | small | 1.1 | **Landed 24 Dec.** All 12 jobs green on the exact commit; a saved design reopens and its shop files match. |
| 1.3 | Land the drawer slack, keyhole and leg table numbers in the rule set (pull request 109, in place of 76) | small | nothing | **Landed 24 Dec.** Rule tests green; a template and its check read the same number. |

### 2. Finish drawing and solids on screen

A person can draw, change and reorder a real part without Fusion. Dave tried designing from scratch on 24 Dec and put 2.8 and 2.9 next, solids first, ahead of every other new tool. Work already started (2.1, 2.2, 2.5 and 4.1) finishes. Version 1 may land later because of it.

**Proof:** Three parts drawn from scratch in the 3D view are counted, checked, listed and weigh the same as in Fusion, and an early change rebuilds the rest.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 2.1 | Move, turn off and add steps in the timeline (pull request 79, rebuilt on today's main) | medium | 1.2 | Browser test: move a step, turn it off, add one at the marker, save and reopen. |
| 2.2 | Combine any two solids: join, cut and intersect (today: join two overlapping boxes) | medium | 1.2 | A test per operation with a hand-worked volume. |
| 2.5 | Speed limit for modelled parts | small | nothing | A test that fails when a modelled part goes over its build time limit. |
| 2.10 | Plates and members by command and Claude connector, as on screen: add, change, take out, move, turn off (first part of the old 5.5) | medium | 2.1 | A test makes the same plate with holes and the same mitred frame by command, by connector and on screen: same weight, same cut list. Can run beside 2.8a. |
| 2.8 | **Solid parts are real parts.** Parts made with Extrude or Revolve, and changed by Hole, Fillet, Chamfer, Shell or Combine | large | 2.1, 2.2 (2.8a needs nothing) | Each is in the parts tree, part count, weight, cut list, checks (overlap and floating included) and shop files, in a material Dave picks. Where a file type cannot carry a solid yet, the screen and the file set say so in plain words. Hand-worked weights, and a browser test of Dave's exact steps: a 4 x 4 plate in 11 ga, a 6 x 4 sketch, Extrude 1 as a new part. |
| 2.8a | Stop the false green | small | nothing | While any solid is not covered by the checks, the top bar, the check command and the connector do not say every check passes, and the shop run names each solid it leaves out. |
| 2.8b | Parts tree, count and weight, with a material to pick, in the engine, on screen and by command and connector | medium | 2.1, 2.2, 2.8a, 2.10 | The block reads 2 parts and 7.35 lb with the plate (24 cu in of steel, 6.81 lb, plus 0.54 lb); in another material it weighs by that material's density. Made by command it reads the same. |
| 2.8c | Cut list and checks | medium | 2.8b | The block is on the cut list; one test each for a solid that overlaps a plate, one that floats and one that is sound. |
| 2.8d | Shop files | medium | 2.8c | STEP, GLB, STL, cut list and drawings carry the solid; a file type that cannot says so on screen and in the file set. |
| 2.8e | The solid tools already on screen, by command and connector: extrude, revolve, hole, fillet, chamfer, shell, combine (second part of the old 5.5) | medium | 2.8b, 2.10 | One test per tool: same part both ways, same weight, same cut list. The connector builds, checks and exports a modelled part from words. |
| | Saved branch `desktop/lead-track-item-70`: parts and cut lists for a design with only modelled solids | | | See `docs/desktop-work-check.md`. |
| 2.11 | Headless speed limits, one for templates and one for parts with solids | small | 2.5, 2.8e | Tests on GitHub fail past the limit. Starting limits from measurements: 2 s a command for a template (0.5 to 0.75 s measured on our server), 4 s for a part with solids (3 s build limit from 2.5 plus loading the modeller). Tightened to GitHub's own times when built. |
| 2.12 | Local endpoint: send a design or instructions, get back the model, checks, weight and files | medium | 2.8d, 2.8e | A test sends a bed and a drawn solid part and gets the same answers as the commands, and a loaded endpoint answers a template design in under 0.25 s. It answers on this machine only; a test proves nothing outside can reach it. Hosting it is step 8.4 and waits for decision E. |
| 2.9 | **Sketch on the 3D model** | large | 2.8 (2.9a needs nothing) | Pick a plane or a face, the view turns to face it, draw with the mouse in the 3D view, and extrude by dragging or typing. The side box stays as a second way in until this is proven. |
| 2.9a | One page plan with a picture of the screen, using what Three.js and our solver already have | small | nothing | The page is on main before anything is built. No new outside software. |
| 2.9b | Pick a plane or face and the view turns to face it | medium | 2.8, 2.9a | Browser test: pick a plane, then a face of a solid; the view faces each. |
| 2.9c | Lines, rectangles, circles, arcs and slots in the 3D view, snapping to points and edges, with a size typed while drawing | large | 2.9b | A browser test per shape: drawn by mouse, snapped, sized by typing, the same sketch as the side box and the command make. |
| 2.9d | Extrude by dragging or typing | medium | 2.9c | Browser test: drag and typing the same distance give the same volume, and so does the command. |
| 2.9e | Place plates and members by clicking points, with typed X, Y, Z kept as the exact way | medium | 2.9b | Browser test: a clicked member and a typed one have the same ends. |
| 2.3 | Pattern and mirror whole features and parts, in a row and a circle (today: rows and mirrors of holes only) | medium | 1.2 | A test per pattern with a hand-worked volume; browser test; same result by command. |
| 2.4 | Open a STEP or DXF file from the screen (the engine already reads both) | medium | 1.2 | A supplier STEP and a DXF open, show their size and save with the design, on screen and by command. |
| 2.6 | Weigh three parts against Fusion, with fillets only on boxes until step 6.2 | small | 2.2, 2.3, 2.8 and one of Dave's Windows PCs | Weights match on all three. |
| 2.7 | Open up a template piece into steps a person can edit (today: view and roll back only) | medium | 2.1 | Browser test: open up a piece, change a step, the rest rebuilds, house checks still run, save and reopen; same result by command. |
| | Saved branch `desktop/item-137-partial`: trial that keeps good solids on screen when another is broken | | | See `docs/desktop-work-check.md`. |

### 3. Sheet metal on screen

The bend engine, flat pattern, laser bend lines and test bend card are built. The screen cannot add a bend yet.

**Proof:** A tray drawn on screen gives a flat file, and its folded size is right after a real bend or is labelled not calibrated.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 3.1 | Add and edit a flange on screen (today it can only be reversed) | medium | 1.2 | Browser test: add a flange, change its height, see fold and flat change, save and reopen; the same flange by command weighs and flattens the same. |
| 3.2 | Bend table editor, with a place to type a test bend | medium | 3.1 | A changed row changes the flat; a bad row is refused in plain words; a test bend can be typed by command too. |
| 3.3 | Kyle's test bend | small | Kyle and the brake; version 1 does not wait for it (decision B) | Measured flats typed in; the not calibrated note goes away for those rows. |

### 4. Version 1: install and sign off

Gerarden designs, checks and sends furniture to the shop in Ivaldi alone.

**Proof:** Every golden job green with zero skips, installed on the shop PC, signed by Dave.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 4.1 | Windows installer that works offline (pull requests 97 and 98) | medium | 1.2 | The Windows build job installs, opens, saves and uninstalls on a clean profile. |
| | Saved branch `desktop/pr108-review-ready`: safer second double-click and folder checks in the launcher | | | See `docs/desktop-work-check.md`. |
| 4.2 | Screen pass: light, dark, small screen, keyboard only, every new tool | medium | 2.1 to 2.4, 2.7 to 2.9, 3.1, 3.2 | Tester walks each screen; every high and medium finding fixed with a test first. |
| 4.5 | Proof against Fusion: five parts, clicks and minutes to finished shop files. A flat bracket with holes and slots; a mitred tube frame; a bent tray; a solid block with a pocket, rounded edges and a row of holes; a small table with a tube base and a wood top. Our own sizes, no customer data | medium | 2.3, 2.6, 2.9, 3.1, 3.2 | Five part sheets, Ivaldi's clicks and a timed run are in `docs/`. The Fusion half, by the same person on the same sheets, needs Dave's PC and is on the list with 2.6. SolidWorks only when someone has a copy. A slower result becomes a roadmap step. |
| 4.3 | Final golden run with the private jobs, and a third-party licence check | small | 1.3, 2.5, 2.6, 4.1, 4.2, the Ivaldi half of 4.5, a machine with Blender and the design agent folder | Every golden green, zero skips, none re-blessed; security check clean; every shipped library's licence is met, OpenCascade's LGPL included. |
| 4.4 | Install on the shop PC, review page and Dave's sign-off | small | 4.3 and Dave (decision C) | Ivaldi opens and makes a shop set on the shop PC with no network; Dave signs one shop set per furniture type, dated in PROOF.md. |

**Version 1 candidate:** when everything here is done except Dave's sign-off, that exact version is tagged and left alone for him. Milestones 5 to 7 start from it and do not wait for the signature (Dave, 23 Dec 2026). Steps that need a Windows PC, Fusion or Blender are listed together for him once, and work goes on past them.

### 5. Version 1.1: the shop gaps

The construction answers and leftovers cut from version 1.

**Proof:** Each new type has a signed set, and a made-up second shop passes and fails by its own rules.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 5.1 | Hatches and locks on case goods | medium | the version 1 candidate | A test per hatch and lock; Dave signs a set. |
| 5.2 | Shelving template | medium | the version 1 candidate | Builds, passes checks, Dave signs the first set. |
| 5.3 | Platform bed drawing set | medium | the version 1 candidate | Set laid out and signed. |
| 5.4 | Finish the conference table: border, spacers, bolts | small | Kyle's sizes | The open parts are on the cut and buy lists; its golden still passes. |
| 5.5 | Moved forward into 2.10, 2.8b and 2.8e (Dave, 24 Dec 2026) | | | |
| 5.6 | All shop numbers in the rule set, proven with a made-up second shop | medium | 1.3 | The same design passes one shop and fails the other, each saying why. |
| 5.7 | Bring in old Fusion jobs | medium | Dave names three jobs | Three jobs match their cut lists; the rest are listed with why not. |
| 5.8 | Automatic code quality checks, and split the two largest files | medium | the version 1 candidate | Checks run on every pull request; goldens unchanged by the split. |

### 6. The full toolset

Every sketch, solid, sheet metal and assembly tool on docs/fusion-parity.md. Surfaces are milestone 7.

**Proof:** Every row on that list except surfaces is on screen with a test, or is listed as left out.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 6.1 | Full sketcher: polygon (engine has it), ellipse, spline, text, trim, offset, project, any plane; insert SVG and a photo to trace | large | the version 1 candidate | A test per tool. |
| 6.2 | Full solids: sweep and loft (engine has both), rib, thread, draft, press pull, split and replace face, fillet and shell on any shape, construction planes, axes and points | large | 6.1 | A test per tool with a hand-worked volume. |
| 6.3 | Full sheet metal: hem, jog, contour and lofted flange, rip, unfold and refold, convert a solid, sheets laid out for nesting | large | 3.2, 6.1 | A test per tool; ProNest takes the files. |
| 6.4 | Assemblies: components, joints, moving doors and drawers | large | 6.2 | A drawer and a door move in range and collisions are named. |

### 7. Surfaces and our own renderer

Curved work, and no other program needed.

**Proof:** A curved part goes to STEP, and Dave picks our renders with Blender gone.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 7.1 | Surface tools: patch, loft, trim, stitch, thicken, free-form shapes, curvature checks; insert a mesh or decal | large | 6.2 | A test per tool; STEP opens in another program. |
| 7.2 | Built-in photo renderer in place of Blender | large | the version 1 candidate | Dave picks it side by side; no Blender left in the install. |

### 8. Every screen and the websites

One engine on desktop, browser, tablet, phone and server.

**Proof:** The bed site quotes and builds a real order on the server with no cost shown in a browser.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 8.1 | Linux desktop build | small | 4.1 | Installs and passes the same smoke test as Windows. |
| 8.2 | Tablet shop view that works offline once a job is loaded | large | 8.4 | Kyle or Brandon uses it on the floor. |
| 8.3 | Phone viewer with approve a version | medium | 8.4 | Browser test at phone size; opens a job and its cut list, and approves a version. |
| 8.4 | Hosted service: sign-in and session checks (fixes 1 and 2 of the 12 Dec security review) | large | Dave (decision E) | Security Auditor passes it before it goes live. |
| 8.5 | Quotes worked out on the server | medium | Dave's real rates (decision E) | Quotes match the shop's; a test proves no cost reaches the browser. |
| 8.6 | Bed configurator runs on the engine | large | 2.12 to build and test here; 8.4 and 8.5 to go live | A configured bed gives files and a price from the server. |
| 8.7 | Whole room builder | large | 8.6 | Two pieces build, check and price in one cart. |
| 8.8 | Shop files in the browser edition: cut list, drawings and laser DXF, with solid work sent to the server | medium | 8.4 | Browser test makes each file on the hosted edition, and they match the desktop's. |

### 9. Ready for other shops

Ivaldi can be sold.

**Proof:** A second real shop does a job on its own rules without our help.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 9.1 | Company accounts, roles and private designs | large | 8.4 | Security Auditor passes; one company cannot see another's designs. |
| 9.2 | Help, guides and a feedback button | medium | 4.4 | Ivaldi Designer follows the guides from start to finish with no other help. |
| 9.3 | Price, licence and trademark | medium | Dave (decision F) | Dave decides each, in DECISIONS.md. |
| 9.4 | Signed installer and update delivery | medium | 4.1, Dave (decision F: a signing certificate costs money) | Windows shows our name on install; an old version updates and keeps its designs. |
| 9.5 | Purchase and licence delivery | medium | 9.3 | A test purchase gives a working licence, with no real charge. |
| 9.6 | Backup and restore | medium | 8.4 | A deleted test company's designs come back complete from a backup. |
| 9.7 | First outside shop | medium | 9.1 to 9.6 and Dave picks the shop | That shop finishes a job in Ivaldi. |

## Risks

| Risk | What we do |
| --- | --- |
| Browser tests time out on slow machines, so good work cannot land | Step 1.1 first. If it is not enough, delay the second map until the first design is drawn |
| Bend sizes come from published numbers, not our brake | Every bent part says not calibrated until step 3.3 |
| The solid modeller (OpenCascade) is slow in a browser and is not our own code | Heavy solids stay on the desktop and server; speed limits are tests; replacing it is weighed after version 1 |
| Public GitHub tests cannot see the private golden jobs | Step 4.3 runs them before any release |
| Milestones 6 to 9 are much larger than version 1 | Each ships on its own; version 1 does not wait for them |

## Decisions

A, B and D are settled (23 Dec 2026, `DECISIONS.md`). Only C, E and F wait for Dave.

| | Decision | Options | My pick | If you say nothing |
| --- | --- | --- | --- | --- |
| A | Push the start-up fix to the save and shop work and run GitHub's tests? | Yes, or hold | **Settled: yes** | Done, 24 Dec |
| B | Kyle's test bend | Bend before version 1, or ship labelled not calibrated | **Settled: ship labelled not calibrated** | Kyle bends the card when the brake is free |
| C | Version 1 sign-off | Sign one set per type, or name what is wrong | Sign after step 4.3 | Nothing is released |
| D | How we build hatches, locks and shelving, and which platform bed drawing to follow | Send a house example of each, or I draft each for a yes or no | **Settled: I draft each** | Dave says yes or no later; the work does not wait |
| E | Host, sign-in service and real rates | Render (already used by our other projects), or another host | Render; I bring the cost first | Nothing is hosted and no money is spent |
| F | Price, trademark, signing certificate, first outside shop | Decide now, or near launch | Near launch | Waits for milestone 9 |

---

# Background and earlier phases (Phase 0, 7 Dec 2026)

**Result: the plan holds, but the 3D engine passed its speed test only narrowly.**

| Test | Limit | Result |
|---|---|---|
| Client E vanity wall (305 parts, 768 holes): STEP file, front, side, back, hatched section | 30 s, 2 GB | **Pass side by side: 22 to 26 s, 1.7 GB.** Fail one after another: 40 to 44 s |
| Codey king bed (68 parts), the same | | 3 to 5 s |
| STEP files opened in Fusion, every part checked | right name, right size | King 68 of 68, vanity 284 of 305 (the 21 others are handle pieces sharing one name); all within 0.0004" |
| PDF on 11 x 17 | works | 2.6 s a sheet, lines stay sharp |
| Blender 4.5 LTS | installed, locked | Uses the laptop's GPU |

Pictures: `docs/phase0/spike-king.png`, `spike-vanity.png` (private data repo, it shows a job), `fusion-import-king.png`. Detail: `docs/phase0/plan-detail.md`.

**What happened next:** Phases 1 to 7 were built and signed by 11 Dec 2026. The milestones above replace the rest of the old phase list.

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
