// A member and a frame being drawn (step S4, piece A3): a click puts an end or a corner in the view, what it would make shows
// before it, its sizes stand on it, and one small panel holds the rest. Both are the app's own (state.tsx, memberEd and frameEd),
// the same ones the old screen draws, and what they take and refuse is in ../member.ts; this file only shows it.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { MEMBER_ENDS, memberFrame, rectFrame, type DrawnMember, type MemberEnd, type RectFrame, type SketchPlane, type Turn } from "@gerarden-cad/core/drawn";
import { FINISH_WORDS, type Finish } from "@gerarden-cad/core/part";
import { differs, drawnInches, drop, howToFix, refusals, SAVING, sizedStep, type Ed, type ResolveDrawing, type Update } from "../editing.ts";
import { changed, END_WORDS, endKeys, endsOf, FRAME, FRAME_PLANES, frameTubes, KIND_WORDS, landed, LENGTH, lengthSaid, MEMBER, memberCorners, memberProblem, offFace, profiles, SAY, settleAll, settleBox, SNAP_WORDS, snapped, travel, tubes, TURN_WORDS, typeBox, withCut, withTurn, type Before, type Boxed, type End, type FrameEd, type Land, type MemberEd } from "../member.ts";
import type { Ctx } from "../state.tsx";
import { flat, nameOf, snap } from "./draw.tsx";
import { At, Line, path, ruled, Size } from "./marks.tsx";
import "./make.css";
import { along, at3, band, beside, onFlat, pixel, type Box, type Lens, type P2, type P3 } from "./page.ts";
import { FAR, Pane } from "./panes.tsx";
import type { Screen } from "./screen.ts";

const NEAR = { end: 14, corner: 10, axis: 12 }; // CAD: pixels: nearer than this a click goes to the end of a member, to a corner, or along an axis
const CLEAR = 48; // CAD: pixels it keeps from the panels and the window's sides, so its sizes fit beside it
const APART = { x: 90, y: 40 }; // CAD: pixels: nearer than this two size boxes would touch
const kept = (x: number) => Number(x.toFixed(4)); // CAD: decimals a size is kept to
const DOT = 6, OVER = 16; // CAD: pixels: the mark on an end, and how far above the pointer its words stand
const ENDS: [End, string][] = [["from", "From"], ["to", "To"]];
const DIRS: P3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const GROUND = { o: [0, 0, 0] as P3, u: DIRS[0]!, v: DIRS[1]! };
const find = (what: string) => document.querySelector<HTMLElement>(what);
const PANEL = ".nx [data-pane=plate]"; // one place for the panel of what is being drawn, whatever it is
const Row = ({ name, children }: { name: string; children: ComponentChildren }) => <div class="prow"><span>{name}</span>{children}</div>;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!; // CAD: X, Y and Z
const off = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---- what a click lands on

interface Corner { p: P3; name: string }
/** A part that is not seen, by its eye in the list or by "show only": nothing of it is offered to a click, or named. */
const unseen = (c: Ctx, id: string) => c.hidden.has(id) || !!c.only && !c.xray && c.solids.find((x) => x.id === id)?.assembly !== c.only;
/** The sharp corners of the parts as built, where three flat faces that lean away from each other meet; those of a rounded edge are none. */
function sharp(c: Ctx, own: string | undefined): Corner[] {
  return [...c.model?.shown ?? [], ...c.modelled.shown].filter(({ mesh }) => !unseen(c, mesh.id) && nameOf(c, mesh.id) !== own).flatMap(({ mesh: { id, positions: q, indices } }) => {
    const at = (i: number): P3 => [q[3 * i]!, q[3 * i + 1]!, q[3 * i + 2]!], seen = new Map<string, { p: P3; ways: P3[] }>(); // CAD: three numbers to a place
    for (let t = 0; t < indices.length; t += 3) { // CAD: three corners to a triangle
      const all = [at(indices[t]!), at(indices[t + 1]!), at(indices[t + 2]!)] as const, [u, v] = [1, 2].map((k) => all[k]!.map((x, i) => x - all[0][i]!)) as [P3, P3];
      const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (!l) continue;
      for (const p of all) {
        const key = p.map((x) => x.toFixed(4)).join(), was = seen.get(key) ?? { p, ways: [] }, way = n.map((x) => x / l) as P3; // CAD: decimals two places are told apart by
        if (was.ways.every((w) => Math.abs(dot(w, way)) < LEAN)) was.ways.push(way);
        seen.set(key, was);
      }
    }
    return [...seen.values()].filter((x) => x.ways.length > 2).map(({ p }) => ({ p, name: nameOf(c, id) }));
  });
}
const LEAN = 0.8; // CAD: the cosine under which two faces lean away from each other: over 37 degrees

