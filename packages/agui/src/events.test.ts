import { EventType } from '@ag-ui/core'
import { type ActionEvent, register, unregister } from '@baruch-eric/stream-ui'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { type AguiEvent, createDispatcher, type DispatcherOptions } from './events'

const e = (type: EventType, fields: Record<string, unknown> = {}): AguiEvent => ({
  type,
  ...fields,
})

function setup(options: Partial<DispatcherOptions> = {}) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const warn = vi.fn()
  const dispatcher = createDispatcher({ container, warn, ...options })
  const feed = (events: AguiEvent[]) => {
    for (const event of events) dispatcher.handle(event)
  }
  return { container, dispatcher, feed, warn }
}

beforeEach(() => {
  document.body.replaceChildren()
})

describe('text message streaming', () => {
  it('renders assistant text progressively into a paragraph', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TEXT_MESSAGE_START, { messageId: 'm1', role: 'assistant' }),
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'Hel' }),
    ])
    expect(container.textContent).toBe('Hel')
    feed([
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'lo' }),
      e(EventType.TEXT_MESSAGE_END, { messageId: 'm1' }),
    ])
    expect(container.textContent).toBe('Hello')
    expect(container.children).toHaveLength(1)
  })

  it('does not render non-assistant messages', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TEXT_MESSAGE_START, { messageId: 'm1', role: 'system' }),
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'internal' }),
      e(EventType.TEXT_MESSAGE_END, { messageId: 'm1' }),
    ])
    expect(container.children).toHaveLength(0)
  })

  it('expands TEXT_MESSAGE_CHUNK events', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TEXT_MESSAGE_CHUNK, { messageId: 'm1', role: 'assistant', delta: 'A' }),
      e(EventType.TEXT_MESSAGE_CHUNK, { messageId: 'm1', delta: 'B' }),
      e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r' }),
    ])
    expect(container.textContent).toBe('AB')
  })
})

describe('render tool routing', () => {
  it('render_ui replaces the container and queues an ok tool result', () => {
    const onToolResultMessage = vi.fn()
    const { container, feed } = setup({ onToolResultMessage })
    feed([
      e(EventType.TEXT_MESSAGE_START, { messageId: 'm1', role: 'assistant' }),
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'rendering…' }),
      e(EventType.TEXT_MESSAGE_END, { messageId: 'm1' }),
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, { toolCallId: 't1', delta: '{"spec":{"kind":"al' }),
      e(EventType.TOOL_CALL_ARGS, { toolCallId: 't1', delta: 'ert","content":"hi"}}' }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    expect(container.children).toHaveLength(1)
    expect(container.textContent).toBe('hi')
    expect(onToolResultMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'tool',
        toolCallId: 't1',
        content: JSON.stringify({ ok: true }),
      }),
    )
  })

  it('append_ui appends after existing content', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, {
        toolCallId: 't1',
        delta: '{"spec":{"kind":"text","content":"one"}}',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
      e(EventType.TOOL_CALL_START, { toolCallId: 't2', toolCallName: 'append_ui' }),
      e(EventType.TOOL_CALL_ARGS, {
        toolCallId: 't2',
        delta: '{"spec":{"kind":"text","content":"two"}}',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't2' }),
    ])
    expect(container.children).toHaveLength(2)
    expect(container.textContent).toBe('onetwo')
  })

  it('wires onAction into rendered specs', () => {
    const actions: ActionEvent[] = []
    const { container, feed } = setup({ onAction: (event) => actions.push(event) })
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, {
        toolCallId: 't1',
        delta: '{"spec":{"kind":"button","label":"Go","action":"do-it"}}',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    container.querySelector('button')?.click()
    expect(actions).toEqual([{ action: 'do-it' }])
  })

  it('expands TOOL_CALL_CHUNK events', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TOOL_CALL_CHUNK, {
        toolCallId: 't1',
        toolCallName: 'render_ui',
        delta: '{"spec":{"kind":"text","content":"chunked"}}',
      }),
      e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r' }),
    ])
    expect(container.textContent).toBe('chunked')
  })

  it('routes unknown tools to onUnhandledToolCall', () => {
    const onUnhandledToolCall = vi.fn()
    const { feed } = setup({ onUnhandledToolCall })
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'play_sound' }),
      e(EventType.TOOL_CALL_ARGS, { toolCallId: 't1', delta: '{"volume":11}' }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    expect(onUnhandledToolCall).toHaveBeenCalledWith('play_sound', { volume: 11 }, 't1')
  })

  it('warns and skips on malformed tool args', () => {
    const { container, feed, warn } = setup()
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, { toolCallId: 't1', delta: '{"spec":{' }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    expect(warn).toHaveBeenCalled()
    expect(container.children).toHaveLength(0)
  })
})

