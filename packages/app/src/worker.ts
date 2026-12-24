// Speed (UI step 5, 12 Dec 2026): the piece is built here, off the page, so a slow build (the conference table, about
// 2 s the first time) never freezes the app. The page sends each design with a number; the answer carries the number
// back, and the page keeps only the newest. The interference check keeps its pairs between builds in this worker, so a
// change of one setting works out only what it changed.
// QA UX-01 (12 Dec 2026): the parts being drawn are made here too, each alone, as the view's ghosts: never in the piece,
// so never on its parts count, cut list or checks.
import { checkDrawn, drawnParts, rollBack, type Design } from "@gerarden-cad/core";
import { look, mesh } from "@gerarden-cad/geom";
import { buildModel } from "./model.ts";
import { takeRules, type SentRules } from "./rules.ts";
import type { Shown } from "./viewer.ts";

// Step AI3: it starts with no rules. The page sends the shop's set once, then each question with that set's key. A question
// under any other key is refused, never built by the built-in rules, and each answer carries its key back.
type Ask = { rules: SentRules } | ({ key: string } & ({ seq: number; design: unknown; marker?: number } | { ghost: number; drawn: unknown[] }));
let has: string | undefined;

self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data;
  if ("rules" in m) {
    has = undefined;
    try { has = takeRules(m.rules).key; } catch (err) { console.error(err); } // the next question is refused in words
    return;
  }
  const { key } = m, right = has !== undefined && key === has;
  if ("ghost" in m) { postMessage({ ghost: m.ghost, key, shown: right ? ghosts(m.drawn) : [] }); return; }
  const { seq, design, marker } = m;
  try {
    if (!right) throw new Error("The part of the app that builds the piece does not have the shop's rules, so nothing was built. Reload the page; if it keeps happening, tell Dave.");
    postMessage({ seq, key, ok: true, model: buildModel(marker === undefined ? design : rollBack(design as Design, marker)) });
  } catch (err) {
    postMessage({ seq, key, ok: false, err: err instanceof Error ? err.message : String(err) });
  }
};

/** Each part being drawn as it would be made; one that cannot be made yet (its editor says why) shows nothing. */
function ghosts(list: unknown[]): Shown[] {
  return list.flatMap((d, i) => {
    try {
      return drawnParts(checkDrawn([d]), 0).map((p) => ({ mesh: mesh({ ...p, id: `ghost${i + 1}` }), look: look(p), assembly: p.assembly }));
    } catch { return []; }
  });
}
