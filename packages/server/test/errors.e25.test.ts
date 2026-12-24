// Step 2.18, row E25: a row, circle or mirror of holes misses some, or fails without a word. The patterns there are today for a
// drawn plate: a row and a bolt circle (core holeRow, boltCircle, the Sketch tab's Pattern), saved as holes in the plate.
// No counterbore, no row both ways, and the mirror is only on a modelled solid's Hole, so none of those are here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, checkDesign, Refusal, SCHEMA } from "@gerarden-cad/core";
import { boltCircle, holeRow } from "@gerarden-cad/core/drawn";
import { shopDrawingSet, WEIGHT } from "@gerarden-cad/drawings";
import { exportsOf, laserPack } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
// A 1 x 1 picture for the cover, so no browser draws one.
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
const row = (n: number) => holeRow({ x: 2, y: 0.6, d: 0.5 }, n, 2), circle = boltCircle({ x: 6, y: 3.5, d: 0.5 }, 6, 4);
const design = (holes: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Holes", item: "P", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [{ kind: "plate", name: "Plate", stock: "plate 1/4", plane: "top", at: [0, 0, 0.25], w: 12, h: 6, holes }] });
// By hand: the row at y 0.6, 2 apart from x 2; six on a 4 in circle about (6, 3.5), from the top round by 60 degrees.
const R3 = Math.sqrt(3);
const WANT = [[2, 0.6], [4, 0.6], [6, 0.6], [8, 0.6], [10, 0.6], [6, 5.5], [6 - R3, 4.5], [6 - R3, 2.5], [6, 1.5], [6 + R3, 2.5], [6 + R3, 4.5]];
const placed = (what: string, got: number[][]) => {
  assert.equal(got.length, WANT.length, `${what}: ${got.length} holes`);
  for (const [x, y] of WANT) assert.ok(got.some((g) => Math.abs(g[0]! - x!) < 0.001 && Math.abs(g[1]! - y!) < 0.001), `${what}: none at ${x}, ${y}`);
};

test("Part of E25: on a 12 x 6 plate a row of five and a bolt circle of six are all there in the solid, the laser DXF and the drawing, each within 0.001 in, and a row of seven that runs off is refused naming the hole (no counterbore, mirror, row both ways or screen)", async () => {
  const d = checkDesign(design([...row(5), ...circle]));
  const step = new TextDecoder().decode((await exportsOf(d)).step);
  const entity = new Map([...step.matchAll(/^(#\d+) = (\w+)\('',(.*)\);\s*$/gm)].map((m) => [m[1]!, { kind: m[2]!, rest: m[3]! }]));
  const round = new Map<string, number[]>();
  for (const e of entity.values()) {
    const s = e.kind === "CYLINDRICAL_SURFACE" ? /^(#\d+),0?\.25$/.exec(e.rest) : null;
    if (!s) continue;
    const at = entity.get(entity.get(s[1]!)!.rest.split(",")[0]!)!.rest.replace(/[()]/g, "").split(",").map(Number);
    round.set(`${at[0]!.toFixed(3)} ${at[1]!.toFixed(3)}`, [at[0]!, at[1]!]);
  }
  placed("solid", [...round.values()]);

  const dxf = laserPack([{ design: d, parts: buildDesign(d).parts }]).files[0]!.text.split(/\r?\n/);
  const circles = dxf.flatMap((l, i) => (l === "CIRCLE" ? [dxf.slice(i + 1, i + 12)] : [])).map((c) => {
    const at = (code: string) => Number(c[c.indexOf(code) + 1]);
    assert.ok(Math.abs(at("40") - 0.25) < 0.001, "radius");
    return [at("10") + 6, at("20") + 3]; // the file has its zero at the middle of the plate
  });
  placed("DXF", circles);

  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-holes-")), "d.pdf");
  fs.writeFileSync(file, await shopDrawingSet(d, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  const py = (tool: string, ...a: string[]) => {
    const r = spawnSync("python", [path.join(ROOT, "tools", tool), file, ...a], { encoding: "utf8", maxBuffer: 2 ** 26 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout) as unknown;
  };
  const sheets = py("pdf_runs.py") as { runs: { text: string }[] }[];
  assert.ok(sheets.flatMap((p) => p.runs.map((x) => x.text)).includes(`${WANT.length} x Ø1/2`), "the drawing counts the holes");
  // The plate's own sheet, the last: its four edges, and at each place a whole circle 1/2 across, with nothing left over.
  const at = sheets.length - 1, k = 72 / Number(sheets[at]!.runs.find((x) => /^1:\d+$/.test(x.text))!.text.slice(2));
  const lines = (py("pdf_svg.py", String(at), "-") as number[][]).filter((g) => Math.abs(g[4]! - WEIGHT.object) < 0.01);
  const long = (g: number[]) => Math.hypot(g[2]! - g[0]!, g[3]! - g[1]!), edges = lines.filter((g) => long(g) > k), chords = lines.filter((g) => long(g) <= k);
  assert.deepEqual(edges.map((g) => +(long(g) / k).toFixed(3)).sort((p, q) => p - q), [6, 6, 12, 12], "the plate's edges");
  const left = Math.min(...edges.flatMap((g) => [g[0]!, g[2]!])), bottom = Math.min(...edges.flatMap((g) => [g[1]!, g[3]!]));
  let used = 0;
  for (const [x, y] of WANT) {
    const off = (px: number, py: number) => Math.hypot((px - left) / k - x!, (py - bottom) / k - y!);
    const rim = chords.filter((g) => off((g[0]! + g[2]!) / 2, (g[1]! + g[3]!) / 2) < 0.3);
    used += rim.length;
    assert.ok(rim.every((g) => Math.abs(off(g[0]!, g[1]!) - 0.25) < 0.001 && Math.abs(off(g[2]!, g[3]!) - 0.25) < 0.001), `drawing: the circle at ${x}, ${y} is 1/2 across, there`);
    const round = rim.reduce((t, g) => t + long(g) / k, 0);
    assert.ok(Math.abs(round - Math.PI / 2) < 0.01, `drawing: ${round} in of circle at ${x}, ${y}, not ${Math.PI / 2}`);
  }
  assert.equal(used, chords.length, "drawing: nothing drawn but the edges and those circles");
  fs.rmSync(path.dirname(file), { recursive: true, force: true });

  assert.throws(() => checkDesign(design([...row(7), ...circle])), (e) => e instanceof Refusal && e.message === '"Plate": hole 6 at 12, 0.6 runs off the plate.');
});
