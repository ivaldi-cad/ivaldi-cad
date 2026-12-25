// Step 2.46g, row E40: every size box of the plate and member commands, tried with what cannot be a size. The solid commands
// have the same test in errors.solid-commands.test.ts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA } from "@gerarden-cad/core";
import { run } from "../src/index.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-plate-errors-"));
process.env.IVALDI_DATA = dir;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const WHO = ["--by", "Test", "--why", "Error rows"];
const files = () => (fs.readdirSync(dir, { recursive: true }) as string[]).sort();
let empty = "";
before(async () => { empty = (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Errors", "--item", "Empty", ...WHO])).json.file as string; });

const STEEL = ["plate", "stock=plate 1/4"], WOOD = ["plate", "stock=walnut 3/4", "grain=lengthwise"], MESH = ["plate", "stock=mesh #9 1/8"];
const sized = (of: string[], v: string, w: boolean) => [...of, "at=0,0,0", w ? `w=${v}` : "w=12", w ? "h=8" : `h=${v}`];
const cut = (flag: string, of: string) => (v: string) => [...STEEL, "at=0,0,0", "w=12", "h=8", flag, of.replace("?", v)];
/** Each box, how a refusal may call it, the command around it, and the values that make sense there: a place may be 0 or less, square corners are 0. */
const BOXES: [string, RegExp, (v: string) => string[], string[]?][] = [
  ...([["steel", STEEL], ["wood", WOOD], ["mesh", MESH]] as const).flatMap(([what, of]): [string, RegExp, (v: string) => string[]][] => [
    [`${what} w=`, /\bw(=|:)|width|at \d+ x \d/, (v) => sized(of, v, true)], [`${what} h=`, /\bh(=|:)|height|at \d+ x \d/, (v) => sized(of, v, false)]]),
  ["r=", /\br(=|:)|corner radius/, (v) => [...sized(STEEL, "12", true), `r=${v}`], ["0"]],
  ["chamfer=", /chamfer/, (v) => [...sized(STEEL, "12", true), `chamfer=${v}`], ["0"]],
  ...["X", "Y", "Z"].map((axis, k): [string, RegExp, (v: string) => string[], string[]] => [`at= ${axis}`, new RegExp(`\\bat(=|:)|corner is at ${axis}`), (v) => [...WOOD, `at=${[1, 1, 1].with(k, NaN).join(",").replace("NaN", v)}`, "w=12", "h=8"], ["0", "-1"]]),
  ...["?,3,1/2", "3,?,1/2", "3,3,?"].map((of): [string, RegExp, (v: string) => string[]] => [`--hole ${of}`, /hole 1/, cut("--hole", of)]),
  ...["?,4,2,1/2,1/4", "6,?,2,1/2,1/4", "6,4,?,1/2,1/4", "6,4,2,?,0"].map((of): [string, RegExp, (v: string) => string[]] => [`--slot ${of}`, /slot 1/, cut("--slot", of)]),
  ["--slot 6,4,2,1/2,?", /slot 1/, cut("--slot", "6,4,2,1/2,?"), ["0"]],
  ...["top,?,1,1/2", "top,6,?,1/2", "top,6,1,?"].map((of): [string, RegExp, (v: string) => string[]] => [`--notch ${of}`, /notche? 1/, cut("--notch", of)]),
  ["member from=", /from(=|:)|from end/, (v) => ["member", "stock=tube 1x1 16ga", `from=${v},0,0`, "to=10,0,0"], ["0", "-1"]],
  ["member to=", /\bto(=|:)|to end/, (v) => ["member", "stock=tube 1x1 16ga", "from=0,0,0", `to=10,0,${v}`], ["0", "-1"]],
];
for (const [named, box, line, fine = []] of BOXES) test(`E40: ${named} refuses 0, -1, blank, 0.0000001, 100000, 1/0 and abc in words that name the box, and writes nothing`, async () => {
  for (const v of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"]) {
    if (fine.includes(v)) continue;
    const [command, ...words] = line(v), was = files(), r = await run([command!, empty, "add", "Part", ...words, ...WHO]);
    assert.equal(r.exit, 2, `${words.join(" ")}\n${r.text}`);
    assert.match(r.text, box, words.join(" "));
    assert.doesNotMatch(r.text, /\[object|NaN|undefined|Infinity/);
    assert.deepEqual(files(), was, `${words.join(" ")} was refused, and still wrote`);
  }
});

test("E40: a named size that would take a wood panel past 1000 in is refused by command, and nothing is written", async () => {
  const made = await run(["size", empty, "add", "long", "value=48", ...WHO]);
  const panel = await run(["plate", made.json.file as string, "add", "Panel", ...sized(WOOD, "long", true).slice(1), ...WHO]);
  assert.equal(panel.json.ok, true, panel.text);
  const was = files(), r = await run(["size", panel.json.file as string, "change", "long", "value=1200", ...WHO]);
  assert.equal(r.exit, 2, r.text);
  assert.match(r.text, /"Panel": its width is 1200 in; it must be at most 1000 in/);
  assert.deepEqual(files(), was);
});

test("E40: a design saved with two panels 1200 in long is worked on by command as any other, and neither is made longer", async () => {
  const file = path.join(dir, "Old v1.json");
  const panel = (name: string) => ({ kind: "plate", name, stock: "walnut 3/4", grain: "lengthwise", plane: "top", at: [0, 0, 0], w: 1200, h: 20 });
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Errors", item: "Old", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [panel("Panel 1"), panel("Panel 2")] }));
  assert.doesNotMatch((await run(["step", file, "list"])).text, /1000 in|does not build/);
  const was = files();
  for (const [verb, name, ...words] of [["change", "Panel 1", "w=1300"], ["change", "Panel 1", "h=1300"], ["change", "Panel 1", "name=Top", "w=1300"], ["add", "Panel 3", "stock=walnut 3/4", "grain=lengthwise", "at=0,0,0", "w=1200", "h=20"]] as const) {
    const r = await run(["plate", file, verb, name, ...words, ...WHO]);
    assert.equal(r.exit, 2, r.text);
    assert.match(r.text, /its (width|height) is 1[23]00 in; it must be at most 1000 in/);
  }
  assert.deepEqual(files(), was);
  let at = file;
  for (const line of [["plate", "change", "Panel 1", "w=48"], ["plate", "add", "Shelf", "stock=walnut 3/4", "grain=lengthwise", "at=0,0,0", "w=24", "h=12"], ["member", "add", "Rail", "stock=tube 1x1 16ga", "from=0,0,0", "to=24,0,0"],
    ["member", "frame", "Door", "stock=tube 1x1 16ga", "at=0,0,0", "w=24", "h=36"], ["plate", "change", "Panel 2", "name=Top Panel"], ["step", "off", "Top Panel"], ["step", "on", "Top Panel"]]) {
    const [command, ...rest] = line, r = await run([command!, at, ...rest, ...WHO]);
    assert.equal(r.json.ok, true, `${line.join(" ")}: ${r.text}`);
    at = r.json.file as string;
  }
  const drawn = (JSON.parse(fs.readFileSync(at, "utf8")) as { drawn: { name: string; w: number }[] }).drawn;
  assert.deepEqual(drawn.slice(0, 2).map((s) => [s.name, s.w]), [["Panel 1", 48], ["Top Panel", 1200]]);
});
