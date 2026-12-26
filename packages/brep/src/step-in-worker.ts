// The modeller's half of reading a STEP file (step-in.ts), on a thread of its own: it answers once, with what it read or with
// why it could not, and if the file breaks it, that is the end of this thread and of nothing else.
import { parentPort, workerData } from "node:worker_threads";
import { cast, getOC, importSTEP, makeCompound, type Shape3D } from "replicad";
import { boxOf, initKernel, volumeOf } from "./solid.ts";
import { cornersMeet, type STEP_MOST, type StepRead } from "./step-in.ts";

const { bytes, scale, solids, shells, most } = workerData as { bytes: Uint8Array<ArrayBuffer>; scale: number; solids: number; shells: number; most: typeof STEP_MOST };

async function read(): Promise<StepRead | string> {
  await initKernel();
  const oc = getOC(), kind = oc.TopAbs_ShapeEnum;
  oc.Interface_Static.SetCVal("xstep.cascade.unit", "MM");
  let whole;
  try { whole = await importSTEP(new Blob([bytes])); } catch { return "is broken: the modeller found no shape in it that it can read"; }
  /** The pieces of one kind that are not in a piece of another, and no more of them than a part may have. */
  const pieces = (find: (typeof kind)[keyof typeof kind], but: (typeof kind)[keyof typeof kind], limit: number) => {
    const walk = new oc.TopExp_Explorer(whole.wrapped, find, but), out: Shape3D[] = [];
    for (; walk.More() && out.length <= limit; walk.Next()) out.push(cast(walk.Current()) as Shape3D);
    return out;
  };
  const found = pieces(kind.TopAbs_SOLID, kind.TopAbs_SHAPE, most.solids), loose = pieces(kind.TopAbs_SHELL, kind.TopAbs_SOLID, most.solids);
  if (found.length > most.solids) return `is too much for one part: it has more than ${most.solids} solids. Ask for a simpler one`;
  if (pieces(kind.TopAbs_FACE, kind.TopAbs_SHAPE, most.faces).length > most.faces) return `is too much for one part: it has more than ${most.faces} faces. Ask for a simpler one`;

  // The modeller hands back a solid whose surface is open as that surface. One the file does not call a loose surface was one.
  // The file writes a solid once however many places it goes to (solids, shells), so what came of it is counted once too: a copy has the shape of the first.
  const written = (list: Shape3D[]) => list.filter((s, i) => !list.slice(0, i).some((t) => t.wrapped.IsPartner(s.wrapped))).length;
  const sound = written(found), open = Math.max(0, written(loose) - shells), missing = Math.max(0, solids - sound - open);
  const inches = [...found, ...(shells ? [] : loose)].map((s) => s.scale(scale, [0, 0, 0]) as Shape3D);
  if (!inches.length) return "holds no solid the modeller can read";
  const unsound = found.length && !new oc.BRepCheck_Analyzer(whole.wrapped).IsValid(), off = inches.filter((s) => !cornersMeet(s)).length;
  // The words count the bodies as they were read. Beside a loose surface it cannot be told which of them are open, and the skin of one solid can fall into pieces, so then the open ones count as the file writes them.
  const [gaps, all] = shells || sound + open > solids ? [Math.min(open, Math.max(1, solids - sound)), solids] : [loose.length, inches.length + missing];
  const bad = open ? (all === 1 ? "its surface is open" : `${gaps} of its ${all} solids ${gaps === 1 ? "has" : "have"} an open surface`)
    : missing > 0 ? `${missing} of its ${solids} solids could not be read`
    : unsound ? "its surface is bad: faces that cross or do not meet"
    : off ? (inches.length === 1 ? "its corners and edges do not lie on its faces" : `${off} of its ${inches.length} solids ${off === 1 ? "has" : "have"} corners and edges that do not lie on ${off === 1 ? "its" : "their"} faces`) : undefined;
  const bodies = inches.map((s) => s.serialize()), volume = found.reduce((n, _, i) => n + volumeOf(inches[i]!), 0);
  return { bodies, box: boxOf(makeCompound(inches) as Shape3D), volume, ...(bad ? { bad } : {}), // the compound takes the shapes for itself, so it is made last
    surfaces: shells ? loose.length : 0, lines: pieces(kind.TopAbs_EDGE, kind.TopAbs_FACE, most.faces).length };
}
parentPort!.postMessage(await read());
