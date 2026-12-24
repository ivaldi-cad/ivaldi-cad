# The tests on a Windows computer (step 4.17)

Run on 24 Dec 2026 on Windows 11 with Node 26.15.0 and Python 3.12, at commit `7cd371a` of `main`.
GitHub runs the suite on Linux only; `.github/workflows/windows-desktop.yml` runs the launcher tests on Windows.

## What was run

Each test file by itself (`node --test <file>`), with the same settings `tools/test.mjs` gives it:
drive backup off, its own temp folder, the test browser installed inside the checkout. Blender was
pointed at a path that does not exist, so no test could start it. The private tests were not run.

| Run | Files | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| One file at a time, twice | 228 | 1630 | 20 | 2 |
| Without the browser files, three at a time as `npm test` does, run 1 | 217 | 1363 | 27 | 2 |
| The same, run 2 | 217 | 1364 | 26 | 2 |

The four type checks are clean. No test file left a process running.

## Sorted

**A, a fault a person would meet: the launcher gives up on a busy PC.** 7 and then 6 tests in
`tests/desktop-launch.test.mjs` failed with three files at a time, and none with one. Its permission
checks (Windows PowerShell) were cut off at 5 seconds.

**B, a test that assumes Linux: none found.**

**C, needs something this run did not have:**

- 20 tests need Blender: 18 in `packages/render/test/`, 1 in `packages/cli/test/cli.test.ts`, 1 in
  `packages/mcp/test/progress.test.ts`. Not run, so nothing is proven about renders on Windows.
- 2 tests skip without the design agent folder.
- A computer without the Playwright browser fails many more. `tools/setup-windows.ps1` installs it,
  but `tools/preflight.mjs` does not name it when it is missing.
