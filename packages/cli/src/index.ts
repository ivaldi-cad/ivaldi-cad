// The ivaldi command (HANDOFF 4.6, Phase 6): everything the Design Agent needs,
// with no screen. Each command is a thin wrapper over what core, geom, the job
// record and the tools already do. run() gives both answers, plain words and
// JSON, so the MCP server can call it one to one. Every refusal is a Refusal in
// plain words with exit code 2. No command but price ever touches money, and
// price loads the pricing package only when it runs.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  activeBought, activeSolids, arcsNotAsTyped, buildAround, buildDesign, checkSketch, countSolids, nothingToMake, solidsNotChecked, solidsNotCheckedNamed, solidsNotCheckedText, solidsWeight, solidsWith, withWhy, madeText, weightCovers, weightLine, weightText, withMaterial, walk, checkDesign, checkKept, checkRange, checkSavedShells, cutList, drawnAsTyped, fraction, fractionWithDecimal, intentOf, isWeighed, PrecisionRefusal, Refusal, shortened, storedName, SCHEMA, sketchesOf, sketchMoved, formulaNames, LIST_HINT, typedInches, typedList, typedSize, weight, WEIGHT_COVERS, WEIGHT_NOTE, worldBox, type CutList, type Design, type DrawnSketch, type DrawnStep, type Override, type NamedSize, type Part,
} from "@gerarden-cad/core";
import { fails, isSolid, runChecks, stepChecks, verdict, type Check } from "@gerarden-cad/geom";
import { readShopRecordingFailure, readShopRun, SHOP_RECORDING_FAILED, shopRecordingFailureText, shopRunText } from "@gerarden-cad/shop";
import {
  apart, backupAll, backupDir, changeText, dataDir, designChanges, hashOf, jobName, listenerFolders, oneAtATime, preflightVersionRecords, readJournal, record, recordChange, recordCheck, recordDesign, recording, stableJSON, versions, type Backup, type Change, type Entry,
} from "@gerarden-cad/server/src/journal.ts";
import type { StepInfo } from "@gerarden-cad/core";
import { stepWords } from "@gerarden-cad/core/words/steps";
import { beforeWords, cameFrom, entryMark, inLibrary, recordSource } from "@gerarden-cad/server/src/library.ts";
import { lookOver, onlyIfBuilt, solidsLeftOut, stuckLines, stuckText } from "@gerarden-cad/server/src/solids.ts";
import { COMMANDS, commandGuide, guide } from "./guide.ts";
// The connector (packages/mcp) reads the same words for its tool descriptions.
export { COMMANDS, guide, type CommandInfo } from "./guide.ts";
import { describeTemplate, describeTemplates, resolveTemplate, type TemplateInfo } from "./templates.ts";
export { describeTemplate, describeTemplates, type ParamInfo, type TemplateInfo } from "./templates.ts";
import { indexFile, loadPrecedents, search, shown, agentRoot, type Query } from "./precedents.ts";
import { drawnCommand } from "./drawn-commands.ts";
import { openCommand } from "./open-commands.ts";
import { atTerminal, rulesCommand, type Person } from "./rules-commands.ts";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { GERARDEN } from "@gerarden-cad/core/rules/gerarden";
import type { RuleSet } from "@gerarden-cad/core/rules/load";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { rulesOn, toTell } from "@gerarden-cad/core/rules/store";
import { solidCommand } from "./solid-commands.ts";
// The render package itself loads only when a render runs (render()).
import type { Device, Preset, RenderResult, Vec3, View } from "@gerarden-cad/render";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const EM_DASH = String.fromCharCode(0x2014);

export interface Result {
  /** 0 done; 1 done but a check failed, or a tool failed; 2 refused. */
  exit: 0 | 1 | 2;
  /** The answer for machines: always { ok, command, ... }. */
  json: Record<string, unknown>;
  /** The answer for people. */
  text: string;
}
export type Answer = { exit?: 0 | 1; json: Record<string, unknown>; text: string };

/**
 * What a program calling run() can give besides the words: a way to stop the
 * command, and what to tell along the way. Only render uses them: one Blender
 * at a time on this PC, so a render may wait its turn (packages/render queue.ts).
 */
export interface RunOptions {
  /** Stops a render, waiting or rendering, when its caller leaves: Blender is ended and its turn given back, never left running for nobody. */
  signal?: AbortSignal;
  /** Told, in plain words, when a view has to wait for another render to finish first. */
  onWait?: (note: string, view: string) => void;
  /** Told when a view has its turn and Blender starts. */
  onStart?: (view: string) => void;
  /**
   * This program ends after this one answer, so it may build by a shop's own rules (step AI3). Only main() says so. A program
   * that goes on running (the connector, the app's server) could change sets half way through its work: until it holds the set
   * it began with (step AI3b), run() builds nothing there while a shop's own rules are on.
   */
  oneAnswer?: boolean;
  /** The person at the terminal, for the rules commands that need one. Only main() gives it: the connector has none. */
  person?: Person | undefined;
}
/** A command line that reads no design: it still answers when a shop's rules are on or cannot be read. */
const needsNoRules = (command: string, rest: string[]) => ["help", "rules"].includes(command) || !Object.hasOwn(COMMANDS, command)
  || (command === "record" && rest[0] === "backup") || (["history", "precedents"].includes(command) && !rest.some((a) => /\.json$/i.test(a)));
/** The rules one command line answers for. It refuses when it cannot say, and never falls back to the built-in ones. */
function rulesFor([command = "help", ...rest]: string[], oneAnswer?: boolean): RuleSet {
  if (needsNoRules(command, rest)) return GERARDEN;
  const set = rulesOn(dataDir());
  if (set !== GERARDEN && !oneAnswer) throw new Refusal(`${set.name}'s own rules are on (${set.id}@${set.version}), and this program cannot hold them yet, so nothing was built or checked. Run ivaldi ${command} in a terminal window: it uses them.`);
  return set;
}

/** Runs one command line (without "ivaldi"), and never throws. */
export async function run(argv: string[], opts: RunOptions = {}): Promise<Result> {
  const args = argv.filter((a) => a !== "--json");
  const command = args[0] ?? "help";
  let set: RuleSet;
  try { set = rulesFor(args, opts.oneAnswer); } catch (err) { return notDone(command, err, opts); }
  const r = await withRules(set, () => answer(command, args, opts));
  // Every answer made while a shop's own rules are on says whose they are; one that says nothing is by the built-in rules.
  return set === GERARDEN ? r : { ...r, json: { ...r.json, rules: `${set.id}@${set.version}` }, text: `${r.text.trimEnd()}\nRules on: ${set.name} (${set.id}@${set.version}).` };
}
async function answer(command: string, args: string[], opts: RunOptions): Promise<Result> {
  try {
    if (SIZED_FIRST.has(command)) await sizedFirst(args.slice(1));
    const a = await dispatch(command, args.slice(1), opts);
    return { exit: a.exit ?? 0, json: { ok: true, command, ...a.json }, text: a.text };
  } catch (err) { return notDone(command, err, opts); }
}
/** What a refusal, a stop or a fault says. */
function notDone(command: string, err: unknown, opts: RunOptions): Result {
  if (err instanceof Refusal || (err as Error)?.name === "Refusal") {
    const msg = (err as Error).message;
    return { exit: 2, json: { ok: false, command, refusal: msg }, text: msg };
  }
  const msg = (err as Error)?.message ?? String(err);
  // Stopped by its caller (Ctrl+C, a client that cancelled or went away): not a fault, so not one for Dave.
  if (opts.signal?.aborted) {
    const why = opts.signal.reason instanceof Error ? opts.signal.reason.message : String(opts.signal.reason ?? "its caller left");
    const said = /^The render was stopped/.test(msg) ? msg : `The ${command} was stopped: ${why}.`;
    return { exit: 1, json: { ok: false, command, stopped: said }, text: said };
  }
  return { exit: 1, json: { ok: false, command, error: msg }, text: `Something went wrong (not a refusal, so tell Dave): ${msg}` };
}

/** Commands that build, cut, price, draw or make files from a design file: a plate made from a loose sketch stops them. */
const SIZED_FIRST = new Set(["check", "cutlist", "parts", "price", "shop", "render"]);

/**
 * Sketcher spec section 5: a plate made from a sketch that is not fully sized never reaches an output. Core cannot run the
 * solver (it is synchronous), so each design file named on the line is looked at here, before the command builds anything.
 * The solver (and its WASM) is loaded only for a file that has such a plate. A file that cannot be read is left to the
 * command, which refuses it in its own words.
 */
async function sizedFirst(rest: string[]): Promise<void> {
  for (const arg of rest) {
    if (arg.startsWith("--")) continue;
    const file = splitPiece(arg).file;
    let drawn: unknown;
    try { drawn = (JSON.parse(fs.readFileSync(file, "utf8")) as { drawn?: unknown }).drawn; } catch { continue; }
    if (!Array.isArray(drawn) || !drawn.some((d) => d && typeof d === "object" && (["extrude", "revolve", "hole"].includes((d as { kind?: string }).kind!) || ((d as { kind?: unknown }).kind === "plate" && Object.hasOwn(d, "sketch"))))) continue;
    const { checkSketchesSized } = await import("@gerarden-cad/solver");
    await checkSketchesSized(drawn as DrawnStep[]);
    for (const sk of sketchesOf(drawn as DrawnStep[])) if (drawn.some((d) => !d.off && d.sketch === sk.name)) {
      const old = arcsNotAsTyped(sk)[0]; // the commands build from the points as saved, so such a file is refused, never cut at the wrong size
      if (old) throw new Refusal(`${old.words} Open the design, look at its Sketch tab, where the arc takes the typed size, and save the next version.`);
    }
  }
}

/**
 * The drawing the next version will carry, solved, for saveVersion's `drawn`: the app's Save, "ivaldi set" and "ivaldi
 * override" all ask here first, so a version never takes on points that are not at their typed sizes (an arc saved before
 * 24 Dec 2026). A sketch already right is carried digit for digit, and a drawing nobody sent and nothing moved stays undefined.
 */
export async function solvedDrawing(old: Design, drawn?: unknown): Promise<unknown> {
  const list = drawn === undefined ? old.drawn : drawn;
  if (!Array.isArray(list) || !list.some((d) => d && typeof d === "object" && ("sketch" in d || d.kind === "sketch"))) return drawn;
  const { checkSketchesSized, solveSketch } = await import("@gerarden-cad/solver"), solved = await checkSketchesSized(list as DrawnStep[]);
  // A sketch nothing is made from yet may stay loose, but it too is drawn at the sizes it has (step S12a). One turned off may be damaged.
  for (const [i, d] of solved.entries()) if (d?.kind === "sketch" && !d.off && !solved.some((x) => x && !x.off && "sketch" in x && x.sketch === d.name)) {
    checkSketch(JSON.stringify(d.name), { ...d });
    const r = await solveSketch(d);
    if (r.status === "solved") { if (sketchMoved(d, r.sketch)) solved[i] = r.sketch; }
    else if (!drawnAsTyped(d)) throw new Refusal(`"${d.name}" cannot be drawn at its sizes: ${r.message} Nothing was written.`);
  }
  if (drawn !== undefined) return solved;
  const next = solved.map((d, i) => (d !== list[i] && d.kind === "sketch" && sketchMoved(list[i] as DrawnSketch, d) ? d : list[i] as DrawnStep));
  return next.some((d, i) => d !== list[i]) ? next : undefined;
}

/** The old arcs a new version holds at the size typed, each with what it was and what it is: a Save that moves one says so. */
function arcsMoved(old: Design, next: Design): string[] {
  const now = new Map(sketchesOf(next.drawn).map((sk) => [sk.name, sk]));
  // A sketch turned off may be damaged, and Save never moves one.
  return sketchesOf(old.drawn).filter((was) => !was.off).flatMap((was) => arcsNotAsTyped(was).flatMap(({ arc, words }) => {
    const sk = now.get(was.name), typed = Object.values(sk?.locks ?? {}).find((k) => k.size === arc)?.value;
    return sk && typed !== undefined && !arcsNotAsTyped(sk).some((x) => x.arc === arc) ? [`${words} This version has it at ${typed}.`] : [];
  }));
}

/** Why the command line was told to stop, in plain words. */
const STOPS: Partial<Record<NodeJS.Signals, string>> = {
  SIGINT: "Ctrl+C was pressed", SIGBREAK: "Ctrl+Break was pressed", SIGHUP: "its window was closed", SIGTERM: "it was told to stop",
};

