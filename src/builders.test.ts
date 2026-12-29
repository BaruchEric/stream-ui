import { describe, expect, it } from 'vitest'
import {
  alert,
  badge,
  button,
  card,
  code,
  divider,
  grid,
  heading,
  image,
  link,
  list,
  markdown,
  paragraph,
  progress,
  row,
  spinner,
  stack,
  table,
  text,
} from './builders'

describe('stream-ui builders', () => {
  it('heading() defaults to level 2', () => {
    expect(heading('Hi')).toEqual({ kind: 'heading', content: 'Hi', level: 2 })
  })

  it('heading() accepts level', () => {
    expect(heading('Hi', 1)).toEqual({ kind: 'heading', content: 'Hi', level: 1 })
  })

  it('paragraph() returns a paragraph spec', () => {
    expect(paragraph('x')).toEqual({ kind: 'paragraph', content: 'x' })
  })

  it('text() returns a text spec', () => {
    expect(text('x')).toEqual({ kind: 'text', content: 'x' })
  })

  it('code() accepts optional language', () => {
    expect(code('let x = 1', 'ts')).toEqual({ kind: 'code', content: 'let x = 1', language: 'ts' })
  })

  it('divider() returns a divider spec', () => {
    expect(divider()).toEqual({ kind: 'divider' })
  })

  it('image() returns an image spec', () => {
    expect(image('https://x/y.png', 'alt')).toEqual({
      kind: 'image',
      src: 'https://x/y.png',
      alt: 'alt',
    })
  })

  it('markdown() returns a markdown spec', () => {
    expect(markdown('# hi')).toEqual({ kind: 'markdown', content: '# hi' })
  })

  it('card() composes children', () => {
    const c = card({ title: 'T', children: [paragraph('p')] })
    expect(c).toEqual({ kind: 'card', title: 'T', children: [{ kind: 'paragraph', content: 'p' }] })
  })

  it('stack() defaults gap to undefined', () => {
    expect(stack([paragraph('a')])).toEqual({
      kind: 'stack',
      children: [{ kind: 'paragraph', content: 'a' }],
    })
  })

  it('stack() accepts gap', () => {
    expect(stack([paragraph('a')], { gap: 'sm' }).gap).toBe('sm')
  })

  it('row() accepts align and gap', () => {
    expect(row([paragraph('a')], { gap: 'md', align: 'center' })).toEqual({
      kind: 'row',
      children: [{ kind: 'paragraph', content: 'a' }],
      gap: 'md',
      align: 'center',
    })
  })

  it('grid() accepts columns', () => {
    expect(grid([paragraph('a')], { columns: 3 }).columns).toBe(3)
  })

  it('alert() omits variant when not provided', () => {
    expect(alert({ content: 'hi' })).toEqual({ kind: 'alert', content: 'hi' })
  })

  it('alert() accepts variant', () => {
    expect(alert({ content: 'hi', variant: 'error' }).variant).toBe('error')
  })

  it('badge() returns a badge spec', () => {
    expect(badge('new')).toEqual({ kind: 'badge', content: 'new' })
  })

  it('spinner() returns a spinner spec', () => {
    expect(spinner()).toEqual({ kind: 'spinner' })
  })

  it('progress() accepts value and max', () => {
    expect(progress(30, 100)).toEqual({ kind: 'progress', value: 30, max: 100 })
  })

  it('list() defaults to unordered', () => {
    expect(list(['a', 'b'])).toEqual({ kind: 'list', items: ['a', 'b'] })
  })

  it('list() ordered=true sets ordered', () => {
    expect(list(['a'], { ordered: true }).ordered).toBe(true)
  })

  it('table() returns a table spec', () => {
    expect(table({ headers: ['h'], rows: [['r']] })).toEqual({
      kind: 'table',
      headers: ['h'],
      rows: [['r']],
    })
  })

  it('button() returns a button spec with action', () => {
    expect(button({ label: 'Go', action: 'go' })).toEqual({
      kind: 'button',
      label: 'Go',
      action: 'go',
    })
  })

  it('button() accepts variant and payload', () => {
    expect(button({ label: 'X', action: 'a', variant: 'primary' }).variant).toBe('primary')
  })

  it('link() returns a link spec', () => {
    expect(link({ label: 'L', href: 'https://x' })).toEqual({
      kind: 'link',
      label: 'L',
      href: 'https://x',
    })
  })

  it('code() omits language when not provided', () => {
    expect(code('x')).toEqual({ kind: 'code', content: 'x' })
  })

  it('badge() omits variant when not provided', () => {
    expect(badge('x')).toEqual({ kind: 'badge', content: 'x' })
  })

  it('progress() omits max when not provided', () => {
    expect(progress(50)).toEqual({ kind: 'progress', value: 50 })
  })

  it('list() omits ordered when not provided', () => {
    expect(list(['a'])).toEqual({ kind: 'list', items: ['a'] })
  })

  it('button() omits variant when not provided', () => {
    expect(button({ label: 'Go', action: 'go' })).toEqual({
      kind: 'button',
      label: 'Go',
      action: 'go',
    })
  })

  it('row() omits gap and align when no opts', () => {
    expect(row([paragraph('a')])).toEqual({
      kind: 'row',
      children: [{ kind: 'paragraph', content: 'a' }],
    })
  })

  it('grid() omits columns and gap when no opts', () => {
    expect(grid([paragraph('a')])).toEqual({
      kind: 'grid',
      children: [{ kind: 'paragraph', content: 'a' }],
    })
  })
})
