// The app shell: pick a design, see it in 3D, read its parts, cut list and
// checks. Pointing at a line lights its parts in the 3D view; clicking a part
// in the view or the part list shows its properties. The header wears the
// brand B mark, "Ivaldi CAD by Ergane Group" (DECISIONS 2026-12-08 and 2026-12-09; docs/brand/brand-sheet.html).
// 9 Dec (Dave): Explode plays the piece apart and back the Gorilla Tables way; Dark, X-ray, Sizes, a part's name and
// size under the pointer, the cut list and the part linked both ways, keys for every tool ("?" lists them), and
// each template's catalogue name.
// 11 Dec (Dave, UI step 1, PLAN.md "UI direction"): Fusion's layout ideas in Ivaldi's own look: a toolbar of named groups
// (Design, Inspect, Shop, Render), a browser tree of the design on the left, a timeline along the bottom, a view cube top
// right and a navigation bar bottom centre. Nothing of Fusion's look, icons or names is copied.
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { checkDesign, SCHEMA, type Design } from "@gerarden-cad/core/design";
import type { NamedSize } from "@gerarden-cad/core/sizes";
import { Sketcher, nextSketchName, startSketch } from "./sketcher.tsx";
import { sketchesOf, type DrawnStep } from "@gerarden-cad/core/drawn";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { checkDrawn, drawnParts, rectFrame, type Drawn, type DrawnMember, type DrawnPlate, platesOf, type RectFrame } from "@gerarden-cad/core/drawn";
import { canMove } from "@gerarden-cad/core/steps";
import { Refusal } from "@gerarden-cad/core/refusal";
import { fraction } from "@gerarden-cad/core/units";
import { shownName } from "@gerarden-cad/core/catalogue";
import { worldBox } from "@gerarden-cad/core/part";
import { type CutList } from "@gerarden-cad/core/cutlist";
import type { Check } from "@gerarden-cad/geom";
import { Icon } from "./icons.tsx";
import { properties } from "./properties.ts";
import type { Model } from "./model.ts";
import { Viewer, type Axis, type FaceHit, type Measured, type Shown, type View } from "./viewer.ts";
import { SizesTable } from "./sizes.tsx";
import { Params, type Draft, type SaveAnswer, type SaveFor, type SaveForm, type TemplateInfo } from "./params.tsx";
import { ShopPanel } from "./shop.tsx";
import { RenderPanel } from "./renders.tsx";
import { PartMenu } from "./menu.tsx";
import { Members, newFrame, newMember } from "./member.tsx";
import { newPlate, PATTERN, Sketch, type PickedOn, type PlateEd } from "./sketch.tsx";
import { differs, editor, HELD, type Ed, type Update } from "./boxes.tsx";
import { dropWork, findWork, keepWork, type Work } from "./rescue.ts";
import { ask, checkLine, failingFirst, plainNames, serverWords, UNREACHABLE, WHO } from "./words.ts";
import { Search } from "./search.tsx";

/** saved: the design's place in the data folder, for one the app or ivaldi saved. */
/** fresh: a design started from scratch and not saved yet; its first save is its v1 (BUG-10, Dave 12 Dec 2026). */
interface Entry { name: string; design: unknown; saved?: string; fresh?: boolean }
const membersOf = (list: readonly Drawn[]): DrawnMember[] => list.filter((d): d is DrawnMember => d.kind === "member");
/** How far right (X) these drawn parts reach, each placed as the design places it; one that cannot be made yet adds nothing. */
const rightOf = (list: readonly Drawn[]): number =>
  Math.max(0, ...list.flatMap((d) => { try { return drawnParts([d], 0).map((p) => worldBox(p)[1]); } catch { return []; } }));
/** The start of what New from scratch says when a box is empty (the boxes are marked while it shows). */
const FILL_IN = "Fill in ";
/** Said when the server gives no answer, or not one the app can read (QA review R8: no code words). */
const NO_ANSWER = "The app could not get an answer from its server. Try again.";
/**
 * The ids of the drawn parts of one build as the ids of the same parts, by name, in the next (null: gone); the template's
 * parts keep their ids (QA review R4).
 */
function follow(from: Model, to: Model): (id: string) => string | null {
  const drawnOf = (m: Model) => m.parts.filter((p) => p.role.startsWith("drawn."));
  const name = new Map(drawnOf(from).map((p) => [p.id, p.where])), id = new Map(drawnOf(to).map((p) => [p.where, p.id]));
  return (x) => (name.has(x) ? id.get(name.get(x)!) ?? null : x);
}
type Tab = "params" | "sketch" | "members" | "part" | "parts" | "cut" | "checks";

