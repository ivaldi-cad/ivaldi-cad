import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { needs, toolWords } from "@gerarden-cad/core/words/tools";
import type { Ctx } from "../state.tsx";
import { HELD } from "../editing.ts";
import { drawWith, edit, finish, fixSizes, repeatPicked, startChamfer, startCombine, startExtrude, startFillet, startFrame, startHole, startMember, startPlate, startRevolve, startShell } from "./draw.tsx";
import type { Screen } from "./screen.ts";
import type { Shape } from "./shapes.ts";
import type { OldPlace } from "./switch.ts";
import { page } from "./tools-read.tsx";
import { button, pickedStep, type Action } from "./tools-shared.tsx";

const sketcher = (word?: string): { old: OldPlace } => ({ old: { tab: "sketch", word } });
/** A tool that draws one kind of shape, in the sketch that is open or in a new one. */
const draws = (shape: Shape) => ({ run: (c: Ctx, s: Screen) => drawWith(c, s, shape), on: (_: Ctx, s: Screen) => (s.doing?.kind === "sketch" || s.doing?.kind === "plane") && s.doing.shape === shape });
const inSketch = (_: Ctx, s: Screen) => (s.doing?.kind === "sketch" ? undefined : needs.sketch);
/** What a tool needs before it can start, asked of the design's own steps. */
const steps = (c: Ctx) => (c.drawn as DrawnStep[]).filter((d) => !d.off);
const solid = (c: Ctx) => (steps(c).some((d) => (d.kind === "extrude" || d.kind === "revolve") && (d.op ?? "new") === "new") ? undefined : needs.solid);
const two = (c: Ctx) => (c.modelled.combineChoices.length > 1 ? undefined : needs.two);
const folded = (c: Ctx) => (steps(c).some((d) => d.kind === "flange") ? undefined : needs.fold);

export const actions: Action[] = [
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
  { id: "revolve", icon: "revolve", group: "Solid", run: startRevolve, on: (c) => c.preview?.kind === "revolve" },
  { id: "loft", icon: "loft", group: "Solid" },
  { id: "hole", icon: "hole", group: "Solid", run: startHole, on: (c, s) => s.doing?.kind === "spot" || c.preview?.kind === "hole" || c.plateEd?.aim === "hole" },
  { id: "frame", icon: "frame", group: "Solid", run: startFrame, on: (c) => !!c.frameEd, held: (c) => (c.memberEd ? needs.finish : c.drawHeld ? HELD : undefined) },
  { id: "member", icon: "member", group: "Solid", run: startMember, on: (c) => !!c.memberEd, held: (c) => (c.drawHeld ? HELD : undefined) },
  { id: "pull", icon: "pull", group: "Solid" },
  { id: "fillet", icon: "fillet", group: "Solid", run: startFillet, on: (c) => c.preview?.kind === "fillet", held: solid },
  { id: "chamfer", icon: "chamfer", group: "Solid", run: startChamfer, on: (c) => c.preview?.kind === "chamfer", held: solid },
  { id: "shell", icon: "shell", group: "Solid", run: startShell, on: (c) => c.preview?.kind === "shell", held: solid },
  { id: "combine", icon: "combine", group: "Solid", run: startCombine, on: (c) => c.preview?.kind === "combine", held: two },
  { id: "pattern", icon: "pattern", group: "Solid", run: (c, s) => repeatPicked(c, s, "row"), on: (c) => c.preview?.kind === "hole" && !!c.preview.copies },
  { id: "mirror", icon: "mirror", group: "Solid", run: (c, s) => repeatPicked(c, s, "mirror"), on: (c) => c.preview?.kind === "hole" && !!c.preview.mirror },
  { id: "move", icon: "move", group: "Solid" },

  { id: "plate", icon: "plate", group: "Sheet metal", run: startPlate, on: (c) => !!c.plateEd, held: (c) => (c.drawHeld ? HELD : undefined) },
  { id: "flange", icon: "bend", group: "Sheet metal" },
  { id: "relief", icon: "chamfer", group: "Sheet metal" },
  { id: "unfold", icon: "flat", group: "Sheet metal", ...page("flat"), held: folded },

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
];

export const BAR = {
  Sketch: [["plane"], ["line", "rect", "circle", "arc", "slot", "polygon"], ["size", "locks", "lock"], ["trim", "offset", "guide", "project"]],
  Solid: [["plane", "extrude", "revolve", "loft", "hole", "member", "frame"], ["fillet", "chamfer", "shell", "combine"], ["pattern", "mirror"], ["measure", "section"], ["cutlist", "rules"]],
  "Sheet metal": [["plane", "plate"], ["flange", "relief", "unfold"], ["extrude", "hole"], ["cutlist", "rules"]],
  Surface: [["plane"], ["patch", "thicken", "stitch"]],
  Mesh: [["meshin", "reduce", "solidify"]],
  Plastic: [["plane", "extrude"], ["rib", "boss", "snapfit"]],
  Assembly: [["insert", "joint", "fastener"], ["move", "parts"]],
};

export const PICKS = {
  face: ["plane", "hole", "extrude", "pull", "shell"],
  sketch: ["edit", "extrude", "off", "del"],
};
