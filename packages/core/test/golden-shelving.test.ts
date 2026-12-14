// Client C's pipe shelves, bookcase and drink rail v7, the shelving golden (prep.md order 10),
// released 19 Nov with her bar. Copied unchanged on 2026-12-08 from the shop's Drive and waiting on
// Dave's sign-off (goldens/shelving/README.md). It is all 3/4 black pipe and fittings, her spec (the
// v5 job: "3/4 black pipe with floor flanges instead of square tube"), so it leaves the house
// shelving doc (post frames of 1x1 tube, 2x1 wall standards, a drink rail on 2x1 brackets) almost
// everywhere. Each departure is drafted for Dave in docs/phase5/shelving-differences.md, never fixed
// and never logged. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { goldenParts, type GoldenPart } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const G = path.join(ROOT, "goldens");
type Row = { name: string; comp: string; bb: number[] };
const ROWS: Row[] = JSON.parse(fs.readFileSync(path.join(G, "shelving/JH_Pipe_v7.json"), "utf8"));
const RULES = JSON.parse(fs.readFileSync(path.join(G, "shelving/JH_Pipe_v7.rules.json"), "utf8"));
const PARTS = goldenParts(ROWS, RULES);
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const all = (re: RegExp) => PARTS.filter((g) => re.test(g.name));
const one = (re: RegExp) => { const n = all(re); assert.equal(n.length, 1, `${re}: ${n.length}`); return r4(n[0]!.box); };
const around = (gs: GoldenPart[]) => r4([0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max : Math.min)(...gs.map((g) => g.box[i]!))));
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
const flange = /^3\/4" Floor Flange Bluefin BLFF075C - /;
const nipple = /^3\/4" x ([\d/-]+)" (?:Close )?Nipple/;

test("the frozen golden copies are the files on the shop's Drive (hashes pinned)", () => {
  const files: Record<string, string> = {
    "shelving/JH_Pipe_v7.json": "97f5489157af76aac846d6e4428b817f8005a9d451fd436ef63af428e7c4b2f7",
    "drawings/Client C - Pipe Shelves, Bookcase, Drink Rail v7 - Shop Drawing.pdf": "c56bbc8720f68ceaa85acc86ad8ea7b297cee73319bcadabea277f4659b94677",
  };
  for (const [f, h] of Object.entries(files)) assert.equal(createHash("sha256").update(fs.readFileSync(path.join(G, f))).digest("hex"), h, f);
  assert.deepEqual(fs.readdirSync(path.join(G, "shelving")).sort(), ["JH_Pipe_v7.json", "JH_Pipe_v7.rules.json", "README.md"]);
});

test("bodies by assembly: 169 in all, one body per fitting, nipple and board", () => {
  const by: Record<string, number> = {};
  for (const r of ROWS) by[r.comp] = (by[r.comp] ?? 0) + 1;
  assert.deepEqual(by, { "Bookcase - Frame": 54, "Bookcase - Shelves": 4, "Drink Rail - Top": 1, "Drink Rail - Brackets": 38,
    "Liquor Shelves - Wall Standards": 68, "Liquor Shelves - Shelves": 4 });
  assert.equal(PARTS.length, 169);
});

test("body to part: every body lands in exactly one chunk (the pipe template's, each named for its question)", () => {
  const chunks = RULES.chunks as Record<string, string[]>;
  const out: Record<string, number> = {};
  for (const g of PARTS) {
    const c = Object.entries(chunks).filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);
    assert.equal(c.length, 1, `${g.name} in ${c.length} chunks (${c.join(", ")})`);
    out[c[0]!] = (out[c[0]!] ?? 0) + 1;
  }
  assert.deepEqual(out, { "pipe: bookcase posts (question 2)": 54, "pipe: liquor shelf uprights and wall arms (question 2)": 68,
    "pipe: drink rail braces (question 2)": 15, "pipe: drink rail gallery (question 5)": 23, "wood: shelves and drink rail (question 4)": 9 });
});

