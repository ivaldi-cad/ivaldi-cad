// The size boxes of the solid steps on both screens, in a real browser. Step 2.8h: each takes a named size and follows it, and
// the two screens make the same step. What no size can be (docs/errors E40) is refused in words that name the box and the range.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { errors, open, person, size, use } from "./next.page.ts";
import { step } from "./next.member.ts";
import { begin } from "./next.plate.ts";
import { at, save, show } from "./next.settings.ts";
import { choose, half, holds, old, press, ready, says, spot, stand, volumes } from "./next.solid.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

const SIZES = { sizes: [{ name: "gap", value: 0.2 }] };
const DRAWN = [...stand("Round", 10), ...stand("Bevel", 20), ...stand("Tray", 30), ...stand("Block"), spot("Spot", [3, 2]), { ...half(), at: [0, 40, 0] }];
/** The box of each tool on the two screens, what is typed there, and the step it makes. */
const MADE = [
  { kind: "fillet", was: "Radius", box: "Radius", typed: "gap", step: { name: "Fillet 1", into: "Round", edges: { straightAxis: "Z" }, kind: "fillet", r: "gap" } },
  { kind: "chamfer", was: "Distance", box: "Distance", typed: "gap", step: { name: "Chamfer 1", into: "Bevel", edges: { straightAxis: "Z" }, kind: "chamfer", d: "gap" } },
  { kind: "shell", was: "Wall thickness", box: "Wall", typed: "gap", step: { kind: "shell", name: "Shell 1", into: "Tray", open: { axis: "Z", side: "max" }, thickness: "gap" } },
  { kind: "hole", was: "Depth", box: "Deep", typed: "gap * 2", step: { name: "Hole 1", sketch: "Spot", kind: "hole", into: "Block", depth: "gap * 2" } },
  { kind: "revolve", was: "Angle", box: "Angle", typed: "gap * 360", step: { name: "Revolve 1", sketch: "Half", kind: "revolve", axis: "y", angle: "gap * 360" } },
];
/** The five solids by hand for that size. */
async function right(got: Record<string, number>, s: number) {
  await holds(got, "Round", 64 - (4 - Math.PI) * s ** 2 * 2, `four round corners of ${s}`);
  await holds(got, "Bevel", 64 - 2 * s ** 2 * 2, `four corners cut off by ${s}`);
  await holds(got, "Tray", 64 - (8 - 2 * s) * (4 - 2 * s) * (2 - s), `walls of ${s}`);
  await holds(got, "Block", 64 - Math.PI / 16 * 2 * s, `a hole ${2 * s} deep`);
  await holds(got, "Revolve 1", Math.PI * (9 - 1) * 3 * s, `turned ${s} of the way round`);
}
const made = (file: string) => MADE.map(({ step }) => JSON.parse(file).drawn.find((d: { name: string }) => d.name === step.name));

test("the new screen: all five boxes take a named size, follow it when it changes, and it stays while they use it", { timeout: 240000 }, async (t) => {
  const p = await open(await person()), got = volumes(p);
  t.after(() => p.context().close());
  await begin(p, "Named", DRAWN, SIZES);
  for (const { kind, box, typed, step: d } of MADE) {
    if (d.sketch) await step(p, d.sketch).click();
    await use(p, kind); await ready(p);
    if (d.edges) await press(p, "Z");
    if (!d.sketch) await choose(p, "Part", d.into!).catch(() => {});
    await size(p, box).fill("nogap"); await p.locator(".floats .sz.err").waitFor();
    assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled(), `${box}: a name the design does not have`);
    await size(p, box).fill(typed); await ready(p);
    await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  }
  await right(got, 0.2);
  await step(p, "Fillet 1").focus(); await p.keyboard.press("Shift+F10"); await p.getByRole("menuitem", { name: "Edit" }).press("Enter");
  await size(p, "Radius").waitFor();
  assert.equal(await size(p, "Radius").inputValue(), "gap", "opened again, the box has the name");
  await says(p, / 0\.2 in radius\.$/);
  await p.keyboard.press("Escape");
  await show(p, true); await at(p, "Value of gap").fill("0.4"); await at(p, "Value of gap").press("Enter");
  await right(got, 0.4);
  await p.getByRole("button", { name: "Delete gap" }).click();
  await p.getByText(/gap is used by .*Fillet 1/).first().waitFor();
  assert.deepEqual(made(await save(p)), MADE.map((m) => m.step));
});

test("the old screen: E40, what is no size is refused in all five boxes in words, a named size is taken, and the steps are those of the new screen", { timeout: 240000 }, async (t) => {
  const p = await open(await person()), got = volumes(p), okay = old(p).locator("[data-solid-ok]");
  t.after(() => p.context().close());
  await begin(p, "Named", DRAWN, SIZES); await use(p, "oldscreen");
  for (const { kind, was, typed, step: d } of MADE) {
    await p.locator(`[data-${kind}]:enabled`).click();
    const input = old(p).getByLabel(was, { exact: true });
    if (!d.sketch) await old(p).getByLabel("Part", { exact: true }).selectOption(d.into!);
    if (d.edges) await old(p).getByLabel("Edge group").selectOption("Z");
    for (const v of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"]) {
      await input.fill(v);
      const words = v === "abc" ? /"abc" is not a named size/ : v === "0.0000001" ? /decimal places/ : kind === "revolve" ? /more than 0 and at most 360/ : new RegExp(`a ${was.toLowerCase()} greater than 0 and at most 1000 inches`);
      await old(p).getByRole("alert").filter({ hasText: words }).waitFor();
      assert.ok(await okay.isDisabled(), `${was} "${v}" cannot be kept`);
    }
    await input.fill(typed); await old(p).locator("[data-solid-ok]:enabled").click(); await old(p).waitFor({ state: "detached" });
  }
  await right(got, 0.2);
  // One that a step cannot be is said on that step, by its name.
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Value of gap").fill("2.5"); await p.getByLabel("Value of gap").press("Enter");
  await p.locator(`.timeline [data-step="Revolve 1"][data-state="broken"][title*='"Revolve 1": "angle" is how far it turns']`).waitFor();
  await p.getByLabel("Value of gap").fill("0.4"); await p.getByLabel("Value of gap").press("Enter");
  await right(got, 0.4);
  assert.deepEqual(made(await save(p)), MADE.map((m) => m.step));
});
