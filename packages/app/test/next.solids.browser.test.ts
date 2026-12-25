// Revolve, both ways, every circle of a sketch, a row and a mirror of a hole in the new screen (step S4, piece A4): each line of
// docs/new-screen-list.md that is one of them, by mouse and by keyboard, the same step from both screens as the same design file,
// and its volume worked out by hand.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { readSize } from "../src/next/size.ts";
import { box, built, done, drag, errors, find, frames, LOOKS, near, open, person, plate, size, tidy, use, word, middle, sides } from "./next.page.ts";
import { begin, save } from "./next.plate.ts";
import { focused, inSight, LONG, step, stepOf } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, []));
/** A rectangle with every size set. */
const rect = (name: string, plane: "top" | "front", at: [number, number, number], [x, y]: [number, number], w: number, h: number) => { const k = T.rectangle(T.newSketch(name, plane, at), [x, y], [x + w, y + h]).sketch; return { ...k, locks: { ...k.locks, k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } } }; };
/** A rectangle in the front plane, 1 to 3 out from the up axis and 1 to 4 up. */
const half = (name = "Half", x = 1) => rect(name, "front", [0, 0, 0], [x, 1], 2, 3);
/** A block 8 by 4 by 2 that stands on the ground, its left side this far along. */
const stand = (name: string, x = 0) => [rect(`${name} outline`, "top", [x, 0, 0], [0, 0], 8, 4), { kind: "extrude", name, sketch: `${name} outline`, distance: 2, way: "toward" }];
const BLOCK = stand("Block");
/** Round holes to drill, on the top of the block. */
const spot = (name: string, ...at: [number, number][]) => ({ kind: "sketch", name, plane: "top", at: [0, 0, 2] as number[], toward: true,
  points: Object.fromEntries(at.map((q, i) => [`p${i + 1}`, q])), items: Object.fromEntries(at.map((_, i) => [`o${i + 1}`, { circle: `p${i + 1}`, d: 0.5 }])),
  locks: Object.fromEntries(at.flatMap((_, i) => [[`k${2 * i + 1}`, { fixed: `p${i + 1}` }], [`k${2 * i + 2}`, { size: `o${i + 1}`, value: 0.5 }]])) });
const HOLE = { name: "Hole 1", sketch: "Spot", kind: "hole", into: "Block", depth: "through" };
const RING = { name: "Ring", sketch: "Half", kind: "revolve", axis: "y" };
const BORE = Math.PI * 0.25 ** 2 * 2, MARK = plate("Mark", [5, -3, 0], 1, 1);

