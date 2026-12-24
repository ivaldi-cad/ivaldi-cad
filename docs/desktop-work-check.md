# Old desktop work: what is saved and what can go

Checked 24 Dec 2026 against main at 5b304ab and the open pull requests. Git was read and compared; no app, build or test was run.

**No folder should be deleted yet.** The committed work in 60 of the 65 folders is safe. Nothing here shows that anyone looked for unsaved files, and one read-only command on the desktop settles that. The other 5 folders also need that command, because no copy of their branch came over.

| | Count |
| --- | --- |
| Branches checked | 81 |
| Landed (already in main) | 74 |
| Replaced (newer work does the job, or no longer useful) | 2 |
| Keep (missing from main and still useful) | 5, which are 3 pieces of work |
| Held back as private | 0 |
| Folders whose committed work is safe | 60 |
| Folders not shown to be safe | 5 |

## The three pieces saved

Before the push, every commit message, author and file name was checked, and every line that is not already public on main was read: no customer names, prices, private drawings, keys or personal paths, and no pictures. The private name list is not on this server, so names were checked by reading, not against that list. The test designs use made-up names such as Synthetic. None of this work was run here.

1. **`desktop/pr108-review-ready` (e132d21), step 4.1.** Main got pull request 108 without these 13 commits. A second double-click waits for the first copy instead of advising a second port. The launcher holds to the folder the first Save made, and refuses one somebody else made. A long dash in who or why is refused before the version file is written; on main an ordinary Save writes the file first and then fails on the job record. The first design shows before the quick view warms up. Temporary click tracing leaves the browser tests. Main already has its own version of one part, the smaller reflection maps (`reflected` in `packages/app/src/viewer.ts`), so bring this over piece by piece rather than merging it whole.
2. **`desktop/lead-track-item-70` (57cb31f), step 2.6.** For a design with only modelled solids, main's parts command works out a size from nothing and would print "? x ? x ?". This says plainly that there are no stock parts. It is one commit with two tests.
3. **`desktop/item-137-partial` (82e15d9), step 2.7.** On main one broken solid can blank the whole preview. This trial keeps the good ones and names the broken one. It is test code only, not wired into the app. Its other nine commits are already in main through pull request 107.

## The 65 folders

"Yes" covers committed work only. It counts once the check below shows nothing worth saving in that folder.

