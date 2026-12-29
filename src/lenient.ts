// A renderer gets whatever the agent wrote, and while a spec streams in it
// gets the spec before all of it has arrived. These readers turn a field that
// is missing, or holds the wrong type, into an empty value, so the renderer
// draws what it has and does not throw.

/** The list in a spec field, or an empty list when the field holds anything else. */
export function listOf<T>(value: readonly T[] | null | undefined): readonly T[] {
  return Array.isArray(value) ? value : []
}

/** The entries of a list field that are objects, so a renderer can read their keys. */
export function recordsOf<T extends object>(value: readonly T[] | null | undefined): readonly T[] {
  return listOf(value).filter((entry) => typeof entry === 'object' && entry !== null)
}

/** The text in a spec field, or an empty string when the field is missing. */
export function textOf(value: string | null | undefined): string {
  if (typeof value === 'string') return value
  return value == null ? '' : String(value)
}
