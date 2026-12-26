// The app in a real browser (Playwright's Chromium, headless, 3D drawn in
// software): every design opens with every check passing and no errors, and
// the view, lists, section, explode and measure do what they say. Images are
// compared before and after each action, so a tool that silently does
// nothing fails here.
import { test, before, after } from "node:test";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { start, designs } from "../../server/src/server.ts";
import { buildApp } from "../build.mjs";
import { buildModel } from "../src/model.ts";
import { working } from "./working.ts";
import { fraction, SCHEMA, shownName, sketchTools as T } from "@gerarden-cad/core";

let server: http.Server, browser: Browser, url = "";
const errors: string[] = [];

before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); });

// Every page opens with reduced motion: the Explode button's first-use pulse and the buttons' colour fades sit over the
// view, and a picture taken mid-fade would differ from one taken after. The explode plays the same either way (Gorilla Tables).
// Explode is marked used on this computer (its first-use highlight sits in the view's picture too), except where a test asks
// for a fresh computer to see the highlight.
async function open(design = 0, fresh = false): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  if (!fresh) await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  // The app never copies a framebuffer onto itself: if it ever does, that is an error here, said in its own words.
  await p.addInitScript(() => {
    const blit = WebGL2RenderingContext.prototype.blitFramebuffer;
    WebGL2RenderingContext.prototype.blitFramebuffer = function (this: WebGL2RenderingContext, ...a: Parameters<typeof blit>) {
      if (this.getParameter(this.READ_FRAMEBUFFER_BINDING) === this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) console.error("Ivaldi CAD: the app copied a framebuffer onto itself");
      return blit.apply(this, a);
    };
  });
  p.on("console", (m) => {
    // Software WebGL notes that reading pixels back stalls; that is the test's own screenshots. And about one page in
    // twelve with X-ray or show-only, Chromium's own software GL reports a "Blit feedback loop" from a copy it makes
    // itself (9 Dec: 24 pages watched, the app made no framebuffer copy at all when it fired); a copy by the app is
    // caught above, so only Chromium's is set aside.
    if ((m.type() === "error" || m.type() === "warning") && !/GL Driver Message .*Performance/.test(m.text())
      && !/^\[\.WebGL-0x[0-9a-f]+\] GL_INVALID_OPERATION: glBlitFramebuffer: Blit feedback loop: the read and draw framebuffers are the same\.$/.test(m.text())) errors.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForSelector(".badge");
  if (design) {
    await p.getByLabel("Design").selectOption(String(design));
    // Parts and weight both: two designs can have the same count (the king picket bed and Client C's bar have 68 each).
    const m = buildModel(designs()[design]!.design);
    await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`);
  }
  return p;
}
/** The 3D view as an image, after the next frame is drawn. */
async function shot(p: Page): Promise<Buffer> {
  await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  return p.locator(".view canvas").screenshot();
}
/** What is wrong with where the readout is: off the view, hidden (24 Dec 2026: the ribbon cut it off), or over a control or the solids' own lines. */
const misplaced = (p: Page) => p.locator(".readout").evaluate((e: HTMLElement) => {
  const r = e.getBoundingClientRect(), v = document.querySelector(".view")!.getBoundingClientRect();
  e.style.pointerEvents = "auto"; // clicks go through it, and so would elementFromPoint
  const seen = [r.left + 3, r.right - 3].every((x) => document.elementFromPoint(x, (r.top + r.bottom) / 2) === e);
  e.style.pointerEvents = "";
  const under = [...document.querySelectorAll("button, select, input, .views, .solid-readout")].filter((o) => {
    const b = o.getBoundingClientRect();
    return o.checkVisibility() && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
  });
  return [...(r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom ? [] : ["off the view"]), ...(seen ? [] : ["hidden"]), ...under.map((o) => `over ${o.textContent || o.className}`)];
});
/** Share of pixels that differ between two images of the view, read in the page itself. */
async function differ(p: Page, a: Buffer, b: Buffer): Promise<number> {
  return p.evaluate(async ([x, y]) => {
    const load = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); return i; };
    const [ia, ib] = [await load(x), await load(y)];
    const px = (i: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d")!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const [da, db] = [px(ia), px(ib)];
    let n = 0;
    for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k]! - db[k]!) + Math.abs(da[k + 1]! - db[k + 1]!) + Math.abs(da[k + 2]! - db[k + 2]!) > 24) n++;
    return n / (da.length / 4);
  }, [a.toString("base64"), b.toString("base64")] as const);
}
/** The view is back as it was: software drawing may leave a few edge pixels differing (under 0.1%). */
const SAME = 0.001;
/** A real change moves at least 0.5% of the view. */
const CHANGED = 0.005;
const noErrors = () => { assert.deepEqual(errors, []); };
/** Share of the view's pixels that are neutral grey at shadow depth (0.4 to 0.66): the shadow on the floor. */
async function shadow(p: Page, a: Buffer): Promise<number> {
  return p.evaluate(async (x) => {
    const i = new Image(); i.src = `data:image/png;base64,${x}`; await i.decode();
    const c = document.createElement("canvas"); c.width = i.width; c.height = i.height;
    const g = c.getContext("2d")!; g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, i.width, i.height).data;
    let n = 0;
    for (let k = 0; k < d.length; k += 4) {
      const max = Math.max(d[k]!, d[k + 1]!, d[k + 2]!) / 255, min = Math.min(d[k]!, d[k + 1]!, d[k + 2]!) / 255;
      if (max - min < 0.05 && max >= 0.4 && max <= 0.66) n++;
    }
    return n / (d.length / 4);
  }, a.toString("base64"));
}
/** Share of the view's pixels that read as satin gold: gold hue (33 to 50 degrees), saturated (pine is paler, under 0.4), neither dark nor washed out. Walnut is redder (about 22 degrees). */
async function gold(p: Page, a: Buffer): Promise<number> {
  return p.evaluate(async (x) => {
    const i = new Image(); i.src = `data:image/png;base64,${x}`; await i.decode();
    const c = document.createElement("canvas"); c.width = i.width; c.height = i.height;
    const g = c.getContext("2d")!; g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, i.width, i.height).data;
    let n = 0;
    for (let k = 0; k < d.length; k += 4) {
      if (d[k + 3]! < 200) continue;
      const r = d[k]! / 255, gg = d[k + 1]! / 255, b = d[k + 2]! / 255;
      const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
      if (max < 0.4 || max > 0.9 || (max - min) / max < 0.42 || max !== r) continue;
      const hue = 60 * (gg - b) / (max - min);
      if (hue >= 33 && hue <= 50) n++;
    }
    return n / (d.length / 4);
  }, a.toString("base64"));
}

// What a design may still fail: nothing since chunk 5e wrote R68 (door and drawer travel).
// Client E's vanity wall: every check passes since its shelf ledgers came (Dave, 2026-12-10).
const STILL_OPEN: Record<string, string[]> = {};

test("every design opens with its parts, every check passing, the 3D drawn and no errors (the console too, R68 included since 5e)", async () => {
  const all = designs();
  assert.deepEqual(all.map((d) => (d.design as { template: string }).template), ["bed.picket@1", "bed.picket@1", "bed.platform@1", "bed.platform@1", "case.console@1", "table.conference@1", "case.console@1", "case.bar@1", "case.console@1", "case.console@1", "case.console@1", "table.leg@1", "table.leg@1", "table.leg@1"]);
  for (let i = 0; i < all.length; i++) {
    const p = await open(i);
    const m = buildModel(all[i]!.design);
    assert.match((await p.textContent(".meta"))!, new RegExp(`^${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`));
    const left = STILL_OPEN[all[i]!.name]?.length ?? 0;
    assert.equal(await p.textContent(".badge"), left ? `${left} check${left === 1 ? "" : "s"} failing` : "every check passes", all[i]!.name);
    assert.equal(await p.locator(".note").count(), 0, "WebGL is drawing");
    assert.ok((await shot(p)).length > 20000, "the view is not blank");
    await p.close();
  }
  noErrors();
});

test("Iso stands on the customer's side: a bed seen from its foot (Y beyond the bed), a console from its front (Y below 0)", async () => {
  const all = designs();
  for (const i of [0, all.length - 1]) {
    const p = await open(i);
    const m = buildModel(all[i]!.design);
    const eye = (await p.locator(".view").getAttribute("data-eye"))!.split(",").map(Number);
    assert.equal(eye.length, 3, all[i]!.name);
    // data-eye is the direction from the piece's centre to the camera.
    if (m.side === "front") assert.ok(eye[1]! < -0.5, `${all[i]!.name}: the camera is in front (${eye})`);
    else assert.ok(eye[1]! > 0.5, `${all[i]!.name}: the camera is at the foot (${eye})`);
    assert.ok(eye[2]! > 0.3, `${all[i]!.name}: looking down a little (${eye})`);
    await p.close();
  }
  noErrors();
});

test("the Checks tab lists every check, none failing or skipped", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const states = await p.locator(".checks .state").allTextContents();
  assert.equal(states.length, buildModel(designs()[0]!.design).checks.length);
  assert.ok(states.every((s) => s === "PASS" || s === "N/A"), states.join(" "));
  await p.close();
  noErrors();
});

test("the console's Checks tab lists every check: all PASS or N/A (R68 written in chunk 5e)", async () => {
  const i = designs().findIndex((d) => (d.design as { template: string }).template === "case.console@1");
  const p = await open(i);
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const states = await p.locator(".checks .state").allTextContents();
  const m = buildModel(designs()[i]!.design);
  assert.equal(states.length, m.checks.length);
  const odd = m.checks.filter((c) => c.state !== "PASS" && c.state !== "N/A").map((c) => `${c.rule} ${c.state}`);
  assert.deepEqual(odd, (STILL_OPEN[designs()[i]!.name] ?? []).map((r) => `${r} SKIP`));
  assert.equal(states.filter((s) => s !== "PASS" && s !== "N/A").join(" "), "");
  await p.close();
  noErrors();
});

test("clicking a part in the parts list shows what it is and marks it in 3D", async () => {
  const p = await open();
  const before = await shot(p);
  const m = buildModel(designs()[0]!.design);
  const part = m.parts.find((x) => x.shape === "linear")!;
  await p.getByRole("tab", { name: "Parts" }).click();
  await p.locator("table.list tbody tr", { hasText: part.name }).first().click();
  assert.equal(await p.locator("table.props tr", { hasText: "Name" }).locator("td").textContent(), part.name);
  // The mark on one thin rail is about 0.3% of the picture: more than SAME, less than CHANGED. Until UI step 4 this passed
  // on CHANGED only because the list line's hover outlived the list (no mouseleave when the Parts tab closes), leaving the
  // rest of the bed as glass; the part's button now clears its hover when it goes (blur).
  assert.ok(await differ(p, await shot(p), before) > SAME, "the part is marked in 3D");
  await p.close();
  noErrors();
});

test("pointing at a cut-list line shows its parts in 3D, and moving off puts the view back", async () => {
  const p = await open();
  await p.getByRole("tab", { name: "Cut list" }).click();
  const m = buildModel(designs()[0]!.design);
  const lines = m.cut.steel.length + m.cut.straps.length + m.cut.laser.length + m.cut.wood.length + m.cut.hardware.length;
  assert.equal(await p.locator("aside table.list tbody tr").count(), lines);
  await p.mouse.move(5, 5);
  const plain = await shot(p);
  await p.locator("aside table.list tbody tr").first().hover();
  assert.ok(await differ(p, await shot(p), plain) > CHANGED, "the line's parts stand out");
  await p.mouse.move(5, 5);
  assert.ok(await differ(p, await shot(p), plain) < SAME, "back as it was");
  await p.close();
  noErrors();
});

test("the six standard views each show the bed from a different side", async () => {
  const p = await open();
  const seen: Buffer[] = [];
  for (const v of ["Iso", "Front", "Back", "Left", "Right", "Top"]) {
    await p.getByRole("button", { name: v, exact: true }).click();
    const s = await shot(p);
    for (const x of seen) assert.ok(await differ(p, x, s) > CHANGED, `${v} looks like another view`);
    seen.push(s);
  }
  await p.close();
  noErrors();
});

test("section, explode and show-only each change the view, and undoing them puts it back", async () => {
  const p = await open();
  const plain = await shot(p);
  await p.getByLabel("Section", { exact: true }).selectOption("x");
  const cut = await shot(p);
  assert.ok(await differ(p, cut, plain) > CHANGED, "section across X");
  await p.getByLabel("Section position").fill("0.3");
  assert.ok(await differ(p, await shot(p), cut) > CHANGED, "moving the section plane");
  await p.getByLabel("Section", { exact: true }).selectOption("");
  assert.ok(await differ(p, await shot(p), plain) < SAME, "section off");
  await p.getByLabel("Explode amount").fill("1");
  assert.ok(await differ(p, await shot(p), plain) > CHANGED, "exploded");
  await p.getByLabel("Explode amount").fill("0");
  const back = await differ(p, await shot(p), plain);
  assert.ok(back < SAME, `back together: ${(back * 100).toFixed(3)}% of pixels differ`);
  const opts = await p.getByLabel("Show").locator("option").allTextContents();
  assert.ok(opts.length > 2, opts.join("; "));
  await p.getByLabel("Show").selectOption({ index: 1 });
  assert.ok(await differ(p, await shot(p), plain) > CHANGED, opts[1]!);
  await p.getByLabel("Show").selectOption("");
  assert.ok(await differ(p, await shot(p), plain) < SAME, "show everything");
  await p.close();
  noErrors();
});

test("measure gives the distance between two clicked points, in fractions and decimals", async () => {
  const p = await open();
  await p.getByRole("button", { name: "Top", exact: true }).click();
  await p.getByRole("button", { name: "Measure" }).click();
  assert.equal(await p.textContent(".readout"), "Click a first point");
  assert.deepEqual(await misplaced(p), []);
  await shot(p);
  const b = (await p.locator(".view canvas").boundingBox())!;
  await p.mouse.click(b.x + b.width * 0.45, b.y + b.height * 0.5);
  await p.locator(".readout", { hasText: "Click a second point" }).waitFor({ timeout: 5000 });
  await p.mouse.click(b.x + b.width * 0.55, b.y + b.height * 0.5);
  await p.locator(".readout", { hasText: ";" }).waitFor({ timeout: 5000 });
  const r = (await p.textContent(".readout"))!;
  const m = /^(\S+) \(X (\S+), Y (\S+), Z (\S+)\); (\d+\.\d{4})$/.exec(r);
  assert.ok(m, r);
  // Two points on the same slat top, straight across in the top view: all of it is X.
  assert.equal(m[3], "0"); assert.equal(m[4], "0");
  assert.equal(m[1], m[2]);
  assert.ok(Number(m[5]) > 5 && Number(m[5]) < 40, r);
  await p.close();
  noErrors();
});

test("Quick view shows the piece in its finish, by keyboard too, and Working view puts the working picture back", async () => {
  const p = await open(); // Codey's king, satin gold powder coat
  const work = p.getByRole("button", { name: "Working view" });
  const quick = p.getByRole("button", { name: "Quick view" });
  assert.equal(await work.getAttribute("aria-pressed"), "true");
  assert.equal(await quick.getAttribute("aria-pressed"), "false");
  const plain = await shot(p);
  // The app makes the studio light and builds the quick view's shaders as soon as the page is idle, so the switch itself
  // builds nothing: that is what makes it quick on a real graphics card (about a tenth of a second on the office laptop's
  // Intel graphics). Software drawing here is slow and uneven, so its clock only gets a loose bound.
  await p.locator(".view[data-quick-ready]").waitFor();
  const programs = await p.locator(".view").getAttribute("data-programs");
  const ms = await p.evaluate(() => new Promise<number>((ok) => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent === "Quick view")!;
    const t = performance.now();
    b.click();
    requestAnimationFrame(() => requestAnimationFrame(() => ok(performance.now() - t)));
  }));
  assert.equal(await quick.getAttribute("aria-pressed"), "true");
  const q = await shot(p);
  const changed = await differ(p, q, plain);
  assert.ok(changed > 0.05, `quick view changes ${(changed * 100).toFixed(2)}% of the view`);
  assert.equal(await p.locator(".view").getAttribute("data-programs"), programs, "no shader built at the switch");
  assert.ok(ms < 3000, `quick view took ${ms.toFixed(0)} ms to switch in software drawing`);
  const g = await gold(p, q);
  assert.ok(g > 0.03, `${(g * 100).toFixed(2)}% of the view reads as satin gold`);
  const [sq, sw] = [await shadow(p, q), await shadow(p, plain)];
  assert.ok(sq > 0.015 && sw < 0.005, `shadow on the floor: ${(sq * 100).toFixed(2)}% of the view in quick view, ${(sw * 100).toFixed(2)}% in the working view`);
  // By keyboard: Enter on Working view, Space on Quick view.
  await work.focus();
  await p.keyboard.press("Enter");
  assert.equal(await work.getAttribute("aria-pressed"), "true");
  const back = await differ(p, await shot(p), plain);
  assert.ok(back < SAME, `working view back: ${(back * 100).toFixed(3)}% of pixels differ`);
  await quick.focus();
  await p.keyboard.press("Space");
  assert.equal(await quick.getAttribute("aria-pressed"), "true", "Space works too");
  await p.close();
  noErrors();
});

test("Quick view keeps working: a new design, section and explode, then back", async () => {
  const p = await open();
  await p.getByRole("button", { name: "Quick view" }).click();
  const king = await shot(p);
  await p.getByLabel("Design").selectOption("2"); // the platform king, matte black and walnut
  await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), ((m) => `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`)(buildModel(designs()[2]!.design)));
  const platform = await shot(p);
  assert.ok(await differ(p, platform, king) > CHANGED, "the new design is drawn");
  assert.ok(await gold(p, platform) < 0.002, "no gold on a black bed");
  await p.getByLabel("Explode amount").fill("1");
  assert.ok(await differ(p, await shot(p), platform) > CHANGED, "exploded");
  await p.getByLabel("Explode amount").fill("0");
  await p.getByLabel("Section", { exact: true }).selectOption("x");
  assert.ok(await differ(p, await shot(p), platform) > CHANGED, "section");
  await p.getByLabel("Section", { exact: true }).selectOption("");
  assert.ok(await differ(p, await shot(p), platform) < SAME, "section off and together again");
  await p.close();
  noErrors();
});

test("the header wears the Ivaldi CAD by Ergane Group mark (brand B), the tab has its icon, and nothing is fetched from outside this computer", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const outside: string[] = [];
  p.on("request", (r) => { if (!r.url().startsWith(url) && !r.url().startsWith("data:")) outside.push(r.url()); });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForSelector(".badge");
  assert.equal(await p.locator("header .brand .word").textContent(), "Ivaldi CAD");
  assert.equal(await p.locator("header .brand .by").textContent(), "by Ergane Group");
  const box = await p.locator("header .brand svg.mark").boundingBox();
  assert.ok(box && box.width >= 20 && box.width <= 32 && Math.abs(box.width - box.height) < 1, `the icon is drawn, small and square: ${JSON.stringify(box)}`);
  // Gerarden blue (#15B0DE) on the header's bottom rule, as the brand sheet says.
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("header")!).borderBottomColor), "rgb(21, 176, 222)");
  const icon = await p.evaluate(() => (document.querySelector('link[rel="icon"]') as HTMLLinkElement | null)?.href ?? "");
  const r = await p.request.get(icon);
  assert.equal(r.status(), 200);
  assert.match(r.headers()["content-type"] ?? "", /image\/svg\+xml/);
  assert.deepEqual(outside, [], "the app runs on the shop PC with no internet: no web fonts, nothing from outside");
  const dir = path.resolve(import.meta.dirname, "../../../out/brand");
  fs.mkdirSync(dir, { recursive: true });
  await p.locator("header").screenshot({ path: path.join(dir, "app-header.png") });
  await p.close();
  noErrors();
});

test("while the first design loads and builds, a splash card shows the mark and says so; it never covers a control, fetches nothing from outside, and is gone once the piece is drawn", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const outside: string[] = [];
  p.on("request", (r) => { if (!r.url().startsWith(url) && !r.url().startsWith("data:")) outside.push(r.url()); });
  p.on("pageerror", (e) => errors.push(String(e)));
  // Hold the design list back, so the splash stays up long enough to look at.
  let release!: () => void;
  const gate = new Promise<void>((ok) => { release = ok; });
  await p.route("**/api/designs", async (r) => { await gate; await r.continue(); });
  await p.goto(url);
  const splash = p.locator(".view .splash");
  await splash.waitFor();
  assert.equal(await splash.getAttribute("role"), "status");
  assert.equal(await splash.locator(".word").textContent(), "Ivaldi CAD");
  assert.equal(await splash.locator(".by").textContent(), "by Ergane Group");
  assert.ok(await splash.locator("svg.mark").isVisible(), "the mark is drawn");
  assert.match((await splash.locator(".line").textContent()) ?? "", /design/i);
  // Out of the way: clicks pass through it, and it overlaps none of the view's controls.
  assert.equal(await splash.evaluate((e) => getComputedStyle(e).pointerEvents), "none");
  const box = (await splash.boundingBox())!;
  for (const sel of [".views", ".toolbar", ".nav", "header"]) {
    const o = (await p.locator(sel).boundingBox())!;
    const overlap = box.x < o.x + o.width && o.x < box.x + box.width && box.y < o.y + o.height && o.y < box.y + box.height;
    assert.ok(!overlap, `the splash covers ${sel}`);
  }
  const dir = path.resolve(import.meta.dirname, "../../../out/brand");
  fs.mkdirSync(dir, { recursive: true });
  await p.screenshot({ path: path.join(dir, "splash.png") });
  release();
  await p.waitForSelector(".badge");
  assert.equal(await p.locator(".splash").count(), 0, "gone once the piece is built");
  assert.deepEqual(outside, [], "nothing from outside this computer");
  await p.close();
  noErrors();
});

test("the two rooms the steel reflects are drawn small, so opening a design does not freeze a page with no graphics card", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => {
    const cubes: number[] = (window as unknown as { cubes: number[] }).cubes = [];
    const make = WebGL2RenderingContext.prototype.texImage2D as (...a: unknown[]) => void;
    WebGL2RenderingContext.prototype.texImage2D = function (this: WebGL2RenderingContext, ...a: unknown[]) {
      // One face of each, full size; three.js also keeps an empty one of 1 pixel.
      if (a[0] === this.TEXTURE_CUBE_MAP_POSITIVE_X && a[1] === 0 && a[3] !== 1) cubes.push(a[3] as number);
      return make.apply(this, a);
    };
  });
  await p.goto(url);
  await p.waitForSelector(".view[data-quick-ready=yes]");
  // The working room and the quick view's studio, each a drawing of the room and the reflection made from it.
  assert.deepEqual(await p.evaluate(() => (window as unknown as { cubes: number[] }).cubes), [128, 128, 128, 128]);
  await p.close();
});

test("Codey's king in Quick view at desktop size, saved for a person to look at", async () => {
  const p = await open();
  await p.getByRole("button", { name: "Quick view" }).click();
  const dir = path.resolve(import.meta.dirname, "../../../out/renders");
  fs.mkdirSync(dir, { recursive: true });
  await shot(p);
  const png = await p.screenshot({ path: path.join(dir, "quickview-codey-king.png") });
  assert.ok(png.length > 50000);
  await p.close();
  noErrors();
});

// ---- 9 Dec (Dave): Explode the Gorilla Tables way, Dark, X-ray, Sizes, pointing, keys, the cut list linked, catalogue names.

test("Explode plays the piece apart, Assemble plays it back to exactly where it was, and Stop stops it where it is (Gorilla Tables)", async () => {
  const p = await open(4, true); // the console (a top, doors, side panels and a backer), on a computer where Explode was never used
  const btn = p.locator("button.xbtn");
  assert.equal(await btn.textContent(), "Explode");
  assert.match((await btn.getAttribute("class"))!, /fresh/, "called out until first used");
  await btn.click();
  // Used once (the piece has started to move), the highlight goes; the picture to come back to is taken without it.
  await p.waitForFunction(() => !document.querySelector("button.xbtn")?.classList.contains("fresh"), undefined, { timeout: 10000 });
  await p.getByLabel("Explode amount").fill("0");
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Explode", undefined, { timeout: 45000 });
  const plain = await shot(p);
  await btn.click();
  assert.equal(await btn.textContent(), "Stop", "while it moves the button stops it");
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Assemble", undefined, { timeout: 45000 });
  assert.equal(await p.getByLabel("Explode amount").inputValue(), "1");
  assert.doesNotMatch((await btn.getAttribute("class"))!, /fresh/);
  assert.equal(await p.evaluate(() => localStorage.getItem("ivaldi.explodeUsed")), "yes");
  const apart = await shot(p);
  assert.ok(await differ(p, apart, plain) > 0.02, "apart");
  await btn.click();
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Explode", undefined, { timeout: 45000 });
  const back = await differ(p, await shot(p), plain);
  assert.ok(back < SAME, `back together where it was: ${(back * 100).toFixed(3)}% differ`);
  // Stop part way.
  await btn.click();
  await p.waitForTimeout(600);
  await btn.click();
  const mid = Number(await p.getByLabel("Explode amount").inputValue());
  assert.ok(mid > 0 && mid < 1, `stopped part way: ${mid}`);
  assert.match((await btn.textContent())!, /^(Explode|Assemble)$/);
  // The slider still works on its own, and stops a run.
  await p.getByLabel("Explode amount").fill("0");
  assert.ok(await differ(p, await shot(p), plain) < SAME, "slider back to 0");
  await p.close();
  noErrors();
});

test("the E key plays the explode; ? shows the keys and Esc closes them; typing in a box never triggers a key", async () => {
  const p = await open();
  await p.locator("button.xbtn").waitFor(); // the keys act only once the tools are drawn (slow CI)
  await p.keyboard.press("?");
  await p.getByRole("dialog", { name: "Keyboard keys" }).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await p.getByRole("dialog", { name: "Keyboard keys" }).count(), 0);
  await p.locator("body").click({ position: { x: 5, y: 5 } });
  await p.keyboard.press("e");
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Assemble", undefined, { timeout: 45000 });
  await p.keyboard.press("e");
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Explode", undefined, { timeout: 45000 });
  // A select has the focus: the key goes to it, not to the tools.
  await p.getByLabel("Section", { exact: true }).focus();
  await p.keyboard.press("e");
  await p.waitForTimeout(200);
  assert.equal(await p.locator("button.xbtn").textContent(), "Explode");
  await p.close();
  noErrors();
});

// 14 Dec 2026, red on every GitHub run: on a slow computer the explode ends in a frame or two, and E pressed the moment
// the button says Assemble played the explode again, because play() read where the piece was a frame earlier.
test("E pressed the moment the explode ends puts the piece back together (slow computers)", async () => {
  const p = await open();
  await p.locator("button.xbtn").waitFor();
  await p.locator("body").click({ position: { x: 5, y: 5 } });
  await p.evaluate(() => {
    // A slow computer: the piece has only just started to move, and the next frame is already past the end of the play.
    const frame = window.requestAnimationFrame.bind(window);
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="Explode amount"]')!;
    let late = 0, pressed = false;
    window.requestAnimationFrame = (f) => frame((t) => { if (Number(slider.value) > 0) late = 60000; f(t + late); });
    const btn = document.querySelector("button.xbtn")!;
    new MutationObserver(() => {
      if (btn.textContent === "Assemble" && !pressed) { pressed = true; window.dispatchEvent(new KeyboardEvent("keydown", { key: "e" })); }
    }).observe(btn, { childList: true, subtree: true, characterData: true });
  });
  await p.keyboard.press("e");
  await p.waitForFunction(() => document.querySelector("button.xbtn")?.textContent === "Explode", undefined, { timeout: 10000 });
  assert.equal(await p.getByLabel("Explode amount").inputValue(), "0");
  await p.close();
  noErrors();
});

// 24 Dec 2026 (step 10.2a): a button that does nothing says why.
const NOT_APART = "This piece does not come apart yet";
/** Explode and its slider, on or off, and what each says. */
const explodeTools = (p: Page) => p.evaluate(() => ['button.xbtn', 'input[aria-label="Explode amount"]'].map((s) => { const e = document.querySelector<HTMLInputElement>(s)!; return [e.disabled, e.title]; }));
const openFile = (p: Page, design: { item: string }) => p.locator("input[type=file]").setInputFiles({ name: `${design.item}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)) });

