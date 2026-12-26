// Step 2.9g, third piece: which of the modeller's own faces each named face is made of, so a face can be tied to its triangles;
// and faces.ts on its own, for the page.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { measureArea } from "replicad";
import type { DrawnStep } from "@gerarden-cad/core";
import { initKernel, replayDrawn } from "../src/index.ts";
import { facesOf } from "../src/faces.ts";
import { block, drill, outline } from "./skin.ts";

before(() => initKernel());

/** The area of each named face, added up from the modeller's own faces it says it is made of. */
function areas(drawn: DrawnStep[]): Record<string, number> {
  const part = replayDrawn(drawn).get("Block")!, { faces, own } = facesOf(part, drawn), out = faces.map(() => 0);
  assert.equal(own.length, part.body!.faces.length, "each of the modeller's faces is in one");
  part.body!.faces.forEach((f, i) => { out[own[i]!]! += measureArea(f); });
  return Object.fromEntries(faces.map((f, i) => [f.name, out[i]!]));
}
const same = (got: Record<string, number>, want: Record<string, number>) => {
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort());
  for (const [k, a] of Object.entries(want)) assert.ok(Math.abs(got[k]! - a) < 1e-6, `${k} is ${got[k]} sq in, not ${a}`);
};

test("a 6 x 4 x 1 block with a 1/2 in hole: the modeller's own faces add up to each named face", () => {
  const top = 6 * 4 - Math.PI * 0.25 ** 2; // 24 less the hole
  same(areas([...block(), ...drill]), { "Block > near": top, "Block > far": top, "Block > l1": 6, "Block > l3": 6, "Block > l2": 4, "Block > l4": 4, "Drill > o1": Math.PI * 0.5 * 1 });
});

test("a front drawn as two lines end to end is one face, made of both of the modeller's", () => {
  // 6 x 4 x 1 again, its front edge drawn 0 to 2 and then 2 to 6: 2 and 4 sq in, one front of 6.
  const drawn: DrawnStep[] = [outline("Plan", [[0, 0], [2, 0], [6, 0], [6, 4], [0, 4]]), { kind: "extrude", name: "Block", sketch: "Plan", distance: 1, way: "toward" }];
  assert.equal(replayDrawn(drawn).get("Block")!.body!.faces.length, 7);
  same(areas(drawn), { "Block > near": 24, "Block > far": 24, "Block > l1": 6, "Block > l3": 4, "Block > l4": 6, "Block > l5": 4 });
});

test("a plate read from the package's own door, ./faces, loads no modeller", () => {
  const script = `
    import { registerHooks } from "node:module";
    const seen = [];
    registerHooks({ load(url, c, next) { seen.push(url); return next(url, c); } });
    const { partFaces } = await import("@gerarden-cad/brep/faces");
    const { drawnParts, checkDrawn } = await import("@gerarden-cad/core");
    const [plate] = drawnParts(checkDrawn([{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 3 }]), 1);
    console.log(JSON.stringify({ faces: partFaces(plate).faces.length, modeller: seen.filter((u) => /replicad|opencascade|\\.wasm/.test(u)) }));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: import.meta.dirname, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { faces: 6, modeller: [] });
});
