// Step AI3: the screen builds by the shop's rules that are on. When others go on while the page is open, a save is refused
// before anything is written, the piece is worked out again, and an answer the old rules made is thrown away.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { loadRuleSet } from "@gerarden-cad/core";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { loadShop, rulesOn, useBuiltIn } from "@gerarden-cad/core/rules/store";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-rules-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");
const { buildModel } = await import("../src/model.ts");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const WHO = { by: "Pat", why: "a test" }, COFFEE = designs().findIndex((d) => /^Coffee table/.test(d.name));
/** What the top bar says of the coffee table with no lower level, by the rules that are on now. */
const meta = (params: object = {}) => withRules(rulesOn(data), () => { const d = designs()[COFFEE]!.design as { params: object }, m = buildModel({ ...d, params: { ...d.params, ...params } }); return `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`; });

test("the screen builds by the shop's rules, and by the new ones when they change under an open page", async () => {
  const s = structuredClone(gerarden) as Record<string, any>;
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.STEEL_DENSITY.value *= 2; // a made-up shop whose steel weighs twice as much
  const file = path.join(data, "shop.json"), builtIn = meta();
  fs.writeFileSync(file, JSON.stringify(s));
  loadShop(data, file, WHO, loadRuleSet(s).key);
  const theirs = meta(), theirsBare = meta({ lower: "none" });
  assert.notEqual(theirs, builtIn);

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  // The worker's answers can be held back, as a slow computer would.
  await p.addInitScript(() => {
    type Hear = (e: Event) => void;
    const w = window as unknown as { hold: boolean; held: ((key?: string) => void)[] }, own = new Map<Hear, Hear>();
    const { addEventListener: listen, removeEventListener: stop } = Worker.prototype;
    w.hold = false; w.held = [];
    Worker.prototype.addEventListener = function (this: Worker, type: string, f: Hear) {
      if (type === "message") own.set(f, (e) => {
        const { data } = e as MessageEvent<object>;
        if (w.hold) w.held.push((key) => f(new MessageEvent("message", { data: key ? { ...data, key } : data }))); else f(e);
      });
      listen.call(this, type, own.get(f) ?? f);
    } as typeof listen;
    Worker.prototype.removeEventListener = function (this: Worker, type: string, f: Hear) { stop.call(this, type, own.get(f) ?? f); } as typeof stop;
  });
  const shows = (t: string) => p.waitForFunction((x) => document.querySelector(".meta")?.textContent?.startsWith(x), t);
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption(String(COFFEE));
  await shows(theirs);
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Lower level", { exact: true }).selectOption("none");
  await shows(theirsBare);

  useBuiltIn(data, WHO);
  const files = () => fs.readdirSync(data).sort(), were = files(), mine = meta({ lower: "none" });
  assert.notEqual(mine, theirsBare);
  await p.evaluate(() => { (window as unknown as { hold: boolean }).hold = true; });
  for (const [box, text] of [["Customer", "TEST"], ["Job", "J"], ["Item", "Table"], ["Your name", "Pat"], ["Why", "No shelf"]] as const) await p.locator(".params").getByLabel(box, { exact: true }).fill(text);
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.getByText(/Save refused\. The shop's rules were changed while this page was open\. They are now Gerarden Fabrication's/).waitFor();
  assert.deepEqual(files(), were, "nothing was saved");

  // The piece was asked for again by the new rules. The same answer under another key is thrown away; under its own it shows.
  await p.waitForFunction(() => (window as unknown as { held: unknown[] }).held.length === 1);
  const give = (key?: string) => p.evaluate((k) => { (window as unknown as { held: ((key?: string) => void)[] }).held[0]!(k); return new Promise((ok) => setTimeout(ok, 100)); }, key);
  await give("other@1");
  assert.ok((await p.locator(".meta").textContent())!.startsWith(theirsBare));
  await give();
  await shows(mine);
  await p.close();
});
