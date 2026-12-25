import fs from "node:fs";
import path from "node:path";

// The two copies a computer can hold, side by side: the real Ivaldi CAD and the test copy, which gets a new version first.
// They share no name, program folder, data folder, port, shortcut or entry in the list of installed programs. The screen
// keeps its settings per address, so its own port gives the test copy its own settings too.
// Setup refuses a program folder that holds the other one, or is inside or around it (windows-installer.iss).
// The real one's values are what people have installed: changing one would leave their copy, or their designs, behind.
export const REAL = { name: "Ivaldi CAD", appId: "IvaldiCAD-Internal", listed: "Ivaldi CAD (Internal Test)", setup: "ivaldi-cad-windows-x64-setup", port: 5178 };
export const TEST = { name: "Ivaldi CAD Test", appId: "IvaldiCAD-Test", listed: "Ivaldi CAD Test", setup: "ivaldi-cad-test-windows-x64-setup", port: 5179 };

/** What .ivaldi-installed holds: nothing for the real copy, as since the first installer. start.mjs reads it. */
export const marker = (copy) => copy === TEST ? JSON.stringify({ name: TEST.name, port: TEST.port }) : "";

/**
 * The file every shortcut opens. It is the one place that says which version runs and which one "Go back.cmd" puts back,
 * so an update or a step back is one file replaced, never half done. Setup writes the last version in place of "none".
 * Without "call" cmd.exe never returns here, so it may be replaced while the app runs.
 */
export const door = (id) => `@echo off\r\nrem before: none\r\n"%~dp0..\\..\\v\\${id}\\packages\\desktop\\Ivaldi CAD.cmd" %*\r\n`;

/**
 * What .ivaldi-offline holds: every file in this folder the program reads, one on a line. start.mjs looks that each is
 * there. Not the notices, the types and the maps, which nothing reads.
 */
export const needed = (folder) => fs.readdirSync(folder, { recursive: true }).map((file) => file.replaceAll(path.sep, "/"))
  .filter((file) => /\.([cm]?[jt]s|json|wasm|exe|ttf|css|html|svg|icc|trie|cmd|ps1)$/.test(file) && !/\.d\.[cm]?ts$/.test(file)).sort().join("\n");

/**
 * What goes in v\<id>\.ivaldi-files: the mark that this copy's Setup made that folder, then everything Setup and
 * start.mjs put in it, folders with a \ at the end and before what is in them. Setup deletes nothing else.
 */
export const listing = (copy, id, entries) => [`Ivaldi CAD Setup ${copy.appId} ${id}`, ...entries.sort(), "door.cmd", ".ivaldi-started", ""].join("\r\n");

/** The app's page, saying it is the test copy in the tab and in a strip of its own under the app, which covers nothing. */
export function testPage(html) {
  const title = "<title>Ivaldi CAD</title>", root = '<div id="root"></div>';
  if (!html.includes(title) || !html.includes(root)) throw new Error("The app's page changed: say again where the test copy is named (packages/desktop/copies.mjs).");
  return html.replace(title, "<title>TEST COPY: Ivaldi CAD Test</title>").replace(root, root + '\n<div id="test-copy" role="note">This is the TEST COPY. Its designs and settings are its own.</div>');
}
/** Added to the test copy's style.css: the server lets no page carry styles of its own. */
export const TEST_STYLE = "\n#root { height: calc(100% - 26px); }\n#test-copy { height: 26px; background: #b00020; color: #fff; font: 600 13px/26px system-ui; text-align: center; }\n";
