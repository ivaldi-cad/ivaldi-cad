/* ---------- 1. Sizes in words: inches, fractions, sums and sheet gauges ---------- */
const GAUGE = { 16: 0.0598, 14: 0.0747, 11: 0.1196, 7: 0.1793 };
const MATERIALS = { steel: ["Steel", 0.2836], walnut: ["Black walnut", 0.0223], "white oak": ["White oak", 0.0275], maple: ["Maple", 0.0255] };
const FARTHEST = 1000, EPS = 1e-6;
const gaugeOf = (v) => Object.keys(GAUGE).find((g) => Math.abs(GAUGE[g] - v) < 1e-5);

function parseLen(text) {
  const t = String(text).trim().toLowerCase();
  if (!t) return { err: "Type a size in inches, for example 6 or 1 1/2." };
  if (/\d\s*(mm|cm|m)\b/.test(t)) return { err: "Inches only here. 25.4 mm is 1 inch." };
  let m = t.match(/^(\d+)\s*(ga|gauge)\.?$/);
  if (m) return GAUGE[m[1]] ? { v: GAUGE[m[1]] } : { err: `${m[1]} ga is not in the sheet list. Use 16, 14, 11 or 7 ga, or type the thickness.` };
  const s = t.replace(/"|(?<![a-z])(inches|inch|in)\b\.?/g, " ").replace(/(\d+)-(\d+\/\d+)/g, "$1 $2").trim();
  const one = /^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+|\d+\.)\s*(?:ft|')?/;
  let rest = s, sum = 0, last = 0, sign = 1, any = false, op = "";
  while (rest.length) {
    m = rest.match(/^\s*([+-])/);
    if (m) { sign = m[1] === "-" ? -1 : 1; rest = rest.slice(m[0].length); }
    else if (any && (m = rest.match(/^\s*([*/])/))) { op = m[1]; rest = rest.slice(m[0].length); }
    else if (any) return { err: `"${text}" is not a size. Try 6, 6.5, 6 1/2, 6 + 1/2 or 2*3.` };
    m = rest.match(one);
    if (!m) return { err: `"${text}" is not a size. Try 6, 6.5, 6 1/2 or 11 ga.` };
    const n = m[1].trim().split(/\s+/).reduce((a, p) => a + (p.includes("/") ? p.split("/")[0] / p.split("/")[1] : +p), 0);
    if (!isFinite(n) || (op === "/" && !n)) return { err: `"${text}" divides by zero.` };
    const v = sign * n * (/(ft|')$/.test(m[0].trim()) ? 12 : 1); if (op) { sum -= last; last = op === "*" ? last * v : last / v; } else last = v;
    sum += last; op = ""; sign = 1; any = true; rest = rest.slice(m[0].length).trimStart();
  }
  if (Math.abs(sum) > FARTHEST) return { err: `${fmt(sum)} in is past the ${FARTHEST} in limit.` };
  return { v: sum };
}
function fmt(v) {
  const s = v < -EPS ? "-" : "", a = Math.abs(v), n = Math.round(a * 16);
  if (Math.abs(a * 16 - n) > 1e-4) return s + String(+a.toFixed(4));
  const w = Math.floor(n / 16); let f = n % 16, d = 16;
  if (!f) return s + w;
  while (f % 2 === 0) { f /= 2; d /= 2; }
  return s + (w ? w + " " : "") + f + "/" + d;
}
const fmtT = (v) => gaugeOf(v) ? `${gaugeOf(v)} ga` : fmt(v);
const lb = (v) => v.toFixed(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- 2. Vectors, frames and flat shapes ---------- */
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
// A frame is a flat page in the room: o its zero, u across, v up the page, n out of it.
const at3 = (F, x, y, z = 0) => add(add(add(F.o, F.u, x), F.v, y), F.n, z);
const to2 = (F, p) => { const d = sub(p, F.o); return [dot(d, F.u), dot(d, F.v), dot(d, F.n)]; };
const PLANES = {
  ground: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] },
  front: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0] },
  side: { o: [0, 0, 0], u: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0] },
};
const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const ccw = (p) => area(p) < 0 ? p.slice().reverse() : p;
const bbox = (p) => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
const inside = (p, q) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
const segDist = (a, b, q) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); };
const edgeDist = (p, q) => Math.min(...p.map((a, i) => segDist(a, p[(i + 1) % p.length], q)));
const segCross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9; };
const apart = (p, q) => { const a = bbox(p), b = bbox(q); return a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]; };
const polyCross = (p, q) => !apart(p, q) && p.some((a, i) => q.some((c, j) => segCross(a, p[(i + 1) % p.length], c, q[(j + 1) % q.length])));
const SEG = 64;
const disc = (x, y, r) => Array.from({ length: SEG }, (_, i) => [x + r * Math.cos(i / SEG * 2 * Math.PI), y + r * Math.sin(i / SEG * 2 * Math.PI)]);
/** Is a cut's outline on the face, off it, or over its edge? */
function where(cut, face) {
  if (cut.round && !face.round) {
    const c = [cut.round[0], cut.round[1]], r = cut.round[2], d = edgeDist(face.pts, c), i = inside(face.pts, c);
    return i && d >= r - 1e-6 ? "on" : !i && d >= r - 1e-6 ? "off" : "over";
  }
  if (cut.round && face.round) {
    const d = Math.hypot(cut.round[0] - face.round[0], cut.round[1] - face.round[1]);
    return d + cut.round[2] <= face.round[2] + 1e-6 ? "on" : d >= cut.round[2] + face.round[2] - 1e-6 ? "off" : "over";
  }
  const on = cut.pts.map((q) => inside(face.pts, q) || edgeDist(face.pts, q) < 1e-6);
  if (on.every(Boolean) && !polyCross(cut.pts, face.pts)) return "on";
  return on.some(Boolean) || polyCross(cut.pts, face.pts) || face.pts.some((q) => inside(cut.pts, q)) ? "over" : "off";
}
/** Cuts a flat outline with holes into triangles (ear clipping, each hole joined to the outline by a bridge). */
const cutUp = new Map(); // a face that did not change is not cut up again
function triangles(outer, holes) {
  const key = JSON.stringify([outer, holes]), had = cutUp.get(key); if (had) return had;
  if (cutUp.size > 400) cutUp.clear(); const t = earClip(outer, holes); cutUp.set(key, t); return t;
}
function earClip(outer, holes) {
  let P = ccw(outer).slice();
  const H = holes.map((h) => ccw(h).slice().reverse()).sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  H.forEach((h, hi) => {
    const k = h.reduce((b, p, i) => p[0] > h[b][0] ? i : b, 0), q = h[k];
    const walls = [P, ...H.slice(hi)];
    const order = P.map((p, i) => [Math.hypot(p[0] - q[0], p[1] - q[1]), i]).sort((a, b) => a[0] - b[0]);
    const free = order.find(([, i]) => !walls.some((w) => w.some((a, j) => segCross(q, P[i], a, w[(j + 1) % w.length]) || (Math.hypot(a[0] - q[0], a[1] - q[1]) > 1e-9 && Math.hypot(a[0] - P[i][0], a[1] - P[i][1]) > 1e-9 && edgeDist([q, P[i]], a) < 1e-9)))) || order[0];
    const i = free[1];
    P = [...P.slice(0, i + 1), ...h.slice(k), ...h.slice(0, k + 1), ...P.slice(i)];
  });
  const out = [], idx = P.map((_, i) => i);
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = idx.length * idx.length;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = P[idx[(i + idx.length - 1) % idx.length]], b = P[idx[i]], c = P[idx[(i + 1) % idx.length]];
      if (turn(a, b, c) <= 1e-12) continue;
      const hit = idx.some((j) => { const p = P[j]; if ([a, b, c].some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 1e-9)) return false; return turn(a, b, p) >= -1e-12 && turn(b, c, p) >= -1e-12 && turn(c, a, p) >= -1e-12; });
      if (hit) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) idx.splice(0, 1);
  }
  if (idx.length === 3) out.push(idx.map((i) => P[i]));
  return out;
}

