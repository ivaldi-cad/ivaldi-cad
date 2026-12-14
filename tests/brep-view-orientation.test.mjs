// replicad names side views by the side the camera looks toward, not the
// side the viewer stands on: its "left" is what you see standing on the
// right. Shop drawings name a view by where the viewer stands, so the
// drawings code must map names. This pins replicad's behaviour so an
// upgrade that changes it fails here, not on a printed drawing.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const SPIKE = path.resolve(import.meta.dirname, "..", "spike");
const req = createRequire(path.join(SPIKE, "package.json"));
let R;

before(async () => {
  const opencascade = (await import(pathToFileURL(req.resolve("replicad-opencascadejs")).href)).default;
  R = await import(pathToFileURL(req.resolve("replicad")).href);
  const wasm = path.join(SPIKE, "node_modules/replicad-opencascadejs/dist/replicad_single.wasm");
  R.setOC(await opencascade({ locateFile: () => wasm }));
});

// Visible outline heights (in) of the boxes a view shows, sorted.
function visibleHeights(shape, view) {
  const d = R.drawProjection(shape, view).visible.toSVGPaths().flat().join(" ");
  const ys = [...d.matchAll(/L (-?[\d.]+) (-?[\d.]+)/g)].map((m) => -+m[2]);
  // Tops only: the floor line (height 0) is in every view.
  return [...new Set(ys.map((y) => +y.toFixed(3)))].filter((y) => y > 0).sort((a, b) => a - b);
}

test("front view is seen from the front (Y = 0 side)", () => {
  // Short box at the front, tall box behind it: from the front both tops show.
  const s = R.makeCompound([R.makeBox([0, 0, 0], [1, 1, 1]), R.makeBox([0, 10, 0], [1, 11, 2])]);
  assert.deepEqual(visibleHeights(s, "front"), [1, 2]);
});

test("back view is seen from the back: the tall box hides the short one", () => {
  const s = R.makeCompound([R.makeBox([0, 0, 0], [1, 1, 1]), R.makeBox([0, 10, 0], [1, 11, 2])]);
  assert.deepEqual(visibleHeights(s, "back"), [2]);
});

test('replicad "left" is the view from the RIGHT side (+X)', () => {
  // Short box at X = 0, tall box at X = 10: from the right, the tall box hides the short one.
  const s = R.makeCompound([R.makeBox([0, 0, 0], [1, 1, 1]), R.makeBox([10, 0, 0], [11, 1, 2])]);
  assert.deepEqual(visibleHeights(s, "left"), [2]);
});

test('replicad "right" is the view from the LEFT side (-X)', () => {
  const s = R.makeCompound([R.makeBox([0, 0, 0], [1, 1, 1]), R.makeBox([10, 0, 0], [11, 1, 2])]);
  assert.deepEqual(visibleHeights(s, "right"), [1, 2]);
});
