// The one list of tools (step S3). The top bar, the keys, the small toolbar, Find and Help all read it. To add or move a tool:
//  1. Add its name, key and help to core/src/words/tools.ts. Use the same entry for its command if it has one.
//  2. Add one action with the same id, an icon from icons.tsx and a group. Use tools-read.tsx for Inspect, Look, Shop
//     and Design, tools-make.tsx for the rest. Keep the order you want in Find and Help.
//  3. Keys are separated by spaces. No two tools share one (a test checks).
//  4. Works here? Give it `run`. It gets the app's state `c` (state.tsx) and this screen `s` (screen.ts). Add `on` if it stays pressed.
//     What it does to the design is in draw.tsx, its box beside the part in tool.tsx or sketch.tsx.
//  5. Works in the old screen only? Give it `old`: the side tab and the button there. The bar then says "old screen" by itself.
//  6. Neither? Leave both out. The bar says "later" by itself, and pressing it says so in words.
//  7. Add its id to the row in BAR where it belongs. The short name in core is for the bar only.
//     For the small toolbar, use PICKS in tools-make.tsx for a face or sketch, tools-read.tsx for a part or step.
//  8. A tool that cannot be used just now gives its reason in `held`; the reason is then said, and nothing else happens.
//  9. Moving a tool here (step S4) is: write `run`, take `old` out, and add a test in packages/app/test/next.*.test.ts.
// 10. Nothing else is edited: no key handler, no menu and no list anywhere else.
import { toolWords, statusWords, type Words } from "@gerarden-cad/core/words/tools";
import type { Ctx } from "../state.tsx";
import type { Row } from "./keep.ts";
import type { Screen } from "./screen.ts";
import * as make from "./tools-make.tsx";
import * as read from "./tools-read.tsx";
import type { Action } from "./tools-shared.tsx";
export { pickedStep } from "./tools-shared.tsx";
export { SPACES } from "./tools-read.tsx";

export interface Tool extends Action, Words {}
export const TOOLS: Tool[] = [...make.actions, ...read.actions].map(a => ({ ...toolWords[a.id], ...a }));
export const tool = (id: string): Tool => TOOLS.find((t) => t.id === id)!;

/** The tools of each kind on the bar, in groups with a line between them. */
export const BAR: Record<Row, string[][]> = { ...make.BAR, ...read.BAR };
/** The tools of the small toolbar, by what is picked. */
export const PICKS: Record<"face" | "part" | "step" | "sketch", string[]> = {
  face: make.PICKS.face, ...read.PICKS, sketch: make.PICKS.sketch,
};

/** What a button has to say about itself: nothing when it works here. */
export const mark = (t: Tool) => (t.run ? "" : t.old ? statusWords.old : statusWords.later);

/** Use a tool from anywhere: here, in the old screen, or by saying when it comes. */
export function pressTool(t: Tool, c: Ctx, s: Screen): void {
  s.setPop(null); s.setFinding(false);
  s.setMenu(null);
  const held = t.held?.(c, s);
  if (held) return s.say(held);
  // A tool that works on the model leaves the whole job for the model.
  if (s.job && t.group !== "Look" && t.id !== "job") {
    s.setJob(false);
    // The marker goes back first, and the tool then works on the piece as it stood (frame.tsx).
    if (s.live.back) { s.live.then = t; return; }
  }
  if (t.run) t.run(c, s);
  else if (t.old) s.go("old", t.old);
  else s.say(statusWords.coming(t));
}

/** The key pressed, as the list writes it. */
export function keyOf(e: KeyboardEvent): string {
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.shiftKey && (e.key.length > 1 || ((e.ctrlKey || e.metaKey) && k === "Z")) ? "Shift+" : ""}${k}`;
}

/** The best names first: one that starts with what was typed, then a word that does, then the rest. */
export function found(text: string): Tool[] {
  const q = text.trim().toLowerCase();
  const rank = (t: Tool) => { const n = ` ${t.name.toLowerCase()}`; return n.startsWith(` ${q}`) ? 0 : n.includes(` ${q}`) ? 1 : 2; };
  return TOOLS.filter((t) => t.id !== "find" && `${t.name} ${t.short ?? ""} ${t.group} ${t.line}`.toLowerCase().includes(q)).sort((a, b) => (q ? rank(a) - rank(b) : 0));
}
