# Status: Ivaldi CAD

> The product is **Ivaldi CAD** (Dave, 8 Dec 2026), after the Sons of Ivaldi, the Norse smiths who made the gods' finest tools. It was Gerarden CAD until then; the code name `gerarden-cad` (folders, packages, repo) stays for now.

## At a glance (14 Dec 2026, after the reset)

**One plan.** The map: https://claude.ai/artifact/Nxcb7EAoZpuVY22vemdhpc (Dave, 14 Dec 2026: "get a clear step by step map"). Eight stages, each closed by a gate; work only inside the current stage. The rows under each stage are in `docs/WORKLIST.md`.

| Stage | Work list items | Gate | Waiting on |
| --- | --- | --- | --- |
| 0 Reset | this page, one coordinator, tests green on main | main green (yes, be31bf8); restore point tagged (not yet: the cloud cannot push tags) | Dave: push the tag |
| 1 Finish the half-built (now) | RS3 (step 1: CASTER_PLATE_T in review), D3 to D6 on screen (D6 check rows merged, PR 48), A1 | sketch, size, extrude and edit a plate from the timeline | nothing |
| 2 Solids on screen | E1 to E3 in the app, E4, I3 | a part from scratch weighs the same as in Fusion | nothing |
| 3 Sheet metal | F1 to F5 | Kyle bends a part from an Ivaldi flat | nothing (Dave, 14 Dec: Kyle has no bend table; F1 starts from published K-factors, editable) |
| 4 v1 | H0, H3, A3, A4, A9 | Fusion and Ivaldi files match per type; Dave signs off | Dave: hatches, locks, shelving |
| 5 Headless and the bed site | H5, H4, A10 | bed site live, quotes match the shop | Dave: host, sign-in, rates |
| 6 Whole-room builder | H6 | two pieces build, check and price in one cart | stage 5 |
| 7 Flagship | G1, H1, H2, RS4, I1 to I5, CAM | a second shop runs on its own rule set | stage 4 |

**Parked until v1 ships:** A12, A13, A14, A15 and anything not in the current stage. A new idea goes on the work list under its stage; it starts now only when Dave says "now".

**One repo, one queue, one coordinator.**
- Work happens here, in `SafetyDav3/ivaldi-cad` (public). Shop data lives in `gerarden-private-data` (private). `gerarden-cad` is the archive: no new work there.
- One coordinator thread takes one work list item per run. A branch named `claude/<item id>-<slug>` claims the item, so nothing is done twice.
- The rules are in `docs/HOW-WE-WORK.md` (14 Dec 2026): one merger, one PR at a time, a fresh green run on the exact head with latest main in it, no pushes while main is red, browser tests three times locally, flaky tests fixed at the root and never skipped, at most three lanes on separate files, open PRs are ready PRs. Dave never merges and is never waited on. A pull request shows its test counts (passed, failed, skipped).
- Restore point: tag `baseline-2026-12-14` on be31bf8 (main, tests green, 14 Dec 2026). The cloud is refused tag pushes, so it waits on Dave: `git tag baseline-2026-12-14 be31bf8 && git push origin baseline-2026-12-14`.

**Solids (24 Dec 2026):** Combine joins, cuts or intersects any two modelled parts, on screen and in the engine (PLAN step 2.2). Each result is checked by volume, and a result that is empty or in pieces is refused in words. Not yet: keeping the tool, and combining imported STEP solids.

**Pull requests (14 Dec 2026, evening):** every pull request from the reset is merged: D3 to D6 (locks, Size tool, roll-back marker, step checks), I3 (DXF in), E4 (measure and section on the steps panel), F1 (published bend defaults), the named-size rescue copy, the audit report and its four fixes, and the CI and test-race fixes. Open now: only what the coordinator queue adds. Main CI is green on all 12 shards. Branch protection and auto-delete of merged branches are on.
- Old merged branches still sit on the remote (the cloud cannot delete branches). Dave: delete them on GitHub's Branches page, or run `git push origin --delete <name>` on any computer.

**Why the reset** (14 Dec 2026): several threads each took "the next item" at once, main's tests went red in the public and private split, and fifteen pull requests piled up behind them. Five fixes were merged, the threads were stopped, and this page replaced 640 lines of dated notes, which are kept in `docs/status-history.md`.
