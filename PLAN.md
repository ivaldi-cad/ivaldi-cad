# Ivaldi CAD: the roadmap

**This is the only file that sets the order of work.** Each step has its own small file in `docs/steps/`, so two people never edit the same one. `node tools/roadmap.mjs --out <folder>` builds the same tree as a page to open and close; the page is never committed. Old plans are in `docs/history/` and nobody works from them.

## Goal

A shop designs any furniture or sheet metal part in Ivaldi, checks it against its own rules, sends it to the floor, and in the end cuts it, with no other program. Better than Fusion and SolidWorks at that job, worked the way Fusion is worked, and just as good with an AI at the wheel as with a hand on the mouse.

## How to read this

- **Shape:** goal, then stage (Alpha, Beta, Final, For sale), then milestone, then step, then jobs. A job is about one small pull request. The **Steps** line of a milestone is their order; step 2.8b is `docs/steps/2.8b.md`.
- **Detail stops where guessing starts.** Alpha and the first beta are broken into jobs. The rest of the Beta stops at steps with proof. The Final stops at steps with proof and open questions; it is broken down when we get near.
- **States in a step file:** `done`, `in progress`, `to do`, `needs Dave`, `parked`, `aspirational`, `cut`. Aspirational is a goal kept in sight: no date, nobody builds it, it is left out of the counts and nothing may wait for it. The page works out the rest: a `to do` step is **in progress** when an open pull request names it, **ready** when everything it waits for is done, **needs Dave** when only his answer is missing, and **waiting** otherwise.
- **Sizes are rough:** small is one change, medium a few, large many. There are no dates, because they would be guesses.
- **A step keeps its number when it moves.** Numbers do not show the order; the lanes do.

## How to start a step

1. Take the first ready step in your lane (`node tools/roadmap.mjs --ready` lists them). Read its milestone too: the notes there are part of the step.
2. Work on your own branch from `main` in your own folder, `lead/<step>`. Touch only the files the step names. Need a line in a file another lane owns? Ask the lead, who passes it to that owner. A command also adds its one line to `packages/cli/src/index.ts`, `packages/cli/src/guide.ts` and `packages/mcp/src/tools.ts`; those lines go through the Commands lane.
3. Read `CLAUDE.md`. On our server the brief names the file that sets the right Node, and `npm ci` installs what the lockfile names. The website steps live in their own private repo, `SafetyDav3/bed-configurator`, with its rules in its README. There, the pull request goes in that repo with its own tests green, and a second small one here changes the step's file.
4. Read the errors others already fixed for your step (`docs/errors/`, or your step on the page): your tool must not have them. Then write the test that proves the step first, and one for each of those errors, with its number first in the title (`E07: ...`), and see them fail. Then the smallest change that passes it.
5. Push a draft pull request early, with the step in its title: `Weigh a solid (step 2.8b)`, or `(steps 2.8b, 2.8c)`. That is what shows the step as in progress. GitHub runs everything in 6 test jobs, and one check, `every test`, says whether all of it passed. On our server run only the test files you touched, with `heavy` in front of anything that opens a browser or builds the app (`heavy node --test <file>`). Never run `npm test` there.
6. In the same pull request, change your step's own file and no other: tick its jobs as they land, and at the end set **State** to `done` and add **Finished** with the day. Never edit this file; send the lead your choices for `DECISIONS.md`.
7. Found work that is missing? Finish your own step first. In the same pull request add one new file, `docs/steps/<number>.md`, copied from yours: **Parent** is the step it came from, **From** says `found while building <step>` and why, **Added** is the day. Take a number nobody has, such as your step's with a letter. It shows under its parent at once, marked not placed yet. The lead then gives it its place in this file, parks it, or takes it to Dave.
8. Done means the proof passes on the exact commit, `every test` is green in the merge line, and the bot named under **Checks** has looked once. Every error in `docs/errors/` that names your step has a passing test, or Dave has accepted the gap in its file. The lead merges.

## Rules for every step

