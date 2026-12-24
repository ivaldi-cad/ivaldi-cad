> **History, not a plan. Do not work from this page.** `PLAN.md` is the only file that sets the order of work (Dave, 24 Dec 2026). The screen described here (look A, Workshop, the ribbon) is replaced and is not the target.

# V1 plan: the path from 15 Dec 2026

15 Dec 2026, Claude's plan for Dave, who said "okay you are good to go". Visual version: https://claude.ai/artifact/Ra6GVNK9TkMA4iVingyQw2. This page is the text the lanes work from. `docs/V1.md` says what v1 is; this says how and when. Estimates are Claude's, not measured. Rules: `docs/HOW-WE-WORK.md`.

## Dates (Dave signs v1)

| Case | Release candidate | v1 signed | Depends on |
| --- | --- | --- | --- |
| Best | Thu 24 Dec | Mon 28 Dec | 2 items per lane per day, nothing goes red, Kyle and Dave on time |
| Likely | Thu 31 Dec | Mon 4 Jan | about 1.3 items per lane per day, one red-main day, Kyle reports 23 Dec |
| Worst | Fri 8 Jan | Tue 12 Jan | 1 item per lane per day, 3 lanes (usage cap), Kyle a week late, Dave's open items cut |

Lane limit: `docs/HOW-WE-WORK.md` rule 6 says at most three lanes. Dave said up to six lanes are fine if they are on separate files ("get more helpers", 14 Dec, relayed by the coordinator), so this plan uses five, each on its own files. Recorded here as the exception. With three lanes the dates move by about 4 to 5 days (the worst case).

Three assumptions: (1) main stays green, at most one red-main day, and CI falls from about 10.5 min to 5 to 6 min; (2) Dave and Kyle answer on the dates below, and silence means the default; (3) usage holds 5 lanes for 16 to 21 Dec (not measured; check after 16 Dec; if only 3 lanes, add 4 to 5 days).

## Decision (Dave, 15 Dec 2026, card tap)

Hatches (E8 to E10), locks (E11 to E13), shelving (E14 to E16) and the platform bed drawing set (E17 to E18; worklist A3, A4, A9) are cut to v1.1 if Dave's answers are not in by Thu 17 Dec. If they are cut, lane E pauses after E7 on 18 Dec and wakes only for E19, the final golden run (23 to 24 Dec). While E is paused, any PR in any lane that lowers a count in a pinned file must lower the pin in `tests/rules-hardcoded.counts.json` in the same commit (the test requires it); rising counts need no pin edit. E only resolves conflicts on that file.

## Critical path

A1 split `main.tsx` (15 to 16 Dec) then C1 extrude on screen (16 Dec) then C2 to C9 solid features and timeline (17 to 20 Dec) then gate 2, weight matches Fusion (21 Dec) then A15 and A16 screen pass (22 Dec) then A17, A18 and E19 release run (23 to 24 Dec). Almost no float: Kyle's test bend (card out 18 Dec, bend 21 Dec, numbers 22 Dec, gate 3 on 23 Dec) and, if not cut, E8 to E18. `main.tsx` is 1,085 lines and every app lane would edit it, so A1 goes first and the app lanes start after it merges.

## Gates

| Gate | Done when | Day |
| --- | --- | --- |
| G1 | sketch, size, extrude and edit a plate from the timeline | Sun 20 Dec |
| G2 | a part from scratch weighs the same as in Fusion (3 parts) | Mon 21 Dec |
| G3 | Kyle bends a part from an Ivaldi flat; numbers typed in. If Kyle does not report by Wed 23 Dec, G3 is waived for the release candidate, v1 ships on published numbers labelled not calibrated, and Dave decides at sign-off whether that is enough | Wed 23 Dec |
| G4 | every golden green, zero skips, security scan clean, Dave signs | 24 Dec, then 26 to 28 Dec |

## Lanes, items and the files each owns

One item is one PR, about half a day. Shared files have one owner: the tool registry (A, one line per tool), `tests/rules-hardcoded.counts.json` (E), `WORKLIST.md` and `STATUS.md` (the coordinator; lanes write `docs/lanes/<lane>.md`).

