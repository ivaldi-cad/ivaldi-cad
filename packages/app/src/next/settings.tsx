// Settings and named sizes (step S4, piece B2): one quiet line for each, the one you are on open, and the part in view beside
// them. What they take, show and refuse is in ../settings.ts, which the old screen reads too; this file only shows it. A
// change is made on Enter or when the box is left, so one change is one Undo. What was not taken stays in its box.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Design } from "@gerarden-cad/core/design";
import type { Drawn } from "@gerarden-cad/core/drawn";
import { sizeRows } from "@gerarden-cad/core/sizes";
import { SAVING } from "../editing.ts";
import { boxId, boxWords, comesTo, emptyBox, exactly, fallback, foldHelp, inUse, keepUnread, noChoice, refusedBox, renamedMeanwhile, renameUnread, SAY, settingNow, settingWords, shownSetting, shownSize, sizeRefusal, templateSizes, typedSetting, typedValue, unread, unreadOf, wasWords, withNewSize, withoutSize, withSetting, withSize, type AllUnread, type ParamInfo } from "../settings.ts";
import type { Ctx } from "../state.tsx";
import type { Screen } from "./screen.ts";
import { pressTool, tool } from "./tools.tsx";

const NAMED = 3; // CAD: how many boxes are named at the foot before the rest are only counted
const LONG = 21; // CAD: letters of a name that takes two lines: it keeps room for "was", so nothing below it moves
const find = (what: string) => document.querySelector<HTMLElement>(`.settings ${what}`);
const boxOf = (id: string) => find(`[data-box=${JSON.stringify(id)}]`);
/** The line a box is on: a named size has its name, its value and its note on one. */
const lineOf = (id: string) => id.replace(/^(name|note):/, "size:");

// What this window was showing, for when it is opened again: the list, the line, and the box that was changed last.
const was: { named: boolean; open: string; last?: string | undefined; blamed?: { text: string; id: string | undefined } | undefined; newest?: string | undefined; of?: unknown } = { named: false, open: "" };

/** Lines open, close and say more only while no mouse button is down: a line that moved between the press and the release would lose the click. */
function useAtRest<T>(now: T): { shown: T; press: () => void } {
  const held = useRef(false), shown = useRef(now), [, again] = useState(0);
  useEffect(() => {
    const up = (e: Event) => { if (held.current && !(e.type === "pointermove" && (e as PointerEvent).buttons)) setTimeout(() => { held.current = false; again((n) => n + 1); }); };
    const on = ["pointerup", "pointercancel", "pointermove", "keydown"];
    for (const e of on) addEventListener(e, up, true);
    return () => { for (const e of on) removeEventListener(e, up, true); };
  }, []);
  if (!held.current) shown.current = now;
  return { shown: shown.current, press: () => { held.current = true; } };
}

interface Hand { text: (id: string, text: string) => void; take: (id: string, text: string) => void; drop: (id: string) => void; undo: (way: "undo" | "redo") => void }
/** The keys every box here has: Enter takes what is typed, Escape drops it, and with nothing typed Ctrl+Z is the design's own. */
function keys(e: KeyboardEvent, id: string, typed: boolean, hand: Hand) {
  const el = e.currentTarget as HTMLInputElement, ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.isComposing) return;
  if (e.key === "Enter" && !e.shiftKey && !ctrl) { if (el.tagName === "SELECT" && !typed) return; hand.take(id, el.value); }
  else if (e.key === "Escape" && typed) hand.drop(id);
  else if (ctrl && !e.altKey && !typed && (k === "z" || k === "y")) hand.undo(k === "y" || e.shiftKey ? "redo" : "undo");
  else return;
  e.preventDefault(); e.stopPropagation();
}
/** The window itself went to the back: the box still has the keyboard, and what is half typed is not taken for it. */
const stays = (e: FocusEvent) => document.activeElement === e.currentTarget;

