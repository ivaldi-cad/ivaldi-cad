// Client E coffee bar v1 and master vanity wall v2 goldens (HANDOFF 8.1, DECISIONS
// 2026-12-08 "Keep as goldens"). The cut lists were transcribed by eye from the
// pictures on the shop drawings; these tests check that the files parse, that
// the row counts and totals are the ones printed, that every cut-list line is
// explained by bodies in the shop's own model (and every body by a line), and
// that the geometry copies are the files the README names. Where the shop's
// PDF and its model disagree, the disagreement is pinned here by name and
// reported to Dave; neither file is corrected.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname, "../goldens/case-goods");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
const TOL = 1 / 64; // HANDOFF 8.2 box tolerance, for printed sixteenths
const BRACKET_TOL = 0.005; // a [model decimal] printed to two places

// "34-1/2", "11", "3/4", "1.5", "26 [25.97]" -> { v, bracket }
function inches(s) {
  s = String(s).trim().replace(/"$/, "");
  const b = s.match(/^(.*?)\s*\[([\d.]+)\]$/);
  if (b) return { v: +b[2], printed: inches(b[1]).v, bracket: true };
  let m;
  if ((m = s.match(/^(\d+)-(\d+)\/(\d+)$/))) return { v: +m[1] + +m[2] / +m[3], bracket: false };
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return { v: +m[1] / +m[2], bracket: false };
  if ((m = s.match(/^\d+(\.\d+)?$/))) return { v: +s, bracket: false };
  throw new Error(`cannot read a length from "${s}"`);
}
const near = (model, printed) => Math.abs(model - printed.v) <= (printed.bracket ? BRACKET_TOL : TOL);
// "12-1/2 × 1-5/8", "3-3/4 [3.72] x 1", "45 × 17 × 1.5"
const size = (s) => s.split(/\s+[×x]\s+/).map(inches);
const norm = (member) => member.replace(/×/g, "x").toLowerCase();
const notInModel = (r) => /NOT IN MODEL/.test(r.where ?? r.use ?? "");
const sum = (rows) => rows.reduce((a, r) => a + (typeof r.qty === "number" ? r.qty : 0), 0);

// ---- bodies -> items (one item per physical part the cut list would name)
function items(rows) {
  const out = [];
  const panels = new Map();
  const boxes = new Map();
  let handleBodies = 0;
  for (const r of rows) {
    const b = r.bb;
    const d = [b[1] - b[0], b[3] - b[2], b[5] - b[4]].map((x) => +x.toFixed(4)).sort((p, q) => q - p);
    const n = r.name;
    let m;
    if (r.comp === "Stainless Handle") { handleBodies++; continue; }
    if ((m = n.match(/^(2x2|2x1|1x1) /))) out.push({ kind: "steel", member: `${m[1]} tube`, len: d[0], cut: / LP$/.test(n) ? "45/45" : "90/90", section: [d[1], d[2]], name: n });
    else if (/^1x1x1\/8 Angle/.test(n)) out.push({ kind: "steel", member: "1x1x1/8 angle", len: d[0], cut: / LP$/.test(n) ? "45/45" : "90/90", section: [d[1], d[2]], name: n });
    else if (/^1\/8x1\.5 .*Strap/.test(n)) out.push({ kind: "strap", len: d[0], name: n });
    else if (/^1\/8 Slide Plate/.test(n)) out.push({ kind: "plate", dims: [d[0], d[1]], name: n });
    else if ((m = n.match(/^(11ga|16ga) /))) out.push({ kind: "sheet", gauge: m[1], dims: [d[0], d[1]], name: n });
    else if ((m = n.match(/^Walnut Plank 3\/4 - (.*) ([\d.]+)x([\d.]+)( \(\d+\))?$/))) {
      const p = panels.get(m[1]) ?? { kind: "panel", key: m[1], planks: [], len: +m[3], names: [] };
      p.planks.push(+m[2]); p.names.push(n); panels.set(m[1], p);
      assert.equal(+m[3], p.len, `${n}: planks of one panel differ in length`);
    } else if (/^Walnut /.test(n)) out.push({ kind: "solid", dims: d, name: n });
    else if ((m = n.match(/^Mirror 1\/4 - .* ([\d.]+)x([\d.]+)$/))) out.push({ kind: "glass", dims: [+m[1], +m[2]], name: n });
    else if ((m = n.match(/^Maple Drawer (Side|Front|Back|Bottom 1\/2) (.*) ([\d.]+)x([\d.]+)( \(\d+\))?$/))) {
      const k = boxes.get(m[2]) ?? { kind: "box", key: m[2], parts: [] };
      k.parts.push({ part: m[1], a: +m[3], b: +m[4], d, name: n }); boxes.set(m[2], k);
    } else if (/^Hinge /.test(n)) out.push({ kind: "hinge", len: d[0], name: n });
    else if (/\(ref\)$/.test(n)) out.push({ kind: "ref", name: n });
    else out.push({ kind: "unknown", name: n });
  }
  for (const p of panels.values()) out.push({ ...p, width: +p.planks.reduce((a, x) => a + x, 0).toFixed(4) });
  for (const k of boxes.values()) {
    const side = k.parts.filter((p) => p.part === "Side");
    const front = k.parts.filter((p) => p.part === "Front" || p.part === "Back");
    const bottom = k.parts.filter((p) => p.part === "Bottom 1/2");
    assert.equal(side.length, 2, `${k.key}: two sides`); assert.equal(front.length, 2, `${k.key}: front and back`); assert.equal(bottom.length, 1, `${k.key}: one bottom`);
    out.push({ kind: "box", key: k.key, W: +(front[0].a + 2 * side[0].d[2]).toFixed(4), L: side[0].a, H: side[0].b, F: front[0].a, D: bottom[0].b });
  }
  assert.equal(handleBodies % 3, 0, "every Stainless Handle is three bodies");
  for (let i = 0; i < handleBodies / 3; i++) out.push({ kind: "handle" });
  return out;
}

// Take qty matching items out of the pool for each row; report rows short of items.
function consume(pool, rows, match) {
  const short = [];
  for (const r of rows) {
    if (typeof r.qty !== "number") continue;
    let got = 0;
    for (let i = 0; i < pool.length && got < r.qty; ) {
      if (match(pool[i], r)) { pool.splice(i, 1); got++; } else i++;
    }
    if (got !== r.qty) short.push(`${r.qty} wanted, ${got} in the model: ${JSON.stringify(r)}`);
  }
  return short;
}

const matchSteel = (it, r) => it.kind === "steel" && it.member === norm(r.member) && near(it.len, inches(r.length)) && it.cut === r.cut;
const matchStrap = (it, r) => it.kind === "strap" && near(it.len, inches(r.length));
const match2 = (kind) => (it, r) => { const s = size(r.size); return it.kind === kind && s.length === 2 && near(it.dims[0], s[0]) && near(it.dims[1], s[1]); };
const matchSheet = (it, r) => { const s = size(r.size); const g = r.gauge ?? r.stock; return it.kind === "sheet" && it.gauge === g && near(it.dims[0], s[0]) && near(it.dims[1], s[1]); };
function planks(notes) {
  return notes.split(",")[0].replace(/"/g, "").replace(/planks/, "").split("+").flatMap((t) => {
    const m = t.trim().match(/^(\d+) @ (.+)$/);
    return m ? Array(+m[1]).fill(inches(m[2]).v) : [inches(t.trim()).v];
  }).sort((a, b) => a - b);
}
function matchWood(it, r) {
  const s = size(r.size);
  if (s.length === 3) return it.kind === "solid" && s.every((x, i) => near(it.dims[i], x));
  if (it.kind !== "panel" || !near(it.width, s[0]) || !near(it.len, s[1])) return false;
  const want = planks(r.notes), have = [...it.planks].sort((a, b) => a - b);
  return want.length === have.length && want.every((x, i) => Math.abs(x - have[i]) < 1e-3);
}
function matchBox(it, r) {
  const m = r.size.match(/^(.+) W x (.+) L x (.+) H$/);
  const f = r.parts.match(/(?:f\/b|front\/back) (\S+) ×/);
  const bot = r.parts.match(/bottom 1\/2 × (\S+) × (\S+)$/);
  return it.kind === "box" && near(it.W, inches(m[1])) && near(it.L, inches(m[2])) && near(it.H, inches(m[3]))
    && near(it.F, inches(f[1])) && near(it.F, inches(bot[1])) && near(it.D, inches(bot[2]));
}

