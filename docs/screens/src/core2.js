
/* ---------- 5. What is open right now, and undo ---------- */
const $ = (q, r = document) => r.querySelector(q);
const clone = (x) => JSON.parse(JSON.stringify(x));
const S = { doc: { name: "Untitled", steps: [], next: 1, marker: null, rules: null }, undo: [], redo: [], versions: [], sk: null, tool: null, sel: null, hover: null, hidden: new Set(), flip: new Set(), msg: null, light: null, panel: null, last: null };
const P = { inset: () => ({ l: 0, r: 0, t: 0, b: 0 }), ui() {}, frame() {}, svg: () => "" }; // each page fills this in
let M = build(S.doc), Mv = M; // the design as kept, and as shown with the change being typed

const say = (text, bad = false, more = {}) => { S.msg = text ? { text, bad, ...more } : null; };
function keep(doc, label) { S.undo.push({ doc: S.doc, sk: S.sk, label }); S.redo = []; S.doc = doc; }
function undo() {
  if (S.tool && S.tool.type === "line" && S.tool.pts.length > 1) { const t = S.tool; t.pts.pop(); t.uid = uid++; t.at = null; say("Took back the last line."); return refresh(); }
  if (S.tool) { const t = S.tool; cancel(); say(`Stopped ${TOOL_NAMES[t.type] || t.type}. Nothing was changed.`); return refresh(); }
  const u = S.undo.pop();
  if (!u) { say("Nothing left to undo."); return refresh(); }
  S.redo.push({ doc: S.doc, sk: S.sk, label: u.label });
  S.doc = u.doc; landed(S.sk); say(`Undid: ${u.label}.`); refresh();
}
function redo() {
  const u = S.redo.pop();
  if (!u) { say("Nothing to redo."); return refresh(); }
  if (S.tool) cancel();
  S.undo.push({ doc: S.doc, sk: S.sk, label: u.label });
  S.doc = u.doc; landed(S.sk); say(`Did again: ${u.label}.`); refresh();
}
function landed(sk) {
  S.sel = null; S.light = null;
  const was = S.sk; S.sk = sk && stepOf(sk) ? sk : null;
  M = build(S.doc);
  if (S.sk && S.sk !== was) faceSketch(); else if (!S.sk && was) leaveSketch();
}
/** Works everything out again and redraws. Called after every change, however small. */
function refresh() {
  M = build(S.doc);
  const e = S.sel; // a pick lasts only while the thing is there
  if (e && (e.kind === "face" ? !findFace(M, e) : e.kind === "step" ? !stepOf(e.id) : e.part && !M.parts.some((p) => p.id === e.part && (e.kind !== "cut" || p.ids.includes(e.step) || p.holes.some((h) => h.id === e.step))))) S.sel = null;
  Mv = M;
  if (S.tool) { const d = applyTool(S.doc, S.tool); if (d) Mv = build(d.doc); }
  mesh(Mv); P.ui(); syncInputs(); dirty = true;
}
/** Everything picked. The list counts only while the main pick is one of it, so whatever sets S.sel alone starts afresh. */
const picked = () => !S.sel ? [] : (S.picks || []).includes(S.sel) ? S.picks : [S.sel];
const sameRef = (a, b) => ["kind", "part", "solid", "face", "key", "step", "id", "plane"].every((k) => a[k] === b[k]);
function addPick(h) { const list = picked(), had = list.findIndex((p) => sameRef(p, h)); S.picks = had < 0 ? [...list, h] : list.filter((_, i) => i !== had); S.sel = S.picks[S.picks.length - 1] || null; }
const shapesPicked = () => S.sk && S.shapes && S.shapes.sk === S.sk ? S.shapes.list.filter((i) => i < curSketch().shapes.length) : [];
const findFace = (m, r) => { const p = m.parts.find((q) => q.id === r.part), s = p && p.solids.find((q) => q.id === r.solid), f = s && solidFaces(s).find((g) => g.id === r.face); return f ? { ...f, part: p, solid: s } : null; };
const partName = (id) => (M.parts.find((p) => p.id === id) || stepOf(id) || {}).name;

/* ---------- 6. Tools: each holds its sizes; the pointer or the keys can fill any of them ---------- */
const TOOL_NAMES = { rect: "Rectangle", circle: "Circle", line: "Line", extrude: "Extrude", hole: "Hole", plane: "New sketch", size: "Size", set: "Size", pull: "Push pull" };
const field = (label, val, typed = false) => ({ label, val, typed, text: val === "through" ? "through" : fmt(val), err: null });
let uid = 1;
const firstTyped = (T) => T.type === "rect" ? T.fields.w.typed && T.fields.h.typed : T.type === "circle" && T.fields.d.typed;
const curSketch = () => S.sk && stepOf(S.sk);
const page2 = (on) => Mv.pageOf(on) || M.pageOf(on);
const sketchPage = () => { const s = curSketch(); return s && page2(s.on); };
const onRef = (f) => ({ part: f.part.id, solid: f.solid.id, face: f.id });

/** The windows a person reads beside the part stay open while they work on it. */
const SIDE = ["cutlist", "rules", "checks", "parts", "sizes"];
const tidy = () => { say(null); S.shapes = null; S.box = null; S.light = null; S.menu = null; S.loose = false; if (!SIDE.includes(S.panel)) S.panel = null; };
function start(type, opts = {}) {
  if (S.tool) cancel(true);
  tidy();
  if (["rect", "circle", "line"].includes(type)) {
    if (!S.sk) {
      const on = opts.on || (S.sel && S.sel.kind === "face" ? S.sel : S.sel && S.sel.kind === "plane" ? S.sel.plane : !M.parts.length ? "ground" : null);
      if (!on) { return askPlane(type); }
      if (!beginSketch(on)) return refresh();
      opts.auto = true;
    }
    const flat = Math.abs(sketchPage().F.n[2]) > 0.9, T = { type, uid: uid++, placed: false, dir: [1, 1], auto: opts.auto, pts: [] };
    if (type === "rect") { T.fields = { w: field("Width", 1), h: field(flat ? "Depth" : "Height", 1), x: field("X", 0), y: field("Y", 0) }; T.order = ["w", "h", "x", "y"]; }
    if (type === "circle") { T.fields = { d: field("Diameter", 1), x: field("X", 0), y: field("Y", 0) }; T.order = ["d", "x", "y"]; }
    if (type === "line") { T.fields = { len: field("Length", 1), ang: field("Angle", 0) }; T.order = ["len", "ang"]; }
    T.active = T.order[0]; S.tool = T;
  } else if (type === "extrude") {
    let sk = opts.sketch;
    if (!sk && S.sk) sk = S.sk;
    if (!sk && S.sel && S.sel.kind === "face") { // always a new step, from this face. Its old size is on the small bar, the arrow and Q
      const f = findFace(M, S.sel); if (!f || f.curved) { say("That side is round. Pick a flat face to extrude.", true); return refresh(); }
      S.sel = null; S.tool = { type, uid: uid++, on: onRef(f), onName: `${f.name} of ${f.part.name}`, placed: true, op: "join", fields: { depth: field("Depth", 1) }, order: ["depth"], active: "depth" }; return refresh();
    }
    if (!sk && S.sel && S.sel.kind === "step" && stepOf(S.sel.id).type === "sketch") sk = S.sel.id;
    if (!sk) sk = (S.doc.steps.filter((s) => s.type === "sketch" && !S.doc.steps.some((e) => e.sketch === s.id)).pop() || {}).id;
    if (!sk || !stepOf(sk).shapes.some(closedShape)) { say("Extrude needs a closed shape or a flat face. Draw one, or pick a face first.", true); return refresh(); }
    const on = stepOf(sk).on, used = S.doc.steps.some((e) => e.sketch === sk);
    const from = S.sk; S.sk = null; S.sel = null;
    S.tool = { type, uid: uid++, from, sketch: sk, placed: true, op: opts.op || (typeof on !== "string" && used ? "cut" : "new"), fields: { depth: field("Depth", 1) }, order: ["depth"], active: "depth" };
    leaveSketch();
  } else if (type === "hole") {
    if (S.sk) finish();
    if (!M.parts.length) { say("A hole needs a part. Make one first: sketch, then extrude.", true); return refresh(); }
    const f = S.sel && S.sel.kind === "face" ? findFace(M, S.sel) : null;
    const T = { type, uid: uid++, placed: false, on: f && !f.curved ? onRef(f) : null, below: false, fields: { d: field("Hole size", S.lastHole || 0.375), x: field("X", f ? f.w / 2 : 0), y: field("Y", f ? f.h / 2 : 0), depth: field("Depth", "through") }, order: ["d", "x", "y", "depth"], active: "d" };
    S.tool = T;
  } else if (type === "plane") {
    if (S.sk) finish();
    if (S.sel && S.sel.kind === "face") { beginSketch(S.sel); return refresh(); }
    if (S.sel && S.sel.kind === "plane") { beginSketch(S.sel.plane); return refresh(); }
    return askPlane();
  } else if (type === "size") { const h = S.sel; if (h && !S.sk && ["edge", "face", "cut"].includes(h.kind)) return sizePick(h); S.tool = { type, uid: uid++, fields: {}, order: [] }; say("Pick the shape, edge or hole to size."); }
  else if (type === "pull") { S.tool = { type, uid: uid++, fields: {}, order: [] }; say("Pick a face, a hole or a closed sketch to push or pull."); }
  refresh();
}

