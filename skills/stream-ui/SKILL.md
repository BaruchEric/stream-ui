---
name: stream-ui
description: Use when building agent-driven generative UI with `@baruch-eric/stream-ui` — defining ComponentSpec JSON, registering custom kinds, wiring AI SDK tool calls (render_ui / append_ui), generating system prompts, streaming partial specs, or scaffolding via the CLI.
---

# stream-ui

`@baruch-eric/stream-ui` streams structured UI from an LLM agent to the
DOM. The agent emits `ComponentSpec` JSON; the framework dispatches each
spec through a kind → renderer registry and produces real HTML elements.

It is intentionally **agent-agnostic**, **framework-agnostic** at the
core (vanilla DOM out), and **action-aware** — every input/button feeds
back through an `ActionEvent` so you can close the human ↔ AI ↔ UI loop.

## When to use this skill

- Building a chat or agent UI where the model decides what to render
- Adding generative UI to an existing app (React, vanilla, anywhere)
- Designing a tool-calling LLM workflow and need a render target
- Wiring a streaming response into a live DOM surface

## Architecture in one diagram

```
LLM ── tool call ──> ComponentSpec JSON
                              │
                              ▼
                    registry.dispatch(kind)
                              │
                              ▼
                       renderer(spec) → HTMLElement
                              │
                       ┌──────┴──────┐
                       ▼             ▼
               <div /> in DOM   onAction(event) ── back to agent
```

Three separable concerns:

1. **Built-ins** — pure functions: `(spec, onAction?) => HTMLElement`. Call
   `builtins.button(spec)` directly if you don't want the registry.
2. **Registry** — kind → renderer map. Dispatches and supports custom
   kinds via `register('my-kind', myRenderer)`.
3. **Dispatch** — `render(spec, container, onAction?)` and
   `append(spec, container, onAction?)` are the high-level entry points.
   A kind nobody registered draws a fallback note. Pass `{ strict: true }`
   as a fourth argument to get an `UnknownKindError` instead, thrown before
   the container changes, when you can hand the error back to the agent.

## Component kinds

The 24 built-ins plus 9 extended kinds give you most product UIs:

**Display** — `text` `heading` `paragraph` `code` `divider` `image` `markdown`
**Layout** — `card` `stack` `row` `grid`
**Feedback** — `alert` `badge` `spinner` `progress`
**Data** — `list` `table`
**Input** — `input` `textarea` `select` `checkbox` `form`
**Action** — `button` `link`
**Charts** (`/charts` sub-path) — `bar-chart` `line-chart` `area-chart` `pie-chart` `sparkline`
**Dashboard** (`/dashboard` sub-path) — `kpi` `metric` `stat-grid` `dashboard`

Layout primitives accept `children: ComponentSpec[]` so the agent can
compose primitives into trees.

Chart `data` is `{ label, value, color? }[]` (`sparkline` takes `number[]`).
Charts draw their own value axis, point labels, legend and hover readout, so
the agent does not need a table of the same numbers beside one. A line or an
area fits its scale to the data and a bar starts at zero. Put the unit in the
chart `title`.

## Wiring an agent

The recommended path uses the `prompt` sub-module for both the system
prompt and tool definitions:

```ts
import { generateSystemPrompt, tools } from '@baruch-eric/stream-ui/prompt'
import { streamText, tool } from 'ai'

const { render_ui, append_ui } = tools()
const result = await streamText({
  model: 'anthropic/claude-sonnet-4-6',
  system: generateSystemPrompt(),
  tools: {
    render_ui: tool({
      description: render_ui.description,
      inputSchema: render_ui.inputSchema,
    }),
    append_ui: tool({
      description: append_ui.description,
      inputSchema: append_ui.inputSchema,
    }),
  },
  messages,
})
```

On the client, forward each tool call into the surface:

```ts
import { render, append } from '@baruch-eric/stream-ui'
import '@baruch-eric/stream-ui/styles.css'

const stage = document.getElementById('app')!
for await (const part of result.fullStream) {
  if (part.type === 'tool-call' && part.toolName === 'render_ui') {
    render(part.input, stage, (event) => sendBack(event))
  } else if (part.type === 'tool-call' && part.toolName === 'append_ui') {
    append(part.input, stage, (event) => sendBack(event))
  }
}
```

## React bridge

`@baruch-eric/stream-ui-react` wraps the imperative API in a single
component with a ref handle:

```tsx
import { StreamSpec, useStreamChat, type StreamSpecHandle } from '@baruch-eric/stream-ui-react'

function Chat() {
  const ref = useRef<StreamSpecHandle>(null)
  const chat = useStreamChat({ endpoint: '/api/agent', uiRef: ref })
  return (
    <>
      <StreamSpec ref={ref} onAction={chat.handleAction} />
      <input
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.currentTarget.value) {
            void chat.send(e.currentTarget.value)
            e.currentTarget.value = ''
          }
        }}
      />
    </>
  )
}
```

