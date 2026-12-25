// Step 2.41, row E62: a hidden part stays hidden while it is gone for a while: past a roll back, through Undo and Redo, taken
// out and back, and when a changed setting numbers the parts anew. A part that is renamed, turned into another kind, or made anew
// under an old name is another part. Both screens. The test build hands the test the app's own state, as next.undo does.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import type { Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";
import type { Ctx } from "../src/state.tsx";
import { block, errors, frames, open, person, plate } from "./next.page.ts";

declare global { interface Window { app: Ctx } }
const dir = path.resolve(import.meta.dirname, "../src");
const bundle = await build({ stdin: { contents: fs.readFileSync(path.join(dir, "main.tsx"), "utf8").replace("const c = useApp()", "const c = window.app = useApp()"),
  loader: "tsx", resolveDir: dir }, bundle: true, write: false, outfile: "app.js", external: ["*.ttf"], format: "esm", jsx: "automatic", jsxImportSource: "preact" });
after(() => assert.deepEqual(errors, []));

const rail = (name: string, y: number) => plate(name, [0, y, 0.1196]);
const rails = [rail("A", 0), rail("B", 6), rail("C", 12)];
const file = (drawn: object[]) => JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Roll", item: "Rails", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });

/** What is hidden, by name (a template's part by its role), once the piece is built; the view hides the same number. */
async function hidden(p: Page): Promise<string[]> {
  await p.waitForFunction(() => window.app.currentSteps && !window.app.modelled.pending);
  await frames(p);
  const names = await p.evaluate(() => window.app.solids.filter((s) => window.app.hidden.has(s.id)).map((s) => (!("role" in s) ? s.name : s.role.startsWith("drawn.") ? s.where : s.role)));
  assert.equal(await p.locator(".view").getAttribute("data-hidden"), String(names.length), "the view hides as many as the list says");
  return names;
}
const undo = async (p: Page, keys = "Control+z") => { await p.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await p.keyboard.press(keys); };
/** Puts a step in the place of the one called this, or in the list with none; with nothing given it takes that one out. */
const put = (p: Page, name: string | null, step?: object) => p.evaluate(({ name, step }) => {
  const was = window.app.drawn.find((d) => d.name === name) ?? null;
  if (step) window.app.commit(was, [step as never]); else window.app.takeOut(was!);
}, { name, step });

