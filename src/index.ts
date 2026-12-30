/**
 * stream-ui — Flexible UI framework that streams UI to the user, guided
 * by an AI agent.
 *
 * The framework is intentionally agent-agnostic. The agent (or any other
 * consumer) generates `ComponentSpec` JSON; the framework dispatches each
 * spec through a registry of renderers and produces DOM. Built-in
 * components are auto-registered on import, but every renderer is a pure
 * function exposed via `builtins.<kind>` and callable on its own — you can
 * use stream-ui without ever touching the registry if you want.
 *
 * To extend: `register('my-kind', myRenderer)`.
 * To dispatch: `render(spec, container, onAction?)`. Pass `{ strict: true }` as a
 * fourth argument to get an `UnknownKindError` for a kind nobody registered,
 * where the default is a fallback note on the page.
 * To list available kinds (e.g. for an agent's tool schema): `listKinds()`.
 */

import { builtins } from './components'
import { createElement, register } from './registry'
import { BUILTIN_SCHEMAS } from './spec-schemas'
import type { ActionHandler, AnySpec, ComponentSpec, Renderer, RenderOptions } from './types'
import { BUILTIN_KINDS } from './types'

// Auto-register every built-in on module load. Consumers can call
// `unregister('button')` afterward if they want to disable a built-in.
for (const kind of BUILTIN_KINDS) {
  register(kind, builtins[kind] as Renderer, BUILTIN_SCHEMAS[kind])
}

export const VERSION = '0.11.0'

// ─── re-exports ─────────────────────────────────────────────────────────
export { builtins } from './components'
export {
  createElement,
  getRenderer,
  getSchema,
  hasKind,
  listKinds,
  register,
  UnknownKindError,
  unregister,
} from './registry'
export { safeHref, safeImageSrc } from './safe-url'
export { BUILTIN_SCHEMAS, CHART_SCHEMAS, DASHBOARD_SCHEMAS } from './spec-schemas'
export type {
  ActionEvent,
  ActionHandler,
  AgentEvent,
  AlertVariant,
  AnySpec,
  BadgeVariant,
  ButtonVariant,
  ComponentKind,
  ComponentSpec,
  FormField,
  Gap,
  HeadingLevel,
  InputFormat,
  InputType,
  Renderer,
  RenderOptions,
  SelectOption,
  SpecOf,
  SpecSchema,
  ValidationRules,
} from './types'
export { applyMask, validate } from './validation'

// ─── high-level convenience wrappers ────────────────────────────────────

// Focus preservation: `render()` replaces the entire subtree, which destroys
// focus, selection, and IME state. Before the replace we snapshot the active
// form control (by id or name); after the replace we find the matching node
// in the new tree and restore focus + selection range. This makes the
// framework usable for real input flows — without it, any re-render during
// typing blows away the user's cursor position.
type PreservedFocus = {
  id: string | null
  name: string | null
  selectionStart: number | null
  selectionEnd: number | null
}

function capturePreservable(container: HTMLElement): PreservedFocus | null {
  if (typeof document === 'undefined') return null
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return null
  if (!container.contains(active)) return null
  const id = active.id || null
  const name =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement
      ? active.name || null
      : null
  if (!id && !name) return null
  let selectionStart: number | null = null
  let selectionEnd: number | null = null
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    try {
      selectionStart = active.selectionStart
      selectionEnd = active.selectionEnd
    } catch {
      // some input types (e.g. number) don't support selection
    }
  }
  return { id, name, selectionStart, selectionEnd }
}

function restorePreserved(container: HTMLElement, preserved: PreservedFocus): void {
  let target: HTMLElement | null = null
  if (preserved.id && typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    const el = container.querySelector(`#${CSS.escape(preserved.id)}`)
    if (el instanceof HTMLElement) target = el
  }
  if (!target && preserved.name) {
    const el = container.querySelector(`[name="${preserved.name}"]`)
    if (el instanceof HTMLElement) target = el
  }
  if (!target) return
  target.focus()
  if (
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
    preserved.selectionStart !== null &&
    preserved.selectionEnd !== null
  ) {
    try {
      target.setSelectionRange(preserved.selectionStart, preserved.selectionEnd)
    } catch {
      // non-selectable input types — best effort
    }
  }
}

// Both build the element before they touch the container, so a renderer
// that throws, or an unknown kind under `strict`, leaves the page as it was.
export function render(
  spec: ComponentSpec | AnySpec,
  container: HTMLElement,
  onAction?: ActionHandler,
  options?: RenderOptions,
): void {
  const preserved = capturePreservable(container)
  container.replaceChildren(createElement(spec, onAction, options))
  if (preserved) restorePreserved(container, preserved)
}

export function append(
  spec: ComponentSpec | AnySpec,
  container: HTMLElement,
  onAction?: ActionHandler,
  options?: RenderOptions,
): void {
  container.appendChild(createElement(spec, onAction, options))
}

export function clear(container: HTMLElement): void {
  container.replaceChildren()
}