| Folder | Branch | What it holds | Where that work is now | Safe to delete |
| --- | --- | --- | --- | --- |
| ivaldi-cad | main | Not known | Its branch is main, but no copy of its latest commit was brought here. | **no**: run the check below first |
| anhinga | SafetyDav3/task-127-isolated-desktop | Hole row checks in the engine | Already in main (pull request 107) | yes, once the check below is clean |
| brittlestar | SafetyDav3/lead-130-desktop-resource | Shell a box, saved and rebuilt | Already in main (pull request 107) | yes, once the check below is clean |
| butterfish | SafetyDav3/c10-baseline-desktop-activity | Not known | No copy of this branch is here or on GitHub. | **no**: run the check below first |
| cetacean | verify/item-101-committed-timeline | Timeline confirms a solid without asking twice | Already in main (pull request 105) | yes, once the check below is clean |
| clam | SafetyDav3/lead-track-item-70 | Part, cut list and compare commands for a design with only modelled solids | Saved as `desktop/lead-track-item-70` | yes, once the check below is clean |
| cormorant | SafetyDav3/lead-161-check-desktop | Same commit as lead-156-hole-mirror | Already in main (pull request 107) | yes, once the check below is clean |
| eagleray | SafetyDav3/lead-94-desktop-prototype | Trial: Shop refuses if a hole in a named modelled solid is broken | Not worth keeping: Shop does not use modelled solids, and main now says so on each run | yes, once the check below is clean |
| final-public-215 | SafetyDav3/final-public-215 | The whole save, reopen and shop workflow set, plus four Windows test fixes | Already in main (pull request 108) | yes, once the check below is clean |
| firefish | SafetyDav3/diagnose-leaffish-merge | Not known | No copy of this branch is here or on GitHub. | **no**: run the check below first |
| gardeneel | item-115-drawn-edge-features | Fillet and Chamfer in the engine | Already in main (pull request 105) | yes, once the check below is clean |
| hake | SafetyDav3/lead-156-hole-mirror | Mirrored pair in the Hole dialog | Already in main (pull request 107) | yes, once the check below is clean |
| hawkfish | SafetyDav3/lead-item-97-hole | Hole tool, and a failed hole shown on its own timeline row | Already in main (pull request 105) | yes, once the check below is clean |
| hogfish | SafetyDav3/task-187-dxf-exporter | Job record names a changed size | Already in main (pull request 107) | yes, once the check below is clean |
| humpback | SafetyDav3/audit-desktop-host-ownership | Mirror one hole across a box | Already in main (pull request 107) | yes, once the check below is clean |
| item-122-c4-first | verify/item-122-c4-first | Pull requests 105 and 106 joined, one order | Already in main (pull request 105) | yes, once the check below is clean |
| item-122-startup-first | verify/item-122-startup-first | Pull requests 105 and 106 joined, other order | Already in main (pull request 105) | yes, once the check below is clean |
| item-128-integration | verify/item-128-integration | Hole rows and Join combined | Already in main (pull request 107) | yes, once the check below is clean |
| item-131-c567 | verify/item-131-c567 | Hole rows, Join and Shell combined in the engine | Already in main (pull request 107) | yes, once the check below is clean |
| item-137-partial | verify/item-137-partial | Trial: keep good solids on screen when another one is broken, with Join and Shell | Saved as `desktop/item-137-partial` | yes, once the check below is clean |
| item-141-public | DETACHED | Not known | It was on a bare commit, and nothing here says which one. | **no**: run the check below first |
| item-199-a4-crash-diagnosis | SafetyDav3/item-199-a4-crash-diagnosis | Browser drafts survive a crash or relaunch | Already in main (pull request 107) | yes, once the check below is clean |
| item-200-ivaldi-release-integration | SafetyDav3/item-200-ivaldi-release-integration | All the version 1 editor and recovery work together | Already in main (pull request 107) | yes, once the check below is clean |
| jawfish | SafetyDav3/review-lead-item-70 | Not known | No copy of this branch is here or on GitHub. | **no**: run the check below first |
| ladyfish | verify/item-150-shell-targets | Shell offers only boxes still there after a Join | Already in main (pull request 107) | yes, once the check below is clean |
| langouste | SafetyDav3/verify-desktop-capacity-ownership | Join controls on screen | Already in main (pull request 107) | yes, once the check below is clean |
| leaffish | SafetyDav3/item-120-c4-rollback-test-readiness | Fillet and Chamfer, rollback tests wait for the design list | Already in main (pull request 105) | yes, once the check below is clean |
| margate | SafetyDav3/task-187-mixed-export-regression | Draft of one version kept when an older one is saved | Already in main (pull request 107) | yes, once the check below is clean |
| overnight-v1-211-save-fix | SafetyDav3/overnight-v1-211-save-fix | A Save with no clear answer is shown as unconfirmed | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-broken-hole | SafetyDav3/overnight-v1-212-broken-hole | Save, STEP, Shop scope and flange checks combined | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-c10 | SafetyDav3/overnight-v1-212-c10 | Saved Revolve Cut rebuilds after reopen | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-c6-step | SafetyDav3/overnight-v1-212-c6-step | Saved Hole Mirror checked through STEP | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-cleared-override | SafetyDav3/overnight-v1-212-cleared-override | A cleared setting stays cleared in a draft | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-combined-gate | SafetyDav3/overnight-v1-212-combined-gate | Repair of a saved broken hole | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-d5-orientation | SafetyDav3/overnight-v1-212-d5-orientation | Laser DXF turns with an edited flange | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-flange | SafetyDav3/overnight-v1-212-flange | Laser DXF matches an edited flange after reopen | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-g2 | SafetyDav3/overnight-v1-212-g2 | Same commit as overnight-v1-212-c10 | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-integration | SafetyDav3/overnight-v1-212-integration | Same commit as overnight-v1-212-broken-hole | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-integration-final | SafetyDav3/overnight-v1-212-integration-final | Revolve Cut test and keyboard access combined | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-journal-boundary | SafetyDav3/overnight-v1-212-journal-boundary | Job record tests kept apart from server storage | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-late-inspection | SafetyDav3/overnight-v1-212-late-inspection | A late catalogue answer leaves the open design alone | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-plate-shop-parity | SafetyDav3/overnight-v1-212-plate-shop-parity | Shop files follow a saved plate width edit | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-render | SafetyDav3/overnight-v1-212-render | Same commit as overnight-v1-211-save-fix | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-repair-saved | SafetyDav3/overnight-v1-212-repair-saved | Repair of a saved broken hole, test file name fixed | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-restore-clear-save | SafetyDav3/overnight-v1-212-restore-clear-save | Taking out a setting is saved and recorded | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-restore-noop | SafetyDav3/overnight-v1-212-restore-noop | A restored draft survives an edit that changes nothing | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-rules-guard | SafetyDav3/overnight-v1-212-rules-guard | Notes on two constants for the rules test | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-save-access | SafetyDav3/overnight-v1-212-save-access | Unconfirmed Save reached by keyboard | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-save-recovery | SafetyDav3/overnight-v1-212-save-recovery | Unconfirmed Save kept across a list refresh | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-shop | SafetyDav3/overnight-v1-212-shop | Shop says when modelled shapes are left out | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-shop-partial | SafetyDav3/overnight-v1-212-shop-partial | Same commit as overnight-v1-212-plate-shop-parity | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-shop-postrename | SafetyDav3/overnight-v1-212-shop-postrename | Same commit as overnight-v1-212-plate-shop-parity | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-shop-record-warning | SafetyDav3/overnight-v1-212-shop-record-warning | Shop warns when its run could not be recorded | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-shop-state | SafetyDav3/overnight-v1-212-shop-state | Same commit as overnight-v1-212-rules-guard | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-stale-offers | SafetyDav3/overnight-v1-212-stale-offers | An old Restore offer cannot overwrite a newer draft | Already in main (pull request 108) | yes, once the check below is clean |
| overnight-v1-212-step | SafetyDav3/overnight-v1-212-step | Mirrored holes checked through STEP | Already in main (pull request 108) | yes, once the check below is clean |
| periwinkle | item-143-hole-row-reopen | Slanted hole row kept on reopen | Already in main (pull request 107) | yes, once the check below is clean |
| pr108-independent-review | SafetyDav3/pr108-independent-review | An earlier point of pr108-review-ready | Saved as `desktop/pr108-review-ready` | yes, once the check below is clean |
| pr108-review-ready | SafetyDav3/pr108-review-ready | The launcher and start-up work done after pull request 108 was opened | Saved as `desktop/pr108-review-ready` | yes, once the check below is clean |
| public-baseline-215 | SafetyDav3/public-baseline-215 | Same commit as overnight-v1-212-restore-clear-save | Already in main (pull request 108) | yes, once the check below is clean |
| publish-217-reviewed | SafetyDav3/publish-217-reviewed | The branch pull request 108 was opened from | Already in main (pull request 108) | yes, once the check below is clean |
| sandlance | item-126-combine-browser | Join shown and rolled back in the timeline | Already in main (pull request 107) | yes, once the check below is clean |
| shrimp | SafetyDav3/verify-desktop-host-ownership | Shell controls on screen | Already in main (pull request 107) | yes, once the check below is clean |
| sunfish | SafetyDav3/task-133-desktop-capacity | Trial: keep good solids on screen when another one is broken (first version) | Saved as `desktop/item-137-partial` | yes, once the check below is clean |
| windows-folder-215 | SafetyDav3/windows-folder-215 | Same commit as final-public-215 | Already in main (pull request 108) | yes, once the check below is clean |

