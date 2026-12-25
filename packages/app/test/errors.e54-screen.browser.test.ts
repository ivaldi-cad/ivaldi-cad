// Step 2.41, row E54: a window moved between a 100 and a 150 percent screen stays sharp, with no click and no drawing at rest.
// Both screens. The browser is told of the other screen; no real second screen is used.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { errors, frames, open, person, SIZES } from "./next.page.ts";

after(() => assert.deepEqual(errors, []));
const REST = 1500; // CAD: milliseconds in which a glide, a late frame and anything else still settling run out

for (const screen of ["old", "new"] as const) test(`E54: a window moved to a 150 percent screen and back while open draws the view sharp by itself, points true within 2 dots, and then draws nothing (${screen} screen)`, async (t) => {
  const who = await person(), p = await open(who, `?screen=${screen}`);
  t.after(() => who.close());
  await p.evaluate(() => {
    const w = window as unknown as { draws: number }, C = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    w.draws = 0;
    for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const was = C[f]!;
      C[f] = function (this: unknown, ...a: unknown[]) { w.draws++; return was.apply(this, a); };
    }
  });
  const draws = () => p.evaluate(() => (window as unknown as { draws: number }).draws);
  const atRest = async (when: string) => { await p.waitForTimeout(REST); const n = await draws(); await p.waitForTimeout(REST); assert.equal(await draws(), n, `nothing is drawn while nothing changes, ${when}`); };
  const cdp = await who.newCDPSession(p);
  const moveTo = async (deviceScaleFactor: number, size: { width: number; height: number }) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor, mobile: false });
    await p.waitForFunction((r) => window.devicePixelRatio === r, deviceScaleFactor);
    for (let i = 0; i < 3; i++) await frames(p);
  };
  /** The picture's dots, those the screen has in its place, the share of them that is painted, and where the piece begins half way up, on the page. */
  const picture = () => p.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".view canvas")!, r = c.getBoundingClientRect(), flat = document.createElement("canvas");
    [flat.width, flat.height] = [c.width, c.height];
    const g = flat.getContext("2d")!;
    g.drawImage(c, 0, 0);
    let painted = 0;
    const dots = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < dots.length; i += 4) if (dots[i]) painted++;
    const row = Math.floor(c.height / 2);
    let x = 0;
    while (x < c.width && !dots[4 * (row * c.width + x) + 3]) x++;
    return { from: { x: r.left + x / window.devicePixelRatio, y: r.top + (row + 0.5) / window.devicePixelRatio }, drawn: [c.width, c.height], screen: [r.width, r.height].map((x) => Math.floor(x * window.devicePixelRatio)), painted: painted / (c.width * c.height) };
  });
  const pointed = async (x: number, y: number) => { await p.mouse.move(x, y); await frames(p); return p.locator(".view").getAttribute("data-pointed"); };
  const [size, smaller] = [SIZES[0]!, { width: 1100, height: 700 }];
  await p.mouse.move(2, 2);
  await atRest("to begin with");
  const first = await picture();
  assert.deepEqual(first.drawn, first.screen);
  assert.ok(first.painted > 0.02, `the piece is in the picture: ${first.painted}`);

  // The same window on the other screen first: the view keeps its size there, so nothing but the screen tells of the change.
  for (const [scale, at] of [[1.5, size], [1, size], [1.5, smaller], [1, size]] as const) {
    const when = `at ${scale * 100} percent, ${at.width} wide`, n = await draws();
    await moveTo(scale, at);
    const now = await picture();
    for (const k of [0, 1]) assert.ok(Math.abs(now.drawn[k]! - now.screen[k]!) <= 1, `a dot of the picture for each dot of the screen ${when}: ${JSON.stringify(now)}`);
    assert.ok(await draws() > n, `drawn again ${when}`);
    // Within a tenth: an edge line is one dot wide on either screen, so it covers less of the finer one.
    if (at === size) assert.ok(Math.abs(now.painted / first.painted - 1) < 0.1, `the same picture ${when}: ${now.painted} painted, and ${first.painted} at first`);
    assert.ok(await pointed(now.from.x + 2, now.from.y), `the pointer finds the piece where the picture shows it ${when}`);
    assert.equal(await pointed(now.from.x - 2, now.from.y), "", `and nothing beside it ${when}`);
    await p.mouse.move(2, 2);
    if (scale === 1.5) await atRest(when);
  }

  // A view that is not on show has no size to be drawn at. It waits, and is sharp when it shows again.
  const show = (display: string) => p.evaluate((d) => { document.querySelector<HTMLElement>(".view")!.style.display = d; }, display);
  await show("none");
  await moveTo(1.5, size);
  await atRest("with no view on show");
  await show("");
  for (let i = 0; i < 3; i++) await frames(p);
  const back = await picture();
  for (const k of [0, 1]) assert.ok(Math.abs(back.drawn[k]! - back.screen[k]!) <= 1, `sharp when it shows again: ${JSON.stringify(back)}`);
});
