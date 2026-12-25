// Step 2.8j: a corner of a sketch dragged 1 inch goes 1 inch, in however many moves the mouse gets there. The drawing used to be
// fitted to the sketch again after every move, so the inches under the pointer changed and each move added to the last.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-sketch-drag-"));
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

/** A design with one sketch, "Loose": a rectangle with its lower left corner at x, y, both sizes locked and nothing fixed. */
const design = (item: string, x: number, y: number, w: number, h: number) => {
  const s = T.rectangle(T.newSketch("Loose", "front", [0, 0, 0]), [x, y], [x + w, y + h]).sketch;
  Object.assign(s.locks ??= {}, { k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return { name: `${item}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Drag", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [s] })) };
};
const card = (p: Page) => p.locator('[data-source-sketch="Loose"]'), corner = (p: Page, id = "p1") => card(p).locator(`[data-point="${id}"]`);
const middle = async (p: Page, id = "p1") => { const b = (await corner(p, id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
const inches = async (p: Page) => Number(await corner(p).getAttribute("data-x"));
/** The drawing is fitted to the sketch: its left corner is 0.6 in from the edge. */
const fitted = (p: Page) => p.waitForFunction(() => Math.abs(Number(document.querySelector('[data-source-sketch="Loose"] [data-point="p1"]')?.getAttribute("cx")) - 0.6) < 1e-6);
async function open() {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.locator("input[type=file]").setInputFiles(design("First", 0, 0, 6, 4));
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await card(p).getByText("can still move").waitFor();
  await corner(p).scrollIntoViewIfNeeded();
  return p;
}
/** Moves the pointer, and waits for the page to show the corner where the solver put it. */
async function to(p: Page, x: number, y: number) {
  const [answer] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === "p1"), p.mouse.move(x, y)]);
  const at = (await answer.json()).sketch.points.p1.map((n: number) => Math.round(n * 1e4) / 1e4);
  await card(p).locator(`[data-point="p1"][data-x="${at[0]}"][data-y="${at[1]}"]`).waitFor();
}
/** Holds back the answer to the next place dragged to. asked: it is on its way; go: let it come, done once the page has it. */
async function holdNext(p: Page) {
  let go = () => {}, asked = () => {};
  const gate = new Promise<void>((r) => { go = r; }), on = new Promise<void>((r) => { asked = r; });
  let body = "";
  await p.route("**/api/solve", async (r) => {
    if (body || !r.request().postDataJSON().drag) return r.fallback();
    body = r.request().postData()!;
    const response = await r.fetch();
    asked();
    await gate;
    await r.fulfill({ response });
  });
  return { asked: on, go: async () => { const came = p.waitForEvent("requestfinished", (r) => r.postData() === body); go(); await came; await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))); } };
}

test("a sized sketch with no fixed point, its corner dragged 1 in right in one move, two and four: it lands 1 in away each time, under the pointer all the way, and the drawing is fitted again after", async () => {
  const p = await open(), went: number[] = [], off: number[] = [];
  for (const moves of [1, 2, 4]) {
    const was = await inches(p), [x, y] = await middle(p), inch = ((await middle(p, "p2"))[0] - x) / 6;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let k = 1; k <= moves; k++) {
      await to(p, x + (inch * k) / moves, y);
      off.push(Math.abs((await middle(p))[0] - (x + (inch * k) / moves)));
    }
    await p.mouse.up();
    await fitted(p);
    went.push(Math.round(((await inches(p)) - was) * 100) / 100);
  }
  assert.deepEqual(went, [1, 1, 1], "inches, in one move, two and four");
  assert.ok(Math.max(...off) < 1, `pixels from the pointer: ${off}`);
  await p.close();
});

test("another design with a sketch of the same name, opened in the middle of a drag, is fitted to its own frame, and the old drag's late answer neither moves it nor ends the next drag", async () => {
  const p = await open(), [x, y] = await middle(p), old = await holdNext(p);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 40, y);
  await old.asked;
  await p.locator("input[type=file]").setInputFiles(design("Second", 20, 10, 12, 2));
  await card(p).locator('[data-point="p1"][data-x="20"]').waitFor();
  await fitted(p);
  const frame = (await card(p).locator("svg").getAttribute("viewBox"))!.split(" ").map((n) => Number(Number(n).toFixed(3)));
  assert.deepEqual(frame, [0, 0, 13.2, 3.2], "0.6 in round 12 x 2");
  await p.mouse.up();

  // The next drag: one move answered, the second on its way, and let go.
  const [x2, y2] = await middle(p), inch = ((await middle(p, "p2"))[0] - x2) / 12;
  await p.mouse.move(x2, y2);
  await p.mouse.down();
  await to(p, x2 + inch, y2);
  const last = await holdNext(p);
  await p.mouse.move(x2 + 2 * inch, y2);
  await last.asked;
  await p.mouse.up();
  await old.go();
  const place = async () => [await inches(p), Number(Number(await corner(p).getAttribute("cx")).toFixed(3))];
  assert.deepEqual(await place(), [21, 1.6], "still 1 in along in the frame it began in");
  await last.go();
  await fitted(p);
  assert.deepEqual(await place(), [22, 0.6]);
  await p.close();
});

test("a sketch dragged past the edge of its drawing shows there while the pointer is held; let go with its last answer on the way, the button under it takes the click", async () => {
  const p = await open(), [x, y] = await middle(p);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await to(p, x, y - 20); // the change is now said above the drawing, which moves it down
  const b = (await card(p).getByRole("button", { name: "Rectangle", exact: true }).boundingBox())!, on = [b.x + b.width / 2, b.y + b.height / 2] as const;
  const under = () => p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y)!; return e.closest("svg") ? "the sketch" : e.textContent; }, on);
  const up = (await middle(p))[1] + on[1] - (await middle(p, "p3"))[1]; // brings the sketch's top side over the middle of the button
  assert.equal(await under(), "Rectangle");
  await to(p, x, up);
  assert.equal(await under(), "the sketch");
  const last = await holdNext(p);
  await p.mouse.move(x + 5, up);
  await last.asked;
  await p.mouse.up();
  assert.equal(await under(), "Rectangle");
  await last.go();
  await p.close();
});
