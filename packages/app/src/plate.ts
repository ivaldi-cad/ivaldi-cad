// What a plate being drawn is, takes and refuses, for both screens (moved out of sketch.tsx in step S4, piece A1): the sheets
// and woods it can be cut from, what turning to wood takes off, its outline, the face it sits on, and the words for each. A
// panel only shows these and calls them, so the two screens can never make two different plates.
import { plateOnFace, runsInto, type Solid } from "@gerarden-cad/geom";
import { profile, thinText, tooThin } from "@gerarden-cad/core/cut";
import { boltCircle, checkDrawn, drawnParts, holeGrid, holeRow, type Drawn, type DrawnCorner, type DrawnPlate, type DrawnSlot, type PlateEdge, type SketchPlane } from "@gerarden-cad/core/drawn";
import { faceWords, type PickedFace } from "@gerarden-cad/core/sketch-face";
import { checkSides } from "@gerarden-cad/core/drawn";
import type { Finish, Grain } from "@gerarden-cad/core/part";
import { Refusal } from "@gerarden-cad/core/design";
import { editableInches, EPS, fraction } from "@gerarden-cad/core/units";
import { STOCK } from "@gerarden-cad/core/stock";
import { boxWords, drawnInches, drop, howToFix, readBox, sizedStep, type Ed, type ResolveDrawing, type Texts } from "./editing.ts";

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
  hole: "Add a hole", slot: "Add a slot", notch: "Add a notch",
  holes: "from the lower-left corner", slots: "by their centre; round ends", notches: "square, into an edge; placed by their middle from the lower-left corner",
  four: "Copy to four corners", fourLine: "Copy the hole to the other three corners, the same distance in from each edge",
  repeat: "Repeat hole 1", pattern: "Make the pattern", patternLine: "Put the holes in the pattern from hole 1 (a bolt circle is centred on it); the other holes are replaced",
  waits: "Make the pattern first, or let it go.",
  redHole: (boxes: string[]) => `Put ${listed(boxes)} right first, then hole 1 can be copied.`,
  redPattern: (boxes: string[]) => `Put ${listed(boxes)} right first, or let the pattern go.`,
  noCorners: "Drawn corner by corner, a plate takes no notches: each is drawn as corners.",
  aim: { hole: "Click where the hole goes on the plate.", slot: "Click where the middle of the slot goes on the plate.", notch: "Click the edge the notch goes into." }, aimKeys: "Escape stops.", sizes: { x: "From left", y: "From bottom", size: "Size", length: "Long", width: "Wide", at: "Along", depth: "Deep" } as Record<string, string>, middle: "Put it in the middle",
  off: "That is not on the plate. Click on it, or press Escape to stop.", wood: "The wood shop cuts plain panels: a wood plate takes no holes, slots or notches.",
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
export type PlateEd = Ed<DrawnPlate> & { pat: Pattern; onFace?: PutOn; faceBad?: string } & Hands;
/**
 * What the hands are on in the new screen: the cut-out that is open, the kind that is being placed, whether hole 1 is being
 * repeated, and whether the view was turned to look at the plate; and the way back, one whole change at a time (group: what the
 * last change was about, so that a new hole and its sizes are one).
 */
interface Hands { on?: { kind: Cut; i: number } | undefined; aim?: Cut | undefined; repeat?: boolean | undefined; looked?: boolean | undefined; past?: PlateEd[]; ahead?: PlateEd[]; group?: string | undefined }

