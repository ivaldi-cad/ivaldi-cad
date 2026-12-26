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

/**
 * What one test job's log says: its group, the number of groups and the seconds of each file; or null when it is not whole.
 * The list is the one of the job's last step (tools/changed.mjs ran), not what a test prints before it, and it is whole only
 * when GitHub's own next words follow the last row: a number cut short has something else there.
 */
function listOf({ name, log }) {
  const lines = log.split(/\r?\n/).map((l) => l.match(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z (.*)$/)?.[1]);
  const at = lines.lastIndexOf("##[group]Run node tools/changed.mjs ran");
  if (at < 0) return null;
  const step = lines.slice(at), head = step.indexOf("##[endgroup]") + 1;
  const group = name.match(/^test \((\d+)\)(?: again)?$/)[1];
  const count = step.slice(0, head).map((l) => l?.match(/^ +IVALDI_SHARD: (\d+)\/(\d+)$/)).find((m) => m?.[1] === group)?.[2];
  const [, of, files] = step[head]?.match(/^test job (\d+) ran these (\d+) test files to the end/) ?? [], listed = Number(files);
  const rows = step.slice(head + 1, head + 1 + listed).map((l) => l?.match(/^(\S+\.test\.(?:mjs|ts)) (\d+)$/));
  if (!count || of !== group || !listed || rows.some((r) => !r) || step[head + 1 + listed] !== "Post job cleanup.") return null;
  return { group: Number(group), count: Number(count), rows: rows.map(([, f, s]) => [f, Number(s)]) };
}

/** The seconds of every test file in a run, from the logs of its jobs that passed, or null when any of its groups is not there once and whole. */
export function timesOf(jobs) {
  const lists = jobs.filter(isTestJob).map(listOf), count = lists[0]?.count;
  // The part before the line is one group: not a whole run.
  if (!(count > 1) || lists.length !== count || lists.some((l) => l?.count !== count)) return null;
  if (lists.map((l) => l.group).sort((a, b) => a - b).some((g, i) => g !== i + 1)) return null;
  const rows = lists.flatMap((l) => l.rows), times = new Map(rows);
  return times.size === rows.length ? times : null;
}
const isTestJob = (j) => /^test \(\d+\)(?: again)?$/.test(j.name) && j.conclusion === "success";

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
  // Anything gh, GitHub or git cannot say throws here, before the file is touched.
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", timeout: 60_000 }).trim();
  const token = gh("auth", "token"), { nameWithOwner } = JSON.parse(gh("repo", "view", "--json", "nameWithOwner"));
  // Each job's own log, as in tools/changed.mjs lost. `gh run view --log` reads the logs of the steps, which GitHub puts away
  // after about an hour, and then it prints nothing and says all is well.
  const get = async (at) => {
    const r = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${nameWithOwner}/actions/${at}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`${at} could not be read: ${r.status}`);
    return r;
  };
  const jobsOf = async (id) => {
    const all = [];
    for (let page = 1; ; page++) {
      const { jobs, total_count } = await (await get(`runs/${id}/jobs?per_page=100&page=${page}`)).json();
      all.push(...jobs);
      if (all.length >= total_count) break;
      if (!jobs.length) throw new Error(`GitHub gave ${all.length} of the ${total_count} jobs of run ${id}`);
    }
    return Promise.all(all.filter(isTestJob).map(async (j) => ({ ...j, log: await (await get(`jobs/${j.id}/logs`)).text() })));
  };
  const runs = [];
  for (const { databaseId: id } of JSON.parse(gh("run", "list", "--workflow", "test.yml", "--event", "merge_group", "--status", "success", "--limit", "10", "--json", "databaseId"))) {
    const times = timesOf(await jobsOf(id));
    console.log(times ? `merge run ${id}: ${times.size} test files` : `merge run ${id} is not whole, or its logs hold no file times: left out`);
    if (times) runs.push(times);
    if (runs.length === RUNS) break;
  }
  if (runs.length < RUNS) throw new Error(`only ${runs.length} of ${RUNS} whole green merge runs could be read: tools/test-weights.json is as it was`);
  const old = JSON.parse(fs.readFileSync(FILE, "utf8")), { weights, unseen } = newWeights(runs, old, Object.values(testFiles()).flat());
  if (!runs.some((r) => Object.keys(weights).some((f) => r.has(f)))) throw new Error("those runs timed no test file of this repo: tools/test-weights.json is as it was");
  fs.writeFileSync(FILE, written(weights));
  console.log(`${Object.keys(weights).length} test files have a weight. No run knew these ${unseen.length}:${unseen.map((f) => `\n  ${f}: ${f in old ? `keeps ${old[f]}` : "has none yet"}`).join("") || " none"}`);
}
