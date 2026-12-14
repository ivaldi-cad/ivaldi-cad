// Sheet 1, the cover: the king drawn for real (three.js in headless Chromium,
// software WebGL) and placed on the sheet, then read back with pypdf (a
// separate library from the writer) and held against the shop's Fusion cover.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { drawCover, renderCover, coverCamera, coverShot, coverImage, coverParts, coverStyle, BED_COVER, COVER_IMAGE, COVER_PX, COVER_VIEW, PAGE_W, PAGE_H, type TitleFields } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const KING = path.join(ROOT, "goldens/drawings/Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing (QTY 1).pdf");
const DESIGN = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "utf8")) as unknown;
const OUT = path.join(ROOT, "out/ref");

// The golden cover's title block (page 1): no scale or weight on the cover.
const FIELDS: TitleFields = { project: "Gerarden Fabrication", title: "Codey Gerarden - Airbnb Bed King v1", drawn: "David Williams", date: "11/17/2026", scale: "", weight: "", sheet: 1, sheets: 4 };

// Every image drawn on a page: where it lands (walking q, Q and cm to each Do),
// its pixel size, and, for the picture, how varied it is and how much of it is
// the bed's gold. Also the mean difference from another picture, on 240 x 160
// thumbnails, 0 to 255. A PNG-predicted Flate picture (pdfkit's) is wrapped
// back into a PNG for Pillow, as pypdf's own decoding of it takes 12 s.
const IMAGES = String.raw`
import io, json, struct, sys, zlib
from pypdf import PdfReader
from pypdf.generic import ContentStream
from PIL import Image, ImageStat

def mul(a, b):
    return [a[0]*b[0] + a[1]*b[2], a[0]*b[1] + a[1]*b[3], a[2]*b[0] + a[3]*b[2], a[2]*b[1] + a[3]*b[3],
            a[4]*b[0] + a[5]*b[2] + b[4], a[4]*b[1] + a[5]*b[3] + b[5]]

def thumb(im):
    return im.convert("RGB").resize((240, 160), Image.BILINEAR)

def picture(o):
    dp = o.get("/DecodeParms")
    dp = dp.get_object() if dp is not None else None
    if o.get("/Filter") == "/FlateDecode" and dp is not None and int(dp.get("/Predictor", 1)) >= 10:
        colors = int(dp.get("/Colors", 1))
        chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
        head = struct.pack(">IIBBBBB", int(o["/Width"]), int(o["/Height"]), int(o["/BitsPerComponent"]), {1: 0, 3: 2}[colors], 0, 0, 0)
        return Image.open(io.BytesIO(bytes([137, 80, 78, 71, 13, 10, 26, 10]) + chunk(b"IHDR", head) + chunk(b"IDAT", o._data) + chunk(b"IEND", b"")))
    return None

def pixels(im):
    b = im.tobytes()
    return [tuple(b[i:i + 3]) for i in range(0, len(b), 3)]

r = PdfReader(sys.argv[1])
page = r.pages[int(sys.argv[2])]
xo = page["/Resources"].get_object().get("/XObject", {})
ctm, stack, placed, first = [1, 0, 0, 1, 0, 0], [], [], None
for operands, op in ContentStream(page.get_contents(), r).operations:
    if op == b"q": stack.append(ctm)
    elif op == b"Q": ctm = stack.pop()
    elif op == b"cm": ctm = mul([float(v) for v in operands], ctm)
    elif op == b"Do":
        o = xo[operands[0]].get_object()
        if o["/Subtype"] != "/Image": continue
        xs = [ctm[4] + u*ctm[0] + v*ctm[2] for u, v in ((0, 0), (1, 0), (0, 1), (1, 1))]
        ys = [ctm[5] + u*ctm[1] + v*ctm[3] for u, v in ((0, 0), (1, 0), (0, 1), (1, 1))]
        first = first or o
        placed.append({"x": min(xs), "y": min(ys), "w": max(xs) - min(xs), "h": max(ys) - min(ys), "px": [int(o["/Width"]), int(o["/Height"])]})
out = {"size": [float(page.mediabox.width), float(page.mediabox.height)], "placed": placed}
if first is not None:
    t = thumb(picture(first) or page.images[0].image)
    px = pixels(t)
    out["spread"] = ImageStat.Stat(t.convert("L")).stddev[0]
    out["gold"] = sum(1 for (R, G, B) in px if R > 90 and R > G > B and R - B > 45 and G - B > 25) / len(px)
    if len(sys.argv) > 3:
        g = pixels(thumb(Image.open(sys.argv[3])))
        out["diff"] = sum(abs(a - b) for p, q in zip(px, g) for a, b in zip(p, q)) / (3 * len(px))
print(json.dumps(out))
`;

