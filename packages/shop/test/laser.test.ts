import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bedPlatform, buildDesign, caseGoods, placement, SCHEMA, type Design, type SheetPart } from "@gerarden-cad/core";
import { dxfText, laserPack, profile, thinnestWeb, zip, type JobPiece } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const GOLD = path.join(ROOT, "goldens/laser/codey-beds-r2");

type Read = { file: string; version: string; insunits: number | null; errors: string[]; entities: Record<string, unknown>[] };

/** Reads DXFs back with ezdxf, a separate library from the writer. */
function readBack(files: string[]): Read[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/dxf_readback.py"), ...files], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, `ezdxf read-back failed: ${r.stderr}`);
  return JSON.parse(r.stdout) as Read[];
}

const piece = (file: string, qty: number): JobPiece => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds", file), "utf8")));
  return { design: b.design, parts: b.parts, qty };
};
// The job Kyle was sent: 1 king and 2 queens (Dave, 2026-11-17).
const codey = () => laserPack([piece("king.design.json", 1), piece("queen.design.json", 2)], "Codey Gerarden Beds r2");

const tmp = (files: { name: string; text: string }[]) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gcad-laser-"));
  return files.map((f) => { const p = path.join(d, f.name); fs.writeFileSync(p, f.text); return p; });
};

const r6 = (v: unknown) => Math.round((v as number) * 1e5) / 1e5;
const key = (e: Record<string, unknown>) => {
  const n = (a: unknown) => (a as number[]).map(r6).join(",");
  const ang = (a: unknown) => r6(((a as number) % 360 + 360) % 360) % 360;
  switch (e.type) {
    case "LINE": return `L ${[n(e.a), n(e.b)].sort().join(" ")}`;
    case "ARC": return `A ${n(e.c)} ${r6(e.r)} ${ang(e.a0)} ${ang(e.a1)}`;
    case "CIRCLE": return `C ${n(e.c)} ${r6(e.r)}`;
    default: return `? ${String(e.type)}`;
  }
};

test("every laser DXF is closed profiles of exact lines, arcs and circles on layer 0, with no etch and no short segments", () => {
  const pieces = [piece("king.design.json", 1), piece("queen.design.json", 1)];
  for (const size of ["king", "queen"]) {
    const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: size, version: "v1", qty: 1, template: bedPlatform.ID, params: { size, finish: "black-matte" }, overrides: [] };
    const b = buildDesign(d);
    pieces.push({ design: b.design, parts: b.parts });
  }
  for (const pc of pieces) {
    const pack = laserPack([pc]);
    assert.ok(pack.files.length > 0);
    for (const r of readBack(tmp(pack.files))) {
      assert.deepEqual(r.errors, []);
      for (const e of r.entities) {
        assert.ok(["LINE", "ARC", "CIRCLE"].includes(e.type as string), `${r.file}: ${String(e.type)}`);
        assert.equal(e.layer, "0", `${r.file}: layer ${String(e.layer)}`);
        if (e.type === "LINE") {
          const [a, b] = [e.a as number[], e.b as number[]];
          assert.ok(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) >= 0.05, `${r.file}: a line under 0.05"`);
        }
      }
      // Closed: every end of every line and arc meets exactly one other end, in one loop.
      const ends: string[] = [];
      for (const e of r.entities) {
        if (e.type === "LINE") ends.push(String((e.a as number[]).map(r6)), String((e.b as number[]).map(r6)));
        if (e.type === "ARC") {
          const c = e.c as number[], rr = e.r as number;
          for (const a of [e.a0 as number, e.a1 as number]) ends.push(String([c[0]! + rr * Math.cos(a * Math.PI / 180), c[1]! + rr * Math.sin(a * Math.PI / 180)].map(r6)));
        }
      }
      const seen = new Map<string, number>();
      for (const p of ends) seen.set(p, (seen.get(p) ?? 0) + 1);
      for (const [p, n] of seen) assert.equal(n, 2, `${r.file}: the outline is open at ${p}`);
    }
  }
});

