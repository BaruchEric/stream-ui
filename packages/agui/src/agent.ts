import {
  EventType,
  type Interrupt,
  type Message,
  type ResumeEntry,
  type RunAgentInput,
  type Tool,
} from '@ag-ui/core'
import type { ActionHandler, AnySpec, SpecSchema } from '@baruch-eric/stream-ui'
import type { Operation } from 'fast-json-patch'
import { type AguiEvent, createDispatcher } from './events'
import { renderAndWait } from './hitl'
import { httpSource, type RunSource } from './http'
import { createReadables } from './readables'
import { renderTools } from './schema'
import { createStateStore } from './state'

// ─── agent run loop ──────────────────────────────────────────────────────
// Owns the conversation: message history, threadId continuity, and the
// run lifecycle. Everything client-initiated (user messages, tool results,
// readables, state, resume entries) rides on the next run's RunAgentInput —
// AG-UI has no client→server event channel. The dispatcher owns the DOM;
// this module owns the transcript.

export type RunResult = { result?: unknown }

export class AguiRunError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'AguiRunError'
    this.code = code
  }
}

export type ToolHandler = (args: unknown) => unknown | Promise<unknown>

export type AguiAgentOptions = {
  container: HTMLElement
  /** Any AG-UI event source. Defaults to the HTTP/SSE connector for `url`. */
  source?: RunSource
  url?: string
  headers?: Record<string, string>
  threadId?: string
  initialState?: unknown
  /** Cap on automatic follow-up runs after frontend tool results. */
  maxToolRounds?: number
  onAction?: ActionHandler
  onThinking?: (delta: string) => void
  onLifecycle?: (event: AguiEvent) => void
  onError?: (message: string, code?: string) => void
  onStateSnapshot?: (snapshot: unknown) => void
  onStateDelta?: (delta: unknown[]) => void
  /** An interrupt with no registered HITL wait — resolve via resolveInterrupt(). */
  onInterrupt?: (interrupt: Interrupt) => void
  onUnhandledToolCall?: (name: string, args: unknown, toolCallId: string) => void
  onCustom?: (name: string, value: unknown) => void
  onRaw?: (event: unknown) => void
  warn?: (message: string) => void
}

type FrontendTool = {
  parameters: SpecSchema
  handler: ToolHandler
  description?: string
  followUp: boolean
}

type HitlTool = {
  parameters: SpecSchema
  argsToSpec: (args: unknown) => AnySpec
  description?: string
  mode: 'append' | 'replace'
}

function serializeToolResult(result: unknown): string {
  if (typeof result === 'string') return result
  return JSON.stringify(result) ?? 'null'
}

