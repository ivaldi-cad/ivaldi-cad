// WORKLIST C1 to C4: the modelled parts in the 3D view and their editing tools. OpenCascade runs on the server, so the
// page sends the design (with the step being set up as a preview) and gets each part back as a mesh; every edit to a
// sketch or a step asks again, so the solid follows the sketch. A newer ask replaces an older one.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnCombine, DrawnExtrude, DrawnHoleStep, DrawnRevolve, DrawnShell, DrawnStep } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { AboutCheck, Check } from "@gerarden-cad/geom";
import { Icon } from "../icons.tsx";
import type { Shown } from "../viewer.ts";
import type { Ctx } from "../state.tsx";
import {
  angleOf, applyPreview, AXES, badAngle, badBoxSize, badCount, badTop, BOX_HELP, boxSize, COMBINE_HELP, COMBINES, combineWords, combineTargets, DEPTH, DIAGONAL, DIST, EDGE_AXES, hasCircles, HOLE_HELP, isBoxStep, isModelled, isNewPart, isReplayStep,
  MIRROR_AXES, MIRROR_HELP, mirrorFields, newCombine, newEdges, newShell, newTop, NO_SHELL_TARGET, noResult, oneCircle, OPS, partName, placeBefore, profilesOf, readAmount, readTop, readUnits, ROW_HELP, rowDirections, rowFields, SHELL_HELP, shellTargets, solidLabel, solidResult, tooFine, topBox, topOf, TOPS, topSizes, WAYS, withMirror, withRow, withTop,
  type EdgeStep, type Feature, type Modelled, type ReplayStep,
} from "./rules.ts";
export { isBoxStep, isModelled, isReplayStep, solidLabel, solidResult, solidTitle, type ReplayStep } from "./rules.ts";

/** The group a part is in, as core names it (solidPart). */
const groupOf = (p: Modelled) => (p.made === "bought" ? "Bought" : "Modelled");
const SOLIDS_BUSY_STATUS = 429; // CAD: HTTP status returned while the server is building another solid
const SOLIDS_RETRY_LIMIT = 7; // CAD: cap on retries for one preview request
const SOLIDS_RETRY_INITIAL_MS = 250; // CAD: first retry delay in milliseconds
const SOLIDS_RETRY_MAX_MS = 1000; // CAD: maximum delay between retries in milliseconds
type Replay = { request: string; source: object; restoring: boolean };
/** checks: the whole design's, the solids in them, as the server worked them out (step 2.8c). */
type ReplayAnswer = { replay: Replay; parts: Modelled[]; error: string; checks?: AboutCheck[] | undefined };

