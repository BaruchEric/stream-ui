import { beforeEach, describe, expect, it } from 'vitest'
// Importing index auto-registers built-ins (renderers + schemas).
import './index'
// Importing charts registers the chart kinds the same way.
import './charts'
import { getSchema, register, unregister } from './registry'
import { BUILTIN_SCHEMAS, CHART_SCHEMAS } from './spec-schemas'
import type { AnySpec, SpecSchema } from './types'
import { BUILTIN_KINDS } from './types'

const noopRenderer = (_spec: AnySpec) => document.createElement('div')

const widgetSchema: SpecSchema = {
  type: 'object',
  properties: {
    kind: { const: 'test-widget' },
    label: { type: 'string' },
  },
  required: ['kind', 'label'],
}

describe('registry schemas', () => {
  beforeEach(() => {
    unregister('test-widget')
  })

  it('register stores a schema retrievable via getSchema', () => {
    register('test-widget', noopRenderer, widgetSchema)
    expect(getSchema('test-widget')).toEqual(widgetSchema)
  })

  it('getSchema returns undefined for schema-less kinds and unknown kinds', () => {
    register('test-widget', noopRenderer)
    expect(getSchema('test-widget')).toBeUndefined()
    expect(getSchema('never-registered')).toBeUndefined()
  })

  it('re-registering without a schema clears the previous schema', () => {
    register('test-widget', noopRenderer, widgetSchema)
    register('test-widget', noopRenderer)
    expect(getSchema('test-widget')).toBeUndefined()
  })

  it('unregister removes the schema too', () => {
    register('test-widget', noopRenderer, widgetSchema)
    unregister('test-widget')
    expect(getSchema('test-widget')).toBeUndefined()
  })
})

describe('builtin schemas', () => {
  it('every builtin kind has a schema auto-registered on import', () => {
    for (const kind of BUILTIN_KINDS) {
      const schema = getSchema(kind)
      expect(schema, `schema for "${kind}"`).toBeDefined()
    }
  })

  it('every builtin schema pins its kind with const and requires it', () => {
    for (const kind of BUILTIN_KINDS) {
      const schema = BUILTIN_SCHEMAS[kind] as {
        properties: Record<string, { const?: string }>
        required: string[]
      }
      expect(schema.properties.kind?.const, `kind const for "${kind}"`).toBe(kind)
      expect(schema.required, `required for "${kind}"`).toContain('kind')
    }
  })

  it('button schema requires label and action', () => {
    const schema = BUILTIN_SCHEMAS.button as { required: string[] }
    expect(schema.required).toEqual(expect.arrayContaining(['kind', 'label', 'action']))
  })

  it('container kinds reference the shared componentSpec definition for children', () => {
    for (const kind of ['card', 'stack', 'row', 'grid'] as const) {
      const schema = BUILTIN_SCHEMAS[kind] as {
        properties: { children?: { items?: { $ref?: string } } }
      }
      expect(schema.properties.children?.items?.$ref, `children $ref for "${kind}"`).toBe(
        '#/$defs/componentSpec',
      )
    }
  })
})

describe('chart schemas', () => {
  const CHART_KINDS = ['bar-chart', 'line-chart', 'area-chart', 'pie-chart', 'sparkline']

  it('has one schema per chart kind, pinned to its kind and requiring data', () => {
    expect(Object.keys(CHART_SCHEMAS).sort()).toEqual([...CHART_KINDS].sort())
    for (const kind of CHART_KINDS) {
      const schema = CHART_SCHEMAS[kind] as {
        properties: Record<string, { const?: string }>
        required: string[]
      }
      expect(schema.properties.kind?.const, `kind const for "${kind}"`).toBe(kind)
      expect(schema.required, `required for "${kind}"`).toEqual(['kind', 'data'])
    }
  })

  it('is what the charts module registers', () => {
    for (const kind of CHART_KINDS) {
      expect(getSchema(kind), `schema for "${kind}"`).toBe(CHART_SCHEMAS[kind])
    }
  })

  it('takes labelled points for a chart and bare numbers for a sparkline', () => {
    type DataProp = { items: { type: string; required?: string[] } }
    const line = CHART_SCHEMAS['line-chart'] as { properties: { data: DataProp } }
    const spark = CHART_SCHEMAS.sparkline as { properties: { data: DataProp } }
    expect(line.properties.data.items.required).toEqual(['label', 'value'])
    expect(spark.properties.data.items.type).toBe('number')
  })
})
