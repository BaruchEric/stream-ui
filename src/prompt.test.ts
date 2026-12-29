import { describe, expect, it } from 'vitest'
import {
  builtinSchemas,
  componentSpecSchema,
  generateSystemPrompt,
  getSchema,
  listSchemas,
  sanitizeSpec,
  tools,
} from './prompt'

describe('schemas', () => {
  it('registers a schema for every built-in kind', () => {
    const kinds = listSchemas()
    expect(kinds).toContain('text')
    expect(kinds).toContain('button')
    expect(kinds).toContain('card')
    expect(kinds.length).toBeGreaterThanOrEqual(24)
  })

  it('validates a well-formed text spec', () => {
    const result = builtinSchemas.text.safeParse({ kind: 'text', content: 'hi' })
    expect(result.success).toBe(true)
  })

  it('rejects a malformed text spec', () => {
    const result = builtinSchemas.text.safeParse({ kind: 'text' })
    expect(result.success).toBe(false)
  })

  it('parses recursive children via the component spec schema', () => {
    const result = componentSpecSchema.safeParse({
      kind: 'card',
      title: 'X',
      children: [{ kind: 'text', content: 'inside' }],
    })
    expect(result.success).toBe(true)
  })
})

describe('tools()', () => {
  it('returns render_ui and append_ui with descriptions and Zod schemas', () => {
    const t = tools()
    expect(t.render_ui.description.length).toBeGreaterThan(10)
    expect(t.append_ui.description.length).toBeGreaterThan(10)
    expect(typeof t.render_ui.inputSchema.safeParse).toBe('function')
  })

  it('subsets to requested kinds only', () => {
    const t = tools({ kinds: ['text'] })
    expect(t.render_ui.inputSchema.safeParse({ kind: 'text', content: 'x' }).success).toBe(true)
    expect(
      t.render_ui.inputSchema.safeParse({ kind: 'button', label: 'x', action: 'a' }).success,
    ).toBe(false)
  })

  it('produces a JSON schema where Zod 4 supports it', () => {
    const t = tools({ kinds: ['text'] })
    expect(t.render_ui.jsonSchema).not.toBeNull()
  })
})

describe('generateSystemPrompt()', () => {
  it('lists every registered kind in the output', () => {
    const prompt = generateSystemPrompt()
    expect(prompt).toContain('text')
    expect(prompt).toContain('card')
    expect(prompt).toContain('button')
  })

  it('respects intro / outro / kinds', () => {
    const prompt = generateSystemPrompt({
      kinds: ['text'],
      intro: 'CUSTOM INTRO',
      outro: 'CUSTOM OUTRO',
    })
    expect(prompt.startsWith('CUSTOM INTRO')).toBe(true)
    expect(prompt).toContain('CUSTOM OUTRO')
    expect(prompt).toContain('text')
    expect(prompt).not.toContain('button')
  })
})

describe('schema registry hooks', () => {
  it('looks up a schema by kind', () => {
    const s = getSchema('text')
    expect(s?.safeParse({ kind: 'text', content: 'x' }).success).toBe(true)
  })
})

describe('sanitizeSpec()', () => {
  it('infers a missing kind from the object shape', () => {
    const spec = sanitizeSpec({ label: 'OK', action: 'ok' }) as { kind?: string }
    expect(spec.kind).toBe('button')
  })

  it('recurses into children', () => {
    const spec = sanitizeSpec({
      kind: 'card',
      title: 'x',
      children: [{ headers: ['a'], rows: [['1']] }],
    }) as { children: Array<{ kind?: string }> }
    expect(spec.children[0].kind).toBe('table')
  })

  it('infers metric from unit/hint (not progress)', () => {
    const spec = sanitizeSpec({ label: 'Weight', value: 180, unit: 'lb' }) as { kind?: string }
    expect(spec.kind).toBe('metric')
  })

  it('infers kpi from delta/trend (not progress)', () => {
    const spec = sanitizeSpec({
      label: 'Revenue',
      value: 1200,
      delta: 5,
      deltaLabel: 'vs last week',
      trend: 'up',
    }) as { kind?: string }
    expect(spec.kind).toBe('kpi')
  })

  it('still infers progress for a bare value+label shape', () => {
    const spec = sanitizeSpec({ label: 'Upload', value: 40, max: 100 }) as { kind?: string }
    expect(spec.kind).toBe('progress')
  })

  it('infers stat-grid when items are objects', () => {
    const spec = sanitizeSpec({
      items: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    }) as { kind?: string }
    expect(spec.kind).toBe('stat-grid')
  })

  it('still infers list when items are strings', () => {
    const spec = sanitizeSpec({ items: ['one', 'two'] }) as { kind?: string }
    expect(spec.kind).toBe('list')
  })

  it('infers a chart kind from an object data array', () => {
    const spec = sanitizeSpec({
      data: [
        { label: 'Jan', value: 10 },
        { label: 'Feb', value: 20 },
      ],
    }) as { kind?: string }
    expect(spec.kind).toBe('bar-chart')
  })

  it('infers sparkline from a numeric data array', () => {
    const spec = sanitizeSpec({ data: [1, 2, 3, 4] }) as { kind?: string }
    expect(spec.kind).toBe('sparkline')
  })

  it('infers dashboard from a rows array of row objects', () => {
    const spec = sanitizeSpec({
      title: 'Overview',
      rows: [{ items: [{ kind: 'metric', label: 'A', value: 1 }] }],
    }) as { kind?: string }
    expect(spec.kind).toBe('dashboard')
  })

  it('re-kinds kind-less specs nested in dashboard.rows[].items', () => {
    const spec = sanitizeSpec({
      kind: 'dashboard',
      rows: [
        {
          items: [
            { label: 'Weight', value: 180, unit: 'lb' },
            { headers: ['a'], rows: [['1']] },
          ],
        },
      ],
    }) as { rows: Array<{ items: Array<{ kind?: string }> }> }
    expect(spec.rows[0].items[0].kind).toBe('metric')
    expect(spec.rows[0].items[1].kind).toBe('table')
  })

  it('leaves explicit kinds untouched', () => {
    const input = { kind: 'badge', content: 'hi', variant: 'success' }
    const spec = sanitizeSpec(input) as { kind: string }
    expect(spec.kind).toBe('badge')
  })

  it('passes through non-object values', () => {
    expect(sanitizeSpec(null)).toBe(null)
    expect(sanitizeSpec('text')).toBe('text')
  })
})
