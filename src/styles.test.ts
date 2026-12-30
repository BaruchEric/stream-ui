import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

// A host's CSS reset (Tailwind's preflight, for one) strips what the browser
// gives a heading, a list and a link: the size, the weight, the marker, the
// color. These checks hold the stylesheet to setting each of those itself.

const css = readFileSync(`${import.meta.dirname}/styles.css`, 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

/** The value a top-level rule for exactly `selector` gives `property`. */
function declared(selector: string, property: string): string | undefined {
  let value: string | undefined
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const listed = selectors.split(',').map((s) => s.trim().replace(/\s+/g, ' '))
    if (!listed.includes(selector)) continue
    const found = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(body)
    if (found) value = found[1].trim()
  }
  return value
}

/** What a reset takes from each tag the markdown renderer writes. */
const RESET_TAKES: Record<string, string[]> = {
  h1: ['font-size', 'font-weight'],
  h2: ['font-size', 'font-weight'],
  h3: ['font-size', 'font-weight'],
  h4: ['font-size', 'font-weight'],
  h5: ['font-size', 'font-weight'],
  h6: ['font-size', 'font-weight'],
  p: ['margin'],
  ul: ['list-style', 'padding-left'],
  ol: ['list-style', 'padding-left'],
  li: [],
  a: ['color', 'text-decoration'],
  strong: ['font-weight'],
  em: ['font-style'],
  code: ['font-family'],
}

const EVERY_FORM = [
  '# One',
  '## Two',
  '### Three',
  '#### Four',
  '##### Five',
  '###### Six',
  'A **bold** and *italic* line with `code` and a [link](https://example.com).',
  '- item',
  '1. first',
].join('\n\n')

describe('the stylesheet without the browser defaults', () => {
  const written = [
    ...new Set(
      Array.from(renderMarkdown(EVERY_FORM).querySelectorAll('*'), (node) =>
        node.tagName.toLowerCase(),
      ),
    ),
  ]

  it('knows every tag the markdown renderer writes', () => {
    expect(written.length).toBeGreaterThanOrEqual(14)
    for (const tag of written) expect(RESET_TAKES, tag).toHaveProperty(tag)
  })

  it.each(written)('gives a markdown <%s> its own look', (tag) => {
    for (const property of RESET_TAKES[tag] ?? []) {
      expect(declared(`.sui-markdown ${tag}`, property), `${tag} ${property}`).toBeDefined()
    }
  })

  it('colors a markdown link with the link tokens', () => {
    expect(declared('.sui-markdown a', 'color')).toContain('--sui-colors-link')
    expect(declared('.sui-markdown a:hover', 'color')).toContain('--sui-colors-link-hover')
  })

  it('gives a heading and a card title their weight', () => {
    expect(declared('.sui-heading', 'font-weight')).toBeDefined()
    expect(declared('.sui-card > h3', 'font-weight')).toBeDefined()
  })

  // A card holds other components. A rule that reached every h3 inside one
  // gave a markdown heading in a card the card title's size.
  it('lets no component rule reach by descent a tag the markdown renderer writes', () => {
    const tags = Object.keys(RESET_TAKES).join('|')
    const reaching = [...css.matchAll(/([^{}]+)\{/g)]
      .flatMap(([, selectors]) => selectors.split(',').map((s) => s.trim().replace(/\s+/g, ' ')))
      .filter((selector) => !selector.startsWith('.sui-markdown '))
      .filter((selector) => new RegExp(`^\\.sui-[\\w-]+ (?:${tags})\\b`).test(selector))
    expect(reaching).toEqual([])
  })

  it('gives a list its markers', () => {
    expect(declared('.sui-list', 'list-style')).toBe('disc')
    expect(declared('ol.sui-list', 'list-style')).toBe('decimal')
  })

  it('reads the danger button hover fill from a token', () => {
    const hover = declared('.sui-button-danger:hover', 'background')
    expect(hover).toContain('--sui-components-button-danger-hover-background-color')
  })
})
