# How we work (14 Dec 2026, after three days of red)

> How to work, not what to work on: `PLAN.md` sets the order, and says how to start a step. Newer rules win where they differ: up to four building workers and two light ones when the server has room, never on the same files, and heavy tests on GitHub (`CLAUDE.md`).

One page. It exists so the last three days do not happen again. Dave, 14 Dec: "I want 100% of your focus on fixing this project, bringing it up to stable, and then creating a plan for how we continue and no longer have these problems."

## What went wrong (from the CI history)

- **Two green PRs broke main together.** PR 13 (new solids files) and PR 33 (the RS3 scanner) each passed alone. Both were merged on runs older than main's latest commit, and the scanner then counted tolerances and regex group numbers in the new files as shop numbers (main red at 893fae3).
- **Browser tests that raced the clock, not the page.** The status note clears itself 4 s after it shows; three tests waited for it and read it in a second step, and a busy runner took longer than 4 s between the two (run 49305520106 and four more: "the note is 1 x 1"). Fixed in PR 38 and PR 40.
- **A real focus bug.** The Ctrl+K search box took focus a frame after it showed (`useEffect`), so a key typed at once was lost. Main was red on it twice (runs 49338866809, 49342838237). Fixed in PR 46 by focusing before the first paint.
- **A 22 minute CI run.** One run took about 22 minutes, so a green run was stale before anyone could merge on it, lanes pushed again, and every red run emailed Dave. PR 42 split it into 12 shards (about 10 minutes).
- **Too many lanes on the same files.** Up to eight branches appended to `style.css` and `WORKLIST.md` at once, so every merge made the others conflict. A stacked PR (15 on 14's branch) conflicted when 14 was squash-merged.

## The rules

1. **One merger.** One thread merges, one PR at a time. Lanes hand over a ready PR number; they do not merge.
2. **Fresh green on the exact head.** Before a merge: merge latest main into the PR, wait for every shard to pass on that head, then merge. A green run older than main's latest commit proves nothing.
3. **Main red stops everything.** While main is red, nothing is pushed to any PR except the fix, and nothing is re-run (every red run emails Dave). Fix main first.
4. **Browser tests run three times locally** before a push, and the whole file of any browser test file touched.
5. **Flaky means a root cause.** Find what the test races (a timer, a focus, a load), make the test wait on state, or fix the app. Never skip, disable or re-bless; the skip gate fails a run on any skip but the design-agent folder.
6. **At most three lanes**, each on files no other lane touches. New CSS and WORKLIST rows go in separate places per lane; no stacked PRs (branch from main).
7. **Open PRs are ready PRs.** Not ready means draft. A stale or duplicate PR is closed with a reason, and its branch deleted when it merges or closes.
8. **Merge latest main before every push to a PR branch.** A stale base fails again on bugs already fixed on main, and every red run emails Dave. Also run `node --test tests/rules-hardcoded.test.mjs` before a PR is ready: it caught four of the last six reds (a new number in a pinned file needs a `// CAD:` reason or a rule set value).

## How each rule is kept

| Rule | Kept by |
| --- | --- |
| 2, 3 | Branch protection on main: require status checks (all 12 shards) and require branches to be up to date. This needs the repo owner's settings page (Settings, Branches); a cloud session cannot set it. |
| 1, 6 | Working rules in `STATUS.md`; the coordinator names the lanes and their files. |
| 4, 5 | The repo's own tests: a note test that reads state in one step, the focus assertion in the Ctrl+K test, the no-skip gate in the workflow. |
| 7 | Cleanup pass at the end of each stage: `gh api` list of open PRs and branches. |

## Going fast without errors (14 Dec 2026, from the research in `docs/PLAYBOOK.md`)

The wait is CI, not typing. A lane that waits 10 minutes on a red run costs more than the code took.

9. **Lane brief first.** Every lane starts with five lines: goal, not doing, files it must not touch, done means, the test command. No brief, no lane.
10. **Stall rule.** Stuck for 15 minutes, or two red CI runs on one PR: stop, say what failed, re-plan. Do not push a third guess.
11. **Run what you changed, locally, first.** `node --test <your files>` plus `node --test tests/rules-hardcoded.test.mjs` before every push. CI is the second check, not the first.
12. **PR packet.** Every PR body lists summary, files touched, tests run with counts, risks, and the tests added, changed and removed (a quietly edited assertion shows there).
13. **CI shards are dealt by file time** (`tools/test-weights.json`). A file that gets slow, or a new heavy file, goes into that json with its seconds. Render files swing 2x between runners, so re-average a few runs.
14. **Retro after each batch.** One line per lesson into this file or CLAUDE.md, plus two numbers: cycle time (first push to merge) and rework (pushes after the first CI run). Feeling fast is not measuring: a 2025 trial found developers 19 percent slower while they felt 20 percent faster.
