# AI3 Your shop's own rule file, by command

- **State:** in progress
- **Parent:** AI
- **Added:** 2026-12-24
- **When done:** You load your own shop's rules, and every check says pass, fail or not covered, and why.
- **Proof:** A made-up shop's file changes what passes. A drafted rule does nothing until a person approves it, and the change says who and when.
- **Size:** medium
- **Waits for:** 2.8c, 2.10
- **Lane:** Commands
- **Files:** `packages/core/src/rules/load.ts`, `packages/core/src/rules/schema.ts`, `packages/cli/src/index.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [x] Open and load a rule file by command, and say whose rules are on
  - [x] Every check as pass, fail or not covered, with the reason and the parts
  - [x] Draft, approve and history of a rule; the connector has no approve
  - [ ] The app's server, the page and the connector build by the shop's rules too (step AI3b)
  - [ ] A shop's own bend table (step AI3c)
