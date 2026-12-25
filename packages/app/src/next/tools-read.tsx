import { needs, spaces } from "@gerarden-cad/core/words/tools";
import { pictureWhy } from "../pictures.ts";
import type { Ctx } from "../state.tsx";
import { about, asked } from "./asked.ts";
import { edit, finish, remove, removeShape } from "./draw.tsx";
import type { Screen } from "./screen.ts";
import { pickedStep, type Action } from "./tools-shared.tsx";
import { asking, pull, showOnly, slice } from "./views.tsx";

/** A page of the window on the right: open it, or close it when it is the one open. */
export const page = (id: NonNullable<Screen["page"]>) => ({ run: (_: Ctx, s: Screen) => s.toggle(id), on: (_: Ctx, s: Screen) => s.page === id });
/** The settings open with the keyboard in them, on a button: a list that had it would take the next letter for a choice. */
const sizes = (c: Ctx, s: Screen) => { if (s.page !== "sizes") c.focusLater(() => document.querySelector(".settings button")); s.toggle("sizes"); };
/** Made from a saved version. What was asked of the open one can still be read when it has changed since. */
const saved = (c: Ctx, s: Screen, id: "shop" | "pictures", why: string) => (c.shopFrom || s.page === id || asked(id, about(c.designs[c.pick])) ? undefined : `${why}.`);
/** Opens a page with the keyboard in it: in its first empty box, or on what comes first. */
const into = (id: NonNullable<Screen["page"]>) => ({ ...page(id), run: (c: Ctx, s: Screen) => {
  if (s.page !== id) c.focusLater(() => { const all = [...document.querySelectorAll<HTMLInputElement>('[data-pane="panel"] .ask :is(input, select, button)')]; return all.find((e) => e.value === "" && e.tagName === "INPUT") ?? all.at(id === "changed" ? 0 : -1) ?? null; });
  s.toggle(id);
} });
const onStep = (c: Ctx, s: Screen) => (pickedStep(c, s) ? c.saving ? needs.saving : undefined : c.selected ? needs.template : needs.step);

/** The parts list, with the card of the picked part open in it and the keyboard on its line. */
export const showPart = (c: Ctx, s: Screen) => { c.focusLater(() => document.querySelector<HTMLElement>('[data-pane="panel"] .line.on .show')); if (s.page !== "parts") s.toggle("parts"); };

function historyTool(way: "undo" | "redo") {
  return {
    held: (c: Ctx, s: Screen) => s.doing || s.live.aside ? needs.finish : c.historyHeld(way),
    run: (c: Ctx, s: Screen) => { s.asked.current++; s.good.current = null; s.pick({}); s.say(c.travel(way)); },
  };
}

export const actions: Action[] = [
  { id: "measure", icon: "measure", group: "Inspect", run: (c) => c.setMeasuring(!c.measuring), on: (c) => c.measuring },
  { id: "section", icon: "section", group: "Inspect", run: slice, on: (c, s) => !!c.axis || asking(c, s) },
  { id: "clash", icon: "combine", group: "Inspect", ...page("checks") },
  { id: "weigh", icon: "weigh", group: "Inspect" },
  { id: "overall", icon: "sizes", group: "Inspect", run: (c) => c.setSizes(!c.sizes), on: (c) => c.sizes },
  { id: "explode", icon: "explode", group: "Inspect", run: pull, on: (c) => c.apart > 0 || !!c.playing },
  { id: "xray", icon: "xray", group: "Inspect", run: (c, s) => (c.only ? showOnly(c, s, "") : s.setPop("only")), on: (c) => !!c.only, held: (c) => (c.only || c.assemblies.length > 1 ? undefined : "All the parts here are one group.") },
  { id: "appearance", icon: "appearance", group: "Look" },
  { id: "quick", icon: "appearance", group: "Look", run: (c) => c.look(!c.quick), on: (c) => c.quick },

  { id: "cutlist", icon: "cutlist", group: "Shop", ...page("cut") },
  { id: "rules", icon: "rules", group: "Shop", ...page("rules") },
  { id: "checks", icon: "checks", group: "Shop", ...page("checks") },
  { id: "sizes", icon: "sizes", group: "Shop", ...page("sizes"), run: sizes },
  { id: "parts", icon: "parts", group: "Shop", ...page("parts") },
  { id: "about", icon: "help", group: "Shop", run: showPart, held: (c) => (c.selected ? undefined : needs.part) },
  { id: "shopfiles", icon: "cutlist", group: "Shop", ...into("shop"), held: (c, s) => saved(c, s, "shop", c.shopWhy) },
  { id: "renders", icon: "appearance", group: "Shop", ...into("pictures"), held: (c, s) => saved(c, s, "pictures", pictureWhy(c.shopWhy)) },

  { id: "new", icon: "plate", group: "Design", run: (c, s) => { c.setStarting({ customer: "", job: "", item: "", refusal: "" }); s.set({ page: "files" }); }, on: (c, s) => !!c.starting && s.page === "files" },
  { id: "files", icon: "library", group: "Design", ...page("files") },
  { id: "library", icon: "library", group: "Design", ...page("files") },
  { id: "changed", icon: "parts", group: "Design", ...into("changed"), held: (c, s) => (c.changes || c.versions.length > 1 || s.page === "changed" ? undefined : needs.previous) },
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

export const BAR = {
  Inspect: [["measure", "section", "clash", "weigh"], ["overall", "explode", "xray"], ["checks", "rules", "sizes"], ["appearance"]],
};

export const PICKS = {
  part: ["edit", "pattern", "combine", "hide"],
  step: ["edit", "pattern", "off", "del"],
};

/** The workspaces beside the design's name: the ones Ivaldi has open their tool in the old screen. */
export const SPACES: { name: string; tool?: string; line?: string }[] = [
  { ...spaces.drawings, tool: "shopfiles" }, { ...spaces.make, tool: "shopfiles" }, spaces.simulate,
  { ...spaces.render, tool: "renders" }, spaces.animate, spaces.manage,
];
