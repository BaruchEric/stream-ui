import type { ActionHandler, AnySpec, Renderer, SpecSchema } from './types'

// ─── kind → renderer registry ───────────────────────────────────────────
// Built-in renderers are auto-registered when `stream-ui` is imported
// (see `index.ts`). Consumers add their own kinds via `register(kind, fn)`.
// The registry is the only piece of global state in the framework — every
// individual renderer in `components.ts` is a pure function and can be
// called directly without going through the registry at all.
const registry = new Map<string, Renderer>()
const schemas = new Map<string, SpecSchema>()

export function register<T extends AnySpec>(
  kind: string,
  renderer: Renderer<T>,
  schema?: SpecSchema,
): void {
  registry.set(kind, renderer as Renderer)
  // Re-registering replaces the kind wholesale — a stale schema must not
  // outlive the renderer it described.
  if (schema) schemas.set(kind, schema)
  else schemas.delete(kind)
}

export function unregister(kind: string): boolean {
  schemas.delete(kind)
  return registry.delete(kind)
}

export function getRenderer(kind: string): Renderer | undefined {
  return registry.get(kind)
}

export function getSchema(kind: string): SpecSchema | undefined {
  return schemas.get(kind)
}

export function listKinds(): string[] {
  return [...registry.keys()].sort()
}

export function hasKind(kind: string): boolean {
  return registry.has(kind)
}

// ─── dispatch ───────────────────────────────────────────────────────────
// The low-level primitive: look up the kind in the registry, run its
// renderer. Returns a fallback DOM node if the kind is unknown — never
// throws (an agent generating unknown specs shouldn't crash the page).
export function createElement(spec: AnySpec, onAction?: ActionHandler): HTMLElement {
  // An agent can put anything where a spec belongs, a null or a number
  // included, so read the kind without trusting the type.
  const kind: unknown = typeof spec === 'object' && spec !== null ? spec.kind : undefined
  const renderer = typeof kind === 'string' ? registry.get(kind) : undefined
  if (!renderer) {
    const el = document.createElement('div')
    el.className = 'sui-unknown'
    el.textContent = `[unknown component kind: ${String(kind)}]`
    el.setAttribute('role', 'status')
    return el
  }
  return renderer(spec, onAction)
}
