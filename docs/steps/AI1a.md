# AI1a The commands' own words, for an AI

- **State:** to do
- **Parent:** AI
- **Added:** 2026-12-25
- **When done:** Your AI gets a short list when it asks what can be made, and every refusal tells it what to do next.
- **Proof:** `ivaldi templates` and `ivaldi help` with nothing after them each answer under 50,000 letters, words and data, and one template or command still answers in full. "There is no file called" says what to give in its place. No example names an AI company, and the test of the connector's words takes its exception for the examples out.
- **Size:** small
- **Waits for:** AI1
- **Lane:** Commands
- **Files:** `packages/cli/src/index.ts`, `packages/cli/src/guide.ts`, `packages/core/src/words/commands.ts`, `packages/mcp/package.json`, `packages/mcp/test/ai-words.test.ts`, `docs/phase6/connector.md`
- **Builds:** Worker
- **Checks:** Tester
- **From:** found while building AI1, 25 Dec 2026, in files that step did not have. The list of every template is 57,000 letters as data and the whole guide 54,000. Antigravity put the list in a file that its AI was not allowed to open, and so did Claude Code until the connector said the answer may be long. The words of `ivaldi new` still say a design may go anywhere in the data folder.
- **Jobs:**
  - [ ] The list of templates gives each one's name, what it is and its sizes; the settings come with one template's name
  - [ ] The whole guide as data is as short as its words
  - [ ] "There is no file called" says to give the file the last answer named
  - [ ] The words about `--out` say that no design goes among the rules, the library, the job record or the files, and that an AI's goes in the designs folder
  - [ ] The examples say "Your AI" where they say Claude, and `docs/phase6/connector.md` points to `docs/connect-your-ai.md`