/** The three planes stand at zero, open toward the corner view, so each can be seen and picked. */
const planeSpan = () => Math.max(4, ...M.parts.flatMap((p) => p.pts.map((q) => Math.max(...q.map(Math.abs))))) * 1.15;
const planeQuads = () => { const s = planeSpan(); return [["ground", [[0, 0, 0], [s, 0, 0], [s, -s, 0], [0, -s, 0]]], ["front", [[0, 0, 0], [s, 0, 0], [s, 0, s], [0, 0, s]]], ["side", [[0, 0, 0], [0, -s, 0], [0, -s, s], [0, 0, s]]]]; };
function askPlane(then) {
  S.tool = { type: "plane", then, uid: uid++, fields: {}, order: [] }; S.sel = null; S.hover = null; say("Pick Ground, Front or Right, or a flat face, to draw on. Arrow keys step through them.");
  const e = basis().e, pose = Object.values(PLANES).some((F) => Math.abs(dot(F.n, e)) < 0.15) ? { yaw: 0.6, pitch: 0.47 } : { yaw: cam.yaw, pitch: cam.pitch }; refresh(); go({ ...pose, ...fitTo([...(M.parts.length ? modelPts(M) : []), ...planeQuads().flatMap((q) => q[1])], undefined, undefined, pose) });
}
function beginSketch(on) {
  let onName = "the ground", ref = on;
  if (typeof on !== "string") {
    const f = findFace(M, on);
    if (!f) { say("That face is not there any more.", true); return false; }
    if (f.curved || f.name === "Leaning side") { say("That side is not flat to the room. Pick a flat face to draw on.", true); return false; }
    ref = onRef(f); onName = `${f.name} of ${f.part.name}`;
  } else onName = PLANE_NAMES[on].toLowerCase();
  const d = clone(S.doc), id = String(d.next++), n = d.steps.filter((s) => s.type === "sketch").length + 1;
  insert(d, { id, type: "sketch", name: `Sketch ${n}`, on: ref, onName, shapes: [] });
  keep(d, `New sketch on ${onName}`); S.sk = id; S.sel = null; S.tool = null; M = Mv = build(d);
  faceSketch(); return true;
}
const PLANE_NAMES = { ground: "The ground", front: "The front plane", side: "The right plane" };
function insert(d, step) { const i = d.marker ?? d.steps.length; d.steps.splice(i, 0, step); if (d.marker !== null) d.marker++; }
function finish() {
  if (S.tool) { keepLines(S.tool); S.tool = null; } const s = curSketch();
  if (!s) return;
  if (!s.shapes.length) { const u = S.undo[S.undo.length - 1]; if (u && !stepOf(s.id, u.doc)) { S.doc = u.doc; S.undo.pop(); } }
  S.sk = null; say(null); leaveSketch();
}
function cancel(quiet) {
  const T = S.tool; S.tool = null; say(null); // it never leaves a sketch, and never throws away drawn lines
  if (T && keepLines(T) && !quiet) say("The lines stay, open. Extrude needs them closed.");
  if (T && T.type === "plane" && !quiet) go(fitTo(modelPts()));
  if (T && T.from && !quiet && stepOf(T.from)) { S.sk = T.from; M = Mv = build(S.doc); faceSketch(); }
}
function setField(k, text) {
  const T = S.tool, f = T.fields[k]; if (!f) return;
  T.active = k; f.text = text; f.err = null;
  if (!text.trim()) { f.typed = false; follow(); return refresh(); }
  f.typed = true;
  if (k === "depth" && /^(t|th|thr|thro|throu|throug|through|thru)$/i.test(text.trim())) {
    if (T.type === "hole" || T.op === "cut") { if (/^through$|^thru$/i.test(text.trim())) f.val = "through"; return refresh(); }
  }
  const r = k === "ang" ? (isFinite(+text) ? { v: +text } : { err: "Type the angle in degrees, for example 90." }) : parseLen(text);
  if (r.err) f.err = r.err;
  else if (["w", "h", "d", "len"].includes(k) && r.v <= 0) f.err = `${f.label} has to be more than 0.`;
  else if (k === "depth" && Math.abs(r.v) < EPS) f.err = "Depth has to be more than 0, or less than 0 to go the other way.";
  else if (k === "depth" && T.type === "hole" && r.v < 0) f.err = "A hole goes in, so its depth is more than 0. Or type through.";
  else { f.val = r.v; if (k === "depth" && T.type === "extrude" && r.v < 0 && T.op !== "cut" && !T.opSet && typeof baseOn(T) !== "string") T.op = "cut"; }
  follow(); refresh();
}
const fv = (T, k) => T.fields[k].val, baseOn = (T) => T.on || stepOf(T.sketch).on; // what an extrude stands on
/** Sizes nobody has typed follow the pointer. */
function follow() {
  const T = S.tool; if (!T || T.edit || T.type === "extrude" || T.type === "set") return;
  const put = (k, v) => { const f = T.fields[k]; if (f && !f.typed) { f.val = v; f.text = fmt(v); } };
  const c = T.at;
  if (T.type === "rect") {
    if (!T.placed) { if (c) { put("x", c.p[0]); put("y", c.p[1]); } else middle(put, T, fv(T, "w"), fv(T, "h")); return; }
    if (c && T.moved) {
      T.dir = [0, 1].map((i) => Math.abs(c.p[i] - T.start[i]) > EPS ? Math.sign(c.p[i] - T.start[i]) : T.dir[i]);
      const s = snapStep(); put("w", Math.max(Math.abs(c.p[0] - T.start[0]), s)); put("h", Math.max(Math.abs(c.p[1] - T.start[1]), s));
    }
    put("x", T.dir[0] < 0 ? T.start[0] - fv(T, "w") : T.start[0]); put("y", T.dir[1] < 0 ? T.start[1] - fv(T, "h") : T.start[1]);
  } else if (T.type === "circle") {
    if (!T.placed) { if (c) { put("x", c.p[0]); put("y", c.p[1]); } else middle(put, T, 0, 0); return; }
    if (c && T.moved) put("d", Math.max(2 * Math.round(Math.hypot(c.p[0] - T.start[0], c.p[1] - T.start[1]) / snapStep()) * snapStep(), snapStep()));
    put("x", T.start[0]); put("y", T.start[1]);
  } else if (T.type === "line" && T.pts.length && c) {
    const a = T.pts[T.pts.length - 1], dx = c.p[0] - a[0], dy = c.p[1] - a[1];
    put("len", Math.hypot(dx, dy) || 1); const f = T.fields.ang; if (!f.typed) { f.val = Math.atan2(dy, dx) * 180 / Math.PI; f.text = String(+f.val.toFixed(1)); }
  } else if (T.type === "hole" && c && !T.placed) { put("x", c.p[0]); put("y", c.p[1]); }
}
function middle(put, T, w, h) { // no click yet: the middle of the face, or zero on the ground
  const pg = sketchPage(); put("x", pg.face ? (pg.face.w - w) / 2 : 0); put("y", pg.face ? (pg.face.h - h) / 2 : 0); T.mid = true;
}
const lineEnd = (T) => { const a = T.pts[T.pts.length - 1]; if (T.at && T.at.snap === "Close the shape" && !T.fields.len.typed) return T.pts[0]; const r = fv(T, "ang") * Math.PI / 180; return [a[0] + fv(T, "len") * Math.cos(r), a[1] + fv(T, "len") * Math.sin(r)]; };

