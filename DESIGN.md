---
version: alpha
name: Stream UI Default
description: Default theme for stream-ui — neutral, accessible, agent-friendly.
colors:
  primary: "#1F6FC7"
  primary-hover: "#1A5FAB"
  neutral: "#6B7280"
  success: "#26783C"
  warning: "#8D6119"
  error: "#BF3A3A"
  error-hover: "#A83232"
  link: "#2F6FC7"
  link-hover: "#1F5FB5"
  on-primary: "#FFFFFF"
  on-error: "#FFFFFF"
  dark:
    primary: "#7BB0F0"
    primary-hover: "#92BFF5"
    neutral: "#A8A8A8"
    success: "#66C67A"
    warning: "#E8BA5A"
    error: "#EB7A7A"
    error-hover: "#F09494"
    link: "#8FB4FF"
    link-hover: "#B0C8FF"
    on-primary: "#0B1116"
    on-error: "#0B1116"
typography:
  h1:
    fontFamily: inherit
    fontSize: 1.75rem
    lineHeight: 1.2
  h2:
    fontFamily: inherit
    fontSize: 1.4rem
    lineHeight: 1.2
  h3:
    fontFamily: inherit
    fontSize: 1.15rem
    lineHeight: 1.2
  body:
    fontFamily: inherit
    fontSize: 1rem
    lineHeight: 1.5
  small:
    fontFamily: inherit
    fontSize: 0.875rem
    lineHeight: 1.4
  code:
    fontFamily: "ui-monospace, SFMono-Regular, monospace"
    fontSize: 0.875em
rounded:
  sm: 0.25rem
  md: 0.5rem
  pill: 999px
spacing:
  xs: 0.25rem
  sm: 0.5rem
  md: 0.75rem
  lg: 1.5rem
motion:
  fast:
    duration: 120ms
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  base:
    duration: 200ms
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  slow:
    duration: 320ms
    timingFunction: "cubic-bezier(0.2, 0, 0, 1)"
  emphasized:
    duration: 320ms
    timingFunction: "cubic-bezier(0.3, 0, 0, 1)"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
    rounded: "{rounded.md}"
  button-danger-hover:
    backgroundColor: "{colors.error-hover}"
  alert-info:
    backgroundColor: "{colors.primary}"
  alert-success:
    backgroundColor: "{colors.success}"
  alert-warning:
    backgroundColor: "{colors.warning}"
  alert-error:
    backgroundColor: "{colors.error}"
  badge-default:
    backgroundColor: "{colors.neutral}"
  link:
    textColor: "{colors.link}"
  link-hover:
    textColor: "{colors.link-hover}"
voice:
  formality: conversational
  density: concise
  capitalization: sentence-case
  emoji: sparingly
  errorTone: matter-of-fact
  ctaStyle: short-verb
---

## Overview

stream-ui's default look — minimal, theme-neutral, designed to inherit the host
app's color scheme where possible. Components expose `.sui-*` classes that read
CSS custom properties generated from this file. Override the variables in your
app's stylesheet to retheme without touching component code.

Agents consuming this file should pick colors by *intent* (semantic name), not
by hex. The palette is deliberately small so component variants map cleanly.

## Colors

- **primary** — primary action buttons, focus rings, link base color.
- **primary-hover / error-hover** — the fill of a primary or danger button
  under the pointer or the focus. The label stays the same color, so the fill
  moves away from it: darker in the light theme, lighter in the dark one. Each
  label must reach 4.5:1 on both of its fills.
- **link / link-hover** — the `link` kind and a link inside `markdown`. Both
  must reach 4.5:1 on a plain page.
- **success / warning / error** — status communication in alerts and badges.
  Each one is also a text color: a KPI delta wears success or error, and a
  badge wears its own color. So each must reach 4.5:1 on a plain page and on a
  KPI card, in both themes. `scripts/design-contrast.test.ts` checks it.
- **neutral** — borders, dividers, table stripes. The raw CSS currently applies
  neutral via low-alpha grey so it adapts to both light and dark backgrounds.

The `dark` group holds the dark value of each color above it. `bun run tokens`
writes those values under the same variable names, in a `.sui-theme-dark` class
and in a `prefers-color-scheme: dark` rule, so a component never names a dark
token.

## Typography

Stream-UI inherits the host app's font stack (`fontFamily: inherit`) so brand
typography is preserved automatically. Heading sizes descend from 1.75rem (h1)
to 0.85rem (h6); the spec captures h1/h2/h3 as representative anchors.

