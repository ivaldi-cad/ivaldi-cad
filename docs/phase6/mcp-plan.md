# The Claude connector (MCP server): the plan, for Dave's yes or no

_Phase 6, 8 Dec 2026. Dave said yes to (a) the same day (DECISIONS.md, "Connector kit"). Built: `packages/mcp`, tested in `packages/mcp/test/mcp.test.ts`. How to add it to the Claude app: `docs/phase6/connector.md`. The plan below is kept as it was decided; the rows marked "Checked" say what the install found._

## What it is, in plain words

The connector lets Claude (the design agent, in the Claude app or Claude Code) use Ivaldi CAD directly, the same way it already uses Fusion through the Fusion bridge, but with no screen and no bridge. Each `ivaldi` command becomes one tool Claude can call. The tool does exactly what the command does, and gives back the same answer: the plain words, and the same JSON as `--json`.

It runs on this PC only, started by the Claude app when it needs it ("stdio": no network port, no web server, no account, no hosting). Nothing leaves the PC.

## The one decision for Dave

**Q1. Install the official MCP library so the connector can be built?**

- **a) Yes: install `@modelcontextprotocol/sdk` (recommended).** It is the library Anthropic publishes for exactly this. About a day of work after the yes: the server, one test per tool, and the setup line for the Claude app.
- b) Not now: the agent keeps using the `ivaldi` command line through Claude Code, which already works end to end with no screen. The Claude app (without Claude Code) cannot use Ivaldi until (a).
- c) Write our own small connector with no library. Not recommended: the protocol still changes, and we would have to keep up with it ourselves instead of taking the published library's updates.

### What (a) installs, exactly

| What | Detail |
|---|---|
| Package | `@modelcontextprotocol/sdk` (the official TypeScript MCP SDK, from the Model Context Protocol project) |
| Version | **Checked, 8 Dec 2026**: 1.32.2, pinned exactly in `packages/mcp/package.json`. |
| Licence | **Checked, 8 Dec 2026**: MIT, on the registry and in the package's LICENSE file. |
| Pulled in with it | **Checked, 8 Dec 2026**: 91 packages, every one MIT, ISC, BSD-2-Clause or BSD-3-Clause, each listed in `THIRD_PARTY.md`. Most are the SDK's HTTP transport (express, hono), which the connector never loads. Before the install this row said: it brings its own dependencies (it has used `zod` for input schemas, and a web server library for its HTTP transport, which we would not use). Every one of them must go in `THIRD_PARTY.md` with its licence; the existing licence test fails on any that is missing or not MIT, BSD, Apache-2.0 or ISC. If the list is long or has a licence we do not allow, the lead comes back to Dave before going on. |
| Where it is used | A new package, `packages/mcp` (Node only, on this PC). It imports the `ivaldi` command's `run()` and nothing else. |
| What the lead runs | `npm view @modelcontextprotocol/sdk version license dependencies` (read only), then, with Dave's yes, `npm install @modelcontextprotocol/sdk@<that exact version> -w packages/mcp`, then `npm test`. |

## How it works

- One tool per command, named `ivaldi_<command>`. Each tool's description is the command's words from `packages/cli/src/guide.ts` (summary, details and examples), so the guide, `ivaldi help`, `docs/phase6/agent-guide.md` and the tools can never say different things. A test will check that every command has a tool and every tool a command.
- A tool call builds the same argument list the command line would get and calls `run()` from `packages/cli/src/index.ts`. No second copy of any logic.
- The answer goes back as the plain words (text) and the JSON (structured content). Exit code 2 (a refusal) comes back as a tool error with the plain-words reason, so Claude reads why and fixes it. Exit code 1 (a check failed, or no precedent found) is a normal answer with the result in it.
- Files: designs are paths on this PC, as on the command line. The job record, the Drive backup and the "never write over a version" rule all behave exactly as they do from the command line.

## Which tools are internal