/** What is cut out of a plate, and the sizes of each: the box's key, its field, and its name. */
export type Cut = "hole" | "slot" | "notch";
const LISTS = { hole: "holes", slot: "slots", notch: "notches" } as const;
const FIELDS: Record<string, [Cut, string, string]> = {
  hx: ["hole", "x", "x"], hy: ["hole", "y", "y"], hd: ["hole", "d", "size"],
  sx: ["slot", "x", "x"], sy: ["slot", "y", "y"], sw: ["slot", "w", "length"], sh: ["slot", "h", "width"],
  na: ["notch", "at", "at"], nw: ["notch", "w", "width"], nd: ["notch", "depth", "depth"],
};
/** The boxes of a pattern, by key: its field and its name. */
const PAT = { pn: ["n", "How many"], pm: ["m", "Rows"], ps: ["s", "Spacing"], pt: ["t", "Row spacing"], pdia: ["dia", "Bolt circle diameter"] } as const;
export type PatKey = keyof typeof PAT;
export const isPat = (key: string): key is PatKey => key in PAT;
/** The boxes a kind of pattern asks for. */
export const patKeys = (k: Pattern["kind"]): PatKey[] => (k === "circle" ? ["pn", "pdia"] : k === "grid" ? ["pn", "pm", "ps", "pt"] : ["pn", "ps"]);
export const PATTERNS: [Pattern["kind"], string][] = [["across", "a row across"], ["up", "a row up"], ["grid", "a grid"], ["circle", "a bolt circle"]];
export const EDGES: PlateEdge[] = ["bottom", "right", "top", "left"];
export const cutsOf = (p: DrawnPlate, kind: Cut): unknown[] => p[LISTS[kind]] ?? [];
export const cutName = (kind: Cut, i: number): string => `${kind[0]!.toUpperCase()}${kind.slice(1)} ${i + 1}`;
/** Whether a slot's ends are round: a cut-out may have smaller corners of its own. */
const roundEnds = (o: Pick<DrawnSlot, "w" | "h" | "r">): boolean => Math.abs(o.r - Math.min(o.w, o.h) / 2) <= EPS;
/** A cut-out in one line, its sizes as they were typed; a slot whose ends are not round, as built (sized), says its corners. */
export function cutWords(p: DrawnPlate, kind: Cut, i: number, sized?: DrawnPlate): string {
  const said = drawnInches, built = sized?.slots?.[i];
  if (kind === "hole") { const o = p.holes![i]!; return `${said(o.d)} at ${said(o.x)}, ${said(o.y)}`; }
  if (kind === "slot") { const o = p.slots![i]!; return `${said(o.w)} x ${said(o.h)} at ${said(o.x)}, ${said(o.y)}${built && !roundEnds(built) ? `, corners R ${said(o.r)}` : ""}`; }
  const o = p.notches![i]!;
  return `${said(o.w)} x ${said(o.depth)}, ${o.edge} at ${said(o.at)}`;
}
/** The words that stand on the drawing beside a size: the size as its box says it. */
export const DRAWN = {
  radius: (r: number) => `R ${drawnInches(r)} corners`, chamfer: (c: number) => `${drawnInches(c)} x 45 chamfers`,
  slot: (o: Pick<DrawnSlot, "w" | "h" | "r">): string => `${drawnInches(o.w)} x ${drawnInches(o.h)} slot${roundEnds(o) ? "" : `, ${DRAWN.radius(o.r)}`}`,
  holes: (n: number, d: number) => `${n > 1 ? `${n} x ` : ""}${drawnInches(d)} hole${n > 1 ? "s" : ""}`, notch: (w: number, d: number) => `${drawnInches(w)} x ${drawnInches(d)} notch`,
};
/** A new one, last in its list, in the middle of the plate or where it is put. A notch goes into an edge. */
export function addCut(p: DrawnPlate, kind: Cut, sized: DrawnPlate, at: [number, number] = [sized.w / 2, sized.h / 2], edge: PlateEdge = "top"): DrawnPlate {
  const [x, y] = at;
  if (kind === "hole") return { ...p, holes: [...p.holes ?? [], { x, y, d: 0.375 }] }; // CAD: the size a hole starts at
  if (kind === "slot") return { ...p, slots: [...p.slots ?? [], { x, y, w: 1.5, h: 0.375, r: 0.1875 }] }; // CAD: the size a slot starts at, its ends round
  return { ...p, notches: [...p.notches ?? [], { edge, at: edge === "top" || edge === "bottom" ? x : y, w: 1, depth: 0.5 }] }; // CAD: the size a notch starts at
}
/** Without one of them; what is typed and refused in the others moves with them. */
export function takeOutCut(e: PlateEd, kind: Cut, i: number): PlateEd {
  const { notches: _n, ...bare } = e.item, left = cutsOf(e.item, kind).filter((_, k) => k !== i);
  return moveRows(e, (kind === "notch" && !left.length ? bare : { ...e.item, [LISTS[kind]]: left }) as DrawnPlate, kind, i, -1);
}
/** The one hole again in the other three corners. */
export function fourCorners(p: DrawnPlate, sized: DrawnPlate): DrawnPlate {
  const centre = sized.holes![0]!, o = p.holes![0]!, x = sized.w - centre.x, y = sized.h - centre.y;
  return { ...p, holes: [o, { ...o, x }, { ...o, y }, { ...o, x, y }] };
}
const MOST = 1000; // CAD: more holes than a pattern makes at once: checking every pair of them would hold the screen
const tooMany = (pat: Pattern): string => (pat.n * (pat.kind === "grid" ? pat.m : 1) > MOST ? `A pattern makes at most ${MOST} holes at once.` : "");
/** What is wrong with a pattern's counts; "" when nothing is. */
export const patternBad = (pat: Pattern): string => [pat.n, ...(pat.kind === "grid" ? [pat.m] : [])].some((n) => !Number.isInteger(n) || n < 1) ? "Type a whole number of holes or rows, at least 1." : tooMany(pat);
/** The plate with its holes in the pattern from hole 1. Throws when there is no such pattern. */
export function patterned(p: DrawnPlate, sized: DrawnPlate, pat: Pattern): DrawnPlate {
  const bad = tooMany(pat), o = sized.holes![0]!, seed = p.holes![0]!;
  if (bad) throw new Refusal(bad);
  const made = pat.kind === "across" ? holeRow(o, pat.n, pat.s) : pat.kind === "up" ? holeRow(o, pat.n, 0, pat.s)
    : pat.kind === "grid" ? holeGrid(o, pat.n, pat.m, pat.s, pat.t) : boltCircle(o, pat.n, pat.dia);
  return { ...p, holes: made.map((h, i) => (i === 0 && pat.kind !== "circle" ? seed : { ...h, d: seed.d })) };
}
/** The boxes of a pattern, and the refusal of its counts that the old screen keeps under one key. */
const ofPattern = (key: string): boolean => isPat(key) || key === "pattern";
/** Hole 1 is no longer being repeated: what was typed for the pattern goes with it. */
export const noRepeat = (e: PlateEd): PlateEd => (e.repeat ? { ...drop(e, ofPattern), repeat: undefined } : e);
/** The boxes of one cut-out, the one that is typed in first at the front. */
export const cutKeys = (kind: Cut, i: number): string[] => ({ hole: ["hd", "hx", "hy"], slot: ["sw", "sh", "sx", "sy"], notch: ["nw", "nd", "na"] })[kind].map((f) => f + i);
/** The boxes of the holes a pattern replaces. */
export const HOLE_KEYS = /^h[xyd]\d+$/;
/** The boxes in red of the holes, or of the pattern, by name. */
export const redIn = (e: PlateEd, what: "hole" | "pattern"): string[] => Object.keys(e.bad).filter((k) => (what === "hole" ? HOLE_KEYS.test(k) : isPat(k))).map(boxName);
/** Why the pattern that is open cannot be left for something else: what is typed in red in it would go without a word. "" when it can. */
export const patternHeld = (e: PlateEd): string => { const red = e.repeat ? redIn(e, "pattern") : []; return red.length ? SAY.redPattern(red) : ""; };

