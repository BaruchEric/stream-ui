import { EventType } from '@ag-ui/core'
import {
  type ActionHandler,
  type AnySpec,
  append,
  builtins,
  createElement,
  getRenderer,
  render,
} from '@baruch-eric/stream-ui'
import { APPEND_TOOL, RENDER_TOOL } from './schema'

// ─── AG-UI event → stream-ui dispatch ────────────────────────────────────
// One dispatcher per run target. `handle` consumes already-parsed AG-UI
// events one at a time (transport-agnostic: feed it from SSE, a recording,
// or any observable). It never throws on agent output. Unknown event types
// are warn-and-skip. A render_ui or append_ui call it cannot draw (no usable
// spec, a kind nobody registered, or a renderer that throws) gets a warning
// and a failed tool result, so the agent learns of it and can send a
// corrected spec.

export type AguiEvent = { type: string; [key: string]: unknown }

export type ToolResultMessage = {
  id: string
  role: 'tool'
  content: string
  toolCallId: string
}

export type AssistantToolCallMessage = {
  id: string
  role: 'assistant'
  toolCalls: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }>
}

export type DispatcherOptions = {
  container: HTMLElement
  /** Forwarded to every rendered spec, so interactive components fire. */
  onAction?: ActionHandler
  /** Phase-2 hook (frontend tools / HITL): return true if the call was handled. */
  routeToolCall?: (name: string, args: unknown, toolCallId: string) => boolean
  /** A tool result to feed back to the agent on the next run. */
  onToolResultMessage?: (message: ToolResultMessage) => void
  /**
   * A render_ui or append_ui call the dispatcher could not draw. The failed
   * tool result has already gone to `onToolResultMessage`; `error` is the
   * text the agent will read.
   */
  onRenderFailure?: (name: string, toolCallId: string, error: string) => void
  /** A completed assistant text message (for run-input history). */
  onTextMessage?: (message: { id: string; content: string }) => void
  /** A completed assistant tool-call message (for run-input history). */
  onAssistantToolCallMessage?: (message: AssistantToolCallMessage) => void
  /** Server replaced the transcript wholesale (MESSAGES_SNAPSHOT). */
  onMessagesSnapshot?: (messages: unknown[]) => void
  onUnhandledToolCall?: (name: string, args: unknown, toolCallId: string) => void
  onToolResult?: (toolCallId: string, content: string) => void
  onStateSnapshot?: (snapshot: unknown) => void
  onStateDelta?: (delta: unknown[]) => void
  onThinking?: (delta: string) => void
  onLifecycle?: (event: AguiEvent) => void
  onError?: (message: string, code?: string) => void
  onCustom?: (name: string, value: unknown) => void
  onRaw?: (event: unknown) => void
  onActivity?: (event: AguiEvent) => void
  warn?: (message: string) => void
}

type SnapshotMessage = {
  id: string
  role: string
  content?: unknown
  toolCalls?: Array<{ id: string; function: { name: string; arguments: string } }>
}

const STRICT = { strict: true }

const NO_SPEC = 'the call carried no usable spec: "spec" must be a JSON object with a string "kind"'

function isSpec(value: unknown): value is AnySpec {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === 'string'
  )
}

/** The adapter's tool-result message convention (shared with agent.ts). */
export function toolResultMessage(toolCallId: string, content: string): ToolResultMessage {
  return { id: `result-${toolCallId}`, role: 'tool', toolCallId, content }
}

/** What a tool result says when the page could not draw the spec. */
export type RenderFailure = { ok: false; error: string }

/** Words the agent can act on for a spec whose renderer threw, or that names an unknown kind. */
export function describeRenderError(spec: AnySpec, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error)
  return `the "${spec.kind}" spec could not be drawn: ${reason}`
}

