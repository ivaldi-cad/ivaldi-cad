# Third-party software and assets

Every dependency, program and texture with its licence (HANDOFF 5.5). A test
reads every package-lock.json and fails on any installed package, direct or
pulled in by another, that is missing here, has a different version, or has a
licence not allowed. A package installed at two versions lists both, comma
separated. Allowed: MIT, BSD, Apache-2.0, ISC, and LGPL only as a
separate library. Not allowed: GPL or AGPL linked into the product.

Tests run on Node's built-in runner (`node --test`), not vitest: vitest pulls in
lightningcss, which is MPL-2.0, a licence the brief does not allow (8 Dec 2026).

## npm packages

| Name | Version | Licence | Where | Why |
|---|---|---|---|---|
| replicad | 1.2.1 | MIT | `brep` (and the Phase 0 spike) | exact solids, STEP, hidden-line views |
| pdfkit | 0.21.0 | MIT | `shop` (Node only) | drawing and list PDFs (Dave, Q2, 8 Dec 2026) |
| fontkit | 3.0.0 | MIT | pulled in by pdfkit | fonts in PDFs |
| linebreak | 2.2.0 | MIT | pulled in by pdfkit | text wrapping |
| png-js | 3.0.0 | MIT | pulled in by pdfkit | PNG images (the logo) |
| @noble/ciphers | 2.4.0 | MIT | pulled in by pdfkit | PDF encryption (not used) |
| @noble/hashes | 2.5.0 | MIT | pulled in by pdfkit | PDF hashing |
| brotli | 2.2.0 | MIT | pulled in by fontkit | font decompression |
| dfa | 2.0.0 | MIT | pulled in by fontkit | text shaping |
| restructure | 3.0.2 | MIT | pulled in by fontkit | font file reading |
| unicode-properties | 2.0.2 | MIT | pulled in by fontkit | text shaping |
| unicode-trie | 3.0.0 | MIT | pulled in by fontkit and linebreak | text lookups |
| @types/pdfkit | 0.17.7 | MIT | dev tool (type check only) | pdfkit type definitions |
| playwright | 1.65.2 | Apache-2.0 | dev tool (tests, and the shop tools on this PC) | drives a real browser for the app and drawing tests, and draws the cover picture of a shop drawing set; never in a browser bundle or deployed (Dave, Q2, 8 Dec 2026) |
| playwright-core | 1.65.2 | Apache-2.0 | pulled in by playwright (tests only) | browser driver |
| @types/node | 26.6.11 | MIT | dev tool (type check only) | Node type definitions for the local server |
| undici-types | 8.9.0 | MIT | pulled in by @types/node (dev, type check only) | type definitions |
| @dimforge/rapier3d-compat | 0.12.0 | Apache-2.0 | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| @esbuild/aix-ppc64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/android-arm | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/android-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/android-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/darwin-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/darwin-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/freebsd-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-arm | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-ia32 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-loong64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-mips64el | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-ppc64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-riscv64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-s390x | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/linux-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/netbsd-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/openbsd-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/sunos-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/win32-arm64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/win32-ia32 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @esbuild/win32-x64 | 0.28.2 | MIT | dev tool (bundles the app) | esbuild native binary for one platform, installed only where it runs |
| @tweenjs/tween.js | 23.1.3 | MIT | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| @types/stats.js | 0.17.4 | MIT | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| @types/three | 0.187.0 | MIT | dev tool (type check only) | type definitions for three |
| @types/webxr | 0.5.24 | MIT | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| esbuild | 0.28.2 | MIT | dev tool (bundles the app) | bundler |
| fflate | 0.8.4 | MIT | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| meshoptimizer | 1.1.1 | MIT | pulled in by @types/three (dev, type check only) | referenced by three's type definitions |
| preact | 11.3.0 | MIT | `app` | UI |
| three | 0.187.0 | MIT | `app` | 3D view |
| replicad-opencascadejs | 1.2.1 | LGPL-2.1-only, separate WASM library | `brep` (and the Phase 0 spike) | OCCT kernel |
| @salusoft89/planegcs | 1.3.0 | LGPL-2.0-or-later, separate WASM library | `solver` | FreeCAD's 2D sketch constraint solver (Dave's yes, 13 Dec 2026), behind Ivaldi's own solver interface; no runtime dependencies; the WASM is 473 KB (169 KB compressed) and loads only when a sketch is solved |
| flatbush | 4.9.0 | ISC | pulled in by replicad | spatial index |
| opentype.js | 2.0.0 | MIT | pulled in by replicad | font outlines |
| @types/opentype.js | 1.3.10 | MIT | pulled in by replicad | type definitions |
| @typescript/typescript-aix-ppc64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-darwin-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-darwin-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-freebsd-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-freebsd-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-arm | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-loong64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-mips64el | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-ppc64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-riscv64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-s390x | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-linux-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-netbsd-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-netbsd-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-openbsd-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-openbsd-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-sunos-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-win32-arm64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| @typescript/typescript-win32-x64 | 7.0.2 | Apache-2.0 | dev tool (type check only) | TypeScript 7 native compiler for one platform, installed only where it runs |
| typescript | 7.0.2 | Apache-2.0 | dev tool (type check only) | type checking; nothing of it ships |
| @modelcontextprotocol/sdk | 1.32.2 | MIT | `mcp` (Node only, this PC) | the Claude connector, stdio only (Dave, 8 Dec 2026: "Yes, install it") |
| @hono/node-server | 2.1.11 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| accepts | 2.0.0 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| ajv | 8.20.0 | MIT | pulled in by @modelcontextprotocol/sdk and ajv-formats (connector, Node only) | JSON Schema checking inside the SDK |
| ajv-formats | 3.0.1 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | JSON Schema checking inside the SDK |
| body-parser | 2.4.0 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| bytes | 3.1.2 | MIT | pulled in by body-parser and raw-body (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| call-bind-apply-helpers | 1.0.2 | MIT | pulled in by call-bound and dunder-proto and get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| call-bound | 1.0.4 | MIT | pulled in by side-channel-map and side-channel-weakmap (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| content-disposition | 2.0.1 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| content-type | 1.0.5, 2.1.0 | MIT | pulled in by @modelcontextprotocol/sdk and body-parser and express (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| cookie | 0.7.2 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| cookie-signature | 1.2.2 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| cors | 2.8.6 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| cross-spawn | 7.1.2 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| debug | 4.4.3 | MIT | pulled in by body-parser and express and express-rate-limit (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| depd | 2.0.0 | MIT | pulled in by express and http-errors and router (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| dunder-proto | 1.0.1 | MIT | pulled in by get-proto (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| ee-first | 1.1.1 | MIT | pulled in by on-finished (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| encodeurl | 2.0.3 | MIT | pulled in by express and finalhandler and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| es-define-property | 1.0.1 | MIT | pulled in by get-intrinsic and qs (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| es-errors | 1.3.0 | MIT | pulled in by call-bind-apply-helpers and dunder-proto and es-object-atoms (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| es-object-atoms | 1.1.2 | MIT | pulled in by get-intrinsic and get-proto (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| escape-html | 1.0.3 | MIT | pulled in by express and finalhandler and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| etag | 1.8.1 | MIT | pulled in by express and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| eventsource | 3.0.7 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| eventsource-parser | 3.1.1 | MIT | pulled in by @modelcontextprotocol/sdk and eventsource (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| express | 5.3.0 | MIT | pulled in by @modelcontextprotocol/sdk and express-rate-limit (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| express-rate-limit | 8.7.5 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| fast-deep-equal | 3.1.3 | MIT | pulled in by ajv (connector, Node only) | JSON Schema checking inside the SDK |
| fast-uri | 3.1.9 | BSD-3-Clause | pulled in by ajv (connector, Node only) | JSON Schema checking inside the SDK |
| finalhandler | 2.1.1 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| forwarded | 0.2.0 | MIT | pulled in by proxy-addr (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| fresh | 2.0.0 | MIT | pulled in by express and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| function-bind | 1.1.2 | MIT | pulled in by call-bind-apply-helpers and get-intrinsic and hasown (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| get-intrinsic | 1.3.0 | MIT | pulled in by call-bound and side-channel-map and side-channel-weakmap (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| get-proto | 1.0.1 | MIT | pulled in by get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| gopd | 1.2.0 | MIT | pulled in by dunder-proto and get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| has-symbols | 1.1.0 | MIT | pulled in by get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| hasown | 2.0.4 | MIT | pulled in by get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| hono | 4.13.24 | MIT | pulled in by @hono/node-server and @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| http-errors | 2.0.1 | MIT | pulled in by body-parser and express and raw-body (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| iconv-lite | 0.7.3 | MIT | pulled in by body-parser and raw-body (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| inherits | 2.0.4 | ISC | pulled in by http-errors (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| ip-address | 10.7.7 | MIT | pulled in by express-rate-limit (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| ipaddr.js | 1.9.1 | MIT | pulled in by proxy-addr (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| is-promise | 4.0.0 | MIT | pulled in by router (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| isexe | 2.0.0 | ISC | pulled in by which (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| jose | 6.3.1 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| json-schema-traverse | 1.0.0 | MIT | pulled in by ajv (connector, Node only) | JSON Schema checking inside the SDK |
| json-schema-typed | 8.0.2 | BSD-2-Clause | pulled in by @modelcontextprotocol/sdk (connector, Node only) | JSON Schema checking inside the SDK |
| math-intrinsics | 1.1.0 | MIT | pulled in by get-intrinsic (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| media-typer | 1.1.1 | MIT | pulled in by type-is (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| merge-descriptors | 2.0.0 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| mime-db | 1.54.0 | MIT | pulled in by mime-types (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| mime-types | 3.0.2 | MIT | pulled in by accepts and express and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| ms | 2.1.3 | MIT | pulled in by debug and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| negotiator | 1.1.0 | MIT | pulled in by accepts (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| object-assign | 4.1.1 | MIT | pulled in by cors (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| object-inspect | 1.14.0 | MIT | pulled in by side-channel and side-channel-list and side-channel-map (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| on-finished | 2.4.2 | MIT | pulled in by body-parser and express and finalhandler (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| once | 1.4.0 | ISC | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| parseurl | 1.3.3 | MIT | pulled in by express and finalhandler and router (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| path-key | 3.1.1 | MIT | pulled in by cross-spawn (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| path-to-regexp | 8.4.2 | MIT | pulled in by router (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| pkce-challenge | 5.0.2 | MIT | pulled in by @modelcontextprotocol/sdk (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| proxy-addr | 2.0.8 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| qs | 6.17.1 | BSD-3-Clause | pulled in by body-parser and express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| range-parser | 1.3.0 | MIT | pulled in by express and send (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| raw-body | 3.0.2 | MIT | pulled in by @modelcontextprotocol/sdk and body-parser (connector, Node only) | the SDK's HTTP transport and sign-in; not used (the connector is stdio only) |
| require-from-string | 2.0.2 | MIT | pulled in by ajv (connector, Node only) | JSON Schema checking inside the SDK |
| router | 2.3.0 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| safer-buffer | 2.1.2 | MIT | pulled in by iconv-lite (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| send | 1.2.1 | MIT | pulled in by express and serve-static (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| serve-static | 2.2.1 | MIT | pulled in by express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| setprototypeof | 1.2.0 | ISC | pulled in by http-errors (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| shebang-command | 2.0.0 | MIT | pulled in by cross-spawn (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| shebang-regex | 3.0.0 | MIT | pulled in by shebang-command (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| side-channel | 1.1.1 | MIT | pulled in by qs (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| side-channel-list | 1.0.1 | MIT | pulled in by side-channel (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| side-channel-map | 1.0.1 | MIT | pulled in by side-channel and side-channel-weakmap (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| side-channel-weakmap | 1.0.2 | MIT | pulled in by side-channel (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| statuses | 2.0.2 | MIT | pulled in by express and finalhandler and http-errors (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| toidentifier | 1.0.1 | MIT | pulled in by http-errors (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| type-is | 2.1.0 | MIT | pulled in by body-parser and express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| unpipe | 1.0.0 | MIT | pulled in by raw-body (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| vary | 1.1.2 | MIT | pulled in by cors and express (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| which | 2.0.2 | ISC | pulled in by cross-spawn (connector, Node only) | starts a connector as a child process (the SDK's stdio client; tests) |
| wrappy | 1.0.2 | ISC | pulled in by once (connector, Node only) | a dependency of the SDK's HTTP transport; not used (the connector is stdio only) |
| zod | 4.6.7 | MIT | pulled in by @modelcontextprotocol/sdk and zod-to-json-schema (connector, Node only) | message checking inside the SDK |
| zod-to-json-schema | 3.25.2 | ISC | pulled in by @modelcontextprotocol/sdk (connector, Node only) | JSON Schema checking inside the SDK |

## Programs (separate, never linked)

| Program | Version | Licence | Where | Why |
|---|---|---|---|---|
| Node.js | 24.24.0 LTS | MIT and bundled third-party notices | Windows installer, `runtime/`, with its own `LICENSE.txt` | runs the installed app; SHA-256 checked when the installer is built |
| Inno Setup | 7.1.1 | Inno Setup License (BSD-style) | Windows installer, `Inno Setup License.txt` | builds the installer and is its setup and uninstall program; SHA-256 checked |
| Go runtime and standard library | as built into esbuild 0.28.2 | BSD-3-Clause | Windows installer, inside `esbuild.exe`, with `LICENSE-GO.txt` beside it | esbuild is written in Go |
| Blender | 4.5.10 LTS, pinned in winget | GPL | office PC; cloud sessions (`/opt/blender`, installed by the cloud setup, checksum checked) | approval renders (D3) |
| Microsoft Edge | as installed | Microsoft | office PC | Phase 0 PDF and picture tests only |
| Python | 3.10.6, already installed | PSF | office PC | runs the DXF and zip read-back in the tests |
| ezdxf (Python library) | 1.4.5, already installed for gfd-design-agent | MIT | tests only (`tools/dxf_readback.py`) | reads every laser DXF back with a library separate from the writer (HANDOFF 4.5d) |
| pypdf (Python library) | 7.2.0, already installed | BSD-3-Clause | tests only (`tools/pdf_runs.py`, `tools/pdf_svg.py`) | reads every PDF back with a library separate from the writer; both pinned in `tools/requirements.txt` and checked by `tools/preflight.mjs` before the tests run |
| pillow (Python library) | 13.0.0 | MIT-CMU (HPND) | tests only (`packages/drawings/test/cover.test.ts`) | the drawing cover test reads the cover's picture back out of the PDF with it (pypdf needs it for pictures too); pinned in `tools/requirements.txt` and checked by `tools/preflight.mjs` |
| bpy (Blender as a Python module) | 4.5.10, cloud sessions only | GPL | `/opt/blender-bpy`, started by `tools/cloud/blender`, installed by `tools/setup-cloud.sh` | the pinned Blender 4.5.10 for render tests in a cloud session, where download.blender.org is out of reach; a separate program, never linked |
| Chrome for Testing (Playwright's Chromium) | 159.0.8154.6 (playwright chromium v1255) | BSD-3-Clause and others (Chromium) | office PC, `%LOCALAPPDATA%\ms-playwright` | the browser Playwright tests run in |

## Fonts (in `tools/fonts`)

The house fonts the printed sheets use (the render check sheet, the roadmap), kept in the repo so a sheet prints the same on every computer and its text reads back from the PDF. Of these, only Barlow Regular and SemiBold ship in the app: the new screen (step S3) reads them as files from beside its own page. Unchanged files from Google Fonts (their SHA-256 sums, checked by `tests/repo-rules.test.mjs`, are in `tools/fonts/SHA256SUMS`); the licence text sits beside each.

| Font | Version | Licence | Where | Why |
|---|---|---|---|---|
| Barlow (Regular, SemiBold, Bold) | 1.408 | SIL OFL 1.1 (`tools/fonts/Barlow-OFL.txt`) | `tools/compare-renders.mjs`, `tools/roadmap-page.html`, `docs/history/roadmap-picture-2026-12-24.html`, `packages/shop/src/paper.ts`; Regular and SemiBold in the app, `packages/app/src/next/next.css`, with the licence text beside them in the build | body text of the printed sheets, names with Central European accents in the drawing and saw list PDFs, and the new screen |
| Saira Extra Condensed (Bold, ExtraBold) | 0.072 | SIL OFL 1.1 (`tools/fonts/SairaExtraCondensed-OFL.txt`), reserved font name "Saira" | `tools/compare-renders.mjs`, `tools/roadmap-page.html`, `docs/history/roadmap-picture-2026-12-24.html` | headings of the printed sheets |