const bare = ({ past: _p, ahead: _a, group: _g, ...e }: PlateEd): PlateEd => e;
/** A change that Undo takes back whole. One about the same thing as the last (group) joins it: a new hole and its sizes are one. */
export const changed = (e: PlateEd, was: PlateEd, group?: string): PlateEd => (group && group === was.group ? { ...e, past: was.past!, ahead: [], group } : { ...e, past: [...was.past ?? [], bare(was)], ahead: [], group });
/** The change that typing in a box belongs to: a new cut-out's own boxes are one with it, every other box is a change of its own. */
export const groupOf = ({ on, group }: PlateEd, key: string): string => (group?.startsWith("new ") && on && cutKeys(on.kind, on.i).includes(key) ? group : `box ${key}`);
/** What the old screen did, as a step of the same Undo, so the new screen never jumps over it. Text that is not read yet is no change, and does not come back with one. */
export function stepped(e: PlateEd, was: PlateEd, group?: string): PlateEd {
  if (e.item === was.item && e.pat === was.pat && Object.keys(e.bad).every((k) => k in was.bad)) return e;
  return changed(e, drop(was, (k) => !(k in was.bad)), group);
}
/** One change back, or forward again. */
export function travel(e: PlateEd, way: "past" | "ahead"): PlateEd {
  const from = e[way] ?? [], to = from.at(-1);
  if (!to) return e;
  const other = way === "past" ? "ahead" : "past";
  return { ...to, orig: e.orig, start: e.start, looked: e.looked, aim: undefined, [way]: from.slice(0, -1), [other]: [...e[other] ?? [], bare(e)] };
}

/**
 * The boxes a plate's editor shows, by key. A refusal or text for a box no longer shown (a hole taken out, a shape turned
 * back to a rectangle, a pattern of another kind) goes with it, so it can never hold the part.
 */
