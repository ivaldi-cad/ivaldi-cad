# The tests on a Windows computer (step 4.17)

Run on 24 Dec 2026 on Windows 11 with Node 26.15.0 and Python 3.12. GitHub runs the whole suite on Linux
only; on Windows it runs the launcher tests (`.github/workflows/windows-desktop.yml`).

## How it was run

Each test file by itself (`node --test <file>`), with the settings `tools/test.mjs` gives it: drive backup
off, its own temp folder, the test browser installed inside the checkout. Blender was pointed at a path
that does not exist, so no test could start it. The private tests were not run.

## Before

| Commit | Run | Files | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- | --- |
| `7cd371a` | One file at a time, twice | 228 | 1630 | 20 | 2 |
| `7cd371a` | No browser tests, three files at a time as `npm test` does, twice | 217 | 1363, 1364 | 27, 26 | 2 |
| `7cd371a` | One file at a time, without the test browser | 228 | 1344 | 305 | 2 |
| `ea031e9` | One file at a time, after `main` moved | 241 | 1747 | 30 | 2 |

The 20 in every run need Blender. The counts after the fixes are in the pull request.

## Faults found and fixed

1. **Ivaldi CAD did not start, or did not reopen, on a busy PC.** The launcher gave its Windows permission
   checks 5 seconds (`packages/desktop/reopen.mjs`), and one 5 second budget to the whole second
   double-click. 6 or 7 launcher tests failed with three files at a time, and the installer job on GitHub
   failed the same way once. The refusal did not say which check, so what stopped that GitHub run is not
   known. A check that gives no answer in time is now asked again with 10 and then 20 seconds. A check that
   answers no still refuses at once and is never asked twice. The refusal now names the check.
2. **`node tools/roadmap.mjs` could not read `PLAN.md`** on a Windows checkout, which ends lines with
   CRLF. 7 tests.
3. **Two checks in `tests/changed.test.mjs`** looked for LF line ends. A test assuming Linux.
4. **A browser test sometimes failed to delete its profile** (`EPERM`), once in six runs: Windows keeps
   a closed browser's files locked for a moment. A test assuming Linux. All seven such deletes now retry.

## Needs something a computer may not have

- **The test browser.** Without it 305 tests fail here and `tools/preflight.mjs` does not say why.
  `tools/setup-windows.ps1` installs it.
- **Blender:** 18 tests in `packages/render/test/`, 1 in `packages/cli/test/cli.test.ts`, 1 in
  `packages/mcp/test/progress.test.ts`. Not run, so nothing is proven about renders on Windows.
- **The design agent folder:** 2 tests skip without it.

## Running the whole suite on a GitHub Windows machine

No workflow was changed. It would take:

- **Job:** a `test-windows` job beside `test` in `.github/workflows/test.yml`, on `windows-latest`: Node 22,
  Python 3.11, `npm ci`, `npx playwright install chromium-headless-shell`,
  `pip install -r tools/requirements.txt`, and Blender 4.5.10 from the portable zip (about 370 MB, cached)
  with `BLENDER` set to its `blender.exe`. Then `npm test` with `IVALDI_SHARD` and
  `IVALDI_TEST_CONCURRENCY=1`, with the same check of the `RESULT` line, in `bash`.
- **Tests:** all of them. A Windows checkout has CRLF line ends, which is what found faults 2 and 3.
- **Minutes (an estimate, not measured on GitHub):** here, without renders, one file at a time took about
  24 minutes. The Linux jobs together take about 59 minutes, renders included. Four Windows jobs of 15 to 20
  minutes each is a fair first guess; time one run before making it required.
- **When:** first on pushes to `main` only, until it has been timed and Blender has passed there once.
