import { register } from './registry'
import { CHART_SCHEMAS } from './spec-schemas'
import type { AnySpec, Renderer } from './types'

export type ChartDatum = { label: string; value: number; color?: string }

export type BarChartSpec = {
  kind: 'bar-chart'
  data: ChartDatum[]
  width?: number
  height?: number
  title?: string
}

export type LineChartSpec = {
  kind: 'line-chart'
  data: ChartDatum[]
  width?: number
  height?: number
  title?: string
}

export type AreaChartSpec = {
  kind: 'area-chart'
  data: ChartDatum[]
  width?: number
  height?: number
  title?: string
}

export type PieChartSpec = {
  kind: 'pie-chart'
  data: ChartDatum[]
  width?: number
  height?: number
  title?: string
}

export type SparklineSpec = {
  kind: 'sparkline'
  data: number[]
  width?: number
  height?: number
  color?: string
}

const SVG_NS = 'http://www.w3.org/2000/svg'
const DEFAULT_PALETTE = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#ef4444',
  '#84cc16',
]

function svg(width: number, height: number, classes: string): SVGSVGElement {
  const el = document.createElementNS(SVG_NS, 'svg')
  el.setAttribute('viewBox', `0 0 ${width} ${height}`)
  el.setAttribute('width', String(width))
  el.setAttribute('height', String(height))
  el.setAttribute('class', classes)
  el.setAttribute('preserveAspectRatio', 'none')
  return el
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K]
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v))
  }
  return el
}

function html<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function chartFrame(spec: { title?: string }, classes: string): HTMLElement {
  const fig = document.createElement('figure')
  fig.className = `sui-chart ${classes}`.trim()
  if (spec.title) {
    const cap = document.createElement('figcaption')
    cap.className = 'sui-chart-title'
    cap.textContent = spec.title
    fig.appendChild(cap)
  }
  return fig
}

/** At most two decimals and no trailing zeros: how every coordinate and percentage is written. */
function num(n: number): string {
  return String(Math.round(n * 100) / 100)
}

/** Drops the float noise that multiplying a step leaves behind (0.30000000000000004). */
function clean(n: number): number {
  return Number(n.toPrecision(12))
}

export type AxisScale = {
  /** The value at the bottom of the plot. */
  lo: number
  /** The value at the top of the plot. */
  hi: number
  /** Evenly spaced round values from `lo` to `hi`, both included. */
  ticks: number[]
}

/** How many gaps between ticks to aim for. Rounding the step lands on three to six. */
const TARGET_INTERVALS = 3

/**
 * A scale that does not have to hold zero still starts there when the smallest
 * value is within this share of the largest. Steps of 3,000 to 12,000 read
 * better from zero; blood pressure of 123 to 128 does not.
 */
const ZERO_PULL = 0.4

/**
 * The round step (1, 2 or 5 times a power of ten) nearest to `rough`, where
 * nearest is by ratio. Always rounding up instead gave 1,750 to 2,100 calories
 * an axis to 3,000.
 */
function niceStep(rough: number): number {
  const base = 10 ** Math.floor(Math.log10(rough))
  const f = rough / base
  return (f >= Math.sqrt(50) ? 10 : f >= Math.sqrt(10) ? 5 : f >= Math.SQRT2 ? 2 : 1) * base
}

/**
 * The value axis for a set of numbers: round ticks that cover every value.
 * `includeZero` is for marks measured from zero, such as bars. Without it the
 * scale fits the data, so a narrow band far from zero fills the plot.
 */
export function axisScale(values: number[], includeZero: boolean): AxisScale {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const v of values) {
    if (!Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min > max) return { lo: 0, hi: 1, ticks: [0, 1] }

  if (includeZero || (min > 0 && min <= max * ZERO_PULL)) min = Math.min(0, min)
  if (includeZero || (max < 0 && max >= min * ZERO_PULL)) max = Math.max(0, max)
  if (min === max) {
    if (min === 0) {
      max = 1
    } else {
      const room = Math.abs(min) * 0.05
      min -= room
      max += room
    }
  }

  const step = niceStep((max - min) / TARGET_INTERVALS)
  const epsilon = 1e-9
  const lo = clean(Math.floor(min / step + epsilon) * step)
  const hi = clean(Math.ceil(max / step - epsilon) * step)
  const count = Math.round((hi - lo) / step)
  const ticks = Array.from({ length: count + 1 }, (_, i) => clean(lo + i * step))
  return { lo, hi, ticks }
}

