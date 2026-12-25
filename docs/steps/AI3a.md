# AI3a Check results give the shop's own stock length

- **State:** done
- **Parent:** AI3
- **Added:** 2026-12-24
- **Finished:** 2026-12-25
- **When done:** The stock length in a check agrees with the limit used to cut the part.
- **Proof:** Change the stock length to 240 inches, run the checks on a bed and read the expected length in R16. Both ways of writing the length agree. Switch back and check again.
- **Size:** small
- **Waits for:** AI3
- **Lane:** Commands
- **Files:** `packages/geom/src/checks.ts`, `packages/geom/test/shop-rules-checks.test.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Found in K1. With stock set to 240 inches the check says "steel within 240 (24 ft)". The words in brackets still give the old length. The screen and the command both read that result.
- **Jobs:**
  - [x] See the wrong length in a test before the fix
  - [x] Read the length both ways from the same shop rule
