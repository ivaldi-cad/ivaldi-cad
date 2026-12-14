# App QA Round B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 13 Round B findings of the 12 Dec app QA: plain words, keyboard and screen-reader use, contrast, narrow windows, plain errors and a smaller page bundle.

**Architecture:** Each finding is fixed in the app (packages/app/src: main.tsx, sketch.tsx, member.tsx, params.tsx, viewer.ts, style.css), plus a plain label per template setting in packages/cli/src/templates.ts and a tighter bundle cap in tests/speed-limits.test.ts. Browser tests go in a new file, `packages/app/test/app.access.browser.test.ts`, built like `app.sketch.browser.test.ts` (same open() and server set-up), except where a task names another file.

**Tech Stack:** TypeScript, Preact, three.js, esbuild (`node packages/app/build.mjs`), Playwright, `node --test`.

**Spec:** `docs/qa/2026-12-12-qa-report.md` (section 3, items marked *Round B*). The verifiers' evidence and recommended fixes are carried into each task below, because the verifier records were scratch files.

## Global Constraints

- No em dash anywhere (character, HTML entity or escape); `tests/repo-rules.test.mjs` refuses every spelling.
- Plain words for Dave, Kyle and Brandon: no code names (`"customer" must be a non-empty text`) in anything the app shows.
- Inches; fractions to 1/16 where sizes show.
- A fault gets a test before its fix: each task's first test must fail on `main-075xgj` before the change.
- The light look must still pass every contrast check it passes today; Dave's pick for dark (12 Dec, DECISIONS "Button lettering in the dark look"): dark lettering on the same Gerarden blue.
- Dave's pick for narrow windows (12 Dec, DECISIONS "Narrow windows and phones"): fix the panel hidden under the timeline and the sideways scroll now; what a phone shows beyond that stays with WORKLIST H2.
- Browser tests run one Chromium at a time; run only the test files a task touches.
- All four type checks clean: `npx tsc -p tsconfig.json --noEmit` and the same for `tsconfig.app.json`, `tsconfig.server.json`, `tsconfig.tests.json`.
- `tests/speed-limits.test.ts` page limits must still pass.

## Review Focus

- A keyboard-only user after "Make it a part", "Update the part", "Take out" and "Cancel": focus must land on something visible in the panel, never on BODY. (Task 3 adds each.)
- A 683 px wide laptop window (half a 1366 screen, Fusion beside it) as well as 375 px: the side panel usable and above the timeline. (Task 1 tests both.)
- The dark look on every accent button (open tab, plane buttons, primary buttons, Pick a face when on), not only the one the finding names. (Task 5 checks every `button.on` and `button.primary`.)
- The server stopping mid-session: a save, the design list and a picture all fail in plain words and keep unsaved work. (Task 10 covers save and list; the picture is in its review.)
- Every template's settings, not only the coffee table's: each shown label is plain and the default in use shows. (Task 8 loops over every template.)

---

### Task 1: Narrow windows keep the side panel above the timeline (RESP-01)

Evidence: at 375 x 812 the header and toolbar take 590 px, the side panel is 21 px tall at y 778 under the timeline (750 to 812); scrollWidth 392 from the Design select. At 683 x 728 the panel's tabs are a few px tall. Cause: `style.css`'s one breakpoint (under 760 px) stacks main but leaves `.view` at min-height auto; header and toolbar wrap freely; the select has no max-width.

**Files:**
- Modify: `packages/app/src/style.css`
- Test: `packages/app/test/app.access.browser.test.ts` (create)

