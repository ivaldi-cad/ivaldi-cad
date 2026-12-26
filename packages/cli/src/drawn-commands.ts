// Step 2.10: plates and members by command and by AI, as the form on screen makes them, and any drawn step moved, turned
// off or on, or taken out. This file only reads what was typed: core's checkDrawn is the rule for what a step may be, and
// saveVersion is the save (the same as "ivaldi set": one save at a time for a job, a new version, who and why recorded).
// Step 2.34: the design's named sizes too, by the functions the screen's Sizes table uses (core sizes.ts).
import fs from "node:fs";
import path from "node:path";
import { buildAround, canMove, checkKept, deleteSize, fractionWithDecimal, typedSize, rectFrame, Refusal, renameSize, sizeRows, walk, type Design, type DrawnStep, type NamedSize, type RectFrame } from "@gerarden-cad/core";
import { editDistance } from "@gerarden-cad/core/drawn-common";
import { stepWords } from "@gerarden-cad/core/words/steps";
import { lookOver } from "@gerarden-cad/server/src/solids.ts";
import { flangeStep, withFlats } from "./flange-commands.ts";
import { COMMANDS } from "./guide.ts";
import { readDesign, saveVersion, solvedDrawing, type Answer } from "./index.ts";
import { describeTemplate } from "./templates.ts";

export interface DrawnArgs { command: string; pos: string[]; opt: Record<string, string>; many: Record<string, string[]> }
type Who = { by: string; why: string };
type Fields = Record<string, unknown>;

