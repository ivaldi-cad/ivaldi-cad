// WORKLIST C1 to C4: the modelled parts in the 3D view and their editing tools. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { shellBoxLengths, type DrawnShell } from "@gerarden-cad/core/drawn";
import type { Drawn, DrawnCombine, DrawnChamfer, DrawnExtrude, DrawnFillet, DrawnHoleStep, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { Check } from "@gerarden-cad/geom";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction, PrecisionRefusal } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { inches } from "../boxes.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";

export interface Modelled extends History { volume: number; box: number[]; material: string; weightLb: number | null; why?: string; made?: string; unbuilt?: string; notChecked?: string; mesh: Shown["mesh"]; consumed?: History[] }
interface History { name: string; steps: { sourceName: string; words: string; status: string; message?: string }[] }
const ASSEMBLY = "Modelled";
// Folded meshes replace an existing drawn part; replayed solids own their own viewer ID.
export const isModelled = (part: Modelled) => part.mesh.id.startsWith("solid:");
const SOLIDS_BUSY_STATUS = 429; // CAD: HTTP status returned while the server is building another solid
const SOLIDS_RETRY_LIMIT = 7; // CAD: cap on retries for one preview request
const SOLIDS_RETRY_INITIAL_MS = 250; // CAD: first retry delay in milliseconds
const SOLIDS_RETRY_MAX_MS = 1000; // CAD: maximum delay between retries in milliseconds
export type SolidStep = DrawnExtrude | DrawnRevolve | DrawnHoleStep;
type EdgeStep = DrawnFillet | DrawnChamfer;
type Feature = SolidStep | EdgeStep | DrawnShell;
export type ReplayStep = Feature | DrawnCombine;
export const solidLabel = { combine: "Combine", extrude: "Extrude", revolve: "Revolve", hole: "Hole", fillet: "Fillet", chamfer: "Chamfer", shell: "Shell" } as const;
export const isSolid = (step: DrawnStep): step is SolidStep => step.kind === "extrude" || step.kind === "revolve" || step.kind === "hole";
export const isEdgeStep = (step: DrawnStep): step is EdgeStep => step.kind === "fillet" || step.kind === "chamfer";
export const isBoxStep = (step: DrawnStep): step is EdgeStep | DrawnShell => isEdgeStep(step) || step.kind === "shell";
export const isReplayStep = (step: DrawnStep): step is ReplayStep => isSolid(step) || isBoxStep(step) || step.kind === "combine";
const isNewPart = (step: DrawnStep): step is DrawnExtrude | DrawnRevolve =>
  (step.kind === "extrude" || step.kind === "revolve") && !step.off && (step.op ?? "new") === "new";
const hasCircles = (sketch: DrawnSketch) => Object.values(sketch.items).some((item) => "circle" in item && !item.construction);

