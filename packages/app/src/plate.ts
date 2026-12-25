// What a plate being drawn is, takes and refuses, for both screens (moved out of sketch.tsx in step S4, piece A1): the sheets
// and woods it can be cut from, what turning to wood takes off, its outline, the face it sits on, and the words for each. A
// panel only shows these and calls them, so the two screens can never make two different plates.
import { plateOnFace, runsInto, type Solid } from "@gerarden-cad/geom";
import { checkDrawn, type Drawn, type DrawnCorner, type DrawnPlate, type SketchPlane } from "@gerarden-cad/core/drawn";
import { faceWords, type PickedFace } from "@gerarden-cad/core/sketch-face";
import { checkSides } from "@gerarden-cad/core/drawn";
import type { Finish, Grain } from "@gerarden-cad/core/part";
import { Refusal } from "@gerarden-cad/core/design";
import { editableInches, fraction } from "@gerarden-cad/core/units";
import { STOCK } from "@gerarden-cad/core/stock";
import { boxWords, drop, howToFix, readBox, sizedStep, type Ed, type ResolveDrawing, type Texts } from "./editing.ts";

/** The sheets and plates a plate can be cut from, as the stock list names them. */
export const sheets = () => [...STOCK.values()].filter((s) => s.kind === "sheet").map((s) => ({ id: s.id, label: s.label }));
/** The woods a panel can be cut from (END-RESULT B6): each wood's 3/4 panel and butcher block. */
export const woods = () => [...STOCK.values()].filter((s) => s.kind === "wood").map((s) => ({ id: s.id, label: s.label }));
export const isWood = (stock: string): boolean => STOCK.get(stock)?.kind === "wood";
export const GRAIN_ASK = "which way does it run?";
export const GRAIN_WORDS: [Grain, string][] = [["lengthwise", "lengthwise (along the width)"], ["vertical", "vertical (along the height)"], ["chevron", "chevron"], ["diagonal", "diagonal"]];
export const PLANES: [SketchPlane, string, string][] = [
  ["front", "Front", "Seen from the front: across is X, up is Z; the thickness goes back"],
  ["top", "Top", "Seen from above: across is X, up the screen is Y; the thickness goes down"],
  ["side", "Side", "Seen from the right: across is Y, up is Z; the thickness goes left"],
];
export const SHAPES = { rectangle: "a rectangle", corners: "corner by corner" } as const;
export const ENDS = { round: "round", chamfer: "chamfered" } as const;
/** What is said of a plate's parts, the same on both screens. */
export const SAY = {
  pick: "Pick a face", pickLine: "Click a face of a part in the 3D view: the plate goes on it, flat, its corner on the face's corner (Escape stops)",
  picking: "Click a face of a part in the 3D view; Escape stops.",
  reach: "as far as its corners reach", toward: "toward you (the plate sits on the face it is drawn against)",
  corner: "Where the plate's lower-left corner sits, on the face you see",
  corners: "in order round the plate, from its lower-left corner; a radius rounds a corner",
  after: "A new corner halfway to the next one", three: "A plate needs at least 3 corners",
  red: "Put the size in red right first", stay: "Keep where it was", stayLine: "The plate stays where it was before that face was picked",
  make: "Make it a part", update: "Update the part",
};

/**
 * A face picked in the 3D view for the plate (WORKLIST D1), with the name of its part, to say where the plate sits, and the
 * part itself, to put the plate where it touches it (D1 review R2).
 */
export type PickedOn = PickedFace & { name: string; part?: Solid | undefined };

/** A new plate beside the piece (so it runs into nothing), 4 x 4 of 11 ga with a 1/4 corner. */
export function newPlate(n: number, right: number): DrawnPlate {
  return { kind: "plate", name: `Plate ${n}`, stock: "sheet 11ga", plane: "front", at: [Math.ceil(right) + 6, 0, 0], w: 4, h: 4, r: 0.25, holes: [], slots: [] }; // CAD: where a plate starts, before a size is typed
}

