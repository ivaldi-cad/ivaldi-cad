// The D2 baselines: every drawn plate and member path as the engine makes it before the sketcher, under
// tests/fixtures/d2. Every D2 step must make them again byte for byte. Remade only at the base of a D2 step,
// in a commit of its own that says why; never to make a step pass (node tools/d2-baselines.ts --write).
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { D2_DIR, d2Files, drawnSamples } from "../tools/d2-baselines.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
let files: Map<string, string>;
before(() => { files = d2Files(); });
const onDisk = (dir: string, pre = ""): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? onDisk(path.join(dir, e.name), `${pre}${e.name}/`) : [`${pre}${e.name}`]);

test("two drawn samples, the zoo on blank@1 and on the king bed, each with its 13 drawn parts", () => {
  const s = drawnSamples();
  assert.deepEqual(s.map((x) => x.slug), ["drawn-zoo-blank", "drawn-zoo-king-bed"]);
  for (const x of s) assert.equal(JSON.parse(files.get(`${x.slug}/parts.json`)!).length, 13, x.label);
});

test("every drawn sample's parts, checks and shop files are as the D2 baseline, byte for byte", () => {
  const all = [...files.keys()].filter((rel) => rel !== "README.md");
  assert.ok(all.length >= 12);
  for (const rel of all) assert.equal(fs.readFileSync(path.join(D2_DIR, rel), "utf8"), files.get(rel), rel);
});

test("the D2 baseline folder holds exactly the files the samples make, and git keeps their bytes", () => {
  assert.deepEqual(onDisk(D2_DIR).sort(), [...files.keys()].sort());
  assert.equal(fs.readFileSync(path.join(D2_DIR, "README.md"), "utf8"), files.get("README.md"));
  assert.match(fs.readFileSync(path.join(ROOT, ".gitattributes"), "utf8"), /^tests\/fixtures\/d2\/\*\* -text$/m);
});
