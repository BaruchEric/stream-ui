import { describe, expect, it } from 'vitest'
import './charts'
import './dashboard'
import { createElement, listKinds } from './index'
import { parsePartialJson } from './streaming'
import type { AnySpec } from './types'

// One finished spec for each kind. A new kind needs an entry here, or the
// first test fails.
const FULL: Record<string, AnySpec> = {
  text: { kind: 'text', content: 'Plain text' },
  heading: { kind: 'heading', level: 2, content: 'Orders this week' },
  paragraph: { kind: 'paragraph', content: 'Orders rose after the Tuesday mailing.' },
  code: { kind: 'code', language: 'ts', content: 'const total = 182' },
  divider: { kind: 'divider' },
  image: { kind: 'image', src: 'https://example.com/chart.png', alt: 'A chart', width: 320 },
  markdown: {
    kind: 'markdown',
    content: '# Title\n\nSome **bold** text and a [link](https://example.com).\n\n- one\n- two',
  },
  card: {
    kind: 'card',
    title: 'Summary',
    body: 'Body text',
    children: [
      { kind: 'text', content: 'Inside' },
      { kind: 'badge', content: 'New' },
    ],
  },
  stack: {
    kind: 'stack',
    gap: 'md',
    children: [
      { kind: 'heading', content: 'A' },
      { kind: 'list', items: ['x', 'y'] },
    ],
  },
  row: {
    kind: 'row',
    align: 'center',
    children: [
      { kind: 'button', label: 'Save', action: 'save' },
      { kind: 'link', label: 'Docs', href: 'https://example.com' },
    ],
  },
  grid: {
    kind: 'grid',
    columns: 2,
    children: [
      { kind: 'text', content: 'a' },
      { kind: 'table', headers: ['A'], rows: [['1']] },
    ],
  },
  alert: { kind: 'alert', variant: 'warning', content: 'Check the totals.' },
  badge: { kind: 'badge', variant: 'success', content: 'Paid' },
  spinner: { kind: 'spinner', label: 'Loading' },
  progress: { kind: 'progress', value: 40, max: 100, label: 'Upload' },
  list: { kind: 'list', ordered: true, items: ['First', 'Second', 'Third'] },
  table: {
    kind: 'table',
    headers: ['Day', 'Orders'],
    rows: [
      ['Mon', '31'],
      ['Tue', '44'],
    ],
  },
  input: {
    kind: 'input',
    name: 'email',
    label: 'Email',
    type: 'email',
    placeholder: 'you@example.com',
    format: 'email',
    validation: { required: true, minLength: 5, errorMessage: 'Enter an email' },
    action: 'typed',
  },
  textarea: {
    kind: 'textarea',
    name: 'note',
    label: 'Note',
    rows: 3,
    value: 'Hello',
    validation: { maxLength: 200 },
  },
  select: {
    kind: 'select',
    name: 'size',
    label: 'Size',
    value: 'm',
    options: [
      { value: 's', label: 'Small' },
      { value: 'm', label: 'Medium' },
    ],
    action: 'picked',
  },
  checkbox: { kind: 'checkbox', name: 'agree', label: 'I agree', checked: true, action: 'toggled' },
  form: {
    kind: 'form',
    submitLabel: 'Sign up',
    action: 'signup',
    fields: [
      { name: 'name', label: 'Name', type: 'text', validation: { required: true } },
      { name: 'phone', label: 'Phone', type: 'tel', format: 'phone' },
    ],
  },
  button: { kind: 'button', label: 'Save', action: 'save', variant: 'primary' },
  link: { kind: 'link', label: 'Read more', href: 'https://example.com/more' },
  'bar-chart': {
    kind: 'bar-chart',
    title: 'Orders',
    data: [
      { label: 'Mon', value: 31 },
      { label: 'Tue', value: 44, color: '#1f6fc7' },
    ],
  },
  'line-chart': {
    kind: 'line-chart',
    title: 'Orders',
    width: 480,
    data: [
      { label: 'Mon', value: 31 },
      { label: 'Tue', value: 44 },
      { label: 'Wed', value: 39 },
    ],
  },
  'area-chart': {
    kind: 'area-chart',
    height: 200,
    data: [
      { label: 'Mon', value: 31 },
      { label: 'Tue', value: -4 },
    ],
  },
  'pie-chart': {
    kind: 'pie-chart',
    title: 'Share',
    data: [
      { label: 'Card', value: 70 },
      { label: 'Cash', value: 30 },
    ],
  },
  sparkline: { kind: 'sparkline', data: [3, 5, 4, 8], color: '#1f6fc7' },
  kpi: {
    kind: 'kpi',
    label: 'Orders',
    value: 182,
    delta: 12,
    deltaLabel: 'on last week',
    trend: 'up',
  },
  metric: { kind: 'metric', label: 'Latency', value: 120, unit: 'ms', hint: 'p95' },
  'stat-grid': {
    kind: 'stat-grid',
    columns: 2,
    items: [
      { label: 'Orders', value: 182, delta: 12 },
      { label: 'Refunds', value: '3', deltaLabel: 'flat' },
    ],
  },
  dashboard: {
    kind: 'dashboard',
    title: 'Sales',
    rows: [
      {
        title: 'This week',
        columns: 2,
        items: [
          { kind: 'kpi', label: 'Orders', value: 182 },
          { kind: 'bar-chart', data: [{ label: 'Mon', value: 31 }] },
        ],
      },
      {
        items: [
          { kind: 'table', headers: ['Day'], rows: [['Mon']] },
          { kind: 'stat-grid', items: [{ label: 'Refunds', value: 3 }] },
        ],
      },
    ],
  },
}

