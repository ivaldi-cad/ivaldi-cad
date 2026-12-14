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
import { Refusal } from "./design.ts";
import type { SketchPlane } from "./drawn.ts";
import type { Box, Vec3 } from "./part.ts";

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
