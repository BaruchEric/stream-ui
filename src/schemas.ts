import { z } from 'zod'
import { registerSchema } from './schema-registry'
import { BUILTIN_KINDS } from './types'

const gapSchema = z.enum(['sm', 'md', 'lg'])
const alertVariantSchema = z.enum(['info', 'success', 'warning', 'error'])
const badgeVariantSchema = z.enum(['default', 'success', 'warning', 'error'])
const buttonVariantSchema = z.enum(['default', 'primary', 'danger'])
const headingLevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
])
const inputTypeSchema = z.enum(['text', 'number', 'email', 'password', 'url', 'tel', 'search'])
const inputFormatSchema = z.enum(['email', 'phone', 'url', 'zip', 'credit-card'])

const validationRulesSchema = z.object({
  required: z.boolean().optional(),
  pattern: z.string().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  errorMessage: z.string().optional(),
})

const selectOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
})

const formFieldSchema = z.object({
  name: z.string(),
  label: z.string(),
  type: inputTypeSchema,
  placeholder: z.string().optional(),
  format: inputFormatSchema.optional(),
  validation: validationRulesSchema.optional(),
})

// Recursive children: declare schema first as a forward reference so card,
// stack, row, grid can list `children: array(componentSpecSchema)` without
// the cycle blowing up at load.
type AnySpecLike = { kind: string; [k: string]: unknown }
export const componentSpecSchema: z.ZodType<AnySpecLike> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    leafSchemas.text,
    leafSchemas.heading,
    leafSchemas.paragraph,
    leafSchemas.code,
    leafSchemas.divider,
    leafSchemas.image,
    leafSchemas.markdown,
    containerSchemas.card,
    containerSchemas.stack,
    containerSchemas.row,
    containerSchemas.grid,
    leafSchemas.alert,
    leafSchemas.badge,
    leafSchemas.spinner,
    leafSchemas.progress,
    leafSchemas.list,
    leafSchemas.table,
    leafSchemas.input,
    leafSchemas.textarea,
    leafSchemas.select,
    leafSchemas.checkbox,
    leafSchemas.form,
    leafSchemas.button,
    leafSchemas.link,
  ]),
)

const leafSchemas = {
  text: z.object({ kind: z.literal('text'), content: z.string() }),
  heading: z.object({
    kind: z.literal('heading'),
    level: headingLevelSchema.optional(),
    content: z.string(),
  }),
  paragraph: z.object({ kind: z.literal('paragraph'), content: z.string() }),
  code: z.object({
    kind: z.literal('code'),
    content: z.string(),
    language: z.string().optional(),
  }),
  divider: z.object({ kind: z.literal('divider') }),
  image: z.object({
    kind: z.literal('image'),
    src: z.string(),
    alt: z.string(),
    width: z.number().optional(),
    height: z.number().optional(),
  }),
  markdown: z.object({ kind: z.literal('markdown'), content: z.string() }),
  alert: z.object({
    kind: z.literal('alert'),
    variant: alertVariantSchema.optional(),
    content: z.string(),
  }),
  badge: z.object({
    kind: z.literal('badge'),
    content: z.string(),
    variant: badgeVariantSchema.optional(),
  }),
  spinner: z.object({ kind: z.literal('spinner'), label: z.string().optional() }),
  progress: z.object({
    kind: z.literal('progress'),
    value: z.number(),
    max: z.number().optional(),
    label: z.string().optional(),
  }),
  list: z.object({
    kind: z.literal('list'),
    items: z.array(z.string()),
    ordered: z.boolean().optional(),
  }),
  table: z.object({
    kind: z.literal('table'),
    headers: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  }),
  input: z.object({
    kind: z.literal('input'),
    name: z.string(),
    label: z.string(),
    type: inputTypeSchema.optional(),
    placeholder: z.string().optional(),
    value: z.string().optional(),
    action: z.string().optional(),
    format: inputFormatSchema.optional(),
    validation: validationRulesSchema.optional(),
  }),
  textarea: z.object({
    kind: z.literal('textarea'),
    name: z.string(),
    label: z.string(),
    placeholder: z.string().optional(),
    rows: z.number().optional(),
    value: z.string().optional(),
    action: z.string().optional(),
    validation: validationRulesSchema.optional(),
  }),
  select: z.object({
    kind: z.literal('select'),
    name: z.string(),
    label: z.string(),
    options: z.array(selectOptionSchema),
    value: z.string().optional(),
    action: z.string().optional(),
  }),
  checkbox: z.object({
    kind: z.literal('checkbox'),
    name: z.string(),
    label: z.string(),
    checked: z.boolean().optional(),
    action: z.string().optional(),
  }),
  form: z.object({
    kind: z.literal('form'),
    submitLabel: z.string(),
    fields: z.array(formFieldSchema),
    // Name the ActionEvent this form emits on submit. Omit it and the event
    // falls back to `submit:<submitLabel>` — the historical behaviour, kept so
    // existing consumers are untouched. Set it when a consumer dispatches on
    // an exact action name (e.g. a registered write handler), because the
    // fallback bakes the button's LABEL into the action and can never match.
    action: z.string().optional(),
  }),
  button: z.object({
    kind: z.literal('button'),
    label: z.string(),
    action: z.string(),
    variant: buttonVariantSchema.optional(),
  }),
  link: z.object({ kind: z.literal('link'), label: z.string(), href: z.string() }),
} as const

