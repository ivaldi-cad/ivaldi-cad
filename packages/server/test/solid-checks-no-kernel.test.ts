// Step 2.8c: when the solid modeller cannot start, a design with a solid is INCOMPLETE, the solid named with the reason, never a pass.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-no-kernel-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
// The sketch solver is a small one of its own and still starts: only the modeller, many MB, does not.
const { instantiate } = WebAssembly;
mock.method(WebAssembly, "instantiate", (b: BufferSource, i?: WebAssembly.Imports) => b.byteLength > 5e6 ? Promise.reject(new Error("no modeller on this computer")) : instantiate(b, i));
const said = mock.method(console, "error", () => undefined);
const { run } = await import("@gerarden-cad/cli");
const write = (item: string, drawn: unknown[]) => { const f = path.join(data, `${item} v1.json`); fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "No kernel", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })); return f; };

test("no solid modeller: check and record say INCOMPLETE with the block named, and a design with no solid still passes", async () => {
  const sketch = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4 };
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

test("no solid modeller: a solid step is not turned on, because nobody knows whether it builds, and a plate is", async () => {
  const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const f = write("Off", [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4, off: true }, sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward", off: true }]);
  const no = await run(["step", f, "on", "Block", "--by", "Test", "--why", "no kernel"]);
  assert.equal(no.exit, 2, no.text);
  assert.match(no.text, /The solid modeller did not look at this change, so it is not known whether it builds\. .*no modeller on this computer.* Nothing was written\.$/);
  assert.equal((await run(["step", f, "on", "Plate", "--by", "Test", "--why", "no kernel"])).json.ok, true);
});

test("no solid modeller: nothing goes out of a design with a solid, in the modeller's own words, and one with no solid does not ask it", async () => {
  // The shop tool is a program of its own, so it is given the same missing modeller.
  const missing = path.join(data, "missing.mjs");
  fs.writeFileSync(missing, `const { instantiate } = WebAssembly;\nWebAssembly.instantiate = (b, i) => (b.byteLength > 5e6 ? Promise.reject(new Error("no modeller on this computer")) : instantiate(b, i));\n`);
  process.env.NODE_OPTIONS = `--import ${pathToFileURL(missing).href}`;
  const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4 };
  const f = write("Out", [plate, sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }]), alone = write("Alone", [plate]);
  const whole = () => Object.fromEntries((fs.readdirSync(data, { recursive: true }) as string[]).sort().map((n) => { const at = path.join(data, n); return [n, fs.statSync(at).isFile() ? fs.readFileSync(at, "base64") : "folder"]; }));
  const was = whole(), out = path.join(data, "out");
  for (const args of [["shop", f, "--drawn", "Test", "--out", out], ["price", f], ["render", f, "--view", "front", "--width", "64", "--samples", "1", "--out", out], ["record", "approval", f, "--by", "Test", "--why", "yes"]]) {
    const r = await run(args);
    assert.equal(r.exit, 2, `${args[0]}: ${r.text}`);
    assert.match(r.text, /(^|\n)Out v1 was not looked at, so it may have steps that are not built\. The solid modeller failed, so no solid is checked: .*no modeller on this computer.* Nothing was written\.$/, args[0]);
    assert.doesNotMatch(r.text, /not finished|does not build|waits on/, args[0]);
    assert.deepEqual(whole(), was, args[0]);
  }
  assert.equal((await run(["record", "approval", alone, "--by", "Test", "--why", "yes"])).exit, 0);
});
