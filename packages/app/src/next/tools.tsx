// The one list of tools (step S3). The top bar, the keys, the small toolbar, Find and Help all read it. To add or move a tool:
//  1. Add its name, key and help to core/src/words/tools.ts. Use the same entry for its command if it has one.
//  2. Add one action below with the same id. Pick an icon from icons.tsx and a group.
//  3. Keys are separated by spaces. No two tools share one (a test checks).
//  4. Works here? Give it `run`. It gets the app's state `c` (state.tsx) and this screen `s` (screen.ts). Add `on` if it stays pressed.
//     What it does to the design is in draw.tsx, its box beside the part in tool.tsx or sketch.tsx.
//  5. Works in the old screen only? Give it `old`: the side tab and the button there. The bar then says "old screen" by itself.
//  6. Neither? Leave both out. The bar says "later" by itself, and pressing it says so in words.
//  7. To put it on the bar, add its id to a group in BAR. The short name in core is for the bar only.
//     To put it on the small toolbar beside what is picked, add its id to a line of PICKS.
//  8. A tool that cannot be used just now gives its reason in `held`; the reason is then said, and nothing else happens.
//  9. Moving a tool here (step S4) is: write `run`, take `old` out, and add a test in packages/app/test/next.*.test.ts.
// 10. Nothing else is edited: no key handler, no menu and no list anywhere else.
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { toolWords, needs, spaces, statusWords, type Words } from "@gerarden-cad/core/words/tools";
import type { Ctx } from "../state.tsx";
import { drawWith, edit, finish, fixSizes, nameOf, remove, removeShape, startExtrude, startHole } from "./draw.tsx";
import type { IconName } from "./icons.tsx";
import type { Row } from "./keep.ts";
import type { Screen } from "./screen.ts";
import type { Shape } from "./shapes.ts";
import type { OldPlace } from "./switch.ts";

interface Action {
  id: keyof typeof toolWords; icon: IconName; group: string;
  run?: (c: Ctx, s: Screen) => void; on?: (c: Ctx, s: Screen) => boolean;
  old?: OldPlace; held?: (c: Ctx, s: Screen) => string | undefined;
}

/** A page of the window on the right: open it, or close it when it is the one open. */
const page = (id: NonNullable<Screen["page"]>) => ({ run: (_: Ctx, s: Screen) => s.toggle(id), on: (_: Ctx, s: Screen) => s.page === id });
const sketcher = (word?: string): { old: OldPlace } => ({ old: { tab: "sketch", word } });
const button = (press: string): { old: OldPlace } => ({ old: { press } });
const saved = (c: Ctx) => (c.shopFrom ? undefined : `${c.shopWhy}.`);
/** A tool that draws one kind of shape, in the sketch that is open or in a new one. */
const draws = (shape: Shape) => ({ run: (c: Ctx, s: Screen) => drawWith(c, s, shape), on: (_: Ctx, s: Screen) => (s.doing?.kind === "sketch" || s.doing?.kind === "plane") && s.doing.shape === shape });
const inSketch = (_: Ctx, s: Screen) => (s.doing?.kind === "sketch" ? undefined : needs.sketch);
/** The step that made what is picked: the picked one, or the one the picked part comes from. */
export const pickedStep = (c: Ctx, s: Screen): DrawnStep | undefined => { const name = s.step ?? (c.selected ? nameOf(c, c.selected) : undefined); return (c.drawn as DrawnStep[]).find((d) => d.name === name); };
const onStep = (c: Ctx, s: Screen) => (pickedStep(c, s) ? c.saving ? needs.saving : undefined : c.selected ? needs.template : needs.step);
/** What a tool needs before it can start, asked of the design's own steps. */
const steps = (c: Ctx) => (c.drawn as DrawnStep[]).filter((d) => !d.off);
const flat = (c: Ctx) => (steps(c).some((d) => d.kind === "sketch") ? undefined : needs.closed);
const solid = (c: Ctx) => (steps(c).some((d) => (d.kind === "extrude" || d.kind === "revolve") && (d.op ?? "new") === "new") ? undefined : needs.solid);
const two = (c: Ctx) => (c.modelled.combineChoices.length > 1 ? undefined : needs.two);
const folded = (c: Ctx) => (steps(c).some((d) => d.kind === "flange") ? undefined : needs.fold);