/** The design with the tool's change in it. The preview and the kept change are the same work. */
function applyTool(doc, T) {
  const d = clone(doc), g = (k) => fv(T, k), ty = (k) => T.fields[k].typed;
  if (T.type === "set") { setSize(d, T.id, T.key, g("v")); if (T.shift) { const q = stepOf(T.id, d).shapes[+T.key.split(".")[0]]; q[T.shift.k] = T.shift.from - (g("v") - T.shift.v0); const t = stepOf(T.id, d).tie; if (t) delete t[`${T.key.split(".")[0]}.${T.shift.k}`]; } return { doc: d, id: T.id, label: `${T.fields.v.label} to ${T.fields.v.text}` }; }
  if (T.type === "rect" || T.type === "circle") {
    const sk = stepOf(T.edit ? T.edit.id : S.sk, d); if (!sk) return null;
    if (!T.edit && !T.placed && !firstTyped(T)) return null;
    const at = (ty("x") && ty("y")) || !!T.pin || (!T.placed && !T.at);
    const q = T.type === "rect" ? { kind: "rect", x: g("x"), y: g("y"), w: g("w"), h: g("h"), set: { w: ty("w"), h: ty("h"), at } } : { kind: "circle", x: g("x"), y: g("y"), d: g("d"), set: { d: ty("d"), at } };
    if (T.edit) { const old = sk.shapes[T.edit.i]; for (const k in old.set) q.set[k] = q.set[k] || old.set[k]; if (ty("x") || ty("y")) q.set.at = true; else q.set.at = old.set.at; for (const k of ["x", "y", "w", "h", "d"]) if (sk.tie && q[k] !== old[k]) delete sk.tie[`${T.edit.i}.${k}`]; sk.shapes[T.edit.i] = q; return { doc: d, id: sk.id, label: `${baseName(d, sk)} sketch to ${shapeWords(q)}` }; }
    sk.shapes.push(q); return { doc: d, id: sk.id, label: `${TOOL_NAMES[T.type]} ${shapeWords(q)}` };
  }
  if (T.type === "extrude") {
    const v = g("depth"), depth = T.op === "cut" ? (v === "through" ? v : Math.abs(v)) : v === "through" ? 1 : v;
    if (T.edit) { const s = stepOf(T.edit.id, d); if (s.tie && s.depth !== depth) delete s.tie.depth; Object.assign(s, { depth, op: T.op }); return { doc: d, id: s.id, label: `${s.name} to ${describe(s)}` }; }
    const sk = T.on ? null : stepOf(T.sketch, d), home = T.on && M.parts.find((p) => p.id === T.on.part), round = sk ? sk.shapes.length === 1 && sk.shapes[0].kind === "circle" : !!(findFace(M, T.on) || {}).round;
    const base = T.op === "cut" ? "Cut" : T.op === "join" ? "Join" : Math.abs(depth) <= 0.25 ? "Plate" : round ? "Round" : "Block";
    const same = d.steps.filter((s) => new RegExp(`^${base}( \\d+)?$`).test(s.name)).length, name = same ? `${base} ${same + 1}` : base, id = String(d.next++);
    if (sk && /^Sketch \d+$/.test(sk.name)) sk.name = `${name} sketch`;
    insert(d, { id, type: "extrude", name, ...(sk ? { sketch: sk.id } : { on: T.on, onName: T.onName }), depth, op: T.op, mat: home ? home.mat : "steel" });
    return { doc: d, id, label: `Extrude ${fmtT(typeof depth === "number" ? depth : 0) === "0" ? "through" : fmtT(depth)}` };
  }
  if (T.type === "hole") {
    if (!T.on || (!T.placed && !T.at && !T.edit && !T.ready)) return null;
    const vals = { on: T.on, x: g("x"), y: g("y"), d: g("d"), depth: g("depth"), below: T.below && g("depth") === "through" };
    if (T.edit) { const s = stepOf(T.edit.id, d); for (const k in s.tie || {}) if (s[k] !== vals[k]) delete s.tie[k]; Object.assign(s, vals); if (ty("x")) s.set.x = true; if (ty("y")) s.set.y = true; return { doc: d, id: s.id, label: `${s.name} to ${describe(s)}` }; }
    const id = String(d.next++), n = Math.max(0, ...d.steps.filter((s) => s.type === "hole").map((s) => +(s.name.match(/\d+$/) || [0])[0])) + 1;
    insert(d, { id, type: "hole", name: `Hole ${n}`, ...vals, set: { x: ty("x") || !!T.pin, y: ty("y") || !!T.pin } });
    return { doc: d, id, label: `Hole ${fmt(vals.d)}` };
  }
  return null;
}

/** Enter. */
function commit() {
  const T = S.tool;
  if (!T) return;
  const bad = T.order.map((k) => T.fields[k]).find((f) => f.err || (f.typed && !f.text.trim()));
  if (bad) { say(bad.err || `Type ${bad.label.toLowerCase()}.`, true); return refresh(); }
  if (T.type === "plane") { pickPlane(S.hover || S.sel); return refresh(); }
  if (T.type === "pull") { const h = S.hover; S.tool = null; say(null); S.sel = h; return pushPull(); }
  if (T.type === "size") { sizePick(S.hover); return refresh(); }
  if (T.type === "line") return lineClick();
  if ((T.type === "rect" || T.type === "circle") && !T.edit && !T.placed && !firstTyped(T)) return place();
  if (T.type === "hole" && !T.placed && !T.edit) { if (!T.on) { say("Pick the face to drill first.", true); return refresh(); } T.ready = true; }
  const r = applyTool(S.doc, T); if (!r) return refresh();
  const m = build(r.doc), st = m.states[r.id];
  if (st.state === "broken") { T.ready = false; say(`${st.why} ${st.fix}`, true); return refresh(); }
  const before = new Set(M.broken.map((b) => b.step.id)), fresh = m.broken.filter((b) => !before.has(b.step.id));
  if (T.type === "hole") S.lastHole = fv(T, "d");
  keep(r.doc, r.label); S.tool = null; S.last = r.id; if (T.type !== "set") S.sel = null; S.hover = null;
  if (T.back) S.sk = null;
  say(fresh.length ? `${fresh[0].why} ${fresh[0].fix}` : T.type === "hole" ? st.says : null, !!fresh.length);
  M = m; if (T.edit && T.back) leaveSketch(); else if (!S.sk) reframe();
  refresh();
}
function place() {
  const T = S.tool; T.placed = true; T.moved = false; T.at = T.at || null;
  T.start = [fv(T, "x"), fv(T, "y")]; T.pin = !!(T.at && T.at.pin) || (!T.at) || (T.fields.x.typed && T.fields.y.typed); T.active = T.order[0];
  say(null); refresh();
}
function lineClick() {
  const T = S.tool;
  if (!T.pts.length) { T.pts.push(T.at ? T.at.p.slice() : [0, 0]); T.placed = true; T.looseN = T.at && !T.at.pin ? 2 : 0; }
  else {
    const e = lineEnd(T), a = T.pts[0];
    if (T.pts.length > 2 && Math.hypot(e[0] - a[0], e[1] - a[1]) < 1e-4) return closeLine(true);
    if (T.pts.length > 1 && T.pts.slice(0, -2).some((p, i) => segCross(p, T.pts[i + 1], T.pts[T.pts.length - 1], e))) { say("That line crosses one already drawn. Pick another spot.", true); return refresh(); }
    T.looseN += (T.fields.len.typed ? 0 : 1) + (T.fields.ang.typed ? 0 : 1); T.pts.push(e);
  }
  T.fields = { len: field("Length", 1), ang: field("Angle", 0) }; T.active = "len"; T.uid = uid++; follow(); refresh();
}
function closeLine(closed) {
  const T = S.tool, d = clone(S.doc);
  if (closed && Math.abs(area(T.pts)) < 1e-6) { say("Those lines lie on top of each other, so there is no shape inside.", true); return refresh(); }
  linesInto(d, T, closed); S.tool = null; say(null); refresh();
}
function linesInto(d, T, closed) { stepOf(S.sk, d).shapes.push({ kind: "line", pts: T.pts, closed, loose: T.looseN, set: { at: !T.looseN } }); keep(d, closed ? "Closed line shape" : "Lines"); }
/** Lines already drawn stay in the sketch, however the tool is put down. */
function keepLines(T) { if (T.type !== "line" || T.pts.length < 2 || !curSketch()) return false; linesInto(clone(S.doc), T, false); T.pts = []; M = build(S.doc); return true; }

