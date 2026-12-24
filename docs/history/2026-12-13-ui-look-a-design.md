> **History, not a plan. Do not work from this page.** `PLAN.md` is the only file that sets the order of work (Dave, 24 Dec 2026). The screen described here (look A, Workshop, the ribbon) is replaced and is not the target.

# The screen made first-rate: look A (WORKLIST H0)

13 Dec 2026. Claude's design, under Dave's 13 Dec direction ("make the UI awesome too!"; "harder, faster, stronger, and without my input"; DECISIONS). It follows app QA Round B (accessibility, narrow windows, plain words), which must be merged first: this pass keeps every Round B guarantee and builds on its roles, focus and contrast.

## 1. Why, and what good looks like

The app works, but it looks like a form, not a CAD program. In screenshots of 12 Dec at 1400 x 900:
- the header wraps at 1400 wide (Keys falls to a second row) and mixes a typewriter face with the sans;
- the tools are two rows of plain text buttons with tiny group words under them, nothing to scan by shape, and the 3D view loses 150 px to them;
- the view cube is a drawn box plus a grid of six text buttons that hides part of the view;
- the timeline is a row of small grey chips, easy to miss;
- what happened after a click (made a part, saved, refused) is a word somewhere in a panel.

END-RESULT's look A is the target: the Ivaldi mark and the job across the top, a ribbon of tools with an icon over each word in tabs, the parts tree with the checks under it on the left, the 3D view with a view cube and a view bar, tabs on the right, the timeline at the bottom. Good means:
- **It reads at a glance**: one row of header, one row of ribbon, the 3D view as large as it can be; the tool you want found by its picture and its word.
- **One design language** in light and dark: one sans face for everything people read, figures that line up in columns (tabular numbers), one spacing scale, one corner radius, one shadow, one accent (the Gerarden blue).
- **It answers every action**: a short note bottom-left ("Plate 1 is now a part", "Saved as v3"), a press state on every button, a busy mark while the model builds.
- **Fast to drive**: a search box (Ctrl+K, or the spacebar in the 3D view) finds any tool by name (Dune 3D and Blender, `docs/best-of-cad.md` 1.14).
- **Nothing lost**: every tool, key, role, focus rule and contrast ratio from Round B and before still holds; tests change only where a tool moved (they open its ribbon tab first).

Not in this pass: new CAD features, the tablet shop view (H1), the phone viewer (H2), renders' look.