/** A hole pattern from hole 1 (END-RESULT B8): a row across or up, a grid, or a bolt circle round hole 1's centre. */
export interface Pattern { kind: "across" | "up" | "grid" | "circle"; n: number; m: number; s: number; t: number; dia: number }
export const PATTERN: Pattern = { kind: "across", n: 4, m: 2, s: 1, t: 1, dia: 2 }; // CAD: what the pattern's boxes start at
/**
 * Where a face put the plate (WORKLIST D1): its words, and the plane, corner and thickness it gave, to say while it is still
 * there; and the part it is on, by name and as built, to say when the plate as sized runs into it (D1 review R5).
 */
export interface PutOn { words: string; plane: SketchPlane; at: [number, number, number]; toward: boolean; name: string; part?: Solid | undefined }
/**
 * The plate being drawn, with the pattern being set up for it, the face it was put on and why the last face picked was
 * refused (D1 review R6: kept here, not in the panel, so a trip to another tab keeps them; a new editor starts without).
 */
export type PlateEd = Ed<DrawnPlate> & { pat: Pattern; onFace?: PutOn; faceBad?: string };

/**
 * The boxes a plate's editor shows, by key. A refusal or text for a box no longer shown (a hole taken out, a shape turned
 * back to a rectangle, a pattern of another kind) goes with it, so it can never hold the part.
 */
function shownKeys(p: DrawnPlate, pat: Pattern): (k: string) => boolean {
  const wood = isWood(p.stock), holes = (p.holes ?? []).length;
  const n = (re: RegExp, count: number) => (k: string) => { const m = k.match(re); return !!m && Number(m[1]) < count; };
  const fixed = new Set(["at0", "at1", "at2", ...(p.shape ? [] : ["w", "h", ...(wood ? [] : [isChamfered(p) ? "c" : "r"])]),
    ...(holes ? (pat.kind === "circle" ? ["pdia"] : pat.kind === "grid" ? ["ps", "pt"] : ["ps"]) : [])]);
  const rows = [n(/^h[xyd](\d+)$/, holes), n(/^s[xywh](\d+)$/, (p.slots ?? []).length), n(/^n[awd](\d+)$/, p.shape ? 0 : (p.notches ?? []).length), n(/^c[xyr](\d+)$/, (p.shape ?? []).length)];
  return (k) => fixed.has(k) || rows.some((r) => r(k));
}
/** The editor with only the boxes it shows; a change to the plate or the pattern also drops a pattern's refusal. */
export const prune = (e: PlateEd, family?: RegExp): PlateEd => { const keep = shownKeys(e.item, e.pat); return drop(e, (k) => k === "pattern" || !keep(k) || !!family?.test(k)); };

/** A refused size of the plate would lose its box, and the size from before would stand without a word: that change waits. */
export const hidesRed = (e: PlateEd, next: DrawnPlate): boolean => { const keep = shownKeys(next, e.pat); return Object.keys(e.bad).some((k) => OWN.test(k) && !keep(k)); };
const ROWS = { corner: "c[xyr]", hole: "h[xyd]", slot: "s[xywh]", notch: "n[awd]" } as const;
/** The plate with a row put in after row i (by 1), or row i taken out (by -1): what is typed and refused in the other rows moves with them. */
export function moveRows(e: PlateEd, item: DrawnPlate, what: keyof typeof ROWS, i: number, by: 1 | -1): PlateEd {
  const key = new RegExp(`^(${ROWS[what]})(\\d+)$`), to = (n: number) => (n > i ? n + by : n);
  const move = (t: Texts, words = (s: string) => s): Texts => Object.fromEntries(Object.entries(t).flatMap(([k, s]) => {
    const m = k.match(key);
    return !m ? [[k, s]] : by < 0 && Number(m[2]) === i ? [] : [[m[1]! + to(Number(m[2])), words(s)]];
  }));
  const named = (s: string) => s.replace(new RegExp(`\\b(${what}) (\\d+)`, "gi"), (_, w: string, n: string) => `${w} ${to(Number(n) - 1) + 1}`);
  return prune({ ...e, item, typed: move(e.typed), bad: move(e.bad, named) });
}
/** The last face was refused, and the person keeps the place the plate had. */
export const keepPlace = ({ faceBad: _, ...e }: PlateEd): PlateEd => e;

