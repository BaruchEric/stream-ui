import { safeHref } from './safe-url'

// Minimal markdown → DOM renderer. Handles what we care about for ripe-help
// guides + agent answers: headings (h1–h6), paragraphs, bold, italic, inline
// code, unordered and ordered lists, links. Raw HTML in the source is always
// escaped — no passthrough. Link hrefs go through safeHref which strips
// javascript:, data: etc. Deliberately small and in-house so stream-ui
// doesn't need a markdown dependency.

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c)
}

function renderInline(text: string): string {
  // Escape first so nothing a user can write becomes live HTML.
  let out = escapeHtml(text)
  // Extract inline code into placeholders so its contents are NOT further
  // transformed by the bold/italic/link passes below. Use NUL bytes as
  // delimiters — they cannot appear in normal markdown source and aren't
  // special to HTML escape or the regex passes, so user text cannot collide
  // with the sentinel.
  const codeSpans: string[] = []
  out = out.replace(/`([^`]+)`/g, (_m, code) => {
    const i = codeSpans.push(`<code>${code}</code>`) - 1
    return `\0CODE${i}\0`
  })
  // Bold: **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, (_m, b) => `<strong>${b}</strong>`)
  // Italic: *text*
  out = out.replace(/\*([^*]+)\*/g, (_m, i) => `<em>${i}</em>`)
  // Links: [label](href). safe is produced by WHATWG URL parsing (safeHref),
  // which always percent-encodes quote characters — so interpolating it into
  // an `href="..."` attribute is safe in practice. We still escape the
  // double-quote defensively so the attribute boundary can never be broken
  // if safeHref's behavior ever changes.
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
    const safe = safeHref(href)
    if (!safe) return label
    return `<a href="${safe.replace(/"/g, '&quot;')}">${label}</a>`
  })
  // Re-insert inline code spans untouched.
  out = out.replace(/\0CODE(\d+)\0/g, (_m, i) => codeSpans[Number(i)] ?? '')
  return out
}

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (line.trim() === '') {
      i++
      continue
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading) {
      const [, hashes = '', text = ''] = heading
      blocks.push({ kind: 'heading', level: hashes.length, text })
      i++
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^[-*]\s+/, ''))
        i++
      }
      blocks.push({ kind: 'ul', items })
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push({ kind: 'ol', items })
      continue
    }
    const paraLines: string[] = []
    while (i < lines.length && (lines[i] ?? '').trim() !== '') {
      paraLines.push(lines[i] ?? '')
      i++
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') })
  }
  return blocks
}

function renderBlock(block: Block): string {
  if (block.kind === 'heading') {
    return `<h${block.level}>${renderInline(block.text)}</h${block.level}>`
  }
  if (block.kind === 'paragraph') {
    return `<p>${renderInline(block.text)}</p>`
  }
  const tag = block.kind === 'ul' ? 'ul' : 'ol'
  const items = block.items.map((it) => `<li>${renderInline(it)}</li>`).join('')
  return `<${tag}>${items}</${tag}>`
}

export function renderMarkdown(source: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'sui-markdown'
  el.innerHTML = parseBlocks(source).map(renderBlock).join('')
  return el
}
