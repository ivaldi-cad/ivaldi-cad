// Fillet, Chamfer, Shell and Combine in the new screen (step S4, piece A5): each line of docs/new-screen-list.md that is one of
// them, by mouse and by keyboard, the same step from both screens as the same design file, and its volume worked out by hand.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";
import { done, drag, errors, find, frames, LOOKS, middle, open, pane, person, size, tidy, use, word } from "./next.page.ts";
import { begin, save } from "./next.plate.ts";
import { focused, inSight, LONG, step, stepOf } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";
import { along, BLOCK, centre, choose, clear, holds, keep, kept, MARK, old, opened, press, ready, rect, says, stand, tabTo, unsaved, volumes } from "./next.solid.ts";

after(() => assert.deepEqual(errors, []));
/** A post 2 by 2 by 4 that stands in the middle of the block and 2 out of the top of it. */
const POST = [rect("Post outline", "top", [0, 0, 0], [3, 1], 2, 2), { kind: "extrude", name: "Post", sketch: "Post outline", distance: 4, way: "toward" }];
const PIN = [rect("Pin outline", "front", [4, 2, 0], [0, 1], 0.5, 3), { kind: "revolve", name: "Pin", sketch: "Pin outline", axis: "y" }];
const ROUND = { kind: "fillet", name: "Fillet 1", into: "Block", edges: { straightAxis: "X" }, r: 0.5 };
const BEVEL = { kind: "chamfer", name: "Chamfer 1", into: "Block", edges: { straightAxis: "Y" }, d: 0.25 };
const HOLLOW = { kind: "shell", name: "Shell 1", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 };
/** What four round edges of this length take away, and four cut off at an angle. */
const rounds = (r: number, long: number) => (4 - Math.PI) * r * r * long, bevels = (d: number, long: number) => 2 * d * d * long;
const still = async (p: Page) => { await ready(p); await p.locator('.view[data-outside="0"]').waitFor(); await centre(p.locator(".turngrip")); };
const edge = (p: Page, part: string, way: string) => p.locator(`[data-edges="${part} ${way}"]`);
const lit = (p: Page) => p.locator(".group.on").evaluateAll((all) => all.map((e) => (e as SVGElement).dataset.edges));
const at = async (p: Page, line: Locator, share = 0.5) => { const q = await along(line, share); await p.mouse.move(q.x, q.y); await frames(p); return q; };
/** Where the top of a box is in the window, that far along X and Y: the ends of its upright edges, which Fillet draws. */
async function tops(p: Page, part: string): Promise<(u: number, v: number) => [number, number]> {
  await done(p, await p.locator(".rule [data-step]").count()); // solids may still be on their way: a view with the plates alone stands closer
  await find(p, "fit"); await use(p, "fillet"); await choose(p, "Part", part).catch(() => {}); await still(p);
  const q = await edge(p, part, "Z").locator(".edgeline").evaluateAll((all) => all.map((e) => { const l = e as unknown as SVGPathElement, q = l.getPointAtLength(l.getTotalLength()), m = l.getScreenCTM()!; return [q.x * m.a + m.e, q.y * m.d + m.f]; }));
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  return (u, v) => [0, 1].map((i) => (1 - u) * ((1 - v) * q[0]![i]! + v * q[1]![i]!) + u * ((1 - v) * q[2]![i]! + v * q[3]![i]!)) as [number, number];
}

test("by mouse: with Fillet a click on an edge lights up the four that run its way, the radius is typed and pulled, and Chamfer does the same", async (t) => {
  const p = await opened(t, "Rounded by hand", [...stand("Far", 12), ...BLOCK]), got = volumes(p);
  await use(p, "fillet"); await still(p);
  assert.deepEqual(await lit(p), ["Block X"]);
  await holds(got, "Block", 64 - rounds(0.125, 8), "an eighth to begin with");
  let q = await at(p, edge(p, "Block", "Z").locator(".hit"));
  assert.equal(await edge(p, "Block", "Z").locator(".edgeline").first().evaluate((e) => getComputedStyle(e).opacity), "1", "pointed at, they all show");
  await p.mouse.click(q.x, q.y);
  assert.deepEqual(await lit(p), ["Block Z"]);
  assert.equal(await edge(p, "Block", "Z").locator(".edgeline").count(), 4);
  assert.equal(await focused(p), "Radius", "the size can be typed at once"); await p.keyboard.type("1/2");
  await holds(got, "Block", 64 - rounds(0.5, 2), "the four upright edges");
  await says(p, /^Rounds the four edges of Block that run along Z, 1\/2 in radius\.$/);
  await still(p);
  const grip = await centre(p.locator(".turngrip")), line = p.locator(".boxes .dimline"), a = await along(line, 0), b = await along(line, 1), l = Math.hypot(b.x - a.x, b.y - a.y);
  await drag(p, grip, (b.x - a.x) / l * 30, (b.y - a.y) / l * 30);
  await ready(p);
  const pulled = stepSize(await size(p, "Radius").inputValue());
  assert.ok(pulled > 0.5 && Number.isInteger(pulled * 16), `${pulled}: pulled on, to a sixteenth`);
  await holds(got, "Block", 64 - rounds(pulled, 2), "as far as it was pulled");
  await still(p);
  q = await at(p, edge(p, "Far", "X").locator(".hit")); await p.mouse.click(q.x, q.y);
  assert.deepEqual(await lit(p), ["Far X"], "an edge of the other box");
  await size(p, "Radius").fill("1/4");
  await holds(got, "Far", 64 - rounds(0.25, 8), "that one now"); await holds(got, "Block", 64, "and this one is whole again");
  await ready(p); await press(p, "Keep it"); await done(p, 5);
  await use(p, "chamfer"); await still(p);
  assert.deepEqual(await lit(p), ["Block X"], "what was rounded already is not offered");
  q = await at(p, edge(p, "Block", "Y").locator(".hit")); await p.mouse.click(q.x, q.y);
  await size(p, "Distance").fill("1/4");
  await says(p, /^Cuts off the four edges of Block that run along Y, 1\/4 from each side\.$/);
  await holds(got, "Block", 64 - bevels(0.25, 4), "cut off at an angle");
  await keep(p, 6);
  const file = await save(p);
  assert.deepEqual(stepOf(file, "Fillet 1"), { name: "Fillet 1", into: "Far", edges: { straightAxis: "X" }, kind: "fillet", r: 0.25 });
  assert.deepEqual(stepOf(file, "Chamfer 1"), { name: "Chamfer 1", into: "Block", edges: { straightAxis: "Y" }, kind: "chamfer", d: 0.25 });
});
const stepSize = (t: string) => { const [a, b] = t.split("-"), of = (x: string) => { const [n, d] = x.split("/").map(Number); return n! / (d ?? 1); }; return of(a!) + (b ? of(b) : 0); };