/** Opens any step the way it was made, with everything after it still showing. */
function editStep(id, i = 0) {
  if (S.tool) cancel(true);
  tidy();
  const s = stepOf(id); if (!s) return;
  S.sel = null;
  if (s.type === "sketch") {
    const back = !S.sk; S.sk = id; const q = s.shapes[i];
    if (!q || q.kind === "line") { S.tool = null; if (q) say("To change drawn lines here, undo and draw them again."); faceSketch(); return refresh(); }
    const flat = onFlat(s.on, M), order = q.kind === "rect" ? ["w", "h", "x", "y"] : ["d", "x", "y"], names = { w: "Width", h: flat ? "Depth" : "Height", d: "Diameter", x: "X", y: "Y" };
    S.tool = { type: q.kind, uid: uid++, placed: true, edit: { id, i }, back, dir: [1, 1], start: [q.x, q.y], order, active: order[0], fields: Object.fromEntries(order.map((k) => [k, field(names[k], q[k])])) };
    if (back) faceSketch();
  } else if (s.type === "extrude") {
    if (S.sk) S.sk = null;
    S.tool = { type: "extrude", uid: uid++, placed: true, edit: { id }, sketch: s.sketch, on: s.on, op: s.op, opSet: true, order: ["depth"], active: "depth", fields: { depth: field("Depth", s.depth) } };
    S.tool.fields.depth.text = s.depth === "through" ? "through" : fmtT(s.depth);
  } else {
    if (S.sk) S.sk = null;
    S.tool = { type: "hole", uid: uid++, placed: true, edit: { id }, on: s.on, below: s.below, order: ["d", "x", "y", "depth"], active: "d", fields: { d: field("Hole size", s.d), x: field("X", s.x), y: field("Y", s.y), depth: field("Depth", s.depth) } };
  }
  refresh();
}
/** One size on its own, by its name. */
function editSize(id, key, text) {
  if (S.tool) cancel(true); S.menu = null; S.loose = false;
  const z = sizesOf(S.doc, M).find((q) => q.id === id && q.key === key); if (!z) return;
  S.tool = { type: "set", uid: uid++, id, key, placed: true, edit: { id }, order: ["v"], active: "v", fields: { v: field(z.name, z.v) } };
  if (key.endsWith("depth") && gaugeOf(z.v)) S.tool.fields.v.text = fmtT(z.v);
  const T = S.tool, base = z.key.split(".").pop();
  T.check = (v) => ["x", "y"].includes(base) || v > 0 || (base === "depth" && v !== 0 && stepOf(id).type === "extrude") ? null : `${z.name} has to be more than 0.`;
  if (text !== undefined) setField("v", text); else refresh();
}
const setFieldRaw = setField;
setField = function (k, text) { // a named size checks itself
  setFieldRaw(k, text); const T = S.tool;
  if (T && T.check && !T.fields[k].err) { const e = T.check(T.fields[k].val); if (e) { T.fields[k].err = e; T.fields[k].val = sizesOf(S.doc, M).find((q) => q.id === T.id && q.key === T.key).v; refresh(); } }
};

const change = (label, fn) => { const d = clone(S.doc); fn(d); keep(d, label); S.tool = null; M = build(d); say(null); if (S.sk && !stepOf(S.sk)) { S.sk = null; leaveSketch(); } refresh(); };
/** A change to the steps themselves. Any later step it breaks says why, by name. */
function changeSteps(label, fn) { const was = new Set(M.broken.map((b) => b.step.id)); change(label, fn); const b = M.broken.filter((q) => !was.has(q.step.id)); if (b.length) say(`${b.length > 1 ? `${b.length} later steps cannot build now. ` : ""}${b.slice(0, 2).map((q) => q.why).join(" ")} ${b[0].fix}`, true); refresh(); }
const removeSteps = (ids) => { ids = [...new Set(ids.map(own))].filter((id) => stepOf(id)); if (ids.length) changeSteps(ids.length > 1 ? `Delete ${ids.length} steps` : `Delete ${stepOf(ids[0]).name}`, (d) => ids.forEach((id) => { const i = d.steps.findIndex((s) => s.id === id); d.steps.splice(i, 1); if (d.marker !== null && i < d.marker) d.marker--; })); };
const removeStep = (id) => removeSteps([id]);
const toggleStep = (id) => changeSteps(`Turn ${stepOf(id).off ? "on" : "off"} ${stepOf(id).name}`, (d) => { const s = stepOf(id, d); s.off = !s.off; });
/** Which steps a step stands on, and how to say so. */
const standsOn = (s) => s.sketch ? [[s.sketch, "is pulled from"]] : typeof s.on === "object" ? [[own(s.on.part), s.type === "sketch" ? "is drawn on" : s.type === "hole" ? "is drilled in" : "is pulled from"]] : [];
/** Puts a step before the one now at place `to`. Refused, in words, when it would come before what it stands on or after what stands on it. */
function moveStep(id, to) {
  if (S.tool) cancel(true); const L = S.doc.steps, from = L.findIndex((s) => s.id === id), s = L[from]; if (to > from) to--; if (from < 0 || to === from) return refresh();
  const at = (q) => { const i = L.findIndex((x) => x.id === q); return i === from ? to : i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i; }, no = (why) => { say(`${why} Nothing was moved.`, true); refresh(); };
  for (const q of L) for (const [need, how] of standsOn(q)) if (stepOf(need) && at(need) > at(q.id)) return no(q === s ? `${s.name} ${how} ${stepOf(need).name}, so it has to come after ${stepOf(need).name}.` : `${q.name} ${how} ${s.name}, so ${s.name} has to come before ${q.name}.`);
  const d = clone(S.doc), last = d.marker; d.steps.splice(to, 0, d.steps.splice(from, 1)[0]); if (last !== null) d.marker = from < last && to >= last ? last - 1 : from >= last && to < last ? last + 1 : last;
  const m = build(d), was = new Set(M.broken.map((b) => b.step.id)), mine = m.broken.find((b) => b.step.id === id && !was.has(id)); if (mine) return no(`${mine.why}`);
  changeSteps(`Move ${s.name}`, (e) => { e.steps = d.steps; e.marker = d.marker; });
}
const rollTo = (n) => change(n >= S.doc.steps.length ? "Roll forward to the end" : `Roll back to step ${n}`, (d) => { d.marker = n >= d.steps.length ? null : Math.max(0, n); });
/** Fixes a place where it is, measured from what it sits on, so the two move together. Or leaves it, and stops asking. */
const placeStep = (id, tie) => { const s = stepOf(id), on = tieTo(s, S.doc), q = s.type === "hole" ? s : s.shapes[0]; change(tie ? `Tie ${s.name}` : `Leave ${s.name} untied`, (d) => { const t = stepOf(id, d); for (const o of t.type === "hole" ? [t] : t.shapes) if (!tie) o.set.left = true; else if (t.type === "hole") o.set.x = o.set.y = true; else o.set.at = true; }); say(tie ? `${s.name} is tied to ${on} at X ${fmt(q.x)}, Y ${fmt(q.y)}, and moves with it.` : `${s.name} is left as it is.`); refresh(); };
const lockSketch = (id) => change("Keep sizes as drawn", (d) => { const s = stepOf(id, d); if (s.type === "hole") s.set = { x: true, y: true }; else s.shapes.forEach((q) => { for (const k in q.set) q.set[k] = true; q.set.at = true; q.loose = 0; }); });
const rename = (id, name) => name.trim() && change(`Rename to ${name.trim()}`, (d) => { stepOf(id, d).name = (id.includes(".") || M.parts.some((p) => p.id === id + ".1") ? name.replace(/ \d+$/, "") : name).trim().slice(0, 40) || stepOf(id, d).name; });

