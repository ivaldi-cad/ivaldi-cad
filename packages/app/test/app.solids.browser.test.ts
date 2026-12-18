// WORKLIST C1 slices 2 and 3: the Extrude button on the toolbar. A 2 x 3 sketch pushed 1.5 in is 9 cubic inches, which
// weighs 9 x 0.2836 = 2.55 lb in steel. The solid is in the 3D view while the dialog is open (the preview), stays after OK,
// is a step on the timeline, goes out of the view when the timeline is rolled back before it, and saves in the design file.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-solids-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start } = server_;
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  // Keep the one-time WASM startup outside browser assertions about replay.
  const { initKernel } = await import("@gerarden-cad/brep");
  await initKernel();
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const shown = (p: Page) => p.locator(".view").getAttribute("data-shown").then(Number);

for (const transition of ["cancel after opening from rollback", "move rollback with an open dialog"] as const) {
  test(`C4 rollback: ${transition}`, async () => {
    const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
    const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Rollback probe", version: "v1",
      qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
        profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 },
        { kind: "fillet", name: "Rounded", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 },
      ],
    };
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    p.setDefaultTimeout(5000);
    const markers: (number | undefined)[] = [];
    try {
      await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      p.on("request", (r) => {
        if (r.url().endsWith("/api/solids")) markers.push(r.postDataJSON().marker);
      });
      await p.goto(url);
      // Wait for the initial design list so a late response cannot replace the uploaded fixture.
      const selectedDesign = p.locator('select[aria-label="Design"] option:checked');
      await selectedDesign.waitFor({ state: "attached" });
      const [initialReplay] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.request().postDataJSON().design.item === design.item),
        p.locator("input[type=file]").setInputFiles({
          name: "Rollback probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
        }),
      ]);
      const initial = await initialReplay.json();
      assert.ok(initialReplay.ok() && initial.ok, initial.refusal ?? `Initial replay HTTP ${initialReplay.status()}`);
      assert.deepEqual(initial.solids[0].steps.map(({ sourceName, status }: { sourceName: string; status: string }) =>
        [sourceName, status]), [["Block", "ok"], ["Rounded", "ok"]]);
      const row = p.locator('.timeline button[data-step="Rounded"]');
      const marker = p.getByLabel("Roll back to"), view = p.locator(".view");
      const volume = (value: string) => p.locator("[data-modelled]").filter({ hasText: `Block: ${value} cu in` }).waitFor();
      const dialog = p.getByRole("dialog", { name: "Fillet" }), ok = dialog.getByRole("button", { name: "OK" });
      await row.and(p.locator(".built")).waitFor();
      if (transition === "cancel after opening from rollback") {
        await marker.selectOption("2");
        await volume("24.00");
        await row.click();
        await ok.waitFor();
        await volume("23.14");
      } else {
        await row.click();
      }
      const apart = p.getByLabel("Explode amount");
      await apart.fill("0.47");
      const losses = await view.evaluateHandle((el) => {
        const counts: (string | null)[] = [];
        new MutationObserver((records) => {
          counts.push(...records.map((r) => r.oldValue), el.getAttribute("data-shown"));
        }).observe(el, { attributes: true, attributeFilter: ["data-shown"], attributeOldValue: true });
        return counts;
      });
      if (transition === "move rollback with an open dialog") {
        await marker.selectOption("2");
        // Let the worker apply rollback while the full-design dialog preview stays visible.
        await row.and(p.locator(".off")).waitFor();
        await volume("23.14");
        assert.ok(await ok.isEnabled(), await dialog.textContent() ?? "");
        assert.equal(await apart.inputValue(), "0.47");
        assert.deepEqual(markers, [undefined]);
      }
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await p.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Rounded"]'));
      const startedRolled = transition === "cancel after opening from rollback";
      assert.equal(await row.getAttribute("data-state"), startedRolled ? "built" : "off");
      await volume(startedRolled ? "23.14" : "24.00");
      await p.waitForTimeout(350); // Beyond the request debounce.
      assert.deepEqual(markers, startedRolled ? [undefined, 2, undefined] : [undefined, 2]);
      assert.equal(await shown(p), 1);
      assert.equal(await apart.inputValue(), "0.47");
      assert.ok((await losses.jsonValue()).every((count) => count === "1"));
      assert.equal(await selectedDesign.textContent(), "Rollback probe.json (opened)");
    } finally {
      await p.close();
    }
  });
}