interface Placed { x: number; y: number; w: number; h: number; px: [number, number] }
interface Read { size: [number, number]; placed: Placed[]; spread?: number; gold?: number; diff?: number }
function images(file: string, page: number, against?: string): Read {
  const r = spawnSync("python", ["-c", IMAGES, file, String(page), ...(against ? [against] : [])], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Read;
}

type Run = { text: string; x: number; y: number; size: number };
function runs(file: string, page: number): Run[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file, String(page)], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { runs: Run[] }[])[0]!.runs;
}

test("the cover camera is the golden's view: 14 corners of the king land within 3 px of where Fusion's picture has them", () => {
  const { box } = coverParts(DESIGN);
  const cam = coverCamera(box);
  // Corners (inches, Z up) and where they are on the golden's 2402 x 1601 picture.
  const seen: [[number, number, number], [number, number]][] = [
    [[80, 0, 44], [140, 417.5]], [[80, 2, 44], [160, 425]], [[0, 2, 44], [1187.5, 207]], [[0, 0, 44], [1167.5, 203]],
    [[80, 83, 24], [1222.5, 1216.5]], [[80, 85, 24], [1254, 1230]], [[0, 85, 24], [2240, 774]], [[0, 83, 24], [2210, 766]],
    [[80, 2, 0], [227.5, 1153.5]], [[80, 0, 0], [208.5, 1145]], [[78, 2, 0], [256, 1146]],
    [[2, 85, 0], [2185, 1172.5]], [[2, 83, 0], [2156, 1161]], [[0, 85, 0], [2205, 1164]],
  ];
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
  const f = COVER_PX.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
  for (const [p, [u, v]] of seen) {
    const q = sub(p, cam.position), z = dot(q, fwd);
    const pu = COVER_PX.width / 2 + f * dot(q, right) / z, pv = COVER_PX.height / 2 - f * dot(q, up) / z;
    assert.ok(Math.hypot(pu - u, pv - v) <= 3, `${p.join(",")} at ${pu.toFixed(1)},${pv.toFixed(1)}; Fusion ${u},${v}`);
  }
  assert.equal(COVER_VIEW.fov, cam.fov);
});

test("the king's cover: 17 x 11, one picture where Fusion's cover has it at the same pixel size, the bed drawn in gold, and the title block", async () => {
  const png = await renderCover(DESIGN);
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  drawCover(doc, png, FIELDS);
  doc.end();
  await done;
  // Kept for comparing by eye with the golden's first page.
  fs.mkdirSync(OUT, { recursive: true });
  const pdf = path.join(OUT, "cover-king.pdf");
  fs.writeFileSync(pdf, Buffer.concat(parts));
  fs.writeFileSync(path.join(OUT, "cover-king.png"), png);

  // The golden's own picture, to hold ours against.
  const golden = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-cover-")), "fusion-cover.png");
  const x = spawnSync("python", ["-c", "import sys\nfrom pypdf import PdfReader\nPdfReader(sys.argv[1]).pages[0].images[0].image.save(sys.argv[2])", KING, golden], { encoding: "utf8" });
  assert.equal(x.status, 0, x.stderr);

  const fusion = images(KING, 0);
  const ours = images(pdf, 0, golden);
  assert.deepEqual(ours.size, [1224, 792]);
  assert.equal(fusion.placed.length, 1, "the golden cover has one picture");
  assert.equal(ours.placed.length, 1, "one picture on ours");
  const [g, o] = [fusion.placed[0]!, ours.placed[0]!];
  for (const k of ["x", "y", "w", "h"] as const) assert.ok(Math.abs(o[k] - g[k]) <= 2, `${k} ${o[k].toFixed(2)}; Fusion ${g[k].toFixed(2)}`);
  assert.ok(Math.abs(o.x - COVER_IMAGE.x) < 0.01 && Math.abs(o.y - COVER_IMAGE.y) < 0.01);
  assert.deepEqual(o.px, g.px, "the same pixel size as Fusion's picture");
  // Not blank: a flat picture has a spread near 0; the golden's is about 30.
  assert.ok(ours.spread! > 15, `spread ${ours.spread}`);
  assert.ok(ours.gold! > 0.04, `gold on ${(ours.gold! * 100).toFixed(1)}% of the picture`);

  // Against the golden's own picture: the same bed in the same place on the
  // same background, so small thumbnails differ little on average. Measured
  // 8 Dec 2026: ours 10.6; the golden's background with no bed 23.6, its
  // picture moved half a frame 42.4, flat grey 52.6.
  assert.ok(ours.diff! < 15, `mean difference from Fusion's picture ${ours.diff!.toFixed(1)} of 255`);

  // Title block: every run of the golden cover's title block on ours, same place and height.
  const fr = runs(KING, 0).filter((r) => r.x > 600 && r.y < 210);
  const or = runs(pdf, 0);
  assert.equal(fr.length, 18, "12 field names and 6 values on the golden cover");
  for (const f of fr) {
    const m = or.find((r) => r.text === f.text);
    assert.ok(m, `ours has ${f.text}`);
    assert.ok(Math.abs(m.x - f.x) <= 1.5 && Math.abs(m.y - f.y) <= 1.5, `${f.text} at ${m.x},${m.y}; Fusion ${f.x},${f.y}`);
    assert.ok(Math.abs(m.size - f.size) <= 0.5, `${f.text} ${m.size} pt; Fusion ${f.size} pt`);
  }
  assert.equal(or.length, fr.length, or.map((r) => r.text).join(" | "));
});

