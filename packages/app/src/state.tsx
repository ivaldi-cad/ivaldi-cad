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
import { canMove } from "@gerarden-cad/core/steps";
import type { NamedSize } from "@gerarden-cad/core/sizes";
import { isFromSketch, sketchesOf, type DrawnFlange, type DrawnStep, type PlateFromSketch } from "@gerarden-cad/core/drawn";
import { activeBought, activeSolids, checkMaterials, materialOf, solidId, solidPart, solidsWeight, withMaterial, type SolidPart } from "@gerarden-cad/core/solids";
import { isBoxStep, isModelled, isReplayStep, useSolids, type ReplayStep } from "./solids/solids.tsx";
import { checkDrawn, drawnParts, rectFrame, type Drawn, type DrawnMember, type DrawnPlate, platesOf, type RectFrame } from "@gerarden-cad/core/drawn";
import { fraction } from "@gerarden-cad/core/units";
import { worldBox, type Box } from "@gerarden-cad/core/part";
import { properties } from "./properties.ts";
import type { Model } from "./model.ts";
import { Viewer, type Axis, type FaceHit, type Measured, type Shown, type View } from "./viewer.ts";
import { type Draft, type SaveAnswer, type SaveFor, type SaveForm, type TemplateInfo } from "./params.tsx";
import { Members, newMember } from "./member.tsx";
import { frameTubes as tubesOf, type FrameEd, type MemberEd } from "./member.ts";
import { newPlate, PATTERN, Sketch, type PickedOn, type PlateEd } from "./sketch.tsx";
import { differs, drawingSizes, editor, sizedStep, type Ed, type Update } from "./boxes.tsx";
import { canonicalDesign, DraftStorage, draftScope, encodeWork, hasWork, sameOffer, type Checkpoint, type DraftScope, type RescueOffer } from "./rescue.ts";
import { plainNames, serverWords, UNREACHABLE, WHO } from "./words.ts";
import { type SolidMeasure, type StepOut } from "./panels/steps.tsx";
import { Keys } from "./panels/chrome.tsx";
import { Checks, Cut, onCutList } from "./panels/lists.tsx";
import { NOT_APART } from "./panels/tools.tsx";
import type { Plan } from "./explode.ts";
import { NOT_KEPT, onNotKept, store } from "./store.ts";
import { RETRY_WARNING, sameTarget, saveTarget, submitSave, type UnconfirmedSave } from "./save.ts";
import { heardBackup } from "./still-open.ts";
import { compareVersions, unsavedName } from "./what-changed.ts";

/** saved: the design's place in the data folder, for one the app or ivaldi saved; print: the fingerprint of what its file held. */
/** fresh: a design started from scratch and not saved yet; its first save is its v1 (BUG-10, Dave 12 Dec 2026). */
export interface Entry { name: string; design: unknown; saved?: string; print?: string; fresh?: boolean }
export const membersOf = (list: readonly Drawn[]): DrawnMember[] => list.filter((d): d is DrawnMember => d.kind === "member");
/** How far right (X) these drawn parts reach, each placed as the design places it; one that cannot be made yet adds nothing. */
export const rightOf = (list: readonly Drawn[]): number =>
  Math.max(0, ...list.flatMap((d) => { try { return drawnParts([d], 0).map((p) => worldBox(p)[1]); } catch { return []; } }));
/** The start of what New from scratch says when a box is empty (the boxes are marked while it shows). */
export const FILL_IN = "Fill in ";
/** Said when the server gives no answer, or not one the app can read (QA review R8: no code words). */
const NO_ANSWER = "The app could not get an answer from its server. Try again.";
/** What each part of a build is, by its id. An id is only a place in the list, which another part can have in the next build. */
type Who = Map<string, string>;
/** A template's part is its role; a drawn part and a solid are the step that makes them (steps says which that is). */
function whoIn(m: Model, drawn: readonly DrawnStep[], steps: WeakMap<object, string>): Who {
  const step = new Map(drawn.map((d) => [d.name, steps.get(d)!]));
  return new Map([...drawn.filter((d) => d.kind !== "plate" && d.kind !== "member").map((d) => [solidId(d.name), step.get(d.name)!] as const),
    ...m.parts.map((p) => [p.id, p.role.startsWith("drawn.") ? step.get(p.where)! : p.role] as const)]);
}
/** An id of one build as the same part's id in the next (QA review R4). A part that is gone becomes what it is, and gets its id back from the build that has it again (E62). */
function follow(from: Who, to: Who): (id: string) => string {
  const at = new Map([...to].map(([id, who]) => [who, id]));
  return (x) => { const who = from.get(x) ?? x; return at.get(who) ?? who; };
}
export type Tab = "params" | "sketch" | "members" | "part" | "parts" | "cut" | "checks";

const HISTORY_LIMIT = 100; // CAD: changes kept for the open version
const VERSION_LIMIT = 5; // CAD: most recently opened versions, including the one on screen
type Direction = "undo" | "redo";