test("C4 edge finishes preview, edit, roll back and reopen through Save", async () => {
  const profile = T.rectangle(T.newSketch("Box Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const round = T.circle(T.newSketch("Round Profile", "top", [8, 0, 0]), [0, 0], [1, 0]).sketch;
  round.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 2 } };
  const drawn = [
    profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 },
    { kind: "extrude", name: "Other Block", sketch: profile.name, distance: 2 },
    round, { kind: "extrude", name: "Cylinder", sketch: round.name, distance: 2 },
    { kind: "chamfer", name: "Suppressed bevel", into: "Block", edges: { straightAxis: "Y" }, d: 0.125, off: true },
  ];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Edge finishes", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const row = (name: string, state?: string) => p.locator(`.timeline [data-step="${name}"]${state ? `[data-state="${state}"]` : ""}`);
  const volume = (part: string, n: string) => p.locator("[data-modelled]").filter({ hasText: `${part}: ${n} cu in` }).waitFor();
  const tool = (kind: string) => p.getByRole("button", { name: kind, exact: true });
  const dialog = (kind: string) => p.getByRole("dialog", { name: kind, exact: true });
  const ok = (kind: string) => dialog(kind).getByRole("button", { name: "OK" });
  const posts: string[] = [];
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    p.on("request", (request) => {
      if (request.url().endsWith("/api/solids")) posts.push(request.postData()!);
    });
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles({
      name: "Edge finishes.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await row("Block", "built").waitFor();
    await volume("Block", "24.00");
    assert.ok(await row("Suppressed bevel", "off").isDisabled());
    await tool("Fillet").click();
    const fillet = dialog("Fillet");
    const part = fillet.getByLabel("Part"), group = fillet.getByLabel("Edge group"), radius = fillet.getByLabel("Radius");
    await fillet.getByRole("alert").filter({ hasText: "rectangular box solid" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await part.selectOption("Block");
    await group.selectOption({ label: "All straight edges parallel to Z" });
    await radius.fill("1/0");
    await fillet.getByRole("alert").filter({ hasText: "Enter a radius greater than 0" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await radius.fill("1.01");
    await fillet.getByRole("alert").filter({ hasText: "half the shortest transverse edge" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await volume("Block", "24.00");

    // The mesh and the source's successful extrude cannot substitute for the finish's own result.
    await p.route("**/api/solids", async (route) => {
      const response = await route.fetch();
      const answer = await response.json();
      answer.solids.find((solid: { name: string }) => solid.name === "Block").steps[1].sourceName = "Other Block";
      await route.fulfill({ response, json: answer });
    }, { times: 1 });
    await radius.fill("1/2");
    assert.ok(await ok("Fillet").isDisabled());
    await fillet.getByRole("alert").filter({ hasText: "build result for this edge finish is unavailable" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await radius.fill("1/4");
    await volume("Block", "23.79");
    assert.equal(await row("Fillet 1").count(), 0);
    await fillet.getByRole("button", { name: "Cancel" }).click();
    await volume("Block", "24.00");
    assert.equal(await row("Fillet 1").count(), 0);

    await tool("Fillet").click();
    await part.selectOption("Block");
    await group.selectOption("Z");
    await radius.fill("1/2");
    await volume("Block", "23.14");
    const apart = p.getByLabel("Explode amount");
    await apart.fill("0.47");
    const beforeOK = posts.length;
    await ok("Fillet").click();
    await row("Fillet 1", "built").waitFor();
    await p.waitForFunction(() => document.activeElement?.matches("[data-fillet]"));
    await p.waitForTimeout(300); // Beyond the solids request debounce.
    assert.equal(posts.length, beforeOK);
    assert.equal(await apart.inputValue(), "0.47");
    assert.equal(await shown(p), 3);
    await row("Fillet 1", "built").click();
    await ok("Fillet").click();
    await fillet.waitFor({ state: "hidden" });
    assert.equal(posts.length, beforeOK);

    await tool("Chamfer").click();
    const chamfer = dialog("Chamfer"), distance = chamfer.getByLabel("Distance");
    await chamfer.getByLabel("Part").selectOption("Other Block");
    await chamfer.getByLabel("Edge group").selectOption("Z");
    await distance.fill("1/4");
    await volume("Other Block", "11.75");
    await ok("Chamfer").click();
    await row("Chamfer 1", "built").click();
    await distance.fill("1/2");
    await volume("Other Block", "11.00");
    assert.match((await row("Chamfer 1", "built").getAttribute("title"))!, /0.25 in distance/);
    await distance.press("Escape");
    await volume("Other Block", "11.75");
    await p.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Chamfer 1"]'));
    await row("Chamfer 1", "built").click();
    assert.equal(await distance.inputValue(), "0.25");
    await distance.fill("1/2");
    await ok("Chamfer").click();
    await row("Chamfer 1", "built").waitFor();
    assert.equal(await row("Chamfer 1").count(), 1);

    const marker = p.getByLabel("Roll back to");
    await marker.selectOption(String(drawn.length));
    await row("Fillet 1", "off").waitFor();
    await row("Chamfer 1", "off").waitFor();
    await volume("Block", "24.00");
    await volume("Other Block", "12.00");
    await marker.selectOption({ label: "every step" });
    await volume("Block", "23.14");
    await volume("Other Block", "11.00");

    await p.getByText("1 unsaved change", { exact: true }).waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Finish the box edges");
    const [save] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saveAnswer = await save.json();
    assert.ok(saveAnswer.ok, saveAnswer.refusal);
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn: unknown[] } }[])
      .find((entry) => entry.saved && entry.design.item === design.item);
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn, [...drawn,
      { kind: "fillet", name: "Fillet 1", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 },
      { kind: "chamfer", name: "Chamfer 1", into: "Other Block", edges: { straightAxis: "Z" }, d: 0.5 },
    ]);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("Block", "23.14");
    await volume("Other Block", "11.00");
    await row("Fillet 1", "built").waitFor();
    await row("Chamfer 1", "built").click();
    assert.equal(await distance.inputValue(), "0.5");
    assert.equal(await chamfer.getByLabel("Edge group").inputValue(), "Z");
    assert.equal(await chamfer.getByLabel("Part").inputValue(), "Other Block");
  } finally {
    await p.close();
  }
});

test("Timeline keys a working fillet, a failed Hole and its skipped cut to their own rows", async () => {
  const rectangle = (name: string, at: [number, number, number], w: number, h: number) => {
    const sketch = T.rectangle(T.newSketch(name, "front", at), [0, 0], [w, h]).sketch;
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
    return sketch;
  };
  const circles = T.circle(T.newSketch("Hole Sketch", "front", [0, 0, 0]), [3, 2], [3.5, 2]).sketch;
  circles.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const drawn = [
    rectangle("Base Profile", [0, 0, 0], 2, 4),
    { kind: "extrude", name: "Primary Block", sketch: "Base Profile", distance: 1 },
    rectangle("Aux Profile", [10, 0, 0], 2, 3),
    { kind: "extrude", name: "Independent Block", sketch: "Aux Profile", distance: 2 },
    { kind: "fillet", name: "Rounded Edges", into: "Primary Block", edges: { straightAxis: "Y" }, r: 0.25 },
    circles,
    { kind: "hole", name: "Active Hole", sketch: circles.name, into: "Primary Block", depth: "through" },
    rectangle("Cut Sketch", [0.25, 0, 0.25], 0.5, 0.5),
    { kind: "extrude", name: "Later Cut", sketch: "Cut Sketch", into: "Primary Block", op: "cut", distance: 0.5 },
    { kind: "extrude", name: "Suppressed Join", sketch: "Cut Sketch", into: "Primary Block", op: "join", distance: 0.25, off: true },
  ];
  const file = path.join(data, "Timeline probe.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Timeline probe", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.goto(url);
    const replay = p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.ok()
      && r.request().postDataJSON().design.item === "Timeline probe");
    await p.locator("input[type=file]").setInputFiles(file);
    const { solids } = await (await replay).json();
    assert.deepEqual(solids.map((part: { name: string; steps: { sourceName: string; status: string }[] }) =>
      [part.name, part.steps.map(({ sourceName, status }) => [sourceName, status])]), [
      ["Primary Block", [["Primary Block", "ok"], ["Rounded Edges", "ok"], ["Active Hole", "broken"], ["Later Cut", "skipped"]]],
      ["Independent Block", [["Independent Block", "ok"]]],
    ]);
    const row = (name: string) => p.locator(`.timeline [data-step="${name}"]`);
    await p.locator("[data-modelled]").filter({ hasText: "Primary Block: 7.95 cu in" }).waitFor();
    await p.locator("[data-modelled]").filter({ hasText: "Independent Block: 12.00 cu in" }).waitFor();
    await row("Active Hole").and(p.locator(".broken")).waitFor();
    assert.equal(await row("Rounded Edges").getAttribute("data-state"), "built");
    assert.ok(await row("Rounded Edges").isEnabled());
    assert.match((await row("Rounded Edges").getAttribute("title"))!, /straight edges parallel to Y on Primary Block, 0.25 in radius/);
    assert.match((await row("Active Hole").getAttribute("title"))!, /circle o1 does not cut the target part/);
    assert.equal(await row("Later Cut").getAttribute("data-state"), "waits");
    assert.match((await row("Later Cut").getAttribute("title"))!, /^Not built: step 3 failed first\./);
    assert.equal(await row("Independent Block").getAttribute("data-state"), "built");
    assert.doesNotMatch((await row("Independent Block").getAttribute("title"))!, /failed|does not cut/);
    assert.equal(await row("Suppressed Join").getAttribute("data-state"), "off");
    assert.match((await row("Suppressed Join").getAttribute("title"))!, /^Turned off\./);
    assert.ok(await row("Suppressed Join").isDisabled());

    const marker = p.getByLabel("Roll back to");
    await marker.selectOption("4");
    await p.locator('.timeline [data-step="Later Cut"].later.off').waitFor();
    assert.ok(await row("Later Cut").isEnabled());
    assert.doesNotMatch((await row("Later Cut").getAttribute("title"))!, /failed first/);
    assert.ok(await row("Suppressed Join").isDisabled());
    await marker.selectOption(String(drawn.length));
    await p.locator('.timeline [data-step="Later Cut"].waits').waitFor();
    assert.match((await row("Later Cut").getAttribute("title"))!, /^Not built: step 3 failed first\./);

    // Change the marker while keeping all the active operations in range.
    // Each request gets the same parts, with a different set of source keys.
    const variants = [
      solids[0].steps.slice(0, -1),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: "Primary Block" } : s),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: "Independent Block" } : s),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: undefined } : s),
      [...solids[0].steps].reverse(),
    ];
    let variant = 0;
    await p.route("**/api/solids", async (route) => {
      const steps = variants[variant];
      assert.ok(steps);
      await route.fulfill({ json: { ok: true, solids: [{ ...solids[0], steps }, solids[1]] } });
    });
    for (; variant < variants.length; variant++) {
      await marker.selectOption(String(drawn.length - (variant % 2 === 0 ? 1 : 0)));
      if (variant < variants.length - 1) {
        await row("Active Hole").and(p.locator(".unavailable")).waitFor();
        assert.doesNotMatch((await row("Active Hole").getAttribute("title"))!, /does not cut/);
        assert.equal(await row("Later Cut").getAttribute("data-state"), "unavailable");
      } else {
        await row("Active Hole").and(p.locator(".broken")).waitFor();
        assert.equal(await row("Rounded Edges").getAttribute("data-state"), "built");
        assert.equal(await row("Later Cut").getAttribute("data-state"), "waits");
      }
      assert.equal(await row("Independent Block").getAttribute("data-state"), "built");
    }
  } finally {
    await p.close();
  }
});

