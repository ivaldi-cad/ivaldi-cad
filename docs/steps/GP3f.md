# GP3f Merge runs are dealt by the real times, over eight groups

- **State:** done
- **Parent:** GP3c
- **Added:** 2026-12-25
- **Finished:** 2026-12-25
- **When done:** A run in the merge line deals its test files over eight groups by the seconds each file really took in the last three green merge runs. `node tools/test-weights.mjs` writes those seconds from GitHub's own logs, so nobody types one for a file main already has. Every test still runs, once, before a change lands.
- **Proof:** A test that failed first, on a small made-up log: the middle one of a file's times, at least 1; a file no run saw keeps its weight; one that is gone goes out; the same logs give the same file; a run that is not whole gives nothing. With `gh` failing, the script ends red and the file is as it was. A test deals every file of the repo over eight groups and over six: the same files, each once, and one left out is named. The planned time of each group is about 16 minutes, by the new times. By the same times the old deal gave 15 to 29. Not shown: a merge run over eight groups, which only the merge line can do. The same group differs up to 1.7 times from one GitHub machine to the next, and no plan takes that away.
- **Size:** small
- **Waits for:** GP3c
- **Lane:** Commands
- **Files:** `tools/test-weights.mjs`, `tools/test-weights.json`, `tools/changed.mjs`, `.github/workflows/test.yml`, `tests/test-weights.test.mjs`, `tests/changed.test.mjs`, `tests/test-runner.test.mjs`, `docs/HOW-WE-WORK.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 25 December 2026: why do merge runs take so long? A run waits for its longest group. The groups were planned at 19 to 20 minutes each by old times, and took 12 to 33 (run 51857887002); 132 of 443 test files had no time at all
- **Jobs:**
  - [x] A script reads the last three whole green merge runs and writes the seconds of every test file
  - [x] A whole run is eight groups, and the part before the line stays one
  - [x] The rule in `docs/HOW-WE-WORK.md` says how the file is refreshed
  - [x] A test file that reads a document stays with the light tests when its weight passes 10 seconds, and a check names the next one
