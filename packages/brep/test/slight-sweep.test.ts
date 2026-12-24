// Step 2.46. A centred square has the right volume even if it ends facing the wrong way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, type Feature, type Profile } from "../src/index.ts";

await initKernel();

const turns = [0.0005, 0.002, 0.009, -0.009, 0.01, Math.PI / 2].map(angle => ({ angle, offset: 0, hollow: false }));
for (const { angle, offset, hollow } of [...turns, { angle: 0.005, offset: 0, hollow: true }, { angle: 0.005, offset: 100, hollow: false }]) {
  test(`a square ${hollow ? "tube" : "bar"} ${offset} in right of the path ends square after a ${angle} rad turn`, () => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = 5 + 5 * c, y = 5 * s, cx = x + offset * s, cy = y - offset * c;
    const square = (r: number): Profile => ({ rect: [offset - r, -r, offset + r, r] });
    const f: Feature = {
      op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0],
      path: [{ line: [5, 0] }, { line: [x, y] }], profile: { outer: square(0.5), holes: hollow ? [square(0.25)] : [] }, mode: "new",
    };
    const { steps: [step], body } = replay([f]);
    assert.equal(step!.status, "ok", step!.message);
    try {
      // The outside of each leg is longer by the offset times the tangent of half the turn.
      const length = 10 + 2 * offset * Math.tan(angle / 2);
      assert.ok(Math.abs(step!.volume! - length * (hollow ? 0.75 : 1)) < 1e-6);
      const end = body!.faces.find(face => Math.hypot(face.center.x - cx, face.center.y - cy, face.center.z) < 1e-6);
      assert.ok(end, "end face at the drawn offset");
      const corners = end.edges.flatMap(e => [e.startPoint, e.endPoint]);
      assert.equal(end.edges.length, hollow ? 8 : 4);
      for (const r of hollow ? [0.5, 0.25] : [0.5]) for (const side of [-r, r]) for (const z of [-r, r]) {
        const error = Math.min(...corners.map(p => Math.hypot(p.x - (cx - side * s), p.y - (cy + side * c), p.z - z)));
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

test("a mitre just inside the end leaves too little room, without going past it", () => {
  const turn = 0.005, first = 2 * Math.tan(turn / 2) + 0.0000005;
  const { steps: [step] } = replay([{
    op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0],
    path: [{ line: [first, 0] }, { line: [first + 5, 5 * Math.tan(turn)] }], profile: { outer: { rect: [-2, -0.5, -1, 0.5] } }, mode: "new",
  }]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, /mitre.*enough room.*longer/i);
});
