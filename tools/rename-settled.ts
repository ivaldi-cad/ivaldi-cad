// Rename that waits out a file held for a moment (tests/rename-retry.test.mjs). On Windows a
// virus scanner or the search indexer can hold a file it has just seen, and renaming the
// folder it is in then fails with EPERM, EBUSY or EACCES. Only those are retried.
import fs from "node:fs";

const HELD = new Set(["EPERM", "EBUSY", "EACCES"]);

export function renameSettled(from: string, to: string, o: { rename?: (a: string, b: string) => void; waitMs?: number; tries?: number } = {}): void {
  const rename = o.rename ?? fs.renameSync, wait = o.waitMs ?? 250, tries = o.tries ?? 40; // about 10 s in all
  for (let i = 1; ; i++) {
    try { rename(from, to); return; } catch (e) {
      if (i >= tries || !HELD.has((e as NodeJS.ErrnoException).code ?? "")) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
    }
  }
}