describe('tool calls that arrive mid-message or malformed', () => {
  it('keeps streamed text on screen after a render_ui replaces the container', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TEXT_MESSAGE_START, { messageId: 'm1', role: 'assistant' }),
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'Here ' }),
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, {
        toolCallId: 't1',
        delta: '{"spec":{"kind":"alert","content":"hi"}}',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
      e(EventType.TEXT_MESSAGE_CONTENT, { messageId: 'm1', delta: 'it is' }),
    ])
    const paragraphs = container.querySelectorAll('p')
    expect(paragraphs).toHaveLength(1)
    expect(paragraphs[0].textContent).toBe('Here it is')
    expect(container.textContent).toContain('hi')
  })

  it('records a tool call with malformed args in the transcript, with empty args', () => {
    const onAssistantToolCallMessage = vi.fn()
    const onUnhandledToolCall = vi.fn()
    const { feed, warn } = setup({ onAssistantToolCallMessage, onUnhandledToolCall })
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'play_sound' }),
      e(EventType.TOOL_CALL_ARGS, { toolCallId: 't1', delta: '{"volume":' }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    expect(warn).toHaveBeenCalled()
    expect(onAssistantToolCallMessage).toHaveBeenCalledWith({
      id: 't1',
      role: 'assistant',
      toolCalls: [
        { id: 't1', type: 'function', function: { name: 'play_sound', arguments: '{}' } },
      ],
    })
    expect(onUnhandledToolCall).toHaveBeenCalledWith('play_sound', {}, 't1')
  })

  it('files a tool call under the message it belongs to', () => {
    const onAssistantToolCallMessage = vi.fn()
    const { feed } = setup({ onAssistantToolCallMessage })
    feed([
      e(EventType.TOOL_CALL_START, {
        toolCallId: 't1',
        toolCallName: 'play_sound',
        parentMessageId: 'm7',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
    ])
    expect(onAssistantToolCallMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'm7' }))
  })

  it('files a chunked tool call under the message it belongs to', () => {
    const onAssistantToolCallMessage = vi.fn()
    const { feed } = setup({ onAssistantToolCallMessage })
    feed([
      e(EventType.TOOL_CALL_CHUNK, {
        toolCallId: 't1',
        toolCallName: 'play_sound',
        parentMessageId: 'm7',
        delta: '{}',
      }),
      e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r' }),
    ])
    expect(onAssistantToolCallMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'm7' }))
  })
})

describe('MESSAGES_SNAPSHOT', () => {
  const snapshot = e(EventType.MESSAGES_SNAPSHOT, {
    messages: [
      { id: 'u1', role: 'user', content: 'make a badge' },
      {
        id: 'a1',
        role: 'assistant',
        toolCalls: [
          {
            id: 't1',
            type: 'function',
            function: {
              name: 'render_ui',
              arguments: '{"spec":{"kind":"badge","content":"new"}}',
            },
          },
        ],
      },
    ],
  })

  it('routes tool calls embedded in a snapshot', () => {
    const { container, feed } = setup()
    feed([snapshot])
    expect(container.textContent).toBe('new')
  })

  it('does not re-route tool calls already seen', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.TOOL_CALL_START, { toolCallId: 't1', toolCallName: 'render_ui' }),
      e(EventType.TOOL_CALL_ARGS, {
        toolCallId: 't1',
        delta: '{"spec":{"kind":"badge","content":"new"}}',
      }),
      e(EventType.TOOL_CALL_END, { toolCallId: 't1' }),
      snapshot,
      snapshot,
    ])
    expect(container.children).toHaveLength(1)
  })

  it('appends unseen assistant text from a snapshot', () => {
    const { container, feed } = setup()
    feed([
      e(EventType.MESSAGES_SNAPSHOT, {
        messages: [{ id: 'a2', role: 'assistant', content: 'plain reply' }],
      }),
    ])
    expect(container.textContent).toBe('plain reply')
  })
})