const targetOf = (s: ReplayStep) =>
  (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new" ? s.name : s.into;

export function solidResult(steps: readonly DrawnStep[], parts: readonly Modelled[], step: ReplayStep) {
  if (step.off || !steps.includes(step)) return undefined;
  const target = targetOf(step);
  const matches = parts.filter(isModelled).flatMap((part) => [part, ...(part.consumed ?? [])]).filter((part) => part.name === target);
  const rows = matches[0]?.steps;
  if (matches.length !== 1 || !Array.isArray(rows)) return undefined;
  // Confirm the complete set for this target before using any of its statuses.
  const expected = new Set(steps.filter((s) => isReplayStep(s) && !s.off && targetOf(s) === target).map((s) => s.name));
  for (const row of rows) {
    if (!expected.delete(row?.sourceName)) return undefined;
  }
  if (expected.size) return undefined;
  return rows.find((row) => row.sourceName === step.name);
}

/** Where a new step goes: before the step called `name`, or at the end. */
const placeBefore = (drawn: readonly DrawnStep[], name: string | undefined) => {
  const at = drawn.findIndex((d) => d.name === name);
  return at < 0 ? drawn.length : at;
};

/** Put an edited feature back in the same place so the steps that depend on it still follow it; a new one goes in before the step called `newBefore`. */
function applyPreview(drawn: readonly DrawnStep[], step: ReplayStep, newBefore: string | undefined): DrawnStep[] {
  const at = drawn.findIndex((d) => d.kind === step.kind && d.name === step.name);
  return at < 0 ? drawn.toSpliced(placeBefore(drawn, newBefore), 0, step) : drawn.with(at, step);
}

type Replay = { request: string; source: object; restoring: boolean };
/** checks: the whole design's, the solids in them, as the server worked them out (step 2.8c). */
type ReplayAnswer = { replay: Replay; parts: Modelled[]; error: string; checks?: Check[] | undefined };

export function useSolids(design: { drawn?: DrawnStep[] } | undefined, marker: number | undefined, preview: ReplayStep | null, source: object, committedDrawn: Drawn[], newBefore: string | undefined) {
  const drawn = design?.drawn ?? [];
  const sent = preview ? { ...design, drawn: applyPreview(drawn, preview, newBefore) } : design;
  const [invalidHole, setInvalidHole] = useState<DrawnHoleStep | null>(null);
  const blocked = !!preview && preview === invalidHole;
  const invalidWall = preview?.kind === "shell" && !(preview.thickness > 0);
  const request = !blocked && !invalidWall && sent && (preview || drawn.some((step, i) =>
    isReplayStep(step) || (step.kind === "bought" && !step.off) || (step.kind === "flange" && !step.off && (marker === undefined || i < marker))))
    ? JSON.stringify({ design: sent, ...(marker !== undefined && !preview ? { marker } : {}) }) : "";
  const [got, setGot] = useState<ReplayAnswer | null>(null);
  const checked = useRef<{ source: object; answer: ReplayAnswer } | null>(null);
  const accepted = useRef<{ drawn: Drawn[]; answer: ReplayAnswer } | null>(null);
  const savedFrom = useRef<{ drawn: Drawn[]; source: object } | null>(null);
  const active = useRef<Replay | null>(null);
  const restoreOnClose = useRef(false);
  const restoring = !preview && restoreOnClose.current;
  const protectedPreview = !!preview && (isBoxStep(preview) || preview.kind === "combine" || (preview.kind === "hole" && (!!preview.copies || !!preview.mirror || blocked)));
  restoreOnClose.current = protectedPreview;
  // Keep the viewport request keyed by its bytes. Track the source revision
  // separately so an identical payload alone cannot confirm a Timeline row.
  if (active.current?.request !== request) {
    const saved = checked.current;
    active.current = { request, source, restoring };
    // Cancel restores a checked answer for the exact committed payload.
    if (restoring && saved?.source === source && saved.answer.replay.request === request && !saved.answer.error) {
      checked.current = { source, answer: { ...saved.answer, replay: active.current } };
    }
  }
  const replay = active.current;
  const answer = got?.replay === replay ? got : checked.current?.answer.replay === replay ? checked.current.answer : null;
  const verifiedPreview = !!preview && !!answer && !answer.error
    && (replay.source === source || (checked.current?.source === source && checked.current.answer === answer));
  const acceptPreview = (next: Drawn[]) => {
    if (answer && verifiedPreview) {
      accepted.current = { drawn: next, answer };
    }
  };
  if (accepted.current) {
    const { drawn: next, answer } = accepted.current;
    accepted.current = null;
    // OK supplied this exact drawn list. The full request also verifies the
    // rest of the design and the effective rollback marker.
    if (!preview && next === committedDrawn && answer.replay === replay) checked.current = { source, answer };
  }
  const committedRequest = preview && design ? JSON.stringify({ design, ...(marker !== undefined ? { marker } : {}) }) : request;
  // A save makes a new source of the same bytes, and nothing is asked again. What was asked of the design it was saved from
  // goes along, answered or not yet, and only while every byte of it is the saved version's.
  if (savedFrom.current) {
    const { drawn: next, source: from } = savedFrom.current;
    savedFrom.current = null;
    if (next === committedDrawn) {
      if (replay.source === from) replay.source = source;
      if (checked.current?.source === from && checked.current.answer.replay.request === committedRequest) checked.current = { source, answer: checked.current.answer };
    }
  }
  const acceptSaved = (next: Drawn[]) => { savedFrom.current = { drawn: next, source }; };
  // An unchanged preview can become the committed answer when its exact bytes
  // still match after closing. The marker only enters the committed payload.
  if (!preview && got?.replay === replay && replay.source === source) {
    checked.current = { source, answer: got };
  }
  useEffect(() => {
    if (!request || checked.current?.answer.replay === replay) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retries = 0;
    const finish = (parts: Modelled[], error: string, checks?: Check[]) => {
      if (signal.aborted || active.current !== replay) return;
      setGot({ replay, parts, error, checks });
    };
    const build = async () => {
      try {
        const r = await fetch("/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: request, signal });
        const a = (await r.json()) as { ok: boolean; solids?: Modelled[]; checks?: Check[]; refusal?: string };
        if (signal.aborted) return;
        // The server can still be building a superseded request after the browser aborts it.
        if (r.status === SOLIDS_BUSY_STATUS && retries < SOLIDS_RETRY_LIMIT) {
          timer = setTimeout(build, Math.min(SOLIDS_RETRY_INITIAL_MS * 2 ** retries, SOLIDS_RETRY_MAX_MS));
          retries++;
          return;
        }
        if (a.ok) finish(a.solids ?? [], "", a.checks);
        else finish([], a.refusal ?? "The solids were refused.");
      } catch {
        finish([], "The solids could not be built: the app's server did not answer.");
      }
    };
    let timer = setTimeout(build, 200); // CAD: pause in ms, so typing a distance asks once
    return () => { clearTimeout(timer); controller.abort(); };
  }, [replay]);
  // One array per answer, so the view is redrawn when the solids change and not on every render.
  const current = request !== "" ? answer : null;
  const saved = checked.current?.source === source ? checked.current.answer : null;
  const committed = saved?.replay.request === committedRequest ? saved : null;
  // A broken Row or Mirror can return a partial replay. Never display that as the edited body.
  const refusedPattern = preview?.kind === "hole" && (preview.copies || preview.mirror) && current &&
    solidResult(sent?.drawn ?? [], current.parts, preview)?.status !== "ok";
  // A Combine must confirm its own step and consume exactly the chosen tool.
  // A failed replay can return HTTP success with broken rows and partial meshes.
  const combine = preview?.kind === "combine" ? preview : null;
  // The choices come from the steps before it: its own place when it is edited, else the marker. Reopening a step clears
  // the marker, so no replay is confirmed then, and a refused design has none: the earlier steps are taken as built, and the preview refuses a wrong pick.
  const combineChoices = useMemo(() => {
    const at = combine ? drawn.findIndex((s) => s.kind === "combine" && s.name === combine.name) : -1;
    const steps = marker === undefined ? drawn : drawn.slice(0, marker);
    return combineTargets(at < 0 ? steps : drawn.slice(0, at), steps, committed?.error ? undefined : committed?.parts);
  }, [drawn, committed, marker, combine?.name]);
  const steps = sent?.drawn ?? [];
  const tool = combine && steps.find((step) => step.name === combine.tool);
  const combined = combine && current ? solidResult(steps, current.parts, combine) : undefined;
  // The solid that ends up holding the result: the target, or the one a later step made it part of.
  const holder = combine && current?.parts.find((part) => isModelled(part) && [part, ...(part.consumed ?? [])].some((h) => h.name === combine.into));
  const combineOK = !!(holder && holder.mesh.indices?.length && verifiedPreview && current && combine && tool && isReplayStep(tool) && combined?.status === "ok"
    && solidResult(steps, current.parts, tool)?.status === "ok"
    && !current.parts.some((part) => isModelled(part) && part.name === combine.tool));
  const combineError = combine && !combineOK && current ? current.error || combined?.message || "The new Combine result could not be checked." : "";
  // Keep the last committed mesh while a preview builds or is refused.
  const refusedShell = preview?.kind === "shell" && (!verifiedPreview ||
    solidResult(sent?.drawn ?? [], current?.parts ?? [], preview)?.status !== "ok");
  const displayed = refusedShell || (protectedPreview && (!current || current.error || refusedPattern || combineError)) || (replay.restoring && !current)
    ? saved : current;
  const displayedParts = useMemo(() => displayed?.parts.filter(isModelled), [displayed]);
  const shown = useMemo<Shown[]>(() => displayedParts ? displayedParts.filter((p) => p.mesh.indices.length > 0).map((p) => ({ mesh: p.mesh, look: "raw", assembly: ASSEMBLY })) : [], [displayedParts]);
  const folded = useMemo(() => current?.parts.filter((part) => !isModelled(part) && part.mesh.indices.length > 0), [current]);
  const unverified = !preview && got?.replay === replay && !committed;
  return { combineChoices, combineOK, combineError, parts: displayedParts ?? [], previewParts: current?.parts ?? [], error: current?.error ?? "", pending: !!request && !current, shown, folded, committed, unverified, verifiedPreview, acceptPreview, acceptSaved, setInvalidHole };
}

const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
const AXES = [["y", "Its up axis (y)"], ["x", "Its across axis (x)"]] as const;
const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

const COMBINES = [["join", "Join"], ["cut", "Cut"], ["intersect", "Intersect"]] as const;

const DIST = "The distance is how far it is pushed, in inches, more than 0.", TURN = "The angle is how far it turns, in degrees, more than 0 and at most 360.";
const DEPTH = `Enter a depth greater than 0 and at most ${FARTHEST} inches, or type through.`;
const EDGE_AXES = ["X", "Y", "Z"] as const;
const MAX_ROW = 32; // CAD: checkDrillRow bounds the total number of holes including the seed
const BOX_INITIAL_SIZE = 0.125; // CAD: initial dialog value in inches, subject to replay for the chosen box
const BOX_HELP = "Choose an earlier new solid. The selected group includes all straight edges parallel to the given world axis on a rectangular box.";
const SHELL_HELP = "Choose an unmodified rectangular extrusion aligned with the world axes. Remove one face and thicken the remaining walls inward.";
function shellTargets(before: readonly DrawnStep[], replay: readonly DrawnStep[], parts: readonly Modelled[] | undefined) {
  return before.filter((s): s is DrawnExtrude => {
    if (!isNewPart(s) || s.kind !== "extrude" || before.some(d => !d.off && "into" in d && d.into === s.name)) return false;
    // Only a successful earlier Join consumes its tool. Check the complete replay
    // history, but never use a later Join to decide eligibility at an edited Shell.
    for (const step of before) {
      if (step.kind !== "combine" || step.off || step.tool !== s.name) continue;
      if (!parts || solidResult(replay, parts, s)?.status !== "ok") return false;
      const status = solidResult(replay, parts, step)?.status;
      if (status !== "broken" && status !== "skipped") return false;
    }
    try { shellBoxLengths(s.name, s, before); return true; } catch { return false; }
  });
}

/** The parts a Combine can use: made before it, and not used up by an earlier Combine. Without replay results every step is taken as built. */
function combineTargets(before: readonly DrawnStep[], replay: readonly DrawnStep[], parts: readonly Modelled[] | undefined): string[] {
  const status = (step: ReplayStep) => parts ? solidResult(replay, parts, step)?.status : "ok";
  return before.filter(isNewPart).filter((part) => before.every((step) => {
    if (step.off || !isReplayStep(step)) return true;
    if (step.kind === "combine" && step.tool === part.name) return status(step) === "broken" || status(step) === "skipped";
    return targetOf(step) !== part.name || status(step) === "ok";
  })).map((part) => part.name);
}

export function SolidTool({ c, kind }: { c: Ctx; kind: ReplayStep["kind"] }) {
  const { drawn, drawHeld, openSolid, preview, sketches } = c;
  const hole = kind === "hole";
  const edges = kind === "fillet" || kind === "chamfer";
  // Opening a new Shell clears rollback, so a shortened replay cannot verify its tools.
  const parts = c.rolled === undefined ? c.modelled.committed?.parts : undefined;
  // A new step goes in at the marker, so it can only use the steps before it.
  const before = useMemo(() => drawn.slice(0, c.rolled ?? drawn.length), [drawn, c.rolled]);
  const boxes = useMemo(() => kind === "shell" ? shellTargets(before, drawn, parts) : [], [kind, before, drawn, parts]);
  const target = kind === "shell" ? boxes.at(-1) : hole || edges ? before.filter(isNewPart).at(-1) : undefined;
  const label = solidLabel[kind];
  const sketch = sketches.filter((s) => !s.off && before.includes(s as never) && (!hole || hasCircles(s))).at(-1);
  const title = kind === "combine" ? "Join, cut or intersect two solids" : kind === "shell" ? SHELL_HELP : edges ? BOX_HELP : hole ? (!target ? "Make a new extrude or revolve to drill" : !sketch ? "Draw circles in a sketch to place and size the holes" : "Drill the sketch circles into a part")
    : kind === "revolve" ? "Turn a sketch about its axis: new part, join or cut" : "Push a sketch into a solid: new part, join or cut";
  const open = () => {
    let n = 1;
    while (drawn.some((s) => s.name.toLowerCase() === `${kind} ${n}`)) n++;
    const name = `${label} ${n}`;
    if (kind === "combine") {
      const [into, tool] = c.modelled.combineChoices;
      if (!into || !tool) return;
      openSolid({ kind, name, into, tool, op: "join" });
      c.focusLater(() => document.querySelector("[data-combine-target]"));
      return;
    } else if (kind === "shell") {
      if (!target) return;
      c.setMarker(null);
      openSolid({ kind, name, into: target.name, open: { axis: "Z", side: "max" }, thickness: BOX_INITIAL_SIZE });
      return;
    }
    if (edges) {
      if (!target) return;
      c.setMarker(null);
      const step = { name, into: target.name, edges: { straightAxis: "X" as const } };
      openSolid(kind === "fillet" ? { ...step, kind, r: BOX_INITIAL_SIZE } : { ...step, kind, d: BOX_INITIAL_SIZE });
      return;
    }
    if (!sketch) return;
    const step = { name, sketch: sketch.name };
    if (kind === "hole") {
      if (target) openSolid({ ...step, kind, into: target.name, depth: "through" });
    } else if (kind === "revolve") openSolid({ ...step, kind, axis: "y" });
    else openSolid({ ...step, kind, distance: 1 });
  };
  return <button class="tool" {...{ [`data-${kind}`]: true }} disabled={drawHeld || (kind === "combine" ? !c.modelled.committed || !!c.modelled.committed.error || c.modelled.combineChoices.length < 2 : edges || kind === "shell" ? !target : !sketch || (hole && !target))} aria-expanded={preview?.kind === kind} title={title} onClick={open}><Icon name="plate" /><span>{label}</span></button>;
}

const rowDirections = {
  top: ["+X", "-X", "+Y", "-Y"],
  front: ["+X", "-X", "+Z", "-Z"],
  side: ["+Y", "-Y", "+Z", "-Z"],
};

function rowFields(step: DrawnHoleStep | null) {
  const row = step?.copies?.row;
  const vector = row?.step;
  const axis = Array.isArray(vector) && vector.filter(Boolean).length === 1 ? vector.findIndex(v => v !== 0) : -1;
  // Keep a saved diagonal intact. Its length alone cannot recover the signed components.
  const diagonal = Array.isArray(vector) && axis < 0 ? step : null;
  return { enabled: !!row, count: String(row?.n ?? 2), spacing: Array.isArray(vector) ? String(Math.hypot(...vector)) : "2",
    direction: axis < 0 ? "" : (vector![axis]! < 0 ? "-" : "+") + EDGE_AXES[axis], diagonal };
}

export function SolidDialog({ c, preview }: { c: Ctx; preview: ReplayStep }) {
  if (preview.kind !== "combine") return <FeatureDialog c={c} preview={preview} />;
  const { combineChoices: choices, combineOK, combineError, pending } = c.modelled;
  const { into, tool, op } = preview;
  const next = applyPreview(c.drawn as DrawnStep[], preview, c.solidBefore);
  const edited = c.drawn.some((step) => step.name === preview.name);
  const close = () => {
    c.setPreview(null);
    c.focusLater(() => edited ? stepButton(preview.name) : document.querySelector("[data-combine]"));
  };
  const ok = () => {
    if (!combineOK) return;
    c.acceptSolid(next as Drawn[]);
    close();
  };
  // Tolerant file opening can leave a reference that is not text, which a select cannot show.
  const listed = (value: unknown) => typeof value === "string" ? value : "";
  const options = (value: string) => <>
    {!choices.includes(value) && <option value={listed(value)} disabled selected>{partName(value)} (unavailable)</option>}
    {choices.map((name) => <option value={name}>{name}</option>)}
  </>;
  return <section class="solid-dialog" role="dialog" aria-label="Combine" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
    <header>Combine / {COMBINES.find(([v]) => v === op)?.[1]}</header>
    <label>Operation <select value={op} onChange={(e) => c.setPreview({ ...preview, op: e.currentTarget.value as DrawnCombine["op"] })}>
      {COMBINES.map(([v, l]) => <option value={v}>{l}</option>)}
    </select></label>
    <label>Target (keep) <select data-combine-target value={listed(into)} onChange={(e) => c.setPreview({ ...preview, into: e.currentTarget.value })}>{options(into)}</select></label>
    <label>Tool (consume) <select value={listed(tool)} onChange={(e) => c.setPreview({ ...preview, tool: e.currentTarget.value })}>{options(tool)}</select></label>
    <button onClick={() => c.setPreview({ ...preview, into: tool, tool: into })}>Swap target and tool</button>
    <p>{op === "cut" ? `${partName(into)} is kept, with the shape of ${partName(tool)} taken out of it.`
      : op === "intersect" ? `Only what the two share is kept, as ${partName(into)}.`
      : `The two become one part, ${partName(into)}.`} {partName(tool)} is used up.</p>
    {pending && <span role="status">Building preview...</span>}
    {combineError && <p class="refusal" role="alert">{combineError}</p>}
    <footer><button data-solid-ok disabled={!combineOK} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
  </section>;
}

const stepButton = (name: string) => [...document.querySelectorAll<HTMLButtonElement>(".timeline button[data-step]")].find((b) => b.dataset.step === name) ?? null;

function FeatureDialog({ c, preview }: { c: Ctx; preview: Feature }) {
  const shell = preview.kind === "shell", box = isBoxStep(preview), hole = preview.kind === "hole", turn = preview.kind === "revolve", Kind = solidLabel[preview.kind];
  const unitsLabel = shell ? "Wall thickness" : preview.kind === "fillet" ? "Radius" : hole ? "Depth" : turn ? "Angle" : "Distance";
  const { drawn, modelled, setPreview, acceptSolid, sketches } = c;
  const steps = drawn as DrawnStep[];
  const at = steps.findIndex((step) => step.name === preview.name);
  const before = steps.slice(0, at < 0 ? placeBefore(steps, c.solidBefore) : at);
  const profiles = sketches.filter((s) => !s.off && before.includes(s) && (!hole || hasCircles(s)));
  const next = applyPreview(steps, preview, c.solidBefore);
  const news = !shell ? before.filter(isNewPart)
    : modelled.committed && c.rolled === undefined ? shellTargets(before, steps, modelled.committed.parts)
    : shellTargets(before, next, modelled.verifiedPreview ? modelled.previewParts : undefined);
  const [text, setText] = useState(String(shell ? preview.thickness : preview.kind === "fillet" ? preview.r : preview.kind === "chamfer" ? preview.d : hole ? preview.depth : turn ? preview.angle ?? 360 : preview.distance));
  const [bad, setBad] = useState("");
  const [fields, setFields] = useState(() => rowFields(hole ? preview : null));
  const seed = hole && profiles.find(s => s.name === preview.sketch);
  const axes = seed ? rowDirections[seed.plane] : [];
  const single = seed && Object.values(seed.items).filter(item => "circle" in item && !item.construction).length === 1;
  const [reflection, setReflection] = useState(() => {
    const saved = hole ? preview.mirror : undefined;
    return { enabled: !!saved, axis: saved?.axis ?? "x", offset: String(saved?.at ?? ""), at: saved?.at };
  });
  const mirror = hole && reflection.enabled;
  const row = hole && fields.enabled;
  const diagonal = row && fields.diagonal;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const read = (t: string): number | null => {
    if (turn && t.includes('"')) return null;
    try { const d = inches(t); return Number.isFinite(d) && d > 0 && (!turn || d <= 360) ? d : null; } catch { return null; }
  };
  // Why a number with too many places was not taken; "" for anything else.
  const tooFine = (t: string) => { try { inches(t); } catch (e) { if (e instanceof PrecisionRefusal) return e.message; } return ""; };
  const badCount = (t: string) => !/^\d+$/.test(t.trim()) || Number(t) < 2 || Number(t) > MAX_ROW;
  const changeMirror = (patch: Partial<typeof reflection>) => {
    if (!hole || row) return;
    const draft = { ...reflection, ...patch };
    if (patch.offset !== undefined) {
      try { draft.at = inches(patch.offset); } catch { draft.at = undefined; }
    }
    setReflection(draft);
    const { mirror: _, ...base } = preview;
    if (!draft.enabled) {
      setBad("");
      setPreview(base);
      return;
    }
    if (draft.at === undefined || !Number.isFinite(draft.at)) {
      setBad(tooFine(draft.offset) || "Enter a signed offset in inches from the sketch origin. Zero is allowed.");
      modelled.setInvalidHole(base);
      setPreview(base);
      return;
    }
    setBad("");
    setPreview({ ...base, mirror: { axis: draft.axis, at: draft.at } });
  };
  const changeRow = (patch: Partial<typeof fields>) => {
    if (!hole || mirror) return;
    const draft = { ...fields, ...patch };
    if (draft.diagonal && (draft.diagonal.sketch !== preview.sketch || draft.diagonal.into !== preview.into)) draft.diagonal = null;
    if (!axes.includes(draft.direction)) draft.direction = axes[0] ?? "";
    setFields(draft);
    const { copies: _, ...base } = preview;
    if (!draft.enabled) {
      setBad("");
      setPreview(base);
      return;
    }
    if (draft.diagonal) {
      setPreview(draft.diagonal);
      return;
    }
    // A saved spacing left alone is not typed again, however many places it has.
    const saved = rowFields((steps[at] ?? null) as DrawnHoleStep | null).spacing;
    const n = Number(draft.count), spacing = draft.spacing === saved ? Number(draft.spacing) : read(draft.spacing);
    const direction = draft.direction;
    if (badCount(draft.count) || !spacing || spacing > FARTHEST) {
      setBad(badCount(draft.count)
        ? `Enter a whole count from 2 to ${MAX_ROW}, including the seed.`
        : tooFine(draft.spacing) || `Enter spacing greater than 0 and at most ${FARTHEST} inches.`);
      // Key the invalid draft to this dialog alone, never the saved Timeline object.
      modelled.setInvalidHole(base);
      setPreview(base);
      return;
    }
    const step: [number, number, number] = [0, 0, 0];
    step["XYZ".indexOf(direction[1]!)] = direction.startsWith("-") ? -spacing : spacing;
    setBad("");
    setPreview({ ...base, copies: { row: { n, step } } });
  };
  const changeUnits = (value: string) => {
    setText(value);
    const n = read(value);
    if (hole && value.trim().toLowerCase() === "through") {
      setBad("");
      setPreview({ ...preview, depth: "through" });
    } else if (n === null || ((box || hole) && n > FARTHEST)) {
      if (shell) setPreview({ ...preview, thickness: 0 });
      setBad(tooFine(value) || (box ? `Enter a ${unitsLabel.toLowerCase()} greater than 0 and at most ${FARTHEST} inches.` : hole ? DEPTH : turn ? TURN : DIST));
    } else {
      setBad("");
      setPreview(shell ? { ...preview, thickness: n } : preview.kind === "fillet" ? { ...preview, r: n } : preview.kind === "chamfer" ? { ...preview, d: n }
        : hole ? { ...preview, depth: n } : turn ? { ...preview, angle: n } : { ...preview, distance: n });
    }
  };
  const result = solidResult(next, modelled.previewParts, preview);
  const error = modelled.error || (result && result.status !== "ok" ? result.message || result.words : "")
    || (shell && !news.some(s => s.name === preview.into) ? "Choose an eligible rectangular extrusion." : "")
    || ((box || hole) && !modelled.pending && (!modelled.verifiedPreview || !result) ? `The build result for this ${hole ? "hole" : shell ? "shell" : "edge finish"} is unavailable.` : "");
  const canCommit = !bad && !error && result?.status === "ok" && (!(box || hole) || modelled.verifiedPreview);
  const close = () => {
    setPreview(null);
    c.focusLater(() => at < 0 ? document.querySelector(`[data-${preview.kind}]`) : stepButton(preview.name));
  };
  const ok = () => { if (canCommit) { acceptSolid(next as Drawn[]); close(); } };
  return <section class="solid-dialog" style={row || mirror ? { maxHeight: "calc(100vh - 180px)", overflowY: "auto" } : undefined} role="dialog" aria-label={Kind} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <header>{Kind}</header>
      {box ? <>
        <p id="solid-box-help">{shell ? SHELL_HELP : BOX_HELP}</p>
        <label>Part <select aria-label="Part" value={preview.into} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>
          {!news.some((s) => s.name === preview.into) && <option value={preview.into} disabled>{shell && typeof preview.into === "string" ? `${preview.into} (unavailable)` : "Target unavailable"}</option>}
          {news.map((s) => <option value={s.name}>{s.name}</option>)}
        </select></label>
        {shell ? <>
          <label>Opening axis <select aria-label="Opening axis" value={preview.open?.axis ?? ""} onChange={e => setPreview({ ...preview, open: { ...preview.open, axis: e.currentTarget.value as DrawnShell["open"]["axis"] } })}>
            {EDGE_AXES.map(axis => <option value={axis}>{axis}</option>)}
          </select></label>
          <label>Opening side <select aria-label="Opening side" value={preview.open?.side ?? ""} onChange={e => setPreview({ ...preview, open: { ...preview.open, side: e.currentTarget.value as DrawnShell["open"]["side"] } })}>
            <option value="min">Minimum</option><option value="max">Maximum</option>
          </select></label>
        </> : <label>Edge group <select aria-label="Edge group" value={preview.edges?.straightAxis ?? ""} onChange={(e) => setPreview({ ...preview, edges: { straightAxis: e.currentTarget.value as EdgeStep["edges"]["straightAxis"] } })}>
          {!EDGE_AXES.includes(preview.edges?.straightAxis) && <option value="" disabled>Choose an axis</option>}
          {EDGE_AXES.map((axis) => <option value={axis}>All straight edges parallel to {axis}</option>)}
        </select></label>}
      </> : <label>{hole ? "Circle sketch" : "Profile"} <select disabled={row || (mirror && !!bad)} value={preview.sketch} onChange={(e) => setPreview({ ...preview, sketch: e.currentTarget.value })}>{profiles.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {hole && <p id="hole-depth-help">The sketch sets the centres and diameters. A depth in inches starts at the sketch plane and drills away from you in the sketch view. Through cuts across the full part along the same axis.</p>}
      {turn && <label>Axis <select aria-label="Axis" value={preview.axis} onChange={(e) => setPreview({ ...preview, axis: e.currentTarget.value as DrawnRevolve["axis"] })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      <label>{unitsLabel} <input disabled={row || mirror} ref={input} aria-label={unitsLabel} aria-describedby={hole ? "hole-depth-help" : box ? "solid-box-help" : undefined} aria-invalid={bad && !row && !mirror ? "true" : undefined} class={bad && !row && !mirror ? "num bad" : "num"} value={text} onInput={(e) => changeUnits(e.currentTarget.value)}
        onBlur={(e) => { const n = read(e.currentTarget.value); if (n !== null) setText(String(n)); }} />{box && " in"}</label>
      {preview.kind === "extrude" && <label>Direction <select aria-label="Direction" value={preview.way ?? "away"} onChange={(e) => setPreview({ ...preview, way: e.currentTarget.value as DrawnExtrude["way"] })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {!box && !hole && <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = e.currentTarget.value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v} disabled={v !== "new" && !news.length}>{l}</option>)}</select></label>}
      {!box && (hole || (preview.op ?? "new") !== "new") && <label>Part <select disabled={row || (mirror && !!bad)} aria-label="Part" value={preview.into ?? ""} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {hole && <>
        <label>Row <input type="checkbox" checked={row} disabled={mirror || (!row && (!!bad || !single || preview.depth !== "through"))}
          onChange={e => changeRow({ enabled: e.currentTarget.checked })} /></label>
        <label>Mirror <input type="checkbox" checked={mirror} disabled={row || (!mirror && (!!bad || !single || preview.depth !== "through"))}
          onChange={e => changeMirror({ enabled: e.currentTarget.checked })} /></label>
        {mirror && <>
          <p>Use one through hole on a rectangular extrusion. Reflect the selected sketch coordinate about the offset from the sketch origin.</p>
          <label>Sketch axis <select value={reflection.axis} onChange={e => changeMirror({ axis: e.currentTarget.value as "x" | "y" })}>
            <option value="x">x (across)</option>
            <option value="y">y (up)</option>
          </select></label>
          <label>Offset (in) <input aria-invalid={bad ? "true" : undefined} class={bad ? "num bad" : "num"} value={reflection.offset} onInput={e => changeMirror({ offset: e.currentTarget.value })}
            onBlur={() => { const at = reflection.at; if (at !== undefined) setReflection({ ...reflection, offset: String(at) }); }} /></label>
        </>}
        {diagonal && <>
          <p>This row uses a saved custom direction.</p>
          <label>Spacing (in) <input class="num" readOnly value={fields.spacing} /></label>
        </>}
        {row && !diagonal && <>
          <p>Use a rectangular box. Count includes the first hole. Spacing is centre to centre.</p>
          <label>Count <input aria-invalid={bad && badCount(fields.count) ? "true" : undefined} class="num" inputMode="numeric" value={fields.count} onInput={e => changeRow({ count: e.currentTarget.value })} /></label>
          <label>Spacing (in) <input aria-invalid={bad && !badCount(fields.count) ? "true" : undefined} class="num" value={fields.spacing} onInput={e => changeRow({ spacing: e.currentTarget.value })}
            onBlur={() => { const d = read(fields.spacing); if (d !== null) setFields({ ...fields, spacing: String(d) }); }} /></label>
          <label>Direction <select value={fields.direction} onChange={e => changeRow({ direction: e.currentTarget.value })}>
            {axes.map(axis => <option value={axis}>{axis}</option>)}
          </select></label>
        </>}
      </>}
      {(bad || error) && <p class="refusal" role="alert">{bad || error}</p>}
      {modelled.pending && <span role="status">Building preview...</span>}
      <footer><button data-solid-ok disabled={!canCommit} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
    </section>;
}

const partName = (value: unknown) => typeof value === "string" && value.trim() ? value : "(missing part)";
/** One line for the timeline: what a solid step comes to. */
export const solidTitle = (d: ReplayStep): string => {
  if (d.kind === "combine") {
    const into = partName(d.into), tool = partName(d.tool);
    return d.op === "cut" ? `Cut ${tool} out of ${into}` : d.op === "intersect" ? `Keep what ${into} and ${tool} share` : `Join ${tool} into ${into}`;
  }
  if (d.kind === "fillet" || d.kind === "chamfer") {
    // Tolerant file opening can leave a malformed step on the Timeline.
    const axis = d.edges?.straightAxis, size = d.kind === "fillet" ? d.r : d.d;
    const edges = axis === "X" || axis === "Y" || axis === "Z" ? `straight edges parallel to ${axis}` : "edges";
    const target = typeof d.into === "string" && d.into ? ` on ${d.into}` : "";
    const amount = Number.isFinite(size) && size > 0 ? `, ${size} in ${d.kind === "fillet" ? "radius" : "distance"}` : "";
    return `${d.kind === "fillet" ? "Rounds" : "Chamfers"} ${edges}${target}${amount}`;
  }
  if (d.kind === "shell") return `Hollows ${d.into} inward by ${d.thickness} in, opening the ${d.open?.side} ${d.open?.axis} face`;
  if (d.kind === "hole") return `Drills circles from ${d.sketch} into ${d.into}, ${d.depth === "through" ? "through" : `${d.depth} in deep`}`;
  if (d.kind === "revolve") return `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}`;
  return `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
};
