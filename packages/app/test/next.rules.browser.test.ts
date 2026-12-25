// What counts as a shop rule on the new screen (step S14): the rules in use say so, not the look of a code, and whatever
// fails, rule or check, the bar says so.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { SCHEMA, sketchTools as T, wallPanel } from "@gerarden-cad/core";
import { runChecks } from "../../geom/src/index.ts";
import { block, crash, errors, frames, holdBuilder, open, openFile, pane, person, plate, SIZES, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

/** The bar, the two pages and the short panel, once one row with this code has failed. */
async function failsAs(p: Page, code: string, rule: boolean): Promise<void> {
  await p.getByRole("button", { name: "Close Open and save" }).click(); // it stands where the short panel does
  const st = p.locator('.bar [data-tool="rules"] .st');
  await p.locator('.bar [data-tool="rules"] .st.fail').waitFor();
  assert.equal(await st.textContent(), "\u2717 1 fail", `${code}: the count on the bar`);
  await frames(p);
  assert.match((await pane(p, "glance").textContent())!, /\u2717 1 fail/, `${code}: the short panel says the same`);
  await use(p, "rules");
  const panel = pane(p, "panel"), here = panel.locator(`.rules .st.fail[title="${code}"]`);
  assert.equal(await here.count(), rule ? 1 : 0, `${code} on the page of the shop rules`);
  await panel.locator(".tabrow button").getByText("Checks", { exact: true }).click();
  assert.equal(await here.count(), rule ? 0 : 1, `${code} on the page of the checks`);
}

const DRAWERS = { W: 45, D: 17, H: 36, bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
const DOOR = { ...DRAWERS, W: 34, bays: [{ w: 24, door: { hinge: "L" } }] };
// One part of a house design moved, so that one rule of the shop's fails.
const BROKEN: [string, string, object, string, number[]][] = [
  ["CG 1", "case.console@1", DOOR, "back.stile.L", [0, 0.5, 0]],
  ["CG 3", "case.console@1", DRAWERS, "drawer.1-3.boxstrap", [0, 0.25, 0]],
  ["LT 2", "table.leg@1", { kind: "sofa" }, "frame.cross.1", [20, 0, 0]],
];
for (const [code, template, params, part, move] of BROKEN) {
  test(`${code}, a rule with a space in its code, fails: the bar is red with one, and it stands with the shop rules`, async () => {
    const who = await person({ viewport: SIZES[1] }), p = await open(who);
    await openFile(p, code, [], { template, params, overrides: [{ part, move, why: "broken for the test" }] });
    await failsAs(p, code, true);
    await who.close();
  });
}

/** A block, with the server's answer about it changed on its way to the page. */
async function answered(change: (checks: unknown[]) => unknown[]) {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await p.route("**/api/solids", async (r) => {
    const a = await r.fetch(), body = await a.json() as { checks?: unknown[] };
    await r.fulfill({ response: a, json: { ...body, checks: body.checks && change(body.checks) } });
  });
  await openFile(p, "Answered", block("Block", 6, 4, 1));
  return { who, p };
}

// The wall panel is not one of the app's templates yet, so no design that breaks CG wall can be opened: the page is given
// the engine's own rows for a panel with one keyhole plate slid off its stud.
test("CG wall fails: the bar is red with one, and it stands with the shop rules", async () => {
  const panel = wallPanel.build({ W: 32, H: 32 }).parts.map((x) => (x.role === "hang.plate.2" && "place" in x ? { ...x, place: { ...x.place, o: [x.place.o[0] + 1, x.place.o[1], x.place.o[2]] } } as typeof x : x));
  const rows = runChecks(panel, { template: wallPanel.ID, wallHung: true });
  const { who, p } = await answered((checks) => [...rows, ...checks.filter((c) => (c as { name: string }).name === "Every solid is sound")]);
  await failsAs(p, "CG wall", true);
  await who.close();
});

test("a check the rules in use do not name stays under Checks, and the bar still says it fails", async () => {
  // The block's own failing rows are taken out, so the made up one is the only thing that fails.
  const passes = (c: unknown) => !["FAIL", "SKIP"].includes((c as { state: string }).state);
  const { who, p } = await answered((checks) => [...checks.filter(passes), { rule: "ZZ 9", name: "A check no rule names", state: "FAIL", measured: "made up", expected: "" }]);
  await failsAs(p, "ZZ 9", false);
  await who.close();
});

/** A 4 x 3 x 1 block pulled up from this height (the ground plate's top unless told), its near left corner this far along. */
const stands = (name: string, x: number, z = 0.1196) => [T.rectangle(T.newSketch(`${name} outline`, "top", [x, 0, z]), [0, 0], [4, 3]).sketch, { kind: "extrude", name, sketch: `${name} outline`, distance: 1, way: "toward" }];
const drill = (name: string, into: string, at: [number, number], z: number) => [{ ...T.circle(T.newSketch(`${name} spot`, "top", [0, 0, z]), at, [at[0] + 0.25, at[1]]).sketch, toward: true }, { kind: "hole", name, sketch: `${name} spot`, into, depth: "through" }];
const tallyOn = (p: Page) => p.locator('.bar [data-tool="rules"] .st');
/** The bar says it, once what it was asked is answered. */
const says = (p: Page, words: string) => p.waitForFunction((w) => document.querySelector('.bar [data-tool="rules"] .st')?.textContent === w && !document.querySelector('.app.next [aria-busy="true"]'), words);

for (const [what, drawn, fail] of [
  ["a Combine the modeller refuses, and the hole that waits on it", [plate("Ground"), ...stands("First", 0), ...stands("Second", 4.125), { kind: "combine", name: "Bad join", into: "First", tool: "Second", op: "join" }, ...drill("After join", "First", [1, 1], 1.1196)], 2],
  ["a hole the modeller refuses in the only solid", [...stands("Only", 0, 0), ...drill("Miss", "Only", [20, 20], 1)], 1],
] as const) {
  test(`${what}: the bar counts each step that did not build`, async () => {
    const who = await person(), p = await open(who);
    await openFile(p, "Refused", [...drawn]);
    await says(p, `\u2717 ${fail} fail`);
    await who.close();
  });
}

test("a design with no part built still counts the step that waits, and lists it under Checks", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  const off = { ...T.rectangle(T.newSketch("Off sketch", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch, off: true };
  const body = { schema: SCHEMA, customer: "Shop Stock", job: "Waiting", item: "Waiting", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [off, { kind: "plate", name: "Waiting plate", stock: "sheet 11ga", sketch: "Off sketch" }] };
  await p.locator(".doc").click(); // not openFile: with no part there is no piece to wait for
  await p.locator(".nx input[type=file]").setInputFiles({ name: "Waiting.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
  await p.locator(".doc b", { hasText: "Waiting" }).waitFor();
  await failsAs(p, "STEP", false);
  await who.close();
});

/** Holds the modeller's answers from here on, until the call that comes back. */
async function holdSolids(p: Page): Promise<() => void> {
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { await free; await r.continue().catch(() => {}); });
  return go;
}
/** Neither the bar nor the short panel shows a green pass or a count of passes, and both say the word, in a neutral look. */
async function unchecked(p: Page, word: string, when: string): Promise<void> {
  await p.waitForFunction((w) => document.querySelector('.bar [data-tool="rules"] .st')?.textContent === w, word);
  assert.equal(await tallyOn(p).getAttribute("class"), "st ", `${when}: neutral, so not told by colour`);
  assert.equal(await tallyOn(p).getAttribute("aria-busy"), "true", `${when}: told as not settled`);
  const glance = pane(p, "glance");
  await glance.getByRole("status").getByText(word).waitFor(); // the short panel says it too, and a screen reader is told
  assert.equal(await glance.locator(".st.pass").count(), 0, `${when}: no green pass in the short panel`);
}
const CLEAN = [plate("Ground"), ...stands("First", 0)];
const OVERLAP = [plate("Ground"), ...stands("First", 0), ...stands("Second", 0)];

test("another design just opened never shows the last one's green: it says checking until its own answer, then the failure", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Clean", CLEAN);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator('.bar [data-tool="rules"] .st.pass').waitFor();
  const go = await holdSolids(p);
  // Every word the bar has from the moment the next file is picked.
  await p.evaluate(() => {
    const seen: string[] = [];
    new MutationObserver(() => { const st = document.querySelector('.bar [data-tool="rules"] .st'); if (document.querySelector(".doc b")?.textContent?.startsWith("Overlap") && st) seen.push(st.className); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    Object.assign(window, { seen });
  });
  await openFile(p, "Overlap", OVERLAP);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await unchecked(p, "checking 2", "just opened");
  assert.deepEqual(await p.evaluate(() => (window as unknown as { seen: string[] }).seen.filter((c) => c.includes("pass"))), [], "never a green pass for it");
  go();
  await says(p, "\u2717 1 fail");
  await who.close();
});

test("an edit of the same design keeps its answer for 0.4 s, so a quick build does not flash, then says checking", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Edited", [...CLEAN, ...stands("Second", 4.125)]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator('.bar [data-tool="rules"] .st.pass').waitFor();
  await p.locator('.bar [data-tool="rules"]:not(:has([aria-busy="true"]))').waitFor();
  const was = await tallyOn(p).textContent();
  await p.locator('.rule [data-step="Second"]').click(); // the first block stays, so there is a solid to ask about
  const go = await holdSolids(p);
  const [kept, waited] = await p.evaluate(() => new Promise<[string, number]>((done) => {
    let kept = "";
    const from = performance.now(), look = () => {
      const st = document.querySelector('.bar [data-tool="rules"] .st')!;
      if (st.textContent!.startsWith("checking")) return done([kept, performance.now() - from]);
      if (performance.now() - from > 15_000) return done([kept, -1]); // it never said it
      if (st.getAttribute("aria-busy")) kept = st.textContent!;
      requestAnimationFrame(look);
    };
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    look();
  }));
  assert.equal(kept, was, "the last answer stands meanwhile");
  assert.ok(waited >= 390, `checking came after ${waited} ms`);
  await unchecked(p, "checking 1", "after a step is taken out");
  go();
  await p.locator('.bar [data-tool="rules"] .st:not([aria-busy])').waitFor();
  await who.close();
});

test("once the builder has stopped and no answer will come, it says not checked, not checking", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Stopped", CLEAN);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator('.bar [data-tool="rules"] .st.pass').waitFor();
  await holdBuilder(p);
  await p.locator('.rule [data-step="First"]').click();
  await p.keyboard.press("Delete");
  await p.waitForFunction(() => document.querySelectorAll(".rule [data-step]").length === 2);
  await crash(p);
  await unchecked(p, "1 not checked", "the builder stopped");
  await who.close();
});
