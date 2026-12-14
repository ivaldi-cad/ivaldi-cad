// The brand's logo files carry the endorsement Dave set on 9 Dec 2026: "Ivaldi CAD by Ergane Group"
// (DECISIONS 2026-12-09, "Who makes Ivaldi CAD"). Gerarden Fabrication stays the shop it is built first for, not the maker.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(import.meta.dirname, "..", "docs", "brand");

test("every Ivaldi CAD logo SVG says it is by Ergane Group, never by Gerarden Fabrication", () => {
  const svgs = fs.readdirSync(DIR).filter((f) => /^ivaldi-cad-.*\.svg$/.test(f));
  assert.ok(svgs.length >= 4, svgs.join(", "));
  for (const f of svgs) {
    const s = fs.readFileSync(path.join(DIR, f), "utf8");
    assert.doesNotMatch(s, /Gerarden Fabrication/, f);
    if (/>by /.test(s) || /<title>[^<]* by /.test(s)) assert.match(s, /by Ergane Group/, f);
  }
});
