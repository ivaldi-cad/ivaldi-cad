// Every wood look renders as wood in Blender: render.py draws grain only for
// the looks in its SPECIES table and draws any other look as a flat metal, so
// a wood look missing there renders as painted steel. Read from render.py
// without starting Blender (the Blender wood render is looks-presets.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { LOOKS, WOOD_LOOKS } from "@gerarden-cad/geom";

const PY = fs.readFileSync(path.resolve(import.meta.dirname, "../blender/render.py"), "utf8").replace(/\r\n/g, "\n");

/** The keys of render.py's SPECIES table, written in it or added after it: the looks it draws as wood. */
function species(): string[] {
  const body = /^SPECIES = \{\n([\s\S]*?)^\}/m.exec(PY)?.[1];
  assert.ok(body, "render.py has a SPECIES table");
  const added = [...PY.matchAll(/^SPECIES\["([a-z-]+)"\] = /gm)].map((m) => m[1]!);
  return [...[...body.matchAll(/^ {4}"([a-z-]+)":/gm)].map((m) => m[1]!), ...added];
}

test("render.py draws every wood look as wood (a SPECIES entry each), and nothing that is not a house look", () => {
  const sp = species();
  assert.ok(sp.includes("walnut") && sp.includes("pine"), `SPECIES read as ${sp.join(", ")}`);
  for (const l of WOOD_LOOKS) assert.ok(sp.includes(l), `wood look "${l}" has no SPECIES entry in render.py, so Blender would draw it as metal`);
  for (const l of sp) assert.ok(l in LOOKS, `SPECIES names "${l}", not a house look`);
});
