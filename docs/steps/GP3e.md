# GP3e A style sheet or a type settings file no longer runs the whole suite twice

- **State:** done
- **Parent:** GP3c
- **Added:** 2026-12-25
- **Finished:** 2026-12-25
- **When done:** A ready pull request that changes a style sheet of the app, or a `tsconfig` file at the root, runs the part before the line like any other code. A style sheet touches the heavy tests that open its screen, in the time the tests of the other changed files leave. The merge line, main and the label `full` still run every test.
- **Proof:** Tests that failed first: which tests each of the three sheets touches, read from what loads the sheet and what opens the screen; that they come last in the 10 minutes; that a type error under any of the four `tsconfig` files ends the part red. The tests of the line, of main, of the label `full` and of the check are as they were, and pass. For pull requests 249, 253, 255 and 259 the program now chooses the part, with 8, 16, 30 and 27 heavy test files, each about 10 minutes, where the whole suite is about 120. Those minutes are added up from `tools/test-weights.json`, not timed on GitHub. Not shown: a fault in a sheet that only a test past the 10 minutes sees; the line finds it. The app's bundler reads the root `tsconfig.json` too, and what that does to the built app is also left to the line.
- **Size:** small
- **Waits for:** GP3c
- **Lane:** Commands
- **Files:** `tools/changed.mjs`, `tests/changed.test.mjs`, `CLAUDE.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** the first pull requests under GP3c, 25 Dec 2026: 253 (a style sheet) and 255 (two type settings files) ran the whole suite twice
- **Jobs:**
  - [x] A changed `.css` under `packages/app/src` touches the heavy tests that open the screen it is for: the new one for what `main.tsx` loads, the old one for what `index.html` links, both for a sheet nothing loads
  - [x] Those tests come after the ones the pull request changes, and the ones that import or name a changed file
  - [x] A changed `tsconfig*.json` at the root is known: the part, a draft and documents only check the types by all four
