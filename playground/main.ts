import '../src/design-tokens.css'
import '../src/styles.css'
import '../src/charts'
import {
  type ActionEvent,
  type ActionHandler,
  type AnySpec,
  append,
  type ComponentSpec,
  listKinds,
  register,
  render,
  VERSION,
} from '../src/index'
import {
  type LayoutPreset,
  type ResizerPair,
  readSettings,
  type ThemePreset,
  writeSettings,
} from './settings'
import { mountSettingsPopover } from './settings-ui'
import { mountSuggestionChips } from './suggestions'

// ─── Message state and localStorage ─────────────────────────────────────

type PlaygroundMessage =
  | { role: 'user'; kind: 'prompt'; text: string }
  | { role: 'user'; kind: 'form-submit'; name: string; fields: Record<string, unknown> }
  | { role: 'user'; kind: 'button-click'; action: string }
  | { role: 'assistant'; kind: 'thinking'; text: string }
  | { role: 'assistant'; kind: 'render' | 'append'; spec: ComponentSpec | AnySpec }

const STORAGE_KEY = 'sui:playground:messages'

function loadMessages(): PlaygroundMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as PlaygroundMessage[]) : []
  } catch {
    return []
  }
}

function saveMessages(messages: PlaygroundMessage[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
  } catch {
    // ignore quota errors
  }
}

const messages: PlaygroundMessage[] = loadMessages()

function addMessage(msg: PlaygroundMessage): void {
  messages.push(msg)
  saveMessages(messages)
}

// ─── DEMO: register a custom (consumer-defined) component kind ──────────
// This is what an app would do to add domain-specific UI to stream-ui:
// declare a spec shape, write a renderer, call register(). The agent (or
// any other consumer) can then emit `{ kind: 'kanban-card', ... }` and the
// framework will dispatch to this renderer just like any built-in.
type KanbanCardSpec = {
  kind: 'kanban-card'
  title: string
  status: 'todo' | 'doing' | 'done'
  assignee?: string
  action?: string
}

register<KanbanCardSpec>('kanban-card', (spec, onAction) => {
  const el = document.createElement('article')
  el.className = `kanban-card kanban-${spec.status}`
  const titleEl = document.createElement('strong')
  titleEl.className = 'kanban-title'
  titleEl.textContent = spec.title
  const statusEl = document.createElement('span')
  statusEl.className = 'kanban-status'
  statusEl.textContent = spec.status.toUpperCase()
  const headerRow = document.createElement('div')
  headerRow.className = 'kanban-header'
  headerRow.append(titleEl, statusEl)
  el.appendChild(headerRow)
  if (spec.assignee) {
    const assigneeEl = document.createElement('span')
    assigneeEl.className = 'kanban-assignee'
    assigneeEl.textContent = `@${spec.assignee}`
    el.appendChild(assigneeEl)
  }
  const action = spec.action
  if (action) {
    el.style.cursor = 'pointer'
    el.addEventListener('click', () => onAction?.({ action, payload: { title: spec.title } }))
  }
  return el
})

const chatLog = document.getElementById('chat-log') as HTMLElement
const chatInput = document.getElementById('chat-input') as HTMLInputElement
const chatForm = document.getElementById('chat-form') as HTMLFormElement
const aiStream = document.getElementById('ai-stream') as HTMLElement
const uiStage = document.getElementById('ui-stage') as HTMLElement
const sendBtn = chatForm.querySelector('button[type="submit"]') as HTMLButtonElement
const chatSuggestions = document.getElementById('chat-suggestions') as HTMLElement
const chatTemplates = document.getElementById('chat-templates') as HTMLElement

const SUGGESTED_PROMPTS: readonly string[] = [
  'palette',
  'make a button',
  'build a form',
  'show a table',
  'alert error',
  'add a checkbox',
]

// Extensive, multi-component prompt templates. Each template is intentionally
// long-form and references several kinds at once so the agent has to compose
// stack/row/grid/card containers, pick semantic variants from DESIGN.md, and
// wire actions/validations correctly. These exercise far more of the
// framework than the one-off SUGGESTED_PROMPTS shortcuts above.
type PromptTemplate = { name: string; prompt: string }

