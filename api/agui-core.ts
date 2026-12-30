// Mock AG-UI agent for the playground. Keyword-routed, dependency-free,
// speaks valid AG-UI events (validated against @ag-ui/core in tests) so the
// adapter can be exercised end-to-end without an LLM or an API key.
//
// Flows it demonstrates:
//   "form …"          → generative UI (render_ui tool call, streamed args)
//   "delete …"        → human-in-the-loop confirm (client's confirm_action tool)
//   "interrupt …"     → same, but via a first-class interrupt + resume
//   "counter / state" → shared state (STATE_SNAPSHOT + state round-trip)
//   "time …"          → frontend tool call (client's get_local_time tool)
//   anything else     → streamed text reply

export type MockEvent = { type: string; [key: string]: unknown }

// One prompt per demo flow, in routeKeywords order. The playground's
// suggestion chips and the fallback help text both derive from this list.
export const DEMO_PROMPTS: readonly string[] = [
  'build a signup form',
  'delete my reports',
  'interrupt delete my reports',
  'show the counter',
  'chart my week',
  'chart my month',
  'show a dashboard',
  'what time is it?',
]

type MockToolCall = { id: string; function: { name: string; arguments: string } }
type MockMessage = {
  id: string
  role: string
  content?: unknown
  toolCallId?: string
  toolCalls?: MockToolCall[]
}
type MockInput = {
  threadId: string
  runId: string
  state?: unknown
  messages?: MockMessage[]
  tools?: Array<{ name: string }>
  resume?: Array<{ interruptId: string; status: string; payload?: unknown }>
}

let counter = 0
const nextId = (prefix: string) => `${prefix}-${++counter}-${Date.now().toString(36)}`

function toolNameFor(messages: MockMessage[], toolCallId: string): string | null {
  for (const message of messages) {
    for (const toolCall of message.toolCalls ?? []) {
      if (toolCall.id === toolCallId) return toolCall.function.name
    }
  }
  return null
}

/** The error in a tool result that says the page could not draw a spec. */
function renderFailureOf(content: string): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  if (!('ok' in parsed) || parsed.ok !== false) return null
  return 'error' in parsed && typeof parsed.error === 'string' ? parsed.error : 'no reason given'
}

function lastUserText(messages: MockMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.role === 'user' && typeof message.content === 'string') return message.content
  }
  return ''
}

// ─── event builders ──────────────────────────────────────────────────────

type Send = (event: MockEvent) => void | Promise<void>

