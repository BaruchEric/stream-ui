import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readTokens } from './design-to-css'

// The status colors are also text colors. A KPI delta wears success or error,
// and a badge wears its own color on a tint of that color. Small text needs a
// contrast ratio of 4.5:1 (WCAG 1.4.3), and both of these are small text.
//
// A link is its color on the page, and a button label is its color on the
// button's fill, which changes under the pointer and the focus.
//
// The library does not know the host's colors, so the checks use one plain
// light page, one plain dark page, and the two stages the playground draws
// on. A host with unusual colors overrides the tokens and owns its own
// contrast.

type Rgb = [number, number, number]

const MIN_TEXT_CONTRAST = 4.5
const PAGES = [
  { name: 'a white page', theme: 'light', surface: '#ffffff', ink: '#1f2937' },
  { name: 'the playground paper', theme: 'light', surface: '#fbf8ef', ink: '#1c1b18' },
  { name: 'a dark page', theme: 'dark', surface: '#1e1e1e', ink: '#e5e7eb' },
  { name: 'the playground ink', theme: 'dark', surface: '#0c0f15', ink: '#ece4d2' },
] as const
const STATUS = ['success', 'warning', 'error'] as const
/** A button's label on its fill, at rest and under the pointer or the focus. */
const BUTTONS = [
  { name: 'primary', text: 'on-primary', fills: ['primary', 'primary-hover'] },
  { name: 'danger', text: 'on-error', fills: ['error', 'error-hover'] },
] as const
/** `.sui-kpi` paints its card with this share of the text color. */
const CARD_INK_SHARE = 0.04

function rgb(hex: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!match) throw new Error(`not a six-digit hex color: ${hex}`)
  return [
    Number.parseInt(match[1], 16),
    Number.parseInt(match[2], 16),
    Number.parseInt(match[3], 16),
  ]
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `color-mix(in srgb, top share, under)` for opaque colors. */
function mix(top: Rgb, under: Rgb, share: number): Rgb {
  return [0, 1, 2].map((i) => top[i] * share + under[i] * (1 - share)) as Rgb
}

function colorsFor(theme: 'light' | 'dark'): Record<string, string> {
  const colors = readTokens().colors as Record<string, unknown>
  const source = theme === 'dark' ? (colors.dark as Record<string, unknown>) : colors
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === 'string') out[name] = value
  }
  return out
}

/** The tint and text shares `.sui-badge-<name>` mixes its status color at. */
function badgeShares(name: string): { tint: number; text: number } {
  const here = dirname(fileURLToPath(import.meta.url))
  const css = readFileSync(join(here, '..', 'src', 'styles.css'), 'utf8')
  const token = `var\\(--sui-colors-${name}, rgb\\([^)]*\\)\\)`
  const rule = new RegExp(
    `\\.sui-badge-${name} \\{\\s*` +
      `background: color-mix\\(in srgb, ${token} (\\d+)%, transparent\\);\\s*` +
      `color: color-mix\\(in srgb, ${token} (\\d+)%, currentColor\\);`,
  ).exec(css)
  if (!rule) {
    throw new Error(`.sui-badge-${name} does not mix its text toward the text color`)
  }
  return { tint: Number(rule[1]) / 100, text: Number(rule[2]) / 100 }
}

describe.each(PAGES)('status colors as text on $name', ({ theme, surface, ink }) => {
  const page = { surface: rgb(surface), ink: rgb(ink) }
  const card = mix(page.ink, page.surface, CARD_INK_SHARE)
  const colors = colorsFor(theme)

  it.each(STATUS)('%s reads on the page and on a KPI card', (name) => {
    const color = rgb(colors[name])
    expect(contrast(color, page.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    expect(contrast(color, card)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
  })

  it.each(STATUS)('the %s badge reads on its own tint', (name) => {
    const color = rgb(colors[name])
    const shares = badgeShares(name)
    const text = mix(color, page.ink, shares.text)
    for (const under of [page.surface, card]) {
      const tint = mix(color, under, shares.tint)
      expect(contrast(text, tint)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })
})

describe.each(PAGES)('link text on $name', ({ theme, surface }) => {
  const colors = colorsFor(theme)

  it.each(['link', 'link-hover'])('%s reads on the page', (name) => {
    expect(contrast(rgb(colors[name]), rgb(surface))).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
  })
})

describe.each(['light', 'dark'] as const)('button labels in the %s theme', (theme) => {
  const colors = colorsFor(theme)

  it.each(BUTTONS)('the $name label reads on its fill', ({ text, fills }) => {
    for (const fill of fills) {
      expect(colors[fill], fill).toBeDefined()
      expect(contrast(rgb(colors[text]), rgb(colors[fill])), fill).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      )
    }
  })
})
