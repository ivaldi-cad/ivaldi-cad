# Connect your AI to Ivaldi

You tell the AI you already pay for what to make, and it makes it in Ivaldi. It runs on your own computer. Nothing is opened to the internet, and Ivaldi never sees your sign in: your AI's own app keeps that.

Your AI does the typing. The house checks decide: it can ask for a change of a rule, and only a person can put one on.

## Before you start

- Ivaldi is on this computer, and so is Node 22.18 or later (`node --version`).
- Your AI's app is installed and you are signed in to it.
- Below, put the real place of your Ivaldi folder where it says `/path/to/ivaldi`, and an empty folder for the try-out designs where it says `/path/to/try`.

The try-out lines are written for a Linux or Mac terminal; on Windows, use Git Bash (we have not tried them there).

Make a new folder, open a terminal in it, and save the words under "The job" below as `job.txt`. For Claude Code and Antigravity save this too, under the name their part gives:

```json
{
  "mcpServers": {
    "ivaldi-cad": {
      "command": "node",
      "args": ["/path/to/ivaldi/packages/mcp/src/server.ts"],
      "env": { "IVALDI_DATA": "/path/to/try" }
    }
  }
}
```

Each part first tries Ivaldi once and changes no settings. The line after it keeps Ivaldi there for good: that one has no try-out folder, so designs go where Ivaldi always keeps them. Either way your AI writes a design only in the `designs` folder in there, and nowhere else.

## Claude Code

Save the block as `ivaldi.json`, then:

```sh
claude -p --mcp-config ivaldi.json --allowedTools "mcp__ivaldi-cad" < job.txt
```

To keep it: `claude mcp add --scope user ivaldi-cad -- node /path/to/ivaldi/packages/mcp/src/server.ts`

## Codex

No file is needed:

```sh
codex exec --skip-git-repo-check \
  -c 'mcp_servers.ivaldi-cad.command="node"' \
  -c 'mcp_servers.ivaldi-cad.args=["/path/to/ivaldi/packages/mcp/src/server.ts"]' \
  -c 'mcp_servers.ivaldi-cad.env={IVALDI_DATA="/path/to/try"}' \
  - < job.txt
```

To keep it: `codex mcp add ivaldi-cad -- node /path/to/ivaldi/packages/mcp/src/server.ts`

## Antigravity

Save the block as `.agents/mcp_config.json` (make the `.agents` folder first), then:

```sh
agy --settings '{"permissions":{"allow":["mcp(ivaldi-cad/*)"]}}' -p "$(cat job.txt)"
```

To keep it: `agy mcp add ivaldi-cad node /path/to/ivaldi/packages/mcp/src/server.ts`

## After that

Start your AI as you always do and say what you want made. It may ask before it uses an Ivaldi tool: say yes. Each change is a new file, and none is written over.

## The job

```text
Use Ivaldi CAD to make a new design from a blank one. All sizes are in inches.
Customer: Shop Stock. Job: Connector test. Item: Sample. Made by: AI test. Reason: trying the connector.

1. Make a named size called Deep, 3/4.
2. Sketch a 6 x 4 rectangle flat on the floor, its lower left corner at 0, 0. Pull it up 1 to make a steel part called Block.
3. Put a 1/2 hole in the top of Block, its middle at 3, 2. How deep it goes is the named size Deep, kept by its name.
4. Make a plate called Shelf from 11 gauge sheet, 12 x 8, lying flat with its lower left corner at 0, 0, 1.1196. Bend up its bottom edge with a flange called Lip, 2 high, at 90 degrees.
5. Add a tube called Rail, 1x1 16 gauge, from 0, 4.5, 0.5 to 24, 4.5, 0.5.

Then check the design. Tell me whether it passes, the volume of Block, the weight of each part and of the whole, and the cut list.
```

What it should say: every check passes. Block is 23.8527 cu in and 6.76 lb, Shelf 3.98 lb, Rail 1.53 lb, 12.28 lb in all. To cut: one 1x1 tube 24 long, one 11 ga blank 12 x 9-13/16, and Block, 6 x 4 x 1.

## Other apps

These can use a connector on your own computer, their makers say (pages read 25 Dec 2026). We have not tried them. An app keeps what you give it, so leave the try-out folder out: no `env` line, or your designs go on landing in the try-out folder. Where it says "the block to keep", paste this:

```json
{
  "mcpServers": {
    "ivaldi-cad": {
      "command": "node",
      "args": ["/path/to/ivaldi/packages/mcp/src/server.ts"]
    }
  }
}
```

- **Claude Desktop:** Settings, Developer, Edit Config, and the block to keep. [Its page](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)
- **ChatGPT desktop app:** Settings, MCP servers, Add server, STDIO: the same command and place, and no environment variables. It shares its list with Codex. [Its page](https://learn.chatgpt.com/docs/extend/mcp)
- **Antigravity app:** the block to keep in `~/.gemini/config/mcp_config.json`. [Its page](https://antigravity.google/docs/mcp)

These reach only a connector on the internet. **Not yet: this comes with step 8.4.**

| App | Where it says so |
|---|---|
| Claude on the web and on the phone | [Custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), read 25 Dec 2026, "Updated this week" |
| ChatGPT on the web (on the phone: none at all) | [Custom MCP servers](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), read 25 Dec 2026, "Updated: 9 days ago" |
| Gemini on the web and on the phone | [Custom apps](https://support.google.com/gemini/answer/17209137), read 25 Dec 2026, no date shown |