const opened = async (t: { after: (f: () => Promise<void>) => void }, item: string, drawn: object[], o = {}): Promise<Page> => {
  const p = await open(await person(o));
  t.after(() => p.context().close());
  await begin(p, item, drawn);
  return p;
};
/** Waits until what stands in the hand is built and can be kept. */
const ready = (p: Page) => p.locator(".floats .ok:not([disabled])").waitFor().then(() => frames(p));
const says = (p: Page, what: RegExp) => p.locator(".nx .word").filter({ hasText: what }).waitFor();
const press = (p: Page, name: string) => p.locator(".floats").getByRole("button", { name, exact: true }).click();
const choose = (p: Page, label: string, value: string) => p.locator(".floats").getByLabel(label, { exact: true }).selectOption(value);
/** Goes to a box, button or list by Tab alone. */
const tabTo = async (p: Page, name: string) => { for (let i = 0; i < 20 && await focused(p) !== name; i++) await p.keyboard.press("Tab"); assert.equal(await focused(p), name); };
const keep = async (p: Page, n: number) => { await ready(p); await p.keyboard.press("Enter"); return done(p, n); };
/** The volume of a part as the modeller gives it for the design as it stands, by its name. */
const volumes = (p: Page) => { const got: Record<string, number> = {}; p.on("response", (r) => { if (r.url().endsWith("/api/solids") && r.ok()) void r.json().then((a: { solids?: { name: string; volume: number }[] }) => { for (const s of a.solids ?? []) got[s.name] = s.volume; }).catch(() => {}); }); return got; };
const holds = async (got: Record<string, number>, name: string, want: number, what: string) => { for (let i = 0; i < 100 && !(Math.abs((got[name] ?? 0) - want) < 1e-4); i++) await new Promise((r) => setTimeout(r, 50)); near(got[name] ?? 0, want, 1e-4, what); };
/** A place on a drawn line, that far along it. */
const along = (line: Locator, share: number) => line.last().evaluate((e, share) => { const p = e as unknown as SVGPathElement, q = p.getPointAtLength(p.getTotalLength() * share), m = p.getScreenCTM()!; return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; }, share);
/** The middle of something in the view, once the view stands still: it moves by itself to bring a new part into sight. */
const centre = async (what: Locator) => {
  let b = (await what.boundingBox())!;
  for (let same = 0, i = 0; same < 5 && i < 200; i++) { await frames(what.page()); const now = (await what.boundingBox())!; same = Math.hypot(now.x - b.x, now.y - b.y) < 0.01 ? same + 1 : 0; b = now; }
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** The boxes of the tool in hand cover nothing of each other, and none of them is outside the window. */
const clear = async (p: Page, when: string) => {
  await frames(p);
  assert.deepEqual(await p.evaluate(() => { const all = [...document.querySelectorAll(".floats .spot")].map((e) => [e.querySelector("input")?.getAttribute("aria-label"), e.getBoundingClientRect()] as const); return all.flatMap(([a, r], i) => [...(r.left < 0 || r.right > innerWidth || r.bottom > innerHeight ? [`${a} is outside`] : []), ...all.slice(i + 1).filter(([, q]) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1).map(([b]) => `${a} and ${b}`)]); }), [], when);
};

test("by mouse: Revolve takes a sketch, another one is clicked in the view, the axis is clicked, the angle is pulled, and the solid turns with it", async (t) => {
  const p = await opened(t, "Turned by hand", [MARK, half(), half("Other", 5)]), got = volumes(p);
  await use(p, "revolve");
  await ready(p);
  assert.equal(await p.locator(".rule [data-making]").count(), 1);
  assert.match((await word(p))!, /^A new part, turned 360 degrees about its up axis \(y\)\.$/);
  await holds(got, "Revolve 1", Math.PI * (49 - 25) * 3, "a whole ring from 5 to 7 out");
  await ready(p); await p.locator('.view[data-outside="0"]').waitFor();
  const other = p.locator('[data-take="Half"]');
  await p.mouse.click(...Object.values(await centre(other)) as [number, number]);
  await holds(got, "Revolve 1", Math.PI * (9 - 1) * 3, "the ring of the sketch that was clicked, from 1 to 3 out");
  await ready(p); await p.locator('.view[data-outside="0"]').waitFor(); await centre(p.locator('[data-take="Other"]'));
  const axis = await along(p.locator('[data-axis="x"] .hit'), 0.02);
  await p.mouse.click(axis.x, axis.y);
  await says(p, /about its across axis \(x\)/);
  await holds(got, "Revolve 1", Math.PI * (16 - 1) * 2, "about the other axis, from 1 to 4 out");
  const up = await along(p.locator('[data-axis="y"] .hit'), 0.02);
  await p.mouse.click(up.x, up.y);
  await says(p, /about its up axis \(y\)/);
  await size(p, "Angle").fill("90");
  await holds(got, "Revolve 1", 6 * Math.PI, "a quarter");
  await drag(p, await centre(p.locator(".turngrip")), -60, 0);
  const pulled = Number(await size(p, "Angle").inputValue());
  assert.ok(pulled > 95 && pulled < 180 && Number.isInteger(pulled), `${pulled}: pulled on round, to a whole degree`);
  await holds(got, "Revolve 1", 24 * Math.PI * pulled / 360, "and the solid is that much of the ring");
  await size(p, "Angle").fill("180");
  await holds(got, "Revolve 1", 12 * Math.PI, "half a ring");
  await press(p, "Keep it");
  await done(p, 4);
  assert.deepEqual(stepOf(await save(p), "Revolve 1"), { name: "Revolve 1", sketch: "Half", kind: "revolve", axis: "y", angle: 180 });
});

test("by keyboard: a pin is spun and joined to a block, opened again, cut out of it instead, and let go of; a bad angle says why and is not kept", async (t) => {
  const pin = rect("Pin outline", "front", [4, 2, 0], [0, 1], 0.5, 3);
  const p = await opened(t, "Pin", [...BLOCK, pin]), got = volumes(p);
  await find(p, "revolve");
  await ready(p);
  assert.equal(await focused(p), "Angle");
  await holds(got, "Revolve 1", Math.PI * 0.25 * 3, "a pin 1 across and 3 long");
  for (const bad of ["0", "361", "half", '90"']) {
    await size(p, "Angle").fill(bad);
    assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled(), bad);
    await p.keyboard.press("Enter");
    await says(p, /^The angle is how far it turns, in degrees, more than 0 and at most 360\.$/);
  }
  await size(p, "Angle").fill("360");
  await tabTo(p, "Join"); await p.keyboard.press("Enter");
  await says(p, /^Adds to Block, turned 360 degrees/);
  await holds(got, "Block", 64 + Math.PI * 0.25 * 2, "the 2 inches of the pin over the block");
  await ready(p); await tabTo(p, "Keep it"); await p.keyboard.press("Enter"); await done(p, 4);
  await step(p, "Revolve 1").focus();
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  if (!await p.locator(".floats").count()) await step(p, "Revolve 1").dblclick();
  await size(p, "Angle").waitFor(); await tabTo(p, "Cut"); await p.keyboard.press("Enter");
  await holds(got, "Block", 64 - Math.PI * 0.25, "the inch of the pin inside the block, taken out");
  await p.keyboard.press("Escape");
  await p.locator(".floats").waitFor({ state: "detached" });
  assert.equal(stepOf(await save(p), "Revolve 1").op, "join", "let go of: as it was");
});

