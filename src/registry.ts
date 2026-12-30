import type { ActionHandler, AnySpec, Renderer, RenderOptions, SpecSchema } from './types'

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
// renderer. An unknown kind gets a fallback DOM node and no throw, because
// an agent that invents a kind should not crash the page. A caller that can
// tell the agent instead passes `strict` and gets an UnknownKindError.

/** A strict build found a kind with no renderer, or a spec with no kind. */
export class UnknownKindError extends Error {
  /**
   * The kinds with no renderer, each once, in the order the renderers met
   * them. Empty when the only fault is a spec that has no string `kind`.
   */
  readonly kinds: string[]

  constructor(found: Array<string | undefined>) {
    const kinds = [...new Set(found.filter((kind) => kind !== undefined))]
    const faults: string[] = []
    if (kinds.length > 0) {
      const names = kinds.map((kind) => `"${kind}"`).join(', ')
      faults.push(`unknown component ${kinds.length === 1 ? 'kind' : 'kinds'} ${names}`)
    }
    if (found.includes(undefined)) faults.push('a spec with no "kind"')
    super(`${faults.join(', and ')}. Kinds that exist: ${listKinds().join(', ')}`)
    this.name = 'UnknownKindError'
    this.kinds = kinds
  }
}

// The kinds the strict build in progress found no renderer for. Renderers
// build their children through createElement, and a build is synchronous, so
// one list reaches every nested spec. Null when no strict build is running.
let missing: Array<string | undefined> | null = null

function createElementStrict(spec: AnySpec, onAction?: ActionHandler): HTMLElement {
  const outer = missing
  const found: Array<string | undefined> = []
  missing = found
  let el: HTMLElement
  try {
    el = createElement(spec, onAction)
  } finally {
    missing = outer
  }
  if (found.length > 0) throw new UnknownKindError(found)
  return el
}

export function createElement(
  spec: AnySpec,
  onAction?: ActionHandler,
  options?: RenderOptions,
): HTMLElement {
  if (options?.strict) return createElementStrict(spec, onAction)
  // An agent can put anything where a spec belongs, a null or a number
  // included, so read the kind without trusting the type.
  const kind: unknown = typeof spec === 'object' && spec !== null ? spec.kind : undefined
  const renderer = typeof kind === 'string' ? registry.get(kind) : undefined
  if (!renderer) {
    missing?.push(typeof kind === 'string' ? kind : undefined)
    const el = document.createElement('div')
    el.className = 'sui-unknown'
    el.textContent = `[unknown component kind: ${String(kind)}]`
    el.setAttribute('role', 'status')
    return el
  }
  return renderer(spec, onAction)
}
