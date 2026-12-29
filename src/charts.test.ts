import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import './charts'
import { axisScale } from './charts'
import { createElement } from './registry'

/** Blood pressure sits in a narrow band far from zero, which is the case a zero-based scale flattens. */
const SYSTOLIC = [
  { label: '12/14', value: 125 },
  { label: '12/15', value: 123 },
  { label: '12/16', value: 128 },
  { label: '12/17', value: 126 },
]

const texts = (el: Element, selector: string) =>
  Array.from(el.querySelectorAll(selector)).map((n) => n.textContent)

/** The rows of axis labels a chart carries: one for a narrow plot, then one for each wider plot that has room for more. */
const labelRows = (el: Element) =>
  Array.from(el.querySelectorAll<HTMLElement>('.sui-chart-xticks')).map((row) => ({
    classes: row.className,
    labels: texts(row, '.sui-chart-xtick'),
  }))

const linePoints = (el: Element) =>
  (el.querySelector('polyline')?.getAttribute('points') ?? '')
    .split(' ')
    .map((pair) => pair.split(',').map(Number))

describe('chart renderers', () => {
  it('renders a bar chart with one bar per datum', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [
        { label: 'A', value: 10 },
        { label: 'B', value: 20 },
        { label: 'C', value: 30 },
      ],
    })
    expect(el.classList.contains('sui-bar-chart')).toBe(true)
    expect(el.querySelectorAll('.sui-chart-bar').length).toBe(3)
  })

  it('renders a line chart with a polyline', () => {
    const el = createElement({
      kind: 'line-chart',
      data: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    })
    expect(el.querySelector('polyline')).not.toBeNull()
  })

  it('renders an area chart with both polyline and path', () => {
    const el = createElement({
      kind: 'area-chart',
      data: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    })
    expect(el.querySelector('polyline')).not.toBeNull()
    expect(el.querySelector('path')).not.toBeNull()
  })

  it('renders a pie chart with one slice per datum', () => {
    const el = createElement({
      kind: 'pie-chart',
      data: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    })
    expect(el.querySelectorAll('path').length).toBe(2)
  })

  it('renders a sparkline as inline polyline', () => {
    const el = createElement({ kind: 'sparkline', data: [1, 2, 3, 4] })
    expect(el.classList.contains('sui-sparkline-wrap')).toBe(true)
    expect(el.querySelector('polyline')).not.toBeNull()
  })

  it('survives an empty data array (no crash, no points)', () => {
    expect(() => createElement({ kind: 'bar-chart', data: [] })).not.toThrow()
    expect(() => createElement({ kind: 'pie-chart', data: [] })).not.toThrow()
  })

  it('renders a chart title when provided', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [{ label: 'A', value: 1 }],
      title: 'Sales',
    })
    expect(el.querySelector('.sui-chart-title')?.textContent).toBe('Sales')
  })

  it('survives an empty line and area chart', () => {
    expect(() => createElement({ kind: 'line-chart', data: [] })).not.toThrow()
    expect(() => createElement({ kind: 'area-chart', data: [] })).not.toThrow()
  })
})

describe('axisScale', () => {
  it('fits a narrow band far from zero and lands on round ticks', () => {
    expect(axisScale([125, 123, 128, 126], false)).toEqual({
      lo: 122,
      hi: 128,
      ticks: [122, 124, 126, 128],
    })
  })

  it('starts at zero when the data already sits close to it', () => {
    expect(axisScale([2, 9, 12], false).ticks).toEqual([0, 5, 10, 15])
  })

  it('always holds zero when asked to, on either side', () => {
    expect(axisScale([125, 128], true).lo).toBe(0)
    expect(axisScale([-5, 10], true)).toEqual({ lo: -5, hi: 10, ticks: [-5, 0, 5, 10] })
    expect(axisScale([-8, -2], true).hi).toBe(0)
  })

  it('gives a flat series room on both sides', () => {
    const scale = axisScale([5, 5, 5], false)
    expect(scale.lo).toBeLessThan(5)
    expect(scale.hi).toBeGreaterThan(5)
    expect(scale.lo + scale.hi).toBeCloseTo(10)
  })

  it('keeps fractional steps free of float noise', () => {
    expect(axisScale([0.1, 0.25, 0.3], false).ticks).toEqual([0, 0.1, 0.2, 0.3])
  })

  it('rounds the step to the nearest round number, so the axis ends near the data', () => {
    expect(axisScale([1920, 1750, 2100, 1840, 1990], true).ticks).toEqual([
      0, 500, 1000, 1500, 2000, 2500,
    ])
    expect(axisScale([3000, 12000], false).ticks).toEqual([0, 5000, 10000, 15000])
  })

  it('falls back to 0 to 1 with nothing to measure', () => {
    expect(axisScale([], false)).toEqual({ lo: 0, hi: 1, ticks: [0, 1] })
  })
})

