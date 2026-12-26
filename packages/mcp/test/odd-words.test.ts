// Step 2.12b: a word every JavaScript object knows ("constructor", "toString") is in no list of ours, so by the command and by
// the AI connector it is refused as any other wrong word is, in words that name it, and nothing is written.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COMMANDS, run } from "@gerarden-cad/cli";
import { SCHEMA } from "@gerarden-cad/core";
import { callTool } from "../src/index.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-odd-words-")), REPO = path.resolve(import.meta.dirname, "../../..");
Object.assign(process.env, { IVALDI_DATA: root, IVALDI_BACKUP: "off", BLENDER: path.join(root, "no-blender"), IVALDI_RENDER_QUEUE: path.join(root, "queue") }); // no Blender is there, so no test here can start one
after(() => fs.rmSync(root, { recursive: true, force: true }));

const ODD = ["__proto__", ...Object.getOwnPropertyNames(Object.prototype).filter((w) => w !== "__proto__")], LONG = "x".repeat(5000), CUT = `${"x".repeat(60)}...`;
const WHO = ["--by", "Pat", "--why", "a test"];
/** Refused with exit 2, in words that start as given. */
const refused = async (argv: string[], starts: string) => {
  const r = await run(argv), said = argv.join(" ").slice(0, 120);
  assert.equal(r.exit, 2, `${said}: ${r.text.slice(0, 300)}`);
  assert.equal(r.json.ok, false, said);
  assert.ok(r.text.startsWith(starts), `${said}: ${r.text.slice(0, 300)}`);
};
const make = (template: string, ...params: string[]) => ["new", template, "--customer", "Shop Stock", "--job", "Odd", "--item", "Piece", ...params.flatMap((p) => ["--param", p]), ...WHO];

test("a word that is no command is refused by the command and by the connector's help, however odd or long it is", async () => {
  assert.ok(ODD.includes("constructor") && ODD.includes("toString") && ODD.includes("hasOwnProperty"));
  const list = `Commands: ${Object.keys(COMMANDS).join(", ")}. Try "ivaldi help".`;
  for (const [word, shown] of [...ODD.map((w) => [w, w]), [LONG, CUT]] as [string, string][]) {
    const words = `"${shown}" is not an ivaldi command. ${list}`;
    for (const argv of [[word], ["help", word]]) await refused(argv, words);
    const r = await callTool("ivaldi_help", { command: word });
    assert.deepEqual([r.isError, r.content], [true, [{ type: "text", text: words }]], word);
  }
  const r = spawnSync(process.execPath, [path.join(REPO, "packages/cli/src/ivaldi.ts"), "constructor"], { encoding: "utf8", env: process.env });
  assert.deepEqual([r.status, r.stdout], [2, ""]);
  assert.match(r.stderr, /^"constructor" is not an ivaldi command\./);
});

test("a setting no template has is refused by its name, by the command and by the connector", async () => {
  for (const [word, shown] of [...ODD.map((w) => [w, w]), [LONG, CUT]] as [string, string][]) for (const [t, called] of [["case.console", "console"], ["case.cabinet", "cabinet"], ["case.bar", "bar"], ["bed.picket", "picket bed"]] as const) {
    const r = await run(make(t, `${word}=5`));
    assert.equal(r.exit, 2, r.text);
    assert.ok(r.text.includes(called) && r.text.includes(` has no setting called "${shown}". Its settings: `), r.text.slice(0, 300));
  }
  const r = await callTool("ivaldi_new", { template: "case.console", customer: "Shop Stock", job: "Odd", item: "Piece", by: "Pat", why: "a test", params: { constructor: 5 } });
  assert.equal(r.isError, true);
  assert.match((r.content[0] as { text: string }).text, /has no setting called "constructor"\./);
});

test("a size no bed or table comes in is refused by its name, and no design is written", async () => {
  for (const [word, shown] of [...ODD.map((w) => [w, w]), [LONG, CUT]] as [string, string][]) {
    for (const [t, pick] of [["bed.picket", "Pick a bed size: queen, "], ["bed.platform", "Pick a bed size: queen, "], ["table.conference", "Pick a size: 8ft, "]] as const) {
      const argv = make(t, `size=${word}`, "finish=gold-satin");
      await refused(argv, pick);
      assert.ok((await run(argv)).text.endsWith(`, not "${shown}".`), t);
    }
  }
  assert.ok(!fs.existsSync(path.join(root, "designs")), "nothing was written");
});

test("a render's looks and options are held to the lists too", async () => {
  const file = path.join(root, "plate.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Odd", item: "Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 4, h: 4 }] }));
  for (const [word, shown] of [...ODD.map((w) => [w, w]), [LONG, CUT]] as [string, string][]) {
    for (const swap of [`${word}=oak`, `oak=${word}`]) await refused(["render", file, "--look", swap], `"${shown}" is not a house look (`);
    await refused(["render", file, `--${word}`, "x"], `Unknown option --${shown}.`);
  }
  await refused(["render", file, "--look", "walnut=oak,walnut=pine"], 'the look "walnut" is swapped twice');
  const tool = (...a: string[]) => { const r = spawnSync(process.execPath, [path.join(REPO, "tools/render.ts"), file, ...a], { encoding: "utf8", env: process.env }); return [r.status, r.stdout, r.stderr.split("\n")[0]]; };
  for (const [argv, words] of [
    [["--", "x"], "Unknown option --."], [["--", "x", "--__proto__", "x"], "Unknown option --."], [["--"], "Unknown option --."],
    [["--look", "constructor=oak", "--look", "oak=walnut"], "--look is given twice; give it once."],
    [["--view", "front", "--view", "front"], "--view is given twice; give it once."], [["--keep", "--keep"], "--keep is given twice; give it once."],
  ] as [string[], string][]) {
    await refused(["render", file, ...argv], words);
    assert.deepEqual(tool(...argv), [2, "", words]);
  }
  assert.ok(!fs.existsSync(path.join(root, "queue")), "no render was started");
});