for (const screen of ["old", "new"] as const) {
  const start = async (drawn: object[]) => {
    const who = await person();
    await who.route("**/app.js", (r) => r.fulfill({ contentType: "text/javascript", body: bundle.outputFiles.find((f) => f.path.endsWith(".js"))!.text }));
    const p = await open(who, `?screen=${screen}`);
    await p.evaluate((text) => window.app.openFile(new File([text], "Rails.json")), file(drawn));
    await p.waitForFunction(() => window.app.design.item === "Rails" && window.app.solids.length > 0);
    if (screen === "old") for (const group of await p.locator(".browser .assembly").all()) await group.getByRole("button", { name: /^Open / }).click();
    return p;
  };
  const eye = (p: Page, name: string) => p.getByRole("button", { name: screen === "old" ? new RegExp(`^Visible: ${name}\\b`) : new RegExp(`^Show ${name}$`) });

  test(`Part of E62: a hidden part is still hidden after a roll back past it and forward again (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start(rails);
    t.after(() => p.context().close());
    await eye(p, "C").click();
    assert.deepEqual(await hidden(p), ["C"]);
    const marker = p.getByRole("slider", { name: "Built up to here" });
    if (screen === "old") await p.getByLabel("Roll back to").selectOption({ label: "step 2: B" }); else await marker.press("ArrowLeft");
    await p.locator('.view[data-shown="2"]').waitFor();
    assert.deepEqual(await hidden(p), []);
    if (screen === "old") await p.getByLabel("Roll back to").selectOption({ label: "every step" }); else await marker.press("ArrowRight");
    await p.locator('.view[data-shown="3"]').waitFor();
    assert.deepEqual(await hidden(p), ["C"], "C is still hidden");
    assert.equal(await eye(p, "C").getAttribute("aria-pressed"), "false", "and its eye is shut");
  });

  test(`Part of E62: "Show everything" shows a part too that a roll back has taken away for now (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start(rails);
    t.after(() => p.context().close());
    await eye(p, "C").click();
    assert.deepEqual(await hidden(p), ["C"]);
    await p.evaluate(() => window.app.setMarker(2));
    await p.locator('.view[data-shown="2"]').waitFor();
    await p.locator(screen === "old" ? ".browser .part .name" : '[data-pane="tree"] .pick').first().click({ button: "right" });
    await p.getByRole("menuitem", { name: "Show everything" }).click();
    await p.evaluate(() => window.app.setMarker(null));
    await p.locator('.view[data-shown="3"]').waitFor();
    assert.deepEqual(await hidden(p), [], "C shows");
  });

  test(`Part of E62: a new part shows when it has the name of a hidden one that was deleted while it was rolled past (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start(rails);
    t.after(() => p.context().close());
    await eye(p, "C").click();
    assert.deepEqual(await hidden(p), ["C"]);
    await p.evaluate(() => window.app.setMarker(2));
    await p.locator('.view[data-shown="2"]').waitFor();
    await put(p, "C");
    await hidden(p);
    await put(p, null, rail("C", 12));
    await p.evaluate(() => window.app.setMarker(null));
    await p.locator('.view[data-shown="3"]').waitFor();
    assert.deepEqual(await hidden(p), [], "the new C shows");
  });

  test(`Part of E62: a hidden part is hidden again when Undo, Redo, Undo changes or a step turned on brings it back (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start(rails);
    t.after(() => p.context().close());
    await eye(p, "C").click();
    await put(p, "C");
    assert.deepEqual(await hidden(p), [], "taken out");
    for (const [keys, want] of [["Control+z", ["C"]], ["Control+y", []], ["Control+z", ["C"]]] as const) {
      await undo(p, keys);
      assert.deepEqual(await hidden(p), want, keys);
    }
    await put(p, "C");
    await hidden(p);
    await p.evaluate(() => window.app.undoAll());
    assert.deepEqual(await hidden(p), ["C"], "Undo changes");
    for (const want of [[], ["C"]]) {
      await p.evaluate(() => window.app.changeStep(window.app.drawn.find((d) => d.name === "C")!, "off"));
      assert.deepEqual(await hidden(p), want, "turned off, and on");
    }
    await put(p, "C", { ...rail("C", 14), w: 9 });
    assert.deepEqual(await hidden(p), ["C"], "another size and place, the same part");
    await put(p, "C"); // the size it had was never saved, so only its own step brings it back
    await hidden(p);
    await undo(p);
    assert.deepEqual(await hidden(p), ["C"], "taken out at its new size, and back");

    await put(p, null, rail("D", 20));
    assert.deepEqual(await hidden(p), ["C"], "a new part shows");
    await eye(p, "D").click();
    await undo(p);
    assert.deepEqual(await hidden(p), ["C"]);
    await undo(p, "Control+y");
    assert.deepEqual(await hidden(p), ["C", "D"], "made again by Redo");
    await eye(p, "C").click();
    await undo(p);
    await undo(p, "Control+y");
    assert.deepEqual(await hidden(p), ["D"], "one that is shown again stays shown");
  });

  test(`Part of E62: a part that is renamed, turned into another kind or made anew under a hidden part's name shows, and the hidden one comes back hidden (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start([...rails, ...block("Block", 2, 2, 2).map((d) => (d.kind === "sketch" ? { ...d, at: [20, 0, 0] } : d))]);
    t.after(() => p.context().close());
    await eye(p, "C").click();
    await eye(p, "Block").click();
    assert.deepEqual(await hidden(p), ["C", "Block"]);
    await put(p, "C", rail("D", 12));
    assert.deepEqual(await hidden(p), ["Block"], "C is D now");
    await put(p, "B", rail("C", 6));
    assert.deepEqual(await hidden(p), ["Block"], "and B is C");
    await undo(p);
    await undo(p);
    assert.deepEqual(await hidden(p), ["C", "Block"], "both names back");

    await put(p, "C", { kind: "member", name: "C", stock: "tube 1x1 16ga", from: [0, 12, 1], to: [8, 12, 1] });
    assert.deepEqual(await hidden(p), ["Block"], "a tube called C");
    await undo(p);
    assert.deepEqual(await hidden(p), ["C", "Block"]);
    await put(p, "C");
    await put(p, null, rail("C", 12));
    assert.deepEqual(await hidden(p), ["Block"], "a new C, the same in every size");
    const pulled = await p.evaluate(() => window.app.drawn.find((d) => d.name === "Block")! as object);
    await put(p, "Block");
    await put(p, null, pulled);
    await p.waitForFunction(() => window.app.solids.some((s) => s.name === "Block"));
    assert.deepEqual(await hidden(p), [], "and a new Block");
    for (let i = 0; i < 4; i++) await undo(p);
    assert.deepEqual(await hidden(p), ["C", "Block"], "the ones that were hidden");
  });

  test(`Part of E62: a hidden part of a template is the same part after a setting numbers the parts anew, or takes it away and Undo brings it back (${screen} screen; no fading, detail view or folds)`, async (t) => {
    const p = await start(rails);
    t.after(() => p.context().close());
    await p.evaluate(() => window.app.setPick(window.app.designs.findIndex((d) => d.name.startsWith("Low dresser"))));
    await p.waitForFunction(() => window.app.design.item !== "Rails" && window.app.model && window.app.currentSteps);
    const id = (role: string) => p.evaluate((role) => window.app.model!.parts.find((x) => x.role === role)?.id, role);
    const strap = "sidepanel.L.strap.bottom", was = await id(strap);
    const gone = await p.evaluate(() => window.app.model!.parts.find((x) => /^divider/.test(x.role) && x.shape !== "item")!.role);
    await p.evaluate((roles) => window.app.setHidden(window.app.toggle(window.app.hidden, window.app.model!.parts.filter((x) => roles.includes(x.role)).map((x) => x.id), true)), [strap, gone]);
    const both = await hidden(p);
    assert.deepEqual(both.toSorted(), [strap, gone].toSorted());
    await p.evaluate(() => window.app.setDraft({ D: 30 }));
    assert.deepEqual(await hidden(p), both, "deeper");
    assert.notEqual(await id(strap), was, "which gave its number to another part");
    await p.evaluate(() => window.app.setDraft({ D: 30, dividers: false }));
    assert.deepEqual(await hidden(p), [strap], "with no divider");
    await undo(p);
    await undo(p);
    assert.deepEqual(await hidden(p), both, "as it was");
  });
}
