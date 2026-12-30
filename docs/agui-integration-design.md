# AG-UI integration design

> **Status (2026-06-12): implemented.** Phases 1–3 are built and committed
> (`63119a6`, `867efa9`, `1ae95c6`); 176 tests green. Known deviations from this
> design: `kindsAsTools` and progressive partial-args rendering deferred;
> `sendAction` not yet exposed (wire `onAction` manually); HITL lives in
> `hitl.ts` with tool registries in `agent.ts` rather than a single `tools.ts`.
> Current state, concerns, and next steps: see `docs/HANDOFF.md`.

Goal: make stream-ui a first-class AG-UI client. A new adapter package consumes AG-UI run
events and drives the existing registry/renderer core; user interactions and frontend-tool
results flow back per the protocol. Core stays vanilla-DOM, zero-dep, headless.

Protocol facts verified against `ag-ui-protocol/ag-ui` @ main (June 2026), SDK v0.0.57.
Note: the SDK now lives at `sdks/typescript/packages/*` and the event enum has grown to 33
members (the "~16 events" figure in older docs is outdated).

## Dependency decision: `@ag-ui/core` + `fast-json-patch`, not `@ag-ui/client`

| | `@ag-ui/client` | minimal consumer on `@ag-ui/core` |
|---|---|---|
| Runtime deps | core, encoder, proto, **rxjs 7.8.1**, zod, fast-json-patch, uuid, compare-versions, untruncate-json | **zod** (via core) + **fast-json-patch** (zero-dep) |
| What we'd use | runAgent loop, subscriber, abort, chunk expansion, event verify | n/a — reimplement ~200 lines (SSE parse, CHUNK expansion, run loop) |
| What we'd never use | rxjs observables, protobuf transport, middleware/version shims | — |

Recommendation: **depend on `@ag-ui/core` only** (event/type zod schemas = wire source of
truth), plus `fast-json-patch` for RFC 6902 STATE_DELTA application (same library the
reference client uses). rxjs alone is heavier than all of stream-ui; the protobuf transport
is optional on the wire (SSE is the default). The three behaviors we reimplement are small,
pure, and locked down by recorded-event integration tests. IDs via `crypto.randomUUID()`
(native), no uuid dep. Unknown/future event types are warn-and-skip (`safeParse`), so
protocol growth degrades gracefully.

## Package layout

Repo becomes a bun workspace; the core package stays at the root untouched (no path churn
for `src/`, `api/`, `playground/`, vite, vercel):

```
package.json                  @baruch-eric/stream-ui (unchanged) + "workspaces": ["packages/*"]
src/ api/ playground/ ...     as today
packages/agui/
  package.json                @baruch-eric/stream-ui-agui
                              deps: @ag-ui/core, fast-json-patch, @baruch-eric/stream-ui (peer + workspace dev)
  src/
    index.ts                  public API
    events.ts                 event-stream consumption: dispatch loop, CHUNK expansion
    http.ts                   reference HTTP/SSE connector (POST RunAgentInput, parse SSE)
    tools.ts                  frontend-tool registry + renderAndWait lifecycle
    schema.ts                 tool/JSON-schema generation from the kind registry
    readables.ts              readables registry → RunAgentInput.context
    state.ts                  shared-state store (snapshot + JSON-Patch, subscribe)
    *.test.ts                 vitest + happy-dom, same style as core
```

Core (`src/`) changes are minimal and dependency-free:
- `register(kind, renderer, schema?)` — optional plain-JSON-Schema per kind; new
  `getSchema(kind)`. Built-in kinds get hand-authored schemas in a new `src/schemas.ts`
  (plain objects, no zod), replacing the prose spec list in `api/agent-core.ts`'s prompt.

## Inbound: AG-UI event → stream-ui behavior

| AG-UI event | Adapter behavior |
|---|---|
| RUN_STARTED | begin run; `onLifecycle` callback; mark busy |
| RUN_FINISHED | resolve run; if `outcome.interrupts` → route to renderAndWait (interrupt mode) |
| RUN_ERROR | reject run promise; reject pending renderAndWait waits; `onError` |
| STEP_STARTED / STEP_FINISHED | `onLifecycle` callback only (no DOM default) |
| TEXT_MESSAGE_START | `append({kind:'paragraph', content:''})` keyed by `messageId` |
| TEXT_MESSAGE_CONTENT | patch that element's text: `content += delta` (progressive) |
| TEXT_MESSAGE_END | finalize message; `onMessage` callback |
| TEXT_MESSAGE_CHUNK / TOOL_CALL_CHUNK | expand to START/CONTENT(ARGS)/END (reference transform) |
| TOOL_CALL_START | open args buffer keyed by `toolCallId`; record tool name |
| TOOL_CALL_ARGS | accumulate JSON-string delta (v1: parse at END; partial-parse later) |
| TOOL_CALL_END | parse args → route (see routing table below) |
| TOOL_CALL_RESULT | backend-tool result: `onToolResult` callback only |
| STATE_SNAPSHOT | replace store state; notify subscribers |
| STATE_DELTA | `fast-json-patch` apply (validate, non-mutating); on failure warn + skip (reference behavior) |
| MESSAGES_SNAPSHOT | reconcile transcript; **also route any embedded `toolCalls`** — some servers deliver tool calls only this way |
| ACTIVITY_SNAPSHOT / ACTIVITY_DELTA | `onActivity` callback only (v1) |
| REASONING_* (and deprecated THINKING_*) | `onThinking(delta)` callback (playground shows it); no DOM default |
| RAW / CUSTOM | `onRaw` / `onCustom` callbacks |
| unknown future type | warn + skip |

