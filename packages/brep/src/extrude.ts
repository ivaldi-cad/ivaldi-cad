// WORKLIST C1: the extrude steps of a drawn list, as the features the kernel builds. A sketch's closed loops (core
// profileOf) are the region; the sketch's own place and plane say where it sits, so a solid is exactly where it was drawn.
import { BOX_CLEARANCE, COUNTERSINK, cross, decimal, drawnParts, isHeld, planeFrame, standing, stepInName, stock, waitsWords, type DrawnHoleStep, type DrawnSketch, type DrawnStep, type Held, type PanelPart, type SheetPart, type Vec3 } from "@gerarden-cad/core";
import { replayStep, type Feature, type Replay } from "./features.ts";
import { faceWords, type FaceSide } from "@gerarden-cad/core/sketch-face";
import { makeCylinder, type Shape3D } from "replicad";
import { interference } from "./measure.ts";
import { coneDepth } from "./read.ts";
import { facesOf } from "./faces.ts";
import { footing, holesOff, isOver, lostWords, regionOf, SAME, slabOn, type Footing } from "./follow.ts";
import { solid } from "./solid.ts";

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
    const { region, origin: corner, shift: [a, b] } = regionOf(sk);
    const into = e.op === undefined || e.op === "new" ? e.name : e.into!;
    if (e.kind === "revolve") {
      // The plane sits at the profile's box corner, so the sketch's own origin is at (-a, -b) of it; the axis runs through that.
      const plane = { origin: corner, x: [...x] as [number, number, number], normal: [...n] as [number, number, number] };
      (parts[into] ??= []).push({ sourceName: e.name, op: "revolve", plane, region, axis: { origin: [-a, -b], dir: e.axis === "x" ? [1, 0] : [0, 1] }, angle: e.angle ?? 360, mode: e.op ?? "new" });
      continue;
    }
    // Start at the sketch's box corner, moved back along n by the part of the distance that goes away from n.
    const back = ({ away: e.distance, both: e.distance / 2, toward: 0 })[e.way ?? "away"];
    const origin = corner.map((v, k) => v - back * n[k]!) as unknown as [number, number, number];
    const feature: DrawnFeature = {
      sourceName: e.name, op: "extrude", plane: { origin, x: [...x], normal: [...n] }, depth: e.distance, mode: e.op ?? "new",
      region,
    };
    (parts[into] ??= []).push(feature);
  }
  return parts;
}

type Drill = Extract<Feature, { op: "drill" }>;
const RIM = 0.01; // CAD: inches under a top's mouth that must be solid all round, and over it that must be air
const FLUSH = 1e-4; // CAD: inches; a sketch put on a face is kept to 4 decimals, so it can lie this far off it
const FULL = 1e-6; // CAD: the share of the ring that is measuring noise
/** Every hole of a Hole step in its sketch's own x and y, the row's and the mirror's too. */
function everyHole({ circles, copies, mirror, plane: { x, normal } }: Drill): Drill["circles"] {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (copies) { const { n, step } = copies.row, u = dot(step, x), v = dot(step, cross(normal, x)); return Array.from({ length: n }, (_, i) => circles.map((c) => ({ ...c, id: `${c.id} copy ${i + 1}`, x: c.x + i * u, y: c.y + i * v }))).flat(); }
  return mirror ? circles.flatMap((c) => [c, { ...c, id: `${c.id} mirrored`, [mirror.axis]: 2 * mirror.at - c[mirror.axis] }]) : circles;
}

const SIDES: Record<number, [plus: FaceSide, minus: FaceSide]> = { 0: ["right", "left"], 1: ["back", "front"], 2: ["top", "bottom"] };
/**
 * The face the tops start on: how far off the sketch's plane it lies along the normal, and whether it is seen from behind (the
 * bottom, the back, the left side). A top is right only with solid part all round under its mouth and air over it, so anything else
 * is refused in words: a sketch off the face, a mouth over an edge. The sketch is never moved to make it fit.
 */
