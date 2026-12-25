// WORKLIST C1: the extrude steps of a drawn list, as the features the kernel builds. A sketch's closed loops (core
// profileOf) are the region; the sketch's own place and plane say where it sits, so a solid is exactly where it was drawn.
import { BOX_CLEARANCE, COUNTERSINK, cross, decimal, planeFrame, profileOf, waitsWords, type DrawnHoleStep, type DrawnSketch, type DrawnStep, type Seg, type Vec3 } from "@gerarden-cad/core";
import { replayStep, type Feature, type Replay } from "./features.ts";
import { coneDepth } from "./read.ts";

/** A Hole step keeps its counterbore or countersink here for replayTopped. The modeller's own steps do not know them, and refuse them. */
type DrawnFeature = Feature & { sourceName: string } & Pick<DrawnHoleStep, "counterbore" | "countersink">;

/**
 * The features of each modelled part, by the name of the "new" extrude or revolve that starts it (a revolve turns about the sketch's x or y axis); a join or cut goes to the part its
 * "into" names (the list is as core steps.ts walk built it, so that part is there). Use replayDrawn for cross-part joins.
 * "away" goes the way a plate's thickness goes (-n, n being the sketch's own normal, x cross y), "toward" the other way,
 * "both" half each way.
 */
export function extrudeFeatures(drawn: readonly DrawnStep[]): Record<string, DrawnFeature[]> {
  const sketches = new Map(drawn.filter((s): s is DrawnSketch => s.kind === "sketch").map((s) => [s.name, s]));
  const parts: Record<string, DrawnFeature[]> = Object.create(null);
  for (const e of drawn) {
    if (e.off === true) continue;
    if (e.kind === "shell") {
      const target = parts[e.into];
      if (!target || target.length !== 1 || target[0]?.op !== "extrude") throw new Error(`${e.name}: shell needs an unmodified extrusion.`);
      target.push({ sourceName: e.name, op: "shell", open: e.open, thickness: e.thickness });
      continue;
    }
    if (e.kind === "combine" || e.kind === "fillet" || e.kind === "chamfer") {
      const target = parts[e.into];
      if (!target) throw new Error(`${e.name}: "${e.into}" is not an earlier active modelled part.`);
      if (e.kind === "combine") target.push({ sourceName: e.name, op: "combine", tool: e.tool, mode: e.op });
      else target.push(e.kind === "fillet"
        ? { sourceName: e.name, op: "fillet", edges: e.edges, r: e.r }
        : { sourceName: e.name, op: "chamfer", edges: e.edges, d: e.d });
      continue;
    }
    if (e.kind !== "extrude" && e.kind !== "revolve" && e.kind !== "hole") continue;
    const sk = sketches.get(e.sketch)!, { x, y } = planeFrame(sk.plane, sk.at, 0);
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] as const;
    if (e.kind === "hole") {
      const circles = Object.entries(sk.items).flatMap(([id, item]) => {
        if (!("circle" in item) || item.construction) return [];
        const [x, y] = sk.points[item.circle]!;
        return [{ id, x, y, d: item.d }];
      });
      // Preserve both keys for replay to reject conflicts, even when an unchecked caller supplied undefined.
      const hasCopies = e.copies !== undefined || ("mirror" in e && "copies" in e);
      parts[e.into]!.push({ sourceName: e.name, op: "drill", plane: { origin: sk.at, x, normal: n }, depth: e.depth, circles,
        ...(hasCopies && { copies: e.copies }), ...("mirror" in e && { mirror: e.mirror }),
        ...(e.counterbore && { counterbore: e.counterbore }), ...(e.countersink && { countersink: e.countersink }) });
      continue;
    }
    const pr = profileOf(sk), [a, b] = pr.shift;
    const loop = (l: readonly Seg[]) => ({ loop: l });
    const region = { outer: loop(pr.outline.outer), holes: [...pr.outline.holes.map(loop), ...pr.holes.map((h) => ({ circle: { x: h.x, y: h.y, r: h.d / 2 } }))] }; // round holes are kept apart from cut-out loops
    const into = e.op === undefined || e.op === "new" ? e.name : e.into!;
    if (e.kind === "revolve") {
      // The plane sits at the profile's box corner, so the sketch's own origin is at (-a, -b) of it; the axis runs through that.
      const plane = { origin: [0, 1, 2].map((k) => sk.at[k]! + a * x[k]! + b * y[k]!) as unknown as [number, number, number], x: [...x] as [number, number, number], normal: [...n] as [number, number, number] };
      (parts[into] ??= []).push({ sourceName: e.name, op: "revolve", plane, region, axis: { origin: [-a, -b], dir: e.axis === "x" ? [1, 0] : [0, 1] }, angle: e.angle ?? 360, mode: e.op ?? "new" });
      continue;
    }
    // Start at the sketch's box corner, moved back along n by the part of the distance that goes away from n.
    const back = ({ away: e.distance, both: e.distance / 2, toward: 0 })[e.way ?? "away"];
    const origin = [0, 1, 2].map((k) => sk.at[k]! + a * x[k]! + b * y[k]! - back * n[k]!) as unknown as [number, number, number];
    const feature: DrawnFeature = {
      sourceName: e.name, op: "extrude", plane: { origin, x: [...x], normal: [...n] }, depth: e.distance, mode: e.op ?? "new",
      region,
    };
    (parts[into] ??= []).push(feature);
  }
  return parts;
}

