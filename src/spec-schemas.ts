import type { ComponentKind, SpecSchema } from './types'

// ─── JSON Schemas for the built-in kinds ─────────────────────────────────
// Hand-authored mirrors of the ComponentSpec union in types.ts (keep the
// two in sync). These are plain JSON Schema objects — zero runtime deps —
// consumed by adapters (e.g. @baruch-eric/stream-ui-agui) to expose the
// kind catalog as an agent tool schema. Recursive children point at
// '#/$defs/componentSpec'; the tool-schema assembler supplies that
// definition.
//
// Not to be confused with src/schemas.ts: that module holds the Zod
// schemas behind the '/prompt' entry point (validation + system-prompt
// generation). This module is the registry-attached, serializable JSON
// Schema catalog. Both describe the same kinds.

const childrenProp = {
  type: 'array',
  items: { $ref: '#/$defs/componentSpec' },
} as const

const gapProp = { enum: ['sm', 'md', 'lg'] } as const

const inputTypeProp = {
  enum: ['text', 'number', 'email', 'password', 'url', 'tel', 'search'],
} as const

const inputFormatProp = {
  description: 'Bundles validation + display masking for common field types',
  enum: ['email', 'phone', 'url', 'zip', 'credit-card'],
} as const

const validationProp = {
  type: 'object',
  properties: {
    required: { type: 'boolean' },
    pattern: { type: 'string' },
    minLength: { type: 'number' },
    maxLength: { type: 'number' },
    min: { type: 'number' },
    max: { type: 'number' },
    errorMessage: { type: 'string' },
  },
  additionalProperties: false,
} as const

// Field properties shared by the standalone `input` kind and `form` field
// items (FormField in types.ts); `input` adds value/action on top.
const fieldProps = {
  name: { type: 'string' },
  label: { type: 'string' },
  type: inputTypeProp,
  placeholder: { type: 'string' },
  format: inputFormatProp,
  validation: validationProp,
} as const

function spec(
  kind: string,
  properties: Record<string, unknown>,
  required: string[] = [],
): SpecSchema {
  return {
    type: 'object',
    properties: { kind: { const: kind }, ...properties },
    required: ['kind', ...required],
    additionalProperties: false,
  }
}

export const BUILTIN_SCHEMAS: Record<ComponentKind, SpecSchema> = {
  // display
  text: spec('text', { content: { type: 'string' } }, ['content']),
  heading: spec('heading', { level: { enum: [1, 2, 3, 4, 5, 6] }, content: { type: 'string' } }, [
    'content',
  ]),
  paragraph: spec('paragraph', { content: { type: 'string' } }, ['content']),
  code: spec('code', { content: { type: 'string' }, language: { type: 'string' } }, ['content']),
  divider: spec('divider', {}),
  image: spec(
    'image',
    {
      src: { type: 'string' },
      alt: { type: 'string' },
      width: { type: 'number' },
      height: { type: 'number' },
    },
    ['src', 'alt'],
  ),
  markdown: spec('markdown', { content: { type: 'string' } }, ['content']),
  // container & layout
  card: spec(
    'card',
    { title: { type: 'string' }, body: { type: 'string' }, children: childrenProp },
    ['title'],
  ),
  stack: spec('stack', { children: childrenProp, gap: gapProp }, ['children']),
  row: spec(
    'row',
    { children: childrenProp, gap: gapProp, align: { enum: ['start', 'center', 'end'] } },
    ['children'],
  ),
  grid: spec('grid', { children: childrenProp, columns: { type: 'number' }, gap: gapProp }, [
    'children',
  ]),
  // feedback
  alert: spec(
    'alert',
    { variant: { enum: ['info', 'success', 'warning', 'error'] }, content: { type: 'string' } },
    ['content'],
  ),
  badge: spec(
    'badge',
    { content: { type: 'string' }, variant: { enum: ['default', 'success', 'warning', 'error'] } },
    ['content'],
  ),
  spinner: spec('spinner', { label: { type: 'string' } }),
  progress: spec(
    'progress',
    { value: { type: 'number' }, max: { type: 'number' }, label: { type: 'string' } },
    ['value'],
  ),
  // data
  list: spec(
    'list',
    { items: { type: 'array', items: { type: 'string' } }, ordered: { type: 'boolean' } },
    ['items'],
  ),
  table: spec(
    'table',
    {
      headers: { type: 'array', items: { type: 'string' } },
      rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
    },
    ['headers', 'rows'],
  ),
  // input
  input: spec(
    'input',
    {
      ...fieldProps,
      value: { type: 'string' },
      action: { type: 'string', description: 'ActionEvent.action fired on Enter/change' },
    },
    ['name', 'label'],
  ),
  textarea: spec(
    'textarea',
    {
      name: { type: 'string' },
      label: { type: 'string' },
      placeholder: { type: 'string' },
      rows: { type: 'number' },
      value: { type: 'string' },
      action: { type: 'string' },
      validation: validationProp,
    },
    ['name', 'label'],
  ),
  select: spec(
    'select',
    {
      name: { type: 'string' },
      label: { type: 'string' },
      options: {
        type: 'array',
        items: {
          type: 'object',
          properties: { value: { type: 'string' }, label: { type: 'string' } },
          required: ['value', 'label'],
          additionalProperties: false,
        },
      },
      value: { type: 'string' },
      action: { type: 'string' },
    },
    ['name', 'label', 'options'],
  ),
  checkbox: spec(
    'checkbox',
    {
      name: { type: 'string' },
      label: { type: 'string' },
      checked: { type: 'boolean' },
      action: { type: 'string' },
    },
    ['name', 'label'],
  ),
  form: spec(
    'form',
    {
      submitLabel: { type: 'string' },
      action: {
        type: 'string',
        description:
          'ActionEvent.action fired on submit. Defaults to `submit:<submitLabel>` when omitted; set it explicitly when the consumer dispatches on an exact action name.',
      },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: fieldProps,
          required: ['name', 'label', 'type'],
          additionalProperties: false,
        },
      },
    },
    ['submitLabel', 'fields'],
  ),
  // action
  button: spec(
    'button',
    {
      label: { type: 'string' },
      action: { type: 'string', description: 'ActionEvent.action fired on click' },
      variant: { enum: ['default', 'primary', 'danger'] },
    },
    ['label', 'action'],
  ),
  link: spec('link', { label: { type: 'string' }, href: { type: 'string' } }, ['label', 'href']),
}

