// WORKLIST D3 (sketcher spec section 5): "a design file whose plate names a sketch that is not fully sized is refused: a loose
// plate never reaches the laser." Core cannot solve (it is plain and synchronous), so this check lives beside the solver and
// the server, worker and command line call it before they build.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Refusal, sketchTools as T, type DrawnStep, type SketchLock } from "@gerarden-cad/core";
import { checkSketchesSized } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const PLATE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" } as DrawnStep;
const sized = (...extra: SketchLock[]) => {
  const s = structuredClone(T.rectangle(S0, [0, 0], [6, 4]).sketch);
  let n = 4;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }, ...extra] as SketchLock[]) s.locks![`k${++n}`] = k;
  return s;
};
const refusedWith = async (list: DrawnStep[], why: RegExp) =>
  assert.rejects(checkSketchesSized(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));

test("a plate made from a fully sized sketch passes", async () => {
  await checkSketchesSized([sized(), PLATE]);
});

test("a plate made from a loose sketch is refused, naming the plate, the sketch and what is loose", async () => {
  const loose = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  await refusedWith([loose, PLATE], /^"Base" is made from "Sketch 1", which is not fully sized: 4 sizes to go: p1, p2, p3, p4 can still move\. Size it, then make the plate\.$/);
});

test("a plate made from a sketch whose locks fight is refused with the fight named", async () => {
  const s = sized({ vertical: "l1" });
  await refusedWith([s, PLATE], /"Sketch 1".*These locks fight: .*k8 \(l1 is plumb\).*Take one off/);
});

test("a sketch no plate is made from may stay half drawn (a loose sketch alone is fine)", async () => {
  await checkSketchesSized([T.rectangle(S0, [0, 0], [6, 4]).sketch]);
  await checkSketchesSized([]);
  await checkSketchesSized(undefined);
});

test("each plate is checked against the sketch it names, and a plate drawn by the form is left alone", async () => {
  const loose = structuredClone(T.rectangle(S0, [0, 0], [6, 4]).sketch); loose.name = "Sketch 2";
  const form = { kind: "plate", name: "Form", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 2, h: 2 } as DrawnStep;
  await checkSketchesSized([sized(), loose, form, PLATE]);
  await refusedWith([sized(), loose, { ...PLATE, name: "Other", sketch: "Sketch 2" } as DrawnStep], /"Other" is made from "Sketch 2"/);
});

test("the solver loads only when something is solved, and the page can say where its WASM file is", async () => {
  // A fresh process: nothing loaded until the first solve, and the file location can be set before that.
  const child = await import("node:child_process");
  const wasm = path.resolve(import.meta.dirname, "../../../node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm");
  assert.ok(fs.existsSync(wasm));
  const src = `
    import { configureSolver, solverLoaded, solveSketch } from ${JSON.stringify(new URL("../src/index.ts", import.meta.url).href)};
    import { sketchTools as T } from "@gerarden-cad/core";
    const before = solverLoaded();
    configureSolver({ wasmFile: ${JSON.stringify(wasm)} });
    const r = await solveSketch(T.rectangle(T.newSketch("S","front",[0,0,0]), [0,0], [1,1]).sketch);
    let late = "";
    try { configureSolver({ wasmFile: "x" }); } catch (e) { late = e.message; }
    process.stdout.write(JSON.stringify({ before, after: solverLoaded(), status: r.status, late }));`;
  const out = child.spawnSync(process.execPath, ["--input-type=module", "-e", src], { encoding: "utf8", cwd: path.resolve(import.meta.dirname, "..") });
  assert.equal(out.status, 0, out.stderr);
  const got = JSON.parse(out.stdout);
  assert.deepEqual([got.before, got.after, got.status], [false, true, "solved"]);
  assert.match(got.late, /before the first solve/);
});

test("core, the app and the shop never import the solver at load time, so no page or server pays for the WASM until a sketch is solved", () => {
  const root = path.resolve(import.meta.dirname, "../../");
  const bad: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(f); continue; }
      if (!/\.(ts|tsx)$/.test(e.name)) continue;
      for (const m of fs.readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\b[^;\n]*?\bfrom\s+["'](@gerarden-cad\/solver|@salusoft89\/planegcs)["']/gm)) bad.push(`${path.relative(root, f)}: ${m[1]}`);
    }
  };
  for (const pkg of ["core", "app"]) walk(path.join(root, pkg, "src"));
  assert.deepEqual(bad, [], "a static import pulls the WASM into the bundle; use import() when a sketch is solved");
});


test("a sized sketch whose stored points drifted comes back with points that hold its locks", async () => {
  const drifted = sized();
  drifted.points.p3 = [5, 4]; // the 6 inch lock says p3 is at x = 6
  const out = await checkSketchesSized([drifted, PLATE]);
  const s = out.find((d) => d.kind === "sketch") as typeof drifted;
  assert.ok(Math.abs(s.points.p3![0] - 6) < 1e-6 || Math.abs(s.points.p2![0] - 6) < 1e-6, "a side is 6 wide again");
  assert.equal(out.length, 2);
  assert.equal(out[1], PLATE);
});

test("an extrude of a sketch needs it fully sized, as a plate does", async () => {
  const EX = { kind: "extrude", name: "Foot", sketch: "Sketch 1", distance: 1 } as DrawnStep;
  await checkSketchesSized([sized(), EX]);
  await refusedWith([T.rectangle(S0, [0, 0], [6, 4]).sketch, EX], /"Foot" is made from "Sketch 1", which is not fully sized/);
});

test("a sketch lock that holds a formula or a named size is refused in words, naming the lock, never a crash", async () => {
  for (const value of ["half", "3 + 1", "6"]) {
    await refusedWith([sized({ size: "l3", value } as unknown as SketchLock), PLATE],
      new RegExp(`^"Sketch 1": lock k8 holds "${value.replace("+", "\\+")}"\\. A sketch lock takes a plain number, not a named size or a formula yet: type the number\\.$`));
  }
  await refusedWith([sized({ size: "l3", value: null } as unknown as SketchLock), PLATE], /lock k8 \(size\) needs a value above 0/);
});
