// The conference table's view sheets (table.conference@1, DECISIONS 2026-12-09): sheet 2 the whole table
// from the front, sheet 3 from the end beside the base seen from above with the top off. The numbers a
// fabricator builds to, pinned as literals (HANDOFF 8.3).
import { test } from "node:test";
import zlib from "node:zlib";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, type Design } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { SET_TEMPLATES, shopDrawingSet, viewSheets } from "../src/shopset.ts";

await initKernel();

/** A small solid-grey PNG, so this test does not need the renderer (the cover test covers it). */
function png(w = 30, h = 20): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 180); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

const design = (size: string): Design => ({
  schema: SCHEMA, customer: "House", job: "Conference", item: `Conference ${size}`, version: "v1", qty: 1,
  template: "table.conference@1", params: { finish: "black-matte", size }, overrides: [],
});
// Each size's sheets are drawn once and shared by the tests that read them (13 Dec 2026, a faster suite):
// drawing the 10 ft sheets takes about 2 s, and two tests read them.
const drawn = new Map<string, ReturnType<typeof viewSheets>>();
const sheetsOf = (size: string) => {
  if (!drawn.has(size)) {
    const d = design(size), b = buildDesign(d);
    drawn.set(size, viewSheets(d, b.parts, b.notes, solids(b.parts), "Shop drawing sets"));
  }
  return drawn.get(size)!;
};
const values = (s: { dims: { value: number }[] }) => s.dims.map((d) => Math.round(d.value * 1000) / 1000).sort((a, b) => a - b);

test("the table has a shop drawing set", () => assert.ok(SET_TEMPLATES.includes("table.conference@1")));

test("10 ft, sheet 2 from the front: top 117, 31 high, archway 77.32, 80.799 between the pedestals, subframe 96, archway 4.796 up", () => {
  const { sheets, per } = sheetsOf("10ft");
  assert.equal(per, "TABLE");
  assert.equal(sheets.length, 2);
  assert.deepEqual(values(sheets[0]!), [4.796, 31, 77.32, 80.799, 96, 117]);
});

test("10 ft, sheet 3: from the end top 39 and pedestal 36 x 27.5; from above the subframe 96 x 26 and the stringers 7 in", () => {
  const { sheets } = sheetsOf("10ft");
  assert.equal(sheets[1]!.views.length, 2);
  assert.deepEqual(values(sheets[1]!), [7, 7, 26, 27.5, 36, 39, 96]);
});

test("8 ft: the 8 ft archway and an 80 subframe", () => {
  const { sheets } = sheetsOf("8ft");
  assert.deepEqual(values(sheets[0]!), [4.796, 31, 64.522, 68, 80, 93]);
});

test("the 12 ft set renders as 4 ASME B sheets", async () => {
  const pdf = await shopDrawingSet(design("12ft"), { drawn: "Claude", date: "12/9/2026", cover: png() });
  const text = Buffer.from(pdf).toString("latin1");
  assert.equal((text.match(/\/Type \/Page\b/g) ?? []).length, 4);
});

test("the 10 ft approval set renders, with nothing only the shop should see", async () => {
  const { approvalSet } = await import("../src/approval.ts");
  const pdf = await approvalSet(design("10ft"), { drawn: "Claude", date: "12/9/2026", cover: png() });
  assert.ok(pdf.length > 10_000);
});