// ---- consoles: Client D's r7 cover (goldens/drawings/, awaiting Dave's sign-off): a 1649 x 940 picture cropped to the
// piece, on white with no ground shadow, centred on the sheet.
const CLIENT_D = { schema: "gerarden-cad/design@1", customer: "Client D", job: "Mae media console", item: "Mae Media Console", version: "v3", qty: 1, template: "case.console@1",
  params: JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params, overrides: [] };

// His picture is cropped off the centre of Fusion's view; ours aims off centre to match, which bends the view a little,
// so his corners are held to 4 px here where the king's (a centred picture) are held to 3.
test("the console cover camera is Client D's r7 view, from the front-left: the top's corners and the front-left foot land within 4 px of his picture", () => {
  const style = coverStyle("case.console@1");
  assert.deepEqual(style.px, { width: 1649, height: 940 });
  assert.equal(coverStyle("bed.picket@1"), BED_COVER);
  const { box } = coverParts(CLIENT_D);
  // The view itself, and the view his cover is drawn with, fitted to his console (coverShot): both match his picture.
  for (const cam of [coverCamera(box, style.view, style.px), coverShot(CLIENT_D).camera]) {
  // Read off his picture at 4x: corners in inches (Z up, Y 0 at the front) and their pixels.
  const seen: [[number, number, number], [number, number]][] = [
    [[0, 20, 17.25], [20, 261.5]], [[57, 20, 17.25], [1311.5, 19]], [[57, 0, 17.25], [1630, 152]], [[0, 0, 17.25], [223.5, 465]],
    [[0, 20, 15.75], [24.5, 301]], [[3, 1, 0], [337, 905]],
  ];
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
  const f = style.px.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
  for (const [p, [u, v]] of seen) {
    const q = sub(p, cam.position), z = dot(q, fwd);
    const pu = style.px.width / 2 + f * dot(q, right) / z, pv = style.px.height / 2 - f * dot(q, up) / z;
    assert.ok(Math.hypot(pu - u, pv - v) <= 4, `${p.join(",")} at ${pu.toFixed(1)},${pv.toFixed(1)}; his ${u},${v}`);
  }
  assert.ok(cam.position[0] < box.min[0] && cam.position[1] < box.min[1] && cam.position[2] > box.max[2], "in front, to the left, above");
  }
});

test("the console cover sits where his does on the sheet: 900 x 513 pt, centred, its bottom where the bed covers' is", () => {
  assert.deepEqual(coverImage("case.console@1"), { x: 161.94, y: 223.14, w: 900.06, h: 513.24 });
  assert.equal(coverImage("bed.picket@1"), COVER_IMAGE);
  const a = coverImage("case.console@1");
  assert.ok(Math.abs(a.x + a.w / 2 - PAGE_W / 2) < 0.1);
});