test("by keyboard alone: a box is rounded, opened again and changed; another is cut off; a third is hollowed out from the side", async (t) => {
  const p = await opened(t, "Rounded by keys", [...BLOCK, ...stand("Second", 10), ...stand("Third", 20)]), got = volumes(p);
  await p.keyboard.press("f"); await ready(p);
  assert.equal(await focused(p), "Radius");
  await p.keyboard.type("1/2");
  await tabTo(p, "Y"); await p.keyboard.press("Space");
  await tabTo(p, "Part"); await p.keyboard.press("Home"); await p.keyboard.press("Home");
  await holds(got, "Block", 64 - rounds(0.5, 4), "round along Y");
  await ready(p); await tabTo(p, "Keep it"); await p.keyboard.press("Enter"); await done(p, 7);
  await step(p, "Fillet 1").focus(); await p.keyboard.press("Shift+F10"); await p.getByRole("menuitem", { name: "Edit" }).press("Enter");
  await size(p, "Radius").waitFor();
  assert.deepEqual([await size(p, "Radius").inputValue(), await lit(p)], ["1/2", ["Block Y"]]);
  await size(p, "Radius").focus(); await p.keyboard.type("3/4"); await tabTo(p, "Z"); await p.keyboard.press("Enter");
  await holds(got, "Block", 64 - rounds(0.75, 2), "changed"); await ready(p);
  await size(p, "Radius").press("Enter"); await done(p, 7);
  for (const [name, label, more] of [["Chamfer", "Distance", "X"], ["Shell", "Wall", ""]] as const) {
    await p.keyboard.press("Control+k"); await p.keyboard.type(name); await p.keyboard.press("Enter"); await ready(p);
    assert.equal(await focused(p), label);
    await p.keyboard.type("1/4");
    if (more) { await tabTo(p, more); await p.keyboard.press("Space"); }
    else { await tabTo(p, "Open side"); await p.keyboard.type("Front"); }
    if (more) { await tabTo(p, "Part"); await p.keyboard.type("Second"); } // the third is the only whole box left for Shell
    if (more) await holds(got, "Second", 64 - bevels(0.25, 8), "cut off"); else await holds(got, "Third", 64 - 7.5 * 1.5 * 3.75, "hollow from the front");
    await ready(p); await size(p, label).press("Enter"); await done(p, more ? 8 : 9);
  }
  const file = await save(p);
  assert.deepEqual([stepOf(file, "Fillet 1").r, stepOf(file, "Fillet 1").edges.straightAxis, stepOf(file, "Chamfer 1").into, stepOf(file, "Shell 1")],
    [0.75, "Z", "Second", { kind: "shell", name: "Shell 1", into: "Third", open: { axis: "Y", side: "min" }, thickness: 0.25 }]);
});

test("by mouse: Shell takes the face that is clicked as the open side, of either box, and the wall is typed and pulled; from a face that was picked first it starts there", async (t) => {
  const p = await opened(t, "Hollow by hand", [...stand("Far", 12), ...BLOCK]), got = volumes(p), top = await tops(p, "Block"), far = await tops(p, "Far");
  await use(p, "shell"); await still(p);
  await holds(got, "Block", 64 - 7.75 * 3.75 * 1.875, "an eighth of wall, open at the top");
  await size(p, "Wall").fill("1/4");
  await holds(got, "Block", 64 - 7.5 * 3.5 * 1.75, "a quarter of wall");
  await still(p);
  const [x0, y0] = top(0.5, 0), under = await along(p.locator('.boxes .rim'), 0), front: [number, number] = [x0, y0 + 40];
  assert.ok(under.x > 0);
  await p.mouse.click(...front);
  await says(p, /^Hollows Block, open at the front, with a wall of 1\/4\.$/);
  await holds(got, "Block", 64 - 7.5 * 1.5 * 3.75, "open at the front");
  await still(p);
  await p.mouse.click(...far(0.5, 0.5));
  await says(p, /^Hollows Far, open at the top/);
  await holds(got, "Far", 64 - 7.5 * 3.5 * 1.75, "the other box"); await holds(got, "Block", 64, "and this one is whole");
  await still(p);
  const line = p.locator(".boxes .dimline"), a = await along(line, 0), b = await along(line, 1), l = Math.hypot(b.x - a.x, b.y - a.y);
  await drag(p, await centre(p.locator(".turngrip")), (b.x - a.x) / l * 20, (b.y - a.y) / l * 20); await ready(p);
  const wall = stepSize(await size(p, "Wall").inputValue());
  assert.ok(wall > 0.25, `${wall}: pulled thicker`);
  await holds(got, "Far", 64 - (8 - 2 * wall) * (4 - 2 * wall) * (2 - wall), "with that wall");
  await keep(p, 5);
  await p.mouse.click(...front); await p.locator(".pickbar").getByText("Front of Block").waitFor();
  await p.locator('.pickbar [data-tool="shell"]').click(); await ready(p);
  assert.equal(await p.locator(".floats").getByLabel("Open side").inputValue(), "Front");
  await keep(p, 6);
  assert.deepEqual(stepOf(await save(p), "Shell 2"), { kind: "shell", name: "Shell 2", into: "Block", open: { axis: "Y", side: "min" }, thickness: 0.125 });
});

