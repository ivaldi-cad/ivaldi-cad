// Step 2.8: exactly what Dave did on 24 Dec 2026, from nothing to the shop files, on the screen that opens today. Every weight and
// size here is worked by hand below, never read from the program. What single tests already prove (materials, saves, a refused
// step, a late answer) is in app.solid-parts, app.solids-left-out, errors.e48 and next.undo.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { readStep } from "../../brep/test/step-file.ts";
import { arcsOf, looseEnds } from "../../shop/test/dxf-read.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-whole-way-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

// By hand. Steel is 0.2836 lb a cubic inch and 11 ga is 0.1196 in thick.
const STEEL = 0.2836, GA11 = 0.1196;
const CORNER = (1 - Math.PI / 4) * 0.25 ** 2; // what one 1/4 in round takes off a square corner: 0.0134 sq in
const BLOCK_LB = 6 * 4 * 1 * STEEL; // 24 cu in: 6.8064 lb
const PLATE_LB = (4 * 4 - 4 * CORNER) * GA11 * STEEL; // a new plate has 1/4 in round corners. 15.9463 sq in, 1.9072 cu in: 0.5409 lb
const lb = (x: number) => `${x.toFixed(2)} lb`;
test("the hand sums are the plan's: 6.81 and 0.54 make 7.35 lb", () => assert.deepEqual([BLOCK_LB, PLATE_LB, BLOCK_LB + PLATE_LB].map(lb), ["6.81 lb", "0.54 lb", "7.35 lb"]));

