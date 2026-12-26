// No button of the new screen is silent (step S3, first half): a tool works here, says why it cannot be used
// just now, or says that it comes later.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BAR, mark, tool, TOOLS } from "./next.list.ts";
import type { Row } from "../src/next/keep.ts";
import { errors, find, open, openFile, person, plate, SIZES, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

test("no button of the bar is silent: a tool works here or says later", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Buttons", [plate("Floor"), plate("Lid", [0, 0, 4])]);
  await use(p, "files");
  for (const row of Object.keys(BAR) as Row[]) {
    const main = p.locator(".groups").getByRole("button", { name: row, exact: true });
    if (await main.count()) await main.click();
    else { await p.locator('[data-tool="more"]').click(); await p.getByRole("menuitemradio", { name: new RegExp(`^.?${row}`) }).click(); }
    for (const id of new Set(BAR[row].flat())) {
      const t = tool(id), b = p.locator(`.tools [data-tool="${id}"]`);
      assert.equal((await b.locator("small").count()) ? await b.locator("small").textContent() : "", mark(t), `${t.name} says what it does`);
      if (mark(t) !== "later") continue;
      await b.click();
      assert.equal(await p.locator(".nx .word").textContent(), `${t.name} comes later. ${t.line}`);
    }
  }
  for (const space of await p.locator(".ws button:not([aria-current])").all()) if (/later/.test((await space.textContent())!)) { await space.click(); assert.match((await p.locator(".nx .word").textContent())!, /comes later/); }
  for (const id of ["undo", "redo"]) {
    const button = p.locator(`.ends [data-tool="${id}"]`);
    assert.ok(await button.isDisabled());
    assert.match((await button.getAttribute("aria-label"))!, new RegExp("Nothing to " + id));
  }
  await use(p, "ai");
  assert.match((await p.locator(".nx .word").textContent())!, /comes later/);
  assert.deepEqual(await p.locator(".ends button").evaluateAll((all) => all.filter((b) => !(b as HTMLElement).innerText.trim()).length), 0, "no button at the top right is a bare icon");
  await who.close();
});

test("no tool opens the old screen any more, and one that cannot be used yet says what it needs", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Plates only", [plate("Floor")]);
  for (const [id, says] of [["fillet", /solid first/], ["chamfer", /solid first/], ["shell", /solid first/], ["combine", /two solids/]] as const) {
    assert.doesNotMatch(await find(p, id), /old screen/, `${id} works here`);
    assert.match((await p.locator(".nx .word").textContent())!, says, id);
  }
  // These work here, and say what they need before they open anything (step S4, B3 and B6).
  for (const [id, says] of [["shopfiles", /^Save .* shop files are made from a saved version/], ["renders", /^Save .* renders are made from a saved version/], ["changed", /^There is no version before this one, and nothing has changed yet/], ["unfold", /nothing to unfold/]] as const) {
    assert.doesNotMatch(await find(p, id), /old screen/, id);
    assert.match((await p.locator(".nx .word").textContent())!, says, id);
  }

  assert.deepEqual(TOOLS.filter((t) => t.old).map((t) => t.id), [], "every tool works here: none opens the old screen any more");
  await who.close();
});
