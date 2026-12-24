// A customer or job name becomes a folder name, and Windows (the shop's PC) refuses CON, AUX, NUL, COM1 and the like
// as a file or folder name (audit 2026-12-14, finding 4). The journal already handled this; design folders did not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeName, storedName } from "../src/design.ts";

test("a name Windows reserves gets a leading underscore, a normal name is left alone", () => {
  for (const n of ["CON", "aux", "Nul", "COM1", "lpt9", "con.txt"]) assert.equal(safeName(n), `_${n}`, n);
  for (const n of ["Console", "Auxiliary", "COM", "Client A"]) assert.equal(safeName(n), n, n);
});

test("a file name is checked whole, with its ending: kept names with anything after a dot, its length, a dot or space at its end", () => {
  assert.equal(safeName("COM1.x", " 8 x 4 - 11ga - QTY 1.dxf"), "_COM1.x 8 x 4 - 11ga - QTY 1.dxf");
  assert.equal(safeName("lpt1", ".json"), "_lpt1.json");
  assert.equal(safeName("COM\u00b9 .x"), "_COM\u00b9 .x");
  assert.equal(safeName("Tray. ", ".json"), "Tray. .json", "an ending keeps the dot off the end");
  assert.equal(safeName("Tray. "), "Tray");
});

test("a name too long is cut, ending and all under 255 bytes, and two that differ only at the end stay two", () => {
  const bytes = (s: string) => Buffer.byteLength(s);
  for (const c of ["W", "\u00e9", "\u68da", "\u{1F6E0}"]) {
    const a = safeName(c.repeat(300) + "1", " - Cut List.csv"), b = safeName(c.repeat(300) + "2", " - Cut List.csv");
    assert.ok(bytes(a) <= 255 && a.endsWith(" - Cut List.csv") && !a.includes("\ufffd"), a);
    assert.notEqual(a, b);
    assert.equal(safeName(c.repeat(300) + "1", " - Cut List.csv"), a, "the same name each time");
    assert.ok(bytes(safeName(c.repeat(300))) <= 222, "room for what is put after it");
  }
  const whole = "W".repeat(222);
  assert.equal(safeName(whole), whole);
  assert.equal(safeName(safeName("W".repeat(300))), safeName("W".repeat(300)));
});

test("a stored design's names are the ones they always had, whatever a disk could hold; only a longer one is cut", () => {
  for (const n of ["CONIN$", "conout$.x", "COM\u00b9", "lpt\u00b2.x", "con .x", "W".repeat(255), "\u68da".repeat(85)]) assert.equal(storedName(n), n, n);
  assert.equal(storedName("COM1.x v1", ".json"), "_COM1.x v1.json");
  assert.equal(storedName("W".repeat(250), ".json"), `${"W".repeat(250)}.json`);
  for (const [n, windows] of [["W".repeat(251), false], ["\u68da".repeat(84), false], ["\u68da".repeat(251), true]] as const) {
    const s = storedName(n, ".json", windows);
    assert.ok(s.length <= 255 && (windows || Buffer.byteLength(s) <= 255) && /~[0-9a-f]{16}\.json$/.test(s), s);
  }
  assert.equal(storedName("\u68da".repeat(250), ".json", true), `${"\u68da".repeat(250)}.json`, "Windows counts letters");
});