- **Both ways.** Engine first, then on screen and by command and AI connector in the same step. A test makes the same part both ways with the same weight and cut list.
- **Quality sets the date.** No skipped test, no raised limit, no changed golden to get green.
- **Least customer data.** We hold only what a person chooses to give, each field with a written reason, easy to delete. Designs stay on the person's computer. No tracking, usage or crash reports unless they turn it on.
- **No credentials.** Ivaldi never asks for, sees or stores a password. Sign-in and payment happen on the page of the company that runs them. An AI login stays with that AI company's own program.
- **Works offline.** The desktop needs no internet and no account.
- **This repo is public.** No customer names, prices, private drawings, keys or personal paths.
- **Only Dave** spends money, signs up, agrees to terms, opens anything to the internet, contacts a customer, or deletes what a person made.
- **Inches only.** Plain words, no em or en dashes.
- **A bug comes once.** When Dave, a tester or a user finds a new one, its kind joins `docs/errors/` with a test before the fix lands. Pass and fail come from real test runs, never typed. A failing test waits in its own open pull request, with the number in the title, `Holes move when a plate grows (E07, step 2.19)`, and GitHub does not run it until its fix is on the branch (`[skip ci]` in the commit). Fixes are grouped by the file they touch; no test on `main` is ever marked to be let off.
- **The Beta list is closed** (Dave, 24 Dec 2026). A new idea goes to the Final or is parked for later. Something joins the Beta only if a must have (CAD, shop drawings, sheet metal) cannot work without it, or Dave says so. Bugs, and faults found in the shop trial, always count.
- **No Final building before the full beta is done (6.6).** Research that is finished can stay. A test fails if a Final step could start sooner.
- **Nothing is dropped quietly.** A cut or parked step keeps its file, marked, with the reason.

## Lanes

Up to four builders at once, one per lane, and only on ready work. Steps in a lane run in this order, one after another, because they share files. Two lanes that collide twice are joined. Dave said go to the new screen on 24 Dec 2026, so the Screen lane runs and takes the place of whichever lane has least ready.

| Lane | Order | Who |
| --- | --- | --- |
| Solids | 2.8a, 2.2, 2.8b, 2.8c, 2.8d, 2.36, 2.8, 5.3, 2.30, 2.9g, 2.9i, 2.9j, 2.9k, 2.9m, 2.9n, 2.13, 2.15, 2.4a, 2.9l, 3.1b, 3.1c, 3.1d, 3.1e, 3.1f, 2.44, 2.44a, 2.44b, 2.44d, 2.49, 2.8f, 2.51, 3.1a, 3.1g, 2.44c, 2.3a, 2.8g, 2.8h, 2.8i, 2.8j, 2.8k, 2.8l, 2.7a, 2.3, 2.4, 2.7, 3.1, 3.1h, 3.2, 4.10, 4.12, 4.11, 4.15 | a builder |
| Pilot | P2, P3, P4, P5, P6, P7, P8, P9, P10 | a builder |
| Commands | GP3a, 2.18, 2.19, 2.20, 2.22, 2.21, 2.23, 2.25, 2.28, 2.29, 2.32, GP3, 2.10, 2.38, 2.34, 2.35, 2.39, 2.40, 2.41, 2.37, 2.43, GP3b, GP3c, GP3d, GP3e, GP3f, GP3g, K1, 2.46, 2.46a, 2.46d, 2.46e, 2.46f, 2.46g, 2.46k, 2.46l, 2.47, 2.48, 2.44e, 2.44f, 2.16a, 2.16c, 2.16d, 2.16e, 2.16f, 2.16g, 2.44g, 2.44h, 2.44i, 2.44j, 2.44k, 2.8e, AI3, AI3a, AI3c, AI3d, AI3e, AI3f, AI3b, AI1, AI1a, 2.47a, 2.34a, 2.37a, 2.37b, 2.41a, 2.9h, 2.11, 2.12, 2.12a, 2.12b, 2.46b, 2.46c, 2.46h, 2.46i, 2.46j, 2.45, 2.48a | a builder |
| Engine | 2.14, 4.1, 4.17, 4.17a, 4.17b, 4.17c, 2.52, 2.53, 4.17d, 2.26, 2.27, 2.31, 2.33, 2.42, 10.2a, 2.9f, 4.6, L1, L1a, L2, L2a, L2b, L2c, L2d, 4.8 | a builder |
| Screen | S3, S12, S12a, S13, S14, 2.16, S4, K1a, 2.50, 2.37c, S13a, 2.16b, S15, K2, L3, 2.9b, 2.9c, 2.9d, 2.24, 2.9e, 2.9, 4.14, 4.9, 4.16, 4.13, AI4, S5, S6, S10, S7, S11, S12b | a builder, after S2 |
| Design | S1, P1, S2, 2.17, M0, K3 | Ivaldi Designer, light work beside the builders |
| Proof | GP1, GP2, GP5, GP4, 2.6, 3.3, 4.2, 4.5, 4.3, 4.4, 4.7 | Tester, Fusion Expert, Dave |

