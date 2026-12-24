// Prints a design's cost, price and margin for Dave (HANDOFF 4.5g). INTERNAL:
// never send the output to a customer, and never write it into a folder the
// shop or a customer gets (Drawings/, the laser folder).
// Usage: node tools/price.ts <design.json>[:qty] ...
import fs from "node:fs";
import type { Design } from "@gerarden-cad/core";
import { priceDesign, priceText } from "@gerarden-cad/pricing";
import "./shop-rules.ts";

const args = process.argv.slice(2);
if (args.length === 0) { console.error("Usage: node tools/price.ts <design.json>[:qty] ..."); process.exit(2); }
for (const a of args) {
  const [file, qty] = a.split(/:(?=\d+$)/);
  const d = JSON.parse(fs.readFileSync(file!, "utf8")) as Design;
  console.log(priceText(priceDesign(qty ? { ...d, qty: Number(qty) } : d)) + "\n");
}