test("by mouse: Combine asks for the solid that is kept, then the one that is used up, says in one sentence what will happen, and Swap turns them round", async (t) => {
  const p = await opened(t, "Two into one", [...BLOCK, ...POST, MARK]), got = volumes(p), block = await tops(p, "Block"), post = await tops(p, "Post");
  await use(p, "combine");
  await says(p, /^Click the solid that is kept\.$/);
  assert.ok(!await kept(p));
  await p.mouse.click(...block(0.1, 0.5));
  await says(p, /^Block is kept\. Now click the solid that is used up\.$/);
  await p.mouse.click(...block(0.1, 0.5));
  await says(p, /^Block is the one that is kept\. Click another solid\.$/);
  await p.mouse.click(...post(0.5, 0.5));
  await says(p, /^The two become one part, Block\. Post is used up\.$/);
  await holds(got, "Block", 64 + 8, "joined");
  await press(p, "Cut"); await says(p, /^Block is kept, with the shape of Post taken out of it\. Post is used up\.$/);
  await holds(got, "Block", 64 - 8, "the block less the post"); await ready(p);
  await press(p, "Swap"); await says(p, /^Post is kept, with the shape of Block taken out of it\. Block is used up\.$/);
  await holds(got, "Post", 16 - 8, "the post less the block"); await ready(p);
  await press(p, "Intersect"); await says(p, /^Only what the two share is kept, as Post\. Block is used up\.$/);
  await holds(got, "Post", 8, "what they share"); await ready(p);
  await press(p, "Swap"); await press(p, "Cut"); await holds(got, "Block", 56, "turned back"); await ready(p);
  await press(p, "Keep it"); await done(p, 6);
  assert.deepEqual(stepOf(await save(p), "Combine 1"), { kind: "combine", name: "Combine 1", into: "Block", tool: "Post", op: "cut" });
});

test("by keyboard alone: a pin is taken out of a block with Combine, opened again, joined instead, let go of, and nothing changed", async (t) => {
  const p = await opened(t, "Less a pin", [...BLOCK, ...PIN]), got = volumes(p);
  await p.keyboard.press("Control+k"); await p.keyboard.type("Combine"); await p.keyboard.press("Enter");
  await says(p, /^Click the solid that is kept\.$/);
  assert.equal(await focused(p), "Kept");
  await p.keyboard.type("Block"); await tabTo(p, "Used up"); await p.keyboard.type("Pin");
  await says(p, /^The two become one part, Block/);
  await tabTo(p, "Cut"); await p.keyboard.press("Space");
  await holds(got, "Block", 64 - Math.PI / 4, "the inch of the pin inside the block, taken out");
  await ready(p); await tabTo(p, "Keep it"); await p.keyboard.press("Enter"); await done(p, 5);
  const was = await save(p);
  await step(p, "Combine 1").dblclick(); await ready(p);
  assert.deepEqual([await p.locator(".floats").getByLabel("Kept").inputValue(), await p.locator(".floats").getByLabel("Used up").inputValue()], ["Block", "Pin"]);
  await tabTo(p, "Join"); await p.keyboard.press("Enter");
  await holds(got, "Block", 64 + Math.PI / 2, "with the two inches that stand out");
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.ok(!await unsaved(p));
  assert.equal(stepOf(was, "Combine 1").op, "cut");
});