`<StreamSpec>` owns a single container div; calls to the imperative
handle mutate it in place without remounting React.

The server answers a `render_ui` or `append_ui` tool call before the page
draws the spec. When a renderer throws on one, or the spec names a kind the
page has not registered, `useStreamChat` reads the rest of the reply and then
sends one user message of the form
`render_ui -> failed: the "bar-chart" spec could not be drawn: <reason>`, so
the model can send the spec again. For an unknown kind the reason lists the
kinds that exist. Tell the model in the system prompt that this line comes
from the page and not from the user. The second reply is the last try: an
unknown kind in it draws the fallback note, and a renderer that throws again
puts a sentence in `chat.error`. With the AG-UI adapter the failure goes back
as the tool result `{ ok: false, error }` instead.

## Custom kinds

Every renderer is `(spec, onAction?) => HTMLElement`. Register at runtime:

```ts
import { register } from '@baruch-eric/stream-ui'

register('kanban-card', (spec, onAction) => {
  const el = document.createElement('article')
  el.className = `kanban-card kanban-${spec.status}`
  el.textContent = spec.title
  el.addEventListener('click', () => onAction?.({ action: 'select', payload: { id: spec.id } }))
  return el
})
```

For the schema-driven path, also register a Zod schema so prompt and
tool generation know about it:

```ts
import { z } from 'zod'
import { registerSchema } from '@baruch-eric/stream-ui/prompt'

registerSchema(
  'kanban-card',
  z.object({
    kind: z.literal('kanban-card'),
    id: z.string(),
    title: z.string(),
    status: z.enum(['todo', 'doing', 'done']),
  }),
)
```

After this, `tools()` and `generateSystemPrompt()` automatically
include `kanban-card`.

## Streaming partial specs

For the progressive-render path (where the LLM streams tokens of a
single tool-call argument), use the partial parser:

```ts
import { PartialSpecStream } from '@baruch-eric/stream-ui/streaming'

const parser = new PartialSpecStream()
for await (const chunk of textChunks) {
  const { spec, changed, complete } = parser.feed(chunk)
  if (changed && spec) ref.current?.render(spec)
  if (complete) break
}
```

The parser keeps partial string content (so a half-typed title shows
as it grows) and drops half-formed key/value pairs to avoid rendering
broken state. `complete` turns true only once the text is one whole
JSON value. The built-in renderers draw a spec with fields missing. A
renderer you register must do the same if you stream to it: read list
fields as `Array.isArray(x) ? x : []` before looping.

## CLI workflow

```bash
# Generate a system prompt for your agent
bunx @baruch-eric/stream-ui-cli prompt > system-prompt.md

# Emit AI-SDK or OpenAI-style tool definitions
bunx @baruch-eric/stream-ui-cli tools --format=tool-spec > tools.json

# Scaffold a starter project
bunx @baruch-eric/stream-ui-cli init my-app
```

## Action loop and forms

Every input/button fires `ActionEvent { action, payload? }` through the
optional handler:

```ts
const onAction = (e) => {
  // e.action: the button's `action` field or the field's `name`
  // e.payload: form values, input value, checkbox state, etc.
}
```

Forms validate at submit time (use `validation: { required, pattern,
minLength, ... }` per field). Invalid submits do **not** fire an action;
the framework focuses the first invalid field and inserts inline error
text.

## Common pitfalls

- **Don't mix declarative `spec` with imperative `append()` on the same
  StreamSpec ref** — every prop change replaces children, blowing away
  appended content.
- **The renderer container's children are replaced** by `render()`. To
  keep history, append into a wrapper instead.
- **`generateSystemPrompt()` reflects only registered schemas.** Import
  `'@baruch-eric/stream-ui/charts'` / `'@baruch-eric/stream-ui/dashboard'`
  before calling if you want their kinds in the prompt.
- **Zod is a peer dep on the prompt sub-module only.** Core has no zod
  runtime dependency — install zod only if you import `/prompt`.

## Sub-path exports

| Import | Contents |
| :-- | :-- |
| `@baruch-eric/stream-ui` | core: `render`, `append`, registry, built-ins |
| `@baruch-eric/stream-ui/builders` | typed helper functions for building specs |
| `@baruch-eric/stream-ui/prompt` | Zod schemas, `tools()`, `generateSystemPrompt()` |
| `@baruch-eric/stream-ui/streaming` | `PartialSpecStream`, `parsePartialJson` |
| `@baruch-eric/stream-ui/charts` | bar/line/area/pie/sparkline (auto-registers) |
| `@baruch-eric/stream-ui/dashboard` | kpi/metric/stat-grid/dashboard (auto-registers) |
| `@baruch-eric/stream-ui/styles.css` | optional default theme (`.sui-*` classes) |
| `@baruch-eric/stream-ui-react` | `<StreamSpec>` + `useStreamChat` |
| `@baruch-eric/stream-ui-cli` | CLI: `prompt`, `tools`, `init` |
