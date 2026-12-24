// Step 2.18, row E52: a part with several flanges does not open. A 12 x 6 in plate of 16 ga (0.0598 in) with 1 in flanges,
// saved through the server the screen saves with and reopened by "ivaldi cutlist" in a program of its own.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, cutList, SCHEMA, type Design } from "@gerarden-cad/core";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-flanges-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

// Flat = what the legs add, less one bend deduction each. 16 ga, K 0.4, inside radius 0.0598: deduction 0.107694.
const BD = 0.107694;
const flange = (edge: string, way: "up" | "down") => ({ kind: "flange", name: `${edge} lip`, plate: "Tray", edge, height: 1, angle: 90, way });
const tray = (more = {}) => ({ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 1], w: 12, h: 6, ...more });
const design = (item: string, drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Flanges", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
const save = async (item: string, drawn: unknown[]) => {
  const { drawn: _d, ...from } = design(item, []);
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, drawn, params: {}, by: "Test", why: "Flanges", first: true }) });
  return { status: r.status, o: await r.json() as { saved: string; refusal?: string } };
};
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-4, `${what}: ${got}, not ${want}`);

test("E52: 1 in flanges on two, three and four edges of a 12 x 6 16 ga plate, up and down, build, save and reopen in a fresh program with the same weight and flat size, and a rounded corner is refused by name", async () => {
  for (const [item, flanges, w, h] of [
    ["Two", [flange("bottom", "up"), flange("top", "down")], 12, 8 - 2 * BD],
    ["Three", [flange("bottom", "up"), flange("top", "down"), flange("left", "up")], 13 - BD, 8 - 2 * BD],
    ["Four", [flange("bottom", "up"), flange("top", "up"), flange("left", "down"), flange("right", "down")], 14 - 2 * BD, 8 - 2 * BD],
  ] as const) {
    const drawn = [tray(), ...flanges];
    const before = cutList(buildDesign(design(item, drawn)).parts);
    const said = await save(item, drawn);
    assert.equal(said.status, 200, said.o.refusal);
    const r = spawnSync(process.execPath, [path.join(ROOT, "packages/cli/src/ivaldi.ts"), "cutlist", path.join(data, said.o.saved), "--json"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const again = (JSON.parse(r.stdout) as { cutList: { laser: { w: number; h: number; bends: number }[]; weightLb: number } }).cutList;
    assert.equal(again.laser.length, 1);
    assert.equal(again.laser[0]!.bends, flanges.length);
    near(again.laser[0]!.w, w, `${item} flat width`);
    near(again.laser[0]!.h, h, `${item} flat height`);
    assert.deepEqual([again.laser[0]!.w, again.laser[0]!.h, again.weightLb], [before.laser[0]!.w, before.laser[0]!.h, before.weightLb], `${item}: the same as before it was saved`);
  }
  // Two flanges leave a plain rectangle: 12 x 7.784612 x 0.0598 thick x 0.2836 lb per cubic inch.
  near(cutList(buildDesign(design("Two", [tray(), flange("bottom", "up"), flange("top", "down")])).parts).weightLb, 12 * (8 - 2 * BD) * 0.0598 * 0.2836, "weight");

  // Two flanges that meet at a rounded corner, so a program that only looks at a lone flange is caught.
  const rounded = await save("Rounded", [tray({ r: 0.5 }), flange("bottom", "up"), flange("left", "down")]);
  assert.equal(rounded.status, 400);
  assert.match(rounded.o.refusal!, /"Tray 12 x 6".*square corners/);
});
