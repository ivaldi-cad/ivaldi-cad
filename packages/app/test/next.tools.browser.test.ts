// No button of the new screen is silent (step S3, first half): a tool works here, opens the old screen at that tool, says why it
// cannot be used just now, or says that it comes later.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BAR, mark, tool, TOOLS } from "./next.list.ts";
import type { Row } from "../src/next/keep.ts";
import { block, errors, find, frames, open, openFile, person, plate, SIZES, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

test("no button of the bar is silent: a tool works here, opens the old screen at that tool, or says later", async () => {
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


test("a tool that has not moved yet opens the old screen at that tool, and one that cannot be used yet says what it needs", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  /** Uses a tool by name from Find, and says whether the old screen opened. */
  const press = async (id: string) => {
    assert.match(await find(p, id), /old screen/, id);
    return !(await p.locator(".app.next").count());
  };
  await openFile(p, "Plates only", [plate("Floor")]);
  for (const [id, says] of [["revolve", /closed sketch first/], ["fillet", /solid first/], ["chamfer", /solid first/], ["shell", /solid first/], ["combine", /two solids/], ["unfold", /nothing to unfold/]] as const) {
    assert.equal(await press(id), false, `${id} stays here`);
    assert.match((await p.locator(".nx .word").textContent())!, says, id);
  }
  // These work here, and say what they need before they open anything (step S4, B3).
  for (const [id, says] of [["shopfiles", /^Save .* shop files are made from a saved version/], ["renders", /^Save .* renders are made from a saved version/], ["changed", /^There is no version before this one, and nothing has changed yet/]] as const) {
    assert.doesNotMatch(await find(p, id), /old screen/, id);
    assert.match((await p.locator(".nx .word").textContent())!, says, id);
  }

  await openFile(p, "Solid", [...block("Block", 6, 4, 1)]);
  const opened: string[] = [];
  for (const t of TOOLS.filter((t) => t.old)) {
    if (!await press(t.id)) { assert.ok((await p.locator(".nx .word").textContent())!.length > 9, `${t.name} says why not`); continue; }
    opened.push(t.id);
    const at = t.old!.press;
    if (at) assert.ok(await p.locator(at).first().isEnabled(), `${t.name} is there to use`);
    if (["extrude", "fillet", "chamfer", "shell"].includes(t.id)) { await p.locator("[data-solid-dialog], .solid-dialog, dialog, [role=dialog]").first().waitFor(); await p.keyboard.press("Escape"); }
    await p.goBack();
    await p.locator(".nx .bar").waitFor();
    await frames(p);
  }
  for (const id of ["revolve", "fillet", "chamfer", "shell", "member", "section"]) assert.ok(opened.includes(id), `${id} opened the old screen`);
  await who.close();
});
