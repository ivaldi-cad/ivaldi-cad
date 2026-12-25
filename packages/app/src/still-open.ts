// What is still open about a job after a save or a shop run (step S4, B1): a backup that was missed, by job, and a job record
// nobody could confirm, by saved version and run folder. Each is a line of its own in this browser, so no two pages of the app
// write over each other's, and none is lost while the page is closed.
import type { SaveFor } from "./save.ts";

export interface BackupAnswer { ok: boolean; message: string }
export type Open = { key: string; kept: boolean } & ({ kind: "backup"; why: string } | { kind: "record"; dir: string });
type Job = Partial<SaveFor> | undefined;

const AT = "ivaldi.open.", CHANGED = "ivaldi-open";
/** Those this browser could not keep: they are said until the page closes. */
const unkept = new Map<string, string>();
/** One name for a job, however it is spelled, as its record on the server has it. */
const backupKey = (job: Job) => AT + JSON.stringify(["backup", `${job?.customer} ${job?.job}`.toLowerCase()]);

function put(key: string, text: string): void {
  try { localStorage.setItem(key, text); unkept.delete(key); } catch { unkept.set(key, text); }
  dispatchEvent(new Event(CHANGED));
}
export function settle(key: string): void {
  unkept.delete(key);
  try { localStorage.removeItem(key); } catch { /* nothing kept */ }
  dispatchEvent(new Event(CHANGED));
}
/** What a save or a run said of the job's backup. Only the words of a copy that was really made settle a missed one: with no backup folder the answer is ok as well, and nothing was copied. */
export function heardBackup(job: Job, backup: BackupAnswer | undefined): void {
  if (backup?.ok === false) put(backupKey(job), backup.message);
  else if (backup?.ok && /^(Backed up|The backup at) /.test(backup.message)) settle(backupKey(job));
}
export const notRecorded = (saved: string, dir: string) => put(AT + JSON.stringify(["record", saved, dir]), "");

/** What is open about this version and its job, and nothing of any other. */
export function stillOpen(job: Job, saved: string | undefined): Open[] {
  if (!saved) return [];
  const all = new Map(unkept);
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(AT)) all.set(key, localStorage.getItem(key)!); } catch { /* only what this page holds */ }
  return [...all].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([key, why]): Open[] => {
    const kept = !unkept.has(key);
    if (key === backupKey(job)) return [{ key, kept, kind: "backup", why }];
    const at = AT + JSON.stringify(["record", saved]).slice(0, -1) + ",";
    return key.startsWith(at) ? [{ key, kept, kind: "record", dir: JSON.parse(key.slice(AT.length))[2] }] : [];
  });
}
/** Calls back whenever the list changed, here or in another page of the app. */
export function onStillOpen(then: () => void): () => void {
  const on = [CHANGED, "storage"];
  for (const e of on) addEventListener(e, then);
  return () => { for (const e of on) removeEventListener(e, then); };
}
