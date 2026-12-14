// Client A's four cabinets (goldens/cabinets) as the case builder can make them today, in Ebony-stained red oak
// (DECISIONS 2026-12-10, Client A 14), shared by the tests. These are the nearest settings while the features of the plan
// (docs/phase5/client-a-survey.md) are built: each grows toward his file as they land. Shop numbers are literals (HANDOFF 8.3).
const T16 = 0.0598;
const wood = { top_wood: "ebony oak butcher block 1.5", side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed" };

export const CLIENT_A = {
  base: { W: 96, D: 25, H: 37.5, ...wood, dividers: [3, 4], drawer_row: { face: 6.5, drawers: 2 }, holes_for_hutch: { W: 92, D: 23 },
    bays: [
      { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] },
      { w: 22, drawers: { faces: [10.5, 12.5] } },
      { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] },
    ] },
  // Not lit yet (Dave 2026-12-11, "Electrician gives them"): his hutch is lit (a channel and strip under each shelf and the top,
  // R63, Client A 11) but waits for our electrician to place the driver and the switch. Lit with a test's own places, his 3
  // channels and 3 strips match (case-lights.test.ts, and the hutch's count below).
  hutch: { W: 92, D: 23, H: 48, standing: true, ...wood, dividers: false, shelves: [16.5 + T16, 31 + T16],
    bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) },
  // His backer's seven 2" cord holes and 15 x 5 slot (R0.5) behind the receiver, where his DXF has them (Client A 15).
  tower: { W: 42, D: 24, H: 96, ...wood, shelf: "wood", shelves: [17.25], stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] }, bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }],
    cord_holes: [{ x: 6, z: 7 }, { x: 36, z: 7 }, ...[18.75, 33.25, 45, 71, 83.5].map((z) => ({ x: 21, z }))], slots: [{ x: 21, z: 7, w: 15, h: 5, about: "behind the receiver" }] },
  display: { W: 84, D: 12, H: 36, hang: true, ...wood, dividers: false, floor: "plank", shelf: "wood", shelves: [13.25, 23.75],
    bays: [17, 17, 17, 17].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 30 }] } })) },
} as const;

export const CLIENT_A_FILES = { base: "client_a_china_base", hutch: "client_a_china_hutch", tower: "client_a_tower", display: "client_a_display" } as const;