/** The command line: prints the answer and returns the exit code. */
export async function main(argv: string[]): Promise<number> {
  const opts: RunOptions = { oneAnswer: true, person: atTerminal() };
  const ends: [NodeJS.Signals, () => void][] = [];
  if (argv.filter((a) => a !== "--json")[0] === "render") {
    // A person at the command line sees a render wait, as it waits (on standard
    // error, so --json stays clean), and Ctrl+C or closing the window stops it:
    // Blender is ended and the turn given back. Killed outright, this program
    // takes its Blender with it (the watchdog, packages/render watchdog.ts).
    const ac = new AbortController();
    const waiting = new Set<string>();
    opts.signal = ac.signal;
    opts.onWait = (note, view) => { waiting.add(view); process.stderr.write(`  ${view.padEnd(9)} ${note}\n`); };
    opts.onStart = (view) => { if (waiting.delete(view)) process.stderr.write(`  ${view.padEnd(9)} Its turn has come: rendering now.\n`); };
    for (const [sig, why] of Object.entries(STOPS) as [NodeJS.Signals, string][]) {
      const stop = () => ac.abort(new Error(why));
      process.once(sig, stop);
      ends.push([sig, stop]);
    }
  }
  let r: Result;
  try { r = await run(argv, opts); } finally { for (const [sig, stop] of ends) process.off(sig, stop); }
  if (argv.includes("--json")) process.stdout.write(JSON.stringify(r.json, null, 2) + "\n");
  else (r.json.ok === false ? process.stderr : process.stdout).write(r.text.trimEnd() + "\n");
  return r.exit;
}

/** Own names only: "in" also finds what every object has, such as "constructor". */
function mustBeCommand(word: string): void {
  if (!Object.hasOwn(COMMANDS, word)) throw new Refusal(`"${shortened(word)}" is not an ivaldi command. Commands: ${Object.keys(COMMANDS).join(", ")}. Try "ivaldi help".`);
}

function dispatch(command: string, rest: string[], opts: RunOptions): Promise<Answer> | Answer {
  mustBeCommand(command);
  // shop passes its options straight to its tool; render reads tools/render.ts's options itself.
  if (command === "shop") return shop(rest);
  if (command === "render") return render(rest, opts);
  const a = parse(command, rest);
  switch (command) {
    case "help": return help(a);
    case "templates": return templates(a);
    case "new": return newDesign(a);
    case "set": return set(a);
    case "check": return check(a);
    case "cutlist": return cutlistCmd(a);
    case "parts": return parts(a);
    case "price": return price(a);
    case "record": return recordCmd(a);
    case "rules": return rulesCommand(a, { data: dataDir(), person: opts.person });
    case "history": return historyCmd(a);
    case "precedents": return precedents(a);
    case "compare": return compare(a);
    case "override": return override(a);
    case "plate": case "member": case "flange": case "step": case "size": return drawnCommand(a, () => who(a));
    case "sketch": case "extrude": case "revolve": case "hole": case "fillet": case "chamfer": case "shell": case "combine": return solidCommand(a, () => who(a));
    case "open": case "bought": return openCommand(a, () => who(a));
    case "save": return import("./save-commands.ts").then((m) => m.saveCommand(a));
  }
  throw new Error(`no handler for ${command}`);
}

// ---- arguments

interface Args { command: string; pos: string[]; opt: Record<string, string>; many: Record<string, string[]>; flag: Record<string, boolean> }

function parse(command: string, rest: string[]): Args {
  const info = COMMANDS[command]!;
  const a: Args = { command, pos: [], opt: {}, many: {}, flag: {} };
  for (let i = 0; i < rest.length; i++) {
    const s = rest[i]!;
    if (!/^--./.test(s)) { a.pos.push(s); continue; }
    if (info.flags?.includes(s)) { a.flag[s] = true; continue; }
    const repeat = info.repeat?.includes(s), single = info.options.includes(s);
    if (!repeat && !single) {
      const known = [...info.options, ...(info.repeat ?? []), ...(info.flags ?? [])];
      throw new Refusal(`"${s}" is not an option of ivaldi ${command}. ${known.length ? `Its options: ${known.join(", ")}.` : "It takes no options."} See "ivaldi help ${command}".`);
    }
    const v = rest[++i];
    if (v === undefined) throw new Refusal(`${s} needs a value.\nUsage: ${info.usage}`);
    if (repeat) (a.many[s] ??= []).push(v);
    else if (s in a.opt) throw new Refusal(`${s} is given twice; give it once.`);
    else a.opt[s] = v;
  }
  return a;
}

const usage = (a: Args) => `Usage: ${COMMANDS[a.command]!.usage}`;
function positional(a: Args, min: number, max: number): string[] {
  if (a.pos.length < min || a.pos.length > max) throw new Refusal(usage(a));
  return a.pos;
}
function who(a: Args): { by: string; why: string } {
  const by = a.opt["--by"]?.trim(), why = a.opt["--why"]?.trim();
  if (!by || !why) throw new Refusal(`Say who and why: --by "Name" --why "the reason, in a few words". Every version goes in the job record with both.`);
  return { by, why };
}

// ---- design files

/** Reads a design file; a missing, unreadable or malformed file is a plain-words refusal. */
export function readDesign(file: string): Design {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Refusal(`There is no file called "${file}".`);
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch { throw new Refusal(`"${file}" is not a readable design file (it is not JSON).`); }
  return checkDesign(raw);
}

/** The same for check, cutlist, parts and set: a design with a step that is not built opens, as the screen opens it, and they name the step. One the screen does not open either is refused in the words above. */
function openUnfinished(file: string): Design {
  try { return readDesign(file); } catch (e) {
    try { return checkKept(JSON.parse(fs.readFileSync(file, "utf8"))); } catch { throw e; }
  }
}

/** "design.json", "design.json:2" or "design.json:2:Queens". */
function splitPiece(arg: string): { file: string; qty?: number; tag?: string } {
  const m = arg.match(/^(.+?\.json)(?::(\d+))?(?::(.+))?$/i);
  if (!m) return { file: arg };
  return { file: m[1]!, ...(m[2] ? { qty: Number(m[2]) } : {}), ...(m[3] ? { tag: m[3] } : {}) };
}

/** Where every job's designs live: the one place the connector writes a design. */
export const designsFolder = () => path.join(dataDir(), "designs");
/** Where a job's designs live in the data folder: designs/<customer>/<job>. */
export const designFolder = (d: Pick<Design, "customer" | "job">) => path.join(designsFolder(), stored(d.customer), stored(d.job));
const stored = (s: string, ending = "") => storedName(s, ending, process.platform === "win32");
const fileName = (d: Design) => stored(`${d.item} ${d.version}`, ".json");

/** The real path of a file that may not exist yet: its nearest folder that does, resolved through links, then the rest. */
function realOf(file: string): string {
  let at = path.resolve(file);
  const rest: string[] = [];
  while (!fs.existsSync(at)) { const up = path.dirname(at); if (up === at) break; rest.unshift(path.basename(at)); at = up; }
  return path.join(fs.realpathSync.native(at), ...rest);
}
/** Whether this disk takes a folder's name in other letters for the same folder. The disk is asked: a Mac, Windows or Linux may each be set either way. */
function folds(folder: string): boolean {
  let at = folder;
  while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  const other = at.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  const [a, b] = [at, other].map((f) => fs.statSync(f, { throwIfNoEntry: false }));
  return other !== at && !!a && !!b && a.dev === b.dev && a.ino === b.ino;
}
/** Whether a file or folder is a folder or somewhere in it, each by its real place. */
export function inside(file: string, root: string): boolean {
  const r = realOf(root), as = folds(r) ? (s: string) => s.toLowerCase() : (s: string) => s;
  const ended = (s: string) => as(s.endsWith(path.sep) ? s : s + path.sep);
  return ended(realOf(file)).startsWith(ended(r));
}
/** The folder of the data folder a file is in that Ivaldi keeps for itself: one wrong file there stops the rules, the library or the job record. */
export const keptFolder = (file: string): string | undefined => ["rules", "library", "journal", "files"].map((f) => path.join(dataDir(), f)).find((f) => inside(file, f));

/**
 * A design is written only as a .json file inside the data folder or the
 * folder the command runs in (QA 2026-12-09, H1): never a script, never
 * outside, whatever --out says, and in no folder Ivaldi keeps for itself. The
 * connector is held to less: the designs folder (packages/mcp).
 */
function allowedOut(file: string): void {
  if (!/\.json$/i.test(file)) throw new Refusal(`"${file}": a design is written as a .json file. Give --out a name ending in .json.`);
  const kept = keptFolder(file);
  if (kept) throw new Refusal(`"${file}" is in "${kept}", a folder Ivaldi keeps for itself, so no design is written there. Give --out a file in another folder, or leave --out out.`);
  const roots = [dataDir(), process.cwd()];
  if (!roots.some((r) => inside(file, r))) {
    throw new Refusal(`"${file}" is outside the folders a design may be written in: the data folder (${dataDir()}) or the folder this runs in (${process.cwd()}). Give --out a file inside one of them, or leave --out out.`);
  }
}

/** A version label already in the job record with other content is refused: one name, one design (QA 2026-12-09, H4). */
function versionFree(design: Design): void {
  const job = jobName(design), h = hashOf(design);
  const had = versions(job, design.item).find((e) => e.version === design.version && (e.data as { sha256?: string }).sha256 !== h);
  if (had) throw new Refusal(`${design.item} ${design.version} is already in the job record for "${job}" (${had.at}, by ${had.by}) as a different design. Give the new one its own version with --version, or leave --version out for the next free one.`);
}

/**
 * The next free version: the last number of the version it came from goes up
 * by one (v1 to v2, v1 r2 to v1 r3, Rev5 to Rev6), and on past any version
 * the job record or the folder already has, so two changes from v1 make v2
 * and v3, never two v2s (QA 2026-12-09, H4).
 */
function freeVersion(old: Design, folder: string): string {
  return countUp(old, folder).free;
}
/** The versions there are, counted up from this one, and the free one after them. */
function countUp(old: Design, folder: string): { there: string[]; free: string } {
  const taken = new Set(versions(jobName(old), old.item).map((e) => e.version));
  const there: string[] = [];
  let free = nextVersion(old.version);
  while (taken.has(free) || fs.existsSync(path.join(folder, fileName({ ...old, version: free }))) || inLibrary(folder, old.item, free)) { there.push(free); free = nextVersion(free); }
  return { there, free };
}

/**
 * The newest version, when its file already holds this very design: the same Save again, after its answer was lost or its
 * job record could not be written, is that version and not a second copy (E22). Someone who wants the same twice gets one.
 * An older one counts too while its check is not in the record: that is the Save that was cut short, pressed again.
 * One that came from another design is that one's save, however alike the two came out (step L2b).
 */
function savedAlready(old: Design, draft: Design, folder: string, first: boolean): string | undefined {
  const there = first ? [draft.version] : countUp(draft, folder).there;
  const checks = new Set(readJournal(jobName(draft)).entries.filter((e) => e.kind === "check" && e.item === draft.item).map((e) => e.version));
  return there.findLast((version, i) => {
    if (i < there.length - 1 && checks.has(version)) return false;
    const next = { ...draft, version };
    try { if (hashOf(JSON.parse(fs.readFileSync(path.join(folder, fileName(next)), "utf8"))) !== hashOf(next)) return false; } catch { return false; } // no such file, or not a design
    return first || cameFrom(next, old) !== false;
  });
}

/**
 * Before a new version is made, every version of the item that is in its folder and not in the job record goes in the
 * record, as it is (E22): a save whose record could not be written is otherwise passed by and never recorded. The one the
 * change comes from is left to the save itself. Only the design: its check goes in when that save is pressed again. Gives
 * the words for a new version that is not made after all: the record is never taken back.
 */