/* ---------- 3. The model: a list of steps, built from the top every time ---------- */
// Steps: sketch {on, shapes}, extrude {sketch, depth, op, mat}, hole {on, x, y, d, depth, below}. A sketch is on
// "ground", "front", "side" or a face {part, solid, face}. X and Y on a face are from its lower left corner.
const shapePts = (s) => s.kind === "rect" ? [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]] : s.kind === "circle" ? disc(s.x, s.y, s.d / 2) : s.pts;
const closedShape = (s) => s.kind !== "line" || s.closed;
const profile = (s) => ({ pts: ccw(shapePts(s)), round: s.kind === "circle" ? [s.x, s.y, s.d / 2] : null });
const profArea = (p) => p.round ? Math.PI * p.round[2] ** 2 : Math.abs(area(p.pts));
// A size nobody typed is loose. Where a shape or hole sits is its place, counted on its own: set or not set.
const shapeSizes = (s) => s.kind === "rect" ? (s.set.w ? 0 : 1) + (s.set.h ? 0 : 1) : s.kind === "circle" ? (s.set.d ? 0 : 1) : s.set.at ? 0 : s.loose;
const shapePlace = (s) => s.kind !== "line" && !s.set.at && !s.set.left ? 1 : 0, shapeLoose = (s) => shapeSizes(s) + shapePlace(s);
const looseIn = (s) => s.type === "sketch" ? [s.shapes.reduce((n, q) => n + shapeSizes(q), 0), s.shapes.reduce((n, q) => n + shapePlace(q), 0)] : s.type === "hole" ? [0, (s.set.x && s.set.y) || s.set.left ? 0 : 1] : [0, 0];
const stepLoose = (s) => { const [a, b] = looseIn(s); return a + b; };
const looseWords = ([sizes]) => sizes ? `${plural(sizes, "size")} loose` : "";
/** What a shape or hole placed by eye could be tied to. It is a choice, never a fault. */
const tieTo = (s, doc) => typeof s.on === "string" ? "zero" : (doc.steps.find((q) => q.id === own(s.on.part)) || {}).name || "the part", placeWords = (s, doc) => looseIn(s)[1] ? `not tied to ${tieTo(s, doc)}` : "";
const stepWords = (s, doc) => [looseWords(looseIn(s)), placeWords(s, doc)].filter(Boolean).join(", ");
const DIRS = [["Top", [0, 0, 1]], ["Bottom", [0, 0, -1]], ["Front", [0, -1, 0]], ["Back", [0, 1, 0]], ["Left", [-1, 0, 0]], ["Right", [1, 0, 0]]];
const edgeName = (e) => { const w = [e.na, e.nb].map(sideName).map((s) => s === "Leaning side" ? "Side" : s); return `${w[0]} ${w[1].toLowerCase()} edge`; };
const sideName = (n) => (DIRS.find(([, d]) => dot(d, n) > 0.999) || ["Leaning side"])[0];

