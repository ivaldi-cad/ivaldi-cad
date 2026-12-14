// Found on Dave's PC, 13 Dec 2026: the browser test files run three at a time, and each builds the app into the same
// dist folder before it starts. A build wrote app.js afresh, so for a moment it was empty, and a page that loaded it then
// drew nothing: the first page of a file waited 30 s for the app and failed. A build now never leaves a file empty or
// half written where a page can read it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildApp } from "../build.mjs";

const DIST = path.join(import.meta.dirname, "..", "dist");

test("builds side by side never leave app.js or worker.js empty or half written for a reader", { timeout: 300000 }, async () => {
  await buildApp();
  const whole = { app: fs.statSync(path.join(DIST, "app.js")).size, worker: fs.statSync(path.join(DIST, "worker.js")).size };
  const builder = `const { buildApp } = await import(${JSON.stringify(new URL("../build.mjs", import.meta.url).href)}); for (let i = 0; i < 4; i++) await buildApp();`;
  const runs = [0, 1].map(() => new Promise<number>((ok) => spawn(process.execPath, ["--input-type=module", "-e", builder], { stdio: "ignore" }).on("exit", (c) => ok(c ?? 1))));
  let busy = true;
  void Promise.all(runs).then(() => { busy = false; });
  const seen = new Set<string>();
  let reads = 0;
  while (busy) {
    for (const [k, f] of [["app", "app.js"], ["worker", "worker.js"]] as const) {
      try {
        const n = fs.readFileSync(path.join(DIST, f)).length;
        reads++;
        if (n !== whole[k]) seen.add(`${f} ${n} bytes`);
      } catch (e) { seen.add(`${f} ${(e as NodeJS.ErrnoException).code}`); }
    }
    await new Promise((ok) => setImmediate(ok));
  }
  assert.deepEqual(await Promise.all(runs), [0, 0], "both builds finished");
  assert.ok(reads > 50, `${reads} reads`);
  assert.deepEqual([...seen], [], "every read found the whole file");
});
