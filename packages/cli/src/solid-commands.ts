// Step 2.8e: sketches and solids by command and by AI, each change one step of the drawn list the screen's timeline shows.
// This file only reads what was typed. Core draws the shapes (placeShape, the tools the screen draws with) and says what a
// step may be, the solid modeller tries every change before it is kept, and saveVersion is the save.
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { buildAround, checkKept, COUNTERSINK, decimal, lockWords, PrecisionRefusal, Refusal, sketchTools as T, solidsWeight, solidsWith, SOLID_MATERIALS, typedSize, walk, weight, withMaterial, type Design, type DrawnSketch, type DrawnStep, type SolidPart } from "@gerarden-cad/core";
import { either, FARTHEST, SMALLEST } from "@gerarden-cad/core/drawn-common";
import { editShape, placeShape, type Caught } from "@gerarden-cad/core/sketch-draw";
import { breakAt, extend, trim, type Edited } from "@gerarden-cad/core/sketch-edit";
import { offset } from "@gerarden-cad/core/sketch-offset";
import { lookOver } from "@gerarden-cad/server/src/solids.ts";
import { about, follow, kept, mustBeSeen, mustBuild, named, refused, SETTING, settings, SIZE_HINT, stillBuilds, useInstead, without, type DrawnArgs } from "./drawn-commands.ts";
import { COMMANDS } from "./guide.ts";
import { saveVersion, solvedDrawing, type Answer } from "./index.ts";

type Fields = Record<string, unknown>;
type SolidArgs = DrawnArgs & { flag?: Record<string, boolean> };

/** A plain number in its range, named by its box: a place, or a size of a sketch's shape. */
function number(box: string, text: string, least: number, most: number, unit = "inches"): number {
  const must = `${box} must be ${least > 0 ? `at least ${least === SMALLEST ? "1/16" : least}` : least < 0 ? `from ${least}` : "more than 0"} ${least < 0 ? "to" : "and at most"} ${most} ${unit}, not "${text.trim()}".`; // CAD: 1/16 is core SMALLEST
  let n: number | string;
  try { n = typedSize(text, `${box} `); } catch (e) { throw e instanceof PrecisionRefusal ? e : new Refusal(must); }
  if (typeof n === "string") throw new Refusal(`${must} A named size or a formula with one does not work here yet: type the number.`);
  if (n < least || n > most || (least === 0 && n === 0)) throw new Refusal(must);
  return n;
}
/** A size box of a solid step (step 2.8h): a number in its range, or a formula with named sizes, which core works out. */
const sized = (box: string, text: string, most = FARTHEST, unit?: string, least = 0) => {
  try { if (typeof typedSize(text) === "string") return text.trim(); } catch { /* number() refuses it, with the range */ }
  return number(box, text, least, most, unit);
};
const length = (box: string, text: string) => {
  if (!text.trim()) throw new Refusal(`${box} is empty. ${SIZE_HINT} ${box} is more than 0 and at most ${FARTHEST} inches.`);
  return sized(box, text);
};
/** A hole's wider top (step 2.8g): its sizes with commas between, each a key, what it is called and how it is read; none takes it off. */
const topOf = (box: string, typed: string, how: string, least: number, sizes: [key: string, called: string, read: (box: string, text: string) => unknown][]) => {
  if (/^none$/i.test(typed.trim())) return undefined;
  const parts = typed.split(",");
  if (parts.length < least || parts.length > sizes.length) throw new Refusal(`${box} is ${how}, or none to take it off, not "${typed}".`);
  return Object.fromEntries(parts.map((p, i) => { const [key, called, read] = sizes[i]!; return [key, read(`${box} ${called}`, p)]; }));
};
const counterbore = (box: string, typed: string) => topOf(box, typed, "how far across and how deep, such as counterbore=1,1/4", 2, [["d", "across", length], ["depth", "deep", length]]); // CAD: an example, and its two sizes
const countersink = (box: string, typed: string) => {
  const c = topOf(box, typed, `how far across, and its angle when that is not ${COUNTERSINK.angle} degrees, such as countersink=1 or countersink=1,90`, 1, [["d", "across", length], ["angle", "angle", (b, t) => sized(b, t, COUNTERSINK.most, "degrees", COUNTERSINK.least)]]); // CAD: an example
  return c && { ...c, angle: c.angle ?? COUNTERSINK.angle };
};
const place = (box: string, text: string) => number(box, text, -FARTHEST, FARTHEST);
export const oneOf = <V>(box: string, text: string, all: Readonly<Record<string, V>>): V => {
  const key = Object.keys(all).find((k) => k.toLowerCase() === text.trim().toLowerCase());
  if (key === undefined) throw new Refusal(`${box} is ${either(Object.keys(all))}, not "${text}".`);
  return all[key]!;
};
export const same = <K extends string>(...all: K[]) => Object.fromEntries(all.map((k) => [k, k])) as Record<K, K>;