function recordFound(old: Design, next: Design, folder: string, by: string): string {
  const job = jobName(old), had = new Set(versions(job, old.item).map((e) => e.version));
  const found = !fs.existsSync(folder) ? [] : fs.readdirSync(folder).filter((f) => f.endsWith(".json")).flatMap((f) => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")) as Design;
      if (raw.item !== old.item) return [];
      const d = checkKept(raw);
      return fileName(d) === f && jobName(d) === job && d.version !== old.version && !had.has(d.version) ? [d] : [];
    } catch { return []; } // it cannot be opened: left alone, and the list of designs names it
  }).sort((a, b) => a.version.localeCompare(b.version, "en", { numeric: true }));
  if (found.some((d) => d.version === next.version && hashOf(d) !== hashOf(next))) {
    throw new Refusal(`${next.item} ${next.version} is already there as a different design, in "${path.join(folder, fileName(next))}". Give the new one its own version with --version, or leave --version out for the next free one.`);
  }
  const kept: string[] = [];
  recording(() => {
    for (const d of found) {
      try { recordDesign(d, { by, why: `${d.version} was found written but not recorded, so it was recorded before the next version` }); kept.push(d.version); } catch (e) {
        if (!(e instanceof Refusal)) throw e; // the record cannot be written, so nothing new is made
      }
    }
  });
  return kept.length ? `Nothing of this save was written or recorded. ${kept.join(", ")} ${kept.length === 1 ? "was" : "were"} there already and in no record, and ${kept.length === 1 ? "it is" : "they are"} in the job record now.` : "";
}

/** Keeps a written design in the job record. When that cannot be done the answer says the file is there, never that nothing was written (E22). */
function recordWritten(file: string, design: Design, fn: () => void): Backup {
  try { return recording(fn).backup; } catch (e) {
    throw Object.assign(new Error(`"${file}" was written, but the job record was not (${(e as Error).message}). Put it in the record with: ivaldi record design "${file}" --by "Name" --why "the reason"`, { cause: e }),
      { notRecorded: `${design.item} ${design.version}` });
  }
}

/** Takes away the spare files that stopped saves left in this folder (E22): only by the name writeNew gives them, and only an hour old, so never one another save is writing. */
function clearSpares(folder: string): void {
  for (const f of fs.readdirSync(folder)) {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/.test(f)) continue;
    const spare = path.join(folder, f);
    try { if (Date.now() - fs.statSync(spare).mtimeMs > 3600000) fs.unlinkSync(spare); } catch { /* it holds no save up */ } // CAD: 1 hour in milliseconds
  }
}

/**
 * Writes a design as a new file and reads it back. A file that is already there is never written over (HANDOFF 4.7).
 * It is written whole beside its place first, so a disk that fills up leaves no half file and does not take the name (E22).
 * Run it inside oneAtATime: mine is that lock, looked at last thing before the file gets its name. onWrite runs when the
 * whole text is on the disk and only its name is left to give, so what it records is not recorded for a save that is refused.
 * Should the name fail all the same, the answer ends with the words onWrite gave: what is recorded by then stays.
 */
function writeNew(file: string, design: Design, mine: () => boolean, onWrite?: () => string): void {
  const text = JSON.stringify(design, null, 2) + "\n";
  if (text.includes(EM_DASH)) throw new Refusal(`The design has an em dash in it; the house rule is never to use one. Use a plain hyphen instead.`);
  allowedOut(file);
  const there = () => new Refusal(`"${file}" already exists. A version is never written over: give --out a new file name, or --version a new version.`);
  if (fs.statSync(file, { throwIfNoEntry: false })) throw there(); // a name the disk cannot take (too long) stops here too, before the record
  versionFree(design);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  clearSpares(path.dirname(file));
  const beside = path.join(path.dirname(file), `${randomUUID()}.tmp`);
  let kept = "";
  try {
    fs.writeFileSync(beside, text, { encoding: "utf8", flag: "wx", flush: true });
    if (fs.readFileSync(beside, "utf8") !== text) throw new Error(`"${file}" did not read back as it was written. Check the drive before using it.`);
    if (!mine()) throw new Refusal(`Another save for "${jobName(design)}" went ahead while this one was stopped. Nothing was written. Try again.`);
    kept = onWrite?.() ?? "";
    // A link, not a rename: a rename would replace a file another save put there a moment ago.
    try { fs.linkSync(beside, file); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
      fs.copyFileSync(beside, file, fs.constants.COPYFILE_EXCL); // a disk that has no links (a USB stick)
    }
  } catch (e) {
    const no = (e as NodeJS.ErrnoException).code === "EEXIST" ? there() : e as Error;
    if (kept) no.message = `${no.message.replace(/\.$/, "")}. ${kept}`;
    throw no;
  } finally {
    try { fs.rmSync(beside, { force: true }); } catch { /* a spare copy, never listed; the design itself is in place or refused */ }
  }
}

/** The next version in the job's own style: the last number goes up by one (v1 to v2, v1 r2 to v1 r3, Rev5 to Rev6). */
export function nextVersion(v: string): string {
  const m = v.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) throw new Refusal(`"${v}" has no number to count up from: give the new version with --version.`);
  return `${m[1]}${Number(m[2]) + 1}${m[3]}`;
}

/** A typed length by the one rule (typedSize); the words for what is no length at all are the caller's. */
function typedLength(text: string, label: string, not: string): number {
  try { return typedInches(text, label); } catch (e) { throw e instanceof PrecisionRefusal ? e : new Refusal(not); }
}