describe('state, lifecycle, and passthrough events', () => {
  it('forwards state snapshot and delta payloads', () => {
    const onStateSnapshot = vi.fn()
    const onStateDelta = vi.fn()
    const { feed } = setup({ onStateSnapshot, onStateDelta })
    feed([
      e(EventType.STATE_SNAPSHOT, { snapshot: { count: 1 } }),
      e(EventType.STATE_DELTA, { delta: [{ op: 'replace', path: '/count', value: 2 }] }),
    ])
    expect(onStateSnapshot).toHaveBeenCalledWith({ count: 1 })
    expect(onStateDelta).toHaveBeenCalledWith([{ op: 'replace', path: '/count', value: 2 }])
  })

  it('reports RUN_ERROR through onError', () => {
    const onError = vi.fn()
    const { feed } = setup({ onError })
    feed([e(EventType.RUN_ERROR, { message: 'boom', code: 'oops' })])
    expect(onError).toHaveBeenCalledWith('boom', 'oops')
  })

  it('emits lifecycle callbacks for run and step events', () => {
    const onLifecycle = vi.fn()
    const { feed } = setup({ onLifecycle })
    feed([
      e(EventType.RUN_STARTED, { threadId: 't', runId: 'r' }),
      e(EventType.STEP_STARTED, { stepName: 's' }),
      e(EventType.STEP_FINISHED, { stepName: 's' }),
      e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r' }),
    ])
    expect(onLifecycle).toHaveBeenCalledTimes(4)
  })

  it('forwards reasoning and legacy thinking deltas to onThinking', () => {
    const onThinking = vi.fn()
    const { feed } = setup({ onThinking })
    feed([
      e(EventType.REASONING_MESSAGE_CONTENT, { messageId: 'm', delta: 'hmm' }),
      e(EventType.THINKING_TEXT_MESSAGE_CONTENT, { delta: ' ok' }),
    ])
    expect(onThinking).toHaveBeenNthCalledWith(1, 'hmm')
    expect(onThinking).toHaveBeenNthCalledWith(2, ' ok')
  })

  it('forwards CUSTOM and RAW events', () => {
    const onCustom = vi.fn()
    const onRaw = vi.fn()
    const { feed } = setup({ onCustom, onRaw })
    feed([
      e(EventType.CUSTOM, { name: 'ping', value: 42 }),
      e(EventType.RAW, { event: { anything: true } }),
    ])
    expect(onCustom).toHaveBeenCalledWith('ping', 42)
    expect(onRaw).toHaveBeenCalledWith({ anything: true })
  })

  it('warns and skips unknown event types without throwing', () => {
    const { feed, warn } = setup()
    feed([{ type: 'FUTURE_EVENT', payload: 1 }])
    expect(warn).toHaveBeenCalled()
  })
})

