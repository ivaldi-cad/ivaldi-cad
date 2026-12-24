// The new screen's panels (step S3, first half): they float over the part, move by mouse and by key, stay inside a smaller
// window, are where they were after closing, and come back with one command; and the piece is framed in what they leave clear.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { box, built, drag, errors, frames, near, open, openFile, pane, person, plate, SIZES, tidy, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

for (const size of SIZES) {
  const at = `${size.width} x ${size.height}`;
  test(`at ${at} panels move by their heading and by the arrow keys, stay inside a smaller window, are where they were after closing, and one command puts them back`, async () => {
    const who = await person({ viewport: size });
    let p = await open(who);
    const where = async () => ({ tree: await box(p, '[data-pane="tree"]'), panel: await box(p, '[data-pane="panel"]') });
    const same = (saw: Awaited<ReturnType<typeof where>>, want: typeof saw, what: string) => { for (const id of ["tree", "panel"] as const) { near(saw[id].x, want[id].x, 1, `${what}, ${id} across`); near(saw[id].y, want[id].y, 1, `${what}, ${id} down`); } };
    await use(p, "cutlist");
    const home = await where();
    for (const [id, dx, dy] of [["tree", 90, 130], ["panel", -160, 40]] as const) {
      const h = await box(p, `[data-pane="${id}"] h2`);
      await drag(p, { x: h.x + 20, y: h.y + 8 }, dx, dy);
      const now = (await where())[id];
      near(now.x, home[id].x + dx, 2, `${id} across`);
      near(now.y, home[id].y + dy, 2, `${id} down`);
    }
    const put = await where();
    await p.getByRole("button", { name: /^Move Parts/ }).focus();
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowDown");
    const left = await where();
    near(left.tree.x, put.tree.x + 16, 1, "an arrow key moves it across");
    near(left.tree.y, put.tree.y + 16, 1, "and down");

    await p.close();
    p = await open(who);
    same(await where(), left, "after closing and opening again");
    await p.getByRole("button", { name: "Close Parts" }).click();
    assert.equal(await pane(p, "tree").count(), 0);
    await p.reload();
    await built(p);
    assert.equal(await pane(p, "tree").count(), 0, "a closed one stays closed");
    await p.getByRole("button", { name: "Parts list" }).click();
    await use(p, "cutlist");
    await use(p, "cutlist");
    same(await where(), left, "closed and opened, each is where it was");

    // In a small window everything is still in sight; in the big one again it is back where it was put.
    await p.setViewportSize({ width: 900, height: 600 });
    for (const [id, r] of Object.entries(await where())) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 900 && r.y + r.height <= 600, `${id} is inside a small window: ${JSON.stringify(r)}`);
    await p.setViewportSize(size);
    same(await where(), left, "the window made big again");

    // The window on the right is as wide as you pull it.
    const wide = left.panel.width, edge = await box(p, '[data-pane="panel"] .edge');
    await drag(p, { x: edge.x + 4, y: edge.y + edge.height / 2 }, -60, 0);
    near((await where()).panel.width, wide + 60, 2, "its edge pulled out");
    await p.locator('[data-pane="panel"] .edge').focus();
    await p.keyboard.press("ArrowRight");
    near((await where()).panel.width, wide + 44, 2, "an arrow key makes it narrower");
    await p.reload();
    await built(p);
    near((await where()).panel.width, wide + 44, 2, "and the width is kept");

    await use(p, "panes");
    await p.getByRole("menuitem", { name: "Put panels back" }).click();
    same(await where(), home, "Put panels back");
    near((await where()).panel.width, home.panel.width, 1, "with its first width");
    await tidy(p, "every panel put back");
    await who.close();
  });
}

