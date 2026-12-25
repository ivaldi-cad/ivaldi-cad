# GP3c GitHub tests a change once in full, where it lands

- **State:** in progress
- **Parent:** GP3
- **Added:** 2026-12-25
- **When done:** The whole suite runs once, in the merge line, on the exact commit that lands. A ready pull request takes one test machine, and a Windows machine only for a change Windows can feel. Nothing lands on main with fewer checks than before.
- **Proof:** Tests show that a line run is the whole suite whatever changed, that the green check of a pull request never stands for a line run, and that an answer nobody knows runs everything. Three full runs in a row on the branch with the quiet files side by side, no new red, with the seconds before and after.
- **Size:** medium
- **Waits for:** GP3b
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, `.github/workflows/windows-desktop.yml`, `tools/changed.mjs`, `tools/test.mjs`, `tools/test-run.mjs`, `tests/changed.test.mjs`, `tests/test-runner.test.mjs`, `CLAUDE.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, Dec 25 2026: runs wait for a machine; make that lasting
- **Jobs:**
  - [x] A ready pull request runs one job: types, the light tests and the heavy tests its change touches, about 10 minutes of them, and names what it left to the line
  - [x] The check says in plain words whether it was the whole suite, and is green for less than that on a pull request only
  - [x] The label `full` runs everything on a pull request
  - [x] The Windows jobs start on a pull request only for a change they can feel; in the line and on main always
  - [ ] Test files that draw no page and hold no time limit go three at once, if three full runs show it steady