test("Timeline waits for current committed replay and recovers after unavailable results", async () => {
  const profile = T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
  const spare = T.newSketch("Spare", "front", [0, 0, 0]);
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Replay probe", version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 1 }, spare,
    ] };
  const result = (volume: number) => ({ ok: true, solids: [{ name: "Block", volume, weightLb: 3,
    mesh: { id: "solid:Block", positions: [0, 0, 0, 2, 0, 0, 0, 0, 3], indices: [0, 1, 2] },
    steps: [{ sourceName: "Block", words: "Extrude the profile", status: "ok" }] }] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const hold = () => {
    let release = () => {};
    const promise = new Promise<void>((resolve) => { release = resolve; });
    return { promise, release };
  };
  const network = hold(), missing = hold(), stale = hold();
  const posts: string[] = [];
  try {
    await page.addInitScript(() => {
      localStorage.setItem("ivaldi.explodeUsed", "yes");
      const fetchWithSignal = window.fetch.bind(window);
      // Let the obsolete response actually arrive after the newer preview,
      // even though the app aborts obsolete requests.
      window.fetch = (input, init) => input === "/api/solids"
        ? fetchWithSignal(input, { ...init, signal: undefined }) : fetchWithSignal(input, init);
    });
    await page.route("**/api/solids", async (route) => {
      const request = route.request();
      posts.push(request.postData()!);
      const payload = request.postDataJSON();
      const distance = payload.design.drawn[1].distance;
      if (payload.marker === 2) {
        await missing.promise;
        await route.fulfill({ json: { ok: true, solids: [] } });
      } else if (posts.length === 1) {
        await network.promise;
        await route.abort();
      } else if (distance === 2) {
        await stale.promise;
        await route.fulfill({ json: result(12) });
      } else await route.fulfill({ json: result(6 * distance) });
    });
    await page.goto(url);
    const post = () => page.waitForRequest((r) => r.url().endsWith("/api/solids") && r.method() === "POST");
    const row = page.locator('.timeline [data-step="Block"]');
    const readout = page.locator("[data-modelled]");
    const view = page.locator(".view");
    await Promise.all([post(), page.locator("input[type=file]").setInputFiles({
      name: "Replay probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    })]);
    assert.equal(await row.getAttribute("data-state"), "pending");
    network.release();
    await row.and(page.locator(".unavailable")).waitFor();
    assert.match((await row.getAttribute("title"))!, /server did not answer/);

    const marker = page.getByLabel("Roll back to");
    const [marked] = await Promise.all([post(), marker.selectOption("2")]);
    assert.equal(marked.postDataJSON().marker, 2);
    assert.equal(await row.getAttribute("data-state"), "pending");
    missing.release();
    await row.and(page.locator(".unavailable")).waitFor();
    assert.match((await row.getAttribute("title"))!, /No build result/);

    await Promise.all([post(), marker.selectOption("3")]);
    await row.and(page.locator(".built")).waitFor();
    await row.click();
    const dialog = page.getByRole("dialog", { name: "Extrude" });
    const distance = dialog.getByLabel("Distance");
    const ok = dialog.getByRole("button", { name: "OK" });
    const [obsolete] = await Promise.all([post(), distance.fill("2")]);
    const [preview] = await Promise.all([post(), distance.fill("3")]);
    assert.equal(preview.postDataJSON().design.drawn[1].distance, 3);
    await readout.filter({ hasText: "18.00 cu in" }).waitFor();
    assert.equal(await row.getAttribute("data-state"), "built"); // still the committed 1-inch step
    assert.match((await row.getAttribute("title"))!, /Profile 1 away/);
    assert.equal(await shown(page), 1);

    const losses = await view.evaluateHandle((el) => {
      const changes: string[] = [];
      new MutationObserver((records) => {
        if (records.some((r) => r.type === "attributes" && r.oldValue !== "1") || el.getAttribute("data-shown") !== "1") changes.push("mesh");
        if (records.some((r) => [...r.removedNodes].some((n) => n instanceof Element && n.matches("[data-modelled]")))) changes.push("readout");
      }).observe(el, { attributes: true, attributeFilter: ["data-shown"], attributeOldValue: true, childList: true });
      return changes;
    });
    const beforeOK = posts.length;
    await ok.click();
    await row.and(page.locator(".built")).waitFor();
    assert.match((await row.getAttribute("title"))!, /Profile 3 away/);

    const late = page.waitForResponse((r) => r.request() === obsolete);
    stale.release();
    await (await late).finished();
    await row.click();
    const apart = page.getByLabel("Explode amount");
    await apart.fill("0.47");
    await ok.click(); // byte-identical edit of the already committed step
    await page.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Block"]'));
    // Leave the route armed past the app's 200 ms debounce to detect an extra POST.
    await page.waitForTimeout(450);
    assert.equal(posts.length, beforeOK);
    assert.equal(await apart.inputValue(), "0.47");
    assert.equal(await shown(page), 1);
    assert.deepEqual(await losses.jsonValue(), []);
    assert.match((await readout.textContent())!, /18.00 cu in/);
    assert.equal(await row.getAttribute("data-state"), "built");

    // An already-opened, byte-identical file is a new source revision.
    // Switch twice so the pending request's bytes stay identical on the
    // second switch, then finish the first file's request.
    page.once("dialog", (d) => void d.accept());
    let releaseReopen = () => {};
    const reopened = new Promise<void>((resolve) => { releaseReopen = resolve; });
    let reopenPosts = 0;
    await page.route("**/api/solids", async (route) => {
      reopenPosts++;
      await reopened;
      await route.fulfill({ json: result(6) });
    });
    const file = (name: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)) });
    const upload = page.locator("input[type=file]");
    try {
      const [first] = await Promise.all([post(), upload.setInputFiles(file("First copy.json"))]);
      await upload.setInputFiles(file("Second copy.json"));
      await page.locator("select[aria-label=Design] option:checked").filter({ hasText: "Second copy.json" }).waitFor({ state: "attached" });
      assert.equal(await row.getAttribute("data-state"), "pending");
      const staleReopen = page.waitForResponse((r) => r.request() === first);
      releaseReopen();
      await (await staleReopen).finished();
      await row.and(page.locator(".unavailable")).waitFor();
      await row.click();
      await ok.click();
      await dialog.waitFor({ state: "hidden" });
      await row.and(page.locator(".unavailable")).waitFor();
      await page.waitForTimeout(450);
      assert.equal(reopenPosts, 1);
    } finally {
      releaseReopen();
    }
  } finally {
    network.release();
    missing.release();
    stale.release();
    await page.close();
  }
});

test("size a plate from scratch, recover a busy extrusion preview, and edit it from the timeline", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  let releaseOlder = () => {};
  const olderInFlight = new Promise<void>((resolve) => { releaseOlder = resolve; });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByRole("button", { name: "New from scratch" }).click();
    const form = p.getByRole("form", { name: "New design from scratch" });
    await form.getByLabel("Customer").fill("Shop Stock");
    await form.getByLabel("Job").fill("Solids");
    await form.getByLabel("Item").fill("Test Plate");
    await form.getByRole("button", { name: "Start drawing" }).click();
    await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    await sketches.getByRole("button", { name: "New sketch" }).click();
    for (const [kind, target, value] of [["fixed", "p1", ""], ["size", "l1", "2"], ["size", "l2", "3"]] as const) {
      await sketches.getByLabel("Lock kind").selectOption(kind);
      await sketches.getByLabel("Lock on").fill(target);
      await sketches.getByLabel("Lock value").fill(value);
      await sketches.getByRole("button", { name: "Add lock" }).click();
    }
    await sketches.getByText(/fully sized/i).waitFor();

    const volume = (n: string, timeout?: number) => p.locator("[data-modelled]").filter({ hasText: `Extrude 1: ${n} cu in` }).waitFor({ timeout });
    const feature = p.locator(".timeline").getByRole("button", { name: "Extrude: Extrude 1" });
    // Hold the first preview in flight and refuse the newer one once, as a server still building the old request would.
    const busy = "The solids are already being built on this computer: wait for them to finish, then try again.";
    let holdOlder = true, refuseNewer = true;
    await p.route("**/api/solids", async (route) => {
      const distance = route.request().postDataJSON().design.drawn.at(-1)?.distance;
      if (distance === 1.5 && holdOlder) {
        holdOlder = false;
        await olderInFlight;
        await route.abort();
      } else if (distance === 2 && refuseNewer) {
        refuseNewer = false;
        await route.fulfill({ status: 429, json: { ok: false, refusal: busy } });
        releaseOlder();
      } else await route.continue();
    });
    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Extrude" });
    const distance = dialog.getByLabel("Distance");
    await Promise.all([
      p.waitForRequest((r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.distance === 1.5),
      distance.fill("1.5"),
    ]);
    await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.status() === 429),
      distance.fill("2"),
    ]);
    await volume("12.00", 10000);
    assert.ok(await dialog.getByRole("button", { name: "OK" }).isEnabled());
    await distance.fill("1.5");
    await volume("9.00");
    await dialog.getByRole("button", { name: "OK" }).click();
    await feature.click({ timeout: 5000 });
    assert.equal(await dialog.getByLabel("Distance").inputValue(), "1.5");
    await dialog.getByLabel("Distance").fill("2");
    await volume("12.00");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await volume("9.00");
    await feature.click();
    await dialog.getByLabel("Distance").fill("2");
    await dialog.getByRole("button", { name: "OK" }).click();
    await volume("12.00");
    assert.equal(await feature.count(), 1);
    await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
    await sketches.getByRole("listitem").filter({ hasText: "l1 is 2" }).getByRole("button", { name: /Remove lock/ }).click();
    await sketches.getByLabel("Lock on").fill("l1");
    await sketches.getByLabel("Lock value").fill("4");
    await sketches.getByRole("button", { name: "Add lock" }).click();
    await volume("24.00");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size the extrusion");
    await p.getByRole("button", { name: "Save as v1" }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { saved?: string; design: { item: string; drawn?: { kind: string; distance?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Test Plate");
    assert.deepEqual(saved?.design.drawn?.filter((d) => d.kind === "extrude").map((d) => d.distance), [2]);
  } finally {
    releaseOlder();
    await p.close();
  }
});

test("extrude a sketch: preview, OK, the step on the timeline, roll back, and save", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch);
  // Saved only when fully sized (a loose sketch never reaches the shop): pin the corner and size both sides.
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Foot.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Foot\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  await p.waitForFunction(() => /^0 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");

  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1.5");
  await p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 9.00 cu in, 2.55 lb steel" }).waitFor();
  assert.equal(await shown(p), 1); // the preview is in the view before OK
  await p.getByLabel("Distance").fill("0");
  await p.getByText("more than 0").waitFor();
  await p.getByLabel("Distance").fill('1.5"');
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Extrude 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1"); // the timeline settles (its marker resets on an edit) before it is rolled back
  await p.getByText("1 unsaved change").waitFor();

  await p.getByLabel("Roll back to").selectOption({ label: "step 1: S1" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");

  await p.getByText("1 unsaved change").waitFor(); // the extrude counts as a change, so Save writes it
  await p.getByRole("tab", { name: /Sketch/ }).click();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a foot");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".saved, [role=alert]").first().waitFor();
  assert.match((await p.locator(".saved, [role=alert]").first().textContent())!, /Saved/);
  const saved = (server_.designs() as { saved?: string; design: { drawn?: unknown[] } }[]).find((d) => d.saved && JSON.stringify(d.design.drawn ?? []).includes('"Extrude 1"'));
  assert.ok(saved, "the extrude step is in a saved design file");
  await p.close();
});

test("a revolve step without an angle opens as a full ring of 24 pi cubic inches", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 0], [3, 3]).sketch);
  const f = path.join(data, "Ring.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Ring", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk, { kind: "revolve", name: "Revolve 1", sketch: "S1", axis: "y" }] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Revolve 1: 75\.40 cu in, 21\.38 lb steel/.test(document.querySelector("[data-modelled]")?.textContent ?? "")); // 24 pi x 0.2836
  await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
  await p.close();
});

