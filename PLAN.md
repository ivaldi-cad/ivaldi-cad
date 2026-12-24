# Ivaldi CAD: the roadmap

Updated 24 Dec 2026. **This is the only file that sets the order of work.** This first page is what to follow. Everything under "Detail" explains it. Old plans are in `docs/history/` and nobody works from them.

## Goal

A shop designs any furniture or sheet metal part in Ivaldi, checks it against its own rules, and sends it to the floor with no other CAD program. Better than Fusion and SolidWorks at that job, and worked the way Fusion is worked: sketch on a face, size it, extrude, edit from the timeline.

## Three stages (Dave, 24 Dec 2026)

| Stage | What it is | Done when |
| --- | --- | --- |
| **Alpha** | Now | Milestones 1 to 3 and the bed pilot |
| **Beta** | Full sketch, solid, sheet metal and assembly tools, drawings, cut lists, laser files, quotes, live shop rules and any AI, rock solid. **Version 1 (milestone 4) is the first beta,** used in our own shop. Milestones 5 and 6, AI5 to AI7 and L4 complete it | The release bar in milestone 4 is met, for the first beta and again for the full one |
| **Final** | The beta plus **Make**, the machine side (steps M1 to M7): from a design to a cut part with no other program. It takes the place of LightBurn and the hobby router programs, easy for a beginner, and good enough for real industry | A person cuts a part on each supported kind of machine from Ivaldi alone |

## One engine, four products

| Product | What it is | Finished when |
| --- | --- | --- |
| **Desktop** | The flagship. Installs, works offline, every tool | Five real kinds of shop part take no more clicks or minutes than in Fusion |
| **Browser** | The light version. Nothing to install | Same checks and shop files as the desktop, on a computer, tablet or phone |
| **Headless** | Commands, Claude and an endpoint. Grows alongside the desktop | It makes anything the desktop makes, same weight and cut list, inside a time limit |
| **Websites** | Bed configurator first (the pilot, steps P1 to P6), then room builder, built on headless | A customer sets one up, sees a price, and the server makes the shop files |

**Rule for every new tool:** engine first, then on screen and by command and AI connector in the same step. Done only when a test makes the same part both ways with the same weight and cut list.

**Rule for customer data, all four products:** we hold as little as we can, and only what a person chooses to give. Designs stay on their own computer. No tracking, usage or crash reports unless they turn it on. Every field we keep has a written reason, and it is easy to delete.

**Rule for logins, all four products:** we handle as few customer credentials as we can. Ivaldi never asks for, sees or stores a password. Sign-in and payment always happen on the page of the company that runs them.

## Main strength: AI drives it, and people love using it

AI facing CAD with a robust screen (Dave, 24 Dec 2026). Any AI can build in Ivaldi from its own app or from a panel inside it. A second AI from another company can check the work. A shop's own rules decide pass or fail, in a window anyone can open. It is just as good for someone who never uses AI. Now: our own AIs build and test in Ivaldi through the connector, which grows with each engine step. Sign-in inside Ivaldi and the second opinion (AI5 to AI7) come after version 1.

## Next ten steps, in order

Landed 24 Dec: timeline steps (2.1) and the speed limit (2.5). Finishing now: Combine (2.2), Windows installer (4.1), and a fault that halves a typed corner radius.

The false green goes first. Work then runs in the four lanes below the table, on separate files, with design beside them.

| | Step | Who | What | Done when |
| --- | --- | --- | --- | --- |
| 1 | 2.8a | Solids | Stop the false green | Nothing says every check passes while a solid is not checked, and the shop run names each solid it leaves out |
| 2 | S1 | Design | Three new screens for Ivaldi to choose from | Three clickable pages on Fusion's layout, each better than it in its own way, that pass a critique beside Fusion |
| 3 | P1 | Design | Pictures of the customer's bed page | Two or three pictures on Dave's daily card, with a pick |
| 4 | P2 | Pilot | Local endpoint for bed templates | Bed settings in; 3D model, plain reasons for a refusal, finished size and weight out; same answers as the commands |
| 5 | 2.8b | Solids | Solids in the part count, parts tree and weight, with a material to pick | A 4 x 4 plate and a 6 x 4 x 1 block read 2 parts, 7.35 lb |
| 6 | P3 | Pilot | The site's own private repo and server, with the leak test first | A test fails if a cost, rate, margin, cut list or shop file can reach the browser |
| 7 | 2.8c | Solids | Solids in the cut list and the checks | One test each for a solid that overlaps, one that floats and one that is sound |
| 8 | P4 | Pilot | The customer's page | On a phone: pick a bed, change size, height and finish inside the house rules, see it in 3D at once |
| 9 | 2.8d | Solids | Solids in the shop files | Every file carries the solid or says in plain words that it cannot |
| 10 | P5 | Pilot | Send a request | Our side gets the design file, cut list and shop files; nothing leaves this server |

**Lanes.** Up to four builders at once, one per lane, and only on ready work. Steps inside a lane run one after another because they share files. A file has one owner; another lane that needs a line there hands it over.

| Lane | Steps, in order | Files it owns | Waits for |
| --- | --- | --- | --- |
| **Solids** | 2.8a, 2.2, then 2.8b, 2.8c, 2.8d | `packages/app/src/model.ts`, `state.tsx`, `shop.tsx`, `solids/`; `packages/brep`; `packages/core/src/drawn.ts`, `solids.ts`, `cutlist.ts`; `packages/geom/src/checks.ts`; `packages/server/src/solids.ts`, `journal.ts`; `packages/drawings/src/shopset.ts`; `tools/shop-files.ts` | 2.8b waits for 2.8a and 2.2 to land |
| **Bed pilot** | P2, then P3 to P6 | New endpoint files in `packages/server`; then its own private repo | P4 waits for Dave's pick from P1 |
| **Commands** | 2.10, then 2.8e, AI1, AI3 | `packages/cli/src/index.ts`, `guide.ts`; `packages/mcp/src` | 2.10 waits for 2.8a to land; 2.8e for 2.8b; AI3 for 2.8c |
| **Engine and installer** | 4.1 and the corner radius fault, then the engine parts of 2.9, then 4.6 | `packages/desktop`; `packages/solver`; `packages/core/src/sketch*.ts`; new `packages/geom/src/snaps.ts` | The faces of solids in 2.9 wait for 2.8 |
| **Design** (no app code) | S1, the bed pages, card words, critique | `docs/screens/` | |

