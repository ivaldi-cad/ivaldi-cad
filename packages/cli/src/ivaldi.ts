#!/usr/bin/env node
// The ivaldi command. "ivaldi help" is the guide; add --json for machines.
import { main } from "./index.ts";

process.exitCode = await main(process.argv.slice(2));