function shownKeys(p: DrawnPlate, pat: Pattern): (k: string) => boolean {
  const wood = isWood(p.stock), holes = (p.holes ?? []).length;
  const n = (re: RegExp, count: number) => (k: string) => { const m = k.match(re); return !!m && Number(m[1]) < count; };
  const fixed = new Set(["at0", "at1", "at2", ...(p.shape ? [] : ["w", "h", ...(wood ? [] : [isChamfered(p) ? "c" : "r"])]),
    ...(holes ? patKeys(pat.kind) : [])]);
  const rows = [n(/^h[xyd](\d+)$/, holes), n(/^s[xywh](\d+)$/, (p.slots ?? []).length), n(/^n[awd](\d+)$/, p.shape ? 0 : (p.notches ?? []).length), n(/^c[xyr](\d+)$/, (p.shape ?? []).length)];
  return (k) => fixed.has(k) || rows.some((r) => r(k));
}
/** The editor with only the boxes it shows; a change to the plate or the pattern also drops a pattern's refusal. */
export const prune = (e: PlateEd, family?: RegExp): PlateEd => { const keep = shownKeys(e.item, e.pat); const next = drop(e, (k) => k === "pattern" || !keep(k) || !!family?.test(k));
  return { ...next, ...(e.on && e.on.i >= cutsOf(e.item, e.on.kind).length ? { on: undefined } : {}), ...(e.repeat && !e.item.holes?.length ? { repeat: undefined } : {}) }; };

/** A refused size of the plate, or of its pattern, would lose its box, and the size from before would stand without a word: that change waits. */
export const hidesRed = (e: PlateEd, next: DrawnPlate): boolean => { const keep = shownKeys(next, e.pat); return Object.keys(e.bad).some((k) => (OWN.test(k) || isPat(k)) && !keep(k)); };
const ROWS = { corner: "c[xyr]", hole: "h[xyd]", slot: "s[xywh]", notch: "n[awd]" } as const;
/** The plate with a row put in after row i (by 1), or row i taken out (by -1): what is typed and refused in the other rows moves with them. */
export function moveRows(e: PlateEd, item: DrawnPlate, what: keyof typeof ROWS, i: number, by: 1 | -1): PlateEd {
  const key = new RegExp(`^(${ROWS[what]})(\\d+)$`), to = (n: number) => (n > i ? n + by : n);
  const move = (t: Texts, words = (s: string) => s): Texts => Object.fromEntries(Object.entries(t).flatMap(([k, s]) => {
    const m = k.match(key);
    return !m ? [[k, s]] : by < 0 && Number(m[2]) === i ? [] : [[m[1]! + to(Number(m[2])), words(s)]];
  }));
  const named = (s: string) => s.replace(new RegExp(`\\b(${what}) (\\d+)`, "gi"), (_, w: string, n: string) => `${w} ${to(Number(n) - 1) + 1}`);
  const on = e.on?.kind !== what ? e.on : by < 0 && e.on.i === i ? undefined : { ...e.on, i: to(e.on.i) };
  return prune({ ...e, item, typed: move(e.typed), bad: move(e.bad, named), ...(e.on ? { on } : {}) });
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
  try { return thinSteel(checkDrawn(resolve(next))[at < 0 ? next.length - 1 : at] as DrawnPlate); } catch (e) { return (e as Error).message; }
}
/** What the laser cannot cut of a plate that is right in every other way, by the rule its shop file is refused by (core cut.ts); "" when nothing is, and for wood. Never asked of a design file: one that has such a plate still opens. */
function thinSteel(plate: DrawnPlate): string {
  const [part] = drawnParts([plate], 0), web = part?.shape === "sheet" && part.process === "laser" ? tooThin(profile(part)) : undefined;
  return web ? thinText(`"${plate.name}"`, web, "") : "";
}

/**
 * Cut from another sheet or wood. To wood: a plain rectangle (round corners, a shape and every cut-out go, as the wood list
 * has none of them: QA CODE-04; losesWords names them first), its grain asked. To steel: the grain goes.
 */