/** The page a face makes, seen from outside: up is up, and zero is its lower left corner. */
function facePage(pts3, n) {
  const flat = Math.abs(n[2]) > 0.999, v = flat ? [0, 1, 0] : norm(sub([0, 0, 1], mul(n, n[2]))), u = cross(v, n);
  const F = { o: pts3[0], u, v, n }, b = bbox(pts3.map((p) => to2(F, p)));
  F.o = at3(F, b[0], b[1]);
  return { F, w: b[2] - b[0], h: b[3] - b[1] };
}
/** Every face of a solid: its page, its outline and the mouths of the cuts that open on it. */
function solidFaces(s) {
  if (s._faces) return s._faces;
  const cap = (z, n) => s.pts.map((p) => at3(s.F, p[0], p[1], z));
  const raw = [["end", cap(s.z1), s.F.n], ["start", cap(s.z0), mul(s.F.n, -1)]];
  s.pts.forEach((p, i) => {
    const q = s.pts[(i + 1) % s.pts.length], t = [q[0] - p[0], q[1] - p[1]], k = Math.hypot(...t) || 1;
    raw.push(["s" + i, [at3(s.F, ...p, s.z0), at3(s.F, ...q, s.z0), at3(s.F, ...q, s.z1), at3(s.F, ...p, s.z1)], norm(add(mul(s.F.u, t[1] / k), mul(s.F.v, -t[0] / k)))]);
  });
  return (s._faces = raw.map(([id, pts3, n]) => {
    const { F, w, h } = facePage(pts3, n), pts = ccw(pts3.map((p) => to2(F, p).slice(0, 2)));
    const cap = id === "end" || id === "start";
    const round = cap && s.round ? [w / 2, h / 2, s.round[2]] : null;
    return { id, F, w, h, pts, round, n, curved: !cap && !!s.round, name: s.round && !cap ? "Round side" : sideName(n), size: Math.abs(area(pts)) };
  }));
}
/** The cuts whose mouth is on this face, from either end. */
const mouths = (s, f) => f.curved ? [] : s.cuts.filter((c) => Math.abs(dot(c.page.n, f.n)) > 0.999 && (Math.abs(dot(sub(c.page.o, f.F.o), f.n)) < 1e-5 || (!c.blind && Math.abs(dot(sub(at3(c.page, 0, 0, -c.len), f.F.o), f.n)) < 1e-5)));
/** A drill or a pocket going into a solid along -n: the face it enters and how thick the solid is there. */
function entry(s, n) {
  const faces = solidFaces(s), f = faces.find((g) => dot(g.n, n) > 0.999 && !g.curved);
  if (!f) return null;
  if (f.id[0] === "s" && s.pts.length !== 4) return null;
  const b = faces.find((g) => dot(g.n, n) < -0.999);
  return b ? { f, thick: dot(sub(f.F.o, b.F.o), n) } : null;
}