const PLANES = same("top", "front", "side"), WAYS = same("away", "toward", "both"), OPS = same("new", "join", "cut", "intersect"), COMBINES = same("join", "cut", "intersect");
const OPEN = {
  top: { axis: "Z", side: "max" }, bottom: { axis: "Z", side: "min" }, front: { axis: "Y", side: "min" },
  back: { axis: "Y", side: "max" }, left: { axis: "X", side: "min" }, right: { axis: "X", side: "max" },
};
export const text = (box: string, typed: string) => { if (!typed.trim()) throw new Refusal(`${box} is empty: give the name of a step.`); return typed; };
const material = (box: string, typed: string) => oneOf(box, typed, same(...SOLID_MATERIALS.keys()));
const MADE = { op: (b: string, t: string) => oneOf(b, t, OPS), into: text, material };

/** What a command takes besides name=: how each setting is read, which ones a new step needs, and an example of each of those. */
export interface Takes { reads: Record<string, (box: string, typed: string) => unknown>; need: Record<string, string> }
const TAKES: Record<string, Takes> = {
  sketch: { reads: { plane: (b, t) => oneOf(b, t, PLANES), at: point }, need: { plane: "plane=top" } },
  extrude: { reads: { sketch: text, distance: length, way: (b, t) => oneOf(b, t, WAYS), ...MADE }, need: { sketch: 'sketch="Outline"', distance: "distance=1" } }, // CAD: an example
  revolve: { reads: { sketch: text, axis: (b, t) => oneOf(b, t, same("x", "y")), angle: (b, t) => sized(b, t, 360, "degrees"), ...MADE }, need: { sketch: 'sketch="Outline"', axis: "axis=y" } }, // CAD: once round, in degrees
  hole: { reads: { sketch: text, into: text, depth: (b, t) => (/^through$/i.test(t.trim()) ? "through" : length(`${b} (or through)`, t)), counterbore, countersink }, need: { sketch: 'sketch="Bolt"', into: 'into="Block"' } },
  fillet: { reads: { into: text, edges, r: length }, need: { into: 'into="Block"', edges: "edges=Z", r: "r=1/4" } }, // CAD: an example
  chamfer: { reads: { into: text, edges, d: length }, need: { into: 'into="Block"', edges: "edges=Z", d: "d=1/8" } }, // CAD: an example
  shell: { reads: { into: text, open: (b, t) => oneOf(b, t, OPEN), thickness: length }, need: { into: 'into="Block"', open: "open=top", thickness: "thickness=1/8" } }, // CAD: an example
  combine: { reads: { op: (b, t) => oneOf(b, t, COMBINES), into: text, tool: text }, need: { op: "op=join", into: 'into="Block"', tool: 'tool="Post"' } },
};
function edges(box: string, typed: string) { return { straightAxis: oneOf(box, typed, same("X", "Y", "Z")) }; }
function point(box: string, typed: string): number[] {
  const parts = typed.split(",");
  if (parts.length !== "XYZ".length) throw new Refusal(`${box} is three sizes, X,Y,Z, such as at=0,0,30.`); // CAD: an example of a place
  return parts.map((p, i) => place(`${box} ${"XYZ"[i]}`, p));
}

