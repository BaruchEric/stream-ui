import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { append, clear, createElement, render, UnknownKindError } from './index'

describe('render / append / clear', () => {
  let container: HTMLElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('render replaces container content', () => {
    render({ kind: 'text', content: 'one' }, container)
    expect(container.textContent).toBe('one')
    render({ kind: 'text', content: 'two' }, container)
    expect(container.textContent).toBe('two')
    expect(container.children.length).toBe(1)
  })

  it('append keeps existing content', () => {
    render({ kind: 'text', content: 'a' }, container)
    append({ kind: 'text', content: 'b' }, container)
    expect(container.children.length).toBe(2)
  })

  it('clear empties the container', () => {
    render({ kind: 'text', content: 'x' }, container)
    clear(container)
    expect(container.children.length).toBe(0)
  })
})

describe('render — focus preservation', () => {
  let container: HTMLElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    container.remove()
  })

  it('preserves focus on an input with the same name across re-render', () => {
    render(
      {
        kind: 'input',
        name: 'q',
        label: 'Search',
        value: 'hel',
        action: 'search',
      },
      container,
    )
    const first = container.querySelector('input') as HTMLInputElement
    first.focus()
    first.setSelectionRange(2, 2)
    expect(document.activeElement).toBe(first)

    render(
      {
        kind: 'input',
        name: 'q',
        label: 'Search',
        value: 'hello',
        action: 'search',
      },
      container,
    )
    const next = container.querySelector('input') as HTMLInputElement
    expect(next).not.toBe(first)
    expect(document.activeElement).toBe(next)
    expect(next.selectionStart).toBe(2)
    expect(next.selectionEnd).toBe(2)
  })

  it('preserves focus on a textarea with the same name across re-render', () => {
    render(
      {
        kind: 'textarea',
        name: 'notes',
        label: 'Notes',
        value: 'abc',
      },
      container,
    )
    const first = container.querySelector('textarea') as HTMLTextAreaElement
    first.focus()
    first.setSelectionRange(3, 3)

    render(
      {
        kind: 'textarea',
        name: 'notes',
        label: 'Notes',
        value: 'abcd',
      },
      container,
    )
    const next = container.querySelector('textarea') as HTMLTextAreaElement
    expect(document.activeElement).toBe(next)
    expect(next.selectionStart).toBe(3)
  })

  it('does not preserve focus when active element is outside container', () => {
    const outside = document.createElement('input')
    document.body.appendChild(outside)
    outside.focus()
    render({ kind: 'input', name: 'q', label: 'Q' }, container)
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })
})

describe('an unknown kind', () => {
  let container: HTMLElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    render({ kind: 'text', content: 'still here' }, container)
  })

  afterEach(() => {
    container.remove()
  })

  /** The error a strict call throws, or a failed test when it throws none. */
  function thrownBy(run: () => unknown): UnknownKindError {
    try {
      run()
    } catch (error) {
      if (error instanceof UnknownKindError) return error
      throw error
    }
    throw new Error('expected an UnknownKindError')
  }

  it('draws the fallback note without strict', () => {
    render({ kind: 'gauge', value: 3 }, container)
    expect(container.querySelector('.sui-unknown')?.textContent).toContain('gauge')
  })

  it('throws with strict and leaves the container as it was', () => {
    const error = thrownBy(() =>
      render({ kind: 'gauge', value: 3 }, container, undefined, { strict: true }),
    )
    expect(error.kinds).toEqual(['gauge'])
    expect(error.message).toContain('unknown component kind "gauge"')
    expect(container.textContent).toBe('still here')
  })

  it('finds an unknown kind nested inside a known one', () => {
    const spec = { kind: 'card', children: [{ kind: 'text', content: 'ok' }, { kind: 'gauge' }] }
    const error = thrownBy(() => render(spec, container, undefined, { strict: true }))
    expect(error.kinds).toEqual(['gauge'])
    expect(container.textContent).toBe('still here')
  })

  it('names each unknown kind once, in the order it met them', () => {
    const spec = {
      kind: 'stack',
      children: [{ kind: 'gauge' }, { kind: 'dial' }, { kind: 'gauge' }],
    }
    const error = thrownBy(() => render(spec, container, undefined, { strict: true }))
    expect(error.kinds).toEqual(['gauge', 'dial'])
    expect(error.message).toContain('unknown component kinds "gauge", "dial"')
  })

  it('lists the kinds that exist', () => {
    const error = thrownBy(() => render({ kind: 'gauge' }, container, undefined, { strict: true }))
    expect(error.message).toMatch(/Kinds that exist: .*\bbadge\b.*\bcard\b/)
  })

  it('reports a nested spec with no kind', () => {
    const spec = { kind: 'stack', children: [{ content: 'who am I' }] }
    const error = thrownBy(() => render(spec, container, undefined, { strict: true }))
    expect(error.kinds).toEqual([])
    expect(error.message).toContain('a spec with no "kind"')
  })

  it('adds nothing on a strict append', () => {
    expect(() => append({ kind: 'gauge' }, container, undefined, { strict: true })).toThrow(
      UnknownKindError,
    )
    expect(container.children).toHaveLength(1)
  })

  it('builds no element on a strict createElement', () => {
    expect(() => createElement({ kind: 'gauge' }, undefined, { strict: true })).toThrow(
      UnknownKindError,
    )
  })

  it('draws a spec whose kinds all exist, with strict', () => {
    const spec = { kind: 'card', children: [{ kind: 'text', content: 'fine' }] }
    render(spec, container, undefined, { strict: true })
    expect(container.textContent).toBe('fine')
  })

  it('does not count an unknown kind from an earlier call', () => {
    render({ kind: 'gauge' }, container)
    expect(() =>
      render({ kind: 'text', content: 'fine' }, container, undefined, { strict: true }),
    ).not.toThrow()
    expect(container.textContent).toBe('fine')
  })
})