const EXTENSIVE_TEMPLATES: readonly PromptTemplate[] = [
  {
    name: 'SaaS landing page',
    prompt: [
      'Render a marketing landing page for a fictional SaaS product called',
      '"Streamline" (a generative-UI platform). Include, in order:',
      '1. A hero card with a level-1 heading "Stream UI, not strings", a',
      '   one-sentence subhead paragraph, and a row of two buttons: a primary',
      '   "Start free trial" (action: cta-trial) and a default "Read the docs"',
      '   (action: cta-docs).',
      '2. A divider.',
      '3. A level-2 heading "Pricing".',
      '4. A 3-column grid of pricing cards: Hobby ($0), Team ($29/mo), and',
      '   Enterprise ("Contact us"). Each card has a title, a body listing',
      '   3 bullets via a list child, and a button to pick that plan',
      '   (actions: pick-hobby, pick-team, pick-enterprise — make Team primary).',
      '5. A divider, then a level-3 heading "Trusted by teams" and a row of',
      '   four success/default badges with company names.',
      'Keep copy concise and real — no lorem ipsum.',
    ].join(' '),
  },
  {
    name: 'User signup flow',
    prompt: [
      'Render a user signup card. Inside it: a level-2 heading "Create your',
      'account", a short paragraph explaining what they get, then a form with',
      'submitLabel "Create account" and these fields:',
      '  - full_name (text, required)',
      '  - email (email format, required)',
      '  - phone (phone format, required)',
      '  - password (password type, required, minLength 8)',
      '  - company_url (url format, optional)',
      'After the form, append a checkbox named "agree_terms" labeled',
      '"I agree to the Terms of Service and Privacy Policy" with action',
      'toggle-terms. Use proper input formats so validation + masking works.',
    ].join(' '),
  },
  {
    name: 'Admin dashboard',
    prompt: [
      'Render an admin dashboard. Top: a row of four small stat cards (each',
      'a card with a short title and a one-line body) showing Users (12,847),',
      'MRR ($48,210), Active sessions (342), and Errors today (3 — use a',
      'warning badge nearby). Below the stats, a level-3 heading "Recent',
      'activity" and a table with headers ["Time", "User", "Action", "Status"]',
      'and 5 example rows. Below that, a row with a primary button',
      '"Export CSV" (action: export-csv) and a default button "Refresh"',
      '(action: refresh-dashboard).',
    ].join(' '),
  },
  {
    name: 'Settings page',
    prompt: [
      'Render a settings page as a vertical stack with three sections, each',
      'inside its own card:',
      '1. "Profile" — a form with display_name (text), email (email format,',
      '   required), and bio (textarea, 4 rows). Submit label: "Save profile".',
      '2. "Notifications" — three checkboxes: notify_email, notify_push,',
      '   notify_sms, each with a meaningful label and toggle action.',
      '3. "Danger zone" — a paragraph warning, then a danger-variant button',
      '   "Delete account" (action: delete-account).',
      'Use the alert kind once at the top with variant info to explain that',
      'changes save immediately.',
    ].join(' '),
  },
  {
    name: 'Onboarding wizard (step 1)',
    prompt: [
      'Render the first step of a 3-step onboarding wizard. Compose a card',
      'containing: a progress component at value 33 with label "Step 1 of 3",',
      'a level-2 heading "Tell us about yourself", a paragraph one-liner',
      'explaining why we ask, and a form (submitLabel "Continue") with',
      'fields full_name (text, required), role (select with options Engineer,',
      'Designer, PM, Other), and team_size (select with options 1, 2-10,',
      '11-50, 50+). After the form, a row containing a default "Skip for now"',
      'button (action: wizard-skip) on the left and nothing else — the form',
      'submit handles forward navigation.',
    ].join(' '),
  },
  {
    name: 'Article / blog post',
    prompt: [
      'Render a long-form article. In order: a level-1 heading "Why we built',
      'stream-ui", a paragraph by-line ("By the team — 5 min read"), an',
      'image (use a placeholder URL like https://placehold.co/800x300), then',
      'three paragraphs of real prose describing the motivation. Insert a',
      'level-2 heading "How it works" followed by two more paragraphs and a',
      'code block (typescript) showing a tiny example: a render() call with',
      'a card spec. End with a divider, a level-3 heading "Further reading",',
      'and a list of three links (use the link kind individually inside a',
      'stack, each with href and a label).',
    ].join(' '),
  },
  {
    name: 'Empty state with CTAs',
    prompt: [
      'The user just landed on an empty Projects page. Render an empty state:',
      'a centered card containing a level-2 heading "No projects yet", a',
      'paragraph explaining what projects are, an info alert with a tip about',
      'starting from a template, and a row of two buttons — primary',
      '"Create project" (action: create-project) and default "Import from Git"',
      '(action: import-git). Below the card, a small list of three',
      '"Recently viewed templates" so the user has a quick path forward.',
    ].join(' '),
  },
  {
    name: 'Data table with filters',
    prompt: [
      'Render an orders dashboard. Top: a row of three inputs as filters —',
      'search (text input, label "Search orders", action filter-search),',
      'status (select with options All, Pending, Shipped, Cancelled, action',
      'filter-status), and date_from (input, type date, action filter-date).',
      'Below the filters: a table with headers ["Order #", "Customer",',
      '"Total", "Status", "Date"] and 6 realistic example rows. Below the',
      'table: a row containing a default "Previous" button (action page-prev),',
      'a paragraph "Page 1 of 4" centered, and a default "Next" button',
      '(action page-next).',
    ].join(' '),
  },
]

function submitPrompt(text: string): void {
  if (chatInput.disabled) return
  chatInput.value = text
  chatForm.requestSubmit()
}

function renderTemplates(): void {
  const label = document.createElement('span')
  label.className = 'chat-templates-label'
  label.textContent = 'Templates'

  const select = document.createElement('select')
  select.setAttribute('aria-label', 'Pick an extensive prompt template')
  const placeholder = document.createElement('option')
  placeholder.value = ''
  placeholder.textContent = 'Pick an extensive template…'
  select.appendChild(placeholder)
  for (let i = 0; i < EXTENSIVE_TEMPLATES.length; i++) {
    const t = EXTENSIVE_TEMPLATES[i]
    const opt = document.createElement('option')
    opt.value = String(i)
    opt.textContent = t.name
    select.appendChild(opt)
  }
  select.addEventListener('change', () => {
    const idx = Number.parseInt(select.value, 10)
    if (!Number.isFinite(idx)) return
    const tpl = EXTENSIVE_TEMPLATES[idx]
    if (!tpl) return
    select.value = ''
    submitPrompt(tpl.prompt)
  })

  chatTemplates.replaceChildren(label, select)
}

mountSuggestionChips(chatSuggestions, SUGGESTED_PROMPTS, submitPrompt, 'chat-suggestion')
renderTemplates()

console.log(`[stream-ui] playground v${VERSION} ready`)

