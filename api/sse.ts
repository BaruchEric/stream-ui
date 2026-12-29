import type { VercelResponse } from '@vercel/node'

// ─── shared SSE plumbing ─────────────────────────────────────────────────
// Single owner of the SSE wire format both backends speak: the encoder,
// the response headers, and the two response shapes — node/Vercel `res`
// (api/agent.ts, api/agui.ts) and web `Response` (playground/server.ts).

export function sseEncode(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`
}

export const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
} as const

/** Set the SSE headers on a node/Vercel response and flush them. */
export function startSseResponse(res: VercelResponse): void {
  for (const [name, value] of Object.entries(SSE_HEADERS)) res.setHeader(name, value)
  res.flushHeaders?.()
}

/** A web-standard streaming SSE Response driven by `run`'s write callback. */
export function sseStreamResponse(
  run: (write: (chunk: string) => void) => Promise<void>,
): Response {
  const encoder = new TextEncoder()
  // `run` has no signal param, so the only lever we have once the client
  // disconnects is to stop feeding the (now-errored) controller: cancel()
  // flips `aborted`, and the write callback becomes a no-op thereafter.
  let aborted = false
  let closed = false
  const stream = new ReadableStream({
    async start(controller) {
      const close = () => {
        if (closed) return // ReadableStream throws on double close/error
        closed = true
        controller.close()
      }
      try {
        await run((chunk) => {
          if (aborted || closed) return
          controller.enqueue(encoder.encode(chunk))
        })
      } catch (err) {
        if (!closed && !aborted) {
          closed = true
          controller.error(err)
          return
        }
      } finally {
        close()
      }
    },
    cancel() {
      // Client went away — signal the producer to stop enqueuing.
      aborted = true
      closed = true
    },
  })
  return new Response(stream, { headers: SSE_HEADERS })
}
