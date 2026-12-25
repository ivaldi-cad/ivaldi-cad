// What the Windows job makes shop files of, on screen (smoke-update.mjs) and once more on Linux (shop-set.mjs).
const own = (item, drawn) => ({ schema: "gerarden-cad/design@1", customer: "Installer test", job: "Shop", item, version: "v1", qty: 2, template: "blank@1", params: {}, overrides: [], drawn });
// On the plate, which is a quarter inch thick.
const sketch = (name, points, items, locks) => ({ kind: "sketch", name, plane: "top", at: [0, 0, 0.25], points, items, locks });

/** The design that comes with Ivaldi CAD, as its list names it, and what the job saves it as: plates, holes, boards and wood panels. */
export const SUPPLIED = { from: "Platform bed, king (house template)", as: { customer: "Installer test", job: "Smoke", item: "Sample bed", version: "v2" } };

// No design that comes with Ivaldi CAD holds a solid or a bend, so these two do. The job puts them among the saved ones.
export const OWN = [
  own("Drilled block", [
    sketch("Outline", { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4] },
      { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } },
      { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" }, k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } }),
    { kind: "extrude", name: "Block", sketch: "Outline", distance: 1, way: "toward" },
    sketch("Centre", { p1: [3, 2] }, { o1: { circle: "p1", d: 0.5 } }, { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } }),
    { kind: "hole", name: "Hole", sketch: "Centre", into: "Block", depth: "through" },
    { kind: "plate", name: "Top plate", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 12, h: 8, holes: [{ x: 2, y: 2, d: 0.5 }, { x: 10, y: 6, d: 0.5 }] },
  ]),
  own("Bent tray", [
    { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.749392], w: 12, h: 6, holes: [{ x: 6, y: 3, d: 1 }] },
    { kind: "flange", name: "Front lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
    { kind: "flange", name: "Back lip", plate: "Tray", edge: "top", height: 1, angle: 45, way: "down" },
  ]),
];
