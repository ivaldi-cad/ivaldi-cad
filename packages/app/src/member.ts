// What a member or a frame being drawn is, takes and refuses, for both screens (moved out of member.tsx in step S4, piece A3):
// the profiles it can be sawn from, how it is turned and cut, where an end goes when it is snapped, and the words for each. A
// panel only shows these and calls them, so the two screens can never make two different members.
import { sawnLength } from "@gerarden-cad/core/cutlist";
import { checkDrawn, isMemberStock, memberFrame, rectFrame, snapEnd, type Drawn, type DrawnMember, type MemberEnd, type RectFrame, type SketchPlane, type SnapTo, type Turn } from "@gerarden-cad/core/drawn";
import { editableInches, EPS, fraction, fractionWithDecimal, settled } from "@gerarden-cad/core/units";
import { sectionRects, STOCK, stickLength } from "@gerarden-cad/core/stock";
import { BoxRefusal, boxWords, drop, howToFix, readBox, sizedStep, type Ed, type ResolveDrawing } from "./editing.ts";

/** The profiles a member can be sawn from, by kind, as the stock list names them; the slide plate is not one (QA CODE-05). */
export const profiles = () => (["tube", "angle", "channel", "strap"] as const).map((k) => [k, [...STOCK.values()].filter((s) => s.kind === k && isMemberStock(s)).map((s) => ({ id: s.id, label: s.label }))] as const);
export const KIND_WORDS = { tube: "Tube", angle: "Angle", channel: "Channel", strap: "Strap" } as const;
export const END_WORDS: Record<MemberEnd, string> = {
  square: "square", "45 long top": "45, long point on top", "45 long bottom": "45, long point on the bottom",
  "45 long left": "45, long point on the left", "45 long right": "45, long point on the right",
};
export const TURN_WORDS: [Turn, string][] = [[0, "upright"], [90, "a quarter turn"], [180, "a half turn"], [270, "a three quarter turn"]]; // CAD: degrees
export const SNAP_WORDS: [SnapTo, string][] = [["from", "its from end (long point)"], ["to", "its to end (long point)"], ["face", "its nearest face"]];
export const tubes = () => [...STOCK.values()].filter((s) => s.kind === "tube").map((s) => ({ id: s.id, label: s.label }));
export const FRAME_PLANES: [SketchPlane, string][] = [["front", "the front"], ["top", "the top"], ["side", "the side"]];

/** A new member beside the piece, 24 long along X, of 1x1 tube. */
export function newMember(n: number, right: number): DrawnMember {
  const x = Math.ceil(right) + 6; // CAD: inches clear of what is there
  return { kind: "member", name: `Member ${n}`, stock: "tube 1x1 16ga", from: [x, 0.5, 0.5], to: [x + 24, 0.5, 0.5] }; // CAD: what a new one starts as
}

/** A new frame beside the piece: a 24 x 24 rectangle on the front, of 1x1 tube. */
export function newFrame(n: number, right: number): RectFrame {
  return { name: `Frame ${n}`, stock: "tube 1x1 16ga", plane: "front", at: [Math.ceil(right) + 6, 0, 0], w: 24, h: 24 }; // CAD: what a new one starts as
}

/**
 * How long a member is, as said: to the sixteenth, with the exact decimal after it when it is off the sixteenths (a snapped or
 * typed 24.03 shows "24 [24.03]"), as the cut list says it (QA BUG-08); the boxes show sizes the same way (boxes.tsx).
 */
