// Step 2.9g, third piece: each triangle goes to the face it is of, by the face's own number, whatever the mesh leaves out or gives
// twice. The modeller's mesh leaves out a face with no triangles and gives a face it meets twice two groups; its list of faces does
// neither. No design draws such a body today, so here one stands in for a block's, made of the block's own faces.
import { registerHooks } from "node:module";
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import type { Placement } from "@gerarden-cad/core";
import type { Shape3D, ShapeMesh } from "replicad";
import type { SolidOut } from "../src/solids.ts";

// A plate drawn in the program stands on one of three planes. Set, this is where the next ones stand instead.
const stands: { at?: Placement | undefined } = (globalThis as { standsAt?: { at?: Placement } }).standsAt = {};
let met = 0;
registerHooks({
  load(url, context, next) {
    const r = next(url, context), was = String(r.source);
    if (!url.includes("/packages/core/src/") || !was.includes("export function planeFrame(")) return r;
    met++;
    return { ...r, source: was.replace("export function planeFrame(", "export function planeFrame(...a) { return globalThis.standsAt.at ?? planeFrameReal(...a); }\nfunction planeFrameReal(") };
  },
});
process.env.IVALDI_BACKUP = "off";
// These load core, so after the place can be made up.
const { fault } = await import("./solid-faults.ts");
const { areas, at, design, less, look, named, post, wall } = await import("./ask-faces.ts");
const { cast, getOC } = await import("replicad");
const { placement } = await import("@gerarden-cad/core");
const { block } = await import("../../brep/test/skin.ts");
const { start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
const here = MODELLER.here;
MODELLER.here = () => here() || !!stands.at;
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });
afterEach(() => { fault.replay = undefined; stands.at = undefined; });

type Faces = Shape3D["faces"];
/** The 6 x 4 x 1 block asked for with its faces, its body's list of faces and its mesh those of what is given. */
async function shown(of: (body: Shape3D) => Shape3D, change: (m: ShapeMesh) => void = () => {}, faces?: (list: Faces) => Faces): Promise<SolidOut> {
  let times = 0;
  fault.replay = (real) => new Map([...real].map(([name, r]) => {
    const part = r as { body: Shape3D }, body = of(part.body);
    return [name, { ...part, body: Object.create(part.body, {
      faces: { get: () => (faces ? faces(body.faces) : body.faces) },
      mesh: { value: (o: object) => { times++; const m = body.mesh(o); change(m); return m; } },
    }) as Shape3D }];
  }));
  const { status, json } = await post(base, { design: design(block()), faces: true });
  assert.equal(status, 200, json.refusal);
  assert.ok(times, "the mesh is the made up one");
  assert.ok(json.checks!.length);
  return json.solids[0]!;
}
/** The block's own face that looks this way. */
const facing = (body: Shape3D, k: 0 | 1 | 2, way: number) => body.faces.find((f) => f.normalAt().toTuple()[k] * way > 0.9)!.wrapped;
/** Faces in one body, in this order, one as often as it is given. */
function together(...list: unknown[]): Shape3D {
  const oc = getOC(), all = new oc.TopoDS_Compound(), b = new oc.TopoDS_Builder();
  b.MakeCompound(all);
  for (const f of list) b.Add(all, f as never);
  return cast(all) as Shape3D;
}
/** A flat face that looks up from a height, across this far each way; with no size it has no end, and gets no triangles. */
function sheet(z: number, size?: number) {
  const oc = getOC(), plane = new oc.gp_Pln(new oc.gp_Pnt(0, 0, z), new oc.gp_Dir(0, 0, 1));
  return (size === undefined ? new oc.BRepBuilderAPI_MakeFace(plane) : new oc.BRepBuilderAPI_MakeFace(plane, 0, size, 0, size)).Face();
}
const unread = (s: SolidOut) => { assert.match(s.noFaces ?? "its faces were sent", /^The faces of Block could not be read/); assert.equal(s.faces, undefined); assert.ok(s.mesh.indices.length && s.volume > 0); };

test("a face with no end, the top twice and the front: 3 faces and 3 groups, and each triangle is on its own face", async () => {
  const s = await shown((b) => together(sheet(50), facing(b, 2, 1), facing(b, 2, 1), facing(b, 1, -1)));
  assert.equal(s.noFaces, undefined);
  areas(s, { "face #1": 0, "Block > near": 48, "Block > l1": 6 }); // the top's 24 sq in twice over, as the mesh has them
  assert.deepEqual(named(s.faces, "face #1").triangles, []);
  assert.equal(named(s.faces, "Block > near").triangles.reduce((n, [, count]) => n + count, 0), 4);
});

