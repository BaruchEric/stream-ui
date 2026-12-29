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
})