/** Each shape flag, and the values typed after it. */
const SHAPES: Record<string, { keys: string[]; typed: string; put: (s: DrawnSketch, v: number[]) => Promise<DrawnSketch> }> = {
  "--rect": { keys: ["x", "y", "wide", "high"], typed: "x,y,wide,high", put: async (s, [x, y, w, h]) => (await placeShape(s, { shape: "rectangle", at: [held(x!, y!), free(x! + w!, y! + h!)], width: w!, height: h! }, solve)).sketch },
  "--circle": { keys: ["x", "y", "size"], typed: "x,y,size", put: async (s, [x, y, d]) => (await placeShape(s, { shape: "circle", at: [held(x!, y!), free(x! + d!, y!)], diameter: d! }, solve)).sketch },
  "--slot": { keys: ["x", "y", "long", "wide"], typed: "x,y,long,wide", put: slot },
  "--polygon": { keys: ["x", "y", "sides", "size"], typed: "x,y,sides,size", put: polygon },
};
/** A place a shape is held at: core locks it where it is, as the screen locks where a shape was begun. */
const held = (x: number, y: number): Caught => ({ at: [x, y], kind: "corner" });
const free = (x: number, y: number): Caught => ({ at: [x, y], kind: "free" });
// Loaded with the first shape, as in index.ts: the solver's program is not for commands that draw nothing.
const solve = async (s: DrawnSketch) => (await import("@gerarden-cad/solver")).solveSketch(s);

/** A slot by its middle, whole length and width, as a plate's --slot; core has it by its two end centres. */
async function slot(s: DrawnSketch, [x, y, long, wide]: number[]): Promise<DrawnSketch> {
  if (long === wide) throw new Refusal(`--slot is as long as it is wide (${decimal(long!)}), which is a circle: use --circle x,y,size.`);
  const up = wide! > long!, width = Math.min(long!, wide!), run = Math.abs(long! - wide!), way = up ? "plumb" as const : "level" as const;
  const a = held(up ? x! : x! - run / 2, up ? y! - run / 2 : y!), b: Caught = { at: up ? [x!, y! + run / 2] : [x! + run / 2, y!], kind: way, way };
  return (await placeShape(s, { shape: "slot", at: [a, b, a], length: run, width }, solve)).sketch;
}
/** An even-sided shape with one side level at the bottom, held by its middle; the size is that of the circle its corners stand on. */
async function polygon(s: DrawnSketch, [x, y, sides, d]: number[]): Promise<DrawnSketch> {
  const turn = -Math.PI / 2 - Math.PI / sides!, made = T.polygon(s, [x!, y!], [x! + d! / 2 * Math.cos(turn), y! + d! / 2 * Math.sin(turn)], sides!);
  const [round, bottom] = made.items as [string, string];
  let now = made.sketch;
  for (const lock of [{ fixed: made.points[0]! }, { horizontal: bottom }, { size: round, value: d! }]) now = T.addLock(now, lock).sketch;
  const said = await solve(now);
  if (said.status !== "solved") throw new Refusal(`"${s.name}": ${said.message}`);
  return said.sketch;
}

/** The sketch with these shapes and no others, each as typed. */
async function draw(s: DrawnSketch, many: Record<string, string[]>): Promise<DrawnSketch> {
  const { file: _, ...rest } = s; // what is typed did not come from that file
  let now: DrawnSketch = { ...rest, points: {}, items: {}, locks: {} };
  for (const [flag, typed] of Object.entries(many)) for (const [n, one] of typed.entries()) {
    const { keys, typed: how, put } = SHAPES[flag]!, parts = one.split(",");
    if (parts.length !== keys.length) throw new Refusal(`${flag} is ${how}, not "${one}".`);
    now = await put(now, parts.map((p, i) => {
      const key = keys[i]!, box = `${flag} ${n + 1} ${key}`;
      if (key !== "sides") return key === "x" || key === "y" ? place(box, p) : number(box, p, SMALLEST, FARTHEST);
      if (!/^\d+$/.test(p.trim()) || Number(p) < 3 || Number(p) > 12) throw new Refusal(`${box} must be a whole number from 3 to 12, not "${p}".`); // CAD: as core's polygon tool takes them
      return Number(p);
    }));
  }
  return now;
}

