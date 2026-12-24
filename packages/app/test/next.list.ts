// The new screen's one list of tools, for the tests: it leads to files that hold JSX, which node cannot read, so it is
// bundled here the way the app bundles it.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const made = await build({ entryPoints: [fileURLToPath(new URL("../src/next/tools.tsx", import.meta.url))], bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", jsxImportSource: "preact" });
export const { BAR, found, keyOf, mark, PICKS, SPACES, tool, TOOLS }: typeof import("../src/next/tools.tsx") = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0]!.contents).toString("base64")}`);
