#!/usr/bin/env bun
/**
 * Reads DESIGN.md front matter and emits src/design-tokens.css.
 * Run via `bun run tokens`. Also invoked by `build` and `playground`.
 *
 * A sub-map named `dark` under a token category holds the dark value of each
 * token of the same name, the way the DESIGN.md format groups theme modes
 * (`colors.dark.primary` is the dark `colors.primary`). Those values are
 * emitted as both `@media (prefers-color-scheme: dark)` and an opt-in
 * `.sui-theme-dark` class, never as tokens of their own.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, '..')
const SRC = join(ROOT, 'DESIGN.md')
const OUT = join(ROOT, 'src', 'design-tokens.css')

function kebab(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

// `{path.to.token}` → `var(--sui-path-to-token)`.
function resolveRef(value: string): string {
  const ref = value.match(/^\{(.+)\}$/)
  if (!ref) return value
  const path = ref[1].split('.').map(kebab).join('-')
  return `var(--sui-${path})`
}

// Biome's CSS linter prefers lowercase hex. Lower only `#RGB`/`#RRGGBB`/
// `#RRGGBBAA` tokens, never other strings.
function normalizeValue(value: string): string {
  return value.replace(/#[0-9A-Fa-f]{3,8}\b/g, (h) => h.toLowerCase())
}

// Top-level DESIGN.md keys that are NOT CSS-emitted token groups:
//   - voice: text-authoring guidance for agents, not design tokens
//   - omitted: the sections the file leaves out on purpose
//   - metadata: string scalars at the top level
const NON_TOKEN_KEYS = new Set(['voice', 'omitted', 'version', 'name', 'description'])

// Theme modes. A sub-map with one of these names, directly under a token
// category, overrides the tokens beside it when that theme is on.
export const THEME_GROUPS = ['dark']

type TokenMap = Record<string, unknown>

function isMap(value: unknown): value is TokenMap {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The CSS variables for the base theme, or for one theme mode when `theme` is
 * given. A theme's variables carry the same names as the base ones.
 */
function collectVars(source: TokenMap, theme?: string): string[] {
  const out: string[] = []
  function emit(obj: TokenMap, prefix: string, skip: readonly string[] = []): void {
    for (const [rawKey, rawVal] of Object.entries(obj)) {
      const key = kebab(rawKey)
      const varName = `--sui-${prefix}-${key}`
      if (typeof rawVal === 'string') {
        out.push(`${varName}: ${normalizeValue(resolveRef(rawVal))};`)
      } else if (typeof rawVal === 'number') {
        out.push(`${varName}: ${rawVal};`)
      } else if (isMap(rawVal) && !skip.includes(rawKey)) {
        emit(rawVal, `${prefix}-${key}`)
      }
    }
  }
  for (const [group, section] of Object.entries(source)) {
    if (NON_TOKEN_KEYS.has(group) || !isMap(section)) continue
    if (!theme) emit(section, kebab(group), THEME_GROUPS)
    else if (isMap(section[theme])) emit(section[theme], kebab(group))
  }
  return out
}

/** The YAML front matter of DESIGN.md. */
export function readTokens(): TokenMap {
  const file = readFileSync(SRC, 'utf8')
  const match = file.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match) {
    throw new Error('[design-to-css] DESIGN.md: missing YAML front matter')
  }
  return parseYaml(match[1]) as TokenMap
}

export function generate(): string {
  const tokens = readTokens()

  const lines: string[] = [
    '/* AUTO-GENERATED from DESIGN.md — do not edit by hand.',
    ' * Run `bun run tokens` to regenerate after changing DESIGN.md. */',
  ]
  lines.push(':root {', ...collectVars(tokens).map((v) => `  ${v}`), '}')

  for (const theme of THEME_GROUPS) {
    const themeVars = collectVars(tokens, theme)
    if (themeVars.length === 0) continue
    lines.push('', `.sui-theme-${theme} {`, ...themeVars.map((v) => `  ${v}`), '}')
    if (theme === 'dark') {
      lines.push(
        '',
        '@media (prefers-color-scheme: dark) {',
        '  :root:not(.sui-theme-light) {',
        ...themeVars.map((v) => `    ${v}`),
        '  }',
        '}',
      )
    }
  }

  lines.push('')
  return lines.join('\n')
}

// Only run the CLI side when invoked directly (bun scripts/design-to-css.ts),
// not when imported from tests.
if (import.meta.main) {
  try {
    writeFileSync(OUT, generate())
    console.log(`[design-to-css] wrote ${OUT}`)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
