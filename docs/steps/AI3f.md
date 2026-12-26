# AI3f A rule code with a space nobody can type is refused

- **State:** done
- **Parent:** AI3
- **Added:** 2026-12-26
- **Finished:** 2026-12-26
- **When done:** A code with a space inside it that is not the plain one is refused as the shop's file loads, so every code can be typed as it is shown.
- **Proof:** A made-up shop's file with a no-break space inside the code "CG 1" is refused with the line. Today it loads, it looks the same as the plain one on the screen, and typing it to approve a change is refused; only pasting it works.
- **Size:** small
- **Waits for:** AI3e
- **Lane:** Commands
- **Files:** `packages/core/src/rules/load.ts`, `packages/core/test/rules-load.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Found while building AI3e, 26 Dec 2026, which refuses such a space round a code and not inside it. Text copied from a document or a web page can hold one.
- **Jobs:**
  - [x] Refuse it in the one check all the codes go through (`checkCode`), with a test seen red first
