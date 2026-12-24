// Step 2.18, row E54: the 3D view sticks with touch, a pen or a second screen. A hidden browser: the pointer events are the
// browser's own, but no real pad, finger, pen or second screen is used.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-pointer-"));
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

const frames = (p: Page) => p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const open = async (scale: number) => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: scale, hasTouch: true, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".meta");
  await p.getByRole("button", { name: "Front", exact: true }).click();
  await p.getByRole("button", { name: "Iso", exact: true }).click();
  await p.waitForSelector(".cube svg polygon");
  return p;
};

test("Part of E54: a turn of the view begun with a mouse, a pen or a finger and let go outside the window does not go on when the pointer comes back, and on a 150 percent screen the picture is sharp, fills its area and follows a resize (no real touch pad, pen or second screen; not a change of screen while open)", async () => {
  const p = await open(1.5);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  // The view cube's corners turn with the camera: how far they are apart, in the cube's own dots, is how far the view turned.
  const eye = async () => (await p.locator(".cube svg polygon").evaluateAll((faces) => faces.map((f) => f.getAttribute("points")).join(" "))).split(/[ ,]+/).map(Number);
  const turned = (a: number[], b: number[]) => (a.length === b.length ? Math.max(...a.map((x, i) => Math.abs(x - b[i]!))) : "the number of visible cube faces changed");
  // The glide slows each animation frame. A busy browser can go half a second without one.
  // The cube follows the glide, while data-eye only records explicit view commands.
  const still = async () => {
    for (let was = await eye(), steady = 0, i = 0; i < 40; i++) {
      await frames(p);
      const now = await eye();
      const change = turned(now, was);
      if (typeof change === "number" && change < 0.05) {
        if (++steady === 3) return now;
      } else {
        was = now;
        steady = 0;
      }
    }
    throw new Error("the view never stopped turning");
  };
  const box = (await p.locator(".view canvas").boundingBox())!;
  const mid = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const cdp = await p.context().newCDPSession(p);
  const pointer = (type: string, x: number, y: number, pointerType: "mouse" | "pen", buttons: number) =>
    cdp.send("Input.dispatchMouseEvent", { type: type as "mouseMoved", x, y, pointerType, button: buttons || type !== "mouseMoved" ? "left" : "none", buttons, clickCount: type === "mouseMoved" ? 0 : 1 });
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: { x: number; y: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at });

  for (const kind of ["mouse", "pen", "touch"] as const) {
    const before = await still();
    if (kind === "touch") {
      await touch("touchStart", [mid]);
      for (const dx of [40, 90, 140]) await touch("touchMove", [{ x: mid.x + dx, y: mid.y }]);
      await touch("touchMove", [{ x: -30, y: mid.y }]);
      await touch("touchEnd", []);
    } else {
      await pointer("mouseMoved", mid.x, mid.y, kind, 0);
      await pointer("mousePressed", mid.x, mid.y, kind, 1);
      for (const dx of [40, 90, 140]) await pointer("mouseMoved", mid.x + dx, mid.y, kind, 1);
      await pointer("mouseMoved", -30, mid.y, kind, 1); // out past the window's edge
      await pointer("mouseReleased", -30, mid.y, kind, 0);
    }
    const let_go = await still();
    const drag = turned(let_go, before);
    assert.ok(typeof drag === "string" || drag > 1, `${kind}: the drag turned the view`);
    for (const dx of [-120, -40, 60, 150]) await pointer("mouseMoved", mid.x + dx, mid.y + 40, kind === "touch" ? "mouse" : kind, 0);
    const moved = turned(await still(), let_go);
    if (typeof moved === "string") assert.fail(`${kind}: with nothing held down, ${moved}`);
    assert.ok(moved < 0.5, `${kind}: with nothing held down the view stays, and it moved ${moved.toFixed(2)}`);
  }

  const picture = () => p.evaluate(() => {
    const area = document.querySelector<HTMLElement>(".view")!, c = area.querySelector("canvas")!;
    const r = c.getBoundingClientRect();
    return { drawn: [c.width, c.height], shown: [r.width, r.height], area: [area.clientWidth, area.clientHeight], ratio: window.devicePixelRatio };
  });
  for (const size of [{ width: 1400, height: 900 }, { width: 1100, height: 760 }]) {
    await p.setViewportSize(size);
    await frames(p);
    await p.waitForTimeout(300);
    const at = await picture();
    assert.equal(at.ratio, 1.5);
    for (const k of [0, 1]) {
      assert.ok(Math.abs(at.shown[k]! - at.area[k]!) <= 2, `fills its area: ${JSON.stringify(at)}`);
      assert.ok(Math.abs(at.drawn[k]! - at.shown[k]! * 1.5) <= 2, `a dot of the picture for each dot of the screen: ${JSON.stringify(at)}`);
    }
  }
  assert.deepEqual(errors, []);
  await p.close();
});
