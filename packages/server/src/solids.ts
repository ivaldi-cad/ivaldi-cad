// WORKLIST C1: the solids of a design's extrude steps, for the 3D view. OpenCascade runs here, so the page sends the design
// and gets back each modelled part as a mesh with its volume and weight. Nothing is read from or written to disk.
// Step 2.8c: and with every check of the design, the solids in them, so the page shows the rows the commands give.
// Step 2.4a: and the bought parts, each from the kept copy of its supplier's file.
// Step 2.37: in the server this runs on threads beside the program (modeller.ts), so nobody waits behind a long check.
// Step 2.9g: and, only when asked, the faces, edges and corners of each with the triangles of each face.
import { activeBought, activeSolids, buildAround, checkKept, howMade, intentOf, materialOf, Refusal, rememberSolids, resolveSizes, rollBack, solidPart, solidsMeasured, solidsNotChecked, solidsWith, toWorld, v, waitsWords, walk, type Box, type Design, type DrawnStep, type SolidMeasure, type StepInfo } from "@gerarden-cad/core";
import type { getOC, Shape3D, ShapeMesh } from "replicad";
import type { BuiltSolid, PartFace, Skin } from "@gerarden-cad/brep/faces";
import type { Modelled } from "./solid-checks.ts";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { askBeside, beside, Dropped } from "./modeller.ts";
import { checksAbout, meshBox, stepChecks, type AboutCheck, type Check } from "@gerarden-cad/geom";

interface History { name: string; steps: { sourceName: string; words: string; status: string; message?: string; waitsOn?: string }[] }
/** The faces, edges, curves and corners of a solid, in the room as its mesh is. triangles: which of the mesh's a face is made of, in runs of [the first, how many]; each triangle is in one face. */
export type SentSkin = Omit<Skin, "faces"> & { faces: (PartFace & { triangles: [number, number][] })[] };
/** With faces asked for, each solid has all of its skin, or none of it and noFaces, which says why in words: never an empty list. */
export interface SolidOut extends History, Partial<SentSkin> { noFaces?: string; consumed?: History[]; mesh: { id: string; positions: number[]; indices: number[] }; volume: number; material: string;
  /** null when it is not known, and why says so. */
  weightLb: number | null; why?: string; box: number[]; made?: string;
  /** The step that was refused or waits, and why: the mesh, volume and weight are the solid as it was before it, and no total takes them. */
  unbuilt?: string;
  /** Why the checks do not cover it. Left out when they do. */
  notChecked?: string }
/** checks: the whole design's, for a design with a modelled solid that builds: the very rows the command gives. about: for each row in turn, the ids of the parts it is about. */
export interface SolidsAnswer { solids: SolidOut[]; checks?: Check[]; about?: string[][] }

const SCREEN_MESH = { tolerance: 0.005, angularTolerance: 0.2 }; // CAD: screen mesh fineness, inches and radians

interface Look { left: string[]; notBuilt: StepInfo[];
  /** Why the modeller could not look at all of it, in words. Left out when it did. */
  unseen?: string }
const MODELLER_FAILED = "The solid modeller failed, so no solid is checked: ";

/** What the modeller says of each step, by the step's name: its own history, or that of a solid it was used up in. */
const saidOf = (solids: readonly SolidOut[]) => new Map(solids.flatMap((s) => [s, ...(s.consumed ?? [])]).flatMap((h) => h.steps).map((s) => [s.sourceName, s]));
/** The steps as the screen's timeline marks them: as the list has them, and over that what only the modeller refuses of one the list takes for built. */
const asModelled = (steps: readonly StepInfo[], said: ReturnType<typeof saidOf>): StepInfo[] => steps.map((i) => {
  const s = i.state === "built" ? said.get(i.name) : undefined;
  return s && s.status !== "ok" ? { ...i, state: s.status === "skipped" ? "waits" : "broken", why: s.message!, ...(s.waitsOn ? { waitsOn: s.waitsOn } : {}) } : i;
});