test("an extrude goes half each way, by the button and by the arrow, and is made from another sketch when it is there already; nothing is said that is not so", async (t) => {
  const small = rect("Small", "top", [0, 0, 0], [0, 0], 2, 2);
  const p = await opened(t, "Both ways", [...BLOCK, small]), got = volumes(p);
  await use(p, "extrude");
  await ready(p);
  await press(p, "Both ways");
  await says(p, /^A new part, 1 thick, half each way\.$/);
  await ready(p);
  const top = async () => (await box(p, ".pull circle")).y, was = await top();
  await drag(p, await centre(p.locator(".pull .hold")), 0, -40);
  const thick = readSize(await size(p, "Thick").inputValue())!;
  near(was - await top(), 40, 3, "its end stays in the hand, though only half of it goes that way");
  await holds(got, "Extrude 1", 4 * thick, "and it is that thick in all");
  await size(p, "Thick").fill("3");
  await keep(p, 4);
  await step(p, "Block").dblclick();
  await size(p, "Thick").waitFor();
  assert.equal(await p.locator('.floats [aria-label="Profile"]').count(), 0, "no sketch before it but its own");
  await p.keyboard.press("Escape");
  await step(p, "Extrude 1").dblclick();
  await choose(p, "Profile", "Block outline");
  await holds(got, "Extrude 1", 32 * 3, "the block's outline, 3 thick");
  await size(p, "Thick").focus();
  await keep(p, 4);
  assert.deepEqual(stepOf(await save(p), "Extrude 1"), { name: "Extrude 1", sketch: "Block outline", kind: "extrude", distance: 3, way: "both" });
});

test("Part of E25: every circle of a sketch is drilled at once; a row is made with Pattern, counted, turned and pulled apart; what falls off the part is said before it is kept", async (t) => {
  const p = await opened(t, "Rows", [...stand("Spare", 10), ...BLOCK, spot("Three", [11, 3], [13, 3], [15, 3]), spot("Spot", [1, 1])]), got = volumes(p);
  await use(p, "pattern");
  await says(p, /^Pick a hole in the timeline first\..* step 2\.3a\.$/);
  await step(p, "Three").click();
  await use(p, "hole");
  await says(p, /^Cuts Spare, right through, 3 holes\.$/);
  await holds(got, "Spare", 64 - 3 * BORE, "three holes, in the part they lie on");
  await keep(p, 7);
  await step(p, "Spot").click();
  await p.keyboard.press("h");
  await ready(p);
  await use(p, "pattern");
  await says(p, /2 in a row, 2 apart/);
  await holds(got, "Block", 64 - 2 * BORE, "two");
  await size(p, "Count").fill("5");
  await says(p, /instance 5 touches an edge, clips or misses/);
  assert.equal(await p.locator(".copy.bad").count(), 4);
  assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled(), "said before it is kept");
  await size(p, "Count").fill("one");
  await p.keyboard.press("Enter");
  await says(p, /^Enter a whole count from 2 to 32, including the seed\.$/);
  await size(p, "Count").fill("4");
  await size(p, "Spacing").fill("1");
  await holds(got, "Block", 64 - 4 * BORE, "a row of four");
  await ready(p);
  assert.equal(await p.locator(".copy.bad").count(), 0, "no copy is red any more");
  const last = p.locator('[data-copy="3"]'), first = await centre(p.locator('[data-copy="1"]')), from = await centre(last);
  await drag(p, from, (from.x - first.x) / 2, (from.y - first.y) / 2);
  const apart = readSize(await size(p, "Spacing").inputValue())!;
  near(apart, 4 / 3, 0.07, "the last of the four, pulled an inch on, moves each by a third of that");
  await size(p, "Spacing").fill("1");
  await choose(p, "Direction", "+Y");
  await says(p, /instance 4 touches/);
  await size(p, "Count").fill("3");
  await size(p, "Spacing").fill("3/4");
  await holds(got, "Block", 64 - 3 * BORE, "three up the block");
  await keep(p, 8);
  await p.keyboard.press("Control+z");
  assert.equal((await done(p, 7)).length, 7, "one Undo for the row");
  await p.keyboard.press("Control+y");
  await done(p, 8);
  assert.deepEqual(stepOf(await save(p), "Hole 2"), { ...HOLE, name: "Hole 2", copies: { row: { n: 3, step: [0, 0.75, 0] } } });
});

test("a hole is mirrored about a line, by the keys and by pulling the line and the copy, and a mirrored one is changed here", async (t) => {
  const p = await opened(t, "Mirrors", [...BLOCK, spot("Spot", [1, 1]), HOLE]), got = volumes(p);
  await step(p, "Hole 1").click();
  await find(p, "mirror");
  await ready(p);
  assert.equal(await size(p, "Offset").inputValue(), "4", "about the middle of the part to begin with");
  await holds(got, "Block", 64 - 2 * BORE, "a mirrored pair");
  const line = p.locator(".holes .axis .hit"), at = await along(line, 0.98), was = await centre(p.locator(".copy"));
  await drag(p, at, -60, 12);
  const pulled = readSize(await size(p, "Offset").inputValue())!;
  assert.ok(pulled < 3.9, `${pulled}: the line pulled to the left`);
  assert.ok((await centre(p.locator(".copy"))).x < was.x - 80, "the copy goes twice as far");
  await size(p, "Offset").fill("nowhere");
  await p.keyboard.press("Enter");
  await says(p, /^Enter a signed offset in inches from the sketch origin/);
  await size(p, "Offset").fill("1");
  await says(p, /must not overlap or touch/);
  await choose(p, "Sketch axis", "y");
  await size(p, "Offset").fill("2");
  await holds(got, "Block", 64 - 2 * BORE, "the other way");
  await keep(p, 4);
  await step(p, "Hole 1").dblclick();
  await size(p, "Offset").fill("1-3/4");
  await keep(p, 4);
  assert.deepEqual(stepOf(await save(p), "Hole 1"), { ...HOLE, mirror: { axis: "y", at: 1.75 } });
});

