// Step 2.18, row E41: the program eats more memory the longer it runs. Eleven 3 x 3 blocks joined ten times into one, built
// again and again, as previews of one design are. Changes 101 to 600 must not grow memory by more than 60 MB.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("E41: building a design with ten joins 600 times does not keep growing memory", () => {
  const fresh = `
    const { SCHEMA, sketchTools: T, walk, checkKept } = await import("@gerarden-cad/core");
    const brep = await import(${JSON.stringify(new URL("../src/index.ts", import.meta.url).href)});
    await brep.initKernel();
    const { drawn } = walk(checkKept({ schema: SCHEMA, customer: "Shop Stock", job: "Long", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
      ...Array.from({ length: 11 }, (_, i) => T.rectangle(T.newSketch("S" + i, "top", [i * 2, 0, 0]), [0, 0], [3, 3]).sketch),
      ...Array.from({ length: 11 }, (_, i) => ({ kind: "extrude", name: "B" + i, sketch: "S" + i, distance: 1 })),
      ...Array.from({ length: 10 }, (_, i) => ({ kind: "combine", name: "J" + i, into: "B0", tool: "B" + (i + 1), op: "join" })),
    ] }));
    let at100 = 0;
    for (let i = 1; i <= 600; i++) {
      brep.replayDrawn(drawn);
      await new Promise((done) => setImmediate(done));
      if (i === 100) { global.gc(); global.gc(); at100 = process.memoryUsage().rss; }
    }
    global.gc(); global.gc();
    console.log((process.memoryUsage().rss - at100) / 1048576);
  `;
  const r = spawnSync(process.execPath, ["--expose-gc", "--input-type=module", "-e", fresh], { encoding: "utf8", cwd: import.meta.dirname, timeout: 600000 });
  assert.equal(r.status, 0, r.stderr);
  const grew = Number(r.stdout.trim().split("\n").at(-1));
  assert.ok(grew <= 60, `changes 101 to 600 grew memory by ${grew.toFixed(1)} MB`);
});