- [ ] **Step 1: Write the failing test** `narrow windows: the side panel sits above the timeline and nothing scrolls sideways`: for viewports 375 x 812 and 683 x 728, open the default design and assert `aside.bottom <= timeline.top`, `aside.height >= 0.30 * innerHeight`, `.view` height `>= 0.35 * innerHeight`, and `documentElement.scrollWidth <= innerWidth`.
- [ ] **Step 2: Run it** with `node --test packages/app/test/app.access.browser.test.ts`. Expected: FAIL on aside.bottom and scrollWidth.
- [ ] **Step 3: Implement in style.css**: in the narrow-window rule, `.view { min-height: 0 }`, the aside kept above the timeline, the toolbar in one row that scrolls sideways inside itself, the header's maker line and meta hidden, `select { max-width: 100% }`. Breakpoints only; no layout change at 1400 x 900 (check the existing browser tests still pass).
- [ ] **Step 4: Run** the new file and `packages/app/test/app.browser.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "QA RESP-01: narrow windows keep the side panel above the timeline".

### Task 2: Fit and Home frame the piece in a narrow view, and after a resize (RESP-02)

Evidence: at 768 x 1024 (view 144 x 700) the bed touched both side edges, and Fit did not help; framing used the vertical field only. Round A's review (R1, commit a584dbb) changed Home and Fit to use whichever side is tighter, so this may already hold: the test decides.

**Files:**
- Modify: `packages/app/src/viewer.ts` (only if Step 2 fails)
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the test** `Fit frames the whole piece in a narrow view, and again after the window narrows`: at 768 x 1024 and 960 x 1000, click Fit and assert no piece pixel in the canvas's 2 px edge columns and rows (read the canvas pixels against the background, as the verifier did). Then open at 1400 x 900, resize to 768 x 1024 without touching the camera, and assert the same.
- [ ] **Step 2: Run it.** If both parts pass, record "already fixed by a584dbb" in the commit and skip to Step 5.
- [ ] **Step 3: Implement** in viewer.ts: on resize, reframe only if the camera is still where the last view() or fit() put it (keep a user's own orbit and zoom).
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** "QA RESP-02: the piece fits a narrow view, after a resize too".

### Task 3: Focus moves into an editor and back out (A11Y-01)

Evidence: Enter on Draw a plate opens the sketch but focus stays on the toolbar button (40 Tabs to the Name field); after Make it a part (plate or member) and after Start drawing, `document.activeElement` is BODY. Cause: the toolbar buttons only set state; closing an editor removes the focused button with no focus target.

**Files:**
- Modify: `packages/app/src/main.tsx`, `packages/app/src/sketch.tsx`, `packages/app/src/member.tsx`
- Test: `packages/app/test/app.access.browser.test.ts`

**Interfaces:**
- Produces: the Name input of each editor carries `aria-label` or a `<label>` "Name" (already true; keep it), so tests find it by role and name.

- [ ] **Step 1: Write the failing tests**: (a) focus Draw a plate, press Enter, assert the focused element is the plate's Name input; (b) fill a valid plate, press Enter on Make it a part, assert focus is the new plate's row (its Edit button) in the Sketch list, not BODY; (c) the same for Draw a member; (d) Cancel and Take out leave focus on Draw a plate; (e) New from scratch: focus lands on Customer, and after Start drawing focus is on Draw a plate.
- [ ] **Step 2: Run them.** Expected: FAIL (BODY or toolbar button).
- [ ] **Step 3: Implement**: an effect keyed on the open editor that focuses its first field when it opens and, when it closes, focuses the part's row (made or updated) or the button that opened it (cancelled or taken out).
- [ ] **Step 4: Run** the new tests and `packages/app/test/app.sketch.browser.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "QA A11Y-01: focus goes into an editor and comes back out to the part".

### Task 4: Tabs, headings, errors and news are announced (A11Y-02)

Evidence: the seven side-panel tabs are plain buttons (open one only by colour); Measure has no aria-pressed; no headings on any screen; the build error has no role; nothing is announced after Make it a part.

