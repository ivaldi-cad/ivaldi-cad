// The new screen's mouse, touch pad and keys on the 3D view (step S3, first half), also when they come before the view has drawn
// its next picture (step S13). The wheel and the touch pad are the browser's own events; no real touch pad is used.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { sketchTools } from "@gerarden-cad/core";
import { block, box, done, drag, errors, frames, near, open, openFile, person, plate, size, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

test("the mouse and the touch pad: the left button moves nothing and says what does, the middle one slides, Shift and middle turns, two fingers slide, a wheel and a pinch zoom, and the old screen's mouse is as it was", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Mouse", [plate("Floor", [0, 0, 0.1196], 20, 10)]);
  await use(p, "files");
  // The cube turns with the view; to a tenth of its own dots, so the last digit of a sum is not a turn.
  const cam = () => p.evaluate(() => [...document.querySelectorAll(".nx .cube .cf")].map((e) => e.getAttribute("d")!.replace(/[\d.]+/g, (n) => Number(n).toFixed(1))).join());
  const shot = async () => { for (let was = "", i = 0; i < 40; i++) { const now = await p.evaluate(() => document.querySelector<HTMLCanvasElement>(".view canvas")!.toDataURL()); if (now === was) return now; was = now; await p.waitForTimeout(120); } throw new Error("the view never came to rest"); };
  const mid = { x: 600, y: 420 }, hold = async (button: "left" | "middle", dx: number) => { await p.mouse.move(mid.x, mid.y); await p.mouse.down({ button }); await p.mouse.move(mid.x + dx / 2, mid.y); await p.mouse.move(mid.x + dx, mid.y); await p.mouse.up({ button }); };
  await shot(); // the way to the first framing ends
  let pic = "", turn = "";
  const after_ = async (moved: boolean, turned: boolean, what: string) => { const now = await shot(), t = await cam(); assert.equal(now !== pic, moved, `${what}: the picture ${moved ? "moves" : "stays"}`); assert.equal(t !== turn, turned, `${what}: the view ${turned ? "turns" : "does not turn"}`); pic = now; turn = t; };
  await p.mouse.move(5, 5);
  pic = await shot(); turn = await cam();
  await hold("left", 90);
  await p.mouse.move(5, 5);
  await after_(false, false, "a left drag");
  assert.match((await p.locator(".nx .word").textContent())!, /drag the cube.*arrow keys.*middle button.*touch pad/);
  await hold("middle", 90);
  await p.mouse.move(5, 5);
  await after_(true, false, "a middle drag");
  await p.keyboard.down("Shift");
  await hold("middle", 90);
  await p.keyboard.up("Shift");
  await p.mouse.move(5, 5);
  await after_(true, true, "Shift and a middle drag");
  const wheel = (o: { deltaX?: number; deltaY: number; wheelDeltaY: number; ctrlKey?: boolean }) => p.locator(".view canvas").evaluate((c, o) => { c.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 600, clientY: 420, ...o })); }, o);
  const wide = () => p.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>(".view canvas")!, d = document.createElement("canvas"), g = d.getContext("2d")!; d.width = c.width; d.height = c.height; g.drawImage(c, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data; let l = 1e9, r = -1; for (let i = 3; i < px.length; i += 4) if (px[i]! > 40) { const x = (i >> 2) % c.width; l = Math.min(l, x); r = Math.max(r, x); } return r - l; });
  await p.keyboard.press("F6");
  pic = await shot(); turn = await cam();
  let w = await wide();
  await wheel({ deltaX: 12, deltaY: 31, wheelDeltaY: -93 });
  await after_(true, false, "two fingers");
  near(await wide(), w, 6, "two fingers slide it without zooming");
  await p.waitForTimeout(400);
  await wheel({ deltaY: -100, wheelDeltaY: 120 });
  await after_(true, false, "a wheel notch");
  assert.ok((await wide()) > w + 6, "a wheel notch zooms in");
  w = await wide();
  await wheel({ deltaY: -7, wheelDeltaY: 21, ctrlKey: true });
  await after_(true, false, "a pinch");
  assert.ok((await wide()) > w + 6, "a pinch zooms in");

  // The arrow keys turn it when the view has the focus, and so does dragging the cube.
  await p.locator(".view canvas").focus();
  await p.keyboard.press("ArrowRight");
  await after_(true, true, "an arrow key");
  const cube = await box(p, ".nx .cube");
  await drag(p, { x: cube.x + 48, y: cube.y + 48 }, 30, 0);
  await p.mouse.move(5, 5);
  await after_(true, true, "the cube, dragged");
  await p.locator('.cube [data-side="top"]').click();
  assert.equal(await p.locator(".view").getAttribute("data-eye"), "0.000,0.000,1.000", "a click on a side looks from there");

  // The old screen: the left button turns, as it always did.
  await use(p, "oldscreen");
  await p.getByRole("button", { name: "Iso", exact: true }).click();
  await p.mouse.move(5, 5);
  const oldCube = () => p.locator(".cube svg polygon").evaluateAll((f) => f.map((e) => e.getAttribute("points")).join());
  // A zoom shows at once, with the pointer held still (it waited for the next move of the pointer).
  const c = await box(p, ".view canvas");
  await p.mouse.move(c.x + 60, c.y + 60);
  const unzoomed = await shot();
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(300);
  assert.notEqual(await shot(), unzoomed, "a wheel notch shows at once in the old screen too");
  const was = await oldCube();
  await drag(p, { x: c.x + c.width / 2, y: c.y + c.height / 2 }, 90, 0);
  await shot();
  assert.notEqual(await oldCube(), was, "a left drag turns the old screen's view");
  await who.close();
});

