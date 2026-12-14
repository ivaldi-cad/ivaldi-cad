// The RS3 baselines (docs/rule-sets.md section 7, D-23): the sample designs' checks and shop files as the engine makes
// them today, kept as readable files under tests/fixtures/rs3/. Every RS3 step must make them again byte for byte, so
// moving the shop's rules into the set changes no check, no name and no file. They are remade only from main, at the
// start of a step, in a commit of their own that says why; never to make a step pass (node tools/rs3-baselines.ts --write).
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Check } from "@gerarden-cad/geom";
import { BASELINE_DIR, baselineFiles, checkIdOf, samples } from "../tools/rs3-baselines.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
let files: Map<string, string>;
// The samples come from the server's designs(), which reads the data folder: point it at an empty one, backups off,
// so a bare run never reads or backs up a developer's saved designs (RS2 review; the tool's own runs do the same).
before(() => {
  process.env.IVALDI_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-data-"));
  process.env.IVALDI_BACKUP = "off";
  files = baselineFiles();
});
const ck = (rule: string, name: string): Check => ({ rule, name, state: "PASS", measured: "", expected: "" });

/** Every file under dir, as a path relative to it with / between the folders. */
const onDisk = (dir: string, pre = ""): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? onDisk(path.join(dir, e.name), `${pre}${e.name}/`) : [`${pre}${e.name}`]);

test("the check-id rule: a leg table's R31 and R17 are its own, a case's are the top's; R43's N/A name is panel.fit; an unknown check is refused by name", () => {
  assert.equal(checkIdOf(ck("R31", "Top overhang 1 each side"), "table.leg@1"), "legtable.overhang");
  assert.equal(checkIdOf(ck("R31", "Top overhang 1 each side"), "case.console@1"), "top.overhang");
  assert.equal(checkIdOf(ck("R17", "Top gussets"), "table.leg@1"), "legtable.gussets");
  assert.equal(checkIdOf(ck("R43", "Panel = angle OD - 5/8"), "bed.picket@1"), "panel.fit");
  assert.equal(checkIdOf(ck("R32", "Toe 2: bottom face-frame rail 2 off the floor"), "case.console@1"), "carcass.toe");
  assert.throws(() => checkIdOf(ck("R99", "Made up"), "case.console@1"), /R99 "Made up"/);
});

test("22 sample designs with their own folders; each check id once per design; 49 of the engine's 51 checks between them (the wall panel's two have no design template)", () => {
  const s = samples();
  assert.equal(s.length, 22);
  assert.equal(new Set(s.map((x) => x.slug)).size, 22);
  const seen = new Set<string>();
  for (const x of s) {
    const ids = files.get(`${x.slug}/checks.txt`)!.split("\n").map((l) => /^(\S+) \| /.exec(l)?.[1]).filter((id): id is string => !!id);
    assert.equal(new Set(ids).size, ids.length, x.label);
    ids.forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, 49);
  assert.ok(!seen.has("wall.angle_frame") && !seen.has("wall.keyholes"));
});

test("every sample design's checks are as the RS3 baseline, byte for byte", () => {
  const checks = [...files.keys()].filter((rel) => /^[^/]+\/checks\.txt$/.test(rel));
  assert.equal(checks.length, 22);
  for (const rel of checks) assert.equal(fs.readFileSync(path.join(BASELINE_DIR, rel), "utf8"), files.get(rel), rel);
});

test("every sample design's shop files (laser DXFs, ProNest CSV, cut list, saw list, order lists) are as the RS3 baseline, byte for byte", () => {
  const shop = [...files.keys()].filter((rel) => rel !== "README.md" && !/^[^/]+\/checks\.txt$/.test(rel));
  assert.ok(shop.length > 0);
  for (const rel of shop) assert.equal(fs.readFileSync(path.join(BASELINE_DIR, rel), "utf8"), files.get(rel), rel);
});

test("the baseline folder holds exactly the files the samples make, and git keeps their bytes", () => {
  assert.deepEqual(onDisk(BASELINE_DIR).sort(), [...files.keys()].sort());
  assert.equal(fs.readFileSync(path.join(BASELINE_DIR, "README.md"), "utf8"), files.get("README.md"));
  assert.match(fs.readFileSync(path.join(ROOT, ".gitattributes"), "utf8"), /^tests\/fixtures\/rs3\/\*\* -text$/m);
});
