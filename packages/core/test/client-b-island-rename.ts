// Client B's island v5 (goldens/kitchens): his Fusion names as the house names the same part, on the test side only (the
// golden file itself is never changed). Where only the size in a name differs by a decided house rule (R42 ledgers, shelves and
// dividers; R43 panels), his name takes the house's size so the pair is compared by box and the difference shows there, as the
// upper's test does. His bought bodies are Body1 to Body4: which handle or caster, and which piece, comes from the box.
// Shop numbers are literals (HANDOFF 8.3).
import type { Box } from "../src/index.ts";

const RENAME: [RegExp, string][] = [
  // The frame: his stiles numbered 1 to 4 left to right; the house's end stiles are L and R, the bay stiles 2 and 3.
  [/^2x1 Front Stile 1 /, "2x1 Stile L "], [/^2x1 Front Stile ([23]) /, "2x1 Stile $1 "], [/^2x1 Front Stile 4 /, "2x1 Stile R "],
  [/^2x1 Back Stile 1 /, "2x1 Back Stile L "], [/^2x1 Back Stile 4 /, "2x1 Back Stile R "],
  [/^(2x1 Side [LR] Top Rail 24) \(flat\)$/, "$1"],
  [/^(11ga Top Gusset 3\.72x1 (Front|Back)) x\d+$/, "$1"],
  // His end panels are the house's side panels; seen from outside his left end's Left is its back, the house's Left is its front.
  [/ - End L Left /, " - Side L Right "], [/ - End L Right /, " - Side L Left "], [/ - End ([LR]) /, " - Side $1 "],
  [/^16ga HRPO Panel - Side ([LR]) 23\.75x27\.045$/, "16ga HRPO Panel - Side $1 23.375x26.67"],
  // His back panels are numbered from behind, right to left, and Left and Right as seen from behind; the house's run left to right.
  [/ - Back 3 Left /, " - Back L Right "], [/ - Back 3 Right /, " - Back L Left "], [/ - Back 3 /, " - Back L "],
  [/ - Back 2 Left /, " - Back C Right "], [/ - Back 2 Right /, " - Back C Left "], [/ - Back 2 /, " - Back C "],
  [/ - Back 1 Left /, " - Back R Right "], [/ - Back 1 Right /, " - Back R Left "], [/ - Back 1 /, " - Back R "],
  [/^16ga HRPO Panel - Back ([LR]) 17\.75x27\.045$/, "16ga HRPO Panel - Back $1 17.375x26.67"], [/^16ga HRPO Panel - Back C 21\.75x27\.045$/, "16ga HRPO Panel - Back C 21.375x26.67"],
  // His doors' panels at the house's size (R43, Client B kitchen 8). The outer stiles of his middle pair are the house door's.
  [/^16ga HRPO Panel - Door ([LR]) 16\.25x25\.545$/, "16ga HRPO Panel - Door $1 15.875x25.17"],
  [/^(1x1 Tube|1x1x1\/8 Angle) - Door CL Left /, "$1 - Door C Left "], [/^(1x1 Tube|1x1x1\/8 Angle) - Door CR Right /, "$1 - Door C Right "],
  // The interior at the house's sizes (R42, R57): dividers named L and R, shelves 1/8 under the depth ID, ledgers its depth less 2.
  [/^16ga Divider 1 24x27\.295$/, "16ga Divider L 23.9375x26.295"], [/^16ga Divider 2 24x27\.295$/, "16ga Divider R 23.9375x26.295"],
  [/^16ga Shelf ([LR]) 20\.72x23\.75$/, "16ga Shelf $1 20.7188x23.875"], [/^16ga Shelf C 23\.69x23\.75$/, "16ga Shelf C 23.9375x23.875"],
  [/^1x1x1\/8 Angle Shelf Ledger ([LCR])1 23$/, "1x1x1/8 Angle Shelf Ledger $1 Left 22"], [/^1x1x1\/8 Angle Shelf Ledger ([LCR])2 23$/, "1x1x1/8 Angle Shelf Ledger $1 Right 22"],
];

/** The house name for one of his island's bodies, from its name and box. */
export function clientBIslandName(name: string, b: Box): string {
  const n = RENAME.reduce((s, [re, to]) => s.replace(re, to), name);
  const body = /^Body([1-4])$/.exec(n);
  if (!body) return n;
  const xc = (b[0] + b[1]) / 2, yc = (b[2] + b[3]) / 2;
  // His casters (the Casters Rev1 part, four bodies each) stand under the legs, below 4; which corner from the box's centre.
  if (b[5] < 4) return `Casters Rev1 - ${yc < 15 ? "F" : "B"}${xc < 36 ? "L" : "R"} - Body${body[1]}`;
  // His handles (Body1 to Body3 each: the bar and its bottom and top posts) on the doors' latch tubes; his middle pair's two are his.
  const who = xc < 24 ? "Door L" : xc > 48 ? "Door R" : xc < 36 ? "Door CL (his pair under 30)" : "Door CR (his pair under 30)";
  const piece = body[1] === "3" ? "bar" : `post (${body[1] === "1" ? "bottom" : "top"})`;
  return `Stainless Handle - ${who} - ${piece}`;
}