/* ---------- 7. The eye ---------- */
// far: how many times further back the eye stands, with a longer lens to match. 1 is a normal view, FLAT has no perspective left.
const FLAT = 60; let farGoal = 1, sideGoal = 0, leftGoal = 0, autoFit = 0; // autoFit: the view was set for the person, so it may follow the window
const cam = { t: [0, 0, 0], yaw: 0.6, pitch: 0.47, dist: 26, far: 1, side: 0, left: 0 }; let camTo = null, camBack = null, dirty = true;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, FOV = 0.5;
let W = 1400, H = 900, stage, canvas, svg, gl;
function basis() { const c = Math.cos(cam.pitch), e = [Math.sin(cam.yaw) * c, -Math.cos(cam.yaw) * c, Math.sin(cam.pitch)], r = [Math.cos(cam.yaw), Math.sin(cam.yaw), 0]; return { e, r, u: cross(e, r), eye: add(cam.t, e, cam.dist * cam.far) }; }
const inset = (goal) => { const i = P.inset(); return { ...i, l: i.l + (goal ? leftGoal : cam.left), r: i.r + (goal ? sideGoal : cam.side) }; }, zoomK = () => H / 2 / Math.tan(FOV / 2);
function lens(goal) { const i = inset(goal); return { k: zoomK() * cam.far, cx: i.l + (W - i.l - i.r) / 2, cy: i.t + (H - i.t - i.b) / 2, w: W - i.l - i.r, h: H - i.t - i.b }; }
function toScreen(p) { const B = basis(), L = lens(), d = sub(p, B.eye), w = Math.max(0.01, -dot(d, B.e)); return [L.cx + L.k * dot(d, B.r) / w, L.cy - L.k * dot(d, B.u) / w, w]; }
function ray(x, y) { const B = basis(), L = lens(); return { o: B.eye, d: norm(add(add(mul(B.r, (x - L.cx) / L.k), B.u, (L.cy - y) / L.k), B.e, -1)) }; }
const pxPer = (p) => lens().k / toScreen(p)[2];
function onPage(F, x, y) { const r = ray(x, y), k = dot(r.d, F.n); if (Math.abs(k) < 1e-4) return null; const t = dot(sub(F.o, r.o), F.n) / k; return t > 0 ? to2(F, add(r.o, r.d, t)).slice(0, 2) : null; }
function go(to, ms = 420) { if (calm) { Object.assign(cam, to); camTo = null; dirty = true; return; } let y = to.yaw ?? cam.yaw; while (y - cam.yaw > Math.PI) y -= 2 * Math.PI; while (y - cam.yaw < -Math.PI) y += 2 * Math.PI; camTo = { from: { ...cam, t: cam.t.slice() }, to: { ...cam, ...to, yaw: y }, at: performance.now(), ms }; dirty = true; }
/** The nearest the eye can stand, looking a given way, with every point still inside the clear middle. */
function fitTo(pts, fill = 0.72, floor = 3, pose = cam) {
  const c = Math.cos(pose.pitch), e = [Math.sin(pose.yaw) * c, -Math.cos(pose.yaw) * c, Math.sin(pose.pitch)], r = [Math.cos(pose.yaw), Math.sin(pose.yaw), 0], u = cross(e, r), L = lens(true), z = zoomK(); let t = bbox3(pts).c, dist = 1; autoFit = fill;
  const q = [...pts, ...[1, -1].flatMap((k) => [add(t, r, floor * 0.8 * k), add(t, u, floor * 0.55 * k)])];
  for (let n = 0; n < 4; n++) {
    const d = q.map((p) => { const v = sub(p, t); return [dot(v, r), dot(v, u), dot(v, e)]; }); dist = Math.max(...d.map((p) => Math.max(Math.abs(p[0]) / L.w, Math.abs(p[1]) / L.h) * 2 * z / fill + p[2] / farGoal));
    const s = d.map((p) => { const w = dist * farGoal - p[2]; return [p[0] / w, p[1] / w]; }), b = bbox(s); t = add(add(t, r, (b[0] + b[2]) / 2 * dist * farGoal), u, (b[1] + b[3]) / 2 * dist * farGoal);
  }
  return { t, dist };
}
const modelPts = (m = Mv) => { const p = m.parts.filter((q) => !S.hidden.has(q.id)).flatMap((q) => q.pts); return p.length ? p : [[-4, -4, 0], [4, 4, 0]]; };
const faceYaw = (n) => Math.abs(n[2]) > 0.9 ? (n[2] < 0 ? Math.PI : 0) : Math.atan2(n[0], -n[1]);
function faceSketch() {
  const s = curSketch(), pg = s && M.pageOf(s.on); if (!pg) return;
  camBack = camBack || { yaw: cam.yaw, pitch: cam.pitch };
  const n = pg.F.n, flat = Math.abs(n[2]) > 0.9, pts = [...(M.parts.length ? modelPts(M) : []), ...s.shapes.flatMap(shapePts).map((p) => at3(pg.F, ...p))];
  farGoal = FLAT; const pose = { yaw: faceYaw(n), pitch: flat ? Math.sign(n[2]) * Math.PI / 2 : 0 }; go({ ...pose, ...fitTo(pts.length ? pts : modelPts(), 0.66, 4.6, pose) });
}
function leaveSketch() { const b = camBack || { yaw: 0.6, pitch: 0.47 }; camBack = null; farGoal = 1; go({ ...b, ...fitTo(modelPts(S.tool ? build((applyTool(S.doc, S.tool) || S).doc) : M), undefined, undefined, b) }); }
function reframe(moved) { // when the design has grown out of sight, or the clear middle has moved and the view was ours to set
  if (moved && autoFit && !S.sk) return go(fitTo(modelPts(), autoFit)); if (moved && S.sk) return faceSketch();
  const i = inset(true), out = modelPts(M).some((p) => { const [x, y] = toScreen(p); return x < i.l + 30 || x > W - i.r - 30 || y < i.t + 30 || y > H - i.b - 30; });
  if (out) go(fitTo(modelPts(M)));
}
const VIEWS = { home: [0.6, 0.47], top: [0, Math.PI / 2], bottom: [Math.PI, -Math.PI / 2], front: [0, 0], back: [Math.PI, 0], left: [-Math.PI / 2, 0], right: [Math.PI / 2, 0] };
const look = (name) => { if (S.sk && name !== "home") farGoal = FLAT; else farGoal = 1; const pose = { yaw: VIEWS[name][0], pitch: VIEWS[name][1] }; go({ ...pose, ...fitTo(modelPts(), undefined, undefined, pose) }); };