export const lengthSaid = (m: DrawnMember, resolve: ResolveDrawing): string => { try { return fractionWithDecimal(memberFrame(resolve([m])[0]!).length); } catch { return "?"; } };
/** The member as the design file will be checked, beside the other drawn parts and in its place among them (at); "" when nothing is wrong. */
export function memberProblem(m: DrawnMember, others: Drawn[], resolve: ResolveDrawing, at = others.length): string {
  try { return tooLong(checkDrawn(resolve(others.toSpliced(at, 0, m)))[at] as DrawnMember); } catch (e) { return (e as Error).message; }
}
/** What no stick is long enough for, by the rule the saw list is refused by (core cutlist.ts, planSticks); "" when nothing is. Never asked of a design file: one that has such a member still opens. */
function tooLong(m: DrawnMember): string {
  const long = memberFrame(m).length, s = STOCK.get(m.stock)!, stick = stickLength(s);
  return sawnLength(long) > stick + EPS ? `"${m.name}": at ${fraction(long)} long it is longer than ${s.label} comes; that is cut from ${fraction(stick)} lengths.` : "";
}
/** The four tubes of a frame, checked beside the design's other parts; or why they cannot be made. */
export function frameTubes(f: RectFrame, drawn: Drawn[], resolve: ResolveDrawing): { ms: DrawnMember[]; why: string } {
  try {
    const ms = rectFrame(f), why = checkDrawn(resolve([...drawn, ...ms])).slice(-ms.length).map((m) => tooLong(m as DrawnMember)).find(Boolean);
    return why ? { ms: [], why } : { ms, why: "" };
  } catch (e) { return { ms: [], why: (e as Error).message }; }
}
export function withTurn(m: DrawnMember, turn: Turn): DrawnMember { const { turn: _t, ...rest } = m; return turn ? { ...rest, turn } : rest; }
export const endsOf = (m: DrawnMember): [MemberEnd, MemberEnd] => m.ends ?? ["square", "square"];
/** The member with one end (0 is from, 1 is to) cut another way. */
export function withCut(m: DrawnMember, k: number, cut: MemberEnd): DrawnMember {
  const ends = [...endsOf(m)] as [MemberEnd, MemberEnd]; ends[k] = cut;
  const { ends: _e, ...rest } = m;
  return ends.every((x) => x === "square") ? rest : { ...rest, ends };
}
/**
 * Snap an end (WORKLIST C3): onto another member's end, its real end (QA BUG-07, Dave 2026-12-12: mitred ends meet long point
 * to long point, otherwise it butts square against the other's side, flush with its end), or butted to its nearest face.
 * Throws a Refusal when it cannot go there.
 */
export function snapped(m: DrawnMember, k: "from" | "to", target: DrawnMember, how: SnapTo, resolve: ResolveDrawing): DrawnMember {
  const [current, other] = resolve([m, target]);
  return { ...m, [k]: snapEnd(current!, k, other!, how) };
}

// ---- in the new screen's hands (step S4, piece A3): typed in a box or clicked in the view, one change at a time

export type P3 = [number, number, number];
export type End = "from" | "to";
/** Where a click puts an end: the place, and what it was on there, for the end is worked out anew when the other one is placed. */
export interface Land { p: P3; on?: { name: string; how: SnapTo } | undefined; ground?: boolean | undefined; axis?: number | undefined; says: string }
/** The way back, one whole change at a time (group: what the last change was about, so that a name typed is one). */
interface Hands<E> { past?: E[]; ahead?: E[]; group?: string | undefined }
/**
 * The member being drawn: which end is open, which end the next click places, where the first click put its start, and
 * whether its other end still goes along with that one, as nobody has said where it is.
 */
export type MemberEd = Ed<DrawnMember> & Hands<MemberEd> & { on?: End | undefined; aim?: End | undefined; first?: Land | undefined; fresh?: boolean | undefined };
/** The frame being drawn: whether the next click places its corner or the one across from it. */
export type FrameEd = Ed<RectFrame> & Hands<FrameEd> & { aim?: "corner" | "size" | undefined };
type AnyEd<T> = Ed<T> & Hands<AnyEd<T>>;

const bare = <E extends Hands<E>>({ past: _p, ahead: _a, group: _g, ...e }: E): E => e as E;
/** A change that Undo takes back whole. One about the same thing as the last (group) joins it. shortcut: plate.ts has the same for a plate, one of them goes when both files are in one hand. */
export const changed = <E extends Hands<E>>(e: E, was: E, group?: string): E => (group && group === was.group ? { ...e, past: was.past, ahead: [], group } : { ...e, past: [...was.past ?? [], bare(was)], ahead: [], group });
/** One change back, or forward again. */
export function travel<T, E extends Ed<T> & Hands<E>>(e: E, way: "past" | "ahead"): E {
  const from = e[way] ?? [], to = from.at(-1), other = way === "past" ? "ahead" : "past";
  return to ? { ...to, orig: e.orig, start: e.start, [way]: from.slice(0, -1), [other]: [...e[other] ?? [], bare(e)] } : e;
}
/** What the old screen did, as a step of the same Undo, so the new screen never jumps over it; nothing waits for a click after it. Text that is not read yet is no change. */
export function stepped<T, E extends Ed<T> & Hands<E>>(e: E, was: E, group?: string): E {
  if (e.item === was.item && Object.keys(e.bad).every((k) => k in was.bad)) return e;
  return changed({ ...e, aim: undefined, first: undefined, fresh: undefined }, drop(was, (k) => !(k in was.bad)), group);
}

