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

## Transport

The reference HTTP/SSE connector is built in (`url` option). The consumer is
transport-agnostic: pass `source: (input, signal) => AsyncIterable<event>` to
plug in anything else. Events are validated with `@ag-ui/core`'s schemas;
malformed or unknown events are warn-and-skip.

Runtime dependencies: `@ag-ui/core`, `fast-json-patch`. MIT.
