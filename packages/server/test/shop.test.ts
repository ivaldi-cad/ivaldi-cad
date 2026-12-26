// UI step 4: the app's Shop button makes a saved version's shop files, by the code "ivaldi shop" runs, into the data
// folder's shop folder, with who and why in the job record. Only a saved version (a file the data folder holds, named
// as the design list gives it) can be made: the request never names a path of its own. Only this app on this computer.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { inflateRawSync } from "node:zlib";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { buildDesign, checkDesign, SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { initKernel, replayDrawn, sheetStep, stepOfBodies } from "@gerarden-cad/brep";
import { readStep } from "../../brep/test/step-file.ts";
import { looseEnds } from "../../shop/test/dxf-read.ts";
import type { SolidsAnswer } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shop-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../src/server.ts");
const cli = await import("@gerarden-cad/cli");

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

/** As the page asks: with the fingerprint the list gives for the file, unless the test says another. */
const ask = (o: { saved?: string | undefined; print?: string | undefined; [k: string]: unknown }, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/shop`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ print: designs().find((d) => d.saved === o.saved)?.print, ...o }) });

test("Shop writes the developed blank from a saved and reopened flange design", async () => {
  const from = { schema: SCHEMA, template: "blank@1", customer: "Test", job: "Tray Control", item: "Tray", version: "v1", qty: 1, params: {}, overrides: [] };
  // Lifted (1 + t) sin 45 so the 45 degree down lip's end sits on Z 0, as R83 asks of the folded part.
  const plate = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.749392], w: 12, h: 6 };
  const up = { kind: "flange", name: "Front lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" };
  const down = { kind: "flange", name: "Back lip", plate: "Tray", edge: "top", height: 1, angle: 45, way: "down" };
  const drawn = [plate, up, down];
  const save = async (input: unknown, steps: unknown[], first: boolean) => {
    const r = await fetch(`${base}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: input, drawn: steps, first, params: {}, by: "Test", why: "Tray control" }) });
    return { status: r.status, ...await r.json() } as { status: number; saved: string; refusal?: string };
  };
  // A flange above its plate is a broken step (D6): the version is kept, and the shop refuses it.
  const bad = await save({ ...from, item: "Flange first" }, [up, plate], true);
  assert.equal(bad.status, 200, bad.refusal);
  const refused = await ask({ saved: bad.saved, by: "Test", why: "Tray control" });
  assert.equal(refused.status, 400);
  assert.match((await refused.json() as { refusal: string }).refusal, /"Front lip".*earlier active plate/);

  const saved = await save(from, drawn, true);
  assert.equal(saved.status, 200, saved.refusal);
  const reopened = (await (await fetch(`${base}/api/designs`)).json() as ReturnType<typeof designs>).find((d) => d.saved === saved.saved)!;
  assert.deepEqual(checkDesign(reopened.design).drawn, drawn);

  const run = async (file: string) => {
    const r = await ask({ saved: file, by: "Test", why: "Tray control" });
    const result = await r.json() as { dir: string; files: string[]; notes: string[]; refusal?: string };
    assert.equal(r.status, 200, result.refusal);
    const read = (f: string) => fs.readFileSync(path.join(data, result.dir, f), "utf8");
    const dxfs = result.files.filter((f) => f.endsWith(".dxf"));
    assert.equal(dxfs.length, 1);
    return { ...result, dxf: read(dxfs[0]!), name: dxfs[0]!, read };
  };
  const bent = await run(reopened.saved!);
  assert.match(bent.name, /Tray 12 x 8\.859 - 16ga - QTY 1\.dxf$/);
  assert.match(bent.dxf, /published numbers, not calibrated/);
  assert.match(bent.dxf, /\r\nUP 90\r\n/);
  assert.match(bent.dxf, /\r\nDOWN 45\r\n/);
  assert.equal((bent.dxf.match(/\r\nLINE\r\n8\r\nBEND\r\n/g) ?? []).length, 2);
  assert.deepEqual(looseEnds(bent.dxf, "0"), []);
  const csv = bent.files.find((f) => f.endsWith("ProNest_Part_List.csv"))!;
  assert.match(bent.read(csv), /,8\.859,12\.000\r\n$/);
  const zipFile = bent.files.find((f) => f.endsWith("Laser DXFs.zip"))!;
  const zip = fs.readFileSync(path.join(data, bent.dir, zipFile));
  const nameEnd = 30 + zip.readUInt16LE(26);
  const bodyStart = nameEnd + zip.readUInt16LE(28);
  assert.equal(zip.subarray(30, nameEnd).toString(), path.basename(bent.name));
  assert.equal(inflateRawSync(zip.subarray(bodyStart, bodyStart + zip.readUInt32LE(18))).toString(), bent.dxf);
  assert.ok(bent.files.some((f) => f.endsWith(".design.json")));
  assert.ok(bent.files.every((f) => !/^Drawings[/\\]/i.test(f)));
  for (const end of [".step", ".glb", ".stl"]) assert.ok(bent.files.some((f) => /^Exports[/\\]/.test(f) && f.endsWith(end)), end);
  assert.deepEqual(bent.files.filter((f) => /^Forming[/\\]/.test(f)).map((f) => path.basename(f)), [path.basename(bent.name).replace(/dxf$/, "step")]);
  assert.ok(bent.notes.includes("No drawings or pictures of Tray: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop."));

  // With both lips off the plate comes back down, its underside on Z 0.
  const suppressed = await save(reopened.design, [{ ...plate, at: [0, 0, 0.0598] }, { ...up, off: true }, { ...down, off: true }], false);
  assert.equal(suppressed.status, 200, suppressed.refusal);
  const plain = await run(suppressed.saved);
  assert.match(plain.name, /Tray 12 x 6 - 16ga - QTY 1\.dxf$/);
  assert.doesNotMatch(plain.dxf, /BEND|published numbers/);
  assert.ok(plain.files.some((f) => f.endsWith(".step")));
});

