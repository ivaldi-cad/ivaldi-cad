// What the browser tests of the new screen share (step S3): one server on a data folder of its own, one hidden browser, a page
// with a design open, and the questions every test asks of the screen.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "playwright";
import { SCHEMA, sketchTools } from "@gerarden-cad/core";
import { tool } from "./next.list.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-next-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
export const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

/** The two windows the page was approved at. */
export const SIZES = [{ width: 1366, height: 768 }, { width: 1600, height: 1000 }];
export const LOOKS = ["light", "dark"] as const;
/** What the pages said that nobody should read: a crash, or an error in the console. */
export const errors: string[] = [];
let server: http.Server, browser: Browser;
export let url = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

/** One person's browser: what it keeps is shared by every page opened in it. Closing it lets go of an answer a test still holds back: on a slow machine that failed the whole file after its last test. */
export const person = async (o: BrowserContextOptions = {}): Promise<BrowserContext> => {
  const who = await browser.newContext({ viewport: SIZES[0], colorScheme: "light", reducedMotion: "reduce", ...o }), close = who.close.bind(who);
  who.close = async (why) => { await Promise.all(who.pages().map((p) => p.unrouteAll({ behavior: "ignoreErrors" }))); await close(why); };
  return who;
};

/** Opens the app; the new screen unless told otherwise. */
export async function open(who: BrowserContext, address = "?screen=new"): Promise<Page> {
  const p = await who.newPage();
  p.setDefaultTimeout(Number(process.env.WAIT ?? 20_000));
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/status of 400/.test(m.text())) errors.push(m.text()); });
  await p.addInitScript(() => { if (location.protocol === "http:") localStorage.setItem("ivaldi.explodeUsed", "yes"); });
  await p.goto(url + address);
  await built(p);
  return p;
}
/** The piece is drawn, whichever screen is open, and the page has laid itself out. */
export async function built(p: Page): Promise<void> {
  await p.waitForFunction(() => Number(document.querySelector<HTMLElement>(".view")?.dataset.shown) > 0 && !document.querySelector(".building"));
  await frames(p);
}
export const frames = (p: Page) => p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