type Drill = Extract<Feature, { op: "drill" }>;
const ABOVE = 0.01; // CAD: inches over the sketch's plane that must be air for a top to be cut from there
/** Every hole of a Hole step in its sketch's own x and y, the row's and the mirror's too. */
function everyHole({ circles, copies, mirror, plane: { x, normal } }: Drill): Drill["circles"] {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (copies) { const { n, step } = copies.row, u = dot(step, x), v = dot(step, cross(normal, x)); return Array.from({ length: n }, (_, i) => circles.map((c) => ({ ...c, id: `${c.id} copy ${i + 1}`, x: c.x + i * u, y: c.y + i * v }))).flat(); }
  return mirror ? circles.flatMap((c) => [c, { ...c, id: `${c.id} mirrored`, [mirror.axis]: 2 * mirror.at - c[mirror.axis] }]) : circles;
}

/**
 * A Hole step with a wider top (step 2.8g). The holes are drilled alone first, so what is wrong with them is said as for any
 * hole, a row and a mirror too. Then the tops are cut into the part as it was and the holes drilled again under them: each cut
 * is checked for taking something out, so a top in the air, and one that leaves nothing of its hole, are both seen.
 */
function replayTopped(part: Replay<DrawnFeature>, feature: DrawnFeature): void {
  const { counterbore, countersink, ...f } = feature as DrawnFeature & Drill;
  const { body: prior, steps: before } = part, word = counterbore ? "counterbore" : "countersink";
  const on = (body: typeof prior, one: Feature) => { const r: Replay<Feature> = { steps: [...before], body }; replayStep(r, one); return { ...r.steps.at(-1)!, body: r.body }; };
  const plain = on(prior, f);
  if (plain.status !== "ok") { part.steps.push({ ...plain, feature }); return; }
  const broken = (message: string) => { part.steps.push({ feature, status: "broken", message }); };
  const { sourceName: _, copies: __, mirror: ___, ...bare } = f, holes = everyHole(f), { d: wide } = (counterbore ?? countersink)!;
  const narrow = holes.find((c) => !(wide > c.d + BOX_CLEARANCE));
  if (narrow) return broken(`the ${word} is ${decimal(wide)} across and the hole ${decimal(narrow.d)}. Make the ${word} wider than the hole, or the hole smaller.`);
  // Up from the sketch's plane, where the screw goes in: looked at only when some of the part is up there. Upside down the plane's y runs the other way.
  const [low, high] = prior!.boundingBox.bounds, over = bare.plane.normal.reduce((sum, v, k) => sum + v * ((v > 0 ? high : low)[k]! - bare.plane.origin[k]!), 0);
  const up = { origin: bare.plane.origin, x: bare.plane.x, normal: bare.plane.normal.map((v) => -v) as unknown as Vec3 };
  if (over > ABOVE && holes.some((c) => on(prior, { ...bare, plane: up, depth: ABOVE, circles: [{ ...c, y: -c.y }] }).status === "ok")) {
    return broken(`the ${word} starts at the sketch, which is inside the part there, so no screw could get in. Put the sketch on the face the screw goes in at.`);
  }
  let tops: Feature[];
  if (counterbore) tops = [{ ...bare, depth: counterbore.depth, circles: holes.map((c) => ({ ...c, d: wide })) }];
  else {
    const { angle = COUNTERSINK.angle } = countersink!, { origin, x, normal } = bare.plane, y = cross(normal, x);
    const deep = holes.map((c) => coneDepth(wide, c.d, angle));
    if (typeof f.depth === "number" && Math.max(...deep) >= f.depth) return broken(`the countersink goes ${decimal(Math.max(...deep))} deep and the hole ${decimal(f.depth)}, so nothing is left of the hole under it. Make the hole deeper, or the countersink smaller.`);
    // The cone, turned about the hole's own middle line: wide at the sketch, as wide as the hole at its bottom.
    tops = holes.map((c, i) => ({
      op: "revolve", mode: "cut", axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, // CAD: all the way round
      plane: { origin: [0, 1, 2].map((k) => origin[k]! + c.x * x[k]! + c.y * y[k]!) as unknown as Vec3, x, normal: cross(x, normal) },
      region: { outer: { polygon: [[0, 0], [wide / 2, 0], [c.d / 2, -deep[i]!], [0, -deep[i]!]] } },
    }));
  }
  let body = prior;
  // shortcut: countersinks are cut one at a time, so 64 in one step take 10 s; cut them together when a drawing with more of them gets slow.
  for (const top of tops) {
    const cut = on(body, top);
    if (cut.status !== "ok") return broken(/does not (cut|overlap) the/.test(cut.message!) ? `the ${word} takes nothing out: it starts at the sketch and goes away from you, and the part is not there. Put the sketch on the face the screw goes in at.` : cut.message!);
    body = cut.body;
  }
  const drilled = on(body, { ...bare, circles: holes });
  if (drilled.status !== "ok") return broken(/does not cut the/.test(drilled.message!) ? `the ${word} goes as deep as the part or deeper, so nothing is left of the hole under it. Make it ${counterbore ? "less deep" : "smaller"}, or the part thicker.` : drilled.message!);
  part.steps.push({ feature, status: "ok", volume: drilled.volume });
  part.body = drilled.body;
}

