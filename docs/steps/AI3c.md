# AI3c A shop's own bend table

- **State:** done
- **Parent:** AI3
- **Added:** 2026-12-25
- **Finished:** 2026-12-26
- **When done:** Your rule file can hold your own bends, and a bent part's flat is worked out from them, or refused in words when they have no row for that sheet.
- **Proof:** A made-up shop with its own row for 11 gauge gets a flat of the size worked out by hand from that row. A sheet that shop has no row for is refused by its thickness. With our own rules on, no flat changes.
- **Size:** medium
- **Waits for:** AI3a
- **Lane:** Commands
- **Files:** `packages/core/src/bend.ts`, `packages/core/src/bends.json`, `packages/core/src/rules/schema.ts`, `packages/core/src/rules/load.ts`, `packages/core/src/rules/store.ts`, `packages/core/src/flat.ts`, `packages/core/src/flange-part.ts`, `docs/rule-sets.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** The review of AI3, 25 Dec 2026. A bend depends on the shop's own press and tools, so the wrong row makes a part the wrong size. Today a shop's file changes the sheet's thickness but not the bend rows: a sheet within 0.001 in of a built-in row takes our allowance, and any other thickness cannot be bent.
- **Jobs:**
  - [x] The rule file takes bend rows (`docs/rule-sets.md`, section 13), checked when it loads, with who gave them and when
  - [x] A bent part under a shop's own rules uses that shop's rows only, never ours
  - [x] Draft, approve and history show a bend row, as they do a number
