/**
 * @baruch-eric/stream-ui-agui — AG-UI protocol adapter for stream-ui.
 *
 * Consumes AG-UI run events (https://docs.ag-ui.com) and drives the
 * stream-ui registry/renderer; user interactions and frontend-tool results
 * flow back as AG-UI run input. See docs/agui-integration-design.md.
 *
 * Quickstart:
 *   const agent = createAguiAgent({ url: 'http://localhost:8000/agent', container })
 *   await agent.sendMessage('Build me a signup form')
 */

// Re-exported so consumers can match lifecycle/event types without
// hardcoding pre-1.0 protocol strings.
export { EventType } from '@ag-ui/core'
export {
  type AguiAgentOptions,
  AguiRunError,
  createAguiAgent,
  type RunResult,
  type ToolHandler,
} from './agent'
export {
  type AguiEvent,
  type AssistantToolCallMessage,
  createDispatcher,
  type DispatcherOptions,
  type RenderFailure,
  type ToolResultMessage,
} from './events'
export { type RenderAndWaitOptions, RunCancelledError, renderAndWait } from './hitl'
export { type HttpSourceConfig, httpSource, parseSse, type RunSource } from './http'
export { createReadables, type Readables } from './readables'
export { APPEND_TOOL, componentSpecUnion, RENDER_TOOL, renderTools } from './schema'
export { createStateStore, type StateStore } from './state'
