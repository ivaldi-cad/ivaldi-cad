# Ivaldi CAD: the roadmap

**This is the only file that sets the order of work.** `docs/roadmap.html` is the same tree to open and close, made from this file by `node tools/roadmap.mjs`. Old plans are in `docs/history/` and nobody works from them.

## Goal

A shop designs any furniture or sheet metal part in Ivaldi, checks it against its own rules, sends it to the floor, and in the end cuts it, with no other program. Better than Fusion and SolidWorks at that job, worked the way Fusion is worked, and just as good with an AI at the wheel as with a hand on the mouse.

## How to read this

- **Shape:** goal, then stage (Alpha, Beta, Final), then milestone, then step, then jobs. A job is about one small pull request.
- **Detail stops where guessing starts.** Alpha and the first beta are broken into jobs. The rest of the Beta stops at steps with proof. The Final stops at steps with proof and open questions; it is broken down when we get near.
- **States in this file:** `done`, `in progress`, `to do`, `needs Dave`, `parked`, `cut`. The page works out the rest: a `to do` step is **ready** when everything it waits for is done, **needs Dave** when only his answer is missing, and **waiting** otherwise.
- **Sizes are rough:** small is one change, medium a few, large many. There are no dates, because they would be guesses.
- **A step keeps its number when it moves.** Numbers do not show the order; the lanes do.

## How to start a step

1. Take the first ready step in your lane (`node tools/roadmap.mjs --ready` lists them). Read its milestone too: the notes there are part of the step.
2. Work on your own branch from `main` in your own folder, `lead/<step>`. Touch only the files the step names. Need a line in a file another lane owns? Ask the lead, who passes it to that owner. A command also adds its one line to `packages/cli/src/index.ts`, `packages/cli/src/guide.ts` and `packages/mcp/src/tools.ts`; those lines go through the Commands lane.
3. Read `CLAUDE.md`. On our server, `. /home/orca/.cache/ivaldi-ci-env/env.sh` sets the right Node, and `npm ci` installs what the lockfile names. The website steps live in their own private repo, `SafetyDav3/bed-configurator`, with its rules in its README. There, the pull request goes in that repo with its own tests green, and a second small one here sets the State.
4. Write the test that proves the step first, and see it fail. Then the smallest change that passes it.
5. On our server run only the test files you touched, with `heavy` in front of anything that opens a browser or builds the app (`heavy node --test <file>`). Never run `npm test` there. Push a draft pull request and GitHub runs everything in 12 jobs.
6. In the same pull request, set the step's **State**, tick its jobs, and run `node tools/roadmap.mjs`. Change nothing else in this file; send the lead your choices for `DECISIONS.md`.
7. Found work that is missing? Finish your own step. Add the new one under the step it came from, with why, and "found while building" that step. The lead places it, parks it, or takes it to Dave.
8. Done means the proof passes on the exact commit, all 12 jobs are green after bringing it up to main, and the bot named under **Checks** has looked once. The lead merges.

## Rules for every step

- **Both ways.** Engine first, then on screen and by command and AI connector in the same step. A test makes the same part both ways with the same weight and cut list.
- **Quality sets the date.** No skipped test, no raised limit, no changed golden to get green.
- **Least customer data.** We hold only what a person chooses to give, each field with a written reason, easy to delete. Designs stay on the person's computer. No tracking, usage or crash reports unless they turn it on.
- **No credentials.** Ivaldi never asks for, sees or stores a password. Sign-in and payment happen on the page of the company that runs them. An AI login stays with that AI company's own program.
- **Works offline.** The desktop needs no internet and no account.
- **This repo is public.** No customer names, prices, private drawings, keys or personal paths.
- **Only Dave** spends money, signs up, agrees to terms, opens anything to the internet, contacts a customer, or deletes what a person made.
- **Inches only.** Plain words, no em or en dashes.
- **Nothing is dropped quietly.** A cut or parked step stays here, marked, with the reason.

## Lanes

Up to four builders at once, one per lane, and only on ready work. Steps in a lane run in this order, one after another, because they share files. Two lanes that collide twice are joined. When Dave picks the new screen (S2), the Screen lane starts and takes the place of whichever lane has least ready.

| Lane | Order | Who |
| --- | --- | --- |
| Solids | 2.8a, 2.2, 2.8b, 2.8c, 2.8d, 2.8, 5.3, 2.9g, 2.13, 2.15, 2.4a, 3.1a, 2.3a, 2.7a, 2.3, 2.4, 2.7, 3.1, 3.2 | a builder |
| Pilot | P2, P3, P4, P5, P6 | a builder |
| Commands | 2.10, 2.8e, AI1, AI3, K1, 2.9h, 2.11, 2.12 | a builder |
| Engine | 2.14, 4.1, 2.9f, 4.6, L1, L2, 4.8 | a builder |
| Screen | S3, 2.16, K2, S4, L3, 2.9b, 2.9c, 2.9d, 2.9e, 2.9, AI4, S5 | a builder, after S2 |
| Design | S1, P1, S2, M0, K3 | Ivaldi Designer, light work beside the builders |
| Proof | 2.6, 3.3, 4.2, 4.5, 4.3, 4.4, 4.7 | Tester, Fusion Expert, Dave |

Only the lead edits `DECISIONS.md` and the shape of this file. `tools/test-weights.json` is add only.

## Stage: Alpha

**Goal:** You can draw a real steel part from nothing, and Ivaldi counts it, checks it and weighs it right.

**Exit gate:**

- [ ] A plate and a block drawn from scratch are both in the parts tree, weight, cut list, checks and shop files
- [ ] The new screen opens first and the old one is gone
- [ ] A person sketches on a face in the 3D view and extrudes it, with no form to fill in
- [ ] Three parts weigh the same in Ivaldi and in Fusion
- [ ] The same part made on screen, by command and by an AI has the same weight and cut list
- [ ] A bed set up on a phone leaves a design file, cut list and shop files on our side
- [ ] A tray drawn on screen gives a flat file for the laser

### Milestone 1: A steady base

**Goal:** Every change is tested before it lands, so nothing that works today breaks.

**Exit gate:**

- [ ] All 12 GitHub test jobs are green on main twice in a row

#### 1.1 Fix the slow start that fails the browser tests

- **State:** done
- **When done:** The program opens on a slow computer without failing its tests.
- **Proof:** The five tests that failed on GitHub pass; steel looks the same before and after. Landed with pull request 108.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Engine
- **Files:** `packages/app`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 1.2 Save, reopen and shop workflows

- **State:** done
- **When done:** You save a design, open it again, and its shop files match.
- **Proof:** All 12 jobs green on the exact commit. Landed as pull request 108.
- **Size:** small
- **Waits for:** 1.1
- **Lane:** Engine
- **Files:** `packages/server`, `packages/app`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 1.3 Drawer slack, keyhole and leg table numbers in the rule set

- **State:** done
- **When done:** A template and its check read the same number from one place.
- **Proof:** Rule tests green. Landed as pull request 109, in place of 76.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Engine
- **Files:** `packages/core/src/rules`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

### Milestone P: The bed pilot

**Goal:** A customer sets up a bed on their phone and asks us to build it.

**Exit gate:**

- [ ] On a phone over Tailscale, a person sets up a bed, sees it in 3D and sends a request
- [ ] One minute later our side has the design file, cut list and shop files
- [ ] No cost, rate, margin, cut list or shop file can reach the browser, by test
- [ ] Every field we keep has a written reason, by test

**Notes:**

- The first product built on the headless engine, and the pilot website we test it with. It does not wait for the new screen, solids, sketching or the first beta. Every engine problem it finds becomes a step here: that is the point of it.
- The site lives in its own private repo, `SafetyDav3/bed-configurator`. No customer data in either repo.
- No price is shown until Dave gives real rates, and never a made-up one.
- It runs on our server only, seen over Tailscale. Test requests go nowhere outside it.
- No customer account and no password. A person can design, size and view a bed without giving us anything. Only a request asks for a name and one way to reach them; the rest is marked optional.
- No ad or tracking scripts.

#### P1 Pictures of the customer's page

- **State:** needs Dave
- **When done:** Dave sees three pages for a phone and a computer and picks one.
- **Proof:** His pick is in `DECISIONS.md`. The three pages, their self-check and 18 pictures are done; my pick is A.
- **Size:** small
- **Waits for:** Dave: pick page A, B or C on his card
- **Lane:** Design
- **Files:** `designs/` in the pilot repo
- **Builds:** Lead
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [x] Three clickable pages with real weights and refusals
  - [x] Pictures at phone and computer size, looked at for text that wraps or overlaps
  - [ ] Dave picks the page and the height limits

#### P2 Local endpoint for the two bed templates

- **State:** in progress
- **When done:** Our own site can ask the engine for a bed: settings in, a 3D model, size, weight and plain refusals out.
- **Proof:** A test compares both beds in all sizes with the commands. A loaded endpoint answers in under 0.25 s. A test proves it answers on this machine only and leaks no shop detail.
- **Size:** medium
- **Waits for:** nothing
- **Lane:** Pilot
- **Files:** new `packages/server/src/beds.ts` and its test, its line in `package.json`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] What can be set, in customer words, with limits and defaults
  - [ ] A bed in, the preview model, size and weight out; a refusal says why and the nearest value that works
  - [ ] Our side only, behind a secret: design file, cut list and check result
  - [ ] Tests for speed, bad input, many requests at once and leaks

#### P3 The site's own small server, leak test first

- **State:** to do
- **When done:** The site runs on our server and cannot give away a cost or a shop file.
- **Proof:** The leak test fails on a planted cost, rate, margin, cut list, drawing or laser file, and passes on a placeholder page. P4 runs it again on the real one. A second test fails if a page collects a field with no written reason or loads anything from another site.
- **Size:** small
- **Waits for:** P2
- **Lane:** Pilot
- **Files:** the pilot repo: `server/`, `test/`, new `fields.json`, `README.md`
- **Builds:** Security Auditor
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The leak test and the list of allowed fields, both failing on planted mistakes. The list is `fields.json`: each field, one line on why we need it
  - [ ] The small server: serves the page, passes settings to the P2 endpoint (port 5179, this computer only). The endpoint key comes from the setting `IVALDI_BEDS_KEY`, read from a file outside the repo, and never reaches the browser
  - [ ] `npm start` runs it on port 5180, on the Tailscale address only; it refuses to start on a public one. Write how in the README

#### P4 The customer's page

- **State:** to do
- **When done:** You pick a bed, a size, the heights and a finish, and see it in 3D at once.
- **Proof:** Browser test at phone and computer size, by touch and by keyboard. A size the house rules refuse says why and what works.
- **Size:** medium
- **Waits for:** P1, P3
- **Lane:** Pilot
- **Files:** the pilot repo: `site/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The page Dave picked, on real answers from the endpoint
  - [ ] The 3D view with turn and zoom, and the size lines
  - [ ] Refusals in plain words with the nearest size that works
  - [ ] Offer only the sizes Dave set (P1). The endpoint offers every size that can be cut, up to a 288 in headboard (found while building P2)
  - [ ] The small faults seen in the pictures: the Platform bed button touching the headboard in A, two buttons touching in C

#### P5 Send a request

- **State:** to do
- **When done:** A customer sends the bed they made and sees a plain thank you.
- **Proof:** A test request leaves a design file, cut list and shop files in a private folder on our server. Nothing is mailed or sent out. One command finds and deletes everything about a person, with a test.
- **Size:** medium
- **Waits for:** P3
- **Lane:** Pilot
- **Files:** the pilot repo: `server/requests/`
- **Builds:** Security Auditor
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The request form: a name and one way to reply, the rest optional
  - [ ] Our side makes the design file, cut list and shop files from the settings
  - [ ] One command to find and delete everything about a person

#### P6 The pilot end to end

- **State:** to do
- **When done:** You try the whole thing on your own phone.
- **Proof:** The Tester does the milestone's gate on a real phone size over Tailscale. Every engine problem found is a step here. Then decision E goes to Dave with the cost first, and a time limit for old requests.
- **Size:** small
- **Waits for:** P4, P5
- **Lane:** Pilot
- **Files:** the pilot repo: `test/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The Tester's walk, start to finish
  - [ ] What the engine got wrong, each as a step with where it came from
  - [ ] Decision E: host, cost, payment company, how long requests are kept

#### 5.3 Platform bed drawing set

- **State:** to do
- **When done:** The platform bed makes its full set of shop drawings, like the picket bed.
- **Proof:** The set is laid out and matches the cut list by test. Dave says yes or no to the look later (decision D); the work does not wait.
- **Size:** medium
- **Waits for:** 2.8a, 2.2
- **Lane:** Solids
- **Files:** `packages/drawings/src/beds.ts`, `shopset.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: the pilot's second bed needs it
- **Jobs:**
  - [ ] Lay out the sheets, following the picket bed's
  - [ ] Test every size on the drawing against the cut list
  - [ ] Put the draft on Dave's card for a yes or no

### Milestone 2: Solid parts and the tools around them

**Goal:** Anything you model is a real part: it is counted, weighed, checked and sent to the shop.

**Exit gate:**

- [ ] A 4 x 4 plate and a 6 x 4 x 1 block read 2 parts and 7.35 lb, on screen and by command
- [ ] A solid that overlaps or floats is caught
- [ ] Every shop file carries the solid, or says in plain words that it cannot
- [ ] Every tool here gives the same part on screen, by command and by AI

#### 2.1 Move, turn off and add steps in the timeline

- **State:** done
- **When done:** You drag a step earlier, turn it off, or add one in the middle, and the rest follows.
- **Proof:** Browser test: move, turn off, add at the marker, save and reopen. Landed as pull request 110.
- **Size:** medium
- **Waits for:** 1.2
- **Lane:** Solids
- **Files:** `packages/app/src/panels/timeline.tsx`, `packages/core/src/drawn.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 2.5 Speed limit for modelled parts