async function look(input: Design): Promise<Look> {
  let built: ReturnType<typeof buildAround>, solids: SolidOut[] = [], unseen: string | undefined;
  try { built = buildAround(checkKept(input)); } catch (e) { if (e instanceof Refusal) return { left: [], notBuilt: [] }; throw e; }
  const made = activeSolids(built.design.drawn);
  if (made.length || activeBought(built.design.drawn).length) {
    try { ({ solids } = await solidsOf({ design: input })); }
    catch (e) { // refused by the kernel's side, there is no kernel, or the server is closing
      unseen = e instanceof Refusal ? e.message : `${MODELLER_FAILED}${(e as Error)?.message ?? String(e)}`;
      rememberSolids(built.parts); // whoever asked reads next what is known of it, for its answer and the job record: not what an older look found
    }
  }
  const said = saidOf(solids), notBuilt = asModelled(built.steps, said).filter((i) => i.state === "waits" || i.state === "broken");
  const lost = made.filter((name) => !said.has(name));
  unseen ??= lost.length ? `The solid modeller gave no answer for ${lost.join(", ")}` : undefined;
  return { left: solidsWith(built.parts).filter((s) => !s.bought).map((s) => s.name), notBuilt, ...(unseen ? { unseen } : {}) }; // a bought part is not made, so nothing of it is left out
}

/**
 * What the modeller says of a design, for whoever builds and checks it next. left: the solids its shop files leave out,
 * measured and checked on the way, so that build knows their weights and what they hit; a Combine that does not work uses
 * nothing up, and only the kernel knows. notBuilt: each step that is broken or waits, as the screen's timeline marks it. A
 * design with no solid is not sent to the modeller. One that will not build gives neither: whoever checks it says why. With
 * no modeller its solids are still named, not weighed and not checked.
 */
export async function lookOver(input: Design): Promise<Look> {
  const seen = await look(input);
  if (seen.unseen?.startsWith(MODELLER_FAILED)) console.error(seen.unseen);
  return seen;
}
/** Only the solids left out. */
export const solidsLeftOut = async (input: Design): Promise<string[]> => (await lookOver(input)).left;

/** Each step that is not built, a line for each, in the words of the screen's timeline. */
export const stuckLines = (stuck: readonly StepInfo[]): string[] => stuck.map((s) => `    "${s.name}" ${s.state === "waits" ? "" : "does not build: "}${s.why!.replace(/\.$/, "")}.`);
/** "2 steps are not built." */
export const stuckText = (stuck: readonly StepInfo[]): string => `${stuck.length} step${stuck.length === 1 ? " is" : "s are"} not built.`;

/**
 * The one check before anything goes out of a design (shop files, a price, a picture, an approval), after core has read it:
 * checkDesign refuses a step the list knows is not built, and this one a step only the modeller knows. Asked before anything
 * is written. Gives the solids the shop files leave out.
 */
export async function onlyIfBuilt(design: Design): Promise<string[]> {
  const { left, notBuilt, unseen } = await look(design), name = `${design.item} ${design.version}`;
  if (unseen) throw new Refusal(`${name} was not looked at, so it may have steps that are not built. ${unseen.replace(/\.$/, "")}. Nothing was written.`);
  if (notBuilt.length) throw new Refusal([`${name} is not finished: ${stuckText(notBuilt)} Nothing was written.`, ...stuckLines(notBuilt)].join("\n"));
  return left;
}

const upTo = (o: { design?: unknown; marker?: unknown }) => { const source = checkKept(o.design); return { source, design: o.marker === undefined ? source : rollBack(source, Number(o.marker)) }; };

/** What one question to the modeller is. */
export type Ask = { design?: unknown; marker?: unknown; /** Send the faces, edges and corners of each solid too. */ faces?: unknown };
/** What one look gives: the answer, and what to remember of the design it was asked about (left out when there is nothing). */
export interface Looked { answer: SolidsAnswer; measures?: SolidMeasure[] }

// The second thread can end two looks in the other order (step 2.37). What a look found is remembered when it ends, and then
// what each look asked after it had found is remembered over it again: the memory reads as if they had ended as asked.
let asked = 0;
const under = new Set<number>(); // the numbers of the looks not ended, oldest first
// shortcut: each look that ends while an older one is under way is held until that one ends, MODELLER.seconds at most; keep
// only the newest of each design if that ever weighs.
let later: { n: number; keep(): void }[] = []; // in the order asked
function turn(): (keep?: () => void) => void {
  const n = ++asked;
  under.add(n);
  return (keep) => {
    under.delete(n);
    if (keep) {
      const at = later.findIndex((l) => l.n > n);
      later.splice(at < 0 ? later.length : at, 0, { n, keep });
      for (const l of later) if (l.n >= n) l.keep();
    }
    const [oldest = Infinity] = under;
    later = later.filter((l) => l.n > oldest); // the others have no older look left that could write over them
  };
}

