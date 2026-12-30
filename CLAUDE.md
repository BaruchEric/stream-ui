# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Everything runs through bun (never npm/npx/yarn):

```bash
bun install
bun run typecheck      # tsc --noEmit for root AND packages/agui — ALWAYS use this script;
                       # a bare `tsc` may hit an older PATH TypeScript that rejects this
                       # repo's ignoreDeprecations setting (TS5103)
bun run lint           # biome check . — fix violations with: bunx biome check --write .
bun run test           # vitest run (happy-dom), all suites
bun run test -- packages/agui/src/events.test.ts   # single test file
bun run build          # design tokens → tsup (core dist/) → styles → packages/agui dist/
bun run playground:full   # vite :5173 + bun API server :3030 (LLM + mock AG-UI agent)
bun run playground:build  # vite build — this is what Vercel deploys (vercel.json)
```

Gate order before declaring work done: typecheck → lint → test → build. CI (`.github/workflows/ci.yml`) runs lint → typecheck → test → build on push/PR to main. Pushing `main` deploys to Vercel — never push without being asked.

## Conventions

- **TDD is the workflow here**: write the failing test first, watch it fail, then implement. Tests live next to sources (`*.test.ts`), vitest + happy-dom, no mocks unless unavoidable.
- Pure functions over classes; the registry is the only global state in the core.
- Conventional-commit messages; no backticks inside commit messages.
- `DESIGN.md` is the **design-token theme file** (YAML consumed by `bun run tokens` → `src/design-tokens.css`, and injected into the LLM system prompt) — not an architecture doc. It follows the `@google/design.md` format: a motion token is `{ duration, timingFunction }` (`--sui-motion-fast-duration`), and the `dark` group under `colors` holds dark values that `bun run tokens` writes over the light variable names. `bun run lint:design` runs the linter at the version pinned in `scripts/lint-design.ts` and fails on any warning, except the unused-token warning on a dark value whose light token is in use (`scripts/design-lint-filter.ts`). Move the pin and `DESIGN.md` together. The status colors are also text colors (KPI deltas, badges), so `scripts/design-contrast.test.ts` holds `success`, `warning` and `error` to 4.5:1 on a plain page, on the playground's stage and on a KPI card, in both themes. It holds `link` and `link-hover` on the same pages, and each button label on its fill and on its hover fill (`primary-hover`, `error-hover`), which is why a hover fill is darker than the fill in the light theme and lighter in the dark one.
- `src/styles.css` must not lean on browser defaults that a host's CSS reset strips (heading weight, list markers, link color). `src/styles.test.ts` renders every markdown form and fails when the renderer writes a tag with no `.sui-markdown` rule. It also fails on a component rule that reaches one of those tags by descent, as `.sui-card h3` did: a card holds other components, and that rule gave a markdown heading in a card the card title's size.

## Architecture

Three layers, one direction of data flow: agents emit `ComponentSpec` JSON → registry dispatches to pure renderers → DOM. User interactions flow back as `ActionEvent { action, payload? }`.

### Core renderer — `src/` (`@baruch-eric/stream-ui`, no runtime deps; `zod` is an optional peer for `/prompt`)

