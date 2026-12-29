/**
 * Sets aside the linter's "defined but never referenced" warning for a theme
 * value whose base token is in use.
 *
 * The DESIGN.md linter counts `colors.dark.primary` as a token of its own and
 * warns unless a component names it. Here a dark value is never named:
 * `bun run tokens` writes it over the variable of the token beside it, so it
 * is in use whenever that token is. A dark value with no token beside it, or
 * beside one that is itself unused, keeps its warning.
 */
import { THEME_GROUPS } from './design-to-css'

export type Finding = {
  severity: 'error' | 'warning' | 'info'
  path?: string
  message: string
  rule?: string
}

const UNUSED_TOKEN_RULE = 'orphaned-tokens'

function has(tokens: unknown, path: string[]): boolean {
  let at = tokens
  for (const key of path) {
    if (at === null || typeof at !== 'object' || !(key in at)) return false
    at = (at as Record<string, unknown>)[key]
  }
  return true
}

export function withoutThemeOrphans(
  findings: Finding[],
  tokens: unknown,
): { kept: Finding[]; setAside: Finding[] } {
  const unused = new Set(findings.filter((f) => f.rule === UNUSED_TOKEN_RULE).map((f) => f.path))
  const kept: Finding[] = []
  const setAside: Finding[] = []
  for (const finding of findings) {
    const [category, group, ...name] = finding.path?.split('.') ?? []
    const base = [category, ...name]
    const covered =
      finding.rule === UNUSED_TOKEN_RULE &&
      name.length > 0 &&
      THEME_GROUPS.includes(group) &&
      has(tokens, base) &&
      !unused.has(base.join('.'))
    if (covered) setAside.push(finding)
    else kept.push(finding)
  }
  return { kept, setAside }
}