test("the same four steps made on both screens are the same design file but for name and time, with the volumes worked out by hand", async (t) => {
  const files: string[] = [], drawn = [...BLOCK, ...stand("Second", 10), ...stand("Third", 20), ...POST.map((d) => ({ ...d, ...("at" in d && { at: [40, 0, 0] }) })), rect("Slab outline", "top", [40, 0, 0], [0, 0], 8, 4), { kind: "extrude", name: "Slab", sketch: "Slab outline", distance: 2, way: "toward" }];
  for (const isNew of [false, true]) {
    const p = await opened(t, isNew ? "Boxes new" : "Boxes old", drawn), got = volumes(p);
    if (isNew) {
      await use(p, "fillet"); await choose(p, "Part", "Block"); await press(p, "Z"); await size(p, "Radius").fill("0.5"); await keep(p, 11);
      await use(p, "chamfer"); await choose(p, "Part", "Second"); await press(p, "Y"); await size(p, "Distance").fill("1/4"); await keep(p, 12);
      await use(p, "shell"); await choose(p, "Part", "Third"); await choose(p, "Open side", "Left"); await size(p, "Wall").fill("0.25"); await keep(p, 13);
      await use(p, "combine"); await choose(p, "Kept", "Slab"); await choose(p, "Used up", "Post"); await press(p, "Cut"); await ready(p); await press(p, "Keep it"); await done(p, 14);
    } else {
      await use(p, "oldscreen"); await p.locator("[data-fillet]").waitFor();
      const make = async (kind: string, more: (d: Locator) => Promise<void>) => { await p.locator(`[data-${kind}]`).click(); await more(old(p)); await old(p).locator("[data-solid-ok]:not([disabled])").click(); await old(p).waitFor({ state: "detached" }); };
      await make("fillet", async (d) => { await d.getByLabel("Part").selectOption("Block"); await d.getByLabel("Edge group").selectOption("Z"); await d.getByLabel("Radius").fill("0.5"); });
      await make("chamfer", async (d) => { await d.getByLabel("Part").selectOption("Second"); await d.getByLabel("Edge group").selectOption("Y"); await d.getByLabel("Distance").fill("1/4"); });
      await make("shell", async (d) => { await d.getByLabel("Part").selectOption("Third"); await d.getByLabel("Opening axis").selectOption("X"); await d.getByLabel("Opening side").selectOption("min"); await d.getByLabel("Wall thickness").fill("0.25"); });
      await make("combine", async (d) => { await d.getByLabel(/Target.*keep/).selectOption("Slab"); await d.getByLabel(/Tool.*consume/).selectOption("Post"); await d.getByLabel("Operation").selectOption("cut"); });
    }
    await holds(got, "Block", 64 - rounds(0.5, 2), "four rounded edges");
    await holds(got, "Second", 64 - bevels(0.25, 4), "four cut off");
    await holds(got, "Third", 64 - 7.75 * 3.5 * 1.5, "an open box");
    await holds(got, "Slab", 56, "a slab less a post");
    if (!isNew) await p.getByRole("tab", { name: /^Sketch/ }).click();
    files.push(await save(p));
  }
  assert.equal(JSON.stringify(JSON.parse(files[1]!).drawn), JSON.stringify(JSON.parse(files[0]!).drawn), "letter for letter");
  assert.deepEqual(Object.keys(JSON.parse(files[1]!)), Object.keys(JSON.parse(files[0]!)));
});

test("Part of E40: 0, less, nothing, a hair, a mile, 1/0 and a word get into no box of these tools, in words that name it; one that is too big for the box is refused by the modeller, and the whole solid stays", async (t) => {
  const p = await opened(t, "Bad sizes", BLOCK), sent: string[] = [];
  p.on("request", (r) => { if (r.url().endsWith("/api/solids")) sent.push(r.postData()!); });
  for (const [tool, label, says_, big, why] of [["fillet", "Radius", "radius", "3", /half the shortest|does not fit|fit/i], ["chamfer", "Distance", "distance", "3", /half the shortest|fit/i], ["shell", "Wall", "wall thickness", "2", /shell thickness must|thinner/i]] as const) {
    await use(p, tool); await ready(p);
    for (const bad of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"]) {
      const n = sent.length;
      await size(p, label).fill(bad); await frames(p);
      assert.ok(!await kept(p), `${label} ${bad}`);
      assert.equal(await size(p, label).getAttribute("aria-invalid"), "true", `${label} ${bad}`);
      await size(p, label).press("Enter");
      await says(p, bad === "0.0000001" ? /\S/ : new RegExp(`^Enter a ${says_} greater than 0 and at most \\d+ inches\\.$`));
      assert.ok(await p.locator(".floats").count(), "and it is not kept");
      await p.waitForTimeout(250);
      assert.ok(!sent.slice(n).some((x) => !/"(r|d|thickness)":0\.125/.test(x)), `${bad} is not asked`);
    }
    await size(p, label).fill(big); await says(p, why);
    await p.locator(".floats .sz.err").waitFor();
    assert.ok(!await kept(p));
    assert.equal(await p.locator(".view").getAttribute("data-shown"), "1", "the solid stays");
    await size(p, label).fill("1/4"); await ready(p);
    assert.equal(await p.locator(".floats .err").count(), 0);
    await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  }
  assert.ok(!await unsaved(p));
});

test("saved ones are opened, looked at and closed and the design is the same letter for letter, also one with more places than are shown", async (t) => {
  const drawn = [...BLOCK, { ...ROUND, r: 0.1234567 }, ...stand("Second", 10), { ...BEVEL, into: "Second" }, ...stand("Third", 20), { ...HOLLOW, into: "Third" }, { ...POST[0]!, at: [30, 0, 0] }, POST[1]!, ...stand("Fourth", 30), { kind: "combine", name: "Combine 1", into: "Fourth", tool: "Post", op: "join" }];
  const p = await opened(t, "Looked at", drawn);
  for (const [name, label, shows] of [["Fillet 1", "Radius", "0.1234567"], ["Chamfer 1", "Distance", "1/4"], ["Shell 1", "Wall", "1/4"], ["Combine 1", "", ""]] as const) for (const how of ["Enter", "Escape"]) {
    await step(p, name).dblclick(); await ready(p);
    if (label) { assert.equal(await size(p, label).inputValue(), shows); if (shows.length > 5) assert.match((await word(p))!, /0\.1234567 in radius/); }
    if (how === "Escape") await p.keyboard.press("Escape"); else await press(p, "Keep it");
    await p.locator(".floats").waitFor({ state: "detached" });
    assert.ok(!await unsaved(p), `${name}, ${how}`);
  }
  await step(p, "Block").dblclick(); await size(p, "Thick").fill("2-1/2"); await keep(p, drawn.length);
  const now = JSON.parse(await save(p)).drawn;
  assert.equal(JSON.stringify(now.slice(2)), JSON.stringify(drawn.slice(2)), "letter for letter");
});

