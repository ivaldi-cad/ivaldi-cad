// The product is Ivaldi CAD (Dave, 2026-12-08: "Keep Ivaldi CAD"). What a
// person sees says so: the app's title and header, the server's start line,
// and the Creator of every PDF we write. The code name gerarden-cad (folders,
// package names, the repo) stays until Dave says otherwise.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("the app, the server line and every PDF's Creator say Ivaldi CAD", () => {
  assert.match(read("packages/app/src/index.html"), /<title>Ivaldi CAD<\/title>/);
  // The header is the brand B wordmark (DECISIONS 2026-12-08): it still reads "Ivaldi CAD", then "by Ergane Group" (Dave, 9 Dec 2026).
  assert.match(read("packages/app/src/panels/topbar.tsx"), /class="word">Ivaldi <span class="cad">CAD<\/span><\/span>\s*<span class="by">by Ergane Group<\/span>/);
  assert.match(read("packages/server/src/server.ts"), /`Ivaldi CAD: http/);
  for (const f of ["packages/drawings/src/shopset.ts", "packages/drawings/src/approval.ts", "packages/shop/src/sawpdf.ts"]) {
    assert.match(read(f), /Creator: "Ivaldi CAD"/, f);
  }
});

test("the product name in the docs is Ivaldi CAD", () => {
  for (const f of ["CLAUDE.md", "STATUS.md", "PLAN.md", "HANDOFF.md", "tools/roadmap-page.html"]) {
    const t = read(f);
    assert.ok(t.includes("Ivaldi CAD"), `${f} names Ivaldi CAD`);
    assert.ok(!/Gerarden CAD(?! \(the old name)/.test(t.replace(/was (called )?Gerarden CAD/g, "")), `${f} still calls it Gerarden CAD`);
  }
});
