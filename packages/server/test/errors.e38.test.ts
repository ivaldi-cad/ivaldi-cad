// Step 2.18, row E38: a damaged or hostile file opens or is refused in words. No command or screen opens a STEP or a DXF yet
// (steps 2.4, 2.4a), so only the design file is tried, by "ivaldi check" and the saved list. A damaged sketch inside a design
// crashes the command instead of being refused: that failing test is on its own branch.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-hostile-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../../cli/src/index.ts");
const { designs } = await import("../src/server.ts");
after(() => fs.rmSync(data, { recursive: true, force: true }));

const consoleParams = (JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/consoles/console.case.json"), "utf8")) as { params: object }).params;
const head = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Hostile", item, version: "v1", qty: 1 });
const plate = (name: string, x: number, w: number | string) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [x, 0, 0.1196], w, h: 4 });
const GOOD = [
  { ...head("Console"), template: "case.console@1", params: consoleParams, overrides: [] },
  { ...head("Drawn"), template: "blank@1", params: {}, overrides: [], sizes: [{ name: "T", value: 8 }], drawn: [plate("A", 0, 4), plate("B", 10, "T"), { kind: "member", name: "C", stock: "tube 2x2 11ga", from: [25, 1, 0.1196], to: [25, 1, 12] }] },
];

let seed = 1;
const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const swapped = (text: string, letters: number) => {
  const c = [...text];
  for (let k = 0; k < letters; k++) c[rnd(c.length)] = String.fromCharCode(33 + rnd(94));
  return c.join("");
};

/** [what it is, the file's text, whether it must be refused]. */
function cases(good: (typeof GOOD)[number]): [string, string, boolean][] {
  const text = JSON.stringify(good, null, 2), big = "9".repeat(400), billion = { length: 1e9 };
  const out: [string, string, boolean][] = [];
  for (let i = 0; i < 100; i++) out.push([`cut at ${i}%`, text.slice(0, Math.floor(text.length * i / 100)), true]);
  for (let i = 0; i < 100; i++) out.push([`one letter swapped, ${i}`, swapped(text, 1), false]);
  for (let i = 0; i < 10; i++) out.push([`100 letters swapped, ${i}`, swapped(text, 100), false]);
  out.push(["empty file", "", true]);
  for (const key of ["qty", "overrides", "sizes", "drawn"] as const) {
    out.push([`${key} says a billion entries`, JSON.stringify({ ...good, [key]: billion }), true]);
    out.push([`${key} is a 400-digit number`, JSON.stringify({ ...good, [key]: "BIG" }).replace('"BIG"', big), true]);
  }
  for (const key of Object.keys(good.params)) {
    out.push([`${key} says a billion entries`, JSON.stringify({ ...good, params: { ...good.params, [key]: billion } }), false]);
    out.push([`${key} is a 400-digit number`, JSON.stringify({ ...good, params: { ...good.params, [key]: "BIG" } }).replace('"BIG"', big), false]);
  }
  return out;
}

const filesUnder = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).sort();

test("Part of E38: a console or drawn-plate design file that is cut short, has letters swapped, a 400-digit number, a billion-entry list or nothing in it opens or is refused in words by check and the saved list (not STEP or DXF, the screen, or a damaged sketch)", async () => {
  const bad = path.join(data, "in", "bad.json"), ok = path.join(data, "in", "good.json");
  const listed = path.join(data, "designs", "Shop Stock", "Hostile", "bad.json");
  for (const f of [bad, listed]) fs.mkdirSync(path.dirname(f), { recursive: true });
  for (const good of GOOD) {
    fs.writeFileSync(ok, JSON.stringify(good));
    const was = await run(["check", ok]);
    assert.doesNotMatch(was.text, /^Something went wrong/);
    fs.writeFileSync(bad, ""); fs.writeFileSync(listed, "");
    const files = filesUnder(data);
    for (const [what, body, refused] of cases(good)) {
      fs.writeFileSync(bad, body); fs.writeFileSync(listed, body);
      const t = Date.now();
      const r = await run(["check", bad]);
      const row = designs().find((d) => d.saved?.endsWith("bad.json"));
      const said = `${good.item}, ${what}: ${r.text.slice(0, 200)}`;
      assert.ok(Date.now() - t < 10_000, `${said} took ${Date.now() - t} ms`);
      assert.doesNotMatch(r.text, /^Something went wrong/, said);
      if (refused) assert.equal(r.exit, 2, said);
      assert.ok(row, `${said}: the saved list does not name the file`);
      assert.ok(process.memoryUsage.rss() < 1e9, `${said} used ${process.memoryUsage.rss()} bytes`);
    }
    assert.deepEqual(filesUnder(data), files, "something was written beside the files put there");
    assert.deepEqual(await run(["check", ok]), was, "the good file checks the same after the bad ones");
  }
});