test("a saved row that runs at a slant and a saved revolve without an angle are opened, looked at and closed, and are the same letter for letter; so is a spacing with many places", async (t) => {
  const slant = { ...HOLE, copies: { row: { n: 3, step: [1.1, 0.7, 0] } } }, fine = { ...HOLE, name: "Fine", sketch: "Low", into: "Second", copies: { row: { n: 2, step: [1.23456789, 0, 0] } } };
  const drawn = [...BLOCK, spot("Spot", [1, 1.5]), slant, ...stand("Second", 10), spot("Low", [12, 1]), fine, half("Half", 20), RING], p = await opened(t, "Kept", drawn);
  await done(p, drawn.length);
  for (const [name, look] of [["Hole 1", /3 in a row/], ["Ring", /turned 360 degrees/], ["Fine", /2 in a row, 1\.2346 apart/]] as const) {
    await step(p, name).dblclick();
    await ready(p);
    await says(p, look);
    if (name === "Hole 1") {
      assert.match((await p.locator(".floats [data-kept]").textContent())!, /^This row uses a saved custom direction\./);
      assert.equal(await p.locator(".copy").count(), 2);
      await press(p, "Once"); await says(p, /right through\.$/); await press(p, "Row"); await says(p, /3 in a row/);
      await size(p, "X").focus();
    }
    await keep(p, drawn.length);
    assert.equal(await p.locator(".doc small").count(), 0, `${name}: nothing to save`);
  }
  // One more step, so that there is something to save.
  await step(p, "Fine").click();
  await p.keyboard.press("Delete");
  await done(p, drawn.length - 1);
  const saved = JSON.parse(await save(p)).drawn as object[];
  assert.deepEqual(saved.map((d) => JSON.stringify(d)), drawn.filter((d) => d !== fine).map((d) => JSON.stringify(d)));
});

test("the same steps made on both screens are the same design file but for name and time: half a ring, half each way, two circles at once, a row of four and a mirrored pair", async (t) => {
  const files: string[] = [], up = rect("Up", "top", [0, 6, 0], [0, 0], 1, 1);
  const drawn = [...BLOCK, ...stand("Second", 10), ...stand("Third", 20), half("Half", 40), up, spot("Two", [6, 1], [7, 1]), spot("Spot", [11, 1]), spot("Seed", [21, 1])];
  for (const isNew of [false, true]) {
    const p = await opened(t, isNew ? "Same new" : "Same old", drawn), got = volumes(p);
    if (isNew) {
      const from = async (sketch: string, tool: string) => { await step(p, sketch).click(); await use(p, tool); await ready(p); };
      await from("Half", "revolve"); await size(p, "Angle").fill("180"); await keep(p, 12);
      await from("Up", "extrude"); await press(p, "Both ways"); await size(p, "Thick").fill("3"); await keep(p, 13);
      await from("Two", "hole"); await keep(p, 14);
      await from("Spot", "hole"); await press(p, "Row"); await size(p, "Count").fill("4"); await size(p, "Spacing").fill("1"); await keep(p, 15);
      await from("Seed", "hole"); await press(p, "Mirror"); await size(p, "Offset").fill("24-1/4"); await keep(p, 16);
    } else {
      await use(p, "oldscreen");
      await p.locator("[data-revolve]").waitFor();
      const make = async (kind: string, sketch: string, into: string, more: (d: Locator) => Promise<void>) => {
        await p.locator(`[data-${kind}]`).click();
        const d = p.locator(".solid-dialog");
        await d.getByLabel(kind === "hole" ? "Circle sketch" : "Profile").selectOption(sketch);
        if (kind === "hole") await d.getByLabel("Part").selectOption(into);
        await more(d);
        await d.locator("[data-solid-ok]:not([disabled])").click();
        await d.waitFor({ state: "detached" });
      };
      await make("revolve", "Half", "", (d) => d.getByLabel("Angle").fill("180"));
      await make("extrude", "Up", "", async (d) => { await d.getByLabel("Direction").selectOption("both"); await d.getByLabel("Distance").fill("3"); });
      await make("hole", "Two", "Block", async () => {});
      await make("hole", "Spot", "Second", async (d) => { await d.getByLabel("Row", { exact: true }).check(); await d.getByLabel("Count").fill("4"); await d.getByLabel("Spacing").fill("1"); });
      await make("hole", "Seed", "Third", async (d) => { await d.getByLabel("Mirror", { exact: true }).check(); await d.getByLabel("Offset").fill("24-1/4"); });
    }
    await holds(got, "Block", 64 - 2 * BORE, "two holes");
    await holds(got, "Second", 64 - 4 * BORE, "a row of four");
    await holds(got, "Third", 64 - 2 * BORE, "a mirrored pair");
    await holds(got, "Revolve 1", Math.PI * (42 ** 2 - 40 ** 2) * 3 / 2, "half a ring");
    await holds(got, "Extrude 1", 3, "half each way");
    if (!isNew) await p.getByRole("tab", { name: /^Sketch/ }).click();
    files.push(await save(p));
  }
  const bare = (f: string) => { const { drawn } = JSON.parse(f); return JSON.stringify(drawn); };
  assert.equal(bare(files[1]!), bare(files[0]!), "letter for letter");
  const rest = (f: string) => { const { drawn: _, item, job, revision, createdAt, savedAt, ...o } = JSON.parse(f); return o; };
  assert.deepEqual(Object.keys(rest(files[1]!)), Object.keys(rest(files[0]!)));
});

