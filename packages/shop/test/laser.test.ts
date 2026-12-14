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
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds", file), "utf8")));
  return { design: b.design, parts: b.parts, qty };
};
// The job Kyle was sent: 1 king and 2 queens (Dave, 2026-11-17).
const codey = () => laserPack([piece("codey-king-v1r2.design.json", 1), piece("codey-queen-v1r2.design.json", 2)], "Codey Gerarden Beds r2");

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

test("the Codey bed plates come out with the same names and quantities as the Fusion files Kyle was sent", () => {
  const pack = codey();
  assert.deepEqual(pack.files.map((f) => f.name).sort(), fs.readdirSync(GOLD).filter((f) => f.endsWith(".dxf")).sort());
});

test("every Codey bed plate DXF has the same lines, arcs and circles as the Fusion file, read back by ezdxf", () => {
  const pack = codey();
  const ours = readBack(tmp(pack.files.map((f) => ({ name: f.name, text: f.text }))));
  const gold = readBack(pack.files.map((f) => path.join(GOLD, f.name)));
  for (let i = 0; i < ours.length; i++) {
    const a = ours[i]!, g = gold[i]!;
    assert.deepEqual(a.errors, [], `${a.file}: ezdxf audit errors`);
    assert.equal(a.version, "AC1009");
    assert.equal(a.insunits, 1, "inches");
    assert.deepEqual(a.entities.map(key).sort(), g.entities.map(key).sort(), path.basename(a.file));
  }
});

