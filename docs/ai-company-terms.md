# AI programs inside Ivaldi: what each company allows

Step AI2 of `PLAN.md`, read by our IT & Security bot. The draft questions at the end have not been sent. Read again before Ivaldi ships to any other shop.

All pages read 24 Dec 2026, on the companies' own sites. A page date is given where the page shows one. This is a reading of public pages, not legal advice.

| Company | Its program over Agent Client Protocol (ACP) | Its program in a built-in terminal | Connector on the person's own computer |
|---|---|---|---|
| Anthropic (Claude Code) | **Not allowed** with a Claude plan login unless Anthropic approves. Allowed with an API key. The page does not name ACP. | **Allowed, with conditions**: agree to the Commercial Terms, program unmodified, person signs in themselves. | Yes: Claude Code, Claude Desktop |
| OpenAI (Codex) | **Not allowed** with Codex's own ChatGPT login if Ivaldi is commercial or hosted. Tolerated for a local or open-source app, but OpenAI recommends moving to Sign in with ChatGPT. | **Not said** | Yes: ChatGPT desktop app, Codex CLI, IDE extension |
| Google (Antigravity) | **Allowed**, and named as an example. | **Allowed by the general wording**; a terminal is not named. | Yes: Antigravity app and CLI |

## The three main pages