const VERBS: Record<string, string[]> = {
  plate: ["add", "change", "remove"], member: ["add", "change", "remove", "frame"], flange: ["add", "change", "remove"], step: ["list", "earlier", "later", "off", "on", "remove"],
  size: ["list", "add", "change", "remove"],
};
export const SIZE_HINT = "Type a size in inches, such as 12, 12-1/2 or 12.5, or the name of a named size."; // CAD: the ways a size is typed, not a shop size
/** Words added to core's refusal, saying what to type. */
const HINTS: [RegExp, string][] = [
  [/runs off the plate|runs into|\d overlap\.$/, // core's words for the cut-outs of a plate, not the modeller's for two solids
     "Move it or make the plate bigger: --hole x,y,size or --slot x,y,long,wide, or w= and h=."],
  [/are called "/, "Type another name."],
  [/is not a named size|was expected/, SIZE_HINT],
  [/which is not fully sized/, "Size the sketch on screen."],
];
/** A refusal that says what to do, and that nothing was saved. */
export const refused = (why: string) => new Refusal([why, ...HINTS.filter(([says]) => says.test(why)).map(([, hint]) => hint), "Nothing was written."].join(" "));
/** Why a step does not build, with its name said once: core says some reasons with the name in quotes, some with it first, some without. */
export function about(name: string, why: string): string {
  const said = why.toLowerCase(), it = name.toLowerCase();
  return said.includes(`"${it}"`) || said.startsWith(it) && !/^\w/.test(why.slice(name.length)) ? why : `"${name}": ${why}`;
}
/** A step that built before and would stop, its name said once: core's reason often starts with it, as "Lip": or as Lip height:. */
function stopped(name: string, why: string): string {
  const tail = why.slice([`"${name}"`, name].find((n) => why.startsWith(n))?.length ?? 0);
  return `With this change "${name}" would no longer build: ${(/^( \w+){0,3}: /.test(tail) ? tail.replace(/^:? /, "") : why).replace(/\.?$/, ".")}`;
}
/** name=value. Where the name goes it is read as the name left out, so no step is given a name like it. */
export const SETTING = /^[a-z]+=/;

const SIZE_KEYS = new Set(["w", "h", "r", "chamfer"]), POINT_KEYS = new Set(["at", "from", "to"]), CLEARABLE = new Set(["finish", "color", "assembly"]);
/** Each cut-out flag: the design file's list, and the values typed after it, in order. The last `optional` may be left out. */
const ROWS: Record<string, { key: string; keys: string[]; optional: number; typed: string }> = {
  "--hole": { key: "holes", keys: ["x", "y", "d"], optional: 0, typed: "x,y,size" },
  "--slot": { key: "slots", keys: ["x", "y", "w", "h", "r"], optional: 1, typed: "x,y,long,wide or x,y,long,wide,r" },
  "--notch": { key: "notches", keys: ["edge", "at", "w", "depth"], optional: 0, typed: "edge,at,wide,deep, such as top,6,1,1" },
  "--corner": { key: "shape", keys: ["x", "y", "r"], optional: 1, typed: "x,y or x,y,r" },
};

/** A size as typed: a number, or a formula with named sizes, kept as typed so it follows them (E16). */
export function size(label: string, text: string): number | string {
  if (!text.trim()) throw new Refusal(`${label} is empty. ${SIZE_HINT}`);
  return typedSize(text, label);
}

function point(key: string, text: string): (number | string)[] {
  const parts = text.split(",");
  const [x, y, z, more] = parts;
  if (x === undefined || y === undefined || z === undefined || more !== undefined) throw new Refusal(`${key}= is three sizes, X,Y,Z, such as ${key}=0,0,0.`);
  return parts.map((p) => size(`${key}= `, p));
}

/** What name=value puts in the step. A word core does not know goes in as typed, so core names it and says what it takes. */
function value(key: string, text: string): unknown {
  if (SIZE_KEYS.has(key)) return size(`${key}=`, text);
  if (POINT_KEYS.has(key)) return point(key, text);
  if (key === "turn") return /^\d+$/.test(text) ? Number(text) : text;
  if (key === "toward") {
    if (text !== "yes" && text !== "no") throw new Refusal(`toward= is yes or no, not "${text}".`);
    return text === "yes";
  }
  if (key === "ends") {
    const ends = text.split(",").map((e) => e.trim());
    if (ends[1] === undefined || ends[2] !== undefined) throw new Refusal(`ends= is the start and then the end, each "square" or a 45 long point, such as ends="45 long top,square".`); // CAD: the mitre's own name
    return ends;
  }
  return text;
}

/** The name=value words of a line, each given once. */
export function settings(words: string[], example = "w=12"): [string, string][] {
  const out = new Map<string, string>();
  for (const word of words) {
    const at = word.indexOf("=");
    if (at < 1) throw new Refusal(`"${word}" is not a setting. Type name=value, such as ${example}, and put quotes round a value with spaces.`);
    const key = word.slice(0, at);
    if (out.has(key)) throw new Refusal(`${key}= is given twice; give it once.`);
    out.set(key, word.slice(at + 1));
  }
  return [...out];
}

/** Each --hole, --slot, --notch or --corner as the design file holds it. */
function rows(flag: string, typed: string[]): Fields[] {
  const info = ROWS[flag]!;
  return typed.map((text, index) => {
    const parts = text.split(",").map((p) => p.trim());
    if (parts.length > info.keys.length || parts.length < info.keys.length - info.optional) throw new Refusal(`${flag} is ${info.typed}, not "${text}".`);
    const row: Fields = Object.fromEntries(parts.map((p, i) => [info.keys[i]!, info.keys[i] === "edge" ? p : size(`${flag} ${index + 1} ${info.keys[i] === "d" ? "diameter" : info.keys[i]}=`, p)]));
    // A slot with no radius given has round ends, as the form on screen starts one.
    if (flag === "--slot" && row.r === undefined) {
      const { w, h } = row;
      if (typeof w !== "number" || typeof h !== "number") throw new Refusal(`Give this slot its corner radius too: --slot x,y,long,wide,r.`);
      row.r = Math.min(w, h) / 2;
    }
    return row;
  });
}

/** Puts what was typed into a plate, a member or a flange, and takes out the keys the form on screen leaves out. */
function edit(file: string, step: Fields, words: [string, string][], many: Record<string, string[]>, adding: boolean): void {
  const name = String(step.name); // as it is called now: name= gives it another
  if (step.kind === "flange") {
    try {
      const fields = words.filter(([key, text]) => {
        if (key !== "holes" && key !== "slots") return true;
        if (text !== "none") throw new Refusal(`${key}= only takes none. Give the cuts with --hole or --slot.`);
        delete step[key];
        return false;
      });
      flangeStep(step, fields, adding);
      for (const flag of ["--hole", "--slot"]) if (many[flag]) step[ROWS[flag]!.key] = rows(flag, many[flag]);
      return;
    } catch (e) { throw e instanceof Refusal ? refused(about(name, e.message)) : e; }
  }
  for (const [key, text] of words) {
    const list = Object.entries(ROWS).find(([, r]) => r.key === key || (key === "corners" && r.key === "shape"));
    if (list) {
      if (text !== "none") throw new Refusal(`${key}= only takes none, which takes them all off. Type each one as ${list[0]} ${list[1].typed}.`);
      if (list[1].key === "holes" || list[1].key === "slots") step[list[1].key] = [];
      else delete step[list[1].key];
    } else if (key === "off") throw new Refusal(`Turn a step off with: ivaldi step "${file}" off "${name}" (and back with on).`);
    else if (key === "kind" || key === "sketch") throw new Refusal(`${key}= cannot be typed: a step keeps the kind it was made as.`);
    else if (key === "name") {
      if (adding) throw new Refusal(`The name goes after add: ${step.kind === "plate" ? "ivaldi plate" : "ivaldi member"} "${file}" add "${text}" ...`);
      if (SETTING.test(text) || text.startsWith("--")) throw new Refusal(`"${text}" cannot be a name: it reads as a setting or an option, so no command could point at it. Type another name.`);
      step.name = text;
    } else if (text === "none" && CLEARABLE.has(key)) delete step[key];
    else step[key] = value(key, text);
  }
  for (const [flag, typed] of Object.entries(many)) step[ROWS[flag]!.key] = rows(flag, typed);
  if (many["--corner"]) {
    // Drawn corner by corner, as on screen: the corners are the outline, and the width and height are how far they reach.
    // The old outline's radius and cuts go with it. One typed beside the corners stays, so core refuses the two together.
    if (!words.some(([k]) => k === "chamfer")) delete step.chamfer;
    if (!many["--notch"]) delete step.notches;
    if (!words.some(([k]) => k === "r")) step.r = 0;
    const corners = step.shape as { x: unknown; y: unknown }[];
    for (const [key, of] of [["w", "x"], ["h", "y"]] as const) {
      if (words.some(([k]) => k === key)) continue;
      const reach = corners.map((c) => c[of]);
      if (!reach.every((n) => typeof n === "number")) throw new Refusal(`With a named size in a corner, give ${key}= too.`);
      step[key] = Math.max(...(reach as number[]));
    }
  }
  if (Array.isArray(step.notches) && !step.notches.length) delete step.notches;
  if (step.toward === false) delete step.toward;
  if (step.turn === 0) delete step.turn;
  if (step.chamfer === 0) delete step.chamfer;
  if (Array.isArray(step.ends) && step.ends.every((e) => e === "square")) delete step.ends;
}

const WHAT: Record<string, { add: string; need: string[]; example: Record<string, string> }> = {
  plate: { add: "plate", need: ["stock", "at", "w", "h"], example: { stock: 'stock="plate 1/4"', at: "at=0,0,0", w: "w=12", h: "h=8" } }, // CAD: an example line
  member: { add: "member", need: ["stock", "from", "to"], example: { stock: 'stock="tube 1x1 16ga"', from: "from=0,0,0", to: "to=24,0,0" } }, // CAD: an example line
  frame: { add: "frame", need: ["stock", "at", "w", "h"], example: { stock: 'stock="tube 1x1 16ga"', at: "at=0,0,0", w: "w=24", h: "h=30" } }, // CAD: an example line
};
function needs(what: string, has: Fields): void {
  const { need, example, add } = WHAT[what]!;
  const missing = need.filter((k) => has[k] === undefined);
  if (missing.length) throw new Refusal(`Give ${missing.map((k) => `${k}=`).join(", ")} for a new ${add}, for example ${missing.map((k) => example[k]).join(" ")}.`);
}

/** A mitred tube frame round a rectangle, as the screen's Frame form makes it: four members. */
function frame(name: string, words: [string, string][]): DrawnStep[] {
  const takes = ["stock", "plane", "at", "w", "h", "finish", "color", "assembly"];
  const f: Fields = { name, plane: "front" };
  for (const [key, text] of words) {
    if (!takes.includes(key)) throw new Refusal(`A frame takes ${takes.join("=, ")}=, not ${key}=. Change one of its four tubes with ivaldi member ... change "${name} Top".`);
    f[key] = value(key, text);
  }
  needs("frame", f);
  if (![f.w, f.h, ...(f.at as unknown[])].every((n) => typeof n === "number")) throw new Refusal(`A frame's at=, w= and h= are numbers: it is made into four tubes at those places. ${SIZE_HINT}`);
  if (f.plane !== "front" && f.plane !== "top" && f.plane !== "side") throw new Refusal(`plane= is front, top or side, not "${String(f.plane)}".`);
  return rectFrame(f as unknown as RectFrame);
}

/**
 * Nothing typed here may leave a step that does not build: the steps made or changed must build (one turned off is tried
 * turned on, and so is what hangs on it), and no step that built before may stop. Refused in core's words, before anything is written.
 */
export function mustBuild(old: Design, next: DrawnStep[], made: Set<string>, renamed?: { from: string; to: string }): void {
  const now = (name: string) => (renamed && name === renamed.from ? renamed.to : name), off = new Set(next.filter((s) => made.has(s.name) && s.off).map((s) => s.name));
  const on = (list: readonly DrawnStep[]) => list.map((s) => (off.has(now(s.name)) ? { ...s, off: false } as DrawnStep : s));
  const drawn = old.drawn ?? [], built = new Set([drawn, on(drawn)].flatMap((list) => walk({ ...old, drawn: list }).infos).filter((i) => i.state === "built").map((i) => now(i.name)));
  for (const i of walk({ ...old, drawn: on(next) }).infos) {
    if (i.state === "built" || i.state === "off") continue;
    const mine = made.has(i.name);
    // A plate or member typed here is made from nothing, and a solid step that waits is the modeller's to refuse; a flange waits on its plate alone.
    if (mine ? i.state === "waits" && i.kind !== "flange" : !built.has(i.name)) continue;
    throw refused(mine ? about(i.name, i.why!.replace(/\.?$/, ".")) : stopped(i.name, i.why!));
  }
}

/** The design, as the screen opens it: a step that does not build (its plate turned off) is kept, so it can be put right. */
export function kept(file: string): Design {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return readDesign(file); } // no file, or not a design: refused in its words
  return checkKept(raw);
}

