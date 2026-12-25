// D6 (docs/superpowers/specs/2026-12-13-sizes-timeline-design.md, Broken steps): a version with a step broken by its order,
// or waiting on a turned-off one, saves and reopens with that step kept. Everything a shop builds from still refuses it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, sketchTools as T, stepList, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-broken-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { run } = await import("@gerarden-cad/cli");

let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });
const post = async (to: string, o: unknown) => {
  const r = await fetch(`${base}/api/${to}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string; saved: string; text: string; design: Design; check: { result: string; failed: { detail?: string; name: string }[] } } };
};
const files = () => fs.readdirSync(data, { recursive: true }).sort();

const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [4, 4]).sketch;
Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
const centres = T.circle(T.newSketch("Centres", "top", [0, 0, 0]), [2, 2], [2.25, 2]).sketch;
centres.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
const block = { kind: "extrude", name: "Block", sketch: profile.name, distance: 3, way: "toward" };
const tray = { kind: "shell", name: "Tray", into: block.name, open: { axis: "Z", side: "max" }, thickness: 0.5 };
const drill = { kind: "hole", name: "Drill", sketch: centres.name, into: block.name, depth: "through" };
const beside = { ...profile, name: "Beside", at: [4, 0, 0] };
const far = { ...block, name: "Far block", sketch: beside.name, distance: 1 };
const from = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Broken", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const who = { params: {}, by: "Test", why: "Keep the work" };

for (const [item, good, broken, name, state] of [
  ["Moved hole", [profile, centres, block, tray, beside, far], [profile, centres, block, drill, tray, beside, far], "Tray", "broken"],
  ["Off block", [profile, centres, block, drill, beside, far], [profile, centres, { ...block, off: true }, drill, beside, far], "Drill", "waits"],
] as const) {
  test(`${item}: the version saves and reopens with ${name} kept, and no shop output is made from it`, async () => {
    const v1 = await post("save", { ...who, from: from(item), drawn: good, first: true });
    assert.equal(v1.status, 200, v1.o.refusal);
    const v2 = await post("save", { ...who, from: v1.o.design, drawn: broken });
    assert.equal(v2.status, 200, v2.o.refusal);
    assert.equal(v2.o.check.result, "fail");
    assert.match(v2.o.text, new RegExp(`FAIL.*${name}`));
    const file = path.join(data, v2.o.saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).drawn, broken);

    const listed = (await (await fetch(`${base}/api/designs`)).json()) as { saved?: string; print?: string; design: Design }[];
    /** A saved version as a page names it: its file, and the fingerprint the list gave with it. */
    const named = (saved: string) => ({ saved, print: listed.find((d) => d.saved === saved)?.print });
    const again = listed.find((d) => d.saved === v2.o.saved)?.design;
    assert.ok(again, "the saved version is in the design list");
    assert.equal(stepList(again).find((s) => s.name === name)?.state, state);

    const compared = await post("compare", { a: v1.o.design, b: again, files: [named(v1.o.saved), named(v2.o.saved)] });
    assert.equal(compared.status, 200, compared.o.refusal);
    assert.match(compared.o.text, /Checks: PASS -> FAIL/);

    // Another change on top of a broken version saves too, and putting it right saves as a sound one.
    const v3 = await post("save", { ...who, from: again, drawn: [...broken, { ...far, name: "Third block" }] });
    assert.equal(v3.status, 200, v3.o.refusal);
    const v4 = await post("save", { ...who, from: v3.o.design, drawn: good });
    assert.equal(v4.status, 200, v4.o.refusal);

    const before = files();
    const shop = await post("shop", { ...named(v2.o.saved), by: "Test", why: "Cut it" });
    assert.equal(shop.status, 400);
    assert.match(shop.o.refusal!, new RegExp(`"${name}"`));
    const out = path.join(data, "out");
    for (const args of [["shop", file, "--out", out, "--drawn", "Test", "--why", "Cut it"], ["cutlist", file], ["parts", file], ["check", file], ["price", file]]) {
      const r = await run(args);
      assert.notEqual(r.exit, 0, `${args[0]} refuses`);
      assert.match(r.text, new RegExp(name), `${args[0]} names the step`);
    }
    assert.deepEqual(files(), before, "nothing was written for the shop");
  });
}

test("a step wrong in itself is still refused beside a broken one, and nothing is written", async () => {
  const before = files();
  for (const bad of [{ ...far, distance: 0 }, { ...far, distance: "wide" }, { ...far, name: "block" }, { kind: "widget", name: "Far block" }, { ...far, sketch: "Nothing" }]) {
    const r = await post("save", { ...who, from: from("Bad step"), drawn: [profile, centres, block, drill, tray, beside, bad], first: true });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.match(r.o.refusal!, /Far block|block|widget/);
  }
  assert.deepEqual(files(), before);
});
