// Step 2.10: plates and members by command and by AI, as the form on screen makes them, and any drawn step moved, turned
// off or on, or taken out. This file only reads what was typed: core's checkDrawn is the rule for what a step may be, and
// saveVersion is the save (the same as "ivaldi set": one save at a time for a job, a new version, who and why recorded).
import fs from "node:fs";
import path from "node:path";
import { canMove, checkKept, parseInches, readSizeText, rectFrame, Refusal, walk, type Design, type DrawnStep, type RectFrame } from "@gerarden-cad/core";
import { COMMANDS } from "./guide.ts";
import { readDesign, saveVersion, solvedDrawing, type Answer } from "./index.ts";

export interface DrawnArgs { command: string; pos: string[]; opt: Record<string, string>; many: Record<string, string[]> }
type Who = { by: string; why: string };
type Fields = Record<string, unknown>;

const VERBS: Record<string, string[]> = {
  plate: ["add", "change", "remove"], member: ["add", "change", "remove", "frame"], step: ["list", "earlier", "later", "off", "on", "remove"],
};
const SIZE_HINT = "Type a size in inches, such as 12, 12-1/2 or 12.5, or the name of a named size."; // CAD: the ways a size is typed, not a shop size
/** Words added to core's refusal, saying what to type. */
const HINTS: [RegExp, string][] = [
  [/runs off the plate|runs into|overlap/, "Move it or make the plate bigger: --hole x,y,size or --slot x,y,long,wide, or w= and h=."],
  [/are called "/, "Type another name."],
  [/is not a named size|was expected/, SIZE_HINT],
  [/which is not fully sized/, "Size the sketch on screen."],
];
/** A refusal that says what to do, and that nothing was saved. */
const refused = (why: string) => new Refusal([why, ...HINTS.filter(([says]) => says.test(why)).map(([, hint]) => hint), "Nothing was written."].join(" "));
/** name=value. Where the name goes it is read as the name left out, so no step is given a name like it. */
const SETTING = /^[a-z]+=/;

const SIZE_KEYS = new Set(["w", "h", "r", "chamfer"]), POINT_KEYS = new Set(["at", "from", "to"]), CLEARABLE = new Set(["finish", "color", "assembly"]);
/** Each cut-out flag: the design file's list, and the values typed after it, in order. The last `optional` may be left out. */
const ROWS: Record<string, { key: string; keys: string[]; optional: number; typed: string }> = {
  "--hole": { key: "holes", keys: ["x", "y", "d"], optional: 0, typed: "x,y,size" },
  "--slot": { key: "slots", keys: ["x", "y", "w", "h", "r"], optional: 1, typed: "x,y,long,wide or x,y,long,wide,r" },
  "--notch": { key: "notches", keys: ["edge", "at", "w", "depth"], optional: 0, typed: "edge,at,wide,deep, such as top,6,1,1" },
  "--corner": { key: "shape", keys: ["x", "y", "r"], optional: 1, typed: "x,y or x,y,r" },
};

/** A size as typed: a number, or a formula with named sizes, kept as typed so it follows them (E16). */
function size(label: string, text: string): number | string {
  if (!text.trim()) throw new Refusal(`${label} is empty. ${SIZE_HINT}`);
  // Four places is the most the program shows (decimal()), so more would be saved as something nobody sees.
  if (/\.\d{5}/.test(text)) throw new Refusal(`${label}${text} has too many decimal places. Type at most four, such as 12.1235, or a fraction such as 12-1/8.`); // CAD: an example of the typing, not a shop size
  let n: number | string;
  try { n = parseInches(text); } catch { n = readSizeText(text); } // not a plain length: a formula
  if (typeof n === "number" && !Number.isFinite(n)) throw new Refusal(`${label}${text} is not a size. ${SIZE_HINT}`);
  return n;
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
function settings(words: string[]): [string, string][] {
  const out = new Map<string, string>();
  for (const word of words) {
    const at = word.indexOf("=");
    if (at < 1) throw new Refusal(`"${word}" is not a setting. Type name=value, such as w=12, and put quotes round a value with spaces.`);
    const key = word.slice(0, at);
    if (out.has(key)) throw new Refusal(`${key}= is given twice; give it once.`);
    out.set(key, word.slice(at + 1));
  }
  return [...out];
}

/** Each --hole, --slot, --notch or --corner as the design file holds it. */
function rows(flag: string, typed: string[]): Fields[] {
  const info = ROWS[flag]!;
  return typed.map((text) => {
    const parts = text.split(",").map((p) => p.trim());
    if (parts.length > info.keys.length || parts.length < info.keys.length - info.optional) throw new Refusal(`${flag} is ${info.typed}, not "${text}".`);
    const row: Fields = Object.fromEntries(parts.map((p, i) => [info.keys[i]!, info.keys[i] === "edge" ? p : size(`${flag} `, p)]));
    // A slot with no radius given has round ends, as the form on screen starts one.
    if (flag === "--slot" && row.r === undefined) {
      const { w, h } = row;
      if (typeof w !== "number" || typeof h !== "number") throw new Refusal(`Give this slot its corner radius too: --slot x,y,long,wide,r.`);
      row.r = Math.min(w, h) / 2;
    }
    return row;
  });
}

/** Puts what was typed into a plate or a member, and takes out the keys the form on screen leaves out. */
function edit(file: string, step: Fields, words: [string, string][], many: Record<string, string[]>, adding: boolean): void {
  const name = String(step.name);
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
 * turned on), and no step that built before may stop. Refused in core's words, before anything is written.
 */
function mustBuild(old: Design, next: DrawnStep[], made: Set<string>, renamed?: { from: string; to: string }): void {
  const before = new Map(walk(old).infos.map((i) => [renamed && i.name === renamed.from ? renamed.to : i.name, i.state]));
  const tried = next.map((s) => (made.has(s.name) && s.off ? { ...s, off: false } as DrawnStep : s));
  for (const i of walk({ ...old, drawn: tried }).infos) {
    if (i.state === "built" || i.state === "off") continue;
    const mine = made.has(i.name);
    // Waiting is never what was typed: a plate or member typed here is made from nothing.
    if (mine ? i.state === "waits" : before.get(i.name) !== "built") continue;
    throw refused(mine ? i.why! : `With this change "${i.name}" would no longer build: ${i.why}.`);
  }
}

/** The design, as the screen opens it: a step that does not build (its plate turned off) is kept, so it can be put right. */
function kept(file: string): Design {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return readDesign(file); } // no file, or not a design: refused in its words
  return checkKept(raw);
}

/** ivaldi plate, ivaldi member and ivaldi step: <design.json> <what to do> <name> ... */
export async function drawnCommand(a: DrawnArgs, who: () => Who): Promise<Answer> {
  const [file, action, name, ...more] = a.pos;
  const verbs = VERBS[a.command]!;
  const usage = `Usage: ${COMMANDS[a.command]!.usage}`;
  if (file === undefined || action === undefined || !verbs.includes(action)) {
    throw new Refusal(`Say what to do: ${verbs.slice(0, -1).join(", ")} or ${verbs.at(-1)}.\n${usage}`);
  }
  if (action === "list") {
    if (name !== undefined) throw new Refusal(usage);
    return listSteps(kept(file));
  }
  const unnamed = `Name the ${a.command} after ${action}`;
  if (!name?.trim()) throw new Refusal(`${unnamed}.\n${usage}`);
  if ((action === "add" || action === "frame") && SETTING.test(name)) throw new Refusal(`${unnamed}: "${name}" reads as a setting.\n${usage}`);
  const typedMore = more.length || Object.keys(a.many).length;
  const takesMore = a.command !== "step" && action !== "remove";
  if (typedMore && !takesMore) throw new Refusal(`"${action}" takes only the name.\n${usage}`);
  const w = who();
  const old = kept(file);
  const list = old.drawn ?? [];
  const words = settings(more);

  let next: DrawnStep[];
  const made = new Set<string>();
  let renamed: { from: string; to: string } | undefined;
  if (action === "add") {
    const step: Fields = a.command === "plate" ? { kind: "plate", name, plane: "front", r: 0, holes: [], slots: [] } : { kind: "member", name };
    edit(file, step, words, a.many, true);
    needs(a.command, step);
    next = [...list, step as unknown as DrawnStep];
    made.add(name);
  } else if (action === "frame") {
    const tubes = frame(name, words);
    next = [...list, ...tubes];
    for (const t of tubes) made.add(t.name);
  } else {
    // A name made on screen that starts with -- would be read as an option, so it is typed with a space before it.
    const at = (typed: string) => list.findIndex((s) => s.name.toLowerCase() === typed.toLowerCase());
    const i = at(name) < 0 && name.startsWith(" --") ? at(name.slice(1)) : at(name);
    const found = list[i];
    // A setting where the name goes, and no step is called that: the name was left out.
    if (!found && SETTING.test(name)) throw new Refusal(`${unnamed}.\n${usage}`);
    if (!found) throw new Refusal(`There is no drawn step called "${name}". ${list.length ? `The steps are: ${list.map((s) => `${s.name} (${s.kind})`).join(", ")}.` : "There are no drawn steps yet."}`);
    if (a.command !== "step" && found.kind !== a.command) {
      throw new Refusal(`"${found.name}" is a ${found.kind}, not a ${a.command}: use ivaldi ${found.kind === "plate" || found.kind === "member" ? found.kind : "step"} "${file}" ...`);
    }
    if (action === "change") {
      if (!typedMore) throw new Refusal(`Say what to change, as name=value.\n${usage}`);
      const step: Fields = { ...found };
      edit(file, step, words, a.many, false);
      const changed = step as unknown as DrawnStep;
      next = list.with(i, changed);
      made.add(changed.name);
      if (changed.name !== found.name) {
        renamed = { from: found.name, to: changed.name };
        // Whatever is made from it follows the new name (E16).
        next = next.map((s) => {
          const out = { ...s } as Fields;
          for (const k of ["plate", "sketch", "into", "tool"]) if (out[k] === found.name) out[k] = changed.name;
          return out as unknown as DrawnStep;
        });
      }
    } else if (action === "remove") {
      const user = list.map((s) => s as unknown as Fields).find((s) => ["plate", "sketch", "into", "tool"].some((k) => s[k] === found.name));
      if (user) {
        const how = user.into === found.name ? "changes" : "is made from";
        throw new Refusal(`"${String(user.name)}" ${how} "${found.name}", so "${found.name}" stays. Take "${String(user.name)}" out first: ivaldi step "${file}" remove "${String(user.name)}".`);
      }
      next = list.toSpliced(i, 1);
    } else if (action === "earlier" || action === "later") {
      const to = action === "earlier" ? i - 1 : i + 1;
      if (to < 0 || to >= list.length) throw new Refusal(`"${found.name}" is already the ${action === "earlier" ? "first" : "last"} step.`);
      canMove(list, i, action === "earlier" ? to : to + 1);
      next = list.toSpliced(i, 1).toSpliced(to, 0, found);
    } else {
      const off = action === "off";
      if (!!found.off === off) throw new Refusal(`"${found.name}" is already ${off ? "turned off" : "on"}.`);
      const { off: _off, ...rest } = found;
      next = list.with(i, (off ? { ...rest, off: true } : rest) as DrawnStep);
    }
  }
  if (made.size) mustBuild(old, next, made, renamed);
  // The drawing as it will be gets the check the screen's Save asks first, so a plate from a sketch not fully sized is
  // never saved on. Turning a step off is how such a design is put right, so that is saved even while another step fails.
  try { next = ((await solvedDrawing({ ...old, drawn: next })) as DrawnStep[] | undefined) ?? next; }
  catch (e) { if (action !== "off") throw e instanceof Refusal ? refused(e.message) : e; }

  const out = a.opt["--out"], version = a.opt["--version"]?.trim();
  const saved = await saveVersion(old, {}, w, { folder: path.dirname(path.resolve(out ?? file)), ...(out ? { out } : {}), ...(version ? { version } : {}) }, next);
  // What the change left waiting or broken (a plate turned off under its flange), said by name.
  const stuck = walk(saved.json.design as Design).infos.filter((s) => s.state === "waits" || s.state === "broken")
    .map((s) => `  "${s.name}" ${s.state === "waits" ? s.why : `does not build: ${s.why}`}.`);
  return { ...saved, text: [saved.text, ...stuck].join("\n") };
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
