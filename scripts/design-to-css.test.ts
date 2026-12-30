import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { generate } from './design-to-css'

describe('design-to-css generator', () => {
  // The generated file is the contract between DESIGN.md and every consumer
  // (styles.css, playground, agent-produced specs). These checks pin down the
  // specific tokens each downstream selector depends on so a drift in the
  // generator — or an unintended rename in DESIGN.md — fails loudly here
  // instead of showing up as a cosmetic regression in the browser.
  let out = ''
  beforeAll(() => {
    out = generate()
  })

  it('emits :root with every semantic color token styles.css references', () => {
    expect(out).toMatch(/^:root \{/m)
    for (const name of [
      '--sui-colors-primary:',
      '--sui-colors-primary-hover:',
      '--sui-colors-success:',
      '--sui-colors-warning:',
      '--sui-colors-error:',
      '--sui-colors-link:',
      '--sui-colors-on-primary:',
    ]) {
      expect(out).toContain(name)
    }
  })

  it('emits motion tokens used by button/link/progress transitions', () => {
    for (const name of [
      '--sui-motion-fast-duration:',
      '--sui-motion-fast-timing-function:',
      '--sui-motion-base-duration:',
      '--sui-motion-base-timing-function:',
    ]) {
      expect(out).toContain(name)
    }
  })

  it('emits every color and motion token styles.css reads', () => {
    const css = readFileSync(`${import.meta.dirname}/../src/styles.css`, 'utf8')
    const read = new Set(
      Array.from(css.matchAll(/var\((--sui-(?:colors|motion)-[a-z0-9-]+)/g), (m) => m[1]),
    )
    expect(read.size).toBeGreaterThan(5)
    for (const name of read) expect(out).toContain(`${name}:`)
  })

  it('resolves token references via var()', () => {
    expect(out).toContain(
      '--sui-components-button-primary-background-color: var(--sui-colors-primary);',
    )
  })

  it('emits a hover fill for both button variants', () => {
    expect(out).toContain(
      '--sui-components-button-primary-hover-background-color: var(--sui-colors-primary-hover);',
    )
    expect(out).toContain(
      '--sui-components-button-danger-hover-background-color: var(--sui-colors-error-hover);',
    )
  })

  it('emits the dark color group as both class and prefers-color-scheme media query', () => {
    expect(out).toContain('.sui-theme-dark {')
    expect(out).toContain('@media (prefers-color-scheme: dark) {')
    expect(out).toContain(':root:not(.sui-theme-light) {')
  })

  it('writes a dark color over the light name, not as a token of its own', () => {
    expect(out).not.toContain('--sui-colors-dark-')
    const light = out.slice(0, out.indexOf('.sui-theme-dark {'))
    const dark = out.slice(out.indexOf('.sui-theme-dark {'))
    expect(light).toContain('--sui-colors-primary: #1f6fc7;')
    expect(dark).toContain('--sui-colors-primary: #7bb0f0;')
  })

  it('lowercases hex values for biome compatibility', () => {
    // Uppercase hex would fail biome lint; DESIGN.md is authored uppercase.
    expect(out).not.toMatch(/#[0-9A-F]{3,8}\b/)
  })
})
