// Step 2.9l: loaded first in the thread that reads a STEP file, by solid-faces-bought-fault.test.ts: there every edge is 1/2 in loose
// and every corner is on its faces.
import { getOC } from "replicad";
import { initKernel } from "@gerarden-cad/brep";

await initKernel();
const { BRep_Tool, TopAbs_ShapeEnum: kind } = getOC();
BRep_Tool.Tolerance = ((of: { ShapeType(): unknown }) => (of.ShapeType() === kind.TopAbs_EDGE ? 0.5 : 0)) as typeof BRep_Tool.Tolerance;