describe('line chart', () => {
  it('spreads a narrow band over the whole plot', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC })
    // 122 to 128 on a 0 to 100 box, y down: 125 is the middle, 128 the top.
    expect(linePoints(el).map(([, y]) => y)).toEqual([50, 83.33, 0, 33.33])
  })

  it('labels the value axis from the bottom up', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC })
    expect(texts(el, '.sui-chart-ytick')).toEqual(['122', '124', '126', '128'])
  })

  it('puts each point in the middle of its own band and labels it', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC })
    expect(linePoints(el).map(([x]) => x)).toEqual([12.5, 37.5, 62.5, 87.5])
    expect(texts(el, '.sui-chart-xtick')).toEqual(['12/14', '12/15', '12/16', '12/17'])
  })

  it('thins a crowded label axis and always keeps the newest label', () => {
    const data = Array.from({ length: 14 }, (_, i) => ({
      label: `12/${String(i + 14).padStart(2, '0')}`,
      value: 120 + i,
    }))
    const el = createElement({ kind: 'line-chart', data })
    const [narrow, ...wider] = labelRows(el)
    expect(narrow.labels.length).toBeLessThanOrEqual(6)
    expect(narrow.labels.length).toBeGreaterThanOrEqual(4)
    expect(narrow.labels.at(-1)).toBe('12/27')
    expect(wider.length).toBeGreaterThan(0)
    for (const row of wider) expect(row.labels.at(-1)).toBe('12/27')
  })

  it('prints every label on a wide plot that a narrow one has to thin', () => {
    const data = Array.from({ length: 6 }, (_, i) => ({ label: `Week ${i + 1}`, value: 178 + i }))
    const rows = labelRows(createElement({ kind: 'line-chart', data }))
    expect(rows).toEqual([
      {
        classes: 'sui-chart-xticks sui-chart-xticks--until-420',
        labels: ['Week 2', 'Week 4', 'Week 6'],
      },
      {
        classes: 'sui-chart-xticks sui-chart-xticks--wide sui-chart-xticks--from-420',
        labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6'],
      },
    ])
  })

  it('keeps one row of labels when a narrow plot already shows them all', () => {
    const rows = labelRows(createElement({ kind: 'line-chart', data: SYSTOLIC }))
    expect(rows.map((row) => row.classes)).toEqual(['sui-chart-xticks'])
  })

  it('adds no row for a width at which the labels would not change', () => {
    // Twelve characters a label: three fit a narrow plot and four fit the next
    // width, and nine points thin to every third either way.
    const data = Array.from({ length: 9 }, (_, i) => ({ label: `Mon 12/${i + 14}/26`, value: i }))
    const rows = labelRows(createElement({ kind: 'line-chart', data }))
    expect(rows.map((row) => row.classes)).toEqual([
      'sui-chart-xticks sui-chart-xticks--until-600',
      'sui-chart-xticks sui-chart-xticks--wide sui-chart-xticks--from-600 sui-chart-xticks--until-840',
      'sui-chart-xticks sui-chart-xticks--wide sui-chart-xticks--from-840',
    ])
    expect(rows.map((row) => row.labels.length)).toEqual([3, 5, 9])
  })

  it('has a container rule in the stylesheet for every width it plans labels for', () => {
    const data = Array.from({ length: 60 }, (_, i) => ({ label: 'A', value: i }))
    const widths = labelRows(createElement({ kind: 'line-chart', data })).flatMap((row) =>
      Array.from(row.classes.matchAll(/--from-(\d+)/g), (m) => m[1]),
    )
    expect(widths).toEqual(['420', '600', '840'])
    const css = readFileSync(`${import.meta.dirname}/styles.css`, 'utf8')
    const inCss = Array.from(css.matchAll(/\.sui-chart-xticks--from-(\d+)/g), (m) => m[1])
    expect(inCss).toEqual(widths)
    for (const width of widths) {
      const rule = new RegExp(
        `@container \\(min-width: ${width}px\\) \\{\\s*` +
          `\\.sui-chart-xticks--until-${width} \\{\\s*display: none;\\s*\\}\\s*` +
          `\\.sui-chart-xticks--from-${width} \\{\\s*display: block;\\s*\\}\\s*\\}`,
      )
      expect(css).toMatch(rule)
    }
  })

  it('carries a hover readout for every point', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC })
    expect(el.querySelectorAll('.sui-chart-hit').length).toBe(4)
    expect(el.querySelectorAll('.sui-chart-dot').length).toBe(4)
    expect(texts(el, '.sui-chart-tip-label')).toEqual(['12/14', '12/15', '12/16', '12/17'])
    expect(texts(el, '.sui-chart-tip-value')).toEqual(['125', '123', '128', '126'])
  })

  it('repeats the data as a table for readers who cannot see the plot', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC, title: 'Systolic (mmHg)' })
    const table = el.querySelector('table.sui-chart-table')
    expect(table?.querySelector('caption')?.textContent).toBe('Systolic (mmHg)')
    const rows = Array.from(table?.querySelectorAll('tbody tr') ?? []).map((tr) =>
      Array.from(tr.children).map((c) => c.textContent),
    )
    expect(rows).toEqual([
      ['12/14', '125'],
      ['12/15', '123'],
      ['12/16', '128'],
      ['12/17', '126'],
    ])
    expect(el.querySelector('.sui-chart-plot')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('drops points with no number and says so when none are left', () => {
    // The shape a model sent before the prompt named the keys.
    const wrong = [
      { date: '12/14', Systolic: 125 },
      { date: '12/15', Systolic: 123 },
    ] as unknown as { label: string; value: number }[]
    const empty = createElement({ kind: 'line-chart', data: wrong })
    expect(empty.querySelector('.sui-chart-empty')?.textContent).toBe('No data to chart')
    expect(empty.innerHTML).not.toContain('NaN')

    const mixed = createElement({
      kind: 'line-chart',
      data: [...SYSTOLIC, { label: '12/18' } as unknown as { label: string; value: number }],
    })
    expect(mixed.querySelectorAll('.sui-chart-hit').length).toBe(4)
    expect(mixed.innerHTML).not.toContain('NaN')
  })

  it('keeps the shape the spec asked for', () => {
    const el = createElement({ kind: 'line-chart', data: SYSTOLIC, width: 400, height: 100 })
    const plot = el.querySelector<HTMLElement>('.sui-chart-plot')
    expect(plot?.style.getPropertyValue('--sui-chart-ratio')).toBe('400 / 100')
    const fallback = createElement({ kind: 'line-chart', data: SYSTOLIC, width: 0, height: -3 })
    expect(
      fallback
        .querySelector<HTMLElement>('.sui-chart-plot')
        ?.style.getPropertyValue('--sui-chart-ratio'),
    ).toBe('320 / 180')
  })
})