const PIECES = {
  "coffee bar v1": {
    cutlist: "client-e-coffee-bar-v1.cutlist.json",
    geometry: "Client_E_-_Coffee_Bar_45x17_v1.json",
    bodies: 137,
    // section -> [rows, qty total], as printed on sheet 3
    printed: { steel: [16, 55], straps: [3, 13], slide_plates_and_laser: [2, 8], wood: [7, 9], drawer_boxes: [3, 3], hardware: [6, 11] },
    plates: (c) => c.slide_plates_and_laser.filter((r) => /plate/.test(r.stock)),
    laser: (c) => c.slide_plates_and_laser.filter((r) => /ga$/.test(r.stock)),
    red: ["Hutch Post"],
    wrongSection: [],
  },
  "vanity wall v2": {
    cutlist: "client-e-vanity-wall-v2.cutlist.json",
    geometry: "Client_E_-_Master_Vanity_Wall_77x36_v2.json",
    bodies: 305,
    printed: { steel: [31, 130], straps: [6, 32], slide_plates: [1, 8], laser: [11, 26], wood: [13, 19], glass: [1, 2], drawer_boxes: [4, 4], hardware: [8, 40] },
    plates: (c) => c.slide_plates,
    laser: (c) => c.laser,
    red: ["Wall Unit mirror door retainer, top + bottom (NOT IN MODEL)", "Door catches: 2 sink + 2 mirror doors (R59) - NOT IN MODEL"],
    // PDF vs model, reported to Dave: named (and listed) 2x1 and 1x1, but the
    // model's boxes are 2x2 and 2x1 in section.
    wrongSection: [
      "1x1 Side L Top Rail 8: named 1x1 tube, box section 2 x 1",
      "1x1 Side R Top Rail 8: named 1x1 tube, box section 2 x 1",
      "2x1 Side L Bottom Rail 8: named 2x1 tube, box section 2 x 2",
      "2x1 Side L Counter Rail 8: named 2x1 tube, box section 2 x 2",
      "2x1 Side R Bottom Rail 8: named 2x1 tube, box section 2 x 2",
      "2x1 Side R Counter Rail 8: named 2x1 tube, box section 2 x 2",
    ],
  },
};

