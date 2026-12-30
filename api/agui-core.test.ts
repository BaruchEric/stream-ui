import { EventSchemas } from '@ag-ui/core'
import { describe, expect, it } from 'vitest'
import { DEMO_PROMPTS, type MockEvent, runMockAgent } from './agui-core'

type PartialInput = {
  messages?: unknown[]
  tools?: unknown[]
  state?: unknown
  resume?: unknown[]
}

async function collect(input: PartialInput = {}): Promise<MockEvent[]> {
  const events: MockEvent[] = []
  await runMockAgent(
    {
      threadId: 't1',
      runId: 'r1',
      state: {},
      messages: [],
      tools: [],
      context: [],
      forwardedProps: {},
      ...input,
    },
    (event) => {
      events.push(event)
    },
    0, // no streaming delay in tests
  )
  return events
}

const user = (content: string) => ({ id: crypto.randomUUID(), role: 'user', content })

/** Reassemble streamed tool calls: name + parsed args, keyed by order. */
function toolCallsOf(events: MockEvent[]): Array<{ id: string; name: string; args: unknown }> {
  const calls = new Map<string, { id: string; name: string; args: string }>()
  for (const event of events) {
    if (event.type === 'TOOL_CALL_START') {
      calls.set(event.toolCallId as string, {
        id: event.toolCallId as string,
        name: event.toolCallName as string,
        args: '',
      })
    }
    if (event.type === 'TOOL_CALL_ARGS') {
      const call = calls.get(event.toolCallId as string)
      if (call) call.args += event.delta as string
    }
  }
  return [...calls.values()].map(({ id, name, args }) => ({ id, name, args: JSON.parse(args) }))
}

