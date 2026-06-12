# Kickoff prompt: stream-ui × AG-UI integration

Paste everything below into a fresh Claude Code session opened in the `stream-ui` repo.

---

## Mission

Integrate stream-ui with the AG-UI protocol (https://github.com/ag-ui-protocol/ag-ui) so any AG-UI-compatible agent (LangGraph, Pydantic AI, Google ADK, Claude Agent SDK, Mastra, etc.) can drive stream-ui's renderer with zero custom backend code — and adapt the best concepts from CopilotKit (https://github.com/CopilotKit/CopilotKit) **as free, headless, framework-agnostic primitives**, without adopting their framework, runtime, or React dependency.

The endgame: stream-ui becomes a community **AG-UI client** good enough to be listed in the ag-ui repo's Clients table (where today only CopilotKit and a terminal client exist — a vanilla-DOM client is an open gap).

## Context: what stream-ui is today

- `@baruch-eric/stream-ui`: a small framework-agnostic renderer. Agents emit `ComponentSpec` JSON → registry dispatches to pure `(spec, onAction?) => HTMLElement` renderers → DOM. ~20 built-in kinds (text, card, stack, row, grid, form, button, table, …) with recursive `children` composition. `register()` adds custom kinds; `listKinds()` can feed an agent's tool schema. User interactions fire `ActionEvent { action, payload? }` back through a handler.
- It is intentionally agent-agnostic and has **no transport layer** — spec delivery and the agent loop are currently ad-hoc per consumer.
- Core principles to preserve: vanilla-DOM core with zero framework deps, pure-function renderers, registry as the single extension point, MIT license, tiny dependency footprint.

## Phase 0 — Research before writing code

1. Read the AG-UI docs (https://docs.ag-ui.com) and the protocol spec. Learn the ~16 standard event types exactly (lifecycle, text-message streaming, tool-call streaming, state snapshot/delta, custom/raw events) — do not work from memory.
2. Read the TypeScript SDK source/docs: `@ag-ui/core` (event types, message types) and `@ag-ui/client` (`AbstractAgent`, `HttpAgent`, SSE transport, middleware). Decide whether to depend on `@ag-ui/client` or implement a minimal event consumer against `@ag-ui/core` types only — recommend whichever keeps the dependency tree smallest, and justify the choice in the design doc.
3. Study 2–3 AG-UI Dojo examples (https://github.com/ag-ui-protocol/ag-ui/tree/main/apps/dojo), especially `tool_based_generative_ui` and `shared_state` — these are the two features stream-ui maps onto most directly.
4. Skim CopilotKit's docs for the concepts listed below — to understand the *developer experience* they provide, not to copy implementation.

Write findings to `docs/agui-integration-design.md` (event-type → stream-ui behavior mapping table, package layout, API sketch) before implementing. Keep it under 200 lines.

## Phase 1 — `@baruch-eric/stream-ui-agui` adapter package

A new package (workspace or `packages/` dir as the repo layout dictates) that connects an AG-UI event stream to stream-ui:

- **Inbound**: consume AG-UI run events. Tool calls whose name matches a registered stream-ui kind (or a designated `render_ui` tool) become `ComponentSpec`s passed to `render`/`append` on a target container. Streamed text-message events render progressively via the existing `text`/`paragraph` kinds (append/patch as content streams).
- **Outbound**: stream-ui `ActionEvent`s become AG-UI inputs on the next run (tool results / user messages — follow whatever the spec prescribes for frontend-initiated events).
- **Tool schema generation**: derive the agent-facing tool/JSON-schema from `listKinds()` + per-kind spec shapes, so registering a custom kind automatically makes it available to the agent. This is the registry's superpower — make it first-class.
- Transport: support the reference HTTP/SSE connector out of the box; keep the consumer transport-agnostic (accept any AG-UI event source/observable).

## Phase 2 — Adapt CopilotKit's best concepts (headless, vanilla, free)

Port the *concept*, not the API. No React in core; the existing React wrapper package can add thin hooks later.

1. **Context readables** (their `useCopilotReadable`): a `readables` registry — `addReadable(key, () => value)` — whose snapshot is attached to each AG-UI run as context, so the agent sees live app state. Plain functions, no hooks.
2. **Frontend tools** (their `useCopilotAction`): `registerTool(name, schema, handler)` — agent-callable functions that execute in the browser and return results into the run. Distinct from render kinds: tools *do*, kinds *show*. A tool's handler may itself call `render()` (that's their "generative UI render" pattern).
3. **Human-in-the-loop** (their `renderAndWait`): `renderAndWait(spec, container) => Promise<ActionEvent>` — render an interactive spec, pause the agent run, resolve when the user acts, feed the result back as the tool result. This is the highest-value concept; design it carefully around AG-UI's tool-call lifecycle.
4. **Shared state** (their `useCoAgent` / AG-UI `STATE_SNAPSHOT`/`STATE_DELTA`): a small observable store the adapter keeps in sync with agent state via snapshot + JSON-Patch delta events, with `subscribe()` for the app and a way to send state mutations back.

Explicitly **out of scope**: chat UI components, a backend runtime, provider/LLM wiring, anything resembling CopilotKit Cloud. stream-ui stays headless — that's the differentiator (CopilotKit charges for headless; we are headless-only and free).

## Phase 3 — Prove it works

- Extend the existing playground: a demo where a real AG-UI agent (use the reference HTTP implementation, or the mock keyword-routed agent speaking AG-UI events) drives the renderer — include one generative-UI flow, one human-in-the-loop confirm flow, and one shared-state flow.
- Integration tests with vitest: feed recorded AG-UI event sequences through the adapter and assert on resulting DOM + emitted outbound events. Unit-test the event→spec mapping and the renderAndWait lifecycle (including run cancellation/error events).
- Update the README: new architecture diagram (agent → AG-UI events → adapter → registry → DOM; actions flow back), quickstart for connecting to any AG-UI agent.
- Prepare (but do not submit) the material for an ag-ui repo integration listing: short description + link, per their CONTRIBUTING guide.

## Constraints

- bun for everything (`bun add`, `bun test` via vitest, tsup for builds). TypeScript strict. MIT.
- Zero runtime deps in the core renderer package; the adapter package may depend on `@ag-ui/core` (and `@ag-ui/client` only if justified in the design doc).
- Follow existing repo conventions (naming, file layout, test style). Pure functions over classes where reasonable, matching the existing renderer style.
- TDD: write the failing test first for each mapping/behavior, then implement.
- Run typecheck, lint, tests, and build before declaring any phase done. Commit per phase with conventional-commit messages. Do NOT push.

## Definition of done

A developer can: start any AG-UI-compatible agent backend, point the adapter at its endpoint, and watch the agent compose stream-ui components live, call frontend tools, pause for human confirmation, and sync shared state — with custom registered kinds automatically exposed in the agent's tool schema. All gates green, design doc and README current.

Start with Phase 0 now. After the design doc is written, pause and present the event-mapping table and package layout for review before implementing Phase 1.
