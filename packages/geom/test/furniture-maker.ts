// Test furniture made on purpose (the sweep, Dave 10 Dec 2026): designs each template should take, from a seed, so a run can
// be repeated exactly. Used by tools/sweep.ts (thousands, on demand) and template-limits.test.ts (a few dozen, every test run).
// Each maker builds a design to be accepted: bays that fill the width, drawer faces that fill their opening shortest on top
// (R37), doors no wider than 30 (R58), shelves only where a shelf may go (R42), and one value in five on an end of its range.
import { caseGoods, parseInches, tableConference, v, worldBox, type Part } from "@gerarden-cad/core";

/** Numbers from 0 to 1, the same for the same seed. imul: a plain multiply drops digits and soon repeats. */
export const seeded = (s: number) => () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 2 ** 31);

/** A maker that stops the run when more than 1 in 100 of its designs are repeats: they prove little. */
export function varied<T>(name: string, make: () => T): () => T {
  const different = new Set<string>();
  let made = 0;
  return () => {
    const design = make();
    different.add(JSON.stringify(design));
    if (++made - different.size > made / 100) throw new Error(`Only ${different.size} of ${made} ${name} designs are different, so this run would prove little. Fix the random numbers.`);
    return design;
  };
}

export function makers(seed: number) {
  const rnd = seeded(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const chance = (p: number) => rnd() < p;
  const snap = (x: number) => Math.round(x * 16) / 16;
  /** Mostly inside the range; one time in five, right on an end of it (where the faults hide). */
  const between = (lo: number, hi: number) => snap(chance(0.2) ? pick([lo, hi]) : lo + (hi - lo) * rnd());
  /** Splits a total into n parts of at least min each, to the 1/16, adding back up exactly. */
  function split(total: number, n: number, min: number): number[] | undefined {
    const spare = total - n * min;
    if (spare < 0) return undefined;
    const cuts = Array.from({ length: n - 1 }, () => snap(spare * rnd())).sort((a, b) => a - b);
    const parts = [...cuts, spare].map((c, i) => min + c - (i ? cuts[i - 1]! : 0));
    parts[n - 1] = snap(total - parts.slice(0, -1).reduce((a, b) => a + b, 0));
    return parts.every((p) => p >= min - 1e-9) ? parts : undefined;
  }

  // ---- the designs

  const CASE = caseGoods as unknown as {
    frameMath: (W: number, D: number, H: number) => { ix0: number; ix1: number; zb: number; zt: number };
    maxDrawerBay: () => number; maxDStrappedSides: () => number; minDrawerD: () => number; maxDrawerD: () => number;
    FINISHES: readonly string[]; PANEL_WOODS: readonly string[]; TOP_WOODS: readonly string[];
  };
  const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 }, about: "front overflow, no faucet hole" };

  /** A case built to be accepted: bays that fill the width, drawer faces that fill their opening, doors no wider than 30. */
  function aCase(): Record<string, unknown> {
    const W = between(18, 96), H = between(16, 72);
    const drawersWanted = chance(0.6);
    const D = drawersWanted ? between(Math.ceil(CASE.minDrawerD() * 16) / 16, Math.floor(CASE.maxDrawerD() * 16) / 16) : between(10, 30);
    let f; try { f = CASE.frameMath(W, D, H); } catch { return { W, D, H, back: "closed", bays: [{ w: 1 }] }; }
    const span = f.ix1 - f.ix0, open = f.zt - f.zb;
    const n = 1 + Math.floor(rnd() * Math.min(4, Math.max(1, Math.floor(span / 12))));
    const ws = split(span - 2 * (n + 1), n, 6) ?? [snap(span - 4)];
    const back = pick(["closed", "open"] as const);
    const bays = ws.map((w) => {
      const bay: Record<string, unknown> = { w };
      const kind = pick(drawersWanted ? ["drawers", "drawers", "door", "open"] : ["door", "door", "open", "sink"]);
      if (kind === "drawers" && w <= CASE.maxDrawerBay()) {
        const k = 1 + Math.floor(rnd() * Math.max(1, Math.min(5, Math.floor(open / 6))));
        const need = open + 0.5 * k - 1 * (k - 1);
        // R37: the top face 6-1/2 to 7-1/2, the rest no shorter than the one above (shortest on top).
        const top = between(6.5, 7.5);
        const rest = k === 1 ? (Math.abs(need - top) < 1e-9 ? [] : undefined) : split(need - top, k - 1, top)?.sort((a, b) => a - b);
        const faces = k === 1 && need >= 6.5 && need <= 7.5 ? [snap(need)] : rest && k > 1 ? [top, ...rest] : undefined;
        if (faces && Math.abs(faces.reduce((a, b) => a + b, 0) - need) < 1e-9) bay.drawers = { faces, ...(chance(0.2) ? { fill: "hrpo" } : {}) };
      } else if ((kind === "door" || kind === "sink") && w + 0.5 <= 30) {
        const door: Record<string, unknown> = { hinge: pick(["L", "R"]) };
        if (chance(0.3)) {
          const inside = open + 0.5 - 2 * v("DOOR_FRAME");
          const hs = split(inside, 2, 6);
          if (hs) door.boxes = hs.map((h) => ({ fill: pick(["wood", "mesh", "hrpo", "glass"]), h }));
        }
        bay.door = door;
        // Anywhere from the back of the face frame to the front of the back frame: a sink on the back gussets is refused (step 2.27).
        if (kind === "sink" && w >= 22 && D >= 20) bay.sink = { ...SINK, y: between(3 + SINK.d / 2, D - 3 - SINK.d / 2) };
      }
      if (!bay.drawers && back === "closed" && chance(0.15)) bay.cord_hole = true;
      return bay;
    });
    const p: Record<string, unknown> = {
      W, D, H, back, bays, finish: pick(CASE.FINISHES), panel_wood: pick(CASE.PANEL_WOODS),
      side_panels: D > CASE.maxDStrappedSides() ? "mesh" : pick(["wood", "wood", "mesh", "hrpo"]),
    };
    // A top of the panel wood (R17): its ids start with the wood's ("red oak 3/4", "red oak butcher block 1.5").
    if (chance(0.5)) p.top_wood = pick(CASE.TOP_WOODS.filter((t) => t.startsWith(String(p.panel_wood).replace(/ 3\/4$/, " "))));
    if (n > 1) p.dividers = bays.some((b) => b.drawers) ? true : chance(0.5);
    if (H >= 36 && chance(0.4)) p.side_split = true;
    // Shelves where a shelf may go: a door or open bay (with dividers), or across a case open through.
    const shelfAt = () => [snap(f.zb + 2 + (open - 4) * rnd())];
    // More often under a sink, and in its bay: some fit under the bowl, some run into it and are refused (step 2.33).
    if (chance(bays.some((b) => b.sink) ? 0.7 : 0.25)) {
      if (n === 1 && !bays[0]!.drawers) p.shelves = shelfAt();
      else if (p.dividers) (bays.find((b) => b.sink) ? [bays.find((b) => b.sink)!] : bays.filter((b) => !b.drawers).slice(0, 1)).forEach((b) => { b.shelves = shelfAt(); });
      else if (bays.some((b) => b.sink) && !bays.some((b) => b.drawers)) p.shelves = shelfAt();
    }
    if (chance(bays.some((b) => b.sink) ? 0.5 : 0.1) && W > D) p.hutch = { d: between(5, 10), h: snap(H + between(18, 40)), shelves: [snap(H + 10)] };
    return p;
  }

  /** A bar (case.bar@1) with an appliance on the room floor in an end bay, beside sinks: some fit, some are refused (step 2.31). */
  function aBar(): Record<string, unknown> {
    const n = pick([2, 2, 3]), at = pick([0, n - 1]), enclosure = chance(0.25), D = between(chance(0.15) ? 10 : 19, 32);
    const front = 3 + SINK.d / 2, back = D - 3 - SINK.d / 2;
    // Given by the client, so the bay may be any width: 4 narrower than the bay, under the top.
    const applianceBay = (w: number) => ({ w, appliance: { kind: pick(["fridge", "freezer"]), w: w - 4, h: 28, on_floor: true, ...(enclosure && { enclosure: true }) } });
    const bays = Array.from({ length: n }, (_, i): Record<string, unknown> => i === at
      ? applianceBay(between(26, 31))
      : { w: between(22, 28), door: { hinge: pick(["L", "R"]) }, ...(back >= front && chance(0.7) && { sink: { ...SINK, y: between(front, back) } }) });
    // 2 a stile, 4 for the legs, the top 1 past each end; an end bay on the floor is 2 narrower, but not in an enclosure.
    const W = bays.reduce((a, b) => a + (b.w as number), 0) + 2 * (n + 1) + 6 - (enclosure ? 0 : 2);
    // A closed back runs an enclosure's back panel into the backer (not a gusset's fault, a step of its own).
    return { W, D, H: between(36, 44), back: enclosure ? "open" : pick(["open", "closed"]), dividers: true, finish: pick(CASE.FINISHES), side_panels: "mesh", bays };
  }

  const SIZES = ["queen", "king", "cal-king"] as const, FINISH = ["gold-satin", "black-matte", "raw-permalac"] as const;
  function aPicket(): Record<string, unknown> {
    const rail_z = between(1.75, 29.75);
    return { size: pick(SIZES), finish: pick(FINISH), rail_z, head_h: between(rail_z + 4.0625, 288), foot_h: between(rail_z + 4.0625, 288), pickets: 1 + Math.floor(40 * rnd()), slats: 2 + Math.floor(25 * rnd()) };
  }
  function aPlatform(): Record<string, unknown> {
    const rail_z = between(1.75, 19.75), head_mid_z = between(rail_z + 2, rail_z + 22);
    return { size: pick(SIZES), finish: pick(FINISH), grain: pick(["chevron", "diagonal"]), rail_z, head_mid_z,
      head_h: between(head_mid_z + 10.625, 289), foot_h: between(rail_z + 10.625, 289), slats: 2 + Math.floor(25 * rnd()) };
  }
  /** The conference table has only choices: every one of them, once. */
  function allTables(): Record<string, unknown>[] {
    const t = tableConference as unknown as { SIZES: Record<string, unknown>; FINISHES: readonly string[]; TOP_WOODS: readonly string[]; FEET: readonly string[] };
    return Object.keys(t.SIZES).flatMap((size) => t.FINISHES.flatMap((finish) => t.TOP_WOODS.flatMap((top_wood) => t.FEET.map((feet) => ({ size, finish, top_wood, feet })))));
  }
  /** A leg table (table.leg@1): a kind, its size about that kind's, its legs, top and lower level. */
  function aLegTable(): Record<string, unknown> {
    const kind = pick(["coffee", "end", "sofa"] as const);
    const lower = pick(["none", "shelf", "stretcher", "steel"] as const);
    const L = kind === "sofa" ? between(40, 240) : between(20, 64), D = between(14, Math.min(L, 36)), H = between(14, 42);
    return {
      kind, L, D, H, lower, legs: kind === "sofa" ? "2x2" : pick(["2x2", "1.5x1.5"]), top_t: pick([1.5, 2, 3]),
      top_wood: pick(["walnut butcher block 1.5", "white oak butcher block 1.5", "maple butcher block 1.5"]), finish: pick(FINISH),
      ...(lower === "shelf" || lower === "steel" ? { low_z: between(0, 8) } : {}), ...(lower === "stretcher" ? { stretcher_z: between(0, 12) } : {}),
    };
  }
  return { aCase: varied("case", aCase), aPicket: varied("picket bed", aPicket), aPlatform: varied("platform bed", aPlatform), allTables, aLegTable: varied("leg table", aLegTable), aBar: varied("bar", aBar) };
}

