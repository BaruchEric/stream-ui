import { EventType, type Message, type RunAgentInput } from '@ag-ui/core'
import type { ActionHandler } from '@baruch-eric/stream-ui'
import { type AguiEvent, createDispatcher } from './events'
import { httpSource, type RunSource } from './http'
import { renderTools } from './schema'

// ─── agent run loop ──────────────────────────────────────────────────────
// Owns the conversation: message history, threadId continuity, and the
// run lifecycle. Everything client-initiated (user messages, tool results)
// rides on the next run's RunAgentInput — AG-UI has no client→server event
// channel. The dispatcher owns the DOM; this module owns the transcript.

export type RunResult = { result?: unknown }

export class AguiRunError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'AguiRunError'
    this.code = code
  }
}

export type AguiAgentOptions = {
  container: HTMLElement
  /** Any AG-UI event source. Defaults to the HTTP/SSE connector for `url`. */
  source?: RunSource
  url?: string
  headers?: Record<string, string>
  threadId?: string
  initialState?: unknown
  onAction?: ActionHandler
  onThinking?: (delta: string) => void
  onLifecycle?: (event: AguiEvent) => void
  onError?: (message: string, code?: string) => void
  onStateSnapshot?: (snapshot: unknown) => void
  onStateDelta?: (delta: unknown[]) => void
  onUnhandledToolCall?: (name: string, args: unknown, toolCallId: string) => void
  onCustom?: (name: string, value: unknown) => void
  onRaw?: (event: unknown) => void
  warn?: (message: string) => void
}

export function createAguiAgent(options: AguiAgentOptions) {
  const configuredSource =
    options.source ??
    (options.url
      ? httpSource({ url: options.url, headers: options.headers, warn: options.warn })
      : null)
  if (!configuredSource) {
    throw new Error('[stream-ui-agui] createAguiAgent needs a `url` or a `source`')
  }
  const source: RunSource = configuredSource

  const threadId = options.threadId ?? crypto.randomUUID()
  let messages: Message[] = []
  const state: unknown = options.initialState ?? {}
  let running = false
  let abortController: AbortController | null = null
  let currentResult: unknown
  let currentError: AguiRunError | null = null

  const dispatcher = createDispatcher({
    container: options.container,
    onAction: options.onAction,
    onThinking: options.onThinking,
    onStateSnapshot: options.onStateSnapshot,
    onStateDelta: options.onStateDelta,
    onUnhandledToolCall: options.onUnhandledToolCall,
    onCustom: options.onCustom,
    onRaw: options.onRaw,
    warn: options.warn,
    onTextMessage: (message) => {
      messages.push({ id: message.id, role: 'assistant', content: message.content })
    },
    onAssistantToolCallMessage: (message) => {
      messages.push(message as Message)
    },
    onToolResultMessage: (message) => {
      messages.push(message as Message)
    },
    onMessagesSnapshot: (snapshot) => {
      messages = [...(snapshot as Message[])]
    },
    onLifecycle: (event) => {
      if (event.type === EventType.RUN_FINISHED) currentResult = event.result
      options.onLifecycle?.(event)
    },
    onError: (message, code) => {
      currentError = new AguiRunError(message, code)
      options.onError?.(message, code)
    },
  })

  async function run(): Promise<RunResult> {
    running = true
    const controller = new AbortController()
    abortController = controller
    currentResult = undefined
    currentError = null
    const input: RunAgentInput = {
      threadId,
      runId: crypto.randomUUID(),
      state: structuredClone(state),
      messages: [...messages],
      tools: renderTools(),
      context: [],
      forwardedProps: {},
    }
    try {
      for await (const event of source(input, controller.signal)) {
        dispatcher.handle(event)
        if (currentError) break // RUN_ERROR is terminal
      }
      if (currentError) throw currentError
      return { result: currentResult }
    } finally {
      running = false
      abortController = null
    }
  }

  function guardIdle(): void {
    if (running) throw new Error('[stream-ui-agui] a run is already in progress')
  }

  return {
    threadId,
    /** Append a user message and run the agent. */
    sendMessage(text: string): Promise<RunResult> {
      guardIdle()
      messages.push({ id: crypto.randomUUID(), role: 'user', content: text })
      return run()
    },
    /** Run with the current history (e.g. after queueing tool results). */
    run(): Promise<RunResult> {
      guardIdle()
      return run()
    },
    abort(): void {
      abortController?.abort()
    },
    get messages(): readonly Message[] {
      return messages
    },
    get isRunning(): boolean {
      return running
    },
  }
}
