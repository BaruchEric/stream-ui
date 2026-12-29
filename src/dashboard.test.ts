import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import './dashboard'
import { createElement } from './registry'

describe('dashboard renderers', () => {
  it('renders a kpi with label, value, and delta', () => {
    const el = createElement({
      kind: 'kpi',
      label: 'Revenue',
      value: '$10k',
      delta: 12.5,
      deltaLabel: 'vs LW',
    })
    expect(el.querySelector('.sui-kpi-label')?.textContent).toBe('Revenue')
    expect(el.querySelector('.sui-kpi-value')?.textContent).toBe('$10k')
    expect(el.querySelector('.sui-kpi-delta')?.textContent).toContain('+12.5')
    expect(el.classList.contains('sui-kpi-up')).toBe(true)
  })

  it('marks negative delta as down', () => {
    const el = createElement({
      kind: 'kpi',
      label: 'Errors',
      value: 5,
      delta: -3,
    })
    expect(el.classList.contains('sui-kpi-down')).toBe(true)
  })

  it('renders a metric with optional unit and hint', () => {
    const el = createElement({
      kind: 'metric',
      label: 'CPU',
      value: 42,
      unit: '%',
      hint: 'p99',
    })
    expect(el.querySelector('.sui-metric-value')?.textContent).toBe('42 %')
    expect(el.querySelector('.sui-metric-hint')?.textContent).toBe('p99')
  })

  it('renders a stat-grid with one cell per item', () => {
    const el = createElement({
      kind: 'stat-grid',
      items: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
        { label: 'C', value: 3 },
      ],
    })
    expect(el.querySelectorAll('.sui-stat-grid-cell').length).toBe(3)
  })

  it('renders a dashboard with rows of nested kinds', () => {
    const el = createElement({
      kind: 'dashboard',
      title: 'Ops',
      rows: [
        {
          title: 'Today',
          items: [
            { kind: 'kpi', label: 'A', value: 1 },
            { kind: 'kpi', label: 'B', value: 2 },
          ],
        },
      ],
    })
    expect(el.querySelector('.sui-dashboard-title')?.textContent).toBe('Ops')
    expect(el.querySelectorAll('.sui-kpi').length).toBe(2)
  })

  // A fixed track list kept three columns on a 324px phone, where a stat cell
  // was 72px wide and its label ran out of the card. The renderer now says how
  // many columns a grid may use, and the stylesheet uses fewer when they would
  // be too narrow.
  it('gives a stat-grid a column limit and no fixed track list', () => {
    const el = createElement({
      kind: 'stat-grid',
      columns: 2,
      items: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
        { label: 'C', value: 3 },
      ],
    })
    expect(el.style.getPropertyValue('--sui-grid-columns')).toBe('2')
    expect(el.style.gridTemplateColumns).toBe('')
  })

  it('limits a grid to one column per item, and to four, when the spec names no count', () => {
    const items = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ label: `L${i}`, value: i }))
    const columnsOf = (count: number) =>
      createElement({ kind: 'stat-grid', items: items(count) }).style.getPropertyValue(
        '--sui-grid-columns',
      )
    expect(columnsOf(3)).toBe('3')
    expect(columnsOf(7)).toBe('4')
    expect(columnsOf(0)).toBe('1')
  })

  it('ignores a column count that is not a whole number above zero', () => {
    for (const columns of [0, -2, Number.NaN, 2.6]) {
      const el = createElement({
        kind: 'stat-grid',
        columns,
        items: [
          { label: 'A', value: 1 },
          { label: 'B', value: 2 },
        ],
      })
      const limit = el.style.getPropertyValue('--sui-grid-columns')
      // Two items, so the fallback is 2, and 2.6 rounds down to 2.
      expect(limit, String(columns)).toBe('2')
    }
  })

  it('gives each dashboard row a column limit', () => {
    const el = createElement({
      kind: 'dashboard',
      rows: [
        { columns: 3, items: [{ kind: 'kpi', label: 'A', value: 1 }] },
        {
          items: [
            { kind: 'kpi', label: 'B', value: 2 },
            { kind: 'kpi', label: 'C', value: 3 },
          ],
        },
      ],
    })
    const grids = Array.from(el.querySelectorAll<HTMLElement>('.sui-dashboard-grid'))
    expect(grids.map((grid) => grid.style.getPropertyValue('--sui-grid-columns'))).toEqual([
      '3',
      '2',
    ])
    expect(grids.every((grid) => grid.style.gridTemplateColumns === '')).toBe(true)
  })

  it('has a stylesheet rule that turns the column limit into tracks', () => {
    const css = readFileSync(`${import.meta.dirname}/styles.css`, 'utf8')
    const rule = /\.sui-stat-grid,\s*\.sui-dashboard-grid\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(rule).toContain('auto-fill')
    expect(rule).toContain('var(--sui-grid-columns')
    expect(rule).toContain('var(--sui-grid-min')
  })
})