test("a piece that does not come apart: Explode and its slider are off and say why, and so does the E key", async () => {
  const p = await open(0, true);
  assert.deepEqual(await explodeTools(p), [[false, "Take the piece apart (E)"], [false, ""]]);
  await openFile(p, { schema: SCHEMA, customer: "Synthetic", job: "Explode", item: "Drawn plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Support", stock: "sheet 16ga", plane: "top", at: [0, 0, 3], w: 8, h: 6 }] } as { item: string });
  await p.waitForFunction(() => document.querySelector<HTMLButtonElement>("button.xbtn")!.disabled, undefined, { timeout: 10000 });
  assert.deepEqual(await explodeTools(p), [[true, NOT_APART], [true, NOT_APART]]);
  assert.doesNotMatch((await p.locator("button.xbtn").getAttribute("class"))!, /fresh/, "nothing to call out");
  await p.locator("body").click({ position: { x: 5, y: 5 } });
  await p.keyboard.press("e");
  await p.locator("[data-news]", { hasText: NOT_APART }).waitFor({ timeout: 5000 });
  assert.deepEqual([await p.locator("button.xbtn").textContent(), await p.getByLabel("Explode amount").inputValue()], ["Explode", "0"]);
  await p.getByLabel("Design", { exact: true }).selectOption("0");
  await p.waitForFunction(() => !document.querySelector<HTMLButtonElement>("button.xbtn")!.disabled, undefined, { timeout: 10000 });
  assert.deepEqual(await explodeTools(p), [[false, "Take the piece apart (E)"], [false, ""]]);
  await p.close();
  noErrors();
});

