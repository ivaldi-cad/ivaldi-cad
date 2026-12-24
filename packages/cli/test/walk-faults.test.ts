// The command-line faults the connector walk found on 8 Dec (docs/phase6/end-to-end.md,
// "Faults outside the connector", B to J), each pinned here before its fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SCHEMA } from "@gerarden-cad/core";
import { COMMANDS } from "../src/guide.ts";
import { agentMissing } from "../src/precedents.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params as Record<string, any>;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-walk-"));

interface Run { code: number | null; out: string; err: string }
function ivaldi(args: string[], data: string): Run {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, encoding: "utf8", maxBuffer: 64 * 2 ** 20,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const refused = (r: Run, words: RegExp, what: string) => {
  assert.equal(r.code, 2, `${what}: exit ${r.code}\n${r.out}\n${r.err}`);
  assert.match(r.out + r.err, words, what);
  assert.ok(!/\n\s+at |Error:|TypeError/.test(r.out + r.err), `${what}: a stack trace or error name leaked:\n${r.out}${r.err}`);
};
/** Client D's console written as a design file, as `ivaldi new` would have. */
function clientD(dir: string): string {
  const f = path.join(dir, "Console v1.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Media console", item: "Console", version: "v1", qty: 1, template: "case.console@1", params: CLIENT_D, overrides: [] }, null, 2));
  return f;
}

test("B: set with a list says which entries changed, as compare names them, never [object Object]", { timeout: 360000 }, () => {
  const dir = temp(), f = clientD(dir);
  const bays = CLIENT_D.bays.map((b: any, i: number) => (i === 0 ? { ...b, door: { ...b.door, boxes: [{ fill: "wood", h: 5 }, { fill: "mesh", h: 4.25 }] } } : b));
  const r = ivaldi(["set", f, `bays=${JSON.stringify(bays)}`, "--by", "Dave", "--why", "walk fault B"], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.ok(!r.out.includes("[object Object]"), r.out);
  assert.match(r.out, /from v1: bays\[0\]\.door\.boxes\[0\]\.h 4-3\/4 -> 5, bays\[0\]\.door\.boxes\[1\]\.h 4-1\/2 -> 4-1\/4\n/);
});

test("C: precedents --near a console looks for consoles, not every case", (t) => {
  const noAgent = agentMissing();
  if (noAgent) return t.skip(noAgent);
  const dir = temp(), f = clientD(dir);
  const r = ivaldi(["precedents", "--near", f, "--json"], dir);
  const body = JSON.parse(r.out);
  assert.deepEqual(body.query.type, ["console"]);
  assert.ok(body.found >= 10, `${body.found} found`);
  // A bed design still looks for beds.
  const bed = JSON.parse(ivaldi(["precedents", "--near", path.join(ROOT, "fixtures/beds/king.design.json"), "--json"], dir).out);
  assert.deepEqual(bed.query.type, ["bed"]);
});

test("D: templates never print \"default undefined\": a setting with no default says so", () => {
  const dir = temp();
  const r = ivaldi(["templates", "case.console"], dir);
  assert.equal(r.code, 0, r.err);
  assert.ok(!/undefined/.test(r.out), r.out);
  for (const k of ["top_wood", "top_stain", "gusset_x", "gusset_y", "dividers"]) assert.match(r.out, new RegExp(`\\n  ${k}\\s+\\S+\\s+no default\\b`), k);
});

test("F and G: an override on a bought part says what to do instead; on an unknown part it points to ivaldi parts", { timeout: 360000 }, () => {
  const dir = temp(), f = clientD(dir);
  const why = ["--by", "Brandon", "--why", "walk faults F and G"];
  refused(ivaldi(["override", f, "add", "door.L.handle", "--move", "1/2,0,0", ...why], dir),
    /door\.L\.handle \(Stainless Handle\) is a bought item[^\n]*no position of its own[\s\S]*change the design's settings \(ivaldi templates case\.console@1\)[\s\S]*ask Dave/, "a bought part");
  refused(ivaldi(["override", f, "add", "no.such.part", "--move", "1/2,0,0", ...why], dir),
    /The override names "no\.such\.part", but no part has that name\. See ivaldi parts .*Console v1\.json.* for every part's role \(for example [a-z]/, "an unknown part");
  // A near miss names the parts it may have meant.
  refused(ivaldi(["override", f, "add", "door.L.tube", "--move", "1/2,0,0", ...why], dir), /Did you mean door\.L\.tube\.bottom, door\.L\.tube\.top, door\.L\.tube\.left, door\.L\.tube\.right\?/, "a role cut short");
});

test("I: shop refuses design.json:tag at the command, saying to give a qty", () => {
  const dir = temp(), f = clientD(dir);
  refused(ivaldi(["shop", `${f}:Console`, "--drawn", "Claude"], dir), /a tag goes after the qty, as design\.json:qty:tag[\s\S]*Console v1\.json:1:Console/, "tag without qty");
});

test("J: check text leaves out \"expected\" when a check expects nothing", { timeout: 360000 }, () => {
  const dir = temp(), f = clientD(dir);
  const r = ivaldi(["check", f], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.ok(!/expected\s*(;|$)/m.test(r.out), r.out.split("\n").filter((l) => /expected\s*(;|$)/.test(l)).join("\n"));
  assert.match(r.out, /\n  N\/A /);
});

test("H: the guide does not promise drawing or approval sets the shop tool cannot make yet", () => {
  assert.match(COMMANDS.shop!.summary, /shop drawing set and customer approval set \(picket and platform beds, consoles, bars, tables and designs drawn from scratch so far\)/);
});

test("H: ivaldi shop on a console makes its shop drawing set and its customer approval set (chunk 5f)", { timeout: 600000 }, () => {
  const dir = temp(), f = clientD(dir);
  const r = ivaldi(["shop", f, "--drawn", "Claude", "--out", path.join(dir, "out"), "--why", "Console sets", "--json"], dir);
  assert.equal(r.code, 0, r.out + r.err);
  const body = JSON.parse(r.out) as { files: string[]; notes: string[] };
  for (const x of ["Test - Console v1 - Shop Drawing (QTY 1).pdf", "Test - Console v1 - Customer Approval.pdf"]) {
    assert.ok(body.files.some((y) => y.endsWith(x)), `wrote ${x}: ${body.files.join(", ")}`);
  }
  assert.ok(!body.notes.some((n) => /No drawing set/.test(n)), "no 'no drawing set' note for a console");
});