/**
 * Modelled solids and supported folded sheet parts, built to the marker if one is given. A failure takes away what an earlier
 * look at the same steps found. gone: the one who asks has stopped waiting, so the question is dropped, and forgets nothing.
 */
export async function solidsOf(o: Ask, gone?: AbortSignal): Promise<SolidsAnswer> {
  if (o.faces !== undefined && typeof o.faces !== "boolean") throw new Refusal('Whether to send the faces ("faces") is true or false. Nothing was worked out.');
  const ended = turn();
  let keep: (() => void) | undefined;
  const { key } = activeRules(); // the set the question goes with, and what it builds: what is known of a solid is kept for each set
  let parts: ReturnType<typeof buildAround>["parts"] | undefined;
  try { ({ parts } = buildAround(upTo(o).design)); } catch { /* it does not build, so nothing was kept of it: the look says why */ }
  const remember = (measures?: SolidMeasure[]) => { if (parts) { const p = parts; keep = () => rememberSolids(p, measures, key); } };
  try {
    if (!beside()) return (await modelled(o)).answer;
    // The threads take the questions in the order asked. Each answer is remembered here as it arrives: of two looks at the same
    // design, the one that was asked last is the one remembered.
    const { answer, measures } = await askBeside<Looked>("solids", { design: o.design, marker: o.marker, faces: o.faces }, gone);
    // Other shop rules can go on while a question is under way: what the old ones found is not remembered, nor does an older look stand.
    if (measures) remember(activeRules().key === key ? measures : undefined);
    return answer;
  } catch (e) {
    if (!(e instanceof Dropped)) remember();
    throw e;
  } finally { ended(keep); }
}

/** One mesh of the bodies of a part. */
function meshOf(bodies: readonly ShapeMesh[]): { positions: number[]; indices: number[] } {
  const positions: number[] = [], indices: number[] = [];
  for (const { vertices, triangles } of bodies) {
    const from = positions.length / 3; // CAD: three numbers a corner
    for (const x of vertices) positions.push(x);
    for (const i of triangles) indices.push(i + from);
  }
  return { positions, indices };
}

type Kernel = ReturnType<typeof getOC>;
type FacesOf = typeof import("@gerarden-cad/brep/faces").facesOf;
function unread(name: string, e: unknown): { noFaces: string } {
  console.error(`Ivaldi CAD server: the faces of ${name} could not be read: ${(e as Error)?.message ?? String(e)}`);
  return { noFaces: `The faces of ${name} could not be read, so none of them can be picked. Nothing else about it is changed by that.` };
}

/**
 * The skin of one part, each face with its triangles. The mesh comes in groups that say which of the body's own faces each is of,
 * by its number: it leaves out a face with no triangles and gives one it meets twice two groups, so their order says nothing. It is
 * all there or not at all, and nothing else of the answer hangs on it.
 */
function skinOf(facesOf: FacesOf, name: string, part: BuiltSolid, mesh: ShapeMesh | undefined, drawn: readonly DrawnStep[]): SentSkin | { noFaces: string } {
  if (!mesh) return { noFaces: `${name} is not built, so it has no faces yet.` };
  try {
    const { own, faces, ...rest } = facesOf(part, drawn), runs = faces.map((): [number, number][] => []);
    const at = new Map(part.body!.faces.map((f, i) => [f.hashCode, own[i]!])); // read here: the numbers are new with every build, and the same part gives the same skin
    if (at.size !== own.length) throw new Error("two of its faces have one number");
    let next = 0; // every triangle once, and whole
    for (const { start, count, faceId } of [...mesh.faceGroups].sort((a, b) => a.start - b.start)) {
      const face = at.get(faceId);
      if (face === undefined || start !== next || count % 3) throw new Error(`the mesh has a group ${faceId} of ${count} from ${start}, after ${next}`); // CAD: three corners a triangle
      runs[face]!.push([start / 3, count / 3]); // CAD: three corners a triangle
      next += count;
    }
    if (next !== mesh.triangles.length) throw new Error(`the mesh has ${mesh.triangles.length} corners of triangles and its groups ${next}`);
    return { faces: faces.map((f, i) => ({ ...f, triangles: runs[i]! })), ...rest };
  } catch (e) { return unread(name, e); }
}