test("while a piece is apart, a line over the view names what stays together because something is in its way", async () => {
  const p = await open(4); // the console: its interior has no straight way up past the gussets
  const line = p.locator(".readout"), amount = p.getByLabel("Explode amount");
  assert.equal(await line.count(), 0, "nothing to say while it is together");
  await amount.fill("0.3");
  assert.equal(await line.textContent(), "Stays together: Interior");
  assert.deepEqual(await misplaced(p), []);
  await amount.fill("0");
  assert.equal(await line.count(), 0, "gone when it is together again");
  await p.getByLabel("Design", { exact: true }).selectOption("0"); // the king bed: everything that comes off does
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(n), `${buildModel(designs()[0]!.design).parts.length} parts`);
  await amount.fill("1");
  assert.equal(await line.count(), 0, "nothing stays because of something in its way");
  await p.close();
  noErrors();
});

test("the readout covers no control at any width, however long the reading", async () => {
  const p = await open(), block = T.rectangle(T.newSketch("Block end", "top", [20, 0, 0]), [0, 0], [2, 3]).sketch;
  await openFile(p, { schema: SCHEMA, customer: "Synthetic", job: "Readout", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [ // both rows it could meet: Compare flat, and a solid's weight
    { kind: "plate", name: "Tray", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w: 8, h: 6 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
    block, { kind: "extrude", name: "Block", sketch: block.name, distance: 4 }] } as { item: string });
  await p.locator("[data-modelled]").waitFor();
  await p.getByRole("button", { name: "Compare flat" }).waitFor();
  await p.getByRole("button", { name: "Measure" }).click();
  // The app's own font, and a wide one like Linux's: the view buttons take more room in it.
  for (const font of ["", "Verdana, 'DejaVu Sans', sans-serif"]) for (const width of [1400, 1100, 768, 390]) {
    await p.evaluate((f) => document.documentElement.style.setProperty("--ui", f), font);
    await p.setViewportSize({ width, height: 800 });
    for (const words of ["Click a first point", "120-15/16 (X 108-15/16, Y 82-15/16, Z 34-15/16); 120.9375"]) {
      await p.locator(".readout").evaluate((e, t) => { e.textContent = t; }, words);
      assert.deepEqual(await misplaced(p), [], `${words}, ${width} wide, font ${font || "its own"}`);
    }
  }
  await p.close();
  noErrors();
});

test("Explode goes off when a solid gets in the way of everything that comes off, and on again when the way is clear", async () => {
  const bar = T.rectangle(T.newSketch("Bar end", "front", [10, -6, 20]), [0, 0], [4, 1]).sketch;
  const table = designs().find((d) => d.name.startsWith("Coffee table"))!.design as { item: string };
  const p = await open(), amount = p.getByLabel("Explode amount");
  const off = (is: boolean) => p.waitForFunction((is) => document.querySelector<HTMLButtonElement>("button.xbtn")!.disabled === is, is, { timeout: 10000 });
  await openFile(p, { ...table, item: "Closed in", drawn: [bar, { kind: "extrude", name: "Bar", sketch: bar.name, distance: 2 }] } as { item: string });
  await p.locator('.timeline [data-step="Bar"][data-state="built"]').click();
  await amount.fill("0.5");
  const distance = p.getByRole("dialog", { name: "Extrude" }).getByLabel("Distance");
  await distance.fill("20"); // over the top, 2 in above it, and the top is all that comes off this table
  await off(true);
  assert.deepEqual(await explodeTools(p), [[true, NOT_APART], [true, NOT_APART]]);
  assert.deepEqual([await p.locator("button.xbtn").textContent(), await amount.inputValue()], ["Explode", "0"]);
  await distance.fill("2");
  await off(false);
  await p.close();
  noErrors();
});

test("Dark turns the whole app dark, is remembered on this computer, and turns back", async () => {
  const p = await open();
  const bg = () => p.evaluate(() => getComputedStyle(document.querySelector("header")!).backgroundColor);
  const light = await bg();
  await p.getByRole("button", { name: "Dark" }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  const dark = await bg();
  assert.notEqual(dark, light);
  const lum = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
  assert.ok(lum(dark) < 60, dark);
  await p.reload();
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => document.documentElement.dataset.theme === "dark"); // remembered
  await p.getByRole("button", { name: "Dark" }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === "light");
  assert.equal(await bg(), light);
  await p.close();
  noErrors();
});

test("pointing at a part in the view names it and gives its size, and lights it; moving off clears it", async () => {
  const p = await open();
  const box = (await p.locator(".view canvas").boundingBox())!;
  // Somewhere near the middle of the bed is a part (the exact middle may fall between two slats).
  for (const [fx, fy] of [[0.5, 0.5], [0.4, 0.5], [0.5, 0.6], [0.6, 0.45], [0.45, 0.4]]) {
    await p.mouse.move(box.x + box.width * fx!, box.y + box.height * fy!);
    if (await p.locator(".tip").waitFor({ timeout: 1500 }).then(() => true, () => false)) break;
  }
  await p.locator(".tip").waitFor({ timeout: 1000 });
  const names = new Set(buildModel(designs()[0]!.design).parts.map((x) => x.name));
  assert.ok(names.has((await p.locator(".tip b").textContent())!), "a real part's name");
  assert.match((await p.locator(".tip span").textContent())!, /stock /);
  assert.ok((await p.evaluate(() => (document.querySelector(".view") as HTMLElement).dataset.pointed))!.length > 0);
  await p.mouse.move(box.x + 3, box.y + box.height - 3);
  await p.mouse.move(2, 2);
  await p.waitForFunction(() => !document.querySelector(".tip"));
  await p.close();
  noErrors();
});

test("X-ray: show-only keeps the rest of the piece as glass instead of hiding it", async () => {
  const p = await open();
  await p.getByLabel("Show").selectOption({ index: 1 });
  const hidden = await shot(p);
  await p.getByRole("button", { name: "X-ray" }).click();
  const glass = await shot(p);
  assert.ok(await differ(p, glass, hidden) > CHANGED, "the rest shows as glass");
  await p.getByRole("button", { name: "X-ray" }).click();
  assert.ok(await differ(p, await shot(p), hidden) < SAME, "X-ray off");
  await p.close();
  noErrors();
});

test("Sizes draws the piece's overall width, depth and height on the model, in fractions", async () => {
  const p = await open();
  const m = buildModel(designs()[0]!.design);
  const b = m.shown.reduce((u, s) => { for (let i = 0; i < s.mesh.positions.length; i += 3) for (let k = 0; k < 3; k++) { u[k] = Math.min(u[k]!, s.mesh.positions[i + k]!); u[k + 3] = Math.max(u[k + 3]!, s.mesh.positions[i + k]!); } return u; }, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  const plain = await shot(p);
  await p.getByRole("button", { name: "Sizes" }).click();
  await p.locator(".dim").first().waitFor({ timeout: 5000 });
  const labels = await p.locator(".dim").allTextContents();
  assert.deepEqual(labels, [b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!].map((x) => `${fraction(x)}"`));
  assert.ok(await differ(p, await shot(p), plain) > 0.001, "the lines are drawn");
  await p.getByRole("button", { name: "Sizes" }).click();
  await p.waitForFunction(() => document.querySelectorAll(".dim").length === 0, undefined, { timeout: 5000 });
  await p.close();
  noErrors();
});

test("the cut list and the part are linked both ways: a part names its cut-list line, and that line is marked", async () => {
  const p = await open();
  await p.getByRole("tab", { name: "Parts" }).click();
  await p.locator(".list tbody tr").first().click();
  const line = p.locator(".props tr", { hasText: "On the cut list" });
  await line.waitFor();
  await line.getByRole("button", { name: "Show in cut list" }).click();
  await p.locator(".list tr.sel").first().waitFor();
  assert.ok(await p.locator(".list tr.sel").count() >= 1);
  await p.close();
  noErrors();
});

test("each design shows what its template is sold as (the catalogue name)", async () => {
  const all = designs();
  const p = await open();
  for (const i of [0, 2, 4, 5, 6, 7, 8, 9, 10]) {
    await p.getByLabel("Design").selectOption(String(i));
    await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), ((m) => `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`)(buildModel(all[i]!.design)));
    const d = all[i]!.design as { template: string; params: Record<string, unknown> };
    assert.equal(await p.locator(".kind").textContent(), shownName(d.template, d.params));
    if (i >= 6) assert.equal(await p.locator(".kind").textContent(), ["Vanity", "Wine Fridge Bar", "Nightstand", "Dresser", "Dresser"][i - 6], "named for what is in its bays (picks 5 and 6); the bar by its catalogue name");
  }
  await p.close();
  noErrors();
});

