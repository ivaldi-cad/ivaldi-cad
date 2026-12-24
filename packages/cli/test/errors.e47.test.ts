// Step 2.18, row E47: when one shop file cannot be written, the words say which one and why.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { SCHEMA } from "@gerarden-cad/core";

test("E47: a full disk part way through the shop files is said in words, with the name of the file that failed", { timeout: 120000 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e47-")), file = path.join(dir, "design.json"), fault = path.join(dir, "fault.mjs");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Outputs", item: "Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18 }] }));
  // Loaded before the tool: the disk is full when it writes the STEP file. The error is the one Node gives.
  fs.writeFileSync(fault, `import fs from "node:fs"; const real = fs.writeFileSync;
fs.writeFileSync = (f, ...rest) => { if (!String(f).endsWith(".step")) return real(f, ...rest); throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC", errno: -4055, syscall: "write" }); };`);
  const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, "../src/ivaldi.ts"), "shop", file, "--drawn", "Test", "--out", path.join(dir, "shop")],
    { encoding: "utf8", env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off", NODE_OPTIONS: `--import=${pathToFileURL(fault).href}` } });
  assert.ok(r.status, "the command ends with an error");
  const said = r.stdout + r.stderr;
  assert.match(said, /\.step/i, `which file is not said: ${said}`);
  assert.match(said, /space|full/i, `why is not said in words: ${said}`);
});
