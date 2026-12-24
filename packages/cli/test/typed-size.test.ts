import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const data = fs.mkdtempSync(path.join(os.tmpdir(), "typed-size-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_PRECEDENTS = data;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(data, { recursive: true, force: true }));
const { run, readDesign } = await import("../src/index.ts");
const who = ["--by", "Test", "--why", "Precision"];
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Precision", "--item", item, ...who])).json.file as string;

test("Part of E16: opening an old plate and saving a different edit preserves its full precision", async () => {
  const file = path.join(data, "Legacy v1.json");
  const plate = { kind: "plate", name: "Top", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 12.123456, h: 8, r: 0, holes: [], slots: [] };
  const source = { ...readDesign(await blank("Original")), item: "Legacy", drawn: [plate], sizes: [{ name: "Span", value: 10 / 3 }] };
  fs.writeFileSync(file, JSON.stringify(source));
  assert.deepEqual(readDesign(file).drawn, source.drawn);
  const next = await run(["plate", file, "change", "Top", "h=9", ...who]);
  assert.equal(next.json.ok, true, next.text);
  const saved = JSON.parse(fs.readFileSync(next.json.file as string, "utf8"));
  assert.deepEqual(saved.drawn, [{ ...plate, h: 9 }]);
  assert.deepEqual(saved.sizes, source.sizes);
  assert.deepEqual(readDesign(file).drawn, source.drawn);
});

test("Part of E16: template settings, precedent size and move coordinates check typed decimals", async () => {
  const file = await blank("Move");
  const answers = await Promise.all([["precedents", "console", "--size", "12.12345"], ["new", "bed.picket@1", "--param", "size=king", "--param", "foot_h=12.12345", "--customer", "Shop Stock", "--job", "Precision", "--item", "Template", ...who],
    ["override", file, "add", "Top", "--move", "0,12.12345,0", ...who]].map(args => run(args)));
  for (const r of answers) {
    assert.match(r.text, /too many decimal places. Type at most four/);
    assert.equal(r.exit, 2);
  }
});

test("Part of E16: a bought part's place, turn and weight take the same rule", async () => {
  const file = path.join(data, "Bought v1.json");
  const part = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "0".repeat(64) } };
  fs.writeFileSync(file, JSON.stringify({ ...readDesign(await blank("Bought")), item: "Bought", drawn: [part] }));
  for (const [key, typed] of [["at", "12.12345,0,0"], ["turn", "12.12345,0,0"], ["weight", "12.12345"]]) {
    const r = await run(["bought", file, "change", "Caster", `${key}=${typed}`, ...who]);
    assert.match(r.text, new RegExp(`${key}=12.12345 has too many decimal places. Type at most four`));
    assert.equal(r.exit, 2);
  }
});