/** Sizes that follow another size: { "0.w": [step, key, times, plus] }. Set before anything is built, so every part agrees. */
const partKey = (s, key) => { if (!s) return null; const [i, k] = key.includes(".") ? key.split(".") : [null, key], o = i === null ? s : (s.shapes || [])[+i]; return o && ["w", "h", "d", "x", "y", "depth"].includes(k) && typeof o[k] === "number" ? [o, k] : null; };
function settle(doc) {
  for (let pass = 0; pass < 3; pass++) for (const s of doc.steps) for (const key in s.tie || {}) { const [id, from, times, plus] = s.tie[key], a = partKey(s, key), b = partKey(doc.steps.find((q) => q.id === id), from); if (a && b) a[0][a[1]] = +(b[0][b[1]] * times + plus).toFixed(6); }
}
const built = new WeakMap(); // a design never changes once it is kept, so it is worked out once
function build(doc) { let m = built.get(doc); if (!m) built.set(doc, (m = buildAll(doc))); return m; }
function buildAll(doc) {
  settle(doc);
  const parts = [], states = {}, sketches = {}, last = doc.marker ?? doc.steps.length;
  const partOf = (id) => parts.find((p) => p.id === id || p.ids.includes(id));
  const nameOf = (id) => (doc.steps.find((s) => s.id === own(id)) || {}).name || "that part";
  const pageOf = (on) => {
    if (typeof on === "string") return { F: PLANES[on], label: { ground: "Ground", front: "Front plane", side: "Right plane" }[on] };
    const p = partOf(on.part), s = p && p.solids.find((q) => q.id === on.solid), f = s && solidFaces(s).find((g) => g.id === on.face);
    return f ? { F: f.F, face: f, part: p, solid: s, label: `${f.name} of ${p.name}` } : null;
  };
  /** Puts one cut through the solids of a part. Returns what it met, or the reason it cannot be made. */
  const cutInto = (part, F, prof, depth, step, base) => {
    const met = [];
    for (const s of part.solids) {
      const e = entry(s, F.n);
      if (!e) return { why: `${step.name} meets a rounded or leaning side of ${part.name}, and this mock-up only cuts square ones.` };
      const start = -dot(sub(e.f.F.o, F.o), F.n); // how far below the start page this solid begins
      if (start < -1e-6 && base) continue;
      const move = (q) => to2(e.f.F, at3(F, q[0], q[1])).slice(0, 2);
      const c = { pts: ccw(prof.pts.map(move)), round: prof.round ? [...move(prof.round), prof.round[2]] : null };
      const w = where(c, e.f);
      if (w === "off") continue;
      if (w === "over") return { why: null, over: true, f: e.f };
      const left = depth === "through" ? e.thick : Math.min(e.thick, depth - start);
      if (left <= EPS) continue;
      const cut = { ...c, page: e.f.F, len: left, blind: left < e.thick - 1e-6, step: step.id, name: step.name, area: profArea(c) };
      const clash = s.cuts.find((k) => Math.abs(dot(k.page.n, F.n)) > 0.999 ? meets(k, cut) : boxesMeet(k, cut));
      if (clash) return { why: `${step.name} runs into ${clash.name} in ${part.name}. This mock-up cannot weigh two cuts that meet.` };
      met.push([s, cut]);
    }
    met.forEach(([s, c]) => { s.cuts.push(c); });
    return { met, len: met.reduce((n, [, c]) => n + c.len, 0), blind: met.some(([, c]) => c.blind) };
  };
  /** Takes a whole face back into its solid. Cuts that came through that face get shorter with it. */
  const cutBack = (part, s, f, d, step) => {
    const e = entry(s, f.n); if (!e) return "This mock-up only cuts back square parts.";
    if (d === "through" || d >= e.thick - 1e-6) return `${step.name} would take all of ${part.name} away.`;
    const keep = [];
    for (const c of s.cuts) {
      const way = dot(c.page.n, f.n);
      if (way > 0.999) { if (c.len > d + EPS) keep.push({ ...c, len: c.len - d, page: { ...c.page, o: add(c.page.o, f.n, -d) } }); }
      else if (way < -0.999) keep.push(c.blind && c.len < e.thick - d - EPS ? c : { ...c, len: e.thick - d, blind: false });
      else if (Math.abs(way) > 0.001 || c.pts.some((q) => dot(sub(at3(c.page, ...q), f.F.o), f.n) > -d - 1e-6)) return `${step.name} runs into ${c.name} in ${part.name}.`;
      else keep.push(c);
    }
    s.cuts = keep; if (f.id === "end") s.z1 -= d; else if (f.id === "start") s.z0 += d;
    else { const i = +f.id.slice(1), n = [dot(f.n, s.F.u), dot(f.n, s.F.v)]; s.pts = s.pts.map((p, k) => k === i || k === (i + 1) % s.pts.length ? [p[0] - n[0] * d, p[1] - n[1] * d] : p); }
    s._faces = null; (s.trim = s.trim || {})[f.id] = step.id; return "";
  };
  doc.steps.forEach((step, i) => {
    const st = states[step.id] = { state: "built" };
    if (i >= last) { st.state = "later"; return; }
    if (step.off) { st.state = "off"; return; }
    const broke = (why, fix, edit = [], root) => Object.assign(st, { state: "broken", why, fix, edit, root: root || step.id });
    if (step.type === "sketch") {
      const pg = pageOf(step.on);
      if (!pg) return broke(`${step.name} was drawn on ${step.onName}, and that face is not there any more.`, `Bring the part back, or delete ${step.name}.`, [step.on.part]);
      if (pg.face && pg.face.curved) return broke(`${step.name} is on a round side.`, "Pick a flat face.");
      sketches[step.id] = { step, F: pg.F, page: pg }; st.page = pg;
      return;
    }
    if (step.type === "extrude") {
      const sk = step.on ? { page: pageOf(step.on) } : sketches[step.sketch], name = step.on ? step.onName : nameOf(step.sketch), outer = [];
      if (step.on) { // pulled straight from a face: the face is the shape, holes and all, and it follows the part
        const pg = sk.page, was = nameOf(step.on.part); if (!pg) return broke(`${step.name} was pulled from ${step.onName}, and that face is not there any more.`, `Bring ${was} back, or delete ${step.name}.`, [step.on.part], (states[own(step.on.part)] || {}).root);
        const f = pg.face, move = (c, q) => to2(f.F, at3(c.page, q[0], q[1])).slice(0, 2); if (f.curved) return broke(`${step.name} is on a round side.`, "Pick a flat face.");
        st.page = pg; sk.F = f.F; outer.push({ pts: f.pts, round: f.round, s: { kind: f.round ? "circle" : f.pts.length === 4 ? "rect" : "face" }, inner: mouths(pg.solid, f).map((c) => ({ pts: c.pts.map((q) => move(c, q)), round: c.round ? [...move(c, c.round), c.round[2]] : null, step: c.step, name: c.name, opening: c.opening })) });
        if (step.op === "cut") { const why = cutBack(pg.part, pg.solid, f, step.depth === "through" ? step.depth : Math.abs(step.depth), step); if (why) return broke(why, "Type a smaller depth, or choose another face.", [step.id]); pg.part.ids.push(step.id); st.part = pg.part; st.says = `Cuts ${pg.part.name} back by ${fmtT(Math.abs(step.depth))}.`; return; }
      } else {
      if (!sk) return broke(`${step.name} waits on ${name}, which did not build.`, `Fix ${name} first.`, [step.sketch], (states[step.sketch] || {}).root);
      const shapes = sk.step.shapes.filter(closedShape);
      if (!shapes.length) return broke(`${name} has no closed shape, so there is nothing to extrude.`, `Draw a rectangle or a circle in ${name}, or close its lines.`, [step.sketch]);
      const pr = shapes.map((s) => ({ ...profile(s), s })).sort((a, b) => profArea(b) - profArea(a));
      for (const p of pr) {
        const hit = pr.find((q) => q !== p && polyCross(p.pts, q.pts));
        if (hit) return broke(`Two shapes in ${name} cross each other.`, "Keep them apart, or put one fully inside the other.", [step.sketch]);
        const home = outer.find((o) => where(p, o) === "on");
        if (home) home.inner.push(p); else outer.push({ ...p, inner: [] });
      }
      }
      if (step.op === "cut") {
        const on = sk.page.part;
        if (!on) return broke(`${step.name} cuts, but ${name} is not on a part.`, "Draw the cut on a face of the part.", [step.sketch]);
        let len = 0;
        for (const o of outer) {
          const r = cutInto(on, sk.F, o, step.depth, step, true);
          if (r.why) return broke(r.why, "Move one of them.", [step.sketch]);
          if (r.over || !r.met.length) return broke(`${step.name} reaches past the edge of ${on.name}.`, "Keep the whole shape on the face. Open-sided cuts are not in this mock-up.", [step.sketch]);
          len = Math.max(len, r.len);
        }
        on.ids.push(step.id); st.part = on; st.says = `Cuts ${on.name}, ${fmtT(len)} in deep.`;
        return;
      }
      const z = [Math.min(0, step.depth), Math.max(0, step.depth)];
      const F = step.depth < 0 ? { ...sk.F, u: mul(sk.F.u, -1), n: mul(sk.F.n, -1) } : sk.F; // the far end is always "end"
      const flip = (p) => step.depth < 0 ? [-p[0], p[1]] : p;
      const solids = outer.map((o, k) => {
        const s = { id: step.id + "." + k, step: step.id, sketch: step.sketch || null, shape: o.s, shapeAt: step.on ? 0 : sk.step.shapes.indexOf(o.s), F, pts: step.depth < 0 ? ccw(o.pts.map(flip)) : o.pts, round: o.round ? [...flip(o.round), o.round[2]] : null, z0: 0, z1: z[1] - z[0], cuts: [] };
        o.inner.forEach((p) => {
          const f = solidFaces(s)[0], m = (q) => to2(f.F, at3(F, ...flip(q), s.z1)).slice(0, 2);
          s.cuts.push({ pts: ccw(p.pts.map(m)), round: p.round ? [...m(p.round), p.round[2]] : null, page: f.F, len: s.z1, blind: false, step: p.step || step.sketch, name: p.name || name, area: profArea(p), opening: p.step ? p.opening : true });
        });
        s._faces = null;
        return s;
      });
      if (step.op === "join") {
        const on = sk.page.part;
        if (!on) return broke(`${step.name} joins, but ${name} is not on a part.`, "Draw it on a face of the part, or make it a new part.", [step.sketch]);
        on.solids.push(...solids); on.ids.push(step.id); st.part = on; st.says = `Adds to ${on.name}.`;
        return;
      }
      solids.forEach((s, k) => parts.push({ id: k ? `${step.id}.${k}` : step.id, ids: [step.id], name: solids.length > 1 ? `${step.name} ${k + 1}` : step.name, mat: step.mat, solids: [s] })); // shapes that stand apart are parts of their own
      st.part = parts[parts.length - solids.length]; st.says = solids.length > 1 ? `${solids.length} new parts, ${fmtT(Math.abs(step.depth))} long.` : `A new part, ${fmtT(Math.abs(step.depth))} thick.`;
      return;
    }
    // A hole.
    const pg = pageOf(step.on), was = nameOf(step.on.part);
    if (!pg) return broke(`${step.name} was drilled in ${was}, and ${was} is not there.`, `Bring ${was} back, or delete ${step.name}.`, [step.on.part], (states[own(step.on.part)] || {}).root);
    if (pg.face.curved) return broke(`${step.name} is on a round side.`, "Pick a flat face.");
    const r = step.d / 2, hole = { pts: disc(step.x, step.y, r), round: [step.x, step.y, r] }, w = where(hole, pg.face), f = pg.face;
    const home = doc.steps.find((s) => s.id === own((partOf(step.on.part) || {}).id)), skId = home && home.sketch;
    if (w !== "on") {
      const wide = step.x + r > f.w + EPS, deep = step.y + r > f.h + EPS;
      const near = [];
      if (wide) near.push(`its centre is ${fmt(step.x)} from the left edge and the face is only ${fmt(f.w)} wide`);
      if (deep) near.push(`its centre is ${fmt(step.y)} up and the face is only ${fmt(f.h)} tall`);
      if (!near.length) near.push(`its centre is at ${fmt(step.x)}, ${fmt(step.y)}, measured from the lower left corner`);
      const room = f.w >= step.d && f.h >= step.d ? `Move it to X ${fmt(r)} to ${fmt(f.w - r)} and Y ${fmt(r)} to ${fmt(f.h - r)}` : `Use a smaller hole`;
      const grow = [wide && `at least ${fmt(step.x + r)} wide`, deep && `at least ${fmt(step.y + r)} the other way`].filter(Boolean).join(" and ");
      return broke(`${step.name} is ${w === "off" ? "off" : "over the edge of"} ${pg.part.name}: ${near.join(", and ")}.`, room + (grow ? `, or make ${pg.part.name} ${grow}.` : "."), [step.id, skId]);
    }
    const made = cutInto(pg.part, f.F, hole, step.depth, step, true);
    if (made.why || made.over) return broke(made.why || `${step.name} breaks out of the side of ${pg.part.name}.`, "Move the hole.", [step.id]);
    // What is under it: say it, and cut it only when asked.
    const under = [], missed = [];
    if (!made.blind) for (const p of parts) {
      if (p === pg.part) continue;
      const hits = p.solids.map((s) => { const e = entry(s, f.n); if (!e) return null; const start = -dot(sub(e.f.F.o, f.F.o), f.n); if (start < -1e-6) return null; const c = to2(e.f.F, at3(f.F, step.x, step.y)); return { w: where({ pts: disc(c[0], c[1], r), round: [c[0], c[1], r] }, e.f), start }; }).filter((h) => h && h.w !== "off");
      if (hits.length) under.push([p, hits]); else missed.push(p);
    }
    const names = [pg.part.name]; let deep = made.len;
    if (step.below && step.depth === "through") for (const [p] of under) {
      const c = cutInto(p, f.F, hole, "through", step, true);
      if (c.why || c.over) return broke(c.why || `${step.name} would break out of the edge of ${p.name}.`, `Move the hole in from the edge, or cut ${pg.part.name} only.`, [step.id]);
      p.ids.push(step.id); names.push(p.name); deep += c.len;
    }
    pg.part.ids.push(step.id);
    const kept = step.below ? [] : under.map(([p]) => p.name);
    st.part = pg.part; st.under = under.map(([p]) => p.name);
    st.says = made.blind ? `Cuts ${pg.part.name}, ${fmt(made.len)} deep. It does not come out the other side.`
      : `Cuts ${names.join(" and ")}, right through ${fmt(deep)} in.` + (kept.length ? ` ${kept.join(" and ")} is under it and is not cut.` : names.length > 1 ? "" : missed.length ? ` It misses ${missed.length > 2 ? plural(missed.length, "other part") : missed.map((p) => p.name).join(" and ")}.` : "");
  });
  for (const p of parts) {
    p.vol = p.solids.reduce((n, s) => n + profArea(s) * (s.z1 - s.z0) - s.cuts.reduce((m, c) => m + c.area * c.len, 0), 0);
    p.lb = p.vol * MATERIALS[p.mat][1];
    const F = p.solids[0].F, all = p.solids.flatMap((s) => s.pts.flatMap((q) => [at3(s.F, ...q, s.z0), at3(s.F, ...q, s.z1)]));
    const q = all.map((x) => to2(F, x)), span = (k) => Math.max(...q.map((x) => x[k])) - Math.min(...q.map((x) => x[k]));
    p.t = span(2); p.size = [Math.max(span(0), span(1)), Math.min(span(0), span(1))];
    p.round = p.solids.length === 1 && !!p.solids[0].round;
    p.words = (p.round ? `${fmt(p.size[0])} dia` : `${fmt(p.size[0])} x ${fmt(p.size[1])}`) + ` x ${fmtT(p.t)}`;
    p.pts = all; p.tube = tubeOf(p); if (p.tube) p.words = `${fmt(p.tube.a)}${p.tube.a === p.tube.b ? " sq" : ` x ${fmt(p.tube.b)}`} tube x ${fmt(p.tube.len)}`;
    p.holes = [...new Set(p.solids.flatMap((s) => s.cuts.map((c) => c.step)))].map((id) => doc.steps.find((s) => s.id === id));
  }
  const broken = doc.steps.filter((s) => states[s.id].state === "broken").map((s) => ({ step: s, ...states[s.id] }));
  const looseOf = doc.steps.filter((s) => states[s.id].state === "built").reduce((n, s) => { const l = looseIn(s); return [n[0] + l[0], n[1] + l[1]]; }, [0, 0]), loose = looseOf[0] + looseOf[1];
  return { doc, parts, states, broken, loose, looseOf, lb: parts.reduce((n, p) => n + p.lb, 0), pageOf };
}
/** A four sided bar with one even wall all round is tube, and the shop buys it by the size outside. */
function tubeOf(p) {
  const s = p.solids[0], c = s.cuts.filter((q) => q.opening); if (p.solids.length > 1 || s.shape.kind !== "rect" || c.length !== 1 || c[0].pts.length !== 4) return null;
  const o = bbox(s.pts), i = bbox(c[0].pts), a = +(o[2] - o[0]).toFixed(6), b = +(o[3] - o[1]).toFixed(6), wall = (a - (i[2] - i[0])) / 2; return Math.abs((b - (i[3] - i[1])) / 2 - wall) < 1e-4 ? { a: Math.max(a, b), b: Math.min(a, b), wall, len: s.z1 - s.z0 } : null;
}
function meets(a, b) { // two cuts from the same or the opposite side
  const q = b.pts.map((p) => to2(a.page, at3(b.page, ...p)).slice(0, 2)), depth = Math.abs(dot(sub(a.page.o, b.page.o), a.page.n));
  if (dot(a.page.n, b.page.n) < 0 && a.len + b.len <= depth - 1e-6) return false;
  return polyCross(a.pts, q) || inside(a.pts, q[0]) || inside(q, a.pts[0]);
}
function boxesMeet(a, b) {
  const box = (c) => { const p = c.pts.flatMap((q) => [at3(c.page, ...q), at3(c.page, ...q, -c.len)]); return [0, 1, 2].map((k) => [Math.min(...p.map((x) => x[k])), Math.max(...p.map((x) => x[k]))]); };
  const A = box(a), B = box(b);
  return A.every(([lo, hi], k) => lo < B[k][1] - EPS && B[k][0] < hi - EPS);
}

