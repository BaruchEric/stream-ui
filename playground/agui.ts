// AG-UI demo page: connects the stream-ui-agui adapter to the mock AG-UI
// agent served at /agui/run (bun playground server locally, api/agui.ts on
// Vercel). Demonstrates all four adapter primitives — generative UI,
// human-in-the-loop, shared state, and frontend tools — with zero custom
// backend code beyond the AG-UI endpoint itself.

import '../src/design-tokens.css'
import '../src/styles.css'
import '../src/charts'
import '../src/dashboard'
import { DEMO_PROMPTS } from '../api/agui-core'
import { createAguiAgent, EventType } from '../packages/agui/src/index'
import { mountSuggestionChips } from './suggestions'

const stage = document.getElementById('agui-stage') as HTMLElement
const thinking = document.getElementById('agui-thinking') as HTMLElement
const status = document.getElementById('agui-status') as HTMLElement
const stateView = document.getElementById('agui-state') as HTMLElement
const form = document.getElementById('agui-form') as HTMLFormElement
const input = document.getElementById('agui-input') as HTMLInputElement
const suggestions = document.getElementById('agui-suggestions') as HTMLElement

function setStatus(text: string, isError = false): void {
  status.textContent = text
  status.dataset.error = String(isError)
}

const agent = createAguiAgent({
  url: '/agui/run',
  container: stage,
  // ActionEvents from agent-rendered UI (buttons, forms) land here.
  onAction: (event) => {
    if (event.action === 'increment' || event.action === 'decrement') {
      const { count = 0 } = (agent.state.get() ?? {}) as { count?: number }
      agent.state.set({ count: count + (event.action === 'increment' ? 1 : -1) })
      if (!agent.isRunning) void agent.run().catch((error) => setStatus(String(error), true))
      return
    }
    if (!agent.isRunning) {
      void agent
        .sendMessage(`[ui action] ${JSON.stringify(event)}`)
        .catch((error) => setStatus(String(error), true))
    }
  },
  onThinking: (delta) => {
    thinking.append(delta)
  },
  onLifecycle: (event) => {
    if (event.type === EventType.RUN_STARTED) setStatus('agent running…')
    if (event.type === EventType.RUN_FINISHED) setStatus('idle')
  },
  onError: (message) => setStatus(message, true),
  // The agent hears of the failure and gets another run. This line is for
  // the person watching the page.
  onRenderFailure: (_name, _toolCallId, error) => setStatus(`asking the agent again: ${error}`),
})

// Shared state → live inspector panel.
agent.state.subscribe((state) => {
  stateView.textContent = JSON.stringify(state, null, 2)
})

// Human-in-the-loop: the agent calls confirm_action; we render a confirm
// card and the run pauses until the user clicks. Works for both the classic
// tool-result flow and first-class interrupts.
agent.registerHitlTool(
  'confirm_action',
  {
    type: 'object',
    properties: { question: { type: 'string' } },
    required: ['question'],
  },
  (args) => ({
    kind: 'card',
    title: 'Confirmation needed',
    body: (args as { question?: string }).question ?? 'Proceed?',
    children: [
      {
        kind: 'row',
        children: [
          { kind: 'button', label: 'Confirm', action: 'confirm', variant: 'primary' },
          { kind: 'button', label: 'Cancel', action: 'cancel', variant: 'danger' },
        ],
      },
    ],
  }),
  { description: 'Ask the human to confirm before a destructive action' },
)

// Frontend tool: executes in the browser, result returns to the agent.
agent.registerTool(
  'get_local_time',
  { type: 'object', properties: {} },
  () => new Date().toLocaleTimeString(),
  { description: "Read the user's local clock" },
)

// Context readable: live app state attached to every run.
agent.addReadable('page', () => ({ title: document.title, url: location.pathname }), 'Page info')

async function send(text: string): Promise<void> {
  if (!text.trim() || agent.isRunning) return
  thinking.textContent = ''
  input.value = ''
  try {
    await agent.sendMessage(text)
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true)
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  void send(input.value)
})

mountSuggestionChips(suggestions, DEMO_PROMPTS, (prompt) => void send(prompt), 'chat-suggestion')

setStatus('idle')
