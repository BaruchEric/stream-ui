import { describe, expect, it } from 'vitest'
import { applyGatewayKeyAlias, systemPrompt } from './agent-core'

describe('applyGatewayKeyAlias', () => {
  it('copies VERCEL_AI_GATEWAY_API_KEY to AI_GATEWAY_API_KEY when unset', () => {
    const env: Record<string, string | undefined> = { VERCEL_AI_GATEWAY_API_KEY: 'vk' }
    applyGatewayKeyAlias(env)
    expect(env.AI_GATEWAY_API_KEY).toBe('vk')
  })

  it('does not overwrite an existing AI_GATEWAY_API_KEY', () => {
    const env: Record<string, string | undefined> = {
      AI_GATEWAY_API_KEY: 'direct',
      VERCEL_AI_GATEWAY_API_KEY: 'vk',
    }
    applyGatewayKeyAlias(env)
    expect(env.AI_GATEWAY_API_KEY).toBe('direct')
  })

  it('is a no-op when neither key is set', () => {
    const env: Record<string, string | undefined> = {}
    applyGatewayKeyAlias(env)
    expect(env.AI_GATEWAY_API_KEY).toBeUndefined()
  })
})

describe('systemPrompt', () => {
  it('lists the chart kinds and the shape of a chart point', () => {
    for (const kind of ['bar-chart', 'line-chart', 'area-chart', 'pie-chart', 'sparkline']) {
      expect(systemPrompt, kind).toContain(kind)
    }
    expect(systemPrompt).toContain('{ label: string, value: number }')
  })

  it('says how each chart kind scales and where the unit goes', () => {
    expect(systemPrompt).toContain('fit the vertical scale to the data')
    expect(systemPrompt).toContain('a bar-chart starts at zero')
    expect(systemPrompt).toContain('unit in the chart title')
  })
})