/* ---------- 8. Drawing the parts (plain WebGL, no library) ---------- */
let prog = {}, buf = {}, tris = [], edges = [], count = {};
const VS = `attribute vec3 p;attribute vec3 n;attribute vec4 c;uniform vec3 r,u,e,eye;uniform vec4 L;uniform float bias,near;varying vec4 vc;varying vec3 vn;varying vec3 vp;
void main(){vec3 d=p-eye;float w=-dot(d,e);gl_Position=vec4(dot(d,r)*L.x+L.z*w,dot(d,u)*L.y+L.w*w,w*1.0002-2.*near-bias*w,w);vc=c;vn=n;vp=p;}`;
const CVS = `attribute vec3 p;uniform vec3 sc,la,lr,lu;uniform float sr;varying float z;void main(){vec3 d=(p-sc)/sr;z=dot(d,la)*.5+.5;gl_Position=vec4(dot(d,lr),dot(d,lu),1.-2.*z,1.);}`;
const CFS = `precision highp float;varying float z;void main(){vec3 e=fract(z*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);gl_FragColor=vec4(e,1.);}`;
const SHADE = `uniform sampler2D map;uniform vec3 sc,la,lr,lu;uniform float sr;
float near1(vec2 q){return dot(texture2D(map,q).rgb,vec3(1.,1./255.,1./65025.));}
float shadow(vec3 p){vec3 d=(p-sc)/sr;vec2 q=vec2(dot(d,lr),dot(d,lu))*.5+.5;float z=dot(d,la)*.5+.5;if(q.x<-.06||q.y<-.06||q.x>1.06||q.y>1.06)return 0.;
float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),b=0.,n=0.;
for(int i=0;i<14;i++){float f=float(i)+.5,t=a+f*2.39996;float h=near1(q+vec2(cos(t),sin(t))*sqrt(f/14.)*.04);if(h>max(z,0.)+.004){b+=h;n+=1.;}}
if(n<.5)return 0.;float gap=b/n-z,w=clamp(gap*.17,.0018,.04),s=0.;
for(int i=0;i<24;i++){float f=float(i)+.5,t=a+f*2.39996;s+=step(max(z,0.)+.004,near1(q+vec2(cos(t),sin(t))*sqrt(f/24.)*w));}return s/24.*(1.-.62*smoothstep(.04,.55,gap));}`;
const FS = `#extension GL_OES_standard_derivatives : enable
precision highp float;varying vec4 vc;varying vec3 vn;varying vec3 vp;uniform vec3 eye,mid;uniform vec4 lamp;uniform float rad;uniform vec4 sh[16];uniform float sz[16];uniform float rd[16];uniform int ns;
${SHADE}
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ns2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}
void main(){vec3 n0=normalize(vn),n=normalize(n0+(vp-mid)/rad*.30),v=normalize(eye-vp),l=normalize(vec3(-.42,-.52,.9));vec3 base=vc.rgb;bool wood=vc.a>1.5;
if(wood){vec3 g=vc.a<2.5?vp:vc.a<3.5?vp.yxz:vp.zxy;vec2 w=vec2(g.x*.09,(g.y+g.z*1.37)*2.2);w.y+=ns2(vec2(g.x*.05,g.y*.35))*1.6;float far=smoothstep(.035,.012,fwidth(w.y));float k=ns2(w*vec2(1.,2.2))*.5+mix(.5,ns2(w*vec2(2.3,9.)),far)*.3+mix(.5,ns2(w*vec2(5.,30.)),far)*.2;base*=mix(vec3(.93,.91,.885),vec3(1.035),smoothstep(.15,.85,k));}
else{vec2 w=abs(n0.z)>.9?vec2(vp.x*.9,vp.y*34.):vec2((vp.x+vp.y)*.9,vp.z*34.);float far=smoothstep(.9,.25,fwidth(w.y));base*=1.+(ns2(w)-.5)*.075*far+(ns2(vp.xy*.55+vp.z*.7)-.5)*.05;}
float key=max(dot(n,l),0.),sky=.5+.5*n.z;vec3 r=reflect(-v,n);if(dot(n0,l)>0.)key*=1.-shadow(vp+n0*rad*.006);
float box=smoothstep(.25,.95,dot(r,normalize(vec3(-.35,.45,.82)))),strip=smoothstep(.55,.98,dot(r,normalize(vec3(.8,-.55,.12))));
float band=exp(-pow(dot(vp-mid,normalize(vec3(.75,-.65,0.)))/rad*2.1+.25,2.)*2.2);float sheen=wood?box*.09+strip*.12+(n0.z>.9?band*.17:band*.05):box*.11+strip*.2+(n0.z>.9?band*.2:band*.10);sheen*=1.-.7*clamp((vc.b-vc.r)*3.,0.,1.);if(wood)sheen*=.35;sheen*=.55+.45*key;float rim=pow(1.-max(dot(n0,v),0.),4.)*lamp.w;
float s=lamp.x+lamp.y*sky+lamp.z*key;float ao=1.;
for(int i=0;i<16;i++){if(i>=ns)break;vec2 hf=(sh[i].zw-sh[i].xy)*.5,m=(sh[i].zw+sh[i].xy)*.5,e=abs(vp.xy-m)-hf;
if(n0.z>.9&&abs(sz[i]-vp.z)<.02){vec2 g=e+rd[i];float D=length(max(g,0.))+min(max(g.x,g.y),0.)-rd[i];ao*=1.-.34*(1.-smoothstep(-.12,.30,D));}
if(n0.z<.5){e=abs(vp.xy+n0.xy*.05-m)-hf;if(max(e.x,e.y)<0.&&sz[i]>vp.z-.001)ao*=1.-.42*exp(-(sz[i]-vp.z)*1.2);}}
if(n0.z<.5)ao*=1.-.16*exp(-max(vp.z,0.)*2.6);
vec3 c=base*s*ao+vec3(1.)*(sheen+rim)*ao;c+=(h1(gl_FragCoord.xy)-.5)/160.;gl_FragColor=vec4(c,1.);}`;
const LVS = `attribute vec3 p;attribute vec3 q;attribute vec2 s;attribute vec4 c;attribute vec3 na,nb;uniform vec3 r,u,e,eye;uniform vec4 L;uniform vec2 px;uniform float near,lift;varying vec4 vc;varying vec2 vd;
vec4 pr(vec3 a){vec3 d=a-eye;float w=max(-dot(d,e),near*.2);return vec4(dot(d,r)*L.x+L.z*w,dot(d,u)*L.y+L.w*w,w*1.0002-2.*near-lift*w,w);}
void main(){vec4 a=pr(p),b=pr(q);vec2 d=(b.xy/b.w-a.xy/a.w)*px;d=length(d)>0.?normalize(d):vec2(1.,0.);vec3 to=eye-p;bool inner=dot(na,to)>0.&&dot(nb,to)>0.&&dot(na,na)>0.;bool strip=c.a>1.;float sy=inner&&!strip?sign(s.y)*((abs(s.y)-1.)*.45+1.):s.y;vec2 o=vec2(-d.y,d.x)*sy+d*(s.x*2.-1.)*(strip?-1.4:abs(sy)*.72);gl_Position=mix(a,b,s.x);gl_Position.xy+=o/px*gl_Position.w;vc=inner&&!strip?vec4(c.rgb,c.a*.62):c;vd=vec2(sy,abs(sy)-1.);}`;
const LFS = `precision mediump float;varying vec4 vc;varying vec2 vd;void main(){float a=vc.a>1.?(vc.a-1.)*clamp(1.-abs(vd.x-1.7)/1.25,0.,1.):vc.a*clamp(vd.y+.5-abs(vd.x),0.,1.);gl_FragColor=vec4(vc.rgb*a,a);}`;
const GFS = `#extension GL_OES_standard_derivatives : enable
precision highp float;varying vec3 vp;varying vec4 vc;uniform vec3 fo,fu,fv,mid,grid,axis;uniform vec4 shade;uniform float cell,big,fade,ink,floorz;uniform vec4 sh[16];uniform float sz[16];uniform float rd[16];uniform int ns;
${SHADE}
float ln(vec2 q,float w){vec2 g=abs(fract(q-.5)-.5)/fwidth(q);return 1.-min(min(g.x,g.y)/w,1.);}
void main(){vec3 d=vp-fo;vec2 q=vec2(dot(d,fu),dot(d,fv));float f=1.-smoothstep(fade*.12,fade,length(vp-mid));float a=max(ln(q/cell,1.)*.30,ln(q/big,1.)*.44)*f*ink;vec2 x=abs(q)/fwidth(q);float ax=(1.-min(min(x.x,x.y)/1.3,1.))*f*ink;
vec3 col=mix(grid,axis,ax);a=max(a,ax*.8);float t=0.;if(floorz>.5){t=shadow(vp);for(int i=0;i<16;i++){if(i>=ns)break;vec2 h=(sh[i].zw-sh[i].xy)*.5,e=abs(q-(sh[i].zw+sh[i].xy)*.5)-h+rd[i];float D=length(max(e,0.))+min(max(e.x,e.y),0.)-rd[i];t=max(t,(1.-smoothstep(-.25,.45*sz[i]+.22,D))*1.5*exp(-sz[i]*.9));}}
float sa=t*shade.a;float o=a+sa*(1.-a);vec3 rgb=(col*a+shade.rgb*sa*(1.-a));gl_FragColor=vec4(rgb,o);}`;
function shader(v, f) { const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h); } gl.linkProgram(pr); return pr; }
const LOOK = { steel: [0.535, 0.55, 0.562], walnut: [0.56, 0.42, 0.33], "white oak": [0.83, 0.73, 0.58], maple: [0.92, 0.84, 0.70] };
/** Light and dark each have their own lamp, ground and pick, so neither is the other turned over. lamp: base, sky, key, rim. */
/** Neighbours never share a tone, and each leans a little its own way: cool dark, warm light, plain between. */
const TONES = [[0.72, 0.755, 0.79], [1.03, 1.02, 0.995], [0.9, 0.925, 0.96]];
const THEMES = {
  light: { ink: [0.12, 0.16, 0.2], inkA: 1, fresh: [0.02, 0.3, 0.42], lamp: [0.60, 0.13, 0.36, 0.12], pick: 0.20, over: 0.1, line: [0.03, 0.53, 0.70], grid: [0.47, 0.56, 0.63], axis: [0.30, 0.40, 0.48], shade: [0.12, 0.16, 0.20, 0.34], shine: 1, dim: [1, 1, 1] },
  dark: { ink: [0.03, 0.045, 0.06], inkA: 0.9, fresh: [0.45, 0.88, 1], lamp: [0.27, 0.17, 0.66, 0.30], pick: 0.24, over: 0.12, line: [0.32, 0.80, 0.94], grid: [0.66, 0.74, 0.81], axis: [0.76, 0.85, 0.92], shade: [0.015, 0.025, 0.035, 0.62], shine: 0.7, dim: [0.16, 0.19, 0.22] },
};
let TH = THEMES.light;
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), BLUE = [0.082, 0.69, 0.87], RED = [0.78, 0.2, 0.17];
/** Is the middle of this top edge under another part? Then it catches no light. */
const covered = (m) => { const box = m.parts.filter((o) => !S.hidden.has(o.id)).map((o) => [o, bbox(o.pts), Math.min(...o.pts.map((q) => q[2]))]); return (p, a, b) => { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; return box.some(([o, r, z]) => o !== p && Math.abs(z - a[2]) < 0.01 && x > r[0] - EPS && x < r[2] + EPS && y > r[1] - EPS && y < r[3] + EPS); }; };
/** Turns the built parts into triangles to draw and to pick, and edges. */
function mesh(m) {
  const under = covered(m); tris = []; edges = []; const sels = picked(), steps = sels.filter((s) => s.kind === "step" && stepOf(s.id)).map((s) => stepOf(s.id)), whole = steps.filter((s) => s.type === "extrude" && s.op !== "cut").map((s) => s.id), cutSel = [...sels.filter((s) => s.kind === "cut").map((s) => s.step), ...steps.filter((s) => s.type !== "sketch" && !whole.includes(s.id)).map((s) => s.id)], T = S.tool, fresh = T && T.type !== "set" ? (T.edit ? T.edit.id : m.doc.steps.find((s) => !stepOf(s.id)) || {}).id || (T.edit && T.edit.id) : null;
  for (const p of m.parts) {
    if (S.hidden.has(p.id)) continue;
    const lit = S.light && !S.light.thin && S.light.parts.includes(p.id), foot = stepOf(p.ids[0], m.doc), rests = foot && typeof (foot.on || (stepOf(foot.sketch, m.doc) || {}).on) === "object", base = LOOK[p.mat].map((v, i) => v * TONES[m.doc.steps.filter((s) => s.type === "extrude").findIndex((s) => s.id === p.ids[0]) % 3][i]); // neighbours never the same tone
    const sp = [0, 1, 2].map((k) => Math.max(...p.pts.map((q) => q[k])) - Math.min(...p.pts.map((q) => q[k]))), wood = p.mat === "steel" ? 1 : 2 + sp.indexOf(Math.max(...sp)); // the grain runs the long way
    for (const s of p.solids) {
      const isNew = fresh && s.step === fresh, faded = S.sk && !lit;
      for (const f of solidFaces(s)) {
        const holes = mouths(s, f).map((c) => c.pts.map((q) => to2(f.F, at3(c.page, ...q)).slice(0, 2)));
        const same = (r) => r && r.part === p.id && (r.kind === "part" || (r.kind === "face" && r.solid === s.id && r.face === f.id));
        let col = isNew ? mix(base, BLUE, 0.42) : lit ? mix(base, S.light.bad ? RED : BLUE, S.light.bad ? 0.26 : 0.42) : base;
        const mine = sels.some(same); if (mine || whole.includes(s.step)) col = mix(col, BLUE, TH.pick); else if (same(S.hover) && (!S.tool || ["plane", "hole"].includes(S.tool.type)) && !S.sk) col = mix(col, BLUE, TH.over);
        if (mine && !f.curved) f.pts.forEach((q, i) => edges.push({ a: at3(f.F, ...q, 0.02), b: at3(f.F, ...f.pts[(i + 1) % f.pts.length], 0.02), cut: true, hot: true }));
        if (faded) col = mix(col, TH.dim, 0.1);
        for (const t of triangles(f.pts, holes)) tris.push({ p: t.map((q) => at3(f.F, ...q)), n: f.n, col, wood, ref: { kind: "face", part: p.id, solid: s.id, face: f.id }, smooth: f.curved && s });
        if (!f.curved && (f.id === "end" || f.id === "start")) f.pts.forEach((q, i) => { const a = at3(f.F, ...q), b = at3(f.F, ...f.pts[(i + 1) % f.pts.length]); edges.push({ a, b, wood: wood > 1 && base, na: f.n, nb: norm(cross(sub(b, a), f.n)), shine: f.n[2] > 0.9 && !under(p, a, b), meet: rests && f.id === "start", part: p.id, solid: s.id, round: !!f.round, isNew }); });
      }
      if (!s.round) s.pts.forEach((q, i) => { const n = s.pts.length, side = (g, h) => norm(cross(sub(at3(s.F, ...h), at3(s.F, ...g)), s.F.n)); edges.push({ a: at3(s.F, ...q, s.z0), b: at3(s.F, ...q, s.z1), wood: wood > 1 && base, na: side(s.pts[(i + n - 1) % n], q), nb: side(q, s.pts[(i + 1) % n]), part: p.id, solid: s.id, up: true, isNew }); });
      for (const c of s.cuts) {
        const N = c.pts.length, hot = cutSel.includes(c.step) || (fresh && c.step === fresh), off = S.light && S.light.thin && S.light.spots.some((h) => h.step === c.step && h.part === p.id), col = off ? mix(base, S.light.bad ? RED : BLUE, 0.7) : hot ? mix(base, BLUE, 0.6) : lit ? mix(base, S.light.bad ? RED : BLUE, 0.6) : mix(base, TH.ink, 0.16);
        const mid = [c.pts.reduce((n, q) => n + q[0], 0) / N, c.pts.reduce((n, q) => n + q[1], 0) / N];
        for (let i = 0; i < N; i++) {
          const a = c.pts[i], b = c.pts[(i + 1) % N], A = at3(c.page, ...a), B2 = at3(c.page, ...b), A0 = at3(c.page, ...a, -c.len), B0 = at3(c.page, ...b, -c.len);
          const n = norm(add(mul(c.page.u, mid[0] - (a[0] + b[0]) / 2), c.page.v, mid[1] - (a[1] + b[1]) / 2)), ref = { kind: "cut", part: p.id, step: c.step };
          tris.push({ p: [A, A0, B2], n, col, ref }, { p: [B2, A0, B0], n, col, ref });
          edges.push({ a: A, b: B2, cut: c.step, round: !!c.round, isNew: hot }, { a: A0, b: B0, cut: c.step, round: !!c.round, isNew: hot });
        }
        if (c.blind) for (const t of triangles(c.pts, [])) tris.push({ p: t.map((q) => at3(c.page, ...q, -c.len)), n: c.page.n, col, ref: { kind: "cut", part: p.id, step: c.step } });
      }
    }
  }
  upload();
}
function upload() {
  if (!gl) return; const Z = [0, 0, 0], shiny = edges.filter((e) => e.shine);
  const T3 = new Float32Array(tris.length * 30); let j = 0; for (const t of tris) for (const q of t.p) { let n = t.n; if (t.smooth) { const c = at3(t.smooth.F, t.smooth.round[0], t.smooth.round[1]), d = sub(q, c); n = norm(add(d, t.smooth.F.n, -dot(d, t.smooth.F.n))); } T3.set([q[0], q[1], q[2], n[0], n[1], n[2], t.col[0], t.col[1], t.col[2], t.wood || 1], j); j += 10; }
  const L3 = new Float32Array((edges.length + shiny.length) * 108); let k = 0; const l = (e, c, na, nb, s, d) => { const row = [e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2], 0, 0, c[0], c[1], c[2], c[3], na[0], na[1], na[2], nb[0], nb[1], nb[2]]; for (let i = 0; i < 6; i++) { row[6] = s[i]; row[7] = d[i]; L3.set(row, k); k += 18; } }; // one record, laid down six times: this runs on every keystroke
  const gleam = [1, 1, 1, 1 + (S.sk ? 0.3 : 0.62) * TH.shine]; for (const e of shiny) l(e, gleam, Z, Z, [0, 0, 1, 1, 0, 1], [0.4, 3, 3, 3, 0.4, 0.4]);
  for (const e of edges) { const w = e.hot ? 1.5 : e.meet ? (S.job ? 1 : 1.7) : (e.cut ? 0.7 : e.wood ? 0.6 : 0.95) * (S.job ? 0.55 : 1), c = e.hot ? [...TH.line, 1] : e.wood && !e.isNew ? [...mix(e.wood, TH.ink, 0.62), 0.85] : e.isNew ? [...TH.fresh, 1] : [...TH.ink, TH.inkA]; l(e, c, e.na || Z, e.nb || Z, [0, 0, 1, 1, 0, 1], [w + 1, -w - 1, w + 1, w + 1, -w - 1, -w - 1]); }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.tri); gl.bufferData(gl.ARRAY_BUFFER, T3, gl.DYNAMIC_DRAW); count.tri = tris.length * 3;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.line); gl.bufferData(gl.ARRAY_BUFFER, L3, gl.DYNAMIC_DRAW); count.line = L3.length / 18; const now = [...S.hidden].join(); if (castOf[0] !== Mv || castOf[1] !== now) { castOf = [Mv, now]; cast(); } // a new pick or lamp moves no shadow
}
/** The parts as the lamp sees them: how near each spot is to it. The ground and the parts read their shadows from this. */
const LAMP = norm([-0.36, -0.44, 1.15]), LR = norm(cross([0, 0, 1], LAMP)), LU = cross(LAMP, LR), MAP = 2048; let shadeBox = { c: [0, 0, 0], r: 1 }, castOf = [];
function cast() {
  shadeBox = bbox3(tris.flatMap((t) => t.p)); shadeBox.r *= 1.04;
  if (!buf.fbo) { buf.fbo = gl.createFramebuffer(); buf.map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, buf.map); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAP, MAP, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const deep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, deep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, MAP, MAP); gl.bindFramebuffer(gl.FRAMEBUFFER, buf.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, buf.map, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, buf.fbo); gl.viewport(0, 0, MAP, MAP); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.useProgram(prog.cast); gl.bindBuffer(gl.ARRAY_BUFFER, buf.tri); attr(prog.cast, "p", 3, 10, 0); uni(prog.cast, lampAt()); if (count.tri) gl.drawArrays(gl.TRIANGLES, 0, count.tri); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const lampAt = () => ({ sc: shadeBox.c, sr: shadeBox.r, la: LAMP, lr: LR, lu: LU });