- **State:** done
- **When done:** A modelled part never quietly gets slow.
- **Proof:** A test fails when a part goes over its build time limit. Landed as pull request 111.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Engine
- **Files:** `tests/modelled-part-speed.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 2.8a Stop the false green

- **State:** in progress
- **When done:** Ivaldi never says every check passes while something is not checked.
- **Proof:** With a solid not covered, the top bar, the check command and the AI connector say so, and the shop run names each solid it leaves out.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Solids
- **Files:** `packages/app/src/panels/topbar.tsx`, `packages/app/src/model.ts`, `packages/app/src/shop.tsx`, `packages/server/src/solids.ts`, `tools/shop-files.ts`, one line in `packages/cli/src/index.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [x] The top bar, panels, check command and connector tell the truth
  - [x] The shop run and its files name what they leave out
  - [ ] GitHub green, the Tester's review, landed

#### 2.2 Combine any two solids: join, cut and intersect

- **State:** in progress
- **When done:** You join two solids, cut one with another, or keep only where they meet.
- **Proof:** A test per operation with a hand-worked volume. Pull request 114.
- **Size:** medium
- **Waits for:** 1.2
- **Lane:** Solids
- **Files:** `packages/brep/src/extrude.ts`, `packages/brep/src/features.ts`, `packages/core/src/drawn.ts`, `packages/server/src/timeline.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [x] The three operations, with the Tester's two findings fixed
  - [ ] Brought up to main, green and landed

#### 2.14 A typed corner radius comes out half size

- **State:** in progress
- **When done:** You type a 1 inch radius and get a 1 inch radius.
- **Proof:** A test types an arc and a fillet and measures both after the solve. Pull request 117.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Engine
- **Files:** `packages/solver/src/index.ts`, `packages/core/src/sketch-tools.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while planning 2.9a
- **Jobs:**
  - [x] The fix, with a test that failed first
  - [ ] One review, green and landed

#### 2.8b Solids in the parts tree, count and weight

- **State:** to do
- **When done:** A part you model shows up in the parts list with its weight, in the material you pick.
- **Proof:** The block and plate read 2 parts and 7.35 lb (24 cu in of steel is 6.81 lb, plus 0.54 lb). In aluminum the block weighs by aluminum's density. The commands read the same from the same file.
- **Size:** medium
- **Waits for:** 2.2, 2.8a
- **Lane:** Solids
- **Files:** `packages/app/src/model.ts`, `packages/app/src/state.tsx`, `packages/app/src/panels/lists.tsx`, `packages/server/src/solids.ts`, `packages/core/src/solids.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [ ] The engine: a solid gives a part with a name, size, volume, material and weight. Remove the steel-only shortcut in `packages/server/src/solids.ts`
  - [ ] The parts tree, count and weight in the top bar read it
  - [ ] Pick a material for a solid; it saves with the design and old files still open
  - [ ] The parts and check commands and the connector say the same. Bring in saved branch `desktop/lead-track-item-70` (see `docs/desktop-work-check.md`). Hand the line in `packages/cli/src/index.ts` to the Commands lane

#### 2.8c Solids in the cut list and the checks

- **State:** to do
- **When done:** A modelled part is on the cut list, and Ivaldi tells you if it hits something or hangs in the air.
- **Proof:** The block is on the cut list. One test each for a solid that overlaps a plate, one that floats and one that is sound.
- **Size:** medium
- **Waits for:** 2.8b
- **Lane:** Solids
- **Files:** `packages/core/src/cutlist.ts`, `packages/geom/src/checks.ts`, `packages/geom/src/interference.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [ ] A cut list row for a solid: material, outside size, weight, how it is made
  - [ ] Overlap: a solid against plates, members and other solids
  - [ ] Floating: a solid that touches nothing is named
  - [ ] The "not checked yet" words from 2.8a go away for solids that now are

#### 2.8d Solids in the shop files

- **State:** to do
- **When done:** The shop gets files for the part you modelled, not only for plates and tubes.
- **Proof:** STEP, GLB, STL, cut list and drawings carry the solid. A file type that cannot says so on screen and in the file set.
- **Size:** medium
- **Waits for:** 2.8c
- **Lane:** Solids
- **Files:** `tools/shop-files.ts`, `packages/shop/src`, `packages/drawings/src/shopset.ts`, `packages/app/src/shop.tsx` (one line: what a file type cannot show)
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [ ] STEP, GLB and STL with the solid in place
  - [ ] A drawing sheet for a solid: three views, sizes, material
  - [ ] A flat solid of one thickness goes to the laser file; any other says why not

#### 2.8 Solid parts proven end to end

- **State:** to do
- **When done:** You do exactly what Dave tried on 24 Dec and everything adds up.
- **Proof:** Browser test of those steps: a 4 x 4 plate in 11 ga, a 6 x 4 sketch, Extrude 1 inch as a new part, then parts, weight, cut list, checks and shop files. Weights worked by hand.
- **Size:** small
- **Waits for:** 2.8a, 2.8b, 2.8c, 2.8d
- **Lane:** Solids
- **Files:** `packages/app/test`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [ ] The one browser test, and any fault it finds fixed first

#### 2.13 Plates with many holes build fast

- **State:** to do
- **When done:** A plate with 100 holes appears in a moment.
- **Proof:** 100 sketched holes build inside the 3 second limit on GitHub (10.5 s today on our server), and the volume and holes match the old way.
- **Size:** small
- **Waits for:** 2.2
- **Lane:** Solids
- **Files:** `packages/brep/src/features.ts`, `tests/modelled-part-speed.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building 2.5
- **Jobs:**
  - [ ] Cut all holes of a step in one operation, and add the 100 hole plate to the speed test

#### 2.15 A design with one broken step still opens, saves and shows the rest

- **State:** to do
- **When done:** One broken step never hides your good work or stops you saving.
- **Proof:** Tests: remove a sketch another step used, then save, reopen, preview and run the check command. The good solids stay, and the broken step is named everywhere, the version list included.
- **Size:** medium
- **Waits for:** 2.8d
- **Lane:** Solids
- **Files:** `packages/server/src/solids.ts`, `packages/server/src/journal.ts`, `packages/cli/src/index.ts`, `packages/app/src/state.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building 2.1
- **Jobs:**
  - [ ] The good solids stay on screen. Start from saved branch `desktop/item-137-partial`
  - [ ] Save and preview accept a design whose step lost its sketch or part
  - [ ] The commands open it and name the broken step; the version list marks it

#### 2.10 Plates and members by command and by AI

- **State:** to do
- **When done:** You, or an AI, add a plate or a tube frame by typing it.
- **Proof:** A test makes the same plate with holes and the same mitred frame by command, by connector and on screen: same weight, same cut list.
- **Size:** medium
- **Waits for:** 2.1, 2.8a
- **Lane:** Commands
- **Files:** new `packages/cli/src/drawn-commands.ts`, `packages/cli/src/index.ts`, `packages/cli/src/guide.ts`, `packages/mcp/src/tools.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: every tool both ways
- **Jobs:**
  - [ ] Plate: add, change, take out, with holes and cut-outs
  - [ ] Member: add, change, take out, with end cuts and mitres
  - [ ] Move and turn off a step
  - [ ] The same through the connector, and the one test that compares all three ways

#### 2.8e The solid tools by command and by AI

- **State:** to do
- **When done:** You, or an AI, extrude, drill, round and combine by typing it.
- **Proof:** One test per tool: same part both ways, same weight, same cut list. The connector builds, checks and exports a modelled part from words.
- **Size:** medium
- **Waits for:** 2.8b, 2.10
- **Lane:** Commands
- **Files:** new `packages/cli/src/solid-commands.ts`, `packages/cli/src/index.ts`, `packages/cli/src/guide.ts`, `packages/mcp/src/tools.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: every tool both ways
- **Jobs:**
  - [ ] Extrude and revolve from a sketch
  - [ ] Hole, fillet, chamfer and shell
  - [ ] Combine, and choosing the material
  - [ ] One AI run from words to shop files

#### 2.11 Speed limits for the commands

- **State:** to do
- **When done:** Working by command stays quick.
- **Proof:** Tests on GitHub fail past the limit. Start at 2 s a command for a template (0.5 to 0.75 s measured) and 4 s for a part with solids, then tighten to GitHub's own times.
- **Size:** small
- **Waits for:** 2.8e
- **Lane:** Commands
- **Files:** `tests/speed-limits.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The two tests, with the measured times written beside the limits

#### 2.12 The rest of the local endpoint

- **State:** to do
- **When done:** Any program on this machine sends a design or instructions and gets the model, checks, weight and files back.
- **Proof:** A test sends a bed and a drawn solid part and gets the same answers as the commands. A template answers in under 0.25 s. A test proves nothing outside this machine can reach it. Hosting is 8.4.
- **Size:** medium
- **Waits for:** P2, 2.8d, 2.8e
- **Lane:** Commands
- **Files:** `packages/server/src/beds.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] A whole design in, model, checks and weight out
  - [ ] Instructions in, using the same commands
  - [ ] Shop files out, on our side only

#### 2.3a Pattern and mirror by command

- **State:** to do
- **When done:** You, or an AI, repeat a feature or a part in a row or a circle, or mirror it, by typing it.
- **Proof:** A test per pattern with a hand-worked volume, saved and reopened. Change the count from 4 to 6 and the volume and the cut list follow.
- **Size:** medium
- **Waits for:** 2.8e
- **Lane:** Solids
- **Files:** `packages/brep/src/features.ts`, `packages/core/src/drawn.ts`, `packages/core/src/cutlist.ts`, `packages/cli/src/solid-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** split from 2.3: the engine half does not need the new screen, found by the outside reader of this page
- **Jobs:**
  - [ ] Features: the engine already copies and mirrors an extrude and a revolve (`copiesOf` in `features.ts`), but a saved design can only do it for holes. Let the saved step carry it. A pattern is one step in the timeline with a count and a spacing, never loose copies
  - [ ] Whole parts: each copy counts on the cut list. A mirrored part is its own line, marked mirrored, unless it is the same both ways round
  - [ ] The commands, and the same through the connector

#### 2.3 Pattern and mirror on screen

- **State:** to do
- **When done:** You repeat a feature or a part in a row or a circle, or mirror it, and see it as you type.
- **Proof:** Browser test: a row of holes, a circle of holes and a mirrored part, each changed after, saved and reopened. Same weight and cut list as 2.3a.
- **Size:** small
- **Waits for:** 2.3a, S4
- **Lane:** Solids
- **Files:** new `packages/app/src/next/pattern.tsx`, new `packages/app/test/next.pattern.browser.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] One tool with three kinds: row, circle, mirror

#### 2.4a Open a STEP or DXF file by command

- **State:** to do
- **When done:** You, or an AI, bring a supplier's part into a design by typing it.
- **Proof:** A STEP and a DXF open, show their size and what was skipped, and save and reopen with the design after the first file is deleted. The test files are ones we write ourselves with our own exporter, a part with known sizes in inches and one in millimetres, so nothing of a supplier goes in this public repo. The Tester also tries two real supplier files kept off the repo.
- **Size:** medium
- **Waits for:** 2.8b
- **Lane:** Solids
- **Files:** `packages/brep/src/dxf-in.ts`, new `packages/brep/src/step-in.ts`, `packages/core/src/drawn.ts`, `packages/server/src/solids.ts`, new `packages/cli/src/open-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** split from 2.4: the engine half does not need the new screen, found by the outside reader of this page
- **Jobs:**
  - [ ] Read a STEP: say its size and what was skipped. The DXF reader is there and tested, but nothing uses it yet
  - [ ] A STEP comes in as a bought part: counted on the cut list as bought, never cut, never in the laser files. Its weight is typed, or worked out when you pick a material; until then it says the weight is not known
  - [ ] A DXF comes in as a sketch you can edit
  - [ ] Keep a copy of the file in the data folder, named by its fingerprint, and name it in the design. A design sent to another computer takes the file with it
  - [ ] The commands, and the same through the connector

#### 2.4 Open a STEP or DXF file on screen

- **State:** to do
- **When done:** You drop a supplier's part into your design and put it where it goes.
- **Proof:** Browser test: open a STEP, place it, save and reopen; open a DXF and extrude it. Same weight and cut list as 2.4a.
- **Size:** small
- **Waits for:** 2.4a, S4
- **Lane:** Solids
- **Files:** new `packages/app/src/next/open.tsx`, new `packages/app/test/next.open.browser.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Open and drop a file, with its size and what was skipped
  - [ ] Place and move it

#### 2.7a Open up a template piece by command

- **State:** to do
- **When done:** You, or an AI, take a ready made piece apart and change how it was built.
- **Proof:** Test: open up a piece, change a step, the rest rebuilds, house checks still run, save and reopen. Unchanged, the opened piece weighs the same as the template.
- **Size:** medium
- **Waits for:** 2.1, 2.8e
- **Lane:** Solids
- **Files:** `packages/brep/src/open-up.ts`, `packages/core/src/drawn.ts`, `packages/server/src/timeline.ts`, `packages/cli/src/solid-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** split from 2.7: the engine half does not need the new screen, found by the outside reader of this page
- **Jobs:**
  - [ ] The engine already lists a part's steps (`openUp`), to look at only. Save that list in the design so a step can change
  - [ ] An opened piece no longer follows its template, and says so
  - [ ] The commands, and the same through the connector

#### 2.7 Open up a template piece on screen

- **State:** to do
- **When done:** You take a ready made piece apart in the timeline and change how it was built.
- **Proof:** Browser test: open up a piece, change a step, undo it, save and reopen. Same result as 2.7a.
- **Size:** small
- **Waits for:** 2.7a, S4
- **Lane:** Solids
- **Files:** new `packages/app/src/next/open-up.tsx`, new `packages/app/test/next.open-up.browser.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Open up from the part's menu; its steps show in the timeline

