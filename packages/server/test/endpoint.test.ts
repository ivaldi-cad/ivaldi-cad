// Step 2.12: any program of ours on this computer sends a design, or instructions, and gets what the commands say of it. Each
// answer here is held against the command itself, asked the same thing. The shop files are in endpoint-shop.browser.test.ts, and who is
// kept out, what is too much and who waits in endpoint-door.test.ts.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { initKernel } from "@gerarden-cad/brep";
import { glbBounds, readGlbJson } from "@gerarden-cad/render";
import { block, stepBytes } from "../../brep/test/outside-files.ts";
import { fixedWork, middle } from "../../solver/test/fixed-work.ts";
import { design, left, ownTmp, PICKET, PLATFORM, serve, SOLID } from "./endpoint-ask.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-endpoint-test-")));
process.env.IVALDI_DATA = path.join(root, "data");
process.env.IVALDI_BACKUP = "off";
ownTmp(root);
// The person's own folder, where the job record keeps who writes. Here an empty one, so what a question leaves in it shows.
const home = path.join(root, "home"), REAL = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
fs.mkdirSync(home);
const { run } = await import("@gerarden-cad/cli");
const { designs } = await import("../src/server.ts");
const { fingerprint, keep } = await import("../src/kept.ts");
let s: Awaited<ReturnType<typeof serve>>;
before(async () => { s = await serve(); });
after(() => { s.server.close(); fs.rmSync(root, { recursive: true, force: true }); });

const plain = (o: unknown) => JSON.parse(JSON.stringify(o)) as any;
let n = 0;
/** The same design as a file for the commands, in a folder of its own. */
const written = (d: object) => { const dir = path.join(root, "data", `case ${++n}`); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, "design.json"); fs.writeFileSync(f, JSON.stringify(d)); return f; };
/** Every file under a folder with what is in it. */
const everything = (dir: string) => Object.fromEntries((fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f, fingerprint(fs.readFileSync(path.join(dir, f)))]));

await initKernel();
const caster = await stepBytes([{ shape: block(0, 0, 0, 2, 3, 4) }]);
const bought = (sha256: string) => ({ kind: "bought", name: "Caster", file: { name: "caster.step", sha256 }, at: [20, 0, 0], weight: 2 });
const WHO = ["--by", "Test", "--why", "Asked both ways"];

test("a whole design: the checks, the weight and the cut list are what ivaldi check and ivaldi cutlist say, for every template, a drawn part with solids, a bought part, one that fails and one that is not finished", { timeout: 120000 }, async () => {
  keep(caster, "step");
  const cases: Record<string, object> = {
    ...Object.fromEntries(designs().map((d) => [d.name, d.design as object])), "picket bed": PICKET, "platform bed": PLATFORM, "solid part": SOLID,
    "bought part": design("Cart", { drawn: [bought(fingerprint(caster))] }),
    "bought part whose copy is gone": design("Cart 2", { drawn: [bought("a".repeat(64))] }),
    "fails a check": design("High", { drawn: [{ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 30], w: 18, h: 12 }] }),
    "not finished": { ...SOLID, drawn: SOLID.drawn.map((d: any) => (d.name === "Bolt" ? { ...d, off: true } : d)) },
  };
  assert.ok(Object.keys(cases).length > 20);
  for (const [what, d] of Object.entries(cases)) {
    const file = written(d), r = await s.ask("design", { design: d });
    assert.equal(r.status, 200, `${what}: ${r.json.refusal}`);
    const [check, cutlist] = [await run(["check", file]), await run(["cutlist", file])];
    // The one place where the words differ: no folder of this computer is named in an answer.
    const files = path.join(root, "data", "files"), said = (x: unknown) => JSON.parse(JSON.stringify(x), (_, v) => (typeof v === "string" ? v.replaceAll(files, "the files folder of the library") : v));
    assert.deepEqual(r.json.check, said(check.json), what);
    assert.deepEqual(r.json.cutlist, said(cutlist.json), what);
    assert.ok(!r.text.includes(root), `${what}: no path of this computer`);
    if (r.json.model === null) { assert.match(what, /not finished/); assert.match(r.json.no_model, /Bolt/); continue; }
    const { overall } = (await run(["parts", file])).json as { overall: { x: number; y: number; z: number } | null };
    if (what === "bought part whose copy is gone") { assert.match(JSON.stringify(r.json.check), /kept copy of .*caster\.step/); assert.match(JSON.stringify(r.json.check), /into the files folder of the library from the computer/); continue; }
    const g = glbBounds(Buffer.from(r.json.model, "base64"));
    [overall!.x, overall!.y, overall!.z].forEach((v, k) => assert.ok(Math.abs(g.max[k]! - g.min[k]! - v) < 1e-3, `${what}: the model is ${g.max[k]! - g.min[k]!} on axis ${k}, the parts ${v}`));
  }
  const solid = (await s.ask("design", { design: SOLID })).json;
  // By hand: 24 cu in, less the four rounded corners (1/2 in) and the hole, at 0.2836 lb a cubic inch, and a 4 x 4 plate in 11 ga.
  const steel = 24 - (4 - Math.PI) * 0.25 - Math.PI / 16;
  assert.ok(Math.abs(solid.check.weightLb - (steel + 16 * 0.1196) * 0.2836) < 1e-3, `${solid.check.weightLb} lb`);
  assert.deepEqual((readGlbJson(Buffer.from(solid.model, "base64")) as any).nodes.map((x: any) => x.name), ["Drawn / Plate 4 x 4", "Modelled / Block", "Foot v1"]);
  assert.deepEqual(left(), [], "no folder is left behind");
});