test("every laser DXF is closed profiles of exact lines, arcs and circles on layer 0, with no etch and no short segments", () => {
  const pieces = [piece("codey-king-v1r2.design.json", 1), piece("codey-queen-v1r2.design.json", 1)];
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

test("the case-goods top gusset is the shop's own file, line for line and arc for arc, read back by ezdxf; its outline is closed and on layer 0", () => {
  const parts = caseGoods.carcass({ W: 57, D: 20, H: 17.25, gusset_x: [11.25, 28.5, 45.75] }).parts;
  const g = parts.find((p): p is SheetPart => p.shape === "sheet" && p.role === "top.gusset.front.1")!;
  const [ours] = readBack(tmp([{ name: "gusset.dxf", text: dxfText(profile(g), "test") }]));
  const [gold] = readBack([path.join(ROOT, "goldens/laser/std-gusset/Top gusset rotated slot 3.72 x 1 - 11ga - QTY 11.dxf")]);
  assert.deepEqual(ours!.errors, []);
  assert.equal(gold!.entities.length, 16);
  // Pair each of the shop's entities with one of ours: same kind, every number within 0.00001" (angles 0.0001 degrees).
  // (The writer prints 6 decimals, so a 5-decimal key can round the two copies of one number apart.)
  const nums = (e: Record<string, unknown>) => e.type === "LINE" ? [...(e.a as number[]), ...(e.b as number[])].concat([...(e.b as number[]), ...(e.a as number[])])
    : [...(e.c as number[]), e.r as number, ...(e.type === "ARC" ? [e.a0 as number, e.a1 as number].map((x) => ((x % 360) + 360) % 360) : [])];
  const same = (a: Record<string, unknown>, b: Record<string, unknown>) => {
    if (a.type !== b.type) return false;
    const x = nums(a), y = nums(b);
    if (a.type === "LINE") return [0, 4].some((k) => [0, 1, 2, 3].every((i) => Math.abs(x[i]! - y[k + i]!) < 1e-5));
    return x.every((v, i) => Math.abs(v - y[i]!) < (i >= 3 ? 1e-4 : 1e-5));
  };
  const left = [...ours!.entities];
  for (const e of gold!.entities) {
    const i = left.findIndex((o) => same(o, e));
    assert.ok(i >= 0, `the shop's ${key(e)} has no match in ours`);
    left.splice(i, 1);
  }
  assert.deepEqual(left.map(key), [], "nothing of ours the shop file lacks");
  assert.ok(ours!.entities.every((e) => e.layer === "0"));
  // One pack for the carcass: one gusset file, quantity 6, 11 ga, named as the shop names its standard file, "3.72 x 1"
  // (DECISIONS 2026-12-08, standard gusset laser file in packs): the shop's own file name but for the quantity.
  const pack = laserPack([{ design: { schema: SCHEMA, customer: "Test", job: "Carcass", item: "Case", version: "v1", qty: 1, template: caseGoods.ID, params: {}, overrides: [] }, parts }]);
  assert.deepEqual(pack.files.map((f) => f.name), ["Top gusset rotated slot 3.72 x 1 - 11ga - QTY 6.dxf"]);
  const shopName = fs.readdirSync(path.join(ROOT, "goldens/laser/std-gusset")).find((f) => f.endsWith(".dxf"))!;
  assert.equal(pack.files[0]!.name.replace(/QTY \d+/, "QTY n"), shopName.replace(/QTY \d+/, "QTY n"));
  // The ProNest list keeps the true size for nesting.
  assert.match(pack.csv, /^Top gusset rotated slot,Top gusset rotated slot 3\.72 x 1 - 11ga - QTY 6\.dxf,6,.*,1\.000,3\.717$/m);
});

test("Client D's interior comes out as his r6 laser pack: the same file names and quantities, the same lines, arcs and circles", () => {
  const params = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
  const parts = caseGoods.build(params).parts;
  const pack = laserPack([{ design: { schema: SCHEMA, customer: "Client D", job: "Mae Media Console", item: "Console", version: "v3", qty: 1, template: caseGoods.ID, params, overrides: [] }, parts }]);
  const dir = path.join(ROOT, "goldens/laser/client-d-v3r6");
  const gold = fs.readdirSync(dir).filter((f) => f.endsWith(".dxf")).sort();
  assert.deepEqual(gold, ["Backer 48.5 x 12.25 - 16ga - QTY 1.dxf", "Divider 13.9375 x 9.75 - 16ga - QTY 2.dxf",
    "Floor Center Bay 19.9375 x 13.875 - 16ga - QTY 1.dxf", "Floor End Bay 15.21875 x 13.875 - 16ga - QTY 2.dxf"]);
  // His r6 pack held only the interior; the gussets (the shop's standard file) and the magnet tabs travel separately.
  assert.deepEqual(pack.files.map((f) => f.name).filter((n) => !/^(Top gusset|Magnet Tab) /.test(n)).sort(), gold);
  // The gussets go in his pack too, as the shop's standard file (DECISIONS 2026-12-08: include it).
  assert.deepEqual(pack.files.map((f) => f.name).filter((n) => n.startsWith("Top gusset")), [`Top gusset rotated slot 3.72 x 1 - 11ga - QTY ${parts.filter((p) => p.role.startsWith("top.gusset.")).length}.dxf`]);
  const ours = readBack(tmp(pack.files.filter((f) => gold.includes(f.name)).map((f) => ({ name: f.name, text: f.text }))));
  const theirs = readBack(gold.map((f) => path.join(dir, f)));
  // Fusion wrote each outline as one polyline from the part's lower left corner; ours are centred lines and arcs. Both are moved to
  // their own lower left corner and compared entity for entity, every number within 0.00001".
  const shifted = (r: Read) => {
    const xs = r.entities.flatMap((e) => e.type === "LINE" ? [(e.a as number[])[0]!, (e.b as number[])[0]!] : []);
    const ys = r.entities.flatMap((e) => e.type === "LINE" ? [(e.a as number[])[1]!, (e.b as number[])[1]!] : []);
    const ox = Math.min(...xs), oy = Math.min(...ys);
    const mv = (p: unknown) => [(p as number[])[0]! - ox, (p as number[])[1]! - oy];
    return r.entities.map((e) => e.type === "LINE" ? { ...e, a: mv(e.a), b: mv(e.b) } : { ...e, c: mv(e.c) }).map(key).sort();
  };
  for (const g of theirs) {
    const o = ours.find((x) => path.basename(x.file) === path.basename(g.file))!;
    assert.deepEqual(o.errors, []);
    assert.deepEqual(shifted(o), shifted(g), path.basename(g.file));
  }
});

// bars.md (Client C v3, Dave 2026-11-11): "16 ga HRPO sides with straps"; R43 sizes the sheet angle OD - 5/8. A case 30 deep and 38 tall
// has her v8 side frame (24 x 31-1/2), so its HRPO side panel must be her file: a plain 23.375 x 30.875 rectangle. Her name gives the
// size as drawn (23.375 x 30.875) and says "16ga HRPO"; the house name gives it long side first and says "16ga" (every sheet is HRPO to
// ProNest), as Client D's r6 files do. ProNest nests either way round; the naming is in the differences for Dave, not changed here.
test("HRPO side panels come out as Client C's v8 side panel file: the same rectangle, two of them", () => {
  const params = { W: 89, D: 30, H: 38, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed", dividers: true, bays: [{ w: 25 }, { w: 25 }, { w: 25 }] };
  const parts = caseGoods.build(params).parts;
  const pack = laserPack([{ design: { schema: SCHEMA, customer: "Test", job: "HRPO sides", item: "Case", version: "v1", qty: 1, template: caseGoods.ID, params, overrides: [] }, parts }]);
  const side = pack.files.filter((f) => f.name.startsWith("Side panel "));
  assert.deepEqual(side.map((f) => f.name), ["Side panel 30.875 x 23.375 - 16ga - QTY 2.dxf"]);
  const gold = path.join(ROOT, "goldens/laser/client-c-v8/Side panel 23.375 x 30.875 - 16ga HRPO - QTY 2.dxf");
  const [ours] = readBack(tmp(side.map((f) => ({ name: f.name, text: f.text }))));
  const [theirs] = readBack([gold]);
  assert.deepEqual(ours!.errors, []);
  // Four lines, square to the axes, closing a rectangle; its two sides, short then long, to 0.00001".
  const rect = (r: Read) => {
    assert.equal(r.entities.length, 4);
    const pts = r.entities.flatMap((e) => { assert.equal(e.type, "LINE"); return [e.a as number[], e.b as number[]]; });
    for (const e of r.entities) { const [a, b] = [e.a as number[], e.b as number[]]; assert.ok(Math.abs(a[0]! - b[0]!) < 1e-9 || Math.abs(a[1]! - b[1]!) < 1e-9, "square to the axes"); }
    const key = (p: number[]) => `${Math.round(p[0]! * 1e5)},${Math.round(p[1]! * 1e5)}`;
    const ends = new Map<string, number>();
    for (const p of pts) ends.set(key(p), (ends.get(key(p)) ?? 0) + 1);
    assert.deepEqual([...ends.values()], [2, 2, 2, 2], "closed: every corner meets two lines");
    const dx = Math.max(...pts.map((p) => p[0]!)) - Math.min(...pts.map((p) => p[0]!)), dy = Math.max(...pts.map((p) => p[1]!)) - Math.min(...pts.map((p) => p[1]!));
    return [dx, dy].sort((a, b) => a - b).map((x) => Math.round(x * 1e5) / 1e5);
  };
  assert.deepEqual(rect(theirs!), [23.375, 30.875]);
  assert.deepEqual(rect(ours!), rect(theirs!));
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
  assert.ok(lines.includes("Std Bed Plate Side Rail,Std Bed Plate Side Rail 4.5 x 2 - 7ga - QTY 12.dxf,12,Mild steel HRPO,0.1793,4.55,Codey Gerarden,Airbnb beds v1 r2,,2.000,4.500"), pack.csv);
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
