import { z } from 'zod'
import './schemas'
import { getSchema, listSchemas } from './schema-registry'

export {
  getSchema,
  hasSchema,
  listSchemas,
  registerSchema,
  unregisterSchema,
} from './schema-registry'
export { builtinSchemas, componentSpecSchema } from './schemas'

export type ToolDefinition = {
  description: string
  inputSchema: z.ZodType
  jsonSchema: unknown
}

export type ToolSet = {
  render_ui: ToolDefinition
  append_ui: ToolDefinition
}

function unionFromKinds(kinds: string[]): z.ZodType {
  const matched = kinds.map((k) => getSchema(k)).filter((s): s is z.ZodType => Boolean(s))
  if (matched.length === 0) {
    throw new Error('stream-ui/prompt: no registered schemas matched the requested kinds')
  }
  if (matched.length === 1) return matched[0]
  return z.union(matched as [z.ZodType, z.ZodType, ...z.ZodType[]])
}

function toJsonSchema(schema: z.ZodType): unknown {
  // Zod 4 ships z.toJSONSchema; older v3 callers can shim if needed.
  type ZTo = { toJSONSchema?: (s: z.ZodType) => unknown }
  const fn = (z as unknown as ZTo).toJSONSchema
  if (typeof fn === 'function') return fn(schema)
  return null
}

/**
 * Build AI-SDK-compatible tool definitions for streaming UI.
 *
 * The agent calls `render_ui` to replace the surface or `append_ui` to add
 * to it. Both accept any registered ComponentSpec.
 *
 * ```ts
 * import { tool } from 'ai'
 * import { tools } from '@baruch-eric/stream-ui/prompt'
 *
 * const { render_ui, append_ui } = tools()
 * const result = await streamText({
 *   model: 'anthropic/claude-sonnet-4-6',
 *   tools: {
 *     render_ui: tool({ description: render_ui.description, inputSchema: render_ui.inputSchema }),
 *     append_ui: tool({ description: append_ui.description, inputSchema: append_ui.inputSchema }),
 *   },
 * })
 * ```
 */
export function tools(opts?: { kinds?: string[] }): ToolSet {
  const kinds = opts?.kinds ?? listSchemas()
  const schema = unionFromKinds(kinds)
  return {
    render_ui: {
      description:
        'Replace the entire UI surface with this component spec. Use for full-page transitions or initial paint.',
      inputSchema: schema,
      jsonSchema: toJsonSchema(schema),
    },
    append_ui: {
      description:
        'Append this component spec to the existing UI. Use for incremental updates inside a streaming response.',
      inputSchema: schema,
      jsonSchema: toJsonSchema(schema),
    },
  }
}

function shapeOf(schema: z.ZodType): Record<string, z.ZodType> | null {
  type WithShape = {
    shape?: Record<string, z.ZodType>
    def?: { shape?: Record<string, z.ZodType> }
  }
  const s = schema as unknown as WithShape
  return s.shape ?? s.def?.shape ?? null
}