test("Part of E48: the modeller's answer for a spacing, held back while a newer one is typed, never shows over it, and a hole cannot be kept on it", async (t) => {
  const p = await opened(t, "Late row", [...BLOCK, spot("Spot", [1, 1]), HOLE]);
  let go = () => {}; const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { if (/"step":\[2\.5,/.test(r.request().postData()!)) await free; await r.continue().catch(() => {}); });
  await step(p, "Hole 1").dblclick();
  await use(p, "pattern");
  await ready(p);
  await size(p, "Spacing").fill("2.5");
  await p.waitForRequest((r) => /"step":\[2\.5,/.test(r.postData() ?? ""));
  assert.ok(!await p.locator(".copy.bad").count());
  await size(p, "Spacing").fill("9");
  await says(p, /instance 2 touches an edge/);
  go();
  await p.waitForTimeout(400);
  assert.match((await word(p))!, /instance 2 touches an edge/);
  assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled());
  await size(p, "Spacing").fill("3");
  await keep(p, 4);
  assert.deepEqual(stepOf(await save(p), "Hole 1").copies, { row: { n: 2, step: [3, 0, 0] } });
});

test("a number that is red when the other screen opens is not lost without a word, on the way there and on the way back", async (t) => {
  const p = await opened(t, "Red over", [...BLOCK, spot("Spot", [1, 1]), HOLE]);
  await step(p, "Hole 1").dblclick();
  await use(p, "pattern");
  await size(p, "Count").fill("99");
  await use(p, "oldscreen");
  const old = p.locator(".solid-dialog");
  await old.getByRole("status").filter({ hasText: /Count "99" could not be read in the new screen/ }).waitFor();
  assert.equal(await old.getByLabel("Count").inputValue(), "2");
  await old.getByLabel("Count").fill("77");
  await p.goBack();
  await says(p, /could not be read in the old screen, so it was left out/);
  await p.locator(".floats").waitFor();
  await press(p, "Row");
  await ready(p);
  await p.keyboard.press("Escape");
});

/** Drills the underside of a block 8 by 4 by 2, by the keys alone, an inch in from both sides. */
async function under(p: Page): Promise<void> {
  await built(p); await p.keyboard.press("h"); await p.locator(".face").first().waitFor({ state: "attached" });
  await p.keyboard.press("ArrowDown");
  for (let i = 0; i < 6 && !/^Bottom of Block/i.test(await focused(p)); i++) await p.keyboard.press("ArrowRight");
  assert.match(await focused(p), /^Bottom of Block/i);
  await p.keyboard.press("Enter");
  await size(p, "X").waitFor(); await size(p, "X").fill("1"); await size(p, "Y").fill("1"); await ready(p);
}
const kept = (p: Page) => p.getByRole("button", { name: "Keep it" }).isEnabled();
const holeOf = async (p: Page) => stepOf(await save(p), "Hole 1");

test("a depth that is refused from below never turns into another one: once, in a row and mirrored it waits, red, until all the way is picked or typed", async (t) => {
  const p = await opened(t, "From below", BLOCK);
  await under(p);
  await size(p, "Deep").fill("1/4");
  for (const how of ["Once", "Row", "Mirror", "Once", "Row"]) {
    await press(p, how); await frames(p);
    if (how === "Row") { await size(p, "Spacing").fill("2"); await p.waitForTimeout(700); }
    assert.equal(await size(p, "Deep").inputValue(), "1/4", how);
    assert.equal(await size(p, "Deep").getAttribute("aria-invalid"), "true", how);
    assert.ok(!await kept(p), `${how}: it cannot be kept`);
    await says(p, /^From this side a hole can only go all the way/);
    await size(p, "X").press("Enter"); await p.waitForTimeout(300);
    assert.ok(await p.locator(".floats").count(), `${how}: Enter keeps nothing`);
  }
  await press(p, "All the way");
  await ready(p);
  assert.ok(!/From this side/.test(await word(p) ?? ""), "the warning went with it");
  await size(p, "Deep").fill("1/2"); await frames(p); assert.ok(!await kept(p));
  await size(p, "Deep").fill("through");
  await keep(p, 4);
  const { depth, copies } = await holeOf(p);
  assert.deepEqual([depth, copies.row.n], ["through", 2]);
});

