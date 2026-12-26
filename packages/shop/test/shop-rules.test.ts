// Another shop's rules on the lists the shop works from (step AI3): the stick, its feet and the kerf are that shop's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, GERARDEN, loadRuleSet, type RuleSet } from "@gerarden-cad/core";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { orderLists, sawList, sawListHTML, sawListPDF } from "@gerarden-cad/shop";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

const ROOT = path.resolve(import.meta.dirname, "../../..");
/** A made-up shop with a stick this long, in inches. */
const shop = (stick: number): RuleSet => { const s = structuredClone(gerarden); Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" }); s.machines.saw.STICK_LENGTH.value = stick; s.machines.saw.SAW_KERF.value = 0.0625; return loadRuleSet(s); };
const lists = async (set: RuleSet) => withRules(set, async () => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/queen.design.json"), "utf8"))), pieces = [{ design: b.design, parts: b.parts }];
  const saw = sawList(pieces), head = { title: "Bed", subtitle: "", date: "12/25/2026" }, dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-saw-")), file = path.join(dir, "saw.pdf");
  try {
    fs.writeFileSync(file, await sawListPDF(saw, head));
    const r = spawnSync("python", [path.join(ROOT, "tools/pdf_text.py"), file], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const heading = (text: string) => /[\d.]+' sticks unless noted, [^,]* kerf/.exec(text)?.[0], pdf = (JSON.parse(r.stdout) as { pages: string[] }[])[0]!.pages.join(" ").replace(/\s+/g, " ");
    const tube = saw.members.find((m) => /^2x2/.test(m.member))!;
    return { saw: tube.stickLabel, order: orderLists(pieces).kyleTone.find((o) => o.what === tube.member)!.size, html: heading(sawListHTML(saw, head)), pdf: heading(pdf), noted: /2x2 tube [\d.]+' stick/.test(pdf) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the saw list and the order lists give the shop's own stick in feet, one way, and its own kerf", async () => {
  assert.deepEqual(await lists(GERARDEN), { saw: "24' stick", order: "24' stick", html: `24' sticks unless noted, 1/8" kerf`, pdf: `24' sticks unless noted, 1/8" kerf`, noted: false });
  assert.deepEqual(await lists(shop(250)), { saw: "20.833' stick", order: "20.833' stick", html: `20.833' sticks unless noted, 1/16" kerf`, pdf: `20.833' sticks unless noted, 1/16" kerf`, noted: false });
});
