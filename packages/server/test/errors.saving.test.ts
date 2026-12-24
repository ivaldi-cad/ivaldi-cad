// Step 2.18, rows E22, E18, E30 and E23: saving, through the server the screen saves with. The faults a disk or another program
// gives are put in at the file calls, so nothing on this computer is filled or locked. A row with a part that fails has no
// leading number here; its failing test is on its own.
import { test, before, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, checkKept, cutList, Refusal, SCHEMA, worldBox, type Design, type SheetPart } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-saving-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { history } = await import("../src/journal.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

interface Said { ok: boolean; refusal?: string; saved: string; version: string; design: Design }
const save = async (o: object): Promise<{ status: number; o: Said }> => {
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "Saving check", ...o }) });
  return { status: r.status, o: await r.json() as Said };
};
const kept = async () => (await (await fetch(`${base}/designs`)).json() as { saved?: string; design: Design }[]).filter((e) => e.saved);
const fresh = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Saving", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const plate = (w: number | string, more: object = {}) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10, ...more });
/** Every file under the data folder and what is in it. */
const disk = () => Object.fromEntries((fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(data, f)).isFile())
  .map((f) => [f.split(path.sep).join("/"), createHash("sha256").update(fs.readFileSync(path.join(data, f))).digest("hex")]));

/** Every new design file is refused by the disk with this code, before a byte is written. */
function noWrite(t: TestContext, code: string) {
  const real = fs.writeFileSync;
  return t.mock.method(fs, "writeFileSync", (f: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
    if (String(f).includes(`${path.sep}designs${path.sep}`)) throw Object.assign(new Error(`${code}: put in by the test`), { code });
    return (real as (...a: unknown[]) => void)(f, ...rest);
  });
}

for (const [what, code] of [["full", "ENOSPC"], ["read only", "EACCES"], ["held by another program", "EBUSY"]] as const) {
  test(`A save the disk refuses outright (${what}) says it is not saved, keeps the last version, and saves once when pressed again (part of E22)`, async (t) => {
    const item = `Disk ${what}`;
    const first = await save({ from: fresh(item), first: true, drawn: [plate(20)] });
    assert.equal(first.status, 200, first.o.refusal);
    const was = disk();
    const fault = noWrite(t, code);
    const bad = await save({ from: first.o.design, drawn: [plate(24)] });
    fault.mock.restore();
    assert.equal(bad.status, 500);
    assert.match(bad.o.refusal!, /save failed.*nothing was written/i);
    assert.deepEqual(disk(), was, "nothing on the disk changed");
    const again = await save({ from: first.o.design, drawn: [plate(24)] });
    assert.equal(again.o.version, "v2");
    const mine = (await kept()).filter((e) => e.design.item === item);
    assert.deepEqual(mine.map((e) => e.design.version), ["v1", "v2"], "one new version, not two");
    assert.equal(disk()[first.o.saved], was[first.o.saved]);
  });
}

test("A name refused by a full disk is still free: the same first save goes through (part of E22)", async (t) => {
  const o = { from: fresh("Free name"), first: true, drawn: [plate(20)] };
  const fault = noWrite(t, "ENOSPC");
  assert.equal((await save(o)).status, 500);
  fault.mock.restore();
  const again = await save(o);
  assert.equal(again.status, 200, again.o.refusal);
  assert.equal(again.o.version, "v1");
});

test("A design from a newer file version is refused in words that name both versions (part of E18)", () => {
  const newer = { ...fresh("Newer"), schema: "gerarden-cad/design@2" };
  assert.throws(() => checkKept(newer), (e: Error) => e instanceof Refusal && e.message.includes(SCHEMA) && e.message.includes("gerarden-cad/design@2"));
});