function describeProp(prop: z.ZodType): string {
  type WithDef = {
    _def?: { typeName?: string; values?: unknown[]; options?: unknown[]; innerType?: z.ZodType }
    def?: {
      type?: string
      values?: unknown[]
      options?: unknown[]
      innerType?: z.ZodType
      element?: z.ZodType
      value?: unknown
    }
  }
  const w = prop as unknown as WithDef
  const d = w._def ?? w.def ?? {}
  const t =
    (d as { typeName?: string; type?: string }).typeName ?? (d as { type?: string }).type ?? ''
  const lower = t.toLowerCase()
  // Unwrap optional: describe the inner type instead
  if (lower.includes('optional') && d.innerType) return describeProp(d.innerType)
  if (lower.includes('string')) return 'string'
  if (lower.includes('number')) return 'number'
  if (lower.includes('boolean')) return 'boolean'
  if (lower.includes('array')) {
    const el = (d as { element?: z.ZodType }).element
    return el ? `${describeProp(el)}[]` : 'array'
  }
  if (lower.includes('enum')) {
    const values = (d as { values?: unknown[]; entries?: Record<string, unknown> }).values
    if (Array.isArray(values)) return values.map((v) => JSON.stringify(v)).join(' | ')
    const entries = (d as { entries?: Record<string, unknown> }).entries
    if (entries)
      return Object.values(entries)
        .map((v) => JSON.stringify(v))
        .join(' | ')
    return 'enum'
  }
  if (lower.includes('union')) {
    const options = (d as { options?: z.ZodType[] }).options
    if (Array.isArray(options)) return options.map((o) => describeProp(o)).join(' | ')
    return 'union'
  }
  if (lower.includes('literal')) {
    const v =
      (d as { value?: unknown; values?: unknown[] }).value ??
      (d as { values?: unknown[] }).values?.[0]
    return JSON.stringify(v)
  }
  if (lower.includes('object')) return 'object'
  return 'any'
}

function isOptional(prop: z.ZodType): boolean {
  type WithDef = {
    _def?: { typeName?: string }
    def?: { type?: string }
    isOptional?: () => boolean
  }
  const w = prop as unknown as WithDef
  if (typeof w.isOptional === 'function') {
    try {
      return w.isOptional()
    } catch {
      // fall through
    }
  }
  const t = w._def?.typeName ?? w.def?.type ?? ''
  return /optional/i.test(t)
}

function describeKindLine(kind: string, schema: z.ZodType): string {
  const shape = shapeOf(schema)
  if (!shape) return `- ${kind}`
  const parts: string[] = []
  for (const [propName, propSchema] of Object.entries(shape)) {
    if (propName === 'kind') continue
    const optional = isOptional(propSchema)
    parts.push(`${propName}${optional ? '?' : ''}: ${describeProp(propSchema)}`)
  }
  return `- ${kind}: { ${parts.join(', ')} }`
}

/**
 * Generate a markdown system prompt that lists every registered kind and
 * its props. Drop directly into your `system` field, or compose it with
 * task-specific instructions.
 */
export function generateSystemPrompt(opts?: {
  kinds?: string[]
  intro?: string
  outro?: string
}): string {
  const kinds = opts?.kinds ?? listSchemas()
  const intro =
    opts?.intro ??
    [
      'You are a UI agent. Render structured UI by calling `render_ui` or `append_ui`',
      'with a JSON ComponentSpec. Use `render_ui` to replace the surface; use',
      '`append_ui` to add components incrementally.',
    ].join(' ')
  const lines: string[] = [intro, '', 'Available component kinds:']
  for (const kind of kinds) {
    const schema = getSchema(kind)
    if (!schema) continue
    lines.push(describeKindLine(kind, schema))
  }
  if (opts?.outro) {
    lines.push('', opts.outro)
  }
  return lines.join('\n')
}

// ─── spec sanitizing ─────────────────────────────────────────────────────
// Gemini drops `kind` ~10% of the time on deeply nested specs — a button
// inside a row inside a card comes back with the right fields but no kind
// label, and an unkinded spec can't render. `inferKind` recovers the kind
// from the object's shape; `sanitizeSpec` applies it recursively. Run
// `sanitizeSpec` on every spec received from an agent before dispatching
// to render/append.