#### 2.6 Weigh three parts against Fusion

- **State:** to do
- **When done:** You can trust Ivaldi's weights.
- **Proof:** Weights match on all three. Fillets only on boxes until 6.2.
- **Size:** small
- **Waits for:** 2.3, 2.8, PC: one of Dave's Windows PCs with Fusion
- **Lane:** Proof
- **Files:** `docs/research`
- **Builds:** Fusion Expert
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Three part sheets with sizes and Ivaldi's weights, ready to model
  - [ ] The same three in Fusion on Dave's PC, and the comparison written down

### Milestone S: The new screen and drawing in 3D

**Goal:** A Fusion user sits down and already knows the way, and it looks better than anything they have used.

**Exit gate:**

- [ ] Dave has picked the screen from pictures that passed a critique beside Fusion
- [ ] Every tool that works today works in the new screen, by mouse and by keyboard
- [ ] A person sketches on a face in the 3D view, types a size and extrudes by dragging
- [ ] The old screen's code is gone

**Notes:**

- All new work in the current screen is on hold (Dave, 24 Dec 2026). Other steps make only the smallest change they need there.
- Nothing of the new screen is built before Dave picks (S2).
- The brand stays: mark, colours and type. The look, icons, names and words are ours; no Autodesk artwork is copied.
- The page plan for sketching in 3D is `docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md`. Part numbers below are its parts.

#### S1 Three screens to choose from

- **State:** in progress
- **When done:** Dave clicks through three real looking screens that all feel familiar to a Fusion user.
- **Proof:** Each does the same job: new, sketch on a face, type a size, extrude, add a hole, change an early step, see the cut list. Each passes a critique beside Fusion by someone who did not draw it, and weak ones are redone first.
- **Size:** medium
- **Waits for:** nothing
- **Lane:** Design
- **Files:** `docs/screens/`
- **Builds:** Ivaldi Designer
- **Checks:** Fusion Expert
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Three pages on one familiar frame: tools on top, parts tree left, 3D view, timeline below, view cube, right click, familiar keys
  - [ ] In each: the shop rules window, the design library, hover cards, and a closed place for the AI panel
  - [ ] The critique with Fusion Expert, and what was redone
  - [ ] Pictures, click counts and a pick for Dave's card

#### S2 Dave picks the screen

- **State:** to do
- **When done:** The screen is chosen.
- **Proof:** His pick is in `DECISIONS.md`.
- **Size:** small
- **Waits for:** S1, Dave: pick one of three (decision G)
- **Lane:** Design
- **Files:** `DECISIONS.md`
- **Builds:** Dave
- **Checks:** Lead
- **From:** Dave, 24 Dec 2026

#### S3 Build the new screen beside the old one

- **State:** to do
- **When done:** You can open the new screen and do the whole first job in it.
- **Proof:** Browser test does the S1 job on a real design. The old screen stays the one that opens.
- **Size:** large
- **Waits for:** S2, 2.8b
- **Lane:** Screen
- **Files:** new `packages/app/src/next/`, `packages/app/src/main.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The empty frame: top bar, tree, 3D view, timeline, with a switch to open it
  - [ ] The 3D view and view cube on the design state we have
  - [ ] The parts tree and the timeline
  - [ ] How tools open, take a size and close
  - [ ] The S1 job as one browser test

#### 2.16 Undo and redo

- **State:** to do
- **When done:** You undo any change, and redo it.
- **Proof:** A sketch, a plate and a setting undone and redone in order. Part 4 of the page plan.
- **Size:** medium
- **Waits for:** S3
- **Lane:** Screen
- **Files:** `packages/app/src/state.tsx`, `packages/app/src/next/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while planning 2.9a
- **Jobs:**
  - [ ] Undo and redo of design changes, with the usual keys and buttons

#### K1 One text for each tool, size and check

- **State:** to do
- **When done:** The card, the help and what an AI is told never disagree.
- **Proof:** A test compares what the screen, the help pages, the commands and the connector show with the one text.
- **Size:** small
- **Waits for:** 2.10
- **Lane:** Commands
- **Files:** new `packages/core/src/words/`, `packages/cli/src/guide.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Move the command words out of `guide.ts` into one place per tool: name, one plain sentence, key, more
  - [ ] Add the screen's tools, sizes and checks, and the comparing test

#### S4 Move every tool over

- **State:** to do
- **When done:** Everything you could do before, you can do in the new screen.
- **Proof:** Every line of a written list passes in the new screen, by mouse and by keyboard, and every tool has its card (K2). The new screen is the one that opens.
- **Size:** large
- **Waits for:** S3, K1, 2.16
- **Lane:** Screen
- **Files:** `packages/app/src/next/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The written list of every tool, key and check that works today, made from the code and the tests
  - [ ] Templates, sizes and named sizes
  - [ ] Plates, members and frames
  - [ ] Extrude, revolve, hole, fillet, chamfer, shell and combine
  - [ ] Checks, cut list, shop files, approval and renders
  - [ ] Sheet metal and the flat view
  - [ ] Light and dark, and the switch so it opens first

#### K2 A hover card on every tool

- **State:** to do
- **When done:** You rest the mouse on something and a small card tells you what it does.
- **Proof:** A test fails for a tool without a card. Browser test: opens after a short pause by mouse, keyboard and long press, never covers what it points at, closes with Escape, can be turned off. A failed check's card says how to fix it.
- **Size:** medium
- **Waits for:** K1, S3
- **Lane:** Screen
- **Files:** new `packages/app/src/next/card.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The card itself, its timing, place and off switch
  - [ ] The test that finds a tool with no card; each S4 job adds its own cards

#### 2.9a The plan for sketching in 3D

- **State:** done
- **When done:** The builders know how the mouse, snapping and typed sizes work before they start.
- **Proof:** The page is on main. Landed as pull request 116.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Design
- **Files:** `docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

#### 2.9f Snapping and placing, in the engine

- **State:** in progress
- **When done:** The mouse will catch corners, middles and level lines.
- **Proof:** One test per snap rule and per shape; 2,000 corners in under 5 ms. Part 1 of the page plan.
- **Size:** medium
- **Waits for:** nothing
- **Lane:** Engine
- **Files:** new `packages/core/src/sketch-draw.ts`, new `packages/geom/src/snaps.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while planning 2.9a
- **Jobs:**
  - [ ] Find what a point is near, in the page plan's order
  - [ ] Place each of the five shapes with its locks

#### 2.9g Faces and edges of a solid, in the engine

- **State:** to do
- **When done:** Ivaldi knows which face you point at.
- **Proof:** A drilled block has 6 flat faces, 1 curved one and the exact hole centre. Part 2 of the page plan.
- **Size:** medium
- **Waits for:** 2.8
- **Lane:** Solids
- **Files:** new `packages/brep/src/faces.ts`, `packages/server/src/solids.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while planning 2.9a
- **Jobs:**
  - [ ] Name the faces and edges of a solid and send them to the screen

#### 2.9h Sketch by command and by AI

- **State:** to do
- **When done:** You, or an AI, sketch on a face by typing it.
- **Proof:** Each shape by command and by connector: the same sketch, and the same weight and cut list once extruded. Part 3 of the page plan.
- **Size:** medium
- **Waits for:** 2.9f, 2.9g, 2.8e
- **Lane:** Commands
- **Files:** `packages/cli/src/solid-commands.ts`, `packages/cli/src/index.ts`, `packages/mcp/src/tools.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: every tool both ways
- **Jobs:**
  - [ ] Start on a plane or a face; add, size, change and take out the five shapes
  - [ ] The same through the connector

#### 2.9b Pick a plane or a face and the view turns to it

- **State:** to do
- **When done:** You click a face and you are looking straight at it, ready to draw.
- **Proof:** Browser test: pick a plane, then a face of a solid; the view faces each. Part 5 of the page plan.
- **Size:** medium
- **Waits for:** 2.9g, S3
- **Lane:** Screen
- **Files:** `packages/app/src/viewer.ts`, `packages/app/src/next/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Light up and pick a plane or face
  - [ ] Turn the view to face it, and back

#### 2.9c Draw in the 3D view, with a size typed as you go

- **State:** to do
- **When done:** You draw on the part itself, and type a size when you want it exact.
- **Proof:** A browser test per shape: drawn by mouse, snapped, sized by typing, the same sketch as the command makes. Parts 6 to 10 of the page plan.
- **Size:** large
- **Waits for:** 2.9b, 2.9f, 2.9h, 2.16
- **Lane:** Screen
- **Files:** `packages/app/src/viewer.ts`, new `packages/app/src/next/draw.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Line and rectangle by mouse
  - [ ] A size typed while drawing
  - [ ] Circle, arc and slot
  - [ ] Open a sketch again and change it
  - [ ] By keyboard only, and by touch only

#### 2.9d Extrude by dragging or typing

- **State:** to do
- **When done:** You pull a face out with the mouse, or type how far.
- **Proof:** Pull 2 in, type 2, command 2: the same volume, on a top and a left face. Part 11 of the page plan.
- **Size:** medium
- **Waits for:** 2.9c
- **Lane:** Screen
- **Files:** `packages/app/src/viewer.ts`, `packages/app/src/next/draw.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The drag handle and the typed box hold one number, in 1/16 in steps when dragged

#### 2.9e Place plates and members by clicking

- **State:** to do
- **When done:** You click two points and a tube runs between them.
- **Proof:** A clicked member and a typed one have the same ends; the same for a plate. Typed X, Y, Z stays as the exact way. Parts 12 and 13 of the page plan.
- **Size:** medium
- **Waits for:** 2.9b, 2.9f, 2.10
- **Lane:** Screen
- **Files:** `packages/app/src/viewer.ts`, new `packages/app/src/next/place.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Members by two clicks
  - [ ] Plates by two clicks

#### 2.9 Drawing in 3D proven end to end

- **State:** to do
- **When done:** You draw three parts from scratch in the 3D view.
- **Proof:** All three are counted, checked, listed and weighed, and an early change rebuilds the rest.
- **Size:** small
- **Waits for:** 2.9a, 2.9b, 2.9c, 2.9d, 2.9e, 2.9f, 2.9g, 2.9h
- **Lane:** Screen
- **Files:** `packages/app/test`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, testing, 24 Dec 2026
- **Jobs:**
  - [ ] One browser test per part, each also made by command

#### S5 Retire the old screen

- **State:** to do
- **When done:** There is one screen, and nobody can end up in the old one.
- **Proof:** The old layout's code, styles and tests are gone and everything on the S4 list still passes. The sketch side box goes too.
- **Size:** small
- **Waits for:** S4, 2.9, AI4, L3
- **Lane:** Screen
- **Files:** `packages/app/src/panels/`, `packages/app/src/style.css`, `packages/app/test`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Take it out, with the S4 list run before and after

### Milestone AI: Any AI builds, your shop's rules decide

**Goal:** You tell your own AI what you want, and your shop's rules say whether it is good.

**Exit gate:**

- [ ] The same written instructions give the same part, weight and cut list through each kind of AI app we can test
- [ ] A rule changed in the window changes what passes
- [ ] Only a person can approve a rule, by test

**Notes:**

- AIs build and advise. The house checks alone decide pass or fail. No AI may change a rule or a check to get a pass.
- The connector we have stays working and gains each new engine tool in the same step, so our own AIs can build and test now (Dave, 24 Dec 2026).
- It is just as good for someone who never uses AI.

#### AI2 What each AI company allows

- **State:** done
- **When done:** We build only what each company's terms allow.
- **Proof:** One page: for each company, allowed, not allowed or not said, with links. Read again before Ivaldi ships to any other shop.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Design
- **Files:** `docs/ai-company-terms.md`
- **Builds:** IT & Security
- **Checks:** Lead
- **From:** Dave, 24 Dec 2026

#### AI1 The connector for every AI

- **State:** to do
- **When done:** You use the AI you already pay for, in its own app, to build in Ivaldi.
- **Proof:** A test sends the same instructions through each kind of app we can test here and gets the same part, weight and cut list. An app that can only reach a connector on the internet says so and waits for 8.4.
- **Size:** medium
- **Waits for:** 2.10, 2.8e
- **Lane:** Commands
- **Files:** `packages/mcp/src`, new `docs/connect-your-ai.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Claude Code, Codex and Antigravity on this server, one written job, one comparing test
  - [ ] A short setup page for each
  - [ ] No company's name in the connector's words where it should say "your AI"

#### AI3 Your shop's own rule file, by command

- **State:** to do
- **When done:** You load your own shop's rules, and every check says pass, fail or not covered, and why.
- **Proof:** A made-up shop's file changes what passes. A drafted rule does nothing until a person approves it, and the change says who and when.
- **Size:** medium
- **Waits for:** 2.8c, 2.10
- **Lane:** Commands
- **Files:** `packages/core/src/rules/load.ts`, `packages/core/src/rules/schema.ts`, `packages/cli/src/index.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Open and load a rule file by command, and say whose rules are on
  - [ ] Every check as pass, fail or not covered, with the reason and the parts
  - [ ] Draft, approve and history of a rule; the connector has no approve

#### AI4 The shop rules window

- **State:** to do
- **When done:** You read your shop's rules in plain words, change one, and see the part that breaks it light up.
- **Proof:** Browser test by mouse and by keyboard: open a rule, change it, see a pass become a fail and the part light up. Gerarden's set is the first.
- **Size:** large
- **Waits for:** AI3, S3
- **Lane:** Screen
- **Files:** new `packages/app/src/next/rules.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The list of rules and check results in plain words
  - [ ] Click a check and the part lights up in 3D
  - [ ] Change a rule, approve it, and see the checks run again
  - [ ] A rule drafted from plain words, waiting for a person's yes