test("Revolve creates and edits a solid, restores it after cancel and rollback, and reopens the saved step", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [1, 1], [3, 4]).sketch);
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Turn blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Turn blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Revolve", exact: true });
    const dialog = p.getByRole("dialog", { name: "Revolve" });
    const axis = dialog.getByLabel("Axis");
    const angle = dialog.getByLabel("Angle");
    const ok = dialog.getByRole("button", { name: "OK" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const feature = p.locator(".timeline").getByRole("button", { name: "Revolve: Revolve 1" });
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Revolve 1: ${n} cu in` }).waitFor({ timeout: 15000 });
    const focused = (target: string) => p.waitForFunction((selector) => document.activeElement?.matches(selector), target);
    const visibleParts = (count: string) => p.waitForFunction((n) => document.querySelector(".view")?.getAttribute("data-shown") === n, count);

    await tool.click({ timeout: 10000 });
    assert.equal(await dialog.getByLabel("Profile").inputValue(), "Profile");
    assert.equal(await axis.inputValue(), "y");
    assert.equal(await angle.inputValue(), "360");
    await volume("75.40"); // 24 pi about y
    await visibleParts("1");
    await cancel.click();
    await focused("[data-revolve]");
    await visibleParts("0");
    assert.equal(await feature.count(), 0);

    await tool.click();
    await angle.fill("90");
    await volume("18.85"); // a quarter turn about y
    await tool.click();
    await volume("75.40");
    assert.equal(await angle.inputValue(), "360", "reopening the tool resets both the displayed angle and the preview");
    await angle.fill('90"');
    await dialog.getByRole("alert").filter({ hasText: "degrees" }).waitFor({ timeout: 5000 });
    assert.ok(await ok.isDisabled());
    await tool.click();
    assert.equal(await angle.inputValue(), "360");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /360 degrees/);
    await feature.click();
    await axis.selectOption("x");
    await angle.fill("361");
    await dialog.getByRole("alert").filter({ hasText: "at most 360" }).waitFor();
    assert.ok(await ok.isDisabled());
    await angle.fill("180");
    await volume("47.12"); // 15 pi about x
    await ok.click();
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "180");
    await angle.fill("90");
    await volume("23.56");
    await angle.press("Escape");
    await focused('.timeline button[data-step="Revolve 1"]');
    await volume("47.12");
    await feature.click();
    await angle.fill("90");
    await volume("23.56");
    await feature.click();
    await volume("47.12");
    assert.equal(await angle.inputValue(), "180", "reopening the timeline step resets the draft to its saved angle");
    await angle.fill("90");
    await volume("23.56");
    await ok.click();
    await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
    assert.equal(await feature.count(), 1);

    await p.getByLabel("Roll back to").selectOption({ label: "step 1: Profile" });
    await visibleParts("0");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("23.56");
    await visibleParts("1");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Set the arc of the solid");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: { kind: string; angle?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Turn blank");
    assert.ok(saved?.saved);
    assert.equal(saved.design.drawn?.find((d) => d.kind === "revolve")?.angle, 90);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("23.56");
    await visibleParts("1");
    await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "90");
  } finally {
    await p.close();
  }
});

test("Hole switches operations, rebuilds from its circle diameter and reopens the saved depth", async () => {
  const profile = T.rectangle(T.newSketch("Blank profile", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
  const placement = T.circle(T.newSketch("Hole centres", "front", [0, 0, 0]), [1, 2], [1.5, 2]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const blank = { kind: "extrude", name: "Blank", sketch: profile.name, distance: 1 };
  const f = path.join(data, "Drill blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Drill blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [profile, blank, placement] }));

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Hole", exact: true });
    const dialog = p.getByRole("dialog", { name: "Hole" });
    const depth = dialog.getByLabel("Depth");
    const ok = dialog.getByRole("button", { name: "OK" });
    const feature = p.locator('.timeline button[data-step="Hole 1"]');
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Blank: ${n} cu in` }).waitFor();

    await volume("16.00");
    await tool.click();
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    assert.equal(await depth.inputValue(), "through");
    assert.match((await dialog.locator("#hole-depth-help").textContent())!, /starts at the sketch plane and drills away from you/);
    await volume("15.21");
    await depth.fill("0");
    await dialog.getByRole("alert").filter({ hasText: "greater than 0" }).waitFor();
    assert.ok(await ok.isDisabled());
    await depth.fill("1/2");
    await volume("15.61");

    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    await p.getByRole("dialog", { name: "Extrude" }).getByLabel("Distance").fill("2");
    await tool.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /through/);

    await feature.click();
    await depth.fill("1/2");
    await volume("15.61");
    await feature.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await depth.fill("1/2");
    await volume("15.61");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /0.5 in deep/);
    await p.getByLabel("Roll back to").selectOption({ label: "step 3: Hole centres" });
    await volume("16.00");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("15.61");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    const circle = sketches.locator(".sketch-card").filter({ hasText: "Hole centres" });
    await circle.getByRole("listitem").filter({ hasText: "o1 is 1" }).getByRole("button", { name: /Remove lock/ }).click();
    await circle.getByLabel("Lock kind").selectOption("size");
    await circle.getByLabel("Lock on").fill("o1");
    await circle.getByLabel("Lock value").fill("2");
    await circle.getByRole("button", { name: "Add lock" }).click();
    await volume("14.43");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Drill the blank");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: unknown[] } }[])
      .find((d) => d.saved && d.design.item === "Drill blank");
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn?.at(-1), { kind: "hole", name: "Hole 1", sketch: placement.name, into: blank.name, depth: 0.5 });
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("14.43");
    await feature.click();
    assert.equal(await depth.inputValue(), "0.5");
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    await volume("14.43");
  } finally {
    await p.close();
  }
});

