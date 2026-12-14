// One design of every house template that builds parts, shared by the STEP and open-up tests.
import fs from "node:fs";
import path from "node:path";
import { bar, bedPlatform, buildDesign, cabinet, consoleCase, tableConference, tableLeg, type Part } from "@gerarden-cad/core";
import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";
import { CLIENT_C } from "../../core/test/client-c-bar.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const json = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));

/** One design of each template that builds parts (blank@1 starts empty; wall panels are drawn, not exported). */
export const DESIGNS: [string, () => Part[]][] = [
  ["bed.picket@1, Codey's king v1 r2", () => buildDesign(json("goldens/beds/codey-king-v1r2.design.json")).parts],
  ["bed.platform@1, cal-king", () => bedPlatform.build({ size: "cal-king", finish: "black-matte" }).parts],
  ["case.console@1, Client D v3 r7", () => consoleCase.build(json("goldens/consoles/client-d-v3r7.case.json").params).parts],
  ["case.cabinet@1, Client A tower", () => cabinet.build(structuredClone(CLIENT_A.tower) as Record<string, unknown>).parts],
  ["case.bar@1, Client C v8", () => bar.build(CLIENT_C as Record<string, unknown>).parts],
  ["table.conference@1, house defaults", () => tableConference.build({ finish: "black-matte" }).parts],
  ["table.leg@1, house defaults", () => tableLeg.build({}).parts],
];

