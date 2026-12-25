// Read the shared state at each stop, including the full precision lists. Only this test build exposes it.
// Use the same setters as the panels for tools still on the old screen. The worker and modeller are real.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import type { Page } from "playwright";
import type { Ctx } from "../src/state.tsx";
import { block, done, drag, errors, frames, open, openDesign, openFile, person, plate, size, use } from "./next.page.ts";

declare global { interface Window { app: Ctx } }
const dir = path.resolve(import.meta.dirname, "../src");
const bundle = await build({ stdin: { contents: fs.readFileSync(path.join(dir, "main.tsx"), "utf8").replace("const c = useApp()", "const c = window.app = useApp()"),
  loader: "tsx", resolveDir: dir }, bundle: true, write: false, outfile: "app.js", external: ["*.ttf"], format: "esm", jsx: "automatic", jsxImportSource: "preact" });
after(() => assert.deepEqual(errors, []));
async function page(item: string, drawn: object[]) {
  const who = await person();
  await who.route("**/app.js", (r) => r.fulfill({ contentType: "text/javascript", body: bundle.outputFiles.find((f) => f.path.endsWith(".js"))!.text }));
  const p = await open(who);
  await openFile(p, item, drawn);
  return p;
}
const boxes = () => {
  const [outline, solid] = block("B", 2, 3, 1.5);
  return [...block("A", 2, 3, 1.5), { ...outline, at: [1, 0, 0] }, solid!];
};
const join = { kind: "combine", name: "Join", into: "A", tool: "B", op: "join" };
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
async function stop(p: Page) {
  await p.waitForFunction(() => window.app.currentSteps && window.app.modelled.committed);
  return p.evaluate(() => {
    const c = window.app;
    if (c.modelled.error || c.refused || c.buildError) throw Error(c.modelled.error || c.refused || c.buildError);
    return { design: JSON.stringify(c.shownDesign), volume: c.modelled.committed!.parts.map((x) => [x.name, x.volume]),
      lists: JSON.stringify([c.model!.parts, c.cut, c.currentSteps]), changes: c.changes };
  });
}
const key = async (p: Page, k = "Control+z") => {
  await p.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await p.keyboard.press(k);
};

test("E24: twelve changes including a member (paste is not built yet), undone and redone one at a time, same design, volumes and lists at every stop", async (t) => {
  const [outline, bar] = block("Bar", 4, 3, 1);
  const p = await page("Twelve", [...boxes(), { ...outline, at: [10, 0, 0] }, bar!, ...block("Drill", 4, 3, 1).map((d) => d.kind === "sketch" ? { ...d, at: [20, 0, 0] } : d)]);
  t.after(() => p.context().close());
  const snapshots = [await stop(p)];
  const add = (d: object) => p.evaluate((d) => window.app.commit(null, [d as never]), d);
  const solid = (d: object) => p.evaluate((d) => window.app.acceptSolid([...window.app.drawn, d as never]), d);
  const actions = [
    () => add({ kind: "sketch", name: "Spot", plane: "top", at: [20, 0, 0], toward: true, points: { p1: [2, 1] },
      items: { o1: { circle: "p1", d: 0.5 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } }),
    () => p.evaluate(() => window.app.setSizesDraft([{ name: "span", value: 12 }])),
    () => add({ ...plate("Tray", [32, 0, 1]), w: "span" }),
    () => solid({ kind: "hole", name: "Hole", sketch: "Spot", into: "Drill", depth: "through" }),
    () => solid(join),
    () => solid({ kind: "fillet", name: "Round", into: "Bar", edges: { straightAxis: "Z" }, r: 0.25 }),
    () => add({ kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1.5, angle: 90, way: "up" }),
    () => add({ kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 20, 10], to: [24, 20, 10] }),
    () => p.evaluate(() => window.app.changeStep(window.app.drawn.at(-1)!, "earlier")),
    () => p.evaluate(() => window.app.changeStep(window.app.drawn.at(-2)!, "off")),
    () => p.evaluate(() => window.app.takeOut(window.app.drawn.find((d) => d.name === "Join")!)),
    async () => {
      await use(p, "oldscreen");
      await p.getByRole("tab", { name: /^Parameters/ }).click();
      const name = p.getByLabel("Name of span");
      await name.fill("widthOfTray");
      await name.blur();
      await p.getByRole("button", { name: "Try the new screen" }).click();
    },
  ];
  for (const action of actions) {
    await action();
    const now = await stop(p);
    assert.notEqual(now.design, snapshots.at(-1)!.design);
    snapshots.push(now);
  }
  assert.match(snapshots[12]!.design, /"w":"widthOfTray"/);
  assert.ok(snapshots[4]!.volume.some(([n, v]) => n === "Drill" && Number(v) < 12 && Number(v) > 11));
  assert.ok(snapshots[6]!.volume.some(([n, v]) => n === "Bar" && Number(v) < 12 && Number(v) > 11));
  assert.ok(snapshots[7]!.volume.some(([n, v]) => n === "Tray" && Number(v) > 0));
  for (let i = 11; i >= 0; i--) {
    await key(p);
    assert.deepEqual(await stop(p), snapshots[i], "undo to " + i);
  }
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
  for (let i = 1; i <= 12; i++) {
    await key(p, i % 2 ? "Control+Shift+z" : "Control+y");
    assert.deepEqual(await stop(p), snapshots[i], "redo to " + i);
  }
  assert.ok(await p.locator('[data-tool="redo"]').isDisabled());
});