test("a saved mixed design previews the fold, and its Shop STEP has the folded plate and the modelled body by name", async () => {
  const from = { schema: SCHEMA, template: "blank@1", customer: "Synthetic", job: "Mixed export", item: "Tray and block", version: "v1", qty: 1, params: {}, overrides: [] };
  const profile = T.rectangle(T.newSketch("Block profile", "top", [12, 0, 0]), [0, 0], [2, 3]).sketch;
  profile.locks = { ...profile.locks, k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } };
  const drawn: NonNullable<Design["drawn"]> = [
    { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 },
    { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
    profile,
    { kind: "extrude", name: "Block", sketch: profile.name, distance: 1.5, way: "toward" },
  ];
  const save = await fetch(`${base}/api/save`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, drawn, first: true, params: {}, by: "Test", why: "Mixed export control" }),
  });
  const saved = await save.json() as { saved: string; refusal?: string };
  assert.equal(save.status, 200, saved.refusal);
  const reopened = designs().find((d) => d.saved === saved.saved);
  assert.ok(reopened);
  const design = checkDesign(reopened.design);
  assert.deepEqual(design.drawn, drawn);

  const response = await fetch(`${base}/api/solids`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design }),
  });
  const preview = await response.json() as SolidsAnswer & { refusal?: string };
  assert.equal(response.status, 200, preview.refusal);
  const { parts: [tray] } = buildDesign(design);
  assert.ok(tray?.shape === "sheet" && tray.sheetMetal);
  assert.deepEqual(preview.solids.map((s) => s.mesh.id).sort(), ["solid:Block", tray.id].sort());
  for (const solid of preview.solids) assert.ok(solid.mesh.indices.length > 0, solid.name);
  const foldedPreview = preview.solids.find((s) => s.mesh.id === tray.id)!;
  assert.ok(foldedPreview.box[5]! - foldedPreview.box[4]! > 1, "the preview contains the upright lip");

  await initKernel(); // the server's modeller loads the kernel on its own thread (step 2.37), so this test loads its own
  const bodies = [...replayDrawn(walk(design).drawn)].flatMap(([name, { body }]) => body ? [{ name, shape: body }] : []);
  const ordinary = readStep(await stepOfBodies(bodies).text()).products;
  assert.deepEqual(ordinary.map((p) => p.name), ["Block"]);
  assert.deepEqual(ordinary[0]!.box, [12, 14, 0, 3, 0, 1.5]);
  const { geom, flat } = tray.sheetMetal;
  const forming = readStep(await sheetStep(geom, flat, tray.name).text()).products;
  assert.deepEqual(forming.map((p) => p.name).sort(), [`${tray.name} / flat`, `${tray.name} / folded`]);

  const shop = await ask({ saved: saved.saved, by: "Test", why: "Mixed export control" });
  const result = await shop.json() as { dir: string; files: string[]; notes: string[]; refusal?: string };
  assert.equal(shop.status, 200, result.refusal);
  const dxfs = result.files.filter((f) => f.endsWith(".dxf"));
  assert.deepEqual(dxfs.map((f) => path.basename(f)), ["Tray 12 x 7.8923 - 16ga - QTY 1.dxf"]);
  const output = fs.readFileSync(path.join(data, result.dir, dxfs[0]!), "utf8");
  assert.match(output, /\r\nLINE\r\n8\r\nBEND\r\n/);
  assert.match(output, /\r\nUP 90\r\n/);
  assert.deepEqual(looseEnds(output, "0"), []);
  assert.ok(result.files.every((f) => !/^Drawings[/\\]/i.test(f)));
  const file = result.files.find((f) => /^Exports[/\\].*\.step$/.test(f))!;
  assert.deepEqual(readStep(fs.readFileSync(path.join(data, result.dir, file), "utf8")).products.map((p) => p.name).sort(), [`Drawn / ${tray.name}`, "Modelled / Block"]);
  assert.ok(result.notes.some((n) => n.includes("1 solid is not in the drawings and pictures, as a bent plate stops those, yet: Block.")), result.notes.join("\n"));
  assert.ok(result.notes.includes("No drawings or pictures of Tray and block: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop."));
});