// ─── layout engine ───────────────────────────────────────────────────────
const grid = document.getElementById('grid') as HTMLDivElement | null

const MIN_FRACTION = 0.08

type Axis = 'row' | 'col'

// For each preset, declare which pair each resizer controls and on what axis.
const PAIR_AXIS: Record<LayoutPreset, Partial<Record<ResizerPair, Axis>>> = {
  default: { 'chat-ai': 'col', 'top-bottom': 'row' },
  sideBySide: { 'chat-ai': 'col', 'ai-ui': 'col' },
  stacked: { 'chat-ai': 'row', 'ai-ui': 'row' },
}

// For each pair on each preset, list the two CSS custom-property track names
// (first + second region) that participate in the drag.
const PAIR_TRACKS: Record<LayoutPreset, Partial<Record<ResizerPair, [string, string]>>> = {
  default: {
    'chat-ai': ['--col-chat', '--col-ai'],
    'top-bottom': ['--row-top', '--row-ui'],
  },
  sideBySide: {
    'chat-ai': ['--col-chat', '--col-ai'],
    'ai-ui': ['--col-ai', '--col-ui'],
  },
  stacked: {
    'chat-ai': ['--row-chat', '--row-ai'],
    'ai-ui': ['--row-ai', '--row-ui'],
  },
}

// Which two regions (by CSS class fragment) each pair resizes.
const PAIR_REGIONS: Record<ResizerPair, [string, string]> = {
  'chat-ai': ['region-chat', 'region-ai'],
  'ai-ui': ['region-ai', 'region-ui'],
  'top-bottom': ['region-chat', 'region-ui'], // "top" is chat row, "bottom" is ui
}

function applyLayout(g: HTMLDivElement): void {
  const s = readSettings()
  g.dataset.layout = s.layout
  if (s.hideAI) g.dataset.hideAi = ''
  else delete g.dataset.hideAi

  // apply sizes as CSS custom properties (fractions as fr)
  const saved = s.sizes[s.layout]
  const axisMap = PAIR_AXIS[s.layout]
  for (const [pair, tracks] of Object.entries(PAIR_TRACKS[s.layout]) as [
    ResizerPair,
    [string, string],
  ][]) {
    const v = saved[pair]
    if (typeof v === 'number' && v > 0 && v < 1) {
      g.style.setProperty(tracks[0], `${v}fr`)
      g.style.setProperty(tracks[1], `${1 - v}fr`)
    } else {
      g.style.removeProperty(tracks[0])
      g.style.removeProperty(tracks[1])
    }
  }

  // axis classes on resizers (used only for cursor styling; CSS handles display)
  for (const r of g.querySelectorAll<HTMLDivElement>('.resizer')) {
    const pair = r.dataset.pair as ResizerPair | undefined
    r.classList.remove('axis-row', 'axis-col')
    if (!pair) continue
    const axis = axisMap[pair]
    if (axis) r.classList.add(`axis-${axis}`)
  }
}

function wireResizers(g: HTMLDivElement): void {
  for (const resizer of g.querySelectorAll<HTMLDivElement>('.resizer')) {
    resizer.addEventListener('pointerdown', (e) => {
      const pair = resizer.dataset.pair as ResizerPair | undefined
      if (!pair) return
      const layout = (g.dataset.layout as LayoutPreset) ?? 'default'
      const axis = PAIR_AXIS[layout][pair]
      const tracks = PAIR_TRACKS[layout][pair]
      if (!axis || !tracks) return

      const [firstClass, secondClass] = PAIR_REGIONS[pair]
      const first = g.querySelector<HTMLElement>(`.${firstClass}`)
      const second = g.querySelector<HTMLElement>(`.${secondClass}`)
      if (!first || !second) return

      e.preventDefault()
      resizer.setPointerCapture(e.pointerId)
      resizer.classList.add('dragging')
      document.body.classList.add(axis === 'col' ? 'resizing-col' : 'resizing-row')

      const firstRect = first.getBoundingClientRect()
      const secondRect = second.getBoundingClientRect()
      const totalPx =
        axis === 'col' ? firstRect.width + secondRect.width : firstRect.height + secondRect.height
      const startFirstPx = axis === 'col' ? firstRect.width : firstRect.height
      const startCoord = axis === 'col' ? e.clientX : e.clientY

      const onMove = (ev: PointerEvent) => {
        const coord = axis === 'col' ? ev.clientX : ev.clientY
        const delta = coord - startCoord
        let nextFirst = (startFirstPx + delta) / totalPx
        nextFirst = Math.max(MIN_FRACTION, Math.min(1 - MIN_FRACTION, nextFirst))
        g.style.setProperty(tracks[0], `${nextFirst}fr`)
        g.style.setProperty(tracks[1], `${1 - nextFirst}fr`)
      }

      const onEnd = (ev: PointerEvent) => {
        resizer.releasePointerCapture(ev.pointerId)
        resizer.classList.remove('dragging')
        document.body.classList.remove('resizing-col', 'resizing-row')
        resizer.removeEventListener('pointermove', onMove)
        resizer.removeEventListener('pointerup', onEnd)
        resizer.removeEventListener('pointercancel', onEnd)

        // persist the final fraction
        const firstNow =
          axis === 'col'
            ? first.getBoundingClientRect().width
            : first.getBoundingClientRect().height
        const secondNow =
          axis === 'col'
            ? second.getBoundingClientRect().width
            : second.getBoundingClientRect().height
        const total = firstNow + secondNow
        if (total <= 0) return
        const fraction = firstNow / total
        writeSettings({ sizes: { [layout]: { [pair]: fraction } } })
      }

      resizer.addEventListener('pointermove', onMove)
      resizer.addEventListener('pointerup', onEnd)
      resizer.addEventListener('pointercancel', onEnd)
    })
  }
}

