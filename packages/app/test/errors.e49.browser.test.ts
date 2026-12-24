// Step 2.18, row E49: closing on the way out. The page's real "Leave site?" question, in a hidden browser.
// The program's own window and processes are not tried here.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-close-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "", saved = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const r = await fetch(`${url}api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
    from: { schema: SCHEMA, customer: "Shop Stock", job: "Close", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] },
    drawn: [{ kind: "plate", name: "Floor", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 }],
    params: {}, by: "Test", why: "Start", first: true,
  }) });
  saved = ((await r.json()) as { saved: string }).saved;
  assert.ok(saved, "the starting design was saved");
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const designs = () => server_.designs() as { name: string; design: Design; saved?: string }[];
const errors: string[] = [];
let asked: string[] = [];
async function open(): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => { if (location.protocol === "http:") localStorage.setItem("ivaldi.explodeUsed", "yes"); });
  await p.goto(url);
  await p.waitForSelector(".badge");
  await pick(p, saved);
  return p;
}
const pick = async (p: Page, file: string) => {
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => d.saved === file)));
  await p.locator(".meta").waitFor();
};
/**
 * Leaves the page as closing it does (the headless browser shows no question on close, so it navigates away, which asks the
 * same question). Answers it, and says whether the page was gone within 5 s.
 */
async function close(p: Page, leave: boolean): Promise<boolean> {
  asked = [];
  const answer = (d: import("playwright").Dialog) => { asked.push(d.type()); void (leave ? d.accept() : d.dismiss()); };
  p.on("dialog", answer);
  await p.goto("about:blank", { timeout: 5000 }).catch(() => {});
  p.off("dialog", answer);
  const gone = p.url() === "about:blank";
  if (gone) await p.close();
  return gone;
}
const drawPlate = async (p: Page, name: string) => {
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Name", { exact: true }).fill(name);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText(`Plate: ${name}`).waitFor();
};

test("Part of E49: the page left with unsaved work asks once, Cancel keeps everything and leaving ends it within 5 s; after a save, a rebuild in progress or three designs opened in turn it does not get stuck, and the last save opens (not the program's own window or processes)", async () => {
  let p = await open();
  await drawPlate(p, "Lid");
  assert.equal(await close(p, false), false, "Cancel brings you back");
  assert.deepEqual(asked, ["beforeunload"], "asked once");
  await p.locator(".timeline .step.drawn").getByText("Plate: Lid").waitFor();
  assert.ok(await close(p, true), "leaving closes within 5 s");
  assert.deepEqual(asked, ["beforeunload"]);
  assert.equal(designs().find((d) => d.saved === saved)!.design.drawn!.length, 1, "leaving saved nothing");

  p = await open();
  await drawPlate(p, "Lid");
  await p.getByLabel("Your name").fill("Test");
  await p.getByLabel("Why").fill("Add a lid");
  const [r] = await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: "Save as next version" }).click()]);
  const last = ((await r.json()) as { saved: string }).saved;
  assert.ok(await close(p, true), "closed right after a save");

  p = await open();
  await p.getByLabel("Design").selectOption({ label: "Conference table, 10 ft (house template)" }); // the close falls in its rebuild
  assert.ok(await close(p, true), "closed during a rebuild");
  assert.deepEqual(asked, [], "nothing unsaved, nothing asked");

  p = await open();
  for (const name of ["Coffee table", "Conference table", "Platform bed, king"]) {
    const was = await p.locator(".meta").textContent();
    await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => d.name.startsWith(name))));
    await p.waitForFunction((t) => document.querySelector(".meta")?.textContent !== t, was);
  }
  assert.ok(await close(p, true), "closed after three designs");
  assert.deepEqual(asked, []);

  p = await open();
  await pick(p, last);
  await p.locator(".timeline .step.drawn").getByText("Plate: Lid").waitFor();
  assert.deepEqual(errors, []);
  await p.close();
});