/** The cut list, worked out from the built parts and nothing else. Parts that match in every way share a line. */
function cutList(m) {
  const rows = [];
  for (const p of m.parts) {
    const cuts = p.holes.filter((s) => !(p.tube && s.type === "sketch")).map((s) => s.type === "hole" ? `${fmt(s.d)} hole${s.depth === "through" ? "" : `, ${fmt(s.depth)} deep`}` : s.type === "extrude" ? "cut-out" : "opening");
    const key = [p.name.replace(/ \d+$/, ""), p.words, p.mat, p.lb.toFixed(5), cuts.join()].join("|"), same = rows.find((r) => r.key === key);
    const bad = m.broken.some((b) => b.step.on && b.step.on.part === p.id);
    if (same) { same.qty++; same.lb += p.lb; same.ids.push(p.id); same.bad = same.bad || bad; } else rows.push({ key, ids: [p.id], name: p.name, step: p.ids[0], t: p.t, tube: p.tube, words: p.words, mat: MATERIALS[p.mat][0], qty: 1, lb: p.lb, cuts: [...new Set(cuts)].map((c) => { const n = cuts.filter((q) => q === c).length; return n > 1 ? `${n} x ${c}` : c; }).join(", "), bad });
  }
  for (const r of rows) if (r.qty > 1) r.name = r.name.replace(/ \d+$/, "");
  return { rows, lb: m.lb, good: !m.broken.length && rows.length > 0, broken: m.broken, loose: m.loose, looseOf: m.looseOf, parts: m.parts.length };
}
/** What was checked, and in plain words what was not. */
function checks(m) {
  const n = m.doc.steps.filter((s) => !["off", "later"].includes(m.states[s.id].state)).length;
  return [
    { name: "Every step builds", state: !n ? "none" : m.broken.length ? "fail" : "pass", says: !n ? "Nothing to check yet." : m.broken.length ? m.broken.map((b) => b.why).join(" ") : `${plural(n, "step")} built.` },
    { name: "Holes and cuts stay on their part", state: !n ? "none" : m.broken.some((b) => b.step.type === "hole" || b.step.op === "cut") ? "fail" : "pass", says: "Checked each time a size changes." },
    { name: "Every sketch is fully sized", state: !n ? "none" : m.looseOf[0] ? "fail" : "pass", says: m.looseOf[0] ? `Still open: ${looseWords(m.looseOf)}.` : "Every size is set." },
    { name: "Parts that overlap", state: "not", says: "Not checked in this mock-up." },
    { name: "House rules", state: "not", says: "Not checked in this mock-up. The real program checks them on every change." },
    { name: "Laser and bend limits", state: "not", says: "Not checked in this mock-up." },
  ];
}