### Milestone L: The design library

**Goal:** You see all your designs at once, fast, wherever the folders are.

**Exit gate:**

- [ ] On a made-up library of 2,000 designs, a person finds and opens one by typing a few letters
- [ ] The list shows in under 1 second
- [ ] No newer save is ever lost, by test

**Notes:**

- The person keeps a plain list of source folders: add, remove or turn off, as many as they want, on the computer and synced side by side. All show as one library with each design's source. Removing a folder never touches its files. One folder is marked for new designs.
- A Google Drive, OneDrive or Dropbox folder works because that company's own program syncs it. Ivaldi has no cloud of its own, no login for this, and holds none of the files.
- The files are the truth. The list and pictures are a cache that can be thrown away and rebuilt.
- Folders and names stay as the person made them. The customer, job and item come from inside the design file.
- Weight and checks are worked out, not read. The last result shows only while the design, the rules and the engine are the same; otherwise it says "not checked", never an old pass.

#### L1 Many folders, one fast list, in the engine

- **State:** to do
- **When done:** You, or an AI, list and search every design in every folder you added.
- **Proof:** Tests on GitHub: with the cache built, 2,000 designs list in under 1 second and a search answers in under a tenth. A first scan shows names as they are found. A deleted cache rebuilds to the same list. Removing a folder leaves every file as it was.
- **Size:** medium
- **Waits for:** 2.8c
- **Lane:** Engine
- **Files:** new `packages/server/src/library.ts`, new `packages/cli/src/library-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The list of folders: add, remove, turn off, mark the one for new designs
  - [ ] The cache and the list, with a script that makes 2,000 test designs
  - [ ] Search, sort and filter by source
  - [ ] A file added, renamed or removed in Windows shows up by itself

#### L2 Safe with synced folders

- **State:** to do
- **When done:** Two computers can share a folder and nobody's work is lost.
- **Proof:** One test each: a half synced file; an online only file, listed but not downloaded; the same design open twice; a sync program's conflict copy; a missing folder, marked and never blocking the rest.
- **Size:** medium
- **Waits for:** L1
- **Lane:** Engine
- **Files:** `packages/server/src/library.ts`, `packages/server/src/journal.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Half synced, online only and missing folders
  - [ ] A save checks for a newer one first; both are kept and shown, and the person picks

#### L3 The library on the new screen

- **State:** to do
- **When done:** You open the library, type a few letters and open your design.
- **Proof:** Browser test by mouse and by keyboard: add two folders, turn one off, search, sort, filter by source, open. 2,000 designs show in under 1 second.
- **Size:** medium
- **Waits for:** L1, L2, S3
- **Lane:** Screen
- **Files:** new `packages/app/src/next/library.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The folder list
  - [ ] The design list with search, sort and filter
  - [ ] Two versions side by side when both computers saved

### Milestone 3: Sheet metal on screen

**Goal:** You bend a tray on screen and get the flat file for the laser.

**Exit gate:**

- [ ] A tray drawn on screen gives a flat file
- [ ] Its folded size is right after a real bend, or it says not calibrated

#### 3.1a Add and edit a flange by command

- **State:** to do
- **When done:** You, or an AI, bend up an edge and get the right flat.
- **Proof:** Tests: add, change and take out a flange; fold weight and flat size match hand-worked numbers; save and reopen.
- **Size:** small
- **Waits for:** 2.10
- **Lane:** Solids
- **Files:** `packages/core/src/flange-part.ts`, `packages/core/src/sheet.ts`, `packages/cli/src/drawn-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** split from 3.1: the engine half does not need the new screen, found by the outside reader of this page
- **Jobs:**
  - [ ] The commands, and the same through the connector

#### 3.1 Add and edit a flange on screen

- **State:** to do
- **When done:** You pick an edge, bend it up, and see the flat change.
- **Proof:** Browser test: add a flange, change its height, see fold and flat change, save and reopen. Weighs and flattens the same as 3.1a.
- **Size:** medium
- **Waits for:** 3.1a, S4
- **Lane:** Solids
- **Files:** new `packages/app/src/next/bend.tsx`, new `packages/app/test/next.bend.browser.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Pick an edge, type or drag the height
  - [ ] The flat beside it

#### 3.2 Bend table you can edit

- **State:** to do
- **When done:** You put in your own bend numbers and the flats follow.
- **Proof:** A changed row changes the flat; a bad row is refused in plain words; a test bend can be typed by command too.
- **Size:** medium
- **Waits for:** 3.1, AI3
- **Lane:** Solids
- **Files:** `packages/core/src/bend.ts`, `packages/core/src/rules/schema.ts`, `packages/app/src/next/bend.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] The table in the shop's rule file, by command
  - [ ] On the new screen, with a place to type a test bend

#### 3.3 Kyle's test bend

- **State:** to do
- **When done:** Bent parts come out the size on the drawing.
- **Proof:** Measured flats typed in; the not calibrated note goes away for those rows. The first beta does not wait for it (decision B).
- **Size:** small
- **Waits for:** Kyle: a free brake
- **Lane:** Proof
- **Files:** `packages/core/src/rules/gerarden.json`
- **Builds:** Kyle
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Kyle bends the printed card and writes down four sizes

## Stage: Beta

**Goal:** Every tool a furniture or sheet metal shop needs, solid enough to trust with real work.

**Exit gate:**

- [ ] The release bar is met for the first beta, and again for the full one
- [ ] Every Beta job in `docs/fusion-parity.md` is on screen with a test
- [ ] A quote can be made in the program with no cost shown in a browser
- [ ] An AI connected inside Ivaldi builds, and a second one from another company checks it
- [ ] On five real kinds of shop part, Ivaldi takes no more clicks and no more minutes than Fusion

### Milestone 4: First beta, used in our own shop (First beta)

**Goal:** Gerarden designs, checks and sends furniture to the floor in Ivaldi alone.

**Exit gate:**

- [ ] No known serious or medium bug
- [ ] Every test green, none skipped
- [ ] Past real shop jobs, rebuilt, match their cut lists (run privately, never in this public repo)
- [ ] Save, crash and reopen loses nothing, by test
- [ ] It installs, opens and works on a clean Windows computer with no internet
- [ ] Four weeks of real use in our own shop, with no serious or medium fault in the last two
- [ ] Every update goes to a test copy first, and going back to the last good version takes one step

**Notes:**

- This list is the release bar (Dave, 24 Dec 2026). Quality sets the date: a later date is fine, skipped checks are not. Nobody outside gets a version until all of it is true of that exact version.
- This is what older pages call version 1. When everything here is done except Dave's sign-off, that exact version is tagged and left alone for him, and later milestones start from it.

#### 4.1 One Windows installer that works offline

- **State:** in progress
- **When done:** You install Ivaldi like any program and use it with no internet.
- **Proof:** The Windows job installs, opens, saves and uninstalls on a clean profile. A test proves the program sends nothing out unless the person turns it on. Pull request 113.
- **Size:** medium
- **Waits for:** 1.2
- **Lane:** Engine
- **Files:** `packages/desktop`, `.github/workflows/windows-desktop.yml`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] The Windows job green on pull request 113, with every launcher test back in
  - [ ] The Tester's review, landed; close pull requests 97 and 98
  - [ ] A second double-click waits for the first, and the folder checks, from saved branch `desktop/pr108-review-ready`
  - [ ] The test that nothing is sent out

#### 4.8 Shop files in the installed program

- **State:** to do
- **When done:** The installed program makes the full set of shop files with no other setup.
- **Proof:** The Windows job makes a shop set in the installed program with no network, and it matches the one made here.
- **Size:** medium
- **Waits for:** 4.1, 2.8d
- **Lane:** Engine
- **Files:** `packages/desktop`, `packages/drawings/src/render.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building 4.1
- **Jobs:**
  - [ ] Print drawings with the Edge browser Windows already has; nothing new is added
  - [ ] The shop set as part of the Windows job

#### 4.6 A test copy first, and one step back

- **State:** to do
- **When done:** A bad update never stops the shop: one step and you are back.
- **Proof:** A test copy installs beside the real one with its own settings, and an update reaches it first. A test updates, goes back in one step, and every design still opens.
- **Size:** medium
- **Waits for:** 4.1
- **Lane:** Engine
- **Files:** `packages/desktop`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The test copy beside the real one
  - [ ] Update, and one step back, with designs untouched

#### K3 A short first project guide

- **State:** to do
- **When done:** A new person makes their first part in one sitting.
- **Proof:** It opens inside Ivaldi with no network. The Tester follows it from new to shop files with no other help.
- **Size:** small
- **Waits for:** S4, 2.9, L3
- **Lane:** Design
- **Files:** new `docs/guide/first-project.md`, `packages/app/src/next/help.tsx`
- **Builds:** Ivaldi Designer
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The guide in plain words, with pictures from the real program
  - [ ] Open it from a card's More help

#### 4.2 Walk every screen

- **State:** to do
- **When done:** Everything reads well and works, in light, in dark, on a small screen and by keyboard only.
- **Proof:** The Tester walks each screen; every serious and medium finding is fixed with a test first.
- **Size:** medium
- **Waits for:** 2.3, 2.4, 2.7, 2.13, 2.15, S5, L3, K2, K3, AI4, 3.1, 3.2
- **Lane:** Proof
- **Files:** `packages/app/src/next/`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] The walk in light, dark, small screen and keyboard only
  - [ ] Fixes, each with a test that failed first

#### 4.5 Proof against Fusion and SolidWorks

- **State:** to do
- **When done:** You see, part by part, whether Ivaldi is quicker than Fusion.
- **Proof:** Five part sheets, with clicks and minutes to finished shop files, in `docs/proof/`. A slower result becomes a step here.
- **Size:** medium
- **Waits for:** 2.6, 2.9, 3.1, 3.2
- **Lane:** Proof
- **Files:** new `docs/proof/`
- **Builds:** Fusion Expert
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] Five part sheets in our own sizes: a bracket with holes and slots; a mitred tube frame; a bent tray; a block with a pocket, rounded edges and a row of holes; a small table with a tube base and a wood top
  - [ ] Ivaldi's half: clicks counted and a timed run
  - [ ] Fusion's half, by the same person on Dave's PC
  - [ ] SolidWorks: steps counted from its published help, each one linked, marked as counted and not timed. Nothing bought. Both companies' licence terms read before anything is made public

#### 4.3 The last full check

- **State:** to do
- **When done:** Every past job still comes out right.
- **Proof:** Every golden green, zero skips, none re-blessed. Past shop jobs match their cut lists. The program is killed in the middle of work and of a save, and nothing is lost. Security check clean. Every shipped library's licence is met.
- **Size:** small
- **Waits for:** 4.2, 4.5, 4.8, 2.11, 2.12, PC: a machine with Blender and the private jobs
- **Lane:** Proof
- **Files:** `goldens/`, `THIRD_PARTY.md`
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] The private golden run and the past jobs
  - [ ] Kill it in the middle of work and of a save
  - [ ] The security check and the licence check

#### 4.4 Dave's sign-off

- **State:** to do
- **When done:** Ivaldi is on the shop PC and Dave has signed it.
- **Proof:** Ivaldi opens and makes a shop set there with no network. Dave signs one shop set per furniture type, dated in `PROOF.md`.
- **Size:** small
- **Waits for:** 4.3, 4.6, P6, Dave: sign one shop set per furniture type (decision C)
- **Lane:** Proof
- **Files:** `PROOF.md`
- **Builds:** Lead
- **Checks:** Dave
- **From:** Dave's roadmap, 23 Dec 2026
- **Jobs:**
  - [ ] Tag the exact version and leave it alone
  - [ ] Install on the shop PC and make one set per type

#### 4.7 Four weeks in our own shop

- **State:** to do
- **When done:** The shop does real jobs in Ivaldi, and what bothers them gets fixed.
- **Proof:** At least five real jobs, with no serious or medium fault in the last two weeks. Every fault found becomes a step with a test.
- **Size:** medium
- **Waits for:** 4.4, 4.6
- **Lane:** Proof
- **Files:** `PROOF.md`
- **Builds:** The shop
- **Checks:** Lead
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] A plain way for the shop to say what went wrong, with the design attached and nothing sent outside
  - [ ] Each fault fixed, test copy first

### Milestone 5: What the first beta left for later

**Goal:** The furniture types and shop details we still do in Fusion move over.

**Exit gate:**

- [ ] Hatches, locks, shelving and the conference table each have a set Dave said yes to
- [ ] A made-up second shop passes and fails by its own rules
- [ ] Three old Fusion jobs match their cut lists

#### 5.1 Hatches and locks on case goods

- **State:** to do
- **When done:** A cabinet can have a hatch and a lock.
- **Proof:** A test per hatch and lock. I draft each for Dave's yes or no (decision D).
- **Size:** medium
- **Waits for:** 4.3
- **Lane:** Solids
- **Files:** `packages/core/src/templates/case-goods.ts`, `packages/core/src/templates/cabinet.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.2 Shelving

- **State:** to do
- **When done:** You set up a shelving unit from sizes.
- **Proof:** It builds and passes its checks; Dave says yes to the first set (decision D).
- **Size:** medium
- **Waits for:** 4.3
- **Lane:** Solids
- **Files:** new `packages/core/src/templates/shelving.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.4 Finish the conference table

- **State:** to do
- **When done:** The whole table is on the cut and buy lists.
- **Proof:** The open parts are on the lists; its golden still passes.
- **Size:** small
- **Waits for:** Kyle: border, spacer and bolt sizes
- **Lane:** Solids
- **Files:** `packages/core/src/templates/table-conference.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.5 Commands for drawn parts

