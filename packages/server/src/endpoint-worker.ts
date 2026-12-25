// Step 2.12: the thread that answers one question of endpoint.ts at a time. Everything goes through the commands' own code
// (cli run) in a folder made for the question, which is also its data folder: so the answers, rules, words and refusals are the
// commands', nothing is written to the library or the job record, and endpoint.ts throws the folder away. Nobody outside names a path.
import fs from "node:fs";
import path from "node:path";
import { parentPort, Worker } from "node:worker_threads";
import { COMMANDS, readDesign, run, type Result } from "@gerarden-cad/cli";
import { activeBought, buildDesign, nothingToMake, Refusal, solidsWith, walk, type Design, type Part } from "@gerarden-cad/core";
import { glb, readShopRun, shopSolids, type Shape, type ShopSolid } from "@gerarden-cad/shop";
import { BAD, HOUSE_RULES, parsed, Said } from "./asked.ts";
import { boughtShapes, readAll } from "./bought.ts";
import { LIMITS, MEMORY, tooMuch, WHAT, type Reply, type Sent } from "./endpoint.ts";
import { listenerFolders } from "./journal.ts";

/** What a design from outside may hold. Far past any real one: what is within it and still too much is stopped by the clock (endpoint.ts). */
const MOST = { number: 10_000, list: 5_000, text: 2_000, commands: 100, deep: 16 }; // CAD: limits on a request
/** The commands that change a design and write nothing but the next version. The rest read or write the library, the job record or prices, or start a program. */
const TAKEN = new Set(["new", "set", "override", "plate", "member", "flange", "step", "size", "sketch", "extrude", "revolve", "hole", "fillet", "chamfer", "shell", "combine", "bought"]);
const SHOP_TOOL = new URL("../../../tools/shop-files.ts", import.meta.url);
const SHOP_WORDS = ["drawn", "name", "subtitle", "date", "saw"] as const;

type Asked = Record<string, unknown>;
const isObject = (o: unknown): o is Asked => typeof o === "object" && o !== null && !Array.isArray(o);

/** Refuses a size or a count no honest request has, before anything is built from it. */
function limits(v: unknown, at: string): void {
  if (typeof v === "number" && !(Math.abs(v) <= MOST.number)) throw new Said(BAD, `${at} is ${v}: a number may be ${MOST.number} at most here.`);
  if (typeof v === "string" && v.length > MOST.text) throw new Said(BAD, `${at} is ${v.length} letters long: a text may have ${MOST.text} at most here.`);
  if (typeof v !== "object" || v === null) return;
  const all = Object.entries(v);
  if (all.length > MOST.list) throw new Said(BAD, `${at} has ${all.length} entries: a list may have ${MOST.list} at most here.`);
  for (const [k, x] of all) limits(x, `${at}.${k.slice(0, 40)}`); // CAD: letters of a name that are said back
}

/** The command's own refusal, or the fault it reports. */
function must(r: Result, more: object = {}): Result {
  if (r.json.ok !== false) return r;
  if (typeof r.json.refusal === "string") throw new Said(HOUSE_RULES, r.json.refusal, more);
  throw new Error(r.text);
}

/** Puts the design sent in this question's data folder, for the commands to read. */
function put(design: unknown, data: string): string {
  if (!isObject(design)) throw new Said(BAD, `Send the design itself, as its file holds it: { "design": { ... } }.`);
  const file = path.join(data, "design.json");
  fs.writeFileSync(file, JSON.stringify(design));
  return file;
}

/** The exact shapes of a design's solids and bought parts. shortcut: as shapesOf in tools/shop-files.ts, which is a program and cannot be asked; make it one function when that file is free. */
async function shapesOf(design: Design, parts: Part[]): Promise<ShopSolid[]> {
  const lines = solidsWith(parts);
  if (!lines.length) return [];
  await (await import("@gerarden-cad/brep")).initKernel();
  let { drawn } = walk(design);
  if (drawn.some((s) => (s.kind === "hole" || s.kind === "shell") && !s.off)) drawn = await (await import("@gerarden-cad/solver")).solveSolidPreviewSketches(drawn);
  const bought = activeBought(drawn), files = await readAll(bought), shapes = new Map<string, Shape[]>();
  for (const step of bought) try { shapes.set(step.name, boughtShapes(step, files.get(step.name)!).shapes); } catch (e) { if (!(e instanceof Refusal)) throw e; } // the check says why it is not there
  return shopSolids(drawn, lines, shapes);
}

/** A design's checks and weight, its cut list and its model: what "ivaldi check" and "ivaldi cutlist" say of it, and the GLB of its shop files. */
async function whole(file: string): Promise<object> {
  const check = must(await run(["check", file])).json, cutlist = must(await run(["cutlist", file])).json;
  try {
    const { parts, design } = buildDesign(readDesign(file)); // refused while a step is not built, as the shop files are
    const bytes = glb(parts, `${design.item} ${design.version}`, await shapesOf(design, parts));
    return { check, cutlist, model_type: "model/gltf-binary, base64", model: Buffer.from(bytes).toString("base64") };
  } catch (e) { if (!(e instanceof Refusal)) throw e; return { check, cutlist, model: null, no_model: e.message }; }
}