/** name=value pairs, read the way the template's parameter list says. */
function readParams(t: TemplateInfo, pairs: string[], sizes: readonly NamedSize[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    if (eq <= 0) throw new Refusal(`Give each change as name=value (for example foot_h=26), not "${pair}".`);
    const name = pair.slice(0, eq).trim(), raw = pair.slice(eq + 1).trim();
    const p = t.params.find((x) => x.name === name);
    if (!p && t.notYet && Object.hasOwn(t.notYet, name)) throw new Refusal(t.notYet[name]!);
    if (!p) throw new Refusal(`The ${t.title.toLowerCase()} has no setting called "${shortened(name)}". Its settings: ${t.params.map((x) => x.name).join(", ")}. See "ivaldi templates ${t.id}".`);
    if (name in out) throw new Refusal(`"${name}" is given twice; give it once.`);
    if (p.kind === "inches") {
      const names = formulaNames(raw);
      const known = names.length && names.every(n => sizes.some(s => s.name.toLowerCase() === n.toLowerCase()));
      out[name] = known ? typedSize(raw, `${name}=`) : typedLength(raw, `${name}=`, `"${name}" must be a length in inches, like 24, 24-1/2 or 24.5, not "${raw}".`);
    } else if (p.kind === "count") {
      if (!/^\d+$/.test(raw)) throw new Refusal(`"${name}" must be a whole number, not "${raw}".`);
      out[name] = Number(raw);
    } else if (p.kind === "list") {
      const v = typedList(raw, name);
      if (!Array.isArray(v)) throw new Refusal(`"${name}" must be a list written as JSON, like ${name === "bays" ? '[{ "w": 12.5 }, { "w": 18 }]' : "[11.25, 28.5, 45.75]"}, not "${raw}". ${LIST_HINT} See "ivaldi templates ${t.id}".`);
      out[name] = v;
    } else if (p.kind === "settings") {
      const v = typedList(raw, name);
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Refusal(`"${name}" is a group of settings written as JSON, like { "d": 7, "h": 84, "shelves": [52.5, 67.5] }, not "${raw}". ${LIST_HINT} See "ivaldi templates ${t.id}".`);
      out[name] = v;
    } else if (p.kind === "yes/no" || p.kind === "yes/no/list") {
      const yes = /^(yes|y|true)$/i.test(raw), no = /^(no|n|false)$/i.test(raw);
      let list: unknown;
      if (p.kind === "yes/no/list" && raw.startsWith("[")) { try { list = JSON.parse(raw); } catch { list = undefined; } }
      // A list goes to the template as it is: the template refuses, in its own words, anything in it that it does not take.
      if (Array.isArray(list)) out[name] = list;
      else if (!yes && !no) throw new Refusal(`"${name}" is yes or no${p.kind === "yes/no/list" ? ", or a list written as JSON, like [3, 4]," : ""} not "${raw}".`);
      else out[name] = yes;
    } else out[name] = raw; // the template itself refuses a value it does not allow, naming the choices
  }
  return out;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const label = (d: Design) => `${d.customer} - ${d.item} ${d.version}`;
const ident = (d: Design) => ({ customer: d.customer, job: d.job, item: d.item, version: d.version, template: d.template, qty: d.qty });

/** The steps of a design that are not built, as the screen's timeline marks them: nothing made from it is whole. The solid modeller looks on the way. */
const stuckIn = async (design: Design): Promise<StepInfo[]> => (await lookOver(design)).notBuilt;
const stuckJSON = (stuck: StepInfo[]) => (stuck.length ? { notBuilt: stuck } : {});
const notFinished = (stuck: StepInfo[]) => (stuck.length ? [`  ${stepWords.unfinished}: ${stuckText(stuck)}`, ...stuckLines(stuck)] : []);

async function checked(design: Design) {
  const b = buildAround(checkKept(design));
  const stuck = await stuckIn(design); // the solid modeller looks first: the checks are plain arithmetic, and read what it found (step 2.8c)
  const checks = [...runChecks(b.parts, intentOf(b.design)), ...stepChecks(b.steps)]; // a turned-off or broken step is named (D6)
  const { bad, notCovered } = fails(checks), left = solidsNotChecked(solidsWith(b.parts));
  // With a solid the checks do not cover, a design that fails nothing is incomplete, never a pass (PLAN.md 2.8a).
  return { b, checks, bad, ...(notCovered ? { notCovered } : {}), left, stuck, result: bad.length ? "fail" as const : notCovered?.length || left.names.length ? "incomplete" as const : "pass" as const };
}
type Left = ReturnType<typeof solidsNotChecked>;
const checkJSON = (c: { result: string; bad: Check[]; notCovered?: Check[]; left: Left }) => ({ result: c.result, failed: c.bad, ...(c.notCovered ? { notCovered: c.notCovered } : {}), ...(c.left.names.length ? { notChecked: c.left.names, whyNotChecked: c.left.why } : {}) });
/** The checks a shop's own rules could not answer, by name. */
const notCoveredText = (cs: Check[] = []) => (cs.length ? `NOT COVERED: ${cs.map((c) => `${c.rule} ${c.name}`).join(", ")}` : "");
const checkSummary = ({ checks, bad, notCovered, left: { names, why } }: { checks: Check[]; bad: Check[]; notCovered?: Check[]; left: Left }) => {
  const left = names.length ? solidsNotCheckedNamed(names, why) : "";
  if (notCovered) {
    const n = (s: string) => checks.filter((c) => verdict(c) === s).length, counts = `(${n("pass")} PASS, ${n("not covered")} NOT COVERED)`;
    const waits = [notCoveredText(notCovered), left].filter(Boolean).join("; ");
    if (bad.length) return `FAIL: ${bad.map((c) => `${c.rule} ${c.name}`).join(", ")}${waits && `; ${waits}`} ${counts}`;
    return waits ? `NOT ALL CHECKED: ${waits}; the rest has no failures ${counts}` : `PASS: nothing fails ${counts}`;
  }
  if (bad.length) return `FAIL: ${bad.map((c) => `${c.rule} ${c.name} (${c.state})`).join(", ")}${left && `; ${left}`}`;
  const n = (s: string) => checks.filter((c) => c.state === s).length;
  if (left) return `NOT ALL CHECKED: ${left}; the rest has no failures (${n("PASS")} PASS, ${n("N/A")} N/A)`;
  return `PASS: every check passes (${n("PASS")} PASS, ${n("N/A")} N/A)`;
};
/** Every part, the modelled solids with them (step 2.8b): asked after solidsLeftOut, which has the kernel measure them. */
const totalWeight = (ps: Part[]) => ps.reduce((n, p) => n + weight(p), 0) + solidsWeight(solidsWith(ps));
/** The solids nobody can weigh, and why. */
const notWeighed = (ps: Part[]) => solidsWith(ps).filter((s) => s.weightLb === null).map(({ name, why }) => ({ name, why }));
/** The whole weight as data: null while any solid's is not known, never a sum that leaves it out, with which and why. */
const weightData = (ps: Part[]) => { const none = notWeighed(ps); return none.length ? { weightLb: null, notWeighed: none } : { weightLb: totalWeight(ps) }; };
const partCount = (ps: Part[]) => ps.length + countSolids(solidsWith(ps));
const covers = (ps: Part[]) => weightCovers(solidsWith(ps));
const coversNote = (ps: Part[]) => WEIGHT_NOTE.replace(WEIGHT_COVERS, covers(ps));
const lbText = (ps: Part[]) => `${weightText(totalWeight(ps), solidsWith(ps))} (${covers(ps)})`;

/** The overall size of the parts that have one, null for none: X length, Y depth, Z height. */
function overallOf(ps: Part[]): { x: number; y: number; z: number; text: string } | null {
  const boxes = [...ps.filter(isSolid).map((p) => worldBox(p)), ...solidsWith(ps).flatMap((s) => (s.box ? [s.box] : []))];
  if (!boxes.length) return null;
  const [x, y, z] = [0, 2, 4].map((i) => r4(Math.max(...boxes.map((b) => b[i + 1]!)) - Math.min(...boxes.map((b) => b[i]!)))) as [number, number, number];
  return { x, y, z, text: `${fraction(x)} x ${fraction(y)} x ${fraction(z)}` };
}

// ---- commands

function help(a: Args): Answer {
  const [name] = positional(a, 0, 1);
  if (name === undefined) {
    const text = guide();
    return { json: { guide: text, commands: Object.entries(COMMANDS).map(([n, i]) => ({ name: n, summary: i.summary, usage: i.usage, details: i.details, examples: i.examples })) }, text };
  }
  mustBeCommand(name);
  const i = COMMANDS[name]!;
  const text = commandGuide(name);
  return { json: { name, summary: i.summary, usage: i.usage, details: i.details, examples: i.examples, guide: text }, text };
}

function templates(a: Args): Answer {
  const [one] = positional(a, 0, 1);
  const list = one === undefined ? describeTemplates() : [describeTemplate(resolveTemplate(one))];
  const text = list.map((t) => {
    const sizes = Object.entries(t.sizes).map(([k, s]) => `${k} (${fraction(s.W)} x ${fraction(s.L)}, ${s.mattress})`).join(", ");
    const rows = t.params.map((p) => {
      const show = (x: unknown) => (p.kind === "inches" && typeof x === "number" ? fraction(x) : String(x));
      // A setting with no default says so; what happens when it is left out is in its words on the next line.
      const def = p.required ? "required" : p.defaultBySize
        ? `default ${Object.entries(p.defaultBySize).map(([k, x]) => `${k} ${show(x)}`).join(", ")}` : p.default === undefined ? "no default" : `default ${show(p.default)}`;
      const allowed = p.allowed ? `; one of ${p.allowed.join(", ")}` : "";
      // At least one space after the kind: "settings" and "yes/no/list" are as wide as the column or wider.
      return `  ${p.name.padEnd(12)}${`${p.kind} `.padEnd(8)}${def}${allowed}\n  ${"".padEnd(20)}${p.about}`;
    });
    const notYet = Object.entries(t.notYet ?? {}).map(([k, why]) => `${k} (${why})`);
    return [`${t.id}  ${t.title}`, `  ${t.about}`, ...(sizes ? [`  Sizes: ${sizes}`] : []), ...rows,
      ...(t.params.some(p => p.kind === "list" || p.kind === "settings") ? [`  ${LIST_HINT}`] : []),
      ...(notYet.length ? [`  Not built yet: ${notYet.join("; ")}`] : [])].join("\n");
  }).join("\n\n");
  return { json: { templates: list }, text };
}

async function newDesign(a: Args): Promise<Answer> {
  const [typed] = positional(a, 1, 1);
  const text = (k: string) => {
    const v = a.opt[k]?.trim();
    if (!v) throw new Refusal(`Give ${k} "...": a new design needs its customer, job and item.\n${usage(a)}`);
    return v;
  };
  const customer = text("--customer"), job = text("--job"), item = text("--item");
  const w = who(a);
  const template = resolveTemplate(typed!);
  const params = readParams(describeTemplate(template), a.many["--param"] ?? []);
  const qtyText = a.opt["--qty"] ?? "1";
  if (!/^\d+$/.test(qtyText) || Number(qtyText) < 1) throw new Refusal(`--qty must be a whole number, 1 or more, not "${qtyText}".`);
  const design: Design = {
    schema: SCHEMA, customer, job, item, version: a.opt["--version"]?.trim() || "v1", qty: Number(qtyText), template, params, overrides: [],
    ...(a.opt["--source"] ? { source: { dimensions: a.opt["--source"] } } : {}),
  };
  const c = await checked(design); // a design the template refuses is never written
  const file = path.resolve(a.opt["--out"] ?? path.join(designFolder(design), fileName(design)));
  const backup = oneAtATime(jobName(design), (mine) => {
    writeNew(file, design, mine);
    return recordWritten(file, design, () => { recordDesign(design, w); recordCheck(design, w.by); });
  });
  const lb = totalWeight(c.b.parts);
  return {
    exit: c.bad.length || c.notCovered?.length || !backup.ok ? 1 : 0,
    json: { file, design, parts: partCount(c.b.parts), weightLb: lb, weightNote: WEIGHT_NOTE, check: checkJSON(c), job: jobName(design), backup },
    text: [`Wrote ${file}`, `  ${label(design)} (${template}): ${partCount(c.b.parts)} parts, ${lbText(c.b.parts)}. Checks ${checkSummary(c)}.`,
      `  Recorded in the job record for "${jobName(design)}", by ${w.by}: ${w.why}`, `  ${backupText(backup)}`].join("\n"),
  };
}

async function set(a: Args): Promise<Answer> {
  if (a.pos.length < 1) throw new Refusal(usage(a));
  const [file, ...pairs] = a.pos;
  const w = who(a);
  const old = openUnfinished(file!);
  const t = describeTemplate(resolveTemplate(old.template));
  const given = readParams(t, [...pairs, ...(a.many["--param"] ?? [])], old.sizes);
  const materials = a.many["--material"] ?? [];
  if (Object.keys(given).length === 0 && !materials.length) throw new Refusal(`Say what to change, as name=value (for example foot_h=26).\n${usage(a)}`);
  const there = materials.length ? await solidsLeftOut(old) : [];
  // On top of the solved drawing, so a material pick does not carry an arc's old points on.
  const solved = (await solvedDrawing(old)) as DrawnStep[] | undefined;
  const drawn = materials.reduce<DrawnStep[] | undefined>((list, m) => {
    const at = m.lastIndexOf("=");
    if (at < 1) throw new Refusal(`--material is a solid and what it is made of, like "Block=aluminum", not "${m}".`);
    return withMaterial(list ?? [], there, m.slice(0, at).trim(), m.slice(at + 1).trim());
  }, materials.length ? solved ?? old.drawn ?? [] : solved);
  const out = a.opt["--out"];
  return saveVersion(old, given, w, { folder: path.dirname(path.resolve(out ?? file!)), ...(out ? { out } : {}), ...(a.opt["--version"]?.trim() ? { version: a.opt["--version"].trim() } : {}) }, drawn);
}

/**
 * The next version of a design with some settings changed: written as a new file and recorded in the job record with
 * who and why. "ivaldi set" and the app's Save (UI step 2, 11 Dec 2026) both come here, so the two can never differ.
 * folder: where the new file goes (and where a version already taken is looked for); out: its exact name, if given.
 */
/**
 * drawn: the design's whole list of drawn plates after the change (END-RESULT step 1), or undefined to keep them as they
 * are. A plate added or taken out is a change, said by its name.
 * first: the change is saved as old's own version, the first of its item in the job (QA 12 Dec 2026, BUG-10, Dave: "yes
 * new design starts at v1"): a design started from scratch, or a house template given its customer, job and item. Nothing
 * is recorded before it, and an item that already has a version in the job record is refused with nothing written.
 * taken: the words that refuse a first version whose name is in use, unless what is there is this very design.
 * removal: explicit removal of optional overrides from the source, applied together with all other changes.
 */
export async function saveVersion(old: Design, given: Record<string, unknown>, w: { by: string; why: string },
  where: { folder: string; out?: string; version?: string; first?: boolean; taken?: string; onWrite?: () => void }, drawn?: unknown, sizes?: NamedSize[],
  removal?: { removeParams: unknown },
): Promise<Answer> {
  const removals = new Set<string>();
  if (removal) {
    if (where.first) throw new Refusal("An override can only be removed when saving a new version of an existing design.");
    const keys = removal.removeParams;
    if (!Array.isArray(keys) || !keys.length) throw new Refusal('"removeParams" must be a nonempty list of optional settings to remove.');
    old = checkKept(old);
    for (const field of ["clearedParams", "removeParams"]) {
      if (Object.hasOwn(old, field) || Object.hasOwn(old.params, field)) {
        throw new Refusal(`"${field}" is reserved for override removal requests or browser drafts and cannot appear on the source design.`);
      }
    }
    if (w.by.trim().includes(EM_DASH) || w.why.trim().includes(EM_DASH)) {
      throw new Refusal("The journal follows the house rule: no em dash. Use a plain hyphen instead.");
    }
    const template = describeTemplate(old.template);
    for (const key of keys) {
      if (typeof key !== "string" || !key || key === "prototype" || Object.hasOwn(Object.prototype, key)) {
        throw new Refusal('"removeParams" must contain only valid setting names.');
      }
      if (!template.params.some((p) => p.name === key && p.required === false) || !Object.hasOwn(old.params, key) || old.params[key] === undefined) {
        throw new Refusal(`"${key}" is not an optional override on the source design.`);
      }
      if (removals.has(key) || Object.hasOwn(given, key)) throw new Refusal(`"${key}" may only be changed or removed once.`);
      removals.add(key);
    }
  }
  const changes: { param: string; from?: unknown; to?: unknown }[] = [];
  const same: string[] = [];
  for (const [k, v] of Object.entries(given)) {
    if (JSON.stringify(old.params[k]) === JSON.stringify(v)) same.push(`${k} is already ${String(v)}`);
    else changes.push({ param: k, ...(k in old.params ? { from: old.params[k] } : {}), to: v });
  }
  const drawnSaid: string[] = [];
  const params = { ...old.params, ...given };
  for (const key of removals) {
    delete params[key];
    changes.push({ param: key, from: old.params[key] });
  }
  let nextDrawn = old.drawn;
  if (drawn !== undefined) {
    // Check dimensions with the proposed settings and named sizes, and keep the expressions as entered.
    const list = checkKept({ ...old, params, drawn, sizes: sizes === undefined ? old.sizes : sizes }).drawn!;
    const was = old.drawn ?? [];
    if (JSON.stringify(was) === JSON.stringify(list)) same.push(list.length ? `the ${list.length} drawn part${list.length === 1 ? " is" : "s are"} the same` : "nothing is drawn");
    else {
      const key = (d: DrawnStep) => JSON.stringify(d);
      const wasNames = new Map(was.map((d) => [d.name, key(d)]));
      const nowNames = new Map(list.map((d) => [d.name, key(d)]));
      for (const d of list) drawnSaid.push(!wasNames.has(d.name) ? `${d.name} added` : wasNames.get(d.name) !== key(d) ? `${d.name} changed` : "");
      for (const d of was) if (!nowNames.has(d.name)) drawnSaid.push(`${d.name} taken out`);
      changes.push({ param: "drawn", from: was, to: list });
      nextDrawn = list;
    }
  }
  let nextSizes = old.sizes;
  if (sizes !== undefined) {
    if (!Array.isArray(sizes) || !sizes.every((x) => x && typeof x === "object")) throw new Refusal(`"sizes" must be a list of named sizes.`);
    if (JSON.stringify(old.sizes ?? []) === JSON.stringify(sizes)) same.push("the named sizes are the same");
    else { drawnSaid.push(`named sizes now ${sizes.map((x) => `${x.name} = ${x.value}`).join(", ") || "none"}`); changes.push({ param: "sizes", from: old.sizes ?? [], to: sizes }); nextSizes = sizes; }
  }
  if (changes.length === 0) throw new Refusal(`Nothing changes: ${same.join(", ")}.`);
  const { drawn: _old, sizes: _sizes, ...rest } = old;
  const draft: Design = { ...rest, params, ...(nextDrawn?.length ? { drawn: nextDrawn } : {}), ...(nextSizes?.length ? { sizes: nextSizes } : {}) };
  checkRange(old, draft);
  if (draft.drawn?.some(s => s.kind === "shell" && !s.off)) checkSavedShells(walk(checkKept(draft)).drawn);
  const c = await checked(draft); // a change the template refuses writes nothing
  const first = where.first === true, job = jobName(old);
  // From looking for the version to the end of the record, one save at a time for a job, in this program or another, and nothing waits (E22).
  let twins = "";
  const { again, version, next, out, arcs, known, backup } = oneAtATime(job, (mine) => {
    const again = where.out || where.version ? undefined : savedAlready(old, draft, where.folder, first);
    const version = again ?? (first ? old.version : where.version || freeVersion(old, where.folder));
    if (!first && version === old.version) throw new Refusal(`The new version must have a new name, not "${version}" again.`);
    if (first && !again) {
      if (where.taken) throw new Refusal(where.taken);
      const had = versions(jobName(old), old.item);
      if (had.length) throw new Refusal(`${old.item} already has ${had.map((e) => e.version).join(", ")} in the job record for "${jobName(old)}", so this cannot be its first version. Nothing was written. Open the latest, or give the new one its own item name.`);
    }
    const next: Design = { ...draft, version };
    const out = path.resolve(where.out ?? path.join(where.folder, fileName(next)));
    const sourceWho = { by: w.by, why: beforeWords(version) };
    // What the job record would refuse is refused here, before the design is written.
    const check = preflightVersionRecords(first ? next : old, next, w, sourceWho);
    const arcs = arcsMoved(old, next); // before the write: a fault here must leave nothing written
    if (!again) {
      writeNew(out, next, mine, () => { const kept = first ? "" : recordFound(old, next, where.folder, w.by); where.onWrite?.(); return kept; });
    }
    // The version it came from goes in the record first, if it is not there yet (a first version comes from none).
    const kept = (kind: Entry["kind"], d: Design) => readJournal(job).entries.some((e) => e.kind === kind && e.item === d.item && entryMark(e) === hashOf(d));
    const known = !!again && kept("design", next);
    const backup = recordWritten(out, next, () => {
      if (!first && (!known || cameFrom(next, old))) twins = recordSource(old, version, w.by); // nothing is said of a source the record does not know
      if (!known) recordDesign(next, w, undefined, first ? undefined : old);
      if (!again || !kept("check", next)) record(check);
    });
    return { again, version, next, out, arcs, known, backup };
  });
  // Each change by its path, as compare names them: a list or a group of settings shows the entries that changed (bays[0].w), not the whole list.
  const show = (x: unknown) => (typeof x === "number" ? fraction(x) : typeof x === "string" ? x : JSON.stringify(x));
  const said = designChanges(old, next).filter((x) => x.path.startsWith("params.")).map((x) => {
    const at = x.path.slice("params.".length);
    const [from, to] = apart(x.from, x.to, show);
    return `${at} ${"from" in x ? from : /[.[]/.test(at) ? "(none)" : "(default)"} -> ${"to" in x ? to : "(removed)"}`;
  });
  const drawnLine = drawnSaid.filter(Boolean);
  if (drawnLine.length) said.push(`drawn: ${drawnLine.join(", ")}`);
  return {
    exit: c.bad.length || c.notCovered?.length || c.stuck.length || !backup.ok ? 1 : 0,
    json: { file: out, ...(first ? {} : { from: old.version }), version, changes, ...(known ? { already: true } : {}), ...(arcs.length ? { arcs } : {}), ...(twins ? { sameVersion: twins } : {}), design: next, parts: partCount(c.b.parts), ...stuckJSON(c.stuck), check: checkJSON(c), job, backup },
    text: [again ? `Already saved as ${out}: nothing changed since, so no second copy was made.` : `Wrote ${out}`, `  ${label(next)}, ${first ? "its first version" : `from ${old.version}`}: ${said.join(", ")}`, ...arcs.map((x) => `  ${x}`), ...(twins ? [`  ${twins}`] : []),
      `  ${partCount(c.b.parts)} parts, ${lbText(c.b.parts)}. Checks ${checkSummary(c)}.`, ...notFinished(c.stuck),
      known ? `  Already in the job record for "${job}".` : `  Recorded in the job record for "${job}", by ${w.by}: ${w.why}`, `  ${backupText(backup)}`].join("\n"),
  };
}

async function check(a: Args): Promise<Answer> {
  const [file] = positional(a, 1, 1);
  const d = openUnfinished(file!);
  const c = await checked(d);
  // The kernel, only for a design with a solid: it knows when a Combine did not work and its tool is still there.
  const w = Math.max(...c.checks.map((x) => x.rule.length));
  const own = activeRules() !== GERARDEN;
  const lines = own ? c.checks.map((x) => `  ${verdict(x).toUpperCase().padEnd("NOT COVERED".length)}  ${x.rule.padEnd(w)}  ${x.name}: ${verdict(x) === "not covered" ? x.measured.replace(/^not covered: /, "") : `measured ${x.measured}`}${x.expected ? `; expected ${x.expected}` : ""}${x.parts?.length ? `; parts: ${x.parts.join(", ")}` : ""}`) : c.checks.map((x) => `  ${x.state.padEnd(4)}  ${x.rule.padEnd(w)}  ${x.name}: measured ${x.measured}${x.expected ? `; expected ${x.expected}` : ""}${x.parts?.length ? `; parts: ${x.parts.join(", ")}` : ""}`);
  return {
    exit: c.result === "pass" ? 0 : 1,
    json: { design: ident(d), parts: partCount(c.b.parts), ...weightData(c.b.parts), ...stuckJSON(c.stuck), checks: own ? c.checks.map((x) => ({ ...x, verdict: verdict(x) })) : c.checks, ...checkJSON(c) },
    text: [`${label(d)} (${d.template}): ${partCount(c.b.parts)} parts, ${lbText(c.b.parts)}. ${checkSummary(c)}.`, ...notFinished(c.stuck), ...lines].join("\n"),
  };
}

function table(rows: string[][]): string[] {
  const w = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)));
  return rows.map((r) => "  " + r.map((c, i) => c.padEnd(w[i]!)).join("  ").trimEnd());
}

