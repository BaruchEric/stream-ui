import { describe, expect, it, vi } from 'vitest'
import { createStateStore } from './state'

describe('createStateStore', () => {
  it('holds initial state and replaces it on snapshot', () => {
    const store = createStateStore<{ count?: number }>({})
    store.applySnapshot({ count: 1 })
    expect(store.get()).toEqual({ count: 1 })
  })

  it('applies RFC 6902 deltas without mutating the previous state', () => {
    const store = createStateStore({ count: 1, list: ['a'] })
    const before = store.get()
    const ok = store.applyDelta([
      { op: 'replace', path: '/count', value: 2 },
      { op: 'add', path: '/list/-', value: 'b' },
    ])
    expect(ok).toBe(true)
    expect(store.get()).toEqual({ count: 2, list: ['a', 'b'] })
    expect(before).toEqual({ count: 1, list: ['a'] })
  })

  it('warns and keeps prior state when a delta fails to apply', () => {
    const warn = vi.fn()
    const store = createStateStore({ count: 1 }, warn)
    const ok = store.applyDelta([{ op: 'replace', path: '/missing/deep', value: 2 }])
    expect(ok).toBe(false)
    expect(store.get()).toEqual({ count: 1 })
    expect(warn).toHaveBeenCalled()
  })

  it('notifies subscribers on set, snapshot, and delta; unsubscribe stops it', () => {
    const store = createStateStore<{ n: number }>({ n: 0 })
    const seen: number[] = []
    const unsubscribe = store.subscribe((state) => seen.push(state.n))
    store.set({ n: 1 })
    store.applySnapshot({ n: 2 })
    store.applyDelta([{ op: 'replace', path: '/n', value: 3 }])
    unsubscribe()
    store.set({ n: 4 })
    expect(seen).toEqual([1, 2, 3])
  })
})
