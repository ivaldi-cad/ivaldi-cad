// From a changed size to the new shape on screen, five times. t0 = the key or box event in the page; end = the first frame drawn after the last upload of new steel.
import fs from "node:fs";
import { sketchTools, SCHEMA } from "@gerarden-cad/core";
import { begin, page, pick, built, middleOf } from "./lib.mjs";
const part = process.argv[2] ?? "", H = process.argv[3] === "H", on = await begin(), rows = [];
const block = (name, w, d, h) => [sketchTools.rectangle({ kind: "sketch", name: `${name} outline`, plane: "top", at: [0, 0, 0], points: {}, items: {} }, [0, 0], [w, d]).sketch, { kind: "extrude", name, sketch: `${name} outline`, distance: h }];
const designs = await (await fetch(`${on.url}api/designs`)).json();
const king = designs.find((d) => d.name.includes("Bed King")).design;
const base = { schema: SCHEMA, customer: "Shop Stock", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
const FILES = { "one block": { ...base, job: "m", item: "OneBlock", drawn: block("Plate", 6, 4, 1) }, "king bed and a block": { ...king, customer: "Shop Stock", job: "m", item: "KingBlock", drawn: block("Plate", 6, 4, 1) } };
const arm = (p) => p.evaluate(() => { __m.uploads.length = 0; __m.drawn.length = 0; __m.t0 = null; const f = () => { __m.t0 = performance.now(); }; addEventListener("input", f, { capture: true, once: true }); addEventListener("change", f, { capture: true, once: true }); });
/** Quiet for 700 ms after at least one upload: every upload that belongs to the change is in. */
const read = async (p) => {
  await p.waitForFunction(() => __m.uploads.some((u) => u[0] > __m.t0 && u[1] > 200) && performance.now() - __m.uploads.at(-1)[0] > 700 && !document.querySelector(".building"));
  return p.evaluate(() => { const ups = __m.uploads.filter((u) => u[0] > __m.t0 && u[1] > 200), after = (t) => __m.drawn.find((d) => d >= t - 4.2) ?? NaN; return { first: Math.round(after(ups[0][0]) - __m.t0), last: Math.round(after(ups.at(-1)[0]) - __m.t0), ups: ups.length }; });
};
const add = (screen, design, change, got) => rows.push({ screen, design, change, firstMs: got.map((g) => g.first).join(" "), lastMs: got.map((g) => g.last).join(" "), middle: middleOf(got.map((g) => g.last)), worst: Math.max(...got.map((g) => g.last)) });
try {
  if (part !== "settings") for (const [label, body] of Object.entries(FILES)) {
    const { who, p } = await page(on, { width: 1366, height: 768 }, "new"); p.setDefaultTimeout(8000);
    if (!await p.locator('[data-pane="panel"] input[type=file]').count()) await p.locator(".doc").click();
    await p.locator(".nx input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
    await p.locator(".doc b", { hasText: body.item }).waitFor(); await built(p);
    await p.getByRole("button", { name: "Close Open and save" }).click();
    const settled = () => p.waitForFunction(() => { const all = [...document.querySelectorAll(".rule [data-step]")]; return all.length && all.every((e) => e.dataset.state === "built") && !document.querySelector(".rule [data-making]"); });
    await settled();
    let got = [];
    for (let i = 0; i < 5; i++) {
      await p.locator('.rule [data-step="Plate"]').dblclick();
      const thick = p.locator(".floats").getByLabel("Thick", { exact: true }); await thick.waitFor(); await p.waitForTimeout(500);
      await arm(p); await thick.fill(String(2 + i)); got.push(await read(p));
      await thick.press("Enter"); await settled(); await p.waitForTimeout(400);
    }
    add("new", label, "Thick typed", got);
    // The same design, the same change, in the old screen.
    await p.locator('.bar [data-tool="oldscreen"]').click(); await p.locator(".app:not(.next)").waitFor(); await built(p); await p.waitForTimeout(500);
    got = [];
    for (let i = 0; i < 5; i++) {
      await p.locator('.timeline [data-step="Plate"]').click();
      const d = p.getByRole("dialog", { name: "Extrude" }), box = d.getByLabel("Distance"); await box.waitFor(); await p.waitForTimeout(500);
      await arm(p); await box.fill(String(2.5 + i)); got.push(await read(p));
      await d.getByRole("button", { name: "OK" }).click(); await d.waitFor({ state: "detached" }); await p.waitForTimeout(400);
    }
    add("old", label, "Distance typed", got);
    await who.close();
  }
  // A template's own settings: only the old screen changes them. "settings H" is the run that ended in crashes 4 and 5.
  if (part !== "drawn") {
  const q = (await page(on, { width: 1366, height: 768 }, "old")).p;
  q.setDefaultTimeout(8000); q.on("dialog", (d) => void d.accept());
  for (const [n, label, values] of [["Bed King", "foot_h", ["25", "26", "27", "28", "29"]], ["Conference", "size", null], H ? ["Vanity Wall", "H", ["37", "38", "37", "38", "37"]] : ["Vanity Wall", "D", ["24.5", "25", "24.5", "25", "24.5"]]]) {
    await pick(q, "old", n); await q.getByRole("tab", { name: /^Parameters/ }).click();
    const box = q.locator(`#param-${label}`); await box.waitFor();
    const got = [], pickList = await box.evaluate((e) => e.tagName === "SELECT" ? [...e.options].map((o) => o.value).filter(Boolean) : null);
    if (pickList) console.log(n, label, pickList.join(","));
    for (let i = 0; i < 5; i++) {
      globalThis.AT = `${n} ${label} change ${i + 1}`; await arm(q);
      if (pickList) { const now = await box.inputValue(); await box.selectOption(pickList[(pickList.indexOf(now) + 1) % Math.min(pickList.length, 3)]); }
      else { await box.fill(values[i]); await q.evaluate(() => { __m.t0 = performance.now(); }); await box.press("Enter"); }
      got.push(await read(q).catch(async (e) => { console.log(n, "no new shape:", String(e.message).split("\n")[0]); return { first: NaN, last: NaN }; }));
    }
    add("old", n, `${label} set`, got);
  }
  }
} finally { await on.end(); }
console.table(rows); fs.writeFileSync(`out/gpu/size-${part}.json`, JSON.stringify(rows, null, 1));