test("Every version kept in the job record opens and builds as its own file does (part of E18)", async () => {
  const one = await save({ from: fresh("In the record"), first: true, drawn: [plate(20)] });
  const two = await save({ from: one.o.design, drawn: [plate("W")], sizes: [{ name: "W", value: 24 }] });
  assert.equal(two.status, 200, two.o.refusal);
  const entries = history("Shop Stock Saving").filter((e) => e.kind === "design" && e.item === "In the record");
  assert.deepEqual(entries.map((e) => e.version), ["v1", "v2"]);
  for (const [i, said] of [one, two].entries()) {
    const recorded = checkKept((entries[i]!.data as { design: unknown }).design), file = checkKept(JSON.parse(fs.readFileSync(path.join(data, said.o.saved), "utf8")));
    assert.deepEqual(recorded, file);
    assert.deepEqual(cutList(buildDesign(recorded).parts), cutList(buildDesign(file).parts));
  }
});

test("E23: a copy saved for a second item is on its own: a new size, material and hole in it leave the first design's file, list and versions as they were", async () => {
  // Today a copy is a house template saved for an item, or a design from scratch given its own item name.
  const house = { ...fresh("Side table"), customer: "House template", job: "Sample" };
  const drawn = [plate("W")], sizes = [{ name: "W", value: 24 }];
  const copy = async (item: string) => {
    const r = await save({ from: house, drawn, sizes, as: { customer: "Shop Stock", job: "Copies", item } });
    assert.equal(r.status, 200, r.o.refusal);
    return r.o;
  };
  const listOf = (d: Design) => cutList(buildDesign(d).parts);
  const opened = (saved: string) => checkKept(JSON.parse(fs.readFileSync(path.join(data, saved), "utf8")));
  const designs = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).filter(([f]) => f.startsWith("designs/")));

  // What Table A is, taken before the copy exists.
  const a = await copy("Table A"), aAlone = designs(disk()), aDesign = opened(a.saved), aList = listOf(aDesign);
  assert.equal(aList.laser[0]!.w, 24);
  const unchanged = (when: string) => {
    const now = disk();
    for (const [f, was] of Object.entries(aAlone)) assert.equal(now[f], was, `${when}: ${f} is the same byte for byte`);
    assert.deepEqual(opened(a.saved), aDesign, when);
    assert.deepEqual(listOf(opened(a.saved)), aList, when);
  };
  const b = await copy("Table B"), both = designs(disk());
  unchanged("the copy made");
  assert.deepEqual(Object.keys(both).filter((f) => !(f in aAlone)), [b.saved], "one new file, the copy's v1");

  const changed = await save({ from: b.design, sizes: [{ name: "W", value: 30 }], drawn: [plate("W", { stock: "plate 1/4", holes: [{ x: 2, y: 2, d: 0.5 }] })] });
  assert.equal(changed.status, 200, changed.o.refusal);
  assert.equal(changed.o.version, "v2");
  unchanged("the copy changed");
  const now = designs(disk());
  assert.deepEqual(Object.keys(now).filter((f) => !(f in both)), [changed.o.saved], "one new version, of the copy only");
  assert.equal(now[b.saved], both[b.saved], "the copy's own v1 is the same byte for byte");

  // The copy's v2 opened from its file: the new size, thickness and hole are in the drawing it keeps and in the plate it makes.
  const v2 = opened(changed.o.saved), top = buildDesign(v2).parts[0] as SheetPart;
  assert.deepEqual([v2.item, v2.version, v2.sizes, v2.drawn], ["Table B", "v2", [{ name: "W", value: 30 }], [plate("W", { stock: "plate 1/4", holes: [{ x: 2, y: 2, d: 0.5 }] })]]);
  assert.deepEqual([top.stock, top.w, top.h, top.holes.map(({ x, y, d }) => [x, y, d])], ["plate 1/4", 30, 10, [[2, 2, 0.5]]]);
  const box = worldBox(top);
  assert.ok(Math.abs(box[5] - box[4] - 0.25) < 1e-9, `1/4 in thick, not ${box[5] - box[4]}`);
  assert.deepEqual(listOf(v2).laser.map((l) => [l.material, l.w, l.holes]), [["1/4 plate", 30, 1]]);
  assert.deepEqual((await kept()).filter((e) => e.design.job === "Copies").map((e) => `${e.design.item} ${e.design.version}`).sort(), ["Table A v1", "Table B v1", "Table B v2"]);
});
