
/* ---------- 9. Pointing: what is under the pointer, and what it catches on ---------- */
function pick(x, y, wantEdge = true) {
  const r = ray(x, y); let best = null;
  for (const t of tris) {
    if (dot(t.n, r.d) > 1e-6 && t.ref.kind === "face") continue;
    const e1 = sub(t.p[1], t.p[0]), e2 = sub(t.p[2], t.p[0]), h = cross(r.d, e2), a = dot(e1, h); if (Math.abs(a) < 1e-10) continue;
    const s = sub(r.o, t.p[0]), u = dot(s, h) / a; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = cross(s, e1), v = dot(r.d, q) / a; if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const k = dot(e2, q) / a; if (k > 1e-4 && (!best || k < best.k)) best = { k, ref: t.ref, p: add(r.o, r.d, k) };
  }
  if (wantEdge) {
    let near = null;
    for (const e of edges) {
      if (e.cut || e.round) continue;
      const a = toScreen(e.a), b = toScreen(e.b), d = segDist(a, b, [x, y]); if (d > 6 || (near && d >= near.d)) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L / L)), p = add(e.a, sub(e.b, e.a), f), far = Math.hypot(...sub(p, r.o));
      if (!best || far < best.k + cam.dist * 0.02) near = { d, e, p };
    }
    if (near) return { kind: "edge", key: edgeKey(near.e), part: near.e.part, solid: near.e.solid, up: near.e.up, na: near.e.na, nb: near.e.nb, a: near.e.a, b: near.e.b, p: near.p };
  }
  return best ? { ...best.ref, p: best.p } : null;
}
/** The nearest of the three planes under the pointer, while a plane is being asked for. */
function planeAt(x, y) { const r = ray(x, y); let best = null; for (const [plane, c] of planeQuads()) { const F = PLANES[plane], q = onPage(F, x, y); if (!q || !inside(c.map((p) => to2(F, p)), q)) continue; const far = Math.hypot(...sub(at3(F, ...q), r.o)); if (!best || far < best.far) best = { kind: "plane", plane, far, p: at3(F, ...q) }; } return best; }
/** Catches on a point first (it pins), then lines up with one, then lands on the nearest even step. */
function snapTo(F, q, pts) {
  const k = pxPer(at3(F, ...q)); let best = null;
  for (const [p, name] of pts) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) * k; if (d < 11 && (!best || d < best.d)) best = { d, p, name }; }
  if (best) return { p: best.p.slice(), snap: best.name, pin: true };
  const s = snapStep(), p = [Math.round(q[0] / s) * s, Math.round(q[1] / s) * s], guide = [];
  for (const i of [0, 1]) { const near = pts.filter(([c]) => Math.abs(c[i] - q[i]) * k < 7).sort((a, b) => Math.abs(a[0][i] - q[i]) - Math.abs(b[0][i] - q[i]))[0]; if (near) { p[i] = near[0][i]; guide.push(near[0]); } }
  return { p, guide };
}
const mids = (pts) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; });
function catches(pg, sk, T) {
  const out = [];
  if (!pg.face) out.push([[0, 0], "Zero"]);
  else { if (!pg.face.round) { pg.face.pts.forEach((p) => out.push([p, "Corner"])); mids(pg.face.pts).forEach((p) => out.push([p, "Middle of the edge"])); } out.push([[pg.face.w / 2, pg.face.h / 2], "Middle of the face"]); }
  if (sk) sk.shapes.forEach((s) => { if (s.kind === "circle") out.push([[s.x, s.y], "Centre"]); else { shapePts(s).forEach((p) => out.push([p, "Corner"])); mids(shapePts(s)).forEach((p) => out.push([p, "Middle of the line"])); } });
  if (T && T.type === "line" && T.pts.length > 2) out.unshift([T.pts[0], "Close the shape"]);
  return out;
}
/** The flat face a drill would land on. The hole being previewed does not hide its own face. */
function drillFace(x, y) {
  const h = pick(x, y, false), T = S.tool; if (h && h.kind === "cut" && !stepOf(h.step) && T.on) return { h: { kind: "face", ...T.on }, f: findFace(M, T.on) };
  const f = h && h.kind === "face" ? findFace(M, h) : null; return { h, f };
}
let ptr = [700, 450], drag = null, moveDue = false, pinchy = null;
function moved() {
  moveDue = false; const [x, y] = ptr, T = S.tool;
  if (T && ["rect", "circle", "line"].includes(T.type) && !T.edit) {
    const pg = sketchPage(), q = pg && onPage(pg.F, x, y); if (!q) return;
    T.at = snapTo(pg.F, q, catches(pg, curSketch(), T)); T.moved = true; follow(); return refresh();
  }
  if (T && T.type === "hole" && !T.placed) {
    const { h, f } = drillFace(x, y);
    S.hover = f && !f.curved ? h : null;
    if (f && !f.curved) { T.on = onRef(f); T.at = snapTo(f.F, onPage(f.F, x, y), catches({ face: f })); follow(); }
    return refresh();
  }
  if (T && !["plane", "size", "pull"].includes(T.type)) return;
  if (S.sk && !T) { const s = shapeAt(x, y); if (s !== S.hoverShape) { S.hoverShape = s; refresh(); } return; }
  let h = pick(x, y, !T || T.type === "size"); const was = S.hover; if (T && T.type === "plane") { if (!h || h.kind !== "face") h = planeAt(x, y); if (h) S.sel = null; }
  S.hover = h; if (!was !== !h || (h && !sameRef(was, h))) refresh();
}
function shapeAt(x, y) {
  const pg = sketchPage(), q = pg && onPage(pg.F, x, y); if (!q) return -1;
  const tol = 8 / pxPer(at3(pg.F, ...q)); let r = -1;
  curSketch().shapes.forEach((s, i) => { const p = shapePts(s); if (edgeDist(p, q) < tol || (r < 0 && closedShape(s) && inside(p, q))) r = i; });
  return r;
}
function pickPlane(h) {
  const T = S.tool, on = h && h.kind === "face" ? h : h && h.kind === "plane" ? h.plane : null, then = T.then; if (!on) { say("Pick Ground, Front or Right, or a flat face."); return refresh(); } S.tool = null; say(null);
  if (beginSketch(on) && then) { start(then); S.tool.auto = true; }
}
/** Pointing at a thing opens the size that made it. */
function sizePick(h) {
  if (S.sk) { const i = shapeAt(...ptr); if (i < 0) { say("Pick a shape in the sketch."); return refresh(); } return editStep(S.sk, i); }
  if (!h || (h.kind !== "edge" && h.kind !== "face" && h.kind !== "cut")) { say("Pick an edge, a face or a hole on the part."); return refresh(); }
  if (h.kind === "cut") return editStep(h.step);
  const p = M.parts.find((q) => q.id === h.part), s = p.solids.find((q) => q.id === h.solid);
  if (h.kind === "edge" && !h.up) { const d = norm(sub(h.b, h.a)), i = s.shapeAt; if (!s.sketch) return sidePick(); if (s.shape.kind === "rect") return editSize(s.sketch, `${i}.${Math.abs(dot(d, s.F.u)) > 0.5 ? "w" : "h"}`); return editStep(s.sketch, i); }
  if (h.kind === "face" && h.face !== "end" && h.face !== "start") return !s.sketch ? sidePick() : editStep(s.sketch, s.shapeAt);
  return editStep(s.step);
}
const sidePick = () => { S.tool = null; say("That side follows the face it was pulled from. Change that part and this follows."); refresh(); };
/** What Q does: the picked thing's own size, the way it was made. An edge is for rounding, and that is not here yet. */
function pushPull() {
  const s = S.sel; if (S.sk) return start("extrude"); if (!s || s.kind === "plane") return start("pull");
  if (s.kind === "edge") return act("use", "fillet"); if (s.kind === "step" && stepOf(s.id).type === "sketch") return start("extrude");
  const f = s.kind === "face" && findFace(M, s); if (f && f.id === "end" && !(f.solid.trim || {}).end) return editStep(f.solid.step);
  return mainSize() ? act("main") : sidePick();
}
function click(x, y, more) {
  const T = S.tool;
  if (T) {
    if (T.type === "plane") { const h = pick(x, y, false); pickPlane(h && h.kind === "face" ? h : planeAt(x, y)); return refresh(); }
    if (T.type === "pull") { const h = pick(x, y, false); if (!h) return; S.tool = null; say(null); S.sel = h; h.at = [x, y]; return pushPull(); }
    if (T.type === "size") { S.tool = null; say(null); return sizePick(pick(x, y)); }
    if (T.edit) { const i = S.sk ? shapeAt(x, y) : -1; if (T.edit && S.sk && i >= 0 && i !== T.edit.i) editStep(S.sk, i); return; }
    moved();
    if (T.type === "line") return lineClick();
    if (T.type === "rect" || T.type === "circle") return T.placed ? commit() : place();
    if (T.type === "hole") {
      const { f } = drillFace(x, y);
      if (!f || f.curved) { say(f ? "That side is round. Pick a flat face." : "Pick a flat face of a part."); return refresh(); }
      T.on = onRef(f); T.at = snapTo(f.F, onPage(f.F, x, y), catches({ face: f })); T.placed = false; follow(); T.placed = true; T.pin = T.at.pin; T.active = "x"; say(null); return refresh();
    }
    return;
  }
  if (S.sk) { const i = shapeAt(x, y), had = shapesPicked(); if (more && i >= 0) { S.shapes = { sk: S.sk, list: had.includes(i) ? had.filter((q) => q !== i) : [...had, i] }; return refresh(); } S.shapes = null; if (i >= 0) return editStep(S.sk, i); return refresh(); }
  const h = pick(x, y); if (more) { if (h) { h.at = [x, y]; addPick(h); } return refresh(); } tidy();
  S.sel = h; if (h) h.at = [x, y]; refresh(); // empty space lets go of the pick
}
/** A box drawn over the view. Left to right takes only what is fully inside it; right to left takes whatever it touches. */
function boxPick([x0, y0, x1, y1], more) {
  const r = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], whole = x1 >= x0, within = (p) => p.every((q) => q[0] >= r[0] && q[0] <= r[2] && q[1] >= r[1] && q[1] <= r[3]);
  if (S.sk) { const F = sketchPage().F, c = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], got = curSketch().shapes.map((s, i) => { const p = ring3(F, shapePts(s)); return (whole ? within(p) : p.some((q) => within([q])) || p.some((q, k) => (k < p.length - 1 || closedShape(s)) && c.some((a, j) => segCross(q, p[(k + 1) % p.length], a, c[(j + 1) % 4])))) ? i : -1; }).filter((i) => i >= 0); S.shapes = { sk: S.sk, list: more ? [...new Set([...shapesPicked(), ...got])] : got }; return refresh(); }
  const got = M.parts.filter((p) => !S.hidden.has(p.id) && (whole ? within(p.pts.map(toScreen)) : p.solids.some((s) => solidFaces(s).some((f) => boxHits(r, f.pts.map((q) => toScreen(at3(f.F, ...q)))))))).map((p) => ({ kind: "part", part: p.id })), had = more ? picked() : [];
  tidy(); S.picks = [...had, ...got.filter((g) => !had.some((h) => sameRef(h, g)))]; S.sel = S.picks[S.picks.length - 1] || null; refresh();
}
const sketchArea = () => { const T = S.tool; if (T.on) { const st = Mv.states[freshId()], pg = (st && st.page) || M.pageOf(T.on), f = pg.face, b = bbox(f.pts); return { F: pg.F, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], b, s: { kind: "face", pts: f.pts, closed: true } }; } const sk = stepOf(T.sketch), pg = Mv.pageOf(sk.on), s = sk.shapes.filter(closedShape).sort((a, b) => profArea(profile(b)) - profArea(profile(a)))[0], b = bbox(shapePts(s)); return { F: pg.F, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], b, s }; };
const pull = (T) => { const v = fv(T, "depth"); return v === "through" ? -1 : T.op === "cut" ? -Math.abs(v) : v; };
const handleAt = () => { const T = S.tool; if (!T || T.type !== "extrude") return null; const a = sketchArea(), z = pull(T); return { ...a, z, p: at3(a.F, ...a.c, z) }; };
/** How far along a line (o, n) the pointer is, to the nearest 1/16. */
function along(o, n, x, y) { const r = ray(x, y), w = sub(o, r.o), b = dot(n, r.d), den = 1 - b * b; return den < 1e-4 ? null : Math.round((b * dot(w, r.d) - dot(w, n)) / den * 16) / 16; }
function dragHandle(x, y) {
  const h = handleAt(), v = along(at3(h.F, ...h.c), h.F.n, x, y), T = S.tool; if (v === null || Math.abs(v) < EPS) return;
  if (typeof baseOn(T) !== "string" && !T.opSet) T.op = v < 0 ? "cut" : T.on ? "join" : "new";
  setField("depth", fmt(T.op === "cut" ? Math.abs(v) : v));
}
function zoom(x, y, k) { const g = onPage({ ...PLANES.ground, o: cam.t, n: basis().e, u: basis().r, v: basis().u }, x, y); const d = Math.max(1, Math.min(900, cam.dist * k)), f = 1 - d / cam.dist, B = basis(); if (g) cam.t = add(add(cam.t, B.r, g[0] * f), B.u, g[1] * f); cam.dist = d; camTo = null; autoFit = 0; dirty = true; refresh(); }
const nudge = (k, v) => { const f = S.tool.fields[k]; f.val = v; f.text = fmt(v); f.err = null; };
/** What can be grabbed right now. Each has a spot, how to begin and what a drag does. Pages with hands show them all; the rest only the pull arrow. */
function grips() {
  const T = S.tool, h = handleAt(), out = []; if (h) out.push({ p: toScreen(h.p), arrow: true, drag: dragHandle });
  if (!P.hands || S.job) return out;
  if (S.sk) {
    const sk = curSketch(), i = T ? (T.edit && T.type !== "set" ? T.edit.i : -1) : S.hoverShape >= 0 ? S.hoverShape : sk.shapes.length - 1, q = i >= 0 && sk.shapes[i], pg = sketchPage(); if (!q || q.kind === "line" || !pg) return out;
    const live = T ? Object.fromEntries(T.order.map((k) => [k, fv(T, k)])) : q, F = pg.F, begin = () => { if (!S.tool) editStep(sk.id, i); }, at = (x, y) => { const p = onPage(F, x, y); return p && snapTo(F, p, catches(pg, null)).p; };
    if (q.kind === "circle") { out.push({ p: toScreen(at3(F, live.x, live.y)), begin, drag: (x, y) => { const p = at(x, y); if (p) { nudge("x", p[0]); nudge("y", p[1]); refresh(); } } }, { p: toScreen(at3(F, live.x + live.d / 2, live.y)), begin, drag: (x, y) => { const p = onPage(F, x, y); if (p) { nudge("d", Math.max(1 / 8, Math.round(Math.hypot(p[0] - fv(S.tool, "x"), p[1] - fv(S.tool, "y")) * 16) / 8)); refresh(); } } }); return out; }
    for (const [a, b] of [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]]) out.push({ p: toScreen(at3(F, live.x + live.w * a / 2, live.y + live.h * b / 2)), begin, drag: (x, y) => {
      const p = at(x, y); if (!p) return; for (const [c, k, j, n] of [[a, "x", 0, "w"], [b, "y", 1, "h"]]) { if (c === 1) continue; const lo = fv(S.tool, k), hi = lo + fv(S.tool, n), s = 1 / 16; if (c === 0) { const v = Math.min(p[j], hi - s); nudge(k, v); nudge(n, hi - v); } else nudge(n, Math.max(s, p[j] - lo)); } refresh(); } });
    return out;
  }
  if (T && T.type === "hole" && T.edit || !T && S.sel && ["cut", "step"].includes(S.sel.kind) && stepOf(pickedStep()).type === "hole") {
    const s = stepOf(T ? T.edit.id : pickedStep()), pg = M.pageOf(s.on); if (!pg || (T && T.placed === false)) return out; const v = (k) => T ? fv(T, k) : s[k], begin = () => { if (!S.tool) editStep(s.id); };
    out.push({ p: toScreen(at3(pg.F, v("x"), v("y"))), begin, drag: (x, y) => { const p = onPage(pg.F, x, y); if (!p) return; const q = snapTo(pg.F, p, catches(pg)).p; nudge("x", q[0]); nudge("y", q[1]); refresh(); } });
    out.push({ p: toScreen(at3(pg.F, v("x") + v("d") / 2, v("y"))), begin, drag: (x, y) => { const p = onPage(pg.F, x, y); if (p) { nudge("d", Math.max(1 / 16, Math.round(Math.hypot(p[0] - fv(S.tool, "x"), p[1] - fv(S.tool, "y")) * 16) / 8)); refresh(); } } }); return out;
  }
  if (!T && S.sel && S.sel.kind === "face") { // pull a face and the size that made it follows
    const f = findFace(M, S.sel), s = f && f.solid, c = f && at3(f.F, f.w / 2, f.h / 2); if (!f || f.curved) return out;
    if (f.id === "end" && !(s.trim || {}).end) return [{ p: toScreen(c), arrow: true, n: f.n, at: c, begin: () => editStep(s.step), drag: dragHandle }];
    if (["end", "start"].includes(f.id) || !s.sketch || s.shape.kind !== "rect" || (s.trim || {})[f.id]) return out;
    const sk = stepOf(s.sketch), F = M.pageOf(sk.on).F, u = dot(f.n, F.u), key = Math.abs(u) > 0.5 ? "w" : "h", way = Math.sign(key === "w" ? u : dot(f.n, F.v)), v0 = s.shape[key], pos = key === "w" ? "x" : "y";
    out.push({ p: toScreen(c), arrow: true, n: f.n, at: c, begin: () => { editSize(sk.id, `${s.shapeAt}.${key}`); if (way < 0) S.tool.shift = { k: pos, from: s.shape[pos], v0 }; }, drag: (x, y) => { const d = along(c, f.n, x, y); if (d === null) return; nudge("v", Math.max(1 / 16, v0 + d)); refresh(); } });
  }
  return out;
}
const grabAt = (x, y) => grips().map((g) => ({ g, d: Math.hypot(g.p[0] - x, g.p[1] - y) - (g.arrow ? 10 : 0) })).filter((q) => q.d < 14).sort((a, b) => a.d - b.d).map((q) => q.g)[0] || null;
function turnBy(dx, dy) { if (S.sk) farGoal = 1; camTo = null; autoFit = 0; cam.yaw -= dx * 0.008; cam.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, cam.pitch + dy * 0.008)); dirty = true; }
function bindStage() {
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button,input,a,.ui")) return;
    stage.setPointerCapture(e.pointerId); ptr = [e.clientX, e.clientY]; const grip = e.button === 0 && grabAt(e.clientX, e.clientY); S.menu = null;
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, grip, kind: grip ? "handle" : e.button === 1 ? (e.shiftKey ? "orbit" : "pan") : e.button === 2 ? "none" : S.tool && ["rect", "circle", "line"].includes(S.tool.type) && !S.tool.edit ? "draw" : e.pointerType === "touch" ? "orbit" : S.tool ? "none" : "box", button: e.button, far: false, more: e.ctrlKey || e.metaKey };
    if (e.button === 1) e.preventDefault();
    if (document.activeElement && document.activeElement !== stage && !document.activeElement.matches(".sz,.cmd")) document.activeElement.blur();
  });
  stage.addEventListener("pointermove", (e) => {
    ptr = [e.clientX, e.clientY];
    if (!drag) { if (e.target.closest(".ui")) { if (S.hover) { S.hover = null; refresh(); } return; } if (!moveDue) { moveDue = true; requestAnimationFrame(() => moveDue && moved()); } return; }
    if (!drag.far && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    if (S.menu) { S.menu = null; refresh(); } const first = !drag.far; drag.far = true;
    if (drag.kind === "none") return; if (drag.kind === "box") { S.box = [drag.sx, drag.sy, e.clientX, e.clientY]; dirty = true; return; }
    if (drag.kind === "draw") { if (first) { const T = S.tool; if (T.type === "line" ? !T.pts.length : !T.placed) { ptr = [drag.sx, drag.sy]; moved(); if (T.type === "line") lineClick(); else place(); } } ptr = [e.clientX, e.clientY]; return moved(); }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; camTo = null; autoFit = 0;
    if (drag.kind === "handle") { if (drag.grip.begin && !S.tool) { drag.grip.begin(); drag.quick = true; } return S.tool && drag.grip.drag(e.clientX, e.clientY); }
    if (drag.kind === "pan") { const B = basis(), k = cam.dist / zoomK(); cam.t = add(add(cam.t, B.r, -dx * k), B.u, dy * k); }
    else turnBy(dx, dy);
    dirty = true;
  });
  stage.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (!d) return; if (d.kind === "box" && d.far) { const b = S.box; S.box = null; return boxPick(b, d.more); } if (d.kind === "draw" && d.far) { ptr = [e.clientX, e.clientY]; moved(); return S.tool.type === "line" ? lineClick() : commit(); }
    if (d.quick && S.tool) { const back = S.sel; commit(); if (S.tool) { cancel(true); refresh(); } return back; } if (!d.far && d.button === 2) return openMenu(e.clientX, e.clientY); if (!d.far && d.button === 0 && d.kind !== "handle") { ptr = [e.clientX, e.clientY]; moveDue = false; click(e.clientX, e.clientY, d.more); } });
  stage.addEventListener("pointercancel", () => { drag = null; S.box = null; dirty = true; });
  const turn = $("#cube"); let spin = null, spun = false; // dragging the view cube turns the view, for a laptop with no middle button
  turn.addEventListener("pointerdown", (e) => { if (e.button === 0) spin = [e.clientX, e.clientY, false]; }); addEventListener("pointermove", (e) => { if (!spin) return; const dx = e.clientX - spin[0], dy = e.clientY - spin[1]; if (!spin[2] && Math.hypot(dx, dy) < 4) return; spin = [e.clientX, e.clientY, true]; turnBy(dx, dy); });
  addEventListener("pointerup", () => { spun = !!(spin && spin[2]); spin = null; }); turn.addEventListener("click", (e) => { if (spun) { e.stopPropagation(); spun = false; } }, true);
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  stage.addEventListener("dblclick", (e) => { if (e.target.closest(".ui") || S.tool || S.sk || !S.sel) return; if (S.sel.kind === "cut") return editStep(S.sel.step); if (S.sel.part) { S.sel = { kind: "part", part: S.sel.part, at: S.sel.at }; refresh(); } });
  stage.addEventListener("auxclick", (e) => e.preventDefault());
  stage.addEventListener("wheel", (e) => { if (e.target.closest(".scroll")) return; e.preventDefault(); zoom(e.clientX, e.clientY, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); }, { passive: false });
}
/** Keys only: step through the planes and the flat faces with the arrows. */
function nextFace(by) {
  const list = [...Object.keys(PLANES).map((plane) => ({ kind: "plane", plane, p: [0, 0, 0] })), ...M.parts.filter((p) => !S.hidden.has(p.id)).flatMap((p) => p.solids.flatMap((s) => solidFaces(s).filter((f) => !f.curved).map((f) => ({ kind: "face", part: p.id, solid: s.id, face: f.id, p: at3(f.F, f.w / 2, f.h / 2) }))))];
  const i = list.findIndex((f) => S.sel && sameRef(f, S.sel));
  S.sel = list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length]; S.hover = null; S.sel.at = toScreen(S.sel.p).slice(0, 2); S.light = null; say(S.tool ? `${selWords()}. Enter draws on it.` : null); refresh();
}
function selWords(s = S.sel, m = M) {
  if (!s) return "";
  if (s.kind === "plane") return PLANE_NAMES[s.plane];
  if (s.kind === "step") return stepOf(s.id).name;
  if (s.kind === "part") return partName(s.part);
  if (s.kind === "cut") return `${partName(s.step)} in ${partName(s.part)}`;
  if (s.kind === "edge") return `${edgeName(s)} of ${partName(s.part)}, ${fmt(Math.hypot(...sub(s.b, s.a)))} long`;
  const f = findFace(m, s); return f ? `${f.name} of ${f.part.name}` : "";
}

