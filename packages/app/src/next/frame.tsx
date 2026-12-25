// The new screen's frame (step S3): the 3D view fills the window and everything else floats over it. This file puts the
// parts in place and listens to the keys; each part of the screen is a small file of its own beside it.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { Ctx } from "../state.tsx";
import { KEEPS } from "../timeline-words.ts";
import { readout, SAY } from "../view-words.ts";
import type { Viewer } from "../viewer.ts";
import { about, isNews, useNews } from "./asked.ts";
import { Bar } from "./bar.tsx";
import { Cube, type useTurn } from "./cube.tsx";
import { comeBack, goAway, markerBack, nameOf, settle, stop } from "./draw.tsx";
import { Files, Rescue } from "./files.tsx";
import { Find, Help } from "./find.tsx";
import { Cards, Flat } from "./flat.tsx";
import { PAGES, TABS, type Page } from "./keep.ts";
import { layOut } from "./layout.ts";
import { behind, Checks, Cut, Glance, hasRules, Parts, Rules, Sizes } from "./lists.tsx";
import { BarMenu } from "./menu.tsx";
import { Over } from "./over.tsx";
import { FAR, Pane } from "./panes.tsx";
import { useScreen, type Live, type Screen } from "./screen.ts";
import { Pictures, ShopFiles, WhatChanged } from "./shop.tsx";
import type { Go } from "./switch.ts";
import { Timeline } from "./timeline.tsx";
import { toolWords } from "./tool.tsx";
import { keyOf, pressTool, tool, TOOLS } from "./tools.tsx";
import { Tree } from "./tree.tsx";
import { asking, stepBack, Views } from "./views.tsx";
import { Whole } from "./whole.tsx";

/** What to do next with the tool in hand. */
function next({ doing }: Screen): string {
  if (doing?.kind === "plane") return "Pick Ground, Front or Right, or a flat face, to draw on. Arrow keys step through them.";
  if (doing?.kind !== "sketch") return "";
  return { line: "Click where the line starts, then each corner. Or type the place, the length and the angle.", rect: "Click one corner, then the other. Or type the place and the sizes.", circle: "Click the middle, then how far across. Or type them.", none: "Click a line to see its sizes. Finish sketch goes back to the model." }[doing.shape ?? "none"];
}

/** One line of plain words under the view: a problem first, then what was just said, then what the screen is doing. */
function Word({ c, s }: { c: Ctx; s: Screen }) {
  const no3d = c.viewer.current && !c.viewer.current.ok ? "This browser cannot draw 3D (WebGL is off)." : "";
  const trouble = c.workerErr || c.error || c.openErr || c.buildError || no3d || (!c.preview && c.modelled.error) || (c.refused && `Not possible: ${c.refused}`);
  const doing = !c.model ? (c.listed && !c.designs.length ? "" : c.listed ? "Building the design and checking it." : "Opening the designs.") : c.building ? "Building the piece." : "";
  // A size that was refused may still stand here when another tool opens: what is wrong with that tool is said behind it.
  const now = toolWords(c), bad = s.word?.bad || (!s.word && (now ? now.bad : !!trouble));
  return <div class={bad ? "ui word bad" : "ui word"} role="status">{(s.word?.of && now?.bad && `${s.word.text} ${now.text}`) || s.word?.text || now?.text || trouble || next(s) || c.news || (c.rolled !== undefined && !s.job && `Rolled back to step ${c.rolled}. ${KEEPS}`) || readout(c) || doing}</div>;
}

