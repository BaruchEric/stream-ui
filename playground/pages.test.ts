import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The two playground pages share one stylesheet. These tests hold the parts
// of that contract a page edit can break without any error: the stage markup
// the stylesheet paints, the fonts it names, and classes it has no rule for.

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8')

const css = read('./style.css')

function hasRule(className: string): boolean {
  return new RegExp(`\\.${className}(?![\\w-])`).test(css)
}

describe.each(['index.html', 'agui.html'])('playground/%s', (page) => {
  const doc = new DOMParser().parseFromString(read(`./${page}`), 'text/html')

  it('renders components on a scrolling stage inside the UI region', () => {
    const stages = doc.querySelectorAll('.region-ui > .stage')
    expect(stages.length).toBe(1)
    expect(stages[0]?.classList.contains('scroll')).toBe(true)
  })

  it('takes all of its styling from style.css', () => {
    expect(doc.querySelector('link[rel="stylesheet"][href="./style.css"]')).not.toBeNull()
    expect(doc.querySelector('style')).toBeNull()
    expect(doc.querySelectorAll('[style]').length).toBe(0)
  })

  it('loads the two font families the stylesheet names', () => {
    const href =
      doc
        .querySelector('link[rel="stylesheet"][href^="https://fonts.googleapis.com/"]')
        ?.getAttribute('href') ?? ''
    expect(href).toContain('family=Fraunces')
    expect(href).toContain('family=JetBrains+Mono')
  })

  it('uses no class that the stylesheet has no rule for', () => {
    const classes = new Set<string>()
    for (const el of doc.querySelectorAll('[class]')) {
      for (const name of el.classList) classes.add(name)
    }
    expect([...classes].filter((name) => !hasRule(name))).toEqual([])
  })
})

describe('playground/style.css', () => {
  it('names the fonts the pages load', () => {
    expect(css).toContain('"Fraunces"')
    expect(css).toContain('"JetBrains Mono"')
  })

  it('leaves the font loading to the pages', () => {
    expect(css).not.toContain('@import')
  })
})
