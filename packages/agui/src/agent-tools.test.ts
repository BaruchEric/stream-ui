import { EventType, type RunAgentInput } from '@ag-ui/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
