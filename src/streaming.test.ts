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

describe('parsePartialJson complete', () => {
  it.each([
    ['{"kind":"text","content":"hi"}'],
    ['{"kind":"stack","children":[{"kind":"text","content":"a"}]}'],
    [' {"a": {"b": []}} '],
    ['[1, 2, 3]'],
    ['"done"'],
    ['true'],
    ['42'],
  ])('is true for the whole value %s', (input) => {
    expect(parsePartialJson(input).complete).toBe(true)
  })

  it.each([
    ['a string still open', '{"kind":"text","content":"hel'],
    ['an object still open', '{"kind":"text"'],
    ['a key cut short', '{"kind":"text","con'],
    ['a key with no value yet', '{"kind":"text","content":'],
    ['a comma with nothing after it', '{"kind":"text",'],
    ['an array still open', '{"kind":"stack","children":[{"kind":"text"}'],
    ['a keyword cut short', '{"kind":"checkbox","checked":tr'],
    ['an escape cut short', '{"kind":"text","content":"a\\'],
    ['a unicode escape cut short', '{"kind":"text","content":"\\u00'],
    ['a number an object never closed', '{"kind":"progress","value":4'],
    ['no input', ''],
    ['text after the value', '{"kind":"text"} and more'],
  ])('is false for %s', (_name, input) => {
    expect(parsePartialJson(input).complete).toBe(false)
  })

  it('keeps the partial value while it reports the input as cut off', () => {
    const r = parsePartialJson('{"kind":"text","content":"hel')
    expect(r).toEqual({ value: { kind: 'text', content: 'hel' }, complete: false })
  })
})

describe('PartialSpecStream', () => {
  it('reports complete only on the feed that closes the spec', () => {
    const stream = new PartialSpecStream()
    expect(stream.feed('{"kind":"car').complete).toBe(false)
    expect(stream.feed('d","title":"He').complete).toBe(false)
    expect(stream.feed('llo"}').complete).toBe(true)
  })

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
