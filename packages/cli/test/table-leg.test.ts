// The leg table on the command line (table.leg@1, DECISIONS 2026-12-11): "ivaldi templates" describes it from its own module,
// "ivaldi new" and "ivaldi check" take it, and "ivaldi shop" makes its files and its shop drawing set, and says plainly
// there is no customer approval set yet (no customer notes; WORKLIST A9).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildDesign, SCHEMA, tableLeg, weight } from "@gerarden-cad/core";
import { describeTemplate } from "../src/templates.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-legtable-"));
interface Run { code: number | null; out: string; err: string }
function ivaldi(args: string[], data: string): Run {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, encoding: "utf8", maxBuffer: 64 * 2 ** 20 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const design = (params: Record<string, unknown>) => ({ schema: SCHEMA, customer: "Test", job: "Leg tables", item: "Table", version: "v1", qty: 1, template: tableLeg.ID, params, overrides: [] });

test("templates: the leg table's settings are its own, each default by kind is the template's, and every limit is shown", () => {
  const t = describeTemplate(tableLeg.ID);
  assert.equal(t.title, "Coffee, end or sofa table");
  assert.deepEqual(t.params.map((p) => p.name).sort(), [...Object.keys(tableLeg.defaults("coffee")), "color"].sort());
  for (const kind of tableLeg.KINDS) {
    const d = tableLeg.defaults(kind) as unknown as Record<string, unknown>;
    for (const p of t.params.filter((x) => x.name !== "color")) assert.deepEqual(p.defaultBySize ? p.defaultBySize[kind] : p.default, d[p.name], `${p.name} for ${kind}`);
    // Every default written out builds the same table as leaving them all out; low_z and stretcher_z only where the lower
    // level has a low frame or a stretcher (the template refuses them elsewhere, in plain words).
    const lower = d.lower as string;
    const own = Object.fromEntries(Object.entries(d).filter(([k]) => !(k === "low_z" && !["shelf", "steel"].includes(lower)) && !(k === "stretcher_z" && lower !== "stretcher")));
    const full = buildDesign(design(own)), bare = buildDesign(design({ kind }));
    assert.equal(full.parts.length, bare.parts.length);
    assert.equal(full.parts.reduce((n, x) => n + weight(x), 0), bare.parts.reduce((n, x) => n + weight(x), 0));
  }
  assert.deepEqual(t.params.find((p) => p.name === "L")!.defaultBySize, { coffee: 48, end: 24, sofa: 120 });
  assert.deepEqual(t.params.find((p) => p.name === "lower")!.allowed, ["none", "shelf", "stretcher", "steel"]);
  assert.deepEqual(t.params.find((p) => p.name === "legs")!.allowed, ["2x2", "1.5x1.5"]);
  for (const p of t.params.filter((x) => x.name in tableLeg.LIMITS)) assert.ok(p.about.includes(tableLeg.LIMITS[p.name]!), p.name);
});

test("ivaldi templates, new, check and cutlist take a sofa table with a 2 in top; a 1.5x1.5 sofa table is refused in plain words", { timeout: 120000 }, () => {
  const dir = temp();
  const list = ivaldi(["templates", "table.leg", "--json"], dir);
  assert.equal(list.code, 0, list.out + list.err);
  assert.equal(JSON.parse(list.out).templates[0].id, tableLeg.ID);
  const f = path.join(dir, "Sofa v1.json");
  const made = ivaldi(["new", "table.leg", "--param", "kind=sofa", "--param", "top_t=2", "--customer", "Test", "--job", "Leg tables", "--item", "Sofa", "--by", "Claude", "--why", "test", "--out", f], dir);
  assert.equal(made.code, 0, made.out + made.err);
  assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).params.top_t, 2);
  const check = ivaldi(["check", f], dir);
  assert.equal(check.code, 0, check.out + check.err);
  assert.doesNotMatch(check.out, /\bSKIP\b|\bFAIL\b/);
  const cut = ivaldi(["cutlist", f], dir);
  assert.equal(cut.code, 0, cut.out + cut.err);
  assert.match(cut.out, /Walnut Butcher Block/);
  const no = ivaldi(["new", "table.leg", "--param", "kind=sofa", "--param", "legs=1.5x1.5", "--customer", "Test", "--job", "Leg tables", "--item", "Sofa", "--by", "Claude", "--why", "test", "--out", path.join(dir, "No v1.json")], dir);
  assert.equal(no.code, 2, no.out + no.err);
  assert.match(no.out + no.err, /sofa table takes 2x2 legs/);
  assert.ok(!/\n\s+at |TypeError/.test(no.out + no.err));
});

test("ivaldi shop on a coffee table makes the laser pack, saw list, lists, STEP, GLB and the shop drawing set, and says it has no approval set yet", { timeout: 600000 }, () => {
  const dir = temp(), f = path.join(dir, "Coffee v1.json");
  fs.writeFileSync(f, JSON.stringify({ ...design({ kind: "coffee" }), item: "Coffee" }, null, 2));
  const r = ivaldi(["shop", f, "--drawn", "Claude", "--out", path.join(dir, "out"), "--why", "Leg table files", "--json"], dir);
  assert.equal(r.code, 0, r.out + r.err);
  const body = JSON.parse(r.out) as { files: string[]; notes: string[] };
  for (const x of [/Top gusset rotated slot 3\.72 x 1 - 11ga - QTY 10\.dxf$/, /Saw Cut List\.pdf$/, /Coffee v1\.step$/, /Coffee v1\.glb$/, /Buy list \(Brandon\)\.csv$/]) {
    assert.ok(body.files.some((y) => x.test(y)), `${x}: ${body.files.join(", ")}`);
  }
  assert.ok(body.files.some((y) => /Drawings[\\/].*Coffee v1 - Shop Drawing \(QTY 1\)\.pdf$/.test(y)), "the shop drawing set");
  assert.ok(!body.files.some((y) => /Customer Approval/.test(y)), "no approval set");
  assert.ok(body.notes.some((n) => /No approval set for Coffee: it has no customer notes yet/.test(n)), body.notes.join(" | "));
});