/** Each command in turn on the version the one before it made. One that is refused, and nothing of any is given back. */
async function commands(o: Asked, data: string): Promise<object> {
  const list = o.commands;
  if (!Array.isArray(list) || !list.length || list.length > MOST.commands || !list.every((c) => Array.isArray(c) && c.every((w) => typeof w === "string"))) {
    throw new Said(BAD, `Send "commands" as a list of 1 to ${MOST.commands}, each the words of one command: ["set", "foot_h=26", "--by", "Name", "--why", "the reason"].`); // CAD: words of a command, no shop number
  }
  let file = o.design === undefined ? undefined : put(o.design, data);
  const answers: object[] = [];
  for (const [i, words] of (list as string[][]).entries()) {
    const [command = "", ...rest] = words.filter((w) => w !== "--json"), at = { command: i + 1 }, no = (why: string) => new Said(HOUSE_RULES, why, at);
    // One that is no command at all goes on, to be refused in the commands' own words.
    if (!TAKEN.has(command) && command in COMMANDS) throw no(`"${command}" is not taken here. These are: ${[...TAKEN].join(", ")}.`);
    if (rest.includes("--out")) throw no("--out is not taken here: the design comes back in the answer, and no file is written.");
    if (command === "new" ? file !== undefined : file === undefined) throw no(`"new" starts a design, so it comes first and with no design sent. Every other command changes the design sent, or the one "new" made.`);
    const { json } = must(await run([command, ...(file === undefined ? [] : [file]), ...rest]), at);
    const { file: made, backup: _none, design, ...said } = json;
    if (typeof made === "string") { file = made; limits(JSON.parse(fs.readFileSync(made, "utf8")), "The design"); } // a size said in words, as "w=99999", is a number only now
    answers.push(typeof made === "string" ? said : { ...said, design });
  }
  return { design: JSON.parse(fs.readFileSync(file!, "utf8")), answers, ...await whole(file!) };
}

/** The shop files of one design, made by the tool "ivaldi shop" runs, on a thread of its own, which ends when this one does. The one program it starts is the browser that draws the cover (packages/drawings render.ts), and that is given shapes, never a word of the request. */
async function shopFiles(o: Asked, folder: string, data: string): Promise<object> {
  const words = SHOP_WORDS.flatMap((k) => {
    const v = o[k];
    if (v === undefined) return [];
    // The tool looks for its options by name, so a value that reads as one would be taken for it.
    if (typeof v !== "string" || v.startsWith("--")) throw new Said(BAD, `"${k}" must be a text that does not start with "--".`);
    return [`--${k}`, v];
  });
  const file = put(o.design, data), out = path.join(folder, "out");
  // What the command looks at before it starts the tool, by the same functions.
  must(await run(["check", file]));
  const design = readDesign(file), { parts } = buildDesign(design);
  if (!parts.length && !solidsWith(parts).length) throw new Refusal(`${nothingToMake(design.item, [], "shop files").message} Nothing was written.`);
  const text = await new Promise<string>((done, fail) => {
    const said: Record<"stdout" | "stderr", Buffer[]> = { stdout: [], stderr: [] };
    const tool = new Worker(SHOP_TOOL, { argv: [file, ...words, "--out", out, "--json"], env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: LIMITS.megabytes } });
    for (const k of ["stdout", "stderr"] as const) tool[k].on("data", (c: Buffer) => said[k].push(c));
    const all = (k: "stdout" | "stderr") => Buffer.concat(said[k]).toString("utf8").trim();
    tool.on("error", (e: NodeJS.ErrnoException) => fail(e.code === MEMORY ? tooMuch() : e));
    tool.on("exit", (code) => (code === 0 ? done(all("stdout")) : fail(code === 2 ? new Refusal(all("stderr")) : new Error(`the shop files stopped (exit ${code}): ${all("stderr") || all("stdout")}`)))); // CAD: the tool's exit for a refusal
  });
  const made = readShopRun(text);
  return { notes: made.notes, files: made.files.map((name) => ({ name: name.split(path.sep).join("/"), base64: fs.readFileSync(path.join(made.dir, name)).toString("base64") })) };
}

const TAKES = { design: ["design"], commands: ["design", "commands"], "shop-files": ["design", ...SHOP_WORDS] };

async function answer({ what, bytes, folder, files }: Sent): Promise<Uint8Array> {
  const data = path.join(folder, "data"), noun = WHAT[what].noun;
  // No path of this computer is anybody's business, and where a kept copy goes is said in words.
  const clean = (s: string) => s.replaceAll(path.join(data, "files"), "the files folder of the library").replaceAll(data + path.sep, "").replaceAll(folder + path.sep, "");
  process.env.IVALDI_WRITER_DIR = folder; // this thread's own copy, and the shop tool's: who writes the record thrown away with it
  try {
    const o = parsed(bytes, noun, MOST.deep);
    if (!isObject(o) || Object.keys(o).some((k) => !TAKES[what].includes(k))) throw new Said(BAD, `Send only ${TAKES[what].join(", ")}.`);
    limits(o, "The request");
    fs.mkdirSync(data);
    if (fs.existsSync(files)) fs.symlinkSync(files, path.join(data, "files"), "junction"); // the kept copies are read, and no command taken here writes one
    const found = await listenerFolders.run({ data, backup: undefined }, () => (what === "design" ? whole(put(o.design, data)) : what === "commands" ? commands(o, data) : shopFiles(o, folder, data)));
    return Buffer.from(JSON.stringify({ ok: true, ...found }, (_, v: unknown) => (typeof v === "string" ? clean(v) : v)));
  } catch (e) {
    if (e instanceof Said) throw new Said(e.status, clean(e.message), e.more);
    throw e instanceof Refusal ? new Said(HOUSE_RULES, clean(e.message)) : e;
  }
}

// With no parent this file was only loaded, as tests/rules-at-load.test.ts loads every file, and there is nothing to answer.
parentPort?.on("message", async (sent: Sent) => {
  let reply: Reply;
  try { reply = { out: await answer(sent) }; }
  catch (e) { reply = e instanceof Said ? { status: e.status, refusal: e.message, more: e.more } : { failed: (e as Error)?.stack ?? String(e) }; }
  parentPort!.postMessage(reply);
});