// C5: two 9 cu in boxes with 4.5 cu in in common. The consumed Pad keeps its own Timeline button.
async function openCombine(p: Page, changes: Record<string, unknown> = {}) {
  const box = (name: string, x: number) => [
    T.rectangle(T.newSketch(name + " sketch", "front", [x, 0, 0]), [0, 0], [2, 3]).sketch,
    { kind: "extrude", name, sketch: name + " sketch", distance: 1.5 },
  ];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Combine probe", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
      ...box("Foot", 0), ...box("Pad", 1),
      { kind: "combine", name: "Union", op: "join", into: "Foot", tool: "Pad", ...changes },
    ],
  };
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
  await p.locator("input[type=file]").setInputFiles({
    name: "Combine probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
  });
}

test("Combine consumes Pad once, restores both boxes on rollback and rejoins on forward replay", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const timeline = p.getByRole("contentinfo", { name: "Timeline" });
  const marker = timeline.getByRole("combobox", { name: "Roll back to" });
  const check = async (joined: boolean) => {
    const name = joined ? "Join Pad into Foot" : "Turned off. Join Pad into Foot";
    const row = timeline.getByRole("listitem", { name, exact: true });
    await row.and(p.locator(joined ? '[data-state="built"]' : '[data-state="off"]')).waitFor();
    assert.equal(await row.textContent(), "Combine: Union");
    for (const part of ["Foot", "Pad"]) {
      const button = timeline.getByRole("button", { name: "Extrude: " + part, exact: true });
      await button.and(p.locator('[data-state="built"]')).waitFor();
      assert.equal(await button.getAttribute("data-step"), part);
    }
    await p.locator(joined ? '.view[data-shown="1"]' : '.view[data-shown="2"]').waitFor();
    assert.deepEqual(await p.locator("[data-modelled] > div").allTextContents(), joined
      ? ["Foot: 13.50 cu in, 3.83 lb steel"]
      : ["Foot: 9.00 cu in, 2.55 lb steel", "Pad: 9.00 cu in, 2.55 lb steel"]);
  };
  try {
    await openCombine(p);
    await check(true);
    await marker.selectOption({ label: "step 4: Pad" });
    await check(false);
    await marker.selectOption({ label: "every step" });
    await check(true);
  } finally { await p.close(); }
});

for (const state of ["off", "broken"]) {
  test(`Combine tolerantly opens malformed tool and target references (${state})`, async () => {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    try {
      // A JSON object with a shadowed toString throws if the title coerces it to text.
      const off = state === "off";
      const [response] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.request().postDataJSON().design.item === "Combine probe"),
        openCombine(p, { into: null, tool: { toString: null }, off }),
      ]);
      assert.equal(response.status(), off ? 200 : 400);
      const name = off ? "Turned off. Join (missing part) into (missing part)"
        : /"Union": choose an earlier active new extrude for "into".*Join \(missing part\) into \(missing part\)$/;
      const row = p.getByRole("listitem", { name, exact: true });
      await row.waitFor();
      assert.equal(await row.textContent(), "Combine: Union");
      assert.equal(await row.getAttribute("data-state"), state);
      if (off) await p.locator('.view[data-shown="2"]').waitFor();
      else await p.getByRole("button", { name: "Extrude: Pad (result unavailable)", exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally { await p.close(); }
  });
}
