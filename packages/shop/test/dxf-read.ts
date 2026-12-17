/** The ends of the file's LINEs and ARCs that meet no other end (none, when the edge is one closed loop). */
export function looseEnds(dxf: string, layer?: string): string[] {
  const t = dxf.split(/\r?\n/).map((x) => x.trim());
  const ends: string[] = [];
  const val = (i: number, code: string) => { for (let k = i + 1; k < t.length && t[k] !== "0"; k += 2) if (t[k] === code) return Number(t[k + 1]); return NaN; };
  const key = (x: number, y: number) => `${x.toFixed(4)},${y.toFixed(4)}`;
  t.forEach((x, i) => {
    if (layer !== undefined && t[i - 1] === "0" && (t[i + 1] !== "8" || t[i + 2] !== layer)) return;
    if (x === "LINE" && t[i - 1] === "0") ends.push(key(val(i, "10"), val(i, "20")), key(val(i, "11"), val(i, "21")));
    if (x === "ARC" && t[i - 1] === "0") {
      const [cx, cy, r, a0, a1] = ["10", "20", "40", "50", "51"].map((c) => val(i, c)) as number[];
      for (const a of [a0!, a1!]) ends.push(key(cx! + r! * Math.cos(a * Math.PI / 180), cy! + r! * Math.sin(a * Math.PI / 180)));
    }
  });
  const n = new Map<string, number>();
  for (const e of ends) n.set(e.replace("-0.0000", "0.0000"), (n.get(e.replace("-0.0000", "0.0000")) ?? 0) + 1);
  return [...n].filter(([, c]) => c % 2 === 1).map(([e]) => e);
}

/** The centre and radius of each ARC in the file (its group 10, 20 and 40). */
export function arcsOf(dxf: string): { c: [number, number]; r: number }[] {
  const t = dxf.split(/\r?\n/).map((x) => x.trim());
  const val = (i: number, code: string) => { for (let k = i + 1; k < t.length && t[k] !== "0"; k += 2) if (t[k] === code) return Number(t[k + 1]); return NaN; };
  const out: { c: [number, number]; r: number }[] = [];
  t.forEach((x, i) => { if (x === "ARC" && t[i - 1] === "0") out.push({ c: [val(i, "10"), val(i, "20")], r: val(i, "40") }); });
  return out;
}