- **State:** cut
- **When done:** Nothing: the work moved.
- **Proof:** Cut 24 Dec 2026: moved forward into 2.10, 2.8b and 2.8e.
- **Size:** medium
- **Waits for:** nothing
- **Lane:** Commands
- **Files:** none
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.6 The rest of the shop's numbers in the rule file

- **State:** to do
- **When done:** Another shop's file changes everything that is a shop's own choice.
- **Proof:** The same design passes one shop and fails the other, each saying why.
- **Size:** medium
- **Waits for:** AI3, 4.3
- **Lane:** Commands
- **Files:** `packages/core/src/rules`, `packages/geom/src/checks.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.7 Bring in old Fusion jobs

- **State:** to do
- **When done:** An old job opens in Ivaldi.
- **Proof:** Three jobs match their cut lists; the rest are listed with why not.
- **Size:** medium
- **Waits for:** 4.3, Dave: name three jobs
- **Lane:** Proof
- **Files:** `goldens/` in the private repo
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.8 Automatic code quality checks

- **State:** to do
- **When done:** Fixes stay quick because the code stays tidy.
- **Proof:** Checks run on every pull request; goldens unchanged by splitting the two largest files.
- **Size:** medium
- **Waits for:** 4.3
- **Lane:** Engine
- **Files:** `.github/workflows`, `packages/geom/src/checks.ts`, `packages/core/src/drawn.ts`
- **Builds:** Senior Developer
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 5.9 A shop's rules shared between its computers

- **State:** to do
- **When done:** The office and the floor use the same rules, kept in the shop's own folder or private repo.
- **Proof:** Two computers read one rule file from a synced folder or a private repo. A change shows who made it. A public repo is refused.
- **Size:** small
- **Waits for:** AI4, 4.3
- **Lane:** Commands
- **Files:** `packages/core/src/rules/load.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's idea, 24 Dec 2026: rules in the shop's own private repo

#### L4 Pictures, your own columns, move and delete

- **State:** to do
- **When done:** You see your designs as large pictures or in columns you chose, and tidy them there.
- **Proof:** Browser test per view. Pictures load after the list, never before it. Moving and deleting ask first and use the recycle bin; where there is none, it says so and deletes nothing.
- **Size:** large
- **Waits for:** L3, 4.3
- **Lane:** Screen
- **Files:** `packages/app/src/next/library.tsx`, `packages/server/src/library.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

### Milestone AI+: Your AI inside Ivaldi

**Goal:** You connect your own AI on that company's page, it builds beside you, and another one checks the work.

**Exit gate:**

- [ ] A person connects an AI and it adds a step they can edit and undo
- [ ] A test proves no key or login is in a design file, a log or a page
- [ ] A second AI finds a planted wrong size, and its words never change pass or fail

**Notes:**

- After the first beta (Dave, 24 Dec 2026). No building time goes here before it.
- Ivaldi builds no AI login of its own. Connect starts that company's own unmodified program and opens its own sign-in page. Ivaldi never sees, stores or passes on a password or token. A pasted key is a last resort the person chooses, kept only in their own computer's secure store.
- Plumbing, chosen by Dave: Agent Client Protocol (Apache 2.0) and its registry. Fallback: the company's program in a small built-in terminal, with xterm.js (MIT). Licence, upkeep and security are checked before anything is added.
- Connect is not a fixed list. It shows the services that passed our own test, at the version we tested; the rest sit under "Other, not tested by Ivaldi". An awkward service gets its own button and never holds up the rest.
- Today's terms (`docs/ai-company-terms.md`): Antigravity is allowed. Claude Code and Codex inside Ivaldi wait for a written answer from their companies and Dave's yes.
- Ivaldi shows what a design sends to an AI. Customer names and prices stay out unless the person turns that on.

#### AI7 A small trial on our server

- **State:** to do
- **When done:** We know the route works before we draw the panel.
- **Proof:** Antigravity makes a template bed through our connector and matches the one made by command. Codex finds a planted wrong size. No account made, no software added, only the test design sent. It stops at the first account warning.
- **Size:** small
- **Waits for:** 4.3
- **Lane:** Commands
- **Files:** `docs/research`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

#### AI5 The AI panel

- **State:** to do
- **When done:** You pick an AI, tell it what to build, and undo anything it did.
- **Proof:** Every AI change is a normal step. Model names and services come from lists that update. An agent that updated past the tested version is marked not tested.
- **Size:** large
- **Waits for:** AI7, 4.3, Dave: companies, terms and any key (decision H)
- **Lane:** Screen
- **Files:** new `packages/app/src/next/ai.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

#### AI6 A second opinion

- **State:** to do
- **When done:** Another company's AI looks over the design against the drawing, the request and your rules.
- **Proof:** It names a planted wrong size, a missed request and a broken rule. Its words never change pass or fail.
- **Size:** medium
- **Waits for:** AI5
- **Lane:** Commands
- **Files:** `packages/mcp/src`, `packages/app/src/next/ai.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

### Milestone 6: The full toolset

**Goal:** Every sketch, solid, bend and moving part a shop needs is there, and so is the quote.

**Exit gate:**

- [ ] Every Beta job in `docs/fusion-parity.md` is on screen with a test
- [ ] A person adds a view, a size and a weld mark to a drawing, and they stay when the model changes
- [ ] A quote matches the shop's own, and no cost reaches a browser
- [ ] The release bar is met again, by the full beta

#### 6.1 Full sketcher

- **State:** to do
- **When done:** You draw any shape, write text, or trace a photo.
- **Proof:** A test per tool: polygon, ellipse, spline, text, trim, offset, project, any plane, insert SVG, a photo to trace.
- **Size:** large
- **Waits for:** 4.3
- **Lane:** Screen
- **Files:** `packages/core/src/sketch-tools.ts`, `packages/core/src/sketch-draw.ts`, `packages/app/src/next/draw.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 6.2 Full solids

- **State:** to do
- **When done:** You sweep, loft, thread, draft and round any shape.
- **Proof:** A test per tool with a hand-worked volume: sweep, loft, rib, thread, draft, press pull, split and replace face, fillet and shell on any shape, construction planes, axes and points, wood joints.
- **Size:** large
- **Waits for:** 6.1
- **Lane:** Solids
- **Files:** `packages/brep/src`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 6.3 Full sheet metal

- **State:** to do
- **When done:** You hem, jog, rip and unfold, and lay parts out on a sheet.
- **Proof:** A test per tool: hem, jog, contour and lofted flange, rip, unfold and refold, convert a solid, sheets laid out for nesting. ProNest takes the files.
- **Size:** large
- **Waits for:** 3.2, 6.1
- **Lane:** Solids
- **Files:** `packages/core/src/sheet.ts`, `packages/core/src/flat.ts`, `packages/brep/src/sheet-step.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 6.4 Assemblies

- **State:** to do
- **When done:** Drawers slide, doors swing, and you see what they hit.
- **Proof:** A drawer and a door move in range and collisions are named.
- **Size:** large
- **Waits for:** 6.2
- **Lane:** Solids
- **Files:** new `packages/core/src/assembly.ts`, `packages/geom/src/travel.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 6.5 Quotes in the program

- **State:** to do
- **When done:** You make a quote from the design you just drew.
- **Proof:** The quote matches the shop's own on past jobs, run privately. A test proves no cost, rate or margin reaches the page.
- **Size:** medium
- **Waits for:** 4.3, Dave: real rates (decision E)
- **Lane:** Commands
- **Files:** `packages/pricing`, `packages/server/src`, new `packages/app/src/next/quote.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** gap found 24 Dec 2026: Dave wants quotes in the beta, and only the price command existed

#### 6.7 Part numbers, what to buy, and versions

- **State:** to do
- **When done:** You number the parts, list what is bought and made, and see what changed since the last version.
- **Proof:** Test: a design gives a list of made and bought parts with counts; a second version names every change; an approved version cannot be changed, only followed by a new one. By command too.
- **Size:** medium
- **Waits for:** 6.4
- **Lane:** Solids
- **Files:** new `packages/core/src/bom.ts`, `packages/server/src/journal.ts`, new `packages/cli/src/version-commands.ts`, new `packages/app/src/next/versions.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: the simple half of Manage. Lead's pick to put it in the Beta, because a shop needs it before it can leave Fusion

#### 6.8 Drawings you can add to

- **State:** to do
- **When done:** You add a view, a size, a weld mark or a note to the drawing Ivaldi made.
- **Proof:** Test per tool: views, sizes, notes, weld, bend and finish marks, tables, balloons, your own title block. What you added stays when the model changes, and anything that lost its edge is named. PDF and DXF out.
- **Size:** large
- **Waits for:** 2.8d, 6.2
- **Lane:** Screen
- **Files:** `packages/drawings/src`, new `packages/app/src/next/drawing.tsx`, new `packages/cli/src/drawing-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** gap found 24 Dec 2026: Fusion's Drawing work area had no step. Lead's pick for the Beta

#### 6.6 The full beta meets the release bar

- **State:** to do
- **When done:** The whole toolset is as solid as the first beta.
- **Proof:** The release bar in milestone 4, checked line by line on that exact version.
- **Size:** medium
- **Waits for:** 5.1, 5.2, 5.4, 5.6, 5.7, 5.8, 5.9, L4, AI5, AI6, 6.2, 6.3, 6.4, 6.5, 6.7, 6.8, 4.7
- **Lane:** Proof
- **Files:** `PROOF.md`
- **Builds:** Lead
- **Checks:** Tester
- **From:** gap found 24 Dec 2026: the full beta had no step that proves it

## Stage: Final

**Goal:** From a design to a finished part, in your shop, on your site or in someone else's, with no other program.

**Exit gate:**

- [ ] A person cuts a part on each supported kind of machine from Ivaldi alone
- [ ] Every Final job in `docs/fusion-parity.md` can be done in Ivaldi, with a test, at one price and with no paid extra
- [ ] Our bed site quotes and builds a real order with no cost shown in a browser
- [ ] A second real shop does a job on its own rules without our help

**Notes:**

- Dave, 24 Dec 2026: "I want this all included." Everything Fusion does, and everything it sells as an extension, at one price. The jobs and where each one lands are in `docs/fusion-parity.md`.
- The goal is every job, not every button. Where one good tool does the work of several, we build one.
- The order below is the lead's: Dave's list, with scripts and add-ins moved up, because they are small, use the commands we already have, and let a shop fill a gap before we do.
- Milestones 8 and 9 do not wait for the ones above them, only for what their own steps name.
- **Outside code:** facts and licences are in `docs/research/final-open-source-2026-12-24.md`. GPL and AGPL code never goes inside Ivaldi. "Beside us" means a separate program the person installs, that we hand a file to. Nothing is added without Dave's yes (decision I).
- **Cloud:** everything here runs on the person's own computer unless its step says otherwise.

### Milestone M: Make: from a design to a cut part

**Goal:** You press one button and get a safe job for your own laser or router.

**Exit gate:**

- [ ] The same design, cut from Ivaldi alone on a laser and on a router, measures right
- [ ] A beginner does the first one with the simple way in
- [ ] Every supported machine has an air cut and a scrap test signed by a person
- [ ] A curved part is milled and a round one is turned, each measured right by a person

**Notes:**

- It starts after the beta (Dave, 24 Dec 2026). Now only M0, and the rule that nothing built today blocks it: arcs stay true arcs, one unit inside, and tools, speeds and materials in one place, the rule file.
- Two ways in, one engine. Simple: pick your machine, your material and what you want. Pro: every setting. A beginner never has to see the second.
- Safety is a gate. These machines start fires and take fingers. No bot ever moves a real machine; a person does every real run. An unknown machine or material gets no guess. The machine's own stop button is always the real stop.
- GPL code cannot go into a program we sell closed. Nothing is added without Dave's yes.
- Inches only stays. A machine file that must be in millimetres is converted as it is written.
- The router (M4) does not wait for photos and the camera (M3). The two can run in either order.
- Laying parts out on a sheet is built once, in 6.3. M12 grows it to whole jobs.
- Order in here: laser, router, then mill, lathe and nesting. Machines Gerarden owns come first.
- The facts behind these steps are in `docs/research/make-2026-12-24.md`.
- What today's engine lacks: text, splines, SVG and photos (6.1), engraving lines (all laser output is on one layer), and a place in the rule file for tools, speeds, feeds and power, or for any machine but a laser and a saw. That place is the first job of M1.

#### M0 The research page

- **State:** done
- **When done:** We know the open source, the machines, the prices and the dangers before we choose anything.
- **Proof:** The page is on main, with a link and a date for each fact. It buys nothing and picks nothing.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Design
- **Files:** `docs/research/make-2026-12-24.md`
- **Builds:** Worker
- **Checks:** Lead
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [x] The page: licences, machine controls, competitors, safety, a machine list
  - [x] The steps below corrected by what it found

#### M1 A toolpath engine that knows no brand

- **State:** to do
- **When done:** You see every cut on screen before any file is written.
- **Proof:** Hand-worked paths per operation, in the plain GRBL machine language first. The picture is drawn from the finished machine file, not the plan, and stops on a bed limit, a cut too deep, a clamp box or a wrong tool. It gives the time. Full 3D crash checks are M5.
- **Size:** large
- **Waits for:** M0, 6.6, Dave: test machines and cost (decision I)
- **Lane:** Make
- **Files:** new `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Build it ourselves, or use one of the free engines the research page allows? Cavalier Contours keeps true arcs and is the first to try.

#### M2 Laser: cut and score

- **State:** to do
- **When done:** You cut and score lines on a hobby laser without LightBurn.
- **Proof:** A person signs an air cut and a scrap test on a GRBL laser; the part measures right. Layers with speed and power, material library, test grid, kerf, tabs, lead ins, cut order.
- **Size:** large
- **Waits for:** M1, 6.1
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Which small GRBL laser do we test on (decision I)?

