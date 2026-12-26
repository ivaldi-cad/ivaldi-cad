# GP3g A change behind a package's index finds the heavy tests that feel it

- **State:** done
- **Parent:** GP3f
- **Added:** 2026-12-25
- **Finished:** 2026-12-26
- **When done:** A ready pull request that changes a file behind a package's `src/index.ts` runs the heavy tests that take that package in through its index, as far as the 10 minutes reach, the quickest first. Today it runs only heavy tests that import or name the changed file itself.
- **Proof:** A test that fails first: a change to `packages/brep/src/step-in.ts` touches `packages/brep/test/step-in.test.ts`. The time the part takes on the last ten merged pull requests, before and after. What no longer fits is still named on the run's page. By the weights, on the last ten merged pull requests: five filled up from 10, 85, 378, 486 and 568 seconds of heavy tests to 580 to 592, one went from 596 to 599, and four stayed as they were. No part goes past the 10 minutes. The table is in the pull request.
- **Size:** small
- **Waits for:** GP3f
- **Lane:** Commands
- **Files:** `tools/changed.mjs`, `tests/changed.test.mjs`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building GP3f, by its review on 25 December 2026. Of the 122 heavy test files these 30 take in nothing of our program but a package's index, so a fault behind it shows first in the merge line: `packages/app/test/next.mouse.browser.test.ts`, `packages/app/test/next.never-lost.browser.test.ts`, `packages/app/test/next.rules.browser.test.ts`, `packages/app/test/next.shop.browser.test.ts`, `packages/brep/test/errors.shapes.test.ts`, `packages/brep/test/many-holes.test.ts`, `packages/brep/test/step-in.test.ts`, `packages/cli/test/shop-async.test.ts`, `packages/cli/test/shop-run.test.ts`, `packages/drawings/test/cover.test.ts`, `packages/drawings/test/platform-bed-set.test.ts`, `packages/geom/test/bar-gussets.test.ts`, `packages/geom/test/vanity-checks.test.ts`, `packages/mcp/test/progress.test.ts`, `packages/mcp/test/solid-tools.test.ts`, `packages/render/test/case-goods-render.test.ts`, `packages/render/test/case-goods-tops-render.test.ts`, `packages/render/test/glb-render.test.ts`, `packages/render/test/looks-presets-staged.test.ts`, `packages/render/test/looks-presets.test.ts`, `packages/render/test/mattress-live-edge.test.ts`, `packages/render/test/queue-watchdog.test.ts`, `packages/render/test/render-ends.test.ts`, `packages/render/test/render.test.ts`, `packages/render/test/shadow-floor.test.ts`, `packages/render/test/slat-shadow-band.test.ts`, `packages/render/test/wood-looks.test.ts`, `packages/server/test/errors.e41.test.ts`, `packages/solver/test/errors.e51-proof.test.ts`, `packages/solver/test/errors.e55-repeats.test.ts`