/** The fewest decimals that print the tick step exactly: 0 for 20, 1 for 0.5, 2 for 0.25. */
function decimalsFor(step: number): number {
  for (let digits = 0; digits < 6; digits++) {
    const scaled = step * 10 ** digits
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return digits
  }
  return 6
}

function tickFormatter(scale: AxisScale): (value: number) => string {
  const step = scale.ticks.length > 1 ? scale.ticks[1] - scale.ticks[0] : 1
  const digits = decimalsFor(step)
  const large = Math.max(Math.abs(scale.lo), Math.abs(scale.hi)) >= 10_000
  const format = new Intl.NumberFormat(
    undefined,
    large
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits },
  )
  return (value) => format.format(value)
}

const valueFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

type Point = { label: string; value: number; color?: string }

/**
 * The points that can be drawn. A point with no number is dropped, because one
 * `undefined` used to turn every coordinate into NaN and leave an empty box.
 */
function drawablePoints(data: ChartDatum[] | undefined): Point[] {
  const points: Point[] = []
  for (const datum of Array.isArray(data) ? data : []) {
    if (datum === null || typeof datum !== 'object') continue
    const raw: unknown = datum.value
    const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    points.push({
      label: datum.label == null ? '' : String(datum.label),
      value,
      color: typeof datum.color === 'string' ? datum.color : undefined,
    })
  }
  return points
}

/**
 * Plot widths (CSS px) the label axis is planned for. The first is a phone in
 * portrait and is what a chart shows by default. Each of the others has an
 * @container rule in styles.css under the same number, and a test holds the
 * two lists together.
 */
const LABEL_PLOT_WIDTHS = [280, 420, 600, 840]
/** The most labels the narrowest plot prints. Wider plots get more in proportion. */
const NARROW_LABEL_LIMIT = 8
/** Rough width of one character of an axis label, and the gap between two labels. */
const LABEL_CHAR_PX = 6.5
const LABEL_GAP_PX = 14

/**
 * How many points one printed label stands for on a plot of the given width.
 * The cadence is counted back from the last point, because on a series over
 * time the newest label is the one a reader looks for.
 */
function labelCadence(labels: string[], plotPx: number): number {
  const longest = labels.reduce((most, label) => Math.max(most, label.length), 1)
  const fits = Math.floor(plotPx / (longest * LABEL_CHAR_PX + LABEL_GAP_PX))
  const limit = Math.round((NARROW_LABEL_LIMIT * plotPx) / LABEL_PLOT_WIDTHS[0])
  const room = Math.min(limit, Math.max(2, fits))
  return labels.length <= room ? 1 : Math.ceil(labels.length / room)
}

type LabelRow = { from: number; until?: number; every: number }

/**
 * The rows of labels a chart carries. A renderer cannot see how wide its plot
 * will be, so it prints one row for the narrowest plot and another for each
 * wider plot that has room for more labels, and the stylesheet shows the row
 * that fits. A row runs from its own width up to the next row's.
 */
