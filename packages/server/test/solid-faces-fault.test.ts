// Step 2.9g, third piece: the naming of one solid fails, by a made up fault in facesOf. That solid is still sent, with its mesh,
// weight and checks, and says that its faces could not be read.
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { design, named, post } from "./ask-faces.ts";

const fault: { of?: string | undefined; extra?: boolean; met: number } = (globalThis as { facesFault?: { of?: string; extra?: boolean; met: number } }).facesFault = { met: 0 };
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (!url.endsWith("/packages/brep/src/faces.ts")) return r;
    const was = String(r.source), now = was.replace("export function facesOf(", `export function facesOf(...a) { const f = globalThis.facesFault, p = a[0]; if (f.of && (p.bent?.where ?? p.steps[0].feature.sourceName) === f.of) { f.met++; if (f.extra) { const s = facesOfReal(...a); return { ...s, own: [...s.own, 0] }; } throw new Error("made up failure"); } return facesOfReal(...a); }\nfunction facesOfReal(`);
    assert.notEqual(now, was, "facesOf is not in faces.ts any more");
    return { ...r, source: now };
  },
});
const { block } = await import("../../brep/test/skin.ts"); // it loads faces.ts, so after the fault is in place
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
MODELLER.here = () => true; // the fault is in this program only
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });

const second = [{ ...block()[0]!, name: "Plan 2", at: [10, 0, 0] }, { kind: "extrude", name: "Other", sketch: "Plan 2", distance: 1, way: "toward" }];
const fold = [{ kind: "plate", name: "Base", plane: "top", at: [0, 10, 0.1196], stock: "sheet 11ga", w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }];

test("the naming fails for one solid or one bent plate: it is sent as it was, says so, and the others have their faces", async (t) => {
  const said = t.mock.method(console, "error", () => {});
  const o = { design: design([...block(), ...second, ...fold]) }, plain = (await post(base, o)).json;
  assert.deepEqual(plain.solids.map((s) => s.name), ["Block", "Other", "Base"]);
  for (const one of ["Other", "Base"]) {
    fault.of = one; fault.met = 0;
    const { status, json } = await post(base, { ...o, faces: true });
    assert.equal(status, 200, json.refusal);
    assert.equal(fault.met, 1);
    assert.deepEqual(named(json.solids, one), { ...named(plain.solids, one), noFaces: `The faces of ${one} could not be read, so none of them can be picked. Nothing else about it is changed by that.` });
    assert.deepEqual(json.checks, plain.checks);
    for (const s of json.solids) if (s.name !== one) assert.equal(s.faces!.length, s.name === "Base" ? 10 : 6, s.name);
    assert.match(String(said.mock.calls.at(-1)?.arguments[0]), new RegExp(`the faces of ${one} could not be read: made up failure`));
  }
});

test("the mesh and the body do not have the same faces: the triangles are not given to the wrong ones, and the solid says so", async (t) => {
  t.mock.method(console, "error", () => {});
  Object.assign(fault, { of: "Block", extra: true, met: 0 });
  const { solids: [s] } = (await post(base, { design: design(block()), faces: true })).json;
  assert.equal(fault.met, 1);
  assert.match(s!.noFaces!, /^The faces of Block could not be read/);
  assert.equal(s!.faces, undefined);
});
