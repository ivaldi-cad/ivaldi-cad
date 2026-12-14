// Pain points row 12 (14 Dec 2026): every design file ever written still opens. Each file in old-files/ is a design as an
// earlier version of the program wrote it (neutral names, no customer data). When the file format changes, add a file
// for the new era and keep every old one: this test then fails until the old ones open again (a migration step).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildAround, checkDesign, SCHEMA } from "../src/index.ts";

const dir = path.join(import.meta.dirname, "old-files");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();

test("there are old files to open, one per era", () => assert.ok(files.length >= 4));

for (const f of files) {
  test(`old design ${f} opens, checks and builds`, () => {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as unknown;
    assert.equal((raw as { schema: string }).schema, SCHEMA, "the file format changed: write a migration, keep this file");
    const d = checkDesign(raw);
    assert.ok(buildAround(d).parts.length > 0, "builds at least one part");
  });
}
