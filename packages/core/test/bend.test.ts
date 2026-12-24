// Bend defaults (F1): published K factors, the standard arithmetic, and a row worked back from a test bend.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../src/bends.json" with { type: "json" };
import { bendAllowance, bendDeduction, bendRow, calibrateFromTestBend, loadBendTable, outsideSetback, Refusal } from "../src/index.ts";

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const refused = (fn: () => unknown, words: RegExp) => assert.throws(fn, (e: unknown) => e instanceof Refusal && words.test(e.message), String(words));
const table = loadBendTable(bends);

test("the shipped defaults load, are dated and sourced, and every K is in range", () => {
  assert.equal(table.date, "2026-12-14");
  assert.match(table.source, /DurmaPress/);
  assert.ok(table.rows.length >= 10);
  assert.deepEqual(["steel", "stainless", "aluminum"].map((m) => table.rows.some((r) => r.material === m)), [true, true, true]);
});

test("16 gauge steel at 90 degrees, hand worked: BA 0.131506, setback 0.1196, deduction 0.107694", () => {
  const row = bendRow(table, "steel", 0.0598);
  assert.equal(row.k, 0.4);
  near(bendAllowance(row, 90), (Math.PI / 2) * (0.0598 + 0.4 * 0.0598));
  near(bendAllowance(row, 90), 0.131506, 1e-5);
  near(outsideSetback(row, 90), 0.1196);
  near(bendDeduction(row, 90), 0.107694, 1e-5);
  near(bendDeduction(row, 45), 2 * 0.1196 * Math.tan(Math.PI / 8) - (Math.PI / 4) * 0.08372, 1e-6);
});

test("a calibrated row gives the same K back from a made test bend, and says where it came from", () => {
  const row = bendRow(table, "steel", 0.0598);
  const flat = 2 + 2 - bendDeduction({ ...row, k: 0.36 }, 90);
  const cal = calibrateFromTestBend(row, { flat, legA: 2, legB: 2 }, "2026-12-20");
  near(cal.k, 0.36);
  assert.equal(cal.source, "test bend, 2026-12-20");
  const wider = calibrateFromTestBend(row, { flat, legA: 2, legB: 2, insideR: 0.08 }, "2026-12-20");
  assert.equal(wider.inside_r, 0.08);
});

test("Part of E50: a bad or missing row in the bend table is refused naming the row: refusals name the row: no row, bad K, twice, unknown key, em dash, bad angle, impossible test bend (not tried: the table missing, empty or arriving 10 s late, the screen naming the file and row, the part building again with no restart)", () => {
  refused(() => bendRow(table, "steel", 0.5), /no row for steel 0.5/);
  const t = () => structuredClone(bends) as any;
  let x = t(); x.rows[0].k = 0.7; refused(() => loadBendTable(x), /Bend row 1 \(steel 0.0598\).*outside 0 to 0.5/);
  x = t(); x.rows.push({ ...x.rows[0] }); refused(() => loadBendTable(x), /steel 0.0598 twice/);
  x = t(); x.rows[0].price = 1; refused(() => loadBendTable(x), /"price"/);
  x = t(); x.source = "a" + String.fromCharCode(0x2014) + "b"; refused(() => loadBendTable(x), /long dash/);
  x = t(); delete x.date; refused(() => loadBendTable(x), /needs a "date"/);
  refused(() => bendAllowance(table.rows[0]!, 0), /above 0 and under 180/);
  refused(() => calibrateFromTestBend(table.rows[0]!, { flat: 3.99, legA: 2, legB: 2 }, "2026-12-20"), /outside 0 to 0.5/);
});

test("a forming shop's chart loads by K or by 90 degree bend deduction, and one that gives both or neither is refused", async () => {
  const { bendTableFromChart, bendDeduction, bendRow } = await import("../src/index.ts");
  const meta = { name: "Forming shop chart", date: "2026-12-15", source: "outside forming shop" };
  const t = bendTableFromChart(meta, [{ material: "steel", t: 0.0598, inside_r: 0.0598, k: 0.4 }, { material: "steel", t: 0.0747, inside_r: 0.0747, deduction90: 0.14 }]);
  assert.equal(t.rows[0]!.k, 0.4);
  assert.ok(Math.abs(bendDeduction(bendRow(t, "steel", 0.0747), 90) - 0.14) < 1e-9); // the chart's deduction comes back out
  assert.throws(() => bendTableFromChart(meta, [{ material: "steel", t: 0.06, inside_r: 0.06, k: 0.4, deduction90: 0.1 }]), /not both and not neither/);
  assert.throws(() => bendTableFromChart(meta, [{ material: "steel", t: 0.06, inside_r: 0.06 }]), /not both and not neither/);
});