function App() {
  const [designs, setDesigns] = useState<Entry[]>([]);
  const [listed, setListed] = useState(false);
  const [pick, setPick] = useState(0);
  const [error, setError] = useState("");
  /** What is read out after a part is made, updated or taken out (QA A11Y-02): one status line, said once. */
  const [news, setNews] = useState("");
  const newsTimer = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** Say it: clear the line, then set the words on the next tick, so the same words twice are read out twice; clear them after 4 s (look A: the note people see over the view says the same). */
  const say = (text: string) => {
    newsTimer.current.forEach(clearTimeout);
    setNews("");
    // The 4 s start when the words show, not when they are said: set together, a computer busy for 4 s ran both at once.
    newsTimer.current = [setTimeout(() => { setNews(text); newsTimer.current = [setTimeout(() => setNews(""), 4000)]; }, 50)];
  };
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("checks");
  const [only, setOnly] = useState<string>("");
  const [axis, setAxis] = useState<Axis | "">("");
  const [at, setAt] = useState(0.5);
  const [apart, setApart] = useState(0);
  const [measuring, setMeasuring] = useState(false);
  const [measured, setMeasured] = useState<Measured | null | "first">(null);
  // WORKLIST D1: picking a face for the sketch: on while the next click on a part says where the plate goes; then (a ref,
  // as the view's click reads it) what to do with the face picked.
  const [facing, setFacing] = useState(false);
  const faceThen = useRef<((f: PickedOn) => void) | null>(null);
  const [quick, setQuick] = useState(false);
  const [dark, setDark] = useState(() => store("ivaldi.theme") === "dark");
  const [xray, setXray] = useState(false);
  const [sizes, setSizes] = useState(false);
  const [keys, setKeys] = useState(false);
  const [finding, setFinding] = useState(false);
  // A11Y-04 (WCAG 2.1.4): single-letter keys can be turned off; on by default, kept like Dark. "?" goes off with the
  // letters (it is a character key too); the Keys button reaches the switch, and Esc stays to close the sheet. A ref, as the window handler is set up once.
  const [letters, setLetters] = useState(() => store("ivaldi.letterKeys") !== "off");
  const lettersRef = useRef(letters);
  lettersRef.current = letters;
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  // The browser tree: the assemblies opened, and the parts hidden by their eyes.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Explode (Gorilla Tables, Dave 9 Dec): playing is the run under way, if any; fresh until the first use on this computer.
  const [playing, setPlaying] = useState<{ to: number; raf: number } | null>(null);
  const [fresh, setFresh] = useState(() => store("ivaldi.explodeUsed") !== "yes");
  const apartRef = useRef(0);
  const playRef = useRef<{ to: number; raf: number } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);

  // UI step 2: the template settings, the changes made to the open design (not saved yet), and a save under way.
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [templatesErr, setTemplatesErr] = useState(false);
  const loadTemplates = () => {
    setTemplatesErr(false);
    fetch("/api/templates").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(setTemplates).catch(() => setTemplatesErr(true));
  };
  const [draft, setDraft] = useState<Draft>({});
  // END-RESULT steps 1 and 2: the drawn plates and members as changed, one list in the order drawn, as the design file
  // keeps it (null: as the open version has them). A drawn part's place in it is its place in the view, so a plate drawn
  // after a member never takes the member's place (QA CODE-03).
  const [drawnDraft, setDrawnDraft] = useState<Drawn[] | null>(null);
  // Named sizes changed in the Sizes table and not saved yet (D5).
  const [sizesDraft, setSizesDraft] = useState<NamedSize[] | null>(null);
  // The plate, member and frame being drawn, with what was typed for each (QA BUG-04): kept here, so a tab change, a pick
  // in the 3D view, a menu jump or a timeline step never drops one; anything that would is asked first.
  const [plateEd, setPlateEd] = useState<PlateEd | null>(null);
  const [memberEd, setMemberEd] = useState<Ed<DrawnMember> | null>(null);
  const [frameEd, setFrameEd] = useState<Ed<RectFrame> | null>(null);
  const [saving, setSaving] = useState(false);
  const [openErr, setOpenedFile] = useState("");
  // END-RESULT B7: a new design from scratch: who it is for and what it is, then the first plate.
  // bad: the box a refusal names, marked while it shows (UX-04, final review).
  const [starting, setStarting] = useState<{ customer: string; job: string; item: string; refusal: string; bad?: string } | null>(null);
  // UI step 3: what changed between two versions, as the server's compare answers it (or its refusal), while shown.
  const [changed, setChanged] = useState<{ from: string; to: string; text: string } | null>(null);
  // A part opened up into steps (V1 item 5): the server builds them; a click on a step rolls the part back to it.
  const [steps, setSteps] = useState<{ part: string; features: unknown[]; steps: StepOut[]; upTo?: number; error?: string; measure?: SolidMeasure | null; section?: { area: number } | null } | null>(null);
  // One panel at a time in the timeline's place: What changed, Shop files or Renders.
  const [shopping, setShopping] = useState(false);
  const [rendering, setRendering] = useState(false);
  // UI step 4: a part's menu, open at a place on the page.
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const lastGood = useRef<{ model: Model; pick: number } | null>(null);
  /** The roles of the parts just made (drawn.N), to bring into sight once the piece is rebuilt. */
  const inSight = useRef<string[] | null>(null);
  const shownPick = useRef(-1);

  useEffect(() => {
    fetch("/api/designs").then(async (r) => { if (!r.ok) throw new Error(await serverWords(r)); return r.json(); }).then((d: Entry[]) => { setDesigns(d); setListed(true); })
      .catch((e) => setError(e instanceof TypeError ? UNREACHABLE : e instanceof SyntaxError ? "The server's list of designs could not be read. Reload the page to try again." : String((e as Error).message)));
    loadTemplates();
  }, []);
  // A design just started from scratch opens on its first plate (firstPlate), once the reset has run. A save keeps the
  // parts being drawn (carry, the drawn list as saved): each stays on its part, now the saved version's, by its place in
  // that list. They are taken as they are when the saved version opens, so nothing typed while the save was under way is
  // lost; what the save held (making a part, taking one out, a setting) is free again only then (QA review R3).
  const firstPlate = useRef(false);
  /**
   * Where keyboard focus goes once the next screen is drawn (QA A11Y-01): into an editor's Name box when it opens, back to the
   * part's row (or the button that opened it) when it closes. Closing an editor removes the button that had focus, so
   * without a target focus would fall to the page.
   */
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const focusLater = (find: () => HTMLElement | null) => { focusNext.current = find; setFocusTick((n) => n + 1); };
  // A layout effect, so focus moves as the screen is drawn, not a frame later (late on a slow PC: Dave's PC, 13 Dec 2026).
  useLayoutEffect(() => {
    const find = focusNext.current;
    focusNext.current = null;
    const el = find?.();
    if (el && !(el as HTMLButtonElement).disabled) el.focus();
  }, [focusTick]);
  const carry = useRef<Drawn[] | null>(null);
  useEffect(() => {
    setDraft({}); setDrawnDraft(null); setSizesDraft(null); setChanged(null); setShopping(false); setRendering(false); setMenu(null);
    const sent = carry.current, now = (designs[pick]?.design as { drawn?: Drawn[] } | undefined)?.drawn ?? [];
    carry.current = null;
    const on = <E extends Ed<Drawn>,>(e: E | null): E | null => {
      if (!e || !sent) return null;
      const at = e.orig ? sent.indexOf(e.orig) : -1;
      return { ...e, orig: at >= 0 ? now[at] ?? null : null };
    };
    setPlateEd((e) => on(e as PlateEd | null) as PlateEd | null); setMemberEd((e) => on(e as Ed<Drawn> | null) as Ed<DrawnMember> | null); setFrameEd((e) => (sent ? e : null));
    if (sent) setSaving(false);
    if (firstPlate.current) { firstPlate.current = false; setTab("sketch"); setPlateEd({ ...editor(null, () => newPlate(1, 0)), pat: PATTERN }); focusLater(nameBox); }
  }, [pick, designs]);

  // The design as changed: built at once; a change the template refuses keeps the last good piece on screen.
  const base = designs[pick]?.design as { customer?: string; item?: string; template?: string; params?: Record<string, unknown>; drawn?: Drawn[]; sizes?: NamedSize[] } | undefined;
  // Autosave (pain points row 2): unsaved changes are kept in this browser as they are made; after a crash the next open offers them back.
  const rescueKey = `${designs[pick]?.name ?? ""}|${designs[pick]?.saved ?? ""}`;
  const [rescue, setRescue] = useState<Work | null>(null);
  useEffect(() => { setRescue(designs[pick] ? findWork(localStorage, rescueKey) : null); }, [rescueKey]);
  useEffect(() => { keepWork(localStorage, rescueKey, { draft, drawn: drawnDraft, sizes: sizesDraft }); }, [draft, drawnDraft, sizesDraft]);
  // The template's settings, each with the words on its box: a refusal names a setting as its box does (UX-04, final review).
  const info = templates.find((t) => t.id === base?.template);
  const settings = info?.params ?? [];
  // BUG-10 (Dave, 12 Dec 2026): a design from scratch is first saved as its v1; a house template is never changed by a
  // save: who it is for is asked, and it is saved as that job's v1.
  const firstSave = !!designs[pick]?.fresh;
  const saveFor = !firstSave && base?.customer === "House template" ? { item: String(base.item ?? "") } : undefined;
  // What the save bars ask (who saves, why, who it is for), one for every tab (QA review R7); the item to start from is
  // the house template's own.
  const [form, setForm] = useState<SaveForm>(() => ({ by: store("ivaldi.by") ?? "", why: "", whom: { customer: "", job: "", item: "" } }));
  useEffect(() => { setForm((f) => ({ ...f, whom: { ...f.whom, item: saveFor?.item ?? "" } })); }, [saveFor?.item]);
  // The sketch draws plates and the Members panel members, each counted as a change of its own, as before.
  const savedDrawn = useMemo(() => base?.drawn ?? [], [base]);
  const drawn = drawnDraft ?? savedDrawn;
  const plates = useMemo(() => platesOf(drawn), [drawn]);
  const members = useMemo(() => membersOf(drawn), [drawn]);
  const savedPlates = useMemo(() => platesOf(savedDrawn), [savedDrawn]);
  const savedMembers = useMemo(() => membersOf(savedDrawn), [savedDrawn]);
  const sketches = useMemo(() => sketchesOf(drawn), [drawn]);
  const sketchesChanged = drawnDraft !== null && JSON.stringify(sketches) !== JSON.stringify(sketchesOf(savedDrawn));
  // A step moved to another place changes none of the three lists above, so the order is compared too (D6).
  // (Only the same steps in another order: a step added or taken out is counted by its own list.)
  const names = (l: readonly DrawnStep[]) => l.map((x) => x.name);
  const orderChanged = drawnDraft !== null && names(drawnDraft).join("\n") !== names(savedDrawn).join("\n") && [...names(drawnDraft)].sort().join("\n") === [...names(savedDrawn)].sort().join("\n");
  const drawnChanged = drawnDraft !== null && (orderChanged || JSON.stringify(plates) !== JSON.stringify(savedPlates));
  const membersChanged = drawnDraft !== null && JSON.stringify(members) !== JSON.stringify(savedMembers);
  const sizesChanged = sizesDraft !== null && JSON.stringify(sizesDraft) !== JSON.stringify(base?.sizes ?? []);
  const changes = Object.keys(draft).length + (drawnChanged ? 1 : 0) + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0) + (sizesChanged ? 1 : 0);
  const shownDesign = useMemo(() => {
    if (!base || !changes) return base;
    const { drawn: _, ...rest } = base;
    return { ...rest, params: { ...base.params, ...draft }, ...(drawn.length ? { drawn } : {}), ...(sizesDraft ? { sizes: sizesDraft } : {}) };
  }, [base, draft, drawnDraft, sizesDraft]);
  // Built off the page, in a worker (speed, UI step 5): the newest design sent is the one kept. The page itself carries
  // none of the build code or the templates (its bundle stays small; tests/speed-limits.test.ts checks); a browser that cannot start the worker is told so in plain words.
  // pick: the design the model was built for, so a part is never placed beside the design open before.
  const [built, setBuilt] = useState<{ model: Model | null; err: string; pick: number }>({ model: null, err: "", pick: -1 });
  const [building, setBuilding] = useState(false);
  // The timeline's end marker (D6): the piece as it was after this many drawn steps. Screen only: it is never saved, and an
  // edit to the drawn steps or another design puts it back at the end.
  const [marker, setMarker] = useState<number | null>(null);
  const [stepPick, setStepPick] = useState("");
  const rolled = marker !== null && marker < drawn.length ? marker : undefined;
  useEffect(() => { setMarker(null); }, [pick, drawnDraft]);
  const [workerErr, setWorkerErr] = useState("");
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  if (!worker.current && !workerErr) {
    try {
      const w = new Worker("worker.js", { type: "module" });
      w.addEventListener("error", (e) => { e.preventDefault(); w.terminate(); worker.current = null; setBuilding(false); setWorkerErr(`The part of the app that builds the piece stopped (${e.message || "no reason given"}). Reload the page; if it keeps happening, tell Dave.`); });
      worker.current = w;
    } catch (e) {
      setWorkerErr(`This browser cannot run the part of the app that builds the piece (${String(e)}). Use a current Chrome, Edge, Firefox or Safari.`);
    }
  }
  useEffect(() => () => { worker.current?.terminate(); }, []);
  useEffect(() => {
    if (!shownDesign) { setBuilt({ model: null, err: "", pick }); return; }
    const n = ++seq.current, w = worker.current, forPick = pick;
    if (!w) return;
    setBuilding(true);
    const answer = (e: MessageEvent<{ seq: number; ok: boolean; model?: Model; err?: string }>) => {
      if (e.data.seq !== n) return;
      setBuilding(false);
      // A drawn part's id is its place in the list, which a part taken out (or a template's part count) changes: a part
      // hidden, selected or with its menu open stays so by its name, which is its own (QA review R4).
      const was = lastGood.current;
      if (e.data.ok && was && was.pick === forPick) {
        const move = follow(was.model, e.data.model!);
        setHidden((h) => new Set([...h].flatMap((id) => move(id) ?? [])));
        setSelected((s) => (s ? move(s) : s));
        setMenu((m) => { const id = m && move(m.id); return m && id ? { ...m, id } : null; });
      }
      setBuilt(e.data.ok ? { model: e.data.model!, err: "", pick: forPick } : { model: null, err: e.data.err ?? "", pick: forPick });
    };
    w.addEventListener("message", answer);
    w.postMessage({ seq: n, design: shownDesign, ...(rolled === undefined ? {} : { marker: rolled }) });
    return () => w.removeEventListener("message", answer);
  }, [shownDesign, rolled]);
  if (built.model) lastGood.current = { model: built.model, pick: built.pick };
  const refused = changes && built.err ? plainNames(built.err, settings) : "";
  const model = built.model ?? (refused ? lastGood.current?.model ?? null : null);
  const modelPick = built.model ? built.pick : lastGood.current?.pick;
  // Where a new plate or member starts (QA UX-03): 6 in past the right-hand end of every part built, the drawn ones
  // included, so it runs into nothing. The template's parts come from the model built for this design (a design from
  // scratch has none: the model on hand can still be the design open before, X 86 after a bed); the drawn parts are
  // placed here from the list itself, so one made a moment ago counts before the piece is rebuilt.
  const templateRight = useMemo(() => !model || modelPick !== pick || (base as { template?: string } | undefined)?.template === "blank@1" ? 0
    : Math.max(0, ...model.parts.filter((p) => p.shape !== "item" && !p.role.startsWith("drawn.")).map((p) => worldBox(p as never)[1])), [model, modelPick, pick, base]);
  const drawnRight = useMemo(() => rightOf(drawn), [drawn]);
  const buildError = !changes ? plainNames(built.err, settings) : "";
  // A new part waits until the design just picked is built: its template's parts are not known before (QA review R11).
  const drawHeld = built.pick !== pick;

  // The parts being drawn (QA BUG-04). An editor whose part is no longer in the list (taken back by Undo) draws a new part
  // in its place, so the list never gets a gap (QA BUG-05).
  const isNewEd = (e: Ed<Drawn> | null) => !!e && (!e.orig || !drawn.includes(e.orig));
  const upPlate: Update<PlateEd> = (f) => setPlateEd((e) => (e ? f(e) : e));
  const upMember: Update<Ed<DrawnMember>> = (f) => setMemberEd((e) => (e ? f(e) : e));
  const upFrame: Update<Ed<RectFrame>> = (f) => setFrameEd((e) => (e ? f(e) : e));
  /**
   * Where a new part of a kind starts (QA UX-03): past the piece, every drawn part and the parts still being drawn in the
   * other editors (QA review R2: a plate left open and a new member started at the same X).
   */
  const frameTubes = useMemo(() => { try { return frameEd ? rectFrame(frameEd.item) : []; } catch { return []; } }, [frameEd?.item]);
  const startFor = (kind: "plate" | "member" | "frame") => Math.max(templateRight, drawnRight,
    rightOf([...(kind !== "plate" && plateEd ? [plateEd.item] : []), ...(kind !== "member" && memberEd ? [memberEd.item] : []), ...(kind !== "frame" ? frameTubes : [])]));
  /** The design's drawn parts without the one an editor started from: what its part is checked beside. */
  const besides = (e: Ed<Drawn> | null) => (e?.orig ? drawn.filter((d) => d !== e.orig) : drawn);
  const plateOthers = useMemo(() => besides(plateEd), [drawn, plateEd?.orig]);
  const memberOthers = useMemo(() => besides(memberEd), [drawn, memberEd?.orig]);
  // A frame from a rectangle (WORKLIST C4): its four tubes, checked beside the rest, or why they cannot be made.
  const frameMade = useMemo(() => {
    if (!frameEd) return { ms: [] as DrawnMember[], why: "" };
    try { const ms = rectFrame(frameEd.item); checkDrawn([...drawn, ...ms]); return { ms, why: "" }; } catch (e) { return { ms: [] as DrawnMember[], why: (e as Error).message }; }
  }, [frameEd?.item, drawn]);
  // Unsaved work: the design's changes, and each part being drawn that something was done to.
  const pending = changes + [plateEd, memberEd, frameEd].filter((e) => differs(e)).length;
  /** Before the open design is left (another design, a version, a file, a new design): asked when anything would be lost. */
  function mayLeave(): boolean {
    return pending === 0 || window.confirm(`Leave without saving? ${pending} unsaved change${pending === 1 ? "" : "s"} will be lost.`);
  }
  /** Before a part being drawn is closed or replaced: asked when something was done to it. */
  function mayDrop(e: Ed<{ name: string }> | null, kind: string, isNew: boolean): boolean {
    if (!e || !differs(e)) return true;
    return window.confirm(isNew ? `Leave without saving? The ${kind} "${e.item.name}" is not a part yet; it will be lost.`
      : `Leave without saving? The changes to the ${kind} "${(e.orig ?? e.item).name}" will be lost.`);
  }
  /**
   * The Name box of the editor on show, the row of a made or updated part, and the button that draws a kind of part: the
   * panel's own, where the editor was (final review: from the toolbar a keyboard user walks some 40 Tabs back to the
   * panel), else the toolbar's.
   */
  const nameBox = () => document.querySelector<HTMLElement>("aside #plate-name, aside #member-name");
  const rowOf = (name: string) => () => [...document.querySelectorAll<HTMLElement>("aside table.drawn tbody tr")]
    .find((r) => r.querySelector("td")?.firstChild?.textContent === name)?.querySelector<HTMLElement>("button") ?? null;
  const drawButton = (kind: "plate" | "member") => () =>
    [document.querySelector<HTMLButtonElement>(`aside [data-panel-draw=${kind}]`), document.querySelector<HTMLButtonElement>(`[data-draw-${kind}]`)].find((b) => b && !b.disabled) ?? null;
  /** After an editor closes without making a part: the row it was opened from, else the button that draws that kind of part. */
  const backTo = (e: Ed<Drawn> | null, kind: "plate" | "member") => focusLater(() => (e?.orig ? rowOf(e.orig.name)() : null) ?? drawButton(kind)());
  /** Open the plate editor on a plate, or on a new one (null); a new one already open stays. */
  function openPlate(orig: DrawnPlate | null) {
    setStarting(null); setTab("sketch");
    if (plateEd && (orig ? plateEd.orig === orig : isNewEd(plateEd))) return;
    if (!mayDrop(plateEd, "plate", isNewEd(plateEd))) return;
    setPlateEd({ ...editor(orig, () => newPlate(plates.length + 1, startFor("plate"))), pat: PATTERN });
    focusLater(nameBox);
  }
  function openMember(orig: DrawnMember | null) {
    setStarting(null); setTab("members");
    if (memberEd && (orig ? memberEd.orig === orig : isNewEd(memberEd))) return;
    if (!mayDrop(memberEd, "member", isNewEd(memberEd))) return;
    setMemberEd(editor(orig, () => newMember(members.length + 1, startFor("member"))));
    focusLater(nameBox);
  }
  /** Each drawn part made by an update, to the part it updated: what Undo takes an open edit back to (QA review R6). */
  const updated = useRef(new WeakMap<Drawn, Drawn>());
  /**
   * Make the part being drawn a part of the design (or update the one it started from, orig), in its place in the list.
   * Once the piece is rebuilt, the view brings the made parts into sight if they are not (QA UX-01).
   */
  function commit(orig: Drawn | null, items: Drawn[], news?: string) {
    const at = orig ? drawn.indexOf(orig) : -1, next = [...drawn];
    // A new step goes in at the timeline's end marker when it is rolled back (D6); the marker then goes back to the end.
    const from = at >= 0 ? at : rolled ?? next.length;
    next.splice(from, at >= 0 ? 1 : 0, ...items);
    setDrawnDraft(next);
    say(news ?? (items.length === 1 ? `${items[0]!.name} ${at >= 0 ? "updated" : "is now a part"}` : `${items.length} parts made`));
    if (at >= 0 && items.length === 1) updated.current.set(items[0]!, orig!);
    inSight.current = items.map((_, k) => `drawn.${from + k + 1}`);
  }
  /** Move the step called `name` one place earlier or later, or turn it off or on (D6); what core refuses is said in words. */
  function stepAct(name: string, act: "earlier" | "later" | "off") {
    const i = drawn.findIndex((x) => x.name === name);
    if (i < 0) return;
    if (act === "off") {
      const { off: _, ...rest } = drawn[i] as DrawnStep & { off?: boolean };
      const was = (drawn[i] as { off?: boolean }).off === true;
      setDrawnDraft(drawn.map((x, k) => (k === i ? ({ ...rest, ...(was ? {} : { off: true }) } as DrawnStep) : x)) as typeof drawn);
      say(`${name} turned ${was ? "on" : "off"}`);
      return;
    }
    const to = act === "earlier" ? i - 1 : i + 2;
    try {
      if (to < 0 || to > drawn.length) { say(`${name} is already ${act === "earlier" ? "first" : "last"}`); return; }
      canMove(drawn as DrawnStep[], i, to);
    } catch (e) { say(e instanceof Refusal ? e.message : String(e)); return; }
    const next = [...drawn];
    next.splice(act === "earlier" ? i - 1 : i + 1, 0, ...next.splice(i, 1));
    setDrawnDraft(next);
    say(`${name} moved ${act}`);
  }
  const takeOut = (d: Drawn) => { say(`${d.name} taken out`); setDrawnDraft(drawn.filter((x) => x !== d)); focusLater(drawButton(d.kind === "member" ? "member" : "plate")); };
  /**
   * Undo every unsaved change. An editor on a part updated since the version opened stays an edit of that part as the
   * version has it (QA review R6: it became a new plate of the same name, a second copy); one on a part the version does
   * not have draws a new part (QA BUG-05).
   */
  const undoAll = () => {
    const back = <E extends Ed<Drawn>,>(e: E | null): E | null => {
      if (!e?.orig) return e;
      let o: Drawn | undefined = e.orig;
      while (o && !savedDrawn.includes(o)) o = updated.current.get(o);
      return o === e.orig ? e : { ...e, orig: o ?? null };
    };
    setPlateEd((e) => back(e)); setMemberEd((e) => back(e));
    setDraft({}); setDrawnDraft(null); setSizesDraft(null); dropWork(localStorage, rescueKey);
  };
  // The parts being drawn, shown in the view as ghosts (QA UX-01), made by the worker; the newest ask is the one kept.
  const ghostList = useMemo(() => [...(plateEd ? [plateEd.item] : []), ...(memberEd ? [memberEd.item] : []), ...frameMade.ms], [plateEd?.item, memberEd?.item, frameMade]);
  const ghostSeq = useRef(0);
  useEffect(() => {
    const n = ++ghostSeq.current, w = worker.current;
    if (!ghostList.length || !w) { viewer.current?.ghost([]); return; }
    const answer = (e: MessageEvent<{ ghost?: number; shown?: Shown[] }>) => { if (e.data.ghost === n) viewer.current?.ghost(e.data.shown ?? []); };
    w.addEventListener("message", answer);
    w.postMessage({ ghost: n, drawn: ghostList });
    return () => w.removeEventListener("message", answer);
  }, [ghostList]);
  // Closing or reloading the page warns while anything is unsaved or being drawn (QA BUG-04).
  const warn = useRef(false);
  warn.current = changes > 0 || !!(plateEd || memberEd || frameEd);
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => { if (warn.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, []);

  /**
   * Save the next version. While it is under way, what would change the design's parts or settings is held (QA review R3:
   * a part made then was dropped when the saved version opened); the parts being drawn stay open on the saved version.
   */
  async function saveVersion(by: string, why: string, as?: SaveFor): Promise<SaveAnswer> {
    setSaving(true);
    const sent = drawn;
    // The server's answer, or its refusal in plain words (QA M19): unreachable, a page of markup, plain text.
    const a: SaveAnswer = await ask<SaveAnswer>("/api/save", {
      from: base, params: draft, ...(drawnChanged || membersChanged || sketchesChanged ? { drawn: sent } : {}), ...(sizesChanged ? { sizes: sizesDraft } : {}), by, why, ...(firstSave ? { first: true } : {}), ...(as ? { as } : {}),
    });
    // A refusal names a setting, or who it is for, as its box does (UX-04, final review).
    if (!a.ok) { setSaving(false); return { ...a, refusal: plainNames(a.refusal ?? "", [...settings, ...WHO]) }; }
    let d: Entry[];
    try {
      const r = await fetch("/api/designs");
      if (!r.ok) throw new Error("not the list");
      d = (await r.json()) as Entry[];
    } catch {
      setSaving(false);
      setError(`Saved as ${a.version ?? "the next version"}, but the app could not get the list of designs back from its server. Reload the page to open it.`);
      return a;
    }
    dropWork(localStorage, rescueKey);
    carry.current = sent;
    const extra = designs.filter((x) => x.name.endsWith("(opened)"));
    const all = [...d, ...extra];
    setDesigns(all);
    setPick(Math.max(0, all.findIndex((x) => x.saved === a.saved)));
    return a;
  }

  /**
   * What changed (UI step 3): from the version before the open one to the piece as it is on screen (its unsaved changes
   * included), or, with no version before, from the open version to its unsaved changes. The server answers with
   * "ivaldi compare"'s own words.
   */
  /** Asks the server for a part's steps (opened up from the design) or for a list of steps built again up to a marker. */
  async function askSteps(part: string, ask: { design: unknown; part: string } | { features: unknown[]; upTo?: number; section?: { plane: "XY"; at: number } }) {
    try {
      const r = await fetch("/api/timeline", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ask) });
      const a = (await r.json()) as { ok: boolean; features?: unknown[]; steps?: StepOut[]; refusal?: string; measure?: SolidMeasure | null; section?: { area: number } | null };
      if (!a.ok) setSteps({ part, features: [], steps: [], error: `The steps were refused: ${a.refusal}` });
      else setSteps({ part, features: a.features ?? [], steps: a.steps ?? [], upTo: "upTo" in ask ? ask.upTo : undefined, measure: a.measure, section: a.section });
    } catch {
      setSteps({ part, features: [], steps: [], error: NO_ANSWER });
    }
  }

  async function whatChanged() {
    const me = versions.findIndex((v) => v.i === pick);
    const before = changes ? { name: designs[pick]!.name, design: base } : me > 0 ? { name: designs[versions[me - 1]!.i]!.name, design: designs[versions[me - 1]!.i]!.design } : null;
    if (!before || !shownDesign) return;
    const to = changes ? `${designs[pick]!.name} with ${changes} unsaved change${changes === 1 ? "" : "s"}` : designs[pick]!.name;
    try {
      const r = await fetch("/api/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: before.design, b: shownDesign, names: [before.name, to] }) });
      const a = (await r.json()) as { ok: boolean; text?: string; refusal?: string };
      setChanged({ from: before.name, to, text: a.ok ? a.text ?? "" : `The compare was refused: ${a.refusal}` });
    } catch {
      setChanged({ from: before.name, to, text: NO_ANSWER });
    }
  }

  /**
   * Start drawing a new design from scratch: who it is for and what it is, then its first plate. A customer, job and item
   * that already has a version (in the design list or the job record) is refused in words, naming the versions it has: a
   * new design starts at v1 (BUG-10, Dave 12 Dec 2026).
   */
  async function startScratch(s: { customer: string; job: string; item: string }) {
    const refuse = (refusal: string, bad?: string) => setStarting((now) => (now ? { ...now, refusal, bad } : now));
    const empty = (["customer", "job", "item"] as const).filter((k) => !s[k].trim()).map((k) => k[0]!.toUpperCase() + k.slice(1));
    if (empty.length) { refuse(`${FILL_IN}${empty.length === 1 ? empty[0] : `${empty.slice(0, -1).join(", ")} and ${empty[empty.length - 1]}`}`); return; }
    let ok: Design;
    try {
      ok = checkDesign({ schema: SCHEMA, customer: s.customer.trim(), job: s.job.trim(), item: s.item.trim(), version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] }) as Design;
    } catch (err) {
      // Named as the form names the box ("Customer", not "customer"), and that box marked (UX-04, final review).
      const t = err instanceof Error ? err.message : String(err);
      refuse(plainNames(t, WHO), WHO.find((w) => t.includes(`"${w.name}"`))?.name);
      return;
    }
    try {
      const q = new URLSearchParams({ customer: ok.customer, job: ok.job, item: ok.item });
      const r = await fetch(`/api/versions?${q}`);
      if (!r.ok) throw new Error("no answer");
      const had = (await r.json()) as { said: string };
      if (had.said) { refuse(had.said); return; }
    } catch { refuse("The app could not check with its server which versions this item already has. Try again."); return; }
    if (!mayLeave()) return;
    const all = [...designs, { name: `${ok.customer}: ${ok.item} ${ok.version} (new, not saved)`, design: ok, fresh: true }];
    firstPlate.current = true;
    setDesigns(all); setPick(all.length - 1); setStarting(null);
  }

  /** Open a design file from anywhere on this computer: read in the browser, checked, added to the list and shown. */
  async function openFile(f: File | undefined) {
    if (!f) return;
    try {
      const d = checkDesign(JSON.parse(await f.text()), true); // a broken step opens as broken, and says why
      setOpenedFile("");
      if (!mayLeave()) return;
      const all = [...designs, { name: `${f.name} (opened)`, design: d }];
      setDesigns(all);
      setPick(all.length - 1);
    } catch (e) {
      setOpenedFile(`${f.name} is not a design Ivaldi CAD can open: ${e instanceof SyntaxError ? "it is not JSON" : e instanceof Error ? e.message : String(e)}`);
    }
  }

  useEffect(() => {
    if (!host.current || viewer.current) return;
    const v = new Viewer(host.current);
    v.onPick = (id) => { setSelected(id); if (id) setTab("part"); };
    // A face picked for the sketch: picking stops, and the sketch hears which face of which part, and the part itself.
    v.onFace = (f: FaceHit) => {
      const then = faceThen.current;
      faceThen.current = null;
      setFacing(false);
      const part = lastGood.current?.model.parts.find((p) => p.id === f.id);
      then?.({ ...f, name: part?.name ?? f.id, part: part && part.shape !== "item" ? part : undefined });
    };
    v.onMeasure = (m) => setMeasured(m ?? "first");
    v.onHover = (id, x, y) => setTip(id ? { id, x, y } : null);
    v.onMenu = (id, x, y) => { setTip(null); setMenu({ id, x, y }); };
    v.format = (x) => `${fraction(x)}"`;
    viewer.current = v;
  }, []);

  // A new design starts fresh; a changed setting rebuilds in place: the camera, selection and tree stay where they were.
  useEffect(() => {
    // A design that cannot be built leaves nothing of the piece before it on screen.
    if (!model) { viewer.current?.show([]); return; }
    const fresh = shownPick.current !== pick;
    shownPick.current = pick;
    stopPlay(); setApart(0); apartRef.current = 0; setMeasured(null); setTip(null);
    viewer.current?.show(model.shown, !fresh, model.side);
    if (fresh) { setSelected(null); setOnly(""); setOpened(new Set()); setHidden(new Set()); inSight.current = null; }
    else { viewer.current?.select(selected); viewer.current?.hide(hidden); viewer.current?.isolate(only || null, xray); }
    // A part just made: in sight, or the view frames it (QA UX-01).
    const roles = inSight.current, ids = roles ? model.parts.filter((p) => roles.includes(p.role)).map((p) => p.id) : [];
    if (ids.length) { inSight.current = null; viewer.current?.keepInSight(ids); }
  }, [model]);
  // Hidden, picked and show-only reach the view as the click is handled, not after the next frame: on a busy PC that frame
  // is late and the view lagged the tree's eyes and the X-ray button (found on Dave's PC, 13 Dec 2026). A new model
  // takes them in its own effect above, after it is shown.
  useLayoutEffect(() => { viewer.current?.hide(hidden); }, [hidden, model]);
  useEffect(() => { viewer.current?.section(axis || null, at); }, [axis, at, model]);
  useEffect(() => { viewer.current?.explode(apart); if (apart > 0 && fresh) { setFresh(false); store("ivaldi.explodeUsed", "yes"); } }, [apart, model]);
  useEffect(() => { viewer.current?.measure(measuring); setMeasured(null); if (measuring) setFacing(false); }, [measuring]);
  // The saved copy of the plate being edited sits where the plate is drawn: a face is picked through it (D1 review R1). Found
  // by its name, as the part menu finds a drawn part (QA review R5).
  const ownCopy = plateEd?.orig && !isNewEd(plateEd) ? model?.parts.find((p) => /^drawn\.\d+$/.test(p.role) && p.where === plateEd.orig!.name)?.id ?? null : null;
  useLayoutEffect(() => { viewer.current?.pickFace(facing, ownCopy); if (!facing) faceThen.current = null; }, [facing, ownCopy]);
  // Picking a face is for the plate on show: it stops when another tab opens, the sketch closes or New from scratch covers
  // it, or another plate's editor takes its place (D1 review R3: a hidden click moved the plate, and picking carried over
  // to the plate of the next design).
  useLayoutEffect(() => { setFacing(false); }, [tab, starting !== null, plateEd?.start]);
  useLayoutEffect(() => { viewer.current?.select(selected); }, [selected]);
  useLayoutEffect(() => { viewer.current?.isolate(only || null, xray); }, [only, xray, model]);
  useEffect(() => { viewer.current?.dims(sizes); }, [sizes, model]);
  useLayoutEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; store("ivaldi.theme", dark ? "dark" : "light"); }, [dark]);

  // Click Explode and it plays: apart on its own; clicked again when apart it goes back together; clicked while
  // moving it stops where it is. Touching the slider stops it too, so the two never fight (Gorilla Tables, 7 Dec).
  function stopPlay() { if (playRef.current) { cancelAnimationFrame(playRef.current.raf); playRef.current = null; setPlaying(null); } }
  function play() {
    if (playRef.current) return stopPlay();
    const from = apartRef.current, to = from >= 0.5 ? 0 : 1;
    const dur = 250 + 3200 * Math.abs(to - from), t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      // The ref is written here and at the slider, never from an effect: an effect runs after the paint, or at the
      // start of the next render, so on a slow computer it put back where the piece was a frame ago.
      setApart(apartRef.current = from + (to - from) * k);
      if (k >= 1) { playRef.current = null; setPlaying(null); return; }
      playRef.current = { to, raf: requestAnimationFrame(step) };
    };
    playRef.current = { to, raf: requestAnimationFrame(step) };
    setPlaying(playRef.current);
  }
  const xTo = playing ? playing.to : apart >= 0.5 ? 0 : 1;
  const xLabel = playing ? "Stop" : xTo ? "Explode" : "Assemble";

  // Keys for every tool; never while typing in a box. Escape types nothing, so it stops picking a face or measuring from a
  // box too (D1 review R8: the hint says Escape stops).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "Escape" && !(e.ctrlKey || e.metaKey || e.altKey)) { setMeasuring(false); setFacing(false); }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setFinding(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
      if (!lettersRef.current && e.key !== "Escape") return;
      const v = viewer.current;
      // The spacebar opens the search only with the 3D view in focus (it presses buttons everywhere else).
      if (e.key === " " && t?.tagName === "CANVAS") { setFinding(true); e.preventDefault(); return; }
      const act: Record<string, () => void> = {
        e: () => play(), q: () => look(!quickRef.current), x: () => setXray((o) => !o), s: () => setSizes((o) => !o), d: () => setDark((o) => !o),
        m: () => setMeasuring((o) => !o), i: () => v?.view("iso"), f: () => v?.view("front"), b: () => v?.view("back"),
        l: () => v?.view("left"), r: () => v?.view("right"), t: () => v?.view("top"), "?": () => setKeys((o) => !o),
        Escape: () => setKeys(false),
      };
      const a = act[e.key] ?? act[e.key.toLowerCase()];
      if (a) { a(); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const quickRef = useRef(false);
  // The 3D view's name for a screen reader: the piece on show (QA 2026-12-09, H10).
  // Item and version, not the list's name: "(house design)" in a name would match the Design list's label too.
  const shownItem = designs[pick]?.design as { item?: string; version?: string } | undefined;
  const pieceName = shownItem?.item ? `${shownItem.item} ${shownItem.version ?? ""}`.trim() : "";
  useEffect(() => { if (pieceName) viewer.current?.label(pieceName); }, [pieceName]);

  const hover = (ids: string[]) => viewer.current?.hover(ids);
  // Straight to the viewer, not through an effect, so the picture changes on the very next frame.
  const look = (on: boolean) => { quickRef.current = on; setQuick(on); viewer.current?.quick(on); };
  const part = model?.parts.find((p) => p.id === selected);
  const assemblies = model ? [...new Set(model.parts.filter((p) => p.shape !== "item").map((p) => p.assembly))] : [];
  const bad = model?.checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").length ?? 0;
  const views: [View, string][] = [["iso", "Iso"], ["front", "Front"], ["back", "Back"], ["left", "Left"], ["right", "Right"], ["top", "Top"]];
  const tabs: [Tab, string][] = [["params", Object.keys(draft).length ? `Parameters (${Object.keys(draft).length})` : "Parameters"], ["sketch", plates.length ? `Sketch (${plates.length})` : "Sketch"], ["members", members.length ? `Members (${members.length})` : "Members"], ["part", "Part"], ["parts", "Parts"], ["cut", "Cut list"], ["checks", bad ? `Checks (${bad} failing)` : "Checks"]];
  const design = (designs[pick]?.design ?? {}) as { template?: string; params?: Record<string, unknown>; item?: string; version?: string; overrides?: { part: string; why: string }[] };
  const { template } = design;
  // The piece's versions: every design in the list of the same customer, job and item, in the list's order (saved ones
  // after the house design they came from, oldest first).
  const same = (d: unknown) => {
    const x = d as { customer?: string; job?: string; item?: string } | undefined, y = designs[pick]?.design as typeof x;
    return !!x && !!y && x.customer === y.customer && x.job === y.job && x.item === y.item;
  };
  const versions = designs.map((d, i) => ({ i, version: String((d.design as { version?: string }).version ?? "") })).filter((v) => same(designs[v.i]!.design));
  // Shop files come from a saved version only, with nothing unsaved: the job record then says which version made them.
  const shopFrom = changes === 0 ? designs[pick]?.saved : undefined;
  const shopWhy = shopFrom ? "Laser files, saw list, steel and buy lists, exports and drawings for this saved version"
    : changes ? "Save the unsaved changes first: shop files are made from a saved version" : "Save it first: shop files are made from a saved version (change a setting or draw a part, then save it)";
  const canCompare = changes > 0 || versions.findIndex((v) => v.i === pick) > 0;
  const params = (shownDesign as { params?: Record<string, unknown> } | undefined)?.params;
  const solids = model ? model.parts.filter((p) => p.shape !== "item") : [];
  const toggle = (set: Set<string>, ids: string[], on: boolean) => { const n = new Set(set); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; };
  const tipPart = tip && model?.parts.find((p) => p.id === tip.id);
  const cutLine = part && model ? onCutList(model.cut, part.id) : null;

  /** A part's menu opened from the keyboard: under the name it was opened on. */
  const menuAt = (id: string, el: HTMLElement) => { const r = el.getBoundingClientRect(); setMenu({ id, x: r.left + 12, y: r.bottom }); };
  const menuPart = menu && model?.parts.find((p) => p.id === menu.id);
  // END-RESULT B4: a drawn plate's menu opens its sketch. The part is found by its name in the drawn list as it is now, not
  // by its place: while a change is refused the view keeps the last good piece, built from an older list (QA review R5). A
  // part no longer in the list has no Edit.
  const drawnItem = menuPart && /^drawn\.\d+$/.test(menuPart.role) ? drawn.find((d) => d.name === menuPart.where) : undefined;
  const menuItems = menuPart ? [
    ...(drawnItem?.kind === "plate" ? [{ label: "Edit sketch", run: () => openPlate(drawnItem) }] : []),
    ...(drawnItem?.kind === "member" ? [{ label: "Edit member", run: () => openMember(drawnItem) }] : []),
    { label: "What is it", run: () => { setSelected(menuPart.id); setTab("part"); } },
    { label: "Show in cut list", run: () => { setSelected(menuPart.id); setTab("cut"); } },
    { label: "Open up into steps", run: () => { setShopping(false); setRendering(false); setChanged(null); setSteps({ part: menuPart.name, features: [], steps: [] }); void askSteps(menuPart.name, { design: shownDesign, part: menuPart.name }); } },
    { label: "Hide it", run: () => setHidden(toggle(hidden, [menuPart.id], true)) },
    { label: "Show only its assembly", run: () => setOnly(menuPart.assembly) },
    { label: "Show everything", run: () => { setOnly(""); setHidden(new Set()); } },
  ] : [];

  return (
    <div class="app">
      <header>
        <h1 class="sr-only">Ivaldi CAD</h1>
        <span class="brand" title="Ivaldi CAD by Ergane Group">
          <Mark />
          <span class="word">Ivaldi <span class="cad">CAD</span></span>
          <span class="by">by Ergane Group</span>
        </span>
        <select aria-label="Design" value={pick} onChange={(e) => {
          const el = e.target as HTMLSelectElement, i = Number(el.value);
          if (i !== pick && mayLeave()) setPick(i); else el.value = String(pick);
        }}>
          {designs.map((d, i) => <option value={i}>{d.name}</option>)}
        </select>
        <label class="open" title="Open a design file from this computer">Open<input type="file" accept=".json,application/json" onChange={(e) => { const i = e.target as HTMLInputElement; void openFile(i.files?.[0]); i.value = ""; }} /></label>
        {openErr && <span class="opened-error" role="alert">{openErr}</span>}
        {template && <span class="kind" title="What this is sold as (gerardenfabrication.com and Etsy)">{shownName(template, params)}</span>}
        {model && <span class="meta">{model.parts.length} parts, {model.cut.weightLb.toFixed(1)} lb, built in {model.ms.toFixed(0)} ms</span>}
        {model && <span class={bad ? "badge bad" : model.parts.length ? "badge good" : "badge"}>{bad ? `${bad} check${bad === 1 ? "" : "s"} failing` : model.parts.length ? "every check passes" : "nothing to check yet"}</span>}
        <span class="spacer" />
        <button class={dark ? "icon on" : "icon"} aria-label="Dark" aria-pressed={dark} title="Dark look (D)" onClick={() => setDark(!dark)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" /></svg></button>
        <button class="icon" aria-label="Find a tool" title="Find a tool (Ctrl+K)" onClick={() => setFinding(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg></button>
        <button class={keys ? "icon on" : "icon"} aria-label="Keys" aria-pressed={keys} title="Keys: the keyboard keys (?)" onClick={() => setKeys(!keys)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg></button>
      </header>
      <div class="toolbar" role="toolbar" aria-label="Tools">
        <div class="group">
          <div class="items">
            <select aria-label="Show" value={only} onChange={(e) => setOnly((e.target as HTMLSelectElement).value)}>
              <option value="">Show everything</option>
              {assemblies.map((a) => <option value={a}>Only {a}</option>)}
            </select>
            <button class={xray ? "tool on" : "tool"} aria-pressed={xray} title="Show-only keeps the rest as glass (X)" onClick={() => setXray(!xray)}><Icon name="xray" /><span>X-ray</span></button>
            <button class={`tool xbtn${fresh ? " fresh" : ""}${playing ? " on" : ""}`} aria-pressed={!!playing}
              title={playing ? "Stop here (E)" : xTo ? "Take the piece apart (E)" : "Put the piece back together (E)"} onClick={play}><Icon name={playing ? "stop" : xTo ? "explode" : "assemble"} /><span>{xLabel}</span></button>
            <input type="range" aria-label="Explode amount" min={0} max={1} step={0.01} value={apart} aria-valuetext={`${Math.round(apart * 100)}%`}
              onInput={(e) => { stopPlay(); setApart(apartRef.current = Number((e.target as HTMLInputElement).value)); }} />
            <span class="xpct">{Math.round(apart * 100)}%</span>
          </div>
          <span class="label">Design</span>
        </div>
        <div class="group">
          <div class="items">
            <button class="tool" data-new-scratch title="A new design with no template under it: every part drawn" onClick={() => { setTab("sketch"); setStarting({ customer: "", job: "", item: "", refusal: "" }); focusLater(() => document.getElementById("new-customer")); }}><Icon name="scratch" /><span>New from scratch</span></button>
            <button class="tool" data-draw-plate disabled={drawHeld} title={drawHeld ? HELD : "Draw a plate on the front, top or side: outline, holes and slots, out to the laser"} onClick={() => openPlate(null)}><Icon name="plate" /><span>Draw a plate</span></button>
            <button class="tool" data-draw-member disabled={drawHeld} title={drawHeld ? HELD : "Draw a tube, angle, channel or strap from one point to another, out to the saw list"} onClick={() => openMember(null)}><Icon name="member" /><span>Draw a member</span></button>
          </div>
          <span class="label">Sketch</span>
        </div>
        <div class="group">
          <div class="items">
            <button class={measuring ? "tool on" : "tool"} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}><Icon name="measure" /><span>Measure</span></button>
            <label>Section <select aria-label="Section" value={axis} onChange={(e) => setAxis((e.target as HTMLSelectElement).value as Axis | "")}>
              <option value="">off</option><option value="x">across X</option><option value="y">across Y</option><option value="z">across Z</option>
            </select></label>
            {axis && <input type="range" aria-label="Section position" min={0} max={1} step={0.005} value={at} onInput={(e) => setAt(Number((e.target as HTMLInputElement).value))} />}
            <button class={sizes ? "tool on" : "tool"} aria-pressed={sizes} title="Overall sizes on the model (S)" onClick={() => setSizes(!sizes)}><Icon name="sizes" /><span>Sizes</span></button>
          </div>
          <span class="label">Inspect</span>
        </div>
        <div class="group">
          <div class="items">
            <button class="tool" data-shop disabled={!shopFrom} title={shopWhy} onClick={() => { setChanged(null); setRendering(false); setShopping(true); }}><Icon name="shop" /><span>Make shop files</span></button>
          </div>
          <span class="label">Shop</span>
        </div>
        <div class="group">
          <div class="items">
            <span class="pair" role="group" aria-label="Look">
              <button class={quick ? "tool" : "tool on"} aria-pressed={!quick} onClick={() => look(false)}><Icon name="working" /><span>Working view</span></button>
              <button class={quick ? "tool on" : "tool"} aria-pressed={quick} onClick={() => look(true)}><Icon name="quick" /><span>Quick view</span></button>
            </span>
            <button class="tool" data-render disabled={!shopFrom} title={shopFrom ? "The approval set of four views, rendered in Blender on this computer" : shopWhy.replace("shop files are", "renders are")}
              onClick={() => { setChanged(null); setShopping(false); setRendering(true); }}><Icon name="render" /><span>Approval renders</span></button>
          </div>
          <span class="label">Render</span>
        </div>
        {measuring && <span class="readout">{measured === null ? "Click a first point" : measured === "first" ? "Click a second point"
          : `${fraction(measured.d)} (X ${fraction(measured.dx)}, Y ${fraction(measured.dy)}, Z ${fraction(measured.dz)}); ${measured.d.toFixed(4)}`}</span>}
      </div>
      <main>
        <nav class="browser" aria-label="Browser">
          <div class="head">Browser</div>
          {model && <ul role="tree" aria-label="Parts tree">
            <li role="treeitem" aria-expanded="true">
              <div class="row root"><span class="name">{design.item ?? "Design"} {design.version ?? ""}</span></div>
              <ul role="group">
                {assemblies.map((a) => {
                  const ids = solids.filter((p) => p.assembly === a).map((p) => p.id);
                  const open = opened.has(a), shown = ids.some((id) => !hidden.has(id));
                  return (
                    <li role="treeitem" class="assembly" aria-expanded={open}>
                      <div class="row">
                        <button class="caret" aria-label={`${open ? "Close" : "Open"} ${a}`} onClick={() => setOpened(toggle(opened, [a], !open))}>{open ? "\u25BE" : "\u25B8"}</button>
                        <button class={`eye${shown ? "" : " off"}`} aria-label={`Visible: ${a}`} aria-pressed={shown} title={shown ? `Hide ${a} in the view` : `Bring ${a} back`}
                          onClick={() => setHidden(toggle(hidden, ids, shown))}><Eye open={shown} /></button>
                        <button class="name" onMouseEnter={() => hover(ids)} onMouseLeave={() => hover([])} onFocus={() => hover(ids)} onBlur={() => hover([])}
                          onClick={() => setOpened(toggle(opened, [a], !open))}>{a}</button>
                        <span class="count">{ids.length}</span>
                      </div>
                      {open && <ul role="group">{solids.filter((p) => p.assembly === a).map((p) => (
                        <li role="treeitem" class={`part${p.id === selected ? " sel" : ""}`}>
                          <div class="row">
                            <button class={`eye${hidden.has(p.id) ? " off" : ""}`} aria-label={`Visible: ${p.name}`} aria-pressed={!hidden.has(p.id)}
                              onClick={() => setHidden(toggle(hidden, [p.id], !hidden.has(p.id)))}><Eye open={!hidden.has(p.id)} /></button>
                            <button class="name" onMouseEnter={() => hover([p.id])} onMouseLeave={() => hover([])} onFocus={() => hover([p.id])} onBlur={() => hover([])}
                              onClick={() => { setSelected(p.id); setTab("part"); }} onContextMenu={(e) => { e.preventDefault(); setMenu({ id: p.id, x: e.clientX, y: e.clientY }); }}
                              onKeyDown={(e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); menuAt(p.id, e.currentTarget as HTMLElement); } }}>{p.name}</button>
                          </div>
                        </li>))}</ul>}
                    </li>
                  );
                })}
              </ul>
            </li>
          </ul>}
        </nav>
        <div class="view" ref={host}>
          <span class={news ? "said on" : "said"} role="status" data-news>{news}</span>
          <div class="views">
            <ViewCube viewer={viewer} />
            <div class="named">{views.map(([v, label]) => <button onClick={() => viewer.current?.view(v)}>{label}</button>)}</div>
          </div>
          <div class="nav" role="group" aria-label="Navigation">
            <button title="Back to the iso view (I)" onClick={() => viewer.current?.view("iso")}><Icon name="home" /><span>Home</span></button>
            <button title="Frame the whole piece, and any part being drawn, from here" onClick={() => viewer.current?.fit()}><Icon name="fit" /><span>Fit</span></button>
          </div>
          {viewer.current && !viewer.current.ok && <p class="note">This browser cannot draw 3D (WebGL is off).</p>}
          {listed && designs.length === 0 && !error && <p class="note" data-empty-list role="status">There are no designs yet. Start one with New from scratch, or open a design file.</p>}
          {!model && !error && !buildError && !workerErr && !(listed && designs.length === 0) && <Splash listed={listed} />}
          {building && model && <div class="building" role="status">Building the piece...</div>}
          {tipPart && !measuring && !menu && <div class="tip" role="tooltip" style={{ left: `${tip!.x + 14}px`, top: `${tip!.y + 14}px` }}>
            <b>{tipPart.name}</b><span>{tipPart.assembly}; {properties(tipPart).filter(([k]) => /Size|Length|Stock/.test(k)).map(([k, v]) => `${k.toLowerCase()} ${v}`).join("; ")}</span>
          </div>}
          {finding && <Search onClose={() => setFinding(false)} />}
          {keys && <Keys letters={letters} onLetters={(on) => { setLetters(on); store("ivaldi.letterKeys", on ? "on" : "off"); }} />}
        </div>
        <aside>
          <nav class="tabs" role="tablist" aria-label="Side panel" onKeyDown={(e) => {
            // WAI-ARIA tabs: Left and Right (wrapping), Home and End move between tabs; only the open tab is in the Tab order.
            const i = tabs.findIndex(([t]) => t === tab), n = tabs.length;
            const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
            if (to < 0) return;
            e.preventDefault(); setTab(tabs[to]![0]);
            (e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[to])?.focus();
          }}>{tabs.map(([t, label]) => <button role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} class={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>)}</nav>
          <h2 class="sr-only">{tabs.find(([t]) => t === tab)![1].replace(/ \(.*\)$/, "")}</h2>
          {rescue && changes === 0 && (
            <p class="note" role="status">Unsaved changes from before the app closed.{" "}
              <button onClick={() => { setDraft(rescue.draft as Draft); setDrawnDraft(rescue.drawn as Drawn[] | null); setSizesDraft((rescue.sizes ?? null) as NamedSize[] | null); setRescue(null); }}>Restore</button>{" "}
              <button onClick={() => { dropWork(localStorage, rescueKey); setRescue(null); }}>Discard</button></p>
          )}
          {(error || buildError || workerErr) && <p class="error" role="alert">{error || workerErr || buildError}</p>}
          {templatesErr && <p class="error" role="alert">The list of templates could not be loaded, so settings are missing. <button onClick={loadTemplates}>Try again</button></p>}
          {base && tab === "params" && <Params info={info} params={base.params ?? {}}
            draft={draft} setDraft={setDraft} refused={refused} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave} form={form} setForm={setForm}
            others={(drawnChanged ? 1 : 0) + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0) + (sizesChanged ? 1 : 0)} onUndo={undoAll} />}
          {base && tab === "params" && shownDesign && <SizesTable design={shownDesign as Design} onChange={(n) => { setSizesDraft(n.sizes ?? []); if (n.drawn !== shownDesign.drawn) setDrawnDraft((n.drawn ?? []) as Drawn[]); }} />}
          {tab === "sketch" && starting && <form class="sketch new-scratch" aria-label="New design from scratch" onSubmit={(e) => { e.preventDefault(); void startScratch(starting); }}>
            <p class="hint">A design with no template under it: every part is drawn. Who is it for, and what is it?</p>
            <table class="props"><tbody>
              {(["customer", "job", "item"] as const).map((k) => <tr><th><label for={`new-${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</label></th>
                <td><input id={`new-${k}`} aria-invalid={(starting.refusal.startsWith(FILL_IN) && !starting[k].trim()) || (!!starting.refusal && starting.bad === k) ? "true" : undefined} value={starting[k]} onInput={(e) => setStarting({ ...starting, [k]: (e.target as HTMLInputElement).value, refusal: "", bad: undefined })} /></td></tr>)}
            </tbody></table>
            {starting.refusal && <p class="refusal" role="alert">{starting.refusal}</p>}
            <div class="savebar"><button type="button" onClick={() => { setStarting(null); focusLater(() => drawButton("plate")() ?? document.querySelector<HTMLElement>("[data-new-scratch]")); }}>Cancel</button><span class="count" /><button class="primary" type="submit">Start drawing</button></div>
          </form>}
          {base && tab === "sketch" && !starting && !plateEd && <Sketcher sketches={sketches}
            onNew={() => setDrawnDraft((cur) => { const l = cur ?? savedDrawn; return [...l, startSketch(nextSketchName(sketchesOf(l).map((k) => k.name)))] as unknown as Drawn[]; })}
            onPut={(was, now) => setDrawnDraft((cur) => ((cur ?? savedDrawn) as DrawnStep[]).map((d) => (d.kind === "sketch" && d.name === was.name ? now : d)) as unknown as Drawn[])}
            onTakeOut={(k) => setDrawnDraft((cur) => (cur ?? savedDrawn).filter((d) => !((d as DrawnStep).kind === "sketch" && d.name === k.name)))} />}
          {base && tab === "sketch" && !starting && <Sketch plates={plates} saved={savedPlates} ed={plateEd} setEd={upPlate} others={plateOthers} isNew={isNewEd(plateEd)}
            onOpen={openPlate} onTakeOut={takeOut} onCancel={() => { if (mayDrop(plateEd, "plate", isNewEd(plateEd))) { setPlateEd(null); backTo(plateEd, "plate"); } }}
            onCommit={() => { if (plateEd) { commit(isNewEd(plateEd) ? null : plateEd.orig, [plateEd.item]); setPlateEd(null); focusLater(rowOf(plateEd.item.name)); } }}
            refused={refused} elsewhere={Object.keys(draft).length + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} facing={facing}
            pickFace={(then) => { faceThen.current = then; setFacing(!!then); if (then) setMeasuring(false); }} />}
          {base && tab === "members" && <Members members={members} saved={savedMembers} ed={memberEd} setEd={upMember} others={memberOthers} isNew={isNewEd(memberEd)}
            frame={frameEd} setFrame={upFrame} frameMade={frameMade}
            onOpen={openMember} onTakeOut={takeOut} onCancel={() => { if (mayDrop(memberEd, "member", isNewEd(memberEd))) { setMemberEd(null); backTo(memberEd, "member"); } }}
            onCommit={() => { if (memberEd) { commit(isNewEd(memberEd) ? null : memberEd.orig, [memberEd.item]); setMemberEd(null); focusLater(rowOf(memberEd.item.name)); } }}
            onFrame={() => { if (!frameEd) setFrameEd(editor(null, () => newFrame(members.length + 1, startFor("frame")))); focusLater(() => document.querySelector<HTMLElement>('aside input[aria-label="Frame name"]')); }}
            onFrameCancel={() => { if (mayDrop(frameEd, "frame", true)) { setFrameEd(null); focusLater(() => document.querySelector<HTMLElement>("aside [data-draw-frame]")); } }}
            onFrameMake={() => {
              if (!frameEd || !frameMade.ms.length) return;
              commit(null, frameMade.ms, `${frameEd.item.name} is now ${frameMade.ms.length} parts`); setFrameEd(null); focusLater(rowOf(frameMade.ms[0]!.name));
            }}
            refused={refused} elsewhere={Object.keys(draft).length + (drawnChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} />}
          {model && tab === "part" && (part ? (
            <div>
              <table class="props"><tbody>{properties(part).map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}
                {cutLine && <tr><th>On the cut list</th><td>{cutLine} <button class="link" onClick={() => setTab("cut")}>Show in cut list</button></td></tr>}
              </tbody></table>
            </div>
          ) : <p class="hint">Click a part in the view or the part list to see what it is.</p>)}
          {model && tab === "parts" && (
            <table class="list"><thead><tr><th>Part</th><th>Assembly</th></tr></thead><tbody>
              {model.parts.map((p) => (
                <tr class={p.id === selected ? "sel" : ""} onMouseEnter={() => hover([p.id])} onMouseLeave={() => hover([])}
                  onClick={() => { if (p.shape !== "item") setSelected(p.id); setTab("part"); }}>
                  <td><button class="pick" onFocus={() => hover([p.id])} onBlur={() => hover([])}
                    onClick={(e) => { e.stopPropagation(); if (p.shape !== "item") setSelected(p.id); setTab("part"); }}>{p.name}</button></td><td>{p.assembly}</td>
                </tr>))}
            </tbody></table>
          )}
          {model && tab === "cut" && <Cut cut={model.cut} hover={hover} selected={selected} />}
          {model && tab === "checks" && <Checks checks={model.checks} />}
        </aside>
      </main>
      {menu && menuPart && <PartMenu title={menuPart.name} x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />}
      <footer class="timeline" aria-label="Timeline">
        <ol>
          {template && <li class="step template" title={`${template}: ${JSON.stringify(params ?? {})}`}><Icon name="template" />Template: {shownName(template, params)}</li>}
          {(design.overrides ?? []).map((o, i) => <li class="step move" title={o.why}><Icon name="move" />Move {i + 1}: {o.part}</li>)}
          {(drawn as (Drawn | DrawnSketch)[]).map((d, i) => {
            // What became of this step (core steps.ts): broken ones are red with the reason, waiting ones say what they wait on, off ones are struck through.
            const st = model?.steps.find((x) => x.name === d.name), state = st?.state ?? "built", later = rolled !== undefined && i >= rolled;
            const mark = { "data-step": d.name, "data-state": state } as const, why = st?.why ? `${st.why}. ` : state === "off" ? "Turned off. " : "";
            return d.kind === "sketch"
              ? <li {...mark} class={`step drawn sketch-step ${state}${later ? " later" : ""}`} title={`${why}Sketch on the ${d.plane}: ${Object.keys(d.points).length} points; open the Sketch tab to edit`}><Icon name="sketch" />Sketch: {d.name}</li>
              : d.kind === "plate"
              ? <li><button {...mark} class={`step drawn ${state}${later ? " later" : ""}`} title={`${why}${"sketch" in d ? `Made from ${d.sketch}` : `Drawn on the ${d.plane}: ${fraction(d.w)} x ${fraction(d.h)}`}; click to edit`} onClick={() => openPlate(d)}><Icon name="plate" />Plate: {d.name}</button></li>
              : <li><button {...mark} class={`step drawn member ${state}${later ? " later" : ""}`} title={`${why}${d.stock} from ${d.from.map(fraction).join(", ")} to ${d.to.map(fraction).join(", ")}; click to edit`} onClick={() => openMember(d)}><Icon name="member" />Member: {d.name}</button></li>;
          })}
          {drawn.length > 0 && <li class="rollback"><label>Show the piece after <select aria-label="Roll back to" value={rolled ?? drawn.length} onChange={(e) => { const n = Number((e.target as HTMLSelectElement).value); setMarker(n >= drawn.length ? null : n); }}>
            <option value={drawn.length}>every step</option>
            {drawn.slice(0, -1).map((d, i) => <option value={i + 1}>step {i + 1}: {d.name}</option>)}
          </select></label>{rolled !== undefined && <span class="rolled-note"> Steps after it are out of the view; saving keeps every step.</span>}</li>}
          {drawn.length > 0 && <li class="step-actions" role="group" aria-label="Change a step"><label>Step <select aria-label="Step to change" value={stepPick && drawn.some((x) => x.name === stepPick) ? stepPick : drawn[0]!.name} onChange={(e) => setStepPick((e.target as HTMLSelectElement).value)}>
            {drawn.map((d) => <option value={d.name}>{d.name}</option>)}
          </select></label>
            {(["earlier", "later", "off"] as const).map((a) => <button class="step" onClick={() => stepAct(stepPick && drawn.some((x) => x.name === stepPick) ? stepPick : drawn[0]!.name, a)}><Icon name="move" />{a === "off" ? "Turn off or on" : `Move ${a}`}</button>)}</li>}
          {versions.length > 0 && <li class="versions"><ol aria-label="Versions">
            {versions.map((v) => <li><button class={v.i === pick ? "step version on" : "step version"} aria-current={v.i === pick ? "step" : undefined}
              title={`Open ${designs[v.i]!.name}`} onClick={() => { if (v.i !== pick && mayLeave()) setPick(v.i); }}><Icon name="version" />{v.version}</button></li>)}
          </ol></li>}
          {changes > 0 && <li class="step draft" title={Object.entries(draft).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join("; ")}><Icon name="draft" />{changes} unsaved change{changes === 1 ? "" : "s"}</li>}
          <li><button class="step compare" disabled={!canCompare} onClick={() => { setShopping(false); setRendering(false); void whatChanged(); }}
            title={canCompare ? "What changed from the version before, and what it did" : "There is no version before this one and nothing changed yet"}>What changed</button></li>
        </ol>
        {rendering && shopFrom && <RenderPanel saved={shopFrom} name={designs[pick]!.name} onClose={() => setRendering(false)} />}
        {shopping && shopFrom && <ShopPanel saved={shopFrom} name={designs[pick]!.name} onClose={() => setShopping(false)} />}
        {steps && <StepsPanel s={steps} onRollBack={(i) => void askSteps(steps.part, { features: steps.features, upTo: i })} onSection={(at) => void askSteps(steps.part, { features: steps.features, ...(steps.upTo !== undefined ? { upTo: steps.upTo } : {}), section: { plane: "XY", at } })} onClose={() => setSteps(null)} />}
        {changed && <section class="changes" aria-label="What changed">
          <header><span>From {changed.from} to {changed.to}</span><button onClick={() => setChanged(null)}>Close</button></header>
          <pre>{changed.text}</pre>
        </section>}
      </footer>
    </div>
  );
}

interface StepOut { words: string; status: string; message?: string; volume?: number }
/** What the server measured of a part as built to the marker (brep measure.ts): inches, box as [x0, x1, y0, y1, z0, z1]. */
interface SolidMeasure { volume: number; area: number; box: number[] }
const STEP_STATE: Record<string, string> = { ok: "built", broken: "broken", skipped: "not built", "rolled back": "rolled back" };

/** A part's steps along the timeline: each in words with its state; a click on a step rolls the part back to it. */
function StepsPanel({ s, onRollBack, onSection, onClose }: { s: { part: string; steps: StepOut[]; upTo?: number; error?: string; measure?: SolidMeasure | null; section?: { area: number } | null }; onRollBack: (i: number) => void; onSection: (at: number) => void; onClose: () => void }) {
  return (
    <section class="changes steps" aria-label={`Steps of ${s.part}`}>
      <header><span>Steps of {s.part}</span><button onClick={onClose}>Close</button></header>
      {s.error ? <p class="error" role="alert">{s.error}</p> : s.steps.length === 0 ? <p class="hint" role="status">Building the steps...</p> :
        <ol>{s.steps.map((t, i) => (
          <li data-status={t.status}>
            <button class="step" aria-current={s.upTo === i || (s.upTo === undefined && i === s.steps.length - 1) ? "step" : undefined} title="Roll the part back to this step" onClick={() => onRollBack(i)}>
              <span class="num">{i + 1}</span><span class="words">{t.words}</span><span class="state">{STEP_STATE[t.status] ?? t.status}</span>
            </button>
            {t.message && <span class="why">{t.message}</span>}
          </li>))}
        </ol>}
      {s.measure && (
        <p class="measure" role="status">
          Volume {s.measure.volume.toFixed(2)} in3, area {s.measure.area.toFixed(2)} in2, box {[0, 1, 2].map((a) => fraction((s.measure!.box[2 * a + 1] ?? 0) - (s.measure!.box[2 * a] ?? 0))).join(" x ")}
          <label> Cut at height <input type="number" step="0.0625" aria-label="Section height in inches" onChange={(e) => { const v = Number(e.currentTarget.value); if (e.currentTarget.value !== "" && Number.isFinite(v)) onSection(v); }} /></label>
          {s.section !== undefined && (s.section === null ? " The cut misses the part." : ` Cut face ${s.section.area.toFixed(2)} in2.`)}
        </p>)}
    </section>
  );
}

/** The brand B mark: the letter I drawn as a dimension, inside a sheet's corner marks (docs/brand/ivaldi-cad-icon.svg). */
function Mark() {
  return (
    <svg class="mark" viewBox="0 0 100 100" aria-hidden="true">
      <path class="ink" d="M8 26V8h18M74 8h18v18M92 74v18H74M26 92H8V74" fill="none" stroke="#1F2933" stroke-width="4.5" stroke-linecap="square" />
      <path class="ink" d="M33 23H67M33 77H67" stroke="#1F2933" stroke-width="3" />
      <path d="M50 36V64" stroke="#15B0DE" stroke-width="5" />
      <path d="M50 24.5L41 39H59Z M50 75.5L41 61H59Z" fill="#15B0DE" />
    </svg>
  );
}

/** The browser tree's eye: open when the part shows, shut when it is hidden. */
function Eye({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14">
      <path d="M1 8C3 4.5 5.5 3 8 3s5 1.5 7 5c-2 3.5-4.5 5-7 5S3 11.5 1 8Z" fill="none" stroke="currentColor" stroke-width="1.4" />
      {open ? <circle cx="8" cy="8" r="2.2" fill="currentColor" /> : <path d="M2 14L14 2" stroke="currentColor" stroke-width="1.4" />}
    </svg>
  );
}

/** The faces of the view cube: where each one faces, its corners and its name (Z up, Y = 0 the front). */
const FACES: { f: View | "bottom"; n: number[]; c: number[][]; label: string }[] = [
  { f: "top", n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], label: "TOP" },
  { f: "bottom", n: [0, 0, -1], c: [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]], label: "BOTTOM" },
  { f: "front", n: [0, -1, 0], c: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], label: "FRONT" },
  { f: "back", n: [0, 1, 0], c: [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]], label: "BACK" },
  { f: "right", n: [1, 0, 0], c: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], label: "RIGHT" },
  { f: "left", n: [-1, 0, 0], c: [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1]], label: "LEFT" },
];

/** The view cube: turns with the camera; click a face to look straight at it. Drawn flat from the camera's rotation, only the faces toward it. */
function ViewCube({ viewer }: { viewer: { current: Viewer | null } }) {
  const [rot, setRot] = useState<number[] | null>(null);
  useEffect(() => { const v = viewer.current; if (v) v.onCamera = setRot; return () => { if (v) v.onCamera = () => {}; }; }, [viewer.current]);
  if (!rot) return <div class="cube" />;
  const at = (p: number[]) => [rot[0]! * p[0]! + rot[1]! * p[1]! + rot[2]! * p[2]!, rot[3]! * p[0]! + rot[4]! * p[1]! + rot[5]! * p[2]!, rot[6]! * p[0]! + rot[7]! * p[1]! + rot[8]! * p[2]!];
  const S = 25, C = 46;
  const xy = (p: number[]) => { const q = at(p); return [C + S * q[0]!, C - S * q[1]!]; };
  const faces = FACES.map((f) => ({ ...f, z: at(f.n)[2]! })).filter((f) => f.z > 0.02);
  return (
    <div class="cube">
      <svg viewBox="0 0 92 92" width="92" height="92" aria-label="View cube">
        {faces.map((f) => {
          const pts = f.c.map(xy), mid = xy(f.n.map((x) => x * 1));
          const click = f.f === "bottom" ? undefined : () => viewer.current?.view(f.f as View);
          return (
            <g class="face" data-face={f.f} onClick={click} style={{ opacity: 0.55 + 0.45 * f.z }}>
              <title>{f.f === "bottom" ? "Bottom" : `Look from the ${f.f}`}</title>
              <polygon points={pts.map((p) => p.join(",")).join(" ")} />
              {f.z > 0.25 && <text x={mid[0]} y={mid[1]! + 3} text-anchor="middle">{f.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Shown in the middle of the view while the design list loads and the first design builds; clicks pass through it. */
function Splash({ listed }: { listed: boolean }) {
  return (
    <div class="splash" role="status" aria-live="polite">
      <Mark />
      <span class="word">Ivaldi <span class="cad">CAD</span></span>
      <span class="by">by Ergane Group</span>
      <span class="ruler" aria-hidden="true"><i /></span>
      <p class="line">{listed ? "Building the design and checking every house rule" : "Opening the designs"}</p>
    </div>
  );
}

/** Where a part sits on the cut list, in words ("Steel (saw): 2x2 Leg 34-1/2"), or null for a part on no line. */
function onCutList(cut: CutList, id: string): string | null {
  for (const l of [...cut.steel, ...cut.straps, ...cut.slidePlates]) if (l.ids.includes(id)) return `${l.member} ${l.lengthText}`;
  for (const l of cut.laser) if (l.ids.includes(id)) return `Laser: ${l.material} ${l.sizeText}`;
  for (const l of cut.wood) if (l.ids.includes(id)) return `Wood: ${l.part} ${l.sizeText}`;
  for (const l of cut.mesh) if (l.ids.includes(id)) return `Mesh: ${l.sheet} ${l.sizeText}`;
  for (const l of cut.drawerBoxes) if (l.ids.includes(id)) return `Drawer box ${l.line}`;
  return null;
}

/** The keys for every tool ("?" or the Keys button). */
function Keys({ letters, onLetters }: { letters: boolean; onLetters: (on: boolean) => void }) {
  const rows: [string, string][] = [["E", "Explode or assemble (again to stop)"], ["Q", "Quick view or working view"], ["X", "X-ray: show-only keeps the rest as glass"],
    ["S", "Overall sizes on the model"], ["M", "Measure"], ["I F B L R T", "Iso, front, back, left, right, top"], ["D", "Dark look"], ["Ctrl K", "Find a tool (the spacebar in the 3D view too)"], ["?", "These keys"], ["Esc", "Close this, stop measuring"]];
  return (
    <div class="keys" role="dialog" aria-label="Keyboard keys">
      <h2>Keys</h2>
      <table><tbody>{rows.map(([k, w]) => <tr><td>{k.split(" ").map((x) => <kbd>{x}</kbd>)}</td><td>{w}</td></tr>)}</tbody></table>
      <label><input type="checkbox" checked={letters} onChange={(e) => onLetters((e.currentTarget as HTMLInputElement).checked)} /> Single-letter keys</label>
    </div>
  );
}

/** Kept on this computer only (the browser's own storage); never sent anywhere. */
function store(key: string, value?: string): string | null {
  try { if (value !== undefined) localStorage.setItem(key, value); return localStorage.getItem(key); } catch { return null; }
}

function Cut({ cut, hover, selected }: { cut: CutList; hover: (ids: string[]) => void; selected: string | null }) {
  // The clicked part's line is marked and scrolled to (the cut list and the part linked both ways).
  useEffect(() => { document.querySelector(".list tr.sel")?.scrollIntoView({ block: "center" }); }, [selected]);
  const row = (ids: string[], cells: (string | number)[]) => (
    <tr class={selected && ids.includes(selected) ? "sel" : ""} tabIndex={0} onMouseEnter={() => hover(ids)} onMouseLeave={() => hover([])}
      onFocus={() => hover(ids)} onBlur={() => hover([])}>{cells.map((c) => <td>{c}</td>)}</tr>
  );
  const steel = (title: string, lines: CutList["steel"]) => lines.length > 0 && (
    <table class="list"><caption>{title}</caption><thead><tr><th>Qty</th><th>Member</th><th>Length</th><th>Cut</th><th>Where</th></tr></thead>
      <tbody>{lines.map((l) => row(l.ids, [l.qty, l.member, l.lengthText, l.cut, l.where]))}</tbody></table>
  );
  return (
    <div>
      {steel("Steel (saw)", cut.steel)}
      {steel("Straps (58 blanks)", cut.straps)}
      {steel("Slide plates (one to a Blum mount blank)", cut.slidePlates)}
      {cut.laser.length > 0 && <table class="list"><caption>Laser</caption><thead><tr><th>Qty</th><th>Material</th><th>Size</th><th>Holes</th><th>Where</th></tr></thead>
        <tbody>{cut.laser.map((l) => row(l.ids, [l.qty, l.material, l.sizeText, l.holes, l.where]))}</tbody></table>}
      {cut.mesh.length > 0 && <table class="list"><caption>Mesh</caption><thead><tr><th>Qty</th><th>Sheet</th><th>Size</th><th>Where</th></tr></thead>
        <tbody>{cut.mesh.map((l) => row(l.ids, [l.qty, l.sheet, l.sizeText, l.where]))}</tbody></table>}
      {cut.wood.length > 0 && <table class="list"><caption>Wood</caption><thead><tr><th>Qty</th><th>Part</th><th>Size</th><th>Where</th></tr></thead>
        <tbody>{cut.wood.map((l) => row(l.ids, [l.qty, l.part, l.sizeText, l.where]))}</tbody></table>}
      {cut.drawerBoxes.length > 0 && <table class="list"><caption>Drawer boxes (W x D x H)</caption><thead><tr><th>Box</th><th>Ordered by</th><th>Where</th></tr></thead>
        <tbody>{cut.drawerBoxes.map((l) => row(l.ids, [l.line, l.orderedBy, l.where]))}</tbody></table>}
      {cut.hardware.length > 0 && <table class="list"><caption>Hardware</caption><thead><tr><th>Qty</th><th>Item</th><th>Ordered by</th><th>Where</th></tr></thead>
        <tbody>{cut.hardware.map((l) => row([], [l.qty, l.item, l.orderedBy, l.where]))}</tbody></table>}
      <p class="hint">Weight {cut.weightLb.toFixed(1)} lb. Point at a line to see its parts.</p>
    </div>
  );
}

function Checks({ checks }: { checks: Check[] }) {
  const nBad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").length;
  return (<>
    <p class={nBad ? "checks-line bad" : "checks-line"}>{checkLine(checks)}</p>
    <table class="list checks"><thead><tr><th></th><th>Rule</th><th>Measured</th><th>Expected</th></tr></thead><tbody>
      {failingFirst(checks).map((c) => (
        <tr class={c.state.toLowerCase().replace("/", "")}>
          <td><span class="state">{c.state}</span></td>
          <td><b>{c.rule}</b> {c.name}</td>
          <td>{c.measured}{c.parts && c.parts.length > 0 && <div class="parts">{c.parts.join("; ")}</div>}</td>
          <td>{c.expected}</td>
        </tr>))}
    </tbody></table>
  </>);
}

render(<App />, document.getElementById("root")!);
