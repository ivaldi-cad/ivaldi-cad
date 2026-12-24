// Step 2.18, row E22: the save went through and its reply was lost on the way back.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e22-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (o: object) => {
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "Saving check", ...o }) });
  return { status: r.status, o: await r.json() as { refusal?: string; saved: string; version: string; design: Design } };
};
const fresh = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Saving", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const plate = (w: number) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10 });
const files = (item: string) => (fs.readdirSync(path.join(data, "designs"), { recursive: true }) as string[]).map((f) => path.basename(f)).filter((f) => f.startsWith(item)).sort();

test("E22: the same save pressed again after its reply was lost makes one version, not two", async () => {
  const first = await save({ from: fresh("Reply"), first: true, drawn: [plate(20)] });
  const o = { from: first.o.design, drawn: [plate(24)] };
  await save(o); // it reached the disk; the screen never saw this answer, so the same work is saved again
  await save(o);
  assert.deepEqual(files("Reply"), ["Reply v1.json", "Reply v2.json"], "one press of Save again made a second copy of the same design");
});
