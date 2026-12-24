// The first job in the new screen, for real (step S3): a new design, a sketch on the ground and one on a face, two parts pulled
// up from typed sizes, a hole, a change to an early step, the cut list, saved and opened again. Then the whole job side by side.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { built, done, errors, LOOKS, middle, near, open, openDesign, person, size, SIZES, tidy, url, use } from "./next.page.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const STEEL = 0.2836; // pounds to the cubic inch, as the engine's own steel (checked against its cut list below)
type P2 = [number, number];
const word = (p: Page) => p.locator(".nx .word").textContent();
/** Types into the box that has the keyboard, and goes on to the next one. */
const type = async (p: Page, ...sizes: string[]) => { for (const [i, t] of sizes.entries()) { if (i) await p.keyboard.press("Tab"); await p.keyboard.type(t); } };

/** Draws a rectangle by its corner and its sizes, all of it typed. */
async function rectangle(p: Page, at: [string, string], sizes: [string, string]): Promise<void> {
  const { x, y } = await middle(p);
  await p.keyboard.press("r");
  await p.mouse.move(x, y);
  await type(p, ...at);
  await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="ends"]').waitFor();
  await p.mouse.move(x + 150, y - 90);
  await type(p, ...sizes);
}
/** Inside a face as it is seen: the ring round it, and whether a place lies in that. */
const inside = (ring: P2[], [x, y]: P2) => ring.reduce((n, a, i) => { const b = ring[(i + 1) % ring.length]!; return a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] ? n + 1 : n; }, 0) % 2 === 1;

