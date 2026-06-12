import { describe, expect, it } from 'vitest'
import { applyGatewayKeyAlias } from './agent-core'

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