test("a part that is hidden is not offered and catches no click, one that stands before an edge covers it, and what cannot be worked on says why", async (t) => {
  const wall = [rect("Screen outline", "top", [0, -3, 0], [-1, 0], 10, 1), { kind: "extrude", name: "Screen", sketch: "Screen outline", distance: 6, way: "toward" }];
  const p = await opened(t, "Hidden", [...wall, ...BLOCK, ...PIN, MARK]);
  await p.locator('.view[data-shown="4"]').waitFor(); await find(p, "fit"); await use(p, "fillet"); await still(p);
  const front = await along(edge(p, "Block", "X").locator(".hit").first(), 0.5);
  await press(p, "Z"); await p.mouse.click(front.x, front.y); await frames(p);
  assert.deepEqual(await lit(p), ["Block Z"], "the screen stands before that edge");
  await p.keyboard.press("Escape");
  await pane(p, "tree").getByLabel("Show Screen").click();
  await use(p, "fillet"); await still(p); await press(p, "Z");
  assert.equal(await p.locator('[data-edges^="Screen"]').count(), 0);
  assert.equal(await p.locator(".floats").getByLabel("Part").count(), 0, "one box, nothing to choose");
  await p.mouse.click(front.x, front.y); await frames(p);
  assert.deepEqual(await lit(p), ["Block X"], "and now it does not");
  await p.keyboard.press("Escape");
  await use(p, "combine");
  assert.deepEqual((await p.locator(".floats").getByLabel("Kept").locator("option:not([disabled])").allTextContents()), ["Block", "Pin"]);
  await p.keyboard.press("Escape");
  await pane(p, "tree").locator(".row .pick").filter({ hasText: "Pin" }).first().click();
  for (const tool of ["fillet", "shell"]) { await use(p, tool); await says(p, /^Pin is not a plain box\. Only a plain box can take this/); assert.equal(await p.locator(".floats").count(), 0); await pane(p, "tree").locator(".row .pick").filter({ hasText: "Pin" }).first().click(); if (!await p.locator(".pickbar").count()) await pane(p, "tree").locator(".row .pick").filter({ hasText: "Pin" }).first().click(); }
  // What was picked for one step is not there for the next.
  await use(p, "combine"); assert.equal(await p.locator(".floats").getByLabel("Kept").inputValue(), "Pin"); await p.keyboard.press("Escape");
  await use(p, "combine"); assert.equal(await p.locator(".floats").getByLabel("Kept").inputValue(), ""); await says(p, /^Click the solid that is kept/); await p.keyboard.press("Escape");
});

test("a Combine that leaves nothing, or whose solid is gone, says so, cannot be kept, and the solids stay as they were", async (t) => {
  const p = await opened(t, "Leaves nothing", [...BLOCK, ...stand("Far", 12), ...stand("Third", 24), rect("Fourth outline", "top", [28, 1, 0], [0, 0], 2, 2), { kind: "extrude", name: "Fourth", sketch: "Fourth outline", distance: 4, way: "toward", off: true }, { kind: "combine", name: "Combine 1", into: "Third", tool: "Fourth", op: "cut" }]);
  await use(p, "combine"); await choose(p, "Kept", "Block"); await choose(p, "Used up", "Far"); await press(p, "Intersect");
  await p.locator(".nx .word.bad").waitFor(); assert.match((await word(p))!, /nothing|share|touch|leaves/i);
  assert.ok(!await kept(p)); assert.equal(await p.locator(".view").getAttribute("data-shown"), "3", "all three are still there");
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  await step(p, "Combine 1").dblclick();
  await p.locator(".nx .word.bad").waitFor();
  assert.match((await p.locator(".floats").getByLabel("Used up").locator("option:checked").textContent())!, /Fourth.*unavailable/);
  assert.ok(!await kept(p));
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.ok(!await unsaved(p));
});

test("with the timeline rolled back a new step goes in there, only what is built by then is offered, and letting go leaves the marker where it was", async (t) => {
  const p = await opened(t, "Rolled back", [...BLOCK, ...POST, ...stand("Later", 12)]), marker = p.getByRole("slider", { name: "Built up to here" }), at = () => marker.getAttribute("aria-valuenow");
  await marker.press("ArrowLeft"); await marker.press("ArrowLeft"); assert.equal(await at(), "4");
  for (const [tool, list] of [["fillet", "Part"], ["chamfer", "Part"], ["shell", "Part"], ["combine", "Kept"]] as const) {
    await use(p, tool); await p.locator(".floats").waitFor();
    assert.deepEqual(await p.locator(".floats").getByLabel(list, { exact: true }).locator("option:not([disabled])").allTextContents(), ["Block", "Post"], tool);
    await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
    assert.equal(await at(), "4", `${tool} let go of`);
  }
  await use(p, "fillet"); await choose(p, "Part", "Block"); await keepIt(p, 7);
  assert.equal(await at(), "7", "a change puts the marker at the end again"); await marker.press("ArrowLeft"); await marker.press("ArrowLeft");
  await use(p, "combine"); await choose(p, "Kept", "Block"); await choose(p, "Used up", "Post"); await press(p, "Cut"); await keepIt(p, 8);
  assert.deepEqual(JSON.parse(await save(p)).drawn.map((d: { name: string }) => d.name), ["Block outline", "Block", "Post outline", "Post", "Fillet 1", "Combine 1", "Later outline", "Later"]);
});

test("a tool that is picked before the modeller has built the design waits for it, and brings what it works on into sight", async (t) => {
  for (const tool of ["combine", "fillet"]) {
    const p = await open(await person()); t.after(() => p.context().close());
    let go = () => {}; const free = new Promise<void>((r) => { go = r; });
    await p.route("**/api/solids", async (r) => { await free; await r.continue().catch(() => {}); });
    await begin(p, `Early ${tool}`, [...BLOCK, ...POST, MARK]);
    await use(p, tool); go();
    await p.locator('.view[data-shown="3"][data-outside="0"]').waitFor();
    if (tool === "combine") { await says(p, /^Click the solid that is kept\.$/); await choose(p, "Kept", "Block"); await choose(p, "Used up", "Post"); }
    await keepIt(p, 6);
  }
});
const keepIt = async (p: Page, n: number) => { await ready(p); await press(p, "Keep it"); await done(p, n); };

