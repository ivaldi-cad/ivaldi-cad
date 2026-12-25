# GP3d A red Windows job stops the merge

- **State:** to do
- **Parent:** GP3
- **Added:** 2026-12-25
- **When done:** A change that breaks Ivaldi on Windows cannot land, and a slow machine at GitHub does not hold up one that is good.
- **Proof:** One check for the Windows jobs, red in the merge line when any of them is red, and never green because a job before it failed. A test of the rule that decides, and 20 line runs in a row in which no good change was stopped.
- **Size:** small
- **Waits for:** GP3c, 4.17c
- **Lane:** Commands
- **Files:** `.github/workflows/windows-desktop.yml`, `tools/changed.mjs`, `tests/changed.test.mjs`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found in GP3c: today the line merges with a red Windows job. The `package` job takes up to 13.6 of its 15 minutes, so it is split first, as the update job was, and the installers stay as they are. `update` is skipped when `update-build` fails, and GitHub counts a skipped job as passed, so main requires one check that waits for all three. The lead changes the rule on GitHub
- **Jobs:**
  - [ ] The `package` job has minutes to spare, with no limit raised and the same installers made and kept
  - [ ] One check that waits for the Windows jobs, as `every test` does for the tests
  - [ ] The lead makes it required on main