- `types.ts` — the `ComponentSpec` discriminated union (~24 kinds incl. `markdown`) + `BUILTIN_KINDS` runtime list.
- `spec-schemas.ts` — hand-authored plain-JSON-Schema per kind: `BUILTIN_SCHEMAS`, `CHART_SCHEMAS` and `DASHBOARD_SCHEMAS`. **Must stay in sync with `types.ts` and the spec types in `charts.ts` and `dashboard.ts`** — adapters derive the agent-facing tool schema from these. Child-spec arrays reference `#/$defs/componentSpec`; the tool-schema assembler supplies that def.
- `schemas.ts` + `schema-registry.ts` + `prompt.ts` — the Zod schemas, `generateSystemPrompt()`, `tools()` and `sanitizeSpec()` behind the `./prompt` entry point. Server-side and DOM-free. Not the same thing as `spec-schemas.ts`: both describe the same kinds, one in Zod for validation and prompts, one in JSON Schema for the registry.
- `registry.ts` — `register(kind, renderer, schema?)` / `getSchema` / `listKinds`; `createElement` draws a fallback node for an unknown kind and for a spec that is not an object. With `{ strict: true }` (also on `render` and `append`) it throws `UnknownKindError` for those, found at any depth through a list the build in progress fills. It does not catch a renderer that throws.
- `lenient.ts` — `listOf`, `recordsOf` and `textOf` read a spec field that may be missing or of the wrong type. Every builtin, chart and dashboard renderer must draw a spec with fields missing, because the streaming parser hands over specs before they are whole. `partial-specs.test.ts` renders every prefix of one finished spec per kind and fails when a registered kind has no spec there.
- `components.ts` — every builtin is a pure `(spec, onAction?) => HTMLElement`, callable without the registry.
- `charts.ts` — `bar-chart`, `line-chart`, `area-chart`, `pie-chart` and `sparkline`, behind the `./charts` subpath export. Importing it registers the five kinds with their schemas; `index.ts` does not import it. Inside this repo import it as `../src/charts`, because the `@baruch-eric/stream-ui` alias covers the bare package name only. Text, bars and dots are HTML placed by percentage and only the line and gridlines are SVG, so a chart can stretch without distorting its type. The label axis carries one row of labels for each plot width in `LABEL_PLOT_WIDTHS` that changes what fits, and `styles.css` needs an `@container` rule for each width. A test in `charts.test.ts` compares the two.
- `dashboard.ts` — `kpi`, `metric`, `stat-grid` and `dashboard`, behind the `./dashboard` subpath export. It registers itself the way `charts.ts` does. A `stat-grid` and a dashboard row get a column limit from the renderer (`--sui-grid-columns`) and wrap in CSS when a column would be narrower than `--sui-grid-min`.
- `builders.ts` / `streaming.ts` / `markdown.ts` — typed spec builders (`./builders`), the partial-JSON parser for specs that are still streaming (`./streaming`), and the small markdown renderer behind the builtin `markdown` kind. It escapes HTML and passes link targets through `safe-url.ts`.
- `index.ts` — auto-registers builtins on import; `render()` (replaces + preserves focus/selection), `append()`, `clear()`.

### AG-UI adapter — `packages/agui/` (`@baruch-eric/stream-ui-agui`)

