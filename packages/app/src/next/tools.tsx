// The one list of tools (step S3). The top bar, the keys, the small toolbar, Find and Help all read it. To add or move a tool:
//  1. Add one line to TOOLS, or find the line it already has. `id` is its name in code, `name` what a person reads.
//  2. `icon` is a name from icons.tsx. `line` is one plain sentence: what it does.
//  3. `key` is the key to press: "R", "F6", "Ctrl+N"; two keys have a space between them. No two tools share one (a test checks).
//  4. Works here? Give it `run`. It gets the app's state `c` (state.tsx) and this screen `s` (screen.ts). Add `on` if it stays pressed.
//     What it does to the design is in draw.tsx, its box beside the part in tool.tsx or sketch.tsx.
//  5. Works in the old screen only? Give it `old`: the side tab and the button there. The bar then says "old screen" by itself.
//  6. Neither? Leave both out. The bar says "later" by itself, and pressing it says so in words.
//  7. To put it on the bar, add its id to a group in BAR. `short` is a shorter word for the bar only.
//     To put it on the small toolbar beside what is picked, add its id to a line of PICKS.
//  8. A tool that cannot be used just now gives its reason in `held`; the reason is then said, and nothing else happens.
//  9. Moving a tool here (step S4) is: write `run`, take `old` out, and add a test in packages/app/test/next.*.test.ts.
// 10. Nothing else is edited: no key handler, no menu and no list anywhere else.
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import type { Ctx } from "../state.tsx";
import { drawWith, edit, finish, fixSizes, nameOf, remove, removeShape, startExtrude, startHole } from "./draw.tsx";
import type { IconName } from "./icons.tsx";
import type { Row } from "./keep.ts";
import type { Screen } from "./screen.ts";
import type { Shape } from "./shapes.ts";
import type { OldPlace } from "./switch.ts";

