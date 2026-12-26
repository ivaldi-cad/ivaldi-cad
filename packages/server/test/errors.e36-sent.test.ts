// Step 2.9g, row E36, the part this piece can have: what the page is sent says for any place pointed at which one face it is, so
// what lights up and what a click takes can be the same. Lighting and clicking are step 2.9b's.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import type { SolidOut } from "../src/solids.ts";
import { block, circles, outline } from "../../brep/test/skin.ts";
import { at, design, named, post } from "./ask-faces.ts";

process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ({ solids } = (await post(base, { design: design(drawn), faces: true })).json);
});
after(() => { server.close(); });

/** The row's block, 6 x 4 x 1 with a 1 in hole in its middle, and another 2 in above its left end: 2 x 4 x 1, from Z 3 to 4. */
const drawn = [...block(), circles("Dot", [0, 0, 1], [3, 2, 1]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" },
  outline("Lid plan", [[0, 0], [2, 0], [2, 4], [0, 4]], [0, 0, 3]), { kind: "extrude", name: "Lid", sketch: "Lid plan", distance: 1, way: "toward" }];
let solids: SolidOut[];

/** What a line of sight straight down at x, y meets first: its triangle, and every face that says it has that triangle. */
function under(x: number, y: number): string[] {
  let best = -Infinity, hit: string[] = [];
  for (const s of solids) for (let t = 0; t < s.mesh.indices.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => { const i = s.mesh.indices[3 * t + k]! * 3; return s.mesh.positions.slice(i, i + 3); }) as [number[], number[], number[]];
    const across = (p: number[], q: number[]) => (q[0]! - p[0]!) * (y - p[1]!) - (q[1]! - p[1]!) * (x - p[0]!), [u, v, w] = [across(b, c), across(c, a), across(a, b)], sum = u + v + w;
    if (Math.abs(sum) < 1e-9 || Math.min(u / sum, v / sum, w / sum) < 0) continue;
    const z = (u * a[2]! + v * b[2]! + w * c[2]!) / sum;
    if (z > best) { best = z; hit = s.faces!.filter((f) => f.triangles.some(([first, count]) => t >= first && t < first + count)).map((f) => f.name); }
  }
  return hit;
}

test("E36: each place pointed at is of one face, the nearest: the lid before the block behind it, and nothing through the hole", () => {
  assert.deepEqual(under(1.1, 1.3), ["Lid > near"]);
  assert.deepEqual(under(4.7, 1.3), ["Block > near"]);
  assert.deepEqual(under(3.1, 2.2), []); // down the hole
  assert.deepEqual(under(7, 2), []);
});

test("E36: all upright edges of the block except those on the back are 2 of 4, and the hole's edge is one thing with its centre", () => {
  const s = named(solids, "Block"), upright = s.edges!.filter((e) => !e.round && e.a[0] === e.b[0] && e.a[1] === e.b[1]);
  assert.equal(upright.length, 4);
  assert.deepEqual(upright.filter((e) => !e.faces.includes("Block > l3")).map((e) => e.name).sort(), ["Block > l1 + Block > l2", "Block > l1 + Block > l4"]);
  at(named(s.edges, "Block > near + Drill > o1").round!.centre, [3, 2, 1], "the hole's edge");
  for (const one of solids) for (const list of [one.faces!, one.edges!, one.corners!]) assert.equal(new Set(list.map((x) => x.name)).size, list.length);
});
