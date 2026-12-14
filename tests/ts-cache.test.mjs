// tools/ts-cache.mjs: each node of a test run keeps the TypeScript it strips,
// so the next one reuses it (13 Dec 2026). What must hold: the code that runs
// is exactly what node itself would run, an edited file is never served from
// the old copy, line numbers in a fault still point at the right line, and the
// programs the tests start print nothing extra.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import module from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stripped } from "../tools/ts-cache.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOOK = `--import=${pathToFileURL(path.join(ROOT, "tools/ts-cache.mjs")).href}`;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-ts-cache-test-"));
const run = (file, cache) => spawnSync(process.execPath, [file], {
  encoding: "utf8", env: { ...process.env, NODE_OPTIONS: HOOK, IVALDI_TS_CACHE: cache, NODE_COMPILE_CACHE: "" },
});

test("the kept copy is node's own strip of the file, and the second read comes from the cache", () => {
  const dir = temp();
  const src = fs.readFileSync(path.join(ROOT, "packages/core/src/index.ts"), "utf8");
  const first = stripped(src, dir);
  assert.equal(first, module.stripTypeScriptTypes(src, { mode: "strip" }));
  assert.equal(fs.readdirSync(dir).length, 1, "one file kept, no half-written leftovers");
  const kept = path.join(dir, fs.readdirSync(dir)[0]);
  fs.writeFileSync(kept, "// from the cache\n");
  assert.equal(stripped(src, dir), "// from the cache\n", "the same source is read back, not stripped again");
});

test("a program started with the cache runs, prints only its own output, and sees an edit at once", () => {
  const dir = temp(), cache = temp();
  const file = path.join(dir, "prog.ts");
  fs.writeFileSync(file, `const n: number = 1;\nconsole.log("first", n);\n`);
  for (let i = 0; i < 2; i++) {
    const r = run(file, cache);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "first 1\n");
    assert.equal(r.stderr, "", "no experimental warning or anything else on standard error");
  }
  fs.writeFileSync(file, `const n: number = 2;\nconsole.log("second", n);\n`);
  assert.equal(run(file, cache).stdout, "second 2\n", "an edited file is stripped afresh");
});

test("a fault in a cached .ts names the right line", () => {
  const dir = temp(), cache = temp();
  const file = path.join(dir, "bad.ts");
  fs.writeFileSync(file, `interface A {\n  x: number;\n}\nconst a: A = { x: 1 };\nthrow new Error("line five " + a.x);\n`);
  for (let i = 0; i < 2; i++) {
    const r = run(file, cache);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`bad\\.ts:5\\b`), r.stderr);
  }
});

test("the test run loads the cache into every node it starts", () => {
  const runner = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");
  assert.match(runner, /NODE_OPTIONS: nodeOptions/);
  assert.match(runner, /tools\/ts-cache\.mjs/);
});
