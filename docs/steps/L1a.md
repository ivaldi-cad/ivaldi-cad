# L1a The library by command and for an AI

- **State:** to do
- **Parent:** L1
- **Added:** 2026-12-25
- **When done:** You, or an AI, add a folder, list designs and search them without opening the screen.
- **Proof:** A test runs `ivaldi library` through the command line and through the AI connector: add, list, search, turn off. Both give the same list as the engine.
- **Size:** small
- **Waits for:** L1
- **Lane:** Engine
- **Files:** `packages/cli/src/index.ts`, `packages/cli/src/guide.ts`, `packages/mcp/src/tools.ts`
- **Builds:** Worker
- **Checks:** Tester
- **From:** the last job of L1, which waited for step 2.4a.