#### M2b Laser: fill, and Ruida machines

- **State:** to do
- **When done:** You engrave filled shapes, and run the bigger lasers most small shops own.
- **Proof:** A person signs an air cut and a scrap test on a Ruida laser; a filled shape comes out even.
- **Size:** large
- **Waits for:** M2
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** the Make research page, 24 Dec 2026: one step held two very different machine languages
- **Open question:** May we write Ruida files, whose format its maker does not publish? Needs legal advice first.

#### M3 Laser: photos and the camera

- **State:** to do
- **When done:** You engrave a photo, and line up a cut with a camera.
- **Proof:** A photo and a printed sheet each come out in place on scrap, signed by a person.
- **Size:** medium
- **Waits for:** M2b
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Which cameras, and how is one calibrated by a beginner?

#### M4 Hobby router

- **State:** to do
- **When done:** You cut pockets, profiles and V carved letters on a Shapeoko.
- **Proof:** A person signs an air cut and a scrap part per machine; both sides of a two sided part line up. Pocket, profile, drill, V carve, tabs, ramps, tool library with safe starting speeds.
- **Size:** large
- **Waits for:** M1, 6.1
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Who stands behind the starting speeds, and from which source?

#### M5 Watch it cut in full 3D

- **State:** to do
- **When done:** You watch the whole job, holder and clamps included, before you risk a board.
- **Proof:** A planted crash of each kind is caught.
- **Size:** medium
- **Waits for:** M4
- **Lane:** Make
- **Files:** `packages/make`, `packages/app/src/viewer.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** How fine does the removed stock need to be on an ordinary computer?

#### M6 Run the machine

- **State:** to do
- **When done:** You jog, set zero, probe, pause and resume from Ivaldi.
- **Proof:** A lost cable, an open lid and a closed program each end safely, on a stand-in first and then with a person at the machine.
- **Size:** large
- **Waits for:** M2, M4
- **Lane:** Make
- **Files:** new `packages/machine`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Does running a machine live in the same program, or beside it?

#### M8 Your tools, machines and settings, kept

- **State:** to do
- **When done:** You pick from your own tools and materials, and the operator gets a sheet to work from.
- **Proof:** A tool, a machine and a favourite setup saved in the shop's rule file, shared with 5.9 and used in a second job. The setup sheet lists stock, zero, tools and time, and matches the machine file.
- **Size:** medium
- **Waits for:** M4, 5.9
- **Lane:** Make
- **Files:** `packages/make`, `packages/core/src/rules`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### M12 Nest a whole job

- **State:** to do
- **When done:** You lay out every part of a job on sheets and lengths, and use the leftovers.
- **Proof:** Hand-checked layouts for a mixed job: counts right, grain kept, no overlap, leftovers saved and offered next time. A test compares the waste with a published nesting set.
- **Size:** large
- **Waits for:** 6.3, M2
- **Lane:** Make
- **Files:** new `packages/make/src/nest.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Do we keep ProNest for our own laser even when this works?

#### M9 Mill a curved shape

- **State:** to do
- **When done:** You mill a shaped part, roughed, finished and cleaned up, without choosing from twenty patterns.
- **Proof:** No gouge and no uncut spot above the limit you typed, checked against the model by M5. A person signs an air cut and a scrap part.
- **Size:** large
- **Waits for:** M5, 7.1
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** OpenCAMLib (LGPL, kept separate) for the first version, or our own?

#### M10 Turn a part on a lathe

- **State:** to do
- **When done:** You face, profile, groove, thread and drill a round part.
- **Proof:** Hand-worked paths per cut. A person signs an air cut and a scrap part, and its diameters measure right.
- **Size:** large
- **Waits for:** M5
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Whose lathe do we test on? Gerarden has none on record.
- **Open question:** The one free lathe engine found (LibLathe) is GPL, so this is our own work.

#### M11 Ivaldi plans the cutting

- **State:** to do
- **When done:** You press one button and get a whole plan to read before anything is written.
- **Proof:** On ten known parts the plan cuts every feature, uses only tools you own, and passes M5. It is always shown first; a person says yes.
- **Size:** large
- **Waits for:** M8, M9
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Rules first, an AI on top later: is that enough for a first version?

#### M7 Industry

- **State:** to do
- **When done:** A real shop runs its plasma or fiber table and its big router from Ivaldi.
- **Proof:** Each control has its own signed test. Plasma and fiber, tool changes, common industrial controls. ProNest keeps taking our files meanwhile.
- **Size:** large
- **Waits for:** M5, 6.3, Dave: name the machines
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Open question:** Which control first, and who lets us test on theirs?

### Milestone 7: Curved work

**Goal:** You model any curved shape, and it can still be built.

**Exit gate:**

- [ ] A curved part goes to STEP and opens in another program
- [ ] A sculpted shape becomes a solid that is counted, weighed and checked

#### 7.1 Surface tools

- **State:** to do
- **When done:** You patch, loft, trim and thicken curved shapes.
- **Proof:** A test per tool; STEP opens in another program. Patch, ruled, loft, trim, extend, stitch, thicken, fill, draw on a curved face.
- **Size:** large
- **Waits for:** 6.2
- **Lane:** Solids
- **Files:** `packages/brep/src`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Which of these does our furniture really need first?

#### 7.3 Free forms

- **State:** to do
- **When done:** You push and pull a soft shape until it looks right, then make it solid.
- **Proof:** A test per tool, and one sculpted headboard turned into a solid with a hand-checked volume. Symmetry holds while you pull.
- **Size:** large
- **Waits for:** 7.1
- **Lane:** Solids
- **Files:** new `packages/brep/src/form.ts`, new `packages/app/src/next/form.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** OpenSubdiv does the smoothing. Turning its shape into an exact solid is the hard part: how close is close enough?

#### 7.4 Is it smooth, and can it be made?

- **State:** to do
- **When done:** You see bumps in a curve, and the places a tool or a mould cannot reach.
- **Proof:** Known shapes give the known answer: a sphere, a cone, a wall with 2 degrees of taper, an inside corner of 1/8 in.
- **Size:** small
- **Waits for:** 7.1
- **Lane:** Solids
- **Files:** new `packages/brep/src/curvature.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

### Milestone 10: Render and animation

**Goal:** You make the pictures and the assembly video a customer or a builder needs, with nothing else installed.

**Exit gate:**

- [ ] Dave picks our photo over the one we make today, with Blender gone
- [ ] A person builds a piece from our exploded drawing or video alone

**Notes:**

- **Builds on:** Cycles, the renderer inside Blender (Apache 2.0, so it can go inside), and MaterialX for looks (Apache 2.0). Video: the encoder in our own window if it is good enough; FFmpeg only as a separate library in its LGPL form.
- **Where it runs:** all on the person's computer. Only 10.4 sends a picture out, to the AI the person connected, and only when they press the button.

#### 7.2 Our own photo renderer

- **State:** to do
- **When done:** Customer pictures come straight from Ivaldi.
- **Proof:** Dave picks it side by side; no Blender left in the install.
- **Size:** large
- **Waits for:** 6.6
- **Lane:** Engine
- **Files:** `packages/render`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Is a slower, better picture worth more than a quick one?

#### 10.1 Looks, lights and scenes

- **State:** to do
- **When done:** You pick the finish, the light and the room, and see it in the 3D view.
- **Proof:** Each finish in the shop's list looks the same in the 3D view and the photo, side by side. A sticker or logo sits where you put it and survives a change.
- **Size:** medium
- **Waits for:** 7.2
- **Lane:** Engine
- **Files:** `packages/render`, new `packages/app/src/next/scene.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 10.2 Exploded views

- **State:** to do
- **When done:** You pull the parts apart in the order they go together, and it lands on the drawing with numbers.
- **Proof:** Browser test: explode, set the order, put it on a drawing with balloons that match the parts list, change a size, and it still matches. Today Explode only plays on screen.
- **Size:** medium
- **Waits for:** 6.7, 6.8
- **Lane:** Screen
- **Files:** `packages/app/src/explode.ts`, `packages/drawings/src`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 10.3 Assembly video

- **State:** to do
- **When done:** You make a short video that shows how it goes together.
- **Proof:** The same steps give the same frames twice. It opens on Windows, a phone and a browser. A person who has not seen the piece builds it from the video.
- **Size:** medium
- **Waits for:** 10.1, 10.2
- **Lane:** Engine
- **Files:** new `packages/render/src/film.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Which video format? The common one (H.264) may carry patent fees, the free ones do not play everywhere.

#### 10.4 The piece in the customer's room

- **State:** to do
- **When done:** You put the piece in a photo of a room with your own AI.
- **Proof:** It goes through the AI connection from AI5. It says what it will send first, it sends no name or price, and the picture is marked as made by AI and never used for sizes.
- **Size:** small
- **Waits for:** AI5, 10.1
- **Lane:** Commands
- **Files:** `packages/app/src/next/ai.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Which of the connected AIs can make pictures on the person's own plan?

### Milestone 11: Manage

**Goal:** Everyone in the shop works from the right version, and a change is agreed before it is built.

**Exit gate:**

- [ ] A part cannot reach the floor from a version nobody released
- [ ] Two people cannot approve different versions of one change

**Notes:**

- The simple half is in the Beta: part numbers, what to buy, and versions (6.7).
- **Builds on:** our own journal and drawings. No outside code needed.
- **Where it runs:** a shared or synced folder is enough for one shop (5.9). The phone and web views need the hosted service (8.4).

#### 11.1 Changes that need a yes

- **State:** to do
- **When done:** You ask for a change, the right people say yes, and only then does it reach the floor.
- **Proof:** Test: a change with one no is not released; every yes keeps who, when and why; the old version stays readable.
- **Size:** medium
- **Waits for:** 6.7, 5.9
- **Lane:** Engine
- **Files:** `packages/server/src/journal.ts`, new `packages/app/src/next/changes.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Who says yes in a two person shop? It must be able to be one person.

#### 11.2 Tasks and one board

- **State:** to do
- **When done:** You hand a job to someone and see where everything stands.
- **Proof:** Browser test: hand out, finish and reopen a task from the desktop and from a phone.
- **Size:** medium
- **Waits for:** 11.1, 8.4
- **Lane:** Web
- **Files:** `packages/server`, new `packages/app/src/next/board.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Many shops have this in another program. Do we build it, or connect to theirs?

#### 11.3 Bolts and supplier parts from a list

- **State:** to do
- **When done:** You pick a bolt or a hinge, and it is counted and long enough.
- **Proof:** Sizes checked against the published inch standard. A bolt that is too short or too long is named. Works with no internet for the built in list. Finds a part you already have by its shape.
- **Size:** medium
- **Waits for:** 2.4, 6.4, 6.7
- **Lane:** Solids
- **Files:** new `packages/core/src/fasteners.ts`, `packages/core/src/catalogue.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** May we show a supplier's own catalogue inside Ivaldi? Their terms decide, and Dave says yes first.

#### 11.4 One piece in many sizes

- **State:** to do
- **When done:** You keep a table of sizes for one piece, and it refuses a size that cannot be built.
- **Proof:** Test: ten rows build, check and list; a row that breaks a rule is refused in plain words; the drawing carries the table.
- **Size:** medium
- **Waits for:** 6.7, 6.8
- **Lane:** Solids
- **Files:** new `packages/core/src/configs.ts`, new `packages/app/src/next/configs.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

### Milestone 12: Simulation

**Goal:** You see how a piece bends and where it is weakest, before you build it.

**Exit gate:**

- [ ] Every kind of study matches its published, hand solved cases, by test
- [ ] No screen, file, command or AI answer ever says a design is safe, by test
- [ ] A person who is not an engineer reads the answer and its limits back correctly

**Notes:**

- **A wrong answer can hurt someone, so it gets the same care as machines.** Every answer shows the load typed, the material and where its numbers come from, what was left out, and how sure the answer is.
- It never says safe, approved or will hold. It says how far it bends and how that stress compares with the material's published limit. A person decides.
- Unknown material, load or joint means no answer, never a guess. An answer that has not settled is shown as not settled, with no number to trust.
- It never stands in for an engineer. Anything over people's heads, a child's bed, or a building part says so on the page.
- **Builds on:** MFEM (BSD) to solve, and Netgen (LGPL, kept separate) or fTetWild (MPL) to cut the part into small pieces. CalculiX, Elmer and Gmsh are GPL: never inside. We may run CalculiX in our own tests to compare answers, and never ship it.
- **Where it runs:** all on the person's computer. Fusion runs its own in the cloud and charges tokens for most kinds of study.

#### 9.9 Will this shelf or bed hold

- **State:** to do
- **When done:** You type a load on a shelf or a bed and see how far it bends and where it is worst.
- **Proof:** Within 2 percent of hand solved cases: a loaded beam, a plate held on its edges, a plate with a hole, and two of the published NAFEMS tests. Thin sheet and tube included. The page shows the limits. The Senior Developer checks the cases, not only the code.
- **Size:** large
- **Waits for:** 6.4
- **Lane:** Simulation
- **Files:** new `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave's roadmap, 23 Dec 2026; brought back from parked by Dave, 24 Dec 2026
- **Open question:** Whose published numbers for steel, wood and plywood? Wood varies most, so its answer may need a wide range.

#### 12.1 Bolts, welds and two versions side by side

- **State:** to do
- **When done:** You test a joint, and see if the new version is better than the old one.
- **Proof:** Published bolt group and weld cases, hand solved. A joint you did not describe is refused, not assumed. Two versions show at the same scale.
- **Size:** large
- **Waits for:** 9.9
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** How is a weld described by a person who welds, not one who calculates?

