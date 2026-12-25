// Writes the Phase 6 short guide, docs/phase6/agent-guide.md, from guide.ts.
// Run it after changing core words or guide.ts: node packages/cli/src/write-guide.ts
// (a test fails while the two differ).
import fs from "node:fs";
import path from "node:path";
import { markdownGuide } from "./guide.ts";

const file = path.resolve(import.meta.dirname, "../../../docs/phase6/agent-guide.md");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, markdownGuide(), "utf8");
if (fs.readFileSync(file, "utf8") !== markdownGuide()) throw new Error(`${file} did not read back as written`);
console.log(`Wrote ${file}`);