/** The design with every step on: a switched off flange is not worked out, and still holds the sizes it names (E16). */
const allOn = (d: Design): Design => ({ ...d, drawn: (d.drawn ?? []).map((s) => ({ ...s, off: false })) });

/** A new name for a size is no setting of the template, also not one left at its default: that setting could never be typed again. */
function notASetting(d: Design, name: string): void {
  if (describeTemplate(d.template).params.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Refusal(`"${name}" is a setting of the template already, so it cannot be a named size too.`);
}

/** The design with one named size added, changed, renamed or taken out. */
function resized(old: Design, action: string, typed: string, words: [string, string][]): Design {
  const sizes = old.sizes ?? [], given: Partial<NamedSize> = {};
  for (const [key, text] of words) {
    if (key === "value") given.value = size("value=", text);
    else if (key === "note" || (key === "name" && action === "change")) given[key] = text;
    else throw new Refusal(`A named size takes value= and note=, and name= with change, not ${key}=.`);
  }
  if (action === "add") {
    notASetting(old, typed);
    if (given.value === undefined) throw new Refusal("Give value= for a new size, such as value=24."); // CAD: an example line
    return { ...old, sizes: [...sizes, { name: typed, value: given.value, ...given }] };
  }
  const found = sizes.find((s) => s.name.toLowerCase() === typed.toLowerCase());
  if (!found) {
    const far = (s: NamedSize) => editDistance(typed.toLowerCase(), s.name.toLowerCase());
    throw new Refusal(`There is no named size "${typed}". ${sizes.length ? `The named sizes, nearest first: ${sizes.toSorted((a, b) => far(a) - far(b)).map((s) => s.name).join(", ")}.` : "There are none in this design yet."}`);
  }
  if (action === "change" && !words.length) throw new Refusal("Say what to change, as name=value, such as value=24."); // CAD: an example line
  if (action === "remove") return { ...old, sizes: deleteSize(allOn(old), found.name).sizes! };
  const { name = found.name, ...rest } = given;
  const changed = { ...old, sizes: sizes.map((s) => (s === found ? { ...s, ...rest } : s)) };
  if (name === found.name) return changed;
  notASetting(old, name);
  return renameSize(changed, found.name, name);
}

/** A size reaches steps nobody named here, so the template, the list and the solid modeller all try it before the save: no step that built may stop. */
async function sizesHold(old: Design, next: Design): Promise<void> {
  buildAround(checkKept(next));
  await stillBuilds(old, (await lookOver(next)).notBuilt);
}
/** No step that built before may stop. stuck: the steps that do not build now. One that did not build before is let be, so a broken design can be mended step by step. turnedOn: a step just turned on, which may wait on one still off but may not be broken. */
export async function stillBuilds(old: Design, stuck: readonly { name: string; state: string; why?: string }[], turnedOn?: string): Promise<void> {
  if (!stuck.length) return;
  const it = stuck.find((s) => s.name === turnedOn);
  if (it?.state === "broken") throw new Refusal(about(it.name, it.why!.replace(/\.?$/, ".")));
  const before = new Set((await lookOver(old)).notBuilt.map((s) => s.name)), broke = stuck.find((s) => s !== it && !before.has(s.name));
  if (broke) throw new Refusal(stopped(broke.name, broke.why!));
}

/** A solid step is not saved on when the modeller could not look at it: nothing else knows whether it builds. */
export function mustBeSeen(unseen: string | undefined): void {
  if (unseen) throw new Refusal(`The solid modeller did not look at this change, so it is not known whether it builds. ${unseen}`.replace(/\.?$/, "."));
}

/** The step called this. unnamed: what is said when a setting stands where the name goes. */
export function named(list: readonly DrawnStep[], name: string, unnamed: string): DrawnStep {
  // A name made on screen that starts with -- would be read as an option, so it is typed with a space before it.
  const at = (typed: string) => list.find((s) => s.name.toLowerCase() === typed.toLowerCase());
  const found = at(name) ?? (name.startsWith(" --") ? at(name.slice(1)) : undefined);
  if (found) return found;
  // A setting where the name goes, and no step is called that: the name was left out.
  if (SETTING.test(name)) throw new Refusal(unnamed);
  throw new Refusal(`There is no drawn step called "${name}". ${list.length ? `The steps are: ${list.map((s) => `${s.name} (${s.kind})`).join(", ")}.` : "There are no drawn steps yet."}`);
}

/** The command a step is changed with, for one typed after another command. */
export const useInstead = (found: DrawnStep, file: string) => `use ivaldi ${found.kind in COMMANDS ? found.kind : "step"} "${file}" ...`;

const USES = ["plate", "sketch", "into", "tool"];
/** The list after a step got a new name: whatever is made from it follows (E16). */
export const follow = (list: readonly DrawnStep[], from: string, to: string): DrawnStep[] => list.map((s) => {
  const out = { ...s } as Fields;
  for (const k of USES) if (out[k] === from) out[k] = to;
  return out as unknown as DrawnStep;
});

/** The list without a step, which stays while another one is made from it. */
export function without(list: readonly DrawnStep[], found: DrawnStep, file: string): DrawnStep[] {
  const user = list.map((s) => s as unknown as Fields).find((s) => USES.some((k) => s[k] === found.name));
  if (user) {
    const how = user.into === found.name ? "changes" : "is made from";
    throw new Refusal(`"${String(user.name)}" ${how} "${found.name}", so "${found.name}" stays. Take "${String(user.name)}" out first: ivaldi step "${file}" remove "${String(user.name)}".`);
  }
  return list.filter((s) => s !== found);
}

/** ivaldi plate, ivaldi member, ivaldi flange, ivaldi step and ivaldi size: <design.json> <what to do> <name> ... */
export async function drawnCommand(a: DrawnArgs, who: () => Who): Promise<Answer> {
  const [file, action, name, ...more] = a.pos;
  const verbs = VERBS[a.command]!;
  const usage = `Usage: ${COMMANDS[a.command]!.usage}`;
  if (file === undefined || action === undefined || !verbs.includes(action)) {
    throw new Refusal(`Say what to do: ${verbs.slice(0, -1).join(", ")} or ${verbs.at(-1)}.\n${usage}`);
  }
  if (action === "list") {
    if (name !== undefined) throw new Refusal(usage);
    return a.command === "size" ? listSizes(kept(file)) : listSteps(kept(file));
  }
  const unnamed = `Name the ${a.command} after ${action}`;
  if (!name?.trim()) throw new Refusal(`${unnamed}.\n${usage}`);
  if ((action === "add" || action === "frame" || a.command === "size") && SETTING.test(name)) throw new Refusal(`${unnamed}: "${name}" reads as a setting.\n${usage}`);
  const typedMore = more.length || Object.keys(a.many).length;
  const takesMore = a.command !== "step" && action !== "remove";
  if (typedMore && !takesMore) throw new Refusal(`"${action}" takes only the name.\n${usage}`);
  const w = who();
  const old = kept(file);
  const list = old.drawn ?? [];
  const words = settings(more, { size: "value=24", flange: "height=2" }[a.command]); // CAD: an example line
  const out = a.opt["--out"], version = a.opt["--version"]?.trim();
  const where = { folder: path.dirname(path.resolve(out ?? file)), ...(out ? { out } : {}), ...(version ? { version } : {}) };
  if (a.command === "size") {
    let sized: Design;
    try {
      sized = resized(old, action, name, words);
      const drawn = (await solvedDrawing(sized)) as DrawnStep[] | undefined; // first, so the look is at the sketches the save writes
      if (drawn) sized = { ...sized, drawn };
      await sizesHold(old, sized);
    } catch (e) { throw e instanceof Refusal ? new Refusal(`${e.message} Nothing was written.`) : e; }
    // A rename reaches the template's settings too.
    return saveVersion(old, Object.fromEntries(Object.entries(sized.params).filter(([k, v]) => old.params[k] !== v)), w, where, sized.drawn, sized.sizes);
  }

  let next: DrawnStep[];
  const made = new Set<string>(), plates: string[] = [];
  let renamed: { from: string; to: string } | undefined, turnedOn: DrawnStep | undefined;
  if (action === "add") {
    const step: Fields = a.command === "plate" ? { kind: "plate", name, plane: "front", r: 0, holes: [], slots: [] } : a.command === "flange" ? { kind: "flange", name, angle: 90, way: "up" } : { kind: "member", name }; // CAD: a square bend
    edit(file, step, words, a.many, true);
    if (a.command !== "flange") needs(a.command, step); // a flange says its own
    next = [...list, step as unknown as DrawnStep];
    made.add(name);
    if (step.kind === "flange") plates.push(String(step.plate));
  } else if (action === "frame") {
    const tubes = frame(name, words);
    next = [...list, ...tubes];
    for (const t of tubes) made.add(t.name);
  } else {
    const found = named(list, name, `${unnamed}.\n${usage}`), i = list.indexOf(found);
    if (a.command !== "step" && found.kind !== a.command) {
      throw new Refusal(`"${found.name}" is ${found.kind === "extrude" ? "an" : "a"} ${found.kind}, not a ${a.command}: ${useInstead(found, file)}`);
    }
    if (found.kind === "flange") plates.push(found.plate);
    if (action === "change") {
      if (!typedMore) throw new Refusal(`Say what to change, as name=value.\n${usage}`);
      const step: Fields = { ...found };
      edit(file, step, words, a.many, false);
      const changed = step as unknown as DrawnStep;
      next = list.with(i, changed);
      made.add(changed.name);
      if (changed.kind === "flange") plates.push(changed.plate);
      if (changed.name !== found.name) {
        renamed = { from: found.name, to: changed.name };
        next = follow(next, found.name, changed.name);
      }
    } else if (action === "remove") {
      if (found.kind === "flange" && (found.holes?.length || found.slots?.length)) {
        const key = found.holes?.length ? "hole" : "slot";
        throw new Refusal(`"${found.name}" still carries ${key} 1. Clear its cuts first with ${key}s=none.`);
      }
      next = without(list, found, file);
    } else if (action === "earlier" || action === "later") {
      const to = action === "earlier" ? i - 1 : i + 1;
      if (to < 0 || to >= list.length) throw new Refusal(`"${found.name}" is already the ${action === "earlier" ? "first" : "last"} step.`);
      canMove(list, i, action === "earlier" ? to : to + 1);
      next = list.toSpliced(i, 1).toSpliced(to, 0, found);
    } else {
      const off = action === "off";
      if (!!found.off === off) throw new Refusal(`"${found.name}" is already ${off ? stepWords.off : "on"}.`);
      if (!off) turnedOn = found;
      const { off: _off, ...rest } = found;
      next = list.with(i, (off ? { ...rest, off: true } : rest) as DrawnStep);
    }
  }
  if (made.size) mustBuild(old, next, made, renamed);
  // The drawing as it will be gets the check the screen's Save asks first, so a plate from a sketch not fully sized is
  // never saved on. Turning a step off is how such a design is put right, so that is saved even while another step fails.
  try { next = ((await solvedDrawing({ ...old, drawn: next })) as DrawnStep[] | undefined) ?? next; }
  catch (e) { if (action !== "off") throw e instanceof Refusal ? refused(e.message) : e; }
  if (action !== "off" && !made.size) { // the solid modeller looks too: only it knows a cut that misses, or a part used up under a later step
    try {
      const design = { ...old, drawn: next };
      if (turnedOn) checkKept(design); // the save would refuse it all the same, but not say that nothing was written
      const { notBuilt, unseen } = await lookOver(design);
      if (turnedOn && !(turnedOn.kind in VERBS)) mustBeSeen(unseen); // a plate, a member and a flange are core's to judge
      await stillBuilds(old, notBuilt, turnedOn?.name);
    } catch (e) { throw e instanceof Refusal ? refused(e.message) : e; }
  }

  const answer = await saveVersion(old, {}, w, where, next);
  return a.command === "flange" ? withFlats(answer, old, plates, [...made][0]) : answer;
}

/** Every drawn step in order, with its state and, for --json, what it holds. */
function listSteps(d: Design): Answer {
  const infos = walk(d).infos;
  const wide = Math.max(0, ...infos.map((s) => s.name.length));
  return {
    json: { steps: infos.map((s, i) => ({ ...s, step: d.drawn![i] })) },
    text: infos.length
      ? infos.map((s, i) => `  ${i + 1}. ${s.name.padEnd(wide)}  ${s.kind.padEnd("chamfer".length)}  ${s.state}${s.why ? `: ${s.why}` : ""}`).join("\n")
      : "There are no drawn steps in this design.",
  };
}

/** Every named size in order: what was typed, what it comes to and what uses it. */
function listSizes(d: Design): Answer {
  const { rows, error } = sizeRows(allOn(d));
  const wide = Math.max(0, ...rows.map((s) => s.name.length));
  const lines = rows.map((s) => {
    const comes = typeof s.value === "number" ? s.value : s.comes; // one that cannot be worked out says only what was typed
    return [`  ${s.name.padEnd(wide)} `, ...(typeof s.value === "string" ? [s.value] : []), ...(comes === undefined ? [] : [`${typeof s.value === "string" ? "= " : ""}${fractionWithDecimal(comes)}`]),
      ...(error ? [] : [s.usedBy.length ? ` used by ${s.usedBy.join(", ")}` : " not used"]), ...(s.note ? [`(${s.note})`] : [])].join(" ");
  });
  return { json: { sizes: rows, ...(error ? { error } : {}) }, text: [...lines, ...(error ? [error] : [])].join("\n") || "There are no named sizes in this design." };
}