test("nothing of a question stays under the person's own folder, where the job record keeps who writes", async () => {
  for (const k of ["HOME", "USERPROFILE"]) process.env[k] = home;
  const own = await serve();
  try {
    assert.equal((await own.ask("commands", { design: PICKET, commands: [["set", "foot_h=26", ...WHO]] })).status, 200);
    // The tool writes its record before it looks at the checks, so one that fails needs no browser.
    const high = design("High", { drawn: [{ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 30], w: 18, h: 12 }] });
    assert.equal((await own.ask("shop-files", { design: high, drawn: "Test" })).status, 422);
    assert.deepEqual(fs.readdirSync(home, { recursive: true }), []);
  } finally { own.server.close(); for (const [k, v] of Object.entries(REAL)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

/** The commands one after another, on files: each on the file the one before it wrote, as the endpoint runs them. */
async function byCommand(list: string[][], d?: object) {
  const was = process.env.IVALDI_DATA!, data = process.env.IVALDI_DATA = path.join(was, `job ${++n}`); // a job record of its own, as the endpoint's
  let file = d && path.join(data, "design.json");
  fs.mkdirSync(data);
  if (file) fs.writeFileSync(file, JSON.stringify(d));
  try {
    const said = [];
    for (const [command, ...rest] of list as [string, ...string[]][]) {
      const r = await run([command, ...(file ? [file] : []), ...rest]);
      said.push(plain(r.json));
      if (r.json.ok === false) return { said, refusal: r.json.refusal as string, file: file! };
      file = (r.json.file as string | undefined) ?? file;
    }
    return { said, design: plain(JSON.parse(fs.readFileSync(file!, "utf8"))), check: plain((await run(["check", file!])).json), cutlist: plain((await run(["cutlist", file!])).json), file: file! };
  } finally { process.env.IVALDI_DATA = was; }
}
const FROM_NOTHING = [
  ["new", "blank@1", "--customer", "Test", "--job", "Stand", "--item", "Stand", ...WHO],
  ["size", "add", "Width", "value=18", ...WHO],
  ["plate", "add", "Base", "stock=sheet 11ga", "plane=top", "at=0,0,0.1196", "w=Width", "h=12", "--hole", "2,2,3/8", ...WHO],
  ["member", "add", "Post", "stock=tube 1x1 16ga", "from=9,6,0.1196", "to=9,6,30", ...WHO],
  ["sketch", "add", "Outline", "plane=top", "at=20,0,0", "--rect", "0,0,6,4", ...WHO],
  ["extrude", "add", "Block", "sketch=Outline", "distance=1", ...WHO],
  ["fillet", "add", "Rounded", "into=Block", "edges=Z", "r=1/2", ...WHO],
  ["step", "list"],
];
const CHANGES: [string, object | undefined, string[][]][] = [
  ["a bed set and one part moved", PICKET, [["set", "foot_h=26", "--by", "Test", "--why", "Taller"], ["override", "add", "slat.2", "--move", "0,1,0", ...WHO], ["override", "list"]]],
  ["a part from nothing, with a solid", undefined, FROM_NOTHING],
  ["a check that fails is an answer", undefined, [FROM_NOTHING[0]!, ["plate", "add", "Top", "stock=sheet 11ga", "plane=top", "at=0,0,30", "w=18", "h=12", ...WHO]]],
];

test("instructions: the design, each answer, the checks and the cut list are what the same commands give", { timeout: 60000 }, async () => {
  for (const [what, d, list] of CHANGES) {
    const r = await s.ask("commands", { ...(d ? { design: d } : {}), commands: list }), c = await byCommand(list, d);
    assert.equal(r.status, 200, `${what}: ${r.json.refusal}`);
    assert.deepEqual(r.json.design, c.design, what);
    assert.deepEqual(r.json.check, c.check, what);
    assert.deepEqual(r.json.cutlist, c.cutlist, what);
    // All a command says but where it wrote the file, its backup and the design, which is given once.
    assert.deepEqual(r.json.answers, c.said.map((x) => { if (!x.file) return x; const { file: _f, backup: _b, design: _d, ...rest } = x; return rest; }), what);
    // Sent back as a design it is the same piece.
    assert.deepEqual((await s.ask("design", { design: r.json.design })).json.check, c.check, what);
  }
});

test("a wrong instruction is refused in the command's own words, says which one it was, and nothing is half done", async () => {
  const before = everything(path.join(root, "data"));
  const good = ["set", "foot_h=26", ...WHO];
  const cases: [string[], string[]?][] = [
    [["set", "foot_h=tall", ...WHO]], [["set", "foot=26", ...WHO]], [["set", "foot_h=26"]], [["set", "foot_h=12.12345", ...WHO]], [["set", "foot_h=2", ...WHO]], [["set", "foot_h"]],
    [["plat", "add", "Top"]], [["plate", "add"]], [["plate", "ad", "Top", ...WHO]], [["plate", "add", "Top", "stock=sheet 99ga", "plane=top", "at=0,0,0", "w=1", "h=1", ...WHO]],
    [["extrude", "add", "Block", "sketch=None", "distance=1", ...WHO]], [["override", "add", "nothing.9", "--move", "0,1,0", ...WHO]], [["set", "foot_h=26", "--by"]], [["set", "foot_h=26", "--colour", "red"]],
    [["bought", "change", "Caster", "weight=2", ...WHO]],
  ];
  for (const [words] of cases) {
    const r = await s.ask("commands", { design: PICKET, commands: [good, words] }), c = await byCommand([good, words], PICKET);
    assert.equal(r.status, 422, `${words.join(" ")}: ${r.text.slice(0, 200)}`);
    assert.ok(c.refusal, words.join(" "));
    assert.deepEqual(r.json, { ok: false, refusal: c.refusal.replaceAll(c.file, path.basename(c.file)), command: 2 }, "the words, which one, and no design");
  }
  assert.match((await s.ask("commands", { design: PICKET, commands: [[]] })).json.refusal, /^"" is not an ivaldi command/);
  const own = everything(path.join(root, "data"));
  for (const k of Object.keys(own)) if (!(k in before)) assert.match(k, /^(case|job) \d+/, "only what this test itself wrote is new");
  assert.deepEqual(left(), []);
});

test("a command that reads or writes the library, the job record or prices, or starts a program, is refused by name, however it is written", async () => {
  for (const command of ["open", "record", "history", "precedents", "price", "shop", "render", "compare", "check", "help", "constructor", "toString"]) for (const words of [[command, "x"], ["--json", command, "x"], [command, "--json"]]) {
    const r = await s.ask("commands", { design: PICKET, commands: [words] });
    assert.equal(r.status, 422, command);
    assert.ok(r.json.refusal.startsWith(`"${command}" is not taken here. These are: new, set,`), r.json.refusal);
  }
  for (const [d, words, why] of [[PICKET, ["new", "blank@1"], /starts a design/], [undefined, ["set", "foot_h=26"], /starts a design/], [PICKET, ["set", "foot_h=26", "--out", "/tmp/x.json", ...WHO], /^--out is not taken here/]] as const) {
    const r = await s.ask("commands", { ...(d ? { design: d } : {}), commands: [words] });
    assert.equal(r.status, 422);
    assert.match(r.json.refusal, why);
  }
});

test("a design the commands refuse is refused in the same words, for every question", async () => {
  for (const d of [{ ...PICKET, template: "bed.bunk@1" }, { ...PICKET, qty: 0 }, {}, { ...PICKET, params: { size: "king", finish: "black-matte", slats: 9999 } }, { ...PICKET, schema: "gerarden-cad/design@9" }, design("Loose", { drawn: [{ kind: "extrude", name: "Block", sketch: "None", distance: 1 }] })]) {
    const { json } = await run(["check", written(d)]), { refusal } = await byCommand([["set", "foot_h=26", ...WHO]], d);
    for (const [what, more] of [["design", {}], ["commands", { commands: [["set", "foot_h=26", ...WHO]] }], ["shop-files", { drawn: "Test" }]] as const) {
      const r = await s.ask(what, { design: d, ...more });
      assert.equal(r.status, 422, JSON.stringify(json));
      assert.equal(r.json.refusal, what === "commands" ? refusal : json.refusal, what);
      assert.ok(!("model" in r.json || "files" in r.json));
    }
  }
});

// 0.25 s, said in fixed works (packages/solver/test/fixed-work.ts), which took 16 ms where the limit was set: a slow machine slows both.
// A thread keeps what it worked out of a design (which parts meet, an outline's triangles), so only the first answer says how long a
// design takes. Each round is a new server, warmed on two beds that are not in the list, and asks every design in it once.
const WORKS = 250 / 16;
test(`a template never asked before answers in under 0.25 s on a warm thread: ${WORKS} times a fixed piece of work timed beside it`, { timeout: 180000 }, async (t) => {
  const took = new Map<string, { ms: number[]; works: number[] }>();
  const work = () => { const t0 = performance.now(); fixedWork(); return performance.now() - t0; };
  const lines = () => [...took].map(([name, x]) => ({ works: middle(x.works), line: `${name}: ${middle(x.ms).toFixed(0)} ms, ${middle(x.works).toFixed(1)} fixed works` }));
  const slow = () => lines().filter((x) => x.works >= WORKS).map((x) => x.line);
  // The middle of three rounds counts, or of five when three leave one over, so a slow moment does not fail the run. The fixed work is
  // the middle one of the whole round, not of the moment before each answer: that swings by half on GitHub's machines.
  for (let round = 0; round < 3 || (round < 5 && slow().length); round++) {
    const own = await serve(), works: number[] = [], now: [string, number][] = [];
    try {
      for (const d of [PICKET, PLATFORM, SOLID, PICKET]) assert.equal((await own.ask("design", { design: d })).status, 200);
      for (const d of designs()) {
        works.push(work(), work(), work());
        const t0 = performance.now(), r = await own.ask("design", { design: d.design }), ms = performance.now() - t0;
        assert.equal(r.status, 200);
        now.push([d.name, ms]);
      }
    } finally { own.server.close(); }
    for (const [name, ms] of now) {
      const x = took.get(name) ?? { ms: [], works: [] };
      x.ms.push(ms); x.works.push(ms / middle(works)); took.set(name, x);
    }
  }
  for (const { line } of lines()) t.diagnostic(line);
  assert.deepEqual(slow(), []);
});