/** What the boxes of a part are: their names, what they show, what is typed into them, and what is wrong with the part by itself. */
export interface Boxed<T> { name: (key: string) => string; text: (item: T, key: string, resolve: ResolveDrawing) => string; read: (item: T, key: string, text: string, resolve: ResolveDrawing) => T; wrong: (item: T, resolve: ResolveDrawing) => string }
const AXES = ["X", "Y", "Z"];
const inBox = (v: number | string): string => (typeof v === "string" ? v : editableInches(v));
const put = <A extends readonly unknown[]>(p: A, i: number, v: number): A => p.map((x, k) => (k === i ? v : x)) as unknown as A;
const why = (check: () => void): string => { try { check(); return ""; } catch (e) { return (e as Error).message; } };
export const LENGTH = "len";
export const endKeys = (k: End): string[] => [0, 1, 2].map((i) => k + i); // CAD: X, Y and Z
const endOf = (key: string): [End, number] => [key.slice(0, -1) as End, Number(key.at(-1))];

const STEPS = [0, 1, -1, 2, -2]; // CAD: ten thousandths of an inch an end may stand beside its line, each way
/**
 * The member with another length: its start stays, and its other end goes along its line. What it does not have to move keeps its named size.
 * An end is kept to four decimals each way, which can make the member a hair shorter than was typed, and a sixteenth shorter
 * at the saw; so it goes to the place nearest its line where the cut list reads the length that was typed.
 */
function withLength(m: DrawnMember, long: number, resolve: ResolveDrawing): DrawnMember {
  if (!(long > 0)) throw new BoxRefusal(SAY.noLength(editableInches(long)));
  const sized = resolve([m])[0]!, { x } = memberFrame(sized), from = m.from as (number | string)[], stays = x.map((d) => Math.abs(d) < EPS);
  const ways = x.map((d, i) => (stays[i] ? [sized.to[i]! - sized.from[i]!] : STEPS.map((n) => settled(Number((d * long).toFixed(4)) + n / 1e4)))); // CAD: decimals a size is kept to
  const aside = (by: number[]) => Math.hypot(...by.map((v, i) => (stays[i] ? 0 : v - x[i]! * long)));
  const best = ways[0]!.flatMap((a) => ways[1]!.flatMap((b) => ways[2]!.map((c) => [a, b, c]))).filter((by) => fractionWithDecimal(Math.hypot(...by)) === fractionWithDecimal(long)).sort((a, b) => aside(a) - aside(b))[0];
  if (!best) throw new BoxRefusal(SAY.notCut(editableInches(long)));
  return { ...m, to: m.to.map((was, i) => {
    const by = best[i]!, start = from[i]!;
    if (stays[i]) return was;
    return typeof start === "string" ? `(${start}) ${by < 0 ? "-" : "+"} ${Math.abs(by)}` : settled(start + by);
  }) as P3 };
}
export const MEMBER: Boxed<DrawnMember> = {
  name: (key) => { if (key === LENGTH) return "Length"; const [k, i] = endOf(key); return `${k === "from" ? "From" : "To"} ${AXES[i]}`; },
  text: (m, key, resolve) => {
    if (key === LENGTH) try { return editableInches(memberFrame(resolve([m])[0]!).length); } catch { return ""; }
    const [k, i] = endOf(key); return inBox(m[k][i]!);
  },
  read: (m, key, text, resolve) => {
    const v = readBox(key, text, false) as number, [k, i] = endOf(key);
    return key === LENGTH ? withLength(m, v, resolve) : { ...m, [k]: put(m[k], i, v) };
  },
  wrong: (m, resolve) => memberProblem({ ...m, name: m.name.trim() || "Member" }, [], resolve),
};
const SIDES = { fw: "w", fh: "h" } as const;
export const FRAME: Boxed<RectFrame> = {
  name: (key) => (key in SIDES ? `Frame ${key === "fw" ? "width" : "height"}` : `Frame corner ${AXES[Number(key.at(-1))]}`),
  text: (f, key) => inBox(key in SIDES ? f[SIDES[key as "fw"]] : f.at[Number(key.at(-1))]!),
  read: (f, key, text) => { const v = readBox(key, text, false) as number; return key in SIDES ? { ...f, [SIDES[key as "fw"]]: v } : { ...f, at: put(f.at, Number(key.at(-1)), v) }; },
  wrong: (f, resolve) => frameTubes({ ...f, name: f.name.trim() || "Frame" }, [], resolve).why,
};