| Tool | Internal? | Why |
|---|---|---|
| `ivaldi_price` | **internal: money** | Cost, price and margin. It is only offered when the server is started with `--internal` (Dave's own Claude, on this PC). A customer-facing connector (the bed configurator later) never has it. Its answer always carries the INTERNAL line. |
| `ivaldi_record` | internal: job record | Writes the job record (and copies it to the company Drive). Fine for the design agent; never for a customer-facing connector. |
| `ivaldi_shop`, `ivaldi_render` | internal: shop files | Make shop drawings, laser files and pictures on this PC. Long jobs (a minute or more). |
| `ivaldi_rules` | no | Reads and checks a shop's rules, and writes down a change someone asks for, which does nothing until a person approves it at a terminal. No money can be in a rule file. |
| every other tool | no | Read or write design files only; no money anywhere in their answers (tested). |

## The tools and their inputs

Every input below is what the command already takes; the JSON names drop the `--`. Lengths are in inches and may be written as text (`"24-1/2"`) or a number. **Changed 8 Dec 2026 after the end-to-end walk** (`docs/phase6/end-to-end.md`): a parameter may also be a JSON array (a list, as a console's bays) or true or false (yes or no); the connector hands them to the command as JSON text and yes or no. Before, only a number or a text was taken, and an agent that wrote the bays as an array was refused. Every tool also accepts nothing else: an unknown input is a refusal, as an unknown option is on the command line.

| Tool | Command | Inputs (required in bold) |
|---|---|---|
| `ivaldi_help` | `ivaldi help [command]` | command |
| `ivaldi_templates` | `ivaldi templates [template]` | template |
| `ivaldi_rules` | `ivaldi rules` (step AI3, 25 Dec 2026) | **action** (on, check, draft, drafts, show or history), what (the file to check, the change to draft, or the draft or rule to show), by and why (for draft). Load, built-in and approve are not offered: a person does those at a terminal. |
| `ivaldi_precedents` | `ivaldi precedents` | type, text, size, near (a design file), all (true or false). At least one of type, text or near. |
| `ivaldi_new` | `ivaldi new` | **template**, **params** (name to value), **customer**, **job**, **item**, **by**, **why**, version, qty, source, out |
| `ivaldi_set` | `ivaldi set` | **design**, **by**, **why**, params (name to value), materials (a solid to what it is made of), version, out |
| `ivaldi_override` | `ivaldi override` | **design**, **action** (add, remove or list), part (for add and remove), move ([x, y, z], for add), why and by (for add and remove), force, version, out |
| `ivaldi_plate` | `ivaldi plate` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (setting name to value), holes ({ x, y, d }), slots ({ x, y, w, h, r }), notches ({ edge, at, w, depth }), corners ({ x, y, r }), version, out |
| `ivaldi_member` | `ivaldi member` | **design**, **action** (add, change, remove or frame), **name**, **by**, **why**, params (setting name to value), version, out |
| `ivaldi_flange` | `ivaldi flange` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (plate, edge, height, angle, way, from, to, name), holes and slots (as on a plate, x along the edge and y up the leg, empty lists to clear), version, out |
| `ivaldi_step` | `ivaldi step` | **design**, **action** (list, earlier, later, off, on or remove), name (all but list), by and why (all but list), version, out |
| `ivaldi_size` | `ivaldi size` | **design**, **action** (list, add, change or remove), name (all but list), params (value, note, name), by and why (all but list), version, out |
| `ivaldi_sketch` | `ivaldi sketch` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (plane, at, name), rects ({ x, y, wide, high }), circles ({ x, y, size }), slots ({ x, y, long, wide }), polygons ({ x, y, sides, size }), version, out |
| `ivaldi_extrude` | `ivaldi extrude` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (sketch, into, name, distance, way, op, material), version, out |
| `ivaldi_revolve` | `ivaldi revolve` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (sketch, into, name, axis, angle, op, material), version, out |
| `ivaldi_hole` | `ivaldi hole` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (sketch, into, name, depth), version, out |
| `ivaldi_fillet` | `ivaldi fillet` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (into, edges, r, name), version, out |
| `ivaldi_chamfer` | `ivaldi chamfer` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (into, edges, d, name), version, out |
| `ivaldi_shell` | `ivaldi shell` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (into, open, thickness, name), version, out |
| `ivaldi_combine` | `ivaldi combine` | **design**, **action** (add, change or remove), **name**, **by**, **why**, params (op, into, tool, name), version, out |
| `ivaldi_open` | `ivaldi open` | **design**, **file** (a supplier's STEP or DXF), **by**, **why**, params (name, at, turn, weight or material, unit, plane), version, out |
| `ivaldi_bought` | `ivaldi bought` | **design**, **action** (change), **name**, **params** (name, at, turn, weight or material), **by**, **why**, version, out |
| `ivaldi_check` | `ivaldi check` | **design** |
| `ivaldi_cutlist` | `ivaldi cutlist` | **design** |
| `ivaldi_parts` | `ivaldi parts` | **design** |
| `ivaldi_save` | `ivaldi save` | **design**, **what** (part, face or sketch), **name**, as (step or stl), face, out |
| `ivaldi_shop` | `ivaldi shop` | **pieces** (list of { design, qty, tag }), **drawn**, name, subtitle, date, saw, out, why |
| `ivaldi_render` | `ivaldi render` | **design**, view, width, samples, device, out |
| `ivaldi_price` | `ivaldi price` (internal) | **design**, qty |
| `ivaldi_record` | `ivaldi record` | **kind** (design, correction, customer-change, approval or backup), design (all but backup), by and why (all but backup), set |
| `ivaldi_compare` | `ivaldi compare` | **a**, **b** (the before and after design files) |
| `ivaldi_history` | `ivaldi history` | **job** (a job name or a design file) |

The input schemas, as the SDK will be given them (JSON Schema; `length` is a number or a text like `"24-1/2"`):

```json
{
  "length": { "oneOf": [{ "type": "number" }, { "type": "string" }] },
  "ivaldi_help": { "type": "object", "properties": { "command": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_templates": { "type": "object", "properties": { "template": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_rules": { "type": "object", "required": ["action"], "properties": {
    "action": { "enum": ["on", "check", "draft", "drafts", "show", "history"] }, "what": { "type": "string" }, "by": { "type": "string" }, "why": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_precedents": { "type": "object", "properties": {
    "type": { "type": "string" }, "text": { "type": "string" }, "size": { "$ref": "#/length" },
    "near": { "type": "string", "description": "a design file" }, "all": { "type": "boolean" } }, "additionalProperties": false },
  "ivaldi_new": { "type": "object", "required": ["template", "params", "customer", "job", "item", "by", "why"], "properties": {
    "template": { "type": "string" }, "params": { "type": "object", "additionalProperties": { "oneOf": [{ "type": "number" }, { "type": "string" }, { "type": "boolean" }, { "type": "array" }, { "type": "object" }] } },
    "customer": { "type": "string" }, "job": { "type": "string" }, "item": { "type": "string" }, "by": { "type": "string" }, "why": { "type": "string" },
    "version": { "type": "string" }, "qty": { "type": "integer", "minimum": 1 }, "source": { "type": "string" }, "out": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_set": { "type": "object", "required": ["design", "by", "why"], "properties": {
    "design": { "type": "string" }, "params": { "type": "object", "additionalProperties": { "oneOf": [{ "type": "number" }, { "type": "string" }, { "type": "boolean" }, { "type": "array" }, { "type": "object" }] } }, "materials": { "type": "object", "additionalProperties": { "type": "string" } },
    "by": { "type": "string" }, "why": { "type": "string" }, "version": { "type": "string" }, "out": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_override": { "type": "object", "required": ["design", "action"], "properties": {
    "design": { "type": "string" }, "action": { "enum": ["add", "remove", "list"] }, "part": { "type": "string" },
    "move": { "type": "array", "items": { "$ref": "#/length" }, "minItems": 3, "maxItems": 3 },
    "why": { "type": "string" }, "by": { "type": "string" }, "force": { "type": "boolean" }, "version": { "type": "string" }, "out": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_plate": {"type": "object", "required": ["design", "action", "name", "by", "why"], "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"at": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "from": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "to": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "ends": {"oneOf": [{"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 2}, {"type": "string"}]}}, "additionalProperties": {"oneOf": [{"type": "number"}, {"type": "string"}, {"type": "boolean"}]}}, "holes": {"type": "array", "items": {"type": "object", "required": ["x", "y", "d"], "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "d": {"$ref": "#/length"}}, "additionalProperties": false}}, "slots": {"type": "array", "items": {"type": "object", "required": ["x", "y", "w", "h"], "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "w": {"$ref": "#/length"}, "h": {"$ref": "#/length"}, "r": {"$ref": "#/length"}}, "additionalProperties": false}}, "notches": {"type": "array", "items": {"type": "object", "required": ["edge", "at", "w", "depth"], "properties": {"edge": {"enum": ["bottom", "right", "top", "left"]}, "at": {"$ref": "#/length"}, "w": {"$ref": "#/length"}, "depth": {"$ref": "#/length"}}, "additionalProperties": false}}, "corners": {"type": "array", "items": {"type": "object", "required": ["x", "y"], "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "r": {"$ref": "#/length"}}, "additionalProperties": false}}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_member": {"type": "object", "required": ["design", "action", "name", "by", "why"], "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove", "frame"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"at": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "from": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "to": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "ends": {"oneOf": [{"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 2}, {"type": "string"}]}}, "additionalProperties": {"oneOf": [{"type": "number"}, {"type": "string"}, {"type": "boolean"}]}}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_flange": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"plate": {"type": "string"}, "edge": {"enum": ["bottom", "right", "top", "left"]}, "height": {"$ref": "#/length"}, "angle": {"$ref": "#/length"}, "way": {"enum": ["up", "down"]}, "from": {"$ref": "#/length"}, "to": {"$ref": "#/length"}, "name": {"type": "string"}}, "additionalProperties": false}, "holes": {"type": "array", "items": {"type": "object", "required": ["x", "y", "d"], "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "d": {"$ref": "#/length"}}, "additionalProperties": false}}, "slots": {"type": "array", "items": {"type": "object", "required": ["x", "y", "w", "h"], "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "w": {"$ref": "#/length"}, "h": {"$ref": "#/length"}, "r": {"$ref": "#/length"}}, "additionalProperties": false}}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_step": {"type": "object", "required": ["design", "action"], "properties": {"design": {"type": "string"}, "action": {"enum": ["list", "earlier", "later", "off", "on", "remove"]}, "name": {"type": "string"}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_size": {"type": "object", "required": ["design", "action"], "properties": {"design": {"type": "string"}, "action": {"enum": ["list", "add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"value": {"$ref": "#/length"}, "note": {"type": "string"}, "name": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_sketch": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"plane": {"enum": ["top", "front", "side"]}, "at": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3},{"type": "string"}]}, "name": {"type": "string"}}, "additionalProperties": false}, "rects": {"type": "array", "items": {"type": "object", "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "wide": {"$ref": "#/length"}, "high": {"$ref": "#/length"}}, "required": ["x", "y", "wide", "high"], "additionalProperties": false}}, "circles": {"type": "array", "items": {"type": "object", "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "size": {"$ref": "#/length"}}, "required": ["x", "y", "size"], "additionalProperties": false}}, "slots": {"type": "array", "items": {"type": "object", "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "long": {"$ref": "#/length"}, "wide": {"$ref": "#/length"}}, "required": ["x", "y", "long", "wide"], "additionalProperties": false}}, "polygons": {"type": "array", "items": {"type": "object", "properties": {"x": {"$ref": "#/length"}, "y": {"$ref": "#/length"}, "sides": {"$ref": "#/length"}, "size": {"$ref": "#/length"}}, "required": ["x", "y", "sides", "size"], "additionalProperties": false}}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_extrude": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"sketch": {"type": "string"}, "into": {"type": "string"}, "name": {"type": "string"}, "distance": {"$ref": "#/length"}, "way": {"enum": ["away", "toward", "both"]}, "op": {"enum": ["new", "join", "cut", "intersect"]}, "material": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_revolve": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"sketch": {"type": "string"}, "into": {"type": "string"}, "name": {"type": "string"}, "axis": {"enum": ["x", "y"]}, "angle": {"$ref": "#/length"}, "op": {"enum": ["new", "join", "cut", "intersect"]}, "material": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_hole": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"sketch": {"type": "string"}, "into": {"type": "string"}, "name": {"type": "string"}, "depth": {"$ref": "#/length"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_fillet": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"into": {"type": "string"}, "edges": {"enum": ["X", "Y", "Z"]}, "r": {"$ref": "#/length"}, "name": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_chamfer": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"into": {"type": "string"}, "edges": {"enum": ["X", "Y", "Z"]}, "d": {"$ref": "#/length"}, "name": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_shell": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"into": {"type": "string"}, "open": {"enum": ["top", "bottom", "front", "back", "left", "right"]}, "thickness": {"$ref": "#/length"}, "name": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_combine": {"type": "object", "properties": {"design": {"type": "string"}, "action": {"enum": ["add", "change", "remove"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"op": {"enum": ["join", "cut", "intersect"]}, "into": {"type": "string"}, "tool": {"type": "string"}, "name": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "required": ["design", "action", "name", "by", "why"], "additionalProperties": false},
  "ivaldi_open": {"type": "object", "required": ["design", "file", "by", "why"], "properties": {"design": {"type": "string"}, "file": {"type": "string"}, "params": {"type": "object", "properties": {"name": {"type": "string"}, "at": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "turn": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "weight": {"$ref": "#/length"}, "material": {"type": "string"}, "unit": {"enum": ["in", "ft", "mm", "cm", "m"]}, "plane": {"enum": ["front", "top", "side"]}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_bought": {"type": "object", "required": ["design", "action", "name", "params", "by", "why"], "properties": {"design": {"type": "string"}, "action": {"enum": ["change"]}, "name": {"type": "string"}, "params": {"type": "object", "properties": {"name": {"type": "string"}, "at": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "turn": {"oneOf": [{"type": "array", "items": {"$ref": "#/length"}, "minItems": 3, "maxItems": 3}, {"type": "string"}]}, "weight": {"$ref": "#/length"}, "material": {"type": "string"}}, "additionalProperties": false}, "by": {"type": "string"}, "why": {"type": "string"}, "version": {"type": "string"}, "out": {"type": "string"}}, "additionalProperties": false},
  "ivaldi_check": { "type": "object", "required": ["design"], "properties": { "design": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_cutlist": { "type": "object", "required": ["design"], "properties": { "design": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_parts": { "type": "object", "required": ["design"], "properties": { "design": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_save": { "type": "object", "required": ["design", "what", "name"], "properties": { "design": { "type": "string" }, "what": { "enum": ["part", "face", "sketch"] }, "name": { "type": "string" }, "as": { "enum": ["step", "stl"] }, "face": { "type": "string" }, "out": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_shop": { "type": "object", "required": ["pieces", "drawn"], "properties": {
    "pieces": { "type": "array", "minItems": 1, "items": { "type": "object", "required": ["design"], "properties": {
      "design": { "type": "string" }, "qty": { "type": "integer", "minimum": 1 }, "tag": { "type": "string" } }, "additionalProperties": false } },
    "drawn": { "type": "string" }, "name": { "type": "string" }, "subtitle": { "type": "string" }, "date": { "type": "string" },
    "saw": { "type": "string" }, "out": { "type": "string" }, "why": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_render": { "type": "object", "required": ["design"], "properties": {
    "design": { "type": "string" }, "preset": { "enum": ["approval", "lit", "staged"] }, "view": { "enum": ["iso-left", "front", "iso-right", "back", "all"] },
    "frame": { "type": "string" }, "look": { "type": "string" }, "mattress": { "type": "boolean" }, "keep": { "type": "boolean" }, "width": { "type": "integer" },
    "samples": { "type": "integer" }, "device": { "enum": ["auto", "gpu", "cpu"] }, "out": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_price": { "type": "object", "required": ["design"], "properties": { "design": { "type": "string" }, "qty": { "type": "integer", "minimum": 1 } }, "additionalProperties": false },
  "ivaldi_record": { "type": "object", "required": ["kind"], "properties": {
    "kind": { "enum": ["design", "correction", "customer-change", "approval", "backup"] }, "design": { "type": "string" },
    "by": { "type": "string" }, "why": { "type": "string" }, "set": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_compare": { "type": "object", "required": ["a", "b"], "properties": { "a": { "type": "string" }, "b": { "type": "string" } }, "additionalProperties": false },
  "ivaldi_history": { "type": "object", "required": ["job"], "properties": { "job": { "type": "string" } }, "additionalProperties": false }
}
```

## Done when (HANDOFF Phase 6)

The design agent builds a new piece end to end through the connector with no screen: looks up precedents, makes the design, changes it, checks it, reads the cut list, makes the shop files and the approval set, and records each step with who and why. The same run already passes through the command line (`packages/cli/test`).

## Not in this plan

- The Shop System link (HANDOFF section 9) and any hosted connector: those come after deploy and Dave's sign-off.
- A connector for customers (the bed configurator): it would offer only the read tools, never price, record, shop or render, and is a separate decision.