describe('a render the page could not draw', () => {
  beforeAll(() => {
    register('boom', () => {
      throw new Error('no data to plot')
    })
  })
  afterAll(() => {
    unregister('boom')
  })

  const call = (toolCallId: string, name: string, args: string): AguiEvent[] => [
    e(EventType.TOOL_CALL_START, { toolCallId, toolCallName: name }),
    e(EventType.TOOL_CALL_ARGS, { toolCallId, delta: args }),
    e(EventType.TOOL_CALL_END, { toolCallId }),
  ]

  function failingSetup() {
    const onToolResultMessage = vi.fn()
    const onRenderFailure = vi.fn()
    return {
      ...setup({ onToolResultMessage, onRenderFailure }),
      onToolResultMessage,
      onRenderFailure,
    }
  }

  /** The one tool result the dispatcher sent, with its content parsed. */
  function sentResult(onToolResultMessage: ReturnType<typeof vi.fn>) {
    expect(onToolResultMessage).toHaveBeenCalledTimes(1)
    const [message] = onToolResultMessage.mock.calls[0]
    return { message, content: JSON.parse(message.content) }
  }

  it('sends a failed tool result when a render_ui renderer throws', () => {
    const { feed, warn, onToolResultMessage, onRenderFailure } = failingSetup()
    expect(() => feed(call('t1', 'render_ui', '{"spec":{"kind":"boom"}}'))).not.toThrow()

    const { message, content } = sentResult(onToolResultMessage)
    expect(message).toMatchObject({ id: 'result-t1', role: 'tool', toolCallId: 't1' })
    expect(content.ok).toBe(false)
    expect(content.error).toContain('boom')
    expect(content.error).toContain('no data to plot')
    expect(onRenderFailure).toHaveBeenCalledWith('render_ui', 't1', content.error)
    expect(warn).toHaveBeenCalled()
  })

  it('keeps what was on screen when a render_ui renderer throws', () => {
    const { container, feed } = failingSetup()
    feed(call('t1', 'render_ui', '{"spec":{"kind":"text","content":"still here"}}'))
    feed(call('t2', 'render_ui', '{"spec":{"kind":"boom"}}'))
    expect(container.textContent).toBe('still here')
  })

  it('sends a failed tool result when an append_ui renderer throws', () => {
    const { container, feed, onToolResultMessage, onRenderFailure } = failingSetup()
    feed(call('t1', 'append_ui', '{"spec":{"kind":"boom"}}'))

    const { content } = sentResult(onToolResultMessage)
    expect(content.ok).toBe(false)
    expect(onRenderFailure).toHaveBeenCalledWith('append_ui', 't1', content.error)
    expect(container.children).toHaveLength(0)
  })

  it('reports a throw from a nested renderer under the top-level kind', () => {
    const { feed, onToolResultMessage } = failingSetup()
    feed(call('t1', 'render_ui', '{"spec":{"kind":"card","children":[{"kind":"boom"}]}}'))
    const { content } = sentResult(onToolResultMessage)
    expect(content.error).toContain('card')
    expect(content.error).toContain('no data to plot')
  })

  it.each([
    ['no spec at all', '{}'],
    ['a spec without a kind', '{"spec":{"title":"Sales"}}'],
    ['a spec that is not an object', '{"spec":"card"}'],
    ['arguments that are not JSON', '{"spec":{'],
  ])('sends a failed tool result for %s', (_label, args) => {
    const { container, feed, warn, onToolResultMessage, onRenderFailure } = failingSetup()
    feed(call('t1', 'render_ui', args))

    const { message, content } = sentResult(onToolResultMessage)
    expect(message.toolCallId).toBe('t1')
    expect(content.ok).toBe(false)
    expect(content.error).toContain('kind')
    expect(onRenderFailure).toHaveBeenCalledWith('render_ui', 't1', content.error)
    expect(warn).toHaveBeenCalled()
    expect(container.children).toHaveLength(0)
  })

  it('sends a failed tool result for a kind that does not exist', () => {
    const { container, feed, warn, onToolResultMessage, onRenderFailure } = failingSetup()
    feed(call('t1', 'render_ui', '{"spec":{"kind":"gauge","value":3}}'))

    const { content } = sentResult(onToolResultMessage)
    expect(content.ok).toBe(false)
    expect(content.error).toContain('unknown component kind "gauge"')
    expect(content.error).toMatch(/Kinds that exist: .*\bcard\b/)
    expect(onRenderFailure).toHaveBeenCalledWith('render_ui', 't1', content.error)
    expect(warn).toHaveBeenCalled()
    expect(container.children).toHaveLength(0)
  })

  it('keeps what was on screen when a nested kind does not exist', () => {
    const { container, feed, onToolResultMessage } = failingSetup()
    feed(call('t1', 'render_ui', '{"spec":{"kind":"text","content":"still here"}}'))
    onToolResultMessage.mockClear()
    feed(call('t2', 'render_ui', '{"spec":{"kind":"card","children":[{"kind":"gauge"}]}}'))

    const { content } = sentResult(onToolResultMessage)
    expect(content.ok).toBe(false)
    expect(content.error).toContain('card')
    expect(content.error).toContain('"gauge"')
    expect(container.textContent).toBe('still here')
    expect(container.querySelector('.sui-unknown')).toBeNull()
  })

  it('adds nothing when an append_ui names a kind that does not exist', () => {
    const { container, feed, onToolResultMessage, onRenderFailure } = failingSetup()
    feed(call('t1', 'append_ui', '{"spec":{"kind":"gauge"}}'))

    const { content } = sentResult(onToolResultMessage)
    expect(content.ok).toBe(false)
    expect(onRenderFailure).toHaveBeenCalledWith('append_ui', 't1', content.error)
    expect(container.children).toHaveLength(0)
  })

  it('still answers ok for a spec it drew, and reports no failure', () => {
    const { feed, onToolResultMessage, onRenderFailure } = failingSetup()
    feed(call('t1', 'render_ui', '{"spec":{"kind":"text","content":"fine"}}'))
    const { content } = sentResult(onToolResultMessage)
    expect(content).toEqual({ ok: true })
    expect(onRenderFailure).not.toHaveBeenCalled()
  })
})
