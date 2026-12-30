# stream-ui

Flexible UI framework that streams UI to the user, guided by an AI agent.

Part of a planned **agent-tools** framework family.

## Install

```bash
bun add @baruch-eric/stream-ui
```

Import the default styles once at the top of your app (or skip them and style `.sui-*` classes yourself):

```ts
import '@baruch-eric/stream-ui/styles.css'
```

The stylesheet sets heading weights, list markers and link colors itself, so a CSS reset such as Tailwind's does not flatten them.

To recolor the components, set the `--sui-colors-*` variables. Set them on `:root` and the buttons follow. Set them on a container and you must also set the button variables there, because `:root` has already resolved them from its own colors:

```css
.my-agent-panel {
  --sui-colors-primary: #2d6a4f;
  --sui-colors-on-primary: #ffffff;
  --sui-components-button-primary-background-color: var(--sui-colors-primary);
  --sui-components-button-primary-text-color: var(--sui-colors-on-primary);
}
```

The same holds for the `-hover-background-color` variable of each button and for `button-danger`. A button label keeps its color under the pointer, so pick a hover fill that moves away from it.

## Usage

```ts
import {
  render,
  append,
  clear,
  type ComponentSpec,
  type ActionEvent,
} from '@baruch-eric/stream-ui'

const stage = document.getElementById('app')!

const spec: ComponentSpec = {
  kind: 'card',
  title: 'Hello',
  body: 'Rendered by the agent.',
}

render(spec, stage, (event: ActionEvent) => {
  console.log('UI action:', event.action, event.payload)
})
```

### Component kinds

**Display** — `text` · `heading` · `paragraph` · `markdown` · `code` · `divider` · `image`

**Container & layout** — `card` (now accepts `children`) · `stack` · `row` · `grid`

**Feedback** — `alert` (info / success / warning / error) · `badge` · `spinner` · `progress`

**Data** — `list` (ordered or unordered) · `table`

**Input** — `input` · `textarea` · `select` · `checkbox` · `form`

**Action** — `button` (default / primary / danger) · `link`