test("Both ways and back leaves an extrude its way and its size: one that goes down still does, typed, pulled, or opened again", async (t) => {
  const p = await opened(t, "Down again", [...BLOCK, { ...rect("Pad", "top", [0, 0, 2], [3, 1], 2, 1), toward: true }]);
  await step(p, "Pad").click();
  await use(p, "extrude"); await ready(p);
  await size(p, "Thick").fill("-1/2"); await ready(p);
  await press(p, "Both ways"); await says(p, /half each way/); await press(p, "Both ways"); await ready(p);
  assert.equal(await size(p, "Thick").inputValue(), "-1/2");
  await size(p, "Thick").focus();
  await keep(p, 4);
  const down = { name: "Extrude 1", sketch: "Pad", kind: "extrude", distance: 0.5, way: "away" };
  assert.deepEqual(stepOf(await save(p), "Extrude 1"), down);
  await step(p, "Extrude 1").dblclick(); await ready(p);
  await press(p, "Both ways"); await says(p, /half each way/); await press(p, "Both ways"); await ready(p);
  await size(p, "Thick").press("Enter"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.ok(!await unsaved(p), "opened again, there and back");
  await step(p, "Extrude 1").dblclick(); await ready(p);
  await press(p, "Both ways"); await says(p, /half each way/); await size(p, "Thick").fill("3/4"); await press(p, "Both ways"); await ready(p);
  await says(p, /3\/4.* thick\.$/);
  await size(p, "Thick").fill("-3/4"); await press(p, "Cut");
  assert.equal(await size(p, "Deep").inputValue(), "3/4", "a cut goes in, and its box says no minus");
  await ready(p); await p.keyboard.press("Escape");
});

const unsaved = async (p: Page) => await p.locator(".doc small").count() > 0;
const old = (p: Page) => p.locator(".solid-dialog");
test("Cancel on the old screen, and Escape on this one, give a hole back as it was before it was opened, whichever screen opened it", async (t) => {
  const ROW = { ...HOLE, copies: { row: { n: 3, step: [2, 0, 0] } } };
  const p = await opened(t, "There and back", [...BLOCK, spot("Spot", [1, 1]), ROW]);
  const change = async () => { await size(p, "X").fill("2"); await size(p, "Size").fill("3/4"); await ready(p); };
  await step(p, "Hole 1").dblclick(); await change();
  await use(p, "oldscreen");
  await old(p).getByRole("button", { name: "Cancel" }).click();
  await p.goBack(); await p.locator(".rule").waitFor();
  assert.ok(!await unsaved(p), "Cancel on the old screen leaves nothing to save");
  await step(p, "Hole 1").dblclick(); await size(p, "X").waitFor();
  assert.deepEqual([await size(p, "X").inputValue(), await size(p, "Size").inputValue()], ["1", "1/2"]);
  await change(); await use(p, "oldscreen");
  await old(p).waitFor(); await old(p).getByLabel("Direction").press("Escape");
  await old(p).waitFor({ state: "detached" });
  // Opened there, changed here, let go of here.
  await p.locator('.timeline button[data-step="Hole 1"]').click(); await old(p).waitFor();
  await p.goBack(); await size(p, "X").waitFor(); await change();
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.ok(!await unsaved(p), "nor does Escape here");
  // Another step is opened there in its place.
  await step(p, "Hole 1").dblclick(); await size(p, "X").waitFor(); await change(); await use(p, "oldscreen");
  await old(p).waitFor(); await p.locator('.timeline button[data-step="Block"]').click(); await old(p).getByLabel("Distance").waitFor();
  await old(p).getByRole("button", { name: "Cancel" }).click();
  await p.goBack(); await p.locator(".rule").waitFor();
  assert.ok(!await unsaved(p), "nor does another step");
  // A hole that brought its own sketch takes it along.
  await begin(p, "Brought", BLOCK); await under(p); await use(p, "oldscreen");
  await old(p).getByRole("button", { name: "Cancel" }).click();
  await p.goBack(); await p.locator(".rule").waitFor();
  assert.ok(!await unsaved(p), "nor a new hole");
});

test("by Tab alone, every box, button and list of the card is reached in the order it is seen, and back; a revolve is joined, and a row is turned, that way", async (t) => {
  const p = await opened(t, "Tabbed", [...BLOCK, half(), spot("Spot", [1, 1]), HOLE]);
  const round = async (first: string, want: string[]) => {
    await size(p, first).focus();
    for (const w of [...want, first]) { await p.keyboard.press("Tab"); assert.equal(await focused(p), w); }
    for (const w of [...want].reverse()) { await p.keyboard.press("Shift+Tab"); assert.equal(await focused(p), w); }
  };
  const to = (name: string) => tabTo(p, name), ends = ["Keep it", "Let it go"];
  await step(p, "Half").click(); await find(p, "revolve"); await ready(p);
  await round("Angle", ["Its up axis (y)", "Its across axis (x)", "New part", "Join", "Cut", "Profile", ...ends]);
  await to("Join"); await p.keyboard.press("Space"); await says(p, /^Adds to Block/); await ready(p);
  await to("Keep it"); await p.keyboard.press("Enter"); await done(p, 6);
  await step(p, "Block").dblclick(); await ready(p);
  await round("Thick", ["New part", "Both ways", ...ends]);
  await p.keyboard.press("Escape");
  await step(p, "Hole 1").dblclick(); await use(p, "pattern"); await ready(p);
  await round("X", ["Y", "Size", "Deep", "All the way", "Once", "Row", "Mirror", "Count", "Spacing", "Direction", ...ends]);
  const turned = p.waitForResponse((r) => /"step":\[0,/.test(r.request().postData() ?? "")); // the way passed over does not fit, so Keep is grey until this one is built
  await to("Direction"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); assert.equal(await p.locator(".floats").getByLabel("Direction").inputValue(), "+Y"); await turned; await ready(p);
  await size(p, "X").focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Shift+Tab");
  assert.equal(await focused(p), "Keep it"); await p.keyboard.press("Enter"); await done(p, 6);
  assert.notEqual((await holeOf(p)).copies.row.step[1], 0, "down the sketch now");
  await p.keyboard.press("h"); await size(p, "Size").waitFor();
  await round("Size", ["Deep", "All the way", "Let it go"]);
});

test("a hole or a page that is asked for while a save is on its way still waits for its face when the save lands, and the next click gives it", async (t) => {
  const p = await opened(t, "Saved meanwhile", BLOCK), saving = p.getByRole("button", { name: "Saving", exact: true });
  const landsUnder = async (tool: () => Promise<void>) => {
    let land = () => {};
    const free = new Promise<void>((r) => { land = r; });
    await p.route("**/api/designs", async (r) => { await free; await r.continue(); }, { times: 1 });
    await save(p); await saving.waitFor();
    await tool();
    land(); await saving.waitFor({ state: "detached" }); await frames(p);
    await p.locator('[data-pane="tree"] ul[aria-busy="true"]').waitFor({ state: "detached" }); await built(p); // the saved version is built anew, and until then there is no face to click
  };
  await step(p, "Block").dblclick(); await size(p, "Thick").fill("1"); await keep(p, 2);
  const m = await middle(p);
  await landsUnder(async () => { await p.keyboard.press("h"); await size(p, "Size").fill("3/4"); });
  assert.equal(await size(p, "Size").inputValue(), "3/4", "what was typed is there too");
  await p.mouse.click(m.x + 20, m.y + 15);
  await size(p, "X").waitFor(); await keep(p, 4);
  await landsUnder(async () => { await use(p, "plane"); await p.locator(".plane").first().waitFor(); });
  const n = await middle(p);
  await p.mouse.click(n.x - 60, n.y + 15);
  await p.locator(".tools.drawing").waitFor();
  assert.equal(await sides(p), "top", "the page lies on the block");
});

test("a step that is open with something typed in it is asked about before another design, a file, a new design or the whole job takes it away", async (t) => {
  const p = await opened(t, "Asked first", [...BLOCK, spot("Spot", [1, 1]), HOLE]);
  const asked: string[] = []; let yes = false;
  p.on("dialog", (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  const file = { name: "Other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Other", item: "Other", version: "v2", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: BLOCK })) };
  const list = async () => { if (!await p.getByLabel("Find a design").count()) await p.locator(".doc").click(); await p.getByLabel("Find a design").waitFor(); };
  const same = async (n: number, what: string) => { for (let i = 0; i < 40 && asked.length < n; i++) await p.waitForTimeout(50); assert.equal(asked.length, n, what); assert.match(asked.at(-1)!, /^Leave without saving\? 1 unsaved change will be lost\.$/); assert.equal(await size(p, "Count").inputValue(), "3", what); };
  await step(p, "Hole 1").dblclick(); await use(p, "pattern"); await size(p, "Count").fill("3"); await size(p, "Spacing").fill("1"); await ready(p);
  await list(); await p.locator(".nx input[type=file]").setInputFiles(file); await same(1, "a file");
  await list(); await p.locator(".line:not(.on) .show:enabled").first().click(); await same(2, "another design of the list");
  // The whole job shows the design without it, and it is there again afterwards, also by Escape.
  await use(p, "job"); await p.locator(".nx.job").waitFor(); await p.keyboard.press("Escape"); await p.locator(".nx:not(.job)").waitFor();
  assert.equal(await size(p, "Count").inputValue(), "3", "the whole job and Escape");
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.equal(await p.locator(".nx.job").count(), 0, "Escape again lets go of the row, on the model");
  await step(p, "Hole 1").dblclick(); await use(p, "pattern"); await ready(p);
  await size(p, "Count").fill("99"); await use(p, "job"); await p.locator(".nx.job").waitFor(); await p.getByRole("button", { name: "Model", exact: true }).click();
  assert.equal(await size(p, "Count").inputValue(), "99", "a red size is there again too"); assert.ok(!await kept(p));
  await size(p, "Count").fill("3"); await ready(p);
  yes = true;
  await list(); await p.locator(".nx input[type=file]").setInputFiles(file);
  await p.locator(".doc b", { hasText: "Other" }).waitFor();
  assert.equal(asked.length, 3);
  // Opened and only looked at: nothing to ask.
  await step(p, "Block").dblclick(); await ready(p); await list();
  await p.locator(".line:not(.on) .show:enabled").first().click(); await p.locator(".floats").waitFor({ state: "detached" });
  assert.equal(asked.length, 3);
});

test("the old screen's note of a size it could not read goes when that size is right, and not before", async (t) => {
  const p = await opened(t, "Old note", [...BLOCK, spot("Spot", [1, 1]), HOLE]);
  await step(p, "Hole 1").dblclick(); await use(p, "pattern"); await size(p, "Count").fill("99");
  await use(p, "oldscreen");
  const note = old(p).getByRole("status").filter({ hasText: /Count "99" could not be read/ });
  await note.waitFor();
  await old(p).getByLabel("Spacing").fill("1"); await frames(p); assert.equal(await note.count(), 1, "another size does not take it away");
  await old(p).getByLabel("Count").fill("88"); await frames(p); assert.equal(await note.count(), 1, "nor one that is wrong");
  await old(p).getByLabel("Count").fill("4"); await note.waitFor({ state: "detached" });
  await old(p).locator("[data-solid-ok]:not([disabled])").waitFor();
  await old(p).getByRole("button", { name: "Cancel" }).click();
});

for (const look of LOOKS) test(`a name without a space, 94 letters long, stays inside the message at 1366 x 768 in the ${look} look`, async (t) => {
  const name = `Rib${"M".repeat(94)}`, p = await opened(t, `Long name ${look}`, stand(name), { colorScheme: look });
  await step(p, name).dblclick(); await ready(p); await size(p, "Thick").fill("1/2");
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  await step(p, `${name} outline`).click(); await p.keyboard.press("Delete");
  await says(p, /is made from/);
  const [w, inside] = await p.locator(".nx .word").evaluate((e) => [e.scrollWidth, e.clientWidth]);
  assert.ok(w! <= inside! && inside! <= 620, `${w} in ${inside}`);
});

/** With a long text that is refused in its boxes, one and then all, everything can still be reached; then they are as they were. */
async function red(p: Page, when: string, labels: string[]): Promise<void> {
  const was = await Promise.all(labels.map((l) => size(p, l).inputValue()));
  for (const l of labels) { await size(p, l).fill(LONG); await frames(p); if (l === labels[0] || l === labels.at(-1)) await inSight(p, `${when}, ${l} red`); }
  for (const [i, l] of labels.entries()) await size(p, l).fill(was[i]!);
  await ready(p);
}
for (const look of LOOKS) test(`every box of these tools at 1366 x 768 in the ${look} look: nothing covers a size box, runs out of the window or is hard to read, also with the part near the right edge`, async (t) => {
  const p = await opened(t, `Looks ${look}`, [...BLOCK, half("Half", 9), spot("Spot", [1, 1]), HOLE], { bypassCSP: true, colorScheme: look });
  await step(p, "Half").click();
  await use(p, "revolve"); await ready(p); await p.locator('.view[data-outside="0"]').waitFor(); await size(p, "Angle").fill("120"); await ready(p);
  await red(p, "a revolve", ["Angle"]); await clear(p, "a revolve"); await tidy(p, "a revolve"); await contrast(p, "a revolve");
  await p.keyboard.press("Escape");
  await step(p, "Hole 1").dblclick();
  await use(p, "pattern"); await size(p, "Count").fill("4"); await size(p, "Spacing").fill("1-1/2"); await ready(p);
  await red(p, "a row", ["X", "Y", "Size", "Count", "Spacing"]); await clear(p, "a row"); await tidy(p, "a row"); await contrast(p, "a row");
  await use(p, "mirror"); await ready(p);
  await red(p, "a mirror", ["X", "Y", "Size"]); await clear(p, "a mirror"); await tidy(p, "a mirror"); await contrast(p, "a mirror");
  await p.keyboard.press("Escape");
  await step(p, "Block").dblclick(); await ready(p);
  await clear(p, "an extrude"); await contrast(p, "an extrude");
  // Slid to the right edge with the middle button, as a person does; the size box goes with the part.
  const view = await box(p, ".view");
  for (const far of [380, 220]) {
    await p.mouse.move(view.x + 700, view.y + 300); await p.mouse.down({ button: "middle" }); await p.mouse.move(view.x + 700 + far, view.y + 300, { steps: 4 }); await p.mouse.up({ button: "middle" });
    await red(p, `an extrude ${far} further to the right`, ["Thick"]); await clear(p, `an extrude ${far} further to the right`);
  }
  assert.ok((await size(p, "Thick").boundingBox())!.x > 1000, "it is near the edge");
});
