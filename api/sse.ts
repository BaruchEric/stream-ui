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
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      await run((chunk) => controller.enqueue(encoder.encode(chunk)))
      controller.close()
    },
  })
  return new Response(stream, { headers: SSE_HEADERS })
}
