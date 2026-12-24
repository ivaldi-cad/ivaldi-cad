
/* ---------- 20. The frame: title, tools, tree and the timeline drawn as a scale rule ---------- */
const toolBtn = (id) => { const t = toolBy(id), T = S.tool; return `<button class="tool${T && (T.type === id || (T.type === "plane" && id === "plane")) ? " on" : ""}${t.live ? "" : " soon"}" data-act="use:${id}"${t.live ? "" : ` aria-disabled="true"`}>${id === "rules" ? `<span class="two">${icon(t.icon)}${ruleCount()}</span>` : icon(t.icon)}<span>${SHORT[id] || t.name}</span></button>`; };
ACTS.part = (id) => { if (S.tool) cancel(true); if (!M.parts.some((q) => q.id === id)) return; tidy(); S.sel = { kind: "part", part: id }; refresh(); };
ACTS.step = (id) => { if (S.tool) cancel(true); tidy(); S.sel = { kind: "step", id }; refresh(); };
const nowMark = `<button class="now" id="now7" role="slider" aria-label="New steps go here" aria-valuemin="0" aria-valuemax="NN" aria-valuenow="AA" data-tip="now"><i></i></button>`;
/** The part a step works on, so a long design can be read part by part. */
function partOfStep(s, L) {
  if (s.type === "sketch") { const e = L.find((q) => q.sketch === s.id); return e ? partOfStep(e, L) : typeof s.on === "object" ? own(s.on.part) : s.id; }
  if (s.type === "extrude" && s.op === "new") return s.id; const on = s.on || (L.find((q) => q.id === s.sketch) || {}).on; return on && typeof on === "object" ? own(on.part) : s.id;
}
/** Steps that follow each other on the same part, under that part's name. */
function stepGroups(L) { const out = []; L.forEach((s, i) => { const part = partOfStep(s, L), g = out[out.length - 1]; if (g && g.part === part) g.steps.push(s); else out.push({ id: s.id, part, at: i, name: (L.find((q) => q.id === part) || s).name, steps: [s] }); }); return out; }
S.grps = {};
/** Every step in order. Past eleven they close up by part, and the part you are in stays open. */
function timeline() {
  const d = Mv.doc, L = d.steps, last = d.marker ?? L.length, open = S.tool && S.tool.edit ? S.tool.edit.id : S.tool && !S.tool.edit && (L.find((s) => !stepOf(s.id)) || {}).id || S.sk, isOn = (s) => s.id === open || picked().some((q) => (q.kind === "step" ? q.id : q.kind === "cut" ? q.step : null) === s.id);
  if (!L.length) return `<span class="void">Each step you make lands here, by name and size.</span>`;
  const now = nowMark.replace("NN", L.length).replace("AA", last), at = L.findIndex(isOn), here = at < 0 ? last - 1 : at;
  const one = (s, i) => { const st = Mv.states[s.id], w = st.state === "broken" ? "\u2717 broken" : s.type === "sketch" && !s.shapes.length ? "drawing" : esc(describe(s)), n = looseIn(s)[0]; return `${i === last ? now : ""}<button class="step ${st.state}${isOn(s) ? " on" : ""}" data-act="step:${s.id}" data-dbl="${s.id}" data-step="${s.id}" data-i="${i}" data-tip="step:${s.id}">${icon(s.type === "sketch" ? "sketch" : s.type)}<b>${esc(s.name)}</b><span class="mono">${w}${n && st.state === "built" ? `<i>${looseWords([n])}</i>` : ""}</span></button>`; };
  if (L.length < 12) return L.map(one).join("") + (last === L.length ? now : "");
  return stepGroups(L).map((g) => {
    const end = g.at + g.steps.length, inside = here >= g.at && here < end, shut = !(last > g.at && last < end) && !g.steps.some(isOn) && !(S.grps[g.id] ?? inside), bad = g.steps.filter((s) => Mv.states[s.id].state === "broken").length;
    return `${shut && g.at === last ? now : ""}<span class="bunch${shut ? "" : " wide"}"><button class="step grp${bad ? " broken" : g.at >= last ? " later" : ""}" data-act="stepgroup:${g.id}" data-i="${g.at}" data-tip="grp:${g.id}" aria-expanded="${!shut}">${icon("part")}<b>${esc(g.name)}</b><span class="mono">${bad ? `\u2717 ${bad} broken` : plural(g.steps.length, "step")}</span></button>${shut ? "" : g.steps.map((s, k) => one(s, g.at + k)).join("")}</span>`;
  }).join("") + (last === L.length ? now : "");
}
ACTS.stepgroup = (id) => { const b = $(`#rule [data-act="stepgroup:${id}"]`), was = b && b.getAttribute("aria-expanded") === "true"; if (S.tool) cancel(true); if (was) { S.sel = null; S.hover = null; } S.grps[id] = !was; refresh(); };
function drawTimeline() {
  if (!put($("#rule .steps"), timeline())) return; const t = $("#rule .track"), el = $("#rule .step.on") || $("#rule .now"); if (!el) return;
  const a = el.getBoundingClientRect(), b = t.getBoundingClientRect(); if (a.right > b.right - 50) t.scrollLeft += a.right - b.right + 50; else if (a.left < b.left + 20) t.scrollLeft -= b.left + 20 - a.left;
}
function bindTimeline() { // the marker and the steps slide, by hand or with the arrow keys
  const box = $("#rule"), drop = document.createElement("i"); drop.className = "drop"; drop.hidden = true; box.append(drop); let held = null, skip = false;
  /** Every place something can land: before each step in sight, and after the last. */
  const stops = () => { const s = [...box.querySelectorAll(".step")], l = s.map((e) => ({ x: e.getBoundingClientRect().left, i: +e.dataset.i })); return [...l, { x: s[s.length - 1].getBoundingClientRect().right, i: S.doc.steps.length }]; }, near = (x) => stops().reduce((b, v) => Math.abs(v.x - x) < Math.abs(b.x - x) ? v : b);
  box.addEventListener("pointerdown", (e) => { skip = false; const m = e.button === 0 && e.target.closest(".now,.step[data-step]"); if (m) held = { m, x: e.clientX, id: e.pointerId, step: m.dataset.step, far: false }; if (m && !held.step) m.setPointerCapture(e.pointerId); });
  box.addEventListener("pointermove", (e) => { if (!held) return; const dx = e.clientX - held.x; if (!held.far && Math.abs(dx) < 6) return; if (!held.far && held.step) { held.m.setPointerCapture(held.id); held.m.classList.add("held"); hideTip(); } held.far = true; held.m.style.transform = `translateX(${dx}px)`; const s = near(e.clientX); drop.hidden = false; drop.style.left = s.x - box.getBoundingClientRect().left + "px"; });
  const let2 = (e, keepIt) => { if (!held) return; const h = held; held = null; drop.hidden = true; h.m.style.transform = ""; h.m.classList.remove("held"); if (!h.far || !keepIt) return; skip = !!h.step; const i = near(e.clientX).i; if (h.step) moveStep(h.step, i); else { if (S.tool) cancel(true); rollTo(i); } };
  box.addEventListener("pointerup", (e) => let2(e, true)); box.addEventListener("pointercancel", (e) => let2(e, false));
  box.addEventListener("click", (e) => { if (skip) { skip = false; e.preventDefault(); e.stopPropagation(); } }, true);
  box.addEventListener("contextmenu", (e) => { e.preventDefault(); const s = e.target.closest(".step"); if (!s) return; if (s.dataset.step) stepMenu(s.dataset.step); else act("stepgroup", s.dataset.act.split(":")[1]); });
  box.addEventListener("keydown", (e) => {
    if (!/^Arrow(Left|Right)$/.test(e.key)) return; const by = e.key === "ArrowLeft" ? -1 : 1, st = e.target.closest(".step[data-step]");
    if (e.target.closest(".now")) { e.preventDefault(); e.stopPropagation(); const n = (S.doc.marker ?? S.doc.steps.length) + by; if (n >= 0 && n <= S.doc.steps.length) rollTo(n); }
    else if (st && e.shiftKey) { e.preventDefault(); e.stopPropagation(); const i = +st.dataset.i, to = by < 0 ? i - 1 : i + 2; if (to >= 0 && to <= S.doc.steps.length) moveStep(st.dataset.step, to); }
  });
}
/** Right click on a step, or Shift+F10 with it in focus. */
function stepMenu(id) { if (S.tool) cancel(true); hideTip(); tidy(); S.sel = { kind: "step", id }; S.menu = { x: 0, y: 0, step: id }; refresh(); $("#menu button").focus({ preventScroll: true }); }
function stepMenuHTML(id) {
  const s = stepOf(id), i = S.doc.steps.indexOf(s), raw = (a, ic, n, k = "") => `<button role="menuitem" data-act="${a}">${icon(ic)}<span>${n}</span>${k ? `<kbd>${k}</kbd>` : ""}</button>`;
  if (S.menu.rename) return `<form data-go="rename2"><label class="fld">New name for ${esc(s.name)}<input id="stepname" value="${esc(s.name)}" maxlength="40" autocomplete="off"></label><button class="go">Rename</button></form>`;
  return `<div class="top">${esc(s.name)}</div>${raw("edit:" + id, "edit", "Edit")}${raw("rename1:" + id, "sizes", "Rename")}${raw("off:" + id, "off", s.off ? "Turn on" : "Turn off")}${raw("del:" + id, "del", "Delete", "Del")}<hr>${raw("roll:" + (i + 1), "undo", "Roll to here")}${looseIn(s)[1] ? `<hr><p class="fine">Not tied to ${esc(tieTo(s, S.doc))}.</p>${raw("tie:" + id, "lock", "Tie it")}${raw("untie:" + id, "none", "Leave it")}` : ""}`;
}
ACTS.rename1 = (id) => { S.menu = { x: 0, y: 0, step: id, rename: true }; refresh(); const f = $("#stepname"); f.focus(); f.select(); };
ACTS.rename2 = (v) => { const id = S.menu && S.menu.step; S.menu = null; if (!v.trim()) { say("A step needs a name. Nothing was changed.", true); return refresh(); } if (id) rename(id, v); refresh(); };
ACTS.tie = (id) => placeStep(id, true); ACTS.untie = (id) => placeStep(id, false);