// UI step 1 (PLAN.md, "UI direction: Fusion-familiar", OK'd by Dave 11 Dec 2026): Fusion's layout ideas in Ivaldi's own look.
test("the layout follows Fusion: toolbar groups Design, Sketch, Inspect, Shop and Render (look A, the ribbon), a browser tree, a timeline and a view cube", async () => {
  const p = await open();
  const groups = await p.locator(".toolbar .group > .label").allTextContents();
  assert.deepEqual(groups.map((g) => g.trim()), ["Design", "Sketch", "Inspect", "Shop", "Render"]);
  // The browser tree: the design at its root, one row per assembly.
  const d = designs()[0]!.design as { item: string; version: string; template: string };
  const m = buildModel(d);
  const assemblies = [...new Set(m.parts.filter((x) => x.shape !== "item").map((x) => x.assembly))];
  assert.match((await p.locator(".browser [role=tree] > [role=treeitem] > .row .name").first().textContent())!, new RegExp(d.item));
  assert.deepEqual(await p.locator(".browser .assembly > .row .name").allTextContents(), assemblies);
  // The timeline: the template build first, then the piece's versions with the open one marked, and What changed last (UI step 3).
  const steps = await p.locator(".timeline li").allTextContents();
  assert.match(steps[0]!, /Template/);
  assert.match((await p.getByRole("list", { name: "Versions" }).locator("[aria-current=step]").textContent())!, new RegExp(d.version));
  assert.equal(steps.at(-1), "What changed");
  // The view cube draws three faces at the iso view, each named.
  await p.locator(".cube svg .face").first().waitFor();
  const faces = await p.locator(".cube svg .face").count();
  assert.equal(faces, 3);
  // Look A (H0 step 2, 13 Dec 2026): the group labels are in the UI face; the typewriter face is kept for keys and codes.
  const font = await p.locator(".toolbar .group > .label").first().evaluate((e) => getComputedStyle(e).fontFamily);
  assert.doesNotMatch(font, /Plex Mono|Consolas|monospace/);
  const dir = path.resolve(import.meta.dirname, "../../../out/ui");
  fs.mkdirSync(dir, { recursive: true });
  await p.screenshot({ path: path.join(dir, "ui-step1-layout.png") });
  noErrors();
  await p.close();
});

