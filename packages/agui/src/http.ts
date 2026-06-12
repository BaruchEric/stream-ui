import { EventSchemas, type RunAgentInput } from '@ag-ui/core'
import type { AguiEvent } from './events'

// ─── reference HTTP/SSE connector ────────────────────────────────────────
// The AG-UI wire default: POST the RunAgentInput as JSON, read back an SSE
// stream where every `data:` payload is one JSON-encoded event. Events are
// validated against @ag-ui/core's schemas; anything malformed or unknown
// is warn-and-skip so a newer server can't crash an older client.

export type RunSource = (input: RunAgentInput, signal: AbortSignal) => AsyncIterable<AguiEvent>

export type HttpSourceConfig = {
  url: string
  headers?: Record<string, string>
  fetchImpl?: typeof fetch
  warn?: (message: string) => void
}

function parseBlock(block: string, warn: (message: string) => void): AguiEvent | null {
  const payload = block
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim())
    .join('\n')
  if (payload === '') return null
  let json: unknown
  try {
    json = JSON.parse(payload)
  } catch {
    warn(`[stream-ui-agui] unparseable SSE data: ${payload.slice(0, 120)}`)
    return null
  }
  const parsed = EventSchemas.safeParse(json)
  if (!parsed.success) {
    const type = (json as { type?: unknown })?.type
    warn(`[stream-ui-agui] invalid AG-UI event (type: ${String(type)}) — skipped`)
    return null
  }
  return parsed.data as AguiEvent
}

export async function* parseSse(
  stream: ReadableStream<Uint8Array>,
  warn: (message: string) => void = (message) => console.warn(message),
): AsyncGenerator<AguiEvent> {
  const decoder = new TextDecoder()
  const reader = stream.getReader()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split(/\r?\n\r?\n/)
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        const event = parseBlock(block, warn)
        if (event) yield event
      }
    }
    if (buffer.trim() !== '') {
      const event = parseBlock(buffer, warn)
      if (event) yield event
    }
  } finally {
    reader.releaseLock()
  }
}

export function httpSource(config: HttpSourceConfig): RunSource {
  const doFetch = config.fetchImpl ?? fetch
  const warn = config.warn ?? ((message: string) => console.warn(message))
  return async function* (input, signal) {
    const response = await doFetch(config.url, {
      method: 'POST',
      headers: {
        ...config.headers,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(input),
      signal,
    })
    if (!response.ok) {
      throw new Error(`[stream-ui-agui] agent endpoint returned ${response.status}`)
    }
    if (!response.body) {
      throw new Error('[stream-ui-agui] agent endpoint returned no body')
    }
    yield* parseSse(response.body, warn)
  }
}
