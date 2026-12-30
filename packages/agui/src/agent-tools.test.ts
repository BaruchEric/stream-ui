import { EventType, type RunAgentInput } from '@ag-ui/core'
import { register, unregister } from '@baruch-eric/stream-ui'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAguiAgent } from './agent'
import type { AguiEvent } from './events'

const e = (type: EventType, fields: Record<string, unknown> = {}): AguiEvent => ({
  type,
  ...fields,
})

const toolCall = (toolCallId: string, name: string, args: unknown): AguiEvent[] => [
  e(EventType.TOOL_CALL_START, { toolCallId, toolCallName: name }),
  e(EventType.TOOL_CALL_ARGS, { toolCallId, delta: JSON.stringify(args) }),
  e(EventType.TOOL_CALL_END, { toolCallId }),
]

const runWrap = (events: AguiEvent[], fields: Record<string, unknown> = {}): AguiEvent[] => [
  e(EventType.RUN_STARTED, { threadId: 't', runId: 'r' }),
  ...events,
  e(EventType.RUN_FINISHED, { threadId: 't', runId: 'r', ...fields }),
]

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

const noSchema = { type: 'object', properties: {} }

describe('readables', () => {
  it('snapshots readables into RunAgentInput.context per run', async () => {
    const { source, inputs } = recordedSource([runWrap([])])
    const agent = createAguiAgent({ container: makeContainer(), source })
    let items = 1
    agent.addReadable('cart', () => ({ items }), 'Current cart')
    await agent.sendMessage('one')
    items = 2
    await agent.sendMessage('two')
    expect(inputs[0].context).toEqual([{ description: 'Current cart', value: '{"items":1}' }])
    expect(inputs[1].context).toEqual([{ description: 'Current cart', value: '{"items":2}' }])
  })
})

describe('shared state', () => {
  it('applies snapshots and deltas from the agent and sends local state back', async () => {
    const { source, inputs } = recordedSource([
      runWrap([
        e(EventType.STATE_SNAPSHOT, { snapshot: { theme: 'dark', count: 1 } }),
        e(EventType.STATE_DELTA, { delta: [{ op: 'replace', path: '/count', value: 2 }] }),
      ]),
      runWrap([]),
    ])
    const agent = createAguiAgent({ container: makeContainer(), source })
    const seen: unknown[] = []
    agent.state.subscribe((state) => seen.push(structuredClone(state)))

    await agent.sendMessage('sync')
    expect(agent.state.get()).toEqual({ theme: 'dark', count: 2 })
    expect(seen).toEqual([
      { theme: 'dark', count: 1 },
      { theme: 'dark', count: 2 },
    ])

    agent.state.set({ theme: 'light', count: 2 })
    await agent.sendMessage('next')
    expect(inputs[1].state).toEqual({ theme: 'light', count: 2 })
  })
})

describe('frontend tools', () => {
  it('exposes registered tools, runs the handler, and follows up with the result', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'lookup_price', { sku: 'X1' })),
      runWrap([]),
    ])
    const agent = createAguiAgent({ container: makeContainer(), source })
    const handler = vi.fn(async (args: unknown) => ({
      price: 42,
      sku: (args as { sku: string }).sku,
    }))
    agent.registerTool('lookup_price', noSchema, handler, { description: 'Price lookup' })

    await agent.sendMessage('how much?')

    expect(inputs).toHaveLength(2) // follow-up run happened inside sendMessage
    expect(inputs[0].tools.map((t) => t.name)).toContain('lookup_price')
    expect(handler).toHaveBeenCalledWith({ sku: 'X1' })
    const toolMessage = inputs[1].messages.find((m) => m.role === 'tool')
    expect(toolMessage).toMatchObject({
      toolCallId: 't1',
      content: JSON.stringify({ price: 42, sku: 'X1' }),
    })
  })

  it('does not follow up when followUp is false', async () => {
    const { source, inputs } = recordedSource([runWrap(toolCall('t1', 'log_event', {}))])
    const agent = createAguiAgent({ container: makeContainer(), source })
    agent.registerTool('log_event', noSchema, () => 'ok', { followUp: false })
    await agent.sendMessage('log it')
    expect(inputs).toHaveLength(1)
    expect(agent.messages.find((m) => m.role === 'tool')).toMatchObject({ content: 'ok' })
  })

  it('feeds handler errors back as the tool result', async () => {
    const { source, inputs } = recordedSource([runWrap(toolCall('t1', 'flaky', {})), runWrap([])])
    const agent = createAguiAgent({ container: makeContainer(), source })
    agent.registerTool('flaky', noSchema, () => {
      throw new Error('device offline')
    })
    await agent.sendMessage('try it')
    const toolMessage = inputs[1].messages.find((m) => m.role === 'tool')
    expect(toolMessage?.content).toContain('device offline')
  })
})