async function cutlistCmd(a: Args): Promise<Answer> {
  const [file] = positional(a, 1, 1);
  const d = openUnfinished(file!), stuck = await stuckIn(d);
  const ps = buildAround(d).parts, cl = cutList(ps);
  const out: string[] = [`${label(d)}: cut list for one piece (build qty ${d.qty})`, ...notFinished(stuck)];
  const section = (title: string, head: string[], rows: string[][]) => { if (rows.length) out.push("", title, ...table([head, ...rows])); };
  const steel = (l: typeof cl.steel) => l.map((x) => [String(x.qty), x.member, x.lengthText, x.cut, x.where]);
  section("Steel (saw)", ["QTY", "MEMBER", "LENGTH (LP)", "CUT", "WHERE"], steel(cl.steel));
  section("Laser", ["QTY", "MATERIAL", "SIZE", "HOLES", "WHERE"], cl.laser.map((x) => [String(x.qty), x.material, x.sizeText, String(x.holes), x.where]));
  section("Straps (from the strap blank)", ["QTY", "MEMBER", "LENGTH", "CUT", "WHERE"], steel(cl.straps));
  section("Slide plates (one to a Blum mount blank)", ["QTY", "MEMBER", "LENGTH", "WHERE"], cl.slidePlates.map((x) => [String(x.qty), x.member, x.lengthText, x.where]));
  section("Wood", ["QTY", "PART", "SIZE", "WHERE"], cl.wood.map((x) => [String(x.qty), x.part, x.sizeText, x.where]));
  section("Drawer boxes (Brandon orders W x D x H)", ["BOX", "WHERE"], cl.drawerBoxes.map((x) => [x.line, x.where]));
  section("Hardware", ["QTY", "ITEM", "ORDERED BY", "WHERE"], cl.hardware.map((x) => [String(x.qty), x.item, x.orderedBy, x.where]));
  const solids = (cl.solids ?? []).filter((s) => !s.bought), others = ps.some((p) => !isWeighed(p));
  section("Modelled solids", ["PART", "SIZE", "MATERIAL", "WEIGHT", "HOW IT IS MADE"], solids.map((s) => [s.name, s.sizeText, s.material, s.weightLb === null ? s.why! : `${s.weightLb.toFixed(2)} lb`, madeText(s.made)]));
  out.push("", `${weightLine(cl.weightLb, cl.solids)}, ${covers(ps)}${solids.length === (cl.solids ?? []).length ? " (bought items are not weighed)" : others ? " (other bought items are not weighed)" : ""}`);
  return { exit: stuck.length ? 1 : 0, json: { design: ident(d), ...stuckJSON(stuck), cutList: { ...cl, ...weightData(ps) }, weightNote: coversNote(ps) }, text: out.join("\n") };
}


async function parts(a: Args): Promise<Answer> {
  const [file] = positional(a, 1, 1);
  const d = openUnfinished(file!), stuck = await stuckIn(d);
  const ps = buildAround(d).parts, solids = solidsWith(ps);
  const overall = overallOf(ps);
  const list = ps.map((p) => ({
    id: p.id, name: p.name, role: p.role, assembly: p.assembly, shape: p.shape, stock: p.stock, process: p.process, finish: p.finish,
    // A bought item has no sourced weight (M17): null, never a guessed 0.
    orderedBy: p.orderedBy, where: p.where, weightLb: isWeighed(p) ? r4(weight(p)) : null, ...(isSolid(p) ? { box: worldBox(p).map(r4) } : { qty: p.qty }),
  }));
  const w = Math.max(0, ...[...list, ...solids].map((p) => p.name.length));
  return {
    exit: stuck.length ? 1 : 0,
    json: { design: ident(d), ...stuckJSON(stuck), count: partCount(ps), ...weightData(ps), weightNote: coversNote(ps), overall, parts: [...list, ...solids.map(({ check: _, ...s }) => ({ ...s, shape: s.bought ? "bought" : "solid" }))] },
    text: [`${label(d)}: ${partCount(ps)} parts, ${lbText(ps)}${overall ? `, overall ${overall.text} (X x Y x Z)` : ""}`, ...notFinished(stuck),
      ...list.map((p) => `  ${p.id.padEnd(5)} ${p.name.padEnd(w)}  ${p.stock}, ${p.weightLb === null ? "not weighed (bought)" : `${p.weightLb.toFixed(2)} lb`}`),
      ...solids.map((s) => `  ${s.bought ? "bought" : "solid"} ${s.name.padEnd(w)}  ${s.sizeText ? `${s.sizeText} ` : ""}${s.bought?.name ?? s.material}, ${s.weightLb === null ? `not weighed (${s.why})` : `${s.weightLb.toFixed(2)} lb`}`)].join("\n"),
  };
}

async function price(a: Args): Promise<Answer> {
  const [arg] = positional(a, 1, 1);
  const { file, qty } = splitPiece(arg!);
  const d = readDesign(file);
  buildDesign(d); // a refusal in plain words before any pricing
  const left = await onlyIfBuilt(d);
  // Loaded here and only here, so no other command can carry money.
  const pricing = await import("@gerarden-cad/pricing");
  const priced = pricing.priceDesign(qty ? { ...d, qty } : d, undefined, [...left, ...activeBought(d.drawn).map((b) => b.name)]); // no rate is known for a bought part
  // Exit 1 while a rate is missing or a solid is not priced: done, but there is no total to give (QA M11).
  return { exit: priced.complete ? 0 : 1, json: { internal: "INTERNAL: cost, price and margin. Never send to a customer.", design: ident(d), priced }, text: pricing.priceText(priced) };
}

// ---- the job record

// Each change in words (changeText) comes from the job record's own module, so "ivaldi history", compare and
// node tools/record.ts history say a change the same way (QA R-06).
const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

/** An entry without the whole design or every check in it: what an agent reads. */
function brief(e: Entry): Record<string, unknown> {
  const { design: _d, checks: _c, notes: _n, ...data } = (e.data ?? {}) as Record<string, unknown>;
  return { at: e.at, kind: e.kind, job: e.job, item: e.item, version: e.version, by: e.by, why: e.why, ...data };
}

function summary(e: Entry): string {
  const d = (e.data ?? {}) as Record<string, unknown>;
  const changes = (d.changes as Change[] | undefined) ?? [];
  const listed = changes.map(changeText).join(", ");
  switch (e.kind) {
    case "design": return "changes" in d ? listed || "no change" : "first version";
    case "check": {
      const left = [notCoveredText(d.notCovered as Check[] | undefined), d.notChecked ? solidsNotCheckedNamed(d.notChecked as string[], d.whyNotChecked as Record<string, string> | undefined) : ""].filter(Boolean).join("; ");
      return d.result === "fail" ? `FAIL: ${d.refusal ?? (d.failed as Check[]).map((c) => `${c.rule} ${c.name}`).join(", ")}${left && `; ${left}`}`
        : `${String(d.result).toUpperCase()}, ${d.parts} parts${left && `, ${left}`}`;
    }
    case "output": return `${(d.files as unknown[]).length} files`;
    case "approval": return [d.set ? `set "${d.set}"` : "approved", listed].filter(Boolean).join("; ");
    default: return "since" in d ? listed || `no change since ${d.since}` : "first recorded version";
  }
}