function entryFace(body: Shape3D, { plane: { origin, x, normal }, depth }: Drill, holes: Drill["circles"], wide: number, word: string, sketch: string, into: string): { off: number; behind: boolean } | string {
  const y = cross(normal, x), dot = (p: { x: number; y: number; z: number }) => p.x * normal[0] + p.y * normal[1] + p.z * normal[2], start = dot({ x: origin[0], y: origin[1], z: origin[2] });
  const offs = [...new Set(body.faces.filter((f) => f.geomType === "PLANE" && Math.abs(Math.abs(dot(f.normalAt())) - 1) < 1e-9).map((f) => dot(f.center) - start))].sort((a, b) => Math.abs(a) - Math.abs(b)); // CAD: square to the hole, but for rounding
  /** How much of the ring between the hole and the top's rim is solid, 0 to 1, on one side of a plane that far off. */
  const solid = (c: (typeof holes)[number], off: number, way: 1 | -1) => {
    const at = [0, 1, 2].map((k) => origin[k]! + c.x * x[k]! + c.y * y[k]! + off * normal[k]!) as unknown as [number, number, number], pin = (d: number) => makeCylinder(d / 2, RIM, at, normal.map((n) => way * n) as [number, number, number]);
    return interference(body, pin(wide).cut(pin(c.d))).volume / (Math.PI / 4 * (wide ** 2 - c.d ** 2) * RIM); // CAD: area of a ring
  };
  const fits = (c: (typeof holes)[number], off: number, behind: boolean) => solid(c, off, behind ? 1 : -1) > 1 - FULL && solid(c, off, behind ? -1 : 1) < FULL;
  // A hole that stops part way goes away from you, so only one that goes through can be entered from behind.
  const ways = depth === "through" ? [false, true] : [false], flush = offs.filter((off) => Math.abs(off) <= FLUSH);
  for (const off of flush) for (const behind of ways) if (holes.every((c) => fits(c, off, behind))) return { off, behind };
  const place = (c: (typeof holes)[number]) => `circle ${c.id}, at ${decimal(c.x)}, ${decimal(c.y)} in the sketch,`;
  const bad = holes.find((c) => !flush.some((off) => ways.some((behind) => fits(c, off, behind)))) ?? holes[0]!;
  // Some of the rim lies right on a face here: the centre is wrong, not the sketch.
  if (flush.some((off) => { const [under, over] = [solid(bad, off, -1), solid(bad, off, 1)]; return Math.abs(under - over) > FULL; })) {
    const which = / copy \d+$/.test(bad.id) ? "Change the spacing or the count of the row" : / mirrored$/.test(bad.id) ? "Change the line it is mirrored about" : "Move that centre";
    return `the ${word} of ${place(bad)} does not lie whole on one flat face: it is ${decimal(wide)} across, so it needs ${decimal(wide / 2)} of flat face every way from its centre, clear of edges and other cuts. ${which}, or make the ${word} smaller.`;
  }
  const near = offs.flatMap((off) => ways.filter((behind) => fits(bad, off, behind)).map((behind) => ({ off, behind })))[0], k = normal.findIndex((n) => Math.abs(n) > 0.5); // CAD: the one axis it looks along
  const face = near && SIDES[k]![(normal[k]! > 0) === near.behind ? 1 : 0], at = near && origin[k]! + near.off * normal[k]!;
  return `the ${word} starts at the sketch "${sketch}", which does not lie on the face the screw goes in at${near ? `: it is ${decimal(Math.abs(near.off))} off it. Put "${sketch}" o${faceWords(face!, into).slice(1)}, at ${"XYZ"[k]} ${decimal(at!)}` : `. Put "${sketch}" on that face of ${into}`}.`;
}

/**
 * A Hole step with a wider top (step 2.8g). The holes are drilled alone first, so what is wrong with them is said as for any
 * hole, a row and a mirror too. Then the face the tops start on is found (entryFace), the tops are cut into the part as it was, from
 * that face, and the holes drilled again under them, so a top that leaves nothing of its hole is seen.
 */