#### 12.2 Buckling, shaking and heat

- **State:** to do
- **When done:** You see when a leg folds, if a table shakes, and what heat does.
- **Proof:** Published cases: a column that folds, a beam that rings, a bar heated at one end.
- **Size:** medium
- **Waits for:** 9.9
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 12.3 Drops, hits and bending for good

- **State:** to do
- **When done:** You see what a drop or a heavy bend leaves behind.
- **Proof:** Published impact and yield cases. It says plainly that these are rougher than 9.9.
- **Size:** large
- **Waits for:** 12.1
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Is an ordinary shop computer fast enough? If not, this is the first that may need a server, and its cost goes to Dave.

### Milestone 13: Mesh and 3D printing

**Goal:** You bring in a scan, fix it, make it a real part, or print it.

**Exit gate:**

- [ ] A broken scan becomes a closed part with a known volume
- [ ] A part prints right the first time on a printer we name

**Notes:**

- **Builds on:** Manifold (Apache 2.0) for clean cuts and joins, lib3mf (BSD) for print files, QuadriFlow (BSD) and Geogram (BSD) for reshaping, OpenVDB (Apache 2.0) for lattices. MeshLab, and parts of CGAL and libigl, are GPL: not used.
- **Slicing:** PrusaSlicer, OrcaSlicer and Cura are AGPL. They stay beside us: we hand them a 3MF file. For our own, Kiri:Moto (MIT) slices plastic.
- **Where it runs:** all on the person's computer.

#### 13.1 Repair and edit a mesh

- **State:** to do
- **When done:** You open a scan or an STL, close its holes and cut it to size.
- **Proof:** Broken test files come out closed with a known volume. Units are asked when the file does not say.
- **Size:** large
- **Waits for:** 6.2
- **Lane:** Solids
- **Files:** new `packages/mesh`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 13.2 Print a part in plastic

- **State:** to do
- **When done:** You place it, add supports, and print.
- **Proof:** The 3MF opens in three slicers with the right size in inches. Our own sliced file prints a part a person measures.
- **Size:** large
- **Waits for:** 13.1, M1
- **Lane:** Make
- **Files:** `packages/mesh`, `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Do we need our own slicer at all, when the free ones are very good and work from our file?

#### 13.3 Turn a mesh into a real part

- **State:** to do
- **When done:** A scan or a dead STEP becomes steps you can change.
- **Proof:** Test shapes come back as flats, holes and bends within 0.005 in, and what could not be read is named.
- **Size:** large
- **Waits for:** 13.1, 7.3
- **Lane:** Solids
- **Files:** `packages/mesh`, `packages/brep/src`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** How much can be found by rule, and where does an AI help?

#### 13.4 Lattices and textures

- **State:** to do
- **When done:** You fill a part with a lattice or give a face a grip.
- **Proof:** A known lattice weighs what the sum says. The file stays small enough to open.
- **Size:** medium
- **Waits for:** 13.1
- **Lane:** Solids
- **Files:** `packages/mesh`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

### Milestone 14: Inspection and probing

**Goal:** You prove the part matches the drawing, by hand or on the machine.

**Exit gate:**

- [ ] A person measures a part from our sheet, and a bad one is caught
- [ ] A probe never moves by a bot, and a missed touch stops the job

**Notes:**

- The safety gate in milestone M covers probing: a probe moves a real machine.
- **Builds on:** our own work, small_gicp (MIT) to line a measured part up with its model, and the open QIF format for results (Boost licence).
- **Where it runs:** all on the person's computer.

#### 14.1 Tolerances, and an inspection sheet

- **State:** to do
- **When done:** You put the size that matters on the part, and get a sheet to fill in at the bench.
- **Proof:** Test: each tolerance shows on the part, the drawing and the sheet. A typed size outside it turns red.
- **Size:** medium
- **Waits for:** 6.8
- **Lane:** Solids
- **Files:** new `packages/core/src/tolerance.ts`, new `packages/app/src/next/inspect.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 14.2 Find the part with a probe

- **State:** to do
- **When done:** The machine finds the corner, and your cuts land where they should.
- **Proof:** On a stand-in first: a touch that never comes, one that comes early and a loose wire each stop safely. Then a person signs a real one.
- **Size:** medium
- **Waits for:** M6
- **Lane:** Make
- **Files:** `packages/make`, `packages/machine`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 14.3 Measure it on the machine, and cut to where it sits

- **State:** to do
- **When done:** You check the part before you unclamp it, and correct for a crooked one.
- **Proof:** A part set down crooked on purpose is measured, corrected and cut right, signed by a person. The report matches a hand check.
- **Size:** large
- **Waits for:** 14.1, 14.2, M9
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 14.4 Use a measuring machine

- **State:** to do
- **When done:** You send the plan to a measuring machine and read its results.
- **Proof:** A published QIF sample goes out and back with nothing lost.
- **Size:** medium
- **Waits for:** 14.3, Dave: whose machine
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Does anyone we would sell to in the first years own one?

### Milestone 19: Scripts and add-ins

**Goal:** Anyone can teach Ivaldi a new trick, and share it.

**Exit gate:**

- [ ] A person who did not build Ivaldi writes an add-in from our guide alone
- [ ] A bad add-in cannot read your files or reach the internet unless you said it may

**Notes:**

- Moved up from the end of Dave's list: the commands are most of it already.
- **Builds on:** our own commands and AI connector, and QuickJS (MIT) to run a script shut in a box.
- **Where it runs:** all on the person's computer. A place to share add-ins needs the hosted service (8.4).

#### 19.1 Scripts

- **State:** to do
- **When done:** You record what you did, change it, and run it again.
- **Proof:** Test: a recorded job replays on another design with the same result as by hand. A script cannot open a file or the network without a yes.
- **Size:** medium
- **Waits for:** 6.6, 2.12
- **Lane:** Commands
- **Files:** new `packages/scripts`
- **Builds:** Worker
- **Checks:** Security Auditor, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 19.2 Add-ins on screen

- **State:** to do
- **When done:** You add a button someone else made.
- **Proof:** An add-in puts a tool on screen, is turned off in one step, and a broken one never stops Ivaldi opening.
- **Size:** medium
- **Waits for:** 19.1
- **Lane:** Commands
- **Files:** `packages/scripts`, new `packages/app/src/next/addins.tsx`
- **Builds:** Worker
- **Checks:** Security Auditor, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Who checks an add-in before others can get it?

#### 19.3 Automate without code

- **State:** to do
- **When done:** You join steps together with lines and run them as one.
- **Proof:** A person who does not code builds a ten step job from the guide. It runs the same as the script.
- **Size:** medium
- **Waits for:** 19.1
- **Lane:** Commands
- **Files:** `packages/scripts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Is a picture of joined boxes better than asking your AI to write the script?

#### 19.4 Open a circuit board file

- **State:** parked
- **When done:** You see a board and fit a box around it.
- **Proof:** Parked 24 Dec 2026: electronics is not planned. Dave did not name it; it is here for him to overrule. If he does, a board file opens and shows, no more.
- **Size:** small
- **Waits for:** 6.4
- **Lane:** Commands
- **Files:** named when it starts
- **Builds:** Worker
- **Checks:** Tester
- **From:** in Fusion, not named by Dave, 24 Dec 2026

### Milestone 15: Generative design

**Goal:** You say what a part must carry, and pick from shapes your own machines can make.

**Exit gate:**

- [ ] Every shape offered passes the same checks as one drawn by hand
- [ ] Every shape offered can be made on a machine in the shop's own list

**Notes:**

- It stands on Simulation: a shape is only as good as the test behind it, and the same warnings show.
- **Builds on:** MFEM (BSD), with ideas from pyMOTO and TopOpt.jl (both MIT).
- **Where it runs:** on the person's computer, slowly. Many shapes at once is the one job here that a server would make much better: Dave decides, with the cost first (decision E).

#### 15.1 Take away what is not needed

- **State:** to do
- **When done:** You mark what must stay and what it carries, and the rest thins out.
- **Proof:** Matches published shape cases, such as the loaded bracket and the bridge. The result still passes 9.9.
- **Size:** large
- **Waits for:** 9.9, 13.1
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 15.2 Several shapes to choose from

- **State:** to do
- **When done:** You compare a laser cut, a routed and a printed answer, and edit the one you like.
- **Proof:** Each shape keeps to its machine's rules, by test: flat sheet, tool reach, no closed pocket. The pick opens as steps you can change.
- **Size:** large
- **Waits for:** 15.1, 13.3, M9
- **Lane:** Simulation
- **Files:** `packages/sim`, new `packages/app/src/next/choices.tsx`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** On the person's computer overnight, or on a server in an hour?

#### 15.3 Paths for air and fluid

- **State:** to do
- **When done:** You shape a duct or a channel, and see how it flows.
- **Proof:** Published flow cases in a pipe and round a corner.
- **Size:** large
- **Waits for:** 15.1
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** SU2 (LGPL, kept separate) is the only fit found. OpenFOAM is GPL. Does anyone we sell to need this?

### Milestone 16: Plastic parts

**Goal:** You design a plastic part that snaps shut and comes out of its mould.

**Exit gate:**

- [ ] A printed snap lid opens and closes fifty times

**Notes:**

- **Builds on:** our own solids. **Where it runs:** on the person's computer.

#### 16.1 Snaps, bosses, lips and rests

- **State:** to do
- **When done:** You add a snap or a screw post, and it follows the plastic's own rules.
- **Proof:** A test per tool with a hand-worked volume. Wall too thin, or no taper, is named in plain words.
- **Size:** medium
- **Waits for:** 6.2, 7.4
- **Lane:** Solids
- **Files:** new `packages/brep/src/plastic.ts`, `packages/core/src/rules`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 16.2 See the mould fill

- **State:** to do
- **When done:** You see where plastic stops short or leaves a mark.
- **Proof:** Published filling cases. It says it is a guide, not a promise.
- **Size:** large
- **Waits for:** 16.1, 12.2
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** No free engine we can ship was found: OpenFOAM is GPL. Our own, or beside us, or say no?

### Milestone 17: Multi axis milling

**Goal:** You mill every side of a part in one clamping.

**Exit gate:**

- [ ] A part milled on four and on five axes measures right, signed by a person

**Notes:**

- The safety gate in milestone M applies, and more: here the machine can hit itself.
- **Builds on:** our own work on M9. No free engine for this was found that we may ship.
- **Where it runs:** on the person's computer.

#### 17.1 Turn the part, then cut

- **State:** to do
- **When done:** You mill each side, or wrap a cut round a post.
- **Proof:** M5 shows the whole machine and stops on a planted crash of each kind. A person signs an air cut and a scrap part.
- **Size:** large
- **Waits for:** M9
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Whose four axis machine do we test on?

#### 17.2 Five axes at once

- **State:** to do
- **When done:** You finish a deep curved part with a short tool.
- **Proof:** As 17.1, on a five axis machine, with the head and table in the picture.
- **Size:** large
- **Waits for:** 17.1
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Whose machine, and would its maker help?

#### 17.3 Lathes with two spindles

- **State:** to do
- **When done:** A part passes from one spindle to the other by itself.
- **Proof:** As 17.1, on a lathe that hands over. Both spindles must be shown to hold before one lets go.
- **Size:** medium
- **Waits for:** M10, 17.1
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

### Milestone 18: Metal printing

**Goal:** You prepare a metal print that comes out the size you drew.

**Exit gate:**

- [ ] A metal part printed by a service from our file measures right

**Notes:**

- **Builds on:** PySLM (LGPL, kept separate) for paths, MFEM (BSD) for warping. Most makers keep their file format closed.
- **Where it runs:** on the person's computer; warping may need a server, and that waits for Dave.

#### 18.1 Hold it and build it

- **State:** to do
- **When done:** You turn the part the best way up, add supports and get a build file.
- **Proof:** Volume, supports and height match a hand-worked part. A print service accepts the file.
- **Size:** large
- **Waits for:** 13.2
- **Lane:** Make
- **Files:** `packages/make`, `packages/mesh`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Which maker's format first, and will they give it to us?

#### 18.2 See it warp, and correct it

- **State:** to do
- **When done:** You see how the heat will bend it, and get a shape that bends back right.
- **Proof:** Published warping cases, then one printed part measured by a person.
- **Size:** large
- **Waits for:** 18.1, 12.2
- **Lane:** Simulation
- **Files:** `packages/sim`
- **Builds:** Worker
- **Checks:** Senior Developer, then Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price

#### 18.3 Build up with a moving head

- **State:** to do
- **When done:** You add metal to a part on a machine that moves in every direction.
- **Proof:** As 17.2, on a machine that adds metal.
- **Size:** large
- **Waits for:** 18.1, 17.2
- **Lane:** Make
- **Files:** `packages/make`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026: everything Fusion does, one price
- **Open question:** Is anyone asking? This is the last step in the tree for a reason.

### Milestone 8: Every screen and our websites

**Goal:** Your job is on the tablet in the shop, the phone in your pocket and the page your customer sees.

**Exit gate:**

- [ ] The bed site quotes and builds a real order on the server with no cost shown in a browser
- [ ] The shop reads a job on a tablet with no signal
- [ ] The browser edition makes the same shop files as the desktop

**Notes:**

- These wait for Dave's yes on hosting and cost (decision E), not for Make. If he says yes after the pilot, 8.4 to 8.6 can start early.

#### 8.1 Linux desktop

- **State:** to do
- **When done:** You install Ivaldi on Linux.
- **Proof:** It passes the same tests as Windows.
- **Size:** small
- **Waits for:** 4.3
- **Lane:** Engine
- **Files:** `packages/desktop`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 8.4 The hosted service, with sign-in

- **State:** to do
- **When done:** You sign in with Google or GitHub and your work is there.
- **Proof:** The Security Auditor passes it before it goes live. Sign-in goes through an established service; a test proves no password reaches us. The field list, its test and the delete command from the pilot cover every page. Fixes 1 and 2 of the 12 Dec security review are in.
- **Size:** large
- **Waits for:** P6, Dave: host and cost (decision E)
- **Lane:** Web
- **Files:** `packages/server`, the pilot repo
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Which sign-in service, at what cost? Facebook only if customers ask.

#### 8.2 Tablet view for the shop floor

- **State:** to do
- **When done:** The floor reads the job on a tablet, even with no signal.
- **Proof:** It works offline once a job is loaded. Someone in the shop uses it on a real job.
- **Size:** large
- **Waits for:** 8.4
- **Lane:** Web
- **Files:** new `packages/shopfloor`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Whose tablet, and which size?

#### 8.3 Phone viewer with approve

- **State:** to do
- **When done:** You turn the job on your phone and approve a version.
- **Proof:** Browser test at phone size; opens a job and its cut list, and approves a version.
- **Size:** medium
- **Waits for:** 8.4
- **Lane:** Web
- **Files:** `packages/shopfloor`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 8.5 Prices for our websites

- **State:** to do
- **When done:** A customer sees a real price.
- **Proof:** Prices match the shop's; a test proves no cost reaches the browser.
- **Size:** medium
- **Waits for:** 8.4, 6.5
- **Lane:** Web
- **Files:** `packages/pricing`, the pilot repo
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026

#### 8.6 The bed site goes live

- **State:** to do
- **When done:** A customer orders a bed.
- **Proof:** A configured bed gives files and a price from the server.
- **Size:** medium
- **Waits for:** 8.5, Dave: yes to going live (decision E)
- **Lane:** Web
- **Files:** the pilot repo
- **Builds:** Release
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

#### 8.7 Whole room builder

- **State:** to do
- **When done:** A customer furnishes a room in one cart.
- **Proof:** Two pieces build, check and price in one cart.
- **Size:** large
- **Waits for:** 8.6
- **Lane:** Web
- **Files:** a new private repo
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Which pieces come after beds?

#### 8.8 Shop files in the browser edition

- **State:** to do
- **When done:** The light version gives you the same shop files.
- **Proof:** Browser test makes each file on the hosted edition, and they match the desktop's.
- **Size:** medium
- **Waits for:** 8.4
- **Lane:** Web
- **Files:** `packages/server`, `packages/app`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

### Milestone 9: Ready for other shops

**Goal:** Another shop buys Ivaldi, installs it and does a job without calling us.

**Exit gate:**

- [ ] A second real shop does a job on its own rules without our help
- [ ] One company can never see another's designs, by test

#### 9.1 Company accounts, roles and private designs

- **State:** to do
- **When done:** Your company's designs are yours alone, and each person has a role.
- **Proof:** The Security Auditor passes it; one company cannot see another's designs. We hold no passwords.
- **Size:** large
- **Waits for:** 8.4
- **Lane:** Web
- **Files:** `packages/server`
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026
- **Open question:** Can a shop keep everything in its own private GitHub repo, so we hold nothing?

#### 9.8 Use it with no account, sign in only if you want to

- **State:** to do
- **When done:** The desktop opens with a name you typed, no account and no internet. Signing in with Google or GitHub is a choice.
- **Proof:** A test does a full job with no account and no network. Signing in takes a name and an email and nothing else.
- **Size:** small
- **Waits for:** 8.4, 4.6
- **Lane:** Engine
- **Files:** `packages/desktop`, `packages/server`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's idea, 24 Dec 2026
- **Open question:** What does signing in add for a desktop user: sharing, the hosted view, or both?

#### 9.2 Full help

- **State:** to do
- **When done:** Every tool has a page and a picture, and you can tell us what is wrong.
- **Proof:** Every tool has a page that opens offline; the same pages go on the web with 8.4. Pictures come from the real program by a script, and a test fails when one is older than its screen. The Tester follows the guides with no other help.
- **Size:** medium
- **Waits for:** K3, 6.6
- **Lane:** Design
- **Files:** `docs/guide`, new `tools/help-pictures.mjs`
- **Builds:** Ivaldi Designer
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026

#### 9.3 Price, licence and trademark

- **State:** to do
- **When done:** Ivaldi has a price and a protected name.
- **Proof:** Dave's decisions are in `DECISIONS.md`.
- **Size:** medium
- **Waits for:** 6.6, Dave: decide each (decision F)
- **Lane:** Proof
- **Files:** `DECISIONS.md`
- **Builds:** Dave
- **Checks:** Lead
- **From:** Dave's roadmap, 23 Dec 2026

#### 9.4 Signed installer and updates

- **State:** to do
- **When done:** Windows shows our name, and updates arrive by themselves.
- **Proof:** Windows shows our name on install; an old version updates and keeps its designs.
- **Size:** medium
- **Waits for:** 4.6, Dave: a signing certificate costs money (decision F)
- **Lane:** Engine
- **Files:** `packages/desktop`
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026

#### 9.5 Buying it

- **State:** to do
- **When done:** You buy Ivaldi and get a working licence.
- **Proof:** A test purchase gives a working licence with no real charge. Payment happens on the payment company's own page; no card number reaches us.
- **Size:** medium
- **Waits for:** 9.3
- **Lane:** Web
- **Files:** a new private repo
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026

#### 9.6 Backup and restore

- **State:** to do
- **When done:** A deleted company comes back complete.
- **Proof:** A test company's designs come back complete from a backup.
- **Size:** medium
- **Waits for:** 8.4
- **Lane:** Web
- **Files:** `packages/server`
- **Builds:** Worker
- **Checks:** Security Auditor
- **From:** Dave's roadmap, 23 Dec 2026

#### 9.7 The first outside shop

- **State:** to do
- **When done:** Another shop finishes a real job in Ivaldi.
- **Proof:** That shop finishes a job with no help from us.
- **Size:** medium
- **Waits for:** 4.7, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, Dave: pick the shop
- **Lane:** Proof
- **Files:** `PROOF.md`
- **Builds:** Dave
- **Checks:** Lead
- **From:** Dave's roadmap, 23 Dec 2026

#### AI8 An AI on your own computer

- **State:** to do
- **When done:** Your AI works with no internet and nothing leaves the building.
- **Proof:** A local model joins through the same Connect screen, with the network off, and builds a template piece that matches the one made by command.
- **Size:** medium
- **Waits for:** AI5
- **Lane:** Commands
- **Files:** `packages/app/src/next/ai.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's idea, 24 Dec 2026
- **Open question:** Which models are good enough on an ordinary shop computer?