if (grid) {
  applyLayout(grid)
  wireResizers(grid)
}

async function doLogout(): Promise<void> {
  try {
    await fetch('/api/logout', { method: 'POST', cache: 'no-store' })
  } catch {
    // ignore — we still want to reload
  }
  try {
    // Poison Chrome's cached Basic Auth creds: a request with bogus creds
    // replaces the cache entry so the next navigation re-prompts.
    await fetch('/', {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Basic ${btoa('logout:logout')}` },
    })
  } catch {
    // ignore
  }
  window.location.reload()
}

// ─── theme ───────────────────────────────────────────────────────────────
// Demonstrates DESIGN.md → CSS-var theming end-to-end with zero code changes
// to components. Heritage overrides a handful of semantic tokens inline;
// system/light/dark toggle the `.sui-theme-*` class that the generator emits
// alongside the :root block.
const HERITAGE_OVERRIDES: Record<string, string> = {
  '--sui-colors-primary': '#b8422e',
  '--sui-colors-primary-hover': '#cb4f37',
  '--sui-colors-link': '#b8422e',
  '--sui-colors-link-hover': '#cb4f37',
  '--sui-colors-on-primary': '#f7f5f2',
  '--sui-components-button-primary-background-color': '#b8422e',
  '--sui-components-button-primary-text-color': '#f7f5f2',
  '--sui-components-button-primary-hover-background-color': '#cb4f37',
}

function applyTheme(theme: ThemePreset): void {
  const html = document.documentElement
  html.classList.remove('sui-theme-light', 'sui-theme-dark', 'sui-theme-heritage')
  for (const prop of Object.keys(HERITAGE_OVERRIDES)) html.style.removeProperty(prop)
  if (theme !== 'system') html.classList.add(`sui-theme-${theme}`)
  if (theme === 'heritage') {
    for (const [k, v] of Object.entries(HERITAGE_OVERRIDES)) html.style.setProperty(k, v)
  }
}

applyTheme(readSettings().theme)

const settingsBtn = document.getElementById('settings-btn') as HTMLButtonElement | null
const settingsPopover = document.getElementById('settings-popover') as HTMLDivElement | null
if (settingsBtn && settingsPopover && grid) {
  mountSettingsPopover(settingsBtn, settingsPopover, {
    onLayoutChange: () => applyLayout(grid),
    onThemeChange: (t) => applyTheme(t),
    onLogout: () => doLogout(),
  })
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function appendLine(container: HTMLElement, className: string, text: string): void {
  const el = document.createElement('div')
  el.className = className
  el.textContent = text
  container.appendChild(el)
  container.scrollTop = container.scrollHeight
}

// Threshold above which a chat bubble is rendered clamped. Hand-tuned to a
// length that comfortably fits in two lines at the panel's current font-size;
// anything longer becomes expandable rather than dominating the chat-log.
const CLAMP_AT_CHARS = 140

function pushChat(who: 'human' | 'agent' | 'system', text: string): void {
  const el = document.createElement('div')
  el.className = `chat-msg chat-${who}`
  el.textContent = text
  if (who !== 'system' && text.length > CLAMP_AT_CHARS) {
    el.classList.add('clampable')
    el.addEventListener('click', () => el.classList.toggle('expanded'))
  }
  chatLog.appendChild(el)
  chatLog.scrollTop = chatLog.scrollHeight
}

// Streaming text-delta chunks accumulate into one growing div. Cleared on
// the next non-thinking line or at the start of a fresh agent run.
let currentThinkingLine: HTMLElement | null = null

function pushAI(text: string, variant: 'thinking' | 'normal' | 'action' = 'normal'): void {
  if (variant === 'thinking') {
    if (currentThinkingLine) {
      currentThinkingLine.textContent = (currentThinkingLine.textContent ?? '') + text
      aiStream.scrollTop = aiStream.scrollHeight
      return
    }
    const el = document.createElement('div')
    el.className = 'ai-line thinking'
    el.textContent = text
    aiStream.appendChild(el)
    aiStream.scrollTop = aiStream.scrollHeight
    currentThinkingLine = el
    return
  }
  currentThinkingLine = null
  appendLine(aiStream, `ai-line ${variant === 'normal' ? '' : variant}`.trim(), text)
}

const onAction: ActionHandler = (event: ActionEvent): void => {
  const payload = event.payload ? ` ${JSON.stringify(event.payload)}` : ''
  pushAI(`← UI action: ${event.action}${payload}`, 'action')
  pushChat('system', `[ui] ${event.action}${payload}`)

  if (event.action.startsWith('submit:')) {
    const formName = event.action.slice('submit:'.length)
    addMessage({
      role: 'user',
      kind: 'form-submit',
      name: formName,
      fields: (event.payload ?? {}) as Record<string, unknown>,
    })
    void runAgent()
    return
  }

  // Skip non-submit field-change actions — they're local state only.
  const p = event.payload as { name?: string; value?: unknown; checked?: unknown } | undefined
  if (p && typeof p.name === 'string' && ('value' in p || 'checked' in p)) return

  addMessage({ role: 'user', kind: 'button-click', action: event.action })
  void runAgent()
}

// Local variant of the agent stream events the playground consumes — a
// subset of the framework's exported `AgentEvent` (no `done`, which is used
// only as an SSE terminator by `realAgent` and not yielded).
type AgentStreamEvent =
  | { type: 'thinking'; text: string }
  | { type: 'render'; spec: ComponentSpec | AnySpec }
  | { type: 'append'; spec: ComponentSpec | AnySpec }

// Set true when runAgent renders a placeholder spinner into uiStage. The
// next render/append event must clear that placeholder before doing its own
// work — render naturally replaces, but append would otherwise leave the
// spinner sitting above the new content.
let pendingPlaceholder = false

function handleAgentEvent(event: AgentStreamEvent): void {
  if (event.type === 'thinking') {
    pushAI(event.text, 'thinking')
    addMessage({ role: 'assistant', kind: 'thinking', text: event.text })
    return
  }
  if (pendingPlaceholder && event.type === 'append') {
    uiStage.replaceChildren()
  }
  pendingPlaceholder = false
  if (event.type === 'render') {
    pushAI(`→ render ${event.spec.kind}`)
    render(event.spec, uiStage, onAction)
    addMessage({ role: 'assistant', kind: 'render', spec: event.spec })
  } else if (event.type === 'append') {
    pushAI(`→ append ${event.spec.kind}`)
    append(event.spec, uiStage, onAction)
    addMessage({ role: 'assistant', kind: 'append', spec: event.spec })
  }
}

function paletteSpecs(): ComponentSpec[] {
  return [
    { kind: 'heading', level: 2, content: 'Component palette' },
    { kind: 'paragraph', content: 'Every kind in stream-ui v0.2, rendered in sequence.' },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Feedback' },
    { kind: 'alert', variant: 'info', content: 'Info: this is an info alert.' },
    { kind: 'alert', variant: 'success', content: 'Success: operation complete.' },
    { kind: 'alert', variant: 'warning', content: 'Warning: heads up.' },
    { kind: 'alert', variant: 'error', content: 'Error: something failed.' },
    { kind: 'badge', content: 'New', variant: 'success' },
    { kind: 'spinner', label: 'Loading…' },
    { kind: 'progress', value: 65, label: 'Indexing' },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Container & data' },
    { kind: 'card', title: 'Card title', body: 'A card groups related content.' },
    { kind: 'list', items: ['First', 'Second', 'Third'] },
    { kind: 'list', items: ['Step one', 'Step two', 'Step three'], ordered: true },
    {
      kind: 'table',
      headers: ['Name', 'Role', 'City'],
      rows: [
        ['Alice', 'Engineer', 'NYC'],
        ['Bob', 'Designer', 'LA'],
        ['Carol', 'PM', 'SF'],
      ],
    },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Inputs' },
    {
      kind: 'input',
      name: 'search',
      label: 'Search',
      placeholder: 'Type to search…',
      action: 'search',
    },
    {
      kind: 'textarea',
      name: 'notes',
      label: 'Notes',
      placeholder: 'Write something',
      rows: 3,
      action: 'note',
    },
    {
      kind: 'select',
      name: 'city',
      label: 'City',
      options: [
        { value: 'nyc', label: 'New York' },
        { value: 'la', label: 'Los Angeles' },
        { value: 'sf', label: 'San Francisco' },
      ],
      action: 'pick-city',
    },
    { kind: 'checkbox', name: 'agree', label: 'I agree to the terms', action: 'toggle-agree' },
    {
      kind: 'form',
      submitLabel: 'Save',
      fields: [
        { name: 'name', label: 'Name', type: 'text', placeholder: 'Your name' },
        { name: 'email', label: 'Email', type: 'email', placeholder: 'you@example.com' },
      ],
    },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Actions' },
    { kind: 'button', label: 'Default', action: 'demo-default' },
    { kind: 'button', label: 'Primary', action: 'demo-primary', variant: 'primary' },
    { kind: 'button', label: 'Danger', action: 'demo-danger', variant: 'danger' },
    { kind: 'link', label: 'Open repo on GitHub', href: 'https://github.com/BaruchEric/stream-ui' },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Composition (nested)' },
    {
      kind: 'card',
      title: 'Card with children',
      children: [
        { kind: 'paragraph', content: 'Cards can hold any components, not just text.' },
        {
          kind: 'row',
          gap: 'sm',
          children: [
            { kind: 'badge', content: 'NEW', variant: 'success' },
            { kind: 'badge', content: 'beta', variant: 'warning' },
            { kind: 'badge', content: 'v0.3', variant: 'default' },
          ],
        },
        {
          kind: 'row',
          gap: 'sm',
          children: [
            { kind: 'button', label: 'Cancel', action: 'composite-cancel' },
            { kind: 'button', label: 'Save', action: 'composite-save', variant: 'primary' },
          ],
        },
      ],
    },
    {
      kind: 'stack',
      gap: 'sm',
      children: [
        { kind: 'heading', level: 5, content: 'Vertical stack' },
        { kind: 'alert', variant: 'info', content: 'Children stacked vertically with sm gap.' },
        { kind: 'progress', value: 80, label: 'Stack demo' },
      ],
    },
    {
      kind: 'grid',
      columns: 2,
      gap: 'sm',
      children: [
        { kind: 'card', title: 'Tile A', body: '2-col grid cell.' },
        { kind: 'card', title: 'Tile B', body: '2-col grid cell.' },
        { kind: 'card', title: 'Tile C', body: '2-col grid cell.' },
        { kind: 'card', title: 'Tile D', body: '2-col grid cell.' },
      ],
    },
    { kind: 'divider' },
    { kind: 'heading', level: 4, content: 'Misc' },
    {
      kind: 'image',
      src: 'https://placehold.co/400x100/333/fff?text=stream-ui',
      alt: 'Placeholder',
    },
    { kind: 'code', content: "import { render } from 'stream-ui'", language: 'typescript' },
    { kind: 'text', content: 'Plain text content (no semantic wrapper).' },
  ]
}

function detectAlertVariant(prompt: string): 'info' | 'success' | 'warning' | 'error' {
  const l = prompt.toLowerCase()
  if (l.includes('error') || l.includes('fail')) return 'error'
  if (l.includes('success') || l.includes('done')) return 'success'
  if (l.includes('warning') || l.includes('warn')) return 'warning'
  return 'info'
}

function extractAfter(prompt: string, keywords: string[]): string | null {
  for (const kw of keywords) {
    const idx = prompt.toLowerCase().indexOf(kw)
    if (idx >= 0) {
      const tail = prompt.slice(idx + kw.length).trim()
      const cleaned = tail.replace(/^(labeled|saying|titled|with|to|about|:)\s+/i, '')
      if (cleaned.length > 0 && cleaned.length < 80)
        return cleaned.replace(/^[:\-—\s"']+|["'\s]+$/g, '')
    }
  }
  return null
}

// Whole-word match. Avoids false positives like "platform" matching `form`.
const keywordRegexCache = new Map<string, RegExp>()
function matchesKeyword(text: string, keyword: string): boolean {
  let re = keywordRegexCache.get(keyword)
  if (!re) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    re = new RegExp(`\\b${escaped}\\b`, 'i')
    keywordRegexCache.set(keyword, re)
  }
  return re.test(text)
}

// Table of keyword-triggered component demos. The mock agent scans the
// prompt in order and yields the first matching route's spec. Order
// matters: more-specific keywords must appear before broader ones (e.g.
// `textarea` before `input`). Each route's `thinking` is the AI-stream
// line; `spec` builds the ComponentSpec (or AnySpec for custom kinds).
type Route = {
  keywords: string[]
  thinking: string | ((prompt: string, lower: string) => string)
  spec: (prompt: string, lower: string) => ComponentSpec | AnySpec
}

const keywordRoutes: Route[] = [
  {
    keywords: ['textarea'],
    thinking: 'Component → textarea',
    spec: (p) => ({
      kind: 'textarea',
      name: 'demo',
      label: extractAfter(p, ['textarea']) || 'Notes',
      placeholder: 'Write something',
      rows: 4,
      action: 'demo-textarea',
    }),
  },
  {
    keywords: ['checkbox', 'toggle'],
    thinking: 'Component → checkbox',
    spec: (p) => ({
      kind: 'checkbox',
      name: 'demo',
      label: extractAfter(p, ['checkbox', 'toggle']) || 'Enable demo',
      action: 'demo-checkbox',
    }),
  },
  {
    keywords: ['select', 'dropdown'],
    thinking: 'Component → select',
    spec: (p) => ({
      kind: 'select',
      name: 'demo',
      label: extractAfter(p, ['select', 'dropdown']) || 'Pick one',
      options: [
        { value: 'a', label: 'Option A' },
        { value: 'b', label: 'Option B' },
        { value: 'c', label: 'Option C' },
      ],
      action: 'demo-select',
    }),
  },
  {
    keywords: ['text field', 'textbox', 'input'],
    thinking: 'Component → input',
    spec: (p) => ({
      kind: 'input',
      name: 'demo',
      label: extractAfter(p, ['input', 'textbox', 'text field']) || 'Demo input',
      placeholder: 'Type something',
      action: 'demo-input',
    }),
  },
  {
    keywords: ['form'],
    thinking: 'Component → form (name + email)',
    spec: () => ({
      kind: 'form',
      submitLabel: 'Submit',
      fields: [
        { name: 'name', label: 'Name', type: 'text', placeholder: 'Your name' },
        { name: 'email', label: 'Email', type: 'email', placeholder: 'you@example.com' },
      ],
    }),
  },
  {
    keywords: ['button'],
    thinking: 'Component → button',
    spec: (p, lower) => {
      const variant = lower.includes('danger')
        ? 'danger'
        : lower.includes('primary')
          ? 'primary'
          : 'default'
      return {
        kind: 'button',
        label: extractAfter(p, ['button']) || 'Click me',
        action: 'demo-click',
        variant,
      }
    },
  },
  {
    keywords: ['link'],
    thinking: 'Component → link',
    spec: (p) => ({
      kind: 'link',
      label: extractAfter(p, ['link']) || 'Open GitHub',
      href: 'https://github.com/BaruchEric/stream-ui',
    }),
  },
  {
    keywords: ['table'],
    thinking: 'Component → table',
    spec: () => ({
      kind: 'table',
      headers: ['Name', 'Value'],
      rows: [
        ['Alpha', '1'],
        ['Beta', '2'],
        ['Gamma', '3'],
      ],
    }),
  },
  {
    keywords: ['list'],
    thinking: 'Component → list',
    spec: (_p, lower) => ({
      kind: 'list',
      items: ['First item', 'Second item', 'Third item'],
      ordered: lower.includes('numbered') || lower.includes('ordered') || lower.includes('1.'),
    }),
  },
  {
    keywords: ['card'],
    thinking: 'Component → card',
    spec: (p) => ({
      kind: 'card',
      title: extractAfter(p, ['card']) || 'Generated card',
      body: 'This card was rendered by the agent.',
    }),
  },
  {
    keywords: ['alert', 'warning', 'error'],
    thinking: (p) => `Component → alert (${detectAlertVariant(p)})`,
    spec: (p) => {
      const variant = detectAlertVariant(p)
      return {
        kind: 'alert',
        variant,
        content: extractAfter(p, ['alert', 'warning', 'error', 'message']) || `${variant} alert`,
      }
    },
  },
  {
    keywords: ['badge', 'tag'],
    thinking: 'Component → badge',
    spec: (p) => ({
      kind: 'badge',
      content: extractAfter(p, ['badge', 'tag']) || 'New',
    }),
  },
  {
    keywords: ['spinner', 'loading'],
    thinking: 'Component → spinner',
    spec: () => ({ kind: 'spinner', label: 'Loading…' }),
  },
  {
    keywords: ['progress'],
    thinking: 'Component → progress (50%)',
    spec: () => ({ kind: 'progress', value: 50, label: 'Working' }),
  },
  {
    keywords: ['image', 'picture'],
    thinking: 'Component → image',
    spec: () => ({
      kind: 'image',
      src: 'https://placehold.co/400x200/444/fff?text=stream-ui',
      alt: 'Placeholder image',
    }),
  },
  {
    keywords: ['divider', 'separator'],
    thinking: 'Component → divider',
    spec: () => ({ kind: 'divider' }),
  },
  {
    keywords: ['code'],
    thinking: 'Component → code',
    spec: (p) => ({
      kind: 'code',
      content: extractAfter(p, ['code']) || "console.log('hi')",
      language: 'typescript',
    }),
  },
  {
    keywords: ['heading', 'title'],
    thinking: 'Component → heading',
    spec: (p) => ({
      kind: 'heading',
      level: 2,
      content: extractAfter(p, ['heading', 'title']) || 'Heading',
    }),
  },
  {
    keywords: ['stack', 'vertical'],
    thinking: 'Component → stack',
    spec: () => ({
      kind: 'stack',
      gap: 'sm',
      children: [
        { kind: 'heading', level: 4, content: 'Stacked' },
        { kind: 'paragraph', content: 'Vertical layout primitive.' },
        { kind: 'button', label: 'Action', action: 'stack-demo' },
      ],
    }),
  },
  {
    keywords: ['row', 'horizontal', 'side by side'],
    thinking: 'Component → row',
    spec: () => ({
      kind: 'row',
      gap: 'sm',
      align: 'center',
      children: [
        { kind: 'badge', content: 'one' },
        { kind: 'badge', content: 'two', variant: 'success' },
        { kind: 'badge', content: 'three', variant: 'warning' },
      ],
    }),
  },
  {
    keywords: ['kanban'],
    thinking: () =>
      `Component → kanban-card (custom-registered, ${listKinds().length} kinds total)`,
    spec: (p, lower) => {
      const status: 'todo' | 'doing' | 'done' = lower.includes('done')
        ? 'done'
        : lower.includes('doing') || lower.includes('progress')
          ? 'doing'
          : 'todo'
      return {
        kind: 'kanban-card',
        title: extractAfter(p, ['kanban']) || 'Implement feature X',
        status,
        assignee: 'eric',
        action: 'kanban-click',
      } as AnySpec
    },
  },
  {
    keywords: ['grid'],
    thinking: 'Component → grid (2-col)',
    spec: () => ({
      kind: 'grid',
      columns: 2,
      gap: 'sm',
      children: [
        { kind: 'card', title: 'A', body: 'Cell' },
        { kind: 'card', title: 'B', body: 'Cell' },
        { kind: 'card', title: 'C', body: 'Cell' },
        { kind: 'card', title: 'D', body: 'Cell' },
      ],
    }),
  },
  {
    keywords: ['paragraph'],
    thinking: 'Component → paragraph',
    spec: (p) => ({
      kind: 'paragraph',
      content: extractAfter(p, ['paragraph']) || 'A paragraph of text.',
    }),
  },
]

// ─── real LLM client (talks to playground/server.ts via SSE) ────────────

// Distinguishes a server-reported agent error from a malformed SSE payload —
// the former must propagate (fallback to mock), the latter is warn-and-skip.
class AgentStreamFailure extends Error {}

async function* realAgent(msgs: PlaygroundMessage[]): AsyncGenerator<AgentStreamEvent> {
  let response: Response
  try {
    const { model } = readSettings()
    response = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: msgs, model }),
    })
  } catch (err) {
    throw new Error(`network: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  // Cap SSE buffer so a misbehaving server can't balloon memory while we wait
  // for an event separator. 1 MB is plenty for any single event we expect.
  const MAX_BUFFER = 1 << 20
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    if (buffer.length > MAX_BUFFER) {
      reader.cancel().catch(() => {})
      throw new Error(`SSE buffer exceeded ${MAX_BUFFER} bytes without event separator`)
    }
    let split = buffer.indexOf('\n\n')
    while (split !== -1) {
      const chunk = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      split = buffer.indexOf('\n\n')
      if (!chunk.startsWith('data:')) continue
      const payload = chunk.slice(chunk.indexOf(':') + 1).trim()
      try {
        const event = JSON.parse(payload) as {
          type: string
          text?: string
          spec?: ComponentSpec | AnySpec
          error?: string
        }
        if (event.type === 'thinking' && event.text) {
          yield { type: 'thinking', text: event.text }
        } else if (event.type === 'render' && event.spec) {
          yield { type: 'render', spec: event.spec }
        } else if (event.type === 'append' && event.spec) {
          yield { type: 'append', spec: event.spec }
        } else if (event.type === 'error') {
          // AgentStreamFailure (not a parse problem) must escape this catch so
          // runAgent can surface it / fall back to the mock agent.
          throw new AgentStreamFailure(event.error ?? 'agent error')
        } else if (event.type === 'done') {
          return
        }
      } catch (err) {
        if (err instanceof AgentStreamFailure) throw err
        console.warn('[playground] bad SSE payload:', payload, err)
      }
    }
  }
}

async function* mockAgent(prompt: string): AsyncGenerator<AgentStreamEvent> {
  yield { type: 'thinking', text: 'Parsing prompt…' }
  await sleep(200)
  yield { type: 'thinking', text: `Heard: "${prompt}"` }
  await sleep(250)

  const lower = prompt.toLowerCase()
  const shouldAppend = lower.includes('add') || lower.includes('append') || lower.includes('also')
  const op = (shouldAppend ? 'append' : 'render') as 'append' | 'render'

  // Palette / show all
  if (
    lower.includes('palette') ||
    lower.includes('all components') ||
    lower.includes('show all') ||
    lower.includes('show everything') ||
    lower === 'demo' ||
    lower === 'everything'
  ) {
    const specs = paletteSpecs()
    yield { type: 'thinking', text: `Rendering palette: ${specs.length} components` }
    await sleep(200)
    yield { type: 'render', spec: specs[0] }
    for (let i = 1; i < specs.length; i++) {
      await sleep(60)
      yield { type: 'append', spec: specs[i] }
    }
    return
  }

  // Clear / reset
  if (lower.includes('clear') || lower.includes('reset')) {
    yield { type: 'thinking', text: 'Clearing UI region' }
    await sleep(120)
    yield { type: 'render', spec: { kind: 'text', content: '(cleared)' } }
    return
  }

  // Scan routes in order; first keyword hit wins.
  for (const route of keywordRoutes) {
    if (!route.keywords.some((k) => matchesKeyword(prompt, k))) continue
    const text =
      typeof route.thinking === 'function' ? route.thinking(prompt, lower) : route.thinking
    yield { type: 'thinking', text }
    await sleep(200)
    yield { type: op, spec: route.spec(prompt, lower) }
    return
  }

  // Fallback — no keyword matched.
  yield { type: 'thinking', text: 'No component match — echoing as text' }
  await sleep(150)
  yield { type: op, spec: { kind: 'text', content: prompt } }
}

// Try the real LLM first; if the server isn't running or the key isn't
// configured, fall back to the keyword-routed mock so the playground
// still works offline. The AGENT env flag lets you pin one or the other.
type AgentMode = 'auto' | 'llm' | 'mock'
const agentMode: AgentMode = (import.meta.env.VITE_AGENT_MODE as AgentMode) ?? 'auto'
let realAvailable = agentMode !== 'mock'

async function pingServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/health')
    if (!res.ok) return false
    const info = (await res.json()) as { hasApiKey?: boolean }
    return Boolean(info.hasApiKey)
  } catch {
    return false
  }
}