async function recordCmd(a: Args): Promise<Answer> {
  const KINDS = ["design", "correction", "customer-change", "approval"];
  const [kind, file] = a.pos;
  if (kind === "backup") {
    positional(a, 1, 1);
    const to = backupDir(dataDir());
    if (!to) return { json: { copied: 0, to: null }, text: "This data folder has no backup folder (IVALDI_BACKUP is off, or IVALDI_DATA points elsewhere). Nothing copied." };
    const r = backupAll(dataDir(), to);
    return { exit: r.failed.length ? 1 : 0, json: { copied: r.copied, files: r.files, to, failed: r.failed }, text: [`Copied ${r.copied} job record${r.copied === 1 ? "" : "s"}${r.files ? ` and ${r.files} file${r.files === 1 ? "" : "s"} opened from outside` : ""} to ${to}.`, ...r.failed].join("\n") };
  }
  if (kind !== undefined && !KINDS.includes(kind)) throw new Refusal(`"${kind}" is not something ivaldi records. Kinds: ${KINDS.join(", ")}, or backup.`);
  positional(a, 2, 2);
  const w = who(a);
  const design = readDesign(file!);
  // An approval lets the design out. The other kinds keep what happened, also to one that is not finished, with its check.
  await (kind === "approval" ? onlyIfBuilt : solidsLeftOut)(design);
  const { value: { r, entry, chk }, backup } = recording(() => {
    const r = recordDesign(design, w);
    const entry = kind === "design" ? r.entry
      : recordChange(kind as "correction" | "customer-change" | "approval", design, { ...w, ...(a.opt["--set"] ? { set: a.opt["--set"] } : {}) });
    return { r, entry, chk: r.recorded ? recordCheck(design, w.by) : undefined };
  });
  const text = kind === "design" && !r.recorded
    ? `Already recorded: ${entry.item} ${entry.version} on ${new Date(entry.at).toLocaleString("en-US")}. Nothing written.`
    : `Recorded ${entry.kind} for ${entry.item} ${entry.version} in "${entry.job}" (${summary(entry)}).`;
  return {
    exit: backup.ok ? 0 : 1,
    json: { entry: brief(entry), designRecorded: r.recorded, ...(chk ? { check: brief(chk) } : {}), backup },
    text: text + (chk ? `\nCheck: ${summary(chk)}.` : "") + `\n${backupText(backup)}`,
  };
}

/** The backup line of every answer that records (QA 2026-12-09, M4): a miss is said, never hidden. */
function backupText(b: Backup): string {
  return b.ok ? `Backup: ${b.message}`
    : `BACKUP MISSED: ${b.message} The entry is kept on this PC; run "ivaldi record backup" once the backup folder can be reached, and tell Dave if it keeps missing.`;
}

function historyCmd(a: Args): Answer {
  const [target] = positional(a, 1, 1);
  const job = target!.toLowerCase().endsWith(".json") ? jobName(readDesign(target!)) : target!;
  // A line that does not read is named and skipped, and an edit after the fact is said (QA 2026-12-09, M2 and M3).
  const { entries: h, bad, chain } = readJournal(job);
  const warn = [...bad.map((b) => `  NOT READ: ${b.message}`), ...(chain.ok ? [] : [`  CHANGED: ${chain.message}`])];
  const text = h.length
    ? [`${job}: ${h.length} entr${h.length === 1 ? "y" : "ies"}`, ...h.map((e) => `  ${new Date(e.at).toLocaleString("en-US")}  ${e.kind.padEnd(15)} ${e.item} ${e.version}  by ${e.by}: ${e.why}  (${summary(e)})`), ...warn].join("\n")
    : [`Nothing recorded for "${job}".`, ...warn].join("\n");
  return { exit: warn.length ? 1 : 0, json: { job, entries: h.map(brief), bad, chain }, text };
}

// ---- the tools: shop files (renders are made here, below)

interface Tool { code: number; out: string; err: string }
/** The most a tool may print before it is stopped, as for the command line's own run of it. */
const TOOL_OUTPUT = 256 * 2 ** 20;
/** How a tool is started: while a shop's own rules are held it reads the same set first, so its files are made by them. */
function started(script: string, args: string[], env: NodeJS.ProcessEnv): { args: string[]; env: NodeJS.ProcessEnv } {
  const set = activeRules(), all = [path.join(ROOT, "tools", script), ...args];
  return set === GERARDEN ? { args: all, env } : { args: ["--import", import.meta.resolve("@gerarden-cad/core/rules/told"), ...all], env: { ...env, ...toTell(dataDir(), set) } };
}
function tool(script: string, args: string[]): Tool {
  const start = started(script, args, process.env);
  const r = spawnSync(process.execPath, start.args, { encoding: "utf8", env: start.env, maxBuffer: TOOL_OUTPUT });
  if (r.error) throw r.error;
  return toolSaid(script, { code: r.status ?? 1, out: r.stdout, err: r.stderr });
}
/**
 * The same tool, waited for without holding up this program (the app's server goes on answering while it runs:
 * security review 2026-12-12, finding 6). Its words, refusals and failures read exactly as tool() reads them.
 */
function toolAsync(script: string, args: string[], env = process.env): Promise<Tool> {
  return new Promise((ok, no) => {
    const start = started(script, args, env), p = spawn(process.execPath, start.args, { env: start.env, stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [], err: Buffer[] = [];
    let n = 0, over = false;
    const take = (into: Buffer[]) => (c: Buffer) => {
      n += c.length;
      if (n > TOOL_OUTPUT) { if (!over) { over = true; p.kill(); } return; }
      into.push(c);
    };
    p.stdout.on("data", take(out));
    p.stderr.on("data", take(err));
    p.on("error", no);
    p.on("close", (code, signal) => {
      if (over) { no(new Error(`tools/${script} printed more than ${TOOL_OUTPUT >> 20} MB and was stopped.`)); return; }
      const said = { code: code ?? 1, out: Buffer.concat(out).toString("utf8"), err: Buffer.concat(err).toString("utf8") };
      if (code === null) said.err += `\n(stopped by ${signal ?? "a signal"})`;
      try { ok(toolSaid(script, said)); } catch (e) { no(e); }
    });
  });
}
/** What a tool's exit and words mean: its answer, a Refusal in its own words, or a failure. */
function toolSaid(script: string, t: Tool): Tool {
  // The tool refused (exit 2), or a Refusal escaped it: plain words, exit 2.
  const escaped = t.err.match(/^Refusal: (.+)$/m);
  if (t.code === 2 || escaped) throw new Refusal((escaped?.[1] ?? (t.err.trim() || t.out.trim())) || `tools/${script} refused.`);
  if (t.code !== 0 && !(script === "shop-files.ts" && t.code === SHOP_RECORDING_FAILED)) throw new Error(`tools/${script} stopped (exit ${t.code}): ${(t.err.trim() || t.out.trim()).split("\n").slice(-5).join(" ")}`);
  return t;
}

/** The positional arguments of a pass-through command: every word not starting with -- and not the value of an option. */
function designArgs(rest: string[], flags: string[] = []): number[] {
  const at: number[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i]!.startsWith("--")) { if (!flags.includes(rest[i]!)) i++; continue; }
    at.push(i);
  }
  return at;
}

/** "ivaldi shop" for a caller in this program: the same words, files and job record. */
export const shopFiles = (rest: string[]): Answer => shop(rest);
/**
 * The same for the app's Shop button: the files are made by the same tool in its own process, and the server waits for
 * it without holding up anyone else (security review 2026-12-12, finding 6).
 */
export async function shopFilesAsync(rest: string[]): Promise<Answer> {
  await sizedFirst(rest);
  const folders = listenerFolders.getStore();
  const env = folders ? { ...process.env, IVALDI_DATA: folders.data, IVALDI_BACKUP: folders.backup ?? "off" } : process.env;
  return shopAnswer(await toolAsync("shop-files.ts", shopArgs(rest), env));
}

function shop(rest: string[]): Answer {
  return shopAnswer(tool("shop-files.ts", shopArgs(rest)));
}

/** The shop tool's arguments, each design read and refused if it is bad or has nothing drawn, before anything is made. */
function shopArgs(rest: string[]): string[] {
  const args = [...rest];
  const at = designArgs(args);
  if (at.length === 0) throw new Refusal(`Usage: ${COMMANDS.shop!.usage}`);
  for (const i of at) {
    const p = splitPiece(args[i]!);
    if (p.tag !== undefined && p.qty === undefined) {
      throw new Refusal(`"${args[i]}": a tag goes after the qty, as design.json:qty:tag (for one piece: ${p.file}:1:${p.tag}).\nUsage: ${COMMANDS.shop!.usage}`);
    }
    const d = readDesign(p.file);
    // refuse a bad design before anything is made, and one with nothing drawn yet (QA R-08: as the drawing set does)
    // (a design with only solids has files of its own: the tool makes them)
    const b = buildDesign(d);
    if (b.parts.length === 0 && !activeSolids(b.design.drawn).length) throw new Refusal(`${nothingToMake(d.item, [], "shop files").message} Nothing was written.`);
    // The tool reads "file:qty:tag" and takes a colon before a backslash for one of those,
    // so a Windows path goes over with forward slashes.
    args[i] = [p.file.replace(/\\/g, "/"), ...(p.qty !== undefined ? [String(p.qty)] : []),...(p.tag ? [p.tag] : [])].join(":");
  }
  // The tool hands back one record of its run, not words to be read back (packages/shop/src/run.ts).
  return [...args, "--json"];
}

/**
 * What the shop tool made, from the one record it hands back (architecture review 13 Dec 2026, weak spot 1): the folder,
 * the files, the job record, the notes and whether each job record was backed up. The words come from the same record.
 */
function shopAnswer(t: Tool): Answer {
  if (t.code === SHOP_RECORDING_FAILED) {
    const folder = readShopRecordingFailure(t.out);
    if (!folder) throw new Error("The shop files tool gave no valid folder for the output recording failure.");
    return { exit: 1, json: { ok: false, recordingFailedIn: folder }, text: shopRecordingFailureText(folder) };
  }
  const r = readShopRun(t.out);
  // tools/shop-files.ts says whether each job record was backed up (QA 2026-12-09, M4).
  const backup: Backup = r.backups.length
    ? { ok: r.backups.every((b) => b.ok), message: r.backups.map((b) => b.message).join(" ") }
    : { ok: false, message: "The shop files tool did not say whether the job record was backed up." };
  const json = { dir: r.dir, files: r.files, journal: r.journals.join(", "), notes: r.notes, backup };
  return { exit: backup.ok ? 0 : 1, json, text: shopRunText(r) + (r.backups.length ? "" : `\n${backupText(backup)}`) };
}

// ---- render: approval pictures in Blender, here in this program, as tools/render.ts makes them

/** tools/render.ts's options: the command takes the same, and says the same about them. */
const RENDER_OPTIONS = ["preset", "view", "out", "width", "samples", "device", "keep", "frame", "look", "mattress"];

/**
 * Renders in this program, not in a tool of its own, so that a render takes
 * its turn on the graphics card as this program (one Blender at a time on this
 * PC), its caller hears as it waits and when its turn comes, and it stops with
 * its caller: a signal, Ctrl+C, or this program being killed ends Blender too.
 */
/** "ivaldi render" for a caller in this program (the app's Render button): the same pictures, words and turn on the graphics card. */
export const renderPictures = (rest: string[], o: RunOptions = {}): Promise<Answer> => render(rest, o);

