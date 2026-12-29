import { describe, expect, it } from 'vitest'
import { PartialSpecStream, parsePartialJson } from './streaming'

describe('parsePartialJson', () => {
  it('parses complete JSON', () => {
    const r = parsePartialJson('{"kind":"text","content":"hi"}')
    expect(r.value).toEqual({ kind: 'text', content: 'hi' })
  })

  it('keeps partial string content', () => {
    const r = parsePartialJson('{"kind":"text","content":"hel')
    expect(r.value).toEqual({ kind: 'text', content: 'hel' })
  })

  it('drops partial keys (key without colon-value)', () => {
    const r = parsePartialJson('{"kind":"text","con')
    expect(r.value).toEqual({ kind: 'text' })
  })

  it('drops partial values inside an object', () => {
    const r = parsePartialJson('{"kind":"text","content":')
    expect(r.value).toEqual({ kind: 'text' })
  })

  it('keeps fully-formed array elements and drops the partial tail', () => {
    const input =
      '{"kind":"stack","children":[{"kind":"text","content":"a"},{"kind":"text","content":"b'
    const r = parsePartialJson(input)
    expect(r.value).toEqual({
      kind: 'stack',
      children: [
        { kind: 'text', content: 'a' },
        { kind: 'text', content: 'b' },
      ],
    })
  })

  it('handles escaped characters in strings', () => {
    const r = parsePartialJson('{"kind":"text","content":"line\\nbreak"}')
    expect(r.value).toEqual({ kind: 'text', content: 'line\nbreak' })
  })

  it('drops partial keywords (e.g. tru, fa, nul)', () => {
    const r = parsePartialJson('{"kind":"checkbox","name":"x","label":"X","checked":tr')
    expect(r.value).toEqual({ kind: 'checkbox', name: 'x', label: 'X' })
  })
})

describe('PartialSpecStream', () => {
  it('reports changed=true on the first feed and on every meaningful edit', () => {
    const stream = new PartialSpecStream()
    const a = stream.feed('{"kind":"car')
    expect(a.changed).toBe(true)
    expect(a.spec).toEqual({ kind: 'car' })

    const b = stream.feed('d","title":"He')
    expect(b.changed).toBe(true)
    expect(b.spec).toEqual({ kind: 'card', title: 'He' })

    const c = stream.feed('llo"}')
    expect(c.spec).toEqual({ kind: 'card', title: 'Hello' })
  })

  it('returns null spec when input has no kind yet', () => {
    const stream = new PartialSpecStream()
    const r = stream.feed('{"foo":"bar"}')
    expect(r.spec).toBeNull()
  })

  it('reset() clears the buffer', () => {
    const stream = new PartialSpecStream()
    stream.feed('{"kind":"text","content":"hi"}')
    stream.reset()
    expect(stream.current()).toBeNull()
  })
})