/**
 * The turned-off join, cut or Combine on this part that a step which just failed needed: with that one on, the step builds.
 * Only a failed step gets here, so a sound part takes no longer.
 */
function waitsOn(drawn: readonly DrawnStep[], at: number, part: string): string | undefined {
  const joins = drawn.slice(0, at).filter((s) => s.off && "into" in s && s.into === part && (s.kind === "combine" || s.kind === "extrude" || s.kind === "revolve"));
  return joins.reverse().find((join) => {
    try {
      const tried = replayDrawn(drawn.slice(0, at + 1).map((s) => (s === join ? { ...s, off: false } : s)), true).get(part)?.steps.at(-1);
      return tried?.status === "ok" && tried.feature.sourceName === drawn[at]!.name;
    } catch { return false; } // the join cannot be built either, so turning it on would not help
  })?.name;
}

/** A Combine sees both parts at its place in the drawn list. Keep consumed history for the Timeline. `trial` is waitsOn's own look ahead. */
export function replayDrawn(drawn: readonly DrawnStep[], trial = false) {
  const lists = extrudeFeatures(drawn);
  const bySource = new Map(Object.entries(lists).flatMap(([name, list]) => list.map((f) => [f.sourceName, { name, f }] as const)));
  type Part = Replay<DrawnFeature> & { consumed?: { name: string; steps: Replay<DrawnFeature>["steps"] }[] };
  const parts = new Map<string, Part>();
  const consumed = new Map<string, { owner: string; by: string }>();
  for (const [at, step] of drawn.entries()) {
    if (step.off) continue;
    const entry = bySource.get(step.name);
    if (!entry) continue;
    const { name, f } = entry;
    const part = parts.get(name) ?? { steps: [], body: null };
    parts.set(name, part);
    const gone = consumed.get(name);
    if (gone) {
      part.steps.push({ feature: f, status: "broken", message: `${name} was already consumed by ${gone.by} into ${gone.owner}, so it is no longer a part of its own.` });
      continue;
    }
    const tool = f.op === "combine" ? parts.get(f.tool) : undefined;
    if (f.counterbore || f.countersink) replayTopped(part, f);
    else replayStep(part, f, tool?.steps.at(-1)?.status === "ok" ? tool.body ?? undefined : undefined);
    const last = part.steps.at(-1)!;
    if (last.status === "broken" && !trial) {
      const join = waitsOn(drawn, at, name);
      if (join !== undefined) Object.assign(last, { status: "skipped", message: waitsWords(join, "off") });
    }
    if (f.op === "combine" && part.steps.at(-1)?.status === "ok") {
      consumed.set(f.tool, { owner: name, by: f.sourceName });
      tool!.body = null;
    }
  }
  for (const [tool, { owner }] of consumed) {
    const history = parts.get(tool)!;
    (parts.get(owner)!.consumed ??= []).push({ name: tool, steps: history.steps }, ...(history.consumed ?? []));
    parts.delete(tool);
  }
  return parts;
}