Only the lead edits `DECISIONS.md` and this file. `tools/test-weights.json` is add only.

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

**Steps:** 1.1, 1.2, 1.3

**Goal:** Every change is tested before it lands, so nothing that works today breaks.

**Exit gate:**

- [ ] All 12 GitHub test jobs are green on main twice in a row

### Milestone P: The bed pilot

**Steps:** P1, P2, P3, P4, P5, P6, 5.3, P7, P8, P9, P10

**Goal:** A customer sets up a bed on their phone and asks us to build it.

**Exit gate:**

- [ ] On a phone over Tailscale, a person sets up a bed, sees it in 3D and sends a request
- [ ] One minute later our side has the design file, cut list and shop files
- [ ] No cost, rate, margin, cut list or shop file can reach the browser, by test
- [ ] Every field we keep has a written reason, by test

**Notes:**

- The first product built on the headless engine, and the pilot website we test it with. It does not wait for the new screen, solids, sketching or the first beta. Every engine problem it finds becomes a step here: that is the point of it.
- The site lives in its own private repo, `SafetyDav3/bed-configurator`, with the plan for where our own websites go next. This tree holds only what the engine must do for them. No customer data in either repo.
- No price is shown until Dave gives real rates, and never a made-up one.
- It runs on our server only, seen over Tailscale. Test requests go nowhere outside it.
- No customer account and no password. A person can design, size and view a bed without giving us anything. Only a request asks for a name and one way to reach them; the rest is marked optional.
- No ad or tracking scripts.

### Milestone 2: Solid parts and the tools around them

**Steps:** 2.1, 2.5, 2.8a, 2.2, 2.14, 2.17, 2.18, 2.19, 2.26, 2.27, 2.31, 2.33, 2.42, 2.20, 2.22, 2.21, 2.23, 2.25, 2.28, 2.29, 2.32, 2.30, 2.8b, 2.8c, 2.8d, 2.36, 2.8, 2.13, 2.15, 2.10, 2.38, 2.39, 2.40, 2.41, 2.34, 2.35, 2.37, 2.43, 2.44, 2.44a, 2.44b, 2.44d, 2.44e, 2.44f, 2.46, 2.46a, 2.46d, 2.46e, 2.46f, 2.46g, 2.46k, 2.46l, 2.47, 2.48, 2.49, 2.44g, 2.44h, 2.44i, 2.44j, 2.44k, 2.8e, 2.8f, 2.8g, 2.8h, 2.8i, 2.8j, 2.8k, 2.8l, 2.51, 2.52, 2.53, 2.47a, 2.34a, 2.37a, 2.37b, 2.37c, 2.44c, 2.11, 2.12, 2.12a, 2.12b, 2.46b, 2.46c, 2.46h, 2.46i, 2.46j, 2.3a, 2.3, 2.4a, 2.9l, 2.4, 2.7a, 2.7, 2.24, 2.6, 2.45, 2.48a

**Goal:** Anything you model is a real part: it is counted, weighed, checked and sent to the shop.

**Exit gate:**

- [ ] A 4 x 4 plate and a 6 x 4 x 1 block read 2 parts and 7.35 lb, on screen and by command
- [ ] A solid that overlaps or floats is caught
- [ ] Every shop file carries the solid, or says in plain words that it cannot
- [ ] Every tool here gives the same part on screen, by command and by AI

### Milestone S: The new screen and drawing in 3D

**Steps:** S1, S2, S3, S12, S12a, S13, S14, 2.16, 2.16a, 2.16c, 2.16d, 2.16e, 2.16f, 2.16g, 2.16b, K1, S4, K1a, 2.41a, 2.50, S13a, S15, S12b, K2, 2.9a, 2.9f, 2.9g, 2.9i, 2.9j, 2.9k, 2.9m, 2.9n, 2.9h, 2.9b, 2.9c, 2.9d, 2.9e, 2.9, S5

**Goal:** A Fusion user sits down and already knows the way, and it looks better than anything they have used.

**Exit gate:**