**Charts** (opt-in, see [Charts](#charts)) — `bar-chart` · `line-chart` · `area-chart` · `pie-chart` · `sparkline`

**Dashboards** (opt-in, see [Dashboards](#dashboards)) — `kpi` · `metric` · `stat-grid` · `dashboard`

Inputs and actions fire `ActionEvent { action, payload? }` through the optional handler — feed those back into your agent loop to close the human ↔ AI ↔ UI loop.

A `form` fires `submit:<submitLabel>` unless it has an `action` of its own, which is the name to give it when your code matches on exact action names. A `button` sends its `payload` with the event when it has one.

`markdown` renders headings, paragraphs, bold, italic, inline code, lists and links from a `content` string. It escapes any HTML in the source and drops `javascript:` and `data:` links. A link in it wears `--sui-colors-link`, as the `link` kind does.

### Charts

Charts live behind their own entry point so the core stays small. Import it once and the five kinds register themselves, schemas included:

```ts
import '@baruch-eric/stream-ui/charts'

render({
  kind: 'line-chart',
  title: 'Resting heart rate (bpm)',
  data: [
    { label: 'Mon', value: 61 },
    { label: 'Tue', value: 59 },
    { label: 'Wed', value: 62 },
  ],
}, root)
```

Every chart takes `data: { label, value, color? }[]` (a sparkline takes `number[]`) and labels itself:

- `bar-chart`, `line-chart` and `area-chart` draw a value axis with round ticks, the point labels, a hover readout and a visually hidden table of the same numbers. Bars are measured from zero. A line or an area fits its scale to the data, so 58 to 62 fills the plot. It starts at zero only when the smallest value is within 40% of the largest.
- The label axis prints as many point labels as fit, and always the newest. A chart carries one row of labels planned for a 280px plot and one more for each of 420, 600 and 840px that has room for more. A container query on the axis shows the row that fits, so a wide chart is not thinned like a phone-sized one.
- `pie-chart` draws a legend with each slice's value and share.
- `sparkline` runs from its lowest value to its highest and has no axis.
- A point with no numeric `value` is left out. A chart with no points left says "No data to chart".

A chart fills the width of its container. In a `row`, a chart, or a card or stack that holds one, takes a share of the row from 15rem and wraps below that. `width` and `height` set the shape of the plot (320 by 180 unless given), not its size in pixels, and the plot stays between 7.5rem and 16rem tall. Three CSS variables theme the charts:

| Variable | Colors | Falls back to |
|---|---|---|
| `--sui-chart-color` | the line, the area and the hover dot | `--sui-colors-primary` |
| `--sui-chart-surface` | the readout, and the ring around a dot or a slice | system `Canvas` |
| `--sui-chart-on-surface` | text in the readout | system `CanvasText` |

### Dashboards

```ts
import '@baruch-eric/stream-ui/dashboard'
```

The import registers four kinds:

- `kpi` is one figure with a `label`, a `value` and an optional `delta`. The delta is green when it is above zero and red below. Set `trend` when lower is better.
- `metric` is a figure with a `unit` and a `hint`.
- `stat-grid` lays out `items` of label and value in `columns`.
- `dashboard` has an optional `title` and `rows`. Each row has `items`, which are specs of any kind, an optional `title` and a `columns` count.

A `stat-grid` and a dashboard row use at most `columns` columns, or one per item up to four when the spec names no count. They use fewer when a column would be narrower than 7rem, or 15rem in a row that holds a chart, so three figures side by side on a desktop become two and one on a phone. Set `--sui-grid-min` to change that width.

### Composition

`card`, `stack`, `row`, and `grid` recursively render `children: ComponentSpec[]`, so the agent can compose primitives into arbitrary trees:

```ts
render({
  kind: 'card',
  title: 'Confirm',
  children: [
    { kind: 'paragraph', content: 'Are you sure?' },
    {
      kind: 'row', gap: 'sm',
      children: [
        { kind: 'button', label: 'Cancel', action: 'cancel' },
        { kind: 'button', label: 'OK', action: 'ok', variant: 'primary' },
      ],
    },
  ],
}, stage, onAction)
```

Layout primitives accept `gap: 'sm' | 'md' | 'lg'`. `row` also accepts `align: 'start' | 'center' | 'end'`. `grid` accepts `columns: number`.

### API

**Dispatch (uses the registry):**

- `render(spec, container, onAction?, options?)` — replace container content with a single component
- `append(spec, container, onAction?, options?)` — append a component to existing content
- `createElement(spec, onAction?, options?)` — low-level: spec → DOM element
- `clear(container)` — empty the container

A kind nobody registered draws a fallback note, `[unknown component kind: gauge]`, and nothing throws. Pass `{ strict: true }` as `options` when you can tell the agent instead: the call throws an `UnknownKindError` before the container changes. Its `kinds` holds the unknown kinds found at any depth of the spec, and its message lists the kinds that exist.

**Registry — extend with your own kinds:**

```ts
import { register, listKinds } from '@baruch-eric/stream-ui'

type KanbanCardSpec = {
  kind: 'kanban-card'
  title: string
  status: 'todo' | 'doing' | 'done'
}

register<KanbanCardSpec>('kanban-card', (spec, onAction) => {
  const el = document.createElement('article')
  el.className = `kanban-card kanban-${spec.status}`
  el.textContent = spec.title
  return el
})

// Now any consumer (the agent, your code, anywhere) can render this:
render({ kind: 'kanban-card', title: 'Ship it', status: 'doing' }, stage)

// listKinds() is useful for generating an agent's tool schema:
console.log(listKinds())  // ['alert', 'badge', 'button', ..., 'kanban-card']
```

- `register(kind, renderer, schema?)` — add a renderer for a custom kind (or override a built-in); the optional plain-JSON-Schema makes the kind self-describing for agent tool schemas
- `unregister(kind)` — remove a kind
- `getRenderer(kind)` — look up a renderer
- `getSchema(kind)` — look up a kind's JSON Schema (all built-ins ship one)
- `hasKind(kind)` — check if registered
- `listKinds()` — array of all registered kinds (sorted)

**Use built-ins directly without the registry:**

Every built-in is a pure function exposed via `builtins.<kind>`. Call them with no framework state if you want:

```ts
import { builtins } from '@baruch-eric/stream-ui'

const buttonEl = builtins.button({ kind: 'button', label: 'Hi', action: 'x' })
container.appendChild(buttonEl)
```

### Prompts and tools

`@baruch-eric/stream-ui/prompt` runs on the server and touches no DOM. It needs `zod` 4, which is an optional peer dependency, so install it when you use this entry point.

```ts
import { generateSystemPrompt, sanitizeSpec, tools } from '@baruch-eric/stream-ui/prompt'
import { streamText, tool } from 'ai'

const { render_ui, append_ui } = tools()
await streamText({
  model: 'anthropic/claude-sonnet-4-6',
  system: generateSystemPrompt(),
  tools: {
    render_ui: tool({ description: render_ui.description, inputSchema: render_ui.inputSchema }),
    append_ui: tool({ description: append_ui.description, inputSchema: append_ui.inputSchema }),
  },
  messages,
})
```

- `generateSystemPrompt()` writes the kind catalog into a system prompt.
- `tools()` returns `render_ui` and `append_ui` with Zod input schemas. Pass `{ kinds: [...] }` to offer fewer kinds.
- `sanitizeSpec(spec)` fills in a missing `kind` on nested objects where the fields make it clear which kind was meant. Models drop `kind` on deep children often enough that the playground agent runs every spec through it.
- `registerSchema(kind, zodSchema)` adds a custom kind, so it shows up in `tools()` and `generateSystemPrompt()`.

### Streaming partial specs

`@baruch-eric/stream-ui/streaming` parses a spec while the model is still writing it:

```ts
import { PartialSpecStream } from '@baruch-eric/stream-ui/streaming'

const parser = new PartialSpecStream()
for await (const chunk of textChunks) {
  const { spec, changed } = parser.feed(chunk)
  if (changed && spec) render(spec, stage, onAction)
}
```

The parser keeps a string that is still growing, so a half-typed title shows as it arrives, and it drops a key whose value has not started. `feed()` also returns `complete`, which is true only once the text so far is one whole JSON value, so a loop can stop on it. Every renderer draws a spec whose fields have not all arrived: a dashboard shows its title before its rows, and a table its headers before its cells. A child whose `kind` is still being written shows as the unknown-kind node until the rest of the name arrives.

### Spec builders

`@baruch-eric/stream-ui/builders` has one function per builtin kind that returns a typed spec literal, for code that would otherwise write the JSON by hand:

```ts
import { button, card, paragraph, row } from '@baruch-eric/stream-ui/builders'

render(
  card({
    title: 'Confirm',
    children: [
      paragraph('Are you sure?'),
      row([button({ label: 'OK', action: 'ok', variant: 'primary' })]),
    ],
  }),
  stage,
  onAction,
)
```

### Claude skill

The package ships `skills/stream-ui/SKILL.md`. Copy it into a project's `.claude/skills/` to brief Claude on the kinds and the API before agent work.

### Architecture

The framework is intentionally **agent-agnostic**:

- The agent (or your code) generates `ComponentSpec` JSON.
- The framework dispatches each spec through the registry → DOM.
- Built-ins, registry, and dispatch are three separable concerns. Each renderer is a pure `(spec, onAction?) => HTMLElement` and can be called independently of the rest of the framework.

The agent is the *primary* consumer, but never the *only* one.

## AG-UI integration

[`@baruch-eric/stream-ui-agui`](./packages/agui) connects stream-ui to the [AG-UI protocol](https://docs.ag-ui.com), so any AG-UI-compatible agent backend (LangGraph, Pydantic AI, Mastra, CrewAI, custom servers, …) can drive the renderer with zero custom frontend-protocol code:

```
                 AG-UI events (SSE)
┌────────────┐   RUN_* · TEXT_MESSAGE_*    ┌─────────────────┐  spec   ┌──────────┐   ┌─────┐
│ any AG-UI  │ ──TOOL_CALL_* · STATE_*───▶ │ stream-ui-agui  │ ──────▶ │ registry │ ─▶│ DOM │
│   agent    │                             │     adapter     │         └──────────┘   └─────┘
└────────────┘ ◀──── RunAgentInput ─────── └─────────────────┘ ◀─ ActionEvent { action, payload }
          (messages · tools · context · state · resume)
```

```bash
bun add @baruch-eric/stream-ui-agui
```

```ts
import { createAguiAgent } from '@baruch-eric/stream-ui-agui'

const agent = createAguiAgent({
  url: 'http://localhost:8000/agent', // any AG-UI HTTP/SSE endpoint
  container: document.getElementById('ui')!,
})
await agent.sendMessage('Build me a signup form')
```

The agent composes UI through `render_ui` / `append_ui` tool calls whose schema is **derived from the kind registry** — `register('gauge', renderer, gaugeSchema)` instantly widens what the agent may draw. A call the page cannot draw (no usable spec, a kind nobody registered, or a renderer that throws) leaves the page as it was and answers `{"ok":false,"error":"..."}`, and the agent gets another run to send a corrected spec, up to `maxToolRounds`. Four headless primitives complete the loop:

```ts
// Context readables — live app state, snapshotted into every run
agent.addReadable('cart', () => cart, 'Current shopping cart')

// Frontend tools — run in the browser, result returns to the agent
agent.registerTool('get_local_time', schema, () => new Date().toLocaleTimeString())

// Human-in-the-loop — render UI, pause the run until the user decides
agent.registerHitlTool('confirm_order', schema, (args) => confirmCardSpec(args))

// Shared state — STATE_SNAPSHOT / STATE_DELTA in, local edits ride back out
agent.state.subscribe((state) => sidebar.update(state))
agent.state.set({ ...agent.state.get(), theme: 'dark' })
```

`renderAndWait(spec, container)` is also exported standalone: render an interactive spec, get a `Promise<ActionEvent>` back. Transport is pluggable — pass any `(input) => AsyncIterable<event>` as `source` instead of `url`. Design notes: [docs/agui-integration-design.md](./docs/agui-integration-design.md).

## Playground

```bash
bun run playground         # mock keyword-routed agent, no API key required
# or
bun run playground:full    # real LLM + mock fallback (needs AI_GATEWAY_API_KEY)
```

Opens a 3-pane demo at http://localhost:5173:

- **CHAT** — type a prompt
- **AI** — the agent's reasoning stream
- **UI** — the components the agent renders

Try: `palette` (renders one of every kind), `make a button`, `alert error`, `show a table`, `add a checkbox`.

Both pages take their look from `playground/style.css`. The page around the panels is always dark. The UI panel is the one part that changes: it is a paper surface when the light design tokens are in use and an ink surface with the dark ones, so components sit on the background their tokens were made for. It follows the system setting, or the theme picked in the settings popover. Below 760px the panels stack and the page scrolls. The two typefaces, Fraunces and JetBrains Mono, load from Google Fonts.

### AG-UI demo

With the playground server running (`bun run playground:full`, no API key needed for this part), open http://localhost:5173/agui.html — a mock keyword-routed agent speaking real AG-UI events over SSE drives the adapter end-to-end. Try `build a signup form` (generative UI), `delete my reports` (human-in-the-loop confirm), `interrupt delete my reports` (first-class interrupt + resume), `show the counter` (shared state), `chart my week` and `chart my month` (charts; the month has more labels than a narrow plot can print, so it shows the label axis thinning them), `what time is it?` (frontend tool).

### Real LLM mode

`bun run playground:full` runs the Vite dev server plus a small bun HTTP server at `:3030` that proxies `POST /api/agent` through the Vercel AI Gateway. The model calls two tools — `render_ui(spec)` and `append_ui(spec)` — and the server streams each tool call back to the browser as SSE, feeding the same render/append loop the mock uses.

Copy `.env.example` → `.env.local` and set:

```bash
AI_GATEWAY_API_KEY=...                     # from https://vercel.com/ai-gateway
# AI_MODEL=anthropic/claude-sonnet-4-6     # override the default model
```

If the server isn't running or the key isn't set, the playground automatically falls back to the mock keyword-routed agent.

## Develop

```bash
bun install
bun run dev          # tsup watch (rebuild dist/)
bun run playground   # vite playground at :5173
bun test
bun run lint
bun run typecheck
bun run build
```

## License

[MIT](./LICENSE) © Eric Baruch
