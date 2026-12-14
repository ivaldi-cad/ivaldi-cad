// What kind of piece a template makes (architecture review 13 Dec 2026, weak spot 2). The checks, the drawing sets, the
// covers and the renders each decided it by matching the start of the template's name ("case.", "bed.", "blank@"), in
// seven places. templateKind is the one place that reads a template's name for its kind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGUE, templateKind, TEMPLATES } from "../src/index.ts";

test("every template a design can use, and every catalogue entry, is a bed, a case, a table, a wall piece or a blank", () => {
  const want: Record<string, string> = {
    "bed.picket@1": "bed", "bed.platform@1": "bed", "case.console@1": "case", "case.cabinet@1": "case", "case.bar@1": "case",
    "table.conference@1": "table", "table.leg@1": "table", "wall.panel@1": "wall", "blank@1": "blank",
  };
  for (const id of new Set([...Object.keys(TEMPLATES), ...Object.keys(CATALOGUE)])) assert.equal(templateKind(id), want[id], id);
});

test("a later version of a template is the same kind; a name of no known kind has none", () => {
  assert.equal(templateKind("case.console@2"), "case");
  assert.equal(templateKind("bed.trundle@1"), "bed");
  for (const id of ["", "sofa.modular@1", "case", "bedside.table@1", "blanket@1", "Case.console@1"]) assert.equal(templateKind(id), undefined, JSON.stringify(id));
});