function labelRows(labels: string[]): LabelRow[] {
  const rows: LabelRow[] = []
  for (const width of LABEL_PLOT_WIDTHS) {
    const every = labelCadence(labels, width)
    const last = rows.at(-1)
    if (last?.every === every) continue
    if (last) last.until = width
    rows.push({ from: width, every })
  }
  return rows
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

type CartesianSpec = { data: ChartDatum[]; width?: number; height?: number; title?: string }
type Mark = 'bar' | 'line' | 'area'

let areaFillCount = 0

/**
 * Bar, line and area charts share one frame: a value axis, a label axis, a
 * plot and a hidden table. The plot stretches to its container, so only the
 * line and the gridlines are SVG. Text, bars, dots and readouts are HTML placed
 * by percentage, which keeps type and corner radii at their own size at any
 * width.
 */
function renderCartesian(spec: CartesianSpec, classes: string, mark: Mark): HTMLElement {
  const fig = chartFrame(spec, classes)
  const points = drawablePoints(spec.data)
  if (points.length === 0) {
    fig.appendChild(html('p', 'sui-chart-empty', 'No data to chart'))
    return fig
  }

  const scale = axisScale(
    points.map((p) => p.value),
    mark === 'bar',
  )
  const span = scale.hi - scale.lo
  /** Share of the plot height below a value, 0 at the bottom and 100 at the top. */
  const rise = (value: number) => ((value - scale.lo) / span) * 100
  const band = 100 / points.length
  const center = (index: number) => (index + 0.5) * band
  // Marks are measured from zero when the scale holds it, and from the bottom of the plot otherwise.
  const base = scale.lo <= 0 && scale.hi >= 0 ? 0 : scale.lo
  const formatTick = tickFormatter(scale)

  const body = html('div', 'sui-chart-body')

  const valueAxis = html('div', 'sui-chart-yaxis')
  valueAxis.setAttribute('aria-hidden', 'true')
  for (const tick of scale.ticks) {
    valueAxis.appendChild(html('span', 'sui-chart-ytick', formatTick(tick)))
  }

  const plot = html('div', 'sui-chart-plot')
  plot.setAttribute('aria-hidden', 'true')
  plot.style.setProperty(
    '--sui-chart-ratio',
    `${positive(spec.width, 320)} / ${positive(spec.height, 180)}`,
  )
  // Few enough points that each one gets a marker without hovering.
  if (mark !== 'bar' && points.length <= 12) plot.classList.add('sui-chart-plot--marked')

  const canvas = document.createElementNS(SVG_NS, 'svg')
  canvas.setAttribute('class', 'sui-chart-canvas')
  canvas.setAttribute('viewBox', '0 0 100 100')
  canvas.setAttribute('preserveAspectRatio', 'none')
  for (const tick of scale.ticks) {
    const y = num(100 - rise(tick))
    canvas.appendChild(
      svgEl('line', {
        class: tick === base ? 'sui-chart-grid sui-chart-grid--base' : 'sui-chart-grid',
        x1: 0,
        x2: 100,
        y1: y,
        y2: y,
        'vector-effect': 'non-scaling-stroke',
      }),
    )
  }
  if (mark !== 'bar') {
    const coords = points.map((p, i) => `${num(center(i))},${num(100 - rise(p.value))}`)
    if (mark === 'area') {
      const fillId = `sui-chart-fill-${++areaFillCount}`
      const gradient = svgEl('linearGradient', { id: fillId, x1: 0, y1: 0, x2: 0, y2: 1 })
      gradient.appendChild(svgEl('stop', { class: 'sui-chart-fill-top', offset: 0 }))
      gradient.appendChild(svgEl('stop', { class: 'sui-chart-fill-bottom', offset: 1 }))
      const defs = svgEl('defs', {})
      defs.appendChild(gradient)
      canvas.appendChild(defs)
      const floor = num(100 - rise(base))
      const last = num(center(points.length - 1))
      canvas.appendChild(
        svgEl('path', {
          class: 'sui-chart-area',
          d: `M${num(center(0))},${floor} L${coords.join(' L')} L${last},${floor} Z`,
          fill: `url(#${fillId})`,
        }),
      )
    }
    canvas.appendChild(
      svgEl('polyline', {
        class: 'sui-chart-line',
        points: coords.join(' '),
        fill: 'none',
        'vector-effect': 'non-scaling-stroke',
      }),
    )
  }
  plot.appendChild(canvas)

  const table = html('table', 'sui-chart-table')
  if (spec.title) table.appendChild(html('caption', '', spec.title))
  const head = html('tr', '')
  for (const name of ['Label', 'Value']) {
    const cell = html('th', '', name)
    cell.scope = 'col'
    head.appendChild(cell)
  }
  const thead = html('thead', '')
  thead.appendChild(head)
  const tbody = html('tbody', '')
  table.append(thead, tbody)

  points.forEach((point, i) => {
    const readout = valueFormat.format(point.value)
    // Where the mark ends, measured down from the top of the plot.
    const top = 100 - rise(point.value)

    const hit = html('div', 'sui-chart-hit')
    hit.style.left = `${num(i * band)}%`
    hit.style.width = `${num(band)}%`
    // Focusable by touch and click, so a tap opens the readout, but not a tab stop.
    hit.tabIndex = -1

    if (mark === 'bar') {
      const bar = html('div', 'sui-chart-bar')
      const zero = rise(0)
      if (point.value < 0) {
        bar.classList.add('sui-chart-bar--negative')
        bar.style.top = `${num(100 - zero)}%`
        bar.style.height = `${num(zero - rise(point.value))}%`
      } else {
        bar.style.bottom = `${num(zero)}%`
        bar.style.height = `${num(rise(point.value) - zero)}%`
      }
      // backgroundColor, not background: it takes a color and nothing else, so a
      // spec cannot make the page load a url() through it.
      bar.style.backgroundColor = point.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]
      hit.appendChild(bar)
    } else {
      const dot = html('span', 'sui-chart-dot')
      dot.style.top = `${num(top)}%`
      hit.appendChild(dot)
    }

    const tip = html('span', 'sui-chart-tip')
    tip.style.top = `${num(top)}%`
    if (top < 30) tip.classList.add('sui-chart-tip--below')
    if (center(i) < 30) tip.classList.add('sui-chart-tip--start')
    else if (center(i) > 70) tip.classList.add('sui-chart-tip--end')
    tip.append(
      html('span', 'sui-chart-tip-label', point.label),
      html('span', 'sui-chart-tip-value', readout),
    )
    hit.appendChild(tip)
    plot.appendChild(hit)

    const row = html('tr', '')
    const name = html('th', '', point.label)
    name.scope = 'row'
    row.append(name, html('td', '', readout))
    tbody.appendChild(row)
  })

  const labelAxis = html('div', 'sui-chart-xaxis')
  labelAxis.setAttribute('aria-hidden', 'true')
  const narrowest = LABEL_PLOT_WIDTHS[0]
  for (const { from, until, every } of labelRows(points.map((p) => p.label))) {
    const row = html('div', 'sui-chart-xticks')
    if (from > narrowest)
      row.classList.add('sui-chart-xticks--wide', `sui-chart-xticks--from-${from}`)
    if (until) row.classList.add(`sui-chart-xticks--until-${until}`)
    // A label may be as wide as the bands it stands for. Past that it is cut with an ellipsis.
    const widest = band * every
    const ticks: HTMLElement[] = []
    for (let i = points.length - 1; i >= 0; i -= every) {
      const label = points[i].label
      const tick = html('span', 'sui-chart-xtick', label)
      tick.title = label
      tick.style.maxWidth = `${num(widest)}%`
      // The slack is for float error: three bands of 33.33 must not count as past the edge.
      if (center(i) - widest / 2 < -0.01) {
        tick.classList.add('sui-chart-xtick--start')
      } else if (center(i) + widest / 2 > 100.01) {
        tick.classList.add('sui-chart-xtick--end')
      } else {
        tick.style.left = `${num(center(i))}%`
      }
      ticks.unshift(tick)
    }
    row.append(...ticks)
    labelAxis.appendChild(row)
  }

  body.append(valueAxis, plot, labelAxis)
  fig.append(body, table)
  return fig
}

