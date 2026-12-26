// Step 4.15 through the connector: the same file as by command, and only in the designs folder, where the command could go further.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "@gerarden-cad/cli";
import { SCHEMA } from "@gerarden-cad/core";
import { callTool } from "../src/index.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-save-tool-"))), data = path.join(root, "data"), designs = path.join(data, "designs");
Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: "off" });
after(() => fs.rmSync(root, { recursive: true, force: true }));
const design = path.join(designs, "Stand v1.json");
fs.mkdirSync(path.join(root, "elsewhere"), { recursive: true });
fs.mkdirSync(designs, { recursive: true });
fs.writeFileSync(design, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Save", item: "Stand", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 6, h: 4, holes: [{ x: 1, y: 1, d: 0.5 }] }] }));
const save = async (input: object) => { const r = await callTool("ivaldi_save", { design, name: "Plate", ...input }); return { bad: r.isError === true, text: (r.content[0] as { text: string }).text, json: r.structuredContent as Record<string, unknown> }; };
/** A STEP says when it was written; the rest of it is the part. */
const bytes = (f: string) => fs.readFileSync(f, "latin1").replace(/^FILE_NAME\([\s\S]*?;$/m, "");

test("the connector and the command write the same file", { timeout: 120000 }, async () => {
  for (const [input, argv] of [[{ what: "part" }, ["part", "Plate"]], [{ what: "part", as: "stl" }, ["part", "Plate", "--as", "stl"]], [{ what: "face" }, ["face", "Plate"]], [{ what: "face", face: "bottom" }, ["face", "Plate", "--face", "bottom"]]] as const) {
    const ai = await save(input);
    assert.equal(ai.bad, false, ai.text);
    const file = ai.json.file as string, out = path.join(data, "mine", path.basename(file)), mine = await run(["save", design, ...argv, "--out", out]);
    assert.equal(mine.exit, 0, mine.text);
    assert.equal(path.dirname(file), designs);
    assert.equal(bytes(file), bytes(out), out);
    assert.deepEqual({ ...ai.json, file: "" }, { ...mine.json, file: "" });
  }
});

test("an AI writes no part, face or sketch outside the designs folder, by its path or by a link that leads out", async () => {
  fs.symlinkSync(path.join(root, "elsewhere"), path.join(designs, "way out"));
  const was = fs.readdirSync(root, { recursive: true }).sort(), away = [path.join(root, "elsewhere"), path.join(designs, "way out"), path.join(designs, ".."), path.join(data, "rules"), process.cwd()];
  for (const dir of away) for (const [what, end] of [["part", "step"], ["face", "dxf"], ["sketch", "dxf"]]) {
    const r = await save({ what, out: path.join(dir, `x.${end}`) });
    assert.ok(r.bad, `${dir}: ${r.text}`);
    assert.match(r.text, /a file goes only in .* outside it\. Give out as a \.step, \.stl or \.dxf file in there, or leave it out/);
  }
  assert.deepEqual(fs.readdirSync(root, { recursive: true }).sort(), was);
  assert.ok(!fs.existsSync("x.step") && !fs.existsSync("x.dxf"));
  assert.ok((await save({ what: "part", as: "dxf" })).bad);
  assert.ok((await save({ what: "part", by: "An AI" })).bad, "no input it does not know");
});
