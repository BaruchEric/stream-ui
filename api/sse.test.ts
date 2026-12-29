// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { sseStreamResponse } from './sse'

function bodyReader(res: Response): ReadableStreamDefaultReader<Uint8Array> {
  if (!res.body) throw new Error('response has no body')
  return res.body.getReader()
}

describe('sseStreamResponse', () => {
  it('streams what the producer writes, then ends', async () => {
    const res = sseStreamResponse(async (write) => {
      write('data: 1\n\n')
      write('data: 2\n\n')
    })
    expect(await res.text()).toBe('data: 1\n\ndata: 2\n\n')
  })

  it('ignores writes that come after the client has gone away', async () => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let lateWrite: unknown = 'never ran'
    const res = sseStreamResponse(async (write) => {
      write('data: 1\n\n')
      await gate
      try {
        write('data: 2\n\n')
        lateWrite = 'accepted'
      } catch (err) {
        lateWrite = err
      }
    })
    const reader = bodyReader(res)
    await reader.read()
    await reader.cancel()
    release()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(lateWrite).toBe('accepted')
  })

  it('hands a producer error to the reader', async () => {
    const res = sseStreamResponse(async () => {
      throw new Error('model unavailable')
    })
    await expect(bodyReader(res).read()).rejects.toThrow('model unavailable')
  })
})