// The original range keeps the six regression seeds from the first sweep reproducible.
// The sweep itself always uses the full range, right up to the opening and down to the gusset limit.
export function oddSize(kind: "bar" | "cabinet", seed: number, range: "full" | "original" = "full"): OddDesign {
  const original = range === "original";
  const rnd = seeded(seed), chance = (p: number) => rnd() < p;
  const between = (lo: number, hi: number) => Math.round((lo + rnd() * (hi - lo)) * 16) / 16;
  const n = 1 + Math.floor(4 * rnd()), D = between(original ? 13 : 8, 32), H = between(20, 48);
  const frame = caseGoods.frameMath(100, D, H); // only the depth and opening height matter here
  const bowl = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75] };
  const near = original ? 10 : frame.faceY + 1 + bowl.d / 2, far = original ? D - 10 : frame.backY - 1 - bowl.d / 2;
  const dividers = n > 1 && chance(0.75), floor = chance(0.4) ? "plank" : "steel";
  const shelves = () => {
    const h = chance(0.4) ? between(4.125, 6.5) : between(6, original ? H - 6 : frame.zt);
    return chance(0.5) || h === frame.zt ? [h] : [h, between(h + 0.0625, Math.min(h + 3, frame.zt))];
  };
  let ends = 2;
  const bays = Array.from({ length: n }, (_, i) => {
    const w = between(22, 29);
    if (kind === "bar" && (dividers || n === 1) && chance(0.55)) {
      const end = i === 0 || i === n - 1, on_floor = chance(0.85);
      const enclosure = on_floor && end && n > 1 && chance(0.45);
      if (end && on_floor && !enclosure) ends -= n === 1 ? 2 : 1;
      return { w, appliance: { kind: chance(0.5) ? "fridge" : "freezer", w: w - 4, h: H - 8, on_floor, enclosure } };
    }
    const open = frame.zt - frame.zb;
    if (!original && dividers && w <= caseGoods.maxDrawerBay() && open >= 14 &&
        D >= caseGoods.minDrawerD() && D <= caseGoods.maxDrawerD() && chance(0.15))
      return { w, drawers: { faces: [7, open - 7] } };
    return { w, ...(chance(0.5) && { door: { hinge: chance(0.5) ? "L" : "R" } }),
      ...(dividers && chance(0.5) && { shelves: shelves() }),
      ...((original ? D >= 22 : near <= far) && chance(0.2) && { sink: { ...bowl, y: between(near, far) } }) };
  });
  const W = bays.reduce((sum, b) => sum + b.w, 0) + (n - 1 + ends) * v("STILE_W") + 6;
  return { W, D, H, bays, back: chance(0.5) ? "open" : "closed", side_panels: "mesh", dividers, floor,
    shelf: chance(0.5) ? "wood" : "steel", ...(!dividers && !bays.some((b) => b.appliance) && chance(0.7) && { shelves: shelves() }),
    ...(chance(0.4) && { lights: { driver: { x: 8, y: 8, z: 1 }, switch: { x: 6, y: 6, z: 1 } } }) };
}