export function useApp() {
  // again: the saved files as they read now, once the server said that one is not as this page has it. The open version stays as it is until it is opened again.
  const [{ designs, listed, pick, error, again }, setList] = useState({ designs: [] as Entry[], listed: false, pick: 0, error: "", again: undefined as Map<string, Entry> | undefined });
  const asNow = (again: Map<string, Entry> | undefined, d: Entry) => { const now = again?.get(d.saved ?? ""); return now && now.print !== d.print ? now : d; };
  const outdated = !!designs[pick] && asNow(again, designs[pick]) !== designs[pick];
  const setPick = (pick: number) => setList((s) => ({ ...s, pick, designs: s.again ? s.designs.map((d) => asNow(s.again, d)) : s.designs, again: undefined }));
  /** An answer about saved files, passed on; when one of them has changed, the list is read again. */
  async function heard<T extends { changed?: true }>(asked: Promise<T>): Promise<T> {
    const a = await asked;
    if (!a.changed) return a;
    const list = await fetch("/api/designs").then((r) => (r.ok ? r.json() : [])).catch(() => []) as Entry[];
    const again = new Map(list.flatMap((d) => (d.saved && d.print ? [[d.saved, d]] : [])));
    setList((s) => ({ ...s, again, designs: s.designs.map((d, i) => (i === s.pick ? d : asNow(again, d))) }));
    return a;
  }
  // File reads and version checks can finish on either side of the startup response.
  const addDesign = (entry: Entry) => setList((s) => ({ ...s, designs: [...s.designs, entry], pick: s.designs.length }));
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
  // Shown at once, not on the next tick: on the new screen it lies behind that screen's own line, and must not come up after it.
  useLayoutEffect(() => onNotKept(() => { say(NOT_KEPT); setNews(NOT_KEPT); }), []);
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
  const [plan, setPlan] = useState<Plan | null>(null); // the viewer's plan for what is on show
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
  const [saving, setSaving] = useState(false);
  const active = designs[pick];
  const base = active?.design as (Partial<SaveFor> & { version?: string; template?: string; params?: Record<string, unknown>; drawn?: Drawn[]; sizes?: NamedSize[] }) | undefined;
  const savedDrawn = useMemo(() => base?.drawn ?? [], [base]);
  const saveSourceKey = useMemo(() => {
    if (!active || active.fresh || active.name.endsWith("(opened)")) return active;
    const kind = active.saved === undefined ? "starter" : "saved";
    return `${kind}:${JSON.stringify(active.saved ?? active.name)}:${canonicalDesign(active.design)}`;
  }, [active]);
  const empty = useMemo(() => ({ entry: active, scope: Symbol(), draft: {} as Draft, drawn: null as Drawn[] | null, sizes: null as NamedSize[] | null, restored: undefined as Checkpoint | undefined, imported: false }), [active]);
  const [edited, setEdited] = useState(empty);
  // A render after selection already sees the new design's empty draft, even before effects run.
  const edits = edited.scope === empty.scope ? edited : empty;
  const { draft, drawn: drawnDraft, sizes: sizesDraft } = edits;
  const latestEdits = useRef(edits);
  latestEdits.current = edits;
  // Snapshots share immutable design steps, never meshes, checks or viewer state. A new version owns a new pair
  // of stacks. A single gesture can write several fields (rename), or write again when the solver answers.
  type Work = typeof edits;
  type Stop = { work: Work; marker: number | null; label: string; group: object };
  const sameWork = (a: Work, b: Work) =>
    (a.drawn === b.drawn || JSON.stringify(a.drawn ?? savedDrawn) === JSON.stringify(b.drawn ?? savedDrawn))
    && (a.sizes === b.sizes || JSON.stringify(a.sizes ?? base?.sizes ?? []) === JSON.stringify(b.sizes ?? base?.sizes ?? []))
    // An explicit clear and an absent setting differ even though JSON alone drops undefined.
    && (a.draft === b.draft || encodeWork({ draft: a.draft, drawn: null }) === encodeWork({ draft: b.draft, drawn: null }));
  // The catalogue can return new objects for the same file. Use its version and exact base, as for save.
  // Files opened locally belong to their own entry. Going back never silently reapplies unsaved work.
  type History = { work: Work; undo: Stop[]; redo: Stop[] };
  const recent = useRef(new Map<string | Entry, History>());
  const history = useMemo(() => {
    const previous = saveSourceKey && !saving ? recent.current.get(saveSourceKey) : undefined;
    const match = previous && sameWork(previous.work, empty);
    return { work: edits, undo: match ? previous.undo : [], redo: match ? previous.redo : [],
      generation: 0, displaced: [] as Stop[], pending: match ? undefined : previous };
  }, [empty]);
  useLayoutEffect(() => {
    if (!saveSourceKey) return;
    const cache = recent.current;
    cache.delete(saveSourceKey);
    if (cache.size >= VERSION_LIMIT) cache.delete(cache.keys().next().value!);
    return () => {
      const { work, undo, redo } = history;
      cache.set(saveSourceKey, { work, undo, redo });
    };
  }, [history]);
  const generationAtRender = history.generation, action = {};
  const publish = (next: Work) => {
    history.work = next;
    history.pending = undefined;
    latestEdits.current = next;
    setEdited(next);
  };
  const resetEdits = (next: Work) => {
    history.undo.length = history.redo.length = history.displaced.length = 0;
    history.generation++;
    publish(next);
  };
  const updateEdits = (update: (work: Work) => Work, label: string, group = action) => {
    const current = latestEdits.current;
    if (current.scope !== empty.scope || generationAtRender !== history.generation) return;
    const next = update(current);
    if (sameWork(current, next)) {
      // The save may already have cleared the submitted checkpoint. A retyped size still needs a new one.
      if (saving && next.sizes !== current.sizes) publish(next);
      return;
    }
    const last = history.undo.at(-1);
    if (last?.group !== group) {
      history.undo.push({ work: current, marker, label, group });
      if (history.undo.length > HISTORY_LIMIT) history.undo.shift();
      history.displaced = history.redo;
      history.redo = [];
    } else if (sameWork(last.work, next)) {
      // A cancelled hole or a refused sketch leaves both directions as they were.
      history.undo.pop();
      history.redo = history.displaced;
      history.displaced = [];
      restore(last);
      return;
    } else if (next.sizes !== current.sizes || (preview && group === solidAction.current)) last.label = label;
    publish(next);
  };
  const setDraft = (next: Draft) => {
    const name = [...Object.keys(next), ...Object.keys(draft)].find((k) => Object.hasOwn(next, k) !== Object.hasOwn(draft, k) || next[k] !== draft[k]);
    updateEdits((w) => ({ ...w, draft: next, imported: false }), "changing " + (settings.find((p) => p.name === name)?.label ?? name ?? "settings"));
  };
  const setDrawnDraft = (next: Drawn[] | null | ((cur: Drawn[] | null) => Drawn[] | null), label?: string, group = action) => {
    const before = latestEdits.current.drawn, after = typeof next === "function" ? next(before) : next;
    const a = before ?? savedDrawn, b = after ?? savedDrawn, i = a.findIndex((d, i) => d !== b[i]);
    const what = b.length < a.length ? "deleting " + a[i]?.name : b.length > a.length ? "adding " + b[i < 0 ? a.length : i]?.name : "editing " + b[i]?.name;
    updateEdits((w) => ({ ...w, imported: false, drawn: after }), label ?? what, group);
  };
  const setSizesDraft = (next: NamedSize[] | null) => {
    const a = sizesDraft ?? base?.sizes ?? [], b = next ?? [], i = a.findIndex((s, i) => s.name !== b[i]?.name);
    const label = a.length === b.length && i >= 0 ? `renaming ${a[i]!.name} to ${b[i]!.name}` : "changing named sizes";
    updateEdits((w) => ({ ...w, sizes: next, imported: false }), label);
  };
  // The plate, member and frame being drawn, with what was typed for each (QA BUG-04): kept here, so a tab change, a pick
  // in the 3D view, a menu jump or a timeline step never drops one; anything that would is asked first.
  const [plateEd, setPlateEd] = useState<PlateEd | null>(null);
  const [memberEd, setMemberEd] = useState<MemberEd | null>(null);
  const [frameEd, setFrameEd] = useState<FrameEd | null>(null);
  const [unconfirmedSaves, setUnconfirmedSaves] = useState(() => new Map<string | Entry, UnconfirmedSave>());
  const unconfirmedSave = saveSourceKey === undefined ? undefined : unconfirmedSaves.get(saveSourceKey);
  const [openErr, setOpenedFile] = useState("");
  // END-RESULT B7: a new design from scratch: who it is for and what it is, then the first plate.
  // bad: the box a refusal names, marked while it shows (UX-04, final review).
  const [starting, setStarting] = useState<{ customer: string; job: string; item: string; refusal: string; bad?: string } | null>(null);
  const startingNow = useRef(starting);
  startingNow.current = starting; // the form as it stands when the server answers
  // UI step 3: what changed between two versions, as the server's compare answers it (or its refusal), while shown.
  const [changed, setChanged] = useState<{ from: string; to: string; text: string } | null>(null);
  // A part opened up into steps (V1 item 5): the server builds them; a click on a step rolls the part back to it.
  const [steps, setSteps] = useState<{ part: string; features: unknown[]; steps: StepOut[]; upTo?: number; error?: string; measure?: SolidMeasure | null; section?: { area: number } | null } | null>(null);
  // One panel at a time in the timeline's place: What changed, Shop files or Renders.
  const [shopping, setShopping] = useState(false);
  const [rendering, setRendering] = useState(false);
  // UI step 4: a part's menu, open at a place on the page.
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const lastGood = useRef<{ model: Model; pick: number; who: Who } | null>(null);
  /** The roles of the parts just made (drawn.N), to bring into sight once the piece is rebuilt. */
  const inSight = useRef<string[] | null>(null);
  const shownPick = useRef(-1);

  useEffect(() => {
    // Append behind anything already opened. A Save refresh supersedes this request, even if it failed.
    fetch("/api/designs").then(async (r) => { if (!r.ok) throw new Error(await serverWords(r)); return r.json(); })
      .then((d: Entry[]) => setList((s) => s.listed || s.error ? s : { ...s, designs: [...s.designs, ...d], listed: true }))
      .catch((e) => {
        const error = e instanceof TypeError ? UNREACHABLE : e instanceof SyntaxError ? "The server's list of designs could not be read. Reload the page to try again." : String((e as Error).message);
        setList((s) => s.listed || s.error ? s : { ...s, error });
      });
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
    setChanged(null); setShopping(false); setRendering(false); setMenu(null); setPreview(null);
    const sent = carry.current, now = (active?.design as { drawn?: Drawn[] } | undefined)?.drawn ?? [];
    carry.current = null;
    const on = <E extends Ed<Drawn>,>(e: E | null): E | null => {
      if (!e || !sent) return null;
      const at = e.orig ? sent.indexOf(e.orig) : -1;
      return { ...e, orig: at >= 0 ? now[at] ?? null : null };
    };
    setPlateEd((e) => on(e as PlateEd | null) as PlateEd | null); setMemberEd((e) => on(e as Ed<Drawn> | null) as Ed<DrawnMember> | null); setFrameEd((e) => (sent ? e : null));
    if (sent) setSaving(false);
    if (firstPlate.current) { firstPlate.current = false; setTab("sketch"); setPlateEd({ ...editor(null, () => newPlate(1, 0)), pat: PATTERN }); focusLater(nameBox); }
  }, [active]);

  // The design as changed: built at once; a change the template refuses keeps the last good piece on screen.
  // Only optional settings actually present in this base can represent a recovered clear.
  const info = templates.find((t) => t.id === base?.template);
  const clearable = useMemo(() => {
    const params = base?.params;
    return info && params ? new Set(info.params.filter((p) => p.required === false && Object.hasOwn(params, p.name)).map((p) => p.name)) : undefined;
  }, [info, base?.params]);
  // Autosave (pain points row 2): unsaved changes are kept in this browser as they are made; after a crash the next open offers them back.
  const rescueKey = `${designs[pick]?.name ?? ""}|${designs[pick]?.saved ?? ""}`;
  const [storage] = useState(() => new DraftStorage());
  const [identified, setIdentified] = useState<{ initial: typeof edits; scope: DraftScope }>();
  const scope = identified?.initial.scope === empty.scope ? identified.scope : undefined;
  const [loaded, setLoaded] = useState<{ initial: typeof edits; clearable: typeof clearable; offer: RescueOffer | null }>();
  const [readFailed, setReadFailed] = useState<symbol>();
  const [cleanupError, setCleanupError] = useState<{ entry?: Entry; message: string }>();
  const rescue = loaded?.initial === edits && loaded.clearable === clearable ? loaded.offer : null;
  const liveOffer = useRef({ scope, rescue });
  liveOffer.current = { scope, rescue };
  // A save nobody answered comes back with the version it started from, whether or not a draft does.
  useLayoutEffect(() => {
    if (!scope || saveSourceKey === undefined) return;
    void storage.attempt(scope).then((held) => { if (held) setUnconfirmedSaves((attempts) => attempts.has(saveSourceKey) ? attempts : new Map(attempts).set(saveSourceKey, held)); }, () => {});
  }, [scope]);
  const restoredEdits = useRef<typeof edits | undefined>(undefined);
  const writer = useMemo(() => Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"), [empty]); // CAD: four words form a 128-bit draft writer ID
  const generation = useRef(0);
  const capture = (work: typeof edits): Checkpoint | null => {
    if (!scope || !work.entry || work.imported || !hasWork(work)) return null;
    const { slot } = scope;
    return { slot, id: writer + ":" + ++generation.current,
      bytes: encodeWork(work) };
  };
  const checkpoint = useMemo(() => restoredEdits.current === edits ? edits.restored ?? null : capture(edits), [edits, scope]);
  const captures = useRef(new WeakMap<typeof edits, Checkpoint>());
  const acceptedDraft = useRef<typeof edits | undefined>(undefined);
  if (checkpoint) captures.current.set(edits, checkpoint);
  const [receipt, setReceipt] = useState<{ checkpoint: Checkpoint; strict: boolean }>();
  const durableDraft = !saving && ![plateEd, memberEd, frameEd].some((editor) => differs(editor)) && receipt?.checkpoint === checkpoint && receipt.strict ? checkpoint.id : undefined;
  const draftUnavailable = !durableDraft && ((receipt?.checkpoint === checkpoint && !receipt.strict) || readFailed === empty.scope);
  useLayoutEffect(() => {
    if (!active) return;
    let current = true;
    const initial = latestEdits.current;
    void draftScope(active).then((scope) => {
      if (current) setIdentified({ initial, scope });
    }, () => { if (current) setReadFailed(empty.scope); });
    return () => { current = false; };
  }, [active]);
  useLayoutEffect(() => {
    if (!scope || !identified) return;
    let current = true;
    const { initial } = identified;
    void storage.read(scope, clearable).then((offer) => {
      if (current && latestEdits.current === initial && !hasWork(initial)) setLoaded({ initial, clearable, offer });
    }, () => { if (current) setReadFailed(empty.scope); });
    return () => { current = false; };
  }, [scope, identified, clearable]);
  useLayoutEffect(() => {
    if (!checkpoint || acceptedDraft.current === edits || restoredEdits.current === edits) return;
    let current = true;
    const acknowledge = (strict: boolean) => {
      if (current && latestEdits.current === edits) setReceipt({ checkpoint, strict });
    };
    void storage.write(checkpoint, !!edits.entry?.saved).then(acknowledge, () => acknowledge(false));
    return () => { current = false; };
  }, [checkpoint]);
  function clearRescue(expected: Checkpoint, message: string, afterSave = false, restored?: Checkpoint) {
    const entry = afterSave ? undefined : active;
    const failed = () => setCleanupError({ entry, message });
    void storage.clear(expected, restored, !!active?.saved).then((done) => { if (!done) failed(); }, failed);
  }

  async function restoreRescue() {
    if (!rescue || !scope || latestEdits.current !== edits) return;
    if (rescue.kind === "verified" && rescue.checkpoint.slot !== scope.slot) return;
    if (rescue.kind === "unbound" &&
        !window.confirm("This older draft's source revision cannot be verified. Apply it as unsaved changes to the open design?")) return;
    const stillOffered = () => latestEdits.current === edits &&
      liveOffer.current.scope === scope && liveOffer.current.rescue === rescue;
    let current: RescueOffer | null;
    let strict = false;
    try {
      current = await storage.read(scope, clearable);
      if (!stillOffered()) return;
      if (rescue.kind === "verified" && sameOffer(current, rescue)) {
        strict = await storage.reaffirm(rescue.checkpoint, scope);
        if (!stillOffered()) return;
        if (!strict) current = await storage.read(scope, clearable);
      }
    } catch {
      if (stillOffered()) {
        setLoaded({ initial: edits, clearable, offer: null });
        setReadFailed(empty.scope);
      }
      return;
    }
    if (!stillOffered()) return;
    if (!sameOffer(current, rescue)) {
      setLoaded({ initial: edits, clearable, offer: current });
      setCleanupError({ entry: active, message: current
        ? "The browser draft changed. Review the new offer before restoring."
        : "This browser draft is no longer available." });
      return;
    }
    const { draft, drawn, sizes } = rescue.work;
    const restored = { ...empty, draft: draft as Draft, drawn: drawn as Drawn[] | null,
      sizes: (sizes ?? null) as NamedSize[] | null, restored: rescue.kind === "verified" ? rescue.checkpoint : undefined,
      imported: rescue.kind === "unbound" };
    restoredEdits.current = restored;
    if (restored.restored) setReceipt({ checkpoint: restored.restored, strict });
    setCleanupError((error) => error?.entry === active ? undefined : error);
    const previous = history.pending;
    resetEdits(restored);
    if (previous && !restored.imported && sameWork(previous.work, restored)) {
      history.undo = previous.undo;
      history.redo = previous.redo;
    }
  }
  function discardRescue() {
    if (rescue?.kind !== "verified" || latestEdits.current !== edits) return;
    // A new empty identity invalidates the offer and any late read for it.
    resetEdits({ ...empty });
    clearRescue(rescue.checkpoint, "The browser could not confirm that the draft was discarded.");
  }
  // The template's settings, each with the words on its box: a refusal names a setting as its box does (UX-04, final review).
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
  const drawn = drawnDraft ?? savedDrawn;
  // Which part each step is (E62). An edit carries it on under the same name and kind; undo, redo and Undo changes bring back the
  // very steps there were. Renamed, turned into another kind, or made anew under an old name, a step is another part.
  const steady = useRef({ who: new WeakMap<object, string>(), list: [] as readonly Drawn[], made: 0 }).current;
  if (steady.list !== drawn) {
    for (const d of drawn) if (!steady.who.has(d)) {
      const was = drawn === savedDrawn ? undefined : steady.list.find((x) => x.name === d.name && x.kind === d.kind);
      steady.who.set(d, (was && steady.who.get(was)) ?? `${drawn === savedDrawn ? 0 : ++steady.made} ${d.kind} ${d.name}`);
    }
    steady.list = drawn;
  }
  const plates = useMemo(() => platesOf(drawn), [drawn]);
  const members = useMemo(() => membersOf(drawn), [drawn]);
  const savedPlates = useMemo(() => platesOf(savedDrawn), [savedDrawn]);
  const savedMembers = useMemo(() => membersOf(savedDrawn), [savedDrawn]);
  const sketches = useMemo(() => sketchesOf(drawn), [drawn]);
  // Timeline features count with sketches so their edits use the same Save flow.
  const listChanged = drawnDraft !== null && JSON.stringify(drawn) !== JSON.stringify(savedDrawn);
  const timelineFeature = (step: DrawnStep) => step.kind === "flange" || isReplayStep(step);
  const drawnChanged = drawnDraft !== null && JSON.stringify(plates) !== JSON.stringify(savedPlates);
  const membersChanged = drawnDraft !== null && JSON.stringify(members) !== JSON.stringify(savedMembers);
  // A change none of the lists shows on its own (a step moved past another kind, a plate made from a sketch turned off) counts here too.
  const sketchesChanged = listChanged && (JSON.stringify(sketches) !== JSON.stringify(sketchesOf(savedDrawn)) || JSON.stringify(drawn.filter(timelineFeature)) !== JSON.stringify(savedDrawn.filter(timelineFeature)) || (!drawnChanged && !membersChanged));
  const sizesChanged = sizesDraft !== null && JSON.stringify(sizesDraft) !== JSON.stringify(base?.sizes ?? []);
  const changes = Object.keys(draft).length + (drawnChanged ? 1 : 0) + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0) + (sizesChanged ? 1 : 0);
  const latestChanges = useRef(changes);
  latestChanges.current = changes;
  const shownDesign = useMemo(() => {
    if (!base || !changes) return base;
    const { drawn: _, ...rest } = base;
    return { ...rest, params: { ...base.params, ...draft }, ...(drawn.length ? { drawn } : {}), ...(sizesDraft ? { sizes: sizesDraft } : {}) };
  }, [base, draft, drawnDraft, sizesDraft]);
  const resolveDrawing = useMemo(() => drawingSizes(shownDesign as Design | undefined), [shownDesign]);
  // Built off the page, in a worker (speed, UI step 5): the newest design sent is the one kept. The page itself carries
  // none of the build code or the templates (its bundle stays small; tests/speed-limits.test.ts checks); a browser that cannot start the worker is told so in plain words.
  // pick: the design the model was built for, so a part is never placed beside the design open before.
  const [built, setBuilt] = useState<{ model: Model | null; err: string; pick: number; revision?: object; who?: Who }>({ model: null, err: "", pick: -1 });
  const [building, setBuilding] = useState(false);
  // The timeline's end marker (D6): the piece as it was after this many drawn steps. Screen only: it is never saved, and an
  // edit to the drawn steps or another design puts it back at the end.
  // The marker belongs to the draft and design it was set on, so an edit puts it back at once; an effect that reset it ran up to a second late on a busy PC and wiped a marker picked just after an edit.
  const [markerAt, setMarkerAt] = useState<{ m: number; draft: unknown; scope: symbol } | null>(null);
  const marker = markerAt && markerAt.draft === drawnDraft && markerAt.scope === empty.scope ? markerAt.m : null;
  const setMarker = (m: number | null) => {
    if (preview?.kind === "combine") setPreview(null);
    setMarkerAt(m === null ? null : { m, draft: drawnDraft, scope: empty.scope });
  };
  const rolled = marker !== null && marker < drawn.length ? marker : undefined;
  const [preview, setPreview] = useState<ReplayStep | null>(null);
  // Reopening the same step starts a new dialog, while typing only updates its preview.
  const [solidDialogKey, setSolidDialogKey] = useState(0);
  const boxView = useRef<Drawn[] | null>(null);
  // A new solid step goes in before this step: the first one after the marker when its dialog opened (by name, so an edit
  // under the open dialog does not shift it); undefined is at the end.
  const solidBefore = useRef<string | undefined>(undefined);
  const solidAction = useRef(action);
  const openSolid = (step: ReplayStep) => {
    solidAction.current = action;
    solidBefore.current = rolled === undefined ? undefined : drawn[rolled]!.name;
    boxView.current = isBoxStep(step) ? drawn : null;
    setSolidDialogKey((key) => key + 1);
    setPreview(step);
  };
  const source = useMemo(() => ({}), [shownDesign, pick]);
  const revision = useMemo(() => ({}), [source, rolled]);
  const liveRevision = useRef(revision);
  liveRevision.current = revision;
  const modelled = useSolids(shownDesign, rolled, preview, source, drawn, solidBefore.current);
  const acceptSolid = (next: Drawn[]) => {
    // A no-op edit can keep the worker model and the viewport interaction state.
    const unchanged = rolled === undefined && JSON.stringify(next) === JSON.stringify(drawn);
    modelled.acceptPreview(unchanged ? drawn : next);
    if (!unchanged) {
      if (preview && isBoxStep(preview)) boxView.current = next;
      setDrawnDraft(next, preview ? (drawn.some((d) => d.name === preview.name) ? "editing " : "adding ") + preview.name : undefined, preview ? solidAction.current : action);
    }
  };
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
      if (e.data.seq !== n || liveRevision.current !== revision) return;
      setBuilding(false);
      // A part taken out, or a template's part count, gives its id to another: a part hidden, selected or with its menu open
      // stays so by what it is (QA review R4). One that is gone is let go of, but if it was hidden it still is when it is back.
      const was = lastGood.current, who = e.data.ok ? whoIn(e.data.model!, drawn, steady.who) : undefined;
      if (who && was && was.pick === forPick) {
        const move = follow(was.who, who), here = (id: string) => (was.who.has(id) && !who.has(move(id)) ? null : move(id));
        setHidden((h) => new Set([...h].map(move)));
        setSelected((s) => s && here(s));
        setMenu((m) => { const id = m && here(m.id); return m && id ? { ...m, id } : null; });
      }
      setBuilt({ model: e.data.ok ? e.data.model! : null, err: e.data.ok ? "" : e.data.err ?? "", pick: forPick, revision, who });
    };
    w.addEventListener("message", answer);
    w.postMessage({ seq: n, design: shownDesign, ...(rolled === undefined ? {} : { marker: rolled }) });
    return () => w.removeEventListener("message", answer);
  }, [revision]);
  const currentSteps = built.revision === revision ? built.model?.steps : undefined;
  const folded = currentSteps ? modelled.folded : undefined;
  if (built.model) lastGood.current = { model: built.model, pick: built.pick, who: built.who! };
  const refused = changes && built.err ? plainNames(built.err, settings) : "";
  const modelPick = built.model ? built.pick : lastGood.current?.pick;
  const model = modelPick === pick ? built.model ?? (refused ? lastGood.current?.model ?? null : null) : null;
  // Where a new plate or member starts (QA UX-03): 6 in past the right-hand end of every part built, the drawn ones
  // included, so it runs into nothing. The template's parts come from the model built for this design (a design from
  // scratch has none: the model on hand can still be the design open before, X 86 after a bed); the drawn parts are
  // placed here from the list itself, so one made a moment ago counts before the piece is rebuilt.
  const templateRight = useMemo(() => !model || modelPick !== pick || (base as { template?: string } | undefined)?.template === "blank@1" ? 0
    : Math.max(0, ...model.parts.filter((p) => p.shape !== "item" && !p.role.startsWith("drawn.")).map((p) => worldBox(p as never)[1])), [model, modelPick, pick, base]);
  const drawnRight = useMemo(() => rightOf(drawn.flatMap((step) => sizedStep(step, resolveDrawing) ?? [])), [drawn, resolveDrawing]);
  const buildError = !changes ? plainNames(built.err, settings) : "";
  // A new part waits until the design just picked is built: its template's parts are not known before (QA review R11).
  const drawHeld = built.pick !== pick;

  // The parts being drawn (QA BUG-04). An editor whose part is no longer in the list (taken back by Undo) draws a new part
  // in its place, so the list never gets a gap (QA BUG-05).
  const isNewEd = (e: Ed<Drawn> | null) => !!e && (!e.orig || !drawn.includes(e.orig));
  const upPlate: Update<PlateEd> = (f) => setPlateEd((e) => (e ? f(e) : e));
  const upMember: Update<MemberEd> = (f) => setMemberEd((e) => (e ? f(e) : e));
  const upFrame: Update<FrameEd> = (f) => setFrameEd((e) => (e ? f(e) : e));
  /**
   * Where a new part of a kind starts (QA UX-03): past the piece, every drawn part and the parts still being drawn in the
   * other editors (QA review R2: a plate left open and a new member started at the same X).
   */
  const frameTubes = useMemo(() => { try { return frameEd ? rectFrame(frameEd.item) : []; } catch { return []; } }, [frameEd?.item]);
  const startFor = (kind: "plate" | "member" | "frame") => Math.max(templateRight, drawnRight,
    rightOf([...(kind !== "plate" && plateEd ? [plateEd.item] : []), ...(kind !== "member" && memberEd ? [memberEd.item] : []), ...(kind !== "frame" ? frameTubes : [])]));
  /** The design's drawn parts without the one an editor started from: what its part is checked beside. */
  const besides = (e: Ed<Drawn> | null) => (e?.orig ? drawn.filter((d) => d !== e.orig) : drawn);
  const memberOthers = useMemo(() => besides(memberEd), [drawn, memberEd?.orig]);
  // A frame from a rectangle (WORKLIST C4): its four tubes, checked beside the rest, or why they cannot be made.
  const frameMade = useMemo(() => (frameEd ? tubesOf(frameEd.item, drawn, resolveDrawing) : { ms: [] as DrawnMember[], why: "" }), [frameEd?.item, drawn, resolveDrawing]);
  // Unsaved work: the design's changes, and each part being drawn that something was done to.
  const pending = changes + [plateEd, memberEd, frameEd].filter((e) => differs(e)).length;
  /** Before the open design is left (another design, a version, a file, a new design): asked when anything would be lost. */
  function mayLeave(): boolean {
    if (saving) return false;
    const lost = pending + (modelled.unkept() ? 1 : 0) + (halfDrawn.current() ? 1 : 0);
    return lost === 0 || window.confirm(`Leave without saving? ${lost} unsaved change${lost === 1 ? "" : "s"} will be lost.`);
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
  function openPlate(orig: DrawnPlate | PlateFromSketch | null) {
    if (orig && isFromSketch(orig)) {
      if (!mayDrop(plateEd, "plate", isNewEd(plateEd))) return;
      setStarting(null); setTab("sketch"); setPlateEd(null);
      focusLater(() => [...document.querySelectorAll<HTMLElement>("[data-source-sketch]")]
        .find((card) => card.dataset.sourceSketch === orig.sketch)?.querySelector("button") ?? null);
      return;
    }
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
    // A new step goes in at the timeline's marker; the marker then goes back to the end, as on any edit.
    const from = at >= 0 ? at : rolled ?? next.length;
    next.splice(from, at >= 0 ? 1 : 0, ...items);
    setDrawnDraft(next);
    say(news ?? (items.length === 1 ? `${items[0]!.name} ${at >= 0 ? "updated" : "is now a part"}` : `${items.length} parts made`));
    if (at >= 0 && items.length === 1) updated.current.set(items[0]!, updated.current.get(orig!) ?? orig!);
    inSight.current = items.map((_, k) => `drawn.${from + k + 1}`);
  }
  const reverseFlange = (flange: DrawnFlange) => {
    const steps: DrawnStep[] = drawn;
    if (drawHeld || saving || !steps.includes(flange)) return;
    const way = flange.way === "up" ? "down" : "up";
    setDrawnDraft(steps.map((step) => step === flange ? { ...flange, way } : step) as Drawn[], `reversing ${flange.name}`);
    say(`${flange.name} bends ${way}`);
  };
  /** Move a step one place earlier or later, or turn it off or on (D6); a move core refuses is said in its words. */
  const changeStep = (step: Drawn, act: "earlier" | "later" | "off") => {
    const i = drawn.indexOf(step);
    if (drawHeld || saving || preview || i < 0) return;
    if (act === "off") {
      // An open editor holds the step as it was: made a part afterwards it would undo this, or become a second copy.
      if ([plateEd, memberEd].some((e) => e?.orig === step)) { say(`Finish or cancel the edit of ${step.name} first`); return; }
      const next = { ...step, off: step.off ? undefined : true } as Drawn;
      updated.current.set(next, updated.current.get(step) ?? step);
      setDrawnDraft(drawn.with(i, next), `turning ${step.name} ${step.off ? "on" : "off"}`);
      say(`${step.name} turned ${step.off ? "on" : "off"}`);
      return;
    }
    const to = act === "earlier" ? i - 1 : i + 1;
    if (to < 0 || to >= drawn.length) { say(`${step.name} is already ${act === "earlier" ? "first" : "last"}`); return; }
    try { canMove(drawn, i, act === "earlier" ? to : to + 1); } catch (e) { say((e as Error).message); return; }
    setDrawnDraft(drawn.toSpliced(i, 1).toSpliced(to, 0, step), `moving ${step.name} ${act}`);
    say(`${step.name} moved ${act}`);
  };
  const takeOut = (d: Drawn) => { say(`${d.name} taken out`); setDrawnDraft(drawn.filter((x) => x !== d)); focusLater(drawButton(d.kind === "member" ? "member" : "plate")); };
  /**
   * Undo every unsaved change. An editor on a part updated since the version opened stays an edit of that part as the
   * version has it (QA review R6: it became a new plate of the same name, a second copy); one on a part the version does
   * not have draws a new part (QA BUG-05).
   */
  const undoAll = () => {
    if (preview?.kind === "combine") setPreview(null);
    const back = <E extends Ed<Drawn>,>(e: E | null): E | null => {
      if (!e?.orig) return e;
      let o: Drawn | undefined = e.orig;
      while (o && !savedDrawn.includes(o)) o = updated.current.get(o);
      return o === e.orig ? e : { ...e, orig: o ?? null };
    };
    setPlateEd((e) => back(e)); setMemberEd((e) => back(e));
    updateEdits(() => ({ ...empty }), "Undo changes", {});
    history.generation++;
    if (checkpoint) clearRescue(checkpoint, "The browser could not confirm that the draft was discarded.", false, edits.restored);
  };
  // Use a fresh edit identity even when revisiting a restored checkpoint. Draft storage then writes this
  // generation in order, or clears just the checkpoint being left when we reached the saved version.
  function restore(stop: Stop) {
    const work = sameWork(stop.work, empty) ? { ...empty } : { ...stop.work, scope: empty.scope, entry: active, imported: false };
    publish(work);
    setMarkerAt(stop.marker === null ? null : { m: stop.marker, draft: work.drawn, scope: empty.scope });
    if (!hasWork(work) && checkpoint) clearRescue(checkpoint, "The browser could not confirm draft cleanup.", false, edits.restored);
    inSight.current = null;
    setSelected(null); setMenu(null); setSteps(null); setChanged(null);
  }
  const [openTools, setOpenTools] = useState(0);
  const historyHeld = (way: Direction) => saving ? "Wait until saving finishes."
    : preview || plateEd || memberEd || frameEd || facing || measuring || starting || openTools ? "Finish or cancel the open tool first."
    : !history[way].length ? `Nothing to ${way}.` : undefined;
  const travel = (way: Direction) => {
    const held = historyHeld(way);
    if (held) return held;
    const stop = history[way].pop()!;
    history[way === "undo" ? "redo" : "undo"].push({ ...stop, work: latestEdits.current, marker });
    history.displaced = [];
    history.generation++;
    restore(stop);
    return `${way === "undo" ? "Undid" : "Redid"} ${stop.label}.`;
  };
  // The parts being drawn, shown in the view as ghosts (QA UX-01), made by the worker; the newest ask is the one kept.
  const ghostList = useMemo(() => [...(plateEd ? [plateEd.item] : []), ...(memberEd ? [sizedStep(memberEd.item, resolveDrawing)].flatMap((m) => m ?? []) : []), ...frameMade.ms], [plateEd?.item, memberEd?.item, frameMade, resolveDrawing]);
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
    const on = (e: BeforeUnloadEvent) => { if (warn.current || modelled.unkept()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, []);

  /**
   * Save the next version. While it is under way, what would change the design's parts or settings is held (QA review R3:
   * a part made then was dropped when the saved version opened); the parts being drawn stay open on the saved version.
   */
  async function saveVersion(by: string, why: string, as?: SaveFor): Promise<SaveAnswer> {
    if (unconfirmedSave && !window.confirm(`${RETRY_WARNING} Save again?`)) return null;
    setSaving(true);
    store("ivaldi.by", by); // the save bar keeps the name too, but cannot say when it was not kept
    const sent = drawn;
    const submitted = edits;
    const sourceKey = saveSourceKey;
    const source = saveTarget(base);
    const target = as ?? source;
    const sourceVersion = active?.saved && base?.version && sameTarget(source, target) ? { saved: active.saved, version: base.version } : undefined;
    const again = !!unconfirmedSave && sameTarget(unconfirmedSave.target, target);
    const attempt: UnconfirmedSave = { id: again ? unconfirmedSave.id : crypto.randomUUID(), target, sourceVersion };
    const keep = (change: Parameters<DraftStorage["attempt"]>[1]) => { if (scope) void storage.attempt(scope, change).catch(() => {}); };
    // Kept before it is sent: a page closed while it waits hears no answer either. An older one that is still open stays.
    keep((held) => held ?? attempt);
    const a = await submitSave({
      from: base, params: draft, ...(drawnChanged || membersChanged || sketchesChanged ? { drawn: sent } : {}), ...(sizesChanged ? { sizes: sizesDraft } : {}), by, why, ...(firstSave ? { first: true } : {}), ...(as ? { as } : {}),
    });
    if (!a) {
      if (sourceKey !== undefined) {
        setUnconfirmedSaves((attempts) => new Map(attempts).set(sourceKey, attempt));
      }
      setSaving(false);
      return null;
    }
    // Answered. A refused second try settles nothing about the first one.
    if (a.ok || !again) keep((held) => (held?.id === attempt.id ? null : held));
    if (a.ok) heardBackup(target, a.backup);
    // A refusal names a setting, or who it is for, as its box does (UX-04, final review).
    if (!a.ok) { setSaving(false); return { ...a, refusal: plainNames(a.refusal, [...settings, ...WHO]) }; }
    if (sourceKey !== undefined && unconfirmedSave && sameTarget(unconfirmedSave.target, target)) {
      setUnconfirmedSaves((attempts) => {
        if (attempts.get(sourceKey) !== unconfirmedSave) return attempts;
        const remaining = new Map(attempts);
        remaining.delete(sourceKey);
        return remaining;
      });
    }
    acceptedDraft.current = submitted;
    const acceptedCheckpoint = captures.current.get(submitted);
    if (acceptedCheckpoint) clearRescue(acceptedCheckpoint, "The design was saved, but the browser could not confirm draft cleanup.", true, submitted.restored);
    const sameSubmission = () => latestEdits.current === submitted;
    let d: Entry[], savedIndex: number;
    try {
      const r = await fetch("/api/designs");
      if (!r.ok) throw new Error("not the list");
      d = (await r.json()) as Entry[];
      savedIndex = d.findIndex((x) => x.saved === a.saved);
      if (!a.saved || savedIndex < 0) throw new Error("saved version missing from list");
    } catch {
      const workContent = (work: typeof edits) => canonicalDesign(JSON.parse(encodeWork({
        draft: Object.fromEntries(Object.keys(work.draft).sort().map((key) => [key, work.draft[key]])),
        drawn: work.drawn ?? savedDrawn,
        sizes: work.sizes ?? base?.sizes ?? [],
      })));
      const newerWork = !sameSubmission() && latestChanges.current > 0 && workContent(latestEdits.current) !== workContent(submitted);
      if (sameSubmission()) resetEdits({ ...empty });
      setSaving(false);
      setList((s) => ({ ...s, error: `Saved as ${a.version}. The list of designs did not refresh.`
        + (newerWork ? " Newer unsaved changes are still on the source design." : "") }));
      return a;
    }
    if (!sameSubmission()) {
      setSaving(false);
      setList((s) => ({ ...s, error: `Saved as ${a.version ?? "the next version"}. Newer unsaved changes are still on the source design.` }));
      return a;
    }
    carry.current = sent;
    const extra = designs.filter((x) => x.name.endsWith("(opened)"));
    const all = [...d, ...extra];
    modelled.acceptSaved((d[savedIndex]!.design as { drawn?: Drawn[] }).drawn ?? []);
    setList({ designs: all, pick: savedIndex, listed: true, error: "", again: undefined });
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
    const last = designs[versions[me - 1]?.i ?? -1], before = changes ? { name: designs[pick]!.name, design: base, file: active } : last ? { name: last.name, design: last.design, file: last } : null;
    if (!before || !shownDesign) return;
    const to = changes ? unsavedName(designs[pick]!.name, changes) : designs[pick]!.name;
    setChanged(await heard(compareVersions(before, { name: to, design: shownDesign, file: active })));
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
    // Let go of while the server was asked, the design is not wanted any more; with other names in the form, not this one (step S3).
    const overtaken = () => {
      const now = startingNow.current;
      if (now && (["customer", "job", "item"] as const).every((k) => now[k].trim() === s[k].trim())) return false;
      refuse("The names changed while they were checked. Press Start drawing again.");
      return true;
    };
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
      if (overtaken()) return;
      if (had.said) { refuse(had.said); return; }
    } catch { if (!overtaken()) refuse("The app could not check with its server which versions this item already has. Try again."); return; }
    if (!mayLeave()) return;
    firstPlate.current = true;
    addDesign({ name: `${ok.customer}: ${ok.item} ${ok.version} (new, not saved)`, design: ok, fresh: true });
    setStarting(null);
  }

  /** Open a design file from anywhere on this computer: read in the browser, checked, added to the list and shown. */
  async function openFile(f: File | undefined) {
    if (!f) return;
    try {
      const d = checkDesign(JSON.parse(await f.text()), true); // a broken step opens as broken, and says why
      setOpenedFile("");
      if (!mayLeave()) return;
      addDesign({ name: `${f.name} (opened)`, design: d });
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
    if (!model) { viewer.current?.show([]); setPlan(viewer.current?.plan ?? null); return; }
    const fresh = shownPick.current !== pick;
    const keepExplode = !fresh && boxView.current === drawn;
    shownPick.current = pick;
    stopPlay();
    if (!keepExplode) { setApart(0); apartRef.current = 0; }
    setMeasured(null); setTip(null);
    const shown = model.shown.map((part) => {
      const replacement = folded?.find(({ mesh }) => mesh.id === part.mesh.id);
      return replacement ? { ...part, mesh: replacement.mesh } : part;
    });
    viewer.current?.show([...shown, ...modelled.shown], !fresh, model.side);
    setPlan(viewer.current?.plan ?? null);
    if (keepExplode) viewer.current?.explode(apartRef.current);
    if (fresh) { setSelected(null); setOnly(""); setOpened(new Set()); setHidden(new Set()); inSight.current = null; }
    else { viewer.current?.select(selected); viewer.current?.hide(hidden); viewer.current?.isolate(only || null, xray); }
    // A part just made: in sight, or the view frames it (QA UX-01).
    const roles = inSight.current, ids = roles ? model.parts.filter((p) => roles.includes(p.role)).map((p) => p.id) : [];
    if (ids.length) { inSight.current = null; viewer.current?.keepInSight(ids); }
  }, [model, modelled.shown, folded]);
  useEffect(() => {
    if (!preview && !modelled.pending && built.revision === revision) boxView.current = null;
  }, [preview, modelled.pending, built.revision, revision]);
  // Hidden, picked and show-only reach the view as the click is handled, not after the next frame: on a busy PC that frame
  // is late and the view lagged the tree's eyes and the X-ray button (found on Dave's PC, 13 Dec 2026). A new model
  // takes them in its own effect above, after it is shown.
  useLayoutEffect(() => { viewer.current?.hide(hidden); }, [hidden, model]);
  useLayoutEffect(() => { viewer.current?.section(axis || null, at); }, [axis, at, model]);
  useEffect(() => { viewer.current?.explode(apart); if (apart > 0 && fresh) { setFresh(false); store("ivaldi.explodeUsed", "yes", true); } }, [apart, model]);
  useEffect(() => { viewer.current?.measure(measuring); setMeasured(null); if (measuring) setFacing(false); }, [measuring]);
  // The saved copy of the plate being edited sits where the plate is drawn: a face is picked through it (D1 review R1). Found
  // by its name, as the part menu finds a drawn part (QA review R5).
  const ownCopy = plateEd?.orig && !isNewEd(plateEd) ? model?.parts.find((p) => /^drawn\.\d+$/.test(p.role) && p.where === plateEd.orig!.name)?.id ?? null : null;
  useLayoutEffect(() => { viewer.current?.pickFace(facing, ownCopy); if (!facing) faceThen.current = null; }, [facing, ownCopy]);
  // Face picking ends when the design, panel or editor changes. A solid preview can show geometry that is not committed.
  useLayoutEffect(() => { setFacing(false); }, [active, tab, starting !== null, plateEd?.start, preview !== null]);
  useLayoutEffect(() => { viewer.current?.select(selected); }, [selected]);
  useLayoutEffect(() => { viewer.current?.isolate(only || null, xray); }, [only, xray, model]);
  useEffect(() => { viewer.current?.dims(sizes); }, [sizes, model]);
  // Kept when it is changed, not when the page opens: nobody set anything then, so nothing can be lost (E58).
  useLayoutEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; if (dark !== (store("ivaldi.theme") === "dark")) store("ivaldi.theme", dark ? "dark" : "light"); }, [dark]);

  // Click Explode and it plays: apart on its own; clicked again when apart it goes back together; clicked while
  // moving it stops where it is. Touching the slider stops it too, so the two never fight (Gorilla Tables, 7 Dec).
  function stopPlay() { if (playRef.current) { cancelAnimationFrame(playRef.current.raf); playRef.current = null; setPlaying(null); } }
  function play() {
    if (playRef.current) return stopPlay();
    const plan = viewer.current?.plan;
    if (plan?.moves.size === 0) return say(NOT_APART);
    const from = apartRef.current, to = from >= 0.5 ? 0 : 1;
    // As long as the distance takes at the one speed, and never so short that it pops.
    const dur = Math.max(250, (plan?.ms ?? 0) * Math.abs(to - from)), t0 = performance.now();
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

  // The new screen handles these first on document. The old one uses the same history from window.
  const waitingTool = useRef("");
  /** Whether a shape is half drawn on the new screen, asked when the design is left (main.tsx). */
  const halfDrawn = useRef<() => boolean>(() => false);
  const latestTravel = useRef(travel);
  latestTravel.current = travel;
  // Keys for every tool; never while typing in a box. Escape types nothing, so it stops picking a face or measuring from a
  // box too (D1 review R8: the hint says Escape stops).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !t?.isContentEditable && !t?.matches("input,select,textarea") && /^[zy]$/i.test(e.key)) {
        e.preventDefault();
        say(waitingTool.current || latestTravel.current(e.shiftKey || e.key.toLowerCase() === "y" ? "redo" : "undo"));
        return;
      }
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
  // Step 2.8c: a design with a solid shows the rows the server worked out, the solids in them, once they are for the design on
  // screen: the same rows the command and the connector give. Until then, and when the answer has no rows for a solid, the page's own
  // rows stand, and each solid reads as not checked.
  const covered = ["No two parts overlap", "Nothing floats", "Every solid is sound"].every((name) => modelled.committed?.checks?.some((c) => c.name === name));
  const checks = (covered ? modelled.committed?.checks : undefined) ?? model?.checks ?? [];
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").length;
  // The solids there are: those the server's answer names, for it knows which a Combine used up, and any of
  // the drawn list it says nothing of. Until it comes, and in the preview page with no server, the drawn list says.
  const answered = ({ committed }: typeof modelled) => (committed && !committed.error ? committed.parts.filter(isModelled) : []);
  const solidNames = (m: typeof modelled, listed: string[]) => {
    const parts = answered(m), said = new Set(parts.flatMap((p) => [p, ...(p.consumed ?? [])].map((h) => h.name)));
    return [...parts.map((p) => p.name), ...listed.filter((n) => !said.has(n))];
  };
  const there = solidNames(modelled, model?.solids ?? []);
  // The ones the checks do not cover, with why: any the server has not answered for, and any it could not check.
  const notChecked = new Map(there.flatMap((name) => {
    const p = answered(modelled).find((x) => x.name === name), why = p?.notChecked ?? (p && covered ? undefined : "the solid modeller has not looked at it");
    return why === undefined ? [] : [[name, why] as const];
  }));
  const unchecked = [...notChecked.keys()];
  // Step 2.8b: the solids as parts, weighed from the server's answer; one it has not named says it is not weighed yet.
  const solidRows: SolidPart[] = !model ? [] : there.map((name) => {
    const p = answered(modelled).find((x) => x.name === name), step = (drawn as DrawnStep[]).find((d) => d.name === name);
    return solidPart(name, materialOf(step), // no volume: there is no shape, or a bought part's surface is bad and it is not trusted
      p && { name, unbuilt: p.unbuilt, bad: p.volume ? undefined : p.notChecked, made: p.made, volume: p.volume || null, box: p.box?.length ? p.box as unknown as Box : null }, step?.kind === "bought" ? step : undefined);
  });
  const cut = model && { ...model.cut, solids: solidRows.length ? solidRows : undefined, weightLb: model.cut.weightLb - solidsWeight(model.cut.solids ?? []) + solidsWeight(solidRows) };
  const solidPicked = solidRows.find((s) => s.id === selected);
  // What the tree and the view can hide: the parts cut from stock, then the solids.
  const solids = model ? [...model.parts.filter((p) => p.shape !== "item"), ...solidRows] : [];
  const assemblies = [...new Set(solids.map((p) => p.assembly))];
  // One rule: a hidden part is still counted and weighed. The top bar says how many there are.
  const hiddenCount = solids.filter((p) => hidden.has(p.id)).length;
  /** False when it is refused: the reason is said, and the picker goes back to what it was. */
  const setMaterial = (name: string, material: string): boolean => {
    try {
      const next = withMaterial(drawn as DrawnStep[], there, name, material);
      checkMaterials(next);
      setDrawnDraft(next as unknown as Drawn[], `changing the material of ${name}`);
    } catch (e) { say((e as Error).message); return false; }
    say(`${name} is now ${material}`);
    return true;
  };
  // Shop files are made from the whole saved version, so while the view is rolled back the whole of it is asked about.
  const whole = useSolids(shopping && rolled !== undefined ? shownDesign : undefined, undefined, null, source, drawn, undefined);
  const shopSolids = (rolled === undefined ? there : solidNames(whole, activeSolids(drawn))).filter((n) => !activeBought(drawn).some((b) => b.name === n));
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

  return { outdated, setMeasured, travel, historyHeld, heard, setOpenTools, waitingTool, halfDrawn, solidAction, checks, notChecked, acceptSolid, apart, apartRef, askSteps, assemblies, at, axis, backTo, bad, base, buildError, building, canCompare, changeStep, changed, changes, commit, cut, cutLine, currentSteps, dark, design, designs, draft, drawButton, drawHeld, drawn, drawnChanged, error, faceThen, facing, finding, firstSave, focusLater, form, frameEd, frameMade, fresh, hidden, hiddenCount, host, hover, info, isNewEd, keys, letters, listed, loadTemplates, look, mayDrop, mayLeave, measured, measuring, memberEd, memberOthers, members, membersChanged, menu, menuAt, menuItems, menuPart, model, news, only, openErr, openFile, openMember, openPlate, opened, params, part, pick, plan, plateEd, plates, play, playing, quick, refused, rendering, rescue, rescueKey, restoreRescue, discardRescue, durableDraft, draftUnavailable, draftCleanupError: !cleanupError?.entry || cleanupError.entry === active ? cleanupError?.message : undefined, resolveDrawing, reverseFlange, rolled, rowOf, saveFor, saveVersion, savedDrawn, savedMembers, savedPlates, saving, selected, setApart, setAt, setAxis, setChanged, setDark, setDraft, setDrawnDraft, setFacing, setFinding, setForm, setFrameEd, setHidden, setKeys, setLetters, setMarker, setMaterial, setMeasuring, setMemberEd, setMenu, setOnly, setOpened, setPick, setPlateEd, setRendering, setSelected, setShopping, setSizes, setSizesDraft, setStarting, setSteps, setTab, setXray, shopFrom, shopSolids, shopWhy, shopping, shownDesign, sizes, sizesChanged, sketches, sketchesChanged, solidPicked, solidRows, modelled, openSolid, preview, setPreview, solidBefore: solidBefore.current, solidDialogKey, solids, startFor, startScratch, starting, steps, stopPlay, tab, tabs, takeOut, template, templatesErr, tip, tipPart, unchecked, toggle, undoAll, unconfirmedSave, upFrame, upMember, upPlate, versions, viewer, views, whatChanged, workerErr, xLabel, xTo, xray };
}

export type Ctx = ReturnType<typeof useApp>;