/** Where a line along an axis comes to a member that stands across it, just before its steel, whichever of its sides the pointer is on; nothing when it passes by. */
function runsInto(start: P3, axis: number, target: DrawnMember, way: number): { p: P3; far: number } | undefined {
  if (Math.abs(memberFrame(target).x[axis]!) > SQUARE) return undefined;
  const all = memberCorners(target).flat(), [lo, hi] = DIRS.map((_, i) => all.map((q) => q[i]! - start[i]!)).map((v): P2 => [Math.min(...v), Math.max(...v)]).reduce<[number[], number[]]>(([a, b], [x, y]) => [[...a, x], [...b, y]], [[], []]);
  if (DIRS.some((_, i) => i !== axis && (lo[i]! > 0 || hi[i]! < 0))) return undefined;
  const far = way > 0 ? lo[axis]! : hi[axis]!;
  return far * way > 0 ? { far, p: offFace(start.map((x, i) => (i === axis ? x + far : x)) as P3, DIRS[axis]!.map((d) => -d * way)) } : undefined;
}
const SQUARE = 1e-6; // CAD: the cosine under which two lines are square to each other

/** What is under the pointer, best first: an end of another member, a corner, a place along an axis from the start, a face, the ground. */
function under(c: Ctx, lens: Lens, at: P2, targets: DrawnMember[], corners: Corner[], own: string | undefined, start?: P3): Land | null {
  const nearest = <T,>(all: T[], p: (x: T) => P3, most: number) => all.reduce<{ x: T; d: number } | null>((best, x) => { const d = off(pixel(lens, p(x)), at); return d < (best?.d ?? most) ? { x, d } : best; }, null)?.x;
  const end = nearest(targets.flatMap((t) => ENDS.map(([k]) => ({ t, k }))), ({ t, k }) => t[k], NEAR.end);
  if (end) return { p: end.t[end.k], on: { name: end.t.name, how: end.k }, says: SAY.meets(end.t.name, end.k) };
  const corner = nearest(corners, (x) => x.p, NEAR.corner);
  if (corner) return { p: corner.p, says: SAY.cornerOf(corner.name) };
  const r = c.host.current!.getBoundingClientRect(), met = c.viewer.current!.faceAt(at[0] + r.left, at[1] + r.top), hit = met && nameOf(c, met.id) !== own ? met : null;
  const name = hit ? nameOf(c, hit.id) : "", target = targets.find((t) => t.name === name), on = target && { name, how: "face" as const };
  if (start) {
    const ways = DIRS.map((dir, axis) => {
      const near = target && runsInto(start, axis, target, Math.sign(along(lens, start, dir, at))), faces = !near && !!hit && Math.abs(hit.normal[axis]!) > 0.5; // CAD: the axis goes into the face, and is not beside it
      if (near) return { axis, far: near.far, butts: true, p: near.p };
      const far = faces ? dot(hit.point.map((x, i) => x - start[i]!), hit.normal) / hit.normal[axis]! : snap(along(lens, start, dir, at));
      const p = start.map((x, i) => x + dir[i]! * far) as P3;
      return { axis, far, butts: faces && !!on, p: faces && on ? offFace(p, hit!.normal) : p };
    }).filter((w) => w.far && Number.isFinite(w.far)), way = nearest(ways, (w) => w.p, NEAR.axis);
    if (way) return { p: way.p, axis: way.axis, says: way.butts ? SAY.butts(name) : SAY.along(drawnInches(Math.abs(way.far)), way.axis), ...(way.butts ? { on } : {}) };
  }
  if (hit) {
    // On a member it goes to the middle of that side when it is near it; along the member it is on a sixteenth.
    let p = hit.point.map((x, i) => (Math.abs(hit.normal[i]!) > 0.5 ? x : snap(x))) as P3; // CAD: a face square to an axis keeps its own place on it
    if (target) { const f = memberFrame(target), side = Math.abs(dot(f.y, hit.normal)) > Math.abs(dot(f.z, hit.normal)) ? f.z : f.y, by = dot(p.map((x, i) => x - target.from[i]!), side), wide = Math.max(...memberCorners(target)[0].map((q) => dot(q.map((x, i) => x - target.from[i]!), side))); if (Math.abs(by) < wide / 2) p = p.map((x, i) => x - by * side[i]!) as P3; }
    return { p: target ? offFace(p, hit.normal) : p, ...(on ? { on } : {}), says: on ? SAY.butts(name) : SAY.onPart(name) };
  }
  const [x, y] = onFlat(lens, GROUND, at).map(snap) as P2, { m } = lens;
  if (!Number.isFinite(x + y) || m[3]! * x + m[7]! * y + m[15]! <= 0) return null; // CAD: the row of a 4 by 4 that holds how far off: behind the eye there is no ground
  return { p: [x, y, 0], ground: true, says: SAY.ground(drawnInches(x), drawnInches(y)) };
}

