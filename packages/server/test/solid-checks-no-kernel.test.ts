// Step 2.8c: when the solid modeller cannot start, a design with a solid is INCOMPLETE, the solid named with the reason, never a pass.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-no-kernel-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
// The sketch solver is a small one of its own and still starts: only the modeller, many MB, does not.
const { instantiate } = WebAssembly;
mock.method(WebAssembly, "instantiate", (b: BufferSource, i?: WebAssembly.Imports) => b.byteLength > 5e6 ? Promise.reject(new Error("no modeller on this computer")) : instantiate(b, i));
const said = mock.method(console, "error", () => undefined);
const { run } = await import("@gerarden-cad/cli");

test("no solid modeller: check and record say INCOMPLETE with the block named, and a design with no solid still passes", async () => {
  const sketch = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4 };
  const write = (item: string, drawn: unknown[]) => { const f = path.join(data, `${item} v1.json`); fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "No kernel", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })); return f; };
  const f = write("Block", [plate, sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }]);
  const r = await run(["check", f]);
  assert.equal(r.exit, 1);
  assert.deepEqual([r.json.result, r.json.notChecked, r.json.whyNotChecked], ["incomplete", ["Block"], { Block: "the solid modeller has not looked at it" }]);
  assert.match(r.text, /1 solid not checked yet \(Block: the solid modeller has not looked at it\)/);
  assert.doesNotMatch(r.text, /every check passes|Every solid is sound/);
  assert.match(said.mock.calls.map((c) => String(c.arguments[0])).join("\n"), /no solid is checked: .*no modeller on this computer/);
  assert.match((await run(["record", "design", f, "--by", "Test", "--why", "no kernel"])).text, /Check: INCOMPLETE/);
  assert.equal((await run(["check", write("Plate", [plate])])).exit, 0);
});
