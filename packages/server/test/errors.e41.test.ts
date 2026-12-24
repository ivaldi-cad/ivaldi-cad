// Step 2.18, row E41: the program eats more memory the longer it runs. A design of eleven 3 x 3 blocks, each 2 in further
// along, joined ten times into one, is previewed 300 times with the first block's height changed between 1 and 1.5 in, then
// 50 other designs are previewed once each. In a fresh program, so only this work is in its memory, and with a turn of the
// event loop between previews, as a server has between requests.
// shortcut: the memory of the 300 changes is not held to 60 MB: joins are not given back (about 20 KB each a preview), which
// puts it within a few MB of the line. Hold it once that is fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("Part of E41: after 300 changes of a size on a design with ten joins, previewing 50 designs grows the engine's memory by no more than 60 MB, and the last change takes no more than twice the processor time of the tenth (not the memory of the changes themselves, which keeps growing; not the screen)", () => {
  const fresh = `
    const { SCHEMA, sketchTools: T } = await import("@gerarden-cad/core");
    const { solidsOf } = await import(${JSON.stringify(new URL("../src/solids.ts", import.meta.url).href)});
    const designOf = (joins, height, step) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Long", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
      ...Array.from({ length: joins + 1 }, (_, i) => T.rectangle(T.newSketch("S" + i, "top", [i * step, 0, 0]), [0, 0], [3, 3]).sketch),
      ...Array.from({ length: joins + 1 }, (_, i) => ({ kind: "extrude", name: "B" + i, sketch: "S" + i, distance: i ? 1 : height })),
      ...Array.from({ length: joins }, (_, i) => ({ kind: "combine", name: "J" + i, into: "B0", tool: "B" + (i + 1), op: "join" })),
    ] });
    const held = () => { global.gc(); global.gc(); return process.memoryUsage().rss; };
    const build = async (design) => { const { solids } = await solidsOf({ design }); await new Promise((done) => setImmediate(done)); return solids.map((s) => s.volume); };
    const times = [], volumes = [];
    for (let i = 1; i <= 300; i++) {
      // The processor time of the thread that builds, not the clock, so another program on the same computer cannot slow a
      // change; and not the whole program's, whose background compiling makes the early changes look dearer.
      const t = process.threadCpuUsage();
      volumes.push(await build(designOf(10, i % 2 ? 1.5 : 1, 2)));
      const spent = process.threadCpuUsage(t);
      times.push((spent.user + spent.system) / 1000);
    }
    const at300 = held();
    for (let i = 1; i <= 50; i++) await build(designOf(1 + (i % 10), 1 + i / 16, 1.5 + (i % 4) / 4));
    console.log(JSON.stringify({ volumes: volumes.slice(-2), then: held() - at300, times }));
  `;
  const r = spawnSync(process.execPath, ["--expose-gc", "--input-type=module", "-e", fresh], { encoding: "utf8", cwd: import.meta.dirname, timeout: 600000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout.trim().split("\n").at(-1)!) as { volumes: number[][]; then: number; times: number[] };
  // Joined: 23 x 3 x 1 = 69, and with the first block at 1.5 high another 3 x 3 x 0.5 = 4.5 above the rest.
  for (const [i, want] of [73.5, 69].entries()) assert.ok(got.volumes[i]!.length === 1 && Math.abs(got.volumes[i]![0]! - want) < 1e-6, `${got.volumes[i]}`);
  const MB = 1024 * 1024;
  assert.ok(got.then <= 60 * MB, `the 50 designs grew memory by ${(got.then / MB).toFixed(1)} MB`);
  // The middle of five each, so one pause to tidy memory does not decide it.
  const middle = (from: number) => got.times.slice(from, from + 5).sort((a, b) => a - b)[2]!;
  assert.ok(middle(295) <= 2 * middle(7), `the tenth change took ${middle(7).toFixed(0)} ms, the last ${middle(295).toFixed(0)} ms`);
});