/** What was typed, put in the step. */
export function put(kind: string, step: Fields, words: [string, string][], adding: boolean, takes = TAKES[kind]!): void {
  const { reads, need } = takes, name = String(step.name);
  for (const [key, typed] of words) {
    if (key === "name" && !adding) {
      if (!typed.trim() || SETTING.test(typed) || typed.startsWith("--")) throw new Refusal(`"${typed}" cannot be a name: it is empty, or reads as a setting or an option. Type another name.`);
      step.name = typed;
    } else if (!Object.hasOwn(reads, key)) {
      throw new Refusal(`"${name}": ${kind === "extrude" ? "an" : "a"} ${kind} takes ${Object.keys(reads).join("=, ")}=${adding ? "" : ", and name= to rename it"}, not ${key}=.`);
    } else {
      const value = reads[key]!(`${key}=`, typed);
      if (value === undefined) delete step[key]; else step[key] = value;
    }
  }
  const { op, into } = step;
  if (kind !== "combine" && op !== undefined && op !== "new" && words.some(([k]) => k === "material")) {
    throw new Refusal(`"${name}": op=${op} changes "${into ?? "a part"}", so it has no material of its own: give material= to that part.`);
  }
  const missing = Object.keys(need).filter((k) => step[k] === undefined);
  if (missing.length) throw new Refusal(`"${name}": give ${missing.map((k) => `${k}=`).join(", ")} for a new ${kind}, for example ${missing.map((k) => need[k]).join(" ")}.`);
}

/** Which way an extrude goes when it is not said, as on screen: out of what its sketch is drawn on, and into it for a cut. */
function wayOf(step: Fields, list: readonly DrawnStep[]): "away" | "toward" {
  const sk = list.find((s) => s.name === step.sketch), out = !!(sk as DrawnSketch | undefined)?.toward;
  return out === (step.op !== "cut") ? "toward" : "away";
}

/** What the solid modeller says before anything is written: each step made here builds, and none that built before stops. */
async function modellerAgrees(old: Design, next: Design, made: Set<string>): Promise<void> {
  // One that is turned off is tried turned on, as for a plate.
  const tried = { ...next, drawn: next.drawn!.map((s) => (made.has(s.name) && s.off ? { ...s, off: false } as DrawnStep : s)) };
  buildAround(checkKept(tried)); // the parts beside the solids: refused here in core's words
  const { notBuilt, unseen } = await lookOver(tried);
  mustBeSeen(unseen);
  const mine = notBuilt.find((s) => made.has(s.name));
  if (mine) throw new Refusal(about(mine.name, mine.why!.replace(/\.?$/, ".")));
  await stillBuilds(old, notBuilt);
}

/** The solids of a design as the modeller measured them, and what the whole design weighs: null while one of them has no known weight. */
async function measured(d: Design): Promise<{ solids: SolidPart[]; weightLb: number | null }> {
  await lookOver(d);
  const { parts } = buildAround(checkKept(d)), solids = solidsWith(parts);
  return { solids, weightLb: solids.some((s) => s.weightLb === null) ? null : parts.reduce((n, p) => n + weight(p), 0) + solidsWeight(solids) };
}
const fact = ({ name, material, volume, weightLb, sizeText, why, made }: SolidPart) => ({ name, material, volume, weightLb, sizeText, made, ...(why ? { why } : {}) });
const inWords = (s: SolidPart) => `${s.volume === null ? "volume not known" : `${s.volume.toFixed(4)} cu in`}, ${s.weightLb === null ? `not weighed (${s.why})` : `${s.weightLb.toFixed(2)} lb`} ${s.material}${s.sizeText ? `, ${s.sizeText}` : ""}`; // CAD: decimals said
/** A line for each solid that is new, changed or gone. */
function changedSolids(before: SolidPart[], after: SolidPart[]): string[] {
  const was = new Map(before.map((s) => [s.name, inWords(s)]));
  return [...after.flatMap((s) => { const now = inWords(s), old = was.get(s.name); return now === old ? [] : [`  ${s.name}: ${now}${old === undefined ? "" : ` (was ${old})`}`]; }),
    ...before.filter((s) => !after.some((x) => x.name === s.name)).map((s) => `  ${s.name} is no longer a part of its own (was ${was.get(s.name)})`)];
}

/** The design before, with the new name in it, to compare the one after with. */
const renamedIn = (d: Design, renamed?: { from: string; to: string }): Design => (renamed
  ? { ...d, drawn: follow(d.drawn!, renamed.from, renamed.to).map((s) => (s.name === renamed.from ? { ...s, name: renamed.to } : s)) } : d);

