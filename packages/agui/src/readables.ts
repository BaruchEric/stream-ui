import type { Context } from '@ag-ui/core'

// ─── context readables ───────────────────────────────────────────────────
// Live app state the agent should see. Plain functions, snapshotted into
// RunAgentInput.context at the start of every run — the AG-UI analogue of
// CopilotKit's useCopilotReadable, without hooks.

export type Readables = {
  /** Register a readable. Returns a remove function. Re-adding a key replaces it. */
  add(key: string, get: () => unknown, description?: string): () => void
  remove(key: string): void
  snapshot(): Context[]
}

export function createReadables(
  warn: (message: string) => void = (message) => console.warn(message),
): Readables {
  const entries = new Map<string, { description: string; get: () => unknown }>()
  return {
    add(key, get, description = key) {
      entries.set(key, { description, get })
      return () => {
        entries.delete(key)
      }
    },
    remove(key) {
      entries.delete(key)
    },
    snapshot() {
      const context: Context[] = []
      for (const [key, { description, get }] of entries) {
        try {
          const value = get()
          context.push({
            description,
            value: typeof value === 'string' ? value : (JSON.stringify(value) ?? 'null'),
          })
        } catch (error) {
          warn(`[stream-ui-agui] readable "${key}" threw — skipped (${String(error)})`)
        }
      }
      return context
    },
  }
}
