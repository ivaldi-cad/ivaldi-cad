// WORKLIST D1 (12 Dec 2026): sketch on a flat face of a part. The face picked in the 3D view (a point on it, its outward
// normal and the face's own extent, all in inches, Z up) says where a plate is drawn: on the sketch plane square to the
// face, its thickness going out from the part, its lower-left corner at the face's lower-left corner. So the plate sits on
// the face with nothing typed, and two clicks on the same face put it in the same place, on the face's own corner (a size
// the part already has) rather than wherever the pointer happened to land. A face that does not reach the corner of its
// own extent (a diagonal brace's top, a round end) would leave a plate there touching nothing (D1 review R2): its plate's
// corner goes where the face was clicked instead, and the words say so (geom plateOnFace decides, from the part itself).
// The plate keeps the size it was drawn: it is not made to fit the face. So the plate touches the face and goes out of the
// part along the normal, but one bigger than the face can run into the rest of the part (a 4 x 4 plate on a channel's
// 1-3/4 inside runs into the far flange); the sketch says so then (geom runsInto, D1 review R5).
//
// Only faces square to the room for now (within 1 degree of X, Y or Z, the rule an upright member keeps, drawn.ts): a
// sketch plane at any other angle is a later step, so a leaning or mitred face is refused in plain words.
import { KeptRefusal, Refusal } from "./refusal.ts";
import type { DrawnPlate, DrawnStep } from "./drawn.ts";
import { EPS, isObject, knownKeys, num, planeFrame, type SketchPlane } from "./drawn-common.ts";
import { cross, type Box, type Vec3 } from "./part.ts";
import type { P2 } from "./outlines.ts";
import { profileOf, type SketchProfile } from "./profile.ts";
import type { DrawnSketch } from "./sketch.ts";
import { decimal } from "./units.ts";

/** Which way a face looks, as the room names it: front is -Y (Y = 0 at the front), top is +Z, right is +X. */
export type FaceSide = "front" | "back" | "left" | "right" | "top" | "bottom";

/** A face picked on a part. */
export interface PickedFace {
  /** Where the pointer met the face, inches. */
  point: Vec3;
  /** The face's outward normal (out of the part), any length. */
  normal: Vec3;
  /**
   * The face's own extent, [x0, x1, y0, y1, z0, z1] (geom flatFace finds it from the part's mesh; a box-shaped part's box
   * flattened onto that side is the same). Without it the plate's corner is the point picked.
   */
  box?: Box;
}

/** Where a plate drawn on a picked face goes: a drawn plate's plane, at and toward. */
export interface OnFace {
  plane: SketchPlane;
  at: [number, number, number];
  /** The thickness comes toward the viewer of the plane: out of the part on a front, top or right face. */
  toward: boolean;
  side: FaceSide;
  /** Where its lower-left corner came from: the face's own lower-left corner, or the point picked (asked for, or no extent given). */
  corner: "face" | "point";
}

/**
 * Within 1 degree of an axis a face is square to the room (as an upright member is plumb, drawn.ts), give or take a
 * hundred-thousandth of a degree of float noise from the screen.
 */
const SQUARE_DEG = 1, NOISE_DEG = 1e-5;
/** Kept to 1/10000 in, as drawn hole patterns are: float noise from the screen does not reach the design file. */
const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;

/** For each axis the face looks along, and each way: its side, its sketch plane, and whether the thickness comes toward. */
const BY_AXIS: Record<0 | 1 | 2, { minus: [FaceSide, boolean]; plus: [FaceSide, boolean]; plane: SketchPlane }> = {
  // The side plane is seen from the right (its thickness goes away, -X, unless toward); a right face's plate goes +X.
  0: { plane: "side", minus: ["left", false], plus: ["right", true] },
  // The front plane is seen from the front (its thickness goes back, +Y, unless toward); a front face's plate comes -Y.
  1: { plane: "front", minus: ["front", true], plus: ["back", false] },
  // The top plane is seen from above (its thickness goes down, unless toward); a top face's plate goes up.
  2: { plane: "top", minus: ["bottom", false], plus: ["top", true] },
};