/** The box in the hand, and the editor as it was before anything was typed in it. */
export interface Before<E> { key: string; was: E }
/** A part that was wrong already takes any size: that may be how it is put right. */
const fits = <T>(b: Boxed<T>, next: T, was: T, resolve: ResolveDrawing) => !b.wrong(next, resolve) || !!b.wrong(was, resolve);
/** A box as it is typed in: a size that can be made shows at once; anything else waits until the box is left. was: the editor before it was typed. */
export function typeBox<T, E extends Ed<T>>(b: Boxed<T>, e: E, key: string, text: string, was: E, resolve: ResolveDrawing): E {
  const typed = { ...e.typed, [key]: text };
  try {
    const item = b.read(was.item, key, text, resolve);
    if (fits(b, item, was.item, resolve)) return { ...drop(e, (k) => k === key), typed, item };
  } catch { /* half typed: it is read again when the box is left */ }
  return { ...e, typed };
}
/**
 * A box that is left. A size that can be made is taken. One that cannot stays in its box with the words, and the part goes back
 * to what it was before (was). Sizes refused before are tried again with it, as two that need each other can only be right together.
 */
export function settleBox<T, E extends Ed<T>>(b: Boxed<T>, e: E, key: string, { item: was }: E, resolve: ResolveDrawing): E {
  const text = e.typed[key];
  if (text === undefined) return e;
  if (text === b.text(was, key, resolve)) return { ...drop(e, (k) => k === key), item: was };
  const red = Object.keys(e.bad).filter((k) => k !== key && k !== LENGTH && k in e.typed), read = (keys: string[]) => keys.reduce((p, k) => b.read(p, k, e.typed[k]!, resolve), was);
  if (red.length && key !== LENGTH) try {
    const all = read([key, ...red]);
    if (!b.wrong(all, resolve)) return { ...drop(e, (k) => k === key || red.includes(k)), item: all };
  } catch { /* one of them is no size: this one alone, then */ }
  let words: string;
  try {
    const item = read([key]);
    if (fits(b, item, was, resolve)) return { ...drop(e, (k) => k === key), item };
    words = howToFix(b.wrong(item, resolve));
  } catch (err) { words = boxWords(b.name(key), text, err); }
  return { ...e, item: was, bad: { ...e.bad, [key]: words } };
}
/** Every box that is still typed in, read as if it were left. */
export function settleAll<T, E extends Ed<T>>(b: Boxed<T>, e: E, hand: Before<E> | null, resolve: ResolveDrawing): E {
  const first = hand ? settleBox(b, e, hand.key, hand.was, resolve) : e;
  return Object.keys(first.typed).filter((k) => !(k in first.bad)).reduce((x, k) => settleBox(b, x, k, x, resolve), first);
}

/** The section of a profile as a box round its line: how far it goes below and above it, across (y) and up (z). An angle's line is its heel. */
function round(id: string): { y: [number, number]; z: [number, number] } {
  const s = STOCK.get(id)!, rects = sectionRects(s), w = Math.max(...rects.map((r) => r[1])), h = Math.max(...rects.map((r) => r[3]!)); // CAD: where a piece of the section ends, across and up
  return s.kind === "angle" ? { y: [0, w], z: [0, h] } : { y: [-w / 2, w / 2], z: [-h / 2, h / 2] };
}
/** The corners of a member's two ends, in order round its line, each cut back as its end is: what is drawn before it is made. */
export function memberCorners(m: DrawnMember): [P3[], P3[]] {
  const f = memberFrame(m), { y, z } = round(m.stock);
  const ring = (at: P3, cut: MemberEnd, way: 1 | -1) => ([[y[0], z[0]], [y[1], z[0]], [y[1], z[1]], [y[0], z[1]]] as const).map(([b, c]) => {
    const back = cut === "square" ? 0 : cut.endsWith("top") ? z[1] - c : cut.endsWith("bottom") ? c - z[0] : cut.endsWith("left") ? y[1] - b : b - y[0];
    return at.map((o, i) => o + f.y[i]! * b + f.z[i]! * c + f.x[i]! * back * way) as P3;
  });
  const [a, b] = endsOf(m);
  return [ring(m.from, a, 1), ring(m.to, b, -1)];
}
/** How far its line is above what it lies on. */
const restsAt = (m: DrawnMember): number => { const { y, z } = memberFrame(m), r = round(m.stock); return -Math.min(...r.y.flatMap((b) => r.z.map((c) => y[2] * b + z[2] * c))) + 0; }; // CAD: the third of X, Y and Z
const lies = (m: DrawnMember) => Math.abs(m.from[2] - m.to[2]) < EPS;
const ALIKE = 0.001; // CAD: inches: nearer than this two ends that were each worked out are in one line, so a straight member is straight
const OUT = 0.125; // CAD: inches a click on a face starts outside it, so an end butts against that face and no other
export const offFace = (p: P3, n: readonly number[]): P3 => p.map((x, i) => x + OUT * n[i]!) as P3;