export function withStock(plate: DrawnPlate, stock: string): DrawnPlate {
  const { grain: _g, chamfer: _c, ...rest } = plate;
  if (isWood(stock)) {
    const { shape: _s, notches: _n, ...plain } = rest;
    return { ...plain, ...(plate.holes ? { holes: [] } : {}), ...(plate.slots ? { slots: [] } : {}), stock, r: 0, ...((plate.finish ?? "raw") === "raw" ? { finish: "stain per job" as Finish } : {}) };
  }
  return { ...rest, stock, ...(isChamfered(plate) ? { chamfer: plate.chamfer! } : {}), ...(plate.finish === "stain per job" ? { finish: "raw" as Finish } : {}) };
}
const listed = (all: string[]): string => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all.join(""));
/** What is asked before a plate becomes one that cannot have its cut-outs: each kind that goes, by name and number; "" when none does. */
export function losesWords(was: DrawnPlate, next: DrawnPlate): string {
  const gone = (Object.keys(LISTS) as Cut[]).flatMap((kind) => {
    const n = cutsOf(was, kind).length;
    return !n || cutsOf(next, kind).length ? [] : [n > 1 ? `${LISTS[kind]} 1 ${n > 2 ? "to" : "and"} ${n}` : `${kind} 1`]; // CAD: two are both named, more from the first to the last
  });
  if (!gone.length) return "";
  if (was.shape && !next.shape) gone.push("its own outline");
  return `${isWood(next.stock) ? SAY.wood : SAY.noCorners} This takes ${listed(gone)} away. Go on?`;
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
  if (f! in FIELDS) { const [kind, field] = FIELDS[f!]!; return (cutsOf(plate, kind)[n] as Record<string, number>)[field]!; }
  return f === "r" ? plate.r ?? 0 : f === "c" ? plate.chamfer! : plate[f as "w" | "h"];
}
/** The same as text: typed back as it is shown, it is the same size to the last decimal (QA BUG-08). */
export function boxText(plate: DrawnPlate, key: string): string { const v: number | string = boxValue(plate, key); return typeof v === "string" ? v : editableInches(v); }
const halfOf = (v: number | string) => (typeof v === "string" ? `(${v}) / 2` : v / 2);
/**
 * A slot with another length or width. Its ends stay round when they were; a cut-out with smaller corners keeps those. A radius
 * that is a name or a formula is never touched, but for the half of its own width that is written here when that is a name.
 */
function withSlot(plate: DrawnPlate, n: number, field: "w" | "h", v: number | string, resolve: ResolveDrawing): DrawnPlate["slots"] extends (infer S)[] | undefined ? S : never {
  const o = plate.slots![n]!, was = sizedStep(plate, resolve)?.slots?.[n], next = { ...o, [field]: v };
  const now = sizedStep({ ...plate, slots: plate.slots!.with(n, next as typeof o) }, resolve)?.slots?.[n];
  const r: number | string = o.r;
  if (!now || !was || (typeof r === "string" ? r !== halfOf(was.w < was.h ? o.w : o.h) : !roundEnds(was))) return next as typeof o;
  return { ...next, r: halfOf(now.w < now.h ? next.w : next.h) } as typeof o;
}
/** The plate with another size in one box. */
export function withBox(plate: DrawnPlate, key: string, v: number | string, resolve: ResolveDrawing): DrawnPlate {
  const [, f, i] = /^(\D+)(\d+)?$/.exec(key)!, n = Number(i);
  if (f === "at") return { ...plate, at: plate.at.with(n, v as number) as [number, number, number] };
  if (/^c[xyr]$/.test(f!)) return withCorners(plate, plate.shape!.map((p, k) => { if (k !== n) return p; const c = { ...p, [f![1]!]: v }; if (!c.r) delete c.r; return c; }), resolve);
  if (f! in FIELDS) {
    const [kind, field] = FIELDS[f!]!;
    return { ...plate, [LISTS[kind]]: cutsOf(plate, kind).map((o, k) => (k !== n ? o : kind === "slot" && (field === "w" || field === "h") ? withSlot(plate, n, field, v, resolve) : { ...o as object, [field]: v })) } as DrawnPlate;
  }
  if (f === "r") { const { chamfer: _, ...rest } = plate; return { ...rest, r: v as number }; }
  return { ...plate, [f === "c" ? "chamfer" : f!]: v };
}
/** A box's name, as it is read out and as a refusal says it. */
export function boxName(key: string): string {
  const [, f, i] = /^(\D+)(\d+)?$/.exec(key)!, n = Number(i);
  if (f === "at") return `Corner ${"XYZ"[n]}`;
  if (isPat(key)) return PAT[key][1];
  if (f! in FIELDS) { const [kind, , word] = FIELDS[f!]!; return `${cutName(kind, n)} ${word}`; }
  if (/^c[xyr]$/.test(f!)) return `Corner ${n + 1} ${f === "cr" ? "radius" : f![1]}`;
  return ({ w: "Width", h: "Height", r: "Corner radius", c: "Chamfer" } as Record<string, string>)[f!]!;
}