const CASES = Object.entries(FULL)

function hasKind(value: unknown): value is AnySpec {
  return (
    typeof value === 'object' && value !== null && 'kind' in value && typeof value.kind === 'string'
  )
}

describe('a spec that is still arriving', () => {
  it('has a finished spec here for every registered kind', () => {
    expect(Object.keys(FULL).sort()).toEqual([...listKinds()].sort())
  })

  it.each(CASES)('draws %s from the kind alone', (kind) => {
    expect(() => createElement({ kind })).not.toThrow()
  })

  // What the streaming example in the README does: parse the text so far and
  // render whatever spec it holds, once for each chunk.
  it.each(CASES)('draws %s at every point of its stream', (_kind, spec) => {
    const text = JSON.stringify(spec)
    for (let end = 1; end <= text.length; end++) {
      const soFar = text.slice(0, end)
      const { value } = parsePartialJson(soFar)
      if (!hasKind(value)) continue
      expect(() => createElement(value), soFar).not.toThrow()
    }
  })

  it('draws the parts of a dashboard that have arrived', () => {
    const titleOnly = createElement({ kind: 'dashboard', title: 'Sales' })
    expect(titleOnly.querySelector('.sui-dashboard-title')?.textContent).toBe('Sales')
    expect(titleOnly.querySelectorAll('.sui-dashboard-row')).toHaveLength(0)

    const rowWithNoItems = createElement({ kind: 'dashboard', rows: [{ title: 'This week' }] })
    expect(rowWithNoItems.querySelector('.sui-dashboard-row-title')?.textContent).toBe('This week')
    expect(rowWithNoItems.querySelector('.sui-dashboard-grid')?.children).toHaveLength(0)
  })

  it('draws a table whose rows have not arrived', () => {
    const el = createElement({ kind: 'table', headers: ['Day', 'Orders'] })
    expect(el.querySelectorAll('th')).toHaveLength(2)
    expect(el.querySelectorAll('tbody tr')).toHaveLength(0)
  })

  it('keeps the submit button of a form whose fields have not arrived', () => {
    const el = createElement({ kind: 'form', submitLabel: 'Sign up' })
    expect(el.querySelectorAll('input')).toHaveLength(0)
    expect(el.querySelector('button[type="submit"]')?.textContent).toBe('Sign up')
    expect(() => el.dispatchEvent(new Event('submit', { cancelable: true }))).not.toThrow()
  })
})

describe('a spec with entries that are not what the kind expects', () => {
  const junk = [null, 7, 'text', true]

  const malformed: Array<[string, AnySpec]> = [
    ['stack children', { kind: 'stack', children: junk }],
    ['row children', { kind: 'row', children: junk }],
    ['grid children', { kind: 'grid', children: junk }],
    ['card children', { kind: 'card', title: 'T', children: junk }],
    ['list items', { kind: 'list', items: junk }],
    ['table headers and rows', { kind: 'table', headers: junk, rows: junk }],
    ['select options', { kind: 'select', name: 'a', label: 'A', options: junk }],
    ['form fields', { kind: 'form', submitLabel: 'Go', fields: junk }],
    ['stat-grid items', { kind: 'stat-grid', items: junk }],
    ['dashboard rows', { kind: 'dashboard', rows: junk }],
    ['dashboard row items', { kind: 'dashboard', rows: [{ items: junk }] }],
    ['bar-chart data', { kind: 'bar-chart', data: junk }],
    ['line-chart data', { kind: 'line-chart', data: junk }],
    ['area-chart data', { kind: 'area-chart', data: junk }],
    ['pie-chart data', { kind: 'pie-chart', data: junk }],
    ['sparkline data', { kind: 'sparkline', data: junk }],
    ['a list field that is not a list', { kind: 'dashboard', rows: 'soon' }],
    ['markdown with no text', { kind: 'markdown', content: null }],
  ]

  it.each(malformed)('draws %s without throwing', (_name, spec) => {
    expect(() => createElement(spec)).not.toThrow()
  })

  it.each([
    [null],
    [undefined],
    [7],
    ['card'],
    [{}],
  ])('draws the unknown-kind node for the spec %j', (spec) => {
    // The cast is the test: these values are what the type forbids and an
    // agent can still send.
    const el = createElement(spec as unknown as AnySpec)
    expect(el.className).toBe('sui-unknown')
    expect(el.getAttribute('role')).toBe('status')
  })

  it('draws the usable children and the unknown-kind node for the rest', () => {
    const el = createElement({
      kind: 'stack',
      children: [{ kind: 'text', content: 'kept' }, null, { kind: 'badge', content: 'also kept' }],
    })
    expect(el.children).toHaveLength(3)
    expect(el.children[0]?.textContent).toBe('kept')
    expect(el.children[1]?.className).toBe('sui-unknown')
    expect(el.children[2]?.textContent).toBe('also kept')
  })
})
