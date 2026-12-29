import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

describe('renderMarkdown', () => {
  it('renders a heading', () => {
    const el = renderMarkdown('# Hello')
    expect(el.innerHTML).toContain('<h1>Hello</h1>')
  })

  it('renders paragraphs', () => {
    const el = renderMarkdown('First para.\n\nSecond para.')
    expect(el.innerHTML).toContain('<p>First para.</p>')
    expect(el.innerHTML).toContain('<p>Second para.</p>')
  })

  it('renders bold and italic', () => {
    const el = renderMarkdown('**bold** and *italic*')
    expect(el.innerHTML).toContain('<strong>bold</strong>')
    expect(el.innerHTML).toContain('<em>italic</em>')
  })

  it('renders inline code', () => {
    const el = renderMarkdown('use `foo()` please')
    expect(el.innerHTML).toContain('<code>foo()</code>')
  })

  it('renders unordered lists', () => {
    const el = renderMarkdown('- one\n- two')
    expect(el.innerHTML).toContain('<li>one</li>')
    expect(el.innerHTML).toContain('<li>two</li>')
    expect(el.innerHTML).toContain('<ul>')
  })

  it('renders ordered lists', () => {
    const el = renderMarkdown('1. one\n2. two')
    expect(el.innerHTML).toContain('<ol>')
  })

  it('renders links via safeHref', () => {
    const el = renderMarkdown('[click](https://example.com)')
    expect(el.innerHTML).toContain('href="https://example.com')
  })

  it('drops javascript: URLs in links', () => {
    const el = renderMarkdown('[bad](javascript:alert(1))')
    expect(el.innerHTML).not.toContain('javascript:')
  })

  it('escapes raw HTML', () => {
    const el = renderMarkdown('hello <script>alert(1)</script>')
    expect(el.innerHTML).not.toContain('<script>')
    expect(el.innerHTML).toContain('&lt;script&gt;')
  })

  it('wraps output in a sui-markdown container', () => {
    const el = renderMarkdown('# x')
    expect(el.className).toBe('sui-markdown')
  })

  it('does not transform markdown inside inline code', () => {
    const el = renderMarkdown('use `*foo*` in code')
    expect(el.innerHTML).toContain('<code>*foo*</code>')
    expect(el.innerHTML).not.toContain('<em>foo</em>')
  })

  it('renders nested inline markdown inside list items', () => {
    const el = renderMarkdown('- **bold** item\n- plain item')
    expect(el.innerHTML).toContain('<li><strong>bold</strong> item</li>')
    expect(el.innerHTML).toContain('<li>plain item</li>')
  })

  it('handles CRLF line endings', () => {
    const el = renderMarkdown('# Heading\r\n\r\nBody line.')
    expect(el.innerHTML).toContain('<h1>Heading</h1>')
    expect(el.innerHTML).toContain('<p>Body line.</p>')
  })

  it('treats #foo without a space as a paragraph, not a heading', () => {
    const el = renderMarkdown('#foo')
    expect(el.innerHTML).toContain('<p>#foo</p>')
    expect(el.innerHTML).not.toContain('<h1>')
  })

  it('does not collide with user text resembling the placeholder', () => {
    const el = renderMarkdown('here is `x` and literal  CODE0  text')
    expect(el.innerHTML).toContain('<code>x</code>')
    // The user's literal "CODE0" text must survive unchanged.
    expect(el.innerHTML).toContain('CODE0')
  })
})
