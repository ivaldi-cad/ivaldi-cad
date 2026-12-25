// Step 2.18, rows E47 and E19: a set of shop files that fails part way, and a cut list whose counts add up. A row with a part
// that fails has no leading number here; its failing test is on its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import PDFDocument from "pdfkit";
import { buildDesign, cutList, SCHEMA, type Design } from "@gerarden-cad/core";
import { drawCutSheet, PAGE_H, PAGE_W } from "@gerarden-cad/drawings";
import { cutListCSV } from "@gerarden-cad/shop";
import { journalFile } from "@gerarden-cad/server/src/journal.ts";

const ROOT = path.resolve(import.meta.dirname, "../../.."), BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const design = (item: string, drawn: unknown[], sizes?: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Outputs", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...(sizes ? { sizes } : {}) }) as unknown as Design;
const ivaldi = (args: string[], env: NodeJS.ProcessEnv) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: { ...process.env, IVALDI_BACKUP: "off", ...env }, maxBuffer: 2 ** 26 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
function folder(t: { after: (f: () => void) => void }, d: Design) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-outputs-")), file = path.join(dir, "design.json");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify(d));
  return { dir, file, out: path.join(dir, "shop") };
}

test("Shop files that cannot be written, the first, a middle or the last one: an error, nothing left behind, nothing in the job record, and the same run works once the cause is gone (part of E47)", { timeout: 480000 }, (t) => {
  const { dir, file, out } = folder(t, design("Plate", [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18 }]));
  // Loaded into the tool before it starts: half the file is written, then the disk is full, for the one file named.
  const fault = path.join(dir, "fault.mjs");
  fs.writeFileSync(fault, `import fs from "node:fs"; import path from "node:path";
const real = fs.writeFileSync;
fs.writeFileSync = (f, data, ...rest) => {
  if (!String(f).includes("partial") || !new RegExp(process.env.FAULT).test(path.basename(String(f)))) return real(f, data, ...rest);
  real(f, data.slice(0, data.length / 2), ...rest);
  throw Object.assign(new Error("ENOSPC: no space left on device, write '" + f + "'"), { code: "ENOSPC" });
};`);
  const make = (env: NodeJS.ProcessEnv) => ivaldi(["shop", file, "--drawn", "Test", "--out", out], { IVALDI_DATA: dir, ...env });
  const outputs = () => (fs.readFileSync(journalFile("Shop Stock Outputs", dir), "utf8").match(/"kind":"output"/g) ?? []).length;
  for (const FAULT of ["^Top .*\\.dxf$", "\\.step$", "Approval.*\\.pdf$"]) {
    const bad = make({ FAULT, NODE_OPTIONS: `--import=${pathToFileURL(fault).href}` });
    assert.ok(bad.code, `${FAULT}: the command ends with an error`);
    assert.match(bad.err + bad.out, /stopped/, `${FAULT}: and says it stopped`);
    assert.deepEqual(fs.readdirSync(out), [], `${FAULT}: no folder and no half file`);
    assert.equal(outputs(), 0, `${FAULT}: the job record does not say it was made`);
  }
  const good = make({});
  assert.equal(good.code, 0, good.err);
  assert.deepEqual(fs.readdirSync(out), ["Shop Stock Outputs - Run 1"]);
  assert.equal(outputs(), 1);
});

test("The cut list counts two alike tubes, one longer and a copy, leaves out one turned off, shows a sum as its answer, and the screen's list, the command, the CSV and the PDF agree (part of E19)", async (t) => {
  const tube = (name: string, y: number, to: number | string, more: object = {}) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 0], to: [to, y, 0], ...more });
  const plate = (name: string, y: number, w: number | string, more: object = {}) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at: [0, y, 5], w, h: 3, holes: [{ x: 1, y: 1.5, d: 0.5 }], ...more });
  const d = design("Brackets", [tube("Rail A", 0, "a + 1/2"), tube("Rail B", 5, 7.5), tube("Rail C", 10, 7.625), tube("Rail D", 15, 7.5, { off: true }), tube("Rail A copy", 20, "a + 1/2"),
    plate("Bracket A", 0, "a + 1/2"), plate("Bracket B", 5, 7.5), plate("Bracket C", 10, 7.625), plate("Bracket D", 15, 7.5, { off: true }), plate("Bracket A copy", 20, "a + 1/2")], [{ name: "a", value: 7 }]);
  const parts = buildDesign(d).parts, list = cutList(parts);
  for (const lines of [list.steel.map((l) => [l.qty, l.lengthText, l.where] as const), list.laser.map((l) => [l.qty, l.sizeText.split(" x ")[0]!, l.where] as const)]) {
    const count = (size: string) => lines.filter((l) => l[1] === size).reduce((n, l) => n + l[0], 0);
    assert.deepEqual([count("7-1/2"), count("7-5/8"), lines.reduce((n, l) => n + l[0], 0)], [3, 1, 4]);
    assert.ok(!lines.some((l) => / D$/.test(l[2])), "the one turned off is not on it");
  }
  const ids = [...list.steel, ...list.laser].flatMap((l) => l.ids);
  assert.equal(new Set(ids).size, ids.length, "no number is used twice");
  assert.equal(ids.length, 8);

  const { dir, file } = folder(t, d);
  const said = ivaldi(["cutlist", file, "--json"], { IVALDI_DATA: dir });
  assert.equal(said.code, 0, said.err);
  assert.deepEqual(JSON.parse(said.out).cutList, JSON.parse(JSON.stringify(list)), "the command, from the file");
  const csv = cutListCSV(list), q = (w: string) => (w.includes(",") ? `"${w}"` : w); // a line with two names is one quoted field
  for (const l of list.steel) assert.ok(csv.includes(`Steel,${l.qty},${l.member},${l.lengthText},${l.cut},${q(l.where)}`), l.where);
  for (const l of list.laser) assert.ok(csv.includes(`Laser,${l.qty},${l.material},${l.sizeText},1 holes,${q(l.where)}`), l.where);
  assert.equal(csv.match(/^(Steel|Laser),/gm)!.length, list.steel.length + list.laser.length);

  const pdf = path.join(dir, "cut.pdf"), doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 }), done = new Promise((ok) => doc.pipe(fs.createWriteStream(pdf)).on("finish", ok));
  drawCutSheet(doc, parts, { build: 1, per: "PIECE" });
  doc.end();
  await done;
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), pdf], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const texts = (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).flatMap((p) => p.runs.map((x) => x.text));
  const lines = (size: string) => texts.filter((x) => x.includes(size)).length;
  // The three alike tubes are one row and so are the three alike plates (step 2.21, E19): a tube row and a plate row of each size.
  assert.deepEqual([lines("7-1/2"), lines("7-5/8")], [2, 2], `the PDF's rows: ${texts.join(" | ")}`);
});