The lead alone edits `PLAN.md` and `DECISIONS.md`; a builder reports its choices and the lead writes them down. `tools/test-weights.json` is add only. Two lanes that collide twice are joined.

After these: the pilot end to end (P6), platform bed drawings (5.3), plates, members and solid tools by command (2.10, 2.8e), the AI connector for every AI (AI1), shop rule files (AI3), the new screen (S2 to S4) with the design library and hover cards in it (L1 to L3, K1, K2), sketch on the 3D model (2.9), the shop rules window (AI4), retire the old screen (S5), speed limits (2.11), the rest of the endpoint (2.12), then 2.3, 2.4, 2.7, 2.6, sheet metal, a first project guide (K3), version 1, and a trial in our own shop (4.7) before anyone outside gets it. After version 1: the AI trial, sign-in panel and second opinion (AI7, AI5, AI6), and the rest of the library (L4).

## On hold

- **All new work in the current screen** (Dave, 24 Dec 2026). It is not the target, and nobody improves it. Pull requests 110, 111 and 114 were in review and may land. 2.8, commands, engine, installer and speed limits go on, with the smallest screen change they need.
- **2.9, sketch on the 3D model,** waits for the new screen. Its plan (`docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md`) is an input to it. Its engine parts, which need no screen, may go first.
- **The screen half of 2.3, 2.4, 2.7, 3.1, 3.2 and 4.2** waits for the new screen.
- **Nothing of the new screen is built** before Dave picks (S2). The same goes for the pilot's pages (P4) and his pick from P1.
- **Hosting, a web address, payments, prices and going live** for the pilot each wait for Dave (decision E). It comes to him when P6 works, with the cost first.
- **The AI trial, panel and second opinion (AI7, AI5, AI6)** wait until version 1 is done (Dave, 24 Dec 2026). No building time goes to them before it.

---

# Detail

## What done means

- **House strengths:** furniture templates, live rule checks in plain words, and drawings, cut lists, laser files, STEP, GLB, renders and quotes straight from the model.
- **Ready for others:** accounts, private designs, help, and each shop's own rule set.

**Left out on purpose:** plastic part tools, electronics, animation, generative design, and copying Autodesk's icons or artwork (its workflow and layout are followed). Mac waits until we sell. **After finished:** stress checks and our own AI model. Machine toolpaths are no longer after: they are milestone M, the final version.

## The four products

These sections say which steps belong to which product. They do not set the order.

### Desktop: the flagship

Installs on the computer, works offline, and is better than Fusion and SolidWorks for furniture and sheet metal. It follows Fusion's workflow and layout as closely as is useful, and is ours: sketch on a face, size it, extrude, edit from the timeline. The look, icons and names are ours.

- **Works today:** templates, plates, members, locks and sizes, the timeline, extrude, revolve and hole, house checks, drawings, laser files, STEP and renders, from the double-click launcher.
- **Steps:** 2.1 to 2.9, S1 to S5, L1 to L4, K1 to K3, 3.1 to 3.3, 4.1 to 4.7, M1 to M7, 5.1 to 5.8, 6.1 to 6.4, 7.1, 7.2, 8.1.
- **Finish line:** every tool on `docs/fusion-parity.md` is on screen with a test, and on five real kinds of shop part Ivaldi takes no more clicks and no more minutes than Fusion to finished shop files (step 4.5).

### Browser: the light version

Opens in any browser with nothing to install. Heavy solid work goes to a server.

- **Works today:** https://ivaldi-cad.github.io/ivaldi-cad/ opens templates, plates, members and checks. Solids, shop files and approval renders are off there, because they need a server.
- **Steps:** it gets each new light tool from milestones 2 and 3 as it lands, then 8.2, 8.3, 8.4, 8.8.
- **Finish line:** a person designs from a template, plates, members and bends, sees every check, and gets the same shop files as the desktop, on a computer, a tablet or a phone.

### Headless: the engine with no screen

Commands, the AI connector and an endpoint, so a person, an AI or a website sends instructions and gets a design back fast.

- **Works today:** 15 commands, and a connector over them, make, change, check, price and list template designs, and make their shop files. They cannot draw a plate, a member or a solid. A king picket bed takes about 0.3 seconds a command on Dave's desktop and 0.5 to 0.75 on our server, nearly all of it start-up: once loaded, the engine builds, checks and lists that bed in about 16 thousandths of a second on our server, which is what the endpoint will give.
- **Steps:** 2.10, the command half of 2.8b to 2.8e, 2.11, 2.12, the command half of every later tool, 5.6, 8.4.
- **Finish line:** anything the desktop can make can be made by command, connector or endpoint, with the same weight, cut list and files, inside a tested time limit.

### Websites: built on headless

First the bed configurator, then the whole room builder.

- **Works today:** no site yet. Both bed templates build, check, weigh and list by command. The picket bed makes its whole shop set; the platform bed has no shop drawings yet (5.3).
- **Steps:** P1 to P6 first, 5.3, then 8.4, 8.5, 8.6, 8.7.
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

Sizes are rough: small is one change, medium a few, large many. Milestone M starts after milestone 6 and the rest of the beta, and comes before 7. Steps run in the order the rows are listed, top to bottom, unless they show no shared dependency. A step keeps its number when it moves, so 2.8 to 2.12 and S1 to S5 come before 2.3. The first page wins where the two differ. Up to four building jobs and two light ones (reading and planning) at once, as long as the server has room and no two own the same file. Each brief names its files. Pull requests land one at a time.

