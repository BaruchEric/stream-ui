# stream-ui — Session Handoff

> **Date:** 2026-06-12 · **Author:** Eric (with Claude) · **Repo state:** `main`, AG-UI work in commits `63119a6`…`1ae95c6` + follow-up fix/docs commits · **Versions:** core 0.8.0, `stream-ui-agui` 0.1.0 · **Status:** AG-UI integration complete locally; nothing pushed or published to npm yet.

> **Update 2026-12-29.** `main` is pushed and deploys the playground. The core is 0.11.0, tagged `v0.11.0`, and still not on npm. The registry refused the publish on 2026-12-29 with a 403: the publishing account needs two-factor authentication, and it has to be the npm user `baruch-eric`, because `@baruch-eric` is that user's scope and no other account can create a package in it. That is the maintainer's own account (commit `16c9932` moved the package to it from an earlier scope), so no rename is needed. `packages/agui` keeps its optional peer dependency until the core is published. The version jumped from 0.9.0 to match the copy vendored in the ripe app, because the core now holds everything that copy had: the `markdown` kind, a form's own `action`, a button's `payload`, the dashboard kinds (`./dashboard`), the Zod schemas with `generateSystemPrompt()`, `tools()` and `sanitizeSpec()` (`./prompt`, `zod` as an optional peer), the partial-spec parser (`./streaming`), the spec builders (`./builders`) and the Claude skill in `skills/`. The JSON Schema catalog moved from `src/schemas.ts` to `src/spec-schemas.ts`, and `src/schemas.ts` is now the Zod module. The charts module (`./charts`) prints more axis labels as the plot widens. The mock AG-UI agent answers `chart my week`, `chart my month` and `show a dashboard`. `DESIGN.md` follows the current `@google/design.md` schema, which renamed the motion variables (`--sui-motion-fast-duration`, where it was `--sui-motion-duration-fast`) and moved the dark colors into a `dark` group under `colors`. The playground has the dark editorial look that ripe's vendored copy carried, reworked so the AG-UI page shares it, the stage turns to paper for the light tokens, and the panels stack on a phone. Eight changes landed after the `v0.11.0` tag and belong in the first npm release, so publish them as 0.11.1: `parsePartialJson` reports `complete` only for a whole JSON value, every renderer draws a spec whose fields have not all arrived (`src/lenient.ts`, `src/partial-specs.test.ts`), and the test environment no longer fetches the stylesheets a parsed page links to, the light `success`, `warning` and `error` colors are darker (`#26783C`, `#8D6119`, `#BF3A3A`) and badge text is mixed toward the text color so each reads at 4.5:1 as small text (`scripts/design-contrast.test.ts`), and the AG-UI adapter answers a render it cannot draw with `{ok:false,error}` and a follow-up run. A kind nobody registered is such a render: `render`, `append` and `createElement` take `{ strict: true }` and throw `UnknownKindError` before the container changes, and the adapter draws with it. The stylesheet no longer leans on browser defaults that a CSS reset strips: the `markdown` kind has rules for every tag it writes, a heading and a card title set their weight, a list sets its markers, and the card title rule matches only the card's own `h3`, so a heading nested in a card keeps its size (`src/styles.test.ts`). A button's hover fill now keeps its label at 4.5:1: light `primary-hover` is `#1A5FAB`, and the danger button has an `error-hover` color and a `button-danger-hover` token where it had a fixed pink.

This doc reads cold. New to the repo: read TL;DR → Quick start → Files to know (and `CLAUDE.md` for conventions). Picking up where we stopped: jump to **Concerns** then **Next steps**.

---

## TL;DR

stream-ui is a JSON-spec → DOM framework with a registry-based extension model, built so an AI agent can stream UI fragments to a user as easily as it streams text. Core (`src/`, zero deps): `ComponentSpec` JSON → registry → pure `(spec, onAction?) => HTMLElement` renderers → DOM; ~23 built-in kinds with recursive children.

This session shipped the **AG-UI protocol integration** (see `docs/agui-integration-design.md`):

- **Core registry is now self-describing** — `register(kind, renderer, schema?)` + `getSchema()`; all built-ins ship hand-authored JSON Schemas (`src/spec-schemas.ts`, which was `src/schemas.ts` until 0.11.0).
- **`packages/agui` → `@baruch-eric/stream-ui-agui`** — an AG-UI client adapter: event dispatcher (streamed text, `render_ui`/`append_ui` tool routing, CHUNK expansion, MESSAGES_SNAPSHOT), HTTP/SSE connector validated by `@ag-ui/core` schemas, run loop, plus four headless primitives: context readables, frontend tools (auto follow-up runs), `renderAndWait`/HITL (classic tool-result AND first-class interrupt/resume), and a shared-state store (RFC 6902 deltas).
- **Playground AG-UI demo** at `/agui.html`, driven by a keyword-routed mock agent (`api/agui-core.ts`) speaking schema-valid AG-UI SSE — no API key needed. Works locally (bun server) and on Vercel (`api/agui.ts` + rewrite).
- **LLM playground fixed**: gateway key alias now applies after parent-`.env` loading; server `error` SSE events propagate instead of being swallowed as "bad SSE payload".

Deliberate dependency call: adapter depends on `@ag-ui/core` + `fast-json-patch` only — NOT `@ag-ui/client` (rxjs + protobuf tree); we reimplemented SSE parse, CHUNK expansion, and the run loop in ~200 tested lines.

## Where we are

