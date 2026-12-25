// Step 2.18, row E37: an odd name breaks a file, a list or a folder. Parts drawn with odd names are saved through the server
// the screen saves with, reopened, and sent out as the shop files are. Search is not built (L1), and the failures (Japanese
// letters on the printed sheets, no UTF-8 mark on the CSV lists) are on their own branch.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, checkKept, cutList, SCHEMA, type Design } from "@gerarden-cad/core";
import { shopDrawingSet } from "@gerarden-cad/drawings";
import { cutListCSV, exportsOf, laserPack, sawList, sawListCSV } from "@gerarden-cad/shop";
import { readStep } from "../../brep/test/step-file.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-names-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

interface Said { ok: boolean; refusal?: string; saved: string; version: string }
const save = async (o: object): Promise<{ status: number; o: Said }> => {
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "Odd names", first: true, ...o }) });
  return { status: r.status, o: await r.json() as Said };
};
const fresh = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Names", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const plate = (name: string, x: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [x, 0, 0.1196], w: 8, h: 4 });
const tube = (name: string, x: number) => ({ kind: "member", name, stock: "tube 2x2 11ga", from: [x + 1, 1, 0.1196], to: [x + 1, 1, 12] });
const PLATES = ["Étagère Ñandú", "棚板の脚", "Nut & Bolt", "L".repeat(200)];
const TUBES = ["Pied à côté", "テーブル", "Arm & Rest", "M".repeat(200)];
// A 1 x 1 picture for the cover, so no browser draws one.
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");

test("Part of E37: names with accents, Japanese letters, an ampersand and 200 letters come back letter for letter from the saved design, the STEP, the 3D file, the laser file names and the lists, and the accented ones from the shop drawing", async () => {
  const drawn = [...PLATES.map((n, i) => plate(n, i * 8)), ...TUBES.map((n, i) => tube(n, i * 8))];
  const said = await save({ from: fresh("Étagère 棚 & Co"), drawn });
  assert.equal(said.status, 200, said.o.refusal);
  assert.equal(path.basename(said.o.saved), "Étagère 棚 & Co v1.json");
  const listed = (await (await fetch(`${base}/designs`)).json() as { saved?: string; design: Design }[]).find((e) => e.saved === said.o.saved)!.design;
  const design = checkKept(JSON.parse(fs.readFileSync(path.join(data, said.o.saved), "utf8")));
  for (const d of [listed, design]) assert.deepEqual([d.item, ...d.drawn!.map((s) => s.name)], ["Étagère 棚 & Co", ...PLATES, ...TUBES]);

  const { parts } = buildDesign(design);
  assert.deepEqual(parts.map((p) => p.where), [...PLATES, ...TUBES]);
  const full = [...PLATES.map((n) => `${n} 8 x 4`), ...TUBES.map((n) => `${n} 11-7/8 [11.8804]`)];
  const out = await exportsOf(design);
  assert.deepEqual(readStep(new TextDecoder().decode(out.step)).products.map((p) => p.name), full.map((n) => `Drawn / ${n}`));
  const view = new DataView(out.glb.buffer, out.glb.byteOffset);
  const glbJson = JSON.parse(new TextDecoder().decode(out.glb.subarray(20, 20 + view.getUint32(12, true)))) as { nodes: { name: string }[] };
  assert.deepEqual(glbJson.nodes.map((n) => n.name), [...full.map((n) => `Drawn / ${n}`), "Étagère 棚 & Co v1"]);

  const pack = laserPack([{ design, parts }]);
  assert.deepEqual(pack.files.map((f) => f.name).sort(), PLATES.map((n) => `${n} 8 x 4 - 11ga - QTY 1.dxf`).sort());
  const dir = fs.mkdtempSync(path.join(data, "laser-"));
  for (const f of pack.files) fs.writeFileSync(path.join(dir, f.name), f.text); // a name Windows cannot make would fail here
  assert.deepEqual(fs.readdirSync(dir).sort(), pack.files.map((f) => f.name).sort());

  const saw = sawListCSV(sawList([{ design, parts }])), cut = cutListCSV(cutList(parts));
  for (const n of PLATES) assert.ok(pack.csv.includes(`\r\n${n},`) && cut.includes(n), `the ProNest and cut lists name ${n}`);
  for (const n of TUBES) assert.ok(saw.includes(n) && cut.includes(n), `the saw and cut lists name ${n}`);

  const pdf = path.join(data, "sheets.pdf");
  fs.writeFileSync(pdf, await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), pdf], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const text = (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).flatMap((p) => p.runs.map((x) => x.text)).join("\n");
  for (const n of ["Étagère Ñandú 8 x 4", "Nut & Bolt 8 x 4", "Pied à côté", "Arm & Rest"]) assert.ok(text.includes(n), `the shop drawing prints ${n}`);
});

test("Part of E37: a name with a space at the end, a less than sign, a quote mark or a slash, and two names that differ only in case, are refused with the reason before anything is written", async () => {
  const before = fs.readdirSync(data, { recursive: true }).sort();
  const bad: [object, RegExp][] = [
    [{ from: fresh("Names"), drawn: [plate("Leg ", 0)] }, /must not start or end with a space/],
    [{ from: fresh("Names"), drawn: [plate("a<b", 0)] }, /a "<", which Windows does not allow/],
    [{ from: fresh("Names"), drawn: [plate('the "big" one', 0)] }, /a """, which Windows does not allow/],
    [{ from: fresh("Names"), drawn: [plate("in/out", 0)] }, /would make it a folder path/],
    [{ from: fresh("Names"), drawn: [plate("Tab", 0), plate("tab", 8)] }, /"Tab" and "tab"/],
    [{ from: fresh("Names "), drawn: [plate("Top", 0)] }, /"item" must not start or end with a space/],
    [{ from: fresh("in/out"), drawn: [plate("Top", 0)] }, /"item" has a "\/"/],
  ];
  for (const [o, why] of bad) {
    const said = await save(o);
    assert.equal(said.status, 400, `${JSON.stringify(o)} was taken`);
    assert.match(said.o.refusal!, why);
    assert.deepEqual(fs.readdirSync(data, { recursive: true }).sort(), before, "nothing was written");
  }
});