test("E53: deleting a join leaves two 9 cu in solids, undo restores 13.5 and redo separates both again", async (t) => {
  const p = await page("Joined", [...boxes(), join]);
  t.after(() => p.context().close());
  const joined = await stop(p);
  assert.deepEqual(joined.volume, [["A", 13.5]]);
  await step(p, "Join").click();
  await p.keyboard.press("Delete");
  const apart = await stop(p);
  assert.deepEqual(apart.volume, [["A", 9], ["B", 9]]);
  await use(p, "undo");
  assert.deepEqual(await stop(p), joined);
  assert.match((await p.locator(".nx .word").textContent())!, /Undid.*Join/);
  await use(p, "redo");
  assert.deepEqual(await stop(p), apart);
});

test("E48: the modeller's answer arrives five seconds late after changing a size and undoing it", async (t) => {
  const p = await page("Late", block("Block", 2, 3, 1.5));
  t.after(() => p.context().close());
  const was = await stop(p);
  await p.evaluate(() => {
    const send = window.fetch.bind(window);
    window.fetch = (url, o) => send(url, url === "/api/solids" ? { ...o, signal: undefined } : o);
  });
  let ready = () => {};
  const held = new Promise<void>((resolve) => { ready = resolve; });
  const late = p.waitForEvent("requestfinished", (r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn[1].distance === 4);
  await p.route("**/api/solids", async (r) => {
    if (r.request().postDataJSON().design.drawn[1].distance !== 4) return r.continue();
    const response = await r.fetch();
    assert.equal((await response.json()).solids[0].volume, 24);
    ready();
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await r.fulfill({ response });
  });
  await p.evaluate(() => window.app.setDrawnDraft([window.app.drawn[0]!, { ...window.app.drawn[1], distance: 4 } as never]));
  await Promise.race([held, late.then(() => assert.fail("answer already delivered"))]);
  await key(p);
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("ivaldi.rescue.") && JSON.parse(localStorage[k]).bytes === null));
  assert.deepEqual(await stop(p), was);
  const beforeAnswer = await p.evaluate(() => JSON.stringify(localStorage));
  await late;
  await frames(p);
  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), beforeAnswer);
  assert.deepEqual(await stop(p), was);
  assert.equal(await p.locator('[role="alert"]').count(), 0);
});

