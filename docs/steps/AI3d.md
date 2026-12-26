# AI3d The help and the connector say how a bend row is typed

- **State:** to do
- **Parent:** AI3
- **Added:** 2026-12-26
- **When done:** "ivaldi help rules" and the AI connector's rules tool say how to ask for a bend row of your own.
- **Proof:** The help shows a bend row to type, and typing it as shown writes a draft. The connector's words for the tool name a bend row beside a number and a rule.
- **Size:** small
- **Waits for:** AI3c
- **Lane:** Commands
- **Files:** `packages/core/src/words/commands.ts`, `packages/mcp/src/tools.ts`, `packages/cli/src/rules-commands.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Step AI3c, 26 Dec 2026. Both take a bend row already, and a mistyped command shows how. The words of the help and of the connector's tool were in open pull requests that day, so they were left.
- **Jobs:**
  - [ ] The line for a bend row moves from `rules-commands.ts` (`BEND_LINE`) into the help, beside the one for a number
  - [ ] The connector's tool says a bend row where it says a number or a rule
