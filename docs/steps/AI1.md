# AI1 The connector for every AI

- **State:** done
- **Parent:** AI
- **Added:** 2026-12-24
- **Finished:** 2026-12-25
- **When done:** You use the AI you already pay for, in its own app, to build in Ivaldi.
- **Proof:** A test sends the same instructions through each kind of app we can test here and gets the same part, weight and cut list. An app that can only reach a connector on the internet says so and waits for 8.4.
- **Size:** medium
- **Waits for:** 2.10, 2.8e
- **Lane:** Commands
- **Files:** `packages/mcp/src`, new `docs/connect-your-ai.md`, `packages/mcp/test/every-ai.test.ts`, `packages/mcp/test/ai-words.test.ts`, `packages/mcp/test/house-decides.test.ts`, `packages/mcp/test/one-place.test.ts`, `packages/cli/src/index.ts` (where a design may be written)
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [x] Claude Code, Codex and Antigravity on this server, one written job, one comparing test
  - [x] A short setup page for each
  - [x] No company's name in the connector's words where it should say "your AI" (the commands' own examples still say Claude: step AI1a)
  - [x] A test that an AI cannot get a pass but by changing the part