/**
 * The plate on a face picked (WORKLIST D1): flat on it, its thickness out of the part and its corner on the face's (or where
 * the face was clicked, when a plate on the face's corner would not touch the part: geom plateOnFace), the corner boxes'
 * text and refusals gone with the corner they were for; or, for a face that is refused, the plate as it was and why.
 */
export function putOnFace(e: PlateEd, f: PickedOn, sized = e.item): PlateEd {
  const { onFace: _o, faceBad: _b, ...was } = e;
  let o: ReturnType<typeof plateOnFace>;
  try { o = plateOnFace(f, sized, f.part, f.name); } catch (err) {
    if (!(err instanceof Refusal)) throw err;
    return { ...was, faceBad: err.message };
  }
  const typed = { ...e.typed }, bad = { ...e.bad };
  for (const k of ["at0", "at1", "at2"]) { delete typed[k]; delete bad[k]; }
  const { toward: _, ...rest } = e.item;
  return prune({ ...was, typed, bad, item: { ...rest, plane: o.plane, at: o.at, ...(o.toward ? { toward: true } : {}) },
    onFace: { words: faceWords(o.side, f.name, o.corner), plane: o.plane, at: o.at, toward: o.toward, name: f.name, part: f.part } });
}
/** The plate is still on the face it was put on. */
export const sitsOn = ({ onFace: on }: PlateEd, sized: DrawnPlate | null | undefined): boolean =>
  !!on && !!sized && sized.plane === on.plane && sized.at.every((x, k) => x === on.at[k]) && (sized.toward === true) === on.toward;
/** Whether the plate, as sized now, runs into the part it sits on (D1 review R5). It is never resized to fit: that would be choosing its size for the person. */
export const bitesInto = (e: PlateEd, sized: DrawnPlate | null | undefined): boolean => sitsOn(e, sized) && !!e.onFace!.part && runsInto(sized!, e.onFace!.part);
export const biteWords = (sized: DrawnPlate, name: string): string => `As drawn, ${fraction(sized.w)} x ${fraction(sized.h)}, it runs into ${name}: the plate is bigger than the face it sits on. Make it smaller or pick another face.`;

/** The plate as the design file will be checked, beside the other drawn parts (names must differ), in the place it is kept at so later steps still check against it; "" when nothing is wrong. */
export function plateProblem(plate: DrawnPlate, orig: DrawnPlate | null, drawn: Drawn[], resolve: ResolveDrawing): string {
  try { checkSides(orig ? [sizedStep(orig, resolve) ?? orig] : [], resolve([plate])); } catch (e) { return (e as Error).message; }
  const at = orig ? drawn.indexOf(orig) : -1, next = [...drawn];
  if (at < 0) next.push(plate);
  else next[at] = plate;
  try { checkDrawn(resolve(next)); return ""; } catch (e) { return (e as Error).message; }
}

/**
 * Cut from another sheet or wood. To wood: a plain rectangle (round corners, a shape and notches go, as the wood list has
 * none of them: QA CODE-04; holes stay, refused until taken out), its grain asked. To steel: the grain goes.
 */