/** What is wrong with a plate by itself: whatever stands beside it, and before its name and its grain are said. "" when nothing is. */
export function plateAlone(plate: DrawnPlate, resolve: ResolveDrawing): string {
  const said = { ...plate, name: plate.name.trim() || "Plate", ...(isWood(plate.stock) && !plate.grain ? { grain: "lengthwise" as Grain } : {}) };
  try { return thinSteel(checkDrawn(resolve([said]))[0] as DrawnPlate); } catch (e) { return (e as Error).message; }
}
const OWN = /^(at[012]|[whrc]|c[xyr]\d+|h[xyd]\d+|s[xywh]\d+|n[awd]\d+)$/; // the boxes of the plate and its cut-outs, not of a pattern
const FORMULA = /^([wh]|h[xyd]\d+|s[xywh]\d+|n[awd]\d+)$/; // the boxes that take a named size here
/** The plate with what is typed in one box; throws when that is no size, or names a size that is not there. */
function readInto(plate: DrawnPlate, key: string, text: string, resolve: ResolveDrawing): DrawnPlate {
  const next = withBox(plate, key, readBox(key, text, FORMULA.test(key)), resolve);
  resolve([next]);
  return next;
}
/** A plate that was wrong already takes any size: that may be how it is put right. */
const fits = (next: DrawnPlate, was: DrawnPlate, resolve: ResolveDrawing) => !plateAlone(next, resolve) || !!plateAlone(was, resolve);
/** What is typed in a box of a pattern: a count, or a size in inches. Throws when it is neither. */
function readPat(pat: Pattern, key: PatKey, text: string): Pattern {
  const next = { ...pat, [PAT[key][0]]: key === "pn" || key === "pm" ? (/^\s*\d+\s*$/.test(text) ? Number(text) : NaN) : readBox(key, text, false) }, bad = key === "pn" || key === "pm" ? patternBad(next) : "";
  if (bad) throw new Refusal(bad);
  return next;
}
export const patText = (pat: Pattern, key: PatKey): string => editableInches(pat[PAT[key][0]]);
const shown = (e: PlateEd, key: string) => (isPat(key) ? patText(e.pat, key) : boxText(e.item, key));
/** A box as it is typed in (new screen): a size that can be cut shows at once; anything else waits until the box is left. was: the editor before it was typed. */
export function typeBox(e: PlateEd, key: string, text: string, was: PlateEd, resolve: ResolveDrawing): PlateEd {
  const typed = { ...e.typed, [key]: text };
  try {
    if (isPat(key)) return { ...drop(e, (k) => k === key || k === "pattern"), typed, pat: readPat(was.pat, key, text) };
    const item = readInto(was.item, key, text, resolve);
    if (fits(item, was.item, resolve)) return { ...drop(e, (k) => k === key), typed, item };
  } catch { /* half typed: it is read again when the box is left */ }
  return { ...e, typed };
}
/**
 * A box that is left. A size that can be cut is taken. One that cannot stays in its box with the words, and the plate goes
 * back to what it was before it was typed (was). Sizes refused before are tried again with it, as two that need each other
 * (a corner's x and y) can only be right together.
 */
export function settleBox(e: PlateEd, key: string, before: PlateEd, resolve: ResolveDrawing): PlateEd {
  const text = e.typed[key], was = before.item;
  if (text === undefined || !(OWN.test(key) || isPat(key))) return e;
  if (text === shown(before, key)) return { ...drop(e, (k) => k === key), item: was, pat: before.pat };
  if (isPat(key)) try { return { ...drop(e, (k) => k === key), pat: readPat(before.pat, key, text) }; } catch (err) {
    return { ...e, pat: before.pat, bad: { ...e.bad, [key]: key === "pn" || key === "pm" ? `${boxName(key)}: ${(err as Error).message}` : boxWords(boxName(key), text, err) } };
  }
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
/** The box in the hand, and the editor as it was before anything was typed in it. */
export interface Before { key: string; was: PlateEd }
/** Every box that is still typed in, read as if it were left. */
export function settleAll(e: PlateEd, hand: Before | null, resolve: ResolveDrawing): PlateEd {
  const first = hand ? settleBox(e, hand.key, hand.was, resolve) : e;
  return Object.keys(first.typed).filter((k) => !(k in first.bad)).reduce((x, k) => settleBox(x, k, x, resolve), first);
}
