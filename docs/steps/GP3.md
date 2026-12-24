# GP3 Fewer test minutes a run

- **State:** to do
- **Parent:** GP
- **Added:** 2026-12-24
- **When done:** A change is tested in fewer minutes, and nothing goes untested.
- **Proof:** The same tests pass on the same commit before and after, with the billed minutes side by side. A change to words alone skips the browser and render tests, and a test proves that a change to code never does. The merge run on main always runs everything.
- **Size:** medium
- **Waits for:** 2.17, 2.18
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, `tools/test.mjs`, `tools/test-run.mjs`, `tools/test-weights.json`
- **Builds:** Worker
- **Checks:** Senior Developer
- **From:** Dave, 24 Dec 2026: "Let's make a clear switch to private on the roadmap"
- **Jobs:**
  - [ ] Measure where the minutes go: setup, render, browser, the rest
  - [ ] Skip only what a change cannot touch
  - [ ] Fewer, fuller jobs: every job is rounded up to a whole minute