/** While something is being placed the left button is its own; the others still move the view. Pressed, pulled and let go is two places. */
function usePointing(c: Ctx, on: boolean, press: (at: P2) => void): P2 | null {
  const [tip, setTip] = useState<P2 | null>(null), latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    if (!on) return setTip(null);
    const view = c.host.current!, at = (e: PointerEvent): P2 => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let from: P2 | null = null;
    const down = (e: PointerEvent) => { if (e.button) return; e.stopPropagation(); from = at(e); latest.current(from); }, move = (e: PointerEvent) => { if (e.buttons & ~1) return; e.stopPropagation(); setTip(at(e)); };
    const up = (e: PointerEvent) => { if (e.button) return; e.stopPropagation(); const to = at(e); if (from && off(from, to) > FAR) latest.current(to); from = null; }, keep = (e: MouseEvent) => { if (!e.button) e.preventDefault(); };
    const all = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["mousedown", keep], ["pointerleave", () => setTip(null)]] as [string, EventListener][];
    for (const [name, f] of all) view.addEventListener(name, f, true);
    return () => { for (const [name, f] of all) view.removeEventListener(name, f, true); };
  }, [on]);
  return tip;
}

// ---- what both have in the hand

/** The boxes and the way back of a part being drawn: every change is one step, and what is typed is read as it is typed. */
function useHand<T extends { name: string }, E extends Ed<T> & { past?: E[]; ahead?: E[]; group?: string | undefined }>(b: Boxed<T>, ed: E, up: Update<E>, resolve: ResolveDrawing, say: (t: string | null) => void) {
  const hand = useRef<Before<E> | null>(null);
  const act = (f: (e: E) => E, group?: string) => up((e) => changed(f(e), e, group));
  /** would: what the pointer shows as the first key is pressed; the size typed is that one's, and nothing waits for a click after it. */
  const type = (key: string, would?: (e: E) => E) => (text: string) => {
    const begins = hand.current?.key !== key;
    if (begins) hand.current = { key, was: would ? would(ed) : ed };
    const { was } = hand.current!;
    up((e) => changed(typeBox(b, begins && would ? { ...would(e) } : e, key, text, was, resolve), e, `box ${key}`));
  };
  const leave = (key: string) => () => {
    const was = hand.current?.key === key ? hand.current.was : null;
    hand.current = null;
    if (was) up((e) => { const next = settleBox(b, e, key, was, resolve), same = next.item === was.item && !(key in next.bad); return same ? { ...next, past: was.past, ahead: was.ahead, group: was.group } : { ...next, group: undefined }; });
  };
  const settle = () => { const next = settleAll(b, ed, hand.current, resolve); hand.current = null; return next; };
  /** Escape in a box takes back what is typed in it. */
  const untype = (): boolean => {
    const key = hand.current?.key ?? Object.keys(ed.typed).find((k) => document.activeElement?.getAttribute("aria-label") === b.name(k));
    if (!key) return false;
    const was = hand.current?.was ?? ed;
    hand.current = null;
    up(() => drop(was, (k) => k === key));
    return true;
  };
  const go = (way: "past" | "ahead") => { hand.current = null; say(null); up((e) => travel<T, E>(e, way)); };
  const box = (key: string, onKeep: () => void, more: { first?: boolean; would?: ((e: E) => E) | undefined } = {}) => <Size label={b.name(key)} value={b.text((more.would?.(ed) ?? ed).item, key, resolve)} text={ed.typed[key]} first={more.first} bad={key in ed.bad} onText={type(key, more.would)} onKeep={onKeep} onLeave={leave(key)} />;
  return { act, settle, untype, go, box };
}
interface Keys { c: Ctx; s: Screen; ed: { past?: unknown[]; ahead?: unknown[] }; back: () => void; finish: () => void; keep?: () => void; go: (way: "past" | "ahead") => void }
/** Before the frame's own keys: a menu, the search and the other panels keep theirs. */
function useKeys(now: Keys) {
  const latest = useRef(now);
  latest.current = now;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { c, s, ed, back, finish, keep, go: travel } = latest.current, t = e.target as HTMLElement, pane = t.closest<HTMLElement>("[data-pane]")?.dataset.pane ?? "plate";
      if (e.isComposing || e.altKey || s.pop || s.menu || c.menu || s.finding || pane !== "plate") return;
      const way = e.ctrlKey || e.metaKey ? ({ z: e.shiftKey ? "ahead" : "past", y: "ahead" } as const)[e.key.toLowerCase()] : undefined;
      if (way ? !ed[way]?.length : e.ctrlKey || e.metaKey) return;
      const go = way ? () => travel(way) : e.key === "Escape" && !c.measuring ? back : e.key !== "Enter" || e.repeat || !/^(INPUT|SELECT|CANVAS|BODY)$/.test(t.tagName) ? null : keep && t.closest(".cutcard, .cutsizes") ? keep : finish;
      if (!go) return;
      e.preventDefault(); e.stopPropagation();
      go();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
}
/** The view frames what is drawn again when a new size or place brings it under a panel or against the window's side, but not under a hand that is placing it. */
function useInSight(c: Ctx, lens: Lens | null, places: P3[], still: boolean) {
  const latest = useRef({ c, lens, places, still });
  latest.current = { c, lens, places, still };
  useEffect(() => {
    const host = c.host.current!;
    let ask = 0;
    const o = new MutationObserver(() => {
      cancelAnimationFrame(ask);
      ask = requestAnimationFrame(() => { ask = requestAnimationFrame(() => { // the view says how it stands one frame after it moved
        const { c, lens, places, still } = latest.current;
        if (!lens || still) return;
        const r = host.getBoundingClientRect(), under = [...document.querySelectorAll(".nx > :is(.pane, .bar, .rule)")].map((e) => e.getBoundingClientRect());
        if (places.some((p) => { const [x, y] = pixel(lens, p); return x < CLEAR || x > r.width - CLEAR || under.some((b) => x + r.left > b.left - CLEAR && x + r.left < b.right + CLEAR && y + r.top > b.top && y + r.top < b.bottom); })) c.viewer.current?.fit();
      }); });
    });
    o.observe(host, { attributeFilter: ["data-ghosts"] });
    return () => { o.disconnect(); cancelAnimationFrame(ask); };
  }, []);
}
/** A member's edges, as they are seen. */
function Edges({ m, lens, class: name }: { m: DrawnMember; lens: Lens; class: string }) {
  const [a, b] = memberCorners(m).map((ring) => ring.map((p) => pixel(lens, p))) as [P2[], P2[]];
  return <><Line class={name} d={path(a, true)} /><Line class={name} d={path(b, true)} />{a.map((p, i) => <Line class={name} d={path([p, b[i]!])} />)}</>;
}
/** The words of what a click would do, above the pointer. */
const Lands = ({ at, says, bad }: { at: P2; says: string; bad: boolean }) => <text class={bad ? "cuttag no" : "cuttag"} data-lands x={at[0]} y={at[1] - OVER}>{says}</text>;
/** What goes wrong when an end is put there, in words; it stays where it was. */
const tried = <T,>(make: () => T): { made?: T; bad: string } => { try { return { made: make(), bad: "" }; } catch (e) { return { bad: (e as Error).message }; } };
/** The members an end can snap to: the ones that are there where this one goes. */
const targetsOf = (c: Ctx, orig: DrawnMember | null) => c.members.filter((m) => m !== orig && !m.off && (c.rolled === undefined || c.drawn.indexOf(m) < c.rolled));
/** Those of them that are seen: only these are offered. An end that already met one that is hidden since still meets it. */
const offeredOf = (c: Ctx, targets: DrawnMember[]) => { const gone = new Set(c.solids.filter((x) => unseen(c, x.id)).map((x) => nameOf(c, x.id))); return targets.filter((m) => !gone.has(m.name)); };