## Layout

Spacing tokens (`xs → lg`) drive the `gap` utility on stack/row/grid
containers (`sui-gap-sm/md/lg`). Compose layout through these primitives rather
than custom CSS.

## Shapes

Three rounded levels: `sm` (inline tags, code blocks), `md` (cards, buttons,
inputs), and `pill` (badges, progress bars).

## Motion

Stream-UI renders the majority of its UI at agent-cadence — values change in
bursts, not continuously — so transitions should feel reactive, not decorative.

Each motion token pairs a duration with the curve it runs on.

- **fast (120ms).** Local hover and focus shifts, color and background tweens.
- **base (200ms).** Progress bar fills, and a state change on one component
  such as a button press.
- **slow (320ms).** Structural changes such as layout reflow and a dialog
  closing. Go no slower. The agent's own streaming already supplies the
  motion a reader sees.
- **emphasized (320ms).** First-time reveals, such as a dialog entering. It
  runs on a curve that starts faster than the standard one the other three
  share.

No bounce, no overshoot — streaming UI should feel precise, not playful.

## Voice

Stream-UI is rendered by an agent, so copy is part of the design system.
Component labels, alert text, empty-state prose and button CTAs all inherit
the tokens below. These apply to every string the agent streams into a spec.

- **formality: conversational** — write like a helpful coworker, not a lawyer
  and not a TV announcer. Contractions are fine. Second person ("you") is
  welcome. Never "please click here" — respect the user's time.
- **density: concise** — one sentence where one sentence works. No preamble
  ("Here's a button for you!"), no restating the obvious. Agents often want
  to narrate the spec they just emitted — don't; the UI shows itself.
- **capitalization: sentence-case** — `Save changes`, not `Save Changes`.
  Applies to buttons, headings, table headers, menu items. Preserves proper
  nouns and brand names as written.
- **emoji: sparingly** — reserved for status (✓ ✗ ⚠) or when the user's own
  prompt establishes a playful tone. Never in error messages, never in CTAs.
- **errorTone: matter-of-fact** — "Couldn't save — name is required" beats
  "Oops! Something went wrong 😔". State the cause, suggest the fix, no
  apology. Reserve apologies for our failures, not the user's input.
- **ctaStyle: short-verb** — primary buttons use a single verb when possible
  (`Save`, `Continue`, `Delete`), verb + object when not (`Add item`, not
  `Add a new item to the list`). Cancel/dismiss buttons stay `Cancel` — not
  `Nevermind`, not `Go back`, not `×`.

When a prompt is ambiguous between two voices, pick the one that matches
these tokens. When the user's prompt explicitly overrides (e.g. "make the
copy playful"), honor the prompt.

## Components

Component tokens map to stream-ui's built-in kinds. Variants (hover, pressed,
disabled) are expressed as sibling entries with a related key name —
`button-primary` and `button-primary-hover` rather than nested states.
`button-danger` has its `button-danger-hover` the same way.

Valid component properties in this theme: `backgroundColor`, `textColor`,
`rounded`.

## Custom components

stream-ui's `register(kind, renderer)` API lets consumers add domain-specific
components. Those renderers should honor the design system by reading the
CSS custom properties this file generates — there's no separate "register
with DESIGN.md" step. The pattern is just plain CSS:

```css
.my-custom-card {
  background: color-mix(in srgb, var(--sui-colors-neutral) 8%, transparent);
  border: 1px solid var(--sui-colors-neutral);
  border-radius: var(--sui-rounded-md);
  padding: var(--sui-spacing-sm);
}
.my-custom-card--urgent {
  border-left: 3px solid var(--sui-colors-error);
}
```

Consumers get theme switching, dark mode, and runtime token overrides for
free. The `kanban-card` example in the playground uses exactly this pattern.

## Do's and Don'ts

- **Do** reference semantic tokens (`{colors.error}`) in derived themes instead
  of duplicating hex values — override the token, every consumer updates.
- **Do** set `variant: 'primary' | 'danger'` on buttons and let component
  tokens decide the color. Never inline custom colors in streamed specs.
- **Don't** introduce raw hex values in component props. That bypasses theming
  and breaks dark-mode overrides downstream.
- **Don't** add UI chrome the user didn't ask for. Prefer the smallest spec
  that fulfills the intent.