- [x] Dave has clicked through the page, after it passed a critique beside Fusion, and said go
- [ ] Every tool that works today works in the new screen, by mouse and by keyboard
- [ ] A person sketches on a face in the 3D view, types a size and extrudes by dragging
- [ ] The old screen's code is gone

**Notes:**

- All new work in the current screen is on hold (Dave, 24 Dec 2026). Other steps make only the smallest change they need there.
- Dave picked the look on 24 Dec 2026: fixed tools along the top, parts tree left, timeline along the bottom, floating panels over a full screen part, a small toolbar beside what you picked. Ivaldi ships with both light and dark: a person can switch, and it can follow the computer's setting. The whole job is its own view (S6 to S9).
- Nothing of the new screen is built before Dave tries the page and says go (S2).
- Every panel closes, moves and comes back where it was. The top bar folds. Everything works at 1366 x 768, a small laptop, and passes contrast in light and in dark.
- The brand stays: mark, colours and type. The look, icons, names and words are ours; no Autodesk artwork is copied.
- The page plan for sketching in 3D is `docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md`. Part numbers below are its parts.

### Milestone AI: Any AI builds, your shop's rules decide

**Steps:** AI2, AI1, AI1a, AI3, AI3a, AI3c, AI3d, AI3e, AI3f, AI3b, AI4

**Goal:** You tell your own AI what you want, and your shop's rules say whether it is good.

**Exit gate:**

- [ ] The same written instructions give the same part, weight and cut list through each kind of AI app we can test
- [ ] A rule changed in the window changes what passes
- [ ] Only a person can approve a rule, by test

**Notes:**

- AIs build and advise. The house checks alone decide pass or fail. No AI may change a rule or a check to get a pass.
- The connector we have stays working and gains each new engine tool in the same step, so our own AIs can build and test now (Dave, 24 Dec 2026).
- It is just as good for someone who never uses AI.

### Milestone L: The design library

**Steps:** L1, L1a, L2, L2a, L2b, L2c, L2d, L3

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

### Milestone 3: Sheet metal on screen

**Steps:** 3.1b, 3.1c, 3.1d, 3.1e, 3.1f, 3.1a, 3.1g, 3.1, 3.1h, 3.2, 3.3

**Goal:** You bend a tray on screen and get the flat file for the laser.

**Exit gate:**

- [ ] A tray drawn on screen gives a flat file
- [ ] Its folded size is right after a real bend, or it says not calibrated

## Stage: Beta

**Goal:** Every tool a furniture or sheet metal shop needs, solid enough to trust with real work.

**Must have:** CAD: 1.1, 1.2, 2.1, 2.2, 2.14, 2.8a, 2.8b, 2.8, 2.13, 2.15, 2.3a, 2.3, 2.4a, 2.4, 2.7a, 2.7, S1, S2, S3, 2.16, S4, S5, 2.9a, 2.9f, 2.9g, 2.9h, 2.9b, 2.9c, 2.9d, 2.9e, 2.9, 4.14, 4.9, 4.16, 4.10, 4.12, 5.10, 6.1, 6.2, 6.4, 11.3

**Must have:** Shop drawings: 2.8c, 2.8d, 5.3, 4.8, 4.13, 4.15, S7, 6.7, 6.8, 10.2a, 10.2b, 10.2c, 10.2d, 10.2

**Must have:** Sheet metal: 3.1b, 3.1c, 3.1a, 3.1, 3.2, 3.3, 4.11, 6.3

**Exit gate:**

- [ ] Every kind of error in `docs/errors/` that a tool here could have has a passing test, or Dave has accepted the gap
- [ ] The release bar is met for the first beta, and again for the full one
- [ ] Every Beta job in `docs/fusion-parity.md` is on screen with a test
- [ ] A quote can be made in the program with no cost shown in a browser
- [ ] An AI connected inside Ivaldi builds, and a second one from another company checks it
- [ ] On five real kinds of shop part, Ivaldi takes no more clicks and no more minutes than Fusion

### Milestone 4: First beta, used in our own shop (First beta)

**Steps:** 4.1, 4.17, 4.17a, 4.17b, 4.17c, 4.17d, 4.8, 4.6, 4.14, 4.9, 4.16, 4.13, 4.10, 4.12, 4.11, 4.15, K3, 4.2, 4.5, 4.3, 4.4, 4.7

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