export type OddDesign = Record<string, unknown> & {
  W: number; D: number; H: number;
  bays: {
    w?: number;
    appliance?: { enclosure?: boolean; on_floor: boolean };
    shelves?: number[];
    door?: object;
    drawers?: { faces: number[] };
    sink?: { y: number; d?: number; h?: number; cutout?: number[] };
  }[];
  shelves?: number[];
  lights?: Record<string, unknown> & { runs?: (number | "top")[] };
};

/** Interference alone cannot see a whole assembly that was dropped or a light of zero length.
 * Recover the expected roles from the request, independently of the parts that survived. */
export function requestedParts(p: OddDesign, parts: readonly Part[]): string[] {
  const problems: string[] = [], byRole = new Map(parts.map((part) => [part.role, part]));
  const want = (role: string, height?: number) => {
    const part = byRole.get(role);
    if (!part) { problems.push("Missing " + role); return; }
    if (role === "light.switch" || role === "light.driver") {
      if (part.shape !== "item" || !(part.qty > 0)) problems.push("No quantity for " + role);
      return;
    }
    const boxes = part.shape === "item" ? part.bodies?.map((b) => b.box) : [worldBox(part)];
    if (!boxes?.length || boxes.some((b) => !b.every(Number.isFinite) || b[1] <= b[0] || b[3] <= b[2] || b[5] <= b[4]) ||
        (part.shape === "linear" && !(part.length > 0)) ||
        ((part.shape === "sheet" || part.shape === "panel") && !(part.w > 0 && part.h > 0))) problems.push("No length for " + role);
    if (height !== undefined && boxes?.[0]?.[5] !== height) problems.push("Wrong height for " + role);
  };
  const lit = (h: number | "top") => p.lights && (!p.lights.runs || p.lights.runs.includes(h));
  if (p.lights) { want("light.driver"); want("light.switch"); }
  if (lit("top")) want("light.run.top");
  (p.dividers ? p.bays : [p]).forEach((bay, i) => {
    [...(bay.shelves ?? [])].sort((a, b) => a - b).forEach((h, j) => {
      const key = (i + 1) + "." + (j + 1);
      want("shelf." + key, h);
      for (const side of ["L", "R", "F", "B"]) want("ledger." + key + "." + side);
      if (lit(h)) want("light.run." + key);
    });
  });
  const frame = (key: string) => {
    for (const side of ["bottom", "top", "left", "right"]) want(key + "." + side);
  };
  const labels = (n: number) => n === 2 ? ["L", "R"] : n === 3 ? ["L", "C", "R"] : Array.from({ length: n }, (_, i) => String(i + 1));
  for (const label of labels(p.bays.filter((b) => b.door).length)) frame("door." + label + ".tube");
  for (const label of labels(p.bays.filter((b) => b.sink).length)) want("sink." + label);
  p.bays.forEach((bay, i) => bay.drawers?.faces.forEach((_, j) => {
    const key = "drawer." + (i + 1) + "-" + (j + 1);
    frame(key + ".face.frame");
    want(key + ".box");
  }));
  return problems;
}