async function render(rest: string[], o: RunOptions): Promise<Answer> {
  const at = designArgs(rest, ["--keep", "--mattress"]);
  if (at.length !== 1) throw new Refusal(`Usage: ${COMMANDS.render!.usage}`);
  const file = rest[at[0]!]!;
  const design = readDesign(file);
  buildDesign(design); // refuse a bad design before Blender starts
  await onlyIfBuilt(design);
  const R = await import("@gerarden-cad/render");
  const usage = `Usage: ${COMMANDS.render!.usage}`;
  const flags: Record<string, string> = Object.create(null); // so "--__proto__" is an option typed, and refused
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (i === at[0] || !a.startsWith("--")) continue;
    const name = a.slice(2);
    if (!RENDER_OPTIONS.includes(name)) throw new Refusal(`Unknown option --${shortened(name)}.\n${usage}`);
    if (name in flags) throw new Refusal(`${a} is given twice; give it once.\n${usage}`);
    if (a === "--keep" || a === "--mattress") { flags[name] = "yes"; continue; }
    const v = rest[++i];
    if (v === undefined) throw new Refusal(`${a} needs a value.\n${usage}`);
    flags[name] = v;
  }
  const preset = (flags.preset ?? "approval") as Preset;
  if (!R.PRESETS.includes(preset)) throw new Refusal(`No preset "${preset}"; there is: ${R.PRESETS.join(", ")}.`);
  const viewArg = flags.view ?? "all";
  const views: View[] = viewArg === "all" ? [...R.VIEWS] : [viewArg as View];
  if (!views.every((v) => R.VIEWS.includes(v))) throw new Refusal(`No view "${viewArg}"; use ${R.VIEWS.join(", ")} or all.`);
  const width = Number(flags.width ?? R.DEFAULT_WIDTH), samples = Number(flags.samples ?? R.DEFAULT_SAMPLES);
  if (!(width >= 64 && width <= 8000) || !(samples >= 1 && samples <= 4096)) throw new Refusal(`Width must be 64 to 8000 px and samples 1 to 4096.\n${usage}`);
  const mattress = flags.mattress === "yes";
  if (mattress && preset === "staged") throw new Refusal(`Staged renders have no props (R27 to R29), so no mattress: use --preset approval or lit.\n${usage}`);
  const device = (flags.device ?? "auto") as Device;
  if (!["auto", "gpu", "cpu"].includes(device)) throw new Refusal(`Device must be auto, gpu or cpu.\n${usage}`);
  let frame: Vec3 | undefined, looks: Record<string, string> | undefined;
  try { frame = flags.frame ? R.parseFrameSize(flags.frame) : undefined; } catch (e) { throw new Refusal(`${(e as Error).message}.\n${usage}`); }
  try { looks = flags.look ? R.parseLookSwap(flags.look) : undefined; } catch (e) { throw new Refusal(`${(e as Error).message}.\n${usage}`); }

  const name = `${design.customer} - ${design.item} ${design.version}`;
  const outDir = path.resolve(flags.out ?? path.join("out", "renders", path.basename(file).replace(/\.design\.json$|\.json$/i, "") + (mattress ? "-mattress" : "")));
  const swapped = looks ? `, ${Object.entries(looks).map(([a, b]) => `${a} rendered as ${b}`).join(", ")} (render only)` : "";
  const lines = [`${name}: ${preset}${mattress ? " with mattress (option)" : ""}, ${views.join(", ")}, ${width} px, ${samples} samples, framing box ${(frame ?? R.FRAME_SIZE).join(" x ")} in${swapped} -> ${outDir}`];
  const pictures: Record<string, unknown>[] = [];
  let total = 0;
  for (const view of views) {
    const out = path.join(outDir, `${name} - ${preset}${mattress ? " with mattress" : ""} - ${view}.png`);
    let r: RenderResult;
    try {
      r = await R.renderDesign(design, {
        preset, view, out, width, samples, device, keep: flags.keep === "yes",
        ...(looks ? { looks } : {}), ...(mattress ? { mattress } : {}), ...(frame ? { frame } : {}), ...(o.signal ? { signal: o.signal } : {}),
        onWait: (note) => o.onWait?.(note, view), onStart: () => o.onStart?.(view),
      });
    } catch (e) {
      if (o.signal?.aborted) throw e; // stopped by its caller: run() says so, as it is
      const before = pictures.length ? ` Written before it: ${pictures.map((p) => p.file).join(", ")}.` : "";
      throw new Error(`${view}: ${(e as Error).message}${before}`);
    }
    total += r.seconds;
    lines.push(...pictureLines(view, r));
    pictures.push({
      view, file: r.out, width: r.width, height: r.height, samples: r.samples, device: r.device, seconds: r.seconds, renderSeconds: r.renderSeconds,
      ...(r.waitNote ? { waitedSeconds: r.waitedSeconds, waitNote: r.waitNote } : {}), ...(r.fallback ? { fallback: r.fallback } : {}),
    });
  }
  lines.push(`Done: ${views.length} picture${views.length > 1 ? "s" : ""} in ${total.toFixed(1)} s.`);
  const text = lines.join("\n");
  return { json: { files: pictures.map((p) => p.file), pictures, output: text }, text };
}

/** One rendered picture's lines, as tools/render.ts prints them, then how long it waited for its turn and any fall back to the CPU, in plain words. */
export function pictureLines(view: string, r: RenderResult): string[] {
  const under = " ".repeat(12);
  return [
    `  ${view.padEnd(9)} ${r.width} x ${r.height}  ${r.seconds.toFixed(1)} s (rendering ${r.renderSeconds.toFixed(1)} s on ${r.device})  ${r.out}`,
    ...(r.waitNote ? [`${under}Waited ${Math.round(r.waitedSeconds ?? 0)} s for its turn: ${r.waitNote.charAt(0).toLowerCase()}${r.waitNote.slice(1)}`] : []),
    ...(r.fallback ? [`${under}${r.fallback}`] : []),
  ];
}

// ---- precedents: what we have already built