async function runAgent(): Promise<void> {
  chatInput.disabled = true
  sendBtn.disabled = true
  // Reset thinking accumulator and show an immediate placeholder so the user
  // sees something happen while the model warms up. The first render() event
  // replaces these contents; the first append() clears via pendingPlaceholder.
  currentThinkingLine = null
  render({ kind: 'spinner', label: 'Generating UI…' }, uiStage, onAction)
  pendingPlaceholder = true
  const runMock = async () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    const prompt = lastUser && lastUser.kind === 'prompt' ? lastUser.text : ''
    for await (const event of mockAgent(prompt)) handleAgentEvent(event)
  }

  try {
    if (realAvailable) {
      try {
        for await (const event of realAgent(messages)) handleAgentEvent(event)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (agentMode === 'llm') {
          pushAI(`agent error: ${msg}`, 'action')
          pushChat('system', `[llm error] ${msg}`)
        } else {
          pushAI(`agent unavailable (${msg}) — falling back to mock`, 'action')
          realAvailable = false
          await runMock()
        }
      }
    } else {
      await runMock()
    }
    pushChat('agent', 'Done.')
  } finally {
    chatInput.disabled = false
    sendBtn.disabled = false
    chatInput.focus()
  }
}

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  const prompt = chatInput.value.trim()
  if (!prompt) return
  pushChat('human', prompt)
  chatInput.value = ''
  addMessage({ role: 'user', kind: 'prompt', text: prompt })
  await runAgent()
})