- Steps 4.9 to 4.16 were taken forward out of milestone 6, or are new, after the Fusion Expert's review (24 Dec 2026): without them our own shop would still open Fusion every day.
- This list is the release bar (Dave, 24 Dec 2026). Quality sets the date: a later date is fine, skipped checks are not. Until Dave says otherwise it has three users: Dave, our own product websites and Gerarden Fabrication. Nobody else gets a version.
- This is what older pages call version 1. When everything here is done except Dave's sign-off, that exact version is tagged and left alone for him, and later milestones start from it.

### Milestone 5: What the first beta left for later

**Steps:** S6, S10, S7, S11, 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, L4

**Goal:** The furniture types and shop details we still do in Fusion move over.

**Exit gate:**

- [ ] Hatches, locks, shelving and the conference table each have a set Dave said yes to
- [ ] A made-up second shop passes and fails by its own rules
- [ ] Three old Fusion jobs match their cut lists
- [ ] One size changed in the whole job view changes the model, rules, cut list, drawings and laser files

### Milestone AI+: Your AI inside Ivaldi

**Steps:** AI7, AI5, AI6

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

### Milestone 6: The full toolset

**Steps:** 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 6.8, 11.3, 10.2a, 10.2b, 10.2c, 10.2d, 10.2, 6.6

**Goal:** Every sketch, solid, bend and moving part a shop needs is there, and so is the quote.

**Exit gate:**

- [ ] Every Beta job in `docs/fusion-parity.md` is on screen with a test
- [ ] A person adds a view, a size and a weld mark to a drawing, and they stay when the model changes
- [ ] A quote matches the shop's own, and no cost reaches a browser
- [ ] A piece comes apart on screen and on the drawing by `docs/explode-rules.md`, and Dave has watched it and said yes
- [ ] The release bar is met again, by the full beta

### Milestone GP: Go private

**Steps:** GP1, GP2, GP3a, GP3, GP3b, GP3c, GP3d, GP3e, GP3f, GP3g, GP4, GP5, GP6, GP7

**Goal:** The heavy testing is done while test machines are free, then the code becomes private, on Dave's word.

**Exit gate:**

- [ ] Every step marked test heavy, up to the full beta, is done
- [ ] Dave said go
- [ ] A signed out visitor sees nothing, tests run, a change merges by the same rules, and the bots still work

**Notes:**

- It sits after the full beta (6.6), because by then the code is ours and not for sale yet, and nobody else needs to read it. It also comes before a customer orders on our own site (8.6). GP1 to GP6 are done as soon as they are ready; only the switch waits.
- Nobody changes the visibility before Dave says go. A private repo does not take back copies people already made, and forks stay public.
- **Test heavy** marks a step to do while this repo is public. It is pulled forward where what it waits for allows, but solids and the bed pilot keep their place. Real tests only: no run just to use free time.
- Cost if we were private today, measured 24 Dec 2026: the last 14 good runs billed 54 to 65 minutes each, about 35 cents a run at GitHub's Linux rate, and there were 136 runs in 7 days. That is roughly $150 to $200 a month, after $12 free. GP3 is there to cut it.
- Our own machine is not connected while the repo is public: a stranger's pull request could run code on it.

## Stage: Final

**Goal:** From a design to a finished part, in our own shop and on our own websites, with no other program.

**Exit gate:**

- [ ] Every kind of error in `docs/errors/` that a tool here could have has a passing test, or Dave has accepted the gap
- [ ] A person cuts a part on each supported kind of machine from Ivaldi alone
- [ ] Every Final job in `docs/fusion-parity.md`, the aspirational ones aside, can be done in Ivaldi, with a test, at one price and with no paid extra
- [ ] Our bed site quotes and builds a real order with no cost shown in a browser

**Notes:**

- For our own use: Dave, the product websites and Gerarden Fabrication. Selling is the stage after this one.
- Dave, 24 Dec 2026: "I want this all included." Everything Fusion does, and everything it sells as an extension, at one price. The jobs and where each one lands are in `docs/fusion-parity.md`.
- The goal is every job, not every button. Where one good tool does the work of several, we build one.
- The order below is the lead's: Dave's list, with scripts and add-ins moved up, because they are small, use the commands we already have, and let a shop fill a gap before we do.
- Milestones 8 and 9 do not wait for the ones above them in the Final, only for the full beta (6.6) and what their own steps name.
- **Outside code:** facts and licences are in `docs/research/final-open-source-2026-12-24.md`. GPL and AGPL code never goes inside Ivaldi. "Beside us" means a separate program the person installs, that we hand a file to. Nothing is added without Dave's yes (decision I).
- **Cloud:** everything here runs on the person's own computer unless its step says otherwise.