/** How far the corners and edges of a bought part may be off its faces. Sound files are under 0.00001; two corners a few thousandths off, one each way, are 0.006 apart. */
const LOOSEST = 0.01; // CAD: inches

/** How far off its faces the loosest corner or edge of a body is, in inches: the modeller takes a file where they do not meet, makes them as loose as they are wrong, and calls it sound. */
function looseness({ TopExp_Explorer, TopAbs_ShapeEnum: kind, TopoDS, BRep_Tool }: Kernel, { wrapped }: Shape3D): number {
  let most = 0;
  for (const [what, read] of [[kind.TopAbs_VERTEX, (s: Shape3D["wrapped"]) => BRep_Tool.Tolerance(TopoDS.Vertex(s))], [kind.TopAbs_EDGE, (s: Shape3D["wrapped"]) => BRep_Tool.Tolerance(TopoDS.Edge(s))]] as const) {
    const at = new TopExp_Explorer(wrapped, what, kind.TopAbs_SHAPE);
    for (; at.More(); at.Next()) most = Math.max(most, read(at.Current())); // no number stays no number
    at.delete();
  }
  return most;
}

/** The skin of a bought part: that of each of its bodies in turn, on the one mesh meshOf makes of them. It has no steps, so every name in it is loose. bad: what is wrong with its surface, as the checks have it: then what is out of it, or an edge with one side, cannot be told. */
function boughtSkin(facesOf: FacesOf, oc: Kernel, name: string, bad: string | undefined, bodies: readonly { shape: Shape3D; mesh: ShapeMesh }[]): SentSkin | { noFaces: string } {
  const fault = (what: string) => ({ noFaces: `The file of ${name} has a fault (${what}), so its faces cannot be trusted and none of them can be picked.` });
  if (bad) return fault(bad);
  try {
    const all: SentSkin = { faces: [], edges: [], curves: [], corners: [] };
    let from = 0;
    for (const [i, { shape, mesh }] of bodies.entries()) {
      if (!(looseness(oc, shape) <= LOOSEST)) return fault("its corners and edges do not lie on its faces");
      const one = skinOf(facesOf, name, { steps: [], body: shape, ...(bodies.length > 1 ? { nth: i + 1 } : {}) }, mesh, []);
      if ("noFaces" in one) return one; // some of its faces are never sent as if they were all
      for (const f of one.faces) all.faces.push({ ...f, triangles: f.triangles.map(([first, count]) => [first + from, count]) });
      for (const e of one.edges) all.edges.push(e);
      for (const c of one.curves) all.curves.push(c);
      for (const c of one.corners) all.corners.push(c);
      from += mesh.triangles.length / 3; // CAD: three corners a triangle
    }
    return all;
  } catch (e) { return unread(name, e); }
}

/** A step that is off keeps its formulas in the list. The modeller tries a turned off join to see whether a later step waits on it, so it needs the numbers; one with none to give stays as it is. */
function sized(design: Design, step: DrawnStep): DrawnStep {
  try { return resolveSizes({ ...design, drawn: [step] }).design.drawn![0]!; } catch (e) { if (e instanceof Refusal) return step; throw e; }
}

