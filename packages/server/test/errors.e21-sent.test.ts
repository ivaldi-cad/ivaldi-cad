// Step 2.9g, row E21, the part this piece can have: after each edit of an early step the page is sent the faces as they are now,
// each under the name it had, on the triangles of the new mesh, and a corner that is gone is gone from the answer. The hole and
// the plate that follow their face are the last piece of the step.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import type { DrawnStep } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";
import type { PartFace } from "../../brep/src/faces.ts";
import { circles, names, outline } from "../../brep/test/skin.ts";
import { at, design, look, named, post } from "./ask-faces.ts";

process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });

const ease: DrawnStep = { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 };
/** The row's block: pushed 1 in, its upright edges rounded 1/4, a 1/2 in hole drawn at x, 1. */
const sent = async (plan: DrawnStep, x: number, rounds = [ease]): Promise<SolidOut> => {
  const drawn = [plan, { kind: "extrude", name: "Block", sketch: "Plan", distance: 1, way: "toward" }, ...rounds,
    circles("Dot", [0, 0, 1], [x, 1, 0.5]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" }];
  const { status, json } = await post(base, { design: design(drawn), faces: true });
  assert.equal(status, 200, json.refusal);
  assert.equal(json.solids[0]!.unbuilt, undefined);
  look(json.solids[0]!); // every triangle of the mesh as it is now is on the face that says it has it
  return json.solids[0]!;
};
const rect = (w: number, x = 0) => outline("Plan", [[0, 0], [w, 0], [w, 4], [0, 4]], [x, 0, 0]);
const side = (s: SolidOut, name: string) => { const f: PartFace = named(s.faces, name); assert.ok(f.kind === "flat"); return f.at[0]; };

test("E21: the sketch made 8 x 4, then moved 2 in: the page is sent the same names, each in its new place", async () => {
  const was = await sent(rect(6), 1), wide = await sent(rect(8), 1), moved = await sent(rect(8, 2), 3);
  assert.equal(was.faces!.length, 11); // 6 sides, 4 rounds, 1 hole
  for (const s of [wide, moved]) for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(s[k]!), names(was[k]!));
  at([was, wide, moved].flatMap((s) => [side(s, "Block > l4"), side(s, "Block > l2")]), [0, 6, 0, 8, 2, 10], "the left and the right side");
  at([was, wide, moved].flatMap((s) => named(s.edges, "Block > near + Drill > o1").round!.centre), [1, 1, 1, 1, 1, 1, 3, 1, 1], "the hole's centre");
});

test("E21: one corner cut off: the page is sent a new face under a new name, and the corner that is gone is not sent", async () => {
  const cut = rect(6) as ReturnType<typeof outline>;
  // The back right corner: l2 stops 1 in short, l3 starts 1 in along, and l5 joins them.
  cut.points.p3 = [6, 3]; cut.points.p5 = [5, 4];
  cut.items.l3 = { line: ["p5", "p4"] }; cut.items.l5 = { line: ["p3", "p5"] };
  // Without the rounds: the modeller takes "all upright edges" of a plain box only, and says so.
  const was = await sent(rect(6), 1, []), s = await sent(cut, 1, []), gone = "Block > near + Block > l2 + Block > l3";
  assert.deepEqual(names(s.faces!), [...names(was.faces!), "Block > l5"].sort());
  assert.ok(was.corners!.some((c) => c.name === gone) && !s.corners!.some((c) => c.name === gone));
  at([...named(s.corners, "Block > near + Block > l2 + Block > l5").at, ...named(s.corners, "Block > near + Block > l5 + Block > l3").at], [6, 3, 1, 5, 4, 1], "the new corners");
});
