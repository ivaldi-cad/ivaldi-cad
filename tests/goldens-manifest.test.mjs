// The goldens manifest (QA 2026-12-09, H7 and M18): every byte under goldens/
// is pinned by its sha256, and each golden says whether a template rebuilds it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { differences, goldenFiles, pendingGoldens, readManifest, ROOT, sha } from "../tools/goldens-manifest.mjs";

const STATES = ["rebuilt", "partial", "not-built", "dropped"];

test("every file under goldens/ is pinned by the manifest's sha256, and nothing is missing or new", () => {
  const d = differences();
  assert.deepEqual(d, { changed: [], missing: [], added: [] },
    "a golden file changed: never re-bless a golden; put the difference in goldens/KNOWN-DIFFERENCES.md with Dave's dated OK, then node tools/goldens-manifest.mjs --accept");
  assert.ok(goldenFiles().length > 100);
});

test("a changed byte is caught: the manifest's hash of one file made wrong is reported as changed", () => {
  const m = readManifest();
  const f = "beds/codey-king-v1r2.design.json";
  assert.equal(m.files[f].sha256, sha(f));
  const wrong = { ...m, files: { ...m.files, [f]: { sha256: "0".repeat(64) } } };
  assert.deepEqual(differences(wrong).changed, [f]);
  const gone = { ...m, files: { ...m.files, "beds/no-such-file.json": { sha256: "0".repeat(64) } } };
  assert.deepEqual(differences(gone).missing, ["beds/no-such-file.json"]);
});

test("every golden has a state, a plain name and the test that covers it; an accepted change carries Dave's dated OK", () => {
  const m = readManifest();
  assert.equal(m.goldens.length, 15);
  assert.equal(new Set(m.goldens.map((g) => g.id)).size, 15);
  for (const g of m.goldens) {
    assert.ok(STATES.includes(g.state), `${g.id}: ${g.state}`);
    assert.ok(g.name && g.tests, g.id);
    const file = g.tests.split(" ")[0];
    if (file.includes("/")) assert.ok(fs.existsSync(path.join(ROOT, file)), `${g.id}: ${file}`);
  }
  for (const [f, e] of Object.entries(m.files)) if (e.accepted) assert.match(e.accepted, /\b20\d\d-\d\d-\d\d\b/, f);
});

test("a dropped golden carries Dave's dated word, stays pinned, and no longer holds up a release (pipe shelves, Dave 2026-12-10)", () => {
  const m = readManifest();
  for (const g of m.goldens.filter((x) => x.state === "dropped")) assert.match(g.dropped ?? "", /^Dave,? 20\d\d-\d\d-\d\d\b/, g.id);
  assert.deepEqual(m.goldens.filter((g) => g.state === "dropped").map((g) => g.id), ["client-c-pipe-shelves"]);
  assert.ok(!pendingGoldens(m).some((g) => g.id === "client-c-pipe-shelves"));
  assert.ok(Object.keys(m.files).some((f) => f.startsWith("shelving/")), "its files stay pinned: a golden is never thrown away");
  // A dropped golden without Dave's dated word still holds up a release.
  const bare = { ...m, goldens: m.goldens.map((g) => (g.id === "client-c-pipe-shelves" ? { ...g, dropped: undefined } : g)) };
  assert.ok(pendingGoldens(bare).some((g) => g.id === "client-c-pipe-shelves"));
});
