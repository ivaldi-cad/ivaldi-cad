// Step 2.9k, rows E21 and E36, the part it can have: the page is sent the faces of a bought part as it is now, and any place pointed
// at is of one face. What lights up and what is clicked is step 2.9b's, and a hole or a plate that follows its face is step 2.9g's.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import type { Vec3 } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import type { SolidOut } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-errors-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { at } = await import("./ask-faces.ts");
const { bought, drilled, faced, facing, whole } = await import("./ask-bought.ts");
const { block } = await import("../../brep/test/outside-files.ts");
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { await initKernel(); server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const hole = (s: SolidOut): Vec3 => { const f = s.faces!.filter((x) => x.kind === "cylinder"); assert.equal(f.length, 1); return (f[0] as { centre: Vec3 }).centre; };

test("E21: the part moved, renamed, its file swapped for a wider one and put back: each answer is of the part as it is then, and no name in it can be followed", async () => {
  // 6 and 8 wide, the hole 1 in from the left and the front of both.
  const six = await bought("Hinge", [{ shape: drilled() }]), eight = await bought("Hinge", [{ shape: drilled(8) }]), sent = async (step: object) => { const s = (await faced(base, [step])).solids[0]!; whole(s); return s; };
  const was = await sent(six);
  for (const [step, x, w] of [[six, 0, 6], [{ ...six, at: [2, 0, 0] }, 2, 6], [{ ...six, name: "Gate", at: [2, 0, 0] }, 2, 6], [{ ...eight, at: [2, 0, 0] }, 2, 8], [six, 0, 6]] as const) {
    const s = await sent(step);
    assert.equal(s.name, step.name);
    at(hole(s), [x + 1, 1, 0.5], "the hole");
    facing(s, [1, 0, 0], x + w); facing(s, [-1, 0, 0], -x);
  }
  assert.deepEqual(await sent(six), was); // asked again, the same answer
});

/** What a line of sight straight down at x, y meets first, by part and face. */
function under(solids: readonly SolidOut[], x: number, y: number): string[] {
  let best = -Infinity, hit: string[] = [];
  for (const s of solids) for (let t = 0; t < s.mesh.indices.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = s.mesh.indices[3 * t + k]! * 3; return s.mesh.positions.slice(i, i + 3); }) as [number[], number[], number[]];
    const across = (p: number[], q: number[]) => (q[0]! - p[0]!) * (y - p[1]!) - (q[1]! - p[1]!) * (x - p[0]!), [u, v, w] = [across(b, c), across(c, a), across(a, b)], sum = u + v + w;
    if (Math.abs(sum) < 1e-9 || Math.min(u / sum, v / sum, w / sum) < 0) continue;
    const z = (u * a[2]! + v * b[2]! + w * c[2]!) / sum;
    if (z > best) { best = z; hit = s.faces!.filter((f) => f.triangles.some(([first, count]) => t >= first && t < first + count)).map((f) => `${s.name}: ${f.name}`); }
  }
  return hit;
}

test("E36: each place pointed at on a part of two bodies is of one face, the nearest: the lid before the block under it, and nothing through the hole", async () => {
  // The block with its hole at 1, 1, and in the same file a lid 2 x 4 x 1 over its right end, from Z 3 to 4.
  const { solids } = await faced(base, [await bought("Box", [{ shape: drilled() }, { shape: block(4, 0, 3, 2, 4, 1) }])]), [s] = solids;
  assert.deepEqual(under(solids, 5.1, 1.3), [`Box: ${facing(s!, [0, 0, 1], 4).name}`]);
  assert.deepEqual(under(solids, 2.7, 1.3), [`Box: ${facing(s!, [0, 0, 1], 1).name}`]);
  assert.deepEqual(under(solids, 1.05, 1.02), []); // down the hole
  assert.deepEqual(under(solids, 7, 2), []);
});