test("the browser tree: an assembly's eye hides it in 3D and brings it back; a part clicked there is selected and shown", async () => {
  const p = await open();
  const before = await shot(p);
  const eye = p.locator(".browser .assembly").first().getByRole("button", { name: /^Visible:/ });
  await eye.click();
  assert.equal(await eye.getAttribute("aria-pressed"), "false");
  assert.ok(Number(await p.locator(".view").getAttribute("data-hidden")) > 0, "parts hidden in 3D");
  assert.ok(await differ(p, before, await shot(p)) > CHANGED, "the view changed");
  await eye.click();
  assert.equal(await p.locator(".view").getAttribute("data-hidden"), "0");
  assert.ok(await differ(p, before, await shot(p)) < SAME, "back as it was");
  // Open the first assembly and click its first part: the Part tab names it.
  const first = p.locator(".browser .assembly").first();
  await first.getByRole("button", { name: /^Open / }).click();
  const name = (await first.locator(".part .name").first().textContent())!;
  await first.locator(".part .name").first().click();
  assert.equal(await p.locator("table.props tr", { hasText: "Name" }).locator("td").textContent(), name);
  noErrors();
  await p.close();
});

test("the view cube turns with the camera; clicking its top face looks from the top, Home goes back to iso, Fit keeps the angle", async () => {
  const p = await open();
  const iso = await p.locator(".view").getAttribute("data-eye");
  const cube0 = await p.locator(".cube svg").innerHTML();
  // Orbit with the mouse: the cube turns with it.
  const b = (await p.locator(".view canvas").boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.47, { steps: 6 });
  await p.mouse.up();
  await p.waitForFunction((h) => document.querySelector(".cube svg")?.innerHTML !== h, cube0);
  // The top face.
  await p.locator(".cube svg .face[data-face=top]").click();
  assert.equal(await p.locator(".view").getAttribute("data-eye"), "0.000,0.000,1.000");
  // The angle is read as a direction rounded to 3 places. Home sets it from the exact iso direction and Fit works it
  // out again from where the camera stands, so a value on a rounding edge (0.7535) can differ in its last digit:
  // the same angle, so compare to 0.002, not as text (a cloud run caught 0.753 for 0.754).
  const eye = async () => (await p.locator(".view").getAttribute("data-eye"))!.split(",").map(Number);
  const sameAngle = (got: number[], want: number[], what: string) => got.forEach((x, i) => assert.ok(Math.abs(x - want[i]!) <= 0.002, `${what}: ${got} is not ${want}`));
  const isoAngle = iso!.split(",").map(Number);
  await p.getByRole("button", { name: "Home", exact: true }).click();
  sameAngle(await eye(), isoAngle, "Home goes back to iso");
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  sameAngle(await eye(), isoAngle, "Fit keeps the angle");
  noErrors();
  await p.close();
});