test("Part of E48: the modeller's answer for a radius, held back while a newer one is typed, never shows over it", async (t) => {
  const p = await opened(t, "Late radius", BLOCK);
  let go = () => {}; const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { if (/"r":0\.5/.test(r.request().postData()!)) await free; await r.continue().catch(() => {}); });
  await use(p, "fillet"); await ready(p);
  await size(p, "Radius").fill("1/2");
  await p.waitForRequest((r) => /"r":0\.5/.test(r.postData() ?? ""));
  await size(p, "Radius").fill("3"); await p.locator(".nx .word.bad").waitFor();
  const said = await word(p);
  go(); await p.waitForTimeout(400);
  assert.equal(await word(p), said); assert.ok(!await kept(p));
  await size(p, "Radius").fill("1/4"); await keep(p, 3);
  assert.equal(stepOf(await save(p), "Fillet 1").r, 0.25);
});

test("Part of E21 and E56: a wall that no longer fits its box is marked and says why, opens here, and the mark goes when the box is put back", async (t) => {
  const p = await opened(t, "Too thin", [...BLOCK, { ...HOLLOW, thickness: 1 }]), broken = p.locator('.rule [data-step="Shell 1"][data-state="broken"]');
  const deep = async (n: string) => { await step(p, "Block").dblclick(); await size(p, "Thick").fill(n); };
  await deep("1"); await ready(p); await size(p, "Thick").press("Enter"); await broken.waitFor();
  assert.match((await broken.getAttribute("title"))!, /shell thickness/i);
  await step(p, "Shell 1").dblclick(); await size(p, "Wall").waitFor(); await says(p, /shell thickness/i);
  assert.equal(await size(p, "Wall").inputValue(), "1"); assert.ok(!await kept(p));
  await p.keyboard.press("Escape");
  await deep("2"); await keep(p, 3);
  assert.equal(await broken.count(), 0);
});

test("half made they go on from one screen to the other, a red size is not lost without a word, Undo takes one step at a time, and leaving asks first", async (t) => {
  const p = await opened(t, "Between screens", [...BLOCK, ...stand("Second", 10)]), asked: string[] = [];
  await use(p, "fillet"); await press(p, "Z"); await size(p, "Radius").fill("1/2"); await size(p, "Radius").fill("abc");
  await use(p, "oldscreen");
  await old(p).getByRole("status").filter({ hasText: /Radius "abc" could not be read in the new screen/ }).waitFor();
  assert.deepEqual([await old(p).getByLabel("Edge group").inputValue(), await old(p).getByLabel("Radius").inputValue()], ["Z", "0.5"]);
  await old(p).getByLabel("Radius").fill("3/8"); await old(p).getByRole("status").filter({ hasText: /abc/ }).waitFor({ state: "detached" });
  await p.goBack(); await ready(p);
  assert.equal(await size(p, "Radius").inputValue(), "3/8");
  await keep(p, 5);
  // A change on the old screen between two on this one keeps its own place in Undo.
  await use(p, "oldscreen"); await p.locator("[data-chamfer]").click(); await old(p).getByLabel("Part").selectOption("Block").catch(() => {}); await old(p).getByRole("button", { name: "Cancel" }).click();
  await p.locator("[data-shell]").click(); await old(p).getByLabel("Wall thickness").fill("1/4"); await old(p).locator("[data-solid-ok]:not([disabled])").click(); await p.goBack(); await done(p, 6);
  await step(p, "Fillet 1").dblclick(); await size(p, "Radius").fill("1/4"); await keep(p, 6);
  await p.keyboard.press("Control+z"); await done(p, 6); assert.match(await step(p, "Fillet 1").textContent() ?? "", /3\/8/);
  await p.keyboard.press("Control+z"); await done(p, 5); assert.equal(await step(p, "Shell 1").count(), 0);
  await p.keyboard.press("Control+z"); await done(p, 4);
  // A bad wall left on the old screen, and a Combine that waits for its second solid.
  await use(p, "shell"); await ready(p); await use(p, "oldscreen"); await old(p).getByLabel("Wall thickness").fill("x"); await p.goBack();
  await p.locator(".floats .sz.err").waitFor(); assert.ok(!await kept(p)); await size(p, "Wall").press("Enter"); await says(p, /^Enter a wall thickness/);
  await size(p, "Wall").fill("1/4"); await ready(p); await p.keyboard.press("Escape");
  await use(p, "combine"); await choose(p, "Kept", "Block"); await use(p, "oldscreen"); await old(p).waitFor();
  assert.ok(await old(p).locator("[data-solid-ok]").isDisabled());
  await p.goBack(); await says(p, /^Block is kept\. Now click/); await p.keyboard.press("Escape");
  // Typed and not kept: another file asks, and so does closing or loading the page again.
  assert.ok(!await unsaved(p));
  const warns = () => p.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  await use(p, "chamfer"); await ready(p); assert.ok(!await warns(), "nothing typed yet");
  await size(p, "Distance").fill("1/4"); await frames(p); assert.ok(await warns(), "typed");
  await size(p, "Distance").fill("1/8"); await frames(p); assert.ok(!await warns(), "as it was");
  await size(p, "Distance").fill("no"); await frames(p); assert.ok(await warns(), "a size that is refused too");
  p.on("dialog", (d) => { asked.push(d.message()); void d.dismiss(); });
  await p.locator(".doc").click();
  await p.locator(".nx input[type=file]").setInputFiles({ name: "Other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Other", item: "Other", version: "v2", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: BLOCK })) });
  for (let i = 0; i < 40 && !asked.length; i++) await p.waitForTimeout(50);
  assert.equal(asked.length, 1); assert.equal(await size(p, "Distance").inputValue(), "no");
});