test("A drag is one change. Picking and looking around leave redo alone. A new edit replaces it.", async (t) => {
  const p = await page("Pull", block("Block", 6, 4, 1));
  t.after(() => p.context().close());
  const start = await stop(p);
  await use(p, "files");
  await step(p, "Block").dblclick();
  const hold = (await p.locator(".over.pull .hold").boundingBox())!;
  await drag(p, { x: hold.x + hold.width / 2, y: hold.y + hold.height / 2 }, 0, -40);
  await key(p);
  await p.locator(".nx .word", { hasText: /Finish or cancel/ }).waitFor();
  await p.getByRole("button", { name: "Keep it" }).click();
  await done(p, 2);
  const pulled = await stop(p);
  assert.notEqual(pulled.design, start.design);
  await use(p, "undo");
  assert.deepEqual(await stop(p), start);
  await step(p, "Block").click();
  await p.keyboard.press("Home");
  await use(p, "cutlist");
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
  await use(p, "redo");
  assert.deepEqual(await stop(p), pulled);
  await key(p);
  await stop(p);
  assert.ok(await p.evaluate(() => window.app.setMaterial("Block", "aluminum")));
  assert.ok(await p.locator('[data-tool="redo"]').isDisabled());
  await key(p);
  assert.deepEqual(await stop(p), start);
});

test("Typing a hole size, keeping it and cancelling the next one leave exactly one change", async (t) => {
  const p = await page("Drilled", [...block("Slab", 6, 4, 1),
    { kind: "sketch", name: "Centre", plane: "top", at: [0, 0, 1], toward: true, points: { p1: [2, 2] },
      items: { o1: { circle: "p1", d: 0.5 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } },
    { kind: "hole", name: "Hole", sketch: "Centre", into: "Slab", depth: "through" }]);
  t.after(() => p.context().close());
  const start = await stop(p);
  await step(p, "Hole").dblclick();
  const field = size(p, "Size");
  await field.focus();
  await field.press("Control+a");
  await p.keyboard.type("1.25");
  await field.press("Enter");
  await done(p, 4);
  const bigger = await stop(p);
  assert.match(bigger.design, /"d":1.25/);
  await use(p, "undo");
  assert.deepEqual(await stop(p), start);
  await step(p, "Hole").dblclick();
  await field.fill("1");
  await field.press("Escape");
  await done(p, 4);
  assert.deepEqual(await stop(p), start);
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
  await use(p, "redo");
  assert.deepEqual(await stop(p), bigger);
});

test("A setting typed and entered, native text undo, the old keys and recovery after undo", async (t) => {
  const who = await person();
  t.after(() => who.close());
  let p = await open(who);
  await openDesign(p, "Coffee table");
  await use(p, "oldscreen");
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  const length = p.getByLabel("Length", { exact: true }), saved = await length.inputValue();
  await length.selectText();
  await p.keyboard.type("51");
  await length.press("Enter");
  await length.blur();
  await key(p);
  assert.equal(await length.inputValue(), saved);
  await key(p, "Control+Shift+z");
  assert.equal(await length.inputValue(), "51");
  await length.fill("1/");
  await length.blur();
  await key(p);
  assert.equal(await p.locator(".savebar .count").textContent(), "1 change");
  await length.fill("51"); await length.blur();
  await p.getByRole("button", { name: "Add a size" }).click();
  const name = p.getByLabel("Name of size1");
  await name.fill("1"); await name.blur();
  await key(p);
  assert.equal(await name.count(), 1);
  assert.equal(await name.inputValue(), "1");
  await name.fill("size1"); await name.blur();
  const note = p.getByLabel("Note on size1");
  await note.fill("Shelf width");
  await note.blur();
  await key(p);
  assert.equal(await note.inputValue(), "");
  await name.fill("shelfWidth"); await name.blur();
  await key(p);
  assert.equal(await name.inputValue(), "size1");
  await p.getByRole("button", { name: "Undo changes", exact: true }).click();
  assert.equal(await length.inputValue(), saved);
  await key(p);
  assert.equal(await length.inputValue(), "51");
  assert.equal(await name.inputValue(), "size1");
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await use(p, "files");
  const why = p.locator(".nx").getByLabel("Why", { exact: true });
  await why.focus();
  await p.keyboard.type("A");
  assert.equal(await why.inputValue(), "A");
  await why.press("Control+z");
  assert.equal(await why.inputValue(), "");
  assert.equal(await p.locator(".doc small").textContent(), "2 not saved");
  await use(p, "undo");
  assert.equal(await p.locator(".doc small").textContent(), "1 not saved");
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => {
    if (!k.startsWith("ivaldi.rescue.")) return false;
    const work = JSON.parse(JSON.parse(localStorage[k]).bytes);
    return work?.draft.L === 51 && !work.sizes;
  }));
  await p.close({ runBeforeUnload: false });
  p = await open(who);
  await openDesign(p, "Coffee table");
  await p.getByRole("button", { name: "Bring them back" }).click();
  assert.equal(await p.locator(".doc small").textContent(), "1 not saved");
  await use(p, "files");
  await p.locator(".nx").getByRole("button", { name: "Undo changes" }).click();
  assert.ok(await p.locator('[data-tool="undo"]').isEnabled());
  assert.ok(await p.locator('[data-tool="redo"]').isDisabled());
  assert.equal(await p.locator(".doc small").count(), 0);
});