// QA 2026-12-09, H10 (UI step 4): everything the mouse does to parts, the keyboard does too. Tab reaches each part, in the
// Parts list and the browser tree; Enter picks it and the Part tab reads it; a focused cut-list line lights its parts as
// pointing at it does; the 3D view has a name, turns with the arrow keys and zooms with + and -.
test("keyboard alone: Tab reaches every part, Enter picks it, a focused cut line lights its parts, and the 3D view turns and zooms by keys", async () => {
  const p = await open();
  const m = buildModel(designs()[0]!.design);
  await p.getByRole("tab", { name: "Parts", exact: true }).click();
  const rows = p.locator("aside table.list tbody button.pick");
  assert.equal(await rows.count(), m.parts.length, "a button for every part in the Parts list");
  const solid = m.parts.findIndex((x) => x.shape !== "item");
  await rows.nth(solid).focus();
  await p.keyboard.press("Enter");
  assert.match((await p.locator("aside").textContent())!, new RegExp(m.parts[solid]!.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // The browser tree's parts are buttons too, with the part's name.
  const tree = p.getByRole("tree", { name: "Parts tree" });
  await tree.getByRole("button", { name: /^Open / }).first().click();
  assert.ok(await tree.locator("button.name").count() > 1, "the tree's names are buttons");
  // A focused cut-list line lights its parts, and moving focus off puts the view back.
  await p.getByRole("tab", { name: "Cut list", exact: true }).click();
  await p.mouse.move(5, 5);
  const plain = await shot(p);
  await p.locator("aside table.list tbody tr").first().focus();
  assert.ok(await differ(p, await shot(p), plain) > CHANGED, "the focused line's parts stand out");
  await p.locator("aside table.list tbody tr").first().blur();
  assert.ok(await differ(p, await shot(p), plain) < SAME, "back as it was");
  // The 3D view: named, reached by Tab, turned by the arrows and zoomed by + and -.
  const view = p.getByRole("img", { name: /3D view/ });
  await view.focus();
  const eye = async () => (await p.locator("[data-eye]").getAttribute("data-eye"))!;
  const far = async () => Number(await p.locator("[data-eye]").getAttribute("data-far"));
  const e0 = await eye();
  await p.keyboard.press("ArrowLeft");
  const e1 = await eye();
  assert.notEqual(e1, e0, "ArrowLeft turns the view");
  await p.keyboard.press("ArrowUp");
  assert.notEqual(await eye(), e1, "ArrowUp tilts the view");
  const d0 = await far();
  await p.keyboard.press("+");
  assert.ok(await far() < d0, "+ zooms in");
  await p.keyboard.press("-");
  await p.keyboard.press("-");
  assert.ok(await far() > d0, "- zooms out");
  await p.close();
  noErrors();
});

// UI step 4: right-click on a part, in the 3D view or the browser tree (or the menu key, or Shift+F10, on a part's name),
// opens a menu for that part: what it is, where it is on the cut list, hide it, show only its assembly, show everything.
test("right-click on a part opens its menu, in the view and in the tree, by mouse and by keyboard", async () => {
  const p = await open();
  // In the 3D view: near the middle of the bed is a part (the exact middle may fall between two slats); the tip says where.
  const box = (await p.getByRole("img", { name: /3D view/ }).boundingBox())!;
  let at: [number, number] = [0, 0];
  for (const [fx, fy] of [[0.5, 0.5], [0.4, 0.5], [0.5, 0.6], [0.6, 0.45], [0.45, 0.4]]) {
    at = [box.x + box.width * fx!, box.y + box.height * fy!];
    await p.mouse.move(...at);
    if (await p.locator(".tip").waitFor({ timeout: 1500 }).then(() => true, () => false)) break;
  }
  const pointed = (await p.locator(".tip b").textContent())!;
  await p.mouse.click(...at, { button: "right" });
  const menu = p.getByRole("menu");
  await menu.waitFor();
  const items = await menu.getByRole("menuitem").allTextContents();
  assert.deepEqual(items, ["What is it", "Show in cut list", "Open up into steps", "Hide it", "Show only its assembly", "Show everything"]);
  assert.equal(await menu.getAttribute("aria-label"), pointed, "the menu is for the part under the pointer");
  assert.equal(await p.locator(".tip").count(), 0, "the pointer's tip does not sit behind the menu");
  await p.keyboard.press("Escape");
  assert.equal(await menu.count(), 0, "Esc closes it");
  // In the tree, by keyboard: Shift+F10 on a part's name, arrow down three times to Hide it, Enter.
  const tree = p.getByRole("tree", { name: "Parts tree" });
  await tree.getByRole("button", { name: /^Open / }).first().click();
  const name = tree.locator(".part button.name").first();
  const partName = (await name.textContent())!;
  await name.focus();
  await p.keyboard.press("Shift+F10");
  await menu.waitFor();
  assert.match((await menu.getAttribute("aria-label"))!, new RegExp(partName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await menu.count(), 0);
  assert.equal(await tree.locator(".part").first().locator("button.eye").getAttribute("aria-pressed"), "false", "its eye is now off");
  // Right-click with the mouse in the tree: What is it opens the Part tab.
  await name.click({ button: "right" });
  await menu.getByRole("menuitem", { name: "What is it" }).click();
  assert.equal(await p.locator("table.props tr", { hasText: "Name" }).locator("td").textContent(), partName);
  // Show everything puts the hidden part back.
  await name.click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Show everything" }).click();
  assert.equal(await tree.locator(".part").first().locator("button.eye").getAttribute("aria-pressed"), "true", "its eye is on again");
  await p.close();
  noErrors();
});

// Found on Dave's PC, 13 Dec 2026: the 3D view drew itself every frame, forever, even with nothing moving. With software
// GL three such pages starved the PC (a page stalled past 30 s), and on the laptop it is battery and heat for nothing. Now
// it draws only when something changes: a still view draws nothing, and a change (a part hidden, Home, a turn) is drawn.
test("the view draws only when something changes: nothing while still, at once after a change", async () => {
  const p = await open();
  await p.evaluate(() => {
    const w = window as unknown as { draws: number };
    w.draws = 0;
    for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"] as const) {
      const was = (C.prototype as any)[f];
      if (was) (C.prototype as any)[f] = function (this: unknown, ...a: unknown[]) { w.draws++; return was.apply(this, a); };
    }
  });
  const draws = () => p.evaluate(() => (window as unknown as { draws: number }).draws);
  await p.mouse.move(5, 5);
  await p.waitForTimeout(1500); // anything still settling (the glide, a late frame) runs out
  const d0 = await draws();
  await p.waitForTimeout(1500);
  assert.equal(await draws(), d0, "nothing is drawn while nothing moves");
  // A change is drawn: a part hidden by its eye and shown again, a turn by keys, and Home.
  const before = await shot(p);
  const eye = p.locator(".browser .assembly").first().getByRole("button", { name: /^Visible:/ });
  await eye.click();
  await p.waitForFunction((n) => (window as unknown as { draws: number }).draws > n, d0);
  assert.ok(await differ(p, before, await shot(p)) > CHANGED, "the hidden part is gone from the picture");
  await eye.click();
  await p.waitForTimeout(500);
  assert.ok(await differ(p, before, await shot(p)) < SAME, "shown again, as it was");
  // Home, then a turn by keys is drawn, and Home again draws the same picture as the first Home.
  const home = p.getByRole("button", { name: "Home", exact: true });
  await home.click();
  await p.mouse.move(5, 5);
  await p.waitForTimeout(500);
  const atHome = await shot(p);
  await p.getByRole("img", { name: /3D view/ }).focus();
  await p.keyboard.press("ArrowLeft");
  await p.waitForTimeout(500);
  assert.ok(await differ(p, atHome, await shot(p)) > CHANGED, "the turn is drawn");
  await home.click();
  await p.mouse.move(5, 5);
  await p.waitForTimeout(1500);
  assert.ok(await differ(p, atHome, await shot(p)) < SAME, "Home is drawn as it was");
  const d1 = await draws();
  await p.waitForTimeout(1500);
  assert.equal(await draws(), d1, "and still again");
  await p.close();
  noErrors();
});

// Found on Dave's PC, 13 Dec 2026: Home just after turning the view by mouse landed beside the iso view, not on it. The
// turn's glide was still under way (it runs down a little each frame, and on a busy PC frames are late), and Home let the
// rest of it carry on. Here no frame comes after the turn (the page has no animation frames), so all of the glide is left.
test("Home and Fit stop the mouse's glide: Home lands exactly on the iso view", async () => {
  const p = await open();
  // The view says where the camera stands once the piece is first shown, which can come after the header under load.
  await p.waitForFunction(() => !!document.querySelector(".view")?.getAttribute("data-eye"));
  const iso = await p.locator(".view").getAttribute("data-eye");
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
  const b = (await p.locator(".view canvas").boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.47, { steps: 6 });
  await p.mouse.up();
  await p.getByRole("button", { name: "Home", exact: true }).click();
  assert.equal(await p.locator(".view").getAttribute("data-eye"), iso, "Home is the iso view");
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  assert.equal(await p.locator(".view").getAttribute("data-eye"), iso, "Fit keeps it");
  await p.close();
  noErrors();
});

// Found on Dave's PC, 13 Dec 2026: Esc pressed just after a right-click left the menu open for good. The menu took the
// keyboard only after the first frame was drawn, and on a busy PC that frame is late, so the Esc went to the part's name.
// Here the frame never comes (the page has no animation frames), so the menu must take the keyboard as it opens.
test("a part's menu takes the keyboard as it opens: Esc at once closes it", async () => {
  const p = await open();
  const tree = p.getByRole("tree", { name: "Parts tree" });
  await tree.getByRole("button", { name: /^Open / }).first().click();
  await tree.locator(".part button.name").first().waitFor();
  const closed = await p.evaluate(async () => {
    window.requestAnimationFrame = () => 0;
    const name = document.querySelector<HTMLButtonElement>("[role=tree] .part button.name")!;
    name.focus();
    const r = name.getBoundingClientRect();
    name.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }));
    for (let i = 0; i < 50 && !document.querySelector("[role=menu]"); i++) await new Promise((ok) => setTimeout(ok, 0));
    const opened = !!document.querySelector("[role=menu]");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await new Promise((ok) => setTimeout(ok, 300));
    return { opened, open: !!document.querySelector("[role=menu]") };
  });
  assert.deepEqual(closed, { opened: true, open: false }, "the menu opened, and Esc closed it");
  await p.close();
  noErrors();
});

