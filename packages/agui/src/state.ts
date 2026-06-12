import { applyPatch, type Operation } from 'fast-json-patch'

// ─── shared state store ──────────────────────────────────────────────────
// A small observable store the adapter keeps in sync with agent state:
// STATE_SNAPSHOT replaces it, STATE_DELTA applies RFC 6902 patches (same
// library and skip-on-failure semantics as the reference @ag-ui/client).
// Local writes via set() ride to the agent in the next run's input.state.

export type StateStore<T = unknown> = {
  get(): T
  set(next: T): void
  subscribe(listener: (state: T) => void): () => void
  applySnapshot(snapshot: T): void
  /** Returns false (state unchanged) when the patch fails to apply. */
  applyDelta(delta: Operation[]): boolean
}

export function createStateStore<T>(
  initial: T,
  warn: (message: string) => void = (message) => console.warn(message),
): StateStore<T> {
  let state = initial
  const listeners = new Set<(state: T) => void>()

  function notify(): void {
    for (const listener of listeners) listener(state)
  }

  return {
    get: () => state,
    set(next) {
      state = next
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    applySnapshot(snapshot) {
      state = snapshot
      notify()
    },
    applyDelta(delta) {
      try {
        state = applyPatch(state, delta, true, false).newDocument
      } catch (error) {
        warn(`[stream-ui-agui] STATE_DELTA failed to apply — skipped (${String(error)})`)
        return false
      }
      notify()
      return true
    },
  }
}
