# The Claude connector: how to add it to the Claude app

_Phase 6, 8 Dec 2026. Built and tested (`packages/mcp`). Added to Dave's Claude app on this PC on 8 Dec 2026 with `--internal` (Dave: "All tools"). On this PC the app keeps its config in `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude_desktop_config.json`; the copy from before the change is `claude_desktop_config.backup-2026-12-08.json` beside it. The connector shows after the Claude app is fully quit and reopened._

## What it is

The connector lets Claude use Ivaldi CAD directly: each `ivaldi` command is one tool (`ivaldi_new`, `ivaldi_check`, `ivaldi_cutlist` and so on), and each tool gives exactly the answer the command gives, because it calls the same code. It runs on this PC only. The Claude app starts it and talks to it through its input and output ("stdio"): no network port, no web server, no account, nothing online.

There are two ways to start it:

| Start | Tools | For |
|---|---|---|
| `node packages/mcp/src/server.ts` (or `npm run mcp`) | the design tools: help, templates, precedents, new, set, override, check, cutlist, parts, compare, history | anyone, and later a customer-facing connector |
| `node packages/mcp/src/server.ts --internal` (or `npm run mcp:internal`) | all of the above, plus price, record, shop and render | Dave's own Claude, on this PC |

Price is only ever offered with `--internal`, and its answer always carries the line "INTERNAL: never send to a customer." No other tool gives money (tested).

## Add it to the Claude app (Claude Desktop)

1. In the Claude app: **Settings**, then **Developer**, then **Edit Config**. That opens `claude_desktop_config.json` (on this PC it lives in `%APPDATA%\Claude\`).
2. Add this inside the file (if `mcpServers` is already there, add only the `"ivaldi-cad"` entry to it):

```json
{
  "mcpServers": {
    "ivaldi-cad": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": [
        "C:\\Users\\<you>\\Documents\\codeBase\\gerarden-cad\\packages\\mcp\\src\\server.ts",
        "--internal"
      ]
    }
  }
}
```

3. Save the file and quit the Claude app fully (from the tray icon too), then open it again. "ivaldi-cad" shows in the tools menu with its tools.

Leave out the `"--internal"` line for a connector without price, record, shop and render.

## Add it to Claude Code instead

From the repo folder, one line (it writes Claude Code's own settings, so run it yourself when you want it):

```text
claude mcp add ivaldi-cad -- "C:\Program Files\nodejs\node.exe" %USERPROFILE%\Documents\codeBase\gerarden-cad\packages\mcp\src\server.ts --internal
```

Claude Code can also run the `ivaldi` command line directly, without the connector.

## Good to know

- **Files:** give design files as full paths. A relative path is read from the Ivaldi CAD folder.
- **Job record:** each new version, check and approval goes in the job record on this PC (`data/`) and is copied to the company Drive, exactly as from the command line.
- **Long jobs:** shop files and renders take a minute or more (a full-size render about a minute and a half). When the client asks for progress, the connector sends a beat every 5 seconds while they run, in plain words ("Rendering the front view of Bed King v3.json in Blender: 40 s so far."), so a client that resets its time limit on progress keeps waiting (tested in `packages/mcp/test/progress.test.ts`). One Blender at a time on this PC (8 Dec 2026): a render waits for any other render to finish first, and while it waits its beats say what it is waiting for ("...: waiting for another render to finish: Client D - Console v3 r7, front (rendering since 19:42). ... Waited 20 s so far."), then "its turn came after 20 s of waiting: Blender has started". Cancelling the call, or closing the client, stops the render: Blender is ended and its turn given back (tested in `packages/mcp/test/render-turn.test.ts`). The answer's `pictures` list says, for each picture, how long it waited and when the CPU rendered it because the graphics card could not.
- **Node:** it needs Node 22.18 or later (this PC has Node 26).
- **If it does not show up:** the Claude app's log for it is `mcp-server-ivaldi-cad.log` in `%APPDATA%\Claude\logs\`. Starting it by hand (`npm run mcp`) prints "Ivaldi CAD connector ready on stdio." and then waits; Ctrl+C stops it.
