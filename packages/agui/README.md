# @baruch-eric/stream-ui-agui

[AG-UI protocol](https://docs.ag-ui.com) adapter for
[stream-ui](https://github.com/BaruchEric/stream-ui): connect any AG-UI-compatible
agent backend (LangGraph, Pydantic AI, Mastra, CrewAI, custom servers, …) to the
vanilla-DOM stream-ui renderer with zero custom protocol code.

```
                 AG-UI events (SSE)
┌────────────┐   RUN_* · TEXT_MESSAGE_*    ┌─────────────────┐  spec   ┌──────────┐   ┌─────┐
│ any AG-UI  │ ──TOOL_CALL_* · STATE_*───▶ │ stream-ui-agui  │ ──────▶ │ registry │ ─▶│ DOM │
│   agent    │                             │     adapter     │         └──────────┘   └─────┘
└────────────┘ ◀──── RunAgentInput ─────── └─────────────────┘ ◀─ ActionEvent { action, payload }
          (messages · tools · context · state · resume)
```

## Install

```bash
bun add @baruch-eric/stream-ui-agui @baruch-eric/stream-ui
```

## Quickstart

```ts
import { createAguiAgent } from '@baruch-eric/stream-ui-agui'

const agent = createAguiAgent({
  url: 'http://localhost:8000/agent', // any AG-UI HTTP/SSE endpoint
  container: document.getElementById('ui')!,
})

await agent.sendMessage('Build me a signup form')
```

Streamed text messages render progressively; `render_ui` / `append_ui` tool calls
become `render()` / `append()` against the registry. The tool schema the agent sees
is derived from the kind registry — `register('gauge', renderer, gaugeSchema)` in
the core package instantly widens what the agent may draw.

## Primitives

```ts
// Context readables — live app state, snapshotted into every run's context
agent.addReadable('cart', () => cart, 'Current shopping cart')

// Frontend tools — agent-callable functions that run in the browser
agent.registerTool('get_local_time', schema, () => new Date().toLocaleTimeString())

// Human-in-the-loop — render UI, pause the run until the user decides.
// Supports both the classic tool-result flow and first-class interrupt/resume.
agent.registerHitlTool('confirm_order', schema, (args) => confirmCardSpec(args))

// Shared state — STATE_SNAPSHOT replaces, STATE_DELTA patches (RFC 6902);
// local set() rides back on the next run's input.state
agent.state.subscribe((state) => sidebar.update(state))
```

`renderAndWait(spec, container)` is exported standalone — render an interactive
spec, get a `Promise<ActionEvent>` that resolves on the first user action and
rejects with `RunCancelledError` on abort.

## When a spec cannot be drawn

A `render_ui` or `append_ui` call with no usable spec, with a kind nobody
registered, or with a renderer that throws, leaves the page as it was. The
agent gets the tool result
`{"ok":false,"error":"the \"bar-chart\" spec could not be drawn: ..."}` and
another run, so it can send a corrected spec. `maxToolRounds` (default 8) caps
those runs.

A HITL tool whose spec fails, or whose `argsToSpec` throws, is answered the
same way, since there is nothing on screen for the user to click. When an
interrupt asked for the spec, the answer is a resume entry with status
`cancelled` and the same `{ ok: false, error }` payload.

If the page is still waiting on the user for another prompt, the failure goes
out with the run their answer starts. `onRenderFailure(name, toolCallId, error)`
tells the app, for example to show that a reply is being redone. The
`RenderFailure` type describes the result.

A kind nobody registered counts at any depth of the spec, and so does a
nested spec with no `kind`. The error names the kind and lists the ones the
page has: `unknown component kind "gauge". Kinds that exist: alert, badge, ...`.
The adapter draws with the core's `strict` option to get this. `renderAndWait`
called on its own keeps the core default, a fallback note on the page, unless
you pass `strict: true`.

## Transport

The reference HTTP/SSE connector is built in (`url` option). The consumer is
transport-agnostic: pass `source: (input, signal) => AsyncIterable<event>` to
plug in anything else. Events are validated with `@ag-ui/core`'s schemas;
malformed or unknown events are warn-and-skip.

Runtime dependencies: `@ag-ui/core`, `fast-json-patch`. MIT.