function historyTool(way: "undo" | "redo") {
  return {
    held: (c: Ctx, s: Screen) => s.doing || s.live.aside ? needs.finish : c.historyHeld(way),
    run: (c: Ctx, s: Screen) => { s.asked.current++; s.good.current = null; s.pick({}); s.say(c.travel(way)); },
  };
}

const actions: Action[] = [
  { id: "plane", icon: "plane", group: "Sketch", run: (c, s) => drawWith(c, s, null), on: (_, s) => s.doing?.kind === "plane" && !s.doing.shape },
  { id: "line", icon: "line", group: "Sketch", ...draws("line") },
  { id: "rect", icon: "rect", group: "Sketch", ...draws("rect") },
  { id: "circle", icon: "circle", group: "Sketch", ...draws("circle") },
  { id: "arc", icon: "arc", group: "Sketch", ...sketcher(toolWords.arc.name) },
  { id: "slot", icon: "slot", group: "Sketch", ...sketcher(toolWords.slot.name) },
  { id: "polygon", icon: "polygon", group: "Sketch" },
  { id: "size", icon: "size", group: "Sketch", run: (c, s) => (s.doing?.kind === "sketch" ? s.setDoing({ ...s.doing, shape: null, fresh: false }) : pickedStep(c, s) ? edit(c, s, pickedStep(c, s)!.name) : s.say(needs.size)), on: (_, s) => s.doing?.kind === "sketch" && !s.doing.shape && !s.doing.fresh },
  { id: "locks", icon: "locks", group: "Sketch", ...sketcher("Add lock") },
  { id: "lock", icon: "lock", group: "Sketch", run: (c, s) => void fixSizes(c, s), held: inSketch },
  { id: "trim", icon: "trim", group: "Sketch" },
  { id: "offset", icon: "offset", group: "Sketch" },
  { id: "guide", icon: "guide", group: "Sketch" },
  { id: "project", icon: "project", group: "Sketch" },
  { id: "finish", icon: "finish", group: "Sketch", run: (c, s) => void finish(c, s), held: inSketch },

  { id: "extrude", icon: "extrude", group: "Solid", run: startExtrude, on: (c) => c.preview?.kind === "extrude" },
  { id: "revolve", icon: "revolve", group: "Solid", ...button("[data-revolve]"), held: flat },
  { id: "loft", icon: "loft", group: "Solid" },
  { id: "hole", icon: "hole", group: "Solid", run: startHole, on: (c, s) => s.doing?.kind === "spot" || c.preview?.kind === "hole" },
  { id: "frame", icon: "member", group: "Solid", old: { tab: "members", press: "[data-draw-frame]" }, held: (c) => c.memberEd ? needs.finish : undefined },
  { id: "member", icon: "member", group: "Solid", ...button("[data-draw-member]") },
  { id: "pull", icon: "pull", group: "Solid" },
  { id: "fillet", icon: "fillet", group: "Solid", ...button("[data-fillet]"), held: solid },
  { id: "chamfer", icon: "chamfer", group: "Solid", ...button("[data-chamfer]"), held: solid },
  { id: "shell", icon: "shell", group: "Solid", ...button("[data-shell]"), held: solid },
  { id: "combine", icon: "combine", group: "Solid", ...button("[data-combine]"), held: two },
  { id: "pattern", icon: "pattern", group: "Solid" },
  { id: "mirror", icon: "mirror", group: "Solid" },
  { id: "move", icon: "move", group: "Solid" },

  { id: "plate", icon: "plate", group: "Sheet metal", ...button("[data-draw-plate]") },
  { id: "flange", icon: "bend", group: "Sheet metal" },
  { id: "relief", icon: "chamfer", group: "Sheet metal" },
  { id: "unfold", icon: "flat", group: "Sheet metal", ...button(".flat-tools button"), held: folded },

  { id: "patch", icon: "surface", group: "Surface" },
  { id: "thicken", icon: "extrude", group: "Surface" },
  { id: "stitch", icon: "combine", group: "Surface" },
  { id: "meshin", icon: "mesh", group: "Mesh" },
  { id: "reduce", icon: "mesh", group: "Mesh" },
  { id: "solidify", icon: "whole", group: "Mesh" },
  { id: "rib", icon: "extrude", group: "Plastic" },
  { id: "boss", icon: "bolt", group: "Plastic" },
  { id: "snapfit", icon: "joint", group: "Plastic" },
  { id: "insert", icon: "library", group: "Assembly" },
  { id: "joint", icon: "joint", group: "Assembly" },
  { id: "fastener", icon: "bolt", group: "Assembly" },

  { id: "measure", icon: "measure", group: "Inspect", run: (c) => c.setMeasuring(!c.measuring), on: (c) => c.measuring },
  { id: "section", icon: "section", group: "Inspect", ...button('[aria-label="Section"]') },
  { id: "clash", icon: "combine", group: "Inspect", ...page("checks") },
  { id: "weigh", icon: "weigh", group: "Inspect" },
  { id: "overall", icon: "sizes", group: "Inspect", run: (c) => c.setSizes(!c.sizes), on: (c) => c.sizes },
  { id: "explode", icon: "explode", group: "Inspect", run: (c) => c.play(), on: (c) => c.apart > 0 },
  { id: "xray", icon: "xray", group: "Inspect", ...button('[aria-label="Show"]') },
  { id: "appearance", icon: "appearance", group: "Look" },
  { id: "quick", icon: "appearance", group: "Look", ...button('[aria-label="Look"] button:last-child') },

  { id: "cutlist", icon: "cutlist", group: "Shop", ...page("cut") },
  { id: "rules", icon: "rules", group: "Shop", ...page("rules") },
  { id: "checks", icon: "checks", group: "Shop", ...page("checks") },
  { id: "sizes", icon: "sizes", group: "Shop", ...page("sizes") },
  { id: "parts", icon: "parts", group: "Shop", ...page("parts") },
  { id: "shopfiles", icon: "cutlist", group: "Shop", ...button("[data-shop]"), held: saved },
  { id: "renders", icon: "appearance", group: "Shop", ...button("[data-render]"), held: saved },

  { id: "new", icon: "plate", group: "Design", run: (c, s) => { c.setStarting({ customer: "", job: "", item: "", refusal: "" }); s.set({ page: "files" }); }, on: (c, s) => !!c.starting && s.page === "files" },
  { id: "files", icon: "library", group: "Design", ...page("files") },
  { id: "library", icon: "library", group: "Design", ...page("files") },
  { id: "changed", icon: "oldscreen", group: "Design", ...button(".step.compare"), held: (c) => (c.canCompare ? undefined : needs.previous) },
  { id: "undo", icon: "undo", group: "Design", ...historyTool("undo") },
  { id: "redo", icon: "redo", group: "Design", ...historyTool("redo") },
  { id: "job", icon: "whole", group: "Design", run: (c, s) => { finish(c, s); s.setJob(!s.job); }, on: (_, s) => s.job },
  { id: "typed", icon: "find", group: "Design" },
  { id: "ai", icon: "ai", group: "Design" },

  { id: "edit", icon: "edit", group: "Design", run: (c, s) => edit(c, s, pickedStep(c, s)!.name), held: onStep },
  { id: "hide", icon: "hide", group: "Look", run: (c) => { c.setHidden(c.toggle(c.hidden, [c.selected!], true)); c.setSelected(null); }, held: (c) => (c.selected ? undefined : needs.part) },
  { id: "off", icon: "off", group: "Design", run: (c, s) => c.changeStep(pickedStep(c, s) as Ctx["drawn"][number], "off"), held: onStep },
  { id: "del", icon: "del", group: "Design", run: (c, s) => (s.doing?.kind === "sketch" ? removeShape(c, s) : remove(c, s, pickedStep(c, s)!.name)), held: (c, s) => (s.doing?.kind === "sketch" ? undefined : onStep(c, s)) },

  { id: "fit", icon: "fit", group: "Look", run: (c) => c.viewer.current?.fit() },
  { id: "home", icon: "home", group: "Look", run: (c) => c.viewer.current?.view("iso") },
  { id: "find", icon: "find", group: "Look", run: (_, s) => s.setFinding(!s.finding), on: (_, s) => s.finding },
  { id: "look", icon: "look", group: "Look", run: (_, s) => s.setPop(s.pop === "look" ? null : "look"), on: (_, s) => s.pop === "look" },
  { id: "panes", icon: "panes", group: "Look", run: (_, s) => s.setPop(s.pop === "panes" ? null : "panes"), on: (_, s) => s.pop === "panes" },
  { id: "panesback", icon: "panes", group: "Look", run: (_, s) => s.putBack() },
  { id: "fold", icon: "foldup", group: "Look", run: (_, s) => s.set({ folded: !s.kept.folded }), on: (_, s) => s.kept.folded },
  { id: "help", icon: "help", group: "Look", run: (_, s) => s.set({ help: !s.kept.help }), on: (_, s) => s.kept.help },
  { id: "oldscreen", icon: "oldscreen", group: "Look", run: (_, s) => s.go("old") },
];
export interface Tool extends Action, Words {}
export const TOOLS: Tool[] = actions.map(a => ({ ...toolWords[a.id], ...a }));
export const tool = (id: string): Tool => TOOLS.find((t) => t.id === id)!;

