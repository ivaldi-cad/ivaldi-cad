// E5: a part written as words ("box 4 x 4 x 2; fillet 1/4 on vertical edges") becomes the stored feature list, so the
// command line and the connector can build a modelled part from a sentence. One line or ";" for each step, inches.
// shortcut: a box or cylinder from the origin, then holes, fillets, chamfers and a shell; other shapes are written as features.
import type { EdgeSel, Feature, PlaneSpec } from "./features.ts";

const num = (s: string) => s.trim().split(/\s+/).reduce((t, p) => t + (p.includes("/") ? Number(p.split("/")[0]) / Number(p.split("/")[1]) : Number(p)), 0);
const N = String.raw`(\d+(?:\.\d+)?(?:\s+\d+/\d+)?|\d+/\d+)`;
const XY = (z: number): PlaneSpec => ({ origin: [0, 0, z], x: [1, 0, 0], normal: [0, 0, 1] });

export function partFromWords(text: string): Feature[] {
  const steps = text.split(/\n|;/).map((t, i) => ({ t: t.trim().toLowerCase(), line: i + 1 })).filter((s) => s.t);
  if (!steps.length) throw new Error("There is nothing to build: write a step such as \"box 2 x 3 x 4\"."); // CAD: an example in a message, not a size
  const out: Feature[] = [];
  let h = 0;
  for (const { t, line } of steps) {
    const fail = (why: string): never => { throw new Error(`Line ${line} (${t}): ${why}`); };
    const edges = (w: string): EdgeSel => w === "all" ? "all" : w === "vertical" ? { dir: "Z" } : w === "top" ? { plane: "XY", at: h } : w === "bottom" ? { plane: "XY", at: 0 } : fail("edges are all, vertical, top or bottom.");
    let m: RegExpMatchArray | null;
    if ((m = t.match(new RegExp(`^box ${N} x ${N} x ${N}$`)))) {
      h = num(m[3]!); // CAD: a regex group number
      if (out.length) fail("the part already has a body.");
      out.push({ op: "extrude", plane: XY(0), region: { outer: { rect: [0, 0, num(m[1]!), num(m[2]!)] } }, depth: h, mode: "new" });
    } else if ((m = t.match(new RegExp(`^cylinder ${N} x ${N}$`)))) {
      h = num(m[2]!);
      if (out.length) fail("the part already has a body.");
      out.push({ op: "extrude", plane: XY(0), region: { outer: { circle: { x: 0, y: 0, r: num(m[1]!) / 2 } } }, depth: h, mode: "new" });
    } else if (/^(box|cylinder)\b/.test(t)) fail("write it as box W x D x H or cylinder D x H.");
    else if (!out.length) fail("start with a box or a cylinder.");
    else if ((m = t.match(new RegExp(`^hole ${N} (through|deep ${N}) at ${N}\\s*,\\s*${N}$`)))) {
      out.push({ op: "hole", plane: XY(h), x: num(m[4]!), y: num(m[5]!), d: num(m[1]!), depth: m[2] === "through" ? "through" : num(m[3]!) }); // CAD: regex group numbers
    } else if ((m = t.match(new RegExp(`^fillet ${N} on (\\w+) edges$`)))) out.push({ op: "fillet", r: num(m[1]!), edges: edges(m[2]!) });
    else if ((m = t.match(new RegExp(`^chamfer ${N} on (\\w+) edges$`)))) out.push({ op: "chamfer", d: num(m[1]!), edges: edges(m[2]!) });
    else if ((m = t.match(new RegExp(`^shell ${N} open top$`)))) out.push({ op: "shell", thickness: num(m[1]!), open: { plane: "XY", at: h } });
    else fail("not understood. Steps are box, cylinder, hole, fillet, chamfer and shell.");
  }
  return out;
}