function replayTopped(part: Replay<DrawnFeature>, feature: DrawnFeature, sketch: string, into: string): void {
  const { counterbore, countersink, ...f } = feature as DrawnFeature & Drill;
  const { body: prior, steps: before } = part, word = counterbore ? "counterbore" : "countersink";
  const on = (body: typeof prior, one: Feature) => { const r: Replay<Feature> = { steps: [...before], body }; replayStep(r, one); return { ...r.steps.at(-1)!, body: r.body }; };
  const plain = on(prior, f);
  if (plain.status !== "ok") { part.steps.push({ ...plain, feature }); return; }
  const broken = (message: string) => { part.steps.push({ feature, status: "broken", message }); };
  const { sourceName: _, copies: __, mirror: ___, ...bare } = f, drills = everyHole(f), { d: wide } = (counterbore ?? countersink)!;
  const narrow = drills.find((c) => !(wide > c.d + BOX_CLEARANCE));
  if (narrow) return broken(`the ${word} is ${decimal(wide)} across and the hole ${decimal(narrow.d)}. Make the ${word} wider than the hole, or the hole smaller.`);
  for (const [i, a] of drills.entries()) for (const b of drills.slice(i + 1)) {
    const apart = Math.hypot(a.x - b.x, a.y - b.y);
    if (apart <= wide + BOX_CLEARANCE) return broken(`the ${word}s of circles ${a.id} and ${b.id} run into each other: their centres are ${decimal(apart)} apart and each ${word} is ${decimal(wide)} across. Put the centres more than ${decimal(wide)} apart, or make the ${word} smaller.`);
  }
  const entry = entryFace(prior!, f, drills, wide, word, sketch, into);
  if (typeof entry === "string") return broken(entry);
  // From behind the plane is turned over, and its y runs the other way.
  const { origin: o, x: across, normal: out } = bare.plane, turn = entry.behind ? -1 : 1, holes = drills.map((c) => ({ ...c, y: turn * c.y }));
  const from = { origin: o.map((v, k) => v + entry.off * out[k]!) as unknown as Vec3, x: across, normal: out.map((v) => turn * v) as unknown as Vec3 };
  let tops: Feature[];
  if (counterbore) tops = [{ ...bare, plane: from, depth: counterbore.depth, circles: holes.map((c) => ({ ...c, d: wide })) }];
  else {
    const { angle = COUNTERSINK.angle } = countersink!, { origin, x, normal } = from, y = cross(normal, x);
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
    if (cut.status !== "ok") return broken(cut.message!);
    body = cut.body;
  }
  const drilled = on(body, { ...bare, circles: drills });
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

/**
 * A Combine sees both parts at its place in the drawn list. Keep consumed history for the Timeline. A step made from a sketch that
 * stands on a face is made only if that face is there (follow.ts). `trial` is waitsOn's own look ahead.
 */
export function replayDrawn(given: readonly DrawnStep[], trial = false) {
  const { drawn, lost } = standing(given), lists = extrudeFeatures(drawn);
  const bySource = new Map(Object.entries(lists).flatMap(([name, list]) => list.map((f) => [f.sourceName, { name, f }] as const)));
  type Part = Replay<DrawnFeature> & { consumed?: { name: string; steps: Replay<DrawnFeature>["steps"] }[] };
  const parts = new Map<string, Part>();
  const consumed = new Map<string, { owner: string; by: string }>();
  const skins = new WeakMap<Shape3D, ReturnType<typeof facesOf>>();
  /** The solid that has the face of that name now, a used up one's in the part that used it. */
  const owner = (face: string): Part => { let { name } = bySource.get(drawn.find((s) => face.startsWith(`${stepInName(s.name)} > `))!.name)!; while (consumed.has(name)) name = consumed.get(name)!.owner; return parts.get(name)!; };
  // shortcut: every face of the solid is named again for each step that stands on one, which adds a third to the time of 200 separate holes, name only the faces asked for when that is felt.
  const skinned = (face: string) => { const part = owner(face), { body } = part; let skin = body && skins.get(body); if (!skin) { skin = facesOf(part, drawn); if (body) skins.set(body, skin); } return { ...skin, body }; };
  type Stop = { status: "broken" | "skipped"; message: string };
  /** The solid the face is of, when a step of it failed: what stands on it waits. */
  const stuck = (face: string): Stop | undefined => { const s = owner(face).steps.find((s) => s.status !== "ok"); return s && { status: "skipped", message: waitsWords(s.feature.sourceName, s.status === "broken" ? "broken" : "waits") }; };
  /** Why a step that stands on a face, or one made from a sketch that does, cannot be. off: what is wrong with where it lies on what is left of the face. */
  const stop = (d: Held, off: (feet: Footing) => string | undefined): Stop | undefined => {
    const gone = lost.get(d.name)?.message, waits = gone === undefined ? stuck(d.on!.face) : undefined;
    if (waits) return waits;
    const feet = gone ?? footing(d, skinned), message = typeof feet === "string" ? feet : off(feet);
    return message === undefined ? undefined : { status: "broken", message };
  };
  const noneOf = (d: Held, what: string) => lostWords(d, "the face it stands on", d.on!.face, `none of ${what} is on what is left of it`);
  const lies = (sk: DrawnSketch, f: DrawnFeature) => (feet: Footing) => (f.op === "drill" ? holesOff(sk, feet, everyHole(f), openAt(sk.on!.face)) : isOver(slabOn(sk, feet.looks), feet) ? undefined : noneOf(sk, "its outline"));
  /** How far from a place its face is open already: the widest hole drilled before down the very same line. */
  const openAt = (face: string) => (at: Vec3) => {
    const part = owner(face), drills = [...part.steps, ...(part.consumed ?? []).flatMap((c) => c.steps)].flatMap(({ status, feature: f }) => (status === "ok" && f.op === "drill" ? [f as DrawnFeature & Drill] : []));
    return Math.max(0, ...drills.flatMap((f) => { const { origin, x, normal } = f.plane, y = cross(normal, x), rel = at.map((v, k) => v - origin[k]!), [u, v] = [x, y].map((a) => rel[0]! * a[0] + rel[1]! * a[1] + rel[2]! * a[2]);
      return everyHole(f).filter((c) => Math.hypot(c.x - u!, c.y - v!) <= SAME).map((c) => Math.max(c.d, f.counterbore?.d ?? 0, f.countersink?.d ?? 0) / 2); })); // CAD: a radius is half a diameter
  };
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
    const sk = "sketch" in step && drawn.find((s): s is DrawnSketch => s.kind === "sketch" && s.name === step.sketch), off = sk && isHeld(sk) && (part.steps.at(-1)?.status ?? "ok") === "ok" ? stop(sk, lies(sk, f)) : undefined;
    const tool = f.op === "combine" ? parts.get(f.tool) : undefined;
    if (off) part.steps.push({ feature: f, ...off });
    else if (f.counterbore || f.countersink) replayTopped(part, f, (step as DrawnHoleStep).sketch, name);
    else replayStep(part, f, tool?.steps.at(-1)?.status === "ok" ? tool.body ?? undefined : undefined);
    const last = part.steps.at(-1)!;
    if (last.status === "broken" && !trial) {
      const join = waitsOn(drawn, at, name);
      if (join !== undefined) Object.assign(last, { status: "skipped", message: waitsWords(join, "off") });
    }
    if (f.op === "combine" && part.steps.at(-1)?.status === "ok") {
      consumed.set(f.tool, { owner: name, by: f.sourceName });
      tool!.body = null;
      (part.consumed ??= []).push({ name: f.tool, steps: tool!.steps }, ...(tool!.consumed ?? []));
    }
  }
  // A plate is no step of a solid, and core has made it already. One that has lost its face is told of by the solid it stood on, which
  // then reads as not built, so nothing goes to the shop; its body is there to be looked at.
  if (!trial) {
    const stops = drawn.flatMap((step, i) => {
      if (step.kind !== "plate" || step.off) return [];
      const made = "sketch" in step ? drawn.findIndex((s) => s.kind === "sketch" && s.name === step.sketch) : i, d = drawn[made], was = (given[made] as Held).at;
      if (!isHeld(d)) return [];
      const p = drawnParts(d === step ? [step] : [d, step], 1)[0] as SheetPart | PanelPart, { x, y, o } = p.place, at = (v: readonly number[]) => v.map(decimal).join(", "); // CAD: ids count from 1
      const why = stop(d, (feet) => (was.some((v, k) => Math.abs(v - d.at[k]!) > SAME) ? `"${step.name}" was placed at ${at(was)} before the sketches were worked out, and ${d.on!.face} puts it at ${at(d.at)} now. Save the design, which works them out.`
        : isOver(solid(p), feet) ? undefined : noneOf(d, d === step ? "its steel" : "its outline")));
      const feature: DrawnFeature = { sourceName: step.name, op: "extrude", mode: "new", plane: { origin: o, x, normal: cross(x, y) }, region: { outer: { rect: [0, 0, p.w, p.h] } }, depth: (stock(p.stock) as { t: number }).t }; // a drawn plate is sheet or wood, and both have a thickness
      return why ? [{ part: owner(d.on!.face), row: { feature, ...why } }] : [];
    });
    for (const { part, row } of stops) part.steps.push(row);
  }
  for (const tool of consumed.keys()) parts.delete(tool);
  return parts;
}