test("Shop puts each solid in the files that can hold it, names those that cannot, and keeps a supported plate's files", async () => {
  const from = { schema: SCHEMA, template: "blank@1", customer: "Synthetic", job: "Shop Scope", item: "Plain Plate", version: "v1", qty: 1, params: {}, overrides: [] };
  const plate = { kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 };
  const profile = T.rectangle(T.newSketch("Block profile", "top", [12, 0, 0]), [0, 0], [2, 3]).sketch;
  profile.locks = { ...profile.locks, k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } };
  const centre = T.circle(T.newSketch("Hole centre", "top", [12, 0, 0]), [1, 1.5], [1.25, 1.5]).sketch;
  centre.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
  const accessory = [
    profile,
    { kind: "extrude", name: "Block", sketch: profile.name, distance: 1.5, way: "toward" },
    centre,
    { kind: "hole", name: "Through Hole", sketch: centre.name, into: "Block", depth: "through" },
  ];
  const run = async (item: string, drawn: unknown[]) => {
    const save = await fetch(`${base}/api/save`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ from: { ...from, item }, drawn, first: true, params: {}, by: "Test", why: "Shop scope" }),
    });
    const saved = await save.json() as { saved: string; refusal?: string };
    assert.equal(save.status, 200, saved.refusal);
    const source = path.join(data, saved.saved);
    const original = fs.readFileSync(source);
    const design = checkDesign(JSON.parse(original.toString()));
    const preview = await fetch(`${base}/api/solids`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design }),
    });
    const solids = await preview.json() as SolidsAnswer & { refusal?: string };
    assert.equal(preview.status, 200, solids.refusal);
    const response = await ask({ saved: saved.saved, by: "Test", why: "Shop scope" });
    const result = await response.json() as { dir: string; files: string[]; notes: string[]; refusal?: string };
    assert.equal(response.status, 200, result.refusal);
    assert.deepEqual(fs.readFileSync(source), original);
    const folder = path.join(data, result.dir);
    const written = fs.readdirSync(folder, { recursive: true, encoding: "utf8" });
    assert.deepEqual(written.filter((f) => fs.statSync(path.join(folder, f)).isFile()).sort(), [...result.files].sort());
    const artifact = (suffix: RegExp) => {
      const files = result.files.filter((f) => suffix.test(f));
      assert.equal(files.length, 1, String(suffix));
      return fs.readFileSync(path.join(folder, files[0]!));
    };
    assert.deepEqual(checkDesign(JSON.parse(artifact(/\.design\.json$/).toString())).drawn, design.drawn);
    const products = readStep(artifact(/\.step$/).toString()).products;
    assert.deepEqual(products.map((p) => p.name), ["Drawn / Plate 12 x 6", ...solids.solids.map((s) => `Modelled / ${s.name}`)]);
    const dxf = artifact(/\.dxf$/).toString();
    assert.deepEqual(looseEnds(dxf, "0"), []);
    for (const suffix of [/Shop Drawing.*\.pdf$/, /Customer Approval\.pdf$/]) {
      assert.equal(artifact(suffix).subarray(0, 5).toString(), "%PDF-");
    }
    const left = result.files.find((f) => /^Solids left out\.txt$/.test(f));
    return { left: left && fs.readFileSync(path.join(folder, left), "utf8"), solids: solids.solids, notes: result.notes, products, dxf, cutList: artifact(/ - Cut List\.csv$/), laserList: artifact(/ProNest_Part_List\.csv$/) };
  };

  const plain = await run("Plain Plate", [plate]);
  const mixed = await run("Plate and Block", [plate, ...accessory]);
  assert.deepEqual(plain.solids, []);
  assert.deepEqual(mixed.solids.map((s) => s.name), ["Block"]);
  assert.deepEqual(mixed.solids[0]!.steps.map((s) => [s.sourceName, s.status]), [["Block", "ok"], ["Through Hole", "ok"]]);
  assert.ok(Math.abs(mixed.solids[0]!.volume - (9 - Math.PI * 0.25 ** 2 * 1.5)) < 1e-6);
  assert.deepEqual(mixed.products[0], plain.products[0]);
  assert.equal(mixed.dxf, plain.dxf);
  // The plate's own rows stand as they were, and the block has one of its own (step 2.8d).
  const rows = (b: Buffer) => b.toString().split("\r\n").filter((r) => /Plate/.test(r));
  assert.deepEqual(rows(mixed.cutList), rows(plain.cutList));
  assert.match(mixed.cutList.toString(), /Block/);
  assert.doesNotMatch(plain.cutList.toString(), /Modelled|Block/);
  assert.deepEqual(mixed.laserList, plain.laserList);
  // 2.8a: the solid left out is named in the run's notes, and the folder itself says so in a plain text file.
  const said = "Plate and Block v1: 1 solid is not in the laser files yet: Block. Block: it is 1.5 in thick, and no sheet on the laser list is.";
  assert.ok(mixed.notes.includes(said), JSON.stringify(mixed.notes));
  assert.match(mixed.left!, new RegExp(said));
  assert.ok(!plain.notes.some((note) => /solid/.test(note)), JSON.stringify(plain.notes));
  assert.equal(plain.left, undefined);

  // Used up by a Combine that works, a solid is not named; two that stand apart, both against the plate, are both left out.
  const second = (at: number[]) => [{ ...profile, name: "Second profile", at }, { kind: "extrude", name: "Pad", sketch: "Second profile", distance: 1.5, way: "toward" },
    { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }];
  const joined = await run("Joined Blocks", [plate, ...accessory.slice(0, 2), ...second([13, 0, 0])]);
  assert.match(joined.left!, /1 solid is not in the saw list yet: Block\. Block: the design does not say what it is cut from/);
  const apart = await run("Blocks Apart", [plate, ...accessory.slice(0, 2), ...second([0, 6, 0]).slice(0, 2)]);
  assert.match(apart.left!, /not in the laser files yet: Block\. [^]*not in the laser files yet: Pad\. /);

  // A Combine of the two that stand apart does not build, so nothing is made (step 2.28).
  const failed = await fetch(`${base}/api/save`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: { ...from, item: "Join Apart" }, drawn: [plate, ...accessory.slice(0, 2), ...second([0, 6, 0])], first: true, params: {}, by: "Test", why: "Shop scope" }),
  });
  const kept = fs.readdirSync(path.join(data, "shop"));
  const no = await ask({ saved: (await failed.json() as { saved: string }).saved, by: "Test", why: "Shop scope" });
  assert.equal(no.status, 400);
  assert.match((await no.json() as { refusal: string }).refusal, /^Join Apart v1 is not finished: 1 step is not built\. Nothing was written\.\n {4}"Join" does not build: .*Pad does not touch the part along a face/);
  assert.deepEqual(fs.readdirSync(path.join(data, "shop")), kept);

  // A design with only a solid has every file but the laser's, and the run says so (steps 2.8d and 2.8f).
  const save = await fetch(`${base}/api/save`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: { ...from, item: "Block Alone" }, drawn: accessory, first: true, params: {}, by: "Test", why: "Shop scope" }),
  });
  const alone = await save.json() as { saved: string; refusal?: string };
  assert.equal(save.status, 200, alone.refusal);
  const response = await ask({ saved: alone.saved, by: "Test", why: "Shop scope" });
  const made = await response.json() as { dir: string; files: string[]; notes: string[]; refusal?: string };
  assert.equal(response.status, 200, made.refusal);
  const step = made.files.find((f) => /\.step$/.test(f))!;
  assert.deepEqual(readStep(fs.readFileSync(path.join(data, made.dir, step), "utf8")).products.map((p) => p.name), ["Modelled / Block"]);
  assert.ok(made.files.some((f) => /Shop Drawing.*\.pdf$/.test(f)));
  assert.ok(made.files.some((f) => /Customer Approval\.pdf$/.test(f)));
  assert.ok(!made.notes.some((n) => /^No approval set/.test(n)), JSON.stringify(made.notes));
});

