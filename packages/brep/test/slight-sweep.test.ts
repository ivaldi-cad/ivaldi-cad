// Step 2.46. A centred square has the right volume even if it ends facing the wrong way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Sketch, drawCircle, type Plane, type Shape3D } from "replicad";
import { initKernel, replay, type Feature, type Profile } from "../src/index.ts";
import { sweepWork } from "../src/sweep.ts";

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

function squareEnd(body: Shape3D, x: number, y: number, angle: number) {
  const cap = body.faces.find(f => f.geomType === "PLANE" && Math.hypot(f.center.x - x, f.center.y - y, f.center.z) < 1e-6);
  assert.ok(cap, "flat end centred on the path");
  const n = cap.normalAt();
  assert.ok(Math.hypot(n.z, n.x * Math.sin(angle) - n.y * Math.cos(angle)) < 1e-6, "end square to its leg");
  return cap;
}

/** Two 20 in legs with a round bore down the middle. Check the rims as well as the volume. */
function bored(start: number, turn: number, width: number, r: number) {
  const a = 20 * Math.cos(start), b = 20 * Math.sin(start), c = Math.cos(start + turn), s = Math.sin(start + turn);
  const x = a + 20 * c, y = b + 20 * s, h = width / 2;
  const { steps: [step], body } = replay([{
    op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0], mode: "new",
    path: [{ line: [a, b] }, { line: [x, y] }],
    profile: { outer: { rect: [-h, -h, h, h] }, holes: [{ circle: { x: 0, y: 0, r } }] },
  }]);
  assert.equal(step!.status, "ok", step!.message);
  try {
    const volume = 40 * (width ** 2 - Math.PI * r ** 2);
    assert.ok(Math.abs(step!.volume! - volume) < 1e-6 * volume);
    for (const [u, v, angle] of [[0, 0, start], [x, y, start + turn]] as const) {
      const rims = squareEnd(body!, u, v, angle).innerWires();
      assert.equal(rims.length, 1);
      assert.ok(Math.abs(rims[0]!.length - 2 * Math.PI * r) < 1e-6, "round hole through the end");
    }
  } finally {
    body!.delete();
  }
}

for (const [width, r] of [[1, 0.125], [2, 0.9]] as const) {
  for (const [start, turn] of [[Math.PI / 6, 0.0001], [Math.PI / 6, 0.001], [0, 0.00001]] as const) {
    test(`a ${width} in square with a ${2 * r} in bore from ${start} rad through ${turn} rad`, () => bored(start, turn, width, r));
  }
}

test("a bored bar at a slight turn in nine starting directions", () => {
  for (let i = 0; i < 9; i++) bored(i * 2 * Math.PI / 9, 0.0005, 1, 0.125);
});

test("when a mitred tube comes back with too narrow a bore the bore is cut out instead", t => {
  // The modeller sweeps both legs of the outside, then both legs of the bore a thousandth of an inch too narrow. The tube is
  // valid, so only the volume check can tell. The bore swept again to cut with is right.
  const real = Sketch.prototype.sweepSketch as (this: Sketch, outline: (pl: Plane) => Sketch, config: object) => unknown;
  let legs = 0;
  t.mock.method(Sketch.prototype, "sweepSketch", function (this: Sketch, outline: (pl: Plane) => Sketch, config: object) {
    legs++;
    return real.call(this, legs === 3 || legs === 4 ? pl => drawCircle(0.249).sketchOnPlane(pl) as Sketch : outline, config);
  });
  const cuts = sweepWork.cut;
  bored(0, 0.005, 1, 0.25);
  assert.equal(legs, 6);
  assert.equal(sweepWork.cut - cuts, 1);
});

test("a bored bar with two slight turns is put together without a cut and ends square", () => {
  const cuts = sweepWork.cut, r = 0.3;
  const { steps: [step], body } = replay([{
    op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0], mode: "new",
    path: [{ line: [5, 0] }, { line: [10, 0.0025] }, { line: [15, 0.0025] }],
    profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] }, holes: [{ circle: { x: 0, y: 0, r } }] },
  }]);
  assert.equal(step!.status, "ok", step!.message);
  try {
    assert.equal(sweepWork.cut - cuts, 0);
    assert.ok(Math.abs(step!.volume! - (1 - Math.PI * r ** 2) * (10 + Math.hypot(5, 0.0025))) < 1e-6);
    for (const x of [0, 15]) {
      const y = x && 0.0025, end = squareEnd(body!, x, y, 0), corners = end.outerWire().edges.flatMap(e => [e.startPoint, e.endPoint]);
      for (const side of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
        const error = Math.min(...corners.map(p => Math.hypot(p.x - x, p.y - y - side, p.z - z)));
        assert.ok(error <= 1e-6, `corner at side ${side}, height ${z} is ${error} in out`);
      }
    }
  } finally {
    body!.delete();
  }
});

for (const turn of [0.0002, 0.0003, 0.0005, 0.0008, 0.001]) {
  test(`a 0.1 in fillet follows a square bar through a ${turn} rad turn`, () => {
    const x = 5 + 5 * Math.cos(turn), y = 5 * Math.sin(turn), r = 0.1;
    const { steps: [sweep, fillet], body } = replay([{
      op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0], mode: "new",
      path: [{ line: [5, 0] }, { line: [x, y] }], profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] } },
    }, { op: "fillet", r, edges: { dir: "X" } }]);
    try {
      assert.equal(sweep!.status, "ok", sweep!.message);
      assert.equal(fillet!.status, "ok", fillet!.message);
      assert.ok(Math.abs(fillet!.volume! - 10 * (1 - (4 - Math.PI) * r ** 2)) < 1e-6);
      for (const end of [squareEnd(body!, 0, 0, 0), squareEnd(body!, x, y, turn)]) {
        const arcs = end.edges.filter(e => e.geomType === "CIRCLE");
        assert.equal(arcs.length, 4);
        for (const arc of arcs) assert.ok(Math.abs(arc.length - Math.PI * r / 2) < 1e-6);
      }
    } finally {
      body?.delete();
    }
  });
}
