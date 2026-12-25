// Records a design version, a shop correction, a customer change or a
// customer approval in the job journal, and prints a job's history (Dave
// 2026-12-08, "capture data now"). The journal stays on this computer:
// data/journal/ (or IVALDI_DATA), which git ignores. Never put money in it.
// Usage: node tools/record.ts <design|correction|customer-change|approval> <design.json> --by "Name" --why "..." [--set "<approval PDF file name>"]
//        node tools/record.ts history <job name | design.json>
//        node tools/record.ts backup   (copies every job record to the company Drive; each entry is also copied as it is made)
// Example: node tools/record.ts correction fixtures/beds/king.design.json --by Brandon --why "Footboard posts 1/8 short"
import fs from "node:fs";
import { Refusal, solidsNotCheckedNamed, type Design } from "@gerarden-cad/core";
import { onlyIfBuilt, solidsLeftOut } from "../packages/server/src/solids.ts";
import { backupAll, backupDir, changeText, dataDir, history, jobName, recordChange, recordCheck, recordDesign, type Change, type Entry } from "../packages/server/src/journal.ts";

const USAGE = 'Usage: node tools/record.ts <design|correction|customer-change|approval> <design.json> --by "Name" --why "..." [--set "<approval PDF file name>"]\n       node tools/record.ts history <job name | design.json>\n       node tools/record.ts backup';
const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const by = opt("--by"), why = opt("--why"), set = opt("--set");
const [kind, target] = args;
if (kind === "backup" && args.length === 1) {
  const to = backupDir(dataDir());
  if (!to) { console.log("This data folder has no backup folder (IVALDI_BACKUP is off, or IVALDI_DATA points elsewhere)."); process.exit(0); }
  const r = backupAll(dataDir(), to);
  console.log(`Copied ${r.copied} job record${r.copied === 1 ? "" : "s"} to ${to}.`);
  for (const f of r.failed) console.error(f);
  process.exit(r.failed.length ? 1 : 0);
}
if (!kind || !target || args.length > 2) { console.error(USAGE); process.exit(2); }

const KINDS = ["design", "correction", "customer-change", "approval", "history"];
if (!KINDS.includes(kind)) { console.error(`"${kind}" is not something this records.\n${USAGE}`); process.exit(2); }
const readDesign = (f: string) => {
  if (!fs.existsSync(f)) throw new Refusal(`There is no file called "${f}".`);
  try { return JSON.parse(fs.readFileSync(f, "utf8")) as Design; } catch { throw new Refusal(`"${f}" is not a readable design file (it is not JSON).`); }
};

function summary(e: Entry): string {
  const d = e.data as Record<string, unknown>;
  const changes = (d.changes as Change[] | undefined) ?? [];
  const listed = changes.length ? `; ${changes.length} change${changes.length > 1 ? "s" : ""}: ${changes.slice(0, 3).map(changeText).join(", ")}${changes.length > 3 ? ", ..." : ""}` : "";
  switch (e.kind) {
    case "design": return `${"changes" in d ? "new version" : "first version"}${listed}`;
    case "check": {
      const left = d.notChecked ? solidsNotCheckedNamed(d.notChecked as string[], d.whyNotChecked as Record<string, string> | undefined) : "";
      return d.result === "fail" ? `FAIL: ${d.refusal ?? (d.failed as { rule: string; name: string }[]).map((c) => `${c.rule} ${c.name}`).join(", ")}${left && `; ${left}`}`
        : `${String(d.result).toUpperCase()}, ${d.parts} parts, ${(d.checks as unknown[]).length} checks${left && `, ${left}`}`;
    }
    case "output": return `${(d.files as unknown[]).length} files`;
    case "approval": return `${d.set ? `set "${d.set}"` : "approved"}${listed}`;
    default: return "since" in d ? (listed.slice(2) || `no change since ${d.since}`) : "first recorded version";
  }
}

try {
  if (kind === "history") {
    const job = target.endsWith(".json") ? jobName(readDesign(target)) : target;
    const h = history(job);
    if (!h.length) { console.log(`Nothing recorded for "${job}".`); process.exit(0); }
    console.log(`${job}: ${h.length} entries`);
    for (const e of h) console.log(`  ${new Date(e.at).toLocaleString("en-US")}  ${e.kind.padEnd(15)} ${e.item} ${e.version}  by ${e.by}: ${e.why}  (${summary(e)})`);
  } else {
    if (!by || !why) { console.error(`Give --by "Name" and --why "the reason".\n${USAGE}`); process.exit(2); }
    const design = readDesign(target);
    if (kind === "approval") await onlyIfBuilt(design); // an approval lets it out
    // The design version first; a new version also gets its check recorded.
    const r = recordDesign(design, { by, why });
    if (kind === "design") {
      console.log(r.recorded ? `Recorded ${r.entry.item} ${r.entry.version} (${summary(r.entry)}).`
        : `Already recorded: ${r.entry.item} ${r.entry.version} on ${new Date(r.entry.at).toLocaleString("en-US")}. Nothing written.`);
    } else {
      const e = recordChange(kind as "correction" | "customer-change" | "approval", design, { by, why, ...(set ? { set } : {}) });
      console.log(`Recorded ${e.kind} for ${e.item} ${e.version} (${summary(e)}).`);
    }
    if (r.recorded) { await solidsLeftOut(design); console.log(`Check: ${summary(recordCheck(design, by))}.`); }
  }
} catch (err) {
  if (err instanceof Refusal) { console.error(err.message); process.exit(2); }
  throw err;
}
