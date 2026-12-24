// Step 2.46. A centred square has the right volume even if it ends facing the wrong way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, type Feature } from "../src/index.ts";

await initKernel();

for (const angle of [0.0005, 0.002, 0.009, -0.009, 0.01, Math.PI / 2]) {
  test(`a square bar turned through ${angle} rad ends square to its last leg`, () => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = 5 + 5 * c, y = 5 * s;
    const f: Feature = {
      op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0],
      path: [{ line: [5, 0] }, { line: [x, y] }], profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] } }, mode: "new",
    };
    const { steps: [step], body } = replay([f]);
    assert.equal(step!.status, "ok", step!.message);
    try {
      const end = body!.faces.find(face => Math.hypot(face.center.x - x, face.center.y - y, face.center.z) < 1e-6);
      assert.ok(end, "flat end centred on the path");
      const corners = end.edges.flatMap(e => [e.startPoint, e.endPoint]);
      assert.equal(end.edges.length, 4);
      for (const side of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
        const error = Math.min(...corners.map(p => Math.hypot(p.x - (x - side * s), p.y - (y + side * c), p.z - z)));
        assert.ok(error <= 1e-6, `corner at side ${side}, height ${z} is ${error} in out`);
      }
    } finally {
      body!.delete();
    }
  });
}

test("a mitre reaching past the start of the first leg is refused", () => {
  const { steps: [step] } = replay([{
    op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0],
    path: [{ line: [0.001, 0] }, { line: [5, 0.045] }], profile: { outer: { rect: [-2, -0.5, -1, 0.5] } }, mode: "new",
  }]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, /mitre.*longer/i);
});
