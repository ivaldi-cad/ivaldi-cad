// Step 2.18, row E60: a key stops working or goes to the wrong place. Every key on the key sheet (the "?" list), with the
// cursor in the 3D view, in boxes, with single-letter keys off, and on again after a reload.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-keys-"));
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

const LETTERS = "eqxsmifblrtd?";

/** What the keys change: the buttons that stay pressed, the dark look, where the camera stands, the explode, the sheets. */
const state = (p: Page) => p.evaluate(() => JSON.stringify({
  pressed: [...document.querySelectorAll("[aria-pressed]")].filter((b) => !b.getAttribute("aria-label")?.startsWith("Visible:")).map((b) => `${b.getAttribute("aria-label") ?? b.textContent}=${b.getAttribute("aria-pressed")}`),
  theme: document.documentElement.dataset.theme ?? "",
  eye: document.querySelector<HTMLElement>(".view")!.dataset.eye,
  explode: document.querySelector("button.xbtn")!.textContent,
  keys: !!document.querySelector('[role=dialog][aria-label="Keyboard keys"]'),
  finder: !!document.querySelector('[role=dialog][aria-label="Find a tool"]'),
  quick: document.querySelector(".view")!.classList.contains("quick"),
}));
/** What is not as it was: the buttons that changed, and each other thing that did. */
const changed = (was: string, now: string) => {
  const a = JSON.parse(was) as { pressed: string[] } & Record<string, unknown>, b = JSON.parse(now) as typeof a, out: Record<string, unknown> = {};
  const pressed = b.pressed.filter((x) => !a.pressed.includes(x));
  if (pressed.length) out.pressed = pressed;
  for (const k of Object.keys(b)) if (k !== "pressed" && b[k] !== a[k]) out[k] = b[k];
  return out;
};
const on = (button: string, more = {}) => ({ pressed: [`${button}=true`], ...more }), off = (button: string, more = {}) => ({ pressed: [`${button}=false`], ...more });
/** Every key that acts, with what it itself changes and nothing else; the eye is where the camera stands (iso: as the screen opens). */
const DOES = (iso: string): [string, object][] => [
  ["e", off("Assemble", { explode: "Assemble" })], ["e", off("Explode", { explode: "Explode" })],
  ["q", { pressed: ["Working view=false", "Quick view=true"], quick: true }], ["q", { pressed: ["Working view=true", "Quick view=false"], quick: false }],
  ["x", on("X-ray")], ["x", off("X-ray")], ["s", on("Sizes")], ["s", off("Sizes")], ["m", on("Measure")], ["Escape", off("Measure")],
  ["f", { eye: "0.000,-1.000,0.000" }], ["b", { eye: "0.000,1.000,0.000" }], ["l", { eye: "-1.000,0.000,0.000" }],
  ["r", { eye: "1.000,0.000,0.000" }], ["t", { eye: "0.000,0.000,1.000" }], ["i", { eye: iso }],
  ["d", on("Dark", { theme: "dark" })], ["d", off("Dark", { theme: "light" })],
  ["?", on("Keys", { keys: true })], ["Escape", off("Keys", { keys: false })],
  ["Control+k", { finder: true }], ["Escape", { finder: false }], [" ", { finder: true }], ["Escape", { finder: false }],
];
const settle = async (p: Page) => {
  await p.waitForFunction(() => document.querySelector("button.xbtn")!.textContent !== "Stop", undefined, { timeout: 60000 });
  await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
};
/** Each of those pressed in turn with the cursor in the view, and what the screen was after each. */
const inView = async (p: Page) => {
  const after: string[] = [], iso = (JSON.parse(await state(p)) as { eye: string }).eye;
  for (const [key, does] of DOES(iso)) {
    if (key !== "Escape") await p.locator(".view canvas").focus(); // Escape is pressed where the sheet left the cursor
    const was = await state(p);
    await p.keyboard.press(key);
    await settle(p);
    after.push(await state(p));
    assert.deepEqual(changed(was, after.at(-1)!), does, `what "${key}" does in the view`);
  }
  return after;
};

test("Part of E60: every key on the key sheet does its tool with the cursor in the view, a letter typed in a name box, a size box or the search box is typed and starts nothing, letters do nothing while turned off and the same as before once on again after a reload (Enter and Tab in a box not tried; no Page Up or Page Down on the sheet; no dead key or Alt code; E again to stop a moving explode not tried; the parts tree with two letters only)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  const ready = async () => { await p.waitForSelector(".badge"); await p.locator("button.xbtn:not([disabled])").waitFor(); await settle(p); };
  await ready();
  const first = await inView(p);

  // In the parts tree the letters still work.
  for (const [key, does] of [["d", on("Dark", { theme: "dark" })], ["x", on("X-ray")]] as const) {
    await p.locator(".browser button").first().focus();
    const was = await state(p);
    await p.keyboard.press(key);
    await settle(p);
    assert.deepEqual(changed(was, await state(p)), does, `what "${key}" does in the tree`);
    await p.keyboard.press(key);
    await settle(p);
  }

  // In a box every letter is text.
  const typed = async (box: import("playwright").Locator, what: string) => {
    await box.fill("");
    const was = await state(p);
    await box.pressSequentially(LETTERS);
    await settle(p);
    assert.equal(await box.inputValue(), LETTERS, `typed in the ${what}`);
    assert.equal(await state(p), was, `nothing started from the ${what}`);
    await box.fill("");
  };
  await p.locator("[data-draw-plate]").click();
  await typed(p.getByLabel("Name", { exact: true }), "name box");
  await typed(p.getByLabel("Width", { exact: true }), "size box");
  await p.keyboard.press("Control+k");
  await typed(p.getByRole("textbox", { name: "Find a tool" }), "search box");
  await p.keyboard.press("Escape");

  // Turned off: no letter does anything, over a reload too. Turned on again, over a reload, each does what it did.
  const flip = async (on: boolean) => {
    await p.getByRole("button", { name: "Keys" }).click();
    await p.getByRole("checkbox", { name: "Single-letter keys" }).setChecked(on);
    await p.getByRole("button", { name: "Keys" }).click();
    await p.reload();
    await ready();
  };
  await flip(false);
  for (const key of LETTERS) {
    await p.locator(".view canvas").focus();
    const was = await state(p);
    await p.keyboard.press(key);
    await settle(p);
    assert.equal(await state(p), was, `${key} with letter keys off`);
  }
  await flip(true);
  assert.deepEqual(await inView(p), first);
  assert.deepEqual(errors, []);
  await p.close();
});
