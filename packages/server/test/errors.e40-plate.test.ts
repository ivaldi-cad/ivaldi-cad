// Step 2.46g, row E40: a design saved with a panel or a place past 1000 in, before there was a limit, is not lost: the list has
// it as a design that opens, not as a file that cannot be opened, and the file is not touched.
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

test("E40: a saved design with a panel 1200 in long, or one 100000 in away, is on the list and opens with that step named", async () => {
  const dir = path.join(data, "designs", "Shop Stock", "Far");
  fs.mkdirSync(dir, { recursive: true });
  const old = { "Long v1.json": file("Long", [panel({ w: 1200 })]), "Away v1.json": file("Away", [panel({ at: [100000, 0, 0] })]) };
  for (const [name, d] of Object.entries(old)) fs.writeFileSync(path.join(dir, name), JSON.stringify(d));
  const list = await (await fetch(`${url}/api/designs`)).json() as { name: string; design: Design; cannotOpen?: true }[];
  for (const [item, words] of [["Long", /"Panel": at 1200 x 20 it is too big; each side must be at most 1000 in/], ["Away", /"Panel": its corner is at X 100000, more than 1000 in/]] as const) {
    const row = list.find((d) => d.name.includes(item));
    assert.ok(row && !row.cannotOpen, `${item}: ${row?.name}`);
    assert.match(buildAround(row.design).steps[0]!.why!, words);
  }
  for (const [name, d] of Object.entries(old)) assert.equal(fs.readFileSync(path.join(dir, name), "utf8"), JSON.stringify(d));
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
const BIG = /^"Panel": at .* it is too big; each side must be at most 1000 in/, FAR = /^"Panel": its corner is at [XYZ] -?\d+, more than 1000 in from the origin/;

test("E40: Save refuses a new plate past the limit, drawn so, turned on so or taken there by a named size", async () => {
  await refused(from("New", []), [panel({ w: 1200 })], BIG);
  await refused(from("New", []), [panel({ at: [0, -100000, 0] })], FAR);
  await refused(from("New", [panel({})]), [panel({ h: 1000.0625 })], BIG);
  await refused(from("New", [panel({ w: 1200, off: true })]), [panel({ w: 1200 })], BIG);
  await refused(from("New", [panel({ w: 1200 })]), [panel({ w: 1200 }), panel({ name: "Panel 2", w: 1200 })], /^"Panel 2": at 1200 x 20 it is too big/);
  const long = (value: number) => [{ name: "long", value }];
  await refused(from("Sized", [panel({ w: "long" })], { sizes: long(48) }), [panel({ w: "long" })], BIG, long(1200));
  await refused(from("Sized", [panel({ at: ["long", 0, 0] })], { sizes: long(48) }), [panel({ at: ["long", 0, 0] })], FAR, long(1200));
});

test("E40: Save lets a plate that was past the limit already be, or come nearer, and refuses it further out or past it another way", async () => {
  for (const [item, old, nearer, further, words] of [
    ["Long", { w: 1200 }, { w: 1100 }, { w: 1200.5 }, BIG], ["Away", { at: [-2000, 0, 0] }, { at: [-1500, 6, 0] }, { at: [-2001, 0, 0] }, FAR],
    ["Long and high", { w: 1200 }, { w: 1200, h: 900 }, { w: 1200, h: 1100 }, BIG], ["Away and up", { at: [2000, 0, 0] }, { at: [2000, 0, 900] }, { at: [2000, 0, 1100] }, /its corner is at Z 1100/],
  ] as [string, object, object, object, RegExp][]) {
    const opened = from(item, [panel(old)]);
    await refused(opened, [panel(further), RAIL], words);
    for (const now of [old, nearer]) {
      const r = await save(opened, [panel(now), RAIL]); // another part is added beside it
      assert.equal(r.status, 200, r.refusal);
      assert.deepEqual(r.design!.drawn![0], panel(now));
      assert.deepEqual(buildAround(r.design).steps.map((s) => `${s.name} ${s.state}`), ["Panel broken", "Rail built"]);
    }
  }
});

test("E40: a step broken for another reason is saved as it was: only the limit is asked", async () => {
  // An extrude put above its own sketch is broken by its place in the list, not by how far out it is.
  const block = [{ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [4, 0], p3: [4, 3], p4: [0, 3] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } }, locks: { k1: { fixed: "p1" }, k2: { horizontal: "l1" }, k3: { vertical: "l2" }, k4: { horizontal: "l3" }, k5: { vertical: "l4" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } } }, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }];
  const r = await save(from("Order", block), [block[1], block[0]]);
  assert.equal(r.status, 200, r.refusal);
  assert.deepEqual(buildAround(r.design).steps.map((s) => s.state), ["broken", "built"]);
});