async function open(): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  return p;
}
interface Glb { nodes: { name: string; mesh?: number }[]; meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[]; accessors: { count: number; min?: number[]; max?: number[] }[] }
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, by hand ${b}`);
const meta = (p: Page, starts: string) => p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), starts);
const badge = (p: Page, text: string) => p.locator(".badge", { hasText: new RegExp(`^${text}$`) }).waitFor();
const tab = (p: Page, name: RegExp) => p.getByRole("tab", { name }).click();
const card = (p: Page, sketch: string) => p.locator(".sketch-card").filter({ has: p.getByText(sketch, { exact: true }) });
async function lock(p: Page, sketch: string, kind: string, on: string, value = "") {
  await card(p, sketch).getByLabel("Lock kind").selectOption(kind);
  await card(p, sketch).getByLabel("Lock on").fill(on);
  await card(p, sketch).getByLabel("Lock value").fill(value);
  await card(p, sketch).getByRole("button", { name: "Add lock" }).click();
}
const unlock = (p: Page, sketch: string, words: string) => card(p, sketch).getByRole("listitem").filter({ hasText: words }).getByRole("button", { name: /Remove lock/ }).click();
/** Drags a sketch that has its sizes and no fixed point by its first corner, `by` inches across. Its bottom edge is `wide` inches long, which gives the scale. */
async function drag(p: Page, sketch: string, wide: number, by: number) {
  await tab(p, /^Sketch/);
  await card(p, sketch).getByRole("status").filter({ hasText: "can still move" }).waitFor(); // the solver has answered for the lock taken off
  const point = (id: string) => card(p, sketch).locator(`[data-point="${id}"]`);
  const middle = async (id: string) => { const b = (await point(id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  await point("p1").scrollIntoViewIfNeeded();
  const was = Number(await point("p1").getAttribute("data-x")), [x, y] = await middle("p1"), [end] = await middle("p2");
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + (by * (end - x)) / wide, y); // one move: the drawing is fitted again under the pointer after each (step 2.8j)
  await p.waitForFunction(([name, x]) => Math.abs(Number(document.querySelector(`[data-source-sketch="${name}"] [data-point="p1"]`)?.getAttribute("data-x")) - x) <= 0.01, [sketch, was + by] as const);
  await p.mouse.up();
}
/** The Checks tab's one failing row, as the page shows it. */
async function failing(p: Page) {
  await badge(p, "1 check failing");
  await tab(p, /^Checks/);
  return p.locator("aside .checks tr.fail").innerText();
}
async function save(p: Page, version: string) {
  await tab(p, /^Sketch/);
  await p.getByLabel("Your name").fill("QA");
  await p.getByLabel("Why").fill("The whole way");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".saved", { hasText: `Saved ${version}` }).waitFor();
}

test("a 4 x 4 plate and a 6 x 4 sketch pushed out 1 in, from nothing to the shop files: 2 parts and 7.35 lb everywhere, and a block moved into the plate, or clear of it, is caught", { timeout: 300000 }, async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Solids"], ["Item", "Whole Way"]] as const) await form.getByLabel(k).fill(v);
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  for (const k of ["Width", "Height"]) { const i = p.getByLabel(k, { exact: true }); await i.fill("4"); await i.press("Enter"); }
  assert.equal(await p.getByLabel("Material").inputValue(), "sheet 11ga");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await meta(p, `1 parts, ${PLATE_LB.toFixed(1)} lb`); // a design with no solid reads to a tenth
  await p.getByRole("region", { name: "Sketches" }).getByRole("button", { name: "New sketch" }).click();
  await lock(p, "Sketch 1", "fixed", "p1"); // the shop takes only a sketch with every size given
  await lock(p, "Sketch 1", "size", "l1", "6");
  await lock(p, "Sketch 1", "size", "l2", "4");
  await card(p, "Sketch 1").getByText("Fully sized").waitFor();
  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1"); // a new part, the one choice while there is no solid
  await p.locator("[data-modelled]").filter({ hasText: `Extrude 1: 24.00 cu in, ${lb(BLOCK_LB)} steel` }).waitFor();
  await p.locator("[data-solid-ok]").click();

  // The page: the count and weight, the tree, each part's weight, the cut list and the checks.
  await meta(p, `2 parts, ${lb(BLOCK_LB + PLATE_LB)}, built`);
  await badge(p, "every check passes");
  const tree = p.getByRole("tree", { name: "Parts tree" });
  assert.deepEqual(await tree.locator(".assembly .count").allTextContents(), ["1", "1"]);
  for (const group of ["Drawn", "Modelled"]) await tree.getByRole("button", { name: `Open ${group}` }).click();
  for (const part of [/^Plate 1/, /^Extrude 1/]) await tree.getByRole("button", { name: part }).waitFor();
  await tab(p, /^Parts/);
  await p.locator("aside").getByRole("button", { name: /^Plate 1/ }).click();
  await p.locator("aside").getByRole("row", { name: `Weight ${lb(PLATE_LB)}` }).waitFor();
  await tab(p, /^Parts/);
  await p.locator("aside").getByRole("button", { name: "Extrude 1" }).click();
  await p.locator("aside").getByRole("row", { name: `Weight ${lb(BLOCK_LB)}` }).waitFor();
  await tab(p, /^Cut list/);
  await p.getByRole("row", { name: "1 11 ga 4 x 4 0 Plate 1" }).waitFor();
  await p.getByRole("row", { name: `Extrude 1 6 x 1 x 4 steel ${lb(BLOCK_LB)} machined from a block` }).waitFor();
  await p.getByText(`Weight: ${lb(BLOCK_LB + PLATE_LB)}.`).waitFor();

  // The block stands from X 0 to 6 and the plate from 6 to 10, side against side. One inch over, 1 x 4 of the plate less two of its
  // round corners is in the block; the plate is only 11 ga thick, so that is 0.4752 cu in.
  await tab(p, /^Sketch/);
  await unlock(p, "Sketch 1", "p1 is fixed");
  await drag(p, "Sketch 1", 6, 1);
  const shared = (await failing(p)).match(/No two parts overlap[\s\S]*Extrude 1 x Plate 1 4 x 4 \(they share ([\d.]+) in3\)/);
  near(Number(shared?.[1]), (1 * 4 - 2 * CORNER) * GA11, 0.0001, "what the block and the plate share");
  // Two inches back: an inch of air between them, and nothing else holds the block.
  await drag(p, "Sketch 1", 6, -2);
  assert.match(await failing(p), /Nothing floats[\s\S]*2 connected groups[\s\S]*Extrude 1/);
  await drag(p, "Sketch 1", 6, 1);
  await badge(p, "every check passes");
  await lock(p, "Sketch 1", "fixed", "p1");
  await card(p, "Sketch 1").getByText("Fully sized").waitFor();
  await meta(p, `2 parts, ${lb(BLOCK_LB + PLATE_LB)}, built`);

  // The shop files, read back from the folder the page names.
  await save(p, "v1");
  await p.getByRole("button", { name: "Make shop files" }).click();
  const panel = p.getByRole("region", { name: "Shop files" });
  await panel.getByLabel("Your name").fill("QA");
  await panel.getByLabel("Why").fill("The whole way");
  await panel.getByRole("button", { name: "Make them" }).click();
  const made = panel.getByRole("region", { name: "Shop results" });
  await made.getByText("Extrude 1: it is 1 in thick, and no sheet on the laser list is.").waitFor({ timeout: 150000 });
  const dir = path.join(data, (await made.locator("b").first().textContent())!), files = (await made.locator("pre").textContent())!.split("\n");
  const at = (end: RegExp) => { const f = files.filter((n) => end.test(n)); assert.equal(f.length, 1, `one ${end} in ${files.join(", ")}`); return path.join(dir, f[0]!); };
  const read = (end: RegExp) => fs.readFileSync(at(end), "utf8");

  const list = read(/v1 - Cut List\.csv$/);
  for (const line of ["Laser,1,11 ga,4 x 4,0 holes,Plate 1", `Modelled,1,"Extrude 1, steel",6 x 1 x 4,machined from a block,${lb(BLOCK_LB)}`, `Weight,${lb(BLOCK_LB + PLATE_LB)}`]) assert.ok(list.split(/\r?\n/).includes(line), `${line} in\n${list}`);
  const products = readStep(read(/\.step$/)).products.sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(products.map((s) => [s.name, s.unit.name]), [["Drawn / Plate 1 4 x 4", "INCH"], ["Modelled / Extrude 1", "INCH"]]);
  for (const [k, want] of [[6, 10, 0, GA11, 0, 4], [0, 6, 0, 1, 0, 4]].entries()) want.forEach((x, i) => near(products[k]!.box[i]!, x, 1e-6, `${products[k]!.name}, box ${i}`));
  const bytes = fs.readFileSync(at(/\.glb$/)), glb = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))) as Glb;
  const sizes = glb.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const { attributes, indices } = glb.meshes[n.mesh!]!.primitives[0]!, box = glb.accessors[attributes.POSITION]!;
    assert.ok(glb.accessors[indices]!.count >= 36, `${n.name} has the 12 triangles of a box, or more`);
    return [n.name, ...box.max!.map((x, i) => ((x - box.min![i]!) / 0.0254).toFixed(4))]; // metres, Y up
  });
  assert.deepEqual(sizes.sort(), [["Drawn / Plate 1 4 x 4", "4.0000", "4.0000", "0.1196"], ["Modelled / Extrude 1", "6.0000", "4.0000", "1.0000"]]);
  const stl = fs.readFileSync(at(/\.stl$/)), from = [1e9, 1e9, 1e9], to = [-1e9, -1e9, -1e9];
  for (let t = 0; t < stl.readUInt32LE(80); t++) for (let n = 0; n < 9; n++) { const x = stl.readFloatLE(84 + 50 * t + 12 + 4 * n) / 25.4; from[n % 3] = Math.min(from[n % 3]!, x); to[n % 3] = Math.max(to[n % 3]!, x); }
  [0, 0, 0, 10, 1, 4].forEach((x, i) => near([...from, ...to][i]!, x, 1e-4, "where the STL starts and ends"));
  // The laser cuts the plate and nothing else: a closed 4 x 4 outline with its four 1/4 in round corners.
  const dxf = read(/^Laser\/Plate 1 4 x 4 - 11ga - QTY 1\.dxf$/);
  const edges = [...dxf.matchAll(/\bLINE\r?\n\s*8\r?\n.*\r?\n\s*10\r?\n(.+)\r?\n\s*20\r?\n(.+)\r?\n\s*30\r?\n.+\r?\n\s*11\r?\n(.+)\r?\n\s*21\r?\n(.+)/g)].map((m) => m.slice(1).map(Number));
  assert.equal(edges.length, 4, "the outline's straight sides");
  for (const k of [0, 1]) near(Math.max(...edges.flatMap((e) => [e[k]!, e[k + 2]!])) - Math.min(...edges.flatMap((e) => [e[k]!, e[k + 2]!])), 4, 1e-6, `the outline ${k ? "up" : "across"}`);
  assert.deepEqual(arcsOf(dxf).map((x) => x.r), [0.25, 0.25, 0.25, 0.25]);
  assert.deepEqual(looseEnds(dxf), [], "the outline is closed");
  // Who gets what: the laser cuts the plate, the saw cuts the block from a 1 x 4, and Kyle and Tone order the steel for both, each once.
  const rows = (csv: RegExp) => read(csv).trim().split(/\r?\n/);
  const [head, ...nest] = rows(/^Laser\/ProNest_Part_List\.csv$/).map((line) => line.split(","));
  const cell = (column: string) => nest.map((row) => row[head!.indexOf(column)]);
  assert.deepEqual(["Part Name", "File", "Quantity", "Thickness (in)", "Width (in)", "Length (in)"].map(cell), [["Plate 1"], ["Plate 1 4 x 4 - 11ga - QTY 1.dxf"], ["1"], ["0.1196"], ["4.000"], ["4.000"]]);
  const saw = rows(/Saw Cut List\.csv$/);
  assert.deepEqual(saw.slice(1, saw.indexOf("")), ['"Steel, 1 x 4",1,6,6,90/90,Extrude 1,Whole Way 1']);
  assert.ok(saw.includes("Total pieces,1"));
  assert.deepEqual(rows(/Steel list \(Kyle and Tone\)\.csv$/).slice(1).sort(), ["1,11 ga laser,4 x 4,Whole Way", "1,steel for Extrude 1,6 x 1 x 4 finished,Whole Way"]);
  assert.equal(rows(/Buy list \(Brandon\)\.csv$/).length, 1, "only the headings: no wood and nothing bought");
  assert.equal(files.filter((f) => f.endsWith(".dxf")).length, 1);
  const pdf = spawnSync("python3", [path.join(import.meta.dirname, "../../../tools/pdf_runs.py"), at(/Shop Drawing \(QTY 1\)\.pdf$/)], { encoding: "utf8" });
  assert.equal(pdf.status, 0, pdf.stderr);
  const words = (JSON.parse(pdf.stdout) as { runs: { text: string }[] }[]).map((s) => s.runs.map((r) => r.text).join(" "));
  for (const sheet of words) assert.ok(sheet.includes(lb(BLOCK_LB + PLATE_LB)), `the whole weight on every sheet: ${sheet}`);
  assert.ok(words.some((sheet) => sheet.includes(`Extrude 1 6 x 1 x 4 steel ${lb(BLOCK_LB)} machined from a block`)), "the block in the drawing set's list");
  assert.ok(words.some((sheet) => sheet.includes("LASER, PER PIECE Qty Material Size Use 1 11 ga 4 \u00d7 4 Plate 1")), "the plate in the drawing set's list");
  assert.ok(words.some((sheet) => /1:1 .*4 4 R 1\/4 TYP Plate 1 4 x 4 NOTES Plate 1 4 x 4: 11ga, raw\. QTY 1 PER PIECE/.test(sheet)), "the plate's own sheet");
  assert.ok(words.some((sheet) => sheet.includes("FRONT RIGHT TOP") && sheet.includes(`Extrude 1: steel, 6 W x 1 D x 4 H overall, ${lb(BLOCK_LB)}`)), "the block's own sheet");
  await p.close();
});

const rect = (name: string, w: number, h: number) => {
  const s = T.rectangle(T.newSketch(name, "top", [0, 0, 0]), [0, 0], [w, h]).sketch;
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
const drill = { ...T.circle(T.newSketch("C1", "top", [0, 0, 0]), [1, 1], [1.25, 1]).sketch, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
const block = [rect("S1", 6, 4), { kind: "extrude", name: "Block", sketch: "S1", distance: 1, way: "toward" }];
const cap = { kind: "plate", name: "Cap", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 2, h: 2, toward: true }; // on the block's top face
const cut = [{ kind: "fillet", name: "Rounds", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }, drill, { kind: "hole", name: "Hole", sketch: "C1", into: "Block", depth: "through" }];
const upload = (p: Page, item: string, drawn: unknown[]) => p.locator("input[type=file]").setInputFiles({ name: `${item}.json`, mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });

/** The Cap's own place, from its step's boxes: its corner at 0, 0 and at Z 1, the block's top face, its thickness up from there. */
async function onTop(p: Page) {
  await p.locator('.timeline [data-step="Cap"]').click();
  for (const [axis, at] of [["X", "0"], ["Y", "0"], ["Z", "1"]] as const) assert.equal(await p.getByLabel(`Corner ${axis}`).inputValue(), at, `the plate's ${axis}`);
  assert.ok(await p.getByLabel("Thickness toward you").isChecked());
  await p.locator("aside").getByRole("button", { name: "Cancel", exact: true }).click();
}
async function reopen(p: Page, saved: string) {
  await p.reload();
  await p.waitForSelector(".badge");
  await p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: ${saved} (saved)` });
}
/** Moves the block's sketch, `wide` inches long, and fixes it there, as a save asks. */
async function move(p: Page, wide: number, by: number) {
  await tab(p, /^Sketch/);
  await unlock(p, "S1", "p1 is fixed");
  await drag(p, "S1", wide, by);
  await lock(p, "S1", "fixed", "p1");
}

test("E21: the first sketch of a block made longer on the screen leaves its rounds, its hole and the plate on top right, saved and reopened too; moved from under them, the hole that lost its block and the plate that lost its face are named, saved and reopened too", { timeout: 180000 }, async () => {
  const p = await open();
  // The block less four upright 1/4 in rounds and a 1/2 in hole, and the 2 x 2 plate.
  const solid = (w: number) => w * 4 - 4 * CORNER - Math.PI * 0.25 ** 2, all = (w: number) => lb((solid(w) + 2 * 2 * GA11) * STEEL);
  /** Makes one edit, waits for the modeller's answer to the sketch it leaves, `w` wide, and reads that shape and the page. */
  const right = async (w: number, edit: () => Promise<unknown>) => {
    const [answer] = await Promise.all([p.waitForResponse((r) => {
      if (!r.url().endsWith("/api/solids") || !r.ok()) return false;
      const { p1, p2 } = r.request().postDataJSON().design.drawn[0].points;
      return p2[0] - p1[0] === w;
    }), edit()]);
    await meta(p, `2 parts, ${all(w)}, built`);
    await badge(p, "every check passes"); // the plate still lies on the block: nothing floats and nothing overlaps
    await p.locator("[data-modelled]").filter({ hasText: `Block: ${solid(w).toFixed(2)} cu in` }).waitFor();
    for (const s of ["Block", "Rounds", "Hole"]) await p.locator(`.timeline [data-step="${s}"][data-state="built"]`).waitFor();
    await onTop(p);
    const at = (await answer.json()).solids[0].mesh.positions as number[], points = Array.from({ length: at.length / 3 }, (_, i) => [at[3 * i]!, at[3 * i + 1]!] as const);
    const inside = points.filter(([x, y]) => x > 0.3 && x < w - 0.3 && y > 0.3 && y < 3.7);
    assert.ok(inside.length > 8);
    for (const [x, y] of inside) near(Math.hypot(x - 1, y - 1), 0.25, 1e-4, "the hole's wall, from 1 in off two edges");
    // A 1/4 in round comes no nearer the square corner than 0.25 x (root 2 - 1).
    for (const [x, y] of [[0, 0], [w, 0], [0, 4], [w, 4]] as const) near(Math.min(...points.map((q) => Math.hypot(q[0] - x, q[1] - y))), 0.25 * (Math.SQRT2 - 1), 0.02, `the round at ${x}, ${y}`);
  };
  await right(6, () => upload(p, "Early Edit", [...block, ...cut, cap]));
  await right(8, async () => {
    await tab(p, /^Sketch/);
    await unlock(p, "S1", "l1 is 6");
    await lock(p, "S1", "size", "l1", "8");
  });
  await save(p, "v2");
  await right(8, () => reopen(p, "Early Edit v2"));

  // Moved 2 in, the block starts at X 2 and the hole is at 1.
  const lost = async () => {
    await p.locator('.timeline [data-step="Hole"][data-state="broken"]').waitFor();
    assert.match((await p.locator('.timeline [data-step="Hole"]').getAttribute("title"))!, /circle o1 does not cut the target part/);
    await p.locator("[data-modelled]").filter({ hasText: "not weighed: Hole does not build" }).waitFor();
    await p.locator(".badge", { hasText: "1 solid not checked yet" }).waitFor();
    await onTop(p);
  };
  await move(p, 8, 2);
  await lost();
  await save(p, "v3");
  await reopen(p, "Early Edit v3");
  await lost();
  await p.close();

  // With nothing refused, the checks look at the plate too. It reaches X 2, and the block moved 3 in starts at 3.
  const q = await open(), floats = async () => { assert.match(await failing(q), /Nothing floats[\s\S]*2 connected groups[\s\S]*Cap/); await onTop(q); };
  await upload(q, "Early Move", [...block, cap]);
  await badge(q, "every check passes");
  await move(q, 6, 3);
  await floats();
  await save(q, "v2");
  await reopen(q, "Early Move v2");
  await floats();
  await q.close();
});
