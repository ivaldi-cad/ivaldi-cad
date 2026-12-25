# L2a Keep simultaneous job record entries when sync replaces a file

- **State:** to do
- **Parent:** L2
- **Added:** 2026-12-25
- **When done:** Sharing job records preserves both computers' entries even when the sync program keeps only the last file for each name.
- **Proof:** Start two offline folders with the same chain. Append on each computer, sync in both orders by replacing matching filenames and restore a backup. Each history shows the start once and both new entries, and each file verifies.
- **Size:** medium
- **Waits for:** L2, 2.47
- **Lane:** Engine
- **Files:** `packages/server/src/journal.ts`, its tests and the folder settings
- **Builds:** Worker
- **Checks:** Tester
- **From:** Found in L2. A lock in a synced folder only reaches the other computer after sync. Step 2.47 can find a conflict copy, but no reader can recover a line the sync program discarded. Until this is done, share designs only and keep active data and backups separate on each computer.
- **Jobs:**
  - [ ] Give each writer its own append-only file for each shared job. Keep the writer identity outside the synced folder. Keep earlier files where they are and continue reading every chain.
  - [ ] Preserve both sets of files through backup and restore. Test a cloned data folder and a new computer taking over after a loss.