for (const view of SIZES) for (const look of LOOKS) {
  test(`the first job, start to finish, ${look} at ${view.width} x ${view.height}`, async (t) => {
    const who = await person({ viewport: view, colorScheme: look, bypassCSP: true }), p = await open(who), item = `Bracket ${look} ${view.width}`;
    let n = 0;
    const look_ = async (when: string) => { n += await contrast(p, when); await tidy(p, when); };

    await p.keyboard.press("Control+n");
    for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "First job"], ["Item", item]]) await p.getByLabel(k!, { exact: true }).fill(v!);
    await p.keyboard.press("Enter");
    await p.locator(".doc b").getByText(item, { exact: true }).waitFor();
    assert.match((await p.locator(".rule").textContent())!, /Each step you make lands here/);

    // The plate: 4 x 4, 11 ga, drawn on the ground.
    await use(p, "plane");
    await p.getByRole("button", { name: "Draw on the ground plane" }).waitFor();
    assert.equal(await p.locator(".plane").count(), 3);
    await look_("the three planes");
    await p.keyboard.press("Enter");
    await p.locator(".tools.drawing").waitFor();
    assert.match((await p.locator(".nx .cube").textContent())!, /Top/, "the sketch is looked at from straight above");
    await rectangle(p, ["0", "0"], ["4", "4"]);
    await look_("a rectangle being typed");
    await p.keyboard.press("Enter");
    await p.locator('.floats[data-stage="starts"]').waitFor();
    await p.locator(".tools .st.pass").getByText("Sizes set").waitFor();
    await p.keyboard.press("e");
    await size(p, "Thick").waitFor();
    assert.equal(await p.locator(".rule .step.on b").textContent(), "Extrude 1", "the step being made stands lit in the timeline");
    await p.keyboard.type("11 ga");
    await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent === "A new part, 11 ga thick.");
    await look_("the plate being pulled up");
    await p.keyboard.press("Enter");
    assert.deepEqual(await done(p, 2), ["Sketch 1 4 x 4", "Extrude 1 11 ga thick"]);

    // Its top face is picked: the small toolbar stands beside it, off the face, and starts the next sketch there.
    const at = await middle(p);
    await p.mouse.click(at.x, at.y);
    const small = p.locator(".pickbar");
    await small.getByText("Top of Extrude 1").waitFor();
    const r = (await small.boundingBox())!, ring = (await p.locator(".over .rim").getAttribute("d"))!.match(/-?[\d.]+ -?[\d.]+/g)!.map((q) => q.split(" ").map(Number) as P2);
    for (let i = 0; i <= 20; i++) for (const y of [r.y, r.y + r.height / 2, r.y + r.height]) assert.ok(!inside(ring, [r.x + r.width * i / 20, y]), "the small toolbar is clear of the face");
    await look_("the top face picked");
    await small.locator('[data-tool="plane"]').click();
    await p.locator(".tools.drawing").waitFor();
    assert.match((await p.locator(".nx .cube").textContent())!, /Top/);

    // The block: 6 x 4 and 1 thick, from 1 left of the plate.
    await rectangle(p, ["-1", "0"], ["6", "4"]);
    await p.keyboard.press("Enter");
    await p.locator('.floats[data-stage="starts"]').waitFor();
    await p.keyboard.press("e");
    await size(p, "Thick").waitFor();
    await p.keyboard.press("Enter");
    assert.deepEqual((await done(p, 4)).slice(2), ["Sketch 2 6 x 4", "Extrude 2 1 thick"]);

    // A 3/8 hole through it, 1 over and 1 up from the corner of the plate.
    await p.keyboard.press("h");
    await size(p, "Size").waitFor();
    assert.equal(await size(p, "Size").inputValue(), "3/8");
    await p.mouse.click(at.x, at.y - view.height / 16); // the top of a block stands above the middle of the piece
    await size(p, "X").waitFor();
    await type(p, "1", "1");
    await p.locator(".rule .step.on .mono").getByText("3/8 at 1, 1").waitFor();
    assert.equal(await word(p), "Cuts Extrude 2, right through.");
    await look_("the hole being placed");
    await p.keyboard.press("Enter");
    assert.deepEqual((await done(p, 6)).slice(4), ["Sketch 3 3/8 across", "Hole 1 3/8 at 1, 1"]);

    // The early step is opened again and 6 becomes 5; what was made after it follows.
    await p.locator('.rule [data-step="Sketch 2"]').dblclick();
    await size(p, "Width").waitFor();
    assert.equal(await size(p, "Width").inputValue(), "6");
    await look_("an early sketch open again");
    await size(p, "Width").fill("5");
    await p.keyboard.press("Enter");
    await p.locator('.rule [data-step="Sketch 2"] .mono').getByText("5 x 4").waitFor();
    await use(p, "finish");
    assert.deepEqual(await done(p, 6), ["Sketch 1 4 x 4", "Extrude 1 11 ga thick", "Sketch 2 5 x 4", "Extrude 2 1 thick", "Sketch 3 3/8 across", "Hole 1 3/8 at 1, 1"]);

    // The cut list, by the engine's own numbers, held against plain arithmetic.
    await use(p, "cutlist");
    const plate = 4 * 4 * 0.1196 * STEEL, slab = (5 * 4 - Math.PI * 0.1875 ** 2) * STEEL;
    const weights = async () => (await p.locator('[data-pane="panel"] table').last().textContent())!.match(/[\d.]+(?= lb)/g)!.map(Number);
    const saw = await weights();
    [plate, slab, plate + slab].forEach((w, i) => near(saw[i]!, w, 0.006, `weight ${i + 1} on the cut list`));
    await look_("the cut list");

    // Saved, and opened again after a restart.
    await use(p, "files");
    await p.getByLabel("Your name").fill("Dave");
    await p.getByLabel("Why").fill("The first job");
    await p.getByRole("button", { name: "Save as v1" }).click();
    await p.waitForFunction(() => !document.querySelector(".doc small"));
    const mine = ((await (await fetch(`${url}api/designs`)).json()) as { name: string; design: { item: string; drawn: Record<string, any>[] } }[]).find((d) => d.design?.item === item)!, saved = mine.design.drawn;
    assert.deepEqual(saved.map((d) => d.kind), ["sketch", "extrude", "sketch", "extrude", "sketch", "hole"]);
    const corners = (d: Record<string, any>) => { const all = Object.values(d.points as Record<string, P2>), x = all.map((q) => q[0]), y = all.map((q) => q[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };
    assert.deepEqual([corners(saved[0]!), corners(saved[2]!)], [[0, 4, 0, 4], [-1, 4, 0, 4]]);
    assert.deepEqual([saved[1]!.distance, saved[3]!.distance, saved[2]!.at[2], saved[4]!.at[2]], [0.1196, 1, 0.1196, 1.1196]);
    assert.deepEqual([saved[5]!.into, saved[5]!.depth, corners(saved[4]!), Object.values(saved[4]!.items as Record<string, { d: number }>)[0]!.d], ["Extrude 2", "through", [1, 1, 1, 1], 0.375]);
    await p.reload();
    await built(p);
    await openDesign(p, mine.name);
    await p.locator(".doc b").getByText(`${item} v1`, { exact: true }).waitFor();
    assert.deepEqual(await done(p, 6), ["Sketch 1 4 x 4", "Extrude 1 11 ga thick", "Sketch 2 5 x 4", "Extrude 2 1 thick", "Sketch 3 3/8 across", "Hole 1 3/8 at 1, 1"]);

    // The whole job side by side: what is real shows, what is not says so and shows no number.
    await use(p, "job");
    const tile = (name: string) => p.getByRole("region", { name, exact: true });
    for (const name of ["Model", "Laser", "Drawings", "Cut list", "Shop rules", "Strength"]) assert.ok(await tile(name).isVisible(), name);
    near(Number((await tile("Cut list").textContent())!.match(/([\d.]+) lb$/)![1]), plate + slab, 0.006, "the same weight here");
    assert.match((await tile("Shop rules").textContent())!, /\u2713 \d+ pass/);
    assert.match((await tile("Strength").textContent())!, /Comes later/);
    assert.doesNotMatch((await tile("Strength").textContent())!, /\d/);
    await look_("the whole job");
    t.diagnostic(`${n} words, icons, lines and edges measured`);
    await who.close();
  });
}
