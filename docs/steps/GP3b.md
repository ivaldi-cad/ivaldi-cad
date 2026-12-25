# GP3b The twelve old check names go

- **State:** to do
- **Parent:** GP
- **Added:** 2026-12-24
- **When done:** A run no longer starts six small jobs, twelve for documents, only to report names nobody requires.
- **Proof:** Main requires `every test` and none of `test (1)` to `test (12)`. The `old-names` job is gone from the workflow, and a pull request merges.
- **Size:** small
- **Waits for:** GP3
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, `tests/changed.test.mjs`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building GP3: main still required the twelve names, so they had to keep reporting until the lead switched it
- **Jobs:**
  - [ ] The lead adds `every test` beside the twelve names, in the ruleset and in the branch protection (both hold the list), each tied to GitHub Actions as its source, so nothing else can report that name, while nothing is in the merge line. A pull request last tested before GP3 landed needs a new push to report it
  - [ ] One pull request merges under both, then the lead takes the twelve names off
  - [ ] Take out the `old-names` job and its part of the test