for (const look of LOOKS) test(`every box of these tools at 1366 x 768 in the ${look} look: nothing covers a size box or a grip, runs out of the window or is hard to read`, async (t) => {
  const p = await opened(t, `Boxes ${look}`, [...BLOCK, ...POST, ...stand("Second", 12)], { bypassCSP: true, colorScheme: look });
  const sees = async (when: string) => { await ready(p); await inSight(p, when); await clear(p, when); await tidy(p, when); await contrast(p, when); };
  for (const [tool, label, picks] of [["fillet", "Radius", ["X", "Y", "Z"]], ["chamfer", "Distance", ["Z"]], ["shell", "Wall", ["Top", "Front", "Right", "Bottom"]]] as const) {
    await use(p, tool);
    for (const pick of picks) { if (tool === "shell") await choose(p, "Open side", pick); else await press(p, pick); await still(p); await sees(`${tool} ${pick}`); }
    await size(p, label).fill(LONG); await inSight(p, `${tool}, red`); await size(p, label).fill("1/4"); await ready(p);
    await p.keyboard.press("Escape");
  }
  await use(p, "combine"); await frames(p); await clear(p, "combine"); await tidy(p, "combine"); await contrast(p, "combine");
  await choose(p, "Kept", "Block"); await choose(p, "Used up", "Post"); await sees("combined");
});

// The review of piece A5: three faults, each as it was found.
const DEEP = { sizes: [{ name: "deep", value: 2 }] };
/** The block, as deep as a size with a name says, or a sum with one. */
const named = (distance: string, name = "Block", x = 0) => { const [outline, pulled] = stand(name, x); return [outline!, { ...pulled!, distance }]; };
const drawnNow = async (p: Page) => JSON.parse(await save(p)).drawn as Record<string, any>[];
/** Every number that is drawn, or shown on a step or in a box, is one, and what is worked with is inside the window, under the bar. */
const whole = async (p: Page, when: string) => {
  await clear(p, when);
  assert.deepEqual(await p.evaluate(() => {
    const bar = document.querySelector(".bar")!.getBoundingClientRect(), out: string[] = [];
    for (const e of document.querySelectorAll(".over *")) for (const a of e.attributes) if (/NaN|Infinity/.test(a.value)) out.push(`${e.getAttribute("class")} ${a.name}`);
    for (const e of document.querySelectorAll(".floats .spot, .turngrip, .pull .head")) { const r = e.getBoundingClientRect(); if (!(r.left >= 0 && r.right <= innerWidth && r.top >= bar.bottom - 1 && r.bottom <= innerHeight)) out.push(`${e.getAttribute("class")} at ${r.left}, ${r.top}`); }
    for (const e of document.querySelectorAll(".rule, .floats, .word, .pickbar")) if (/NaN/.test(e.textContent!)) out.push(e.textContent!);
    for (const e of document.querySelectorAll<HTMLInputElement>(".floats input")) if (/NaN/.test(e.value)) out.push(e.ariaLabel!);
    return out;
  }), [], when);
};

/** Looks straight at a side of the piece and clicks it. */
const face = async (p: Page, side: string) => {
  await p.keyboard.press("Home"); await frames(p);
  // The cube shows three sides at a time: it is turned until this one is seen.
  const it = p.locator(`.cube [data-side="${side}"]`);
  await p.locator(".view canvas").focus();
  for (let i = 0; i < 60 && !await it.count(); i++) { await p.keyboard.press(side === "bottom" ? "ArrowDown" : "ArrowRight"); await frames(p); }
  await it.press("Enter");
  await frames(p); await find(p, "fit"); await frames(p);
  const m = await middle(p); await p.mouse.click(m.x, m.y);
};