function Panel({ c, s, id }: { c: Ctx; s: Screen; id: Page }) {
  const alone = id in PAGES;
  return (
    <Pane s={s} id="panel" name={{ ...TABS, ...PAGES }[id]} label="Window" onClose={() => s.set({ page: null })}>
      {!alone && <div class="tabrow" role="group" aria-label="Lists">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => <button aria-pressed={k === id} onClick={() => s.set({ page: k })}>{TABS[k]}</button>)}</div>}
      <div class="body">{id === "cut" && c.rolled !== undefined && <p class="back">The timeline is rolled back to step {c.rolled}. This counts the piece as it stands there, not the whole design.</p>}{id === "files" ? <Files c={c} s={s} /> : id === "shop" ? <ShopFiles c={c} /> : id === "pictures" ? <Pictures c={c} /> : id === "changed" ? <WhatChanged c={c} /> : id === "flat" ? <Flat c={c} s={s} /> : id === "cut" ? <Cut c={c} /> : id === "rules" ? <Rules c={c} /> : id === "checks" ? <Checks c={c} /> : id === "sizes" ? <Sizes c={c} s={s} /> : <Parts c={c} s={s} />}</div>
    </Pane>
  );
}

const MOVES = "To turn the view, drag the cube, press the arrow keys, or drag with Shift and the middle button. The middle button alone slides it. On a touch pad two fingers slide and a pinch zooms.";

