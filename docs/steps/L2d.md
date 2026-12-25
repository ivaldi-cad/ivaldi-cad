# L2d Two designs with one version number, everywhere else

- **State:** to do
- **Parent:** L2
- **Added:** 2026-12-25
- **When done:** Every place that shows or takes a version says which of two designs with that number it means. An approval, a correction or a customer change goes to the very design it was given for, also when another design in the record has the same version.
- **Proof:** A test puts two designs called v2 in one record. An approval and a correction of either one, by command, are taken, say which of the two they are for, and add no second copy of the design. A design that is not in the record and has a version that is taken is still refused.
- **Size:** small
- **Waits for:** L2b
- **Lane:** Engine
- **Files:** `packages/server/src/journal.ts`, `packages/cli/src/index.ts`, `packages/server/src/server.ts` (`linkedJobRecord`), `packages/app/src/save.ts`, the new screen's Save
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building L2b. `recordDesign` takes the design that was recorded last and refuses the other one, though that one is in the record too. Nothing is lost: it is refused in words. L2b left `journal.ts` alone, as two other pull requests stood in it.
- **Jobs:**
  - [ ] `recordDesign` finds a design that is in the record by its contents, so either one can be approved or corrected.
  - [ ] The answer to an approval, a correction or a customer change says which of the two designs it was for: who recorded it, when, and its mark. What changed is measured from the version it came from, not from the other design.
  - [ ] `ivaldi history` does not say CHANGED, the word for a record somebody edited, and does not end with an error, when two designs share a version. It gives the mark of each. While they share one, the page is not told of a version that came in between either (`linkedJobRecord`): it is again.
  - [ ] The page's Save shows the words of `sameVersion`. The server sends them already, and `save.ts` drops them. Found in the review of L2b.
  - [ ] A command that picks the next free version sees every design file of the item in the folder, also one with a name somebody gave it. Since L2b it sees the names the commands and the library give.
