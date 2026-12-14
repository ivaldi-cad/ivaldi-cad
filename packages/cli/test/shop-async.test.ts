// The app's Shop button waits for the shop tool without holding up the server (security review 2026-12-12, finding 6):
// cli.shopFilesAsync. It must say, refuse and make exactly what "ivaldi shop" (cli.shopFiles) does, by the same tool.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shop-async-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const cli = await import("../src/index.ts");
const KING = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "utf8")) as Record<string, unknown>;
after(() => fs.rmSync(data, { recursive: true, force: true }));
const write = (name: string, d: unknown) => { const f = path.join(data, name); fs.writeFileSync(f, JSON.stringify(d, null, 2)); return f; };
const said = async (run: () => unknown): Promise<{ kind: string; message: string }> => {
  try { await run(); } catch (e) { return e instanceof Error ? { kind: e.constructor.name, message: e.message } : { kind: typeof e, message: String(e) }; }
  return { kind: "none", message: "" };
};

test("a design that fails its checks is refused in the same words either way, and nothing is written", { timeout: 120000 }, async () => {
  // A version of its own: the job record keeps every design it checks, and a version is one design.
  const fail = write("fail.json", { ...KING, version: "v1 r2 QA", overrides: [{ part: "headboard.post.L", move: [0, 0, 3], why: "QA: off the floor" }] });
  const args = (out: string) => [fail, "--drawn", "QA", "--why", "test", "--out", path.join(data, out)];
  const sync = await said(() => cli.shopFiles(args("a")));
  const wait = await said(() => cli.shopFilesAsync(args("b")));
  assert.equal(sync.kind, "Refusal");
  assert.deepEqual(wait, sync);
  assert.match(wait.message, /FAIL|fail/);
  for (const out of ["a", "b"]) assert.ok(!fs.existsSync(path.join(data, out)) || fs.readdirSync(path.join(data, out)).length === 0, `nothing written in ${out}`);
});

test("a design with no file is refused before the tool runs, in the same words either way", async () => {
  const args = [path.join(data, "nothing.json"), "--drawn", "QA", "--why", "test", "--out", path.join(data, "c")];
  const sync = await said(() => cli.shopFiles(args));
  const wait = await said(() => cli.shopFilesAsync(args));
  assert.equal(sync.kind, "Refusal");
  assert.deepEqual(wait, sync);
});

test("a good design makes the same files either way, with the same words", { timeout: 300000 }, async () => {
  const king = write("king.json", KING);
  const sync = cli.shopFiles([king, "--drawn", "QA", "--why", "test", "--out", path.join(data, "d")]);
  const wait = await cli.shopFilesAsync([king, "--drawn", "QA", "--why", "test", "--out", path.join(data, "e")]);
  const j = (a: { json: unknown }) => a.json as { files: string[]; backup: { ok: boolean } };
  assert.equal(wait.exit, sync.exit);
  assert.deepEqual(j(wait).files, j(sync).files);
  assert.ok(j(wait).files.some((f) => /\.dxf$/.test(f)), "laser files");
  assert.deepEqual(j(wait).backup, j(sync).backup);
  const strip = (t: string) => t.split(path.join(data, "d")).join("OUT").split(path.join(data, "e")).join("OUT").replace(/\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?/g, "WHEN");
  assert.equal(strip(wait.text), strip(sync.text));
});
