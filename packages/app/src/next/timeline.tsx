// The timeline (step S3): every step of the design in order, by name and size, along the bottom of the view.
import { isFromSketch, type DrawnStep } from "@gerarden-cad/core/drawn";
import { shownName } from "@gerarden-cad/core/catalogue";
import { drawnInches } from "../boxes.tsx";
import type { Ctx } from "../state.tsx";
import { Icon, type IconName } from "./icons.tsx";
import type { Screen } from "./screen.ts";

const ICONS: Partial<Record<DrawnStep["kind"], IconName>> = { sketch: "plane", plate: "plate", member: "member", extrude: "extrude", revolve: "revolve", hole: "hole", fillet: "fillet", chamfer: "chamfer", shell: "shell", combine: "combine", flange: "bend" };

/** A step's size, as short as it can be said. */
export function stepSize(d: DrawnStep): string {
  if (d.kind === "plate") return isFromSketch(d) ? d.sketch : `${drawnInches(d.w)} x ${drawnInches(d.h)}`;
  if (d.kind === "member") return d.stock;
  if (d.kind === "extrude") return drawnInches(d.distance);
  if (d.kind === "hole") return d.depth === "through" ? "through" : `${drawnInches(d.depth)} deep`;
  if (d.kind === "fillet") return drawnInches(d.r);
  if (d.kind === "chamfer") return drawnInches(d.d);
  if (d.kind === "shell") return drawnInches(d.thickness);
  if (d.kind === "sketch") return `on the ${d.plane}`;
  return d.kind === "combine" ? d.op : "";
}

export function Timeline({ c }: { c: Ctx; s: Screen }) {
  const steps = c.drawn as DrawnStep[], template = c.template && c.template !== "blank@1" ? shownName(c.template, c.params) : null;
  const press = (d: DrawnStep) => c.setSelected(c.solids.find((p) => ("where" in p ? p.where : p.name) === d.name)?.id ?? null);
  return (
    <footer class="ui rule" aria-label="Timeline">
      <b>Timeline</b>
      <div class="track">
        {template && <span class="step"><Icon name="library" /><b>{template}</b><span class="mono">template</span></span>}
        {steps.map((d) => {
          const was = c.model?.steps.find((x) => x.name === d.name), state = d.off ? "off" : was?.state ?? "built";
          return <button class={`step ${state}`} data-step={d.name} title={was?.why} onClick={() => press(d)}><Icon name={ICONS[d.kind] ?? "part"} /><b>{d.name}</b><span class="mono">{state === "broken" ? "\u2717 broken" : state === "off" ? "off" : stepSize(d)}</span></button>;
        })}
        {!template && !steps.length && <span class="void">Each step you make lands here, by name and size.</span>}
      </div>
    </footer>
  );
}
