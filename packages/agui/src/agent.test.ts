import { EventType, type RunAgentInput } from '@ag-ui/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAguiAgent } from './agent'
import type { AguiEvent } from './events'

const e = (type: EventType, fields: Record<string, unknown> = {}): AguiEvent => ({
  type,
  ...fields,
})

const runWrap = (events: AguiEvent[], fields: Record<string, unknown> = {}): AguiEvent[] => [
  e(EventType.RUN_STARTED, { threadId: 't', runId: 'r' }),
  ...events,
  e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r', ...fields }),
]

/** A RunSource that replays one recorded batch per run and captures inputs. */
function recordedSource(batches: AguiEvent[][]) {
  const inputs: RunAgentInput[] = []
  const source = (input: RunAgentInput, _signal: AbortSignal): AsyncIterable<AguiEvent> => {
    inputs.push(structuredClone(input))
    const batch = batches[Math.min(inputs.length - 1, batches.length - 1)] ?? []
    return (async function* () {
      yield* batch
    })()
  }
  return { source, inputs }
}

function makeContainer(): HTMLElement {
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

beforeEach(() => {
  document.body.replaceChildren()
})

describe('createAguiAgent', () => {
  it('sends a user message with stable threadId, fresh runId, and render tools', async () => {
    const { source, inputs } = recordedSource([runWrap([])])
    const agent = createAguiAgent({ container: makeContainer(), source })
    await agent.sendMessage('hello')
    await agent.sendMessage('again')

    expect(inputs).toHaveLength(2)
    const [first, second] = inputs
    expect(first.threadId).toBe(second.threadId)
    expect(first.runId).not.toBe(second.runId)
    expect(first.messages.at(-1)).toMatchObject({ role: 'user', content: 'hello' })
    expect(first.tools.map((t) => t.name)).toEqual(['render_ui', 'append_ui'])
    expect(first.context).toEqual([])
    expect(first.state).toEqual({})
  })

  it('dispatches run events into the container', async () => {
    const { source } = recordedSource([
      runWrap([
        e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
        e(EventType.TOOL_CALL_ARGS, {
          toolCallId: 't1',
          delta: '{"spec":{"kind":"alert","content":"rendered!"}}',
        }),
        e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
      ]),
    ])
    const container = makeContainer()
    const agent = createAguiAgent({ container, source })
    await agent.sendMessage('draw')
    expect(container.textContent).toBe('rendered!')
  })

  it('accumulates assistant text, tool calls, and tool results into history', async () => {
    const { source, inputs } = recordedSource([
      runWrap([
        e(EventType.TEXT_MESSAGE_START, { messageId: 'm1', role: 'assistant' }),
        e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'Sure' }),
        e(EventType.TEXT_MESSAGE_END, { messageId: 'm1' }),
        e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
        e(EventType.TOOL_CALL_ARGS, {
          toolCallId: 't1',
          delta: '{"spec":{"kind":"badge","content":"ok"}}',
        }),
        e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
      ]),
      runWrap([]),
    ])
    const agent = createAguiAgent({ container: makeContainer(), source })
    await agent.sendMessage('draw')
    await agent.sendMessage('thanks')

    const roles = inputs[1].messages.map((m) => m.role)
    expect(roles).toEqual(['user', 'assistant', 'assistant', 'tool', 'user'])
    expect(inputs[1].messages[1]).toMatchObject({ id: 'm1', content: 'Sure' })
    expect(inputs[1].messages[2]).toMatchObject({
      toolCalls: [
        {
          id: 't1',
          type: 'function',
          function: { name: 'render_ui', arguments: '{"spec":{"kind":"badge","content":"ok"}}' },
        },
      ],
    })
    expect(inputs[1].messages[3]).toMatchObject({
      role: 'tool',
      toolCallId: 't1',
      content: JSON.stringify({ ok: true }),
    })
  })

  it('MESSAGES_SNAPSHOT replaces local history', async () => {
    const { source, inputs } = recordedSource([
      runWrap([
        e(EventType.MESSAGES_SNAPSHOT, {
          messages: [
            { id: 'u1', role: 'user', content: 'rewritten' },
            { id: 'a1', role: 'assistant', content: 'from snapshot' },
          ],
        }),
      ]),
      runWrap([]),
    ])
    const agent = createAguiAgent({ container: makeContainer(), source })
    await agent.sendMessage('original')
    await agent.sendMessage('next')

    expect(inputs[1].messages.map((m) => m.id)).toEqual(['u1', 'a1', expect.any(String)])
  })

  it('resolves with the RUN_FINISHED result', async () => {
    const { source } = recordedSource([runWrap([], { result: { answer: 42 } })])
    const agent = createAguiAgent({ container: makeContainer(), source })
    const { result } = await agent.sendMessage('compute')
    expect(result).toEqual({ answer: 42 })
  })

  it('rejects on RUN_ERROR and fires onError', async () => {
    const onError = vi.fn()
    const { source } = recordedSource([
      [
        e(EventType.RUN_STARTED, { threadId: 't', runId: 'r' }),
        e(EventType.RUN_ERROR, { message: 'boom', code: 'X' }),
      ],
    ])
    const agent = createAguiAgent({ container: makeContainer(), source, onError })
    await expect(agent.sendMessage('explode')).rejects.toThrow('boom')
    expect(onError).toHaveBeenCalledWith('boom', 'X')
  })

  const hangingSource = (_input: RunAgentInput, signal: AbortSignal): AsyncIterable<AguiEvent> =>
    (async function* () {
      yield e(EventType.RUN_STARTED, { threadId: 't', runId: 'r' })
      await new Promise((_, reject) => {
        const abort = () => reject(new DOMException('aborted', 'AbortError'))
        if (signal.aborted) abort()
        else signal.addEventListener('abort', abort)
      })
    })()

  it('abort cancels the in-flight run', async () => {
    const agent = createAguiAgent({ container: makeContainer(), source: hangingSource })
    const pending = agent.sendMessage('forever')
    agent.abort()
    await expect(pending).rejects.toThrow('aborted')
  })

  it('throws if a run is already in progress', async () => {
    const agent = createAguiAgent({ container: makeContainer(), source: hangingSource })
    const pending = agent.sendMessage('first')
    expect(() => agent.sendMessage('second')).toThrow(/in progress/)
    agent.abort()
    await pending.catch(() => {})
  })
})
