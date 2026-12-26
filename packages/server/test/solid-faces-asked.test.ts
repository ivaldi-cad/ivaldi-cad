// Step 2.9g, third piece: the faces come only when asked for. Without the field the answer is what it always was, whoever else
// asks with it before, after or at the same time.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";
import { block, circles, drill } from "../../brep/test/skin.ts";
import { design, look, post, type Reply } from "./ask-faces.ts";

process.env.IVALDI_BACKUP = "off";
const { designs, start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });

const NEW = ["faces", "edges", "curves", "corners", "noFaces"];
/** What an answer had for a solid before this step (origin/main, 26 Dec 2026). */
const OLD = ["name", "mesh", "volume", "material", "weightLb", "why", "made", "unbuilt", "notChecked", "box", "steps", "consumed"];
const without = (r: Reply): Reply => ({ ...r, solids: r.solids.map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !NEW.includes(k))) as unknown as SolidOut) });
const root = path.join(import.meta.dirname, "../../.."), old = path.join(root, "packages/core/test/old-files");
const samples: [string, unknown][] = [
  ...designs().map((d): [string, unknown] => [d.name, d.design]),
  ...fs.readdirSync(old).filter((f) => f !== "answers.json").map((f): [string, unknown] => [f, JSON.parse(fs.readFileSync(path.join(old, f), "utf8"))]),
];

test("every sample design: without the field nothing new is in the answer, and with it nothing old is changed", async () => {
  assert.ok(samples.length > 40 && samples.every(([, d]) => (d as { schema: string }).schema === SCHEMA));
  let faced = 0, bought = 0;
  for (const [name, d] of samples) {
    const plain = await post(base, { design: d }), asked = await post(base, { design: d, faces: true });
    assert.equal(asked.status, plain.status, name);
    if (plain.status !== 200) { assert.equal(asked.text, plain.text, name); continue; }
    for (const s of plain.json.solids) assert.deepEqual(Object.keys(s).filter((k) => !OLD.includes(k)), [], `${name}: ${s.name}`);
    for (const s of plain.json.solids) assert.deepEqual(Object.keys(s.mesh).sort(), ["id", "indices", "positions"]);
    assert.equal(JSON.stringify(without(asked.json)), plain.text, name);
    assert.equal((await post(base, { design: d, faces: false })).text, plain.text, name);
    for (const s of asked.json.solids) if (s.made === "bought") { bought++; assert.ok(s.noFaces); } else { faced++; look(s); }
  }
  assert.ok(faced >= 14 && bought >= 1, `${faced} solids with faces, ${bought} bought`);
});

test("five samples rolled back to a step: without the field nothing new is in the answer, and with it nothing old is changed", async () => {
  // Each back to before its last step: a cut, a part turn, a bevel, a mirrored hole, a Combine.
  for (const n of [18, 19, 22, 25, 26]) {
    const [name, d] = samples.find(([f]) => f.startsWith(`${n}-`))! as [string, { drawn: unknown[] }], marker = d.drawn.length - 1;
    const plain = await post(base, { design: d, marker }), asked = await post(base, { design: d, marker, faces: true });
    assert.equal(plain.status, 200, name);
    assert.notEqual(plain.text, (await post(base, { design: d })).text, `${name}: the last step is left out`);
    for (const s of plain.json.solids) assert.deepEqual(Object.keys(s).filter((k) => !OLD.includes(k)), [], `${name}: ${s.name}`);
    assert.equal(JSON.stringify(without(asked.json)), plain.text, name);
    for (const s of asked.json.solids) look(s);
  }
});

test("asked with and without, one after the other and at the same time, on one thread and on two: each gets what it asked for", async (t) => {
  const d = design([...block(), ...drill]), plain = (await post(base, { design: d })).text, full = (await post(base, { design: d, faces: true })).text;
  assert.notEqual(full, plain);
  assert.equal(JSON.parse(plain).solids[0].faces, undefined);
  assert.equal(JSON.parse(full).solids[0].faces.length, 7);
  const patience = MODELLER.patience;
  t.after(() => { MODELLER.patience = patience; });
  for (const seconds of [1e6, 0]) {
    MODELLER.patience = seconds;
    const turns = [true, false, false, true, undefined, true, undefined, false, true, true];
    const got = await Promise.all(turns.map((faces) => post(base, { design: d, ...(faces === undefined ? {} : { faces }) })));
    turns.forEach((faces, i) => assert.equal(got[i]!.text, faces ? full : plain, `question ${i + 1} of ${turns.length}`));
  }
});

test("the design is changed, renamed, taken back and opened again between questions: each answer is of the design it was asked of", async () => {
  const at = async (w: number, name: string) => {
    const steps = block(w).map((s) => (s.name === "Block" ? { ...s, name } : s));
    const { solids: [s] } = (await post(base, { design: design([...steps, circles("Dot", [0, 0, 1], [w - 1, 1, 0.5]), { kind: "hole", name: "Drill", sketch: "Dot", into: name, depth: "through" }]), faces: true })).json;
    const right = s!.faces!.find((f) => f.name === `${name} > l2`), hole = s!.faces!.find((f) => f.name === "Drill > o1");
    assert.ok(right?.kind === "flat" && hole?.kind === "cylinder", `${name}, ${w} wide`);
    assert.ok(Math.abs(right.at[0] - w) < 1e-9 && Math.abs(hole.centre[0] - (w - 1)) < 1e-9, `${name}, ${w} wide`);
    assert.ok(s!.faces!.every((f) => f.name.startsWith(`${name} > `) || f.name.startsWith("Drill > ")));
  };
  for (const [w, name] of [[6, "Block"], [8, "Block"], [8, "Base"], [6, "Block"], [6, "Block"]] as const) await at(w, name);
});