### Milestone M: Make: from a design to a cut part

**Steps:** M0, M1, M2, M2b, M3, M4, M5, M6, M8, M12, M9, M10, M11, M7, S9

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

### Milestone 7: Curved work

**Steps:** 7.1, 7.3, 7.4, 7.5, 7.6

**Goal:** You model any curved shape, and it can still be built.

**Exit gate:**

- [ ] A curved part goes to STEP and opens in another program
- [ ] A sculpted shape becomes a solid that is counted, weighed and checked

### Milestone 10: Render and animation

**Steps:** 7.2, 10.1, 10.3, 10.4

**Goal:** You make the pictures and the assembly video a customer or a builder needs, with nothing else installed.

**Exit gate:**

- [ ] Dave picks our photo over the one we make today, with Blender gone
- [ ] A person builds a piece from our exploded drawing or video alone

**Notes:**

- **Builds on:** Cycles, the renderer inside Blender (Apache 2.0, so it can go inside), and MaterialX for looks (Apache 2.0). Video: the encoder in our own window if it is good enough; FFmpeg only as a separate library in its LGPL form.
- **Where it runs:** all on the person's computer. Only 10.4 sends a picture out, to the AI the person connected, and only when they press the button.

### Milestone 11: Manage

**Steps:** 11.1, 11.2, 11.4, 11.5, 11.6

**Goal:** Everyone in the shop works from the right version, and a change is agreed before it is built.

**Exit gate:**

- [ ] A part cannot reach the floor from a version nobody released
- [ ] Two people cannot approve different versions of one change

**Notes:**

- The simple half is in the Beta: part numbers, what to buy, and versions (6.7).
- **Builds on:** our own journal and drawings. No outside code needed.
- **Where it runs:** a shared or synced folder is enough for one shop (5.9). The phone and web views need the hosted service (8.4).

### Milestone 12: Simulation

**Steps:** 9.9, S8, 12.1, 12.2, 12.3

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

### Milestone 13: Mesh and 3D printing

**Steps:** 13.1, 13.2, 13.3, 13.4

**Goal:** You bring in a scan, fix it, make it a real part, or print it.

**Exit gate:**

- [ ] A broken scan becomes a closed part with a known volume
- [ ] A part prints right the first time on a printer we name

**Notes:**

- **Builds on:** Manifold (Apache 2.0) for clean cuts and joins, lib3mf (BSD) for print files, QuadriFlow (BSD) and Geogram (BSD) for reshaping, OpenVDB (Apache 2.0) for lattices. MeshLab, and parts of CGAL and libigl, are GPL: not used.
- **Slicing:** PrusaSlicer, OrcaSlicer and Cura are AGPL. They stay beside us: we hand them a 3MF file. For our own, Kiri:Moto (MIT) slices plastic.
- **Where it runs:** all on the person's computer.

### Milestone 14: Inspection and probing

**Steps:** 14.1, 14.2, 14.3, 14.4

**Goal:** You prove the part matches the drawing, by hand or on the machine.

**Exit gate:**

- [ ] A person measures a part from our sheet, and a bad one is caught
- [ ] A probe never moves by a bot, and a missed touch stops the job

**Notes:**

- The safety gate in milestone M covers probing: a probe moves a real machine.
- **Builds on:** our own work, small_gicp (MIT) to line a measured part up with its model, and the open QIF format for results (Boost licence).
- **Where it runs:** all on the person's computer.

### Milestone 19: Scripts and add-ins

**Steps:** 19.1, 19.2, 19.3

**Goal:** Anyone can teach Ivaldi a new trick, and share it.

**Exit gate:**

- [ ] A person who did not build Ivaldi writes an add-in from our guide alone
- [ ] A bad add-in cannot read your files or reach the internet unless you said it may

**Notes:**

- Moved up from the end of Dave's list: the commands are most of it already.
- **Builds on:** our own commands and AI connector, and QuickJS (MIT) to run a script shut in a box.
- **Where it runs:** all on the person's computer. A place to share add-ins needs the hosted service (8.4).

### Milestone 15: Generative design

**Steps:** 15.1, 15.2, 15.3

**Goal:** You say what a part must carry, and pick from shapes your own machines can make.

**Exit gate:**