### Why the backup note says 60

The note says 60 of 65 folders hold work that is not on GitHub. 60 folders do have a branch copied here, and that matches. Counted by commit before today's pushes, 59 held a commit GitHub did not have. The other one, publish-217-reviewed, is at 80b0930, which GitHub has inside the pull request 108 branch. Counted by content, only 5 of the 60 held work main lacks and that is worth keeping, or 6 with lead-94-desktop-prototype.

The other 21 of the 81 branches have no folder of their own.

### What was not checked: unsaved files

The list that came over names folders and branches only. Nothing here proves that anyone looked for changed, new or ignored files. This matters: unless told otherwise, Ivaldi saves designs in a `data` folder inside its own folder (`packages/server/src/journal.ts:60`), and git ignores that folder, so saved designs could be sitting in any of the 65. Private settings (`.env`) are ignored the same way.

Run this in PowerShell on the desktop. It only reads:

```powershell
$dirs = @(Get-Item D:\Projects\ivaldi-cad) + @(Get-ChildItem "$env:USERPROFILE\orca\workspaces\ivaldi-cad" -Directory)
foreach ($d in $dirs) {
  "== $($d.Name)"
  git -C $d.FullName --no-optional-locks log -1 --format='%H %s'
  git -C $d.FullName --no-optional-locks status --short --branch --ignored | Where-Object { $_ -notmatch 'node_modules/|/dist/' }
  "commits not on GitHub: $(git -C $d.FullName rev-list --count HEAD --not --remotes)"
}
"== shared by all folders"
git -C D:\Projects\ivaldi-cad stash list
git -C D:\Projects\ivaldi-cad for-each-ref --format='%(objectname) %(refname)' refs/heads
```

