// Step 2.18, row E44: a design bloats when it is saved over and over. Through the server the screen saves with.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bloat-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { readJournal } = await import("../src/journal.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (o: object) => {
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "Move and back", ...o }) });
  return { status: r.status, o: await r.json() as { refusal?: string; saved: string } };
};
const reopen = async (saved: string) => (await (await fetch(`${base}/designs`)).json() as { saved?: string; design: Design }[]).find((e) => e.saved === saved)!.design;
const parts = [
  { kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 },
  { kind: "member", name: "Leg", stock: "tube 2x2 11ga", from: [10, 1, 0.1196], to: [10, 1, 12] },
];
const moved = (d: Design, by: number) => d.drawn!.map((s) => (s.kind === "plate" && "at" in s ? { ...s, at: [s.at[0] + by, s.at[1], s.at[2]] } : s));
const size = (saved: string) => fs.statSync(path.join(data, saved)).size;
const entries = () => readJournal("Shop Stock Bloat").entries;

test("E44: 20 times reopened, a part moved 1 in and saved, moved back and saved, then saved for another item: the file is the same size within 1 percent, holds each part once, and the record gains one design entry a version", async () => {
  const from = { schema: SCHEMA, customer: "Shop Stock", job: "Bloat", item: "Stool", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
  let at = await save({ from, drawn: parts, first: true });
  assert.equal(at.status, 200, at.o.refusal);
  const first = size(at.o.saved);
  const kinds = () => entries().reduce((n, e) => ({ ...n, [e.kind]: (n[e.kind] ?? 0) + 1 }), {} as Record<string, number>);
  assert.deepEqual(kinds(), { design: 1, check: 1 });
  for (let i = 0; i < 20; i++) {
    for (const by of [1, -1]) {
      const d = await reopen(at.o.saved);
      at = await save({ from: d, drawn: moved(d, by) });
      assert.equal(at.status, 200, at.o.refusal);
    }
  }
  const last = await reopen(at.o.saved);
  assert.deepEqual(last.drawn, parts, "20 moves there and back leave the parts as first drawn");
  assert.deepEqual(last.drawn!.map((s) => s.name), ["Top", "Leg"]);
  assert.ok(Math.abs(size(at.o.saved) - first) <= first / 100, `${size(at.o.saved)} bytes after, ${first} bytes first`);
  assert.deepEqual(kinds(), { design: 41, check: 41 }, "one design entry (and its check) for each of the 41 versions");

  // A save that changes nothing is refused and writes no record.
  const same = await save({ from: last, drawn: last.drawn });
  assert.equal(same.status, 400, "a save with nothing changed");
  assert.equal(entries().length, 82);

  const { drawn, ...rest } = last;
  const other = await save({ from: { ...rest, item: "Stool B", version: "v1" }, drawn, first: true });
  assert.equal(other.status, 200, other.o.refusal);
  const copy = await reopen(other.o.saved);
  assert.deepEqual([copy.item, copy.drawn], ["Stool B", parts]);
  assert.ok(Math.abs(size(other.o.saved) - first) <= first / 100, `${size(other.o.saved)} bytes for the other item, ${first} bytes first`);
  assert.deepEqual(kinds(), { design: 42, check: 42 });
});
