// Read the shared state at each stop, including the full precision lists. Only this test build exposes it.
// Use the same setters as the panels for tools still on the old screen. The worker and modeller are real.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import type { Page } from "playwright";
import type { Ctx } from "../src/state.tsx";
import { block, errors, frames, open, openFile, person, plate, size, use } from "./next.page.ts";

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
  const late = p.waitForEvent("requestfinished", (r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn[1].distance === 4);
  await p.route("**/api/solids", async (r) => {
    if (r.request().postDataJSON().design.drawn[1].distance !== 4) return r.continue();
    const response = await r.fetch();
    assert.equal((await response.json()).solids[0].volume, 24);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await r.fulfill({ response });
  });
  const asked = p.waitForRequest("**/api/solids");
  await p.evaluate(() => window.app.setDrawnDraft([window.app.drawn[0]!, { ...window.app.drawn[1], distance: 4 } as never]));
  await asked;
  await key(p);
  await late;
  await frames(p);
  assert.deepEqual(await stop(p), was);
  assert.equal(await p.locator('[role="alert"]').count(), 0);
});