## 2. Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | Restyle in place: tokens, spacing and icons on today's layout | Quick, but keeps two rows of tools and the wrapping header; not look A |
| B | **Look A in steps**: tokens and type first, then the header, the ribbon, the view cube and view bar, the side panels, the timeline, feedback notes, search; each step its own task with a browser test and before and after screenshots | **Chosen**: each step ships, and a reviewer can reject one without the others |
| C | A new UI kit or icon library | An outside library is outside software (Dave's yes, CLAUDE.md). Icons are drawn here as a small SVG set |

## 3. The design

**Tokens** (style.css `:root` and the dark set): spacing 4, 8, 12, 16, 24, 32; radius 6 (controls) and 10 (floating panels); one shadow per level (raised, floating); type: the UI sans (`--ui`: system-ui stack, Segoe UI Variable on Windows) at 13 px for controls and 12 px for labels, `font-variant-numeric: tabular-nums` wherever sizes and counts show; the mono face only where a code or id is meant (none on screen by default). The condensed display face stays for the Ivaldi mark only. Colours stay as Round B left them (its contrast tests must still pass).

**Header (one row, 44 px)**: the Ivaldi mark; the design picker; the job line (customer, piece, version) in the ink colour; the checks badge (pass, fail, nothing to check yet); then, right-aligned, Save version, search, theme and keys as icon buttons with words in their tooltips and accessible names. At 683 px wide the job line and maker line hide (Round B's rule), never wrapping to a second row.

**Ribbon (one row, about 64 px)**: tabs Design, Sketch, Inspect, Shop, Render (look A's Present is Render here until its tools exist). Each tool an icon (20 px, 1.5 px stroke, drawn in `packages/app/src/icons.tsx` as plain SVG) over its word (12 px), at least 44 px wide, grouped with a thin rule and the group's name in small capitals. Today's tools go where look A puts them: Design (Show, X-ray, Explode with its slider), Sketch (Draw a plate, Draw a member, and New sketch when D2 lands), Inspect (Measure, Section, Sizes), Shop (Make shop files), Render (Working view, Quick view, Approval renders). The tab in use is remembered per session; a tool's keyboard key opens its tab. Every tool keeps its accessible name, so tests and screen readers still find it by its word.

Built 13 Dec (step 3): every tool shows at once in one row, groups named underneath, since all of today's tools fit at 1400 px; the tabs come back when they no longer fit (DECISIONS). The ribbon never repeats a side tab: Parameters, Checks and the Cut list are opened from their tabs only (13 Dec critique, done in the first H0 PR: the same thing in two places made people wonder whether they differ).

**3D view**: a new view cube, drawn in the view's own canvas corner: its six faces clickable (and its edges and corners for the in-between views), hover lit, labelled Front, Back, Left, Right, Top, Bottom, turning with the camera; no button grid. A view bar bottom centre on glass: Home, Fit, Iso, Front, Top, Side, then Orbit and Pan as modes, as icon buttons with names. A soft contact shadow under the piece and a faint floor grid in inches (off in Quick view), so the piece sits on something.

**Left panel**: the parts tree as today (show, hide, isolate), Round B's 24 px targets, the assembly counts as quiet figures, and under it **Checks**: the pass and fail counts and the failing rules, each a link to its parts (look A: "the parts tree with the checks under it").

**Right panel**: Round B's tabs with the underline; section headings; form rows on one grid (label column 9rem), size boxes right-aligned with tabular figures, units shown once in the heading; primary action bottom-right in the panel footer, Cancel beside it, the save bar as one strip.

**Timeline (bottom, 40 px)**: each step a chip with its kind's icon (template, plate, member, later sketch and feature) and its name; the one being edited raised; versions on the right with What changed; a thin rule above.

**Feedback**: one note area bottom-left over the view (the Round B `role=status` line, styled): a note slides in for 4 s for made, updated, taken out, saved and refused-to-save; errors stay until closed. Buttons show hover and press (80 ms), a visible 2 px focus ring in the accent, a busy line under the header while the worker builds.

**Search** (Ctrl+K, or the spacebar with the 3D view in focus): a box over the view lists every tool by its word and its key, filtered as you type; Enter runs it (opening its tab), Escape closes. Obeys Round B's single-letter keys switch for the spacebar.

## 4. Tests

Per step, before its change (failing first): header in one row at 1400 x 900 and 683 x 728 (no element below the first row's bottom); every ribbon tool has an icon and its word, and is reached by its name after opening its tab; the view cube's Front face sets the front view (camera direction) and the view bar's Fit frames the piece (Round B's edge-pixel test); the timeline chips carry their kind icon; a note appears after Make it a part and goes after 4 s; Ctrl+K finds "Measure" and Enter turns Measure on; all Round B access tests and contrast tests still pass in both looks; the page bundle stays within its limit.

Screenshots before and after, light and dark, 1400 x 900 and 683 x 728, in `docs/ui/2026-12-13/` (PNG at scale 1), committed with the last task.

## 5. Calls made here (for DECISIONS)

Look A in steps; our own SVG icons, no icon library; Render stands in for Present; the ribbon tab remembered per session; the spacebar search only with the 3D view in focus; a contact shadow and floor grid in the working view only; notes for 4 s, errors until closed.

## Carried from app Round B (13 Dec 2026, its final review's non-blocking findings)

H0 rewrites the code these live in, so each is fixed there, test first.

1. **"?" obeys the letter-keys switch.** With single-letter keys turned off (QA A11Y-04), "?" still opens the keys list (`packages/app/src/main.tsx`, the key handler). WCAG 2.1.4 covers punctuation and symbols too, so "?" goes off with the letters; the Keys button stays.
2. **The side-panel tabs move with the arrow keys.** The tablist has `role="tab"` buttons but no arrow keys: Left and Right (and Home, End) move between tabs, only the open tab is in the Tab order (the WAI-ARIA tabs pattern).
3. **A template list that fails to load says so.** `fetch("/api/templates")` swallows a failure, so the New list is simply empty. Say it in plain words with a Try again, as the code standard asks (errors never swallowed).
4. **No fixed waits in the app's browser tests.** Twelve `waitForTimeout` calls (app.access 6, app 4, app.sketch 2) wait a fixed time; each waits for the thing it needs instead, so a slow computer neither fails them nor makes them slow.