/** One box to type in. A list is typed over several lines once it is open. */
function Box({ id, label, value, typed, bad, hand, held, hint, area }: { id: string; label: string; value: string; typed: string | undefined; bad: boolean; hand: Hand; held: boolean; hint?: string; area?: boolean }) {
  const Tag = area ? "textarea" : "input";
  return <Tag id={`set-${id}`} data-box={id} aria-label={label} aria-invalid={bad || undefined} autocomplete="off" spellcheck={false} rows={area ? 1 : undefined} disabled={held} placeholder={hint} value={typed ?? value}
    onInput={(e: Event) => hand.text(id, (e.currentTarget as HTMLInputElement).value)} onKeyDown={(e: KeyboardEvent) => keys(e, id, typed !== undefined, hand)}
    onBlur={(e: FocusEvent) => { if (typed !== undefined && !stays(e)) hand.take(id, (e.currentTarget as HTMLInputElement).value); }} />;
}

/** One choice of a list. Picked with the mouse it is made at once; stepped through with the keys, on Enter or on leaving, so ten steps are one change. */
function Choice({ p, id, now, typed, bad, hand, held }: { p: ParamInfo; id: string; now: Parameters<typeof inUse>[1]; typed: string | undefined; bad: boolean; hand: Hand; held: boolean }) {
  const stepping = useRef(false), none = noChoice(p, now);
  return <select id={`set-${id}`} data-box={id} aria-label={p.label} aria-invalid={bad || undefined} disabled={held} value={typed ?? String(settingNow(p, now) ?? "")}
    onKeyDown={(e) => { stepping.current = !e.altKey && !["Enter", " ", "F4"].includes(e.key); keys(e, id, typed !== undefined, hand); }} onKeyUp={() => { stepping.current = false; }} onPointerDown={() => { stepping.current = false; }}
    onChange={(e) => (stepping.current ? hand.text : hand.take)(id, e.currentTarget.value)} onBlur={(e) => { if (typed !== undefined && !stays(e)) hand.take(id, e.currentTarget.value); }}>
    {none !== undefined && <option value="">{none}</option>}{p.allowed!.map((a) => <option value={a}>{a}</option>)}</select>;
}

