#!/usr/bin/env bun
/**
 * Runs @google/design.md lint on DESIGN.md, prints a readable summary,
 * and exits non-zero when errors OR warnings are present.
 *
 * The baseline is no errors and no warnings, so any new warning is a
 * regression: an unused token, failing WCAG contrast and so on. One kind is
 * set aside, the unused-token warning on a dark value whose light token is in
 * use (see design-lint-filter.ts). If another warning becomes intentional,
 * fix the root cause or relax this script.
 */
import { spawnSync } from 'node:child_process'
import { type Finding, withoutThemeOrphans } from './design-lint-filter'
import { readTokens } from './design-to-css'

type Report = {
  findings: Finding[]
  summary: { errors: number; warnings: number; infos: number }
}

// Pinned on purpose. With @latest, a linter release that added a motion schema
// and a check on unknown token maps turned a clean DESIGN.md into six warnings
// and failed CI on a commit that never touched the file. Move the pin and
// DESIGN.md together.
const DESIGN_MD_CLI = '@google/design.md@0.5.0'

const r = spawnSync('bunx', [DESIGN_MD_CLI, 'lint', '--format=json', 'DESIGN.md'], {
  encoding: 'utf8',
  stdio: ['inherit', 'pipe', 'pipe'],
})
if (r.error) {
  console.error('[lint:design] failed to spawn:', r.error.message)
  process.exit(2)
}

// The CLI writes progress text to stdout before the JSON report. Scan for the
// last balanced top-level `{…}` — more robust than substring heuristics when
// progress lines contain braces or the JSON starts at column 0.
function extractLastJson(raw: string): string | null {
  let last: string | null = null
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (inString) {
      if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') {
      if (depth === 0) start = i
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0 && start >= 0) {
        last = raw.slice(start, i + 1)
        start = -1
      }
    }
  }
  return last
}

const raw = r.stdout.toString()
const jsonText = extractLastJson(raw)
let report: Report
try {
  if (!jsonText) throw new Error('no JSON object found')
  report = JSON.parse(jsonText) as Report
} catch {
  console.error('[lint:design] could not parse lint output:')
  console.error(raw)
  process.exit(2)
}

const { kept: findings, setAside } = withoutThemeOrphans(report.findings, readTokens())
const byKind = { error: [] as Finding[], warning: [] as Finding[], info: [] as Finding[] }
for (const f of findings) byKind[f.severity]?.push(f)

const fmt = (f: Finding) => `  [${f.severity}]${f.path ? ` ${f.path}` : ''} — ${f.message}`

if (byKind.error.length) console.log(`Errors:\n${byKind.error.map(fmt).join('\n')}`)
if (byKind.warning.length) console.log(`Warnings:\n${byKind.warning.map(fmt).join('\n')}`)
if (byKind.info.length) console.log(`Info:\n${byKind.info.map(fmt).join('\n')}`)
if (setAside.length) {
  console.log(
    `Set aside: ${setAside.length} unused-token warning(s) on theme values whose base token is in use.`,
  )
}

const errors = byKind.error.length
const warnings = byKind.warning.length
console.log(`\nSummary: ${errors} error(s), ${warnings} warning(s), ${byKind.info.length} info.`)

if (errors > 0 || warnings > 0) {
  console.error(`\n[lint:design] ${errors} error(s) + ${warnings} warning(s) — failing build.`)
  process.exit(1)
}