/* ---------- 4. Words for steps, faces and sizes ---------- */
const own = (id) => String(id).split(".")[0]; // part 3.1 is the second part step 3 made
const stepOf = (id, doc = S.doc) => doc.steps.find((s) => s.id === own(id));
const baseName = (doc, sk) => { const e = doc.steps.find((s) => s.type === "extrude" && s.sketch === sk.id); return e ? e.name : sk.name; };
const isTube = (id, m = Mv) => m.parts.some((p) => p.tube && p.ids[0] === id);
function describe(step) {
  if (step.type === "sketch") return step.shapes.length ? step.shapes.map(shapeWords).join(", ") : "empty";
  if (step.type === "extrude") return step.op === "cut" ? `cut ${step.depth === "through" ? "through" : fmt(step.depth)}` : `${fmtT(step.depth)} ${step.op === "join" ? "joined" : isTube(step.id) ? "long" : "thick"}`;
  return `${fmt(step.d)} at ${fmt(step.x)}, ${fmt(step.y)}`;
}
const shapeWords = (s) => s.kind === "rect" ? `${fmt(s.w)} x ${fmt(s.h)}` : s.kind === "circle" ? `${fmt(s.d)} dia` : `${plural(s.closed ? s.pts.length : s.pts.length - 1, "line")}`;
const onFlat = (on, m) => { const pg = m.pageOf(on); return !pg || Math.abs(pg.F.n[2]) > 0.9; };
/** Every size in the design by a name a person would use: "Block width". */
function sizesOf(doc, m = build(doc)) {
  const out = [];
  for (const s of doc.steps) {
    if (s.type === "sketch") s.shapes.forEach((q, i) => {
      const b = baseName(doc, s) + (i ? ` shape ${i + 1}` : "");
      if (q.kind === "rect") out.push([s.id, `${i}.w`, `${b} width`, q.w], [s.id, `${i}.h`, `${b} ${onFlat(s.on, m) ? "depth" : "height"}`, q.h]);
      if (q.kind === "circle") out.push([s.id, `${i}.d`, `${b} diameter`, q.d]);
      if (q.kind !== "line") out.push([s.id, `${i}.x`, `${b} X`, q.x], [s.id, `${i}.y`, `${b} Y`, q.y]);
    });
    if (s.type === "extrude" && s.depth !== "through") out.push([s.id, "depth", `${s.name} ${isTube(s.id, m) ? "length" : "thickness"}`, s.depth]);
    if (s.type === "hole") { out.push([s.id, "d", `${s.name} size`, s.d], [s.id, "x", `${s.name} X`, s.x], [s.id, "y", `${s.name} Y`, s.y]); if (s.depth !== "through") out.push([s.id, "depth", `${s.name} deep`, s.depth]); }
  }
  return out.map(([id, key, name, v]) => ({ id, key, name, v }));
}
/** The sizes nobody has typed or fixed yet, by the same names. A drawn line counts its own. */
function looseSizes(m, only) {
  const all = sizesOf(m.doc, m), out = [];
  for (const s of m.doc.steps) {
    if ((only && s.id !== only) || m.states[s.id].state !== "built") continue; const has = (key) => { const z = all.find((q) => q.id === s.id && q.key === key); if (z) out.push(z); };
    if (s.type === "sketch") s.shapes.forEach((q, i) => { if (q.kind === "line") { if (shapeLoose(q)) out.push({ id: s.id, key: `${i}.line`, name: `${plural(shapeLoose(q), "line size")} in ${s.name}`, v: null }); return; } for (const k of q.kind === "rect" ? ["w", "h"] : ["d"]) if (!q.set[k]) has(`${i}.${k}`); if (!q.set.at) { has(`${i}.x`); has(`${i}.y`); } });
    if (s.type === "hole") for (const k of ["x", "y"]) if (!s.set[k]) has(k);
  }
  return out;
}
function setSize(doc, id, key, v) {
  const s = stepOf(id, doc); if (s.tie) delete s.tie[key]; // a typed size stands on its own from then on
  if (s.type === "sketch") { const [i, k] = key.split("."), q = s.shapes[i]; q[k] = v; if (k === "x" || k === "y") q.set.at = true; else q.set[k] = true; }
  else { s[key] = v; if (s.set) s.set[key] = true; }
}