if (agentMode === 'auto') {
  pingServer().then((ok) => {
    realAvailable = ok
    pushAI(
      ok
        ? 'LLM server detected — real agent active.'
        : 'No LLM server — using mock keyword agent. Start `bun run playground:full` with AI_GATEWAY_API_KEY to use a real model.',
      ok ? 'normal' : 'thinking',
    )
  })
} else {
  pushAI(agentMode === 'llm' ? 'Forced LLM mode.' : 'Forced mock mode.', 'thinking')
}

const WELCOME_SPEC: ComponentSpec = {
  kind: 'card',
  title: 'Welcome to stream-ui',
  body: 'Type a prompt in CHAT. Type "palette" to see every component at once. Try: "make a button", "alert error", "show a table", "add a checkbox".',
}

const clearBtn = document.getElementById('chat-clear') as HTMLButtonElement | null
clearBtn?.addEventListener('click', () => {
  messages.length = 0
  saveMessages(messages)
  chatLog.innerHTML = ''
  aiStream.innerHTML = ''
  render(WELCOME_SPEC, uiStage, onAction)
  pushChat('system', 'session cleared')
  pushAI('Agent ready.')
})

render(WELCOME_SPEC, uiStage, onAction)
pushAI('Agent ready. Type "palette" to see all components.')
pushChat('system', 'session started')
