// Step 2.46g, row E40: the page's Save and the library's refuse a plate made or changed past 1000 in. A design saved with a longer
// panel before there was a limit opens, builds and is saved on.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e40-plate-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
let server: http.Server, url = "";
before(async () => { server = await (await import("../src/server.ts")).start(0); url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const panel = (more: object) => ({ kind: "plate", name: "Panel", stock: "walnut 3/4", grain: "lengthwise", plane: "top", at: [0, 0, 0], w: 48, h: 20, ...more });
const file = (item: string, drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Far", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });

test("E40: a saved design with a panel 1200 in long is on the list, opens and builds", async () => {
  const dir = path.join(data, "designs", "Shop Stock", "Far");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "Long v1.json"), JSON.stringify(file("Long", [panel({ w: 1200 })])));
  const list = await (await fetch(`${url}/api/designs`)).json() as { name: string; design: Design; cannotOpen?: true }[];
  const row = list.find((d) => d.name.includes("Long"));
  assert.ok(row && !row.cannotOpen, row?.name);
  assert.deepEqual(buildAround(row.design).steps.map((s) => s.state), ["built"]);
});

/** The page's own Save: the design it was opened from, and the drawn list and named sizes as they are now. */
async function save(from: Design, drawn: unknown[], sizes?: unknown[]) {
  const r = await fetch(`${url}/api/save`, { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify({ from, params: {}, drawn, ...(sizes ? { sizes } : {}), by: "Test", why: "E40" }) });
  return { status: r.status, ...(await r.json()) as { refusal?: string; design?: Design } };
}
const from = (item: string, drawn: unknown[], more: object = {}) => ({ ...file(item, drawn), ...more }) as unknown as Design;
const written = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort();
async function refused(old: Design, drawn: unknown[], words: RegExp, sizes?: unknown[]) {
  const was = written(), r = await save(old, drawn, sizes);
  assert.equal(r.status, 400, JSON.stringify(drawn));
  assert.match(r.refusal!, words);
  assert.deepEqual(written(), was, "refused, and still wrote");
}
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0.5], to: [24, 0, 0.5] };
const BIG = /^"Panel": its (width|height) is .* in; it must be at most 1000 in/, FAR = /"Panel": its corner is at [XYZ] -?\d+, more than 1000 in from the origin/;

test("E40: Save refuses a new plate past the limit, drawn so or taken there by a named size", async () => {
  await refused(from("New", []), [panel({ w: 1200 })], BIG);
  await refused(from("New", []), [panel({ at: [0, -100000, 0] })], FAR);
  await refused(from("New", [panel({})]), [panel({ h: 1000.0625 })], BIG);
  await refused(from("New", [panel({ w: 1200 })]), [panel({ w: 1200 }), panel({ name: "Panel 2", w: 1200 })], /^"Panel 2": its width is 1200 in;/);
  const long = (value: number) => [{ name: "long", value }];
  await refused(from("Sized", [panel({ w: "long" })], { sizes: long(48) }), [panel({ w: "long" })], BIG, long(1200));
  await refused(from("Sized", [panel({ at: ["long", 0, 0] })], { sizes: long(48) }), [panel({ at: ["long", 0, 0] })], FAR, long(1200));
});

test("E40: Save lets an old panel past the limit be, shorter or by another name, and refuses it longer", async () => {
  const opened = from("Long", [panel({ w: 1200 })]);
  await refused(opened, [panel({ w: 1200.5 }), RAIL], BIG);
  await refused(opened, [panel({ w: 1200, h: 1100 }), RAIL], BIG);
  for (const now of [{ w: 1200 }, { w: 1100 }, { w: 1200, name: "Top Panel" }, { w: 1200, name: "panel" }]) {
    const r = await save(opened, [panel(now), RAIL]); // another part is added beside it
    assert.equal(r.status, 200, r.refusal);
    assert.deepEqual(r.design!.drawn![0], panel(now));
    assert.deepEqual(buildAround(r.design).steps.map((s) => s.state), ["built", "built"]);
  }
});

test("E40: Save refuses a flange that cannot be, on a plate that was 2000 in out already", async () => {
  const base = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "top", at: [2000, 0, 0], w: 12, h: 8 };
  for (const wrong of [{ height: null }, { height: -5 }, { edge: "middle" }, { angle: 500 }, { colour: "red" }]) {
    await refused(from("Bent", [base]), [base, { kind: "flange", name: "Lip", plate: "Base", edge: "left", height: 2, angle: 90, way: "up", ...wrong }], /Base|Lip/);
  }
});

test("E40: the library's save goes through beside an old panel past the limit, and refuses a new one or that one longer", async () => {
  const library = await import("../src/library.ts");
  const dir = path.join(data, "local"), folder = path.join(data, "shared");
  fs.mkdirSync(folder);
  library.addFolder(folder, dir);
  fs.writeFileSync(path.join(folder, "Shelves.json"), JSON.stringify(from("Shelves", [panel({ w: 1200 })])));
  const opened = await library.openLibraryDesign((await library.scan({ dir })).designs[0]!, dir), who = { by: "Test", why: "E40" };
  const put = (drawn: unknown[]) => library.saveLibraryDesign(opened, { ...opened.design, drawn } as Design, who, dir);
  for (const drawn of [[panel({ w: 1300 })], [panel({ w: 1200 }), panel({ name: "Panel 2", w: 1100 })]]) {
    await assert.rejects(put(drawn), (e: Error) => e.name === "Refusal" && /its width is 1[13]00 in; it must be at most 1000 in/.test(e.message));
  }
  assert.deepEqual(fs.readdirSync(folder), ["Shelves.json"], "refused, and still wrote");
  const { saved } = await put([panel({ w: 1200 }), RAIL]);
  assert.deepEqual(saved.design.drawn!.map((s) => s.name), ["Panel", "Rail"]);
});

test("E40: a step broken for another reason is saved as it was: only the limit is asked", async () => {
  // An extrude put above its own sketch is broken by its place in the list, not by how far out it is.
  const block = [{ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [4, 0], p3: [4, 3], p4: [0, 3] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } }, locks: { k1: { fixed: "p1" }, k2: { horizontal: "l1" }, k3: { vertical: "l2" }, k4: { horizontal: "l3" }, k5: { vertical: "l4" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } } }, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }];
  const r = await save(from("Order", block), [block[1], block[0]]);
  assert.equal(r.status, 200, r.refusal);
  assert.deepEqual(buildAround(r.design).steps.map((s) => s.state), ["broken", "built"]);
});