const Foot = ({ c, says, go, held, onGo, onCancel }: { c: Ctx; says: string[]; go: string; held: boolean; onGo: () => void; onCancel: () => void }) => <div class="pfoot">
  <div class="says">{says.map((t) => <p class="refusal" role="alert">{t}</p>)}</div>
  {c.saving && <p class="fine" role="status">{SAVING}</p>}
  <div class="btns"><button class="go" disabled={held || c.saving || c.drawHeld} onClick={onGo}>{go}</button><button onClick={onCancel}>Cancel</button></div>
</div>;

// ---- a member

export function Membering({ c, s, lens, ed }: { c: Ctx; s: Screen; lens: Lens | null; ed: MemberEd }) {
  const { item: m, orig, on, aim } = ed, resolve = c.resolveDrawing, isNew = c.isNewEd(ed), own = isNew ? undefined : orig?.name;
  const sized = useMemo(() => sizedStep(m, resolve), [m, resolve]), targets = useMemo(() => targetsOf(c, orig), [c.members, c.drawn, c.rolled, orig]), offered = useMemo(() => offeredOf(c, targets), [targets, c.solids, c.hidden, c.only, c.xray]), solid = useMemo(() => offered.flatMap((t) => sizedStep(t, resolve) ?? []), [offered, resolve]);
  const problem = useMemo(() => { const at = orig ? c.drawn.indexOf(orig) : -1; return memberProblem(m, at < 0 ? c.drawn : c.memberOthers, resolve, at < 0 ? undefined : at); }, [m, orig, c.drawn, c.memberOthers, resolve]);
  const { act, settle, untype, go, box } = useHand<DrawnMember, MemberEd>(MEMBER, ed, c.upMember, resolve, s.say), said = refusals(ed);
  const put = (x: DrawnMember, group?: string) => act((e) => drop({ ...e, item: x }, (k) => k === "snap"), group);
  const show = (k: End | undefined) => c.upMember((e) => ({ ...e, on: k, aim: undefined }));
  const long = () => c.focusLater(() => find(`.nx [aria-label=${MEMBER.name(LENGTH)}]`));

  const corners = useMemo(() => (aim ? sharp(c, own) : []), [!aim, c.model, c.modelled.shown, c.hidden, c.only, c.xray, own]);
  const base = aim === "to" ? ed.first?.p ?? sized?.from : aim && !ed.fresh ? sized?.to : undefined;
  const landing = (at: P2) => (lens && aim && sized ? under(c, lens, at, solid, corners, own, base) : null);
  const press = (at: P2) => {
    const land = landing(at);
    if (!land) return s.say(SAY.nowhere, true);
    const { made, bad } = tried(() => landed(ed, aim!, land, targets, resolve)), wrong = bad || MEMBER.wrong(made!, resolve);
    if (wrong) return s.say(wrong, true);
    s.say(null);
    const keys = [...endKeys(aim!), LENGTH, "snap"], next = aim === "from" && ed.fresh;
    act((e) => drop({ ...e, item: made!, aim: next ? "to" : undefined, first: next ? land : undefined, fresh: next || undefined }, (k) => keys.includes(k)));
    if (!next) long();
  };
  const tip = usePointing(c, !!aim && !!lens, press), land = tip && landing(tip), would = land && tried(() => landed(ed, aim!, land, targets, resolve)), shape = would?.made && sizedStep(would.made, resolve), ghost = shape && memberFrame(shape).length > 0 ? shape : undefined, wrong = !!would && !!(would.bad || MEMBER.wrong(would.made!, resolve));
  const lands = land?.on && solid.find((t) => t.name === land.on!.name);

  const close = () => { s.pick({}); c.setMemberEd(null); c.setTab("part"); };
  const cancel = () => {
    if (!c.mayDrop(ed, "member", isNew)) return;
    close();
    c.focusLater(() => (isNew ? null : find(`.nx [data-step=${JSON.stringify(orig!.name)}]`)) ?? find(".nx .bar [data-tool=member]"));
  };
  const finish = () => {
    if (c.saving || c.drawHeld) return;
    const next = settle(), at = orig ? c.drawn.indexOf(orig) : -1, red = Object.keys(next.bad), bad = red.length > 0 || !!memberProblem(next.item, at < 0 ? c.drawn : c.memberOthers, resolve, at < 0 ? undefined : at);
    if (bad) {
      const hid = ENDS.map(([k]) => k).find((k) => red.some((key) => endKeys(k).includes(key)));
      c.upMember(() => (hid ? { ...next, on: hid, aim: undefined } : next));
      return c.focusLater(() => find(`.floats.free .err, ${PANEL} .err`) ?? find(`${PANEL} [aria-label=Name]`));
    }
    c.commit(isNew ? null : orig, [next.item]);
    close(); s.say(null);
    c.focusLater(() => find(`.nx [data-step=${JSON.stringify(next.item.name)}]`));
  };
  const line = (k: End) => c.focusLater(() => find(`${PANEL} [data-end=${k}]`));
  /** The end that is open is right: it closes, and the keyboard is on the length, where Enter makes the member. */
  const keep = () => {
    const next = settle();
    if (!on || endKeys(on).some((k) => k in next.bad)) return c.upMember(() => next);
    c.upMember(() => ({ ...next, on: undefined })); long();
  };
  /** Escape goes one step back: what is typed in the box, then what is being placed or open, then the member, and the app asks before that is lost. */
  const back = () => {
    if (untype()) return;
    if ((!aim && !on) || !differs(ed) && isNew) return cancel();
    if (aim) s.say(null);
    if (on && !aim) line(on);
    c.upMember((e) => (e.aim ? { ...e, aim: undefined, first: undefined, fresh: undefined } : { ...e, on: undefined }));
  };
  useKeys({ c, s, ed, back, finish, keep, go });
  useInSight(c, lens, sized ? [sized.from, sized.to] : [], !!aim);
  const toward = (k: End, choice: string) => {
    const [i, how] = choice.split(":"), target = offered[Number(i)];
    if (!target) return;
    const { made, bad } = tried(() => snapped(m, k, target, how as "face", resolve));
    if (!made) return act((e) => ({ ...e, bad: { ...e.bad, snap: bad } }));
    act((e) => drop({ ...e, item: made, first: undefined, fresh: undefined, aim: undefined }, (key) => key === "snap" || key === LENGTH || endKeys(k).includes(key)));
  };

  const seem = aim && ghost && !wrong ? would!.made! : m, now = aim && ghost && !wrong ? ghost : sized, frame = now && memberFrame(now), px = lens && now && frame && Number.isFinite(frame.length) && frame.length > 0 ? (across: readonly number[]) => (q: P2) => pixel(lens, at3({ o: now.from, u: [...frame.x], v: across as P3 }, q)) : null;
  // Its length stands off the side that is seen widest.
  const side = px && [frame!.z, frame!.y].map((v) => ({ v, d: off(px(v)([0, 0]), px(v)([0, 1])) })).reduce((a, b) => (b.d > a.d ? b : a)).v;
  const ruler = px && ruled(px(side!), [0, 0], [frame!.length, 0], [0, px(side!)([0, -1])[1] >= px(side!)([0, 1])[1] ? -1 : 1]);
  const directed = aim === "to" && ghost && !wrong ? (e: MemberEd): MemberEd => ({ ...e, item: would!.made!, aim: undefined, first: undefined, fresh: undefined }) : undefined;
  const length = (first?: boolean) => box(LENGTH, finish, { first: !!first, would: directed });
  const sizes = (k: End, word: string, first: boolean) => <>
    <div class="place">{["X", "Y", "Z"].map((a, i) => <label>{a} {box(k + i, keep, { first: first && !i })}</label>)}</div>
    {offered.length > 0 && <select aria-label={`Snap ${k} end`} value="" onChange={(e) => { toward(k, e.currentTarget.value); e.currentTarget.value = ""; }}><option value="">snap to...</option>{offered.flatMap((t, i) => SNAP_WORDS.map(([how, words]) => <option value={`${i}:${how}`}>{t.name}: {words}</option>))}</select>}
    <select aria-label={`${word} end`} value={endsOf(m)[k === "from" ? 0 : 1]} onChange={(e) => put(withCut(m, k === "from" ? 0 : 1, e.currentTarget.value as MemberEnd))}>{MEMBER_ENDS.map((x) => <option value={x}>{END_WORDS[x]}</option>)}</select>
  </>;
  const seen = sized && lens ? memberCorners(sized).flat().map((p) => pixel(lens, p)) : [], stands = lens && !!sized;
  return <>
    {stands && <svg class={aim ? "over aiming" : "over"} aria-hidden="true">
      {lands && <Edges m={lands} lens={lens} class="shape on" />}
      {ghost && <g data-would><Edges m={ghost} lens={lens} class={wrong ? "copy bad" : "copy"} /></g>}
      {ruler && ruler.art}
      {now && ENDS.map(([k, word]) => { const [x, y] = pixel(lens, now[k]); return <><circle class={on === k ? "endmark on" : "endmark"} data-mark={k} cx={x} cy={y} r={DOT} onClick={() => show(on === k ? undefined : k)} />{!aim && <text class="cuttag" x={x} y={y - OVER}>{word}</text>}</>; })}
      {tip && land && <Lands at={tip} says={land.says} bad={wrong} />}
    </svg>}
    {ruler && <div class="floats free" role="group" aria-label="Member"><At p={ruler.box} tag="Length" off={ENDS.map(([k]) => pixel(lens!, now![k]))}>{length(true)}</At></div>}
    {stands && on && !aim && <Card key={on} name={`Its ${on} end`} part={band(seen)}>{sizes(on, on === "from" ? "From" : "To", true)}</Card>}
    <Pane s={s} id="plate" name={isNew ? "New member" : `Editing ${orig!.name}`} label="Member" onClose={cancel}>
      <div class="body plating">
        <p class="fine"><span data-length>{lengthSaid(seem, resolve)} long</span></p>
        {!ruler && <Row name="Length">{length()}</Row>}
        <Row name="Name"><input aria-label="Name" value={m.name} autocomplete="off" spellcheck={false} onInput={(e) => put({ ...m, name: e.currentTarget.value }, "name")} /></Row>
        <Row name="Material"><select aria-label="Material" value={m.stock} onChange={(e) => put({ ...m, stock: e.currentTarget.value })}>{profiles().map(([k, list]) => <optgroup label={KIND_WORDS[k]}>{list.map((x) => <option value={x.id}>{x.label}</option>)}</optgroup>)}</select></Row>
        <Row name="Finish"><select aria-label="Finish" value={m.finish ?? "raw"} onChange={(e) => put({ ...m, finish: e.currentTarget.value as Finish })}>{Object.entries(FINISH_WORDS).map(([k, w]) => <option value={k}>{w}</option>)}</select></Row>
        <Row name="Turned"><select aria-label="Turned" title={SAY.about} value={String(m.turn ?? 0)} onChange={(e) => put(withTurn(m, Number(e.currentTarget.value) as Turn))}>{TURN_WORDS.map(([t, w]) => <option value={String(t)}>{w}</option>)}</select></Row>
        <div class="cuts" role="group" aria-label="Its two ends">{ENDS.map(([k, word], i) => {
          const open = on === k, red = endKeys(k).some((key) => key in ed.bad), cut = endsOf(m)[i]!, words = `${seem[k].map((v: number | string) => drawnInches(v)).join(", ")}${cut === "square" ? "" : `; ${END_WORDS[cut]}`}`;
          return <div class={`cutline${open ? " on" : ""}${red ? " red" : ""}`} key={k}><button aria-expanded={open} data-end={k} data-cut={k} title={words} onClick={() => show(open ? undefined : k)}><b>{word}</b> <span>{words}</span></button>
            {lens && <button data-place={k} aria-label={`${SAY.place}: ${word}`} title={SAY.placeLine} aria-pressed={aim === k} disabled={!sized} onClick={() => c.upMember((e) => ({ ...e, aim: aim === k ? undefined : k, on: undefined, first: undefined, fresh: undefined }))}>Place</button>}
            {open && !stands && <div class="cutsizes">{sizes(k, word, true)}</div>}</div>;
        })}</div>
        {aim && <p class="fine" role="status" data-aiming>{aim === "from" ? SAY.start : SAY.end} {SAY.keys}</p>}
      </div>
      <Foot c={c} says={[...said, ...(problem ? [howToFix(problem)] : [])]} go={isNew ? SAY.make : SAY.update} held={!!problem || said.length > 0} onGo={finish} onCancel={cancel} />
    </Pane>
  </>;
}

