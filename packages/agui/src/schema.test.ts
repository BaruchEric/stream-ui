import { BUILTIN_SCHEMAS, register, unregister } from '@baruch-eric/stream-ui'
import { afterEach, describe, expect, it } from 'vitest'
import { renderTools } from './schema'

type ToolParams = {
  type: string
  properties: { spec: { $ref: string } }
  required: string[]
  $defs: {
    componentSpec: {
      anyOf: Array<{
        properties?: { kind?: { const?: string } }
        additionalProperties?: boolean
      }>
    }
  }
}

const noopRenderer = () => document.createElement('div')

afterEach(() => {
  unregister('gauge')
  unregister('mystery')
})

describe('renderTools', () => {
  it('exposes render_ui and append_ui tools taking a spec', () => {
    const tools = renderTools()
    const names = tools.map((t) => t.name)
    expect(names).toEqual(['render_ui', 'append_ui'])
    for (const tool of tools) {
      expect(tool.description).toBeTruthy()
      const params = tool.parameters as ToolParams
      expect(params.required).toEqual(['spec'])
      expect(params.properties.spec.$ref).toBe('#/$defs/componentSpec')
    }
  })

  it('includes every registered builtin schema in the componentSpec union', () => {
    const params = renderTools()[0].parameters as ToolParams
    const { anyOf } = params.$defs.componentSpec
    expect(anyOf).toContainEqual(BUILTIN_SCHEMAS.button)
    expect(anyOf).toContainEqual(BUILTIN_SCHEMAS.card)
  })

  it('reflects custom kinds registered with a schema', () => {
    const gaugeSchema = {
      type: 'object',
      properties: { kind: { const: 'gauge' }, value: { type: 'number' } },
      required: ['kind', 'value'],
    }
    register('gauge', noopRenderer, gaugeSchema)
    const params = renderTools()[0].parameters as ToolParams
    expect(params.$defs.componentSpec.anyOf).toContainEqual(gaugeSchema)
  })

  it('falls back to a permissive entry for schema-less custom kinds', () => {
    register('mystery', noopRenderer)
    const params = renderTools()[0].parameters as ToolParams
    const entry = params.$defs.componentSpec.anyOf.find(
      (s) => s.properties?.kind?.const === 'mystery',
    )
    expect(entry).toBeDefined()
    expect(entry?.additionalProperties).toBe(true)
  })

  it('drops unregistered kinds on the next call', () => {
    register('gauge', noopRenderer, {
      type: 'object',
      properties: { kind: { const: 'gauge' } },
      required: ['kind'],
    })
    unregister('gauge')
    const params = renderTools()[0].parameters as ToolParams
    const entry = params.$defs.componentSpec.anyOf.find(
      (s) => s.properties?.kind?.const === 'gauge',
    )
    expect(entry).toBeUndefined()
  })
})