Connects any AG-UI protocol agent (https://docs.ag-ui.com) to the renderer. Deps: `@ag-ui/core` + `fast-json-patch` only (deliberately NOT `@ag-ui/client` — rationale in `docs/agui-integration-design.md`).

- `events.ts` — dispatcher: AG-UI events → DOM. Streamed text → progressive paragraphs; `render_ui`/`append_ui` tool calls → `render()`/`append()`; CHUNK expansion; `MESSAGES_SNAPSHOT` may carry tool calls some servers never stream. It never throws on agent output: unknown events are warn-and-skip, and a render call it cannot draw (no usable spec, a kind nobody registered, or a renderer that throws) answers `{ ok: false, error }` and fires `onRenderFailure`. It draws with `strict`, so an unknown kind never reaches the page as a fallback note.
- `agent.ts` — run loop owning transcript, threadId, abort, follow-up runs. A failed render queues a follow-up run so the agent can retry (held while a HITL wait or an interrupt is open, capped by `maxToolRounds`); a failed HITL spec is answered with the same result, or a `cancelled` resume entry when an interrupt asked for it. Key protocol fact: **AG-UI has no client→server event channel** — everything client-initiated (user messages, tool results, readables→context, state, interrupt resume entries) rides the next run's `RunAgentInput`.
- `http.ts` — reference POST + SSE connector, events validated via `@ag-ui/core` `EventSchemas`. Transport-agnostic: anything `(input, signal) => AsyncIterable<event>` works as `source`.
- `hitl.ts` / `readables.ts` / `state.ts` — `renderAndWait` (first ActionEvent resolves; abort rejects `RunCancelledError`; `strict` rejects an unknown kind, and the agent's HITL tools pass it), context readables, shared-state store (RFC 6902 deltas, skip-on-failure). HITL supports both classic tool-result and first-class interrupt/resume flows.

### Backends — `api/` + `playground/`

`api/*-core.ts` modules are runtime-agnostic and shared by both the Vercel functions (`api/agent.ts`, `api/agui.ts`) and the local bun server (`playground/server.ts`, port 3030):

- `agent-core.ts` — LLM agent (Vercel AI SDK via AI Gateway) emitting the ad-hoc `{thinking|render|append|done|error}` SSE protocol for the original playground page.
- `agui-core.ts` — keyword-routed mock agent speaking schema-valid AG-UI events; needs no API key; drives `/agui.html`.

Playground is a vite multi-page app (`index.html` = LLM demo, `agui.html` = AG-UI demo); vite proxies `/api` and `/agui` to :3030. Both pages share `playground/style.css` and the same markup for a panel (`.region`) and for the element components render into (`.stage` inside `.region-ui`). Neither page carries inline styles. `playground/pages.test.ts` fails when a page uses a class the stylesheet has no rule for, drops the stage markup, or stops loading the two fonts.

## Workspace & module resolution (important, non-obvious)

The repo is a bun workspace where the **core package stays at the root** and `packages/agui` depends on it by published name. Because bun can't `workspace:`-link the root package and `file:` deps are stale copies, dev-time resolution of `@baruch-eric/stream-ui` is handled by:

- `resolve.alias` in **both** `vitest.config.ts` and `vite.config.ts` → `src/index.ts`
- a `paths` mapping in `packages/agui/tsconfig.json` (safe: no composite project references in this repo; that tsconfig is noEmit-only — tsup owns the build via `packages/agui/tsup.config.ts`, which marks core/`@ag-ui/core`/`fast-json-patch` external)

Don't "simplify" this without re-testing all four consumers (tsc, vitest, vite dev, vite build).

The ripe app vendors a copy of this package (`packages/stream-ui` in that repo, version 0.11.0). Since 2026-12-29 `src/` and `packages/agui/src/` are the same in both, so a change to either goes into both until ripe installs the package from npm.

`@baruch-eric/stream-ui` is **not yet published to npm**; the adapter's peer dep is temporarily `peerDependenciesMeta.optional: true` so installs don't 404 — remove that flag when the core is published. Publishing needs the npm user `baruch-eric`, who owns the `@baruch-eric` scope, signed in with two-factor authentication on. That user is the maintainer's own account: commit `16c9932` moved the package to it from an earlier scope. On 2026-12-29 the registry answered 403 to a login that had no two-factor set up.

## Environment / gotchas

- The vite proxy key for the mock agent is `'/agui/'` with the trailing slash. A bare `'/agui'` is a prefix match and sends the `/agui.html` page to the API server, which answers 404.
- The playground server walks parent dirs loading `.env` files (e.g. `~/Arik/dev/.env`). The AI SDK gateway reads `AI_GATEWAY_API_KEY`; `VERCEL_AI_GATEWAY_API_KEY` is aliased by `applyGatewayKeyAlias()` — it must be re-applied **after** env loading (module-load ordering bug happened once already).
- The AG-UI protocol is pre-1.0 and moving (SDK 0.0.57, 33 event types, TypeScript SDK lives at `sdks/typescript/packages/*` in their repo). Unknown event types are deliberately warn-and-skip at both transport and dispatcher level.
- Playground themes (settings ⚙️, localStorage) override design tokens — the Heritage theme paints `primary` red; don't mistake it for a variant bug.
- The playground's page chrome is always dark, and only the stage changes surface. `.region-ui` sets `color-scheme` by the same rule the tokens use (the system setting unless `sui-theme-light` or `sui-theme-dark` is on `<html>`), and every stage color is a `light-dark()` pair. A color added for something that renders on the stage needs both values, or it is unreadable on one of the two surfaces.
- `docs/agui-listing.md` holds prepared ag-ui Clients-table material; their CONTRIBUTING requires an issue-first flow and npm-published packages before submitting.
