// WORKLIST C1 slice 2: the 3D view's modelled parts. A 2 x 3 sketch pushed 1.5 is 9 cubic inches, worked by hand.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { Refusal, SCHEMA, sketchTools as T, v, walk, type Design } from "@gerarden-cad/core";
import { Shape } from "replicad";
import { start } from "../src/server.ts";
import { partialSolids } from "./partial-solids.ts";

let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());

const ask = (o: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/solids`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });
const sk = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
const foot = { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 };

const missingOther = { ...foot, name: "Other", sketch: "Gone" };
test("the default solids route refuses a missing sketch even beyond the marker", async () => {
  const d = design([sk, foot, missingOther]);
  for (const request of [{ design: d }, { design: d, marker: 2 }]) {
    const r = await ask(request);
    assert.equal(r.status, 400);
    const body = await r.json();
    assert.match(body.refusal, /Other.*Gone.*no sketch/);
    assert.ok(!("solids" in body));
  }
});

test("opt-in preview keeps Foot at full history and before a broken Other without changing the design", async () => {
  const d = design([sk, foot, missingOther]);
  const saved = structuredClone(d);
  const previous = await partialSolids(design([sk, foot, { ...missingOther, sketch: "S1" }]));
  assert.deepEqual(previous.solids.map(s => s.name), ["Foot", "Other"]);
  const full = await partialSolids(d);
  assert.deepEqual(full.solids.map(s => s.name), ["Foot"]);
  const [solid] = full.solids;
  assert.ok(solid && Math.abs(solid.volume - 9) < 1e-6 && solid.mesh.indices.length);
  assert.deepEqual(solid.steps.map(s => s.sourceName), ["Foot"]);
  assert.deepEqual(full.issues.map(i => [i.sourceName, i.status]), [["Other", "broken"]]);
  assert.match(full.issues[0]!.reason, /Gone/);
  assert.deepEqual(await partialSolids(d, 2), { solids: full.solids, issues: [] });
  assert.deepEqual(await partialSolids(d, 1), { solids: [], issues: [] });
  assert.deepEqual(d, saved);
});

test("a suppressed body blocks its active Hole and recovers without disturbing Foot", async () => {
  const centres = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  const drill = { kind: "hole", name: "Drill", sketch: centres.name, into: "Other", depth: 0.5 };
  const make = (off: boolean) => design([sk, foot, { ...foot, name: "Other", off }, centres, drill]);
  const before = await partialSolids(make(false));
  assert.deepEqual(before.issues, []);
  assert.deepEqual(before.solids.map(s => s.name), ["Foot", "Other"]);
  assert.deepEqual(before.solids[1]!.steps.map(s => s.sourceName), ["Other", "Drill"]);
  assert.ok(before.solids[1]!.volume < 9);
  const d = make(true);
  const saved = structuredClone(d);
  const strict = await ask({ design: d });
  assert.equal(strict.status, 400);
  assert.match((await strict.json()).refusal, /Other.*turned off/);
  const blocked = await partialSolids(d);
  assert.deepEqual(blocked.solids, [before.solids[0]]);
  assert.deepEqual(blocked.issues.map(i => [i.sourceName, i.target, i.status]), [["Other", "Other", "off"], ["Drill", "Other", "waits"]]);
  assert.match(blocked.issues[1]!.reason, /Other.*turned off/);
  assert.deepEqual(await partialSolids(d, 4), { solids: blocked.solids, issues: [] });
  assert.deepEqual(d, saved);
  assert.deepEqual(await partialSolids(make(false)), before);
});

test("a duplicate sketch beyond rollback cannot shadow Foot, and active duplicates are refused", async () => {
  const shadow = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [8, 9]).sketch;
  const d = design([sk, foot, shadow, { ...foot, name: "Other" }]);
  const baseline = await partialSolids(design([sk, foot]));
  assert.ok(Math.abs(baseline.solids[0]!.volume - 9) < 1e-6);
  assert.equal((await ask({ design: d, marker: 2 })).status, 400);
  assert.deepEqual(await partialSolids(d, 2), baseline);
  await assert.rejects(partialSolids(d, 3), /Ambiguous source "S1"/);
  await assert.rejects(partialSolids(d), /Ambiguous source "S1"/);
  await assert.rejects(partialSolids(design([sk, { ...shadow, off: true }, foot])), /Ambiguous source "S1"/);
  assert.deepEqual(await partialSolids(d, 2), baseline);
});

test("a broken or waiting Cut blocks Foot and its later Hole, leaving an independent body", async () => {
  const cutter = { ...sk, name: "Cutter", off: true };
  const cut = { ...foot, name: "Cut", op: "cut", into: "Foot" };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: "Foot", depth: 0.5 };
  const other = { ...foot, name: "Other", distance: 2 };
  const make = (edit: unknown) => design([sk, foot, cutter, edit, placement, hole, other]);
  const good = await partialSolids(make({ ...cut, off: true }));
  assert.deepEqual(good.solids[0]!.steps.map(s => s.sourceName), ["Foot", "Drill"]);
  assert.ok(good.solids[0]!.volume < 9);
  assert.equal(good.solids[1]!.name, "Other");
  for (const [sketch, status] of [["Gone", "broken"], ["Cutter", "waits"]] as const) {
    const d = make({ ...cut, sketch });
    const full = await partialSolids(d);
    assert.deepEqual(full.solids, [good.solids[1]]);
    const origins = status === "waits" ? [["Cutter", undefined, "off"]] : [];
    assert.deepEqual(full.issues.map(i => [i.sourceName, i.target, i.status]), [...origins, ["Cut", "Foot", status], ["Drill", "Foot", "skipped"]]);
    assert.match(full.issues.at(-1)!.reason, /Cut/);
    const rolled = await partialSolids(d, 3);
    assert.deepEqual(rolled.issues, []);
    assert.ok(Math.abs(rolled.solids[0]!.volume - 9) < 1e-6);
  }
});

// Other is meshed first so the failure must leave the subsequent Foot build intact.
const pair = design([sk, { ...foot, name: "Other", distance: 2 }, foot]);
for (const mode of ["empty triangles", "invalid index", "mesh refusal"] as const) {
  test(`partial preview isolates ${mode} after replay and recovers`, async t => {
    const baseline = await partialSolids(pair);
    assert.deepEqual(baseline.solids.map(s => s.name), ["Other", "Foot"]);
    assert.ok(baseline.solids.every(s => s.mesh.indices.length > 0));
    const original = Shape.prototype.mesh;
    const mesh = t.mock.method(Shape.prototype, "mesh");
    mesh.mock.mockImplementationOnce(function (this: typeof Shape.prototype, options) {
      if (mode === "mesh refusal") throw new Refusal("Synthetic tessellation refusal");
      const result = original.call(this, options);
      return { ...result, triangles: mode === "empty triangles" ? [] : [0, 1, result.vertices.length / 3] };
    });
    const result = await partialSolids(pair);
    assert.deepEqual(result.solids.map(s => s.name), ["Foot"]);
    assert.deepEqual(result.solids[0], baseline.solids[1]);
    assert.deepEqual(result.issues.map(i => [i.sourceName, i.target, i.status]), [["Other", "Other", "broken"]]);
    assert.match(result.issues[0]!.reason, mode === "mesh refusal" ? /Synthetic tessellation refusal/ : /triangles/);
    assert.deepEqual(await partialSolids(pair), baseline);
  });
}

test("unassigned refusals and unexpected mesh errors propagate while the default route stays strict", async t => {
  const unassigned = new Refusal("Shared design failure");
  await assert.rejects(partialSolids({ ...pair, get qty() { throw unassigned; } }), e => e === unassigned);
  const mesh = t.mock.method(Shape.prototype, "mesh");
  const fault = new Error("Synthetic unexpected mesh error");
  mesh.mock.mockImplementationOnce(() => { throw fault; });
  await assert.rejects(partialSolids(pair), e => e === fault);
  mesh.mock.mockImplementationOnce(() => { throw new Refusal("Synthetic strict refusal"); });
  const strict = await ask({ design: pair });
  assert.equal(strict.status, 400);
  const body = await strict.json();
  assert.match(body.refusal, /Synthetic strict refusal/);
  assert.ok(!("solids" in body));
  const recovered = await ask({ design: pair });
  assert.equal(recovered.status, 200);
  assert.deepEqual((await recovered.json()).solids, JSON.parse(JSON.stringify((await partialSolids(pair)).solids)));
});

test("a missed Hole never exposes the kernel's last good mesh", async () => {
  const miss = T.circle(T.newSketch("Miss", "front", [0, 0, 0]), [5, 1], [5.25, 1]).sketch;
  const hole = { kind: "hole", name: "Drill", sketch: miss.name, into: "Foot", depth: 0.5 };
  const d = design([sk, foot, miss, hole]);
  assert.ok((await partialSolids(d, 3)).solids[0]!.mesh.indices.length);
  const full = await partialSolids(d);
  assert.deepEqual(full.solids, []);
  assert.equal(full.issues[0]!.sourceName, "Drill");
  assert.match(full.issues[0]!.reason, /does not cut/);
});

test("partial preview rejects ambiguous sources, invalid requests and unexpected exceptions", async () => {
  await assert.rejects(partialSolids(design([sk, foot, { ...missingOther, name: "foot" }])), /Ambiguous source/);
  await assert.rejects(partialSolids(design([sk, foot, { ...missingOther, op: "cut" }])), /identify the target/);
  await assert.rejects(partialSolids(design([sk, foot]), -1), /marker/);
  await assert.rejects(partialSolids(5), /JSON object/);
  const fault = new Error("unexpected read failure");
  await assert.rejects(partialSolids(design([sk, foot, { ...missingOther, get sketch() { throw fault; } }])), e => e === fault);
});

test("an extrude comes back as a mesh with its volume and steel weight", async () => {
  const o = (await (await ask({ design: design([sk, foot]) })).json()) as { ok: boolean; solids: { name: string; volume: number; weightLb: number; mesh: { positions: number[]; indices: number[] }; steps: { status: string }[] }[] };
  assert.equal(o.ok, true);
  const s = o.solids[0]!;
  assert.equal(s.name, "Foot");
  assert.ok(Math.abs(s.volume - 9) < 1e-6);
  assert.ok(Math.abs(s.weightLb - 9 * v("STEEL_DENSITY")) < 1e-6);
  assert.ok(s.mesh.positions.length >= 24 && s.mesh.indices.length >= 36 && s.steps[0]!.status === "ok"); // a box: 8 corners, 12 triangles
});

test("the marker leaves later steps out, and another site may not ask", async () => {
  const o = (await (await ask({ design: design([sk, foot]), marker: 1 })).json()) as { solids: unknown[] };
  assert.equal(o.solids.length, 0);
  const r = await ask({ design: design([sk, foot]) }, { origin: "http://evil.example" });
  assert.equal(r.status, 403);
});

test("a design that is not a design is refused in words", async () => {
  const r = await ask({ design: 5 });
  assert.equal(r.status, 400);
});

test("a partial revolve returns a mesh and respects the rollback marker", async () => {
  const profile = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 1], [3, 4]).sketch;
  const ring = { kind: "revolve", name: "Ring", sketch: "S1", axis: "x", angle: 90 };
  const d = design([profile, ring]);
  const r = await ask({ design: d });
  assert.equal(r.status, 200);
  const { solids: [s] } = await r.json();
  assert.equal(s.name, "Ring");
  assert.ok(Math.abs(s.volume - 7.5 * Math.PI) < 1e-3);
  assert.ok(s.mesh.indices.length > 0);
  assert.equal(s.steps[0].status, "ok");
  assert.deepEqual((await (await ask({ design: d, marker: 1 })).json()).solids, []);
});

test("Hole previews the locked diameter, returns a useful miss, and respects rollback", async () => {
  const profile = structuredClone(sk);
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const d = design([profile, foot, placement, hole]);
  const r = await ask({ design: d });
  assert.equal(r.status, 200);
  const { solids: [drilled] } = await r.json();
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (9 - Math.PI / 8)) < 1e-6);
  assert.ok(drilled.mesh.indices.length > 0);

  const { solids: [rolled] } = await (await ask({ design: d, marker: 3 })).json();
  assert.ok(Math.abs(rolled.volume - 9) < 1e-6);
  assert.equal(rolled.steps.length, 1);

  const miss = { ...placement, at: [5, 0, 0] };
  const { solids: [missed] } = await (await ask({ design: design([profile, foot, miss, hole]) })).json();
  assert.equal(missed.steps[1].status, "broken");
  assert.match(missed.steps[1].message, /does not cut the target part/);
  assert.ok(Math.abs(missed.volume - 9) < 1e-6);

  const refused = await ask({ design: design([profile, foot, placement, { ...hole, depth: 0 }]), marker: 3 });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).refusal, /depth.*more than 0/);
});

test("a locked Hole keeps both its unsized target and an unrelated unsized extrude in the preview", async () => {
  const otherProfile = { ...sk, name: "Other profile", at: [4, 0, 0] };
  const other = { ...foot, name: "Other", sketch: otherProfile.name };
  const before = [sk, foot, otherProfile, other];
  const r = await ask({ design: design(before) });
  assert.equal(r.status, 200);
  const { solids: [blank, otherBlank] } = await r.json();
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const cut = await ask({ design: design([...before, placement, hole]) });
  assert.equal(cut.status, 200, cut.ok ? undefined : (await cut.json()).refusal);
  const { solids: [drilled, unchanged] } = await cut.json();
  assert.equal(drilled.steps[1].status, "ok");
  assert.ok(Math.abs(drilled.volume - (blank.volume - Math.PI / 8)) < 1e-6);
  assert.ok(drilled.mesh.indices.length > 0);
  assert.deepEqual(unchanged, otherBlank);
});

test("rolling back before an active Hole keeps the earlier solid preview sized", async () => {
  const profile = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 4 } });
  const otherProfile = { ...sk, name: "Loose", at: [6, 0, 0], locks: { ...sk.locks, k5: { size: "l1", value: 1 } } };
  const other = { ...foot, name: "Other", sketch: otherProfile.name };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const prefix = [profile, { ...foot, distance: 1 }, otherProfile, other, placement];
  const active = design([...prefix, hole]);
  const preview = async (d: ReturnType<typeof design>, marker?: number) => {
    const r = await ask({ design: d, marker });
    const body = await r.json();
    assert.equal(r.status, 200, body.refusal);
    assert.deepEqual(body.solids.map((s: { name: string }) => s.name), ["Foot", "Other"]);
    return body.solids;
  };

  const [raw, independent] = await preview(design(prefix));
  assert.ok(Math.abs(raw.volume - 16) < 1e-6);
  assert.ok(Math.abs(independent.volume - 9) < 1e-6);
  const [suppressed, suppressedOther] = await preview(design([...prefix, { ...hole, off: true }]), prefix.length);
  assert.deepEqual([suppressed, suppressedOther], [raw, independent]);

  const [drilled, drilledOther] = await preview(active, active.drawn.length);
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (8 - Math.PI / 8)) < 1e-6, `drilled volume: ${drilled.volume}`);
  assert.deepEqual(drilledOther, independent);
  const [rolled, rolledOther] = await preview(active, prefix.length);
  assert.deepEqual(rolled.steps.map((s: { status: string }) => s.status), ["ok"]);
  assert.ok(Math.abs(rolled.volume - 8) < 1e-6, `rolled volume: expected 8, got ${rolled.volume}`);
  assert.deepEqual(rolledOther, independent);
  const partial = await partialSolids(design([...prefix, hole, { ...missingOther, name: "Broken" }]), prefix.length);
  assert.deepEqual(partial.issues, []);
  assert.ok(Math.abs(partial.solids[0]!.volume - 8) < 1e-6);
  assert.ok(Math.abs(partial.solids[1]!.volume - 9) < 1e-6);
});

test("an earlier cut waiting on an off sketch is rejected before solids replay", async () => {
  const cutter = { ...sk, name: "Cutter", off: true };
  const cut = { ...foot, name: "Cut", sketch: cutter.name, op: "cut", into: foot.name };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const waiting = design([sk, foot, cutter, cut, placement, hole]);
  assert.equal(walk(waiting as Design).infos[3]!.state, "waits");
  const refused = await ask({ design: waiting });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).refusal, /"Cut" is made from "Cutter", which is turned off/);

  const inactive = await ask({ design: design([sk, foot, cutter, { ...cut, off: true }, placement, hole]) });
  assert.equal(inactive.status, 200);
  const { solids: [drilled] } = await inactive.json();
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (9 - Math.PI / 8)) < 1e-6);
});

test("solids replay returns exact drawn source names for each target and status", async () => {
  const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
  const block = { ...foot, sketch: profile.name, distance: 4 };
  const round = { kind: "fillet", name: "Round Foot", into: block.name, edges: { straightAxis: "Z" }, r: 0.5 };
  const other = { ...block, name: "Other", distance: 2 };
  const holes = T.circle(T.newSketch("Centres", "top", [0, 0, 0]), [5, 1], [5.25, 1]).sketch;
  const drill = { kind: "hole", name: "Missed Hole", sketch: holes.name, into: block.name, depth: "through" };
  const cutter = T.rectangle(T.newSketch("Cutter", "top", [0, 0, 0]), [0.75, 1], [1.25, 2]).sketch;
  const cut = { ...block, name: "Later Cut", sketch: cutter.name, into: block.name, op: "cut", distance: 1 };
  const bevel = { kind: "chamfer", name: "Bevel Other", into: other.name, edges: { straightAxis: "Z" }, d: 0.25 };
  const prefix = [profile, block, other, bevel, round];
  const drawn = [...prefix, holes, drill, cutter, cut, { ...cut, name: "Off Cut", off: true }];
  const replay = async (steps: unknown[], marker?: number) => {
    const r = await ask({ design: design(steps), marker });
    const body = await r.json();
    assert.equal(r.status, 200, body.refusal);
    return body.solids as import("../src/solids.ts").SolidOut[];
  };
  const results = (s: import("../src/solids.ts").SolidOut) => s.steps.map(({ sourceName, status }) => [sourceName, status]);
  const [primary, independent] = await replay(drawn);
  assert.equal(primary!.name, block.name);
  assert.equal(independent!.name, other.name);
  assert.deepEqual(results(primary!), [[block.name, "ok"], [round.name, "ok"], [drill.name, "broken"], [cut.name, "skipped"]]);
  assert.match(primary!.steps[2]!.message!, /does not cut the target part/);
  assert.match(primary!.steps[3]!.message!, /step 3 failed first/);
  assert.ok(Math.abs(primary!.volume - (20 + Math.PI)) < 1e-6);
  assert.deepEqual(results(independent!), [[other.name, "ok"], [bevel.name, "ok"]]);

  const [rolled, rolledOther] = await replay(drawn, prefix.length);
  assert.deepEqual(rolled!.steps, primary!.steps.slice(0, 2));
  assert.equal(rolled!.volume, primary!.volume);
  assert.deepEqual(rolledOther, independent);
  const [recovered, recoveredOther] = await replay(drawn.map((s) => s === drill || s === round ? { ...s, off: true } : s));
  assert.deepEqual(results(recovered!), [[block.name, "ok"], [cut.name, "ok"]]);
  assert.deepEqual(recoveredOther, independent);

  const refused = await ask({ design: design(drawn.map((s) => s === round ? { ...s, r: 0 } : s)), marker: 3 });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).refusal, /Round Foot.*more than 0/);
});

// Item 136 fixtures: keep an unrelated Foot first in each replay.
function boxSteps(name: string, x: number, distance: number) {
  const profile = T.rectangle(T.newSketch(name + " profile", "top", [x, 0, 0]), [0, 0], [2, 3]).sketch;
  return [profile, { kind: "extrude", name, sketch: profile.name, distance }];
}
const independent = boxSteps("Foot", -10, 1.5);
const union = { kind: "combine", name: "Union", op: "join", into: "Block", tool: "Pad" };
const hollow = { kind: "shell", name: "Hollow", into: "Tray", open: { axis: "Z", side: "max" }, thickness: 1 };
const joinSteps = (x: number) => [...independent, ...boxSteps("Block", 0, 2), ...boxSteps("Pad", x, 1), union];
const traySteps = [...independent, ...boxSteps("Tray", 0, 4), hollow];

for (const [steps, edit, reason, retained] of [
  [joinSteps(3), union, /overlap by positive volume/, 12],
  [traySteps, hollow, /shell thickness/, 24],
] as const) {
  test("item 136 partial preview attributes " + edit.name + " without changing strict replay", async () => {
    const d = design(steps);
    const strict = await ask({ design: d });
    assert.equal(strict.status, 200);
    const response = await strict.json();
    assert.ok(!("issues" in response));
    const affected = response.solids[1];
    assert.equal(affected.name, edit.into);
    assert.equal(affected.volume, retained);
    const failure = affected.steps.at(-1);
    assert.equal(failure.sourceName, edit.name);
    assert.equal(failure.status, "broken");
    assert.match(failure.message, reason);
    const rolled = await partialSolids(d, steps.length - 1);
    assert.deepEqual(rolled.issues, []);
    const result = await partialSolids(d);
    assert.deepEqual(result.issues, [{ sourceName: edit.name, target: edit.into, status: "broken", reason: failure.message }]);
    assert.deepEqual(result.solids, rolled.solids.filter(s => s.name !== edit.into));
    assert.deepEqual(result.solids.map(s => [s.name, s.volume]), edit === union ? [["Foot", 9], ["Pad", 6]] : [["Foot", 9]]);
    assert.ok(result.solids.every(s => !s.consumed));
    assert.deepEqual(await partialSolids(d, steps.length - 1), rolled);
    assert.deepEqual(await (await ask({ design: d })).json(), response);
    await assert.rejects(partialSolids(design([...steps.slice(0, -1), { ...edit, into: "Missing" }])), /Cannot identify the target/);
  });
}

test("item 136 partial preview consumes Pad exactly once and restores both boxes on rollback", async () => {
  const d = design(joinSteps(1));
  const joined = await partialSolids(d);
  assert.deepEqual(joined.issues, []);
  assert.deepEqual(joined.solids.map(s => s.name), ["Foot", "Block"]);
  const block = joined.solids[1]!;
  assert.ok(Math.abs(block.volume - (12 + 6 - 3)) < 1e-7);
  assert.deepEqual(block.steps.map(s => [s.sourceName, s.status]), [["Block", "ok"], ["Union", "ok"]]);
  assert.deepEqual(block.consumed?.map(c => [c.name, c.steps.map(s => [s.sourceName, s.status])]), [["Pad", [["Pad", "ok"]]]]);
  const strict = await (await ask({ design: d })).json();
  assert.deepEqual(JSON.parse(JSON.stringify(joined.solids)), strict.solids);
  const rolled = await partialSolids(d, d.drawn.length - 1);
  assert.deepEqual(rolled.issues, []);
  assert.deepEqual(rolled.solids.map(s => [s.name, s.volume]), [["Foot", 9], ["Block", 12], ["Pad", 6]]);
  assert.ok(rolled.solids.every(s => !s.consumed));
  assert.deepEqual(await partialSolids(d), joined);
});

test("partial preview reports an edit of consumed Pad against Pad without duplicating it", async () => {
  const d = design([...joinSteps(1), { ...hollow, into: "Pad", thickness: 0.25 }]);
  const result = await partialSolids(d);
  assert.deepEqual(result.issues, [{
    sourceName: "Hollow", target: "Pad", status: "broken", reason: "Pad was consumed by a join into Block.",
  }]);
  assert.deepEqual(result.solids.map(s => s.name), ["Foot", "Block"]);
  const history = result.solids[1]!.consumed!;
  assert.deepEqual(history.map(h => h.name), ["Pad"]);
  assert.deepEqual(history[0]!.steps.map(s => [s.sourceName, s.status]), [["Pad", "ok"], ["Hollow", "broken"]]);
  assert.deepEqual(JSON.parse(JSON.stringify(result.solids)), (await (await ask({ design: d })).json()).solids);
});