test("The marker returns with the edit, the saved version starts empty and undo waits while saving", async (t) => {
  const p = await page("Saved", [plate("Bottom"), plate("Top", [0, 0, 5])]);
  t.after(() => p.context().close());
  const marker = p.getByRole("slider", { name: "Built up to here" });
  await marker.press("ArrowLeft");
  await p.evaluate((d) => window.app.commit(null, [d as never]), plate("Middle", [0, 0, 3]));
  assert.equal(await marker.getAttribute("aria-valuenow"), "3");
  await key(p);
  assert.equal(await marker.getAttribute("aria-valuenow"), "1");
  await key(p, "Control+y");
  assert.equal(await marker.getAttribute("aria-valuenow"), "3");
  await p.getByLabel("Your name").fill("Test");
  await p.getByLabel("Why", { exact: true }).fill("Insert a shelf");
  let send = () => {};
  const held = new Promise<void>((resolve) => { send = resolve; });
  await p.route("**/api/save", async (r) => { await held; await r.continue(); });
  await p.getByRole("button", { name: "Save as next version" }).click();
  try {
    await key(p);
    assert.match((await p.locator(".nx .word").textContent())!, /saving/);
    assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
    assert.equal(await marker.getAttribute("aria-valuenow"), "3");
  } finally { send(); }
  await p.locator(".nx .saved").waitFor();
  assert.equal(await p.locator(".doc small").count(), 0);
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
  await step(p, "Middle").click();
  await p.keyboard.press("Delete");
  await key(p);
  assert.ok(await p.locator('[data-tool="redo"]').isEnabled());
  await openFile(p, "Other", [plate("Other")]);
  for (const id of ["undo", "redo"]) assert.ok(await p.locator(`[data-tool="${id}"]`).isDisabled());
});

test("Only the last 100 changes are kept", async (t) => {
  const p = await page("Limit", [plate("Bottom")]);
  t.after(() => p.context().close());
  const oldest = await p.evaluate(async () => {
    for (let n = 1; n <= 101; n++) {
      window.app.setSizesDraft([{ name: "span", value: n }]);
      await Promise.resolve();
    }
    for (let i = 0; i < 100; i++) {
      window.app.travel("undo");
      await Promise.resolve();
    }
    return window.app.shownDesign?.sizes?.[0]?.value;
  });
  assert.equal(oldest, 1);
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
});

test("One old-screen sketch drag can have several solved positions, and one undo", async (t) => {
  const p = await page("Corner", block("Block", 6, 4, 1));
  t.after(() => p.context().close());
  const start = await stop(p);
  await use(p, "oldscreen");
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const corner = p.locator('[data-point="p3"]');
  await corner.scrollIntoViewIfNeeded();
  const box = (await corner.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (const dx of [8, 16, 24]) {
    const answer = p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === "p3");
    await p.mouse.move(x + dx, y - dx);
    const { sketch } = await (await answer).json();
    await p.waitForFunction((x) => window.app.sketches[0]!.points.p3![0] === x, sketch.points.p3[0]);
  }
  const held = await stop(p);
  await key(p);
  assert.deepEqual(await stop(p), held, "drag in progress");
  await p.mouse.up();
  const dragged = await stop(p);
  assert.notEqual(dragged.design, start.design);
  await key(p);
  assert.deepEqual(await stop(p), start);
  await key(p, "Control+y");
  assert.deepEqual(await stop(p), dragged);
});