**A Shell and ship** (`packages/app/src/main.tsx` and panels, `style.css`, icons, menu, search, params, `.github/`, `packages/desktop/`): A1 split main.tsx into panel files with one tool registry line per tool. A2 split style.css per panel and add the lane status files. A3 split the two slowest test files and weigh the shards (the case goods split is merged, #67). A4 crash and autosave test. A5 every old design file still opens. A6 top bar and workspace tabs. A7 icon tool strip. A8 settings panel and save footer. A9 light and dark pass. A10 keyboard reaches every command. A11 small screen, 683 wide. A12 to A14 Windows .exe (launcher, offline, CI build job). A15 screen pass over new screens. A16 before and after screenshots. A17 one review page of every shop set for Dave. A18 release gate run.

**B Sketch, then sheet metal screen** (in `packages/app/src/`: `sketcher.tsx`, `sketch.tsx`, `sizes.tsx`, new `bendtable.tsx` and `sheetmetal.tsx`, `viewer.ts`, `shop.tsx`): B1 Line and Rectangle on screen (the merger thread is building this now). B2 Circle. B3 Arc. B4 Slot. B5 type sizes while drawing. B6 loose points and fighting locks on the drawing. B7 every tool on a picked face. B8 bend table editor. B9 flange and bend steps. B10 flat pattern beside the folded part. B11 sheet metal in the Shop panel.

**C Solids on screen** (new `packages/app/src/solids/*.tsx`, `packages/server/src/timeline.ts`, `packages/core/src/steps.ts`): C1 extrude (new part, join, cut). C2 revolve. C3 hole. C4 fillet and chamfer, edges picked by meaning. C5 combine. C6 pattern and mirror. C7 shell. C8 timeline says why a step broke, editing an early sketch rebuilds later steps. C9 weight against Fusion on 3 parts. C10 build time under the speed limit. C11 solids to a worker, only if C10 fails.

**D Sheet metal engine** (in `packages/core/src/`: `bend.ts`, `bends.json`, new `sheet.ts` and `flat.ts`, `cutlist.ts`; in `packages/shop/src/`: `dxf.ts`, `laser.ts`, `lists.ts`): D1 flange. D2 relief and corner treatment. D3 flat pattern. D4 Gerarden sheet metal accepted on the published table, with a "not yet calibrated" note. D5 bend lines, angle, up or down on the laser DXF. D6 test card for Kyle (printable PDF and flat DXF). D7 sheet metal on the cut list and weight. D8 flats match 3 hand-worked parts. D9 folded and flat STEP. D10 calibrate from Kyle's measured flats.

**E Shop and rules** (`packages/core/src/rules/`, `packages/core/src/templates/`, `packages/drawings/src/`, goldens read only): E1 to E4 RS3 leftovers (drawer-row slack, keyhole, leg-table, slide-length). E5 golden sweep against Fusion. E6 house check that a plate must be fully sized. E7 fix the first golden miss. E8 to E10 hatches, E11 to E13 locks, E14 to E16 shelving, E17 to E18 platform bed set (all four cut to v1.1 by default). E19 final golden run, zero skips.

## Dated asks

| By | Who | Ask | If no answer |
| --- | --- | --- | --- |
| Tue 15 Dec | Dave | Pick the .exe approach (single Node launcher, no new software; or Electron). Push the baseline tag. | Node launcher |
| Tue 15 Dec | Kyle | Hold the brake Mon 21 Dec for one test bend per material and thickness. | gate 3 moves |
| Thu 17 Dec | Dave | Hatches, locks, shelving construction; platform bed house drawing. | cut to v1.1 (decided) |
| Fri 18 Dec | Kyle | Conference table border, bolt sizes, archway spacers (A2). | conference table out of v1 with Dave's dated OK |
| Wed 23 Dec | Kyle | Type the measured flat lengths from the test bends (a report on 22 Dec is welcome; the waiver deadline is end of Wed 23 Dec). | G3 waived for the release candidate; v1 ships on published numbers, labelled not calibrated, and Dave decides at sign-off |
| Wed 23 Dec | Dave | Open the review page; sign one set per type. | sign-off waits |
| 26 to 28 Dec | Dave | Release sign-off. | v1 waits, nothing deploys |

## Cut from v1 (after v1, in this order)

the command and connector tool and richer selectors (worklist E5, not lane item E5) (Claude's call, recorded in `docs/V1.md` section 1a), sweep and loft on screen, sketch polygon and fillet on screen, timeline reorder, design file diff, hem, jog and nesting (F5), named hole sizes (needs Kyle), second shop rule set (RS4), old-job importer (A8), quoting (A10), own renderer (A12), open-source sweep (A13), lint and size gates (A14, a known quality risk, first job after v1), tablet, phone, web service, bed site, whole-room builder, accounts, pricing, surfaces, CAM, stress, Mac. The screen redesign (H0) keeps six items: top bar, tool strip, settings panel, dark mode, keys, small screen.

## Merge math

CI is about 10.5 min now. One merge slot (merge latest main, wait for fresh green) is about 13 min, so one merger can do about 4 an hour, about 50 a day. The plan needs about 69 PRs in 10 days: 7 a day on average, 10 at peak. The merger is not the limit; red main and re-runs are. Five lanes mean about 2 runs per PR, around 20 runs a day. After the shard rebalancing and test splits, the target is 5 to 6 min.

## Models and usage

Sonnet builds every item. Haiku reads code and runs test files. Opus once, to review the flat-pattern maths (D3). Lane-days: A 9, B 6, C 7, D 6, E 9. If usage runs hot, shed lanes in this order: E, D after 19 Dec, B after 20 Dec, A polish items. A1 and lane C are the critical path and never pause.

## Lane briefs

Rule 9 of `docs/HOW-WE-WORK.md`: no brief, no lane. The briefs are sent to the coordinator when the lanes start; each has a title, goal, non-goals, owned files, first three items, done check and test command. Test command for every lane: `node --test <the test file for each file you changed>` (if none exists, write it first; a run that matches no test file does not count) plus `node --test tests/rules-hardcoded.test.mjs`, then the full `npm test` once before the PR is ready.

## Not checked

The Node launcher for the .exe on the shop PC, free Actions minutes on a public repo, CI time after the shard rebalancing, and usage per lane.