- [ ] Every shape offered passes the same checks as one drawn by hand
- [ ] Every shape offered can be made on a machine in the shop's own list

**Notes:**

- It stands on Simulation: a shape is only as good as the test behind it, and the same warnings show.
- **Builds on:** MFEM (BSD), with ideas from pyMOTO and TopOpt.jl (both MIT).
- **Where it runs:** on the person's computer, slowly. Many shapes at once is the one job here that a server would make much better: Dave decides, with the cost first (decision E).

### Milestone 16: Plastic parts

**Steps:** 16.1, 16.2

**Goal:** You design a plastic part that snaps shut and comes out of its mould.

**Exit gate:**

- [ ] A printed snap lid opens and closes fifty times

**Notes:**

- **Builds on:** our own solids. **Where it runs:** on the person's computer.

### Milestone 17: Multi axis milling

**Steps:** 17.1, 17.2, 17.3

**Goal:** You mill every side of a part in one clamping.

**Exit gate:**

- [ ] A part milled on four and on five axes measures right, signed by a person

**Notes:**

- The safety gate in milestone M applies, and more: here the machine can hit itself.
- **Builds on:** our own work on M9. No free engine for this was found that we may ship.
- **Where it runs:** on the person's computer.

### Milestone 18: Metal printing

**Steps:** 18.1, 18.2, 18.3

**Goal:** You prepare a metal print that comes out the size you drew.

**Exit gate:**

- [ ] A metal part printed by a service from our file measures right

**Notes:**

- **Builds on:** PySLM (LGPL, kept separate) for paths, MFEM (BSD) for warping. Most makers keep their file format closed.
- **Where it runs:** on the person's computer; warping may need a server, and that waits for Dave.

### Milestone 8: Every screen and our websites

**Steps:** 8.1, 8.4, 8.2, 8.3, 8.5, 8.6, 8.7, 8.8

**Goal:** Your job is on the tablet in the shop, the phone in your pocket and the page your customer sees.

**Exit gate:**

- [ ] The bed site quotes and builds a real order on the server with no cost shown in a browser
- [ ] The shop reads a job on a tablet with no signal
- [ ] The browser edition makes the same shop files as the desktop

**Notes:**

- These wait for Dave's yes on hosting and cost (decision E), not for Make. They start after the full beta (6.6), like the rest of the Final.

### Milestone 9: Help, updates and backup

**Steps:** 9.8, 9.2, 9.4, 9.6, 9.11, 9.12, AI8, AI9

**Goal:** Our own shop and websites run on Ivaldi without calling anyone.

**Exit gate:**

- [ ] A person in our shop finds the answer in the help, with no internet
- [ ] An old version updates by itself and keeps its designs, and going back takes one step
- [ ] Our own site's designs come back complete from a backup

### Milestone 20: Electronics (aspirational)

**Steps:** 19.4

**Goal:** You design the circuit board and the box around it in one program.

**Exit gate:**

- [ ] None yet. It is written when Dave asks for it, and it never holds up the Final or any other step

**Notes:**

- Look first at KiCad: a full, free board program whose file formats are published. Its program is GPL, so none of its code goes inside Ivaldi; reading and writing its files with our own code, or running it beside us, is the way in. Its part libraries are CC BY-SA 4.0, so anything made from them is shared on the same terms (kicad.org, read 24 Dec 2026).
- Also worth a look, both MIT: tscircuit (boards from code) and tracespace (shows board files; on hold by its maker). Not checked yet: the terms for the Gerber format board makers use, and any circuit simulator.

## Stage: For sale

**Goal:** Ivaldi blows everything else out of the water, and other shops can buy it.

**Exit gate:**

- [ ] Every line of the Beta and Final gates is true of the exact version we would sell
- [ ] Every kind of error in `docs/errors/` passes its test, with no gap let off
- [ ] Side by side with Fusion on ten real jobs from our shop, wood, steel and sheet metal: Ivaldi is quicker on every one, from a blank screen to files the shop can cut, and every cut list matches
- [ ] A furniture shop and a sheet metal shop would miss nothing Fusion does: every job in `docs/fusion-parity.md` is done, or marked not needed with a reason Dave agreed to
- [ ] Everyone in our shop who has used both for a month says they would not go back to Fusion
- [ ] Every line above links to a recorded test: who, when, which version, the times and the files. No record means no
- [ ] Dave says yes

**Notes:**

