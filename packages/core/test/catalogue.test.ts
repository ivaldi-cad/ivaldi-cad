// The catalogue names (Dave, 9 Dec: "Yes, as the shown name"): each design template shows the name
// Gerarden sells it under on gerardenfabrication.com and Etsy (docs/catalogue/catalogue-2026-12-09.md).
// Names only: no price, cost or money ever, and no em dash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGUE, shownName, TEMPLATES } from "../src/index.ts";

test("every template a design can use has a shown name and its catalogue listings", () => {
  for (const id of Object.keys(TEMPLATES)) {
    const c = CATALOGUE[id];
    assert.ok(c, `${id} has no catalogue entry`);
    assert.ok(c.shown.length > 3);
    assert.ok(Array.isArray(c.listings));
  }
  assert.equal(shownName("bed.platform@1"), "Modern Industrial Platform Bed");
  assert.equal(shownName("case.console@1"), "Media Console, Credenza or Coffee Bar");
  assert.equal(shownName("no.such@1"), "no.such@1");
  for (const odd of ["constructor", "toString", "__proto__"]) assert.deepEqual([shownName(odd), shownName("table.leg@1", { kind: odd })], [odd, "Coffee, End or Sofa Table"], "a word every object knows is no kind of ours");
});

test("the catalogue carries no money and no em dash", () => {
  const all = JSON.stringify(CATALOGUE);
  assert.doesNotMatch(all, /\$|\bprice|\bcost|\bmargin|\brate\b/i);
  assert.ok(!all.includes(String.fromCharCode(0x2014)));
});

// A case is sold under the name of what it is (Dave's pick 6, provisional, 9 Dec night: "Vanity" when a bay has a sink;
// the website and Etsy sell drawer-only cases as nightstands and dressers, docs/catalogue/catalogue-2026-12-09.md).
test("a case's shown name follows what is in its bays: a sink makes a vanity, drawers only a nightstand or a dresser", () => {
  const sink = { w: 21, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5 };
  const dr = (faces: number[]) => ({ drawers: { faces } });
  assert.equal(shownName("case.console@1", { W: 77, bays: [{ w: 23, door: { hinge: "L" }, sink }, { w: 17, ...dr([6.5, 6.5, 7, 8.5]) }] }), "Vanity");
  assert.equal(shownName("case.console@1", { W: 24, bays: [{ w: 18, ...dr([6.5, 11]) }] }), "Nightstand");
  assert.equal(shownName("case.console@1", { W: 60, bays: [{ w: 26.5, ...dr([6.5, 6.5, 10]) }, { w: 26.5, ...dr([6.5, 6.5, 10]) }] }), "Dresser");
  assert.equal(shownName("case.console@1", { W: 36, bays: [{ w: 30, ...dr([7, 7, 7, 8.5, 12.5]) }] }), "Dresser");
  // A door or an open bay keeps the template's name; so does a design with no params.
  assert.equal(shownName("case.console@1", { W: 72, bays: [{ w: 30, door: { hinge: "L" } }, { w: 30, ...dr([6.5]) }] }), "Media Console, Credenza or Coffee Bar");
  assert.equal(shownName("case.console@1", {}), "Media Console, Credenza or Coffee Bar");
  assert.equal(shownName("bed.platform@1", { bays: [{ sink }] }), "Modern Industrial Platform Bed", "only a case reads its bays");
});