| Thing | Value |
|---|---|
| Commits this session | `04111dc` lint drift · `63119a6` Phase 1 · `867efa9` Phase 2 · `1ae95c6` Phase 3 — **not pushed** |
| Tests | 176 passing across 18 files (happy-dom; recorded AG-UI event sequences for the adapter) |
| Gates | typecheck · lint · test · build · playground:build all green |
| npm | **neither package published** (`@baruch-eric/stream-ui` 404s on the registry) |
| AG-UI protocol | SDK 0.0.57, 33 event types, pre-1.0; their TS SDK lives at `sdks/typescript/packages/*` |
| Listing material | `docs/agui-listing.md` (prepared, NOT submitted — their flow is issue-first) |

### What works today (verified)

- LLM playground in the browser via Vercel AI Gateway (key from `~/Arik/dev/.env`); falls back to mock on agent errors.
- AG-UI mock endpoint over real SSE (curl-verified) and `/agui.html` demo flows: generative-UI form, HITL confirm, interrupt+resume, shared-state counter, frontend `get_local_time` tool.
- Adapter behaviors locked by tests: progressive text, tool-call arg buffering, snapshot-embedded tool calls, abort/RUN_ERROR rejecting pending HITL waits with `RunCancelledError`, late-click no-ops, partial-resume refusal.

## Concerns (ranked)

### 🔴 Critical — before anyone else uses this

- **Publish both packages to npm.** Until then `packages/agui` carries a `peerDependenciesMeta.optional: true` hack so installs don't 404 — remove it on publish. The core is 0.11.0 (tag `v0.11.0`) and the adapter 0.1.0; publish the core first.
- **Nothing is pushed** — `main` is several commits ahead of origin; pushing deploys Vercel.

### 🟡 Real — should fix soon

- AG-UI is pre-1.0 and moving; re-verify against latest `@ag-ui/core` right before publishing/listing.
- `playground/main.ts` is a 1031-line untested DOM app; the new `AgentStreamFailure` path has no test coverage (no browser-test harness in repo).
- Tool-call args render only at `TOOL_CALL_END`; progressive partial-args rendering (untruncate-json style) was deferred by design.

### 🟠 Annoying

- `kindsAsTools` (one tool per registered kind) is described in the design doc as opt-in but not implemented — only `render_ui`/`append_ui` exist.
- `ACTIVITY_*` and backend `TOOL_CALL_RESULT` events are callback-only (no default rendering).
- `agent.sendAction(event)` from the design-doc API sketch was not built; the demo wires `onAction` → `sendMessage(JSON)` manually.

### 🟢 Cosmetic / future

- Playground has no favicon (console 404 noise).
- React wrapper hooks over the adapter (kickoff explicitly deferred).
- a11y pass on built-in renderers.

## Next steps (ranked)

### MUST — before this is real

1. Commit the pending bugfix; push when ready to deploy (push to `main` deploys Vercel).
2. Publish `@baruch-eric/stream-ui`, then `@baruch-eric/stream-ui-agui` (drop the optional-peer hack; verify README quickstarts against the published artifacts).
3. Test the adapter against a **real** AG-UI server (LangGraph or Pydantic AI dojo example), not just the mock.

### SHOULD — next 1–2 sessions

4. Open the ag-ui Clients-table issue per `docs/agui-listing.md` (issue-first, packages must be live).
5. Add `agent.sendAction(event)` with an overridable ActionEvent→message mapper.
6. Generate the LLM system-prompt spec reference in `api/agent-core.ts` from `BUILTIN_SCHEMAS` instead of the hand-written prose block (single source of truth).

### COULD

7. Progressive partial-args rendering; `kindsAsTools`; activity-event rendering; React hooks package.

## Quick start for a fresh session

```bash
bun install
bun run playground:full        # vite :5173 + bun server :3030
# → http://localhost:5173            LLM playground (needs AI_GATEWAY_API_KEY or
#                                     VERCEL_AI_GATEWAY_API_KEY in a parent .env)
# → http://localhost:5173/agui.html  AG-UI demo (no key needed)

bun run typecheck && bun run lint && bun run test && bun run build   # gates
bun run test -- packages/agui  # adapter tests only
```

## Files to know

| File | Why |
|---|---|
| `CLAUDE.md` | Conventions, commands, architecture, workspace-resolution scheme — read first |
| `docs/agui-integration-design.md` | The event-mapping table + API design the adapter implements |
| `src/types.ts` ↔ `src/spec-schemas.ts` | Spec union ↔ JSON Schemas — **must stay in sync** |
| `packages/agui/src/agent.ts` | Run loop; all client→agent data rides the next `RunAgentInput` |
| `packages/agui/src/events.ts` | AG-UI event → DOM dispatcher (never throws; a render it cannot draw, an unknown kind included, answers `{ok:false,error}`) |
| `api/agui-core.ts` | Mock AG-UI agent (also the executable spec of what servers send) |
| `api/agent-core.ts` | LLM agent core + gateway key aliasing (ordering matters) |
| `docs/agui-listing.md` | Prepared ag-ui listing material + pre-submission checklist |

## Open questions for the next session

- Should a successful `render_ui` trigger an automatic follow-up run? Today its `{ok:true}` tool message rides the *next* user-triggered run. `registerTool` handlers auto-run, and since 2026-12-29 so does a render the page could not draw (`{ok:false,error}`). CopilotKit defaults to follow-up — revisit when testing against real agent frameworks.
- Interrupts with no matching HITL tool surface via `onInterrupt` + manual `resolveInterrupt()` — is that enough, or do we want a default renderer driven by `responseSchema`?
- Version policy for tracking the pre-1.0 AG-UI protocol (pin exact vs caret).

## Loose ends from this session

- `stream-ui-agui-kickoff-prompt.md` at the repo root is the prompt that drove this session — kept for provenance; delete at will.
- Speculative directions from the April handoff (MCP server, JSON-Patch differential streaming, form-as-API, multi-agent UI, …) still stand; note that STATE_DELTA already brought JSON-Patch into the stack via the shared-state store.
