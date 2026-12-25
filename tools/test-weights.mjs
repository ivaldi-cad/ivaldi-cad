// Writes tools/test-weights.json, the seconds the test files are dealt out by (tools/test-run.mjs shardFiles), from the logs of
// the last three green merge runs (step GP3f). Nobody types a weight for a file main already has.
//   node tools/test-weights.mjs
//
// What a number means: the whole seconds from a file's start to its end on GitHub's machine, as node counts them
// (tools/finished.mjs), printed at the end of each test job (tools/changed.mjs ran). A file that runs alone holds its group
// for just that long. The quiet files run three at once and share the machine, so theirs is longer than what the group waits:
// 325 s printed in one group took 129 s. The number stays as printed, and shardFiles divides it (QUIET_GAIN).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { testFiles } from "./changed.mjs";

const FILE = path.resolve(import.meta.dirname, "test-weights.json"), RUNS = 3;

/** The seconds of every test file in a run's log (`gh run view --log`), or null when it is not a whole run dealt over groups. */
export function timesOf(log) {
  const lines = log.split(/\r?\n/).map((l) => l.replace(/^[^\t]*\t[^\t]*\t\S+Z /, ""));
  const groups = new Set(lines.flatMap((l) => l.match(/^ *IVALDI_SHARD: \d+\/(\d+)$/)?.[1] ?? [])), seen = new Set(), times = new Map();
  let listed = 0;
  for (const [i, l] of lines.entries()) {
    const [, group, count] = l.match(/^test job (\d+) ran these (\d+) test files to the end/) ?? [];
    if (!group) continue;
    seen.add(group);
    // A log cut off inside the last number has no line after it.
    if (lines[i + 1 + Number(count)] === undefined) return null;
    listed += Number(count);
    for (const row of lines.slice(i + 1, i + 1 + Number(count))) {
      const [, file, seconds] = row.match(/^(\S+\.test\.(?:mjs|ts)) (\d+)$/) ?? [];
      if (file) times.set(file, Number(seconds));
    }
  }
  const [count] = groups;
  return groups.size === 1 && count > 1 && seen.size === Number(count) && listed > 0 && times.size === listed ? times : null;
}

/** The weights by these runs' times for the test files there are now, and the files that no run timed. */
export function newWeights(runs, old, files) {
  const weights = {}, unseen = [];
  for (const f of [...files].sort()) {
    const times = runs.flatMap((r) => r.get(f) ?? []).sort((a, b) => a - b);
    // The middle one; of two, the longer.
    if (times.length) weights[f] = Math.max(1, times[times.length >> 1]);
    else { unseen.push(f); if (f in old) weights[f] = old[f]; }
  }
  return { weights, unseen };
}

/** The file as it is written: one line a test file, by path, so a package's files are together and two branches rarely add to the same line. */
export const written = (weights) => `${JSON.stringify(Object.fromEntries(Object.entries(weights).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Anything gh or git cannot say throws here, before the file is touched.
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", timeout: 120_000, maxBuffer: 256 * 2 ** 20 });
  const runs = [];
  for (const { databaseId: id } of JSON.parse(gh("run", "list", "--workflow", "test.yml", "--event", "merge_group", "--status", "success", "--limit", "10", "--json", "databaseId"))) {
    const times = timesOf(gh("run", "view", String(id), "--log"));
    console.log(times ? `merge run ${id}: ${times.size} test files` : `merge run ${id} is not whole, or its log holds no file times: left out`);
    if (times) runs.push(times);
    if (runs.length === RUNS) break;
  }
  if (runs.length < RUNS) throw new Error(`only ${runs.length} of ${RUNS} whole green merge runs could be read: tools/test-weights.json is as it was`);
  const old = JSON.parse(fs.readFileSync(FILE, "utf8")), { weights, unseen } = newWeights(runs, old, Object.values(testFiles()).flat());
  if (!runs.some((r) => Object.keys(weights).some((f) => r.has(f)))) throw new Error("those runs timed no test file of this repo: tools/test-weights.json is as it was");
  fs.writeFileSync(FILE, written(weights));
  console.log(`${Object.keys(weights).length} test files have a weight. No run knew these ${unseen.length}:${unseen.map((f) => `\n  ${f}: ${f in old ? `keeps ${old[f]}` : "has none yet"}`).join("") || " none"}`);
}
