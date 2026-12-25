# L2b Two designs with one version number in the record

- **State:** to do
- **Parent:** L2
- **Added:** 2026-12-25
- **When done:** A command and the library give the same answer when two designs share a version in the job record.
- **Proof:** A test puts two designs with the same version in one record. The command and the library both keep both, or both refuse with the same words that name them.
- **Size:** small
- **Waits for:** L2, L2a
- **Lane:** Engine
- **Files:** `packages/cli/src/index.ts` (one place), `packages/server/src/library.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building L2. The command refuses a change from either one, the library takes it.
