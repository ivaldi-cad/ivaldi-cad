# AI1a The commands' own words, for an AI

- **State:** to do
- **Parent:** AI
- **Added:** 2026-12-25
- **When done:** Your AI gets a short list when it asks what can be made, every refusal tells it what to do next, and nothing it writes can stop Ivaldi.
- **Proof:** `ivaldi templates` and `ivaldi help` with nothing after them each answer under 50,000 letters, words and data, and one template or command still answers in full. "There is no file called" says what to give in its place. A design is refused a place in the rules folder. No example names an AI company, and the test of the connector's words takes its exception for the examples out.
- **Size:** small
- **Waits for:** AI1
- **Lane:** Commands
- **Files:** `packages/cli/src/index.ts`, `packages/cli/src/guide.ts`, `packages/core/src/words/commands.ts`, `packages/mcp/package.json`, `packages/mcp/test/ai-words.test.ts`, `docs/phase6/connector.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building AI1, 25 Dec 2026, in files that step did not have. The list of every template is 57,000 letters as data and the whole guide 54,000. Antigravity put the list in a file that its AI was not allowed to open, and so did Claude Code until the connector said the answer may be long. A design saved with `--out <data>/rules/rules.json`, by command or by an AI, makes every later command say the rules are damaged until a person takes the file out: it fails safe, and nothing passes, but nothing works either.
- **Jobs:**
  - [ ] The list of templates gives each one's name, what it is and its sizes; the settings come with one template's name
  - [ ] The whole guide as data is as short as its words
  - [ ] "There is no file called" says to give the file the last answer named
  - [ ] No design is written in the rules folder
  - [ ] The examples say "Your AI" where they say Claude, and `docs/phase6/connector.md` points to `docs/connect-your-ai.md`
