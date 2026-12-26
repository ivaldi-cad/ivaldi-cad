# AI3e A rule code with spaces round it is refused when the file loads

- **State:** done
- **Parent:** AI3
- **Added:** 2026-12-26
- **Finished:** 2026-12-26
- **When done:** A number's or a check's code that is blank or has spaces round it is refused as the shop's file loads, so a draft of it can always be approved.
- **Proof:** A made-up shop's file with the code "   " on a number and " R32 " on a check is refused with the line. Today both load, and no typed code ever matches, because what is typed is trimmed.
- **Size:** small
- **Waits for:** AI3c
- **Lane:** Commands
- **Files:** `packages/core/src/rules/load.ts`, `packages/core/src/rules/bends.ts`, `packages/core/src/rules/store.ts`, `packages/core/test/rules-load.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** The review of AI3c, 26 Dec 2026. It found this for the bend table's own code, which AI3c put right. Numbers and checks have had the same fault since AI3.
- **Jobs:**
  - [x] Refuse it for numbers and machines, and for checks, with a test seen red first
