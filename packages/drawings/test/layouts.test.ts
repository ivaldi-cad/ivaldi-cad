// Each template's drawing set is said once (architecture review 13 Dec 2026, weak spot 2): which templates have a set,
// the word after PER on the cut list, and the cover, all read from one table, not chosen by matching template names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATES } from "@gerarden-cad/core";
import { BED_COVER, CONSOLE_COVER, CONSOLE_COVER_IMAGE, COVER_IMAGE, SCRATCH_TEMPLATE, SET_TEMPLATES, coverImage, coverStyle, hasShopSet, setLayout } from "@gerarden-cad/drawings";

test("the templates with a shop drawing set are the ones with a layout, each a template a design can use", () => {
  assert.deepEqual(SET_TEMPLATES, ["bed.picket@1", "bed.platform@1", "case.console@1", "case.bar@1", "table.conference@1", "table.leg@1"]);
  for (const id of SET_TEMPLATES) {
    assert.ok(TEMPLATES[id], `${id} is a template`);
    assert.ok(setLayout(id), `${id} has a layout`);
    assert.ok(hasShopSet(id));
  }
  assert.ok(hasShopSet(SCRATCH_TEMPLATE));
  for (const id of ["case.cabinet@1", "wall.panel@1", "nope@1"]) {
    assert.equal(setLayout(id), undefined, id);
    assert.equal(hasShopSet(id), false, id);
  }
});

test("the word after PER on the cut list, by template", () => {
  const per = Object.fromEntries(SET_TEMPLATES.map((id) => [id, setLayout(id)!.per]));
  assert.deepEqual(per, { "bed.picket@1": "BED", "bed.platform@1": "BED", "case.console@1": "CONSOLE", "case.bar@1": "BAR", "table.conference@1": "TABLE", "table.leg@1": "TABLE" });
});

test("case goods get the console cover and its picture's place; every other template the bed's", () => {
  for (const id of [...Object.keys(TEMPLATES), "wall.panel@1"]) {
    const isCase = id.startsWith("case.");
    assert.equal(coverStyle(id), isCase ? CONSOLE_COVER : BED_COVER, id);
    assert.equal(coverImage(id), isCase ? CONSOLE_COVER_IMAGE : COVER_IMAGE, id);
  }
});
