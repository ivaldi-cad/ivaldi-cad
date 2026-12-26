# GP3h A speed test in the quick job has the machine to itself

- **State:** done
- **Parent:** GP3
- **Added:** 2026-12-26
- **Finished:** 2026-12-26
- **When done:** In the quick job of `.github/workflows/test.yml` the light test files that hold a stopwatch run one at a time, after the others, in the same job. Every light file still runs, once, with the same limits. They are picked by what is in the file (`isTimed` in `tools/test-run.mjs`), never from a list. A file that nobody ran, or that ran twice, is named and makes the job red. A red in either part keeps the job red, and so does a skip in either.
- **Proof:** A test runs the job's own script on small files and reads when each one started and ended. On the old script it failed with "b ran beside a". A second test puts in a red file, a skip and a file that stops half way, in either part, and a file in neither part or in both: the old script stayed green for the one that stops half way. The files that go alone and the time of the job before and after are in the pull request.
- **Size:** small
- **Waits for:** GP3f
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, `tools/changed.mjs`, `tools/test-run.mjs`, `tests/changed.test.mjs`, `CLAUDE.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found on 26 December 2026. The quick job ran its light files three at a time, so a file that measures time shared the machine with two others. `packages/server/test/endpoint.test.ts`, "a template never asked before", with a limit of 15.6 fixed works, went from 8.9 to 18.0 there on the same code and turned pull requests 281 and 273 red (jobs 160458356263, red, and 160458803320, at 13.9). In the groups of the full run, where such files go one at a time, it is 8.8 to 10.5 every time