function About({ text }: { text: string }) {
  const { short, rest } = foldHelp(text), [more, setMore] = useState(false);
  return <p class="fine">{short}{rest && <> <button type="button" class="fold" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less" : "More"}</button>{more && <span class="rest">{rest}</span>}</>}</p>;
}

export function Settings({ c, s }: { c: Ctx; s: Screen }) {
  const { base, info } = c, design = c.shownDesign as Design | undefined, params = info?.params ?? [], root = useRef<HTMLDivElement>(null);
  const [, again] = useState(0), show = () => again((n) => n + 1);
  if (was.of !== base) Object.assign(was, { of: base, last: undefined, blamed: undefined, newest: undefined });
  const table = useMemo(() => (design?.params ? sizeRows(design) : { rows: [], error: undefined }), [design]);
  const now = { params: base?.params ?? {}, draft: c.draft };
  const all = base ? unreadOf(base) : {};

  // What the piece refused, by the box it belongs to. While it is being built again the last answer is not about what stands there now.
  const raw = table.error ?? (c.building ? "" : c.refused || c.buildError), trouble = raw && settingWords(raw, params);
  if (raw && was.blamed?.text !== raw) { was.blamed = { text: raw, id: refusedBox(raw, was.last, params, design, c.draft) }; was.newest = was.blamed.id; }
  if (!raw && !c.building) was.blamed = undefined;
  // A box that is being typed in says nothing yet; text that came back with the page has nobody at it.
  const words = new Map(unread(c).filter(({ id }) => all[id]!.why || document.activeElement !== boxOf(id)).map(({ id }) => [id, all[id]!.why ?? "Not taken yet. Press Enter to take it, or Escape to drop it."]));
  const blamed = trouble ? was.blamed?.id : undefined;
  if (blamed && !words.has(blamed)) words.set(blamed, trouble);
  const bare = !!info && !params.length, named = was.named || bare; // a design drawn from scratch has named sizes only
  const { shown: { open, newest, said, draft }, press } = useAtRest({ open: was.open, newest: was.newest, said: words, draft: c.draft }), rest = { params: now.params, draft };

  const keep = (next: AllUnread) => { if (base) keepUnread(base, next); show(); };
  const drop = (id: string) => { const next = { ...unreadOf(base) }; delete next[id]; keep(next); };
  const refuse = (id: string, text: string, why: string) => { was.newest = id; keep({ ...unreadOf(base), [id]: { text, why } }); if (!root.current) s.say(why, true); };
  /** A change of the named sizes reaches the settings and the drawn parts that use them, as one change. */
  const put = (next: Design) => {
    if (next === design || !base) return;
    c.setDraft(Object.fromEntries(Object.entries(next.params).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base.params?.[k]))));
    c.setSizesDraft(next.sizes ?? []);
    if (next.drawn !== design!.drawn) c.setDrawnDraft((next.drawn ?? []) as Drawn[]);
  };
  const take = (id: string, text: string) => {
    const name = id.slice(id.indexOf(":") + 1), kind = id.slice(0, id.indexOf(":"));
    try {
      if (kind === "param") {
        const p = params.find((x) => x.name === name)!, next = text === shownSetting(p, settingNow(p, now)) ? undefined : withSetting(p, typedSetting(p, text), now);
        if (next) c.setDraft(next);
      } else {
        const r = table.rows.find((x) => x.name === name)!;
        if (kind === "name") {
          const to = text.trim();
          put(renamedMeanwhile(design!, name, to));
          was.open = boxId("size", to);
          drop(id);
          return keep(renameUnread(unreadOf(base), name, to));
        }
        if (kind === "note") { if (text !== (r.note ?? "")) put(withSize(design!, name, { note: text })); }
        else if (text.trim() && text !== shownSize(r.value)) put(withSize(design!, name, { value: typedValue(text, r.value) }));
      }
    } catch (e) { return refuse(id, text, kind === "param" || kind === "size" ? settingWords((e as Error).message, params) : sizeRefusal(e)); }
    was.last = kind === "note" ? was.last : id;
    drop(id);
  };
  const undo = (way: "undo" | "redo") => pressTool(tool(way), c, s);
  const hand: Hand = { text: (id, text) => keep({ ...unreadOf(base), [id]: { text } }), take, drop, undo };

  // ---- where the keyboard stands
  const go = (id: string) => { was.named = !id.startsWith("param:"); was.open = lineOf(id); show(); c.focusLater(() => boxOf(id)); };
  const latest = useRef({ c, s, at: null as HTMLElement | null });
  Object.assign(latest.current, { c, s });
  useLayoutEffect(() => {
    return () => {
      const el = document.activeElement as HTMLElement | null;
      if (!root.current?.contains(el)) return;
      // Closed from inside, by a key: what is typed is taken, or stays and is said, and the keyboard goes to the bar.
      root.current = null;
      (document.querySelector<HTMLElement>(".nx .bar [data-tool=sizes]") ?? document.querySelector<HTMLElement>(".nx .bar .doc"))?.focus();
    };
  }, []);
  // A line that was taken away under the keyboard, by Undo or Delete, gives it to the first one left.
  useLayoutEffect(() => {
    const at = latest.current.at;
    if (!at || at.isConnected || document.activeElement !== document.body) return;
    latest.current.at = null;
    (find("[data-line] [data-box^='name:']") ?? find("[data-add]") ?? find("[data-box]"))?.focus();
  });
  // What was refused is seen with its box, whole, and the box that has the keyboard as well.
  const says = newest ? said.get(newest) : undefined;
  useLayoutEffect(() => {
    if (!says) return;
    find(".refusal")?.scrollIntoView({ block: "nearest" });
    if (root.current?.contains(document.activeElement)) document.activeElement!.scrollIntoView({ block: "nearest" });
  }, [says, open]);

  // ---- the list of templates
  const [asking, setAsking] = useState(false);
  useLayoutEffect(() => {
    if (!asking || (!info && !c.templatesErr)) return;
    setAsking(false);
    if (info && document.activeElement?.hasAttribute("data-again")) c.focusLater(() => find("[data-box]"));
  }, [info, c.templatesErr]);
  const [refusedLine, setRefusedLine] = useState<{ id: string; text: string } | null>(null);

  if (!base || !design) return <p>Open a design to see its settings.</p>;
  const failed = c.templatesErr || (asking && !info);
  const line = (id: string, more: string, children: ComponentChildren, detail: () => ComponentChildren) => {
    const on = open === id, here = [...said.keys()].filter((x) => lineOf(x) === id), say = here.find((x) => x === newest) ?? (on ? here[0] : undefined);
    return <div class={`set ${more}${on ? " on" : ""}`} data-line={id}>{children}{say && <p class="refusal" role="alert">{said.get(say)}</p>}{refusedLine?.id === id && <p class="refusal" role="alert">{refusedLine.text}</p>}{on && <div class="more">{detail()}</div>}</div>;
  };
  const setting = (p: ParamInfo) => {
    const id = boxId("param", p.name), v = settingNow(p, now), typed = all[id]?.text, bad = words.has(id), changed = p.name in c.draft, common = { id, typed, bad, hand, held: c.saving };
    const wide = p.kind === "list" || p.kind === "settings" || p.kind === "yes/no/list", small = bad ? (typed === undefined ? "not possible" : "not taken") : changed ? wasWords(p, now.params) : p.label.length > LONG ? "\u00a0" : "";
    return line(id, `${changed ? "changed " : ""}${wide ? "wide" : ""}`, <>
      <label for={`set-${id}`} title={p.name}>{p.label}{small && <small class={bad ? "bad" : ""} title={small}>{small}</small>}</label>
      {p.kind === "choice" && p.allowed ? <Choice p={p} now={now} {...common} />
        : p.kind === "yes/no" ? <input id={`set-${id}`} data-box={id} aria-label={p.label} type="checkbox" disabled={c.saving} checked={v === true} onChange={(e) => { const next = withSetting(p, e.currentTarget.checked ? true : undefined, now); was.last = id; if (next) c.setDraft(next); }} onKeyDown={(e) => keys(e, id, false, { ...hand, take: () => e.currentTarget.click() })} />
          : <Box label={p.label} value={shownSetting(p, v)} hint={emptyBox(p, now)} area={wide} {...common} />}</>,
    () => {
      const at = settingNow(p, rest), own = at === undefined && fallback(p, rest) !== undefined, lines = [p.name in draft && `It ${wasWords(p, now.params)}.`, own && `In use: ${inUse(p, rest)}.`].filter(Boolean).join(" ");
      return <><About text={p.about} />{p.kind === "inches" && <p class="fine">{SAY.inches} {SAY.formula}</p>}{lines && <p class="fine">{lines}</p>}</>;
    });
  };
  const erase = (name: string, i: number) => {
    try {
      put(withoutSize(design, name));
      setRefusedLine(null);
      keep(Object.fromEntries(Object.entries(unreadOf(base)).filter(([id]) => !["size", "name", "note"].some((k) => id === boxId(k as "size", name)))));
      const next = table.rows[i + 1] ?? table.rows[i - 1];
      was.open = next ? boxId("size", next.name) : "";
      c.focusLater(() => (next ? boxOf(boxId("name", next.name)) : null) ?? find("[data-add]"));
    } catch (e) { setRefusedLine({ id: boxId("size", name), text: settingWords(sizeRefusal(e), params) }); }
  };
  const add = () => {
    try {
      const next = withNewSize(design), { name } = next.sizes!.at(-1)!;
      put(next);
      keep(Object.fromEntries(Object.entries(unreadOf(base)).filter(([id]) => !id.endsWith(`:${name}`) || id.startsWith("param:"))));
      was.open = boxId("size", name);
      c.focusLater(() => { const el = boxOf(boxId("name", name)) as HTMLInputElement | null; el?.select(); return el; });
    } catch (e) { s.say(sizeRefusal(e), true); }
  };
  const size = (r: (typeof table.rows)[number], i: number) => {
    const id = boxId("size", r.name), box = (kind: "name" | "size" | "note", label: string, value: string) => { const at = boxId(kind, r.name); return <Box id={at} label={label} value={value} typed={all[at]?.text} bad={words.has(at)} hand={hand} held={c.saving} />; };
    return <div key={i}>{line(id, "size", <>{box("name", `Name of ${r.name}`, r.name)}{box("size", `Value of ${r.name}`, shownSize(r.value))}<span class="comes" title={exactly(r.comes)}>{typeof r.value === "string" && r.comes !== undefined && `= ${comesTo(r.comes)}`}</span></>,
      () => <>{r.comes !== undefined && <p class="fine">Comes to {comesTo(r.comes)}: exactly {exactly(r.comes)}.</p>}
        <label class="note">Note {box("note", `Note on ${r.name}`, r.note ?? "")}</label>
        <p class="fine">{r.usedBy.length ? `Used by ${r.usedBy.length}: ${settingWords(r.usedBy.join(", "), params)}.` : "Nothing uses it yet."}</p>
        <button type="button" aria-label={`Delete ${r.name}`} disabled={c.saving} onClick={() => erase(r.name, i)}>Delete</button></>)}</div>;
  };
  const its = templateSizes(design), boxes = [...words.keys()], bad = boxes.map((id) => boxWords(id, params));
  // A drawn step that a size took the ground from: the piece is built without it, so it is said here too, not only on the timeline.
  const broken = (c.model?.steps ?? []).filter((x) => x.state === "broken" && x.why).map((x) => `${x.name} is broken: ${settingWords(x.why!, params)}`)[0];
  return (
    <div class="settings" ref={root} onPointerDownCapture={press} onFocusIn={(e) => { const at = e.target as HTMLElement, id = at.closest<HTMLElement>("[data-line]")?.dataset.line; latest.current.at = at; if (id && was.open !== id) { was.open = id; setRefusedLine(null); show(); } }}>
      {failed && <p class="warn" role="alert">{asking ? "Reading the list of templates again." : "The list of templates could not be loaded, so settings are missing."} <button data-again aria-disabled={asking || undefined} onClick={() => { if (asking) return; setAsking(true); c.loadTemplates(); }}>Try again</button></p>}
      {!bare && <div class="switch" role="group" aria-label="Which sizes">{([[false, "Settings", info ? params.length : 0], [true, "Named sizes", table.rows.length]] as const).map(([to, word, n]) => <button aria-pressed={named === to} onClick={() => { was.named = to; show(); }}>{word}{n > 0 && <span class="n">{n}</span>}</button>)}</div>}
      {c.saving && <p class="fine" role="status">{SAVING}</p>}
      {!named && (info ? params.map((p) => <div key={p.name}>{setting(p)}</div>) : !failed && <p class="fine">{SAY.reading}</p>)}
      {!named && !info && failed && <dl class="facts">{Object.entries(now.params).map(([k, v]) => <><dt>{k}</dt><dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd></>)}</dl>}
      {named && <>{table.rows.map(size)}
        {!table.rows.length && <p class="fine">{SAY.sizes}</p>}
        <button type="button" data-add disabled={c.saving} onClick={add}>{SAY.add}</button>
        {its.length > 0 && <><h3>{SAY.template}</h3><dl class="facts">{its.map(([k, v]) => <><dt>{k}{params.some((p) => p.name === k && p.label !== k) && <small>{params.find((p) => p.name === k)!.label}</small>}</dt><dd>{v}</dd></>)}</dl></>}</>}
      {(boxes.length > 0 || trouble || broken) && <div class="notyet" role="status">
        <span>{boxes.length ? <>To put right: {bad.slice(0, NAMED).join(", ")}{bad.length > NAMED && ` and ${bad.length - NAMED} more`}.</> : null}{trouble && !blamed && ` ${trouble}`}{c.refused && c.model && " The view shows the last piece that could be built."}{!trouble && broken && ` ${broken}`}</span>
        {boxes.length > 0 && <button onClick={() => go(boxes[0]!)}>Go to it</button>}</div>}
    </div>
  );
}
