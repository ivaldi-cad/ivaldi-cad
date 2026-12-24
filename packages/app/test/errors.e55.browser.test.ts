// Step 2.18, row E55: screens get slow on a big design. 200 small plates in a 20 x 10 grid, opened from a file. The drag of
// a corner in a sketch of 200 locks is too slow by far and is on its own branch.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-big-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

/**
 * The page's own working time while something happens: the CPU time of each task its screen and its worker ran, in ms,
 * from the browser's trace, not the clock on the wall, so another program on the same computer cannot fail it.
 * shortcut: a wait that does no work is not counted; time it on the wall only on a computer that runs nothing else.
 */
async function working(p: Page, what: () => Promise<unknown>) {
  await browser.startTracing(p, { categories: ["disabled-by-default-devtools.timeline"] });
  await what();
  const { traceEvents: es } = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: { name: string; pid: number; tid: number; tdur?: number; args: { name?: string } }[] };
  const tasks = (thread: string) => {
    const on = new Set(es.filter((e) => e.name === "thread_name" && e.args.name === thread).map((e) => `${e.pid}:${e.tid}`));
    return es.filter((e) => e.name === "RunTask" && on.has(`${e.pid}:${e.tid}`)).map((e) => (e.tdur ?? 0) / 1000); // tdur is left out only where it is nothing
  };
  return { screen: tasks("CrRendererMain"), worker: tasks("DedicatedWorker thread") };
}

test("Part of E55: a design of 200 parts opens with under 5 s of work, no one task holding the screen for more than 0.2 s, by the page's own working time (a wait that does no work is not seen; not select all, a size change, the drawing or close; not a sketch of 200 locks)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".meta");
  await p.waitForTimeout(3000); // the page's own start is not what is timed
  const drawn = Array.from({ length: 200 }, (_, i) => ({ kind: "plate", name: `P${i + 1}`, stock: "sheet 11ga", plane: "front", at: [(i % 20) * 3, 0, Math.floor(i / 20) * 3], w: 2, h: 2 }));
  const spent = await working(p, async () => {
    await p.locator("input[type=file]").setInputFiles({ name: "Big.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
      schema: SCHEMA, customer: "Shop Stock", job: "Big", item: "200 plates", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
    await p.locator('.view[data-shown="200"]').waitFor({ timeout: 60000 });
    await p.locator(".meta").filter({ hasText: "200 parts" }).waitFor();
    await p.waitForTimeout(1000); // whatever the drawing of them still holds up
  });
  const total = [...spent.screen, ...spent.worker].reduce((t, x) => t + x, 0), longest = Math.max(...spent.screen);
  assert.ok(total > 20 && spent.worker.length > 0, `the trace saw the screen and the worker at work: ${total.toFixed(0)} ms`);
  assert.ok(total < 5000, `opening took ${total.toFixed(0)} ms of work`);
  assert.ok(longest <= 200, `one task held the screen for ${longest.toFixed(0)} ms`);
  assert.deepEqual(errors, []);
  await p.close();
});
