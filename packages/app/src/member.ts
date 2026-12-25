// What a member or a frame being drawn is, takes and refuses, for both screens (moved out of member.tsx in step S4, piece A3):
// the profiles it can be sawn from, how it is turned and cut, where an end goes when it is snapped, and the words for each. A
// panel only shows these and calls them, so the two screens can never make two different members.
import { checkDrawn, isMemberStock, memberFrame, snapEnd, type Drawn, type DrawnMember, type MemberEnd, type RectFrame, type SketchPlane, type SnapTo, type Turn } from "@gerarden-cad/core/drawn";
import { fractionWithDecimal } from "@gerarden-cad/core/units";
import { STOCK } from "@gerarden-cad/core/stock";
import type { ResolveDrawing } from "./editing.ts";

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
/** The member as the design file will be checked, beside the other drawn parts; "" when nothing is wrong. */
export function memberProblem(m: DrawnMember, others: Drawn[], resolve: ResolveDrawing): string {
  try { checkDrawn(resolve([...others, m])); return ""; } catch (e) { return (e as Error).message; }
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