test("the platform bed end caps come out as a 2 x 1 file of 1/8 plate", () => {
  const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: "king", version: "v1", qty: 1, template: bedPlatform.ID, params: { size: "king", finish: "black-matte" }, overrides: [] };
  const b = buildDesign(d);
  const names = laserPack([{ design: b.design, parts: b.parts }]).files.map((f) => f.name);
  assert.ok(names.includes("End Cap 2 x 1 - 0.125in - QTY 4.dxf"), names.join("; "));
});

const plate = (over: Partial<SheetPart>): SheetPart => ({
  id: "x", role: "x", assembly: "x", name: "Test plate", laser: "Test Plate", stock: "sheet 7ga", finish: "raw-permalac", process: "laser",
  orderedBy: "Kyle or Tone", where: "x", shape: "sheet", w: 4, h: 2, r: 0.25, place: placement([0, 0, 0], [1, 0, 0], [0, 0, 1]),
  holes: [{ x: 1, y: 1, d: 0.3125 }], notches: [], ...over,
} as SheetPart);
const job = (parts: SheetPart[]): JobPiece => ({ design: { schema: SCHEMA, customer: "C", job: "J", item: "I", version: "v1", qty: 1, template: "t", params: {}, overrides: [] }, parts });

test("a hole too close to the edge stops the whole laser pack, naming the part", () => {
  const near = plate({ holes: [{ x: 0.2, y: 1, d: 0.3125 }] }); // web 0.04375"
  assert.ok(thinnestWeb(profile(near)).web < 0.0625);
  assert.throws(() => laserPack([job([plate({}), near])]), /Test plate: the steel between hole 1 and the edge is 0\.0437/);
});

test("two holes too close together stop the laser pack", () => {
  assert.throws(() => laserPack([job([plate({ holes: [{ x: 1, y: 1, d: 0.3125 }, { x: 1.35, y: 1, d: 0.3125 }] })])]), /between holes 1 and 2/);
});

test("a hole too close to a relief notch stops the laser pack", () => {
  const p = plate({ notches: [{ x: 1, y: 0, r: 0.0625 }], holes: [{ x: 1, y: 0.25, d: 0.25 }] }); // 0.25 - 0.0625 - 0.125 = 0.0625: just OK
  assert.equal(laserPack([job([p])]).files.length, 1);
  const q = plate({ notches: [{ x: 1, y: 0, r: 0.0625 }], holes: [{ x: 1, y: 0.24, d: 0.25 }] });
  assert.throws(() => laserPack([job([q])]), /edge is 0\.0525/);
});

test("two different parts that would get the same file name are refused", () => {
  assert.throws(() => laserPack([job([plate({}), plate({ holes: [{ x: 3, y: 1, d: 0.3125 }] })])]), /would both be called/);
});

test("identical parts share one file and their quantity adds up across pieces", () => {
  const pack = laserPack([job([plate({}), plate({ id: "y" })]), { ...job([plate({})]), qty: 3 }]);
  assert.deepEqual(pack.files.map((f) => f.name), ["Test Plate 4 x 2 - 7ga - QTY 5.dxf"]);
});