/**
 * Where a plate goes to sit on a picked face: the sketch plane square to the face, its thickness out of the part, its
 * lower-left corner (as the plane is seen: front from the front, top from above, side from the right) at the face's lower-left
 * corner, or at the point picked when from is "point". Against the face's outermost point along its normal, so a face a
 * hair off square never has the plate cut into it through the face (across the face, a plate bigger than the face can still
 * run into the rest of the part: geom runsInto). Throws a Refusal, naming the part when given, for a face not square to the
 * room.
 */
export function sketchOnFace(face: PickedFace, part?: string, from: "face" | "point" = "face"): OnFace {
  const n = face.normal, len = Math.hypot(n[0], n[1], n[2]);
  if (!(len > 1e-12) || !n.every(Number.isFinite)) throw new Error("sketchOnFace: the face's normal has no direction");
  const k = ([0, 1, 2] as const).reduce((best, i) => (Math.abs(n[i]) > Math.abs(n[best]) ? i : best), 0 as 0 | 1 | 2);
  const lean = Math.acos(Math.min(1, Math.abs(n[k]) / len)) * 180 / Math.PI;
  if (lean > SQUARE_DEG + NOISE_DEG) {
    // Rounded up to the tenth (D1 review R9: 1.04 read "1 degrees", the lean the rule allows), less the noise, so 45 is 45.
    const deg = Math.ceil(lean * 10 - NOISE_DEG * 10) / 10;
    throw new Refusal(`${part ? `That face of ${part}` : "That face"} leans ${deg} degrees off square; for now a sketch goes only on a face square to the room (a front, back, top, bottom or a side). Pick a face like that.`);
  }
  const out = n[k] > 0, way = BY_AXIS[k], [side, toward] = out ? way.plus : way.minus;
  const b = face.box, corner = b && from === "face" ? "face" : "point";
  const at = [0, 1, 2].map((i) => {
    // Along the normal: the face's outermost point; across it: where the face starts, its lower-left corner, or the point.
    if (b && i === k) return r4(out ? b[2 * i + 1]! : b[2 * i]!);
    return r4(corner === "face" ? b![2 * i]! : face.point[i]!);
  }) as [number, number, number];
  return { plane: way.plane, at, toward, side, corner };
}

const SAID: Record<FaceSide, string> = { front: "the front", back: "the back", left: "the left side", right: "the right side", top: "the top", bottom: "the bottom" };
/**
 * "On the top of Leg Frame": where a plate picked onto a face sits, in the sketch panel's words; and, when its corner is the
 * point picked, that it is (D1 review R2).
 */
export const faceWords = (side: FaceSide, part: string, corner: OnFace["corner"] = "face"): string =>
  `On ${SAID[side]} of ${part}${corner === "point" ? ", its corner where you clicked (this face has no lower-left corner to start from)" : ""}`;

// ---- step 2.9g: a plate or a sketch that goes where its face goes

/** How far in from a flat side, back into the solid, the step's own zero point is (a plate's corner, a sketch's 0, 0). 0 and minus are places too. */
export interface FromSide { from: string; in: number }
/**
 * What a plate or a sketch stands on: a flat face of a solid, by its name (brep faces.ts), and one side each way it is measured
 * from. The side's word is the way that side looks when the sketch is looked at, so a solid turned over is a side lost, never a
 * step mirrored. The place is worked out from these each time: "at" beside it only says where the step was drawn last.
 */
export interface StandsOn { face: string; left?: FromSide; right?: FromSide; bottom?: FromSide; top?: FromSide }

