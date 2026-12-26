// What the Windows job makes shop files of, on screen (smoke-update.mjs) and once more on Linux (shop-set.mjs).
const own = (item, drawn, qty = 2) => ({ schema: "gerarden-cad/design@1", customer: "Installer test", job: "Shop", item, version: "v1", qty, template: "blank@1", params: {}, overrides: [], drawn });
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

/**
 * The plate drawn on screen with Windows set to each of these (E45). Its 1-1/2 is typed as a fraction, its 1.5 with a point:
 * where a comma is the decimal sign, both must still be the one size, and the files the same as the ones made in English.
 */
export const LANGUAGES = ["de-DE", "ja-JP"];
export const DRAWN = LANGUAGES.map((language) => own(`Plate f\u00FCr ${language}`, [
  { kind: "plate", name: "Plate", stock: "plate 1/4", plane: "front", at: [6, 0, 0], w: 6, h: 1.5, r: 0.25, holes: [{ x: 1.5, y: 0.75, d: 0.375 }], slots: [] },
], 1));

// The files of every design here that depend on nothing in it: the lists, the saw list, the zip for the laser and the design itself.
const papers = (job, piece, count = "") => [
  `${piece} - Cut List${count}.csv`, `${job} - Buy list (Brandon).csv`, `${job} - Steel list (Kyle and Tone).csv`, ...["csv", "html", "pdf"].map((kind) => `${job} - Saw Cut List.${kind}`),
  `Laser/${job} - Laser DXFs.zip`, "Laser/ProNest_Part_List.csv", `Exports/${piece}.design.json`,
];
const models = (piece) => ["glb", "step", "stl"].map((kind) => `Exports/${piece}.${kind}`);
/** The files the shop set of each design must hold, by its item. One that is missing both there and here would be no difference. */
export const FILES = {
  "Sample bed": [
    ...papers("Installer test Smoke", "Installer test - Sample bed v2"), ...models("Installer test - Sample bed v2"), "Drawings/Installer test - Sample bed v2 - Shop Drawing (QTY 1).pdf",
    ...["End Cap 2 x 1 - 0.125in - QTY 4", "Std Bed Plate Center Spine 4.5 x 1 - 7ga - QTY 2", "Std Bed Plate Side Rail 4.5 x 2 - 7ga - QTY 4"].map((plate) => `Laser/${plate}.dxf`),
  ],
  "Drilled block": [
    ...papers("Installer test Shop", "Installer test - Drilled block v1", " (QTY 2)"), ...models("Installer test - Drilled block v1"), "Laser/Top plate 12 x 8 - 0.25in - QTY 2.dxf", "Solids left out.txt",
    "Drawings/Installer test - Drilled block v1 - Customer Approval.pdf", "Drawings/Installer test - Drilled block v1 - Shop Drawing (QTY 2).pdf",
  ],
  // A bent part has no 3D files and no drawings yet.
  "Bent tray": [...papers("Installer test Shop", "Installer test - Bent tray v1", " (QTY 2)"), "Laser/Tray 12 x 8.859 - 16ga - QTY 2.dxf"],
  ...Object.fromEntries(DRAWN.map(({ item }) => [item, [
    ...papers("Installer test Shop", `Installer test - ${item} v1`), ...models(`Installer test - ${item} v1`), "Laser/Plate 6 x 1.5 - 0.25in - QTY 1.dxf",
    `Drawings/Installer test - ${item} v1 - Customer Approval.pdf`, `Drawings/Installer test - ${item} v1 - Shop Drawing (QTY 1).pdf`,
  ]])),
};