export interface Tool {
  id: string; name: string; short?: string; key?: string; icon: IconName; group: string; line: string;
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
const inSketch = (_: Ctx, s: Screen) => (s.doing?.kind === "sketch" ? undefined : "This works in a sketch. Start one with New sketch, or open one from the timeline.");
/** The step that made what is picked: the picked one, or the one the picked part comes from. */
export const pickedStep = (c: Ctx, s: Screen): DrawnStep | undefined => { const name = s.step ?? (c.selected ? nameOf(c, c.selected) : undefined); return (c.drawn as DrawnStep[]).find((d) => d.name === name); };
const onStep = (c: Ctx, s: Screen) => (pickedStep(c, s) ? c.saving ? "Wait a moment: the version is being saved." : undefined : c.selected ? "This part comes from the design's template. Its sizes are under Named sizes." : "Pick a part or a step of the timeline first.");
/** What a tool needs before it can start, asked of the design's own steps. */
const steps = (c: Ctx) => (c.drawn as DrawnStep[]).filter((d) => !d.off);
const flat = (c: Ctx) => (steps(c).some((d) => d.kind === "sketch") ? undefined : "This needs a closed sketch first. Start one with New sketch.");
const solid = (c: Ctx) => (steps(c).some((d) => (d.kind === "extrude" || d.kind === "revolve") && (d.op ?? "new") === "new") ? undefined : "This needs a solid first. Pull a sketch up with Extrude to make one.");
const two = (c: Ctx) => (c.modelled.combineChoices.length > 1 ? undefined : "This needs two solids. This design has fewer.");
const folded = (c: Ctx) => (steps(c).some((d) => d.kind === "flange") ? undefined : "No part of this design is folded, so there is nothing to unfold.");

function historyTool(way: "undo" | "redo") {
  return {
    held: (c: Ctx, s: Screen) => s.doing || s.live.aside ? "Finish or cancel the open tool first." : c.historyHeld(way),
    run: (c: Ctx, s: Screen) => { s.asked.current++; s.good.current = null; s.pick({}); s.say(c.travel(way)); },
  };
}

export const TOOLS: Tool[] = [
  { id: "plane", name: "New sketch", short: "Sketch", icon: "plane", group: "Sketch", line: "Starts a drawing on a plane or a flat face.", run: (c, s) => drawWith(c, s, null), on: (_, s) => s.doing?.kind === "plane" && !s.doing.shape },
  { id: "line", name: "Line", key: "L", icon: "line", group: "Sketch", line: "Draws straight lines, one after the other.", ...draws("line") },
  { id: "rect", name: "Rectangle", key: "R", icon: "rect", group: "Sketch", line: "Draws a rectangle from one corner to the other.", ...draws("rect") },
  { id: "circle", name: "Circle", key: "C", icon: "circle", group: "Sketch", line: "Draws a circle from its middle.", ...draws("circle") },
  { id: "arc", name: "Arc", icon: "arc", group: "Sketch", line: "Draws part of a circle through three points.", ...sketcher("Arc") },
  { id: "slot", name: "Slot", icon: "slot", group: "Sketch", line: "Draws a long hole with round ends.", ...sketcher("Slot") },
  { id: "polygon", name: "Polygon", icon: "polygon", group: "Sketch", line: "Draws a shape with even sides." },
  { id: "size", name: "Size", key: "D", icon: "size", group: "Sketch", line: "Changes a size by pointing at the thing.", run: (c, s) => (s.doing?.kind === "sketch" ? s.setDoing({ ...s.doing, shape: null, fresh: false }) : pickedStep(c, s) ? edit(c, s, pickedStep(c, s)!.name) : s.say("Pick a part, a face or a step first. Its main size is on the small toolbar.")), on: (_, s) => s.doing?.kind === "sketch" && !s.doing.shape && !s.doing.fresh },
  { id: "locks", name: "Locks", icon: "locks", group: "Sketch", line: "Holds lines level, plumb, equal or centred.", ...sketcher("Add lock") },
  { id: "lock", name: "Fix sizes", icon: "lock", group: "Sketch", line: "Turns every loose size into a fixed one, as it stands.", run: (c, s) => void fixSizes(c, s), held: inSketch },
  { id: "trim", name: "Trim", key: "T", icon: "trim", group: "Sketch", line: "Takes away or stretches drawn lines." },
  { id: "offset", name: "Offset", key: "O", icon: "offset", group: "Sketch", line: "Copies lines a set distance to one side." },
  { id: "guide", name: "Guide line", key: "X", icon: "guide", group: "Sketch", line: "Turns a line into one to draw against. It is never cut." },
  { id: "project", name: "Bring in", key: "P", icon: "project", group: "Sketch", line: "Brings model edges or a file into the sketch." },
  { id: "finish", name: "Finish sketch", icon: "finish", group: "Sketch", line: "Leaves the sketch and goes back to the model.", run: (c, s) => void finish(c, s), held: inSketch },

  { id: "extrude", name: "Extrude", key: "E", icon: "extrude", group: "Solid", line: "Pulls a closed shape into a solid, or pushes it in to cut.", run: startExtrude, on: (c) => c.preview?.kind === "extrude" },
  { id: "revolve", name: "Revolve", icon: "revolve", group: "Solid", line: "Spins a shape around a line to make a round part.", ...button("[data-revolve]"), held: flat },
  { id: "loft", name: "Sweep, loft", short: "Sweep", icon: "loft", group: "Solid", line: "Runs a shape along a path, or blends one shape into another." },
  { id: "hole", name: "Hole", key: "H", icon: "hole", group: "Solid", line: "Drills a round hole in a flat face.", run: startHole, on: (c, s) => s.doing?.kind === "spot" || c.preview?.kind === "hole" },
  { id: "member", name: "Tube and angle", short: "Tube", icon: "member", group: "Solid", line: "Places tube or angle between two points.", ...button("[data-draw-member]") },
  { id: "pull", name: "Push pull", key: "Q", icon: "pull", group: "Solid", line: "Changes the size of what you pick, the way it was made." },
  { id: "fillet", name: "Fillet", key: "F", icon: "fillet", group: "Solid", line: "Rounds an edge.", ...button("[data-fillet]"), held: solid },
  { id: "chamfer", name: "Chamfer", icon: "chamfer", group: "Solid", line: "Cuts an edge off at an angle.", ...button("[data-chamfer]"), held: solid },
  { id: "shell", name: "Shell", icon: "shell", group: "Solid", line: "Hollows a solid and leaves a wall.", ...button("[data-shell]"), held: solid },
  { id: "combine", name: "Combine", icon: "combine", group: "Solid", line: "Joins two parts, or cuts one with the other.", ...button("[data-combine]"), held: two },
  { id: "pattern", name: "Pattern", icon: "pattern", group: "Solid", line: "Repeats a step in a row, a grid or a circle." },
  { id: "mirror", name: "Mirror", icon: "mirror", group: "Solid", line: "Makes the same step on the other side of a plane." },
  { id: "move", name: "Move", key: "M", icon: "move", group: "Solid", line: "Moves or turns a part." },

  { id: "plate", name: "Draw a plate", short: "Plate", icon: "plate", group: "Sheet metal", line: "Draws a flat plate with its holes, out to the laser.", ...button("[data-draw-plate]") },
  { id: "flange", name: "Flange", icon: "bend", group: "Sheet metal", line: "Folds an edge of the sheet up or down." },
  { id: "relief", name: "Relief", icon: "chamfer", group: "Sheet metal", line: "Opens the corner so a bend does not tear." },
  { id: "unfold", name: "Flat pattern", icon: "flat", group: "Sheet metal", line: "Shows the folded part flat, for the laser.", ...button(".flat-tools button"), held: folded },

  { id: "patch", name: "Patch", icon: "surface", group: "Surface", line: "Fills an open edge with a skin." },
  { id: "thicken", name: "Thicken", icon: "extrude", group: "Surface", line: "Gives a skin a thickness." },
  { id: "stitch", name: "Stitch", icon: "combine", group: "Surface", line: "Joins skins into one body." },
  { id: "meshin", name: "Bring in a mesh", icon: "mesh", group: "Mesh", line: "Opens an STL or OBJ to measure or draw against." },
  { id: "reduce", name: "Reduce", icon: "mesh", group: "Mesh", line: "Uses fewer triangles for the same shape." },
  { id: "solidify", name: "Make solid", icon: "whole", group: "Mesh", line: "Turns a mesh into a part you can edit." },
  { id: "rib", name: "Rib", icon: "extrude", group: "Plastic", line: "Adds a thin stiff wall between two faces." },
  { id: "boss", name: "Boss", icon: "bolt", group: "Plastic", line: "Adds a post for a screw." },
  { id: "snapfit", name: "Snap fit", icon: "joint", group: "Plastic", line: "Adds a hook and the slot it clicks into." },
  { id: "insert", name: "Insert a design", icon: "library", group: "Assembly", line: "Puts another design in this one." },
  { id: "joint", name: "Joint", key: "J", icon: "joint", group: "Assembly", line: "Says how two parts meet and move." },
  { id: "fastener", name: "Bolts and nuts", icon: "bolt", group: "Assembly", line: "Places hardware and adds it to the list." },

  { id: "measure", name: "Measure", key: "I", icon: "measure", group: "Inspect", line: "Shows the distance between two points you click.", run: (c) => c.setMeasuring(!c.measuring), on: (c) => c.measuring },
  { id: "section", name: "Section", icon: "section", group: "Inspect", line: "Slices the view to look inside.", ...button('[aria-label="Section"]') },
  { id: "clash", name: "Overlaps", icon: "combine", group: "Inspect", line: "Lists parts that sit inside each other, with the other checks.", ...page("checks") },
  { id: "weigh", name: "Weight and balance", icon: "weigh", group: "Inspect", line: "Shows where a piece balances. Its weight is in the cut list." },
  { id: "overall", name: "Overall sizes", icon: "sizes", group: "Inspect", line: "Shows how wide, deep and tall the piece is.", run: (c) => c.setSizes(!c.sizes), on: (c) => c.sizes },
  { id: "explode", name: "Explode", icon: "explode", group: "Inspect", line: "Takes the piece apart and puts it back.", run: (c) => c.play(), on: (c) => c.apart > 0 },
  { id: "xray", name: "X-ray", icon: "xray", group: "Inspect", line: "Shows one part of the piece, with the rest as glass.", ...button('[aria-label="Show"]') },
  { id: "appearance", name: "Appearance", key: "A", icon: "appearance", group: "Look", line: "Shows a part in its finish." },
  { id: "quick", name: "Finished look", icon: "appearance", group: "Look", line: "Shows the piece lit as in a photo.", ...button('[aria-label="Look"] button:last-child') },

  { id: "cutlist", name: "Cut list", icon: "cutlist", group: "Shop", line: "Lists every part with its size, material and count.", ...page("cut") },
  { id: "rules", name: "Shop rules", icon: "rules", group: "Shop", line: "Measures the design against the shop's own rules.", ...page("rules") },
  { id: "checks", name: "Checks", icon: "checks", group: "Shop", line: "Shows what was checked, and what was not.", ...page("checks") },
  { id: "sizes", name: "Named sizes", icon: "sizes", group: "Shop", line: "Lists the design's settings and named sizes.", ...page("sizes") },
  { id: "parts", name: "Parts", icon: "parts", group: "Shop", line: "Lists the parts with their stock and weight.", ...page("parts") },
  { id: "shopfiles", name: "Shop files", icon: "cutlist", group: "Shop", line: "Makes the laser files, saw list and drawings.", ...button("[data-shop]"), held: saved },
  { id: "renders", name: "Renders", icon: "appearance", group: "Shop", line: "Makes finished pictures of the piece.", ...button("[data-render]"), held: saved },

  { id: "new", name: "New design", key: "Ctrl+N", icon: "plate", group: "Design", line: "Starts a new design with nothing in it.", run: (c, s) => { c.setStarting({ customer: "", job: "", item: "", refusal: "" }); s.set({ page: "files" }); }, on: (c, s) => !!c.starting && s.page === "files" },
  { id: "files", name: "Open and save", key: "Ctrl+S", icon: "library", group: "Design", line: "Opens a design, or a design file from this computer.", ...page("files") },
  { id: "library", name: "Library", icon: "library", group: "Design", line: "Lists every design this computer has.", ...page("files") },
  { id: "changed", name: "What changed", icon: "oldscreen", group: "Design", line: "Compares this version with the one before.", ...button(".step.compare"), held: (c) => (c.canCompare ? undefined : "There is no version before this one, and nothing has changed yet.") },
  { id: "undo", name: "Undo", key: "Ctrl+Z", icon: "undo", group: "Design", line: "Takes back the last change.", ...historyTool("undo") },
  { id: "redo", name: "Redo", key: "Ctrl+Y Ctrl+Shift+Z", icon: "redo", group: "Design", line: "Puts back what Undo took.", ...historyTool("redo") },
  { id: "job", name: "Whole job", icon: "whole", group: "Design", line: "Shows the model, the checks, the drawings, the laser files and the cut list side by side.", run: (c, s) => { finish(c, s); s.setJob(!s.job); }, on: (_, s) => s.job },
  { id: "typed", name: "Type a command", key: "/", icon: "find", group: "Design", line: "Does a tool and its sizes from one typed line." },
  { id: "ai", name: "Ask AI", icon: "ai", group: "Design", line: "A place kept for asking an AI." },

  { id: "edit", name: "Edit", icon: "edit", group: "Design", line: "Opens a step again, with its sizes.", run: (c, s) => edit(c, s, pickedStep(c, s)!.name), held: onStep },
  { id: "hide", name: "Hide", icon: "hide", group: "Look", line: "Hides a part in the view. It is still counted and weighed.", run: (c) => { c.setHidden(c.toggle(c.hidden, [c.selected!], true)); c.setSelected(null); }, held: (c) => (c.selected ? undefined : "Pick a part first.") },
  { id: "off", name: "Turn off", icon: "off", group: "Design", line: "Leaves a step out without deleting it, or puts it back.", run: (c, s) => c.changeStep(pickedStep(c, s) as Ctx["drawn"][number], "off"), held: onStep },
  { id: "del", name: "Delete", key: "Delete", icon: "del", group: "Design", line: "Takes out a step, or the picked shape of a sketch.", run: (c, s) => (s.doing?.kind === "sketch" ? removeShape(c, s) : remove(c, s, pickedStep(c, s)!.name)), held: (c, s) => (s.doing?.kind === "sketch" ? undefined : onStep(c, s)) },

  { id: "fit", name: "Fit the view", key: "F6", icon: "fit", group: "Look", line: "Moves the view so every part shows.", run: (c) => c.viewer.current?.fit() },
  { id: "home", name: "Corner view", key: "Home", icon: "home", group: "Look", line: "Goes back to the view from the corner.", run: (c) => c.viewer.current?.view("iso") },
  { id: "find", name: "Find a tool", short: "Find", key: "S Ctrl+K", icon: "find", group: "Look", line: "Finds any tool by name.", run: (_, s) => s.setFinding(!s.finding), on: (_, s) => s.finding },
  { id: "look", name: "Light or dark", short: "Look", icon: "look", group: "Look", line: "Light, dark, or whatever the computer is set to.", run: (_, s) => s.setPop(s.pop === "look" ? null : "look"), on: (_, s) => s.pop === "look" },
  { id: "panes", name: "Panels", icon: "panes", group: "Look", line: "Opens and closes the panels, and puts them back.", run: (_, s) => s.setPop(s.pop === "panes" ? null : "panes"), on: (_, s) => s.pop === "panes" },
  { id: "panesback", name: "Put panels back", icon: "panes", group: "Look", line: "Puts every panel back in its own place.", run: (_, s) => s.putBack() },
  { id: "fold", name: "Fold the top bar", short: "Fold", key: "Ctrl+F1", icon: "foldup", group: "Look", line: "Folds the top bar to one slim row, so the part has more room.", run: (_, s) => s.set({ folded: !s.kept.folded }), on: (_, s) => s.kept.folded },
  { id: "help", name: "Help", key: "F1", icon: "help", group: "Look", line: "Lists the keys and what the mouse does.", run: (_, s) => s.set({ help: !s.kept.help }), on: (_, s) => s.kept.help },
  { id: "oldscreen", name: "Old screen", icon: "oldscreen", group: "Look", line: "Goes back to the old screen with the design as it is.", run: (_, s) => s.go("old") },
];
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
  { name: "Drawings", tool: "shopfiles" }, { name: "Make", tool: "shopfiles" }, { name: "Simulate", line: "Shows how a piece bends under a load." },
  { name: "Render", tool: "renders" }, { name: "Animate", line: "Shows how a piece goes together." }, { name: "Manage", line: "Names, materials and versions across designs." },
];

/** What a button has to say about itself: nothing when it works here. */
export const mark = (t: Tool): "" | "old screen" | "later" => (t.run ? "" : t.old ? "old screen" : "later");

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
  else s.say(`${t.name} comes later. ${t.line}`);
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