test("A new sketch and its first rectangle undo together, and a typed width and solver response undo together", async (t) => {
  const p = await page("Draw", block("Block", 6, 4, 1));
  t.after(() => p.context().close());
  const start = await stop(p);
  await use(p, "files");
  await use(p, "plane");
  await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter");
  await p.locator(".tools.drawing").waitFor();
  await p.keyboard.press("r");
  await p.keyboard.type("10"); await p.keyboard.press("Tab"); await p.keyboard.type("0"); await p.keyboard.press("Enter");
  await p.keyboard.type("5"); await p.keyboard.press("Tab"); await p.keyboard.type("3"); await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="starts"]').waitFor();
  assert.ok(await p.locator('[data-tool="undo"]').isDisabled());
  await use(p, "finish");
  await done(p, 3);
  const rectangle = await stop(p);
  await step(p, "Sketch 1").dblclick();
  await size(p, "Width").fill("7"); await p.keyboard.press("Enter");
  await step(p, "Sketch 1").locator(".mono").getByText("7 x 3").waitFor();
  await use(p, "finish");
  await done(p, 3);
  const wider = await stop(p);
  await use(p, "undo");
  assert.deepEqual(await stop(p), rectangle);
  await use(p, "undo");
  assert.deepEqual(await stop(p), start);
  await use(p, "redo"); await use(p, "redo");
  assert.deepEqual(await stop(p), wider);
});

test("Choices: unfinished old tools keep their work when undo or redo is pressed", async (t) => {
  const p = await page("Drawing", [plate("Base")]);
  t.after(() => p.context().close());
  await use(p, "oldscreen");
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByRole("button", { name: "New sketch", exact: true }).click();
  const card = p.locator(".sketch-card");
  const held = async (shortcut = "Control+z") => {
    await key(p, shortcut);
    assert.equal(await p.evaluate(() => window.app.changes), 1);
    await p.locator("[data-news]", { hasText: "Finish or cancel the open tool first." }).waitFor();
  };
  for (const name of ["Line", "Arc", "Slot", "Circle", "Rectangle", "Size"]) {
    const button = card.getByRole("button", { name, exact: true });
    await button.click();
    if (name !== "Size") await card.locator("svg").click();
    if (name === "Arc" || name === "Slot") await card.locator("svg").click({ position: { x: 70, y: 60 } });
    const hint = await card.locator(".hint").allTextContents();
    await held();
    assert.deepEqual(await card.locator(".hint").allTextContents(), hint);
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    await button.click();
  }
  const lock = card.getByLabel("Lock on");
  await lock.fill("p1");
  await held("Control+y");
  assert.equal(await lock.inputValue(), "p1");
  await lock.fill(""); await lock.blur();
  await p.keyboard.press("m");
  await held();
  await p.keyboard.press("Escape");
  await key(p);
  assert.equal(await p.evaluate(() => window.app.changes), 0);
});

test("Choices: Undo changes is one reversible edit and crash recovery follows both ways", async (t) => {
  const p = await page("Discard", block("Base", 4, 6, 1));
  t.after(() => p.context().close());
  await p.evaluate((d) => window.app.commit(null, [d as never]), plate("Shelf", [0, 0, 6]));
  await p.evaluate(() => window.app.setSizesDraft([{ name: "span", value: 15 }]));
  const before = await stop(p);
  assert.equal(before.changes, 2);
  const kept = (empty: boolean) => p.waitForFunction((empty) => Object.keys(localStorage).some((k) => {
    if (!k.startsWith("ivaldi.rescue.")) return false;
    const { bytes } = JSON.parse(localStorage[k]);
    if (empty) return bytes === null;
    const w = JSON.parse(bytes);
    return w?.sizes?.[0]?.value === 15 && w.drawn?.at(-1)?.name === "Shelf";
  }), empty);
  await kept(false);
  await p.locator(".nx").getByRole("button", { name: "Undo changes" }).click();
  await kept(true);
  const clean = await stop(p);
  assert.equal(clean.changes, 0);
  await key(p);
  assert.equal(await p.evaluate(() => window.app.changes), 2);
  assert.deepEqual(await stop(p), before);
  await kept(false);
  await key(p, "Control+y");
  assert.deepEqual(await stop(p), clean);
  await kept(true);
  await key(p); await key(p);
  assert.equal(await p.evaluate(() => window.app.changes), 1);
});

