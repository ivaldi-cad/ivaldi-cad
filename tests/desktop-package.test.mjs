// The Windows package names each tool file it carries. A file the shop files tool needs and the list lacks would stop the
// installed app's Shop button, and nothing else would say so before a person met it (found in step AI3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
test("the Windows package carries every tool file the shop files tool loads", () => {
  const list = read("packages/desktop/package-windows.mjs"), seen = new Set(), todo = ["tools/shop-files.ts"];
  for (let f; (f = todo.pop());) if (!seen.has(f)) { seen.add(f); for (const [, name] of read(f).matchAll(/(?:from|import) "\.\/([^"]+)"/g)) todo.push(`tools/${name}`); }
  assert.ok(seen.size > 1);
  assert.deepEqual([...seen].filter((f) => !list.includes(`"${f}"`)), []);
});