const edgeKey = (e) => e.a.concat(e.b).map((v) => v.toFixed(3)).join();
function attr(pr, name, size, stride, off) { const i = gl.getAttribLocation(pr, name); if (i < 0) return; gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, off * 4); }
function uni(pr, o) { for (const k in o) { const at = gl.getUniformLocation(pr, k), v = o[k]; if (at === null) continue; if (k === "ns") gl.uniform1i(at, v); else if (k === "sh[0]") gl.uniform4fv(at, v); else if (k === "sz[0]" || k === "rd[0]") gl.uniform1fv(at, v); else if (typeof v === "number") gl.uniform1f(at, v); else gl["uniform" + v.length + "fv"](at, v); } }
const cellFor = () => { const k = zoomK() / cam.dist; return k > 190 ? 1 / 4 : [1, 6, 12, 48].find((c) => c * k > 26) || 48; }; // one inch lines; finer only close up
function snapStep() { const k = zoomK() / cam.dist; return [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1].find((c) => c * k > 5) || 1; }
const bbox3 = (p) => { if (!p.length) return { c: [0, 0, 0], r: 1 }; const lo = [0, 1, 2].map((k) => Math.min(...p.map((q) => q[k]))), hi = [0, 1, 2].map((k) => Math.max(...p.map((q) => q[k]))); return { c: mul(add(lo, hi), 0.5), r: Math.hypot(...sub(hi, lo)) / 2 || 1 }; };
const firstOf = (list, n, w) => { const f = new Float32Array(n * w); list.slice(0, n).flat().forEach((v, i) => { f[i] = v; }); return f; };
function draw3d(bare) {
  const B = basis(), L = lens(), kx = 2 * L.k / W, ky = 2 * L.k / H, cu = { r: B.r, u: B.u, e: B.e, eye: B.eye, near: cam.dist * (cam.far - 0.9), lift: 0.00035 * 10 * (1 - 0.9 / cam.far) / cam.far, L: [kx, ky, 2 * L.cx / W - 1, 1 - 2 * L.cy / H] };
  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const low = Mv.parts.filter((p) => !S.hidden.has(p.id)).map((p) => [bbox(p.pts), Math.min(...p.pts.map((q) => q[2])), p.solids.length === 1 && p.solids[0].round && Math.abs(p.solids[0].F.n[2]) > 0.999]).sort((a, b) => a[1] - b[1]).slice(0, 16), feet = { ns: low.length, "sh[0]": firstOf(low.map((p) => p[0]), 16, 4), "sz[0]": firstOf(low.map((p) => Math.max(0, p[1])), 16, 1), "rd[0]": firstOf(low.map((p) => p[2] ? (p[0][2] - p[0][0]) / 2 : 0), 16, 1) }; // shortcut: contact shading for the 16 lowest parts, raise with the arrays in the shaders
  const sheet = (F, z, ink, floorz) => {
    const mid = add(cam.t, F.n, -dot(sub(cam.t, F.o), F.n)), R = cam.dist * 3, c = [[-R, -R], [R, -R], [R, R], [-R, -R], [R, R], [-R, R]].flatMap(([x, y]) => [...add(add(add(mid, F.u, x), F.v, y), F.n, z), ...F.n, 1, 1, 1, 1]);
    gl.useProgram(prog.grid); gl.bindBuffer(gl.ARRAY_BUFFER, buf.grid); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(c), gl.DYNAMIC_DRAW);
    attr(prog.grid, "p", 3, 10, 0); attr(prog.grid, "n", 3, 10, 3); attr(prog.grid, "c", 4, 10, 6);
    const cell = cellFor(); uni(prog.grid, { ...cu, ...lampAt(), ...feet, bias: 0, fo: F.o, fu: F.u, fv: F.v, mid, grid: TH.grid, axis: TH.axis, shade: TH.shade, cell, big: cell < 1 ? 1 : cell === 1 ? 12 : cell * (cell === 6 ? 2 : 4), fade: cam.dist * (M.parts.length ? 0.36 : 0.5), ink, floorz: floorz ? 1 : 0 });
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  gl.depthMask(false); sheet(PLANES.ground, -0.004, bare ? 0 : S.sk ? (curSketch().on === "ground" ? 0.9 : 0) : 0.75, B.e[2] > 0.02 && count.tri); gl.depthMask(true);
  gl.useProgram(prog.tri); gl.bindBuffer(gl.ARRAY_BUFFER, buf.tri); attr(prog.tri, "p", 3, 10, 0); attr(prog.tri, "n", 3, 10, 3); attr(prog.tri, "c", 4, 10, 6);
  const all = bbox3(Mv.parts.flatMap((p) => p.pts)); uni(prog.tri, { ...cu, ...lampAt(), ...feet, "sz[0]": firstOf(low.map((p) => p[1]), 16, 1), bias: 0, lamp: TH.lamp, mid: all.c, rad: all.r }); if (count.tri) gl.drawArrays(gl.TRIANGLES, 0, count.tri);
  gl.useProgram(prog.line); gl.bindBuffer(gl.ARRAY_BUFFER, buf.line); attr(prog.line, "p", 3, 18, 0); attr(prog.line, "q", 3, 18, 3); attr(prog.line, "s", 2, 18, 6); attr(prog.line, "c", 4, 18, 8); attr(prog.line, "na", 3, 18, 12); attr(prog.line, "nb", 3, 18, 15); uni(prog.line, { ...cu, px: [W / 2, H / 2] }); if (count.line) gl.drawArrays(gl.TRIANGLES, 0, count.line);
  const pg = S.sk && sketchPage(); if (pg && pg.F !== PLANES.ground) { gl.depthMask(false); sheet(pg.F, 0.012, 0.75, false); gl.depthMask(true); }
}