describe('area chart', () => {
  it('fits its scale to the data the way a line chart does', () => {
    const el = createElement({ kind: 'area-chart', data: SYSTOLIC })
    expect(texts(el, '.sui-chart-ytick')).toEqual(['122', '124', '126', '128'])
    // The fill closes along the bottom of the plot.
    expect(el.querySelector('path.sui-chart-area')?.getAttribute('d')).toBe(
      'M12.5,100 L12.5,50 L37.5,83.33 L62.5,0 L87.5,33.33 L87.5,100 Z',
    )
  })
})

describe('bar chart', () => {
  it('measures every bar from zero', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [
        { label: 'A', value: 10 },
        { label: 'B', value: 20 },
        { label: 'C', value: 30 },
      ],
    })
    expect(texts(el, '.sui-chart-ytick')).toEqual(['0', '10', '20', '30'])
    const bars = Array.from(el.querySelectorAll<HTMLElement>('.sui-chart-bar'))
    expect(bars.map((b) => b.style.height)).toEqual(['33.33%', '66.67%', '100%'])
    expect(bars.map((b) => b.style.bottom)).toEqual(['0%', '0%', '0%'])
    expect(texts(el, '.sui-chart-xtick')).toEqual(['A', 'B', 'C'])
  })

  it('centers every label under its bar when all of them fit', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [
        { label: 'Normal', value: 11 },
        { label: 'Elevated', value: 29 },
        { label: 'High Stage 1', value: 31 },
      ],
    })
    const ticks = Array.from(el.querySelectorAll<HTMLElement>('.sui-chart-xtick'))
    expect(ticks.map((t) => t.style.left)).toEqual(['16.67%', '50%', '83.33%'])
    expect(ticks.some((t) => t.className.includes('--'))).toBe(false)
  })

  it('pins an outer label to the edge of the plot when it stands for several points', () => {
    const data = Array.from({ length: 14 }, (_, i) => ({ label: `12/${i + 14}`, value: i + 1 }))
    const narrow = createElement({ kind: 'bar-chart', data }).querySelector('.sui-chart-xticks')
    const ticks = Array.from(narrow?.querySelectorAll<HTMLElement>('.sui-chart-xtick') ?? [])
    expect(ticks.at(-1)?.classList.contains('sui-chart-xtick--end')).toBe(true)
    expect(ticks.at(-1)?.style.left).toBe('')
  })

  it('hangs a negative bar below the zero line', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [
        { label: 'Loss', value: -5 },
        { label: 'Gain', value: 10 },
      ],
    })
    const [loss, gain] = Array.from(el.querySelectorAll<HTMLElement>('.sui-chart-bar'))
    expect(loss.classList.contains('sui-chart-bar--negative')).toBe(true)
    expect(loss.style.top).toBe('66.67%')
    expect(loss.style.height).toBe('33.33%')
    expect(gain.style.bottom).toBe('33.33%')
    expect(gain.style.height).toBe('66.67%')
  })

  it('keeps a color the spec gave a bar', () => {
    const el = createElement({
      kind: 'bar-chart',
      data: [{ label: 'A', value: 1, color: 'rgb(1, 2, 3)' }],
    })
    expect(el.querySelector<HTMLElement>('.sui-chart-bar')?.style.backgroundColor).toBe(
      'rgb(1, 2, 3)',
    )
  })
})