test("a sliver of 1e-12 in with no triangles keeps its name and its place, and the top is still sent", async () => {
  const s = await shown((b) => together(sheet(50, 1e-12), facing(b, 2, 1)));
  assert.equal(s.noFaces, undefined);
  areas(s, { "face #1": 0, "Block > near": 24 });
  const f = named(s.faces, "face #1");
  assert.ok(f.kind === "flat");
  assert.deepEqual(f.triangles, []);
  at(f.at, [0, 0, 50], "the sliver's place");
  at(f.normal, [0, 0, 1], "the way it looks");
});

test("a group with a number no face has, or two faces with one number: the solid says its faces could not be read", async (t) => {
  t.mock.method(console, "error", () => {});
  unread(await shown((b) => b, (m) => { m.faceGroups[2]!.faceId++; }));
  // Two that really share one: in the list of faces and in the mesh both.
  unread(await shown((b) => b, (m) => { m.faceGroups[1]!.faceId = m.faceGroups[0]!.faceId; }, (list) => list.map((f, i) => (i === 1 ? Object.create(f, { hashCode: { value: list[0]!.hashCode } }) as typeof f : f))));
});

test("groups that miss a triangle, have one twice, cut one or run past the end: the solid says its faces could not be read", async (t) => {
  t.mock.method(console, "error", () => {});
  look(await shown((b) => b)); // as it is, all is well
  look(await shown((b) => b, (m) => { m.faceGroups.reverse(); })); // and in any order
  const wrong: ((g: ShapeMesh["faceGroups"]) => void)[] = [(g) => { g.pop(); }, (g) => { g.shift(); }, (g) => { g.splice(2, 1); }, (g) => { g.push({ ...g[0]! }); }, (g) => { g[1]!.start -= 3; }, (g) => { g[1]!.count -= 3; }, (g) => { g.at(-1)!.count += 3; }, (g) => { g[1]!.count -= 1; g[2]!.start -= 1; g[2]!.count += 1; }];
  for (const change of wrong) unread(await shown((b) => b, (m) => change(m.faceGroups)));
});

test("a bent plate that leans, its lip stopped 3 in short: every triangle on its face, in the room", async () => {
  // 12 x 6, 11 ga, its X leaning 3 in 5 along and 4 in 5 up, so its near side looks along -0.8, 0, 0.6. A bend takes 0.2392. The lip runs
  // from 3 to 12; the slot beside it is T wide and 0.2392 + T = 0.3588 deep.
  stands.at = placement([10, 20, 5], [0.6, 0, 0.8], [0, 1, 0]);
  const T = 0.1196, flat = 72 - 9 * 0.2392 - T * 0.3588;
  const { solids: [s] } = (await post(base, { design: design([{ kind: "plate", name: "Base", plane: "top", at: [0, 0, 0], stock: "sheet 11ga", w: 12, h: 6 },
    { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up", from: 3, holes: [{ x: 6, y: 1, d: 0.5 }] }]), faces: true })).json;
  assert.ok(met, "the place is the made up one");
  const end: [number, number] = [1.7608 * T + Math.PI * (0.2392 ** 2 - T ** 2) / 4, 0.01 * T];
  areas(s!, {
    near: flat, far: flat, top: 12 * T, left: 6 * T, right: [5.7608 * T + end[0], end[1]], "bottom beside Lip > start relief side": (3 - T) * T,
    "Lip > start relief side": 0.3588 * T, "Lip > start relief floor": T * T, "Lip > start": [end[0] + T * T, end[1]],
    "Lip > near": less(9 * 1.7608, 0.5), "Lip > far": less(9 * 1.7608, 0.5), "Lip > tip": 9 * T, "Lip > bend near": wall(2 * T, 9, 0.25), "Lip > bend far": wall(4 * T, 9, 0.25), "Lip > hole": wall(0.5, T),
  });
  const near = named(s!.faces, "near");
  assert.ok(near.kind === "flat");
  at(near.normal, [-0.8, 0, 0.6], "the way its near side looks");
  at(named(s!.edges, "Lip > near + Lip > hole").round!.centre, [10 + 0.6 * 6 - 0.8, 20 + T, 5 + 0.8 * 6 + 0.6], "the hole's centre inside"); // 6 along, T in, 1 up
  assert.ok(s!.faces!.every((f) => !f.loose));
});