- Dave, 24 Dec 2026: "I don't want to release until it blows everything else out of the water. For sale. I want to use it for my purposes, the website builder purposes, and for Gerarden Fabrication, but that's for now."
- The list above is the lead's draft of what "blows everything else out of the water" means, yes or no on each line. Dave corrects it whenever he likes. It holds up nothing before this stage.
- Until he says otherwise nothing is offered to another shop: no outside beta, no price page, no waiting list. The public page and the test installers stay as they are (Dave, 24 Dec 2026).
- Nothing here is built, bought or asked of anyone before the test (21.1) is a yes and Dave says it is time (decision F).

### Milestone 21: Selling Ivaldi

**Steps:** 21.1, 9.3, 21.2, 9.1, 9.5, 9.7, 9.10

**Goal:** Another shop buys Ivaldi, installs it and does a job without calling us.

**Exit gate:**

- [ ] The yes or no test is a yes on every line
- [ ] One company can never see another's designs, by test
- [ ] A second real shop does a job on its own rules without our help

# Reference

Background for the tree above. Nothing here sets the order.

## What done means

- **House strengths:** furniture templates, live rule checks in plain words, and drawings, cut lists, laser files, STEP, GLB, renders and quotes straight from the model.
- **Ready for our own use:** help, updates, backup, work with no account, and what our websites need. Accounts for other companies, a price and buying it come after, in For sale.

- **Everything Fusion does, at one price:** make, render, animate, manage, simulate, mesh, print, inspect, generative design, plastic, multi axis, metal printing, and scripts. No paid extras (Dave, 24 Dec 2026). The jobs are in `docs/fusion-parity.md`.

**Left out on purpose:** copying Autodesk's names, icons or artwork (its workflow and layout are followed), and the few jobs marked not needed in `docs/fusion-parity.md`, each with its reason. Mac and our own trained AI model are parked, with the reason, in the tree (9.10, AI9). Electronics is in, but aspirational (19.4).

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

First one product, then several pieces in one room.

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

A, B and D are settled (23 Dec 2026, `DECISIONS.md`). F and G are settled too (24 Dec). Only C, E, H, I and J wait for Dave, H not until the first beta is done, and I and J not until the beta is.

| | Decision | Options | My pick | If you say nothing |
| --- | --- | --- | --- | --- |
| A | Push the start-up fix to the save and shop work and run GitHub's tests? | Yes, or hold | **Settled: yes** | Done, 24 Dec |
| B | Kyle's test bend | Bend before the first beta, or ship labelled not calibrated | **Settled: ship labelled not calibrated** | Kyle bends the card when the brake is free |
| C | The first beta sign-off | Sign one set per type, or name what is wrong | Sign after step 4.3 | Nothing is released |
| D | How we build hatches, locks and shelving, and which platform bed drawing to follow | Send a house example of each, or I draft each for a yes or no | **Settled: I draft each** | Dave says yes or no later; the work does not wait |
| E | Host, sign-in service, payment company and real rates | Named when Dave brings it up, or when the full beta is done | **Half settled, 24 Dec: the bed page stays private on our own server, and an old request goes after 12 months (P10)** | Nobody is signed up with, nothing is hosted outside and no money is spent |
| I | Test machines, and any outside code or cost in the Final | The list from the research page (M0), smallest first | Comes with the list and prices, when the beta is done | Nothing is bought, and M1 waits |
| F | When Ivaldi goes on sale | Sell early with the rest arriving free, or wait | **Settled: not until it blows everything else out of the water** | It is for Dave, our websites and Gerarden only. Price, trademark, signing certificate and the first outside shop wait in the For sale stage for the test (21.1) and his word |
| G | The new screen | Say go, or say what to change (S1, S2) | **Settled: go, build it this way** | Built beside the old screen (S3), which stays until every tool has moved (S4) |
| H | AI inside Ivaldi: which companies, and any paid key | Antigravity first, and the others as their companies answer (`docs/ai-company-terms.md`); or all wait; or none | Each person's own program and plan; we pay for none. OpenRouter (one sign-in, many models, paid by use) is weighed later, not built | The panel is not connected to anything; every AI still works from its own app (AI1) |
| J | Turn the repo private | Say go, or leave it public for now | Go when the full beta is done: the code is ours and not for sale yet. The Team plan ($4 a month a person) comes to you as its own yes that day | It stays public, and nobody changes it |