/** A step's name as it goes into the name of a face it makes: in quotes if it holds a word or mark that names are made of. */
export const stepInName = (name: string): string => (/[>+#"]|\b(beside|and)\b/.test(name) ? JSON.stringify(name) : name);

const OF = " > "; // between a step's name and the end or line of it that made the face
/** A flat face square to the room: the axis it looks along, which way, and where it is on that axis. */
interface Flat { axis: 0 | 1 | 2; way: 1 | -1; at: number }
const AXES = [0, 1, 2] as const;
const flat = (at: Vec3, looks: Vec3): Flat => { const axis = AXES.find((k) => Math.abs(looks[k]) > 0.5)!; return { axis, way: looks[axis] > 0 ? 1 : -1, at: at[axis] }; }; // CAD: one axis is 1, the others 0
const sideOf = (f: Flat) => SAID[BY_AXIS[f.axis][f.way > 0 ? "plus" : "minus"][0]];
const LEVEL = 1e-5; // CAD: inches from end to end, the same line as brep faces.ts takes it

/** The outlines worked out in one pass over a list, by their sketch: two hundred holes on one block ask for the same one. */
type Outlines = Map<DrawnSketch, SketchProfile>;
/** The face of that name, worked out from the sizes of the step that makes it, or why there is none to stand on. */
function flatOf(name: string, before: readonly DrawnStep[], outlines: Outlines): Flat | string {
  const cut = name.lastIndexOf(OF), who = name.slice(0, Math.max(cut, 0)), end = name.slice(cut + OF.length), step = before.find((s) => stepInName(s.name) === who);
  if (!step) return `no step called ${who || name} comes before it`;
  if (step.off) return `${step.name} is turned off`;
  const only = "so far a step stands only on a flat end or a straight side of a solid pushed out of a sketch";
  if (step.kind !== "extrude") return `${step.name} is a ${step.kind}, and ${only}`;
  const sk = before.find((s): s is DrawnSketch => s.kind === "sketch" && s.name === step.sketch)!, { x, y } = planeFrame(sk.plane, sk.at, 0), n = cross(x, y);
  const out = step.op === "cut" ? -1 : 1, d = step.distance, way = step.way ?? "away"; // a cut leaves the face that looks at what it took
  const put = (a: number, b: number, c: number): Vec3 => AXES.map((k) => sk.at[k] + a * x[k] + b * y[k] + c * n[k]) as unknown as Vec3;
  const turn = (a: number, b: number, c: number): Vec3 => AXES.map((k) => out * (a * x[k] + b * y[k] + c * n[k])) as unknown as Vec3;
  if (end === "near") return flat(put(0, 0, { away: 0, toward: d, both: d / 2 }[way]), turn(0, 0, 1));
  if (end === "far") return flat(put(0, 0, -{ away: d, toward: 0, both: d / 2 }[way]), turn(0, 0, -1));
  const item = sk.items[end];
  if (!item || item.construction) return `${sk.name} has no line ${end}, which made it`;
  if (!("line" in item)) return `${end} of ${sk.name} is round, and ${only}`;
  const a = sk.points[item.line[0]]!, b = sk.points[item.line[1]]!, pr = outlines.get(sk) ?? profileOf(sk), same = (p: P2, q: P2) => Math.hypot(p[0] - pr.shift[0] - q[0], p[1] - pr.shift[1] - q[1]) <= LEVEL;
  outlines.set(sk, pr);
  // Run with the solid on its left, so out of the solid is to its right.
  const seg = [pr.outline.outer, ...pr.outline.holes].flat().find((s) => s.kind === "line" && ((same(a, s.a) && same(b, s.b)) || (same(a, s.b) && same(b, s.a))))!;
  const [u, v] = [seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]];
  if (Math.min(Math.abs(u), Math.abs(v)) > LEVEL) return `${end} of ${sk.name} leans, and ${only}, square to the room`;
  return flat(put(a[0], a[1], 0), Math.abs(u) > Math.abs(v) ? turn(0, -Math.sign(u), 0) : turn(Math.sign(v), 0, 0));
}

const WAYS = [["left", "right"], ["bottom", "top"]] as const;
/**
 * A plate or a sketch that stands on a face, put where that face is now; before: the steps before it, checked and in their places.
 * Worked out from the sizes alone, here and in the browser alike. That the face is still there, and still under it, the modeller
 * says (brep follow.ts). Throws a KeptRefusal for a face or a side that is lost: the design opens and saves with the step broken.
 */
export function onItsFace<T extends DrawnPlate | DrawnSketch>(d: T, before: readonly DrawnStep[], outlines: Outlines = new Map()): T {
  const what = `"${d.name}"`, on: unknown = d.on;
  if (on === undefined || !(d.plane === "front" || d.plane === "top" || d.plane === "side") || !Array.isArray(d.at) || d.at.length !== 3 || !d.at.every(num)) return d; // CAD: X, Y and Z; checkDrawn says what is wrong
  if (!isObject(on)) throw new Refusal(`${what}: "on" must say the face it stands on and two sides it is measured from.`);
  knownKeys(what, `"on"`, on, ["face", "left", "right", "bottom", "top"]);
  if (typeof on.face !== "string") throw new Refusal(`${what}: "on" needs "face", the name of a face, such as "Block > near".`);
  const { x, y } = planeFrame(d.plane, d.at, 0), n = cross(x, y), at = [...d.at] as [number, number, number];
  const find = (role: string, name: string, looks: Vec3): Flat => {
    const lost = (why: string) => new KeptRefusal(`${what} has lost ${role}, ${name}: ${why}. Put it on a face again.`);
    const now = flatOf(name, before, outlines), was = flat(d.at, looks);
    if (typeof now === "string") throw lost(now);
    if (now.axis !== was.axis || now.way !== was.way) throw lost(`that is on ${sideOf(now)} now, not on ${sideOf(was)}`);
    return now;
  };
  const put = (axis: number, v: number) => { if (Math.abs(v - at[axis]!) > EPS) at[axis] = v; }; // rounding is no move
  const times = (v: Vec3, k: number) => v.map((c) => c * k) as unknown as Vec3;
  const face = find("the face it stands on", on.face, times(n, d.toward === true ? 1 : -1));
  put(face.axis, face.at);
  WAYS.forEach((pair, i) => {
    const [word, more] = pair.filter((w) => on[w] !== undefined);
    if (!word || more) throw new Refusal(`${what}: "on" needs one of "${pair[0]}" and "${pair[1]}", the side it is measured from.`);
    const side = on[word];
    if (!isObject(side) || typeof side.from !== "string" || !num(side.in)) throw new Refusal(`${what}: "${word}" needs "from", the name of a side, and "in", how far in from it in inches.`);
    knownKeys(what, `"${word}"`, side, ["from", "in"]);
    const s = find(`the ${word} side it is measured from`, side.from, times([x, y][i]!, word === pair[0] ? -1 : 1));
    put(s.axis, s.at - s.way * (side.in as number));
  });
  return at.every((v, k) => v === d.at[k]) ? d : { ...d, at };
}

export type Held = DrawnPlate | DrawnSketch;
/** A step that is on and stands on a face. */
export const isHeld = (s: DrawnStep | undefined): s is Held => !!s && !s.off && (s.kind === "plate" || s.kind === "sketch") && (s as { on?: unknown }).on !== undefined;
/** The steps a step stands on or is measured from, by the names it gives them; one there is none of is not here. */
export const standsOn = (s: DrawnStep, list: readonly DrawnStep[]): string[] => {
  const on = (s.kind === "plate" || s.kind === "sketch") && (s as { on?: unknown }).on;
  if (!isObject(on)) return [];
  const names = [on.face, ...WAYS.flat().map((w) => isObject(on[w]) ? on[w].from : undefined)].filter((v): v is string => typeof v === "string");
  return list.filter((o) => names.some((v) => v.startsWith(`${stepInName(o.name)} > `))).map((o) => o.name);
};
/** The list with every step that stands on a face in its place: the same list, and the same steps, where nothing moved. lost: why one of them has none, by its name; it is left where it was. */
export function standing(list: readonly DrawnStep[]): { drawn: DrawnStep[]; lost: Map<string, Refusal> } {
  const out = [...list], lost = new Map<string, Refusal>(), outlines: Outlines = new Map();
  out.forEach((s, i) => {
    if (isHeld(s)) try { out[i] = onItsFace(s, out.slice(0, i), outlines); } catch (e) { if (!(e instanceof Refusal)) throw e; lost.set(s.name, e); }
  });
  return { drawn: out.every((s, i) => s === list[i]) ? list as DrawnStep[] : out, lost };
}

const OFF = 1e-4; // CAD: inches; a step put on a face by hand is kept to 4 decimals, so it can lie this far off it
/**
 * The plate or sketch of that name, held to the face it already lies on: where it is measured from the nearest straight side each
 * way, the left and the bottom where two are as near. list: sizes worked out, every step in its place; faces: those of the solid,
 * as the modeller names them. A face or a side the modeller is not sure of is never held to. Throws a Refusal saying why not.
 */
export function standOn(list: readonly DrawnStep[], name: string, face: string, faces: readonly { name: string; loose?: boolean }[]): DrawnPlate | DrawnSketch {
  const i = list.findIndex((s) => s.name === name), d = list[i], before = list.slice(0, i);
  if (!d || (d.kind !== "sketch" && !(d.kind === "plate" && "at" in d))) throw new Refusal(`"${name}": only a plate or a sketch can stand on a face.`);
  const cannot = (why: string) => new Refusal(`"${name}" cannot stand on ${face}: ${why}.`), hit = faces.find((f) => f.name === face);
  if (!hit) throw cannot("the solid has no face of that name");
  if (hit.loose) throw cannot("nothing says for certain which face that will be after a change");
  // One piece of a face is named by what is beside it; the step stands on the whole of it.
  const whole = (n: string) => /^((?:"(?:[^"\\]|\\.)*"|[^"])*?) beside /.exec(n)?.[1] ?? n;
  const on: StandsOn = { face: whole(face) }, outlines: Outlines = new Map(), now = flatOf(on.face, before, outlines);
  if (typeof now === "string") throw cannot(now);
  const { x, y } = planeFrame(d.plane, d.at, 0), looks = flat(d.at, cross(x, y));
  if (now.axis !== looks.axis) throw cannot(`that is on ${sideOf(now)}, and it is drawn on the ${d.plane} plane`);
  const off = Math.abs(d.at[now.axis] - now.at);
  if (off > OFF) throw cannot(`it lies ${decimal(off)} in off it`);
  const toward = now.way === looks.way, turned = toward !== (d.toward === true) && (d.kind === "plate" ? "its thickness goes" : list.find((s) => s.kind === "plate" && "sketch" in s && s.sketch === name)?.name);
  if (turned) throw cannot(`${d.kind === "plate" ? turned : `${turned}, made from it, goes`} the other way, into the solid. Turn its thickness round first`);
  const own = on.face.slice(0, on.face.lastIndexOf(OF) + OF.length), sides = [...new Set(faces.filter((f) => !f.loose).map((f) => whole(f.name)))].flatMap((from) => { const f = flatOf(from, before, outlines); return typeof f === "string" ? [] : [{ from, own: from.startsWith(own), ...f }]; });
  WAYS.forEach((pair, k) => {
    const way = flat(d.at, [x, y][k]!), far = (s: Flat) => Math.abs(d.at[s.axis] - s.at);
    const best = sides.filter((s) => s.axis === way.axis).sort((a, b) => Number(b.own) - Number(a.own) || far(a) - far(b) || a.way * way.way - b.way * way.way)[0];
    if (!best) throw cannot(`it has no straight side, square to the room, to measure from on the ${pair.join(" or the ")}`);
    on[pair[best.way === way.way ? 1 : 0]] = { from: best.from, in: Math.round(best.way * (best.at - d.at[best.axis]) * 1e9) / 1e9 || 0 }; // CAD: no rounding noise in the file
  });
  return onItsFace({ ...d, ...(toward === (d.toward === true) ? {} : { toward }), on }, before);
}
