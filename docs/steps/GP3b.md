# GP3b A lost machine is not a failed test, and the old check names go

- **State:** done
- **Parent:** GP3
- **Added:** 2026-12-25
- **Finished:** 2026-12-25
- **When done:** When GitHub shuts a machine down, the run does that one job again by itself, and `every test` answers only after that. No small job starts any more only to report an old name.
- **Proof:** A test stops the job's own script the way GitHub does, and that job is done again; a job whose whole machine is gone is too. A failed test, a time limit, a crash of our own runner and a second loss stay red. `every test` is red when one test file ran in no job that finished, or in two. The two losses of 24 December, read back from GitHub, are both told apart from the runs that really failed, one of them on a GitHub machine.
- **Size:** medium
- **Waits for:** GP3
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, `tools/test.mjs`, `tools/test-run.mjs`, `tools/finished.mjs`, `tools/changed.mjs`, `tests/test-runner.test.mjs`, `tests/changed.test.mjs`, `tests/preflight.test.mjs`
- **Builds:** Worker
- **Checks:** Senior Developer
- **From:** the lead, while putting GP3 to use, 25 December 2026
- **Jobs:**
  - [x] Take out the six small jobs that only report an old name. The lead first makes `every test` the one check main requires
  - [x] A job whose machine GitHub took away is done once more, in the same run, and the run says so in plain words
  - [x] `every test` counts the files: each one ran in full in exactly one job that finished. The list comes from what node reports, not from what the job was given (the Senior Developer's review)
  - [x] Measure how long ten full runs waited for a machine and worked, and whether five or seven jobs would end sooner. Six stays: five is slower, seven is no quicker