/** The drawn list after what was typed, the steps it made, a new name if one was given, and what else to say. */
async function changed(a: DrawnArgs, old: Design, action: string, name: string, words: [string, string][], unnamed: string): Promise<{ next: DrawnStep[]; made: Set<string>; renamed?: { from: string; to: string }; said?: string[] }> {
  const kind = a.command, list = old.drawn ?? [], shapes = Object.keys(a.many).length > 0;
  if (action === "add") {
    const step: Fields = kind === "sketch" ? { ...T.newSketch(name, "top", [0, 0, 0], true), plane: undefined } : { kind, name };
    if (kind === "hole") step.depth = "through"; // as the screen starts one
    put(kind, step, words, true);
    if (kind === "sketch") {
      if (!shapes) throw new Refusal(`"${name}": give one shape or more, such as --rect 0,0,6,4 or --circle 3,2,1/2.`); // CAD: an example line
      return { next: [...list, await draw(step as unknown as DrawnSketch, a.many)], made: new Set([name]) };
    }
    if (step.material === "steel") delete step.material; // steel leaves the step as the screen has it
    if (kind === "extrude") step.way ??= wayOf(step, list);
    if (step.op !== "intersect" || kind === "combine") return { next: [...list, step as unknown as DrawnStep], made: new Set([name]) };
    // Crossed with a part that is there: on screen too that is a new part and then a Combine.
    if (step.into === undefined) throw new Refusal(`"${name}": give into=, the part to cross it with, such as into="Block".`);
    const { op, into, ...shape } = step, cross = `${name} intersect`;
    return { next: [...list, shape as unknown as DrawnStep, { kind: "combine", name: cross, into, tool: name, op } as DrawnStep], made: new Set([name, cross]) };
  }
  const found = named(list, name, unnamed);
  if (found.kind !== kind) throw new Refusal(`"${found.name}" is made with ${found.kind}, not ${kind}: ${useInstead(found, a.pos[0]!)}`);
  if (action === "remove") return { next: without(list, found, a.pos[0]!), made: new Set() };
  if (!words.length && !shapes) throw new Refusal(`Say what to change, as name=value.\nUsage: ${COMMANDS[kind]!.usage}`);
  const was = found as unknown as Fields;
  let step: Fields = { ...was };
  put(kind, step, words, false);
  if (step.op === "intersect" && kind !== "combine") throw new Refusal(`"${found.name}": op=intersect works with add only. To cross it with another part, use ivaldi combine "${a.pos[0]}" add ... op=intersect.`);
  if (step.op === "new") { delete step.into; if (was.op === undefined) delete step.op; } // a new part already
  // As on screen, a new part or a join turned into a cut goes the other way, and back. Nothing else turns one round.
  const said: string[] = [];
  if (kind === "extrude" && (step.op === "cut") !== (was.op === "cut") && was.way !== "both" && !words.some(([k]) => k === "way")) {
    step.way = wayOf(step, list);
    if (step.way !== (was.way ?? "away")) said.push(`  "${String(step.name)}" now goes ${step.way === "toward" ? "toward you" : "away from you"}, as ${step.op === "cut" ? "a cut" : step.op === "join" ? "a join" : "a new part"} does unless way= says another.`);
  }
  if (shapes) step = await draw(step as unknown as DrawnSketch, a.many) as unknown as Fields;
  const to = String(step.name), made = new Set([to]), renamed = to === found.name ? undefined : { from: found.name, to };
  // The new name and the rest first, the material last by the rule the screen's list uses: what a Join used up follows.
  const picked = words.some(([k]) => k === "material") ? String(step.material) : undefined;
  if (picked !== undefined) { if (was.material === undefined) delete step.material; else step.material = was.material; }
  let next = list.map((s) => (s === found ? step as unknown as DrawnStep : s));
  if (renamed) next = follow(next, found.name, to);
  if (picked !== undefined) {
    const on = { ...old, drawn: next.map((s) => (s.name === to && s.off ? { ...s, off: false } as DrawnStep : s)) }, there = (await measured(on)).solids.map((s) => s.name);
    if (!there.includes(to)) await modellerAgrees(renamedIn(old, renamed), on, made); // it does not build: that is said, not that it is no solid
    next = withMaterial(next, there, to, picked);
  }
  if (isDeepStrictEqual(next, list)) throw new Refusal(`"${found.name}" is like that already, so nothing changes.`);
  return { next, made, said, ...(renamed ? { renamed } : {}) };
}