// Speed (UI step 5): the piece is built off the page, in a worker, so the slowest design (the conference table, about 2 s
// the first time) never freezes the app: the page's own timer keeps ticking, and the view says it is building.
test("Part of E35: the screen says it is building and never stops for a second while a slow piece builds, by the screen's own working time (no Stop or time limit yet, and not a 30 s job; a wait that does no work is not seen): a slow piece builds off the page: the app keeps answering while the conference table builds", async () => {
  const p = await open();
  const i = designs().findIndex((d) => /^Conference table/.test(d.name));
  // The page's own start (the first piece drawn, the 3D view's first frames) is not what is timed: only from the pick on.
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const w = window as unknown as { sawBuildStatus: boolean };
    w.sawBuildStatus = false;
    // A different pick clears the previous model and uses the splash while the worker builds.
    // Record its insertion before the selection so even a quick build must show the status.
    new MutationObserver((records, observer) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && node.matches('.splash[role="status"]') &&
              node.textContent?.includes("Building the design and checking every house rule")) {
            w.sawBuildStatus = true;
            observer.disconnect();
            return;
          }
        }
      }
    }).observe(document.querySelector(".view")!, { childList: true, subtree: true });
  });
  // The screen's own work, task by task, not the clock: a busy computer cannot fail it.
  const spent = await working(p, async () => {
    await p.getByLabel("Design").selectOption(String(i));
    await p.waitForFunction(() => (window as unknown as { sawBuildStatus: boolean }).sawBuildStatus, undefined, { timeout: 5000 });
    await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), ((m) => `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`)(buildModel(designs()[i]!.design)), { timeout: 60000 });
    await p.waitForTimeout(300);
  });
  // At least what the same build takes here once Node is quick at it, which a worker new to it never is. It was 100 ms, and a fast computer builds it in 70.
  const design = designs()[i]!.design, here = Math.min(...Array.from({ length: 10 }, () => { const t0 = performance.now(); buildModel(design); return performance.now() - t0; }));
  assert.ok(spent.worker.reduce((t, x) => t + x, 0) > here, `the trace saw the worker build it, which takes ${here.toFixed(1)} ms here. It holds: ${spent.held}`);
  assert.ok(Math.max(...spent.screen) < 1000, `one task held the screen for ${Math.max(...spent.screen).toFixed(0)} ms`);
  assert.equal(await p.locator(".building, .splash").count(), 0, "the building status goes once it is built");
  await p.close();
  noErrors();
});
