// Client B's base v8 r2 r3 (goldens/kitchens): his Fusion names as the house names the same part, on the test side only
// (the golden file itself is never changed). His handles are bodies named Body1, Body2 and Body3; which handle and which piece
// each is comes from its box. Shop numbers are literals (HANDOFF 8.3).
import type { Box } from "../src/index.ts";

const RENAME: [RegExp, string][] = [
  [/ - Base Side ([LR]) /, " - Side $1 "], [/ - Base Door 3 /, " - Door C "], [/ - Base Door 4 /, " - Door R "],
  [/^2x1 Stile L \(fridge, to floor\) /, "2x1 Stile L "], [/^2x1 Fridge Stile \(to floor\) /, "2x1 Stile 2 "],
  [/^2x1 Divider Stile L /, "2x1 Stile 3 "], [/^2x1 Divider Stile R /, "2x1 Stile 4 "],
  [/^2x1 Back Fridge Stile \(to floor\) /, "2x1 Back Stile 2 "], [/^2x1 Back Stile L 29\.5$/, "2x1 Back Stile 3 29.5"], [/^2x1 Back Stile R 29\.5$/, "2x1 Back Stile 4 29.5"],
  [/^16ga Divider Fridge 17\.9375x32 /, "16ga Divider Fridge 17.9375x33 "], [/^16ga Divider L 17\.9375x28\.5$/, "16ga Divider C 17.9375x28.5"],
  [/^16ga Cabinet Floor L .*$/, "16ga Floor 2 28.9402x17.875"], [/^16ga Cabinet Floor R .*$/, "16ga Floor 4 50.4701x17.875"],
  [/^16ga Shelf Door Bay L .*$/, "16ga Shelf 2 28.9402x17.875"], [/^16ga Shelf Door Bay R .*$/, "16ga Shelf 4 50.4701x17.875"],
  [/^1x1 Door Center R 29\.5$/, "1x1 Door Center 29.5"],
  [/^11ga Top Gusset 3\.72x1 (Front|Back)( \(\d+\))?$/, "11ga Top Gusset 3.72x1 $1"],
];

/** The house name for one of his bodies, from its name and box. */
export function clientBBaseName(name: string, b: Box): string {
  const n = RENAME.reduce((s, [re, to]) => s.replace(re, to), name);
  // Shelf ledgers: his "Door Bay L|R" pair, left and right by where they sit in the bay.
  const led = /^1x1x1\/8 Angle Shelf Ledger Door Bay ([LR]) 16$/.exec(n);
  if (led) { const bay = led[1] === "L" ? { k: 2, mid: 39.25 } : { k: 4, mid: 115.5 }; return `1x1x1/8 Angle Shelf Ledger ${bay.k} ${b[0] < bay.mid ? "Left" : "Right"} 16`; }
  // Handles: Body3 the bar, Body1 and Body2 its posts (a drawer's left and right, a door's bottom and top).
  const body = /^Body([123])$/.exec(n);
  if (body) {
    const drawer = b[0] > 60 && b[1] < 80;
    const zc = (b[4] + b[5]) / 2;
    const who = drawer ? `Drawer ${zc < 15 ? "Bottom" : zc < 26 ? "Mid" : "Top"}` : b[0] > 113.9 && b[0] < 114.6 ? "Door C" : b[0] > 115.4 && b[0] < 116.1 ? "Door R" : `Door ${b[0] < 39 ? "1" : "2"} (his pair under 30)`;
    const piece = body[1] === "3" ? "bar" : drawer ? `post (${body[1] === "1" ? "left" : "right"})` : `post (${body[1] === "1" ? "bottom" : "top"})`;
    return `Stainless Handle - ${who} - ${piece}`;
  }
  return n;
}