export function withStock(plate: DrawnPlate, stock: string): DrawnPlate {
  const { grain: _g, chamfer: _c, ...rest } = plate;
  if (isWood(stock)) {
    const { shape: _s, notches: _n, ...plain } = rest;
    return { ...plain, stock, r: 0, ...((plate.finish ?? "raw") === "raw" ? { finish: "stain per job" as Finish } : {}) };
  }
  return { ...rest, stock, ...(isChamfered(plate) ? { chamfer: plate.chamfer! } : {}), ...(plate.finish === "stain per job" ? { finish: "raw" as Finish } : {}) };
}
/** Which way the grain runs; "" when that is not said. */
export function withGrain(plate: DrawnPlate, grain: string): DrawnPlate {
  const { grain: _g, ...rest } = plate;
  return grain ? { ...rest, grain: grain as Grain } : rest;
}
/** A rectangle, or corner by corner from the rectangle as it is: its four corners, each rounded as its corners were. */
export function withOutline(plate: DrawnPlate, to: keyof typeof SHAPES): DrawnPlate {
  const { shape: _s, chamfer: _c, notches: _n, ...rest } = plate;
  if (to === "rectangle") return { ...rest, r: plate.shape?.[0]?.r ?? 0 };
  const r = plate.r ?? 0, at = (x: number, y: number) => (typeof r === "string" || r > 0 ? { x, y, r } : { x, y });
  return { ...rest, r: 0, shape: [at(0, 0), at(plate.w, 0), at(plate.w, plate.h), at(0, plate.h)] };
}
/** All four corners round, or chamfered. */
export function withEnds(plate: DrawnPlate, to: keyof typeof ENDS): DrawnPlate {
  const { chamfer: _c, ...rest } = plate;
  return to === "chamfer" ? { ...rest, r: 0, chamfer: typeof plate.r === "string" ? plate.r : Math.max(plate.r ?? 0, 0.25) } : { ...rest, r: plate.chamfer ?? plate.r ?? 0 }; // CAD: a chamfer starts at 1/4 at least
}
/** Which of the two was picked. Never how big it is: 0 is on the way to 0.5. (A design from before may hold a chamfer of 0 beside a radius: that one is round.) */
export function isChamfered(plate: DrawnPlate): boolean { return plate.chamfer !== undefined && !plate.r; }
/** The thickness toward whoever looks at the plane, or away. */
export function withToward(plate: DrawnPlate, on: boolean): DrawnPlate {
  const { toward: _, ...rest } = plate;
  return on ? { ...rest, toward: true } : rest;
}

const midpoint = (a: DrawnCorner, b: DrawnCorner): DrawnCorner => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Drawn corner by corner (END-RESULT B9): its width and height are how far its corners reach. */
export function withCorners(plate: DrawnPlate, shape: DrawnCorner[], resolve: ResolveDrawing): DrawnPlate {
  const next = { ...plate, shape }, points = sizedStep(next, resolve)?.shape;
  if (points) {
    if (typeof next.w === "number") next.w = Math.max(...points.map((p) => p.x));
    if (typeof next.h === "number") next.h = Math.max(...points.map((p) => p.y));
  }
  return next;
}
/** A new corner halfway from corner i to the next one. */
export function cornerAfter(plate: DrawnPlate, i: number, sized: DrawnPlate, resolve: ResolveDrawing): DrawnPlate {
  const points = sized.shape!;
  return withCorners(plate, plate.shape!.toSpliced(i + 1, 0, midpoint(points[i]!, points[(i + 1) % points.length]!)), resolve);
}

/** The size a box holds now, by the box's key. */
export function boxValue(plate: DrawnPlate, key: string): number {
  const [, f, i] = /^(\D+)(\d+)?$/.exec(key)!, n = Number(i);
  if (f === "at") return plate.at[n]!;
  if (f === "cx" || f === "cy") return plate.shape![n]![f === "cx" ? "x" : "y"];
  if (f === "cr") return plate.shape![n]!.r ?? 0;
  return f === "r" ? plate.r ?? 0 : f === "c" ? plate.chamfer! : plate[f as "w" | "h"];
}
/** The same as text: typed back as it is shown, it is the same size to the last decimal (QA BUG-08). */
export function boxText(plate: DrawnPlate, key: string): string { const v: number | string = boxValue(plate, key); return typeof v === "string" ? v : editableInches(v); }
/** The plate with another size in one box. */
export function withBox(plate: DrawnPlate, key: string, v: number | string, resolve: ResolveDrawing): DrawnPlate {
  const [, f, i] = /^(\D+)(\d+)?$/.exec(key)!, n = Number(i);
  if (f === "at") return { ...plate, at: plate.at.with(n, v as number) as [number, number, number] };
  if (/^c[xyr]$/.test(f!)) return withCorners(plate, plate.shape!.map((p, k) => { if (k !== n) return p; const c = { ...p, [f![1]!]: v }; if (!c.r) delete c.r; return c; }), resolve);
  if (f === "r") { const { chamfer: _, ...rest } = plate; return { ...rest, r: v as number }; }
  return { ...plate, [f === "c" ? "chamfer" : f!]: v };
}
/** A box's name, as it is read out and as a refusal says it. */
export function boxName(key: string): string {
  const [, f, i] = /^(\D+)(\d+)?$/.exec(key)!, n = Number(i);
  if (f === "at") return `Corner ${"XYZ"[n]}`;
  if (/^c[xyr]$/.test(f!)) return `Corner ${n + 1} ${f === "cr" ? "radius" : f![1]}`;
  return ({ w: "Width", h: "Height", r: "Corner radius", c: "Chamfer" } as Record<string, string>)[f!]!;
}