- `M`, `A`, `D` or `??` is work that was never committed. `!!` is an ignored file or folder: look inside any `data/`, `private-data/`, `goldens/`, `out/` or `.env`.
- The first line under each folder is its commit. For the 5 unknown folders, that commit must be on GitHub or on this server before the folder goes.
- Any line under `stash list` is set-aside work that no branch holds.
- The output can name customers. Do not paste it into this repo.

## The 81 branches

Three pull requests were squashed, so commit ids do not match main. The files do, and each comparison below prints nothing:

- **Group A, pull request 107** (be86cf6). `git diff b2ee52f 35b15cb` and `git diff 2d9e42e be86cf6`. The version 1 work ends at b2ee52f, was squashed to 35b15cb and landed from 2d9e42e.
- **Group B, pull request 108** (150eb72). `git diff a704620 80fd9cd` and `git diff 196946c 150eb72`. The overnight work ends at a704620, was squashed to 80fd9cd and landed from 196946c.
- **Group C, pull request 105** (1a74475). `git diff 2744f8b 1a74475` and `git diff 5c11442 1a74475`. Pull request 106 is inside it.

Most branches are earlier points on those lines (`git merge-base --is-ancestor <tip> <end>`). The rest were rewritten on the way in. For all of them the added lines were compared with main, what was missing was read, and the test named here covers the behavior on main.