describe('human in the loop', () => {
  const hitlRun = runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' }))

  function confirmAgent(batches: AguiEvent[][]) {
    const { source, inputs } = recordedSource(batches)
    const container = makeContainer()
    const agent = createAguiAgent({ container, source })
    agent.registerHitlTool('confirm_order', noSchema, (args) => ({
      kind: 'button',
      label: `Confirm ${(args as { item: string }).item}`,
      action: 'confirm',
    }))
    return { agent, container, inputs }
  }

  it('renders the HITL spec, waits for the user, then resumes with a tool result', async () => {
    const { agent, container, inputs } = confirmAgent([hitlRun, runWrap([])])
    await agent.sendMessage('order an SSD')

    expect(inputs).toHaveLength(1) // run ended, waiting on the human
    const button = container.querySelector('button')
    expect(button?.textContent).toBe('Confirm SSD')

    button?.click()
    await vi.waitFor(() => expect(inputs).toHaveLength(2))
    const toolMessage = inputs[1].messages.find((m) => m.role === 'tool')
    expect(toolMessage).toMatchObject({
      toolCallId: 't1',
      content: JSON.stringify({ action: 'confirm' }),
    })
  })

  it('answers first-class interrupts with resume entries instead of tool messages', async () => {
    const { agent, container, inputs } = confirmAgent([
      runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' }), {
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'i1', reason: 'tool-approval', toolCallId: 't1' }],
        },
      }),
      runWrap([]),
    ])
    await agent.sendMessage('order an SSD')
    container.querySelector('button')?.click()
    await vi.waitFor(() => expect(inputs).toHaveLength(2))

    expect(inputs[1].resume).toEqual([
      { interruptId: 'i1', status: 'resolved', payload: { action: 'confirm' } },
    ])
    expect(inputs[1].messages.some((m) => m.role === 'tool')).toBe(false)
  })

  it('abort cancels a pending wait; late clicks do nothing', async () => {
    const { agent, container, inputs } = confirmAgent([hitlRun, runWrap([])])
    await agent.sendMessage('order an SSD')
    agent.abort()
    container.querySelector('button')?.click()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(inputs).toHaveLength(1)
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

  const badRender = runWrap(toolCall('t1', 'render_ui', { spec: { kind: 'boom' } }))
  const goodRender = runWrap(
    toolCall('t2', 'render_ui', { spec: { kind: 'text', content: 'fixed' } }),
  )

  /** The tool results a run input carries, keyed by tool call, content parsed. */
  function toolResults(input: RunAgentInput): Record<string, unknown> {
    const results: Record<string, unknown> = {}
    for (const message of input.messages) {
      if (message.role === 'tool') results[message.toolCallId] = JSON.parse(message.content)
    }
    return results
  }

  it('runs again with the failed result so the agent can retry', async () => {
    const { source, inputs } = recordedSource([badRender, goodRender])
    const container = makeContainer()
    const warn = vi.fn()
    const agent = createAguiAgent({ container, source, warn })
    await agent.sendMessage('chart my week')

    expect(inputs).toHaveLength(2)
    expect(toolResults(inputs[1]).t1).toMatchObject({ ok: false })
    expect(JSON.stringify(toolResults(inputs[1]).t1)).toContain('no data to plot')
    expect(container.textContent).toBe('fixed')
    expect(warn).toHaveBeenCalled()
  })

  it('stops retrying at maxToolRounds', async () => {
    const { source, inputs } = recordedSource([badRender])
    const agent = createAguiAgent({
      container: makeContainer(),
      source,
      maxToolRounds: 2,
      warn: vi.fn(),
    })
    await agent.sendMessage('chart my week')
    expect(inputs).toHaveLength(3) // the first run and two retries
    expect(agent.isRunning).toBe(false)
  })

  it('tells the app through onRenderFailure', async () => {
    const { source } = recordedSource([badRender, goodRender])
    const onRenderFailure = vi.fn()
    const agent = createAguiAgent({
      container: makeContainer(),
      source,
      onRenderFailure,
      warn: vi.fn(),
    })
    await agent.sendMessage('chart my week')
    expect(onRenderFailure).toHaveBeenCalledTimes(1)
    expect(onRenderFailure).toHaveBeenCalledWith(
      'render_ui',
      't1',
      expect.stringContaining('no data to plot'),
    )
  })

  it('reports a human-in-the-loop spec it could not draw', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' })),
      runWrap([]),
    ])
    const onRenderFailure = vi.fn()
    const agent = createAguiAgent({
      container: makeContainer(),
      source,
      onRenderFailure,
      warn: vi.fn(),
    })
    agent.registerHitlTool('confirm_order', noSchema, () => ({ kind: 'boom' }))
    await agent.sendMessage('order an SSD')

    expect(inputs).toHaveLength(2)
    expect(toolResults(inputs[1]).t1).toMatchObject({ ok: false })
    expect(JSON.stringify(toolResults(inputs[1]).t1)).toContain('no data to plot')
    expect(onRenderFailure).toHaveBeenCalledWith(
      'confirm_order',
      't1',
      expect.stringContaining('no data to plot'),
    )
  })

  it('runs again when a render names a kind that does not exist', async () => {
    const unknownKind = runWrap(toolCall('t1', 'render_ui', { spec: { kind: 'gauge', value: 3 } }))
    const { source, inputs } = recordedSource([unknownKind, goodRender])
    const container = makeContainer()
    const agent = createAguiAgent({ container, source, warn: vi.fn() })
    await agent.sendMessage('show my week')

    expect(inputs).toHaveLength(2)
    expect(toolResults(inputs[1]).t1).toMatchObject({ ok: false })
    expect(JSON.stringify(toolResults(inputs[1]).t1)).toContain('gauge')
    expect(container.textContent).toBe('fixed')
  })

  it('reports a human-in-the-loop spec that names a kind that does not exist', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' })),
      runWrap([]),
    ])
    const container = makeContainer()
    const onRenderFailure = vi.fn()
    const agent = createAguiAgent({ container, source, onRenderFailure, warn: vi.fn() })
    agent.registerHitlTool('confirm_order', noSchema, () => ({
      kind: 'row',
      children: [{ kind: 'approve-button', label: 'Yes' }],
    }))
    await agent.sendMessage('order an SSD')

    expect(inputs).toHaveLength(2)
    expect(toolResults(inputs[1]).t1).toMatchObject({ ok: false })
    expect(JSON.stringify(toolResults(inputs[1]).t1)).toContain('approve-button')
    expect(onRenderFailure).toHaveBeenCalledWith(
      'confirm_order',
      't1',
      expect.stringContaining('approve-button'),
    )
    expect(container.children).toHaveLength(0)
  })

  it('reports a human-in-the-loop tool whose argsToSpec throws', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'confirm_order', {})),
      runWrap([]),
    ])
    const agent = createAguiAgent({ container: makeContainer(), source, warn: vi.fn() })
    agent.registerHitlTool('confirm_order', noSchema, () => {
      throw new Error('item is required')
    })
    await agent.sendMessage('order something')

    expect(inputs).toHaveLength(2)
    expect(toolResults(inputs[1]).t1).toMatchObject({ ok: false })
    expect(JSON.stringify(toolResults(inputs[1]).t1)).toContain('item is required')
  })

  it('answers the interrupt, not the tool call, when an interrupt asked for the spec', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' }), {
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'i1', reason: 'tool-approval', toolCallId: 't1' }],
        },
      }),
      runWrap([]),
    ])
    const onInterrupt = vi.fn()
    const agent = createAguiAgent({
      container: makeContainer(),
      source,
      onInterrupt,
      warn: vi.fn(),
    })
    agent.registerHitlTool('confirm_order', noSchema, () => ({ kind: 'boom' }))
    await agent.sendMessage('order an SSD')

    expect(inputs).toHaveLength(2)
    expect(inputs[1].resume).toEqual([
      {
        interruptId: 'i1',
        status: 'cancelled',
        payload: { ok: false, error: expect.stringContaining('no data to plot') },
      },
    ])
    expect(inputs[1].messages.some((m) => m.role === 'tool')).toBe(false)
    expect(onInterrupt).not.toHaveBeenCalled()
  })

  it('holds the retry while the page still waits on the user', async () => {
    const { source, inputs } = recordedSource([
      runWrap([
        ...toolCall('t1', 'render_ui', { spec: { kind: 'boom' } }),
        ...toolCall('t2', 'confirm_order', { item: 'SSD' }),
      ]),
      runWrap([]),
    ])
    const container = makeContainer()
    const agent = createAguiAgent({ container, source, warn: vi.fn() })
    agent.registerHitlTool('confirm_order', noSchema, () => ({
      kind: 'button',
      label: 'Confirm',
      action: 'confirm',
    }))
    await agent.sendMessage('order an SSD')
    expect(inputs).toHaveLength(1) // a run now would leave t2 unanswered

    container.querySelector('button')?.click()
    await vi.waitFor(() => expect(inputs).toHaveLength(2))
    expect(toolResults(inputs[1])).toMatchObject({
      t1: { ok: false },
      t2: { action: 'confirm' },
    })
  })

  it('sends nothing back for a wait the run cancelled', async () => {
    const { source, inputs } = recordedSource([
      runWrap(toolCall('t1', 'confirm_order', { item: 'SSD' })),
      runWrap([]),
    ])
    const onRenderFailure = vi.fn()
    const agent = createAguiAgent({ container: makeContainer(), source, onRenderFailure })
    agent.registerHitlTool('confirm_order', noSchema, () => ({
      kind: 'button',
      label: 'Confirm',
      action: 'confirm',
    }))
    await agent.sendMessage('order an SSD')
    agent.abort()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(inputs).toHaveLength(1)
    expect(agent.messages.some((m) => m.role === 'tool')).toBe(false)
    expect(onRenderFailure).not.toHaveBeenCalled()
  })
})