export const plate = (name: string, at = [0, 0, 0.1196], w = 8, h = 4, plane = "top") => ({ kind: "plate", name, stock: "sheet 11ga", plane, at, w, h });
/** A sketched rectangle pulled up: the two steps a person makes. */
export const block = (name: string, w: number, d: number, h: number) => [
  sketchTools.rectangle({ kind: "sketch", name: `${name} outline`, plane: "top", at: [0, 0, 0], points: {}, items: {} }, [0, 0], [w, d]).sketch,
  { kind: "extrude", name, sketch: `${name} outline`, distance: h },
];
/** Opens a design file made of these steps, in the new screen. */
export async function openFile(p: Page, item: string, drawn: object[], more: object = {}): Promise<void> {
  const body = { schema: SCHEMA, customer: "Shop Stock", job: item, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more };
  if (!await pane(p, "panel").locator("input[type=file]").count()) await p.locator(".doc").click();
  await p.locator(".nx input[type=file]").setInputFiles({ name: `${item}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
  await p.locator(".doc b", { hasText: item }).waitFor();
  await built(p);
}
/** Opens one of the designs the app has, by the start of its name, in the new screen. */
export async function openDesign(p: Page, name: string): Promise<void> {
  if (!await p.getByLabel("Find a design").count()) await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill(name);
  await p.locator(".line .show").first().click();
  await p.waitForFunction((n) => document.querySelector(".line.on .show")?.textContent?.startsWith(n) && !document.querySelector(".nx .word")?.textContent, name);
  await built(p);
  await p.getByRole("button", { name: "Close Open and save" }).click();
}

export const pane = (p: Page, id: "tree" | "panel" | "glance" | "help") => p.locator(`[data-pane="${id}"]`);
export const use = (p: Page, id: string) => p.locator(`.bar [data-tool="${id}"]`).click();
/** Uses any tool by its name, from Find, and gives back what the list said of it. */
export async function find(p: Page, id: string): Promise<string> {
  await p.keyboard.press("Control+k");
  await p.getByRole("combobox", { name: "Find a tool" }).fill(tool(id).name);
  const hit = p.locator(`#nx-hit-${id}`), says = (await hit.textContent())!;
  await hit.click();
  await frames(p);
  return says;
}
export const box = async (p: Page, what: string) => { await frames(p); return (await p.locator(what).first().boundingBox())!; };
export async function drag(p: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(from.x + dx / 2, from.y + dy / 2);
  await p.mouse.move(from.x + dx, from.y + dy);
  await p.mouse.up();
  await frames(p);
}
export const near = (saw: number, want: number, off: number, what: string) => assert.ok(Math.abs(saw - want) <= off, `${what}: ${saw}, and ${want} was meant`);

/** Holds back what the page asks of its own builder from here on, until letGo. crash is the builder stopping instead. */
export const holdBuilder = (p: Page) => p.evaluate(() => {
  const send = Worker.prototype.postMessage, held: [Worker, unknown][] = [];
  Worker.prototype.postMessage = function (this: Worker, m: unknown) { held.push([this, m]); };
  Object.assign(window, {
    letGo: () => { Worker.prototype.postMessage = send; for (const [w, m] of held) w.postMessage(m); },
    crash: () => held[0]![0].dispatchEvent(new ErrorEvent("error", { message: "stopped for the test" })),
  });
});
export const letGo = (p: Page) => p.evaluate(() => (window as unknown as { letGo: () => void }).letGo());
export const crash = (p: Page) => p.evaluate(() => (window as unknown as { crash: () => void }).crash());
/** Every step of the timeline by name and by how it stands, once all of them are built, no tool is open and no weight or count is still the last piece's. */
export async function done(p: Page, n: number): Promise<string[]> {
  await p.waitForFunction((n) => { const all = [...document.querySelectorAll<HTMLElement>(".rule [data-step]")]; return all.length === n && all.every((e) => e.dataset.state === "built") && !document.querySelector('.rule [data-making], .floats, .app.next [aria-busy="true"]'); }, n);
  await frames(p);
  return p.locator(".rule [data-step]").evaluateAll((all) => all.map((e) => `${e.querySelector("b")!.textContent} ${e.querySelector(".mono")!.textContent}`));
}
/** The middle of what the windows leave clear, where the piece stands. */
export async function middle(p: Page): Promise<{ x: number; y: number }> {
  const bar = await box(p, ".bar"), rule = await box(p, ".rule"), tree = await box(p, '[data-pane="tree"]');
  return { x: (tree.x + tree.width + bar.x + bar.width) / 2, y: (bar.y + bar.height + rule.y) / 2 };
}
/** The sides the view cube shows: one alone when the piece is looked at straight. */
export async function sides(p: Page): Promise<string> {
  await frames(p); // the cube follows the view one frame later
  return p.locator(".nx .cube [data-side]").evaluateAll((all) => all.map((e) => (e as SVGElement).dataset.side).join());
}
/** The one line of words at the bottom of the view. */
export const word = (p: Page) => p.locator(".nx .word").textContent();
/** A size box beside the part, by its name. */
export const size = (p: Page, label: string) => p.locator(".floats").getByLabel(label, { exact: true });

/** Nothing lies over anything else, runs out of the window, is cut off, or is written smaller than 13 pixels. */
export async function tidy(p: Page, when: string): Promise<void> {
  await frames(p);
  const wrong = await p.evaluate(() => {
    const out: string[] = [], name = (e: Element) => e.getAttribute("aria-label") ?? e.className ?? e.tagName;
    const all = [...document.querySelectorAll<HTMLElement>(".nx > .ui, .nx > .cube")].filter((e) => e.offsetWidth), at = new Map(all.map((e) => [e, e.getBoundingClientRect()]));
    for (const [e, r] of at) if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${name(e)} runs out of the window`);
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const x = at.get(a)!, y = at.get(b)!;
      if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) out.push(`${name(a)} and ${name(b)} lie over each other`);
    }));
    for (const e of document.querySelectorAll<HTMLElement>(".nx *")) {
      const own = [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if (!own || !e.offsetWidth || e.closest(".sr")) continue;
      if (parseFloat(getComputedStyle(e).fontSize) < 13) out.push(`"${e.textContent}" is under 13 pixels`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && getComputedStyle(e).textOverflow !== "ellipsis") out.push(`"${e.textContent!.slice(0, 40)}" is cut off`);
    }
    for (const row of document.querySelectorAll<HTMLElement>(".title, .tools")) if (row.scrollWidth > row.clientWidth) out.push(`the ${row.className} row is ${row.scrollWidth - row.clientWidth} too wide`);
    return out;
  });
  assert.deepEqual(wrong, [], when);
}
