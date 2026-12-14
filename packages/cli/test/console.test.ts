// The console in the ivaldi command (and so the connector): Dave turned the
// console template on 8 Dec 2026. Its settings are listed from core, lists go
// in as JSON text and yes/no as yes or no (the connector passes every value as
// a number or a text), and a bad value is refused in plain words with exit code
// 2. Drawers go in a bay (chunk 5c); shelves are built with their ledgers "to
// come" (Dave, 8 Dec), so nothing is listed as not built yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { caseGoods, consoleCase } from "@gerarden-cad/core";
import { describeTemplate } from "../src/templates.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params as Record<string, unknown>;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-console-"));

interface Run { code: number | null; out: string; err: string }
function ivaldi(args: string[], data: string): Run {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, encoding: "utf8", maxBuffer: 64 * 2 ** 20,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
type Body = any;
function json(args: string[], data: string): Run & { body: Body } {
  const r = ivaldi([...args, "--json"], data);
  let body: Body;
  try { body = JSON.parse(r.out); } catch { assert.fail(`not JSON (exit ${r.code}): ${r.out}\n${r.err}`); }
  return { ...r, body };
}
const refused = (r: Run, words: RegExp, what: string) => {
  assert.equal(r.code, 2, `${what}: exit ${r.code}\n${r.out}\n${r.err}`);
  assert.match(r.out + r.err, words, what);
  assert.ok(!/\n\s+at |Error:|TypeError/.test(r.out + r.err), `${what}: a stack trace or error name leaked:\n${r.out}${r.err}`);
};
/** Client D's params as the connector sends them: numbers stay numbers, lists as JSON text, true and false as yes and no. */
const asPairs = (p: Record<string, unknown>) => Object.entries(p).flatMap(([k, v]) =>
  ["--param", `${k}=${typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "object" ? JSON.stringify(v) : String(v)}`]);
const NEW = ["--customer", "Client D", "--job", "Mae Media Console", "--item", "Console", "--version", "v3 r7", "--by", "Claude", "--why", "console test"];

test("ivaldi templates describes the console from core: its settings, kinds, defaults and choices, and what is not built yet", () => {
  const t = describeTemplate(consoleCase.ID);
  assert.equal(t.id, "case.console@1");
  assert.deepEqual(t.sizes, {}, "a console has no bed sizes");
  // Every setting the case builder reads, less the ones not built yet; nothing else.
  assert.deepEqual(t.params.map((p) => p.name).sort(), (caseGoods.CASE_PARAMS as readonly string[]).filter((k) => !(k in caseGoods.NOT_YET)).sort());
  assert.deepEqual(t.notYet, caseGoods.NOT_YET);
  // Each setting by name; a missing one fails here by name instead of as "cannot read properties of undefined".
  const by = (k: string) => { const p = t.params.find((x) => x.name === k); assert.ok(p, `${k} is listed`); return p; };
  for (const p of t.params) assert.ok(p.about.trim().length > 5 && ["inches", "count", "choice", "list", "settings", "yes/no", "yes/no/list", "text"].includes(p.kind), `${p.name} has a kind and words`);
  assert.deepEqual(t.params.filter((p) => p.required).map((p) => p.name).sort(), ["D", "H", "W", "back", "bays"]);
  for (const [k, v] of Object.entries(caseGoods.DEFAULTS)) assert.equal(by(k).default, v, `${k} default is core's`);
  assert.deepEqual(by("finish").allowed, caseGoods.FINISHES);
  assert.deepEqual(by("panel_wood").allowed, caseGoods.PANEL_WOODS);
  assert.deepEqual(by("top_wood").allowed, caseGoods.TOP_WOODS);
  // A framed back where the back is seen (Client B kitchen 8); casters by R56 (Client B kitchen 9).
  assert.deepEqual(by("back").allowed, ["closed", "open", "framed"]);
  assert.deepEqual(by("casters").allowed, ["weibida"]);
  // R43 and bars.md: wood boards, #9 mesh, or a 16 ga HRPO sheet on two straps.
  assert.deepEqual(by("side_panels").allowed, caseGoods.SIDE_FILLS);
  assert.deepEqual([...caseGoods.SIDE_FILLS], ["wood", "mesh", "hrpo"]);
  assert.match(by("side_panels").about, /HRPO/);
  assert.equal(by("bays").kind, "list");
  // Yes (every stile), no, or the stiles that take one (Dave, 10 Dec 2026, Client A 4).
  assert.equal(by("dividers").kind, "yes/no/list");
  assert.match(by("dividers").about, /\[3, 4\]/);
  assert.match(by("dividers").about, /numbered as the parts name them/);
  // Lights per R63, asked per job (Client A 11, Dave 2026-12-11): settings in JSON, the driver's and switch's places with no default.
  assert.equal(by("lights").kind, "settings");
  assert.equal("default" in by("lights"), false);
  assert.match(by("lights").about, /ask per job, R63/);
  assert.match(by("lights").about, /"driver" and "switch".*\(no default\)/);
  assert.match(by("lights").about, /on an angle "leg": the way that leg's outer face looks/);

  const dir = temp();
  const words = ivaldi(["templates", "case.console"], dir);
  assert.equal(words.code, 0, words.err);
  assert.ok(!/Sizes:/.test(words.out), "no sizes line for a template with no sizes");
  assert.match(words.out, /bays\s+list\s+required/);
  assert.ok(!/Not built yet/.test(words.out), "drawers (5c) and shelves are built");
  assert.equal(by("shelves").kind, "list");
  assert.match(by("bays").about, /"drawers": \{ "faces"/, "the bays words say how to give drawers");
  // Client A 8 (Dave, 2026-12-10 and 2026-12-11): the pair with no centre member, a flange on the left door.
  assert.match(by("bays").about, /"pair": "flange" makes two doors meeting 1\/8 apart with no centre member, a 1\/8 x 1 flange on the left door's back lapping the right door \(so the right door opens first\) and one magnet tab under the rail for both/);
});

test("ivaldi new case.console@1 builds Client D's console from the params the connector would send, and set changes it", { timeout: 360000 }, () => {
  const dir = temp();
  const made = json(["new", "case.console@1", ...asPairs(CLIENT_D), ...NEW], dir);
  // Every check passes, R68 (door and drawer travel) included since chunk 5e.
  assert.equal(made.code, 0, made.out + made.err);
  assert.deepEqual(made.body.check.failed.map((c: Body) => `${c.rule} ${c.state}`), []);
  assert.deepEqual(made.body.design.params, CLIENT_D, "the design file holds Client D's params as the case builder reads them");
  assert.equal(made.body.parts, caseGoods.build(CLIENT_D).parts.length);
  assert.ok(fs.existsSync(made.body.file));

  const set = json(["set", made.body.file, "side_panels=mesh", `bays=${JSON.stringify((CLIENT_D.bays as Body[]).map((b) => ({ ...b, cord_hole: false })))}`, "--by", "Dave", "--why", "console test"], dir);
  assert.equal(set.code, 0, set.out + set.err);
  assert.deepEqual(set.body.changes.map((c: Body) => c.param), ["side_panels", "bays"]);
  assert.equal(set.body.version, "v3 r8");
  assert.equal(set.body.design.params.side_panels, "mesh");
});

test("the console refuses in plain words: drawers outside a bay or not as face heights, shelves that are not heights, a list that is not JSON, a yes/no that is neither", () => {
  const dir = temp();
  const clientD = asPairs(CLIENT_D);
  const drawerBays = JSON.stringify([(CLIENT_D.bays as Body[])[0], { w: (CLIENT_D.bays as Body[])[1]!.w, drawers: [7, 7] }, (CLIENT_D.bays as Body[])[2]]);
  for (const [extra, words, what] of [
    [["--param", "drawers=2"], /The console has no setting called "drawers"/, "drawers"],
    [["--param", "shelves=1"], /"shelves" must be a list written as JSON/, "shelves not a list"],
    [["--param", `bays=${drawerBays}`], /"drawers" gives the face heights/, "a bay with drawers as a bare list"],
    [["--param", "bays=12.5, 18, 12.5"], /"bays" must be a list written as JSON/, "bays not JSON"],
    [["--param", "dividers=maybe"], /"dividers" is yes or no, or a list written as JSON, like \[3, 4\], not "maybe"\./, "dividers"],
    // A list reaches the case builder, which names the stiles it takes as the parts do (Client D has 3 bays, so stiles 2 and 3).
    [["--param", "dividers=[1]"], /"dividers" lists the stiles that take a divider, named as on the parts: stiles 2 and 3 stand between bays /, "dividers not a stile"],
  ] as [string[], RegExp, string][]) {
    // Later pairs win over Client D's: give each bad one in place of his.
    const name = extra[1]!.split("=")[0]!;
    const base = clientD.filter((x, i) => !(x.startsWith(`${name}=`) || (x === "--param" && clientD[i + 1]!.startsWith(`${name}=`))));
    refused(ivaldi(["new", "case.console@1", ...base, ...extra, ...NEW], dir), words, what);
  }
});

test("ivaldi cutlist on a drawer console lists the slide plate lengths and the drawer boxes in their own sections (R64)", { timeout: 360000 }, () => {
  const dir = temp();
  const clientE = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
  const made = json(["new", "case.console@1", ...asPairs(clientE), ...NEW.map((x) => (x === "Client D" ? "House" : x))], dir);
  assert.equal(made.code, 0, made.out + made.err);
  const file = made.body.file as string;
  const words = ivaldi(["cutlist", file], dir);
  assert.equal(words.code, 0, words.err);
  assert.match(words.out, /\nSlide plates \(one to a Blum mount blank\)\n\s+QTY\s+MEMBER\s+LENGTH\s+WHERE\n\s+6\s+1\/8 x 1-5\/8 slide plate\s+12-1\/2\s+Slide plate, cut from the 12in Blum mount blank \(R16\)\n/);
  assert.match(words.out, /\nDrawer boxes \(Brandon orders W x D x H\)\n\s+BOX\s+WHERE\n\s+\(x1\) 34\.34w x 12d x 5h\s+Drawer box, maple dovetail/);
  assert.ok(!/Hardware[\s\S]*Drawer box \d/.test(words.out), "the boxes are not hardware lines");
  const j = json(["cutlist", file], dir);
  assert.deepEqual(j.body.cutList.drawerBoxes.map((l: Body) => l.line), ["(x1) 34.34w x 12d x 5h", "(x1) 34.34w x 12d x 8h", "(x1) 34.34w x 12d x 11.5h"]);
  assert.equal(j.body.cutList.slidePlates[0].qty, 6);
});