test("the bodies are the drawing's order list, part for part (sheet 3, PIPE + FITTINGS and WOOD)", () => {
  const n: Record<string, number> = {};
  for (const g of PARTS) { const k = g.name.replace(/ - .*$/, "").replace(/ [LR]? ?S[1-4]$/, ""); n[k] = (n[k] ?? 0) + 1; }
  assert.deepEqual(n, {
    "3/4\" Floor Flange Bluefin BLFF075C": 75, "3/4\" 90 Elbow Bluefin BLE075C": 15, "3/4\" Tee Bluefin BLT075C": 7,
    "3/4\" x 1-3/8\" Close Nipple Bluefin BLN075C": 12, "3/4\" x 2\" Nipple Bluefin BLN075-200C": 7, "3/4\" x 3\" Nipple Bluefin BLN075-300C": 7,
    "3/4\" x 6\" Nipple Bluefin BLN075-600C": 3, "3/4\" x 9\" Nipple Bluefin BLN075-900C": 12, "3/4\" x 10\" Nipple Bluefin BLN075-1000C": 2,
    "3/4\" x 11\" Nipple Bluefin BLN075-1100C": 2, "3/4\" x 18\" Nipple Bluefin BLN075-1800C": 12,
    "3/4\" x 11-7/8\" Nipple cut + threaded (local supply)": 4, "3/4\" x 11-13/16\" Nipple, cut and threaded": 2,
    "Butcher Block Shelf 24x12x1.5": 4, "Butcher Block Shelf 52x12x1.75": 4, "Wood Drink Rail 52x7.25x1.75": 1,
  });
});

test("every nipple is a length the supplier stocks (close, 2 to 12 by 1, 14, 16, 18, 24 ...) or is named cut and threaded", () => {
  const STOCKED = ["1-3/8", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "14", "16", "18", "24", "30", "36", "48", "60", "72"];
  const nips = PARTS.filter((g) => nipple.test(g.name));
  assert.equal(nips.length, 63);
  for (const g of nips) {
    const len = g.name.match(nipple)![1]!;
    assert.ok(STOCKED.includes(len) || /cut (\+|and) threaded/.test(g.name), g.name);
  }
  // A body's length is its stated length: the nipples run along one axis, 1.05 (the 3/4 pipe OD) across the other two.
  const inches = (s: string) => s.split("-").reduce((n, p) => n + (p.includes("/") ? +p.split("/")[0]! / +p.split("/")[1]! : +p), 0);
  for (const g of nips) {
    const d = [0, 1, 2].map((a) => +(g.box[2 * a + 1]! - g.box[2 * a]!).toFixed(4)).sort((a, b) => a - b);
    assert.deepEqual([d[0], d[1]], [1.05, 1.05], g.name);
    assert.ok(Math.abs(d[2]! - inches(g.name.match(nipple)![1]!)) <= 1 / 64, `${g.name}: ${d[2]}`);
  }
  // All to the thou but the four liquor risers, modelled 11.87 for 11-7/8 (0.005 short, under 1/64; the shelves are still 16-1/2 apart).
  assert.deepEqual([...new Set(nips.filter((g) => /11-7\/8/.test(g.name)).map((g) => +(g.box[5]! - g.box[4]!).toFixed(4)))], [11.87]);
});

test("every shelf sits on a flange at each post and has a flange on top of it (no pipe through the wood), but the bookcase's front posts stop at its top shelf", () => {
  const shelves = all(/^Butcher Block Shelf /);
  assert.equal(shelves.length, 8);
  for (const s of shelves) {
    const [x0, x1, y0, y1, z0, z1] = s.box;
    const over = (g: GoldenPart) => g.box[0]! < x1! && g.box[1]! > x0! && g.box[2]! < y1! && g.box[3]! > y0!;
    const below = all(flange).filter((g) => over(g) && near(g.box[5]!, z0!)), above = all(flange).filter((g) => over(g) && near(g.box[4]!, z1!));
    const top = s.name === "Butcher Block Shelf 52x12x1.75 S4";
    assert.equal(below.length, s.name.includes("52x12") ? 4 : 2, `${s.name} below`);
    assert.equal(above.length, top ? 2 : s.name.includes("52x12") ? 4 : 2, `${s.name} above`);
    // Nothing runs through a shelf.
    assert.ok(!PARTS.some((g) => g !== s && over(g) && g.box[4]! < z1! - 1e-3 && g.box[5]! > z0! + 1e-3), s.name);
  }
  // Posts and uprights 2 in from the shelf ends (and, on the bookcase, from its front and back edges).
  assert.deepEqual(all(/^3\/4" x 18" Nipple .* - Bookcase Post/).map((g) => [(g.box[0]! + g.box[1]!) / 2, (g.box[2]! + g.box[3]!) / 2]).map(r4)
    .filter((p, i, a) => a.findIndex((q) => q[0] === p[0] && q[1] === p[1]) === i).sort(), [[111, 19.5], [111, 27.5], [159, 19.5], [159, 27.5]]);
  assert.deepEqual(["La", "Lb", "Ra", "Rb"].map((u) => r4([(one(new RegExp(`11-7/8" Nipple .* - Liquor Upright ${u}$`))[0]! + one(new RegExp(`11-7/8" Nipple .* - Liquor Upright ${u}$`))[1]!) / 2])[0]),
    [3.25, 23.25, 59.75, 79.75]);
});

