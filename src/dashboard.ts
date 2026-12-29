import { listOf, recordsOf } from './lenient'
import { createElement, register } from './registry'
import { DASHBOARD_SCHEMAS } from './spec-schemas'
import type { AnySpec, Renderer } from './types'

export type KpiSpec = {
  kind: 'kpi'
  label: string
  value: string | number
  delta?: number
  deltaLabel?: string
  trend?: 'up' | 'down' | 'flat'
}

export type MetricSpec = {
  kind: 'metric'
  label: string
  value: string | number
  unit?: string
  hint?: string
}

export type StatGridSpec = {
  kind: 'stat-grid'
  items: Array<{
    label: string
    value: string | number
    delta?: number
    deltaLabel?: string
  }>
  columns?: number
}

export type DashboardSpec = {
  kind: 'dashboard'
  title?: string
  rows: Array<{
    title?: string
    items: AnySpec[]
    columns?: number
  }>
}

// The most columns a grid may use: the spec's count when it is a whole number
// above zero, otherwise one per item up to four. The renderer cannot see how
// wide the grid will be, so it hands this limit to the stylesheet, which uses
// fewer columns when they would be too narrow to read.
function columnLimit(requested: number | undefined, itemCount: number): number {
  const asked = Math.floor(Number(requested))
  if (asked >= 1) return asked
  return Math.min(4, Math.max(1, itemCount))
}

function inferTrend(delta: number | undefined, explicit: KpiSpec['trend']): 'up' | 'down' | 'flat' {
  if (explicit) return explicit
  if (delta === undefined) return 'flat'
  if (delta > 0) return 'up'
  if (delta < 0) return 'down'
  return 'flat'
}

function formatDelta(delta: number, label?: string): string {
  const sign = delta > 0 ? '+' : ''
  const formatted = Number.isInteger(delta) ? `${delta}` : delta.toFixed(2)
  return label ? `${sign}${formatted} ${label}` : `${sign}${formatted}`
}

const renderKpi: Renderer<KpiSpec> = (spec) => {
  const trend = inferTrend(spec.delta, spec.trend)
  const root = document.createElement('article')
  root.className = `sui-kpi sui-kpi-${trend}`
  const label = document.createElement('div')
  label.className = 'sui-kpi-label'
  label.textContent = spec.label
  const value = document.createElement('div')
  value.className = 'sui-kpi-value'
  value.textContent = String(spec.value)
  root.appendChild(label)
  root.appendChild(value)
  if (spec.delta !== undefined) {
    const delta = document.createElement('div')
    delta.className = `sui-kpi-delta sui-kpi-delta-${trend}`
    delta.textContent = formatDelta(spec.delta, spec.deltaLabel)
    root.appendChild(delta)
  }
  return root
}

const renderMetric: Renderer<MetricSpec> = (spec) => {
  const root = document.createElement('article')
  root.className = 'sui-metric'
  const label = document.createElement('div')
  label.className = 'sui-metric-label'
  label.textContent = spec.label
  const value = document.createElement('div')
  value.className = 'sui-metric-value'
  value.textContent = spec.unit ? `${spec.value} ${spec.unit}` : String(spec.value)
  root.appendChild(label)
  root.appendChild(value)
  if (spec.hint) {
    const hint = document.createElement('div')
    hint.className = 'sui-metric-hint'
    hint.textContent = spec.hint
    root.appendChild(hint)
  }
  return root
}

const renderStatGrid: Renderer<StatGridSpec> = (spec) => {
  const root = document.createElement('div')
  root.className = 'sui-stat-grid'
  const items = recordsOf(spec.items)
  root.style.setProperty('--sui-grid-columns', String(columnLimit(spec.columns, items.length)))
  for (const item of items) {
    const cell = renderKpi({
      kind: 'kpi',
      label: item.label,
      value: item.value,
      ...(item.delta !== undefined ? { delta: item.delta } : {}),
      ...(item.deltaLabel !== undefined ? { deltaLabel: item.deltaLabel } : {}),
    })
    cell.classList.add('sui-stat-grid-cell')
    root.appendChild(cell)
  }
  return root
}

const renderDashboard: Renderer<DashboardSpec> = (spec, onAction) => {
  const root = document.createElement('section')
  root.className = 'sui-dashboard'
  if (spec.title) {
    const h = document.createElement('h2')
    h.className = 'sui-dashboard-title'
    h.textContent = spec.title
    root.appendChild(h)
  }
  for (const row of recordsOf(spec.rows)) {
    const rowEl = document.createElement('div')
    rowEl.className = 'sui-dashboard-row'
    if (row.title) {
      const rh = document.createElement('h3')
      rh.className = 'sui-dashboard-row-title'
      rh.textContent = row.title
      rowEl.appendChild(rh)
    }
    const grid = document.createElement('div')
    grid.className = 'sui-dashboard-grid'
    const items = listOf(row.items)
    grid.style.setProperty('--sui-grid-columns', String(columnLimit(row.columns, items.length)))
    for (const item of items) {
      grid.appendChild(createElement(item, onAction))
    }
    rowEl.appendChild(grid)
    root.appendChild(rowEl)
  }
  return root
}

export const dashboardRenderers = {
  kpi: renderKpi as Renderer<AnySpec>,
  metric: renderMetric as Renderer<AnySpec>,
  'stat-grid': renderStatGrid as Renderer<AnySpec>,
  dashboard: renderDashboard as Renderer<AnySpec>,
} as const

export const DASHBOARD_KINDS = Object.keys(dashboardRenderers) as Array<
  keyof typeof dashboardRenderers
>

for (const kind of DASHBOARD_KINDS) {
  register(kind, dashboardRenderers[kind], DASHBOARD_SCHEMAS[kind])
}