/* ---------- 20b. What fits what is picked. One order for every tool, so nothing changes places ---------- */
Object.assign(ICON, { edit: "M4 20l4-1L19 8l-3-3L5 16z|.M14 7l3 3", hide: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z|.M5 19L19 5", off: "M7 7a7 7 0 1010 0|.M12 3v9", del: "M6 8h12l-1 12H7z|.M4 8h16M9 8V5h6v3", whole: "M12 3l8 4v10l-8 4-8-4V7z|.M4 7l8 4 8-4M12 11v10", pickface: "M4 17V9l8-4 8 4v8l-8 4z|.M4 9l8 4 8-4-8-4z", pickedge: "M4 17V9l8-4 8 4v8l-8 4zM4 9l8 4 8-4|.M12 13v8", pickpart: "M4 17V9l8-4 8 4v8l-8 4z|.M4 9l8 4 8-4M12 13v8", pickhole: "M3 12l9-5 9 5-9 5z|.M12 9.5c2.2 0 3.6 1 3.6 2.5s-1.4 2.5-3.6 2.5-3.6-1-3.6-2.5 1.4-2.5 3.6-2.5z", none: "M6 3l12 9-5 1.5L10.5 19z", ground: "M2 14l10-5 10 5-10 5z|.M7 11.5l10 5M17 11.5l-10 5" });
const pickedStep = () => { const s = S.sel; return s && (s.kind === "step" ? s.id : s.kind === "cut" ? s.step : s.kind === "part" ? s.part : null); };
const DOING = { edit: () => { const id = pickedStep(); if (id) editStep(id); }, whole: () => { if (S.sel && S.sel.part) { S.sel = { kind: "part", part: S.sel.part }; refresh(); } }, hide: hidePicked, off: () => { const id = pickedStep(); if (id) toggleStep(id); }, del: () => { const ids = picked().map((s) => s.id || s.step || (s.kind === "part" && s.part)).filter(Boolean); if (ids.length) { S.sel = null; removeSteps(ids); } } };
/** V: out of sight, and V again brings it back, so the pick stays. */
function hidePicked() {
  const parts = [], sks = []; for (const s of picked()) { const t = s.id && stepOf(s.id) || (s.kind === "cut" && stepOf(s.step)); if (t && t.type === "sketch") sks.push(t.id); else if (t && (t.type === "hole" || t.op === "cut")) { say(`${t.name} is a cut, so there is nothing to hide. Turn it off instead.`); return refresh(); } else if (s.part) parts.push(s.part); else if (t) parts.push(...M.parts.filter((p) => p.ids.includes(t.id)).map((p) => p.id)); }
  const on = parts.length ? parts.every((id) => S.hidden.has(id)) : false; for (const id of parts) on ? S.hidden.delete(id) : S.hidden.add(id); for (const id of sks) S.flip.has(id) ? S.flip.delete(id) : S.flip.add(id);
  say(parts.length ? on ? null : `Hidden: ${[...new Set(parts)].map(partName).join(", ")}. V shows it again.` : null); refresh();
}
const toolName = (id) => id === "hide" && S.sel && S.sel.part && S.hidden.has(S.sel.part) ? "Show" : SHORT[id] || toolBy(id).name;
TOOLS.push(...[["edit", "Edit", ""], ["whole", "Whole part", ""], ["hide", "Hide", "V"], ["off", "Turn off", ""], ["del", "Delete", "Del"]].map(([id, name, key]) => ({ id, name, key, group: "Picked", live: true, icon: id })));
const useBefore = ACTS.use; ACTS.use = ACTS.tool = (id) => { S.menu = null; if (!DOING[id]) return useBefore(id); S.search = null; if (S.tool) cancel(true); if (!pickedStep() && !(S.sel && S.sel.part)) { say(`Pick a part, a hole or a step first, then ${toolBy(id).name}.`); return refresh(); } DOING[id](); };
const ORDER = ["plane", "line", "rect", "circle", "arc", "slot", "size", "lock", "trim", "offset", "guide", "project", "edit", "extrude", "pull", "hole", "move", "fillet", "chamfer", "shell", "combine", "pattern", "mirror", "measure", "whole", "hide", "appearance", "cutlist", "off", "del", "library", "templates"];
const FIT = { empty: ["plane", "rect", "circle", "library", "templates"], none: ["plane", "extrude", "hole", "measure", "cutlist"], ground: ["plane", "line", "rect", "circle", "project"], sketch: ["line", "rect", "circle", "arc", "slot", "size", "lock", "trim", "offset", "guide", "project"], face: ["plane", "size", "extrude", "pull", "hole", "shell", "whole"], edge: ["size", "fillet", "chamfer", "measure"], part: ["edit", "move", "combine", "pattern", "mirror", "hide", "appearance", "cutlist", "del"], hole: ["size", "edit", "pattern", "mirror", "off", "del"], cut: ["edit", "pattern", "mirror", "off", "del"], step: ["edit", "off", "del"], sketchstep: ["edit", "extrude", "hide", "off", "del"] };
const pickKind = () => { const s = S.sel; if (S.sk) return "sketch"; if (!s) return M.parts.length || S.doc.steps.length ? "none" : "empty"; if (s.kind === "plane") return "ground"; if (s.kind === "cut" || s.kind === "step") { const t = stepOf(s.step || s.id); return t.type === "hole" ? "hole" : t.type === "sketch" ? "sketchstep" : s.kind === "cut" ? "cut" : "step"; } return s.kind; };
const fits = () => { const f = FIT[pickKind()]; return ORDER.filter((id) => f.includes(id)); };

/* ---------- 20c. Sizes at the line, a tool's choices, and what it will do in plain words ---------- */
const freshId = () => { const T = S.tool; return T && (T.edit ? T.edit.id : (Mv.doc.steps.find((s) => !stepOf(s.id)) || {}).id); };
const opTabs = (T) => `<div class="tabs ops" role="group" aria-label="What Extrude makes">${[["new", "New part"], ["join", "Join"], ["cut", "Cut"]].map(([v, n]) => `<button aria-pressed="${T.op === v}" data-act="op:${v}" data-tip="op:${v}">${n}</button>`).join("")}</div>`;
function choices(T, bare) {
  if (!T) return ""; const st = Mv.states[freshId()] || {}, thru = `<button class="tog" aria-pressed="${T.fields.depth && T.fields.depth.val === "through"}" data-act="through">All the way</button>`;
  if (T.type === "extrude") return opTabs(T) + (T.op === "cut" && !T.on ? thru : "") + `<span class="hint7">or a gauge, such as 11 ga</span>`;
  if (T.type === "hole") return `${bare ? "" : `<label class="deep">Deep ${sizeBox("depth", "data-grow")}</label>`}${thru}${(st.under || []).length || T.below ? `<label class="tick"><input type="checkbox" data-change="below" ${T.below ? "checked" : ""}> Cut ${esc((st.under || []).join(" and ") || "the part under it")} too</label>` : ""}`;
  return "";
}
const okNo = `<button class="go ok" data-act="commit" aria-label="Keep it" title="Keep it (Enter)">${icon("finish")}</button><button class="no" data-act="cancel" aria-label="Stop" title="Stop (Esc)">${icon("close")}</button>`;
/** Boxes that sit on the size lines. xy: also X and Y (pages that keep those elsewhere leave it off). */
function floats(xy, opts) {
  const T = S.tool; let h = "";
  if (T && T.bar) return h; if (T && T.placed || T && T.type === "hole" && T.edit) {
    for (const k of T.order) if (!["x", "y", "ang"].includes(k) && !(T.type === "hole" && k === "depth") || (T.type === "hole" && ["x", "y"].includes(k) && xy)) h += `<div data-at="${k}">${sizeBox(k, "data-grow")}</div>`;
    if (xy && (T.type === "rect" || T.type === "circle")) h += `<div class="pair" data-at="pair"><span>${T.type === "circle" ? "Centre" : !T.edit && T.dir[0] > 0 && T.dir[1] > 0 ? "Start" : "Corner"}</span><label>X ${sizeBox("x", "data-grow")}</label><label>Y ${sizeBox("y", "data-grow")}</label></div>`;
    if (T.type === "line") h += `<div class="pair" data-at="pair"><label>Angle ${sizeBox("ang", "data-grow")}</label></div>`;
    if (opts && (T.type === "extrude" || T.type === "hole")) h += `<div class="opts" data-at="opts">${choices(T)}${okNo}</div>`;
  } else if (T && T.type === "hole" && opts) h += `<div class="opts top" data-at="opts"><label class="deep">Size ${sizeBox("d", "data-grow")}</label>${choices(T)}</div>`;
  if (S.loose) for (const z of looseSizes(Mv, S.sk).filter((q) => !/[xy]$/.test(q.key))) h += z.v === null ? "" : `<button class="ask" data-at="L${z.id}:${z.key}" data-act="size:${z.id}:${z.key}" aria-label="${esc(z.name)}, loose, ${fmt(z.v)}">${z.key.split(".").pop().replace(/^[wh]$|^d$/, "").toUpperCase()} ${fmt(z.v)}</button>`;
  return h;
}
/** One line of plain words under the view: a problem first, then what the running tool will do. */
function words() {
  const T = S.tool, f = T && T.fields && T.fields[T.active], st = T && ["hole", "extrude", "set", "rect", "circle"].includes(T.type) && Mv.states[freshId()] || {};
  if (f && f.err) return [esc(f.err), 1]; if (T && !S.msg && st.state === "broken") return [esc(`${st.why} ${st.fix}`), 1];
  if (T && T.edit) { const b = Mv.broken.find((q) => !M.broken.some((o) => o.step.id === q.step.id)); if (b) return [esc(`That would break ${b.step.name}. ${b.why}`), 1]; }
  if (S.msg && !(T && T.type === "hole" && T.placed && !S.msg.bad)) { const b = S.msg.bad && !T && M.broken[0]; if (b && S.panel === "cutlist") return ["", 0]; return [esc(S.msg.text) + (b ? `<span class="btns">${fixes(b)}</span>` : S.msg.bad ? "" : tieChoice()), S.msg.bad]; }
  if (!T && M.broken.length && S.panel !== "cutlist") return [`<b>${esc(M.broken[0].step.name)} is broken.</b> ${esc(M.broken[0].why)} ${esc(M.broken[0].fix)}<span class="btns">${fixes(M.broken[0])}</span>`, 1];
  if (T && T.type === "hole") return [T.on && st.says ? esc(st.says) : "Point at a flat face to drill.", 0];
  if (T && T.type === "extrude" && st.says) return [esc(st.says), 0];
  return [tieChoice(), 0];
}
/** A choice, said once, where the thing is being looked at. */
function tieChoice() {
  const u = !S.tool && !S.job && (S.sk ? curSketch() : S.sel && (S.sel.kind === "step" || S.sel.kind === "cut") && stepOf(pickedStep()));
  return u && looseIn(u)[1] ? ` <span class="tied">${esc(tieWords(u))}</span><span class="btns in"><button data-act="tie:${u.id}">Tie it</button><button data-act="untie:${u.id}">Leave it</button></span>` : "";
}
ACTS.loose = () => { const l = looseSizes(M, S.sk).filter((z) => !/[xy]$/.test(z.key)); if (S.tool && !S.tool.edit) return say(null); S.loose = !S.loose && l.length > 0; say(S.loose ? `Still loose: ${l.map((z) => z.name).join(", ")}. Pick one to type it, or choose Fix sizes to keep it as drawn.` : null); refresh(); };
ACTS.below = (on) => { S.tool.below = !!on; refresh(); };
ACTS.op = (v) => { const T = S.tool; if (!T) return; T.op = v; T.opSet = true; if (v !== "cut" && T.fields.depth.val === "through") return setField("depth", "1"); refresh(); };
const throughOn = ACTS.through; ACTS.through = () => { const f = S.tool && S.tool.fields.depth; if (!f) return; if (f.val === "through") { f.val = 0.5; f.text = "1/2"; f.typed = true; S.tool.active = "depth"; refresh(); } else throughOn(); };
const looseBtn = () => { const n = S.sk ? looseWords(looseIn(stepOf(S.sk, Mv.doc) || curSketch())) : "", sk = curSketch(); return !sk ? "" : n ? `<button class="loosetag" data-act="loose" aria-pressed="${!!S.loose}">${n}</button>` : sk.shapes.length || S.tool && S.tool.placed ? `<span class="loosetag done">Sizes set</span>` : ""; };

const MOCK = `<h3>What is mock-up</h3><p>Real here: sketches, extrudes, holes, the timeline, undo, weights, the cut list, checks and shop rules. All are worked out live from the model.</p><p>Not real: grey tools, templates, sheet metal, renders and shop drawings. The folders and designs in the library are made up. Nothing checks for parts that overlap.</p>`;

/* ---------- 20d. Right click ---------- */
function openMenu(x, y, byKey) {
  const T = S.tool; hideTip();
  if (!T) { if (S.sk) S.hoverShape = shapeAt(x, y); else if (!byKey) { S.sel = pick(x, y) || { kind: "plane", plane: "ground" }; S.sel.at = [x, y]; } }
  S.menu = { x, y, byKey }; refresh(); const f = $("#menu button"); if (f) f.focus({ preventScroll: true });
}
function menuHTML() {
  if (S.menu.step) return stepMenuHTML(S.menu.step);
  const T = S.tool, it = (id) => { const t = toolBy(id); return `<button role="menuitem" class="${t.live ? "" : "soon"}" data-act="use:${id}">${icon(t.icon)}<span>${id === "hide" ? toolName(id) : t.name}</span>${t.key ? `<kbd>${t.key}</kbd>` : ""}</button>`; }, raw = (a, i, n, k = "") => `<button role="menuitem" data-act="${a}">${icon(i)}<span>${n}</span>${k ? `<kbd>${k}</kbd>` : ""}</button>`;
  if (T) return `<div class="top">${TOOL_NAMES[T.type]}</div>${raw("commit", "finish", "Keep it", "Enter")}${T.type === "extrude" ? "<hr>" + ["new", "join", "cut"].map((o) => raw("op:" + o, o === "cut" ? "hole" : o === "join" ? "combine" : "whole", { new: "New part", join: "Join", cut: "Cut" }[o] + (T.op === o ? " \u2713" : ""))).join("") : T.type === "hole" ? raw("through", "hole", "Through" + (T.fields.depth.val === "through" ? " \u2713" : "")) : ""}<hr>${raw("cancel", "close", "Stop", "Esc")}`;
  const kind = pickKind(), all = fits(), live = all.filter((id) => toolBy(id).live), soon = all.filter((id) => !toolBy(id).live), what = S.sk ? "Sketch on " + ((M.states[S.sk].page || {}).label || "").replace(/^Top/, "top") : S.sel ? selWords() : "Nothing picked", i = S.hoverShape;
  return `<div class="top">${esc(what)}</div>${S.sk && i >= 0 && curSketch().shapes[i] ? raw(`editat:${S.sk}:${i}`, "edit", `Edit ${shapeWords(curSketch().shapes[i])}`) : ""}${live.map(it).join("")}${soon.length ? "<hr>" + soon.map(it).join("") : ""}<hr>${S.sk ? raw("finish", "finish", "Finish sketch") : ""}${S.undo.length ? raw("undo", "undo", "Undo", "Ctrl+Z") : ""}${kind === "none" || kind === "ground" ? raw("use:fit", "find", "Fit the view", "F6") : ""}`;
}
/** Beside the shape it belongs to, never on top of it. */
function placeMenu() {
  const el = $("#menu"); if (!S.menu || el.hidden) return; if (S.menu.step) { const b = $(`#rule [data-step="${S.menu.step}"]`), r = (b || $("#rule")).getBoundingClientRect(); el.style.left = Math.max(8, Math.min(W - el.offsetWidth - 8, r.left)) + "px"; el.style.top = r.top - el.offsetHeight - 8 + "px"; return; } const w = el.offsetWidth, h = el.offsetHeight, m = S.menu, T = S.tool, sel = S.sel, i = P.inset(); let pts = [];
  if (S.sk) { const pg = sketchPage(); (stepOf(S.sk, Mv.doc) || curSketch()).shapes.forEach((q) => pts.push(...shapePts(q).map((p) => at3(pg.F, ...p)))); } else { const id = sel && (sel.part || (sel.kind === "step" && sel.id)) || (T && freshId()), p = Mv.parts.find((q) => q.id === id || q.ids.includes(id)); if (p) pts = p.pts; }
  const b = pts.length ? bbox(pts.map((p) => toScreen(p))) : [m.x, m.y, m.x, m.y], g = 18, C = clearBox(), R = C.r, y = Math.max(i.t + 8, Math.min(C.b - h, m.y - 30)), x = Math.max(C.l, Math.min(R - w - 8, m.x + 8)), dims = T || S.sk ? 74 : 0;
  const spot = [[b[2] + g + dims, y], [b[0] - g - w - dims, y], [x, b[3] + g + dims], [x, b[1] - g - h]].filter(([X, Y]) => X >= C.l && X + w <= R - 8 && Y >= i.t + 4 && Y + h <= C.b).sort((p, q) => Math.hypot(p[0] + (p[0] < m.x ? w : 0) - m.x, p[1] - m.y) - Math.hypot(q[0] + (q[0] < m.x ? w : 0) - m.x, q[1] - m.y))[0] || [m.x > (C.l + R) / 2 ? C.l : R - w - 8, y]; // a shape that fills the view: the far edge of the window
  el.style.left = spot[0] + "px"; el.style.top = spot[1] + "px";
}

/* ---------- 20e. Windows: beside the part, or over it for the library ---------- */
PANEL.cutlist = () => ["Cut list", `${cutTable(Mv)}${verdict(Mv)}<div class="btns"><button data-act="csv" ${cutList(M).good ? "" : "disabled"}>Save as CSV</button></div>`];
P.cutlist = () => { S.sawList = true; if (S.panel !== "cutlist") act("panel", "cutlist"); };
const libHTML = () => `<div class="libtop"><h2>Designs</h2>${libFind()}<span class="count">${plural(libRows().length, "design")}</span><span class="gap"></span><button class="go" data-act="new2">New design</button><button class="x" data-act="libclose" aria-label="Close the designs">${icon("close")}</button></div><div class="libside scroll"><h3>Folders</h3><p class="fine">Folders on this computer. Synced ones work too. No sign-in.</p>${libFolders()}</div><div class="libmain"><div class="libbar">${libShow()}${libFrom()}<span class="gap"></span>${libCols()}${libViews()}</div>${libKept()}<div class="libbody scroll">${libBody()}</div></div>`;
ACTS.new2 = () => { if (S.tool) cancel(true); const had = S.doc.steps.length && S.doc.name; setAside(); S.lib.on = false; S.job = false; act("new"); if (had) { say(`A new design is open. ${had} is set aside in the library, and Undo brings it back.`); refresh(); } };
TOOLS.unshift({ id: "new2", name: "New design", key: "Ctrl+N", group: "Design", live: true, icon: "files" });
{ const live = ACTS.use; ACTS.use = ACTS.tool = (id, el) => id === "new2" ? (S.search = null, act("new2")) : live(id, el); }
ACTS.rowlight = (id) => { const r = cutList(M).rows.find((q) => q.ids.includes(id)); S.light = !r || S.light && S.light.parts[0] === r.ids[0] ? null : { parts: r.ids, spots: [] }; refresh(); };
let emptyHTML = () => `<h2>Start with a sketch</h2><p>Press <kbd>R</kbd> and drag on the grid, or click and type the sizes.</p><div class="btns"><button class="go" data-act="use:rect">${icon("rect")}Rectangle</button><button data-act="use:circle">${icon("circle")}Circle</button><button data-act="use:line">${icon("line")}Line</button></div><button class="link" data-act="use:library">Open a design</button> <button class="link" data-act="use:templates">Start from a template</button>`;
document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest("#menu"); if (!m || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); const b = [...m.querySelectorAll("button")]; b[(b.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus(); }, true);
document.addEventListener("pointerdown", (e) => { if (S.menu && !e.target.closest("#menu")) { S.menu = null; refresh(); } if (S.search && !e.target.closest("#search,[data-act=search]")) { S.search = null; refresh(); } }, true);
document.addEventListener("click", (e) => { if (S.menu && e.target.closest("#menu [data-act]")) { S.menu = null; refresh(); } });
