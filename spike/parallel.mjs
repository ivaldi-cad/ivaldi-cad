// Runs the spike two ways and records both, so the evidence is in the repo:
//   serial:   every job in one process, one after another
//   parallel: STEP and each view in its own process at once, the way the
//             server would make a drawing set
// Usage: node parallel.mjs <golden.json> <outDir> [label]
// Writes <repo>/docs/phase0/runs/<golden>-<label>.json
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = import.meta.dirname;
const [, , golden, outDirArg, label = "run"] = process.argv;
const outDir = path.resolve(outDirArg);
const JOBS = ["step", "front", "side", "back", "section"];

function runJob(tasks) {
  return new Promise((ok, bad) => {
    const p = spawn(process.execPath, [path.join(HERE, "spike.mjs"), golden, outDir, tasks]);
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { out += d; });
    p.on("close", (code) => (code === 0 ? ok(JSON.parse(out.trim().split("\n").pop())) : bad(new Error(`${tasks}: ${out.slice(-800)}`))));
  });
}

const t0 = performance.now();
const serial = await runJob(JOBS.join(","));
const serialWall = (performance.now() - t0) / 1000;

const t1 = performance.now();
const results = await Promise.all(JOBS.map((j) => runJob(j)));
const parallelWall = (performance.now() - t1) / 1000;

const name = path.basename(golden, ".json");
const record = {
  date: new Date().toISOString(),
  golden: path.basename(golden),
  machine: { cpu: os.cpus()[0].model, threads: os.cpus().length, memGB: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version },
  parts: serial.parts,
  kinds: serial.kinds,
  serial: { seconds: +serialWall.toFixed(2), peakMB: serial.peakRssMB },
  parallel: {
    seconds: +parallelWall.toFixed(2),
    peakMBTotal: results.reduce((a, r) => a + r.peakRssMB, 0),
    perJobSeconds: Object.fromEntries(JOBS.map((j, i) => [j, results[i].seconds])),
  },
};
const runsDir = path.join(HERE, "..", "docs", "phase0", "runs");
fs.mkdirSync(runsDir, { recursive: true });
fs.writeFileSync(path.join(runsDir, `${name}-${label}.json`), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record));