test("the pieces where the drawing puts them: liquor shelves 49-1/2 and 66, bookcase shelves from 1-5/8, its back posts to a ceiling flange at 75-1/2, the drink rail top at 42", () => {
  assert.deepEqual(all(/^Butcher Block Shelf 24x12x1\.5 /).map((g) => r4(g.box)), [
    [1.25, 25.25, 18, 30, 49.5, 51], [1.25, 25.25, 18, 30, 66, 67.5], [57.75, 81.75, 18, 30, 49.5, 51], [57.75, 81.75, 18, 30, 66, 67.5]]);
  assert.deepEqual(all(/^Butcher Block Shelf 52x12x1\.75 /).map((g) => [g.box[4], g.box[5]].map((z) => +z!.toFixed(4))),
    [[1.635, 3.385], [21.645, 23.395], [41.655, 43.405], [61.665, 63.415]]);
  assert.deepEqual(around(all(/^Butcher Block Shelf 52x12x1\.75 /)).slice(0, 4), [109, 161, 17.5, 29.5]);
  // Bookcase feet: a flange on the floor at each post; back posts end in a flange against the ceiling beam at 75.4875.
  assert.equal(all(flange).filter((g) => / - Bookcase Post/.test(g.name) && g.box[4] === 0).length, 4);
  assert.deepEqual(all(flange).filter((g) => / - Bookcase Post/.test(g.name) && near(g.box[5]!, 75.4875)).map((g) => g.name),
    ["3/4\" Floor Flange Bluefin BLFF075C - Bookcase Post 3 (back)", "3/4\" Floor Flange Bluefin BLFF075C - Bookcase Post 4 (back)"]);
  assert.deepEqual(one(/^Wood Drink Rail /), [180, 232, 22.75, 30, 40.25, 42]);
  // The walls: the liquor arms end in wall flanges at Y 30, the drink rail's at Y 30.25.
  assert.deepEqual([...new Set(all(flange).filter((g) => / - Liquor Upright/.test(g.name) && g.box[3]! - g.box[2]! < 1).map((g) => g.box[3]))], [30]);
  assert.deepEqual([...new Set(all(flange).filter((g) => / - Drink Rail Brace/.test(g.name) && g.box[3]! - g.box[2]! < 1).map((g) => g.box[3]))], [30.25]);
});

test("not decided: Client C's pipe in place of the house shelving (question 2): no tube, no post frame (R42a), no 2x1 standards; brackets 21 apart, not on 16 in centres", () => {
  assert.equal(PARTS.filter((g) => /\b(2x2|2x1|1x1)\b|Tube|Angle|Plate/.test(g.name)).length, 0);
  const braces = all(/^3\/4" x 6" Nipple .* - Drink Rail Brace /).map((g) => (g.box[0]! + g.box[1]!) / 2);
  assert.deepEqual(braces, [185, 206, 227]);
});

test("not decided: the drink rail's gallery on the back and both sides (question 5); the house drink rail has no back rail", () => {
  const gallery = all(/ - Gallery Rail$/);
  assert.equal(gallery.length, 23);
  assert.deepEqual(around(gallery), [180.3225, 231.6775, 22.8175, 29.6875, 42, 45.6075]);
});

test("not decided: shelf and rail thickness and wood (question 4): bookcase shelves and the drink rail 1-3/4 butcher block, liquor shelves 1-1/2", () => {
  assert.deepEqual(all(/^Butcher Block Shelf 52x12/).map((g) => +(g.box[5]! - g.box[4]!).toFixed(4)), [1.75, 1.75, 1.75, 1.75]);
  assert.deepEqual(all(/^Butcher Block Shelf 24x12/).map((g) => +(g.box[5]! - g.box[4]!).toFixed(4)), [1.5, 1.5, 1.5, 1.5]);
  assert.equal(+(one(/^Wood Drink Rail /)[5]! - one(/^Wood Drink Rail /)[4]!).toFixed(4), 1.75);
});