### 1. Steady main and finished branches

Main and the save and shop work pass every test, so every later job can land.

**Proof:** All 12 GitHub test jobs green on main twice in a row, with no skips beyond the allowed one.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 1.1 | Fix the slow start that fails the browser tests | small | nothing | **Landed 24 Dec with pull request 108.** The five tests that fail on GitHub pass there; steel looks the same before and after. |
| 1.2 | Land save, reopen and shop workflows (pull request 108) | small | 1.1 | **Landed 24 Dec.** All 12 jobs green on the exact commit; a saved design reopens and its shop files match. |
| 1.3 | Land the drawer slack, keyhole and leg table numbers in the rule set (pull request 109, in place of 76) | small | nothing | **Landed 24 Dec.** Rule tests green; a template and its check read the same number. |

### P. The bed pilot (Dave, 24 Dec 2026)

The bed configurator is the first product built on the headless engine, and the pilot website we test the engine with. It does not wait for the new screen, solids, sketching or version 1. Every problem it finds in the engine becomes an Ivaldi item, because that is the point of it.

- The site lives in its own private repo. No customer data in either repo.
- Costs, rates, margins, cut lists and shop files never reach the browser, proven by a test. No price is shown until Dave gives real rates, and never a made-up one.
- It runs on this server only, seen over Tailscale. Test requests go nowhere outside it.
- No customer account and no password. A person can design, size and view a bed without giving us anything. Only a request asks for contact details: a name and one way to reach them. Anything else is marked optional.
- No ad or tracking scripts.

**Proof:** On a phone over Tailscale, a person sets up a bed, sees it in 3D and sends a request, and our side has the design file, cut list and shop files a minute later.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| P1 | Two or three pictures of the customer's page, phone and computer, with a pick | small | Dave to choose | They are on his daily card. No page is built before his pick. |
| P2 | Local endpoint for bed templates only (first part of 2.12), in this repo and in its own files | medium | 2.8a | Settings in; a preview 3D model, refusals in customer words with the nearest size that works, and the finished size and weight out. A test compares both beds with the commands. A loaded endpoint answers in under 0.25 s. It answers on this machine only. |
| P3 | Private repo and small server for the site, leak test first | small | P2 | The test fails on a cost, a rate, a margin, a cut list, a drawing or a laser file in anything sent to the browser, and passes on the real site. A written list gives a reason for every field we keep, and a second test fails if a page collects a field that is not on it, or loads anything from another site. |
| P4 | The page: pick a bed, size, height and finish; 3D at once | medium | P1 picked, P3 | Browser test at phone and computer size, by touch and by keyboard. A size the house rules refuse says why and what works. |
| P5 | Send a request | medium | P3 | A test request leaves a design file, cut list and shop files in a private folder on this server, and the customer sees a plain thank you. Nothing is mailed or sent out. It asks for a name and one way to reply, no account, and those details are kept on our side only. One command on our side finds and deletes everything about a person, with a test. |
| P6 | End to end on this server over Tailscale, and what the engine got wrong | small | P4, P5 | The proof above, tested by the Tester; each engine problem is an item; decision E goes to Dave with the cost first. With it goes a recommended time limit for old requests, and which tax or order records must be kept. |

### 2. Finish drawing and solids on screen

A person can draw, change and reorder a real part without Fusion. Dave tried designing from scratch on 24 Dec: solids become real parts first (2.8), then a new screen (S1 to S5), then sketching on the 3D model in that screen (2.9), ahead of every other new tool. Work already started (2.1, 2.2, 2.5 and 4.1) finishes. Version 1 may land later because of it.