test("a cable slot is cut as four lines and four true arcs, as Client A's tower backer has it (Client A 15)", () => {
  // A 20 x 10 plate with a 15 x 5 slot, R0.5, centred: the profile is centred on the origin, so the slot is too.
  const pr = profile(plate({ w: 20, h: 10, holes: [], slots: [{ x: 10, y: 5, w: 15, h: 5, r: 0.5 }] }));
  const outer = 4 + 4; // the plate's four sides and four R0.25 corners
  const slot = pr.entities.slice(outer).map((e) => e.kind === "line" ? `L ${[e.a, e.b].map((p) => p.map(r6).join(",")).sort().join(" ")}`
    : e.kind === "arc" ? `A ${e.c.map(r6).join(",")} ${e.r} ${r6(e.a0)} ${r6(e.a1)}` : "C");
  assert.deepEqual(slot.sort(), [
    "A -7,-2 0.5 180 270", "A -7,2 0.5 90 180", "A 7,-2 0.5 270 0", "A 7,2 0.5 0 90",
    "L -7,-2.5 7,-2.5", "L -7,2.5 7,2.5", "L -7.5,-2 -7.5,2", "L 7.5,-2 7.5,2",
  ].sort());
  // A slot written to the DXF reads back with ezdxf as those same lines and arcs.
  const [back] = readBack(tmp([{ name: "slot.dxf", text: dxfText(pr, "test") }]));
  assert.deepEqual(back!.errors, []);
  assert.equal(back!.entities.filter((e) => e.type === "ARC" && r6(e.r) === 0.5).length, 4);
  // A screw hole beside it keeps the laser's web: measured to the slot's edge as to any other edge.
  assert.ok(Math.abs(thinnestWeb(profile(plate({ w: 20, h: 10, holes: [{ x: 1.8, y: 5, d: 0.1875 }], slots: [{ x: 10, y: 5, w: 15, h: 5, r: 0.5 }] }))).web - (2.5 - 1.8 - 0.09375)) < 1e-9);
});

test("a notch that is not on an edge is refused rather than drawn wrong", () => {
  assert.throws(() => profile(plate({ notches: [{ x: 1, y: 0.5, r: 0.0625 }] })), /not centred on an edge/);
});

test("the ProNest part list has the Gorilla Tables columns and one row per file", () => {
  const pack = codey();
  const lines = pack.csv.trimEnd().split("\r\n");
  assert.equal(lines[0], "Part Name,File,Quantity,Material,Thickness (in),Thickness (mm),Customer,Order,Etch Layer,Width (in),Length (in)");
  assert.equal(lines.length, 1 + pack.files.length);
  assert.ok(lines.includes("Std Bed Plate Side Rail,Std Bed Plate Side Rail 4.5 x 2 - 7ga - QTY 12.dxf,12,Mild steel HRPO,0.1793,4.55,Client A,Fixture beds v1 r2,,2.000,4.500"), pack.csv);
});

test("the zip opens with Python's own zipfile and holds every file byte for byte", () => {
  const pack = codey();
  const files = [...pack.files.map((f) => ({ name: f.name, data: f.text })), { name: "ProNest_Part_List.csv", data: pack.csv }];
  const [p] = tmp([{ name: "pack.zip", text: "" }]);
  fs.writeFileSync(p!, zip(files));
  const py = "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode('utf8') for n in z.namelist()}))";
  const r = spawnSync("python", ["-c", py, p!], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout) as Record<string, string>;
  assert.deepEqual(Object.keys(got).sort(), files.map((f) => f.name).sort());
  for (const f of files) assert.equal(got[f.name], f.data);
});

test("a laser name that would make a folder (a slash, as \"archway 10/12 ft\") is refused in plain words (timed run, 9 Dec)", () => {
  const sheet: SheetPart = {
    id: "a", shape: "sheet", role: "plate", assembly: "Test", name: "Plate 4x4", laser: "Archway 10/12 ft", stock: "plate 1/4", process: "laser",
    where: "Test", finish: "raw", orderedBy: "Kyle or Tone", w: 4, h: 4, r: 0, holes: [], notches: [], place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]),
  };
  const design: Design = { schema: SCHEMA, customer: "Test", job: "Slash", item: "Plate", version: "v1", qty: 1, template: caseGoods.ID, params: {}, overrides: [] };
  assert.throws(() => laserPack([{ design, parts: [sheet] }]), /Archway 10\/12 ft.*slash|slash.*Archway 10\/12 ft/i);
  for (const bad of ["Archway 10\\12", "Plate: A", "Plate?"]) {
    assert.throws(() => laserPack([{ design, parts: [{ ...sheet, laser: bad }] }]), /laser name/i, bad);
  }
});
