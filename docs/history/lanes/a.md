> **History, not a plan. Do not work from this page.** `PLAN.md` is the only file that sets the order of work (Dave, 24 Dec 2026). The screen described here (look A, Workshop, the ribbon) is replaced and is not the target.

# Lane A: Shell and ship

Status file for this lane (15 Dec 2026, from the V1 plan). Only this lane writes here; the coordinator reads it and keeps `STATUS.md` and `docs/WORKLIST.md`.

**Owns:** `packages/app/src/main.tsx` and `panels/`, `style.css`, icons, menu, search, params, `.github/`, `packages/desktop/`

| Item | PR | State | Note |
| --- | --- | --- | --- |
| LA1 split main.tsx into panels, one registry line per tool | | waiting on the sketch tools PR | main.tsx is 1085 lines |
| LA2 split style.css, add these lane files | | in progress | |
| LA3 split the slowest test files, weigh the shards | | not started | |

Item ids here are V1-plan ids with an L in front (LA1 is V1-PLAN item A1), so they never match a WORKLIST.md id. Update the row in the same PR that changes it.