// Dave, 9 Dec 2026 (a media console made from scratch): the cover picture had no door handles, though the drawing
// sheets show them. The bought parts that show on the piece (handles, hinges, catches, drawer boxes) are drawn as
// the boxes of their bodies with the looks the Blender render gives them; the view stays fitted to the steel and wood.
test("the console cover draws the stainless handles, hinges and catches the render draws; the view is unchanged", async () => {
  const { buildDesign } = await import("@gerarden-cad/core");
  const { isSolid } = await import("@gerarden-cad/geom");
  const parts = buildDesign(CLIENT_D).parts;
  const solidCount = parts.filter(isSolid).length;
  const handles = parts.filter((p) => p.shape === "item" && p.stock === "handle stainless");
  assert.ok(handles.length > 0, "Client D's console has stainless handles");
  const { parts: drawn, box } = coverParts(CLIENT_D);
  const stainless = drawn.filter((p) => p.look === "stainless").length;
  assert.equal(stainless, handles.reduce((n, h) => n + (h.shape === "item" ? h.bodies?.length ?? 0 : 0), 0), "every handle body, in stainless");
  assert.ok(drawn.length > solidCount + stainless, "hinges and catches too");
  const solidsOnly = coverParts({ ...CLIENT_D, params: { ...(CLIENT_D as { params: object }).params } });
  assert.deepEqual(box, solidsOnly.box);
  // The view is the one fitted to Client D's picture: framed on the steel and wood alone.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const { mesh } = await import("@gerarden-cad/geom");
  for (const p of parts.filter(isSolid)) { const m = mesh(p); for (let i = 0; i < m.positions.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a]!, m.positions[i]!); hi[a] = Math.max(hi[a]!, m.positions[i]!); } }
  assert.deepEqual(box, { min: lo, max: hi });
});

// Dave, 9 Dec 2026 (a dresser made from scratch): the case cover's view was fitted to Client D's console, so a case of
// another shape ran off the picture (the dresser's top and feet cut off). A case cover is now fitted to each piece:
// every point of it inside the picture, with the room his has round it in his picture on the tighter sides.
test("a case cover is fitted to the piece: a dresser and a long low console stay inside the picture with Client D's margin", async () => {
  const { coverShot } = await import("@gerarden-cad/drawings");
  const DRESSER = { schema: "gerarden-cad/design@1", customer: "House", job: "Dresser", item: "Dresser", version: "v1", qty: 1, template: "case.console@1",
    params: { W: 60, D: 18, H: 32, finish: "black-matte", top_wood: "walnut slab 1.5", back: "closed", dividers: true,
      bays: [{ w: 24, drawers: { faces: [7, 8, 10] } }, { w: 24, drawers: { faces: [7, 8, 10] } }] }, overrides: [] };
  const LOW = { ...DRESSER, item: "Low console", params: { W: 96, D: 16, H: 18, finish: "black-matte", top_wood: "walnut slab 1.5", back: "open", bays: [{ w: 86 }] } };
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  for (const d of [DRESSER, LOW, CLIENT_D]) {
    const { parts, px, camera: cam } = coverShot(d);
    const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
    const f = px.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) {
      const q = sub(p.positions.slice(i, i + 3), cam.position), z = dot(q, fwd);
      const u = px.width / 2 + f * dot(q, right) / z, v = px.height / 2 - f * dot(q, up) / z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const m = [u0, px.width - u1, v0, px.height - v1];
    const what = `${d.item}: left ${m[0]!.toFixed(1)}, right ${m[1]!.toFixed(1)}, top ${m[2]!.toFixed(1)}, bottom ${m[3]!.toFixed(1)} px`;
    // His room: 20.5, 18.8, 18.1 and 19.4 px (CASE_COVER_ROOM). At least that on every side, exactly that on one pair.
    assert.ok(m.every((x) => x >= 18), `${what}: everything inside the picture with Client D's room round it`);
    assert.ok(Math.abs(m[0]! + m[1]! - 39.3) <= 0.5 || Math.abs(m[2]! + m[3]! - 37.5) <= 0.5, `${what}: as large as the picture allows`);
    assert.ok(Math.abs(m[0]! - m[1]! - 1.7) <= 0.5 && Math.abs(m[2]! - m[3]! + 1.3) <= 0.5, `${what}: the spare room shared evenly`);
  }
});
