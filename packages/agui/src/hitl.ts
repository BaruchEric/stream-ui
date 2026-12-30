import { type ActionEvent, type AnySpec, append, render } from '@baruch-eric/stream-ui'

// ─── render-and-wait primitive ───────────────────────────────────────────
// The human-in-the-loop building block: render an interactive spec, pause
// until the user acts, resolve with their ActionEvent. The agent adapter
// wires this to AG-UI tool calls / interrupts, but it is useful on its own.

export class RunCancelledError extends Error {
  constructor(message = 'run cancelled before the user responded') {
    super(message)
    this.name = 'RunCancelledError'
  }
}

export type RenderAndWaitOptions = {
  /** Abort to reject the wait (e.g. the run errored or was cancelled). */
  signal?: AbortSignal
  /** 'append' (default) adds below existing UI; 'replace' clears it first. */
  mode?: 'append' | 'replace'
  /**
   * Reject with `UnknownKindError`, and draw nothing, when the spec names a
   * kind nobody registered. Without it the page shows a fallback note that
   * may leave the user nothing to click.
   */
  strict?: boolean
}

export function renderAndWait(
  spec: AnySpec,
  container: HTMLElement,
  options: RenderAndWaitOptions = {},
): Promise<ActionEvent> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new RunCancelledError())
      return
    }
    let settled = false
    options.signal?.addEventListener('abort', () => {
      if (settled) return
      settled = true
      reject(new RunCancelledError())
    })
    // First action wins; later clicks on the same UI are no-ops.
    const onAction = (event: ActionEvent) => {
      if (settled) return
      settled = true
      resolve(event)
    }
    const renderOptions = { strict: options.strict }
    if (options.mode === 'replace') render(spec, container, onAction, renderOptions)
    else append(spec, container, onAction, renderOptions)
  })
}