const containerSchemas = {
  card: z.object({
    kind: z.literal('card'),
    title: z.string(),
    body: z.string().optional(),
    children: z.array(componentSpecSchema).optional(),
  }),
  stack: z.object({
    kind: z.literal('stack'),
    children: z.array(componentSpecSchema),
    gap: gapSchema.optional(),
  }),
  row: z.object({
    kind: z.literal('row'),
    children: z.array(componentSpecSchema),
    gap: gapSchema.optional(),
    align: z.enum(['start', 'center', 'end']).optional(),
  }),
  grid: z.object({
    kind: z.literal('grid'),
    children: z.array(componentSpecSchema),
    columns: z.number().optional(),
    gap: gapSchema.optional(),
  }),
} as const

export const builtinSchemas: Record<(typeof BUILTIN_KINDS)[number], z.ZodType> = {
  ...leafSchemas,
  ...containerSchemas,
}

const chartDatumSchema = z.object({
  label: z.string(),
  value: z.number(),
  color: z.string().optional(),
})

const chartCommonShape = {
  data: z.array(chartDatumSchema),
  width: z.number().optional(),
  height: z.number().optional(),
  title: z.string().optional(),
}

export const chartSchemas = {
  'bar-chart': z.object({ kind: z.literal('bar-chart'), ...chartCommonShape }),
  'line-chart': z.object({ kind: z.literal('line-chart'), ...chartCommonShape }),
  'area-chart': z.object({ kind: z.literal('area-chart'), ...chartCommonShape }),
  'pie-chart': z.object({ kind: z.literal('pie-chart'), ...chartCommonShape }),
  sparkline: z.object({
    kind: z.literal('sparkline'),
    data: z.array(z.number()),
    width: z.number().optional(),
    height: z.number().optional(),
    color: z.string().optional(),
  }),
} as const

const kpiItemSchema = z.object({
  label: z.string(),
  value: z.union([z.string(), z.number()]),
  delta: z.number().optional(),
  deltaLabel: z.string().optional(),
})

export const dashboardSchemas = {
  kpi: z.object({
    kind: z.literal('kpi'),
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    delta: z.number().optional(),
    deltaLabel: z.string().optional(),
    trend: z.enum(['up', 'down', 'flat']).optional(),
  }),
  metric: z.object({
    kind: z.literal('metric'),
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    unit: z.string().optional(),
    hint: z.string().optional(),
  }),
  'stat-grid': z.object({
    kind: z.literal('stat-grid'),
    items: z.array(kpiItemSchema),
    columns: z.number().optional(),
  }),
  dashboard: z.object({
    kind: z.literal('dashboard'),
    title: z.string().optional(),
    rows: z.array(
      z.object({
        title: z.string().optional(),
        items: z.array(componentSpecSchema),
        columns: z.number().optional(),
      }),
    ),
  }),
} as const

// Auto-register every kind so '/prompt' importers get a populated schema
// registry without also pulling in the renderer modules (which need DOM).
for (const kind of BUILTIN_KINDS) {
  registerSchema(kind, builtinSchemas[kind])
}
for (const [kind, schema] of Object.entries(chartSchemas)) {
  registerSchema(kind, schema)
}
for (const [kind, schema] of Object.entries(dashboardSchemas)) {
  registerSchema(kind, schema)
}