interface Quick { pictures: number; hold: (on: boolean) => Promise<void> }
/** A page whose next picture can be held back: a hand quicker than the screen, every time and not one time in three. It counts the pictures the view draws. */
async function quick() {
  const who = await person();
  await who.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window), waits: FrameRequestCallback[] = [], clear = WebGL2RenderingContext.prototype.clear;
    let held = false;
    window.requestAnimationFrame = (f) => (held ? waits.push(f) : next(f));
    // A picture that was on its way already is let through first.
    const w = Object.assign(window, { pictures: 0, hold: (on: boolean) => new Promise((done) => { held = on; if (!on) for (const f of waits.splice(0)) next(f); next(() => next(done)); }) });
    WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, what: number) { w.pictures++; clear.call(this, what); };
  });
  const p = await open(who);
  return { who, p, hold: (on: boolean) => p.evaluate((on) => (window as unknown as Quick).hold(on), on), pictures: () => p.evaluate(() => (window as unknown as Quick).pictures) };
}

test("keys typed right after R are all heard, before the view has drawn its next picture (step S13)", async () => {
  const { who, p, hold } = await quick();
  await p.keyboard.press("Control+n");
  await p.getByRole("form", { name: "New design" }).waitFor();
  for (const [i, t] of ["Shop Stock", "Quick keys", "Quick keys"].entries()) { if (i) await p.keyboard.press("Tab"); await p.keyboard.type(t); }
  await p.keyboard.press("Enter");
  await p.locator(".doc b").getByText("Quick keys", { exact: true }).waitFor();
  await frames(p);
  await hold(true);
  await p.keyboard.press("r");
  for (const [across, up] of [["3", "2"], ["4", "5"]]) { await p.keyboard.type(across!); await p.keyboard.press("Tab"); await p.keyboard.type(up!); await p.keyboard.press("Enter"); }
  await hold(false);
  await frames(p);
  await p.keyboard.press("Escape"); // the rectangle out of the hand: its corner and its sizes stand beside it
  const boxes = await p.locator(".floats .sz").evaluateAll((all) => Object.fromEntries(all.map((e) => [e.getAttribute("aria-label"), (e as HTMLInputElement).value])));
  assert.deepEqual(boxes, { Width: "4", Height: "5", "Place X": "3", "Place Y": "2" });
  await who.close();
});

test("a line can be clicked as soon as it is seen: a sketch that opens stands in its place at once, and the view draws one picture for it, and none while nothing changes (step S13)", async () => {
  const { who, p, hold, pictures } = await quick();
  const K = sketchTools, top = K.circle(K.rectangle(K.newSketch("Top", "top", [0, 0, 1], true), [1, 1], [3, 2]).sketch, [4.5, 2], [5, 2]).sketch;
  await openFile(p, "Quick click", [...block("Block", 6, 4, 1), top]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await done(p, 3);
  await p.mouse.move(5, 5);
  let still = -1;
  for (let i = 0, now; i < 20 && (now = await pictures()) !== still; i++) { still = now; await p.waitForTimeout(300); } // what still settles
  await p.waitForTimeout(500);
  assert.equal(await pictures(), still, "nothing is drawn while nothing changes");
  await hold(true);
  await p.locator('.rule [data-step="Top"]').dispatchEvent("dblclick");
  const line = () => p.locator(".over .shape.closed").first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom }; });
  const seen = await line();
  await p.mouse.click(seen.x, seen.y);
  const width = await size(p, "Width").count();
  await hold(false);
  await frames(p);
  assert.deepEqual(await line(), seen, "the line stays where it was seen");
  assert.equal(width, 1, "the rectangle is picked, not the circle drawn last");
  await p.waitForTimeout(500);
  assert.equal(await pictures(), still + 1, "the page it turned to is one picture");
  await who.close();
});
