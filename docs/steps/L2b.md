# L2b Two designs with one version number in the record

- **State:** done
- **Parent:** L2
- **Added:** 2026-12-25
- **Finished:** 2026-12-25
- **When done:** A command and the library give the same answer when two designs share a version in the job record.
- **Proof:** A test in `library-commands.test.ts` puts two designs called v2 in one record and a third in a file only. A set, an override and a library save from each one are taken. Each new version names the very design it came from, all three give the same words, no design is recorded twice, and the files stay byte for byte.
- **Size:** small
- **Waits for:** L2, L2a
- **Lane:** Engine
- **Files:** `packages/cli/src/index.ts` (one place), `packages/server/src/library.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building L2. The command refuses a change from either one, the library takes it.
- **Jobs:**
  - [x] Chosen: both are kept. The record knows a design by its contents (its sha256), and the new version holds that of the design it came from, so neither can be taken for the other. Step L2 already promises that a person can go on with either copy.
  - [x] `recordSource` in `packages/server/src/library.ts` decides it, for set and every command that saves through it, for override and for the library.
  - [x] The answer names each design of that version by who recorded it, when, and its mark, and says which one the new version comes from. By command it is also `sameVersion` in the JSON.
  - [x] A new version is still never given a number that another design has.