test("a window mostly covered by panels still shows the whole piece, and a panel frames it again only while nobody has turned the view", async () => {
  const who = await person({ viewport: { width: 520, height: 480 } }), p = await open(who);
  await openFile(p, "Covered", [plate("Floor", [0, 0, 0.1196], 40, 20)]);
  await use(p, "files"); // closes it
  const far = () => p.locator(".view").getAttribute("data-far").then(Number);
  const drawn = () => p.evaluate(async () => {
    // Where the piece really is in the picture: the box round every dot of it that is not clear.
    const c = document.querySelector<HTMLCanvasElement>(".view canvas")!, d = document.createElement("canvas"), g = d.getContext("2d")!;
    d.width = c.width; d.height = c.height; g.drawImage(c, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data; let l = 1e9, r = -1, t = 1e9, b = -1;
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 40) { const x = (i >> 2) % c.width, y = Math.floor((i >> 2) / c.width); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    return { l, r, t, b, w: c.width, h: c.height };
  });
  await use(p, "cutlist");
  await frames(p);
  const panels = [await box(p, '[data-pane="tree"]'), await box(p, '[data-pane="panel"]')];
  assert.ok(panels[0]!.width + panels[1]!.width > 520, "the two panels cover the window from side to side");
  const small = await drawn();
  assert.ok(small.r - small.l > 100, `the piece is there to see: ${JSON.stringify(small)}`);
  assert.ok(small.l > 0 && small.t > 0 && small.r < small.w - 1 && small.b < small.h - 1, `and whole: ${JSON.stringify(small)}`);
  assert.ok(Number.isFinite(await far()));

  // In a window with room the piece sits in the clear part, and moves over as a panel opens.
  await p.setViewportSize({ width: 1366, height: 768 });
  await use(p, "cutlist");
  await frames(p);
  const open_ = await drawn(), alone = await far();
  await use(p, "cutlist");
  await frames(p);
  const beside = await drawn();
  assert.ok(beside.l + beside.r < open_.l + open_.r - 100, "it moves over for the panel");
  assert.ok((await far()) >= alone);

  // Turned by hand it stays exactly as it was left, whatever opens.
  await p.locator(".view canvas").focus();
  await p.keyboard.press("ArrowLeft");
  await frames(p);
  const turned = await drawn(), at = await far();
  await use(p, "cutlist");
  await frames(p);
  assert.deepEqual(await drawn(), turned, "closing a panel does not move a view you turned");
  assert.equal(await far(), at);
  await p.keyboard.press("F6");
  await frames(p);
  assert.notDeepEqual(await drawn(), turned, "Fit frames it in what is clear now");
  // Back in the old screen the picture has its middle in the middle again.
  await use(p, "oldscreen");
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  await frames(p);
  const old = await drawn();
  near((old.l + old.r) / 2, old.w / 2, old.w * 0.06, "the old screen frames it in its own middle");
  await who.close();
});

test("the window opened last is the one in front: no button opens a window behind another", async () => {
  const who = await person(), p = await open(who);
  await use(p, "help");
  for (const [press, name] of [["cutlist", "Cut list"], ["rules", "Shop rules"], ["files", "Open and save"]] as const) {
    if (!await pane(p, "help").count()) await use(p, "help");
    await use(p, press);
    assert.equal(await pane(p, "panel").locator("h2").textContent(), name);
    assert.equal(await pane(p, "help").count(), 0, "Help makes room");
  }
  await use(p, "help");
  assert.equal(await pane(p, "panel").count(), 0, "Help opens over the list");
  await use(p, "help");
  assert.equal(await pane(p, "panel").locator("h2").textContent(), "Open and save", "which is there again when Help closes");
  await use(p, "files");
  assert.equal(await pane(p, "panel").count(), 0);

  // Side by side once one of them is moved away.
  await use(p, "cutlist");
  const h = await box(p, '[data-pane="panel"] h2');
  await drag(p, { x: h.x + 10, y: h.y + 8 }, -400, 30);
  await use(p, "help");
  assert.deepEqual([await pane(p, "panel").count(), await pane(p, "help").count()], [1, 1]);
  await who.close();
});