const sizes = (s: string) => [...s.matchAll(/([\d./-]+)"/g)].map((m) => parseInches(m[1]!));

/** Read the words the person gets, without asking the builder for a second hint.
 * Try both ends of every range, each omission and the combinations across bays. */
export function offers(params: OddDesign, why: string) {
  const p = structuredClone(params);
  const frame = /set "on_floor" and "enclosure" to false in (.*?) and make the bar ([\d./-]+)" wide and ([\d./-]+)" tall/.exec(why);
  if (frame) {
    p.W = parseInches(frame[2]!);
    p.H = parseInches(frame[3]!);
    const which = frame[1]!.match(/\d+/g)?.map(Number);
    p.bays.forEach((b, i) => {
      if (frame[1] === "every bay" || which?.includes(i + 1)) Object.assign(b.appliance!, { on_floor: false, enclosure: false });
    });
  }
  if (why.includes('set "back" to "open"')) p.back = "open";
  const runs = /set the lights' "runs" to (\[.*?\])/.exec(why);
  if (runs) p.lights!.runs = JSON.parse(runs[1]!);
  if (why.includes('and leave "lights" out')) delete p.lights;
  const deeper = /make the (?:bar|case) at least ([\d./-]+)" deep/.exec(why);
  if (deeper) p.D = parseInches(deeper[1]!);
  const centres = /\("gusset_x"\) at (.*?")\./.exec(why);
  if (centres) p.gusset_x = sizes(centres[1]!);
  for (const m of why.matchAll(/sink in bay (\d+) with less front to back, "d" ([\d./-]+)", cut-out depth ([\d./-]+)" and "y" ([\d./-]+)"/g)) {
    const sink = p.bays[Number(m[1]) - 1]!.sink!;
    sink.d = parseInches(m[2]!);
    sink.cutout![1] = parseInches(m[3]!);
    sink.y = parseInches(m[4]!);
  }
  let ways = [p];
  for (const m of why.matchAll(/The shel(?:f|ves) at (.*?) (?:in|would run into the sinks? in) bays? (\d+).*?: (.*?)(?:, or leave (?:it|them) out|so leave (?:it|them) out)/g)) {
    const old = sizes(m[1]!), bay = Number(m[2]) - 1, edit = m[3]!;
    const at = /top at (.*?)(?: \(at least|$)/.exec(edit);
    const gap = /at least ([\d./-]+)" apart/.exec(edit);
    const options: number[][] = [[]];
    for (const range of at?.[1]?.split(" or ") ?? []) {
      const ends = sizes(range);
      for (const h of ends) {
        const step = gap ? parseInches(gap[1]!) : 0;
        options.push(step ? (h === ends[0] ? [h, h + step] : [h - step, h]) : [h]);
      }
    }
    ways = ways.flatMap((w) => options.map((hs) => {
      const q = structuredClone(w), target = q.dividers ? q.bays[bay]! : q;
      target.shelves = [...target.shelves!.filter((h) => !old.includes(h)), ...hs];
      if (q.lights?.runs && q.lights.runs.some((h) => typeof h === "number" && old.includes(h))) {
        q.lights.runs = [...new Set([...q.lights.runs.filter((h) => h === "top" || !old.includes(h)), ...hs])];
        if (!q.lights.runs.length) delete q.lights;
      }
      return q;
    }));
  }
  const beforeSink = ways;
  for (const m of why.matchAll(/of the sink in bay (\d+) at (.*?")(?=, and |\.|$)/g)) {
    ways = ways.flatMap((w) => sizes(m[2]!).map((y) => {
      const q = structuredClone(w);
      q.bays[Number(m[1]) - 1]!.sink!.y = y;
      return q;
    }));
  }
  const omitTop = why.includes('Leave "top" out');
  if (omitTop || why.includes('or leave "top" out')) {
    const unlit = (omitTop ? ways : beforeSink).map((w) => {
      const q = structuredClone(w);
      const keep = q.shelves ?? q.bays.flatMap((b) => b.shelves ?? []);
      if (keep.length) q.lights!.runs = [...new Set(keep)];
      else delete q.lights;
      return q;
    });
    ways = omitTop || ways === beforeSink ? unlit : ways.concat(unlit);
  }
  if (!ways.length || ways.some((q) => JSON.stringify(q) === JSON.stringify(params))) throw new Error("No usable offer");
  return ways;
}