const CUTS = { trim, extend, break: breakAt, offset: undefined };
/** Where on a sketch something is, in numbers. */
const spot = (p: readonly number[]) => p.map((n) => decimal(n)).join(", ");
/** One change of a sketch in words: what is new, what went, and which locks say something else now. */
function editWords(m: Edited & { message: string; lost?: string[]; size?: string }): string[] {
  const { items, points } = m.sketch, at = (p: string) => spot(points[p]!);
  const where = (id: string) => { const it = items[id]!; return "circle" in it ? `circle ${id}, ${decimal(it.d)} across, about ${at(it.circle)}` : "arc" in it ? `arc ${id} from ${at(it.arc[1])} round to ${at(it.arc[2])}` : `line ${id} from ${at(it.line[0])} to ${at(it.line[1])}`; };
  const say = (what: string, all: string[] = []) => (all.length ? [`    ${what}: ${all.join("; ")}`] : []);
  return [
    ...say("new", m.items.filter((id) => !m.guides.includes(id)).map(where)),
    ...say("now", m.cut.filter((id) => !m.guides.includes(id)).map(where)),
    ...say("gone", m.gone),
    ...say("no room was left for", m.lost),
    ...say(m.size ? "guide lines that hold it" : "stays as a guide line, for what it holds", m.guides.map(where)),
    ...say("held by one size", m.size ? [`${m.size}, ${lockWords(m.sketch.locks![m.size]!)}`] : []),
    ...say("not held any more", m.off.map((k) => `${k.id}, ${k.was}`)),
    ...say("held another way", m.turned.map((k) => `${k.id}, ${k.now} (was ${k.was})`)),
    `    ${m.message}`,
  ];
}

/** Trim, extend, break and offset (step 4.9a): one change after another in the order typed, kept as one version. */
async function reshaped(a: SolidArgs, old: Design, action: keyof typeof CUTS, name: string, words: [string, string][], unnamed: string) {
  const list = old.drawn ?? [], found = named(list, name, unnamed), tool = CUTS[action];
  if (found.kind !== "sketch") throw new Refusal(`"${found.name}" is made with ${found.kind}, not sketch: ${useInstead(found, a.pos[0]!)}`);
  const two = (box: string, typed: string[]): [number, number] => [place(`${box} x`, typed[0]!), place(`${box} y`, typed[1]!)];
  const near = (a.many["--near"] ?? []).map((typed, i) => {
    const parts = typed.split(","), of = parts[2]?.trim(); // CAD: x, y and then the item
    if (parts.length < 2 || parts.length > 3 || of === "") throw new Refusal(`--near is x,y on the sketch, beside the line that is meant, or x,y,l1 to say which one, not "${typed}".`); // CAD: a count
    return { at: two(`--near ${i + 1}`, parts), of };
  });
  if (!near.length) throw new Refusal(`Say where, with --near x,y on the sketch beside the line that is meant, such as --near 5,0.`); // CAD: an example of a place
  const given = Object.fromEntries(words), takes = tool ? [] : ["distance", "toward", "corners", "chain"], odd = Object.keys(given).find((k) => !takes.includes(k));
  if (odd !== undefined) throw new Refusal(`${action} takes ${tool ? "--near only" : `${takes.join("=, ")}= and --near`}, not ${odd}=.`);
  let edit = (s: DrawnSketch, n: (typeof near)[number], guide: boolean): Edited => tool!(s, n.at, n.of, guide);
  if (!tool) {
    if (given.distance === undefined || given.toward === undefined) throw new Refusal(`offset needs distance= and toward=x,y, a place on the side the copy goes to, such as distance=1/2 toward=3,2.`); // CAD: an example
    const d = number("distance=", given.distance, 0, FARTHEST), to = given.toward.split(",");
    if (to.length !== 2) throw new Refusal(`toward= is x,y, a place on the side the copy goes to, not "${given.toward}".`); // CAD: across and up
    const toward = two("toward=", to), round = oneOf("corners=", given.corners ?? "sharp", { sharp: false, round: true }), alone = oneOf("chain=", given.chain ?? "yes", { yes: false, no: true });
    edit = (s, n) => offset(s, n.at, toward, d, { round, alone, ...(n.of === undefined ? {} : { of: n.of }) });
  }
  let now: DrawnSketch = found;
  const said: string[] = [], edits: object[] = [];
  for (const n of near) {
    const m = await editShape(now, (s, guide) => edit(s, n, guide), solve), { sketch, ...what } = m;
    now = sketch;
    said.push(`  ${action} near ${spot(n.at)}${n.of ? ` on ${n.of}` : ""}:`, ...editWords(m));
    edits.push({ near: n.at, ...what });
  }
  // A hole step drills the circles of its sketch: one less is a hole less, and nothing else would say so.
  const left = (s: DrawnSketch) => Object.keys(s.items).filter((id) => "circle" in s.items[id]! && !s.items[id]!.construction), less = left(found).filter((id) => !left(now).includes(id));
  const drills = list.filter((s) => s.kind === "hole" && s.sketch === found.name).map((s) => `"${s.name}"`);
  if (less.length && drills.length && !a.flag?.["--force"]) throw new Refusal(`${drills.join(", ")} drills circle ${less.join(", ")} of "${found.name}", and would lose it. If that is meant, run it again with --force.`);
  return { next: list.map((s) => (s === found ? now as DrawnStep : s)), made: new Set([found.name]), said, edits };
}

