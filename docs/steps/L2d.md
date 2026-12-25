# L2d Approve or correct one of two designs with one version number

- **State:** to do
- **Parent:** L2
- **Added:** 2026-12-25
- **When done:** An approval, a correction or a customer change goes to the very design it was given for, also when another design in the record has the same version.
- **Proof:** A test puts two designs called v2 in one record. An approval and a correction of either one, by command, are taken, say which of the two they are for, and add no second copy of the design. A design that is not in the record and has a version that is taken is still refused.
- **Size:** small
- **Waits for:** L2b
- **Lane:** Engine
- **Files:** `packages/server/src/journal.ts` (`recordDesign`), `packages/cli/src/index.ts` (`recordCmd`)
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building L2b. `recordDesign` takes the design that was recorded last and refuses the other one, though that one is in the record too. Nothing is lost: it is refused in words. L2b left `journal.ts` alone, as two other pull requests stood in it.