export function createAguiAgent(options: AguiAgentOptions) {
  const warn = options.warn ?? ((message: string) => console.warn(message))
  const configuredSource =
    options.source ??
    (options.url ? httpSource({ url: options.url, headers: options.headers, warn }) : null)
  if (!configuredSource) {
    throw new Error('[stream-ui-agui] createAguiAgent needs a `url` or a `source`')
  }
  const source: RunSource = configuredSource
  const maxToolRounds = options.maxToolRounds ?? 8

  const threadId = options.threadId ?? crypto.randomUUID()
  const readables = createReadables(warn)
  const store = createStateStore<unknown>(options.initialState ?? {}, warn)
  const frontendTools = new Map<string, FrontendTool>()
  const hitlTools = new Map<string, HitlTool>()

  let messages: Message[] = []
  let running = false
  let abortController: AbortController | null = null
  let currentResult: unknown
  let currentError: AguiRunError | null = null
  let followUpQueued = false
  let pendingToolWork: Promise<void>[] = []

  // HITL bookkeeping: waits keyed by toolCallId; interrupts (newer protocol
  // servers) keyed by interrupt id. All open interrupts must be answered
  // before the next run — partial resume is a protocol violation.
  const hitlWaits = new Map<string, AbortController>()
  const pendingInterrupts = new Map<string, Interrupt>()
  const interruptByToolCall = new Map<string, string>()
  let resumeQueue: ResumeEntry[] = []

  function cancelPendingWaits(): void {
    for (const controller of hitlWaits.values()) controller.abort()
    hitlWaits.clear()
    interruptByToolCall.clear()
  }

  function maybeAutoRun(): void {
    if (running) {
      followUpQueued = true
      return
    }
    if (pendingInterrupts.size > 0) return // wait until every interrupt is answered
    void runChain().catch((error: unknown) => {
      if (error instanceof AguiRunError) return // already surfaced via onError
      options.onError?.(error instanceof Error ? error.message : String(error))
    })
  }

  function startHitlWait(tool: HitlTool, args: unknown, toolCallId: string): void {
    let spec: AnySpec
    try {
      spec = tool.argsToSpec(args)
    } catch (error) {
      warn(`[stream-ui-agui] HITL argsToSpec threw for ${toolCallId} — ${String(error)}`)
      return
    }
    const controller = new AbortController()
    hitlWaits.set(toolCallId, controller)
    renderAndWait(spec, options.container, { signal: controller.signal, mode: tool.mode })
      .then((action) => {
        hitlWaits.delete(toolCallId)
        const interruptId = interruptByToolCall.get(toolCallId)
        if (interruptId !== undefined) {
          interruptByToolCall.delete(toolCallId)
          pendingInterrupts.delete(interruptId)
          resumeQueue.push({ interruptId, status: 'resolved', payload: action })
        } else {
          messages.push({
            id: `result-${toolCallId}`,
            role: 'tool',
            toolCallId,
            content: JSON.stringify(action),
          })
        }
        maybeAutoRun()
      })
      .catch(() => {
        hitlWaits.delete(toolCallId) // cancelled — nothing to send back
      })
  }

  function queueToolWork(tool: FrontendTool, args: unknown, toolCallId: string): void {
    const work = (async () => {
      let content: string
      try {
        content = serializeToolResult(await tool.handler(args))
      } catch (error) {
        content = `Error: ${error instanceof Error ? error.message : String(error)}`
      }
      messages.push({ id: `result-${toolCallId}`, role: 'tool', toolCallId, content })
      if (tool.followUp) followUpQueued = true
    })()
    pendingToolWork.push(work)
  }

  function handleInterrupts(interrupts: Interrupt[]): void {
    for (const interrupt of interrupts) {
      pendingInterrupts.set(interrupt.id, interrupt)
      if (interrupt.toolCallId && hitlWaits.has(interrupt.toolCallId)) {
        interruptByToolCall.set(interrupt.toolCallId, interrupt.id)
      } else {
        options.onInterrupt?.(interrupt)
      }
    }
  }

  const dispatcher = createDispatcher({
    container: options.container,
    onAction: options.onAction,
    onThinking: options.onThinking,
    onUnhandledToolCall: options.onUnhandledToolCall,
    onCustom: options.onCustom,
    onRaw: options.onRaw,
    warn,
    routeToolCall: (name, args, toolCallId) => {
      const hitl = hitlTools.get(name)
      if (hitl) {
        startHitlWait(hitl, args, toolCallId)
        return true
      }
      const tool = frontendTools.get(name)
      if (tool) {
        queueToolWork(tool, args, toolCallId)
        return true
      }
      return false
    },
    onStateSnapshot: (snapshot) => {
      store.applySnapshot(snapshot)
      options.onStateSnapshot?.(snapshot)
    },
    onStateDelta: (delta) => {
      store.applyDelta(delta as Operation[])
      options.onStateDelta?.(delta)
    },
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
      if (event.type === EventType.RUN_FINISHED) {
        currentResult = event.result
        const outcome = event.outcome as
          | { type: string; interrupts?: Interrupt[] }
          | null
          | undefined
        if (outcome?.type === 'interrupt' && outcome.interrupts) {
          handleInterrupts(outcome.interrupts)
        }
      }
      options.onLifecycle?.(event)
    },
    onError: (message, code) => {
      currentError = new AguiRunError(message, code)
      cancelPendingWaits()
      options.onError?.(message, code)
    },
  })

  function toolDefs(): Tool[] {
    const defs: Tool[] = renderTools()
    for (const [name, tool] of frontendTools) {
      defs.push({ name, description: tool.description ?? '', parameters: tool.parameters })
    }
    for (const [name, tool] of hitlTools) {
      defs.push({ name, description: tool.description ?? '', parameters: tool.parameters })
    }
    return defs
  }

  async function runOnce(): Promise<RunResult> {
    const controller = new AbortController()
    abortController = controller
    currentResult = undefined
    currentError = null
    pendingToolWork = []
    const input: RunAgentInput = {
      threadId,
      runId: crypto.randomUUID(),
      state: structuredClone(store.get()),
      messages: [...messages],
      tools: toolDefs(),
      context: readables.snapshot(),
      forwardedProps: {},
    }
    if (resumeQueue.length > 0) {
      input.resume = resumeQueue
      resumeQueue = []
    }
    try {
      for await (const event of source(input, controller.signal)) {
        dispatcher.handle(event)
        if (currentError) break // RUN_ERROR is terminal
      }
      if (currentError) throw currentError
      await Promise.all(pendingToolWork)
      return { result: currentResult }
    } finally {
      abortController = null
    }
  }

  async function runChain(): Promise<RunResult> {
    if (running) throw new Error('[stream-ui-agui] a run is already in progress')
    running = true
    try {
      let result = await runOnce()
      for (let round = 0; followUpQueued && round < maxToolRounds; round++) {
        followUpQueued = false
        result = await runOnce()
      }
      followUpQueued = false
      return result
    } finally {
      running = false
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
      return runChain()
    },

    /** Run with the current history (e.g. after mutating state or messages). */
    run(): Promise<RunResult> {
      guardIdle()
      return runChain()
    },

    /** Cancel the in-flight run and reject any pending renderAndWait. */
    abort(): void {
      abortController?.abort()
      cancelPendingWaits()
    },

    /** Expose live app state to the agent; snapshotted per run into context. */
    addReadable(key: string, get: () => unknown, description?: string): () => void {
      return readables.add(key, get, description)
    },

    /** Agent-callable function that executes in the browser. Tools *do*. */
    registerTool(
      name: string,
      parameters: SpecSchema,
      handler: ToolHandler,
      opts: { description?: string; followUp?: boolean } = {},
    ): () => void {
      frontendTools.set(name, {
        parameters,
        handler,
        description: opts.description,
        followUp: opts.followUp !== false,
      })
      return () => {
        frontendTools.delete(name)
      }
    },

    /** Agent-callable tool that renders UI and waits for the user. */
    registerHitlTool(
      name: string,
      parameters: SpecSchema,
      argsToSpec: (args: unknown) => AnySpec,
      opts: { description?: string; mode?: 'append' | 'replace' } = {},
    ): () => void {
      hitlTools.set(name, {
        parameters,
        argsToSpec,
        description: opts.description,
        mode: opts.mode ?? 'append',
      })
      return () => {
        hitlTools.delete(name)
      }
    },

    /** Answer an interrupt that has no registered HITL tool. */
    resolveInterrupt(
      interruptId: string,
      payload?: unknown,
      status: 'resolved' | 'cancelled' = 'resolved',
    ): void {
      if (!pendingInterrupts.has(interruptId)) {
        warn(`[stream-ui-agui] resolveInterrupt: unknown interrupt ${interruptId}`)
        return
      }
      pendingInterrupts.delete(interruptId)
      resumeQueue.push({ interruptId, status, payload })
      maybeAutoRun()
    },

    /** Shared agent↔app state (STATE_SNAPSHOT / STATE_DELTA in, state out). */
    state: {
      get: () => store.get(),
      set: (next: unknown) => store.set(next),
      subscribe: (listener: (state: unknown) => void) => store.subscribe(listener),
    },

    get messages(): readonly Message[] {
      return messages
    },
    get isRunning(): boolean {
      return running
    },
  }
}