/** Keys an open box keeps for itself while someone types in it. */
const BOX_KEYS = ["Home", "Delete", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z"];
const isBox = (el: HTMLElement) => el.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !/^(checkbox|file)$/.test((el as HTMLInputElement).type);

/** Nothing is open, picked or in the hand that Esc lets go of first: then it takes off what is on in the view, one at a time. */
const free = (c: Ctx, s: Screen) => asking(c, s) || !(s.pop || s.menu || c.menu || s.finding || s.doing || c.preview || c.plateEd || c.measuring || c.facing || c.selected || s.step || s.job || s.word?.bad || document.activeElement?.closest('[data-pane="panel"]'));
/** Esc lets go of one thing at a time. (Measuring and picking a face are let go of by the app itself.) */
function letGo(c: Ctx, s: Screen) {
  if (s.pop) s.setPop(null);
  else if (s.menu) s.setMenu(null);
  else if (c.menu) c.setMenu(null);
  else if (s.finding) s.setFinding(false);
  else if (s.job && c.preview) s.setJob(false);
  else if (c.preview || s.doing?.kind === "plane" || s.doing?.kind === "spot") stop(c, s);
  else if (s.doing?.kind === "sketch") {
    // The size box gives up the keyboard, so that Delete takes out the picked shape.
    (document.activeElement as HTMLElement | null)?.blur();
    s.setDoing({ ...s.doing, shape: null, fresh: true });
    s.say("Still in the sketch. Finish sketch leaves it.");
  }
  else if (c.measuring || c.facing) return;
  else if (s.page && document.activeElement?.closest('[data-pane="panel"]')) s.set({ page: null });
  else if (c.selected || s.step || s.word) { c.setSelected(null); s.pick({}); s.say(null); }
  else if (s.job) s.setJob(false);
  else if (s.kept.help) s.set({ help: false });
  else if (s.page) s.set({ page: null });
}

export function Next({ c, live, go, lost, turn }: { c: Ctx; live: Live; go: Go; lost: boolean; turn: ReturnType<typeof useTurn> }) {
  const s = useScreen(live, go, lost), root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => settle(s), [c.sketches, c.saving, s.doing]);
  const { kept, held } = s, { viewer } = c;
  useNews(about(c.designs[c.pick]), s);
  // The short rules panel hangs at the right edge while no other window stands there; moved, it stays where it is.
  const taken = (kept.help && !kept.at.help) || (s.page && !kept.at.panel);
  const glance = !s.job && kept.glance && hasRules(c) && (!!kept.at.glance || (s.roomy && !taken));

  const covered = useRef<{ viewer: Viewer | null; was: string; job: boolean }>({ viewer: null, was: "", job: false });
  const place = () => layOut(root.current!, kept, held.current, (cover) => {
    const was = JSON.stringify(cover), v = viewer.current;
    if (!v || (covered.current.viewer === v && covered.current.was === was)) return;
    const turned = covered.current.viewer === v && covered.current.job !== s.job;
    covered.current = { viewer: v, was, job: s.job };
    v.setCover(cover, turned);
    v.pageMouse(true);
  });
  const latest = useRef({ c, s, place });
  latest.current = { c, s, place };
  useLayoutEffect(place);
  useLayoutEffect(() => { if (viewer.current) viewer.current.waiting = c.modelled.pending; });
  useLayoutEffect(() => {
    const onSize = () => latest.current.place();
    addEventListener("resize", onSize);
    // Right after this turn the old screen's style is off (switch.ts), so the view has its own size before anything is looked at. Not
    // later: a key could come first, and what Esc had let go of would be back in the hand (step S13).
    queueMicrotask(() => { latest.current.place(); comeBack(latest.current.c, latest.current.s); });
    // On the way back to the old screen the view is as it was: nothing over it, and the mouse it always had.
    return () => { removeEventListener("resize", onSize); goAway(latest.current.c, latest.current.s); if (viewer.current) viewer.current.waiting = false; viewer.current?.setCover(null); viewer.current?.pageMouse(false); };
  }, []);

  // The whole job is always the whole design: the marker steps aside while it is open, and goes back on leaving.
  useLayoutEffect(() => {
    if (!s.job) markerBack(c, s);
    else if (c.rolled !== undefined) { s.live.back = { at: c.rolled, drawn: c.drawn }; c.setMarker(null); }
  }, [s.job]);
  useEffect(() => { const t = s.live.then; if (t && c.rolled !== undefined) { s.live.then = null; pressTool(t, c, s); } }, [c.rolled]);

  // Something picked elsewhere lets go of the face or the step that was picked before it.
  useLayoutEffect(() => {
    const d = c.drawn.find((x) => x.name === s.step), part = d && ("into" in d && d.into ? d.into : d.name);
    if (s.face ? s.face.id !== c.selected : s.step && c.selected && nameOf(c, c.selected) !== part) s.pick({});
  }, [c.selected]);
  // What a slice, one group alone, a hidden part or the explode takes out of sight is let go of: a tool would work on what nobody sees.
  useLayoutEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.onSight = () => {
      const { c, s } = latest.current, part = c.selected && !v.sees(c.selected), place = s.face && !v.sees(s.face.id, s.face.point), point = c.measuring && v.dropPoint();
      if (point) c.setMeasured(null);
      if (part || place) { c.setSelected(null); s.pick({}); }
      if (place || point) s.say(SAY.gone);
    };
    return () => { v.onSight = () => {}; };
  }, [viewer.current]);
  // Another design or version has steps of its own, so nothing in the hand goes on, and no late answer is for it (E48).
  const version = useRef(c.savedDrawn);
  useLayoutEffect(() => {
    if (version.current === c.savedDrawn) return;
    version.current = c.savedDrawn;
    s.asked.current++; s.pick({}); s.setMenu(null); if (!c.saving) s.setPop(null);
    if (!c.saving) { c.setAxis(""); c.setFacing(false); }
    if (!c.saving) s.hush((of) => !of || isNews(of));
    // The same design, saved: what was started while it was sent goes on, and so does the face it waits for, which the app lets go of
    // with every version. Not a solid step: the app has put that away.
    s.setDoing((d) => (c.saving && d?.kind !== "solid" ? d : null));
    const then = c.faceThen.current;
    if (c.saving && c.facing) queueMicrotask(() => { c.faceThen.current = then; c.setFacing(true); });
  }, [c.savedDrawn]);
  // "Undo changes" took away what a tool in hand had changed too, so it goes, and puts nothing back.
  const draft = c.drawn !== c.savedDrawn, drafted = useRef(draft);
  useLayoutEffect(() => { if (drafted.current && !draft && c.preview) stop(c, s, true); drafted.current = draft; }, [draft]);
  // Closing the window is "Not now" to a design being started: the next time it shows the designs again.
  const pageWas = useRef(s.page);
  useLayoutEffect(() => { if (pageWas.current === "files" && c.starting) c.setStarting(null); pageWas.current = s.page; }, [s.page]);
  // The old screen opens a new design on an empty plate, and may leave a box open that only it can draw.
  useLayoutEffect(() => { if (s.began.current && c.plateEd) { s.began.current = false; c.setPlateEd(null); s.set({ page: null }); } }, [c.plateEd]);

  // The left button only picks, so dragging with it says what does move the view. This and the keys below listen before the next key
  // or click can come, not after the next picture (step S13).
  useLayoutEffect(() => {
    const view = c.host.current!;
    let from: PointerEvent | null = null, asked = false; // the click that gives a tool the face it asked for picks nothing
    const down = (e: PointerEvent) => { from = e.button === 0 ? e : null; asked = latest.current.c.facing; };
    const move = (e: PointerEvent) => {
      if (!from || !e.buttons || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < FAR) return;
      from = null;
      latest.current.s.say(MOVES);
    };
    // The view has picked the part by now; the face that was clicked is this screen's own.
    const up = (e: PointerEvent) => {
      const { c, s } = latest.current;
      if (e.button || !from || s.doing || c.preview || asked || c.facing || c.measuring) return;
      from = null;
      const face = viewer.current?.faceAt(e.clientX, e.clientY);
      s.pick(face ? { face } : {});
    };
    view.addEventListener("pointerdown", down);
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", up);
    return () => { view.removeEventListener("pointerdown", down); view.removeEventListener("pointermove", move); view.removeEventListener("pointerup", up); };
  }, []);

  // The parts list and the timeline stay in the page while the whole job is open, so they are not built anew and keep their place (S13a).
  // The very same elements: a change of the design is not drawn in them until they are back, but for the end of a build that
  // was going on when they were left, or their marks would say it still is. next.css hides them.
  const lists = useRef<{ late?: boolean; tree?: VNode; line?: VNode }>({}), late = behind(c);
  if (!s.job || (lists.current.late && !late)) lists.current = { late, ...(kept.tree ? { tree: <Tree c={c} s={s} /> } : {}), line: <Timeline c={c} s={s} /> };

  // Light or dark is worn by this screen alone: the old one keeps its own setting.
  useLayoutEffect(() => { root.current!.parentElement!.dataset.look = s.look; }, [s.look]);

  // Every key comes from the list of tools. The old screen's own keys sleep: only Esc goes on to the app.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { c, s } = latest.current, box = isBox(e.target as HTMLElement);
      if (e.key === "Escape") { if (!free(c, s) || !stepBack(c, s)) return letGo(c, s); e.stopPropagation(); return s.say(null); }
      e.stopPropagation();
      if (e.key === " " && c.letters && (e.target as HTMLElement).tagName === "CANVAS") { e.preventDefault(); return s.setFinding(true); }
      const key = keyOf(e), t = e.altKey ? undefined : TOOLS.find((x) => x.key?.split(" ").includes(key));
      if (!t || (key.length === 1 && !c.letters) || (box && (key.length === 1 || BOX_KEYS.includes(key)))) return;
      e.preventDefault();
      pressTool(t, c, s);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div class={`nx${kept.folded ? " folded" : ""}${s.job ? " job" : ""}`} ref={root}>
      <Bar c={c} s={s} />
      {s.job && <Whole c={c} s={s} />}
      <Over c={c} s={s} />
      <Views c={c} s={s} />
      <Rescue c={c} s={s} />
      {kept.tree ? lists.current.tree : !s.job && <button class="ui treeback" onClick={() => s.set({ tree: true })}>Parts list</button>}
      <Cube viewer={viewer} turn={turn} />
      {s.page && !s.job && <Panel c={c} s={s} id={s.page} />}
      {kept.help && <Help c={c} s={s} />}
      {glance && <Pane s={s} id="glance" name="Shop rules" label="Shop rules, short" onClose={() => s.set({ glance: false })}><Glance c={c} s={s} /></Pane>}
      {c.listed && !c.designs.length && !c.error && <section class="ui start" aria-label="Start"><h2>Nothing here yet</h2><p>Start a design, or open one from this computer.</p><div class="btns"><button class="go" onClick={() => pressTool(tool("new"), c, s)}>New design</button><button onClick={() => s.toggle("files")}>Open</button></div></section>}
      <Cards c={c} s={s} />
      <Word c={c} s={s} />
      {lists.current.line}
      {s.finding && <Find c={c} s={s} />}
      <BarMenu c={c} s={s} />
    </div>
  );
}