const renderBarChart: Renderer<BarChartSpec> = (spec) =>
  renderCartesian(spec, 'sui-bar-chart', 'bar')

const renderLineChart: Renderer<LineChartSpec> = (spec) =>
  renderCartesian(spec, 'sui-line-chart', 'line')

const renderAreaChart: Renderer<AreaChartSpec> = (spec) =>
  renderCartesian(spec, 'sui-area-chart', 'area')

const renderPieChart: Renderer<PieChartSpec> = (spec) => {
  const w = positive(spec.width, 200)
  const h = positive(spec.height, 200)
  const fig = chartFrame(spec, 'sui-pie-chart')
  // A slice needs a share of the whole, so zero and negative values have none to draw.
  const slices = drawablePoints(spec.data).filter((p) => p.value > 0)
  if (slices.length === 0) {
    fig.appendChild(html('p', 'sui-chart-empty', 'No data to chart'))
    return fig
  }

  const root = svg(w, h, 'sui-chart-svg')
  // The legend says everything the slices do, in text.
  root.setAttribute('aria-hidden', 'true')
  const legend = html('ul', 'sui-chart-legend')
  const total = slices.reduce((sum, p) => sum + p.value, 0)
  const cx = w / 2
  const cy = h / 2
  const r = Math.min(w, h) / 2 - 4
  const at = (angle: number) =>
    `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`
  let acc = -Math.PI / 2
  slices.forEach((point, i) => {
    const angle = (point.value / total) * Math.PI * 2
    const start = acc
    const end = acc + angle
    acc = end
    const color = point.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]
    const share = `${Math.round((point.value / total) * 1000) / 10}%`
    const readout = `${valueFormat.format(point.value)} (${share})`
    // One arc from a point back to itself draws nothing, so a lone slice is two half turns.
    const d =
      slices.length === 1
        ? `M${at(start)} A${r},${r} 0 1 1 ${at(start + Math.PI)} A${r},${r} 0 1 1 ${at(start)} Z`
        : `M${cx},${cy} L${at(start)} A${r},${r} 0 ${angle > Math.PI ? 1 : 0} 1 ${at(end)} Z`
    const slice = svgEl('path', {
      class: 'sui-chart-slice',
      d,
      fill: color,
      'vector-effect': 'non-scaling-stroke',
    })
    const title = svgEl('title', {})
    title.textContent = `${point.label}: ${readout}`
    slice.appendChild(title)
    root.appendChild(slice)

    const item = html('li', 'sui-chart-legend-item')
    const swatch = html('span', 'sui-chart-swatch')
    swatch.style.backgroundColor = color
    item.append(
      swatch,
      html('span', 'sui-chart-legend-label', point.label),
      html('span', 'sui-chart-legend-value', readout),
    )
    legend.appendChild(item)
  })

  const body = html('div', 'sui-chart-pie')
  body.append(root, legend)
  fig.appendChild(body)
  return fig
}

