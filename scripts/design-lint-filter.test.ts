import { describe, expect, it } from 'vitest'
import { withoutThemeOrphans } from './design-lint-filter'

const unused = (path: string) => ({
  severity: 'warning' as const,
  path,
  message: `'${path}' is defined but never referenced by any component.`,
  rule: 'orphaned-tokens',
})

const tokens = {
  colors: {
    primary: '#111111',
    link: '#222222',
    dark: { primary: '#eeeeee', link: '#dddddd', glow: '#ffffff' },
  },
}

describe('withoutThemeOrphans', () => {
  it('sets aside the warning for a dark value whose light token is in use', () => {
    const finding = unused('colors.dark.primary')
    expect(withoutThemeOrphans([finding], tokens)).toEqual({ kept: [], setAside: [finding] })
  })

  it('keeps the warning when the light token is unused too', () => {
    const findings = [unused('colors.link'), unused('colors.dark.link')]
    expect(withoutThemeOrphans(findings, tokens)).toEqual({ kept: findings, setAside: [] })
  })

  it('keeps the warning for a dark value that has no light token', () => {
    const finding = unused('colors.dark.glow')
    expect(withoutThemeOrphans([finding], tokens)).toEqual({ kept: [finding], setAside: [] })
  })

  it('leaves every other kind of finding alone', () => {
    const findings = [
      {
        severity: 'warning' as const,
        path: 'colors.dark.primary',
        message: 'low contrast',
        rule: 'contrast-ratio',
      },
      { severity: 'info' as const, message: 'Design system defines 20 colors.' },
    ]
    expect(withoutThemeOrphans(findings, tokens)).toEqual({ kept: findings, setAside: [] })
  })
})
