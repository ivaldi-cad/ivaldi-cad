// Step 2.44c, row E47 of the error list: a full disk, a folder that cannot be written and a file another program has open are
// said in words with the file's name, wherever in the shop files they are met, and nothing half made stays.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SCHEMA } from "@gerarden-cad/core";

const TOOL = path.resolve(import.meta.dirname, "../../../tools/shop-files.ts");
/** Shop files with one call of the disk failing; no browser is there, so what is said is not about the picture. */
async function run(t: { after: (f: () => void) => void }, fault: string): Promise<{ code: number | null; err: string; left: string[]; outputs: boolean }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-disk-")), file = path.join(dir, "design.json"), first = path.join(dir, "fault.mjs"), out = path.join(dir, "shop");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Disk", item: "Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18 }] }));
  fs.writeFileSync(first, `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
const no = (code) => { throw Object.assign(new Error(code + ": put in by the test"), { code, syscall: "write" }); };
${fault}
syncBuiltinESMExports();`);
  const p = spawn(process.execPath, [TOOL, file, "--drawn", "Test", "--out", out], { env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off", PLAYWRIGHT_BROWSERS_PATH: path.join(dir, "none"), NODE_OPTIONS: `--import=${pathToFileURL(first).href}` } });
  let err = "";
  p.stderr.on("data", (x: Buffer) => { err += x; });
  p.stdout.resume();
  const code = await new Promise<number | null>((ok) => p.on("close", ok));
  const all = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl"));
  return { code, err, left: fs.existsSync(out) ? fs.readdirSync(out) : [], outputs: all.some((f) => fs.readFileSync(path.join(dir, f), "utf8").includes('"kind":"output"')) };
}
const on = (call: string, when: string, code: string) => `const real = fs.${call}; fs.${call} = (f, ...rest) => (${when}) ? no("${code}") : real(f, ...rest);`;

for (const [what, fault, words] of [
  ["the output folder cannot be made", on("mkdirSync", 'String(f).endsWith("shop")', "EACCES"), /shop" could not be written: this computer does not let it/],
  ["the disk is full at the run's own folder", on("mkdtempSync", 'String(f).includes("partial")', "ENOSPC"), /shop" could not be written: the disk is full/],
  ["another program has a drawing open", on("writeFileSync", '/partial.*\\.dxf$/.test(String(f))', "EBUSY"), /\.dxf" could not be written: another program has it open/],
  ["the disk is full where the browser keeps its files", `const real = fs.promises.mkdtemp, sync = fs.mkdtempSync; const full = (f) => /playwright/.test(String(f));
fs.promises.mkdtemp = async (f, ...r) => full(f) ? no("ENOSPC") : real(f, ...r); fs.mkdtempSync = (f, ...r) => full(f) ? no("ENOSPC") : sync(f, ...r);`, /Shop Drawing.*\.pdf" could not be written: the disk is full/],
] as const) test(`E47: ${what}: said in words with its name, and nothing is left`, { timeout: 120000 }, async (t) => {
  const r = await run(t, fault);
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, words);
  assert.match(r.err, /Nothing was kept\.$/m);
  assert.doesNotMatch(r.err, /\n\s+at /, "no program's words");
  assert.deepEqual(r.left, []);
  assert.equal(r.outputs, false);
});

test("E47: the job record that cannot be written is named, and nothing is made", { timeout: 120000 }, async (t) => {
  const r = await run(t, on("mkdirSync", '/journal/.test(String(f))', "ENOSPC"));
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, /" could not be written.*Make room on the disk.*No shop files were made\.$/m);
  assert.deepEqual(r.left, []);
});