**Files:**
- Modify: `packages/app/src/main.tsx`, `packages/app/src/sketch.tsx`, `packages/app/src/member.tsx`, `packages/app/src/style.css`
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the failing tests**: `getByRole('tablist')` holds the seven tabs and `getByRole('tab', { selected: true })` is the open one; `getByRole('button', { name: 'Measure', pressed: true })` after turning it on; `getByRole('heading', { level: 1 })` names the app and each panel has an h2; a forced build error (a coffee table given an unknown setting, as the QA did) shows in `getByRole('alert')`; after Make it a part `getByRole('status')` reads "Plate 1 is now a part" (the part's own name).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**: `role="tablist"`, `role="tab"` and `aria-selected` on the side-panel tabs plus an underline on the open one (not colour alone); `aria-pressed` on Measure; a visually hidden h1 and an h2 per panel; `role="alert"` on the error paragraph; one `role="status"` line for "<name> is now a part", "<name> updated", "<name> taken out".
- [ ] **Step 4: Run** the new tests and every app browser file that clicks tabs by name (app.browser, app.edit, app.sketch, app.keep), one at a time. Expected: PASS.
- [ ] **Step 5: Commit** "QA A11Y-02: tabs, headings, errors and news are announced".

### Task 5: Contrast in the dark look and on the PASS tag (A11Y-03)

Evidence: dark look, white on #2bb8e4 is 2.31:1 on the open tab, plane buttons, Make it a part and Save; light PASS tag #2e7d32 on #e3f1e4 is 4.39:1 (11 px bold needs 4.5).

**Files:**
- Modify: `packages/app/src/style.css`
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the failing test** `every accent button and the PASS tag pass 4.5:1 in both looks`: in light and dark, for every visible `button.on`, `button.primary` and `.badge.good` / PASS tag, compute the WCAG ratio from the computed colour and background and assert `>= 4.5`.
- [ ] **Step 2: Run it.** Expected: FAIL in dark (2.31) and on the light PASS tag (4.39).
- [ ] **Step 3: Implement**: in the dark look, dark lettering on the same accent blue for `button.on` and `button.primary`; darken `--good` (or lighten `--goodbg`) so the PASS pair is at least 4.5:1, keeping it green.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** "QA A11Y-03: dark lettering on the blue in the dark look; the PASS tag passes".

### Task 6: Single-letter keys can be turned off (A11Y-04)

Evidence: with focus on the Measure button, pressing d switches the look; no way to turn single-letter keys off (WCAG 2.1.4).

**Files:**
- Modify: `packages/app/src/main.tsx` (the window keydown handler and the Keys sheet)
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the failing test**: open the Keys sheet, turn "Single-letter keys" off, close it, focus a button, press d, assert `data-theme` is unchanged; reload and assert the switch is still off.
- [ ] **Step 2: Run it.** Expected: FAIL (no switch).
- [ ] **Step 3: Implement**: a "Single-letter keys" on/off switch in the Keys sheet, on by default, remembered in localStorage as Dark is, read in the handler. Do not ignore keys on buttons (after a click focus stays on the button).
- [ ] **Step 4: Run** it and the existing keys tests in app.browser.test.ts. Expected: PASS.
- [ ] **Step 5: Commit** "QA A11Y-04: single-letter keys can be turned off".

### Task 7: Bigger tree targets and readable sketch sizes (A11Y-05, A11Y-06)

Evidence: the tree's open arrow is 12.5 x 13 px and the eye 20 x 14 px, 3 px apart (WCAG 2.5.8 asks 24 x 24). The sketch's size text is about 7 to 8 screen px on any plate, because its font size follows the plate, not the screen.

**Files:**
- Modify: `packages/app/src/style.css` (`.browser .caret`, `.browser .eye`), `packages/app/src/sketch.tsx` (the sketch view's font size)
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the failing tests**: every `.browser .caret` and `.browser .eye` box is at least 24 x 24; on a 4 x 4 plate and on a 48 x 4 plate, every sketch size label's rendered font size (`getScreenCTM().a * font-size`) is at least 11 px.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**: `min-width` and `min-height` 24px with centred content on the caret and eye; set the sketch text size from the viewBox so it renders at 12 screen px.
- [ ] **Step 4: Run** them and app.sketch.browser.test.ts. Expected: PASS.
- [ ] **Step 5: Commit** "QA A11Y-05, A11Y-06: tree targets 24 px, sketch sizes readable".

### Task 8: Settings by plain name, with the default in use (UX-05)

Evidence: the coffee table's Parameters show code names (kind, L, D, H, legs, top_wood, top_t, lower, low_z, stretcher_z, finish, color); L, D, H and lower show "default" with no number because params.tsx reads `defaultBySize` only by `params.size` while the leg table keys it by kind; help text runs 7 to 10 lines.

**Files:**
- Modify: `packages/cli/src/templates.ts` (a `label` per setting in ParamInfo), `packages/app/src/params.tsx` (show the label, code name in the tooltip, the default in use, help folded)
- Test: `packages/app/test/app.access.browser.test.ts`; a unit test in `packages/cli/test/cli.test.ts` (where `describeTemplates()` is already tested) for "every setting of every template has a plain label"

**Interfaces:**
- Produces: `ParamInfo.label: string` (required), and the key `defaultBySize` is looked up by: the parameter the template names in a new optional `ParamInfo.sizeBy?: string` (default `"size"`).

- [ ] **Step 1: Write the failing tests**: (unit) every template's every ParamInfo has a non-empty `label` that is not its `name` unless the name is already a plain word; (browser) on the Coffee table the Length box is labelled "Length" and shows 48 as the value in use ("48 (coffee default)"), and its help shows one short line with the rest behind a "More" toggle.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**: labels in plain words for every template's settings (Length, Depth, Height, Legs, Top wood, Top thickness, and so on; Claude's call, no construction change); `sizeBy` where a template keys defaults by another setting; params.tsx shows label, tooltip code name, default in use, folded help.
- [ ] **Step 4: Run** them, the cli templates tests and app.edit.browser.test.ts. Expected: PASS.
- [ ] **Step 5: Commit** "QA UX-05: settings by plain name, with the default in use".

### Task 9: Refusals and the save bar say what to fix (UX-04, UX-07)

Evidence: New from scratch with empty boxes says `"customer" must be a non-empty text.`, then `"job"...` one at a time; a hole off the plate shows the refusal but the bar says "Fix the size in red first" with nothing red (also for a missing grain or a duplicate name); Save is disabled with no hint when name or why is empty. UX-07: a design with no parts shows the green "every check passes".

**Files:**
- Modify: `packages/app/src/main.tsx` (New from scratch, the badge), `packages/app/src/sketch.tsx` and `packages/app/src/member.tsx` (the bar), `packages/app/src/params.tsx` (SaveBar)
- Test: `packages/app/test/app.access.browser.test.ts`

- [ ] **Step 1: Write the failing tests**: New from scratch, Start drawing with all three empty: one message "Fill in Customer, Job and Item" and each empty box has `aria-invalid="true"`; a plate with a hole off the plate: the bar reads "Fix the problem above first" and the refusal says how ("move hole 1 or make the plate bigger"); a box refused for its size has `aria-invalid="true"` and a red border; Save disabled shows a title naming what is missing ("Type your name and why to save"); New from scratch, Start drawing, Cancel: the badge does not read "every check passes" (it reads "nothing to check yet").
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** each, in plain words.
- [ ] **Step 4: Run** them, app.sketch and app.keep browser files. Expected: PASS.
- [ ] **Step 5: Commit** "QA UX-04, UX-07: refusals say what to fix; an empty design is not all green".

### Task 10: Errors in plain sentences (M19)

Evidence: a failed save shows "(TypeError: Failed to fetch)"; a failed design list shows only "TypeError: Failed to fetch"; a server 500 with its own words shows "SyntaxError: Unexpected token..." because r.ok is never checked; an empty list shows nothing; a design that fails to build with no unsaved changes leaves the old piece on screen.

**Files:**
- Modify: `packages/app/src/main.tsx`
- Test: `packages/app/test/app.access.browser.test.ts` (use `page.route` to abort or answer `/api/designs` and `/api/save`)

- [ ] **Step 1: Write the failing tests**: abort `/api/designs`; answer it 500 with plain text; answer it `[]`; abort a save; load a design that passes checks but fails to build. Assert no "TypeError" or "SyntaxError" text, a plain sentence that says what to do ("Ivaldi CAD cannot reach its server. Start it again; your unsaved changes are still on this page."), the server's own words on a 500, an empty-list sentence, and no piece pixels on the canvas after the failed build.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**: check `r.ok` and show the server's words; the plain sentences; clear the viewer on a failed build.
- [ ] **Step 4: Run** them and app.browser.test.ts. Expected: PASS.
- [ ] **Step 5: Commit** "QA M19: errors in plain sentences, with what to do".

### Task 11: The page bundle carries core once (L16)

Evidence: app.js is about 940 KB with 256 KB of core including all 12 template files, because main.tsx, sketch.tsx and member.tsx import from the core index, which re-exports every template; worker.js carries core again. The comment in main.tsx saying the page carries none of the build code is wrong.

**Files:**
- Modify: `packages/app/src/main.tsx`, `sketch.tsx`, `member.tsx`, `params.tsx`, `boxes.tsx` (imports from core's own files: units, design, drawn, stock, catalogue, outlines, sketch-face), the main.tsx comment, `tests/speed-limits.test.ts` (app.js cap)

- [ ] **Step 1: Write the failing test**: lower the app.js cap in `tests/speed-limits.test.ts` to 750_000 and add an assertion, from esbuild's metafile, that no `packages/core/src/templates/` file is in app.js.
- [ ] **Step 2: Run** `node --test tests/speed-limits.test.ts`. Expected: FAIL (about 940 KB; templates present).
- [ ] **Step 3: Implement**: import from core's own files, not the index; correct the comment.
- [ ] **Step 4: Run** it, the build, every app browser file one at a time, and the four type checks. Expected: PASS.
- [ ] **Step 5: Commit** "QA L16: the page bundle carries core once".

### Task 12: Report and records

- [ ] Mark each finding fixed in `docs/qa/2026-12-12-qa-report.md` (section 3 and the fix log) with its test file.
- [ ] Commit "QA Round B: report and fix log".
