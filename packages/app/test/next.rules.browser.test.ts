// What counts as a shop rule on the new screen (step S14): the rules in use say so, not the look of a code, and whatever
// fails, rule or check, the bar says so.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { wallPanel } from "@gerarden-cad/core";
import { runChecks } from "../../geom/src/index.ts";
import { block, errors, frames, open, openFile, pane, person, SIZES, use } from "./next.page.ts";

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