#### AI9 Rules that learn from corrections

- **State:** parked
- **When done:** Ivaldi notices you keep fixing the same thing and suggests a rule.
- **Proof:** Parked until the shop trial gives real corrections to learn from. A person approves before a rule counts; rules never change themselves. Our own trained model is part of this and is parked with it.
- **Size:** large
- **Waits for:** AI4, 4.7
- **Lane:** Commands
- **Files:** `packages/core/src/rules`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's idea, 24 Dec 2026

#### 9.10 Mac edition

- **State:** parked
- **When done:** You install Ivaldi on a Mac.
- **Proof:** Parked: added when we sell (Dave, 12 Dec 2026).
- **Size:** medium
- **Waits for:** 9.7
- **Lane:** Engine
- **Files:** `packages/desktop`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's roadmap, 23 Dec 2026

# Reference

Background for the tree above. Nothing here sets the order.

## What done means

- **House strengths:** furniture templates, live rule checks in plain words, and drawings, cut lists, laser files, STEP, GLB, renders and quotes straight from the model.
- **Ready for others:** accounts, private designs, help, and each shop's own rule set.

- **Everything Fusion does, at one price:** make, render, animate, manage, simulate, mesh, print, inspect, generative design, plastic, multi axis, metal printing, and scripts. No paid extras (Dave, 24 Dec 2026). The jobs are in `docs/fusion-parity.md`.

**Left out on purpose:** copying Autodesk's names, icons or artwork (its workflow and layout are followed), and the few jobs marked not needed in `docs/fusion-parity.md`, each with its reason. Electronics, Mac and our own trained AI model are parked, with the reason, in the tree (19.4, 9.10, AI9).

## The four products

### Desktop: the flagship

Installs on the computer, works offline, and is better than Fusion and SolidWorks for furniture and sheet metal. It follows Fusion's workflow and layout as closely as is useful, and is ours: sketch on a face, size it, extrude, edit from the timeline. The look, icons and names are ours.

- **Works today:** templates, plates, members, locks and sizes, the timeline, extrude, revolve and hole, house checks, drawings, laser files, STEP and renders, from the double-click launcher.
- **Finish line:** every job on `docs/fusion-parity.md` can be done, with a test, and on five real kinds of shop part Ivaldi takes no more clicks and no more minutes than Fusion to finished shop files (step 4.5).

### Browser: the light version

Opens in any browser with nothing to install. Heavy solid work goes to a server.

- **Works today:** https://ivaldi-cad.github.io/ivaldi-cad/ opens templates, plates, members and checks. Solids, shop files and approval renders are off there, because they need a server.
- **Finish line:** a person designs from a template, plates, members and bends, sees every check, and gets the same shop files as the desktop, on a computer, a tablet or a phone.

### Headless: the engine with no screen

Commands, the AI connector and an endpoint, so a person, an AI or a website sends instructions and gets a design back fast.

- **Works today:** 15 commands, and a connector over them, make, change, check, price and list template designs, and make their shop files. They cannot draw a plate, a member or a solid. A king picket bed takes about 0.3 seconds a command on Dave's desktop and 0.5 to 0.75 on our server, nearly all of it start-up: once loaded, the engine builds, checks and lists that bed in about 16 thousandths of a second on our server, which is what the endpoint will give.
- **Finish line:** anything the desktop can make can be made by command, connector or endpoint, with the same weight, cut list and files, inside a tested time limit.

### Websites: built on headless

First the bed configurator, then the whole room builder.

- **Works today:** no site yet. Both bed templates build, check, weigh and list by command. The picket bed makes its whole shop set; the platform bed has no shop drawings yet (5.3).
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

## Risks

| Risk | What we do |
| --- | --- |
| Browser tests time out on slow machines, so good work cannot land | Step 1.1 first. If it is not enough, delay the second map until the first design is drawn |
| Bend sizes come from published numbers, not our brake | Every bent part says not calibrated until step 3.3 |
| The solid modeller (OpenCascade) is slow in a browser and is not our own code | Heavy solids stay on the desktop and server; speed limits are tests; replacing it is weighed after the first beta |
| Public GitHub tests cannot see the private golden jobs | Step 4.3 runs them before any release |
| A synced folder hands us a half file, or two computers save the same design | L2 comes before anyone can choose a folder on screen, with a test for each case |
| Google allows Antigravity over the protocol, but users report suspended accounts, cause not stated | AI7 is one small run with the unmodified program, inside the terms. Stop at the first warning |
| The new screen drops something that works today | S4 works from a written list, and the old screen stays until S5 |
| Work drifts back to an old plan or the old screen | This page is the only order of work; old plans are in `docs/history/` and say so |
| A cutting machine hurts someone or starts a fire | The safety gate in milestone M: no bot moves a machine, no guess, a signed scrap test per driver |
| The Final is many times larger than the first beta, and could pull work off it | Nothing in the Final starts before the Beta is done, except what the tree says can. Each milestone ships on its own |
| A stress answer is trusted when it should not be, and someone is hurt | Milestone 12: published cases by test, limits always shown, never the word safe, no answer on an unknown |
| GPL code gets into the product we sell | The licence page names what may go inside. The third party list is checked in 4.3 and again before any sale |

## Decisions

A, B and D are settled (23 Dec 2026, `DECISIONS.md`). Only C, E, F, G, H and I wait for Dave, H not until the first beta is done and I not until the beta is.

| | Decision | Options | My pick | If you say nothing |
| --- | --- | --- | --- | --- |
| A | Push the start-up fix to the save and shop work and run GitHub's tests? | Yes, or hold | **Settled: yes** | Done, 24 Dec |
| B | Kyle's test bend | Bend before the first beta, or ship labelled not calibrated | **Settled: ship labelled not calibrated** | Kyle bends the card when the brake is free |
| C | The first beta sign-off | Sign one set per type, or name what is wrong | Sign after step 4.3 | Nothing is released |
| D | How we build hatches, locks and shelving, and which platform bed drawing to follow | Send a house example of each, or I draft each for a yes or no | **Settled: I draft each** | Dave says yes or no later; the work does not wait |
| E | Host, sign-in service, payment company, real rates and how long old requests are kept | Render (already used by our other projects), or another host | Render; I bring the cost first, when the pilot works end to end (P6) | Nobody is signed up with, nothing is hosted and no money is spent |
| I | Test machines, and any outside code or cost in the Final | The list from the research page (M0), smallest first | Comes with the list and prices, when the beta is done | Nothing is bought, and M1 waits |
| F | Price, trademark, signing certificate, first outside shop, and whether we sell before the whole Final is built | Decide now, or near launch. Sell once Make, renders and versions work, with the rest arriving at no extra charge; or wait for all of it | Near launch, and sell early: one price, later parts included | Waits for milestone 9 |
| G | Which new screen | One of three clickable pages (S1) | Comes with the pictures | Nothing of the new screen is built; the engine and headless steps go on |
| H | AI inside Ivaldi: which companies, and any paid key | Antigravity first, and the others as their companies answer (`docs/ai-company-terms.md`); or all wait; or none | Each person's own program and plan; we pay for none. OpenRouter (one sign-in, many models, paid by use) is weighed later, not built | The panel is not connected to anything; every AI still works from its own app (AI1) |
