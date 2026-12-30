import { type ActionEvent, register, UnknownKindError, unregister } from '@baruch-eric/stream-ui'
import { beforeEach, describe, expect, it } from 'vitest'
import { RunCancelledError, renderAndWait } from './hitl'

function makeContainer(): HTMLElement {
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

beforeEach(() => {
  document.body.replaceChildren()
})

const confirmSpec = {
  kind: 'row',
  children: [
    { kind: 'button', label: 'Yes', action: 'approve' },
    { kind: 'button', label: 'No', action: 'reject' },
  ],
}

describe('renderAndWait', () => {
  it('appends the spec and resolves with the first ActionEvent', async () => {
    const container = makeContainer()
    container.appendChild(document.createElement('hr'))
    const pending = renderAndWait(confirmSpec, container)
    expect(container.querySelectorAll('button')).toHaveLength(2)
    expect(container.querySelector('hr')).not.toBeNull()

    const [yes, no] = Array.from(container.querySelectorAll('button'))
    yes.click()
    no.click() // after settlement — must be ignored
    await expect(pending).resolves.toEqual({ action: 'approve' })
  })

  it('replace mode clears the container first', async () => {
    const container = makeContainer()
    container.appendChild(document.createElement('hr'))
    const pending = renderAndWait(confirmSpec, container, { mode: 'replace' })
    expect(container.querySelector('hr')).toBeNull()
    container.querySelector('button')?.click()
    await expect(pending).resolves.toEqual({ action: 'approve' })
  })

  it('rejects with RunCancelledError on abort; late actions are no-ops', async () => {
    const container = makeContainer()
    const controller = new AbortController()
    const pending = renderAndWait(confirmSpec, container, { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toBeInstanceOf(RunCancelledError)
    container.querySelector('button')?.click() // must not throw or resolve anything
  })

  it('rejects immediately without rendering when the signal is already aborted', async () => {
    const container = makeContainer()
    const controller = new AbortController()
    controller.abort()
    const pending = renderAndWait(confirmSpec, container, { signal: controller.signal })
    await expect(pending).rejects.toBeInstanceOf(RunCancelledError)
    expect(container.children).toHaveLength(0)
  })

  it('captures action payloads from interactive specs', async () => {
    const container = makeContainer()
    const pending: Promise<ActionEvent> = renderAndWait(
      {
        kind: 'form',
        submitLabel: 'Send',
        fields: [{ name: 'qty', label: 'Qty', type: 'number' }],
      },
      container,
    )
    const input = container.querySelector('input') as HTMLInputElement
    input.value = '3'
    container.querySelector('button')?.click()
    const event = await pending
    expect(event.payload).toMatchObject({ qty: '3' })
  })

  it('rejects with the renderer error, not a cancel, when the spec cannot be drawn', async () => {
    register('boom', () => {
      throw new Error('no data to plot')
    })
    try {
      const container = makeContainer()
      const pending = renderAndWait({ kind: 'boom' }, container)
      await expect(pending).rejects.toThrow('no data to plot')
      await expect(pending).rejects.not.toBeInstanceOf(RunCancelledError)
      expect(container.children).toHaveLength(0)
    } finally {
      unregister('boom')
    }
  })

  it('with strict, rejects when the spec names a kind that does not exist', async () => {
    const container = makeContainer()
    const spec = { kind: 'row', children: [{ kind: 'gauge' }] }
    const pending = renderAndWait(spec, container, { strict: true })
    await expect(pending).rejects.toBeInstanceOf(UnknownKindError)
    expect(container.children).toHaveLength(0)
  })

  it('without strict, draws the fallback note for a kind that does not exist', () => {
    const container = makeContainer()
    void renderAndWait({ kind: 'gauge' }, container)
    expect(container.querySelector('.sui-unknown')?.textContent).toContain('gauge')
  })
})