async function precedents(a: Args): Promise<Answer> {
  const type = [...a.pos, ...(a.opt["--type"] ? [a.opt["--type"]] : [])].join(" ").toLowerCase().split(/\s+/).filter(Boolean);
  const text = (a.opt["--text"] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (a.opt["--size"] !== undefined && a.opt["--near"] !== undefined) throw new Refusal(`Give either --size or --near, not both: --near already ranks by the design's overall size.`);
  let size: number | undefined;
  if (a.opt["--size"] !== undefined) size = typedLength(a.opt["--size"], "--size ", `--size must be a length in inches, like 82 or 82-1/2, not "${a.opt["--size"]}".`);
  let near: { file: string; design: Design; overall: NonNullable<ReturnType<typeof overallOf>> } | undefined;
  if (a.opt["--near"] !== undefined) {
    const design = readDesign(a.opt["--near"]);
    await solidsLeftOut(design);
    const overall = overallOf(buildDesign(design).parts);
    if (!overall) throw new Refusal(`"${a.opt["--near"]}" has no parts with a size, so --near has nothing to compare.`);
    near = { file: path.resolve(a.opt["--near"]), design, overall };
    // The furniture type the library files it under: a case good by what it is (case.console@1 is a console), a bed by its family.
    if (type.length === 0) { const [fam, kind] = design.template.toLowerCase().split(/[.@]/); type.push(fam === "case" && kind ? kind : fam!); }
  }
  if (type.length === 0 && text.length === 0) {
    throw new Refusal(`Say what to look for: a furniture type (ivaldi precedents console), --text "words", or --near design.json.\n${usage(a)}`);
  }
  const root = agentRoot();
  const all = loadPrecedents(root);
  const q: Query = { type, text, ...(size !== undefined ? { size } : {}), ...(near ? { near: [near.overall.x, near.overall.y, near.overall.z] } : {}), all: !!a.flag["--all"] };
  const hits = search(all, q);
  const terms = [...type, ...text].join(" ");
  const query = {
    type, text: text.length ? text.join(" ") : null, size: size ?? null,
    near: near ? { file: near.file, design: ident(near.design), overall: near.overall } : null, all: q.all,
  };
  const index = { path: indexFile(root), pieces: all.length };
  if (hits.length === 0) {
    return {
      exit: 1,
      json: { query, index, found: 0, shown: 0, precedents: [] },
      text: [`No precedent found for: ${terms}`,
        "That is an answer, not a dead end. Say in your reply that you checked and found none,",
        "then look in furniture-types/ for the house design before inventing anything."].join("\n"),
    };
  }
  const list = q.all ? hits : hits.slice(0, 12);
  const how = near ? ` nearest to ${label(near.design)} (${near.overall.text})` : size !== undefined ? ` nearest ${fraction(size)} in` : "";
  const out = [`${hits.length} precedent(s) for "${terms}"${how}. Showing ${list.length}.`, ""];
  for (const h of list) {
    const p = h.p;
    out.push(`  ${p.name}`, `      type: ${p.type}`);
    if (p.size) out.push(`      size: ${p.size}`);
    if (near) out.push(h.distance !== undefined ? `      off by ${h.distance}" on average from ${near.overall.text} (${p.overall!.from === "geometry digest" ? "SolidWorks model" : "size on the index"})` : "      no overall size to compare");
    out.push(`      date: ${p.date}`, `      status: ${p.status}`);
    if (p.features) out.push(`      ${p.features.slice(0, 150)}`);
    out.push(`      entry: ${p.files.entry}${p.piece ? ` (look for "${p.piece}")` : ""}`);
    if (p.files.print) out.push(`      print: ${p.files.print}`);
    if (p.files.geometry) out.push(`      geometry: ${p.files.geometry.file} ("${p.files.geometry.model}", ${p.overall!.text})`);
    out.push("");
  }
  if (!q.all && hits.length > list.length) out.push(`  ... ${hits.length - list.length} more, pass --all to see them.`, "");
  out.push("Open the full entry before drawing. The index is a pointer, not the spec.");
  return { json: { query, index, found: hits.length, shown: list.length, precedents: list.map((h) => shown(h, q)) }, text: out.join("\n") };
}

// ---- compare: what changed between two versions, and what it did

/** A design that is read and built, or a refusal that names the file. */
function built(file: string) {
  return builtDesign(readDesign(file), `"${file}"`);
}

/** A design that is built, or a refusal that names it (a file, or a version in the app). */
async function builtDesign(d: Design, name: string) {
  try { return { d, ...await checked(d) }; } catch (err) {
    if (err instanceof Refusal) throw new Refusal(`${name} cannot be built: ${err.message}`);
    throw err;
  }
}

type Line = Record<string, unknown> & { section: string; where: string; qty: number };
/** Each cut-list line without its part ids, and the key that says which line it is (what, how cut, where). */
function cutLines(cl: CutList): { line: Line; key: string }[] {
  const out: { line: Line; key: string }[] = [];
  const put = (section: string, l: Record<string, unknown>, key: string) => {
    const { ids: _ids, ...rest } = l;
    out.push({ line: { section, ...rest } as Line, key: `${section}|${key}` });
  };
  for (const l of cl.steel) put("steel", { ...l }, `${l.member}|${l.cut}|${l.where}`);
  for (const l of cl.laser) put("laser", { ...l }, `${l.material}|${l.where}`);
  for (const l of cl.straps) put("straps", { ...l }, `${l.member}|${l.cut}|${l.where}`);
  for (const l of cl.slidePlates) put("slidePlates", { ...l }, `${l.member}|${l.where}`);
  for (const l of cl.wood) put("wood", { ...l }, `${l.part}|${l.where}`);
  for (const l of cl.drawerBoxes) put("drawerBoxes", { ...l, item: "Drawer box" }, `${l.size}|${l.where}`);
  for (const l of cl.hardware) put("hardware", { ...l }, `${l.item}`);
  return out;
}

export function cutListChanges(before: CutList, after: CutList) {
  const a = cutLines(before), b = cutLines(after);
  const same = (x: Line, y: Line) => stableJSON(x) === stableJSON(y);
  // Lines that read the same on both sides drop out first.
  const restA = a.filter((x) => { const i = b.findIndex((y) => same(x.line, y.line)); if (i < 0) return true; b.splice(i, 1); return false; });
  const changed: { section: string; where: string; from: Record<string, unknown>; to: Record<string, unknown> }[] = [];
  const removed: Line[] = [];
  for (const x of restA) {
    const i = b.findIndex((y) => y.key === x.key);
    if (i < 0) { removed.push(x.line); continue; }
    const { section, ...from } = x.line, { section: _s, ...to } = b[i]!.line;
    changed.push({ section, where: x.line.where, from, to });
    b.splice(i, 1);
  }
  return { added: b.map((y) => y.line), removed, changed };
}

const lineSize = (l: Record<string, unknown>) => String(l.lengthText ?? l.sizeText ?? l.size ?? "");
const lineWhat = (l: Record<string, unknown>) => String(l.member ?? l.material ?? l.part ?? l.item ?? "");
const lineText = (l: Record<string, unknown>) => [`${l.qty} x ${lineWhat(l)}${lineSize(l) ? ` ${lineSize(l)}` : ""}`, ...(l.cut ? [String(l.cut)] : []), String(l.where)].join(", ");
function changedText(c: { section: string; where: string; from: Record<string, unknown>; to: Record<string, unknown> }): string {
  const { from: f, to: t } = c;
  const qty = f.qty === t.qty ? `${f.qty}` : `${f.qty} -> ${t.qty}`;
  const size = lineSize(f) === lineSize(t) ? lineSize(f) : `${lineSize(f)} -> ${lineSize(t)}`;
  const rest = Object.keys({ ...f, ...t }).filter((k) => !["qty", "length", "lengthText", "sizeText", "size", "line", "w", "h"].includes(k) && stableJSON(f[k]) !== stableJSON(t[k]));
  return [`${qty} x ${lineWhat(t)}${size ? ` ${size}` : ""}`, ...(t.cut ? [String(t.cut)] : []), String(t.where), ...rest.map((k) => `${k} ${show(f[k])} -> ${show(t[k])}`)].join(", ");
}

function compare(a: Args): Promise<Answer> {
  const [fa, fb] = positional(a, 2, 2);
  return compareDesigns(readDesign(fa!), readDesign(fb!), [fa!, fb!]);
}

/**
 * What changed between two designs, and what it did: the design file's changes, then parts, weight, overall size,
 * checks and the cut list before and after. "ivaldi compare" and the app's timeline (UI step 3) both answer with this.
 * names are how each is called in a refusal and in "No difference" (file names, or versions in the app).
 */
export async function compareDesigns(a: Design, b: Design, names: [string, string] = [label(a), label(b)]): Promise<Answer> {
  const [fa, fb] = names;
  const A = await builtDesign(a, `"${fa}"`), B = await builtDesign(b, `"${fb}"`);
  const changes = designChanges(A.d, B.d);
  const ow = { before: overallOf(A.b.parts), after: overallOf(B.b.parts) };
  const lb = { before: r4(totalWeight(A.b.parts)), after: r4(totalWeight(B.b.parts)) };
  const none = { before: notWeighed(A.b.parts), after: notWeighed(B.b.parts) };
  const cl = cutListChanges(cutList(A.b.parts), cutList(B.b.parts));
  const effect = { parts: { before: partCount(A.b.parts), after: partCount(B.b.parts) }, weightLb: { before: none.before.length ? null : lb.before, after: none.after.length ? null : lb.after }, ...(none.before.length || none.after.length ? { notWeighed: none } : {}), weightNote: coversNote(solidsWith(A.b.parts).length ? A.b.parts : B.b.parts), overall: ow, cutList: cl };
  const check = { before: A.result, after: B.result };
  const head = A.d.customer === B.d.customer && A.d.item === B.d.item ? `${label(A.d)} -> ${B.d.version}` : `${label(A.d)} -> ${label(B.d)}`;
  const text = changes.length === 0
    ? [`No difference: ${fa} and ${fb} say the same thing (${label(A.d)}).`]
    : [head, "", "What changed in the design file:", ...changes.map((c) => `  ${changeText(c)}`), "", "What it did:",
      `  Parts: ${effect.parts.before} -> ${effect.parts.after}`,
      `  Weight (${covers(solidsWith(A.b.parts).length ? A.b.parts : B.b.parts)}): ${weightText(lb.before, solidsWith(A.b.parts))} -> ${weightText(lb.after, solidsWith(B.b.parts))}${none.before.length || none.after.length ? "" : lb.before === lb.after ? " (same)" : ` (${lb.after > lb.before ? "+" : ""}${(lb.after - lb.before).toFixed(1)} lb)`}`,
      `  Overall: ${ow.before?.text ?? "none"} -> ${ow.after?.text ?? "none"}${ow.before?.text === ow.after?.text ? " (same)" : ""} (X x Y x Z)`,
      `  Checks: ${check.before.toUpperCase()} -> ${check.after.toUpperCase()}${B.bad.length ? ` (${B.bad.map((c) => `${c.rule} ${c.name}`).join(", ")})` : ""}${B.left.names.length ? ` (${solidsNotCheckedText(B.left.names)}: ${withWhy(B.left.names, B.left.why).join("; ")})` : ""}`,
      "", "Cut list:",
      ...(cl.added.length + cl.removed.length + cl.changed.length === 0 ? ["  no line changes"] : []),
      ...cl.changed.map((c) => `  changed: ${changedText(c)}`),
      ...cl.added.map((l) => `  added: ${lineText(l)}`),
      ...cl.removed.map((l) => `  removed: ${lineText(l)}`)];
  return { json: { a: ident(A.d), b: ident(B.d), changes, effect, check }, text: text.join("\n") };
}

// ---- override: named edits, each a new version that still passes every check

const ACTIONS = ["add", "remove", "list"];
const moveText = (m: number[]) => m.map(fractionWithDecimal).join(", ");

/** Why an override cannot move a drawn part, and where to move it instead (QA NEW-06). */
const drawnRefusal = (p: Part) =>
  `${p.role} (${p.name}) is a drawn part: move it by changing ${p.shape === "linear" ? "its ends in Members" : "its place in the sketch (Edit sketch)"}, not with an override.`;

/** The part an override names, as core finds it: by role, else by full name. */
function partFor(parts: Part[], key: string): Part | undefined {
  const byRole = parts.filter((p) => p.role === key);
  if (byRole.length) return byRole.length === 1 ? byRole[0] : undefined;
  const byName = parts.filter((p) => p.name === key);
  return byName.length === 1 ? byName[0] : undefined;
}

function readMove(raw: string | undefined): [number, number, number] {
  if (raw === undefined) throw new Refusal(`Say where to move it: --move x,y,z in inches (for example 0,1,0 moves it 1" along Y, away from the front).`);
  const bits = raw.split(",").map((x) => x.trim());
  if (bits.length !== 3 || bits.some((x) => x === "")) throw new Refusal(`--move takes three lengths, x,y,z in inches (for example 0,1,0 or 0,0,-1/8), not "${raw}".`);
  const m = bits.map((x) => typedLength(x, "--move ", `--move takes three lengths, x,y,z in inches (for example 0,1,0 or 0,0,-1/8); "${x}" is not a length.`)) as [number, number, number];
  if (m.every((x) => x === 0)) throw new Refusal(`--move ${raw} moves nothing. Give how far to move the part along X, Y and Z.`);
  return m;
}

async function override(a: Args): Promise<Answer> {
  const [file, action, key] = a.pos;
  if (file === undefined || action === undefined) throw new Refusal(usage(a));
  if (!ACTIONS.includes(action)) throw new Refusal(`"${action}" is not something override does. It can: ${ACTIONS.join(", ")}.\n${usage(a)}`);
  const old = readDesign(file);
  const before = await built(file);
  if (action === "list") {
    positional(a, 2, 2);
    const list = old.overrides.map((o) => ({ ...o, name: partFor(before.b.parts, o.part)?.name ?? o.part }));
    return {
      json: { design: ident(old), overrides: list },
      text: list.length
        ? [`${label(old)}: ${list.length} override${list.length === 1 ? "" : "s"}`, ...list.map((o) => `  ${o.part} (${o.name}): moved ${moveText(o.move)} (X, Y, Z). Why: ${o.why}`)].join("\n")
        : `${label(old)}: No overrides: every part is where the template puts it.`,
    };
  }
  positional(a, 3, 3);
  const drawn = (await solvedDrawing(old)) as DrawnStep[] | undefined;
  const move = action === "add" ? readMove(a.opt["--move"]) : undefined;
  const w = who(a);
  const target = partFor(before.b.parts, key!);
  // A drawn part by its own name, as typed in the sketch and as compare and history say it (QA R-07): its role follows its place.
  const k = target === undefined ? (old.drawn ?? []).findIndex((d) => d.name === key) : -1;
  const drawnPart = k < 0 ? undefined : before.b.parts.find((p) => p.role === `drawn.${k + 1}`);
  const sameAs = (o: Override) => o.part === key || (target !== undefined && partFor(before.b.parts, o.part) === target);
  let next: Design, edit: Override;
  if (action === "add") {
    if (drawnPart) throw new Refusal(drawnRefusal(drawnPart));
    // Said here, with what to do instead, before core's shorter refusal (walk faults F and G, 8 Dec).
    if (target === undefined) {
      const near = before.b.parts.map((p) => p.role).filter((r) => r.startsWith(`${key}.`) || key!.startsWith(`${r}.`)).slice(0, 6);
      const eg = before.b.parts.filter(isSolid).slice(0, 3).map((p) => p.role);
      throw new Refusal(`The override names "${key}", but no part has that name. ${near.length ? `Did you mean ${near.join(", ")}? ` : ""}See ivaldi parts "${file}" for every part's role (for example ${eg.join(", ")}).`);
    }
    if (target.shape === "item") {
      throw new Refusal(`${key} (${target.name}) is a bought item: the template places it by house rule on the part it is fixed to, so it has no position of its own to move. To change where it goes, change the design's settings (ivaldi templates ${old.template}); if no setting does it, ask Dave, since a house rule places it.`);
    }
    // A drawn part is placed by its own steps, after the overrides, and its role follows its place in the list (QA NEW-06).
    if (target.role.startsWith("drawn.")) throw new Refusal(drawnRefusal(target));
    const had = old.overrides.find(sameAs);
    if (had) throw new Refusal(`${key} already has an override (moved ${moveText(had.move)}, why: ${had.why}). One override per part: remove it first, then add the new one.`);
    edit = { part: key!, move: move!, why: w.why };
    next = { ...old, overrides: [...old.overrides, edit] };
  } else {
    const i = old.overrides.findIndex(sameAs);
    if (i < 0) throw new Refusal(`${key} has no override. ${old.overrides.length ? `The overrides are on: ${old.overrides.map((o) => o.part).join(", ")}.` : "This design has none."}`);
    edit = old.overrides[i]!;
    next = { ...old, overrides: old.overrides.filter((_, j) => j !== i) };
  }
  const draft: Design = { ...next, ...(drawn ? { drawn } : {}) };
  const c = await checked(draft); // core refuses a part it cannot find, in plain words, and nothing is written
  const was = new Set(before.bad.map((x) => `${x.rule}|${x.name}`));
  const broken = c.bad.filter((x) => !was.has(`${x.rule}|${x.name}`));
  const names = broken.map((x) => `${x.rule} ${x.name}`).join(", ");
  if (broken.length && !a.flag["--force"]) {
    throw new Refusal([`This ${action === "add" ? "override" : "removal"} breaks ${broken.length === 1 ? "a house-rule check" : `${broken.length} house-rule checks`}: ${broken.map((x) => `${x.rule} ${x.name} (measured ${x.measured}; expected ${x.expected})`).join("; ")}.`,
      `Nothing was written. If it is meant, run it again with --force: the version is written and the failed check is recorded with it.`].join("\n"));
  }
  const why = broken.length ? `${w.why} (forced past a failed check${broken.length === 1 ? "" : "s"}: ${names})` : w.why;
  const job = jobName(old);
  let twins = "";
  const { version, out, arcs, backup, made } = oneAtATime(job, (mine) => {
    const version = a.opt["--version"]?.trim() || freeVersion(old, path.dirname(path.resolve(a.opt["--out"] ?? file)));
    if (version === old.version) throw new Refusal(`The new version must have a new name, not "${version}" again.`);
    const made: Design = { ...draft, version };
    const out = path.resolve(a.opt["--out"] ?? path.join(path.dirname(path.resolve(file)), fileName(made)));
    // What the job record would refuse is refused here, before the design is written.
    const check = preflightVersionRecords(old, made, { by: w.by, why }, { by: w.by, why: beforeWords(version) });
    const arcs = arcsMoved(old, made);
    writeNew(out, made, mine, () => recordFound(old, made, path.dirname(out), w.by));
    const backup = recordWritten(out, made, () => {
      twins = recordSource(old, version, w.by);
      recordDesign(made, { by: w.by, why }, undefined, old);
      record(check);
    });
    return { version, out, arcs, backup, made };
  });
  const name = partFor(c.b.parts, edit.part)?.name ?? target?.name ?? edit.part;
  const did = action === "add" ? `added an override on ${edit.part} (${name}): moved ${moveText(edit.move)} (X, Y, Z)` : `removed the override on ${edit.part} (${name})`;
  return {
    exit: c.bad.length || c.notCovered?.length || c.stuck.length || !backup.ok ? 1 : 0,
    json: { file: out, from: old.version, version, action, override: edit, forced: broken.length > 0, ...(arcs.length ? { arcs } : {}), ...(twins ? { sameVersion: twins } : {}), design: made, parts: partCount(c.b.parts), ...stuckJSON(c.stuck), check: checkJSON(c), job, backup },
    text: [`Wrote ${out}`, `  ${label(made)}, from ${old.version}: ${did}. Why: ${w.why}`, ...arcs.map((x) => `  ${x}`), ...(twins ? [`  ${twins}`] : []),
      `  ${partCount(c.b.parts)} parts, ${lbText(c.b.parts)}. Checks ${checkSummary(c)}.`, ...notFinished(c.stuck),
      ...(broken.length ? [`  FORCED past a failed check: ${names}. It is in the job record.`] : []),
      `  Recorded in the job record for "${job}", by ${w.by}: ${why}`, `  ${backupText(backup)}`].join("\n"),
  };
}
