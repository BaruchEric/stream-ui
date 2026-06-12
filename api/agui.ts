import type { VercelRequest, VercelResponse } from '@vercel/node'
import { type MockEvent, runMockAgent, sseEncodeEvent } from './agui-core.js'

export const config = {
  maxDuration: 60,
}

// Serves the mock AG-UI agent on Vercel so the deployed /agui.html demo
// works without an API key. Locally the bun playground server handles this
// route; vercel.json rewrites /agui/run here.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).send('Method Not Allowed')
    return
  }
  const input = req.body as Parameters<typeof runMockAgent>[0] | undefined
  if (!input || typeof input !== 'object' || !input.threadId || !input.runId) {
    res.status(400).send('Expected an AG-UI RunAgentInput body')
    return
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()

  const send = (event: MockEvent) => {
    res.write(sseEncodeEvent(event))
  }

  try {
    await runMockAgent(input, send)
  } finally {
    res.end()
  }
}