Tool-call routing at TOOL_CALL_END, in precedence order:

| Tool name | Action |
|---|---|
| `render_ui` / `append_ui` (designated render tools) | `render(args.spec, container)` / `append(...)`; tool result `{ok:true}` queued. No usable spec, a kind nobody registered, or a renderer that throws: tool result `{ok:false,error}` and a follow-up run |
| registered HITL tool | render its spec via renderAndWait; **hold** result until user acts. A spec that cannot be drawn: `{ok:false,error}` as the tool result, or a `cancelled` resume entry in interrupt mode, and a follow-up run |
| registered frontend tool | run handler; queue result as `role:"tool"` message; auto-run next turn |
| matches a registered kind (opt-in `kindsAsTools`) | treat args as the spec; render |
| anything else | `onUnhandledToolCall` callback |

## Outbound: stream-ui → AG-UI

AG-UI has no client→server event channel; everything client-initiated rides on the **next
run's `RunAgentInput`**: `{threadId, runId, state, messages, tools, context, forwardedProps,
resume?}`.

- **ActionEvent → input.** During a renderAndWait hold → `{role:'tool', toolCallId, content:
  JSON.stringify(event)}` (or a `resume` entry in interrupt mode). Otherwise → a user message
  with the JSON-stringified ActionEvent (default mapper overridable via `actionToMessage`).
- **Frontend tool result** → `role:"tool"` message referencing `toolCallId`, then auto-run.
- **Failed render** → `role:"tool"` message `{ok:false,error}`, then auto-run so the agent can
  send a corrected spec. The auto-run waits while a HITL hold or an interrupt is open, and
  `maxToolRounds` caps it.
- **Readables** → `context: [{description, value: JSON.stringify(get())}]`, snapshotted per run.
- **Shared state** → `state` field carries the full store on every run; `store.set()` is
  local-only until the next run (matches reference semantics).
- **Tool schemas** → `tools: [...renderTools(fromRegistry), ...frontendTools, ...hitlTools]`.
  `render_ui`/`append_ui` take `{spec}` where the schema is `anyOf` of every registered
  kind's schema (fallback: permissive `{kind: string}` for schema-less custom kinds).
  Registering a kind with a schema automatically updates the agent's tool surface.

## renderAndWait lifecycle

`renderAndWait(spec, container, opts?) => Promise<ActionEvent>` — standalone primitive:
render interactive spec, resolve on first ActionEvent. Integration:
`registerHitlTool(name, schema, argsToSpec)`:

1. Agent emits TOOL_CALL_START/ARGS/END for the tool; run ends (classic) or RUN_FINISHED
   carries `outcome:{type:'interrupt'}` (newer servers).
2. Adapter renders `argsToSpec(args)`; promise pends. UI stays interactive after the run.
3. User acts → ActionEvent → tool message (classic) or `resume:[{interruptId, status:
   'resolved', payload}]` → adapter starts the next run automatically.
4. Cancellation: `abort()` or RUN_ERROR rejects the pending promise with `RunCancelled`;
   a late ActionEvent after rejection is a no-op. (Upstream leaves this undocumented —
   we define it and test it.)
5. Interrupt-mode bookkeeping: all pending interrupts must be resolved/cancelled before the
   next run (protocol requirement); the adapter tracks them and refuses a partial resume.

## Public API sketch

```ts
import { createAguiAgent, renderAndWait } from '@baruch-eric/stream-ui-agui'

const agent = createAguiAgent({
  url: 'http://localhost:8000/agent',     // or source: (input) => AsyncIterable<AguiEvent>
  container: document.getElementById('ui')!,
  threadId?, headers?, initialState?,
  onThinking?, onError?, onLifecycle?, onCustom?, ...
})

agent.sendMessage('Make me a signup form')         // user msg + run
agent.sendAction(event)                            // ActionEvent → input + run
agent.addReadable('cart', () => cart, 'Current cart')
agent.registerTool('play_sound', schema, async (args) => {...})  // tools *do*
agent.registerHitlTool('confirm_order', schema, (args) => spec)  // pause for human
agent.state.get() / .set(next) / .subscribe(fn)    // shared state store
agent.abort();  agent.dispose()
```

Transport-agnostic: the consumer takes any `(input: RunAgentInput) => AsyncIterable<AguiEvent>`;
`http.ts` provides the reference SSE implementation (POST JSON, `Accept: text/event-stream`,
`data:` lines parsed/validated via core's `EventSchemas`).

## Phases

1. **Phase 1**: workspace + adapter package: events.ts, http.ts, schema.ts, render-tool
   routing, text streaming. TDD against recorded event sequences.
2. **Phase 2**: readables, frontend tools, renderAndWait (both modes), shared-state store.
3. **Phase 3**: playground demo (generative UI, HITL confirm, shared state), README,
   ag-ui listing material (their CONTRIBUTING requires opening an issue first).

## Sources

- `sdks/typescript/packages/core/src/{events,types}.ts` (33-event enum, RunAgentInput)
- `sdks/typescript/packages/client/src/{agent,transform,apply,interrupts}` (reference semantics)
- `docs/concepts/{tools,state,interrupts,events}.mdx`; `apps/dojo` `tool_based_generative_ui`,
  `shared_state`, `human_in_the_loop`; `apps/client-cli-example` (minimal headless client)
- CopilotKit v2 concept docs (`useAgentContext`, `useFrontendTool`, `useHumanInTheLoop`,
  `useAgent`) — concept source for readables/tools/HITL/shared-state naming