**Proof:** Three parts drawn from scratch in the 3D view are counted, checked, listed and weigh the same as in Fusion, and an early change rebuilds the rest.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 2.1 | Move, turn off and add steps in the timeline (pull request 79, rebuilt on today's main) | medium | 1.2 | **Landed 24 Dec (pull request 110).** Browser test: move a step, turn it off, add one at the marker, save and reopen. |
| 2.2 | Combine any two solids: join, cut and intersect (today: join two overlapping boxes) | medium | 1.2 | A test per operation with a hand-worked volume. |
| 2.5 | Speed limit for modelled parts | small | nothing | **Landed 24 Dec (pull request 111).** A test that fails when a modelled part goes over its build time limit. |
| 2.8 | **Solid parts are real parts.** Parts made with Extrude or Revolve, and changed by Hole, Fillet, Chamfer, Shell or Combine | large | 2.1, 2.2 (2.8a needs nothing) | Each is in the parts tree, part count, weight, cut list, checks (overlap and floating included) and shop files, in a material Dave picks. Where a file type cannot carry a solid yet, the screen and the file set say so in plain words. Hand-worked weights, and a browser test of Dave's exact steps: a 4 x 4 plate in 11 ga, a 6 x 4 sketch, Extrude 1 as a new part. |
| 2.8a | Stop the false green | small | nothing | While any solid is not covered by the checks, the top bar, the check command and the connector do not say every check passes, and the shop run names each solid it leaves out. |
| 2.8b | Parts tree, count and weight, with a material to pick, in the engine, on screen and in what the commands and connector report | medium | 2.1, 2.2, 2.8a | The block reads 2 parts and 7.35 lb with the plate (24 cu in of steel, 6.81 lb, plus 0.54 lb); in another material it weighs by that material's density. The commands read the same from the same file. |
| 2.8c | Cut list and checks | medium | 2.8b | The block is on the cut list; one test each for a solid that overlaps a plate, one that floats and one that is sound. |
| 2.8d | Shop files | medium | 2.8c | STEP, GLB, STL, cut list and drawings carry the solid; a file type that cannot says so on screen and in the file set. |
| 2.10 | Plates and members by command and AI connector, as on screen: add, change, take out, move, turn off (first part of the old 5.5) | medium | 2.1 | A test makes the same plate with holes and the same mitred frame by command, by connector and on screen: same weight, same cut list. |
| 2.8e | The solid tools already on screen, by command and connector: extrude, revolve, hole, fillet, chamfer, shell, combine (second part of the old 5.5) | medium | 2.8b, 2.10 | One test per tool: same part both ways, same weight, same cut list. The connector builds, checks and exports a modelled part from words. |
| | Saved branch `desktop/lead-track-item-70`: parts and cut lists for a design with only modelled solids | | | See `docs/desktop-work-check.md`. |
| 2.11 | Headless speed limits, one for templates and one for parts with solids | small | 2.5, 2.8e | Tests on GitHub fail past the limit. Starting limits from measurements: 2 s a command for a template (0.5 to 0.75 s measured on our server), 4 s for a part with solids (3 s build limit from 2.5 plus loading the modeller). Tightened to GitHub's own times when built. |
| 2.12 | The rest of the local endpoint (beds come first, in P2): send any design or instructions, get back the model, checks, weight and files | medium | P2, 2.8d, 2.8e | A test sends a bed and a drawn solid part and gets the same answers as the commands, and a loaded endpoint answers a template design in under 0.25 s. It answers on this machine only; a test proves nothing outside can reach it. Hosting it is step 8.4 and waits for decision E. |
| S1 | **The new screen.** Three full screens as clickable pages, by Ivaldi Designer with the lead. All three start from Fusion's layout, so a Fusion user's hands already know the way: tools along the top, parts tree at the left, the 3D view as the main thing, timeline along the bottom, a view cube, right click and familiar keys. They differ in how they improve on it. Look, icons, names and words are ours, and no Autodesk artwork is copied | medium | nothing | Each page does the same job: new from scratch, sketch on a face in the 3D view, type a size, extrude, add a hole, change an early step in the timeline, see the cut list. No form is filled in to place a part. Each shows the shop rules window, the design library, hover cards and a closed place for the AI panel, and says which of `docs/PAIN-POINTS.md` it answers. **Beauty is a gate:** Ivaldi Designer and Fusion Expert, who did not draw them, judge each beside Fusion on the same job, and weak ones are redone before Dave sees them. |
| S2 | Dave picks one, from pictures on his daily card with a recommendation | small | S1, Dave (decision G) | His pick is in `DECISIONS.md`. Nothing is built before it. |
| S3 | Build the new screen beside the old one: the 3D view, how tools appear, the timeline | large | S2, 2.8b | Browser test does the S1 job on a real design. The old screen stays the one that opens. |
| S4 | Move every tool, key and check over, in small pull requests from a written list of what works today | large | S3 | Every line of the list passes in the new screen, by mouse and by keyboard, and every tool has its card (K2). The new screen is the one that opens. |
| 2.9 | **Sketch on the 3D model,** built only in the new screen | large | 2.8, S3 (2.9a needs nothing) | Pick a plane or a face, the view turns to face it, draw with the mouse in the 3D view, and extrude by dragging or typing. The side box stays as a second way in until this is proven. |
| 2.9a | One page plan that holds for any screen: mouse to sketch, snapping, typed sizes, what the server sends | small | nothing | The page is on main. It feeds S1 and S3. |
| 2.9b | Pick a plane or face and the view turns to face it | medium | 2.8, 2.9a, S3 | Browser test: pick a plane, then a face of a solid; the view faces each. |
| 2.9c | Lines, rectangles, circles, arcs and slots in the 3D view, snapping to points and edges, with a size typed while drawing | large | 2.9b | A browser test per shape: drawn by mouse, snapped, sized by typing, the same sketch as the side box and the command make. |
| 2.9d | Extrude by dragging or typing | medium | 2.9c | Browser test: drag and typing the same distance give the same volume, and so does the command. |
| 2.9e | Place plates and members by clicking points, with typed X, Y, Z kept as the exact way | medium | 2.9b | Browser test: a clicked member and a typed one have the same ends. |
| S5 | **Retire the old screen** (last step of the new screen) | small | S4, 2.9 | The old layout's code, styles and tests are gone, everything on the S4 list still passes, and the side box goes with it. |
| 2.3 | Pattern and mirror whole features and parts, in a row and a circle (today: rows and mirrors of holes only) | medium | 1.2, S3 for the screen half | A test per pattern with a hand-worked volume; browser test; same result by command. |
| 2.4 | Open a STEP or DXF file from the screen (the engine already reads both) | medium | 1.2, S3 for the screen half | A supplier STEP and a DXF open, show their size and save with the design, on screen and by command. |
| 2.6 | Weigh three parts against Fusion, with fillets only on boxes until step 6.2 | small | 2.2, 2.3, 2.8 and one of Dave's Windows PCs | Weights match on all three. |
| 2.7 | Open up a template piece into steps a person can edit (today: view and roll back only) | medium | 2.1, S3 for the screen half | Browser test: open up a piece, change a step, the rest rebuilds, house checks still run, save and reopen; same result by command. |
| | Saved branch `desktop/item-137-partial`: trial that keeps good solids on screen when another is broken | | | See `docs/desktop-work-check.md`. |

### AI. Any AI drives it (Dave, 24 Dec 2026)

A main strength next to the four products, not a late extra. It does not jump ahead of 2.8a, solid parts or the bed pilot. AI1, AI3 and AI4 are part of version 1. **The connector we already have is what matters now:** it stays working and gains each new engine tool in the same step, so our own AIs can build and test. AI5, AI6 and AI7 come after version 1 and do not hold it up (Dave, 24 Dec 2026).

- AIs build and advise. The house checks alone decide pass or fail. No AI may change a rule or a check to get a pass: the connector has no way to approve a rule.
- A pasted key is a last resort the person chooses. It stays in their own computer's secure store and is never sent to us. No login or key is ever in a design file, a log, the repo or a browser page.
- Ivaldi shows what a design sends to an AI. Customer names and prices stay out unless the person turns that on.
- **Ivaldi builds no AI login of its own.** Connect starts the company's own unmodified program (Claude Code, Codex, Antigravity) on the person's computer and opens that company's own sign-in page, the way a shop checkout opens Plaid. The company's program keeps the login. Ivaldi never sees, stores or passes on a password or token.
- **Plumbing, chosen by Dave:** Agent Client Protocol (Apache 2.0) and its registry, made for putting an outside AI inside another program. The AI then drives Ivaldi through our own connector. **Fallback:** the company's program in a small built-in terminal, with xterm.js (MIT). Licence, upkeep and security are checked before anything is added.
- **Connect is not a fixed list of three.** It reads the Agent Client Protocol registry (Apache 2.0), so a new AI service can show up without us building it. It shows the ones that passed our own test, at the version we tested. The rest sit under "Other, not tested by Ivaldi". Each agent's own licence and its company's terms are checked before it is shown as tested; Claude's entry waits for its company's answer.
- **What the terms say (AI2, 24 Dec).** The connector (AI1) is open to all three on the person's own computer, so it comes first. Inside Ivaldi: Antigravity may run over Agent Client Protocol. Claude Code may run unmodified in a built-in terminal once its Commercial Terms are accepted, and over the protocol only with approval or an API key. Codex with a ChatGPT login is barred over the protocol once Ivaldi is sold, and the terminal is not covered in writing. So the panel starts with Antigravity, and the other two wait for a written answer and Dave's yes.
- A service that does not fit gets its own Connect button or sign-in step, by a route that company allows. One awkward service never holds up the rest.
- We follow each company's own terms and never build around them. No accounts, keys, agreements or spending without Dave's yes, and no question goes to a company without it.

**Proof:** The same written instructions give the same part, weight and cut list through each kind of AI app we can test. A second AI finds a planted mistake. A rule changed in the window changes what passes, and only a person can approve it.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| AI1 | The AI connector, not only for Claude: Claude, ChatGPT and Codex, and Antigravity, each in that company's own app on the person's own plan | medium | 2.10, 2.8e | A test sends the same instructions through each kind of app we can test here and gets the same part, weight and cut list. A short setup page for each. An app that can only reach a connector on the internet says so and waits for 8.4. |
| AI2 | **Done 24 Dec: `docs/ai-company-terms.md`.** What each company allows, from its current official terms, read by IT & Security with links and dates: starting its unmodified program from another one, Agent Client Protocol, a built-in terminal | small | nothing | One page in `docs/`: for each company, allowed, not allowed or not said. Drafted questions for what is not said, sent only with Dave's yes. Later agents from the registry get the same check, one at a time, before they are shown as tested. Confirmed again before Ivaldi ships to any other shop. |
| AI3 | A shop's own rule file by command: open, load, change, and every check as pass, fail or not covered with the reason and the parts (brought forward from 5.6) | medium | 2.8c | A made-up shop's file changes what passes. A drafted rule does nothing until a person approves it, and the change says who and when. |
| AI4 | Shop rules window: open, load and edit the rules in plain words, see each check, and light the part up in 3D | large | AI3, S3 | Browser test: open a rule, change it, see a pass become a fail and the part light up, by mouse and by keyboard. Gerarden's set is the first. An AI may draft a rule from plain words; a person approves it. |
| AI7 | Small trial on our server, before the panel is designed in detail: Antigravity, which speaks Agent Client Protocol itself, makes a template bed through our connector, and Codex, another company's AI, checks it | small | the version 1 candidate | The bed matches the one made by command: same weight, same cut list. The checker finds a planted wrong size. No account made, no new software added, nothing but the test design sent. A page says what worked, what did not, and which route each company gets. It also reads the registry and says how one of its agents is found, started and held at a tested version. |
| AI5 | AI panel: connect one or more AIs (Connect opens that company's own sign-in page), pick which one builds, see each step in the timeline, undo it | large | the version 1 candidate, AI1, AI2, AI7, S4, Dave (decision H) | Every AI change is a normal step a person can edit or undo. Model names come from a list that updates, none fixed in code. A test proves no key or login is in a design file, a log or a page. The list of services comes from the registry, not from code. A test proves an agent that updated itself past the tested version is marked not tested, and "Other" says so in plain words. |
| AI6 | Second opinion: an AI from a different company checks the design against the drawing, the request and the shop rules | medium | the version 1 candidate; AI1 for the first form (each AI in its own app); AI5 for the button | It names a planted wrong size, a missed request and a broken rule. Its words never change pass or fail. |

### L. The design library (Dave, 24 Dec 2026)

Pick the folders where your designs live, and see them fast. Dave wants what Fusion's file panel does, without its layout, its slowness or its single view.

- The person keeps a plain list of source folders: add, remove or turn off, as many as they want, on the computer and synced side by side. All show together as one library, with each design's source shown. Removing a folder from the list never touches its files. One folder is marked as where new designs save, and it can be changed. A Google Drive, OneDrive or Dropbox folder works because that company's own program syncs it. Ivaldi has no cloud of its own, no login for this, and holds none of the files.
- The files are the truth. The list and pictures are a cache on the computer that can be thrown away and rebuilt. A change made in Windows Explorer shows up by itself.
- Folders and names stay as the person made them. The customer, job and item come from inside the design file, not from where it sits.
- It builds on what we have: a design is already one plain file, saved in customer and job folders.
- **Weight and checks are worked out, not read,** and a large piece can take many seconds. The library shows the last result only while the design, the rules and the engine are the same as when it was worked out. Otherwise it says "not checked". It never shows an old pass.

**Proof:** On a made-up library of 2,000 designs, a person finds and opens one by typing a few letters, and no newer save is ever lost.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| L1 | Folders and the list, in the engine and by command and connector: add, remove or turn off a folder, mark the one new designs save to, list, sort, search, filter by source | medium | 2.8c for solid weights and checks | Tests on GitHub fail past the limit. With the cache built, 2,000 designs list in under 1 second and a search answers in under a tenth of a second. The first time a folder is added, names show as they are found and the rest fills in. A cache that is deleted rebuilds to the same list. A file added, renamed or removed outside Ivaldi shows up by itself. A local and a synced folder list as one library with each source named. A test proves that removing a folder leaves every file as it was. |
| L2 | Safe with synced folders | medium | L1 | One test each: a half synced file; an online only file, listed by name and not downloaded just to list it; the same design open on two computers; a sync program's conflict copy; a folder that is offline or missing, which keeps its last list, is marked so and never blocks the others. A save checks the file first: if someone saved a newer one, both are kept and shown, and the person picks. |
| L3 | On the new screen: the list of source folders, and the list view with search, sort and filter by source | medium | L1, L2, S3 | Browser test by mouse and by keyboard: add two folders, turn one off, search, sort, filter by source, open. The same 2,000 designs show in under 1 second. It lands with S4. |
| L4 | After version 1: large pictures, details with columns a person picks, more filters, recent and pinned, the choice remembered, move and delete | large | L3, the version 1 candidate | Browser test per view. Pictures load after the list, never before it. Moving and deleting ask first, and a deleted design is in the recycle bin; where a folder has no recycle bin, it says so and deletes nothing. |

### K. Hover cards and help (Dave, 24 Dec 2026)

Rest the mouse on something and a small card explains it, with a picture and a way into the help. It jumps ahead of nothing.

- **One source.** The card, the help page and what an AI is told about a tool come from the same text, so they cannot disagree. The commands already work this way: `packages/cli/src/guide.ts` feeds the guide, `ivaldi help` and the connector. K1 builds on it.
- **Pictures are made from the real app by a script,** so they do not go out of date. Until 9.2 a card may have words only.

**Proof:** A test finds no tool on the new screen without its card, and Ivaldi Designer finishes a first project with nothing but the guide.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| K1 | One text per tool, size and check: name, one plain sentence, key, more. Read by the screen, the help pages, the commands and the connector | small | S3 | A test compares what each of them shows with the one text. |
| K2 | The card on the new screen, with its words. It comes with each tool as S4 moves it over | medium | K1, S3 | A test fails for a tool without a card. Browser test: it opens after a short pause by mouse, by keyboard and by a long press, never covers what it points at, closes with Escape and can be turned off. A failed check's card says what is wrong and how to fix it. |
| K3 | A short first project guide, from new to shop files, opened inside Ivaldi | small | S4, 2.9, L3 | It opens with no network. Ivaldi Designer follows it from start to finish with no other help. |

The rest is step 9.2: a page per tool, all the pictures, more guides, and the same pages on the web.

### 3. Sheet metal on screen

The bend engine, flat pattern, laser bend lines and test bend card are built. The screen cannot add a bend yet.

**Proof:** A tray drawn on screen gives a flat file, and its folded size is right after a real bend or is labelled not calibrated.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 3.1 | Add and edit a flange on screen (today it can only be reversed) | medium | 1.2, S3 for the screen half | Browser test: add a flange, change its height, see fold and flat change, save and reopen; the same flange by command weighs and flattens the same. |
| 3.2 | Bend table editor, with a place to type a test bend | medium | 3.1 | A changed row changes the flat; a bad row is refused in plain words; a test bend can be typed by command too. |
| 3.3 | Kyle's test bend | small | Kyle and the brake; version 1 does not wait for it (decision B) | Measured flats typed in; the not calibrated note goes away for those rows. |

### 4. Version 1: install and sign off

Gerarden designs, checks and sends furniture to the shop in Ivaldi alone.

**Proof:** Every golden job green with zero skips, installed on the shop PC, signed by Dave.

**Release bar (Dave, 24 Dec 2026).** Quality sets the date. A later date is fine, skipped checks are not. Nobody outside gets a version until all of this is true of that exact version:

1. No known serious or medium bug.
2. Every test green, none skipped (4.3).
3. Past real shop jobs, rebuilt, match their cut lists. This runs privately and never goes in this public repo (4.3).
4. Save, crash and reopen loses nothing, by test (4.3).
5. It installs, opens and works on a clean Windows computer with no internet (4.1, 4.4).
6. A trial period of real use in our own shop (4.7).
7. Every update goes to a test copy first, and going back to the last good version takes one step (4.6).

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 4.1 | Windows installer that works offline (pull requests 97 and 98) | medium | 1.2 | The Windows build job installs, opens, saves and uninstalls on a clean profile. A test proves the installed program sends nothing out unless the person turns it on. |
| | Saved branch `desktop/pr108-review-ready`: safer second double-click and folder checks in the launcher | | | See `docs/desktop-work-check.md`. |
| 4.2 | Screen pass on the new screen: light, dark, small screen, keyboard only, every new tool | medium | 2.1 to 2.4, 2.7 to 2.9, S5, L3, K2, K3, AI4, 3.1, 3.2 | Tester walks each screen; every high and medium finding fixed with a test first. |
| 4.5 | Proof against Fusion: five parts, clicks and minutes to finished shop files. A flat bracket with holes and slots; a mitred tube frame; a bent tray; a solid block with a pocket, rounded edges and a row of holes; a small table with a tube base and a wood top. Our own sizes, no customer data | medium | 2.3, 2.6, 2.9, 3.1, 3.2 | Five part sheets, Ivaldi's clicks and a timed run are in `docs/`. The Fusion half, by the same person on the same sheets, needs Dave's PC and is on the list with 2.6. SolidWorks, with nothing bought or signed up for: the steps for the same five parts are counted from its published help pages, each one linked, and marked as counted, not timed. We claim speed only if a person who owns it runs our sheets; asking one waits for Dave. Both companies' licence terms are read before any comparison is made public. A slower result becomes a roadmap step. |
| 4.3 | Final golden run with the private jobs, and a third-party licence check | small | 1.3, 2.5, 2.6, 4.1, 4.2, the Ivaldi half of 4.5, a machine with Blender and the design agent folder | Every golden green, zero skips, none re-blessed; past shop jobs match their cut lists; the program is killed in the middle of work and of a save, and nothing is lost; security check clean; every shipped library's licence is met, OpenCascade's LGPL included. |
| 4.6 | Test copy first, and one step back | medium | 4.1 | A test copy installs beside the real one with its own settings, and an update reaches it first. A test updates, goes back in one step, and every design still opens. |
| 4.4 | Install on the shop PC, review page and Dave's sign-off | small | 4.3, 4.6 and Dave (decision C) | Ivaldi opens and makes a shop set on the shop PC with no network; Dave signs one shop set per furniture type, dated in PROOF.md. |
| 4.7 | Trial in our own shop | medium | 4.4, 4.6 | Four weeks of real use on at least five real jobs, with no serious or medium fault in the last two weeks. Every fault found becomes an item with a test. Nobody outside gets Ivaldi before this. |

**Version 1 candidate:** when everything here is done except Dave's sign-off, that exact version is tagged and left alone for him. Milestones 5 to 7 start from it and do not wait for the signature (Dave, 23 Dec 2026). Steps that need a Windows PC, Fusion or Blender are listed together for him once, and work goes on past them.

### 5. Version 1.1: the shop gaps

The construction answers and leftovers cut from version 1.

**Proof:** Each new type has a signed set, and a made-up second shop passes and fails by its own rules.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 5.1 | Hatches and locks on case goods | medium | the version 1 candidate | A test per hatch and lock; Dave signs a set. |
| 5.2 | Shelving template | medium | the version 1 candidate | Builds, passes checks, Dave signs the first set. |
| 5.3 | Platform bed drawing set. Moved forward: the pilot's second bed needs it | medium | P5; Dave says yes or no later (decision D) | Set laid out and signed. |
| 5.4 | Finish the conference table: border, spacers, bolts | small | Kyle's sizes | The open parts are on the cut and buy lists; its golden still passes. |
| 5.5 | Moved forward into 2.10, 2.8b and 2.8e (Dave, 24 Dec 2026) | | | |
| 5.6 | The rest of the shop numbers in the rule set, proven with a made-up second shop (rule files come first, in AI3) | medium | AI3 | The same design passes one shop and fails the other, each saying why. |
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

### M. Make: from a design to a cut part (Dave, 24 Dec 2026)

The final version. It starts when the beta is done. Until then only M0, and the rule that nothing built today blocks it.

Dave: "our final version needs to compete against these other tools, so we need to be able to program CAM. We need to be able to program lasers, especially geared towards the hobbyist ... We want to replace these tools ... definitely be on the more approachable end. And be able to service the real industry as well."

- **Two ways in, one engine.** Simple: pick your machine, your material and what you want, and get a safe job, with hover cards. Pro: every setting. A beginner never has to see the second.
- **Safety is a gate.** These machines start fires and take fingers. No bot ever moves a real machine; a person does every real run. An unknown machine or material gets no guess, only a plain refusal. A driver counts as supported only after an air cut and a scrap test on the real machine, signed by a person. The machine's own stop button is always the real stop.
- **Licences first.** GPL code cannot go into a program we sell closed. Nothing is added without Dave's yes.
- **What today's engine gives it:** arcs stay true arcs from the sketch to the laser file, one unit inside (inches), and a rule set that already holds stock and the saw's kerf.
- **Inches only stays.** A machine file that must be in millimetres is converted as it is written, and nowhere else. Many hobby users outside the US will ask for a metric screen; that is for Dave, with decision I.
- **What is missing:** text, splines, SVG and photos (6.1), engraving lines (every laser line is on one layer today), and one place for tools, speeds and materials. They go in the rule set when built, not in the tools.

**Proof:** The same design, cut from Ivaldi alone on a laser and on a router, measures right, and a beginner does the first one with the simple way in.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| M0 | Research page: open source and its licences, machine controls, competitors and prices, safety, a machine list | small | nothing | `docs/research/make-2026-12-24.md` is on main. It buys nothing and picks nothing. |
| M1 | Toolpath engine that knows no brand: operations, tools, materials, speeds, one output driver per family of machines, and **a picture of every cut before any file is written** | large | the full beta, Dave (decision I) | Hand-worked paths per operation. The picture is drawn from the finished machine file, not from the plan, and stops on a gouge, a clamp, a bed limit or a wrong tool. It gives the time. |
| M2 | Laser, lines first: cut, score, fill, layers with speed and power, material library, test grid, kerf, tabs, lead ins, cut order. GRBL lasers, then Ruida | large | M1, 6.1 | A person signs an air cut and a scrap test per driver; the part measures right. |
| M3 | Laser, pictures: photo engrave, then lining up by camera | medium | M2 | A photo and a printed sheet each come out in place on scrap, signed by a person. |
| M4 | Hobby router: pocket, profile, drill, V carve, tabs, ramps, two sided work, tool library with safe starting speeds. Shapeoko and other GRBL machines | large | M1, 6.1 | A person signs an air cut and a scrap part per machine; both sides of a two sided part line up. |
| M5 | Watch it cut in full 3D: the stock being removed, holder and clamps included | medium | M1, M4 | A planted crash of each kind is caught. |
| M6 | Run the machine: jog, set zero, probe, pause, resume | large | M2 or M4 signed on real machines | A lost cable, a closed lid and a closed program each end safely, tested on a stand-in first and then by a person at the machine. |
| M7 | Industry: nesting, plasma and fiber tables, tool changes, 3D surfacing, output for common industrial controls. ProNest keeps taking our files meanwhile | large | M4, M5, Dave names the machines | Each control has its own signed test. |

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
| 8.4 | Hosted service: sign-in and session checks (fixes 1 and 2 of the 12 Dec security review) | large | Dave (decision E) | Security Auditor passes it before it goes live. Sign-in goes through an established sign-in service; a test proves no password reaches or is stored by us. The list of fields with reasons, the test for it and the delete command from the pilot apply to every hosted page. |
| 8.5 | Quotes worked out on the server | medium | Dave's real rates (decision E) | Quotes match the shop's; a test proves no cost reaches the browser. |
| 8.6 | The bed site goes live, with prices. Built and proven in the pilot (P1 to P6) | medium | P6, 8.4, 8.5, Dave (decision E) | A configured bed gives files and a price from the server. |
| 8.7 | Whole room builder | large | P6 and what it taught us, 8.6 | Two pieces build, check and price in one cart. |
| 8.8 | Shop files in the browser edition: cut list, drawings and laser DXF, with solid work sent to the server | medium | 8.4 | Browser test makes each file on the hosted edition, and they match the desktop's. |

### 9. Ready for other shops

Ivaldi can be sold.

**Proof:** A second real shop does a job on its own rules without our help.

| Step | Work | Size | Needs | Done when |
| --- | --- | --- | --- | --- |
| 9.1 | Company accounts, roles and private designs | large | 8.4 | Security Auditor passes; one company cannot see another's designs. People sign in through the same service as 8.4; we hold no passwords. |
| 9.2 | Help, guides and a feedback button, built on K1 to K3: a page per tool, pictures for every card and page made from the real app by a script, and the same pages on the web | medium | 4.4, and 8.4 for the web | Every tool has a page that opens offline. A test fails when a picture is older than the screen it shows. Ivaldi Designer follows the guides from start to finish with no other help. |
| 9.3 | Price, licence and trademark | medium | Dave (decision F) | Dave decides each, in DECISIONS.md. |
| 9.4 | Signed installer and update delivery | medium | 4.1, Dave (decision F: a signing certificate costs money) | Windows shows our name on install; an old version updates and keeps its designs. |
| 9.5 | Purchase and licence delivery | medium | 9.3 | A test purchase gives a working licence, with no real charge. Payment happens on the payment company's own page; no card number reaches us. |
| 9.6 | Backup and restore | medium | 8.4 | A deleted test company's designs come back complete from a backup. |
| 9.7 | First outside shop | medium | 9.1 to 9.6 and Dave picks the shop | That shop finishes a job in Ivaldi. |

## Risks

| Risk | What we do |
| --- | --- |
| Browser tests time out on slow machines, so good work cannot land | Step 1.1 first. If it is not enough, delay the second map until the first design is drawn |
| Bend sizes come from published numbers, not our brake | Every bent part says not calibrated until step 3.3 |
| The solid modeller (OpenCascade) is slow in a browser and is not our own code | Heavy solids stay on the desktop and server; speed limits are tests; replacing it is weighed after version 1 |
| Public GitHub tests cannot see the private golden jobs | Step 4.3 runs them before any release |
| A synced folder hands us a half file, or two computers save the same design | L2 comes before anyone can choose a folder on screen, with a test for each case |
| Google allows Antigravity over the protocol, but users report suspended accounts, cause not stated | AI7 is one small run with the unmodified program, inside the terms. Stop at the first warning |
| The new screen drops something that works today | S4 works from a written list, and the old screen stays until S5 |
| Work drifts back to an old plan or the old screen | This page is the only order of work; old plans are in `docs/history/` and say so |
| A cutting machine hurts someone or starts a fire | The safety gate in milestone M: no bot moves a machine, no guess, a signed scrap test per driver |
| Milestones 6 to 9 and Make are much larger than version 1 | Each ships on its own; version 1 does not wait for them |

## Decisions

A, B and D are settled (23 Dec 2026, `DECISIONS.md`). Only C, E, F, G, H and I wait for Dave, H not until version 1 is done and I not until the beta is.

| | Decision | Options | My pick | If you say nothing |
| --- | --- | --- | --- | --- |
| A | Push the start-up fix to the save and shop work and run GitHub's tests? | Yes, or hold | **Settled: yes** | Done, 24 Dec |
| B | Kyle's test bend | Bend before version 1, or ship labelled not calibrated | **Settled: ship labelled not calibrated** | Kyle bends the card when the brake is free |
| C | Version 1 sign-off | Sign one set per type, or name what is wrong | Sign after step 4.3 | Nothing is released |
| D | How we build hatches, locks and shelving, and which platform bed drawing to follow | Send a house example of each, or I draft each for a yes or no | **Settled: I draft each** | Dave says yes or no later; the work does not wait |
| E | Host, sign-in service, payment company, real rates and how long old requests are kept | Render (already used by our other projects), or another host | Render; I bring the cost first, when the pilot works end to end (P6) | Nobody is signed up with, nothing is hosted and no money is spent |
| I | Test machines for Make, and any outside code or cost in it | The list from the research page (M0), smallest first | Comes with the list and prices, when the beta is done | Nothing is bought, and M1 waits |
| F | Price, trademark, signing certificate, first outside shop | Decide now, or near launch | Near launch | Waits for milestone 9 |
| G | Which new screen | One of three clickable pages (S1) | Comes with the pictures | Nothing of the new screen is built; the engine and headless steps go on |
| H | AI inside Ivaldi: which companies, and any paid key | Antigravity first, and the others as their companies answer (`docs/ai-company-terms.md`); or all wait; or none | Each person's own program and plan; we pay for none. OpenRouter (one sign-in, many models, paid by use) is weighed later, not built | The panel is not connected to anything; every AI still works from its own app (AI1) |