/**
 * A sparkline has no axis, so its only job is the shape of the series. It runs
 * from the lowest value to the highest. Measured from zero, weight or blood
 * pressure would be a flat line.
 */
function sparkPoints(values: number[], w: number, h: number, padding: number): string {
  const finite = values.filter((v) => typeof v === 'number' && Number.isFinite(v))
  if (finite.length === 0) return ''
  let min = finite[0]
  let max = finite[0]
  for (const v of finite) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const innerW = w - padding * 2
  const innerH = h - padding * 2
  const stepX = finite.length > 1 ? innerW / (finite.length - 1) : 0
  return finite
    .map((v, i) => {
      const y = max === min ? h / 2 : padding + innerH - ((v - min) / (max - min)) * innerH
      return `${num(padding + i * stepX)},${num(y)}`
    })
    .join(' ')
}

const renderSparkline: Renderer<SparklineSpec> = (spec) => {
  const w = spec.width ?? 80
  const h = spec.height ?? 24
  const root = svg(w, h, 'sui-sparkline')
  const points = sparkPoints(spec.data ?? [], w, h, 2)
  if (points) {
    const line = svgEl('polyline', {
      points,
      fill: 'none',
      stroke: spec.color ?? DEFAULT_PALETTE[0],
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    })
    root.appendChild(line)
  }
  const wrapper = document.createElement('span')
  wrapper.className = 'sui-sparkline-wrap'
  wrapper.appendChild(root)
  return wrapper
}

export const chartRenderers = {
  'bar-chart': renderBarChart as Renderer<AnySpec>,
  'line-chart': renderLineChart as Renderer<AnySpec>,
  'area-chart': renderAreaChart as Renderer<AnySpec>,
  'pie-chart': renderPieChart as Renderer<AnySpec>,
  sparkline: renderSparkline as Renderer<AnySpec>,
} as const

export const CHART_KINDS = Object.keys(chartRenderers) as Array<keyof typeof chartRenderers>

for (const kind of CHART_KINDS) {
  register(kind, chartRenderers[kind], CHART_SCHEMAS[kind])
}
