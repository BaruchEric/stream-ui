import type { AnySpec, ComponentSpec } from './types'

export type PartialParseResult = {
  /** The latest best-effort spec — `null` if not enough data has arrived to form anything. */
  spec: ComponentSpec | AnySpec | null
  /** True when the input so far is one whole JSON value: nothing in it was cut off and nothing follows it. */
  complete: boolean
  /** True if the spec changed since the last feed. */
  changed: boolean
}

/**
 * Recursive-descent partial JSON parser. Returns whatever it can build out
 * of the input — partial strings keep their content so far, objects keep
 * every fully-formed key/value pair, arrays keep every fully-formed
 * element. Anything in flight at the cutoff is dropped.
 *
 * This is the engine behind progressive UI rendering: every time the model
 * adds a few tokens, we re-parse and the renderer sees a slightly more
 * complete tree.
 */
export function parsePartialJson(input: string): { value: unknown; complete: boolean } {
  const state: State = { i: 0, src: input, cut: false }
  const value = parseValue(state)
  skipWs(state)
  return { value, complete: !state.cut && state.i >= input.length && value !== undefined }
}

/** `cut` turns true when the input ends, or stops making sense, inside a value. */
type State = { i: number; src: string; cut: boolean }

/** Marks the input as cut off and passes the partial value through. */
function cutOff<T>(s: State, partial: T): T {
  s.cut = true
  return partial
}

function skipWs(s: State): void {
  while (s.i < s.src.length) {
    const c = s.src.charCodeAt(s.i)
    if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) s.i++
    else break
  }
}

function parseValue(s: State): unknown {
  skipWs(s)
  if (s.i >= s.src.length) return cutOff(s, undefined)
  const c = s.src[s.i]
  if (c === '"') return parseString(s)
  if (c === '{') return parseObject(s)
  if (c === '[') return parseArray(s)
  if (c === '-' || (c >= '0' && c <= '9')) return parseNumber(s)
  if (c === 't') return parseKeyword(s, 'true', true)
  if (c === 'f') return parseKeyword(s, 'false', false)
  if (c === 'n') return parseKeyword(s, 'null', null)
  return cutOff(s, undefined)
}

const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
}

function parseString(s: State): string | undefined {
  if (s.src[s.i] !== '"') return undefined
  s.i++
  let out = ''
  while (s.i < s.src.length) {
    const c = s.src[s.i]
    if (c === '\\') {
      s.i++
      if (s.i >= s.src.length) return cutOff(s, out)
      const e = s.src[s.i]
      if (e === 'u') {
        if (s.i + 4 < s.src.length) {
          const hex = s.src.slice(s.i + 1, s.i + 5)
          const code = Number.parseInt(hex, 16)
          if (Number.isFinite(code)) out += String.fromCharCode(code)
          s.i += 5
          continue
        }
        return cutOff(s, out)
      }
      out += ESCAPES[e] ?? e
      s.i++
    } else if (c === '"') {
      s.i++
      return out
    } else {
      out += c
      s.i++
    }
  }
  return cutOff(s, out)
}

function parseNumber(s: State): number | undefined {
  const start = s.i
  if (s.src[s.i] === '-') s.i++
  while (s.i < s.src.length && /[0-9.eE+-]/.test(s.src[s.i])) s.i++
  const text = s.src.slice(start, s.i)
  const n = Number(text)
  return Number.isFinite(n) ? n : cutOff(s, undefined)
}

function parseKeyword<T>(s: State, name: string, value: T): T | undefined {
  if (s.src.slice(s.i, s.i + name.length) === name) {
    s.i += name.length
    return value
  }
  // tail-of-input prefix of the keyword (e.g. `tru` while `true` is mid-stream) — drop
  const remaining = s.src.slice(s.i)
  if (name.startsWith(remaining)) s.i = s.src.length
  return cutOff(s, undefined)
}

function parseObject(s: State): Record<string, unknown> {
  if (s.src[s.i] !== '{') return {}
  s.i++
  const obj: Record<string, unknown> = {}
  while (s.i < s.src.length) {
    skipWs(s)
    if (s.i >= s.src.length) break
    if (s.src[s.i] === '}') {
      s.i++
      return obj
    }
    if (s.src[s.i] !== '"') break
    const key = parseString(s)
    if (key === undefined) break
    skipWs(s)
    if (s.src[s.i] !== ':') break
    s.i++
    const before = s.i
    const val = parseValue(s)
    if (val === undefined) {
      s.i = before
      break
    }
    obj[key] = val
    skipWs(s)
    if (s.src[s.i] === ',') {
      s.i++
      continue
    }
    if (s.src[s.i] === '}') {
      s.i++
      return obj
    }
    break
  }
  // Every way out of the loop but the closing brace leaves the object open.
  return cutOff(s, obj)
}

function parseArray(s: State): unknown[] {
  if (s.src[s.i] !== '[') return []
  s.i++
  const arr: unknown[] = []
  while (s.i < s.src.length) {
    skipWs(s)
    if (s.i >= s.src.length) break
    if (s.src[s.i] === ']') {
      s.i++
      return arr
    }
    const before = s.i
    const val = parseValue(s)
    if (val === undefined) {
      s.i = before
      break
    }
    arr.push(val)
    skipWs(s)
    if (s.src[s.i] === ',') {
      s.i++
      continue
    }
    if (s.src[s.i] === ']') {
      s.i++
      return arr
    }
    break
  }
  // Every way out of the loop but the closing bracket leaves the array open.
  return cutOff(s, arr)
}

function isSpec(value: unknown): value is ComponentSpec | AnySpec {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === 'string'
  )
}

/**
 * Streaming wrapper around `parsePartialJson`. Accumulates chunks, re-parses
 * each feed, and reports whether the in-flight spec changed — drop directly
 * into a fetch reader loop and forward `result.spec` to a `<StreamSpec>` or
 * `render()` whenever `result.changed`.
 */
export class PartialSpecStream {
  private buffer = ''
  private last: ComponentSpec | AnySpec | null = null

  feed(chunk: string): PartialParseResult {
    this.buffer += chunk
    const { value, complete } = parsePartialJson(this.buffer)
    const spec = isSpec(value) ? value : null
    const changed = !specEqual(spec, this.last)
    this.last = spec
    return { spec, complete, changed }
  }

  current(): ComponentSpec | AnySpec | null {
    return this.last
  }

  reset(): void {
    this.buffer = ''
    this.last = null
  }
}

function specEqual(a: ComponentSpec | AnySpec | null, b: ComponentSpec | AnySpec | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  // JSON-stringify is adequate for spec trees (no functions, no cycles) and
  // saves us writing a deep-equal that has to know about every kind shape.
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}
