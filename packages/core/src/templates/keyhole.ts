// The 11 ga keyhole plate a wall-hung piece hangs on (case-goods-common, wall-hung framed panel and hanging; sizes from
// Client C's dart panel v2, hung like the Client U wall console): the wall panel and a kitchen upper (Dave 2026-12-10).
import type { Outline } from "../outlines.ts";
import { checkOutline } from "../outlines.ts";
import { v } from "../constants.ts";

/** Keyhole plates on studs at 16 o.c. (the doc); two, centred (dart panel v2). */
export const studOc = (): number => v("STUD_OC");
export const PLATES = 2;
/** The plates and pads: 2 x 2 (dart panel v2), as tall as the tube. */
export const PLATE = 2;
/** The keyhole (dart panel v2): a 3/4 head hole centred 3/4 up the plate, a 3/8 slot up to a round end 1-1/2 up. */
const HEAD_D = 0.75, HEAD_Y = 0.75, SLOT_W = 0.375, SLOT_TOP = 1.5;

/** The keyhole plate's outline: a 2 x 2 square with one keyhole (counter-clockwise outside, the hole clockwise). */
function keyholePlate(): Outline {
  const c = PLATE / 2, r = HEAD_D / 2, s = SLOT_W / 2;
  const yj = HEAD_Y + Math.sqrt(r * r - s * s); // where the slot's sides meet the head hole
  const o: Outline = {
    id: "keyhole plate", source: "case-goods-common.md wall-hung framed panel; sizes from client-c-dart-panel-v2.py mounting()",
    w: PLATE, h: PLATE, fileSize: "2 x 2",
    outer: [
      { kind: "line", a: [0, 0], b: [PLATE, 0] }, { kind: "line", a: [PLATE, 0], b: [PLATE, PLATE] },
      { kind: "line", a: [PLATE, PLATE], b: [0, PLATE] }, { kind: "line", a: [0, PLATE], b: [0, 0] },
    ],
    holes: [[
      { kind: "line", a: [c - s, yj], b: [c - s, SLOT_TOP] },
      { kind: "arc", a: [c - s, SLOT_TOP], b: [c + s, SLOT_TOP], c: [c, SLOT_TOP], ccw: false },
      { kind: "line", a: [c + s, SLOT_TOP], b: [c + s, yj] },
      { kind: "arc", a: [c + s, yj], b: [c - s, yj], c: [c, HEAD_Y], ccw: false },
    ]],
  };
  checkOutline(o);
  return o;
}
export const KEYHOLE_PLATE = keyholePlate();