export function createDispatcher(options: DispatcherOptions) {
  const warn = options.warn ?? console.warn
  const textMessages = new Map<string, { content: string; el: HTMLElement | null; role: string }>()
  const completedTextMessages = new Set<string>()
  const toolCalls = new Map<string, { name: string; args: string; parentMessageId?: string }>()
  const seenToolCalls = new Set<string>()
  let openChunkTextId: string | null = null
  let openChunkToolId: string | null = null

  function appendParagraph(content: string): HTMLElement {
    const el = createElement({ kind: 'paragraph', content }, options.onAction)
    options.container.appendChild(el)
    return el
  }

  function startTextMessage(messageId: string, role: string): void {
    const el = role === 'assistant' ? appendParagraph('') : null
    textMessages.set(messageId, { content: '', el, role })
  }

  function endTextMessage(messageId: string): void {
    const entry = textMessages.get(messageId)
    if (!entry) return
    if (entry.role === 'assistant' && entry.content !== '') {
      options.onTextMessage?.({ id: messageId, content: entry.content })
    }
    // The dispatcher lives for the whole session — release the message text
    // and the DOM reference (which keeps detached subtrees alive after a
    // later render()), keeping only the id for snapshot dedupe.
    textMessages.delete(messageId)
    completedTextMessages.add(messageId)
  }

  function appendTextDelta(messageId: string, delta: string): void {
    const entry = textMessages.get(messageId)
    if (!entry) {
      warn(`[stream-ui-agui] text delta for unknown message: ${messageId}`)
      return
    }
    entry.content += delta
    if (!entry.el) return
    // An interleaved render_ui (routeToolCall→render→container.replaceChildren)
    // detaches the cached paragraph; appending to that orphan would silently
    // drop later deltas. If the node is no longer in the container, re-attach a
    // fresh paragraph carrying the full content so streamed text still shows.
    if (!options.container.contains(entry.el)) {
      entry.el = appendParagraph(entry.content)
      return
    }
    // One TEXT_MESSAGE_CONTENT event per token: when the paragraph renderer
    // is the builtin (a <p> whose textContent is the content), append the
    // delta in place — O(1) per token instead of an O(n) re-render. A custom
    // paragraph renderer still gets the full re-render it may rely on.
    if (getRenderer('paragraph') === builtins.paragraph) {
      entry.el.append(delta)
    } else {
      const next = createElement({ kind: 'paragraph', content: entry.content }, options.onAction)
      entry.el.replaceWith(next)
      entry.el = next
    }
  }

  function failRender(name: string, toolCallId: string, error: string): void {
    warn(`[stream-ui-agui] ${name} call ${toolCallId} failed: ${error}`)
    const failure: RenderFailure = { ok: false, error }
    options.onToolResultMessage?.(toolResultMessage(toolCallId, JSON.stringify(failure)))
    options.onRenderFailure?.(name, toolCallId, error)
  }

  function routeToolCall(name: string, args: unknown, toolCallId: string): void {
    if (name === RENDER_TOOL || name === APPEND_TOOL) {
      const spec = (args as { spec?: unknown })?.spec
      if (!isSpec(spec)) {
        failRender(name, toolCallId, NO_SPEC)
        return
      }
      // render() and append() build the element before they touch the
      // container, so a renderer that throws leaves the page as it was.
      // `strict` makes a kind nobody registered throw too: the agent can
      // send a kind that exists, and a fallback note on the page cannot.
      try {
        if (name === RENDER_TOOL) render(spec, options.container, options.onAction, STRICT)
        else append(spec, options.container, options.onAction, STRICT)
      } catch (error) {
        failRender(name, toolCallId, describeRenderError(spec, error))
        return
      }
      options.onToolResultMessage?.(toolResultMessage(toolCallId, JSON.stringify({ ok: true })))
      return
    }
    if (options.routeToolCall?.(name, args, toolCallId)) return
    options.onUnhandledToolCall?.(name, args, toolCallId)
  }

  function endToolCall(toolCallId: string): void {
    const entry = toolCalls.get(toolCallId)
    if (!entry) {
      warn(`[stream-ui-agui] end for unknown tool call: ${toolCallId}`)
      return
    }
    toolCalls.delete(toolCallId)
    seenToolCalls.add(toolCallId)
    const rawArgs = entry.args === '' ? '{}' : entry.args
    let args: unknown
    let safeArgs = rawArgs
    try {
      args = JSON.parse(rawArgs)
    } catch {
      // Don't drop the call: malformed args would otherwise lose the whole
      // turn from history (the entry is already deleted + seen-marked above).
      // Fall back to empty args so the assistant tool-call message is still
      // recorded and routeToolCall still runs (the render/append path answers
      // a missing spec with a failed tool result).
      warn(`[stream-ui-agui] malformed args for tool call ${toolCallId} (${entry.name})`)
      args = {}
      safeArgs = '{}'
    }
    options.onAssistantToolCallMessage?.({
      id: entry.parentMessageId ?? toolCallId,
      role: 'assistant',
      toolCalls: [
        { id: toolCallId, type: 'function', function: { name: entry.name, arguments: safeArgs } },
      ],
    })
    routeToolCall(entry.name, args, toolCallId)
  }

  // CHUNK events are an all-optional convenience encoding; expand them into
  // the START/CONTENT(ARGS)/END triples the rest of the dispatcher speaks.
  function closeOpenChunks(): void {
    if (openChunkTextId) {
      endTextMessage(openChunkTextId)
      openChunkTextId = null
    }
    if (openChunkToolId) {
      endToolCall(openChunkToolId)
      openChunkToolId = null
    }
  }

  function handleMessagesSnapshot(messages: SnapshotMessage[]): void {
    options.onMessagesSnapshot?.(messages)
    for (const message of messages) {
      if (message.role !== 'assistant') continue
      for (const toolCall of message.toolCalls ?? []) {
        if (seenToolCalls.has(toolCall.id)) continue
        seenToolCalls.add(toolCall.id)
        let args: unknown
        try {
          args = JSON.parse(toolCall.function.arguments)
        } catch {
          warn(`[stream-ui-agui] malformed args in snapshot tool call ${toolCall.id}`)
          continue
        }
        routeToolCall(toolCall.function.name, args, toolCall.id)
      }
      if (
        typeof message.content === 'string' &&
        message.content !== '' &&
        !textMessages.has(message.id) &&
        !completedTextMessages.has(message.id)
      ) {
        textMessages.set(message.id, {
          content: message.content,
          el: appendParagraph(message.content),
          role: 'assistant',
        })
      }
    }
  }

  function handle(event: AguiEvent): void {
    if (event.type !== EventType.TEXT_MESSAGE_CHUNK && event.type !== EventType.TOOL_CALL_CHUNK) {
      closeOpenChunks()
    }
    switch (event.type) {
      case EventType.TEXT_MESSAGE_START:
        startTextMessage(event.messageId as string, (event.role as string) ?? 'assistant')
        break
      case EventType.TEXT_MESSAGE_CONTENT:
        appendTextDelta(event.messageId as string, event.delta as string)
        break
      case EventType.TEXT_MESSAGE_END:
        endTextMessage(event.messageId as string)
        break
      case EventType.TEXT_MESSAGE_CHUNK: {
        const messageId = (event.messageId as string) ?? openChunkTextId
        if (!messageId) {
          warn('[stream-ui-agui] text chunk with no messageId and no open chunk')
          break
        }
        if (messageId !== openChunkTextId) {
          closeOpenChunks()
          startTextMessage(messageId, (event.role as string) ?? 'assistant')
          openChunkTextId = messageId
        }
        if (typeof event.delta === 'string') appendTextDelta(messageId, event.delta)
        break
      }
      case EventType.TOOL_CALL_START:
        toolCalls.set(event.toolCallId as string, {
          name: event.toolCallName as string,
          args: '',
          parentMessageId: event.parentMessageId as string | undefined,
        })
        break
      case EventType.TOOL_CALL_ARGS: {
        const entry = toolCalls.get(event.toolCallId as string)
        if (!entry) {
          warn(`[stream-ui-agui] args for unknown tool call: ${event.toolCallId}`)
          break
        }
        entry.args += event.delta as string
        break
      }
      case EventType.TOOL_CALL_END:
        endToolCall(event.toolCallId as string)
        break
      case EventType.TOOL_CALL_CHUNK: {
        const toolCallId = (event.toolCallId as string) ?? openChunkToolId
        if (!toolCallId) {
          warn('[stream-ui-agui] tool chunk with no toolCallId and no open chunk')
          break
        }
        if (toolCallId !== openChunkToolId) {
          closeOpenChunks()
          toolCalls.set(toolCallId, {
            name: (event.toolCallName as string) ?? '',
            args: '',
            parentMessageId: event.parentMessageId as string | undefined,
          })
          openChunkToolId = toolCallId
        }
        if (typeof event.delta === 'string') {
          const entry = toolCalls.get(toolCallId)
          if (entry) entry.args += event.delta
        }
        break
      }
      case EventType.TOOL_CALL_RESULT:
        options.onToolResult?.(event.toolCallId as string, event.content as string)
        break
      case EventType.MESSAGES_SNAPSHOT:
        handleMessagesSnapshot((event.messages as SnapshotMessage[]) ?? [])
        break
      case EventType.STATE_SNAPSHOT:
        options.onStateSnapshot?.(event.snapshot)
        break
      case EventType.STATE_DELTA:
        options.onStateDelta?.((event.delta as unknown[]) ?? [])
        break
      case EventType.ACTIVITY_SNAPSHOT:
      case EventType.ACTIVITY_DELTA:
        options.onActivity?.(event)
        break
      case EventType.RUN_STARTED:
      case EventType.RUN_FINISHED:
      case EventType.STEP_STARTED:
      case EventType.STEP_FINISHED:
        options.onLifecycle?.(event)
        break
      case EventType.RUN_ERROR:
        options.onError?.(event.message as string, event.code as string | undefined)
        break
      case EventType.REASONING_MESSAGE_CONTENT:
      case EventType.THINKING_TEXT_MESSAGE_CONTENT:
        if (typeof event.delta === 'string') options.onThinking?.(event.delta)
        break
      case EventType.REASONING_START:
      case EventType.REASONING_MESSAGE_START:
      case EventType.REASONING_MESSAGE_END:
      case EventType.REASONING_MESSAGE_CHUNK:
      case EventType.REASONING_END:
      case EventType.REASONING_ENCRYPTED_VALUE:
      case EventType.THINKING_START:
      case EventType.THINKING_END:
      case EventType.THINKING_TEXT_MESSAGE_START:
      case EventType.THINKING_TEXT_MESSAGE_END:
        break
      case EventType.RAW:
        options.onRaw?.(event.event)
        break
      case EventType.CUSTOM:
        options.onCustom?.(event.name as string, event.value)
        break
      default:
        warn(`[stream-ui-agui] unknown event type: ${event.type}`)
    }
  }

  return { handle }
}
