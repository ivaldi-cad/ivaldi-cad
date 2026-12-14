// A customer or job name becomes a folder name, and Windows (the shop's PC) refuses CON, AUX, NUL, COM1 and the like
// as a file or folder name (audit 2026-12-14, finding 4). The journal already handled this; design folders did not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeName } from "../src/design.ts";

test("a name Windows reserves gets a leading underscore, a normal name is left alone", () => {
  for (const n of ["CON", "aux", "Nul", "COM1", "lpt9", "con.txt"]) assert.equal(safeName(n), `_${n}`, n);
  for (const n of ["Console", "Auxiliary", "COM", "Client A"]) assert.equal(safeName(n), n, n);
});