function inferKind(obj: Record<string, unknown>): string | null {
  const has = (k: string) => k in obj
  const isObjectArray = (v: unknown): boolean =>
    Array.isArray(v) && v.length > 0 && typeof v[0] === 'object' && v[0] !== null
  if (has('action') && has('label') && !has('href')) return 'button'
  if (has('href') && has('label')) return 'link'
  if (has('level') && has('content')) return 'heading'
  if (has('headers') && has('rows')) return 'table'
  // dashboard.rows[] are objects ({items,...}); table.rows are string[][].
  // A bare `rows` array of objects (no `headers`) is a dashboard.
  if (has('rows') && isObjectArray((obj as { rows: unknown }).rows) && !has('name')) {
    return 'dashboard'
  }
  // stat-grid items are OBJECTS ({label,value,...}); list items are STRINGS.
  // Disambiguate by element type before falling through to 'list'.
  if (has('items') && Array.isArray((obj as { items: unknown }).items)) {
    return isObjectArray((obj as { items: unknown }).items) ? 'stat-grid' : 'list'
  }
  if (has('options') && has('name')) return 'select'
  if (has('rows') && has('name')) return 'textarea'
  if (has('fields') && has('submitLabel')) return 'form'
  if (has('name') && (has('label') || has('placeholder')) && !has('options')) {
    return has('rows') ? 'textarea' : 'input'
  }
  // kpi / metric / progress all carry `value` (+ usually `label`). Check the
  // distinguishing fields before the generic value+label → progress fallback.
  // kpi: delta / deltaLabel / trend. metric: unit / hint. progress: max only.
  if (has('value') && !has('action')) {
    if (has('delta') || has('deltaLabel') || has('trend')) return 'kpi'
    if (has('unit') || has('hint')) return 'metric'
    if (has('label')) return 'progress'
  }
  // Charts carry a `data` array. sparkline's data is number[]; the others are
  // object[] ({label,value,...}). Charts share an identical field shape with
  // no `chartType` discriminator, so default the object-data case to
  // 'bar-chart' (the most generic categorical chart).
  if (has('data') && Array.isArray((obj as { data: unknown }).data)) {
    const data = (obj as { data: unknown[] }).data
    if (data.length > 0 && typeof data[0] === 'number') return 'sparkline'
    return 'bar-chart'
  }
  if (has('src') && has('alt')) return 'image'
  if (has('content') && has('variant') && !has('level')) {
    const variant = (obj as { variant: unknown }).variant
    if (
      variant === 'info' ||
      variant === 'success' ||
      variant === 'warning' ||
      variant === 'error'
    ) {
      return 'alert'
    }
    return 'badge'
  }
  if (has('children') && Array.isArray((obj as { children: unknown }).children)) {
    if (has('columns')) return 'grid'
    return 'stack'
  }
  if (has('content') && !has('level')) return 'paragraph'
  return null
}

export function sanitizeSpec(spec: unknown): unknown {
  if (!spec || typeof spec !== 'object') return spec
  if (Array.isArray(spec)) {
    let changed = false
    const out = spec.map((item) => {
      const next = sanitizeSpec(item)
      if (next !== item) changed = true
      return next
    })
    return changed ? out : spec
  }
  const o = spec as Record<string, unknown>
  if (!o.kind || typeof o.kind !== 'string') {
    const inferred = inferKind(o)
    if (inferred) o.kind = inferred
  }
  if (Array.isArray(o.children)) {
    let changed = false
    const next = o.children.map((c) => {
      const s = sanitizeSpec(c)
      if (s !== c) changed = true
      return s
    })
    if (changed) o.children = next
  }
  // dashboard nests component specs under rows[].items. The row wrapper is an
  // untagged `{title?, items, columns?}` object — NOT a spec — so we recurse
  // straight into each row's `items` rather than sanitizing the row object
  // itself (inferKind would misread a `{items}` wrapper as 'stat-grid').
  if (o.kind === 'dashboard' && Array.isArray(o.rows)) {
    let rowsChanged = false
    const nextRows = o.rows.map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return row
      const r = row as Record<string, unknown>
      if (!Array.isArray(r.items)) return row
      let itemsChanged = false
      const nextItems = r.items.map((item) => {
        const s = sanitizeSpec(item)
        if (s !== item) itemsChanged = true
        return s
      })
      if (!itemsChanged) return row
      rowsChanged = true
      return { ...r, items: nextItems }
    })
    if (rowsChanged) o.rows = nextRows
  }
  return o
}
