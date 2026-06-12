# ag-ui repo listing material (do not submit yet)

Material for getting `@baruch-eric/stream-ui-agui` listed as a community client in
[ag-ui-protocol/ag-ui](https://github.com/ag-ui-protocol/ag-ui). Their CONTRIBUTING.md
requires opening an issue and getting assigned **before** any PR ("please PLEASE reach
out first"), and community contributions must be maintained by the contributor.

## Process

1. Publish `@baruch-eric/stream-ui` and `@baruch-eric/stream-ui-agui` to npm first
   (the listing must point at something installable).
2. Open an issue on ag-ui-protocol/ag-ui proposing a new **Clients** table entry
   (template below), tag a code owner, optionally coordinate in Discord
   `#-💎-contributing`.
3. After assignment, PR the README "Clients" table row (currently lists CopilotKit,
   Terminal + Agent, and a help-wanted React Native slot — no vanilla-DOM web client).

## Issue / PR copy

**Title:** Community client: stream-ui — vanilla-DOM renderer for AG-UI agents

**Clients table row:**

| Client | Type |
| --- | --- |
| [stream-ui](https://github.com/BaruchEric/stream-ui) | Community |

**Short description:**

> **stream-ui** is a headless, framework-agnostic web client for AG-UI. Agents
> compose UI by streaming `render_ui` / `append_ui` tool calls whose JSON-schema
> catalog is derived from a pluggable component registry (~20 built-in kinds,
> custom kinds in one `register()` call) — rendered straight to the DOM with zero
> framework dependencies. The adapter (`@baruch-eric/stream-ui-agui`) covers
> streamed text messages, tool-based generative UI, frontend tools, human-in-the-loop
> (both tool-result and interrupt/resume flows), shared state via
> STATE_SNAPSHOT/STATE_DELTA, and context readables. MIT, no license keys, no cloud.
> Depends only on `@ag-ui/core` + `fast-json-patch`.

**Why it fills a gap:** the Clients table has React covered (CopilotKit) and a
terminal client, but no plain-web/vanilla-DOM client; stream-ui works in any web
app regardless of framework.

**Maintenance commitment:** maintained by @BaruchEric (this is the contributor-
maintained model CONTRIBUTING.md prescribes for community integrations).

## Pre-submission checklist

- [ ] Both packages published to npm
- [ ] README quickstart verified against the published packages (not workspace builds)
- [ ] Adapter re-verified against the latest `@ag-ui/core` (protocol is pre-1.0 and moving)
- [ ] Demo (playground `/agui.html`) deployed and linkable
- [ ] Issue opened and assigned before the PR