// ─── chart + dashboard kinds ─────────────────────────────────────────────
// JSON Schema mirrors of the spec types in charts.ts / dashboard.ts, passed
// to register() by those modules so the kinds stay self-describing.

const chartDatumProp = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      label: { type: 'string' },
      value: { type: 'number' },
      color: { type: 'string' },
    },
    required: ['label', 'value'],
    additionalProperties: false,
  },
} as const

const chartCommon = {
  data: chartDatumProp,
  width: { type: 'number' },
  height: { type: 'number' },
  title: { type: 'string' },
} as const

export const CHART_SCHEMAS: Record<string, SpecSchema> = {
  'bar-chart': spec('bar-chart', chartCommon, ['data']),
  'line-chart': spec('line-chart', chartCommon, ['data']),
  'area-chart': spec('area-chart', chartCommon, ['data']),
  'pie-chart': spec('pie-chart', chartCommon, ['data']),
  sparkline: spec(
    'sparkline',
    {
      data: { type: 'array', items: { type: 'number' } },
      width: { type: 'number' },
      height: { type: 'number' },
      color: { type: 'string' },
    },
    ['data'],
  ),
}

const kpiItemProps = {
  label: { type: 'string' },
  value: { type: ['string', 'number'] },
  delta: { type: 'number' },
  deltaLabel: { type: 'string' },
} as const

export const DASHBOARD_SCHEMAS: Record<string, SpecSchema> = {
  kpi: spec('kpi', { ...kpiItemProps, trend: { enum: ['up', 'down', 'flat'] } }, [
    'label',
    'value',
  ]),
  metric: spec(
    'metric',
    {
      label: { type: 'string' },
      value: { type: ['string', 'number'] },
      unit: { type: 'string' },
      hint: { type: 'string' },
    },
    ['label', 'value'],
  ),
  'stat-grid': spec(
    'stat-grid',
    {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: kpiItemProps,
          required: ['label', 'value'],
          additionalProperties: false,
        },
      },
      columns: { type: 'number' },
    },
    ['items'],
  ),
  dashboard: spec(
    'dashboard',
    {
      title: { type: 'string' },
      rows: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            items: childrenProp,
            columns: { type: 'number' },
          },
          required: ['items'],
          additionalProperties: false,
        },
      },
    },
    ['rows'],
  ),
}
