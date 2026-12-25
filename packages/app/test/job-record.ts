// Where a job's record is in a test's data folder: this computer's own file for the job, "<job>~<mark>.jsonl" (step L2a).
import fs from "node:fs";
import path from "node:path";

/** Its place in the data folder. Ask once there is an entry. */
export function recordOf(data: string, job: string): string {
  const own = (fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => path.basename(f).startsWith(`${job}~`) && f.endsWith(".jsonl"));
  if (own.length !== 1) throw new Error(`${own.length} records of this computer for "${job}"`);
  return own[0]!;
}