/** What is wrong with a plate by itself: whatever stands beside it, and before its name and its grain are said. "" when nothing is. */
export function plateAlone(plate: DrawnPlate, resolve: ResolveDrawing): string {
  const said = { ...plate, name: plate.name.trim() || "Plate", ...(isWood(plate.stock) && !plate.grain ? { grain: "lengthwise" as Grain } : {}) };
  try { checkDrawn(resolve([said])); return ""; } catch (e) { return (e as Error).message; }
}
const OWN = /^(at[012]|[whrc]|c[xyr]\d+)$/; // the boxes of the plate itself, not of its cut-outs
/** The plate with what is typed in one box; throws when that is no size, or names a size that is not there. */
function readInto(plate: DrawnPlate, key: string, text: string, resolve: ResolveDrawing): DrawnPlate {
  const next = withBox(plate, key, readBox(key, text, key === "w" || key === "h"), resolve);
  resolve([next]);
  return next;
}
/** A plate that was wrong already takes any size: that may be how it is put right. */
const fits = (next: DrawnPlate, was: DrawnPlate, resolve: ResolveDrawing) => !plateAlone(next, resolve) || !!plateAlone(was, resolve);
/** A box as it is typed in (new screen): a size that can be cut shows at once; anything else waits until the box is left. */
export function typeBox(e: PlateEd, key: string, text: string, resolve: ResolveDrawing): PlateEd {
  const typed = { ...e.typed, [key]: text };
  try {
    const item = readInto(e.item, key, text, resolve);
    if (fits(item, e.item, resolve)) return { ...drop(e, (k) => k === key), typed, item };
  } catch { /* half typed: it is read again when the box is left */ }
  return { ...e, typed };
}
/**
 * A box that is left. A size that can be cut is taken. One that cannot stays in its box with the words, and the plate goes
 * back to what it was before it was typed (was). Sizes refused before are tried again with it, as two that need each other
 * (a corner's x and y) can only be right together.
 */
export function settleBox(e: PlateEd, key: string, was: DrawnPlate, resolve: ResolveDrawing): PlateEd {
  const text = e.typed[key];
  if (text === undefined || !OWN.test(key)) return e;
  if (text === boxText(was, key)) return { ...drop(e, (k) => k === key), item: was };
  const red = Object.keys(e.bad).filter((k) => k !== key && k in e.typed && OWN.test(k)), read = (keys: string[]) => keys.reduce((p, k) => readInto(p, k, e.typed[k]!, resolve), was);
  if (red.length) try {
    const all = read([key, ...red]);
    if (!plateAlone(all, resolve)) return { ...drop(e, (k) => k === key || red.includes(k)), item: all };
  } catch { /* one of them is no size: this one alone, then */ }
  let words: string;
  try {
    const item = read([key]);
    if (fits(item, was, resolve)) return { ...drop(e, (k) => k === key), item };
    words = howToFix(plateAlone(item, resolve));
  } catch (err) { words = boxWords(boxName(key), text, err); }
  return { ...e, item: was, bad: { ...e.bad, [key]: words } };
}
/** The box in the hand, and the plate as it was before anything was typed in it. */
export interface Before { key: string; was: DrawnPlate }
/** Every box that is still typed in, read as if it were left. */
export function settleAll(e: PlateEd, hand: Before | null, resolve: ResolveDrawing): PlateEd {
  const first = hand ? settleBox(e, hand.key, hand.was, resolve) : e;
  return Object.keys(first.typed).filter((k) => !(k in first.bad)).reduce((x, k) => settleBox(x, k, x.item, resolve), first);
}