/** His names as the house names the same part (test side only; the golden files are never changed). */
export const CLIENT_A_RENAME: [RegExp, string][] = [
  [/^(Base|Hutch|Tower L|Display) (Door|Side) /, "$2 "], [/ - (Base|Hutch|Tower L|Display) (Door|Side) /, " - $2 "],
  [/\(under long drawers\)/, "(under the drawer row)"], [/^(2x1 Back Stile [LR]) \(door bay\) /, "$1 "], [/^2x1 Front Stile /, "2x1 Stile "], [/Drawer Center (Bottom|Top)/, "Drawer $1"],
  [/^Ebony Oak Butcher Block Hutch Top /, "Ebony Oak Butcher Block Top "],
  // His light runs by his shelves' heights on the base (z54, z68.5), ours by the shelf's number, as the ledgers under it.
  [/^(Alu LED Channel 1\/2x5\/16|LED Strip 24V) - Hutch Top /, "$1 - Top "], [/^(Alu LED Channel 1\/2x5\/16|LED Strip 24V) - Hutch Shelf z54 /, "$1 - Shelf 1 "],
  [/^(Alu LED Channel 1\/2x5\/16|LED Strip 24V) - Hutch Shelf z68\.5 /, "$1 - Shelf 2 "],
  [/^2x1 Hinge Stile ([LR]) /, "2x1 Stile $1 "], [/^2x1 Center Hinge Stile /, "2x1 Stile 3 "], [/^2x1 Pair Center L .*? ([0-9.]+)$/, "2x1 Stile 2 $1"], [/^2x1 Pair Center R .*? ([0-9.]+)$/, "2x1 Stile 4 $1"],
  [/^German New Antique Glass 1\/8 - Door (\d) .*$/, "Glass 3/16 Plate - Door $1"], [/^Wire Glass 1\/4 - Door (\d) .*$/, "Glass 3/16 Plate - Door $1"],
  [/^2x2 Corner Post (..) /, "2x2 Leg $1 "], [/x(\d+)\.938$/, "x$1.9375"], [/(\d)\.188( |$)/, "$1.1875$2"], [/^1\/8 End Cap 2x2 (..) \(bottom of post, R32\)$/, "1/8 End Cap 2x2 $1 (bottom of leg, R32)"],
  // The same bodies in the same boxes under his names (docs/phase5/client-a-differences.md, tower 1 and 4, display 7): the tower's
  // mesh (his 0.12 thick, ours 1/8), the tower pair's one magnet tab under the mid rail, the display's centre back stile.
  [/^#9 Expanded Mesh - Door /, "#9 Expanded Mesh 1/8 - Door "],
  [/^11ga Magnet Tab 2\.5x1\.25 under Mid Rail \(both doors\) - Tower L$/, "11ga Magnet Tab 2.5x1.25 under the Rail (both doors) - Door L and R"],
  [/^2x1 Back Center Stile 30\.5$/, "2x1 Back Stile 3 30.5"],
  // His front and back shelf ledgers, 2 short of the space as ours since Dave's "2 short, as R42" (2026-12-11), named by the bay or
  // shelf where ours are named by the shelf's number.
  [/^1x1x1\/8 Angle Shelf Ledger Door Bay ([LR] )?(Front|Back) 30\.97$/, "1x1x1/8 Angle Shelf Ledger $1$2 30.9701"],
  [/^1x1x1\/8 Angle Shelf Ledger Door Bay (Front|Back) 34$/, "1x1x1/8 Angle Shelf Ledger $1 34"],
  [/^1x1x1\/8 Angle Shelf Ledger Shelf (\d) (Front|Back) 76$/, "1x1x1/8 Angle Shelf Ledger $1 $2 76"],
  [/^1x1x1\/8 Angle Shelf Ledger Hutch z54 (Front|Back) 84$/, "1x1x1/8 Angle Shelf Ledger 1 $1 84"], [/^1x1x1\/8 Angle Shelf Ledger Hutch z68\.5 (Front|Back) 84$/, "1x1x1/8 Angle Shelf Ledger 2 $1 84"],
];
/** Hinges: counted, not compared (his X-04838 placeholder barrels, ours the bullet hinges: R52, a decided difference). His handles
 * are compared since 11 Dec, mapped by clientAName below. */
export const CLIENT_A_HARDWARE = /^Hinge /;

/** Each cabinet's door handles left to right, by the x of their latch tubes as ours places them (their order names them Door 1 to 4). */
const DOOR_HANDLE_X: Record<keyof typeof CLIENT_A, readonly number[]> = { base: [18.5, 21, 74.5, 77], hutch: [23.5, 26, 65.5, 68], tower: [], display: [21.5, 24, 59.5, 62] };
/**
 * His name for one body as the house names it, from its name and its box (test side only; the golden files are never changed).
 * His handles are unnamed placeholders, Body1 to Body3 (the posts and the bar; client-a-differences.md base 11, hutch 12, display
 * 11): which handle and which piece each is comes from its box, as client-b-base-rename.ts. A door's bar stands vertical, Body1 its
 * bottom post and Body2 its top; a drawer's bar lies horizontal, Body1 its left post and Body2 its right. The base's two long
 * drawers (z 32) carry two handles each (Dave 2026-12-11, "Two handles over 30"), left and right of the face's middle.
 */
export function clientAName(which: keyof typeof CLIENT_A, name: string, b: readonly number[]): string {
  const n = CLIENT_A_RENAME.reduce((s, [re, to]) => s.replace(re, to), name);
  const body = /^Body([123])$/.exec(n);
  if (!body) return n;
  const xc = (b[0]! + b[1]!) / 2, zc = (b[4]! + b[5]!) / 2;
  // The base's drawers: the long drawers' over the doors, and the centre stack's (its handles between x 45 and 51, below z 24).
  if (which === "base" && (zc > 30 || (b[0]! >= 44.9 && b[1]! <= 51.1 && zc < 24))) {
    const who = zc > 30 ? `Drawer Long ${xc < 48 ? "L" : "R"} (${xc < (xc < 48 ? 26 : 70) ? "left" : "right"})` : `Drawer ${zc < 16 ? "Bottom" : "Top"}`;
    return `Stainless Handle - ${who} - ${body[1] === "3" ? "bar" : `post (${body[1] === "1" ? "left" : "right"})`}`;
  }
  const xs = DOOR_HANDLE_X[which];
  const d = xs.reduce((k, x, i) => Math.abs(x - b[0]!) < Math.abs(xs[k]! - b[0]!) ? i : k, 0);
  return `Stainless Handle - Door ${d + 1} - ${body[1] === "3" ? "bar" : `post (${body[1] === "1" ? "bottom" : "top"})`}`;
}