async function streamText(send: Send, sleep: () => Promise<void>, text: string): Promise<void> {
  const messageId = nextId('msg')
  await send({ type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' })
  for (const word of text.split(/(?<= )/)) {
    await sleep()
    await send({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta: word })
  }
  await send({ type: 'TEXT_MESSAGE_END', messageId })
}

async function streamToolCall(
  send: Send,
  sleep: () => Promise<void>,
  name: string,
  args: unknown,
): Promise<string> {
  const toolCallId = nextId('tool')
  await send({ type: 'TOOL_CALL_START', toolCallId, toolCallName: name })
  const json = JSON.stringify(args)
  // Stream args in slices so progressive clients have something to chew on.
  for (let i = 0; i < json.length; i += 40) {
    await sleep()
    await send({ type: 'TOOL_CALL_ARGS', toolCallId, delta: json.slice(i, i + 40) })
  }
  await send({ type: 'TOOL_CALL_END', toolCallId })
  return toolCallId
}

const renderUi = (send: Send, sleep: () => Promise<void>, spec: unknown) =>
  streamToolCall(send, sleep, 'render_ui', { spec })

const outcomeAlert = (
  send: Send,
  sleep: () => Promise<void>,
  approved: boolean,
  confirmed: string,
  cancelled: string,
) =>
  renderUi(send, sleep, {
    kind: 'alert',
    variant: approved ? 'success' : 'warning',
    content: approved ? confirmed : cancelled,
  })

// ─── specs ───────────────────────────────────────────────────────────────

const signupFormSpec = {
  kind: 'stack',
  children: [
    { kind: 'heading', level: 3, content: 'Create your account' },
    {
      kind: 'form',
      submitLabel: 'Sign up',
      fields: [
        {
          name: 'name',
          label: 'Full name',
          type: 'text',
          validation: { required: true },
        },
        { name: 'email', label: 'Email', type: 'email', format: 'email' },
        { name: 'phone', label: 'Phone', type: 'tel', format: 'phone' },
      ],
    },
  ],
}

// The dashboard kinds (kpi, metric, stat-grid, dashboard) and a markdown
// block, with invented figures. A page has to import '../src/dashboard' to
// register the kinds before this spec can render.
const dashboardSpec = {
  kind: 'dashboard',
  title: 'Shop, last 7 days',
  rows: [
    {
      columns: 3,
      items: [
        { kind: 'kpi', label: 'Orders', value: 182, delta: 12, deltaLabel: 'vs last week' },
        // Fewer refunds is good news, so this one says which way is up.
        {
          kind: 'kpi',
          label: 'Refunds',
          value: 4,
          delta: -2,
          deltaLabel: 'vs last week',
          trend: 'up',
        },
        { kind: 'kpi', label: 'Open tickets', value: 9, delta: 0, deltaLabel: 'no change' },
      ],
    },
    {
      title: 'Fulfilment',
      columns: 2,
      items: [
        {
          kind: 'metric',
          label: 'Median ship time',
          value: 1.4,
          unit: 'days',
          hint: 'Target is 2',
        },
        {
          kind: 'stat-grid',
          columns: 2,
          items: [
            { label: 'Packed', value: 176 },
            { label: 'Shipped', value: 171 },
            { label: 'Delivered', value: 158 },
            { label: 'Returned', value: 3 },
          ],
        },
      ],
    },
    {
      title: 'Notes',
      items: [
        {
          kind: 'markdown',
          content:
            '**Refunds fell by a third.** Two of the four were for the same late parcel.\n\n- Ship time is under target\n- Nine tickets are open, none older than a day',
        },
      ],
    },
  ],
} as const

// Thirty invented daily readings. That is more labels than a narrow plot can
// print, so this chart shows the label axis thinning them and printing more
// as the plot widens.
const monthChartSpec = {
  kind: 'stack',
  gap: 'md',
  children: [
    { kind: 'heading', level: 3, content: 'Your month' },
    {
      kind: 'line-chart',
      title: 'Resting heart rate, last 30 days (bpm)',
      data: Array.from({ length: 30 }, (_, i) => {
        const day = new Date(2026, 10, 28 + i)
        return {
          label: `${day.getMonth() + 1}/${day.getDate()}`,
          value: 58 + ((i * 7) % 5) + (i % 6 === 0 ? 1 : 0),
        }
      }),
    },
  ],
}

// Charts need `import '@baruch-eric/stream-ui/charts'` on the page that
// renders them. The line fits its scale to the data, the bars start at zero.
const weekChartsSpec = {
  kind: 'stack',
  gap: 'md',
  children: [
    { kind: 'heading', level: 3, content: 'Your week' },
    {
      kind: 'line-chart',
      title: 'Resting heart rate (bpm)',
      data: [
        { label: 'Mon', value: 61 },
        { label: 'Tue', value: 59 },
        { label: 'Wed', value: 62 },
        { label: 'Thu', value: 60 },
        { label: 'Fri', value: 58 },
        { label: 'Sat', value: 60 },
        { label: 'Sun', value: 59 },
      ],
    },
    {
      kind: 'row',
      gap: 'md',
      children: [
        {
          kind: 'bar-chart',
          title: 'Steps',
          data: [
            { label: 'Mon', value: 8200 },
            { label: 'Tue', value: 6400 },
            { label: 'Wed', value: 9100 },
            { label: 'Thu', value: 7300 },
            { label: 'Fri', value: 5200 },
            { label: 'Sat', value: 11800 },
            { label: 'Sun', value: 9600 },
          ],
        },
        {
          kind: 'pie-chart',
          title: 'Active time (hours)',
          data: [
            { label: 'Walking', value: 5.5 },
            { label: 'Cycling', value: 3 },
            { label: 'Strength', value: 2 },
          ],
        },
      ],
    },
  ],
}

const counterSpec = (count: number) => ({
  kind: 'card',
  title: 'Shared counter',
  body: 'This value lives in AG-UI shared state — both sides can change it.',
  children: [
    {
      kind: 'row',
      align: 'center',
      children: [
        { kind: 'button', label: '−', action: 'decrement' },
        { kind: 'badge', content: String(count), variant: 'default' },
        { kind: 'button', label: '+', action: 'increment', variant: 'primary' },
      ],
    },
  ],
})

// ─── the agent ───────────────────────────────────────────────────────────

export async function runMockAgent(input: MockInput, send: Send, delayMs = 30): Promise<void> {
  const sleep = () =>
    delayMs > 0 ? new Promise<void>((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve()
  const messages = input.messages ?? []
  const state = (input.state ?? {}) as { count?: number }

  await send({ type: 'RUN_STARTED', threadId: input.threadId, runId: input.runId })

  let interruptToolCallId: string | null = null
  const last = messages[messages.length - 1]
  const resume = input.resume ?? []

  if (resume.length > 0) {
    // A previously-interrupted run is being resumed with the user's answer.
    const approved = resume.every(
      (entry) =>
        entry.status === 'resolved' &&
        (entry.payload as { action?: string } | undefined)?.action !== 'cancel',
    )
    await streamText(send, sleep, approved ? 'Resuming — confirmed.' : 'Okay, leaving it alone.')
    await outcomeAlert(
      send,
      sleep,
      approved,
      'Interrupt resolved: action completed.',
      'Interrupt resolved: cancelled.',
    )
  } else if (last?.role === 'tool' && last.toolCallId) {
    const toolName = toolNameFor(messages, last.toolCallId)
    const content = typeof last.content === 'string' ? last.content : ''
    if (toolName === 'confirm_action') {
      let action = ''
      try {
        action = (JSON.parse(content) as { action?: string }).action ?? ''
      } catch {
        // fall through to cancelled
      }
      const approved = action === 'confirm'
      await outcomeAlert(
        send,
        sleep,
        approved,
        'Confirmed — 3 reports deleted.',
        'Cancelled — nothing was touched.',
      )
    } else if (toolName === 'get_local_time') {
      await streamText(send, sleep, 'Fresh from your browser:')
      await renderUi(send, sleep, {
        kind: 'card',
        title: 'Your local time',
        body: content,
      })
    } else {
      const failure = renderFailureOf(content)
      if (failure !== null) {
        // The page could not draw the last spec. An LLM agent would read the
        // error and send a corrected spec. The mock has one reply per prompt,
        // and sending it again would fail the same way, so it says so.
        await streamText(send, sleep, `The page could not draw that reply: ${failure}`)
      } else {
        // Render-tool acks ({ok:true}) and anything else: continue the
        // conversation from the last user prompt instead.
        await routeKeywords(send, sleep, lastUserText(messages), state, input)
      }
    }
  } else {
    interruptToolCallId = await routeKeywords(send, sleep, lastUserText(messages), state, input)
  }

  if (interruptToolCallId) {
    const interruptId = nextId('int')
    await send({
      type: 'RUN_FINISHED',
      threadId: input.threadId,
      runId: input.runId,
      outcome: {
        type: 'interrupt',
        interrupts: [{ id: interruptId, reason: 'tool-approval', toolCallId: interruptToolCallId }],
      },
    })
    return
  }
  await send({ type: 'RUN_FINISHED', threadId: input.threadId, runId: input.runId })
}

/** Returns a toolCallId when the run should end in a first-class interrupt. */
async function routeKeywords(
  send: Send,
  sleep: () => Promise<void>,
  text: string,
  state: { count?: number },
  input: MockInput,
): Promise<string | null> {
  const prompt = text.toLowerCase()

  if (prompt.includes('form') || prompt.includes('signup')) {
    await streamText(send, sleep, 'Here is a signup form with live validation:')
    await renderUi(send, sleep, signupFormSpec)
    return null
  }

  if (prompt.includes('dashboard')) {
    await streamText(send, sleep, 'Here is a dashboard for the shop:')
    await renderUi(send, sleep, dashboardSpec)
    return null
  }

  if (prompt.includes('month')) {
    await streamText(send, sleep, 'Here is your month, one reading a day:')
    await renderUi(send, sleep, monthChartSpec)
    return null
  }

  if (prompt.includes('chart') || prompt.includes('trend')) {
    await streamText(send, sleep, 'Here is your week in three charts:')
    await renderUi(send, sleep, weekChartsSpec)
    return null
  }

  if (prompt.includes('delete') || prompt.includes('confirm')) {
    const wantsInterrupt = prompt.includes('interrupt')
    await streamText(send, sleep, 'That is destructive — I need your confirmation first.')
    const toolCallId = await streamToolCall(send, sleep, 'confirm_action', {
      question: 'Delete 3 reports permanently?',
    })
    return wantsInterrupt ? toolCallId : null
  }

  if (prompt.includes('counter') || prompt.includes('state')) {
    const count = state.count ?? 0
    await send({ type: 'STATE_SNAPSHOT', snapshot: { count } })
    await streamText(send, sleep, 'Here is the shared counter — try the buttons:')
    await renderUi(send, sleep, counterSpec(count))
    return null
  }

  if (prompt.includes('time') || prompt.includes('clock')) {
    const hasTool = (input.tools ?? []).some((tool) => tool.name === 'get_local_time')
    if (hasTool) {
      await streamText(send, sleep, 'Let me check your clock…')
      await streamToolCall(send, sleep, 'get_local_time', {})
    } else {
      await streamText(send, sleep, 'No get_local_time tool was offered on this run.')
    }
    return null
  }

  const suggestions = DEMO_PROMPTS.map((p) => `"${p}"`)
  await streamText(
    send,
    sleep,
    `You said: "${text}". Try ${suggestions.slice(0, -1).join(', ')}, or ${suggestions.at(-1)}.`,
  )
  await renderUi(send, sleep, {
    kind: 'card',
    title: 'Mock AG-UI agent',
    body: 'Keyword-routed demo agent speaking the AG-UI protocol over SSE.',
  })
  return null
}
