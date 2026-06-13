import type { Context } from '@ag-ui/core'

// ─── context readables ───────────────────────────────────────────────────
// Live app state the agent should see. Plain functions, snapshotted into
// RunAgentInput.context at the start of every run — the AG-UI analogue of
// CopilotKit's useCopilotReadable, without hooks.

export type Readables = {
  /** Register a readable. Returns a remove function. Re-adding a key replaces it. */
  add(key: string, get: () => unknown, description?: string): () => void
  snapshot(): Context[]
}

/** Strings pass through; everything else is JSON (undefined → 'null'). */
export function serializeValue(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value) ?? 'null'
}

export function createReadables(warn: (message: string) => void = console.warn): Readables {
  const entries = new Map<string, { description: string; get: () => unknown }>()
  return {
    add(key, get, description = key) {
      entries.set(key, { description, get })
      return () => {
        entries.delete(key)
      }
    },
    snapshot() {
      const context: Context[] = []
      for (const [key, { description, get }] of entries) {
        try {
          context.push({ description, value: serializeValue(get()) })
        } catch (error) {
          warn(`[stream-ui-agui] readable "${key}" threw — skipped (${String(error)})`)
        }
      }
      return context
    },
  }
}
