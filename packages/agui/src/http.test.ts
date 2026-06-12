import type { RunAgentInput } from '@ag-ui/core'
import { describe, expect, it, vi } from 'vitest'
import type { AguiEvent } from './events'
import { httpSource } from './http'

function sseResponse(chunks: string[], init: ResponseInit = {}): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    ...init,
  })
}

function runInput(): RunAgentInput {
  return {
    threadId: 't1',
    runId: 'r1',
    state: {},
    messages: [],
    tools: [],
    context: [],
    forwardedProps: {},
  }
}

async function collect(events: AsyncIterable<AguiEvent>): Promise<AguiEvent[]> {
  const out: AguiEvent[] = []
  for await (const event of events) out.push(event)
  return out
}

describe('httpSource', () => {
  it('POSTs the RunAgentInput and yields events split across chunks', async () => {
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        'data: {"type":"RUN_STARTED","threadId":"t1","runId":"r1"}\n\ndata: {"type":"TEXT_MESSAGE_CON',
        'TENT","messageId":"m1","delta":"hi"}\n\n',
      ]),
    )
    const source = httpSource({ url: 'http://agent.test/run', fetchImpl })
    const input = runInput()
    const events = await collect(source(input, new AbortController().signal))

    expect(events.map((e) => e.type)).toEqual(['RUN_STARTED', 'TEXT_MESSAGE_CONTENT'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://agent.test/run')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    })
    expect(JSON.parse(init.body as string)).toEqual(input)
  })

  it('skips malformed JSON and protocol-invalid events with a warning', async () => {
    const warn = vi.fn()
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        'data: {not json}\n\n',
        'data: {"type":"NOT_A_REAL_TYPE"}\n\n',
        'data: {"type":"RUN_FINISHED","threadId":"t1","runId":"r1"}\n\n',
      ]),
    )
    const source = httpSource({ url: 'http://agent.test/run', fetchImpl, warn })
    const events = await collect(source(runInput(), new AbortController().signal))

    expect(events.map((e) => e.type)).toEqual(['RUN_FINISHED'])
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('ignores SSE comments and event-name lines, handles CRLF', async () => {
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        ': keep-alive\r\n\r\nevent: message\r\ndata: {"type":"RUN_STARTED","threadId":"t1","runId":"r1"}\r\n\r\n',
      ]),
    )
    const source = httpSource({ url: 'http://agent.test/run', fetchImpl })
    const events = await collect(source(runInput(), new AbortController().signal))
    expect(events.map((e) => e.type)).toEqual(['RUN_STARTED'])
  })

  it('forwards the abort signal to fetch', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn(async () => sseResponse([]))
    const source = httpSource({ url: 'http://agent.test/run', fetchImpl })
    await collect(source(runInput(), controller.signal))
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.signal).toBe(controller.signal)
  })

  it('throws on a non-OK response', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 500 }))
    const source = httpSource({ url: 'http://agent.test/run', fetchImpl })
    await expect(collect(source(runInput(), new AbortController().signal))).rejects.toThrow('500')
  })
})