test("Shop makes a saved version's shop files in the data folder, with who and why in the job record", async () => {
  const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design;
  await cli.saveVersion(coffee as never, { lower: "none" }, { by: "Claude test", why: "No shelf" }, { folder: cli.designFolder(coffee as never) });
  const saved = designs().find((d) => d.saved && /Coffee table v2/.test(d.name))!;
  const r = await ask({ saved: saved.saved, by: "Claude test", why: "Shop files for the test" });
  const o = (await r.json()) as { ok: boolean; dir: string; files: string[]; refusal?: string };
  assert.equal(r.status, 200, o.refusal);
  assert.equal(o.ok, true);
  assert.match(o.dir, /^shop\//);
  assert.ok(o.files.some((f) => /\.dxf$/.test(f)), "laser files");
  assert.ok(o.files.some((f) => /Saw Cut List\.pdf$/.test(f)), "the saw list");
  assert.ok(fs.existsSync(path.join(data, o.dir)), "written in the data folder");
  const record = (fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl"));
  assert.match(fs.readFileSync(path.join(data, record[0]!), "utf8"), /Shop files for the test/);
});

test("Shop is refused for anything but a saved version, without who and why, and from a web page elsewhere", async () => {
  const saved = designs().find((d) => d.saved)!;
  const away = await ask({ saved: saved.saved, by: "x", why: "y" }, { origin: "https://example.com" });
  assert.equal(away.status, 403);
  for (const wrong of ["../../package.json", "designs/nothing.json", path.join(data, saved.saved!), undefined]) {
    const r = await ask({ saved: wrong, by: "x", why: "y" });
    assert.equal(r.status, 400, String(wrong));
    assert.match(((await r.json()) as { refusal: string }).refusal, /Save it first/);
  }
  const nobody = await ask({ saved: saved.saved, by: "", why: "y" });
  assert.equal(nobody.status, 400);
  assert.match(((await nobody.json()) as { refusal: string }).refusal, /who/);
});

const dish = (w: number, job = "Changed") => ({ schema: SCHEMA, template: "blank@1", customer: "Synthetic", job, item: "Shelf", version: "v1", qty: 1, params: {}, overrides: [], drawn: [{ kind: "plate", name: "Shelf", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w, h: 8 }] });
const keep = (design: ReturnType<typeof dish>) => { const file = path.join(data, "designs", design.customer, design.job, "Shelf v1.json"); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(design)); return path.relative(data, file).split(path.sep).join("/"); };
const CHANGED = "This file has changed since you opened it. Open it again, then make the files.";

test("shop files are made only of the file the page has open: changed since, or with no fingerprint, it is refused and nothing is written", { timeout: 240000 }, async () => {
  const saved = keep(dish(24)), opened = designs().find((d) => d.saved === saved)!.print, was = fs.readdirSync(data, { recursive: true }).length;
  assert.match(opened ?? "", /^[0-9a-f]{64}$/);
  const none = await ask({ saved, print: undefined, by: "Test", why: "No fingerprint" });
  assert.deepEqual([none.status, await none.json()], [400, { ok: false, refusal: CHANGED, changed: true }]);
  keep(dish(33));
  const late = await ask({ saved, print: opened, by: "Test", why: "Of the first" });
  assert.deepEqual([late.status, await late.json()], [400, { ok: false, refusal: CHANGED, changed: true }]);
  fs.rmSync(path.join(data, saved));
  assert.equal(((await (await ask({ saved, print: opened, by: "Test", why: "Gone" })).json()) as { refusal: string }).refusal, CHANGED);
  keep(dish(33));
  assert.equal(fs.readdirSync(data, { recursive: true }).length, was, "no run, no job record");
  // Changed while they are being made: they are of the one that was looked at.
  const made = ask({ saved, by: "Test", why: "Of the second", ask: "second" });
  while (((await (await fetch(`${base}/api/shop-run?ask=second`)).json()) as { state: string }).state === "none") await new Promise((r) => setTimeout(r, 5));
  keep(dish(41));
  const o = (await (await made).json()) as { ok: boolean; files: string[]; refusal?: string };
  assert.ok(o.ok, o.refusal);
  assert.deepEqual(o.files.filter((f) => /\.dxf$/.test(f)).map((f) => /\d+ x \d+/.exec(f)![0]), ["33 x 8"]);
});

test("a save never writes over a saved file that was changed on the disk", async () => {
  const save = async (from: object, w: number, first = false) => { const r = await fetch(`${base}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, drawn: dish(w, "Kept").drawn, first, params: {}, by: "Test", why: "Changed" }) }); return { status: r.status, ...await r.json() } as { status: number; version?: string; refusal?: string; sameVersion?: string }; };
  const { drawn: _, ...blank } = dish(24, "Kept");
  assert.equal((await save(blank, 24, true)).version, "v1");
  const file = path.join(data, keep(dish(33, "Kept"))), was = fs.readFileSync(file, "utf8");
  assert.equal((await save(dish(24, "Kept"), 26)).version, "v2", "what the page had goes on as the next version");
  // The changed file is opened: its v1 is not the v1 of the job record. Both are kept, the answer says so, and what comes from it is the next free version (step L2b).
  const other = await save(dish(33, "Kept"), 35);
  assert.equal(other.version, "v3", other.refusal);
  assert.match(other.sameVersion ?? "", /^The job record has 2 different designs called Shelf v1: .* All are kept\. v3 comes from /);
  assert.equal(fs.readFileSync(file, "utf8"), was);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), ["Shelf v1.json", "Shelf v2.json", "Shelf v3.json"]);
});

test("a run whose answer never reached the page can be asked for again by the page's own number, and one nobody knows says so", { timeout: 240000 }, async () => {
  const of = async (id: string) => await (await fetch(`${base}/api/shop-run?ask=${id}`)).json() as { ok: boolean; up: number; state: string; answer?: { ok: boolean; dir?: string } };
  assert.equal((await of("never")).state, "none");
  assert.ok((await of("never")).up > 0);
  const gone = new AbortController(), saved = keep(dish(24, "Lost"));
  const left = fetch(`${base}/api/shop`, { method: "POST", signal: gone.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ saved, print: designs().find((d) => d.saved === saved)!.print, by: "Test", why: "Lost", ask: "lost-1" }) });
  while ((await of("lost-1")).state === "none") await new Promise((r) => setTimeout(r, 5));
  gone.abort();
  await assert.rejects(left);
  let run = await of("lost-1");
  assert.equal(run.state, "going");
  while (run.state === "going") { await new Promise((r) => setTimeout(r, 100)); run = await of("lost-1"); }
  assert.deepEqual([run.state, run.answer?.ok, run.answer?.dir], ["done", true, "shop/Synthetic Lost - Run 1"]);
});

test("one set of shop files at a time: a second asked for meanwhile is refused in plain words, and the server answers everything else while the first is made (security review finding 6)", async () => {
  // The first test saved the coffee table's v2.
  const saved = designs().find((d) => d.saved && /Coffee table/.test(d.name));
  assert.ok(saved?.saved, "a saved coffee table to make shop files for");
  // Both are sent at once; making shop files takes seconds, so whichever starts first is still being made when the
  // other arrives. The other is refused straight away, before the first is done.
  const finished = new Set<string>();
  const go = (who: string) => ask({ saved: saved.saved, by: "Claude test", why: `Two at once, ${who}` }).then((r) => { finished.add(who); return { who, r }; });
  const both = [go("first"), go("second")];
  const early = await Promise.race(both);
  assert.equal(early.r.status, 429, "the second is refused, not made after the first");
  const said = (await early.r.json()) as { ok: boolean; refusal: string };
  assert.equal(said.ok, false);
  assert.match(said.refusal, /already being made/);
  assert.match(said.refusal, /wait for them to finish, then try again/);
  // Meanwhile the server answers: the design list comes back while the other set is still being made.
  const list = await fetch(`${base}/api/designs`);
  assert.equal(list.status, 200);
  assert.equal(finished.size, 1, "the design list answered while the shop files were still being made");
  const made = (await Promise.all(both)).find((x) => x.who !== early.who);
  assert.ok(made, "the other one came back");
  assert.equal(made.r.status, 200, ((await made.r.clone().json()) as { refusal?: string }).refusal);
  // Once it is made, the next is made too: the turn is given back.
  const again = await ask({ saved: saved.saved, by: "Claude test", why: "After the two" });
  assert.equal(again.status, 200, ((await again.clone().json()) as { refusal?: string }).refusal);
});

test("Part of E37: the answer names the part whose letters do not print, and the lists have them as typed", { timeout: 240000 }, async () => {
  const from = { schema: SCHEMA, template: "blank@1", customer: "Shop Stock", job: "Names", item: "Paper", version: "v1", qty: 1, params: {}, overrides: [] };
  const drawn = [{ kind: "plate", name: "棚板の脚", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 }];
  const saved = await (await fetch(`${base}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, drawn, first: true, params: {}, by: "Test", why: "Odd names" }) })).json() as { saved: string };
  const r = await ask({ saved: saved.saved, by: "Test", why: "Odd names" });
  const run = await r.json() as { dir: string; files: string[]; notes: string[]; refusal?: string };
  assert.equal(r.status, 200, run.refusal);
  assert.deepEqual(run.notes.filter((n) => n.includes("cannot print")), ['The PDFs cannot print some letters and say so in their place; the lists and files have them as typed: part "棚板の脚".']);
  const list = run.files.find((f) => f.endsWith("ProNest_Part_List.csv"))!;
  assert.ok(fs.readFileSync(path.resolve(data, run.dir, list), "utf8").includes("棚板の脚"));
});

