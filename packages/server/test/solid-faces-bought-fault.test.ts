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

const fault: { how?: "fails" | "miscounts"; met: number } = (globalThis as { bodyFault?: { met: number } }).bodyFault = { met: 0 };
registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (!url.endsWith("/packages/brep/src/faces.ts")) return r;
    const was = String(r.source), now = was.replace("export function facesOf(", `export function facesOf(...a) { const f = globalThis.bodyFault, s = facesOfReal(...a); if (!f.how || a[0].nth !== 2) return s; f.met++; if (f.how === "fails") throw new Error("made up failure"); s.own.pop(); return s; }\nfunction facesOfReal(`);
    assert.notEqual(now, was, "facesOf is not in faces.ts any more");
    return { ...r, source: now };
  },
});
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-fault-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { block } = await import("../../brep/test/outside-files.ts"); // it loads faces.ts, so after the fault is in place
const { initKernel } = await import("@gerarden-cad/brep");
const { design, named, post } = await import("./ask-faces.ts");
const { bought, whole } = await import("./ask-bought.ts");
const { start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
MODELLER.here = () => true; // the fault is in this program only
let server: http.Server, base = "";
before(async () => { await initKernel(); server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("one body of two cannot be read, or its numbers do not add up: the part has none of its faces, says so, and all else is as it was", async (t) => {
  t.mock.method(console, "error", () => {});
  const o = { design: design([await bought("Caster", [{ shape: block(0, 0, 0, 2, 3, 1) }, { shape: block(5, 0, 0, 1, 1, 4) }]), await bought("Foot", [{ shape: block(0, 0, 0, 1, 1, 1) }], { at: [0, 20, 0] })]) }, plain = (await post(base, o)).json;
  for (const how of ["fails", "miscounts"] as const) {
    fault.how = how; fault.met = 0;
    const { status, json } = await post(base, { ...o, faces: true });
    assert.deepEqual([status, fault.met], [200, 1], json.refusal);
    assert.deepEqual(named(json.solids, "Caster"), { ...named(plain.solids, "Caster"), noFaces: "The faces of Caster could not be read, so none of them can be picked. Nothing else about it is changed by that." });
    assert.deepEqual(json.checks, plain.checks);
    assert.equal(Object.keys(whole(named(json.solids, "Foot"))).length, 6);
  }
});
