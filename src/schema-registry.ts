import type { z } from 'zod'

const schemas = new Map<string, z.ZodType>()

export function registerSchema(kind: string, schema: z.ZodType): void {
  schemas.set(kind, schema)
}

export function unregisterSchema(kind: string): boolean {
  return schemas.delete(kind)
}

export function getSchema(kind: string): z.ZodType | undefined {
  return schemas.get(kind)
}

export function listSchemas(): string[] {
  return [...schemas.keys()].sort()
}

export function hasSchema(kind: string): boolean {
  return schemas.has(kind)
}