/** The tools of each kind on the bar, in groups with a line between them. */
export const BAR: Record<Row, string[][]> = {
  Sketch: [["plane"], ["line", "rect", "circle", "arc", "slot", "polygon"], ["size", "locks", "lock"], ["trim", "offset", "guide", "project"]],
  Solid: [["plane", "extrude", "revolve", "loft", "hole", "member"], ["fillet", "chamfer", "shell", "combine"], ["pattern", "mirror"], ["measure", "section"], ["cutlist", "rules"]],
  "Sheet metal": [["plane", "plate"], ["flange", "relief", "unfold"], ["extrude", "hole"], ["cutlist", "rules"]],
  Surface: [["plane"], ["patch", "thicken", "stitch"]],
  Mesh: [["meshin", "reduce", "solidify"]],
  Plastic: [["plane", "extrude"], ["rib", "boss", "snapfit"]],
  Assembly: [["insert", "joint", "fastener"], ["move", "parts"]],
  Inspect: [["measure", "section", "clash", "weigh"], ["overall", "explode", "xray"], ["checks", "rules", "sizes"], ["appearance"]],
};
/** The tools of the small toolbar, by what is picked. */
export const PICKS: Record<"face" | "part" | "step" | "sketch", string[]> = {
  face: ["plane", "hole", "extrude", "pull", "shell"], part: ["edit", "pattern", "combine", "hide"], step: ["edit", "pattern", "off", "del"], sketch: ["edit", "extrude", "off", "del"],
};
/** The workspaces beside the design's name: the ones Ivaldi has open their tool in the old screen. */
export const SPACES: { name: string; tool?: string; line?: string }[] = [
  { ...spaces.drawings, tool: "shopfiles" }, { ...spaces.make, tool: "shopfiles" }, spaces.simulate,
  { ...spaces.render, tool: "renders" }, spaces.animate, spaces.manage,
];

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