/**
 * The member with an end where it was clicked. The first click takes the other end along; the second says where that one is, and
 * works the first out again, as an end that butts or meets another one stands by the way the member runs. One that lies on the
 * ground rests on it. Throws a Refusal when an end cannot go there.
 */
export function landed(e: MemberEd, k: End, land: Land, targets: DrawnMember[], resolve: ResolveDrawing): DrawnMember {
  const was = resolve([e.item])[0]!, first = k === "to" ? e.first : undefined, other = k === "from" ? "to" : "from";
  const snap = (m: DrawnMember, end: End, on: Land["on"]) => { const t = on && targets.find((x) => x.name === on.name); return t ? snapped(m, end, t, on.how, resolve) : m; };
  if (k === "from" && e.fresh) {
    const m = { ...e.item, from: land.p, to: was.to.map((v, i) => v - was.from[i]! + land.p[i]!) as P3 }, up = land.ground && lies(m) ? restsAt(m) : 0;
    return { ...m, from: put(m.from, 2, m.from[2] + up), to: put(m.to, 2, m.to[2] + up) };
  }
  let m: DrawnMember = { ...e.item, [k]: land.p, ...(first ? { from: first.p } : {}) };
  if (first?.ground && lies(m)) { const up = restsAt(m); m = { ...m, from: put(m.from, 2, up), to: put(m.to, 2, up) }; }
  else if (land.ground) { const flat = { ...m, [k]: put(land.p, 2, was[other][2]) }; if (Math.abs(was[other][2] - restsAt(resolve([flat])[0]!)) < EPS) m = flat; }
  if (first?.on) {
    const free = m.to;
    m = snap(m, "from", first.on);
    if (land.axis !== undefined) m = { ...m, to: put(m.from, land.axis, free[land.axis]!) };
  }
  if (land.on) m = snap(m, k, land.on);
  if (!first?.on) return m;
  m = snap(m, "from", first.on);
  return { ...m, to: m.to.map((v, i) => (Math.abs(v - m.from[i]!) < ALIKE ? m.from[i]! : v)) as P3 };
}

/** What is said of a member and a frame in the new screen. */
export const SAY = {
  start: "Click where it starts in the 3D view: an end of another one, a corner, or the ground.", end: "Click where it ends; near an axis it runs along it.", keys: "Or type it. Escape stops.",
  corner: "Click the frame's lower left corner in the 3D view.", size: "Click the corner across from it, or pull it there.",
  place: "Click its place", placeLine: "Click where this end goes in the 3D view", nowhere: "There is nothing there to put it on. Click an end, a corner, a face or the ground, or press Escape to stop.",
  noLength: (long: string) => `Length: "${long}" is no length: type one over 0. To turn the member round, type the places of its two ends.`,
  notCut: (long: string) => `Length: no end this way makes it exactly ${long}. Type the place of its To end, or another length.`,
  about: "The line is the profile's middle (an angle's heel); its height stands as near upright as the line allows",
  frame: "Four tubes mitred at the corners, long points outside.", make: "Make it a part", update: "Update the part", frames: "Make the frame",
  butts: (name: string) => `butts against ${name}`, meets: (name: string, k: End) => `${name}, its ${k} end`, along: (long: string, axis: number) => `${long} along ${AXES[axis]}`,
  cornerOf: (name: string) => `a corner of ${name}`, onPart: (name: string) => `on ${name}`, ground: (x: string, y: string) => `${x}, ${y} on the ground`,
};
