import type {
  AlertVariant,
  BadgeVariant,
  ButtonVariant,
  ComponentSpec,
  Gap,
  HeadingLevel,
  SelectOption,
  SpecOf,
} from './types'

// Pure data. Each helper returns a plain ComponentSpec literal. No DOM, no
// React, no hidden state. Use these in guides, ask-loop responses, or
// anywhere an agent would otherwise emit hand-written JSON.

export function text(content: string): SpecOf<'text'> {
  return { kind: 'text', content }
}

export function heading(content: string, level: HeadingLevel = 2): SpecOf<'heading'> {
  return { kind: 'heading', content, level }
}

export function paragraph(content: string): SpecOf<'paragraph'> {
  return { kind: 'paragraph', content }
}

export function code(content: string, language?: string): SpecOf<'code'> {
  return language === undefined ? { kind: 'code', content } : { kind: 'code', content, language }
}

export function divider(): SpecOf<'divider'> {
  return { kind: 'divider' }
}

export function image(src: string, alt: string): SpecOf<'image'> {
  return { kind: 'image', src, alt }
}

export function markdown(content: string): SpecOf<'markdown'> {
  return { kind: 'markdown', content }
}

export function card(opts: { title: string; children: ComponentSpec[] }): SpecOf<'card'> {
  return { kind: 'card', title: opts.title, children: opts.children }
}

export function stack(children: ComponentSpec[], opts?: { gap?: Gap }): SpecOf<'stack'> {
  return opts?.gap === undefined
    ? { kind: 'stack', children }
    : { kind: 'stack', children, gap: opts.gap }
}

export function row(
  children: ComponentSpec[],
  opts?: { gap?: Gap; align?: 'start' | 'center' | 'end' },
): SpecOf<'row'> {
  const base: SpecOf<'row'> = { kind: 'row', children }
  if (opts?.gap !== undefined) base.gap = opts.gap
  if (opts?.align !== undefined) base.align = opts.align
  return base
}

export function grid(
  children: ComponentSpec[],
  opts?: { columns?: number; gap?: Gap },
): SpecOf<'grid'> {
  const base: SpecOf<'grid'> = { kind: 'grid', children }
  if (opts?.columns !== undefined) base.columns = opts.columns
  if (opts?.gap !== undefined) base.gap = opts.gap
  return base
}

export function alert(opts: { content: string; variant?: AlertVariant }): SpecOf<'alert'> {
  return opts.variant === undefined
    ? { kind: 'alert', content: opts.content }
    : { kind: 'alert', content: opts.content, variant: opts.variant }
}

export function badge(content: string, variant?: BadgeVariant): SpecOf<'badge'> {
  return variant === undefined ? { kind: 'badge', content } : { kind: 'badge', content, variant }
}

export function spinner(label?: string): SpecOf<'spinner'> {
  return label === undefined ? { kind: 'spinner' } : { kind: 'spinner', label }
}

export function progress(value: number, max?: number): SpecOf<'progress'> {
  return max === undefined ? { kind: 'progress', value } : { kind: 'progress', value, max }
}

export function list(items: string[], opts?: { ordered?: boolean }): SpecOf<'list'> {
  return opts?.ordered === undefined
    ? { kind: 'list', items }
    : { kind: 'list', items, ordered: opts.ordered }
}

export function table(opts: { headers: string[]; rows: string[][] }): SpecOf<'table'> {
  return { kind: 'table', headers: opts.headers, rows: opts.rows }
}

export function button(opts: {
  label: string
  action: string
  variant?: ButtonVariant
}): SpecOf<'button'> {
  return opts.variant === undefined
    ? { kind: 'button', label: opts.label, action: opts.action }
    : { kind: 'button', label: opts.label, action: opts.action, variant: opts.variant }
}

export function link(opts: { label: string; href: string }): SpecOf<'link'> {
  return { kind: 'link', label: opts.label, href: opts.href }
}

export type { SelectOption }
