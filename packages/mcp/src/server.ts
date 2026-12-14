#!/usr/bin/env node
// Starts the Claude connector over stdio: the Claude app runs this and talks to
// it through its input and output. No port, no web server, no account.
//
//   node packages/mcp/src/server.ts              design tools only
//   node packages/mcp/src/server.ts --internal   also price, record, shop and render (Dave's own Claude, on this PC)
//
// npm run mcp (and npm run mcp:internal) do the same. Setup: docs/phase6/connector.md.
// IVALDI_PROGRESS_MS sets how often shop and render send a progress beat (default 5000; the tests use 250).
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./index.ts";

const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== "--internal");
if (unknown.length) {
  process.stderr.write(`ivaldi connector: unknown option ${unknown.join(" ")}. The only option is --internal.\n`);
  process.exit(2);
}
// Standard output carries the protocol: anything else printed would break it.
console.log = console.info = console.debug = (...a: unknown[]) => console.error(...a);
// The Claude app starts this from a folder of its own choosing: read relative paths from the Ivaldi CAD folder.
process.chdir(path.resolve(import.meta.dirname, "../../.."));

const internal = args.includes("--internal");
const server = createServer({ internal });
await server.connect(new StdioServerTransport());
// The client has gone when it closes this program's input. Closing the
// connection stops what is still running (a render ends its Blender and gives
// back its turn on the graphics card), and this program then ends.
process.stdin.once("end", () => { void server.close(); });
process.stderr.write(`Ivaldi CAD connector ready on stdio${internal ? " (internal: price, record, shop and render on)" : ""}.\n`);
