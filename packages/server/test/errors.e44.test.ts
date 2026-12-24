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
const { readJournal, hashOf } = await import("../src/journal.ts");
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
const entries = () => readJournal("Shop Stock Bloat").entries;
const from = { schema: SCHEMA, customer: "Shop Stock", job: "Bloat", item: "Stool", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
/** What a version should hold: the first design with what differs. */
const version = (more: object = {}) => ({ ...from, drawn: parts, ...more }) as unknown as Design;
/** One saved version, by its own name: the file holds exactly what it should at exactly that length, and the record has one design entry and one check for it. */
const holds = (saved: string, want: Design) => {
  const text = fs.readFileSync(path.join(data, saved), "utf8"), name = `${want.item} ${want.version}`;
  assert.deepEqual(JSON.parse(text), want, `${name}: each part once, where it was put, and nothing more`);
  assert.equal(Buffer.byteLength(text), Buffer.byteLength(JSON.stringify(want, null, 2) + "\n"), `${name}: bytes in the file`);
  const mine = entries().filter((e) => e.item === want.item && e.version === want.version);
  assert.deepEqual(mine.map((e) => e.kind).sort(), ["check", "design"], `${name}: one design entry and its check`);
  for (const e of mine) assert.equal((e.data as { sha256: string }).sha256, hashOf(want), `${name}: the ${e.kind} entry is of this version`);
  assert.deepEqual((mine.find((e) => e.kind === "design")!.data as { design: Design }).design, want, `${name}: the record's copy`);
  return Buffer.byteLength(text);
};

test("E44: 20 times reopened, a part moved 1 in and saved, moved back and saved, then saved for another item: the file is the same size within 1 percent, holds each part once, and the record gains one design entry a version", async () => {
  let at = await save({ from, drawn: parts, first: true });
  assert.equal(at.status, 200, at.o.refusal);
  const first = holds(at.o.saved, version());
  const same1 = (bytes: number) => assert.ok(Math.abs(bytes - first) <= first / 100, `${bytes} bytes, ${first} bytes first`);
  let n = 1;
  for (let i = 0; i < 20; i++) {
    for (const by of [1, -1]) {
      const d = await reopen(at.o.saved), drawn = moved(d, by);
      at = await save({ from: d, drawn });
      assert.equal(at.status, 200, at.o.refusal);
      same1(holds(at.o.saved, version({ version: `v${++n}`, drawn: by === 1 ? moved(version(), 1) : parts })));
    }
  }
  const last = await reopen(at.o.saved);
  assert.equal(last.version, "v41");
  assert.equal(entries().length, 82, "41 versions, and nothing else in the record");

  // A save that changes nothing is refused and writes no record.
  const same = await save({ from: last, drawn: last.drawn });
  assert.equal(same.status, 400, "a save with nothing changed");
  assert.equal(entries().length, 82, "the refused save wrote nothing");

  const { drawn, ...rest } = last;
  const other = await save({ from: { ...rest, item: "Stool B", version: "v1" }, drawn, first: true });
  assert.equal(other.status, 200, other.o.refusal);
  same1(holds(other.o.saved, version({ item: "Stool B" })));
  assert.equal(entries().length, 84);
});