test("Choices: return to an unchanged design with redo, but never reuse history over different work", async (t) => {
  const p = await page("First", block("Base", 4, 6, 1));
  t.after(() => p.context().close());
  const first = await p.evaluate(() => window.app.pick);
  await p.evaluate(() => window.app.setSizesDraft([{ name: "span", value: 9 }]));
  const changed = await stop(p);
  await key(p);
  assert.equal((await stop(p)).changes, 0);
  await openFile(p, "Second", block("Other", 4, 6, 1));
  const second = await p.evaluate(() => window.app.pick);
  const select = async (i: number) => {
    await p.evaluate((i) => { if (window.app.mayLeave()) window.app.setPick(i); }, i);
    await p.waitForFunction((i) => window.app.pick === i, i);
    await stop(p);
  };
  await select(first);
  assert.ok(await p.locator('[data-tool="redo"]').isEnabled());
  await key(p, "Control+y");
  assert.deepEqual(await stop(p), changed);
  let warned = false;
  p.once("dialog", async (d) => { warned = /unsaved change/.test(d.message()); await d.accept(); });
  await select(second);
  assert.ok(warned);
  await select(first);
  for (const id of ["undo", "redo"]) assert.ok(await p.locator(`[data-tool="${id}"]`).isDisabled());
  await p.getByRole("button", { name: "Bring them back" }).click();
  assert.deepEqual(await stop(p), changed);
  await key(p);
  assert.equal((await stop(p)).changes, 0, "matching recovered draft restores its history");
  await key(p, "Control+y");
  assert.deepEqual(await stop(p), changed);
});

test("Choices: keep history for the five most recently opened versions, including the current one", async (t) => {
  const p = await page("Recent", [plate("Base")]);
  t.after(() => p.context().close());
  const { first, others } = await p.evaluate(() => ({
    first: window.app.pick, others: window.app.designs.flatMap((d, i) => d.design && i !== window.app.pick ? [i] : []).slice(0, 5),
  }));
  assert.equal(others.length, 5);
  const visit = async (i: number) => {
    await p.evaluate((i) => window.app.setPick(i), i);
    await p.waitForFunction((i) => window.app.pick === i && !!window.app.currentSteps, i);
  };
  await p.evaluate(() => window.app.setSizesDraft([{ name: "span", value: 9 }]));
  await key(p);
  for (const i of others.slice(0, 4)) await visit(i);
  await visit(first);
  assert.ok(await p.locator('[data-tool="redo"]').isEnabled());
  for (const i of others) await visit(i);
  await visit(first);
  assert.ok(await p.locator('[data-tool="redo"]').isDisabled());
});

test("A refused typed size stays visible and holds undo until corrected or put back", async (t) => {
  const who = await person();
  t.after(() => who.close());
  const p = await open(who);
  await openDesign(p, "Coffee table");
  await use(p, "oldscreen");
  const params = p.getByRole("tab", { name: /^Parameters/ });
  await params.click();
  const length = p.getByLabel("Length", { exact: true });
  const saved = await length.inputValue();
  const reject = async (box: typeof length) => {
    await box.fill("12.12345"); await box.blur();
    await key(p);
    await p.locator("[data-news]", { hasText: "Finish or cancel the open tool first." }).waitFor();
    assert.equal(await box.inputValue(), "12.12345");
    assert.equal(await box.getAttribute("aria-invalid"), "true");
    assert.match(await p.locator("aside").innerText(), /too many decimal places. Type at most four/);
  };
  await length.fill("51"); await length.blur();
  await reject(length);
  await length.press("Escape");
  await length.selectText(); await p.keyboard.type("51"); await length.blur();
  await key(p);
  assert.equal(await length.inputValue(), saved);
  await p.getByRole("button", { name: "Add a size" }).click();
  const value = p.getByLabel("Value of size1");
  await reject(value);
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await key(p);
  await params.click();
  assert.equal(await value.inputValue(), "12.12345");
  await value.fill("12.1235"); await value.blur();
  assert.equal(await value.inputValue(), "12-1/8 [12.1235]");
  await key(p);
  assert.equal(await value.inputValue(), "0");
  await reject(value);
  await value.fill(""); await value.blur();
  assert.equal(await value.inputValue(), "0");
  await key(p);
  assert.equal(await value.count(), 0);
});