/** The modeller's own work, in whichever program or thread asks. stop: throws when nobody waits for the answer any more. */
export async function modelled(o: Ask, stop: () => void = () => {}): Promise<Looked> {
  const brep = await import("@gerarden-cad/brep");
  const { stepWords } = await import("./timeline.ts");
  const { checkSolids } = await import("./solid-checks.ts"); // it loads the kernel, as brep does
  const { flatOf } = await import("@gerarden-cad/shop");
  const facesOf = o.faces ? (await import("@gerarden-cad/brep/faces")).facesOf : undefined;
  const { getOC } = await import("replicad");
  const { source, design } = upTo(o);
  const { infos, drawn: list } = walk(design);
  let drawn = list.map((step) => (step.off ? sized(design, step) : step));
  const built = drawn; // as a build takes them, before the preview sizing below
  // Keep preview sizing across rollback, with only active consumers at the marker driving the solve. A hole that does not
  // build sizes nothing, so the steps that build are all that decides the shape of a design that is not rolled back.
  if ((design === source ? built : walk(source).drawn).some((step) => (step.kind === "hole" || step.kind === "shell") && !step.off)) {
    const { solveSolidPreviewSketches } = await import("@gerarden-cad/solver");
    drawn = await solveSolidPreviewSketches(drawn);
  }
  await brep.initKernel();
  const { boughtShapes, readAll } = await import("./bought.ts"), bought = activeBought(built), files = await readAll(bought);
  stop();
  // Nothing waits from here to rememberSolids: of two looks at once in one program, the one that ends last looked last.
  const replayed = Array.from(brep.replayDrawn(drawn));
  let around: ReturnType<typeof buildAround> | undefined;
  try { around = buildAround(design); } catch (e) { // the parts beside the solids are refused: the solids still show, and nothing says they are checked
    if (!(e instanceof Refusal) || drawn.some((step) => step.kind === "flange" && !step.off)) throw e;
  }
  const measures: SolidMeasure[] = [], ready: Modelled[] = [];
  const solids: SolidOut[] = replayed.map(([name, r]) => {
    stop();
    // The screen's timeline, the lists and the commands all give a step these words. One that waits names what stopped the part, once
    // however long the chain. The modeller calls every step the list left out turned off, and the list knows which only waits.
    const rows = (list: typeof r.steps) => {
      const stop = list.find((s) => s.status !== "ok"), left = infos.find((i) => stop?.message === waitsWords(i.name, "off"));
      const waits = stop?.status === "broken" ? { message: `${waitsWords(stop.feature.sourceName, "broken")}: ${stop.message}`, waitsOn: stop.feature.sourceName }
        : left && { message: waitsWords(left.name, left.state), waitsOn: left.name };
      return list.map((s): History["steps"][number] => ({ sourceName: s.feature.sourceName, words: stepWords(s.feature), status: s.status, ...(s.status === "skipped" && waits ? waits : s.message ? { message: s.message } : {}) }));
    };
    const steps = rows(r.steps);
    const consumed = r.consumed?.map((h) => ({ name: h.name, steps: rows(h.steps) }));
    const material = materialOf(built.find((d) => d.name === name));
    const m = r.body && brep.measure(r.body), mesh = r.body?.mesh(SCREEN_MESH);
    // A Combine that fails leaves both solids whole, so each still counts, but the one it was to change is not as drawn, nor is one with a refused step of a part it used up; any other step missing makes it another piece than was drawn.
    const missed = steps.find((s, i) => s.status !== "ok" && r.steps[i]!.feature.op !== "combine"), apart = [...steps, ...(consumed ?? []).flatMap((h) => h.steps)].find((s) => s.status !== "ok");
    const said = (s: typeof missed) => s && `${s.sourceName} ${s.status === "skipped" ? "" : "does not build: "}${s.message}`;
    const unbuilt = said(missed);
    // The shop run's own answer, asked of the run's own code: what it cuts on the laser, and else how its lists say it is made.
    let made = howMade(name, built);
    if (r.body && m) try { const flat = flatOf(r.body, { name, material, volume: m.volume }); if (typeof flat !== "string") made = `laser, ${flat.label}`; }
    catch { made = "not known"; } // the run would stop on it, so nothing is decided, and the view still shows it
    // Used up only by a Combine that built. Any other solid with no answer of its own is missing, and reads as not checked.
    const joined = new Set([...r.steps, ...(r.consumed ?? []).flatMap((h) => h.steps)].flatMap((s) => (s.status === "ok" && s.feature.op === "combine" ? [s.feature.tool] : [])));
    const measure: SolidMeasure = { name, unbuilt, volume: m?.volume ?? null, box: m ? [...m.box] as unknown as Box : null, made, used: (r.consumed ?? []).map((h) => h.name).filter((n) => joined.has(n)) };
    measures.push(measure);
    // A tool a Combine used up is part of the shape too, so its steps are in the key.
    if (r.body && !unbuilt) ready.push({ name, left: said(apart), shape: r.body, key: JSON.stringify([r.steps, ...(r.consumed ?? []).map((h) => h.steps)].map((list) => list.map((s) => s.feature))) });
    const { weightLb, why } = solidPart(name, material, { ...measure, unbuilt: undefined }); // of the mesh, as its volume is
    return { name, mesh: { id: `solid:${name}`, positions: mesh?.vertices ?? [], indices: mesh?.triangles ?? [] }, volume: m?.volume ?? 0, material, weightLb, made: unbuilt ? "not known" : made, ...(why ? { why } : {}), ...(unbuilt ? { unbuilt } : {}), box: m ? [...m.box] : [], steps, ...(consumed ? { consumed } : {}), ...(facesOf ? skinOf(facesOf, name, r, mesh, drawn) : {}) };
  });
  // One whose file is missing, was changed or cannot be read is named with the reason, and the rest is as it was.
  for (const step of bought) {
    stop();
    const { name } = step, m: SolidMeasure = { name, volume: null, box: null, made: "bought" };
    let mesh = { positions: [] as number[], indices: [] as number[] }, bodies: { shape: Shape3D; mesh: ShapeMesh }[] = [];
    try {
      const { shapes, box, volume, bad } = boughtShapes(step, files.get(name)!);
      Object.assign(m, { box, bad, volume: bad ? null : volume });
      ready.push(...shapes.map((shape, i) => ({ name, shape, key: JSON.stringify([step.file.sha256, step.file.unit, step.turn, step.at, i]), bought: { bad } })));
      bodies = shapes.map((shape) => ({ shape, mesh: shape.mesh(SCREEN_MESH) }));
      mesh = meshOf(bodies.map((b) => b.mesh));
    } catch (e) { if (!(e instanceof Refusal)) throw e; m.unbuilt = e.message; }
    const skin = facesOf && (m.unbuilt ? skinOf(facesOf, name, { steps: [], body: null }, undefined, []) : boughtSkin(facesOf, getOC(), name, m.bad, bodies)); // out here, so nothing that goes wrong in it takes the part with it
    measures.push(m);
    const { material, weightLb, why } = solidPart(name, materialOf(step), m, step);
    solids.push({ name, mesh: { id: `solid:${name}`, ...mesh }, volume: m.volume ?? 0, material: step.weight === undefined ? material : "as typed", weightLb, made: "bought", ...(why ? { why } : {}), ...(m.unbuilt ? { unbuilt: m.unbuilt } : {}), box: [...m.box ?? []], steps: [], ...skin });
  }
  let checks: AboutCheck[] | undefined, remember: SolidMeasure[] | undefined;
  if (around && (activeSolids(built).length || bought.length)) {
    const found = checkSolids(ready, around.parts, stop);
    for (const m of measures) { const check = found.get(m.name); if (check && !m.bad) m.check = check; }
    if (design === source) rememberSolids(around.parts, remember = measures); // a rolled back preview may be sized by a step after the marker
    const listed = solidsMeasured(built, measures), { why } = solidsNotChecked(listed);
    for (const s of solids) if (Object.hasOwn(why, s.name)) s.notChecked = why[s.name]!;
    checks = [...checksAbout(around.parts, intentOf(around.design), listed), ...stepChecks(asModelled(around.steps, saidOf(solids)))];
  }
  if (drawn.some((step) => step.kind === "flange" && !step.off)) {
    for (const part of around!.parts) {
      stop();
      if (part.shape !== "sheet" || !part.sheetMetal) continue;
      try {
        const body = brep.foldedSolid(part.sheetMetal.geom);
        const mesh = body.mesh(SCREEN_MESH);
        const positions: number[] = [];
        for (let i = 0; i < mesh.vertices.length; i += 3) { // CAD: one XYZ triplet per mesh vertex
          positions.push(...toWorld(part.place, [mesh.vertices[i]!, mesh.vertices[i + 1]!, mesh.vertices[i + 2]!]));
        }
        const volume = brep.volumeOf(body);
        solids.push({ name: part.where, mesh: { id: part.id, positions, indices: mesh.triangles },
          volume, material: "steel", weightLb: volume * v("STEEL_DENSITY"), box: meshBox({ positions }), steps: [], ...(facesOf ? skinOf(facesOf, part.where, { steps: [], body, bent: part }, mesh, drawn) : {}) });
      } catch (error) {
        // A folded solid that STEP cannot build also has no folded preview.
        if (!(error instanceof Refusal)) throw error;
      }
    }
  }
  return { answer: { solids, ...(checks ? { checks: checks.map(({ about, ...c }) => c), about: checks.map((c) => c.about ?? []) } : {}) }, ...(remember ? { measures: remember } : {}) };
}