/* ---------- 10. Drawn over the model: the sketch, its sizes, the pull handle ---------- */
const spots = {}; // where each size sits on the screen, so a page can put its box there
const pt = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
const ring3 = (F, pts) => pts.map((p) => toScreen(at3(F, ...p)));
function dim(key, a3, b3, away, gap = 30) { // a size line between two points, pushed off to one side
  const a = toScreen(a3), b = toScreen(b3), m = toScreen(add(mul(add(a3, b3), 0.5), away, 0.01));
  let o = [m[0] - toScreen(mul(add(a3, b3), 0.5))[0], m[1] - toScreen(mul(add(a3, b3), 0.5))[1]]; const k = Math.hypot(...o) || 1; return dimAt(key, a, b, [o[0] / k * gap, o[1] / k * gap]);
}
function dimAt(key, a, b, o) { // the same, already on the screen
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],    A = [a[0] + o[0], a[1] + o[1]], B = [b[0] + o[0], b[1] + o[1]], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  spots[key] = [c[0] + o[0], c[1] + o[1]];
  if (L < 3) return "";
  const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], arrow = (p, s) => `<path class="arrow" d="M${pt(p)}L${pt([p[0] + s * u[0] * 9 - u[1] * 3.2, p[1] + s * u[1] * 9 + u[0] * 3.2])}L${pt([p[0] + s * u[0] * 9 + u[1] * 3.2, p[1] + s * u[1] * 9 - u[0] * 3.2])}Z"/>`;
  return `<path class="ext" d="M${pt([a[0] + o[0] * 0.15, a[1] + o[1] * 0.15])}L${pt([a[0] + o[0] * 1.2, a[1] + o[1] * 1.2])}M${pt([b[0] + o[0] * 0.15, b[1] + o[1] * 0.15])}L${pt([b[0] + o[0] * 1.2, b[1] + o[1] * 1.2])}"/><path class="dimline" d="M${pt(A)}L${pt(B)}"/>${L > 24 ? arrow(A, 1) + arrow(B, -1) : ""}`;
}
const label = (key, text, cls = "") => { const s = spots[key]; if (!s) return ""; const w = text.length * 7.7 + 14; return `<g class="lab ${cls}"><rect x="${(s[0] - w / 2).toFixed(1)}" y="${(s[1] - 11).toFixed(1)}" width="${w}" height="22" rx="3"/><text x="${s[0].toFixed(1)}" y="${(s[1] + 4.6).toFixed(1)}">${esc(text)}</text></g>`; };
function rectDims(F, q, all) {
  const c = shapePts(q), up = F.v, r = F.u; let o = dim("w", at3(F, ...c[0]), at3(F, ...c[1]), mul(up, -1), 34) + dim("h", at3(F, ...c[1]), at3(F, ...c[2]), r, 40);
  spots.corner = toScreen(at3(F, ...c[0])); return o;
}
/** The line a size is measured on, for any size in the design. */
function sizeLine(spot, id, key, gap) {
  const s = stepOf(id, Mv.doc), k = key.split(".").pop(); if (!s || Mv.states[id].state !== "built") return "";
  if (k === "depth" && s.type === "extrude") { const p = Mv.parts.find((q) => q.solids.some((x) => x.step === id)), b = p && p.solids.find((x) => x.step === id); if (!b) return ""; const B = basis(), c = b.pts.reduce((m, q) => dot(at3(b.F, ...q), B.r) > dot(at3(b.F, ...m), B.r) ? q : m); return dim(spot, at3(b.F, ...c, b.z0), at3(b.F, ...c, b.z1), B.r, gap); }
  const pg = Mv.pageOf(s.on), q = s.type === "sketch" ? s.shapes[+key.split(".")[0]] : s; if (!pg) return ""; const F = pg.F, a = (x, y) => at3(F, x, y), dn = mul(F.v, -1), lf = mul(F.u, -1);
  if (k === "w") return dim(spot, a(q.x, q.y), a(q.x + q.w, q.y), dn, gap); if (k === "h") return dim(spot, a(q.x + q.w, q.y), a(q.x + q.w, q.y + q.h), F.u, gap + 6);
  if (k === "d") return dim(spot, a(q.x - q.d / 2, q.y), a(q.x + q.d / 2, q.y), dn, 20 + pxPer(a(q.x, q.y)) * q.d / 2);
  if (k === "x") return dim(spot, a(0, q.y), a(q.x, q.y), dn, gap + pxPer(a(0, 0)) * Math.max(0, s.type === "hole" ? q.y : 0)); if (k === "y") return dim(spot, a(q.x, 0), a(q.x, q.y), lf, gap + pxPer(a(0, 0)) * Math.max(0, s.type === "hole" ? q.x : 0));
  return "";
}
function overlay() {
  let o = ""; for (const k in spots) delete spots[k];
  const T = S.tool, sketching = S.sk, pg = sketching && sketchPage();
  const zero = pg && (() => { const l = 20 / pxPer(pg.F.o), z = toScreen(pg.F.o); return `<path class="zero" d="M${pt(toScreen(at3(pg.F, l, 0)))}L${pt(z)}L${pt(toScreen(at3(pg.F, 0, l)))}"/>`; })(); // where X and Y count from: a plain corner, never a dot
  for (const s of Mv.doc.steps) { // sketches: the open one, and any not used yet
    if (s.type !== "sketch" || Mv.states[s.id].state !== "built") continue;
    const open = s.id === S.sk, used = Mv.doc.steps.some((e) => e.sketch === s.id); if (used !== S.flip.has(s.id) && !open) continue;
    const F = Mv.pageOf(s.on).F;
    s.shapes.forEach((q, i) => { const p = ring3(F, shapePts(q)), c = closedShape(q), cls = `${shapeSizes(q) ? "loose" : "sized"}${open && !T && (S.hoverShape === i || shapesPicked().includes(i)) ? " hot" : ""}${c ? " closed" : ""}`; o += `<path class="shape ${cls}" d="M${p.map(pt).join("L")}${c ? "Z" : ""}"/>`; });
  }
  if (T && (T.type === "rect" || T.type === "circle") && pg) {
    const q = T.type === "rect" ? { kind: "rect", x: fv(T, "x"), y: fv(T, "y"), w: fv(T, "w"), h: fv(T, "h") } : { kind: "circle", x: fv(T, "x"), y: fv(T, "y"), d: fv(T, "d") };
    if (T.placed || firstTyped(T)) {
      if (T.type === "rect") o += rectDims(pg.F, q); else { o += dim("d", at3(pg.F, q.x - q.d / 2, q.y), at3(pg.F, q.x + q.d / 2, q.y), mul(pg.F.v, -1), 20 + pxPer(at3(pg.F, q.x, q.y)) * q.d / 2); spots.corner = toScreen(at3(pg.F, q.x, q.y)); }
      const at = toScreen(at3(pg.F, ...(T.edit ? [q.x, q.y] : T.start || [q.x, q.y]))); o += `<circle class="began" cx="${at[0].toFixed(1)}" cy="${at[1].toFixed(1)}" r="6"/>`;
    }
  }
  if (T && T.type === "line" && pg && T.pts.length) { const e = lineEnd(T), p = ring3(pg.F, [...T.pts, e]); o += `<path class="shape loose" d="M${p.map(pt).join("L")}"/>`; spots.len = [(p[p.length - 1][0] + p[p.length - 2][0]) / 2, (p[p.length - 1][1] + p[p.length - 2][1]) / 2 + 26]; spots.corner = p[p.length - 1]; T.pts.forEach((_, i) => { o += `<circle class="node" cx="${p[i][0]}" cy="${p[i][1]}" r="3.5"/>`; }); }
  if (T && T.at && !T.edit && (pg || T.type === "hole") && (!T.placed || T.type !== "hole")) {
    const F = pg ? pg.F : (findFace(M, T.on) || {}).F;
    if (F) { const c = toScreen(at3(F, ...T.at.p)); (T.at.guide || []).forEach((g) => { const q = toScreen(at3(F, ...g)); o += `<path class="guide" d="M${pt(q)}L${pt(c)}"/>`; });
      o += T.at.pin ? `<path class="catch" d="M${pt([c[0] - 6, c[1] - 6])}h12v12h-12z"/><text class="catchword" x="${c[0] + 12}" y="${c[1] - 12}">${T.at.snap}</text>` : `<path class="cross" d="M${pt([c[0] - 7, c[1]])}h14M${pt([c[0], c[1] - 7])}v14"/>`; }
  }
  if (T && T.type === "hole" && T.on && (T.placed || T.at || T.ready)) {
    const f = findFace(M, T.on);
    if (f) { const x = fv(T, "x"), y = fv(T, "y"), r = fv(T, "d") / 2, c = ring3(f.F, disc(x, y, r)), m = toScreen(at3(f.F, x, y));
      o += `<path class="shape sized" d="M${c.map(pt).join("L")}Z"/><path class="cross" d="M${pt([m[0] - 5, m[1]])}h10M${pt([m[0], m[1] - 5])}v10"/>`;
      if (T.placed) {
        o += dim("x", at3(f.F, 0, 0), at3(f.F, x, 0), mul(f.F.v, -1), 34) + dim("y", at3(f.F, 0, 0), at3(f.F, 0, y), mul(f.F.u, -1), 44);
        o += `<path class="guide" d="M${pt(toScreen(at3(f.F, x, 0)))}L${pt(m)}L${pt(toScreen(at3(f.F, 0, y)))}"/>`;
        const far = c.reduce((b, p) => p[0] - p[1] > b[0] - b[1] ? p : b); spots.d = [far[0] + 62, far[1] - 46]; o += `<path class="dimline" d="M${pt(far)}L${pt([spots.d[0] - 26, spots.d[1] + 8])}"/>`;
      } }
  }
  if (T && T.type === "set") o += sizeLine("v", T.id, T.key, 38);
  if (S.loose) for (const z of looseSizes(Mv, S.sk)) if (z.v !== null && !/[xy]$/.test(z.key)) o += sizeLine(`L${z.id}:${z.key}`, z.id, z.key, 38);
  for (const [e, c] of [[!T || T.type === "size" ? S.hover : null, "hov"], ...picked().map((p) => [p, "sel"])]) if (e && e.kind === "edge" && !S.sk) o += `<path class="edge7 ${c}" d="M${pt(toScreen(e.a))}L${pt(toScreen(e.b))}"/>`;
  if (T && T.type === "plane") for (const [plane, c] of planeQuads()) { const p = c.map((q) => toScreen(q)), hot = [S.hover, S.sel].some((h) => h && h.kind === "plane" && h.plane === plane), m = toScreen(mul(add(add(c[0], c[2]), sub(c[2], c[0]), 0.42), 0.5)); o += `<path class="plane${hot ? " hot" : ""}" d="M${p.map(pt).join("L")}Z"/>`; spots["plane:" + plane] = m; o += label("plane:" + plane, { ground: "Ground", front: "Front", side: "Right" }[plane], hot ? "now" : ""); }
  if (S.box) { const [a, b, c, d] = S.box; o += `<rect class="boxsel${c < a ? " touch" : ""}" x="${Math.min(a, c)}" y="${Math.min(b, d)}" width="${Math.abs(c - a)}" height="${Math.abs(d - b)}"/>`; }
  if (zero) o += zero;
  const g0 = grips(); if (P.hands) for (const g of g0) if (!g.arrow) o += `<rect class="grip" x="${(g.p[0] - 5.5).toFixed(1)}" y="${(g.p[1] - 5.5).toFixed(1)}" width="11" height="11"/>`;
  const face = !T && g0.find((g) => g.arrow), h = face ? { F: { n: face.n }, z: 1, p: face.at } : handleAt();
  if (h) {
    const F = h.F, s = Math.sign(h.z), L = 62 / pxPer(h.p), a = toScreen(h.p), t = toScreen(add(h.p, F.n, s * L)), d = [t[0] - a[0], t[1] - a[1]], k = Math.hypot(...d) || 1, u = k < 12 ? [0, -1] : [d[0] / k, d[1] / k], tip = [a[0] + u[0] * Math.max(k, 40), a[1] + u[1] * Math.max(k, 40)];
    o += `<g class="pull"><path class="stem" d="M${pt(a)}L${pt(tip)}"/><path class="head" d="M${pt([tip[0] + u[0] * 14, tip[1] + u[1] * 14])}L${pt([tip[0] - u[1] * 9, tip[1] + u[0] * 9])}L${pt([tip[0] + u[1] * 9, tip[1] - u[0] * 9])}Z"/><circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="8"/></g>`;
    spots.depth = [tip[0] + u[0] * 40, tip[1] + u[1] * 40];
  }
  if (S.light && S.light.thin) S.light.spots.forEach((s, i) => { const bad = S.light.bad ? " bad" : "", way = (l) => `M${l.map((q) => pt(toScreen(q))).join("L")}`; if (s.side) o += `<path class="edge7 near${bad}" d="${way(s.side)}"/>`; for (const g of [s.ring, s.ring2]) if (g) o += `<path class="rim${bad}" d="${way(g)}Z"/>`; if (s.to) { const a = toScreen(s.from), b = toScreen(s.to), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], w = n[1] > 0 ? -1 : 1; o += `<path class="gap${bad}" d="M${pt(a)}L${pt(b)}"/>`; spots["gap" + i] = [(a[0] + b[0]) / 2 + n[0] * w * 26, (a[1] + b[1]) / 2 + n[1] * w * 26]; o += label("gap" + i, fmt(s.v), "now" + bad); } });
  else if (S.light) for (const s of S.light.spots || []) { const c = toScreen(s.p); o += `<g class="pin ${S.light.bad ? "bad" : ""}"><circle class="case" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="16"/><circle class="pulse" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="16"/><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="4"/></g>`; }
  o += P.svg(); let under = ""; for (const m of o.matchAll(/<path class="(shape|dimline|stem|edge7|zero|cross|gap|leader|rim)\b[^"]*" d="([^"]+)"/g)) under += `<path class="case c-${m[1]}" d="${m[2]}"/>`; // a pale edge under every drawn line, so it reads on steel, wood and floor alike
  svg.innerHTML = under + o;
}

