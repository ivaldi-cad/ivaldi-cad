# Golden sweep, 15 Dec 2026 (lane E, item E5)

Ran every `*.private.test.ts` file (34 files) against the private goldens, from a cloud box, on main at the time of PR 88.
Result: **166 tests, 163 passed, 2 failed, 1 skipped.** No golden was re-blessed and no golden file was touched.

## Per golden (body boxes and cut lists)

All 14 goldens in `goldens/MANIFEST.json` pass their body, cut list, laser and hardware tests (13 rebuilt, plus the dropped shelving one still checks as dropped). No body or cut list differs from Fusion on any type: beds, case goods, consoles, wall panels, bars, kitchens, cabinets.

## Second run, with CI's tools (ezdxf 1.4.5, pypdf 7.2.0, a headless Chromium)

The first run failed 16 tests, all because this box lacked the tools CI has: an older pypdf, no ezdxf, no browser for the cover. With the pinned versions from `tools/requirements.txt` and a browser, **166 tests: 163 passed, 2 failed, 1 skipped.**

| Left | Where | Cause |
| --- | --- | --- |
| 2 fail | `mcp/test/e2e.private` (a king bed and a console through the tools to shop files and a render) | Blender 4.5 is not installed here. |
| 1 skip | precedents test | No `precedent.py` in the private copy, named in the run as before. |

Every drawing, laser, cover and saw list golden matches. No golden was re-blessed.

## What this means for E7 (fix the first golden miss)

There is no confirmed miss, so nothing to fix. The only unproven path is the Blender render inside those two end-to-end tests; CI has Blender but runs only public fixtures, so it does not prove the private end-to-end tests: they must be run where Blender and the private data are both present before E7 closes. E19 (the final run) needs zero skips, so the precedents skip still has to be settled then.