describe('runMockAgent', () => {
  it('emits schema-valid events wrapped in RUN_STARTED/RUN_FINISHED', async () => {
    const events = await collect({ messages: [user('hello there')] })
    expect(events[0]).toMatchObject({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1' })
    expect(events.at(-1)).toMatchObject({ type: 'RUN_FINISHED', threadId: 't1', runId: 'r1' })
    for (const event of events) {
      const parsed = EventSchemas.safeParse(event)
      expect(parsed.success, `event ${event.type} must be schema-valid`).toBe(true)
    }
  })

  it('streams a text reply for plain prompts', async () => {
    const events = await collect({ messages: [user('hello there')] })
    const types = events.map((e) => e.type)
    expect(types).toContain('TEXT_MESSAGE_START')
    expect(types).toContain('TEXT_MESSAGE_CONTENT')
    expect(types).toContain('TEXT_MESSAGE_END')
  })

  it('renders a form for form prompts', async () => {
    const events = await collect({ messages: [user('build a signup form')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    expect(JSON.stringify(call.args)).toContain('"kind":"form"')
  })

  it('draws charts for chart prompts', async () => {
    const events = await collect({ messages: [user('chart my week')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    const spec = JSON.stringify(call.args)
    for (const kind of ['line-chart', 'bar-chart', 'pie-chart']) {
      expect(spec, kind).toContain(`"kind":"${kind}"`)
    }
  })

  it('draws a month of daily points for month prompts', async () => {
    const events = await collect({ messages: [user('chart my month')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    const charts = (
      call.args as { spec: { children: Array<{ kind: string; data?: unknown[] }> } }
    ).spec.children.filter((child) => child.kind === 'line-chart')
    expect(charts).toHaveLength(1)
    expect(charts[0].data).toHaveLength(30)
    expect(DEMO_PROMPTS).toContain('chart my month')
  })

  it('draws a dashboard with a markdown note for dashboard prompts', async () => {
    const events = await collect({ messages: [user('show a dashboard')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    const spec = (
      call.args as {
        spec: { kind: string; rows: Array<{ items: Array<{ kind: string }> }> }
      }
    ).spec
    expect(spec.kind).toBe('dashboard')
    const kinds = spec.rows.flatMap((row) => row.items.map((item) => item.kind))
    for (const kind of ['kpi', 'metric', 'stat-grid', 'markdown']) {
      expect(kinds, kind).toContain(kind)
    }
    expect(DEMO_PROMPTS).toContain('show a dashboard')
  })

  it('offers a chart prompt among the demo prompts', () => {
    expect(DEMO_PROMPTS.some((prompt) => prompt.includes('chart'))).toBe(true)
  })

  it('calls the confirm_action HITL tool for destructive prompts', async () => {
    const events = await collect({ messages: [user('delete my reports')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('confirm_action')
    expect((call.args as { question: string }).question).toBeTruthy()
  })

  it('uses a first-class interrupt when asked to', async () => {
    const events = await collect({ messages: [user('interrupt delete my reports')] })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('confirm_action')
    const finished = events.at(-1) as {
      outcome?: { type: string; interrupts: Array<{ toolCallId?: string }> }
    }
    expect(finished.outcome?.type).toBe('interrupt')
    expect(finished.outcome?.interrupts[0]?.toolCallId).toBe(call.id)
  })

  it('snapshots shared state and renders the counter from it', async () => {
    const events = await collect({ messages: [user('show the counter')], state: { count: 7 } })
    const snapshot = events.find((e) => e.type === 'STATE_SNAPSHOT')
    expect(snapshot).toMatchObject({ snapshot: { count: 7 } })
    const [call] = toolCallsOf(events)
    expect(JSON.stringify(call.args)).toContain('"7"') // badge shows the count
  })

  it('calls a frontend tool the client registered', async () => {
    const events = await collect({
      messages: [user('what time is it?')],
      tools: [{ name: 'get_local_time', description: '', parameters: {} }],
    })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('get_local_time')
  })

  it('renders the result after a confirm_action tool result arrives', async () => {
    const events = await collect({
      messages: [
        user('delete my reports'),
        {
          id: 'a1',
          role: 'assistant',
          toolCalls: [
            {
              id: 'tc1',
              type: 'function',
              function: { name: 'confirm_action', arguments: '{"question":"Delete?"}' },
            },
          ],
        },
        { id: 'tr1', role: 'tool', toolCallId: 'tc1', content: '{"action":"confirm"}' },
      ],
    })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    const spec = (call.args as { spec: { kind: string; variant?: string } }).spec
    expect(spec).toMatchObject({ kind: 'alert', variant: 'success' })
  })

  it('renders a cancellation notice when the user rejects', async () => {
    const events = await collect({
      messages: [
        user('delete my reports'),
        {
          id: 'a1',
          role: 'assistant',
          toolCalls: [
            {
              id: 'tc1',
              type: 'function',
              function: { name: 'confirm_action', arguments: '{"question":"Delete?"}' },
            },
          ],
        },
        { id: 'tr1', role: 'tool', toolCallId: 'tc1', content: '{"action":"cancel"}' },
      ],
    })
    const spec = (toolCallsOf(events)[0].args as { spec: { variant?: string } }).spec
    expect(spec).toMatchObject({ variant: 'warning' })
  })

  it('shows frontend tool results (e.g. local time) in a card', async () => {
    const events = await collect({
      messages: [
        user('what time is it?'),
        {
          id: 'a1',
          role: 'assistant',
          toolCalls: [
            {
              id: 'tc2',
              type: 'function',
              function: { name: 'get_local_time', arguments: '{}' },
            },
          ],
        },
        { id: 'tr2', role: 'tool', toolCallId: 'tc2', content: '3:04:05 PM' },
      ],
    })
    const [call] = toolCallsOf(events)
    expect(call.name).toBe('render_ui')
    expect(JSON.stringify(call.args)).toContain('3:04:05 PM')
  })

  it('says the page could not draw a spec, and does not send the same reply again', async () => {
    const events = await collect({
      messages: [
        user('show me a chart'),
        {
          id: 'a1',
          role: 'assistant',
          toolCalls: [
            { id: 'tc3', type: 'function', function: { name: 'render_ui', arguments: '{}' } },
          ],
        },
        {
          id: 'tr3',
          role: 'tool',
          toolCallId: 'tc3',
          content: JSON.stringify({
            ok: false,
            error: 'the "bar-chart" spec could not be drawn: no data to plot',
          }),
        },
      ],
    })
    expect(toolCallsOf(events)).toHaveLength(0)
    const text = events
      .filter((event) => event.type === 'TEXT_MESSAGE_CONTENT')
      .map((event) => event.delta)
      .join('')
    expect(text).toContain('no data to plot')
  })

  it('acknowledges resolved interrupts arriving via resume', async () => {
    const events = await collect({
      messages: [user('interrupt delete my reports')],
      resume: [{ interruptId: 'i1', status: 'resolved', payload: { action: 'confirm' } }],
    })
    const [call] = toolCallsOf(events)
    const spec = (call.args as { spec: { kind: string; variant?: string } }).spec
    expect(spec).toMatchObject({ kind: 'alert', variant: 'success' })
  })
})