/* ---------- 11. The view cube, the size boxes and the keys ---------- */
const CUBE = [["top", [0, 0, 1], [1, 0, 0], [0, 1, 0]], ["bottom", [0, 0, -1], [-1, 0, 0], [0, 1, 0]], ["front", [0, -1, 0], [1, 0, 0], [0, 0, 1]], ["back", [0, 1, 0], [-1, 0, 0], [0, 0, 1]], ["left", [-1, 0, 0], [0, -1, 0], [0, 0, 1]], ["right", [1, 0, 0], [0, 1, 0], [0, 0, 1]]];
function cube() {
  const el = $("#cube"); if (!el) return; const B = basis(), k = 27, pr = (p) => [48 + dot(p, B.r) * k, 48 - dot(p, B.u) * k]; let o = "";
  for (const [name, n, u, v] of CUBE) {
    if (dot(n, B.e) < 0.06) continue; const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => pr(add(add(n, u, x), v, y))), m = pr(n), U = [dot(u, B.r), -dot(u, B.u)], V = [-dot(v, B.r), dot(v, B.u)];
    const t = (x, y, sx, sy) => { const a = pr(add(add(n, u, x + sx * 0.42), v, y)), b = pr(add(add(n, u, x), v, y)), d = pr(add(add(n, u, x), v, y + sy * 0.42)); return `M${pt(a)}L${pt(b)}L${pt(d)}`; };
    o += `<g data-act="look:${name}" role="button" tabindex="0" aria-label="Look from the ${name}"><path class="cf" d="M${c.map(pt).join("L")}Z"/><path class="cm" d="${t(-0.8, -0.8, 1, 1)}${t(0.8, -0.8, -1, 1)}${t(0.8, 0.8, -1, -1)}${t(-0.8, 0.8, 1, -1)}"/><text transform="matrix(${[...U, ...V, ...m].map((x) => x.toFixed(3)).join()})" y="3.6">${name[0].toUpperCase()}${name.slice(1)}</text></g>`;
  }
  const had = document.activeElement && el.contains(document.activeElement) && document.activeElement.getAttribute("data-act"); $("svg", el).innerHTML = o; if (had) { const f = $(`[data-act="${had}"]`, el); if (f) f.focus(); }
}
const sizeBox = (k, extra = "") => { const f = S.tool.fields[k]; return `<input class="sz" data-k="${k}" data-tip="size:${k}" aria-label="${esc(f.label)}, inches" autocomplete="off" spellcheck="false" ${extra}>`; };
let focusKey = "";
function syncInputs() {
  const T = S.tool;
  for (const el of document.querySelectorAll("input.sz")) {
    const f = T && T.fields[el.dataset.k]; if (!f) continue; const on = document.activeElement === el;
    if (el.value !== f.text) { el.value = f.text; if (on) el.select(); }
    el.classList.toggle("typed", f.typed); el.classList.toggle("err", !!f.err); el.setAttribute("aria-invalid", !!f.err); el.classList.toggle("now", T.active === el.dataset.k);
    if (el.dataset.grow !== undefined) el.style.width = Math.max(3, f.text.length) + 1.6 + "ch";
  }
  const key = T ? `${T.uid}:${T.placed}:${T.active}` : `none:${S.sk}:${!!S.panel}`;
  if (key !== focusKey) { focusKey = key; const el = T && document.querySelector(`input.sz[data-k="${T.active}"]`); if (el) { el.focus(); el.select(); } else if (!S.panel && !P.keepFocus) stage.focus({ preventScroll: true }); }
  else if (document.activeElement === document.body && !P.keepFocus) { const el = T && document.querySelector(`input.sz[data-k="${T.active}"]`); (el || stage).focus({ preventScroll: true }); }
}
function nextField(by) { const T = S.tool; if (!T || !T.order.length) return; if (T.type === "hole" && !T.placed && T.on) { T.placed = true; refresh(); } const shown = T.order.filter((k) => document.querySelector(`input.sz[data-k="${k}"]`)), list = shown.length ? shown : T.order; T.active = list[(list.indexOf(T.active) + by + list.length) % list.length]; refresh(); }
const KEYS = { r: "rect", l: "line", c: "circle", d: "size", e: "extrude", h: "hole", q: "pull", v: "hide", i: "measure", m: "move", f: "fillet", t: "trim", o: "offset", j: "joint", p: "project", x: "guide", a: "appearance" }; // the same letters mean the same in Fusion (Autodesk's keyboard shortcuts reference)
function keys(e) {
  const t = e.target, box = t.matches && t.matches(".sz"), typing = t.matches && t.matches("input,textarea,select") && !box, k = e.key;
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const q = k.toLowerCase();
    if (q === "z" && (!typing || t.matches(".cmd"))) { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
    if (q === "y" && !typing) { e.preventDefault(); return redo(); }
    if (q === "s") { e.preventDefault(); return act("panel", "files"); }
    if (q === "n") { e.preventDefault(); return act("new2"); }
    if (q === "k") { e.preventDefault(); return openSearch(); }
    return;
  }
  if (box) {
    if (k === "Tab") { e.preventDefault(); return nextField(e.shiftKey ? -1 : 1); }
    if (k === "Enter") { e.preventDefault(); return commit(); }
    if (k === "Escape") { e.preventDefault(); return escape(); }
    return;
  }
  if (k === "Escape" && S.help && t.closest && t.closest("#help")) return closeHelp();
  if (k === "ContextMenu" || (k === "F10" && e.shiftKey)) { e.preventDefault(); const st = t.closest && t.closest("#rule .step"); if (st) { const r = st.getBoundingClientRect(); return stepMenu(st.dataset.step, r.left, r.top); } const p = S.sel && S.sel.at || [W / 2, H / 2]; return openMenu(...p, true); }
  if (k === "Escape") { if (typing && t.blur) t.blur(); if (S.search) { S.search = null; return refresh(); } if (S.pop) return act("pop", ""); if (S.lib.on) return act("libclose"); if (S.notes) { S.notes = false; return refresh(); } return escape(); }
  if (typing || e.altKey) return;
  if ((k === "Enter" || k === " ") && t.matches && t.matches("button,[role=button],a,summary")) { if (t.matches("[role=button]:not(button)")) { e.preventDefault(); t.dispatchEvent(new MouseEvent("click", { bubbles: true })); } return; }
  const T = S.tool;
  if (k === "Enter") { e.preventDefault(); if (!T && !S.sk && S.sel && P.enter) return P.enter(); return commit(); }
  if (k.startsWith("Arrow") && (t === stage || t === document.body)) {
    e.preventDefault(); const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
    if (T && ["rect", "circle", "line", "hole"].includes(T.type) && !T.edit) { const s = e.shiftKey ? 1 : 1 / 16, p = T.at ? T.at.p : T.placed && T.start ? T.start : [0, 1].map((i) => T.fields.x ? fv(T, "xy"[i]) : 0); T.at = { p: [p[0] + d[0] * s, p[1] + d[1] * s] }; T.moved = true; follow(); return refresh(); }
    return nextFace(d[0] + d[1] > 0 ? 1 : -1);
  }
  if (k === "F1") { e.preventDefault(); return openHelp("contents"); }
  if (k === "F6") { e.preventDefault(); return go(fitTo(modelPts())); }
  if (k === "Home") return look("home");
  if ((k === "Delete" || k === "Backspace") && !T) { const id = S.sk, list = shapesPicked().length ? shapesPicked() : S.hoverShape >= 0 ? [S.hoverShape] : []; if (id) { if (!list.length) return; S.hoverShape = -1; S.shapes = null; return change(list.length > 1 ? `Delete ${list.length} shapes` : "Delete a shape", (d) => { const q = stepOf(id, d); q.shapes = q.shapes.filter((_, i) => !list.includes(i)); if (q.tie) q.tie = {}; }); } const ids = picked().map((s) => s.id || s.step || (s.kind === "part" && s.part)).filter(Boolean); if (ids.length) { S.sel = null; removeSteps(ids); } return; }
  if (/^[0-9.]$/.test(k) && T && T.active) { if ((T.type === "rect" || T.type === "circle") && !T.placed && !document.querySelector(`input.sz[data-k="${T.active}"]`)) { place(); refresh(); } const el = document.querySelector(`input.sz[data-k="${T.active}"]`); if (el) { el.focus(); el.select(); } return; }
  const low = k.toLowerCase(); if (e.shiftKey) return;
  if (P.key && P.key(low, e)) { e.preventDefault(); return; }
  if (low === "s") { e.preventDefault(); return openSearch(); }
  if (KEYS[low]) { e.preventDefault(); act("use", KEYS[low]); }
}
/** Swaps a block of the page only when its words change, and keeps the caret where it was. */
let putting = false;
function put(el, html) {
  if (!el || el._h === html) return false; const a = document.activeElement, inEl = a && el.contains(a), id = inEl && (a.id ? "#" + a.id : a.dataset.k ? `[data-k="${a.dataset.k}"]` : a.dataset.act ? `[data-act="${CSS.escape(a.dataset.act)}"]` : null), sel = inEl && a.selectionStart !== undefined && a.type !== "checkbox" && a.type !== "file" ? [a.selectionStart, a.selectionEnd] : null, val = inEl && a.value, tops = [...el.querySelectorAll(".scroll")].map((s) => s.scrollTop);
  el._h = html; el.innerHTML = html; el.querySelectorAll(".scroll").forEach((s, i) => { s.scrollTop = tops[i] || 0; });
  if (id) { const b = $(id, el); if (b) { if (b.matches("input,textarea") && val !== undefined && b.type !== "checkbox" && !b.dataset.fresh) b.value = val; putting = true; b.focus({ preventScroll: true }); putting = false; if (sel) try { b.setSelectionRange(...sel); } catch { /* not a text box */ } } }
  return true;
}
function loop(now) {
  for (const [k, goal] of [["far", farGoal], ["side", sideGoal], ["left", leftGoal]]) if (cam[k] !== goal) { // eases by feel; log for the lens so it looks even
    const s = calm ? 1 : 1 - Math.exp(-Math.min(50, now - (loop.was || now)) / 85), f = k === "far" ? [Math.log, Math.exp] : [(x) => x, (x) => x], v = f[1](f[0](cam[k]) + (f[0](goal) - f[0](cam[k])) * s); cam[k] = Math.abs(v - goal) < (k === "far" ? goal * 0.004 : 0.4) ? goal : v; dirty = true; }
  loop.was = now;
  if (camTo) { const k = Math.min(1, (now - camTo.at) / camTo.ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, a = camTo.from, b = camTo.to; cam.t = add(a.t, sub(b.t, a.t), e); for (const q of ["yaw", "pitch", "dist"]) cam[q] = a[q] + (b[q] - a[q]) * e; if (k >= 1) camTo = null; dirty = true; }
  if (dirty) { dirty = false; if (gl) draw3d(); overlay(); cube(); P.frame(); }
  if (cam.far !== farGoal || cam.side !== sideGoal || cam.left !== leftGoal) dirty = true;
  requestAnimationFrame(loop);
}
function resize() { W = innerWidth; H = innerHeight; const d = Math.min(2, devicePixelRatio || 1); canvas.width = W * d; canvas.height = H * d; svg.setAttribute("viewBox", `0 0 ${W} ${H}`); dirty = true; }
function boot() {
  stage = $("#stage"); canvas = $("canvas", stage); svg = $("#over");
  gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (gl && gl.getExtension("OES_standard_derivatives")) { prog = { tri: shader(VS, FS), line: shader(LVS, LFS), grid: shader(VS, GFS), cast: shader(CVS, CFS) }; buf = { tri: gl.createBuffer(), line: gl.createBuffer(), grid: gl.createBuffer() }; }
  else { gl = null; document.body.insertAdjacentHTML("beforeend", '<p class="nogl" role="alert">This browser has no 3D drawing (WebGL), so the parts cannot be shown. Everything else still works.</p>'); }
  bindStage(); addEventListener("resize", () => { resize(); refresh(); }); document.addEventListener("keydown", keys);
  document.addEventListener("input", (e) => { const t = e.target; if (t.matches(".sz")) setField(t.dataset.k, t.value); else if (t.dataset.on) act(t.dataset.on, t.value, t); });
  document.addEventListener("change", (e) => { const t = e.target; if (t.dataset.change) act(t.dataset.change, t.type === "checkbox" ? t.checked : t.type === "file" ? t.files[0] : t.value, t); });
  document.addEventListener("focusin", (e) => { const t = e.target; if (!putting && t.matches(".sz") && S.tool && S.tool.active !== t.dataset.k) { S.tool.active = t.dataset.k; focusKey = `${S.tool.uid}:${S.tool.placed}:${S.tool.active}`; t.select(); refresh(); } });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (!b || b.disabled) return; const i = b.dataset.act.indexOf(":"); act(i < 0 ? b.dataset.act : b.dataset.act.slice(0, i), i < 0 ? "" : b.dataset.act.slice(i + 1), b); });
  document.addEventListener("dblclick", (e) => { const b = e.target.closest("[data-dbl]"); if (b) editStep(b.dataset.dbl); });
  document.addEventListener("submit", (e) => { e.preventDefault(); const b = e.target; act(b.dataset.go, b.elements[0] && b.elements[0].value, b); });
  resize(); refresh(); requestAnimationFrame(loop);
}
