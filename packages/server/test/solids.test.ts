// WORKLIST C1 slice 2: the 3D view's modelled parts. A 2 x 3 sketch pushed 1.5 is 9 cubic inches, worked by hand.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { SCHEMA, sketchTools as T, v, walk, type Design } from "@gerarden-cad/core";
import { start } from "../src/server.ts";

let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());

const ask = (o: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/solids`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });
const sk = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
const foot = { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 };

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
});

test("an earlier cut waiting on an off sketch leaves the other solids built", async () => {
  const cutter = { ...sk, name: "Cutter", off: true };
  const cut = { ...foot, name: "Cut", sketch: cutter.name, op: "cut", into: foot.name };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const waiting = design([sk, foot, cutter, cut, placement, hole]);
  assert.equal(walk(waiting as Design).infos[3]!.state, "waits");
  const answer = await ask({ design: waiting });
  assert.equal(answer.status, 200);
  const { solids: [kept] } = await answer.json();

  const inactive = await ask({ design: design([sk, foot, cutter, { ...cut, off: true }, placement, hole]) });
  assert.equal(inactive.status, 200);
  const { solids: [drilled] } = await inactive.json();
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (9 - Math.PI / 8)) < 1e-6);
  assert.deepEqual(kept, drilled, "a waiting step previews as if it were off");
});

test("a broken shell or a turned-off body leaves the unrelated solid exactly as it was", async () => {
  const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
  const centres = T.circle(T.newSketch("Centres", "top", [0, 0, 0]), [2, 2], [2.25, 2]).sketch;
  centres.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const block = { kind: "extrude", name: "Block", sketch: profile.name, distance: 3, way: "toward" };
  const tray = { kind: "shell", name: "Tray", into: block.name, open: { axis: "Z", side: "max" }, thickness: 0.5 };
  const drill = { kind: "hole", name: "Drill", sketch: centres.name, into: block.name, depth: "through" };
  const far = { ...block, name: "Far block", distance: 1 };
  const replay = async (steps: unknown[]) => {
    const r = await ask({ design: design(steps) });
    const body = await r.json();
    assert.equal(r.status, 200, body.refusal);
    return body.solids as import("../src/solids.ts").SolidOut[];
  };
  const good = await replay([profile, centres, block, tray, far]);
  const moved = await replay([profile, centres, block, drill, tray, far]);
  assert.deepEqual(moved.map((s) => [s.name, s.steps.map((x) => `${x.sourceName}:${x.status}`)]), [["Block", ["Block:ok", "Drill:ok"]], ["Far block", ["Far block:ok"]]]);
  assert.ok(Math.abs(moved[0]!.volume - (48 - 0.75 * Math.PI)) < 1e-6);
  assert.deepEqual(moved[1], good[1]);
  assert.deepEqual(await replay([profile, centres, { ...block, off: true }, drill, far]), [good[1]]);
  const bad = await ask({ design: design([profile, centres, block, drill, tray, { ...far, distance: "far" }]) });
  assert.equal(bad.status, 400);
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
  assert.equal(primary!.steps[3]!.message, `waits on ${drill.name}, which is broken: ${primary!.steps[2]!.message}`);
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

test("the answer's rows name a step only the modeller refuses, and the step that waits on it (step S14)", async () => {
  const block = (name: string, x: number) => [T.rectangle(T.newSketch(`${name} outline`, "top", [x, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name, sketch: `${name} outline`, distance: 1 }];
  const spot = T.circle(T.newSketch("Spot", "top", [0, 0, 1]), [1, 1], [1.25, 1]).sketch;
  const drawn = [...block("First", 0), ...block("Second", 4.125), { kind: "combine", name: "Bad join", into: "First", tool: "Second", op: "join" }, spot, { kind: "hole", name: "After join", sketch: "Spot", into: "First", depth: "through" }];
  const o = (await (await ask({ design: design(drawn) })).json()) as { checks: { rule: string; name: string; state: string; measured: string }[]; solids: { steps: { sourceName: string; message?: string }[] }[] };
  const said = (name: string) => o.solids.flatMap((s) => s.steps).find((s) => s.sourceName === name)!.message;
  assert.deepEqual(o.checks.filter((c) => c.rule === "STEP").map((c) => [c.name, c.state, c.measured]), ["Bad join", "After join"].map((n) => [`Step "${n}"`, "FAIL", said(n)]), "in the words the timeline gives each");
});