/** The small card with the open end's sizes: beside the member, off the panels and its length. */
function Card({ name, part, children }: { name: string; part: P2[]; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.closest<HTMLElement>(".nx")!, r = root.getBoundingClientRect(), of = (q: string): Box[] => [...root.querySelectorAll<HTMLElement>(q)].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height }; });
    const [bar] = of(".bar"), [rule] = of(".rule"), m = bar!.x, top = bar!.y + bar!.h + m;
    const { x, y } = beside({ w: el.offsetWidth, h: el.offsetHeight }, part, part, { x: m, y: top, w: r.width - 2 * m, h: rule!.y - m - top }, of(".pane, .cube, .word, .treeback, .floats.free:not(.cuts-card) .spot, .over .dimline, .cuttag"));
    if (x !== at?.x || y !== at?.y) setAt({ x, y });
  }); // its own size changes with what is typed in it
  return <div class="floats free cuts-card"><div class="spot cutcard endcard" role="group" aria-label={name} ref={ref} style={at ? { left: `${at.x}px`, top: `${at.y}px` } : {}}><b>{name}</b>{children}</div></div>;
}

// ---- a frame

export function Framing({ c, s, lens, ed }: { c: Ctx; s: Screen; lens: Lens | null; ed: FrameEd }) {
  const { item: f, aim } = ed, resolve = c.resolveDrawing, { ms, why } = c.frameMade, said = refusals(ed);
  const { act, settle, untype, go, box } = useHand<RectFrame, FrameEd>(FRAME, ed, c.upFrame, resolve, s.say);
  const put = (x: RectFrame, group?: string) => act((e) => ({ ...e, item: x }), group);
  const solid = useMemo(() => offeredOf(c, targetsOf(c, null)).flatMap((t) => sizedStep(t, resolve) ?? []), [c.members, c.drawn, c.rolled, c.solids, c.hidden, c.only, c.xray, resolve]), corners = useMemo(() => (aim ? sharp(c, undefined) : []), [!aim, c.model, c.modelled.shown, c.hidden, c.only, c.xray]);
  const width = () => c.focusLater(() => find(`.nx [aria-label="${FRAME.name("fw")}"]`));

  /** The frame a click there would make, and its words; null where there is nothing to click. */
  const there = (at: P2): { f: RectFrame; says: string } | null => {
    if (!lens || !aim) return null;
    if (aim === "corner") { const land = under(c, lens, at, solid, corners, undefined); return land && { f: { ...f, at: land.p.map(kept) as P3 }, says: land.says }; }
    const page = flat(f), near = corners.map(({ p }) => p).reduce<{ p: P3; d: number } | null>((best, p) => { const d = off(pixel(lens, p), at); return d < (best?.d ?? NEAR.corner) ? { p, d } : best; }, null);
    const o = near && near.p.map((x, i) => x - f.at[i]!), [x, y] = o ? [dot(o, page.u), dot(o, page.v)] : onFlat(lens, page, at).map(snap) as P2;
    if (!Number.isFinite(x! + y!)) return null;
    const [w, h] = [Math.abs(x!), Math.abs(y!)].map(kept) as P2;
    return { f: { ...f, at: at3(page, [Math.min(0, x!), Math.min(0, y!)]), w, h }, says: `${drawnInches(w)} x ${drawnInches(h)}` };
  };
  const press = (at: P2) => {
    const next = there(at);
    if (!next) return s.say(SAY.nowhere, true);
    const bad = aim === "size" ? FRAME.wrong(next.f, resolve) : "";
    if (bad) return s.say(bad, true);
    s.say(null);
    const keys = /^fa/, sides = /^f[wh]$/, corner = aim === "corner";
    act((e) => drop({ ...e, item: next.f, aim: corner ? "size" : undefined }, (k) => (corner ? keys : sides).test(k)));
    if (!corner) width();
  };
  const tip = usePointing(c, !!aim && !!lens, press), would = tip && there(tip), tubesThere = useMemo(() => { try { return would ? rectFrame(would.f) : null; } catch { return null; } }, [would && JSON.stringify(would.f)]), wrong = !!would && (!tubesThere || (aim === "size" && !!FRAME.wrong(would.f, resolve)));

  const close = () => { s.pick({}); c.setFrameEd(null); c.setTab("part"); };
  const cancel = () => { if (!c.mayDrop(ed, "frame", true)) return; close(); c.focusLater(() => find(".nx .bar [data-tool=frame]")); };
  const finish = () => {
    if (c.saving || c.drawHeld) return;
    const next = settle(), made = frameTubes(next.item, c.drawn, resolve);
    if (refusals(next).length || !made.ms.length) { c.upFrame(() => next); return c.focusLater(() => find(`.floats.free .err, ${PANEL} .err`) ?? find(`${PANEL} [aria-label="Frame name"]`)); }
    c.commit(null, made.ms, `${next.item.name} is now ${made.ms.length} parts`);
    close(); s.say(null);
    c.focusLater(() => find(`.nx [data-step=${JSON.stringify(made.ms[0]!.name)}]`));
  };
  const back = () => {
    if (untype()) return;
    if (!aim || !differs(ed)) return cancel();
    s.say(null);
    c.upFrame((e) => ({ ...e, aim: undefined }));
  };
  useKeys({ c, s, ed, back, finish, go });
  const now = aim === "size" && would && !wrong ? would.f : f, page = flat(now), px = lens && ((q: P2) => pixel(lens, at3(page, q)));
  useInSight(c, lens, ([[0, 0], [f.w, 0], [f.w, f.h], [0, f.h]] as P2[]).map((q) => at3(flat(f), q)), !!aim);
  const W = px && ruled(px, [0, 0], [now.w, 0], [0, -1]), H = px && ruled(px, [now.w, 0], [now.w, now.h], [1, 0]), close_ = W && H && Math.abs(W.box[0] - H.box[0]) < APART.x && Math.abs(W.box[1] - H.box[1]) < APART.y;
  const pulled = aim === "size" && would && !wrong ? (e: FrameEd): FrameEd => ({ ...e, item: would.f, aim: undefined }) : undefined;
  const side = (key: string, first?: boolean) => box(key, finish, { first: !!first, would: pulled });
  return <>
    {lens && <svg class={aim ? "over aiming" : "over"} aria-hidden="true">
      {tubesThere && <g data-would>{tubesThere.map((m) => <Edges m={m} lens={lens} class={wrong ? "copy bad" : "copy"} />)}</g>}
      {W && W.art}{H && H.art}
      {tip && would && <Lands at={tip} says={would.says} bad={wrong} />}
    </svg>}
    {W && H && <div class="floats free" role="group" aria-label="Frame"><At p={W.box} tag="Width">{side("fw", true)}</At><At p={close_ ? [W.box[0] + APART.x, H.box[1]] : H.box} tag="Height">{side("fh")}</At></div>}
    <Pane s={s} id="plate" name="New frame" label="Frame" onClose={cancel}>
      <div class="body plating">
        <p class="fine">{SAY.frame}</p>
        {!lens && <Row name="Size">{side("fw", true)}<span>x</span>{side("fh")}</Row>}
        <Row name="Name"><input aria-label="Frame name" value={f.name} autocomplete="off" spellcheck={false} onInput={(e) => put({ ...f, name: e.currentTarget.value }, "name")} /></Row>
        <Row name="Tube"><select aria-label="Frame tube" value={f.stock} onChange={(e) => put({ ...f, stock: e.currentTarget.value })}>{tubes().map((t) => <option value={t.id}>{t.label}</option>)}</select></Row>
        <Row name="Drawn on"><select aria-label="Frame plane" value={f.plane} onChange={(e) => put({ ...f, plane: e.currentTarget.value as SketchPlane })}>{FRAME_PLANES.map(([k, w]) => <option value={k}>{w}</option>)}</select></Row>
        <p class="fine">Its lower left corner</p>
        <div class="place">{["X", "Y", "Z"].map((a, i) => <label>{a} {box(`fa${i}`, finish)}</label>)}</div>
        {lens && <div class="prow"><button class="tog" data-place="corner" aria-pressed={aim === "corner"} onClick={() => c.upFrame((e) => ({ ...e, aim: aim === "corner" ? undefined : "corner" }))}>Click its corner</button><button class="tog" data-place="size" aria-pressed={aim === "size"} onClick={() => c.upFrame((e) => ({ ...e, aim: aim === "size" ? undefined : "size" }))}>Pull its size</button></div>}
        {aim && <p class="fine" role="status" data-aiming>{aim === "corner" ? SAY.corner : SAY.size} {SAY.keys}</p>}
      </div>
      <Foot c={c} says={[...said, ...(why ? [why] : [])]} go={SAY.frames} held={!ms.length || said.length > 0} onGo={finish} onCancel={cancel} />
    </Pane>
  </>;
}