| Branch | Tip | Verdict | Proof |
| --- | --- | --- | --- |
| SafetyDav3/audit-desktop-host-ownership | 97a6461 | landed | Group A. Test on main: `packages/brep/test/hole-step.test.ts:17` |
| SafetyDav3/final-public-215 | a704620 | landed | Group B. Test on main: `tests/desktop-launch.test.mjs:50` |
| SafetyDav3/item-116-source-keys | 83a58ef | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1233` |
| SafetyDav3/item-119-c4-after-pr104 | 61539e5 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1063` |
| SafetyDav3/item-119-c4-edge-finishes | f53746a | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1063` |
| SafetyDav3/item-119-c4-public-reconciliation | 8a13bc8 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1063` |
| SafetyDav3/item-119-c4-rollback-fixes | 99bcde7 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:661` |
| SafetyDav3/item-120-c4-ci-fixes | 0b8b7dc | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1063` |
| SafetyDav3/item-120-c4-content-ribbon | 2141548 | landed | Group C. Test on main: `packages/app/test/app.access.browser.test.ts:1163` |
| SafetyDav3/item-120-c4-focused-fixes | ac6b069 | landed | Group C. Test on main: `packages/app/test/app.access.browser.test.ts:1163` |
| SafetyDav3/item-120-c4-rollback-test-readiness | 706f222 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:661` |
| SafetyDav3/item-199-a4-crash-diagnosis | b2ee52f | landed | Group A. Test on main: `packages/app/test/rescue.test.ts:67` |
| SafetyDav3/item-200-ivaldi-release-integration | 2d9e42e | landed | Group A. Test on main: `packages/app/test/app.sketch.browser.test.ts:1375` |
| SafetyDav3/lead-130-desktop-resource | b36156c | landed | Group A. Test on main: `packages/brep/test/drawn-shell.test.ts:13` |
| SafetyDav3/lead-146-verify-host | 68ba798 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2568` |
| SafetyDav3/lead-155-desktop-host | a4ba75b | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2728` |
| SafetyDav3/lead-156-hole-mirror | 306cc09 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2762` |
| SafetyDav3/lead-161-check-desktop | 306cc09 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2762` |
| SafetyDav3/lead-94-desktop-prototype | 95ff04b | replaced | The app never sends the list of solids it needs, and Shop does not make files from modelled solids at all. Main says so on every such run instead: `tools/shop-files.ts:134`, test `packages/server/test/shop.test.ts:146`. Its two earlier commits (the Hole tool) are in main. This commit, 95ff04b, is not on GitHub. |
| SafetyDav3/lead-item-97-hole | 0d53aec | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1233` |
| SafetyDav3/lead-track-item-70 | 57cb31f | keep | Main still takes the largest of an empty list at `packages/cli/src/index.ts:344` to 348. No test on main has its two test names. See piece 2. |
| SafetyDav3/overnight-v1-211-save-fix | 6e00faf | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:781` |
| SafetyDav3/overnight-v1-212-broken-hole | 10fb5cc | landed | Group B. Test on main: `packages/brep/test/step-readback.test.ts:93` |
| SafetyDav3/overnight-v1-212-c10 | 54ffd4a | landed | Group B. Test on main: `packages/server/test/revolve-save.test.ts:10` |
| SafetyDav3/overnight-v1-212-c6-step | 4397493 | landed | Group B. Test on main: `packages/cli/test/hole-mirror-step.test.ts:13` |
| SafetyDav3/overnight-v1-212-cleared-override | c1c3765 | landed | Group B. Test on main: `packages/app/test/app.keep.browser.test.ts:1108` |
| SafetyDav3/overnight-v1-212-combined-gate | 4fd249c | landed | Group B. Test on main: `packages/app/test/app.solids.browser.test.ts:1453` |
| SafetyDav3/overnight-v1-212-d5-orientation | db3309b | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:1198` |
| SafetyDav3/overnight-v1-212-flange | 073805c | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:876` |
| SafetyDav3/overnight-v1-212-g2 | 54ffd4a | landed | Group B. Test on main: `packages/server/test/revolve-save.test.ts:10` |
| SafetyDav3/overnight-v1-212-integration | 10fb5cc | landed | Group B. Test on main: `packages/brep/test/step-readback.test.ts:93` |
| SafetyDav3/overnight-v1-212-integration-final | 9b5c405 | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:802` |
| SafetyDav3/overnight-v1-212-journal-boundary | c7e5528 | landed | Group B. Test on main: `packages/cli/test/shop-run.test.ts:31` |
| SafetyDav3/overnight-v1-212-late-inspection | 835d4b2 | landed | Group B. Test on main: `packages/app/test/app.sketch.browser.test.ts:2468` |
| SafetyDav3/overnight-v1-212-plate-shop-parity | f26fe38 | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:1027` |
| SafetyDav3/overnight-v1-212-render | 6e00faf | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:781` |
| SafetyDav3/overnight-v1-212-repair-saved | 00347bc | landed | Group B. Test on main: `packages/app/test/app.solids.browser.test.ts:1453` |
| SafetyDav3/overnight-v1-212-restore-clear-save | e349da0 | landed | Group B. Test on main: `packages/server/test/remove-params-save.test.ts:10` |
| SafetyDav3/overnight-v1-212-restore-noop | 41e1852 | landed | Group B. Test on main: `packages/app/test/app.keep.browser.test.ts:983` |
| SafetyDav3/overnight-v1-212-rules-guard | e399815 | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:802` |
| SafetyDav3/overnight-v1-212-save-access | a4fbc0a | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:802` |
| SafetyDav3/overnight-v1-212-save-recovery | 101ba18 | landed | Group B. Test on main: `packages/app/test/app.sketch.browser.test.ts:1734` |
| SafetyDav3/overnight-v1-212-shop | cb0441d | landed | Group B. Test on main: `packages/server/test/shop.test.ts:146` |
| SafetyDav3/overnight-v1-212-shop-partial | f26fe38 | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:1027` |
| SafetyDav3/overnight-v1-212-shop-postrename | f26fe38 | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:1027` |
| SafetyDav3/overnight-v1-212-shop-record-warning | dd8cdc3 | landed | Group B. Test on main: `packages/app/test/app.steps.browser.test.ts:37` |
| SafetyDav3/overnight-v1-212-shop-state | e399815 | landed | Group B. Test on main: `packages/app/test/app.access.browser.test.ts:802` |
| SafetyDav3/overnight-v1-212-stale-offers | 9566a27 | landed | Group B. Test on main: `packages/app/test/app.keep.browser.test.ts:855` |
| SafetyDav3/overnight-v1-212-step | 5fe8291 | landed | Group B. Test on main: `packages/brep/test/step-readback.test.ts:93` |
| SafetyDav3/pr108-independent-review | d938586 | keep | `git merge-base --is-ancestor d938586 e132d21`: every commit is inside pr108-review-ready. |
| SafetyDav3/pr108-review-ready | e132d21 | keep | Main has the older launcher: `packages/desktop/launch.mjs:25` says a missing folder cannot prove reuse, and there is no `storageRoot`; `makeFolder` is nowhere in `packages/server/src/journal.ts`. See piece 1. |
| SafetyDav3/public-baseline-215 | e349da0 | landed | Group B. Test on main: `packages/server/test/remove-params-save.test.ts:10` |
| SafetyDav3/publish-217-reviewed | 80b0930 | landed | Group B. Test on main: `tests/desktop-launch.test.mjs:50` |
| SafetyDav3/task-116-desktop-branch | 20dedd1 | landed | Group C. Test on main: `packages/brep/test/drawn-box-edges.test.ts:26` |
| SafetyDav3/task-125-desktop-resource | a5dcf61 | landed | Group A. Test on main: `packages/server/test/combine.test.ts:53` |
| SafetyDav3/task-127-isolated-desktop | ac0cf2c | landed | Group A. Test on main: `packages/brep/test/hole-step.test.ts:201` |
| SafetyDav3/task-133-desktop-capacity | 927f1d8 | keep | Not on main. All nine of its test names are also in verify/item-137-partial, which adds three. |
| SafetyDav3/task-187-dxf-exporter | b4d2cf9 | landed | Group A. Test on main: `packages/server/test/journal.test.ts:332` |
| SafetyDav3/task-187-mixed-export-regression | 69a444e | landed | Group A. Test on main: `packages/app/test/app.sketch.browser.test.ts:1976` |
| SafetyDav3/task-187-v1-reconciliation | 59c1a0e | landed | Group A. Test on main: `packages/server/test/drawn-save.test.ts:121` |
| SafetyDav3/verify-desktop-capacity | ac0cf2c | landed | Group A. Test on main: `packages/brep/test/hole-step.test.ts:201` |
| SafetyDav3/verify-desktop-capacity-ownership | 1d5714b | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2568` |
| SafetyDav3/verify-desktop-host-ownership | 7daff24 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:978` |
| SafetyDav3/verify-desktop-load-main | 7b18cb5 | landed | Group C. Test on main: `packages/brep/test/straight-axis.test.ts:20` |
| SafetyDav3/windows-folder-215 | a704620 | landed | Group B. Test on main: `tests/desktop-launch.test.mjs:50` |
| item-115-drawn-edge-features | ac3efd8 | landed | Group C. Test on main: `packages/brep/test/drawn-box-edges.test.ts:26` |
| item-125-combine-review-delta | fbbb259 | landed | Group A. Test on main: `packages/server/test/combine.test.ts:153` |
| item-126-combine-browser | 98b9c79 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2267` |
| item-142-hole-row | bdffab7 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2335` |
| item-143-hole-row-reopen | 161997c | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:2481` |
| preserve/item-101-astra-no-go | 1edceb9 | replaced | ed3014f does the same job without asking the server twice, and is in main: test `packages/app/test/app.solids.browser.test.ts:1681`. |
| preserve/item-101-baseline | e7385c9 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1233` |
| verify/item-101-committed-timeline | ed3014f | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1681` |
| verify/item-122-c4-first | 2744f8b | landed | Group C. Test on main: `packages/app/test/app.keep.browser.test.ts:71` |
| verify/item-122-startup-first | 5c11442 | landed | Group C. Test on main: `packages/app/test/app.keep.browser.test.ts:71` |
| verify/item-128-integration | 581f8d9 | landed | Group A. Test on main: `packages/brep/test/hole-step.test.ts:128` |
| verify/item-131-c567 | 486b972 | landed | Group A. Test on main: `packages/brep/test/drawn-shell.test.ts:34` |
| verify/item-137-partial | 82e15d9 | keep | No `partialSolids` anywhere on main or an open branch; `packages/server/src/solids.ts:16` checks the whole design first. See piece 3. |
| verify/item-146-ribbon | 83e4663 | landed | Group A. Test on main: `packages/app/test/app.access.browser.test.ts:1163` |
| verify/item-150-shell-targets | 8e62d37 | landed | Group A. Test on main: `packages/app/test/app.solids.browser.test.ts:802` |
| verify/item-99-timeline-hole | e7385c9 | landed | Group C. Test on main: `packages/app/test/app.solids.browser.test.ts:1233` |

Nothing was deleted or merged. All 81 branches are still on this server under `refs/desktop`, and in its backup bundle.
