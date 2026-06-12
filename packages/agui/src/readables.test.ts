import { describe, expect, it, vi } from 'vitest'
import { createReadables } from './readables'

describe('createReadables', () => {
  it('snapshots registered readables as AG-UI context entries', () => {
    const readables = createReadables()
    readables.add('cart', () => ({ items: 2 }), 'Current shopping cart')
    readables.add('user', () => 'eric')

    expect(readables.snapshot()).toEqual([
      { description: 'Current shopping cart', value: '{"items":2}' },
      { description: 'user', value: 'eric' },
    ])
  })

  it('reads live values at snapshot time', () => {
    const readables = createReadables()
    let count = 1
    readables.add('count', () => count)
    expect(readables.snapshot()[0].value).toBe('1')
    count = 2
    expect(readables.snapshot()[0].value).toBe('2')
  })

  it('add returns a remove function and re-adding a key replaces it', () => {
    const readables = createReadables()
    const remove = readables.add('a', () => 1)
    readables.add('a', () => 2)
    expect(readables.snapshot()).toEqual([{ description: 'a', value: '2' }])
    remove()
    expect(readables.snapshot()).toEqual([])
  })

  it('skips readables whose getter throws, with a warning', () => {
    const warn = vi.fn()
    const readables = createReadables(warn)
    readables.add('bad', () => {
      throw new Error('nope')
    })
    readables.add('good', () => 'ok')
    expect(readables.snapshot()).toEqual([{ description: 'good', value: 'ok' }])
    expect(warn).toHaveBeenCalled()
  })
})