for (const [deep, high] of [["deep", 2], ["deep / 2", 1]] as const) test(`every side of a box as deep as "${deep}" opens where it was picked, and the front is saved as the front`, async (t) => {
  const p = await open(await person()); t.after(() => p.context().close());
  await begin(p, `Open ${high}`, named(deep), DEEP);
  await p.locator('.view[data-shown="1"]').waitFor();
  for (const side of ["Top", "Bottom", "Left", "Right", "Back", "Front"]) {
    await face(p, side.toLowerCase());
    await p.locator(".pickbar b", { hasText: `${side} of Block` }).waitFor();
    await p.locator('.pickbar [data-tool="shell"]').click(); await ready(p);
    assert.equal(await p.locator(".floats").getByLabel("Open side", { exact: true }).inputValue(), side);
    await says(p, new RegExp(`open at the ${side.toLowerCase()}`));
    if (side !== "Front") { await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" }); }
  }
  await press(p, "Keep it"); await done(p, 3);
  const steps = await drawnNow(p);
  assert.deepEqual(steps[2]!.open, { axis: "Y", side: "min" });
  assert.equal(steps[1]!.distance, deep, "the name of the size stays in the file");
});

for (const colorScheme of LOOKS) test(`Extrude, Fillet, Chamfer, Shell and Combine draw a box as deep as a named size, or half of it, as it stands (${colorScheme})`, async (t) => {
  const p = await open(await person({ colorScheme })); t.after(() => p.context().close());
  for (const [deep, high] of [["deep", 2], ["deep / 2", 1]] as const) {
    await begin(p, `Drawn ${high} ${colorScheme}`, [...named(deep), ...named(deep, "Second", 6)], DEEP);
    await p.locator('.view[data-shown="2"]').waitFor(); await find(p, "fit");
    assert.match((await step(p, "Block").textContent())!, new RegExp(`${high} thick`));
    for (const tool of ["fillet", "chamfer", "shell"]) {
      await use(p, tool); await still(p); await whole(p, `${tool} ${deep}`);
      // The upright edges are as long as the box is deep: its sizes in the picture come from the same sum.
      if (tool !== "shell") { const long = await edge(p, "Second", "X").locator(".edgeline").count(); assert.equal(long, 4); }
      await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
    }
    await use(p, "combine"); await choose(p, "Kept", "Block"); await choose(p, "Used up", "Second"); await ready(p); await whole(p, `combine ${deep}`);
    p.once("dialog", (d) => void d.accept());
    await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
    await step(p, "Block").click(); await p.locator(".pickbar .main", { hasText: String(high) }).waitFor(); await whole(p, "picked");
    await step(p, "Block").dblclick(); await size(p, "Thick").waitFor(); await ready(p);
    assert.equal(await size(p, "Thick").inputValue(), String(high)); await says(p, new RegExp(`${high} thick`)); await whole(p, `extrude ${deep}`);
    await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
    assert.ok(!await unsaved(p), "looked at only");
    await use(p, "shell"); await press(p, "Let it go");
  }
});

/** Holds back every answer of the modeller from here on, until it is let go. */
const holdSolids = async (p: Page) => { let go = () => {}; const held = new Promise<void>((r) => { go = r; }); await p.route("**/api/solids", async (r) => { await held; await r.continue(); }); return go; };
const TWO = [...BLOCK, ...POST];
for (const [tool, label, kind, first] of [["fillet", "Radius", "fillet", TWO], ["chamfer", "Distance", "chamfer", TWO], ["shell", "Wall", "shell", TWO], ["combine", "", "combine", TWO], ["extrude", "Thick", "extrude", [...BLOCK, rect("Free", "top", [12, 0, 0], [0, 0], 2, 2)]], ["revolve", "Angle", "revolve", [...BLOCK, rect("Free", "front", [12, 0, 0], [1, 1], 2, 2)]]] as const) test(`${tool}: a Keep that waits for the modeller is finished before the next tool starts, which then works on what was made`, async (t) => {
  const p = await opened(t, `Kept first ${tool}`, first as object[]);
  await use(p, tool); if (tool !== "combine") await ready(p); else { await choose(p, "Kept", "Block"); await choose(p, "Used up", "Post"); }
  const go = await holdSolids(p);
  if (label) await size(p, label).fill(tool === "revolve" ? "90" : "3/8"); else await p.locator(".floats").getByRole("button", { name: "Cut", exact: true }).click();
  if (label) await p.keyboard.press("Enter"); else await press(p, "Keep it");
  await p.locator('.floats .ok[aria-busy="true"]').waitFor();
  await use(p, "chamfer"); await frames(p);
  await says(p, / is kept first\.$/);
  go();
  await p.locator(`.rule [data-step]`).nth(first.length).waitFor();
  await p.waitForFunction(() => !document.querySelector('.floats [aria-busy="true"]'));
  // The next tool came by itself, or says why it cannot work on what is there now.
  await p.locator('.floats[aria-label="Chamfer"]').or(p.locator(".nx .word", { hasText: /plain box/ })).first().waitFor();
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  const made = (await drawnNow(p)).slice(first.length);
  assert.deepEqual(made.map((d) => d.kind), [kind]);
  assert.equal(made[0]!.r ?? made[0]!.d ?? made[0]!.thickness ?? made[0]!.distance ?? made[0]!.angle ?? made[0]!.op, tool === "revolve" ? 90 : tool === "combine" ? "cut" : 0.375);
});

test("a size that was typed and not kept is not thrown away without a word: the same tool again leaves it, another tool, the timeline and the marker ask first", async (t) => {
  const p = await opened(t, "Asked first", [...BLOCK, ...POST]), asked: string[] = [];
  let yes = false;
  p.on("dialog", (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  await use(p, "fillet"); await still(p); await size(p, "Radius").fill("3/8"); await ready(p);
  await use(p, "fillet"); await frames(p);
  assert.equal(await size(p, "Radius").inputValue(), "3/8"); assert.equal(await focused(p), "Radius"); assert.deepEqual(asked, []);
  await use(p, "shell"); await step(p, "Post").click(); await step(p, "Post").dblclick(); await step(p, "Post").click({ button: "right" });
  assert.ok(asked.length >= 4, asked.join());
  for (const a of asked) assert.match(a, /^Leave without keeping it\? Fillet 1 is not in the design yet; it will be lost\.$/);
  assert.equal(await size(p, "Radius").inputValue(), "3/8", "no: it is still there"); assert.equal(await p.locator(".menu").count(), 0);
  yes = true;
  await use(p, "shell"); await p.locator('.floats[aria-label="Shell"]').waitFor(); await ready(p);
  assert.equal(await size(p, "Wall").inputValue(), "1/8");
  const n = asked.length;
  await use(p, "chamfer"); await p.locator('.floats[aria-label="Chamfer"]').waitFor(); assert.equal(asked.length, n, "nothing was typed, so nothing is asked");
  await size(p, "Distance").fill("3/8"); await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" }); assert.equal(asked.length, n, "Escape is the answer itself");
  assert.ok(!await unsaved(p));
});