for (const [label, P] of Object.entries(PIECES)) {
  const c = read(P.cutlist);
  const geo = read(P.geometry);

  test(`Client E ${label}: transcription parses, awaits Dave's sign-off, rows and totals as printed`, () => {
    assert.match(c.status, /awaiting Dave's sign-off/);
    assert.equal(c.build_qty, 1);
    for (const [sec, [rows, qty]] of Object.entries(P.printed)) {
      assert.equal(c[sec].length, rows, `${sec} rows`);
      assert.equal(sum(c[sec]), qty, `${sec} quantity total`);
      for (const r of c[sec]) assert.ok(typeof r.qty === "number" || /^(\d+ pr|-)$/.test(r.qty), `${sec}: qty "${r.qty}"`);
    }
    for (const r of c.steel) { inches(r.length); assert.match(r.cut, /^(45\/45|45\/90|90\/90)$/); }
    for (const r of c.straps) inches(r.length);
    assert.deepEqual(Object.values(c).flatMap((v) => (Array.isArray(v) ? v : [])).filter((r) => r.red).map((r) => r.where ?? r.use), P.red);
  });

  test(`Client E ${label}: the steel list keeps its own printed order (member size, 45/45 before 90/90, longest first)`, () => {
    const memberRank = { "2x2 tube": 0, "2x1 tube": 1, "1x1 tube": 2, "1x1x1/8 angle": 3 };
    const cutRank = { "45/45": 0, "45/90": 1, "90/90": 2 };
    const key = (r) => [memberRank[norm(r.member)], cutRank[r.cut], -inches(r.length).v];
    for (let i = 1; i < c.steel.length; i++) {
      const a = key(c.steel[i - 1]), b = key(c.steel[i]);
      const cmp = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
      assert.ok(cmp <= 0, `row ${i + 1} (${c.steel[i].member} ${c.steel[i].length} ${c.steel[i].cut}) is out of order`);
    }
  });

  test(`Client E ${label}: every cut-list line is explained by bodies, and every body by a line`, () => {
    assert.equal(geo.length, P.bodies);
    const pool = items(geo);
    const short = [
      ...consume(pool, c.steel, matchSteel),
      ...consume(pool, c.straps.filter((r) => !notInModel(r)), matchStrap),
      ...consume(pool, P.plates(c), match2("plate")),
      ...consume(pool, P.laser(c).filter((r) => !notInModel(r)), matchSheet),
      ...consume(pool, c.wood, matchWood),
      ...consume(pool, c.glass ?? [], match2("glass")),
      ...consume(pool, c.drawer_boxes, matchBox),
      ...consume(pool, c.hardware.filter((r) => /^Stainless handle$/.test(r.item)), (it) => it.kind === "handle"),
      ...consume(pool, c.hardware.filter((r) => /hinge/i.test(r.item)), (it) => it.kind === "hinge"),
    ];
    // Client-supplied sinks are modelled as reference bodies: "Sinks + faucets (2 each)".
    const sinks = c.hardware.find((r) => /^Sinks/.test(r.item));
    if (sinks) short.push(...consume(pool, [{ ...sinks, qty: +sinks.item.match(/\((\d+) each\)/)[1] }], (it) => it.kind === "ref"));
    assert.deepEqual(short, []);
    assert.deepEqual(pool.map((it) => `${it.kind}: ${it.name ?? it.key}`), []);
  });

  test(`Client E ${label}: hardware counts agree with the model where the model has the parts`, () => {
    const pool = items(geo);
    const hw = (re) => c.hardware.find((r) => re.test(r.item));
    const boxes = pool.filter((it) => it.kind === "box").length;
    assert.equal(hw(/soft-close slides/).qty, `${boxes} pr`);
    const legs = geo.filter((b) => /^2x2 (Leg|Post) /.test(b.name)).length;
    assert.equal(hw(/^Leg plugs$/).qty, legs);
    const gussets = geo.filter((b) => /Top Gusset/.test(b.name)).length;
    assert.equal(hw(/^GRK 1\.25" cabinet screw/).qty, 2 * gussets);
    const magnets = hw(/neodymium magnet/);
    if (magnets) assert.equal(magnets.qty, c.laser.find((r) => r.size === "magnet tab").qty);
  });

  test(`Client E ${label}: tube and angle sections in the model match their names, except the pinned PDF-vs-model faults`, () => {
    const want = { "2x2 tube": [2, 2], "2x1 tube": [2, 1], "1x1 tube": [1, 1], "1x1x1/8 angle": [1, 1] };
    const bad = items(geo).filter((it) => it.kind === "steel" && (Math.abs(it.section[0] - want[it.member][0]) > 1e-3 || Math.abs(it.section[1] - want[it.member][1]) > 1e-3))
      .map((it) => `${it.name}: named ${it.member}, box section ${it.section[0]} x ${it.section[1]}`).sort();
    assert.deepEqual(bad, P.wrongSection);
  });
}

test("Client E vanity wall v2: the sheet's 80 mm hinge is modelled as a 3 in X-04838 barrel (PDF vs model, pinned)", () => {
  const c = read("client-e-vanity-wall-v2.cutlist.json");
  const hinges = read("Client_E_-_Master_Vanity_Wall_77x36_v2.json").filter((b) => /^Hinge /.test(b.name));
  assert.equal(hinges.length, 8);
  for (const h of hinges) {
    assert.match(h.name, /^Hinge X-04838 weld-on barrel 3in - (Sink|Mirror) Door [LR] [12]$/);
    assert.ok(Math.abs(h.bb[5] - h.bb[4] - 3) < 1e-6, `${h.name} is 3 long`);
  }
  assert.equal(c.hardware[0].item, "80 mm weld-on bullet hinge (R52)");
});

test("Client E geometry copies are byte-identical to the files the README names (SHA-256)", () => {
  const readme = fs.readFileSync(path.join(DIR, "README.md"), "utf8");
  const rows = [...readme.matchAll(/^\| `(Client_E_[^`]+\.json)` \| (\d+) \| `([0-9a-f]{64})` \|$/gm)];
  assert.equal(rows.length, 2);
  for (const [, file, bodies, sha] of rows) {
    const bytes = fs.readFileSync(path.join(DIR, file));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), sha, file);
    assert.equal(JSON.parse(bytes.toString("utf8")).length, +bodies, `${file} body count`);
  }
  // The transcriptions name the same source PDFs and hashes as the README.
  for (const f of ["client-e-coffee-bar-v1.cutlist.json", "client-e-vanity-wall-v2.cutlist.json"]) {
    for (const s of read(f).sources) assert.ok(readme.includes(s.sha256), `${f}: source hash ${s.sha256} in the README`);
  }
});