/** ivaldi sketch, extrude, revolve, hole, fillet, chamfer, shell and combine: <design.json> add|change|remove <name> ...; and sketch trim|extend|break|offset <name> ... */
export async function solidCommand(a: SolidArgs, who: () => { by: string; why: string }): Promise<Answer> {
  const [file, action, name, ...more] = a.pos, usage = `Usage: ${COMMANDS[a.command]!.usage}`, unnamed = `Name the ${a.command} after ${action}`;
  const cuts = a.command === "sketch" && action !== undefined && Object.hasOwn(CUTS, action);
  if (file === undefined || (!cuts && action !== "add" && action !== "change" && action !== "remove")) throw new Refusal(`Say what to do: add, change${a.command === "sketch" ? ", trim, extend, break, offset" : ""} or remove.\n${usage}`);
  if (!name?.trim()) throw new Refusal(`${unnamed}.\n${usage}`);
  if (action === "add" && SETTING.test(name)) throw new Refusal(`${unnamed}: "${name}" reads as a setting.\n${usage}`);
  if (action === "remove" && (more.length || Object.keys(a.many).length)) throw new Refusal(`"remove" takes only the name.\n${usage}`);
  const stray = cuts ? Object.keys(a.many).find((k) => k !== "--near") : a.many["--near"] ? "--near" : a.flag?.["--force"] ? "--force" : undefined;
  if (stray) throw new Refusal(cuts ? `${action} takes --near, not ${stray}: draw a new shape with add or change.\n${usage}` : `${stray} goes with trim, extend, break or offset.\n${usage}`);
  const w = who(), old = kept(file), out = a.opt["--out"], version = a.opt["--version"]?.trim();
  let next: DrawnStep[], said: string[] = [], edits: object[] | undefined;
  try {
    const typed = settings(more, cuts ? "distance=1/2" : TAKES[a.command]!.need[Object.keys(TAKES[a.command]!.need).at(-1)!]), ask = `${unnamed}.\n${usage}`; // CAD: an example
    const did: Awaited<ReturnType<typeof changed>> & { edits?: object[] } = cuts ? await reshaped(a, old, action as keyof typeof CUTS, name, typed, ask) : await changed(a, old, action!, name, typed, ask);
    ({ said = [], edits } = did);
    mustBuild(old, did.next, did.made, did.renamed);
    next = ((await solvedDrawing({ ...old, drawn: did.next })) as DrawnStep[] | undefined) ?? did.next;
    await modellerAgrees(renamedIn(old, did.renamed), { ...old, drawn: next }, did.made);
  } catch (e) {
    if (!(e instanceof Refusal) || /Nothing was written\.$/.test(e.message)) throw e;
    throw refused(about(name, e.message)); // a box that is no good is said with its step
  }
  const before = await measured(old);
  const answer = await saveVersion(old, {}, w, { folder: path.dirname(path.resolve(out ?? file)), ...(out ? { out } : {}), ...(version ? { version } : {}) }, next);
  const after = await measured(answer.json.design as Design), lines = answer.text.split("\n");
  lines.splice(lines.findIndex((l) => /^ {2}\d+ parts, /.test(l)), 0, ...said, ...changedSolids(before.solids, after.solids));
  return {
    ...answer, text: lines.join("\n"),
    json: { ...answer.json, ...(edits ? { edits } : {}), weightLb: after.weightLb, solids: after.solids.map(fact), before: { weightLb: before.weightLb, solids: before.solids.map(fact) } },
  };
}