test("a shop name of 239 letters and a part called COM1.x are written, every file name one a disk takes, and a second run makes the same papers", { timeout: 240000 }, async () => {
  const dir = path.join(data, "long"), file = path.join(dir, "d.json"), name = "N".repeat(239);
  fs.mkdirSync(dir);
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, template: "blank@1", customer: "Shop Stock", job: "Long", item: "I", version: "v1", qty: 1, params: {}, overrides: [], drawn: [{ kind: "plate", name: "COM1.x", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 }] }));
  const run = async () => JSON.parse((await promisify(execFile)(process.execPath, [path.resolve(import.meta.dirname, "../../../tools/shop-files.ts"), file, "--drawn", "Test", "--name", name, "--out", dir, "--json"])).stdout) as { dir: string; files: string[] };
  const a = await run(), b = await run();
  assert.notEqual(a.dir, b.dir);
  for (const part of [path.basename(a.dir), ...a.files.flatMap((f) => f.split(/[\\/]/))]) assert.ok(Buffer.byteLength(part) <= 255 && !/^(com|lpt)\d *(\.|$)/i.test(part), part);
  assert.ok(fs.readFileSync(path.join(a.dir, a.files.find((f) => f.endsWith("Saw Cut List.html"))!), "utf8").includes(name), "the whole name is on the paper");
  const papers = a.files.filter((f) => f.endsWith(".pdf"));
  assert.equal(papers.length, 3);
  for (const f of papers) assert.ok(fs.readFileSync(path.join(a.dir, f)).equals(fs.readFileSync(path.join(b.dir, f))), `${f.slice(-40)} differs`);
});