**Google: confirmed.** [Terms, section 6](https://antigravity.google/terms) (no date shown) and [FAQ](https://antigravity.google/docs/faq).
- Allowed: "running the unmodified Antigravity harness through its supported interfaces", such as "wrapping it with a third-party user interface (e.g., via agent client protocol)".
- Barred: "using entitlements or credentials (such as OAuth tokens) provided by the Antigravity service directly within third-party software". Also barred: using it as "a raw model proxy for an external agent loop", and sharing or pooling accounts.
- [Another Google page](https://aistudio.google.com/docs/google-ai-plan-in-other-apps) describes a third-party app, T3 Code, doing this: it "runs the official Google Antigravity runtime over the Agent Client Protocol (ACP)".
- Caution: replies on Google's own forum disagree. [19 Oct 2026](https://discuss.ai.google.dev/t/190447) said no to a paid desktop app. [17 Dec 2026](https://discuss.ai.google.dev/t/215057) said ACP is permitted, and that Google "does not maintain a per-tool approval list". The later reply matches today's terms. Users there also report suspensions while using ACP; the cause is not stated.

**Anthropic: confirmed, with a split between the two ways.** [Legal page](https://code.claude.com/docs/en/legal-and-compliance) and [Agent SDK page](https://code.claude.com/docs/en/agent-sdk/overview).
- Running Claude Code in a product "requires agreeing to our Commercial Terms of Service". Also: "The Claude Code binary must not be modified", and "Each end user must authenticate with their own Anthropic API key, Claude subscription plan credentials", or a cloud provider login.
- The rules do not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
- Barred: developers "may not collect, store, or intermediate Claude.ai credentials or session tokens".
- SDK page: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK."
- The [ACP adapter for Claude](https://github.com/agentclientprotocol/claude-agent-acp) says it works "by using the official Claude Agent SDK", so I read that rule as covering it.
- The pages do not fully agree. A [help page](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) (30 Oct 2026) says "third-party app usage still draw from your subscription limits". That describes billing. It does not give permission.

**OpenAI: confirmed, but a second page says more.** [Sign-in page](https://learn.chatgpt.com/docs/auth): Codex has its own ChatGPT sign-in, and the page says nothing about another program embedding it.
- [Codex app-server page](https://learn.chatgpt.com/docs/app-server): "App-server authentication has never been permitted for commercial or hosted services." The [ACP adapter for Codex](https://github.com/agentclientprotocol/codex-acp) says it "starts the Codex App Server", so this applies to it.
- Same page: a local or open-source app already using it "can continue using it, though we recommend migrating to Sign in with ChatGPT".
- Sign in with ChatGPT is not only a partner program. [Developer page](https://developers.openai.com/siwc/token-sharing-open-source): it is documented for "open-source and locally hosted apps"; for "a paid or remotely hosted app" you fill in an interest form. With it, Ivaldi itself would hold the login token, which the current plan rules out.

## If a plan login is not allowed: API key

All three accept an API key, billed by use to the key's owner and separate from the subscription. Anthropic also offers [linked billing](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account): customers "pay Anthropic directly, without sharing an API key".

## Connectors: the person's own AI app drives Ivaldi

| Company | Can use a connector on the person's computer | Internet address only | Plans |
|---|---|---|---|
| Anthropic | [Claude Code](https://code.claude.com/docs/en/mcp), [Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop), Cowork when it runs locally | claude.ai on the web, phone apps | [Internet connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp): all plans, Free limited to one. Local: no plan limit found. Team and Enterprise owners can restrict extensions. |
| OpenAI | [ChatGPT desktop app, Codex CLI, IDE extension](https://learn.chatgpt.com/docs/extend/mcp) | ChatGPT on the web, or through OpenAI's Secure MCP Tunnel | [Web, full support](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt): Business, Enterprise, Edu. Local: no plan limit found. |
| Google | [Antigravity app and CLI](https://antigravity.google/docs/mcp) | [Gemini app](https://support.google.com/gemini/answer/17209137), web and phone | Antigravity: any individual plan, free included. Gemini app: personal account, 18 or over, US, English. |

I found no term against a person connecting their own CAD program this way. Google's Antigravity terms list MCP servers as a permitted extension.

## What is sent, and training

- **Anthropic**: personal plans (Free to Ultra) are used for training [when the setting is on](https://code.claude.com/docs/en/data-usage). Team, Enterprise and API are not, unless the customer opts in.
- **OpenAI**: personal plans [may be used](https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance). Turn off "Improve the model for everyone" under Settings, Data controls. Business and API are off by default.
- **Google Antigravity**: used to improve products unless changed in settings, and staff may read it: "Please don't submit confidential information". Gemini Team plans are off by default. The [Gemini API](https://ai.google.dev/gemini-api/terms) uses content on the unpaid tier and not on the paid tier.
- **One company's AI checking another's work**: no rule found that names this. All three bar using the service or its output to build competing AI models.

## Not allowed, one line each

- **Anthropic**: offering Claude plan login in your product without approval, handling Claude logins, changing Claude Code, reselling usage.
- **OpenAI**: Codex app-server login in a commercial or hosted product; sharing accounts; passing API keys between parties.
- **Google**: using Antigravity logins outside Antigravity, changing it, using it as a raw model feed, pooling accounts.

## Upkeep and risk

**ACP**: well kept. Apache 2.0, run jointly by Zed and JetBrains under interim governance, last release 22 Dec 2026, no published advisory found for its main package. It moves fast: version 2 is in beta and the Claude and Codex adapters release several times a week, so pin exact versions.

**xterm.js**: well kept but slow to release. MIT, last code change 27 Nov 2026, stable 6.0.0 is a year old, one published advisory (2019, old package). It only draws the screen: a separate piece, such as node-pty, must run the program.

**Risks of starting another company's program from ours**
- It runs with the person's full rights: it can read, change and delete files and run commands. Start it in the project folder only, keep its own permission prompts on, and never pass flags that skip them.
- It can be steered by text inside a drawing or file, and a fake program of the same name could be started. Use the full path of the official install, and do not download or update it silently.
- In a terminal, any script on the same page can read keystrokes and type commands. xterm.js's [security guide](https://xtermjs.org/docs/guides/security/) says it "exposes direct shell access to any Javascript code on that page". Give it its own window with no outside scripts.
- Never read, copy, log or back up the programs' login files.

## Draft questions (not sent)

**To Anthropic (sales contact form):** "Our desktop CAD program would start the person's own installed, unmodified Claude Code. They sign in through your own flow and we never see the login. (1) Is a built-in terminal allowed under your Commercial Terms? (2) Is it also allowed through the Agent Client Protocol adapter, which uses the Agent SDK, with the person's own Claude plan? If that needs approval, how do we apply?"

**To OpenAI:** "Our desktop CAD program would start the person's own installed, unmodified Codex, which keeps its own ChatGPT login. (1) Is it allowed to show the Codex CLI in a built-in terminal if our program is sold? (2) Is it allowed through Codex app-server while the program is free and local, and what changes when it is sold?"

**To Google (optional):** "Your terms allow wrapping unmodified Antigravity through Agent Client Protocol. Does that also cover a paid desktop program, and showing the Antigravity CLI in a built-in terminal, on personal Google AI plans?"

## In three lines

1. Google allows both ways on today's terms. Claude Code is allowed in a terminal once the Commercial Terms are accepted. Claude over ACP needs approval or an API key.
2. OpenAI is the weak spot: Codex over ACP is barred with a ChatGPT login once Ivaldi is commercial, and the terminal is not covered in writing.
3. Pick: build the connector first, since all three companies' desktop tools support it and Ivaldi touches no login. Add the terminal next, and ACP for Antigravity only, until Anthropic and OpenAI answer.
