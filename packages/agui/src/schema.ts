import type { Tool } from '@ag-ui/core'
import { getSchema, listKinds } from '@baruch-eric/stream-ui'

// ─── registry → agent tool schema ───────────────────────────────────────
// The registry is the single extension point of stream-ui; this module is
// what makes it visible to agents. Every registered kind — builtin or
// custom — appears in the componentSpec union of the render tools, so
// `register('gauge', renderer, schema)` instantly widens what the agent
// is allowed to draw.

const RENDER_TOOL = 'render_ui'
const APPEND_TOOL = 'append_ui'

// Kinds registered without a schema still exist — advertise them
// permissively so the agent knows the kind name and may pass any fields.
function permissiveEntry(kind: string): Record<string, unknown> {
  return {
    type: 'object',
    properties: { kind: { const: kind } },
    required: ['kind'],
    additionalProperties: true,
  }
}

export function componentSpecUnion(): Record<string, unknown> {
  return {
    anyOf: listKinds().map((kind) => getSchema(kind) ?? permissiveEntry(kind)),
  }
}

function specParameters(): Record<string, unknown> {
  return {
    type: 'object',
    properties: { spec: { $ref: '#/$defs/componentSpec' } },
    required: ['spec'],
    additionalProperties: false,
    $defs: { componentSpec: componentSpecUnion() },
  }
}

export function renderTools(): Tool[] {
  return [
    {
      name: RENDER_TOOL,
      description: 'Render a stream-ui component spec, replacing the current UI region.',
      parameters: specParameters(),
    },
    {
      name: APPEND_TOOL,
      description: 'Append a stream-ui component spec to the current UI region.',
      parameters: specParameters(),
    },
  ]
}
