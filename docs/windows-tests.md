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

The 20 in every run need Blender.

## After

| Commit | Run | Files | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- | --- |
| `68731ff` | `node --test <file>`, one file at a time, browser files last | 267 | 1865 | 20 | 2 |
| `68731ff` | `node --test --test-concurrency=3`, no browser files, grouped by time limit as `tools/test.mjs` does | 256 | 1596 | 20 | 2 |

After the review, `reopen.mjs` changed. On `eebc3f6` (with `main` at `30c01ab` merged in), the 7 test files this
step changes, `tests/desktop-launch.test.mjs` among them, run with `node --test <file>`: 151 passed, 0 failed,
0 skipped. The whole suite was not run again here.

The same 20 fail in both runs, each because Blender is not at the path given:

- `packages/cli/test/cli.test.ts`: render: delegates to the Blender tool and lists the pictures; its own refusals come back as exit 2
- `packages/mcp/test/progress.test.ts`: render: the beats name the view being rendered, and the client keeps waiting past its limit
- `packages/render/test/case-goods-render.test.ts`: every handle shows in the picture; a case piece's wood panels keep their board seams (R48a); a smaller framing box lights the piece the same (R79)
- `packages/render/test/case-goods-tops-render.test.ts`: a butcher block top reads as staves that run the length of the top (R48, R79a); a solid walnut slab top renders as one board
- `packages/render/test/glb-render.test.ts`: a real Blender render of a GLB that is not a design
- `packages/render/test/looks-presets-staged.test.ts`: Lit preset (R77); Staged preset (R27 to R29); plank panels read as boards
- `packages/render/test/looks-presets.test.ts`: wood reads as wood at render distance, 2400 px; a look swap renders the platform king's walnut panels as oak
- `packages/render/test/mattress-live-edge.test.ts`: a real render with the mattress on; a marked live edge reads as one
- `packages/render/test/render.test.ts`: a real Blender render of Codey's king; a render on the processor keeps the empty background exactly clear; when the graphics card cannot take the scene, the render goes on on the CPU
- `packages/render/test/shadow-floor.test.ts`: approval floor: the shadow fades out before the floor's edge
- `packages/render/test/slat-shadow-band.test.ts`: approval front view: the shadow under a slatted bed is one soft shade

The 2 skips, both because this computer has no design agent folder:

- `tests/preflight.test.mjs`: on this PC nothing is missing
- `packages/cli/test/walk-faults.test.ts`: C: precedents --near a console looks for consoles, not every case

## Faults found and fixed

1. **Ivaldi CAD did not start, or did not reopen, on a busy PC.** The launcher gave its Windows permission
   checks 5 seconds (`packages/desktop/reopen.mjs`), and one 5 second budget to the whole second
   double-click. 6 or 7 launcher tests failed with three files at a time, and the installer job on GitHub
   failed the same way once. The refusal did not say which check, so what stopped that GitHub run is not
   known. A check that gives no answer in time is now asked again with 10 and then 20 seconds. A check that
   answers no still refuses at once and is never asked twice. The refusal now names the check.
   A second double-click made while the first copy was writing its record could also be refused: it read
   the last run's key and asked once the first was ready. It now reads the new record and asks again.
   **The first cause of "Port ... is already in use" on GitHub is not proven:** the log of the run on
   `main` shows it for the second user, and lacks the detail.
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
