// Step 2.9k: the faces of one body of a bought part cannot be read, by a made up fault in facesOf. The whole part then has no
// faces, never those of its other body as if they were all, and everything else about it and the parts beside it is as it was.
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";

type How = "fails" | "miscounts" | "throws later" | "refuses later";
const fault: { how?: How | undefined; met: number; refusal?: () => Error } = (globalThis as { bodyFault?: { met: number } }).bodyFault = { met: 0 };
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (!url.endsWith("/packages/brep/src/faces.ts")) return r;
    const was = String(r.source), now = was.replace("export function facesOf(", `export function facesOf(...a) { const f = globalThis.bodyFault, s = facesOfReal(...a); if (!f.how || a[0].nth !== 2) return s; f.met++; if (f.how === "fails") throw new Error("made up failure"); if (f.how === "miscounts") s.own.pop(); else s.edges = { [Symbol.iterator]() { throw f.how === "refuses later" ? f.refusal() : new Error("made up failure"); } }; return s; }\nfunction facesOfReal(`);
    assert.notEqual(now, was, "facesOf is not in faces.ts any more");
    return { ...r, source: now };
  },
});
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-fault-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { block } = await import("../../brep/test/outside-files.ts"); // it loads faces.ts, so after the fault is in place
const { getOC } = await import("replicad");
const { Refusal } = await import("@gerarden-cad/core");
fault.refusal = () => new Refusal("made up refusal");
const { initKernel } = await import("@gerarden-cad/brep");
const { design, named, post } = await import("./ask-faces.ts");
const { bought, whole } = await import("./ask-bought.ts");
const { start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
MODELLER.here = () => true; // the fault is in this program only
let server: http.Server, base = "";
before(async () => { await initKernel(); server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("one body of two cannot be read, its numbers do not add up, or anything after that throws: the part has none of its faces, says so, and all else is as it was", async (t) => {
  t.mock.method(console, "error", () => {});
  const o = { design: design([await bought("Caster", [{ shape: block(0, 0, 0, 2, 3, 1) }, { shape: block(5, 0, 0, 1, 1, 4) }]), await bought("Foot", [{ shape: block(0, 0, 0, 1, 1, 1) }], { at: [0, 20, 0] })]) }, plain = (await post(base, o)).json;
  const lost: string[] = [];
  for (const how of ["fails", "miscounts", "throws later", "refuses later"] as const) {
    fault.how = how; fault.met = 0;
    const { status, json } = await post(base, { ...o, faces: true });
    assert.equal(fault.met, 1, how);
    if (status !== 200 || named(json.solids, "Caster").unbuilt) { lost.push(`${how}: ${json.refusal ?? named(json.solids, "Caster").unbuilt}`); continue; }
    assert.deepEqual(named(json.solids, "Caster"), { ...named(plain.solids, "Caster"), noFaces: "The faces of Caster could not be read, so none of them can be picked. Nothing else about it is changed by that." });
    assert.deepEqual(json.checks, plain.checks);
    assert.equal(Object.keys(whole(named(json.solids, "Foot"))).length, 6);
  }
  assert.deepEqual(lost, []);
});

test("the modeller gives no number for how loose a part is, or only its edges are loose: it has no faces, and says why", async (t) => {
  fault.how = undefined;
  const o = { design: design([await bought("Foot", [{ shape: block(0, 0, 0, 1, 1, 1) }])]), faces: true };
  assert.equal(Object.keys(whole((await post(base, o)).json.solids[0]!)).length, 6);
  // The last: only its edges are loose. In every file tried the modeller has a corner as loose as its edges, so this is made up too.
  const { BRep_Tool, TopAbs_ShapeEnum: kind } = getOC(), edges = (of: { ShapeType(): unknown }) => (of.ShapeType() === kind.TopAbs_EDGE ? 0.5 : 0);
  for (const says of [() => NaN, edges]) {
    const made = t.mock.method(BRep_Tool, "Tolerance", says as typeof BRep_Tool.Tolerance);
    assert.match((await post(base, o)).json.solids[0]!.noFaces ?? "its faces were sent", /^The file of Foot has a fault/);
    made.mock.restore();
  }
});