export function useSolids(design: { drawn?: DrawnStep[] } | undefined, marker: number | undefined, preview: ReplayStep | null, source: object, committedDrawn: Drawn[], newBefore: string | undefined) {
  const drawn = design?.drawn ?? [];
  // The new screen asks for the two solids of a Combine one click at a time: until then the design is asked for as it stands.
  const unpicked = preview?.kind === "combine" && (preview.into === "" || preview.tool === ""), tried = unpicked ? null : preview;
  const sent = tried ? { ...design, drawn: applyPreview(drawn, tried, newBefore) } : design;
  const [invalidHole, setInvalidHole] = useState<DrawnHoleStep | null>(null);
  /** A size of the new screen's box that could not be read there, in words: the box here opens without it. */
  const [left, setLeft] = useState("");
  /** What is typed in the new screen's boxes, by box: it is there again after the whole job was looked at. */
  const typed = useRef<Record<string, string>>({});
  /** What puts a hole's sketch back as it was before the hole was opened: both screens do when it is let go of. fresh: the hole brought that sketch. */
  const before = useRef<{ step: string; fresh: boolean; back: () => void } | null>(null);
  /** The step in hand as it was opened. */
  const opened = useRef(preview);
  if (!preview) { typed.current = {}; before.current = null; }
  if (opened.current?.name !== preview?.name) opened.current = preview;
  const held = useRef({ preview, drawn });
  held.current = { preview, drawn };
  /** Whether something was typed in the step in hand that leaving the design would lose, asked at any later moment. */
  const [unkept] = useState(() => () => {
    const { preview, drawn } = held.current;
    return !!preview && (JSON.stringify(preview) !== JSON.stringify(drawn.find((d) => d.name === preview.name) ?? opened.current) || !!document.querySelector(".floats .sz.err, .solid-dialog .num.bad"));
  });
  const blocked = !!preview && preview === invalidHole;
  const invalidWall = preview?.kind === "shell" && typeof preview.thickness === "number" && !(preview.thickness > 0); // a named size is worked out by the server
  const request = !blocked && !invalidWall && sent && (tried || drawn.some((step, i) =>
    isReplayStep(step) || (step.kind === "bought" && !step.off) || (step.kind === "flange" && !step.off && (marker === undefined || i < marker))))
    ? JSON.stringify({ design: sent, ...(marker !== undefined && !tried ? { marker } : {}) }) : "";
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
  if (!tried && got?.replay === replay && replay.source === source) {
    checked.current = { source, answer: got };
  }
  useEffect(() => {
    if (!request || checked.current?.answer.replay === replay) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retries = 0;
    const finish = (parts: Modelled[], error: string, checks?: AboutCheck[]) => {
      if (signal.aborted || active.current !== replay) return;
      setGot({ replay, parts, error, checks });
    };
    const build = async () => {
      try {
        const r = await fetch("/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: request, signal });
        const a = (await r.json()) as { ok: boolean; solids?: Modelled[]; checks?: Check[]; about?: string[][]; refusal?: string };
        if (signal.aborted) return;
        // The server can still be building a superseded request after the browser aborts it.
        if (r.status === SOLIDS_BUSY_STATUS && retries < SOLIDS_RETRY_LIMIT) {
          timer = setTimeout(build, Math.min(SOLIDS_RETRY_INITIAL_MS * 2 ** retries, SOLIDS_RETRY_MAX_MS));
          retries++;
          return;
        }
        if (a.ok) finish(a.solids ?? [], "", a.checks?.map((c, i) => ({ ...c, about: a.about?.[i] ?? [] })));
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
  const combineError = combine && !unpicked && !combineOK && current ? current.error || combined?.message || "The new Combine result could not be checked." : "";
  // Keep the last committed mesh while a preview builds or is refused.
  const refusedShell = preview?.kind === "shell" && (!verifiedPreview ||
    solidResult(sent?.drawn ?? [], current?.parts ?? [], preview)?.status !== "ok");
  const displayed = refusedShell || (protectedPreview && (!current || current.error || refusedPattern || combineError)) || (replay.restoring && !current)
    ? saved : current;
  const displayedParts = useMemo(() => displayed?.parts.filter(isModelled), [displayed]);
  const shown = useMemo<Shown[]>(() => displayedParts ? displayedParts.filter((p) => p.mesh.indices.length > 0).map((p) => ({ mesh: p.mesh, look: "raw", assembly: groupOf(p) })) : [], [displayedParts]);
  const folded = useMemo(() => current?.parts.filter((part) => !isModelled(part) && part.mesh.indices.length > 0), [current]);
  const unverified = !preview && got?.replay === replay && !committed;
  return { combineChoices, combineOK, combineError, parts: displayedParts ?? [], previewParts: current?.parts ?? [], error: current?.error ?? "", pending: !!request && !current, shown, folded, committed, unverified, verifiedPreview, acceptPreview, acceptSaved, setInvalidHole, blocked, left, setLeft, typed, before, unkept };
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
  const title = kind === "combine" ? COMBINE_HELP : kind === "shell" ? SHELL_HELP : edges ? BOX_HELP : hole ? (!target ? "Make a new extrude or revolve to drill" : !sketch ? "Draw circles in a sketch to place and size the holes" : "Drill the sketch circles into a part")
    : kind === "revolve" ? "Turn a sketch about its axis: new part, join or cut" : "Push a sketch into a solid: new part, join or cut";
  const open = () => {
    let n = 1;
    while (drawn.some((s) => s.name.toLowerCase() === `${kind} ${n}`)) n++;
    const name = `${label} ${n}`;
    if (kind === "combine") {
      const [into, tool] = c.modelled.combineChoices;
      if (!into || !tool) return;
      openSolid(newCombine(name, into, tool));
      c.focusLater(() => document.querySelector("[data-combine-target]"));
      return;
    } else if (kind === "shell") {
      if (!target) return;
      c.setMarker(null);
      openSolid(newShell(name, target.name));
      return;
    }
    if (kind === "fillet" || kind === "chamfer") {
      if (!target) return;
      c.setMarker(null);
      openSolid(newEdges(kind, name, target.name));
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
    <p>{combineWords(preview)}</p>
    {pending && <span role="status">Building preview...</span>}
    {combineError && <p class="refusal" role="alert">{combineError}</p>}
    <footer><button data-solid-ok disabled={!combineOK} onClick={ok}>OK</button><button data-solid-cancel onClick={close}>Cancel</button></footer>
  </section>;
}

const stepButton = (name: string) => [...document.querySelectorAll<HTMLButtonElement>(".timeline button[data-step]")].find((b) => b.dataset.step === name) ?? null;

function FeatureDialog({ c, preview }: { c: Ctx; preview: Feature }) {
  const shell = preview.kind === "shell", box = isBoxStep(preview), hole = preview.kind === "hole", turn = preview.kind === "revolve", Kind = solidLabel[preview.kind];
  const unitsLabel = isBoxStep(preview) ? boxSize[preview.kind] : hole ? "Depth" : turn ? "Angle" : "Distance";
  const { drawn, modelled, setPreview, acceptSolid, sketches } = c;
  const steps = drawn as DrawnStep[];
  const at = steps.findIndex((step) => step.name === preview.name);
  const before = steps.slice(0, at < 0 ? placeBefore(steps, c.solidBefore) : at);
  const profiles = profilesOf(sketches, before, hole);
  const next = applyPreview(steps, preview, c.solidBefore);
  const news = !shell ? before.filter(isNewPart)
    : modelled.committed && c.rolled === undefined ? shellTargets(before, steps, modelled.committed.parts)
    : shellTargets(before, next, modelled.verifiedPreview ? modelled.previewParts : undefined);
  const [text, setText] = useState(String(shell ? preview.thickness : preview.kind === "fillet" ? preview.r : preview.kind === "chamfer" ? preview.d : hole ? preview.depth : turn ? angleOf(preview) : preview.distance));
  const [bad, setBad] = useState("");
  const [fields, setFields] = useState(() => rowFields(hole ? preview : null));
  const seed = hole && profiles.find(s => s.name === preview.sketch);
  const axes = seed ? rowDirections[seed.plane] : [];
  const single = seed && oneCircle(seed);
  const [reflection, setReflection] = useState(() => mirrorFields(hole ? preview : null));
  const mirror = hole && reflection.enabled;
  const row = hole && fields.enabled;
  const diagonal = row && fields.diagonal;
  const top = hole ? topOf(preview) : undefined;
  const topNow = hole ? topSizes(preview).map(String) : [];
  const [topTyped, setTopTyped] = useState(topNow);
  // A size it has already is not typed again, however many places it has.
  const badAt = top ? topTyped.findIndex((t, i) => t !== topNow[i] && readTop(top, i, t) === null) : -1, topBad = top && badAt >= 0 ? badTop(top, badAt, topTyped[badAt]!) : "";
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Opened in the place of a hole that the new screen had changed: that one is let go of.
    const other = modelled.before.current;
    if (other && other.step !== preview.name) { modelled.before.current = null; other.back(); }
    input.current?.focus();
    return () => modelled.setLeft("");
  }, []);
  /** What the new screen could not read is put right in this box, so the note of it goes. */
  const right = (label: RegExp) => { if (label.test(modelled.left)) modelled.setLeft(""); };
  const read = (t: string) => readAmount(t, turn);
  const changeMirror = (patch: Partial<typeof reflection>) => {
    if (!hole || row) return;
    const { draft, step, bad } = withMirror(preview, reflection, patch);
    setReflection(draft);
    setBad(bad);
    if (bad) modelled.setInvalidHole(step);
    else if (patch.offset !== undefined || !draft.enabled) right(/^Offset/);
    setPreview(step);
  };
  const changeRow = (patch: Partial<typeof fields>) => {
    if (!hole || mirror) return;
    const { draft, step, bad } = withRow(preview, fields, patch, axes, (steps[at] ?? null) as DrawnHoleStep | null);
    setFields(draft);
    setBad(bad);
    // Key the invalid draft to this dialog alone, never the saved Timeline object.
    if (bad) modelled.setInvalidHole(step);
    else if (!draft.enabled) right(/^(Count|Spacing)/);
    else if (patch.count !== undefined) right(/^Count/);
    else if (patch.spacing !== undefined) right(/^Spacing/);
    setPreview(step);
  };
  const changeUnits = (value: string) => {
    setText(value);
    const n = readUnits(value, turn); // a formula stands where its number will, as in the design file
    if (hole && value.trim().toLowerCase() === "through") {
      setBad("");
      right(/^Deep/);
      setPreview({ ...preview, depth: "through" });
    } else if (n === null || ((box || hole) && n > FARTHEST)) { // never so for a formula: the server says what it comes to
      if (shell) setPreview({ ...preview, thickness: 0 });
      setBad(isBoxStep(preview) ? badBoxSize(preview.kind, value) : (turn && badAngle(value)) || tooFine(value) || (hole ? DEPTH : DIST));
    } else {
      setBad("");
      right(/^(Deep|Thick|Angle|Radius|Distance|Wall)/);
      setPreview(shell ? { ...preview, thickness: n } : preview.kind === "fillet" ? { ...preview, r: n } : preview.kind === "chamfer" ? { ...preview, d: n }
        : hole ? { ...preview, depth: n } : turn ? { ...preview, angle: n } : { ...preview, distance: n });
    }
  };
  const result = solidResult(next, modelled.previewParts, preview);
  const error = modelled.error || (result && result.status !== "ok" ? result.message || result.words : "")
    || (shell && !news.some(s => s.name === preview.into) ? NO_SHELL_TARGET : "")
    || ((box || hole) && !modelled.pending && (!modelled.verifiedPreview || !result) ? noResult(preview.kind) : "");
  const canCommit = !bad && !topBad && !error && result?.status === "ok" && (!(box || hole) || modelled.verifiedPreview);
  const close = () => {
    setPreview(null);
    c.focusLater(() => at < 0 ? document.querySelector(`[data-${preview.kind}]`) : stepButton(preview.name));
  };
  const drop = () => { modelled.before.current?.back(); close(); };
  const ok = () => { if (canCommit) { acceptSolid(next as Drawn[]); close(); } };
  return <section class="solid-dialog" style={row || mirror || top ? { maxHeight: "calc(100vh - 180px)", overflowY: "auto" } : undefined} role="dialog" aria-label={Kind} onKeyDown={(e) => { if (e.key === "Escape") drop(); }}>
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
      {hole && <p id="hole-depth-help">{HOLE_HELP}</p>}
      {turn && <label>Axis <select aria-label="Axis" value={preview.axis} onChange={(e) => setPreview({ ...preview, axis: e.currentTarget.value as DrawnRevolve["axis"] })}>{AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      <label>{unitsLabel} <input disabled={row || mirror} ref={input} aria-label={unitsLabel} aria-describedby={hole ? "hole-depth-help" : box ? "solid-box-help" : undefined} aria-invalid={bad && !row && !mirror ? "true" : undefined} class={bad && !row && !mirror ? "num bad" : "num"} value={text} onInput={(e) => changeUnits(e.currentTarget.value)}
        onBlur={(e) => { const n = readUnits(e.currentTarget.value, turn); if (n !== null) setText(String(n)); }} />{box && " in"}</label>
      {preview.kind === "extrude" && <label>Direction <select aria-label="Direction" value={preview.way ?? "away"} onChange={(e) => setPreview({ ...preview, way: e.currentTarget.value as DrawnExtrude["way"] })}>{WAYS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>}
      {!box && !hole && <label>Operation <select aria-label="Operation" value={preview.op ?? "new"} onChange={(e) => { const op = e.currentTarget.value as "new" | "join" | "cut"; const { into: _, ...rest } = preview; setPreview(op === "new" ? { ...rest, op } : { ...rest, op, into: news[0]?.name }); }}>{OPS.map(([v, l]) => <option value={v} disabled={v !== "new" && !news.length}>{l}</option>)}</select></label>}
      {!box && (hole || (preview.op ?? "new") !== "new") && <label>Part <select disabled={row || (mirror && !!bad)} aria-label="Part" value={preview.into ?? ""} onChange={(e) => setPreview({ ...preview, into: e.currentTarget.value })}>{news.map((s) => <option value={s.name}>{s.name}</option>)}</select></label>}
      {hole && seed && <>
        <label>Top <select aria-label="Top" value={top ?? "plain"} onChange={(e) => { const now = newTop(preview, e.currentTarget.value as typeof TOPS[number][0], seed); setTopTyped(topSizes(now).map(String)); right(/^(Across|Top)/); setPreview(now); }}>{TOPS.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>
        {top && ["Across", topBox[top]].map((label, i) => <label>{label} <input aria-label={label} aria-invalid={badAt === i ? "true" : undefined} class={badAt === i ? "num bad" : "num"} value={topTyped[i]} onInput={(e) => {
          const t = e.currentTarget.value, n = readTop(top, i, t);
          setTopTyped(topTyped.with(i, t));
          if (n !== null) { if (label === "Across") right(/^Across/); else right(/^Top/); setPreview(withTop(preview, top, i, n)); }
        }} /></label>)}
      </>}
      {hole && <>
        <label>Row <input type="checkbox" checked={row} disabled={mirror || (!row && (!!bad || !single || preview.depth !== "through"))}
          onChange={e => changeRow({ enabled: e.currentTarget.checked })} /></label>
        <label>Mirror <input type="checkbox" checked={mirror} disabled={row || (!mirror && (!!bad || !single || preview.depth !== "through"))}
          onChange={e => changeMirror({ enabled: e.currentTarget.checked })} /></label>
        {mirror && <>
          <p>{MIRROR_HELP}</p>
          <label>Sketch axis <select value={reflection.axis} onChange={e => changeMirror({ axis: e.currentTarget.value as "x" | "y" })}>
            {MIRROR_AXES.map(([v, l]) => <option value={v}>{l}</option>)}
          </select></label>
          <label>Offset (in) <input aria-invalid={bad ? "true" : undefined} class={bad ? "num bad" : "num"} value={reflection.offset} onInput={e => changeMirror({ offset: e.currentTarget.value })}
            onBlur={() => { const at = reflection.at; if (at !== undefined) setReflection({ ...reflection, offset: String(at) }); }} /></label>
        </>}
        {diagonal && <>
          <p>{DIAGONAL}</p>
          <label>Spacing (in) <input class="num" readOnly value={fields.spacing} /></label>
        </>}
        {row && !diagonal && <>
          <p>{ROW_HELP}</p>
          <label>Count <input aria-invalid={bad && badCount(fields.count) ? "true" : undefined} class="num" inputMode="numeric" value={fields.count} onInput={e => changeRow({ count: e.currentTarget.value })} /></label>
          <label>Spacing (in) <input aria-invalid={bad && !badCount(fields.count) ? "true" : undefined} class="num" value={fields.spacing} onInput={e => changeRow({ spacing: e.currentTarget.value })}
            onBlur={() => { const d = read(fields.spacing); if (d !== null) setFields({ ...fields, spacing: String(d) }); }} /></label>
          <label>Direction <select value={fields.direction} onChange={e => changeRow({ direction: e.currentTarget.value })}>
            {axes.map(axis => <option value={axis}>{axis}</option>)}
          </select></label>
        </>}
      </>}
      {(bad || topBad || error) && <p class="refusal" role="alert">{bad || topBad || error}</p>}
      {modelled.left && <p role="status">{modelled.left}</p>}
      {modelled.pending && <span role="status">Building preview...</span>}
      <footer><button data-solid-ok disabled={!canCommit} onClick={ok}>OK</button><button data-solid-cancel onClick={drop}>Cancel</button></footer>
    </section>;
}