describe('pie chart', () => {
  const MACROS = [
    { label: 'Protein', value: 30 },
    { label: 'Carbs', value: 45 },
    { label: 'Fat', value: 25 },
  ]

  it('names every slice in a legend, with its value and its share', () => {
    const el = createElement({ kind: 'pie-chart', data: MACROS })
    expect(texts(el, '.sui-chart-legend-label')).toEqual(['Protein', 'Carbs', 'Fat'])
    expect(texts(el, '.sui-chart-legend-value')).toEqual(['30 (30%)', '45 (45%)', '25 (25%)'])
    expect(el.querySelectorAll('.sui-chart-swatch').length).toBe(3)
  })

  it('rounds a share to one decimal', () => {
    const el = createElement({
      kind: 'pie-chart',
      data: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    })
    expect(texts(el, '.sui-chart-legend-value')).toEqual(['1 (33.3%)', '2 (66.7%)'])
  })

  it('gives a swatch the color of its slice', () => {
    const el = createElement({
      kind: 'pie-chart',
      data: [
        { label: 'A', value: 1, color: 'rgb(1, 2, 3)' },
        { label: 'B', value: 3 },
      ],
    })
    const swatches = Array.from(el.querySelectorAll<HTMLElement>('.sui-chart-swatch'))
    expect(swatches[0].style.backgroundColor).toBe('rgb(1, 2, 3)')
    expect(el.querySelectorAll('path')[0].getAttribute('fill')).toBe('rgb(1, 2, 3)')
    expect(texts(el, '.sui-chart-legend-value')).toEqual(['1 (25%)', '3 (75%)'])
  })

  it('draws a lone slice as a full circle', () => {
    const el = createElement({ kind: 'pie-chart', data: [{ label: 'All', value: 12 }] })
    const d = el.querySelector('path')?.getAttribute('d') ?? ''
    // Two half turns: one arc from a point back to itself draws nothing.
    expect(d.match(/A/g)?.length).toBe(2)
    expect(texts(el, '.sui-chart-legend-value')).toEqual(['12 (100%)'])
  })

  it('leaves out slices with nothing to show and says so when none are left', () => {
    const el = createElement({
      kind: 'pie-chart',
      data: [
        { label: 'Real', value: 4 },
        { label: 'Zero', value: 0 },
        { label: 'Negative', value: -2 },
      ],
    })
    expect(texts(el, '.sui-chart-legend-label')).toEqual(['Real'])
    expect(el.innerHTML).not.toContain('NaN')
    const none = createElement({ kind: 'pie-chart', data: [{ label: 'Zero', value: 0 }] })
    expect(none.querySelector('.sui-chart-empty')?.textContent).toBe('No data to chart')
  })
})

describe('sparkline', () => {
  it('fits its range to the data, so a narrow band is not a flat line', () => {
    const el = createElement({ kind: 'sparkline', data: [120, 125, 130], width: 80, height: 24 })
    expect(linePoints(el)).toEqual([
      [2, 22],
      [40, 12],
      [78, 2],
    ])
  })

  it('centers a flat series', () => {
    const el = createElement({ kind: 'sparkline', data: [7, 7], width: 80, height: 24 })
    expect(linePoints(el).map(([, y]) => y)).toEqual([12, 12])
  })
})
